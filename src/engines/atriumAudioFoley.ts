import type { CampusActivityPhaseId } from './campusActivityDirector';

export type AtriumFoleyCueType =
  | 'none'
  | 'astrolabe_tick'
  | 'page_sweep'
  | 'phase_chime'
  | 'shield_deflect'
  | 'tour_glide';

export interface AudioParamLike {
  value: number;
  setValueAtTime?(value: number, startTime: number): unknown;
  linearRampToValueAtTime?(value: number, endTime: number): unknown;
  exponentialRampToValueAtTime?(value: number, endTime: number): unknown;
  setTargetAtTime?(target: number, startTime: number, timeConstant: number): unknown;
  cancelScheduledValues?(startTime: number): unknown;
}

export interface AudioNodeLike {
  connect(destination: AudioNodeLike | AudioParamLike): unknown;
  disconnect?(): void;
}

export interface GainNodeLike extends AudioNodeLike {
  readonly gain: AudioParamLike;
}

export interface OscillatorNodeLike extends AudioNodeLike {
  type: OscillatorType;
  readonly frequency: AudioParamLike;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface BiquadFilterNodeLike extends AudioNodeLike {
  type: BiquadFilterType;
  readonly frequency: AudioParamLike;
  readonly Q: AudioParamLike;
}

export interface AudioBufferLike {
  getChannelData(channel: number): Float32Array;
}

export interface AudioBufferSourceNodeLike extends AudioNodeLike {
  buffer: AudioBufferLike | null;
  loop: boolean;
  start(when?: number): void;
  stop(when?: number): void;
}

export interface AudioContextLike {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: 'suspended' | 'running' | 'closed' | string;
  readonly destination: AudioNodeLike;
  createGain(): GainNodeLike;
  createOscillator(): OscillatorNodeLike;
  createBiquadFilter(): BiquadFilterNodeLike;
  createBuffer(channels: number, length: number, sampleRate: number): AudioBufferLike;
  createBufferSource(): AudioBufferSourceNodeLike;
  resume?(): Promise<void> | void;
  suspend?(): Promise<void> | void;
  close?(): Promise<void> | void;
}

export interface EventTargetLike {
  addEventListener(type: string, listener: EventListener): void;
  removeEventListener(type: string, listener: EventListener): void;
}

export interface DocumentLike extends EventTargetLike {
  readonly hidden: boolean;
}

export interface AtriumAudioFoleyOptions {
  /** Optional factory override for deterministic Node/Vitest unit testing. */
  audioContextFactory?: () => AudioContextLike | null;
  /** Optional window/event target override for tvt:pause-bg-webgl subscription. */
  eventTarget?: EventTargetLike | null;
  /** Optional document override for visibilitychange subscription. */
  documentRef?: DocumentLike | null;
  /** Interval between delicate brass astrolabe clockwork ticks (ms). */
  astrolabeTickIntervalMs?: number;
}

export interface AtriumAudioFoleyController {
  isSupported(): boolean;
  isEnabled(): boolean;
  isSilenced(): boolean;
  hasAudioContext(): boolean;
  getLastCue(): AtriumFoleyCueType;
  setEnabled(enabled: boolean): boolean;
  toggle(): boolean;
  setExternalPaused(paused: boolean): void;
  triggerPageSweep(): boolean;
  triggerPhaseChime(phase: CampusActivityPhaseId): boolean;
  triggerShieldDeflect(): boolean;
  triggerTourStop(stopIndex: number): boolean;
  dispose(): void;
}

const MASTER_ACTIVE_GAIN = 0.17;
const ROOM_NOISE_SECONDS = 2.0;

const PHASE_BELL_VOICINGS: Record<CampusActivityPhaseId, readonly number[]> = {
  lecture_brief: [293.66, 440.0, 659.25], // Oxford D4 scholarly major-9
  live_qa: [329.63, 493.88, 659.25], // E4 bright inquiry triad
  lab_demo: [369.99, 554.37, 739.99], // F#4 quantum resonance
  honors_award: [293.66, 440.0, 587.33, 739.99], // Ceremonial D-major carillon peal
};

const TOUR_STOP_TONES: readonly number[] = [329.63, 392.0, 440.0, 587.33];

function resolveDefaultAudioContextCtor(): (new () => AudioContextLike) | null {
  if (typeof window === 'undefined') return null;
  const win = window as unknown as {
    AudioContext?: new () => AudioContextLike;
    webkitAudioContext?: new () => AudioContextLike;
  };
  return win.AudioContext ?? win.webkitAudioContext ?? null;
}

function createDefaultAudioContext(): AudioContextLike | null {
  const Ctor = resolveDefaultAudioContextCtor();
  if (!Ctor) return null;
  try {
    return new Ctor();
  } catch {
    return null;
  }
}

/** Deterministic PRNG for warm library room-tone & parchment sweep buffers. */
function fillBrownishNoise(buffer: Float32Array, seed = 1877): void {
  let state = seed >>> 0;
  let last = 0;
  for (let i = 0; i < buffer.length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    const white = (state / 4294967295) * 2 - 1;
    last = (last + 0.045 * white) / 1.045;
    buffer[i] = Math.max(-1, Math.min(1, last * 2.6));
  }
}

function fillCrispNoise(buffer: Float32Array, seed = 4099): void {
  let state = seed >>> 0;
  for (let i = 0; i < buffer.length; i += 1) {
    state = (state * 1664525 + 1013904223) >>> 0;
    buffer[i] = (state / 4294967295) * 2 - 1;
  }
}

function setParamSmooth(param: AudioParamLike, value: number, now: number, tc = 0.04): void {
  if (param.cancelScheduledValues) {
    param.cancelScheduledValues(now);
  }
  if (param.setTargetAtTime) {
    param.setTargetAtTime(value, now, tc);
  } else {
    param.value = value;
  }
}

export function createAtriumAudioFoley(
  options: AtriumAudioFoleyOptions = {},
): AtriumAudioFoleyController {
  const factory = options.audioContextFactory ?? createDefaultAudioContext;
  const eventTarget: EventTargetLike | null =
    options.eventTarget !== undefined
      ? options.eventTarget
      : typeof window !== 'undefined'
        ? window
        : null;
  const docRef: DocumentLike | null =
    options.documentRef !== undefined
      ? options.documentRef
      : typeof document !== 'undefined'
        ? document
        : null;
  const tickIntervalMs = Math.max(400, options.astrolabeTickIntervalMs ?? 1850);

  let enabled = false;
  let disposed = false;
  let externalPaused = false;
  let bgWebglPaused = false;
  let docHidden = docRef ? Boolean(docRef.hidden) : false;
  let lastCue: AtriumFoleyCueType = 'none';
  let astrolabeTickToggle = false;

  let ctx: AudioContextLike | null = null;
  let masterGain: GainNodeLike | null = null;
  let roomSource: AudioBufferSourceNodeLike | null = null;
  let droneOscA: OscillatorNodeLike | null = null;
  let droneOscB: OscillatorNodeLike | null = null;
  let droneLfo: OscillatorNodeLike | null = null;
  let crispNoiseBuffer: AudioBufferLike | null = null;
  let tickTimerId: ReturnType<typeof setInterval> | null = null;

  const computeIsSilenced = (): boolean =>
    disposed || !enabled || externalPaused || bgWebglPaused || docHidden;

  const stopTickLoop = (): void => {
    if (tickTimerId !== null) {
      clearInterval(tickTimerId);
      tickTimerId = null;
    }
  };

  const scheduleAstrolabeTick = (): void => {
    if (!ctx || !masterGain || computeIsSilenced()) return;
    try {
      const now = ctx.currentTime;
      const osc = ctx.createOscillator();
      const filter = ctx.createBiquadFilter();
      const env = ctx.createGain();

      astrolabeTickToggle = !astrolabeTickToggle;
      osc.type = 'triangle';
      const freq = astrolabeTickToggle ? 2480 : 2120;
      if (osc.frequency.setValueAtTime) {
        osc.frequency.setValueAtTime(freq, now);
        osc.frequency.exponentialRampToValueAtTime?.(freq * 0.72, now + 0.022);
      } else {
        osc.frequency.value = freq;
      }

      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = 6.5;

      env.gain.value = 0.0001;
      env.gain.setValueAtTime?.(0.0001, now);
      env.gain.linearRampToValueAtTime?.(0.024, now + 0.003);
      env.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.026);

      osc.connect(filter);
      filter.connect(env);
      env.connect(masterGain);
      osc.start(now);
      osc.stop(now + 0.032);
      lastCue = 'astrolabe_tick';
    } catch {
      // Ignore audio scheduling errors in constrained browsers
    }
  };

  const startTickLoop = (): void => {
    if (tickTimerId !== null || computeIsSilenced()) return;
    tickTimerId = setInterval(scheduleAstrolabeTick, tickIntervalMs);
  };

  const syncAudibility = (): void => {
    if (!ctx || !masterGain) {
      stopTickLoop();
      return;
    }
    const silenced = computeIsSilenced();
    const now = ctx.currentTime;
    if (silenced) {
      stopTickLoop();
      setParamSmooth(masterGain.gain, 0.0, now, 0.02);
      try {
        if (ctx.state === 'running') {
          void ctx.suspend?.();
        }
      } catch {
        // Ignore suspend errors
      }
    } else {
      try {
        if (ctx.state === 'suspended') {
          void ctx.resume?.();
        }
      } catch {
        // Ignore resume errors
      }
      setParamSmooth(masterGain.gain, MASTER_ACTIVE_GAIN, now, 0.08);
      startTickLoop();
    }
  };

  const ensureAudioGraph = (): boolean => {
    if (disposed) return false;
    if (ctx && masterGain) return true;

    const created = factory();
    if (!created) return false;

    try {
      ctx = created;
      const sampleRate = Math.max(8000, created.sampleRate || 44100);

      masterGain = created.createGain();
      masterGain.gain.value = 0;
      masterGain.connect(created.destination);

      // 1. Tranquil Oxford Stone Library Room Resonance (looping filtered warm noise)
      const roomLen = Math.floor(sampleRate * ROOM_NOISE_SECONDS);
      const roomBuf = created.createBuffer(1, roomLen, sampleRate);
      fillBrownishNoise(roomBuf.getChannelData(0), 1877);

      const roomSrc = created.createBufferSource();
      roomSrc.buffer = roomBuf;
      roomSrc.loop = true;

      const roomFilter = created.createBiquadFilter();
      roomFilter.type = 'bandpass';
      roomFilter.frequency.value = 210;
      roomFilter.Q.value = 0.85;

      const roomGain = created.createGain();
      roomGain.gain.value = 0.14;

      roomSrc.connect(roomFilter);
      roomFilter.connect(roomGain);
      roomGain.connect(masterGain);
      roomSrc.start(created.currentTime);
      roomSource = roomSrc;

      // 2. Warm Quantum Atrium Harmonic Bed (D3 + A3 gentle breathing fifth)
      const droneFilter = created.createBiquadFilter();
      droneFilter.type = 'lowpass';
      droneFilter.frequency.value = 420;
      droneFilter.Q.value = 0.7;

      const droneGain = created.createGain();
      droneGain.gain.value = 0.075;

      const oscA = created.createOscillator();
      oscA.type = 'sine';
      oscA.frequency.value = 146.83; // D3

      const oscB = created.createOscillator();
      oscB.type = 'sine';
      oscB.frequency.value = 220.0; // A3

      const lfo = created.createOscillator();
      lfo.type = 'sine';
      lfo.frequency.value = 0.12;
      const lfoDepth = created.createGain();
      lfoDepth.gain.value = 0.018;
      lfo.connect(lfoDepth);
      lfoDepth.connect(droneGain.gain);

      oscA.connect(droneFilter);
      oscB.connect(droneFilter);
      droneFilter.connect(droneGain);
      droneGain.connect(masterGain);

      const t0 = created.currentTime;
      oscA.start(t0);
      oscB.start(t0);
      lfo.start(t0);
      droneOscA = oscA;
      droneOscB = oscB;
      droneLfo = lfo;

      // Pre-build reusable crisp noise buffer for soft page-turn & chalk telemetry sweeps
      const sweepBuf = created.createBuffer(1, Math.floor(sampleRate * 0.25), sampleRate);
      fillCrispNoise(sweepBuf.getChannelData(0), 4099);
      crispNoiseBuffer = sweepBuf;

      return true;
    } catch {
      ctx = null;
      masterGain = null;
      return false;
    }
  };

  const playBellNote = (baseFreq: number, offsetSec: number, gainPeak: number, decaySec: number): void => {
    if (!ctx || !masterGain) return;
    const now = ctx.currentTime + offsetSec;
    // Authentic cast-bronze collegiate bell partial ratios: prime, octave, minor third, quint
    const partials: ReadonlyArray<readonly [number, number]> = [
      [1.0, 1.0],
      [2.0, 0.36],
      [2.4, 0.16],
      [3.0, 0.11],
    ];
    for (const [ratio, weight] of partials) {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.value = baseFreq * ratio;

      const peak = Math.max(0.0005, gainPeak * weight);
      env.gain.value = 0.0001;
      env.gain.setValueAtTime?.(0.0001, now);
      env.gain.linearRampToValueAtTime?.(peak, now + 0.014);
      env.gain.exponentialRampToValueAtTime?.(0.0001, now + decaySec / Math.sqrt(ratio));

      osc.connect(env);
      env.connect(masterGain);
      osc.start(now);
      osc.stop(now + decaySec + 0.05);
    }
  };

  const playPageSweep = (accentHz = 1046.5): boolean => {
    if (!ctx || !masterGain || !crispNoiseBuffer || computeIsSilenced()) return false;
    try {
      const now = ctx.currentTime;
      const src = ctx.createBufferSource();
      src.buffer = crispNoiseBuffer;
      src.loop = false;

      const filter = ctx.createBiquadFilter();
      filter.type = 'bandpass';
      filter.Q.value = 1.65;
      filter.frequency.value = 950;
      filter.frequency.setValueAtTime?.(950, now);
      filter.frequency.exponentialRampToValueAtTime?.(2400, now + 0.075);
      filter.frequency.exponentialRampToValueAtTime?.(1180, now + 0.165);

      const env = ctx.createGain();
      env.gain.value = 0.0001;
      env.gain.setValueAtTime?.(0.0001, now);
      env.gain.linearRampToValueAtTime?.(0.18, now + 0.032);
      env.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.17);

      src.connect(filter);
      filter.connect(env);
      env.connect(masterGain);
      src.start(now);
      src.stop(now + 0.19);

      // Subtle chalk/telemetry harmonic shimmer
      const shimmer = ctx.createOscillator();
      const shimmerEnv = ctx.createGain();
      shimmer.type = 'sine';
      shimmer.frequency.value = accentHz;
      shimmer.frequency.setValueAtTime?.(accentHz, now);
      shimmer.frequency.exponentialRampToValueAtTime?.(accentHz * 1.25, now + 0.13);

      shimmerEnv.gain.value = 0.0001;
      shimmerEnv.gain.setValueAtTime?.(0.0001, now);
      shimmerEnv.gain.linearRampToValueAtTime?.(0.045, now + 0.02);
      shimmerEnv.gain.exponentialRampToValueAtTime?.(0.0001, now + 0.16);

      shimmer.connect(shimmerEnv);
      shimmerEnv.connect(masterGain);
      shimmer.start(now);
      shimmer.stop(now + 0.18);
      return true;
    } catch {
      return false;
    }
  };

  const onPauseBgWebgl = (ev: Event) => {
    const detail = (ev as CustomEvent<{ paused?: boolean }>).detail;
    bgWebglPaused = Boolean(detail?.paused);
    syncAudibility();
  };

  const onVisibilityChange = () => {
    docHidden = docRef ? Boolean(docRef.hidden) : false;
    syncAudibility();
  };

  eventTarget?.addEventListener('tvt:pause-bg-webgl', onPauseBgWebgl as EventListener);
  docRef?.addEventListener('visibilitychange', onVisibilityChange);

  const checkSupported = (): boolean => {
    if (options.audioContextFactory) return true;
    return resolveDefaultAudioContextCtor() !== null;
  };

  return {
    isSupported: checkSupported,
    isEnabled: () => enabled && !disposed,
    isSilenced: computeIsSilenced,
    hasAudioContext: () => ctx !== null,
    getLastCue: () => lastCue,

    setEnabled(nextEnabled: boolean): boolean {
      if (disposed) return false;
      const want = Boolean(nextEnabled);
      if (!want) {
        enabled = false;
        syncAudibility();
        return false;
      }
      const ready = ensureAudioGraph();
      if (!ready) {
        enabled = false;
        return false;
      }
      enabled = true;
      syncAudibility();
      // Gentle welcome chime confirming opt-in
      if (!computeIsSilenced()) {
        playBellNote(440.0, 0, 0.14, 0.75);
        playPageSweep(880);
        lastCue = 'phase_chime';
      }
      return true;
    },

    toggle(): boolean {
      return this.setEnabled(!enabled);
    },

    setExternalPaused(paused: boolean): void {
      if (disposed) return;
      externalPaused = Boolean(paused);
      syncAudibility();
    },

    triggerPageSweep(): boolean {
      if (!playPageSweep(987.77)) return false;
      lastCue = 'page_sweep';
      return true;
    },

    triggerPhaseChime(phase: CampusActivityPhaseId): boolean {
      if (!ctx || !masterGain || computeIsSilenced()) return false;
      try {
        const notes = PHASE_BELL_VOICINGS[phase] ?? PHASE_BELL_VOICINGS.lecture_brief;
        const stagger = phase === 'honors_award' ? 0.095 : 0.045;
        notes.forEach((freq, idx) => {
          playBellNote(freq, idx * stagger, 0.12, phase === 'honors_award' ? 1.45 : 1.05);
        });
        playPageSweep(notes[notes.length - 1] ?? 880);
        lastCue = 'phase_chime';
        return true;
      } catch {
        return false;
      }
    },

    triggerShieldDeflect(): boolean {
      if (!ctx || !masterGain || computeIsSilenced()) return false;
      try {
        playBellNote(587.33, 0, 0.14, 0.65);
        playBellNote(880.0, 0.035, 0.1, 0.52);
        lastCue = 'shield_deflect';
        return true;
      } catch {
        return false;
      }
    },

    triggerTourStop(stopIndex: number): boolean {
      if (!ctx || !masterGain || computeIsSilenced()) return false;
      try {
        const idx = ((Math.trunc(stopIndex) % TOUR_STOP_TONES.length) + TOUR_STOP_TONES.length) % TOUR_STOP_TONES.length;
        const base = TOUR_STOP_TONES[idx] ?? 440;
        playPageSweep(base * 2);
        playBellNote(base, 0.03, 0.11, 0.95);
        lastCue = 'tour_glide';
        return true;
      } catch {
        return false;
      }
    },

    dispose(): void {
      if (disposed) return;
      disposed = true;
      enabled = false;
      stopTickLoop();
      eventTarget?.removeEventListener('tvt:pause-bg-webgl', onPauseBgWebgl as EventListener);
      docRef?.removeEventListener('visibilitychange', onVisibilityChange);

      try {
        roomSource?.stop();
      } catch {
        // Ignore stop errors
      }
      try {
        droneOscA?.stop();
        droneOscB?.stop();
        droneLfo?.stop();
      } catch {
        // Ignore stop errors
      }
      try {
        masterGain?.disconnect?.();
      } catch {
        // Ignore disconnect errors
      }
      try {
        if (ctx && ctx.state !== 'closed') {
          void ctx.close?.();
        }
      } catch {
        // Ignore close errors
      }
      roomSource = null;
      droneOscA = null;
      droneOscB = null;
      droneLfo = null;
      crispNoiseBuffer = null;
      masterGain = null;
      ctx = null;
    },
  };
}
