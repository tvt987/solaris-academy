/// <reference types="vite/client" />
import { describe, expect, it, vi } from 'vitest';
import {
  createAtriumAudioFoley,
  type AudioBufferLike,
  type AudioBufferSourceNodeLike,
  type AudioContextLike,
  type AudioParamLike,
  type BiquadFilterNodeLike,
  type DocumentLike,
  type EventTargetLike,
  type GainNodeLike,
  type OscillatorNodeLike,
} from '../atriumAudioFoley';
import {
  ATRIUM_TOUR_STOPS,
  advanceGuidedTour,
  cancelGuidedTour,
  createInitialTourState,
  getAtriumTourStop,
  jumpToTourStop,
  sampleGuidedTourPose,
  shortestAngleDelta,
  smoothstepC2,
  smoothstepC2Derivative,
  smoothstepC2SecondDerivative,
  startGuidedTour,
} from '../atriumGuidedTour';
import { resolveAtriumRenderBudget } from '../../graphics/oxfordAtriumStageRuntime';

const PROD_SOURCES = import.meta.glob<string>(
  ['../../**/*.ts', '../../**/*.tsx', '../../**/*.css', '!../../**/*.test.ts'],
  { query: '?raw', eager: true, import: 'default' },
);

async function readRootFile(relativePath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readFileSync: (path: URL, encoding: 'utf-8') => string;
  };
  return fsMod.readFileSync(new URL(relativePath, import.meta.url), 'utf-8');
}

function findSource(suffix: string): string {
  return Object.entries(PROD_SOURCES).find(([k]) => k.endsWith(suffix))?.[1] ?? '';
}

class MockEventHub implements EventTargetLike {
  private readonly listeners = new Map<string, Set<EventListener>>();

  addEventListener(type: string, listener: EventListener): void {
    const set = this.listeners.get(type) ?? new Set<EventListener>();
    set.add(listener);
    this.listeners.set(type, set);
  }

  removeEventListener(type: string, listener: EventListener): void {
    this.listeners.get(type)?.delete(listener);
  }

  emit(type: string, detail?: unknown): void {
    const ev = { type, detail } as unknown as Event;
    for (const fn of this.listeners.get(type) ?? []) {
      fn(ev);
    }
  }

  listenerCount(type: string): number {
    return this.listeners.get(type)?.size ?? 0;
  }
}

class MockDocumentHub extends MockEventHub implements DocumentLike {
  hidden = false;
}

function createMockAudioContext() {
  const makeParam = (initial = 0): AudioParamLike => ({
    value: initial,
    setValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    linearRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    exponentialRampToValueAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    setTargetAtTime: vi.fn((v: number) => {
      param.value = v;
    }),
    cancelScheduledValues: vi.fn(),
  });
  let param: AudioParamLike;
  const createParam = (initial = 0): AudioParamLike => {
    param = makeParam(initial);
    return param;
  };

  let state: 'running' | 'suspended' | 'closed' = 'running';
  const gains: GainNodeLike[] = [];
  const oscillators: OscillatorNodeLike[] = [];
  const sources: AudioBufferSourceNodeLike[] = [];
  const filters: BiquadFilterNodeLike[] = [];

  const resume = vi.fn(() => {
    if (state === 'suspended') state = 'running';
  });
  const suspend = vi.fn(() => {
    if (state === 'running') state = 'suspended';
  });
  const close = vi.fn(() => {
    state = 'closed';
  });

  const ctx: AudioContextLike = {
    get currentTime() {
      return 1.25;
    },
    sampleRate: 44100,
    get state() {
      return state;
    },
    destination: { connect: vi.fn(), disconnect: vi.fn() },
    createGain() {
      const g: GainNodeLike = {
        gain: createParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      gains.push(g);
      return g;
    },
    createOscillator() {
      const o: OscillatorNodeLike = {
        type: 'sine',
        frequency: createParam(440),
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      oscillators.push(o);
      return o;
    },
    createBiquadFilter() {
      const f: BiquadFilterNodeLike = {
        type: 'bandpass',
        frequency: createParam(220),
        Q: createParam(1),
        connect: vi.fn(),
        disconnect: vi.fn(),
      };
      filters.push(f);
      return f;
    },
    createBuffer(_ch: number, len: number): AudioBufferLike {
      const data = new Float32Array(len);
      return {
        getChannelData: () => data,
      };
    },
    createBufferSource() {
      const s: AudioBufferSourceNodeLike = {
        buffer: null,
        loop: false,
        connect: vi.fn(),
        disconnect: vi.fn(),
        start: vi.fn(),
        stop: vi.fn(),
      };
      sources.push(s);
      return s;
    },
    resume,
    suspend,
    close,
  };

  return { ctx, gains, oscillators, sources, filters, resume, suspend, close };
}

describe('Wave 19F — Bundle/Preload Hygiene, Render Budget & React Concurrency', () => {
  it('1. excludes lazy docs, workbench, three & postprocessing from modulePreload and pins preload-helper in react', async () => {
    const viteCfg = await readRootFile('../../../vite.config.ts');
    expect(viteCfg).toContain('resolveDependencies');
    expect(viteCfg).toContain('workbench-deep');
    expect(viteCfg).toContain('ProjectDocsDrawer');
    expect(viteCfg).toContain('three-postprocessing');
    expect(viteCfg).toContain('postprocessing');
    expect(viteCfg).toContain("vite/preload-helper");

    const stageSrc = findSource('SystemTopology3DStage.tsx');
    expect(stageSrc).toContain("import('../graphics/oxfordAtriumStageRuntime')");
    expect(stageSrc).not.toMatch(/import\s*\{[^}]*mountOxfordAtriumStage[^}]*\}\s*from/);
  });

  it('2. clamps shadow maps <=1024 on GPU, enforces 512 BasicShadowMap on SwiftShader, and gates lazy bloom', () => {
    const discrete = resolveAtriumRenderBudget(false, false);
    expect(discrete.renderTier).toBe('high-gpu');
    expect(discrete.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(discrete.shadowMapType).toBe('PCFSoftShadowMap');
    expect(discrete.enableLazyBloom).toBe(true);

    const integrated = resolveAtriumRenderBudget(false, true);
    expect(integrated.shadowMapSize).toBeLessThanOrEqual(1024);
    expect(integrated.enableLazyBloom).toBe(false);

    const swift = resolveAtriumRenderBudget(true, false);
    expect(swift.renderTier).toBe('balanced-swiftshader');
    expect(swift.shadowMapSize).toBe(512);
    expect(swift.shadowMapType).toBe('BasicShadowMap');
    expect(swift.enableLazyBloom).toBe(false);

    const runtimeSrc = findSource('oxfordAtriumStageRuntime.ts');
    expect(runtimeSrc).toContain('THREE.BasicShadowMap');
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/EffectComposer.js')");
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/UnrealBloomPass.js')");
    expect(runtimeSrc).toContain("import('three/examples/jsm/postprocessing/OutputPass.js')");
    expect(runtimeSrc).not.toMatch(/^import\s+.*EffectComposer/m);
    expect(runtimeSrc).not.toMatch(/^import\s+.*UnrealBloomPass/m);
  });

  it('3. enforces useDeferredValue + startTransition across App, Stage, Flashcards, Catalog & SystemDesign', () => {
    for (const file of [
      'App.tsx',
      'SystemTopology3DStage.tsx',
      'FlashcardTrainer.tsx',
      'CatalogSection.tsx',
      'SystemDesignCapacityLab.tsx',
    ]) {
      const src = findSource(file);
      expect(src, `${file} must use useDeferredValue`).toContain('useDeferredValue');
      expect(src, `${file} must use startTransition`).toContain('startTransition');
    }
  });

  it('4. guarantees zero PointLights, zero backdrop-filter, zero external audio URLs, and zero UI emojis', () => {
    const emojiRe = /[\u2600-\u27BF\u{1F300}-\u{1FAFF}]/u;
    const extAudioRe = /https?:\/\/[^\s'"]+\.(mp3|wav|ogg|m4a|flac)/i;
    for (const [file, content] of Object.entries(PROD_SOURCES)) {
      const stripped = content
        .replace(/\/\*[\s\S]*?\*\//g, '')
        .replace(/^\s*\/\/.*$/gm, '');
      expect(stripped, `PointLight forbidden in ${file}`).not.toMatch(/new\s+(?:THREE\.)?PointLight\s*\(/);
      expect(stripped, `backdrop-filter forbidden in ${file}`).not.toMatch(/backdrop-filter\s*:(?!\s*none)/i);
      expect(emojiRe.test(content), `UI emoji forbidden in ${file}`).toBe(false);
      expect(extAudioRe.test(content), `External audio URL forbidden in ${file}`).toBe(false);
    }
  });
});

describe('Wave 19F — 4-Stop Guided Cinematic Camera Tour (atriumGuidedTour.ts)', () => {
  it('5. exposes 4 bespoke bilingual Oxford Atrium viewpoints with valid choreography links', () => {
    expect(ATRIUM_TOUR_STOPS).toHaveLength(4);
    expect(ATRIUM_TOUR_STOPS.map((s) => s.code)).toEqual(['01', '02', '03', '04']);
    for (const stop of ATRIUM_TOUR_STOPS) {
      expect(stop.title.en.length).toBeGreaterThan(10);
      expect(stop.title.vi.length).toBeGreaterThan(10);
      expect(stop.glideSec).toBeGreaterThan(0.5);
      expect(stop.dwellSec).toBeGreaterThan(1.0);
      expect(stop.cameraPos[1]).toBeGreaterThan(1.5);
    }
    expect(getAtriumTourStop(4).index).toBe(0);
    expect(getAtriumTourStop(-1).index).toBe(3);
  });

  it('6. verifies C2 smoothstep continuity (f, f\', f\'\') and shortest-angle spherical wrap', () => {
    expect(smoothstepC2(0)).toBe(0);
    expect(smoothstepC2(0.5)).toBeCloseTo(0.5, 6);
    expect(smoothstepC2(1)).toBe(1);
    expect(smoothstepC2(-0.5)).toBe(0);
    expect(smoothstepC2(1.5)).toBe(1);

    // Zero velocity and zero acceleration at endpoints -> C2 smooth!
    expect(smoothstepC2Derivative(0)).toBeCloseTo(0, 6);
    expect(smoothstepC2Derivative(1)).toBeCloseTo(0, 6);
    expect(smoothstepC2SecondDerivative(0)).toBeCloseTo(0, 6);
    expect(smoothstepC2SecondDerivative(1)).toBeCloseTo(0, 6);

    // Monotonically increasing across [0, 1]
    let prev = -1;
    for (let i = 0; i <= 20; i += 1) {
      const cur = smoothstepC2(i / 20);
      expect(cur).toBeGreaterThanOrEqual(prev);
      prev = cur;
    }

    // Shortest angular delta across the +/-PI seam
    const d = shortestAngleDelta(Math.PI * 0.95, -Math.PI * 0.95);
    expect(Math.abs(d)).toBeCloseTo(Math.PI * 0.1, 4);
    expect(d).toBeGreaterThan(0);
  });

  it('7. glides smoothly into Stop 01, cycles all 4 stops, and cancels gracefully on drag/wheel', () => {
    const initial = createInitialTourState();
    expect(initial.active).toBe(false);

    const started = startGuidedTour([0.25, 7.65, 16.4], [0, 1.45, 1.85], 0);
    expect(started.active).toBe(true);
    expect(started.stopIndex).toBe(0);

    const outPos = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    };
    const outTarget = {
      x: 0,
      y: 0,
      z: 0,
      set(x: number, y: number, z: number) {
        this.x = x;
        this.y = y;
        this.z = z;
      },
    };

    const stop0 = ATRIUM_TOUR_STOPS[0]!;
    const arrived = advanceGuidedTour(started, stop0.glideSec);
    expect(arrived.stopChanged).toBe(false);
    sampleGuidedTourPose(arrived.state, outPos, outTarget);
    expect(outPos.x).toBeCloseTo(stop0.cameraPos[0], 2);
    expect(outPos.y).toBeCloseTo(stop0.cameraPos[1], 2);
    expect(outPos.z).toBeCloseTo(stop0.cameraPos[2], 2);
    expect(outTarget.x).toBeCloseTo(stop0.target[0], 2);
    expect(outTarget.y).toBeCloseTo(stop0.target[1], 2);
    expect(outTarget.z).toBeCloseTo(stop0.target[2], 2);

    // Advance past dwell -> smoothly enters Stop 02
    const toStop2 = advanceGuidedTour(arrived.state, stop0.dwellSec + 0.1);
    expect(toStop2.stopChanged).toBe(true);
    expect(toStop2.state.stopIndex).toBe(1);

    // Jump directly to Stop 03
    const jumped = jumpToTourStop(toStop2.state, 2, [outPos.x, outPos.y, outPos.z], [outTarget.x, outTarget.y, outTarget.z]);
    expect(jumped.active).toBe(true);
    expect(jumped.stopIndex).toBe(2);

    // Cancel on manual pointer drag
    const dragged = cancelGuidedTour(jumped, 'manual_drag');
    expect(dragged.active).toBe(false);
    expect(dragged.lastCancelReason).toBe('manual_drag');
    const frozen = advanceGuidedTour(dragged, 2.0);
    expect(frozen.state).toBe(dragged);
    expect(frozen.stopChanged).toBe(false);
  });
});

describe('Wave 19F — Opt-In Procedural Web Audio Oxford Atrium Foley (atriumAudioFoley.ts)', () => {
  it('8. stays muted by default, creates zero AudioContext pre-opt-in, and falls back safely if unavailable', () => {
    const nullFactory = vi.fn(() => null);
    const foley = createAtriumAudioFoley({
      audioContextFactory: nullFactory,
      eventTarget: null,
      documentRef: null,
    });

    expect(foley.isEnabled()).toBe(false);
    expect(foley.isSilenced()).toBe(true);
    expect(foley.hasAudioContext()).toBe(false);
    expect(nullFactory).not.toHaveBeenCalled();

    // Cues before opt-in are safe no-ops
    expect(foley.triggerPageSweep()).toBe(false);
    expect(foley.triggerPhaseChime('live_qa')).toBe(false);
    expect(foley.triggerShieldDeflect()).toBe(false);
    expect(foley.triggerTourStop(0)).toBe(false);

    // Attempting opt-in without AudioContext degrades cleanly with zero throws
    expect(foley.setEnabled(true)).toBe(false);
    expect(nullFactory).toHaveBeenCalledTimes(1);
    expect(foley.isEnabled()).toBe(false);
    foley.dispose();
  });

  it('9. synthesizes Oxford library foley on opt-in and auto-silences on pause, hidden tab & dispose', () => {
    const winHub = new MockEventHub();
    const docHub = new MockDocumentHub();
    const mock = createMockAudioContext();
    const factory = vi.fn(() => mock.ctx);

    const foley = createAtriumAudioFoley({
      audioContextFactory: factory,
      eventTarget: winHub,
      documentRef: docHub,
      astrolabeTickIntervalMs: 5000,
    });

    // Zero AudioContext before explicit click!
    expect(factory).not.toHaveBeenCalled();
    expect(foley.hasAudioContext()).toBe(false);

    // User clicks Sound: ON
    expect(foley.toggle()).toBe(true);
    expect(factory).toHaveBeenCalledTimes(1);
    expect(foley.hasAudioContext()).toBe(true);
    expect(foley.isEnabled()).toBe(true);
    expect(foley.isSilenced()).toBe(false);
    expect(mock.sources.length).toBeGreaterThanOrEqual(1); // room resonance + welcome sweep
    expect(mock.oscillators.length).toBeGreaterThanOrEqual(3); // D3/A3 drone + LFO + bell

    // Domain cues fire cleanly when enabled
    expect(foley.triggerPhaseChime('honors_award')).toBe(true);
    expect(foley.getLastCue()).toBe('phase_chime');
    expect(foley.triggerTourStop(1)).toBe(true);
    expect(foley.getLastCue()).toBe('tour_glide');
    expect(foley.triggerShieldDeflect()).toBe(true);
    expect(foley.getLastCue()).toBe('shield_deflect');
    expect(foley.triggerPageSweep()).toBe(true);
    expect(foley.getLastCue()).toBe('page_sweep');

    // Auto-silence immediately on tvt:pause-bg-webgl (Docs drawer open)
    winHub.emit('tvt:pause-bg-webgl', { paused: true });
    expect(foley.isSilenced()).toBe(true);
    expect(mock.suspend).toHaveBeenCalled();
    expect(foley.triggerPhaseChime('lab_demo')).toBe(false);

    // Resumes smoothly when Docs drawer closes
    winHub.emit('tvt:pause-bg-webgl', { paused: false });
    expect(foley.isSilenced()).toBe(false);
    expect(mock.resume).toHaveBeenCalled();

    // Auto-silence immediately on document.hidden visibilitychange
    docHub.hidden = true;
    docHub.emit('visibilitychange');
    expect(foley.isSilenced()).toBe(true);
    docHub.hidden = false;
    docHub.emit('visibilitychange');
    expect(foley.isSilenced()).toBe(false);

    // External pause (sim paused) silences cleanly
    foley.setExternalPaused(true);
    expect(foley.isSilenced()).toBe(true);
    foley.setExternalPaused(false);
    expect(foley.isSilenced()).toBe(false);

    // Dispose tears down listeners and closes AudioContext
    foley.dispose();
    expect(foley.isEnabled()).toBe(false);
    expect(foley.hasAudioContext()).toBe(false);
    expect(mock.close).toHaveBeenCalledTimes(1);
    expect(winHub.listenerCount('tvt:pause-bg-webgl')).toBe(0);
    expect(docHub.listenerCount('visibilitychange')).toBe(0);
  });
});
