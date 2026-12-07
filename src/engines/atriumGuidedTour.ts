import type { BilingualCopy, CampusActivityPhaseId } from './campusActivityDirector';

export type Vec3Tuple = readonly [number, number, number];

export interface MutableVec3Like {
  x: number;
  y: number;
  z: number;
  set(x: number, y: number, z: number): unknown;
}

export type AtriumTourStopId =
  | 'fellow_lectern'
  | 'orrery_quantum_sphere'
  | 'colonnade_mastery_pillars'
  | 'oxford_atrium_overview';

export type TourCancelReason =
  | 'none'
  | 'manual_drag'
  | 'manual_wheel'
  | 'view_override'
  | 'user_stop';

export interface AtriumTourStopSpec {
  readonly id: AtriumTourStopId;
  readonly index: 0 | 1 | 2 | 3;
  readonly code: '01' | '02' | '03' | '04';
  readonly title: BilingualCopy;
  readonly shortLabel: BilingualCopy;
  readonly cameraPos: Vec3Tuple;
  readonly target: Vec3Tuple;
  readonly glideSec: number;
  readonly dwellSec: number;
  readonly suggestedPhase: CampusActivityPhaseId;
}

export interface AtriumGuidedTourState {
  readonly active: boolean;
  readonly stopIndex: 0 | 1 | 2 | 3;
  readonly stopId: AtriumTourStopId;
  readonly segmentElapsedSec: number;
  readonly fromPos: Vec3Tuple;
  readonly fromTarget: Vec3Tuple;
  readonly lastCancelReason: TourCancelReason;
}

export interface SphericalOffset {
  radius: number;
  theta: number;
  phi: number;
}

export const ATRIUM_TOUR_STOPS: readonly AtriumTourStopSpec[] = [
  {
    id: 'fellow_lectern',
    index: 0,
    code: '01',
    title: {
      en: '01 Academic Fellow & Lecture Console',
      vi: '01 Giáo Sư & Bục Giảng Quỹ Đạo',
    },
    shortLabel: {
      en: 'Fellow & Console',
      vi: 'Giáo Sư & Bục Giảng',
    },
    cameraPos: [1.85, 3.45, 11.45],
    target: [-0.15, 1.85, 5.45],
    glideSec: 1.35,
    dwellSec: 3.8,
    suggestedPhase: 'lecture_brief',
  },
  {
    id: 'orrery_quantum_sphere',
    index: 1,
    code: '02',
    title: {
      en: '02 Brass Orrery & Quantum Knowledge Sphere',
      vi: '02 Quả Cầu Tri Thức & Khiên AST',
    },
    shortLabel: {
      en: 'Quantum Sphere',
      vi: 'Quả Cầu Tri Thức',
    },
    cameraPos: [-5.45, 4.35, 10.25],
    target: [0.35, 1.95, 2.85],
    glideSec: 2.15,
    dwellSec: 3.8,
    suggestedPhase: 'lab_demo',
  },
  {
    id: 'colonnade_mastery_pillars',
    index: 2,
    code: '03',
    title: {
      en: '03 Arched Colonnade & Mastery Pillars',
      vi: '03 Hàng Cột Oxford & 4 Tầng Cloud',
    },
    shortLabel: {
      en: 'Colonnade Pillars',
      vi: 'Hàng Cột Oxford',
    },
    cameraPos: [8.35, 5.35, 9.65],
    target: [0.45, 1.65, -0.35],
    glideSec: 2.2,
    dwellSec: 3.8,
    suggestedPhase: 'live_qa',
  },
  {
    id: 'oxford_atrium_overview',
    index: 3,
    code: '04',
    title: {
      en: '04 Full Oxford Atrium Overview',
      vi: '04 Toàn Cảnh Atrium Oxford',
    },
    shortLabel: {
      en: 'Atrium Overview',
      vi: 'Toàn Cảnh Atrium',
    },
    cameraPos: [0.25, 7.65, 16.4],
    target: [0.0, 1.45, 1.85],
    glideSec: 2.2,
    dwellSec: 4.0,
    suggestedPhase: 'honors_award',
  },
] as const;

export const DEFAULT_ATRIUM_OVERVIEW_POS: Vec3Tuple = [0.25, 7.65, 16.4];
export const DEFAULT_ATRIUM_OVERVIEW_TARGET: Vec3Tuple = [0.0, 1.45, 1.85];

const EPSILON = 1e-6;
const MIN_POLAR = 0.14;
const MAX_POLAR = Math.PI * 0.49;

// Pre-allocated scratch structs for zero-allocation rAF sampling
const scratchFromSph: SphericalOffset = { radius: 1, theta: 0, phi: 1 };
const scratchToSph: SphericalOffset = { radius: 1, theta: 0, phi: 1 };

function clamp01(t: number): number {
  if (!Number.isFinite(t)) return 0;
  return t < 0 ? 0 : t > 1 ? 1 : t;
}

function normalizeStopIndex(index: number): 0 | 1 | 2 | 3 {
  const len = ATRIUM_TOUR_STOPS.length;
  const wrapped = ((Math.trunc(Number.isFinite(index) ? index : 0) % len) + len) % len;
  return wrapped as 0 | 1 | 2 | 3;
}

/**
 * Quintic C2 smoothstep (Ken Perlin smootherstep):
 * f(0)=0, f(1)=1, f'(0)=f'(1)=0, f''(0)=f''(1)=0.
 */
export function smoothstepC2(t: number): number {
  const u = clamp01(t);
  return u * u * u * (u * (u * 6 - 15) + 10);
}

/** First derivative of smoothstepC2: 30 t^2 (t - 1)^2 (zero velocity jumps). */
export function smoothstepC2Derivative(t: number): number {
  const u = clamp01(t);
  const oneMinus = 1 - u;
  return 30 * u * u * oneMinus * oneMinus;
}

/** Second derivative of smoothstepC2: 60 t (2 t^2 - 3 t + 1) (zero acceleration jumps). */
export function smoothstepC2SecondDerivative(t: number): number {
  const u = clamp01(t);
  return 60 * u * (2 * u * u - 3 * u + 1);
}

/** Shortest signed angular delta in [-PI, PI] so spherical glides never spin backward. */
export function shortestAngleDelta(fromRad: number, toRad: number): number {
  let diff = (toRad - fromRad) % (Math.PI * 2);
  if (diff > Math.PI) diff -= Math.PI * 2;
  if (diff < -Math.PI) diff += Math.PI * 2;
  return diff;
}

export function cartesianToSphericalOffset(
  pos: Vec3Tuple,
  target: Vec3Tuple,
  out: SphericalOffset,
): SphericalOffset {
  const dx = pos[0] - target[0];
  const dy = pos[1] - target[1];
  const dz = pos[2] - target[2];
  const r = Math.max(EPSILON, Math.hypot(dx, dy, dz));
  const cosPhi = Math.max(-1, Math.min(1, dy / r));
  out.radius = r;
  out.theta = Math.atan2(dx, dz);
  out.phi = Math.max(MIN_POLAR, Math.min(MAX_POLAR, Math.acos(cosPhi)));
  return out;
}

export function getAtriumTourStop(index: number): AtriumTourStopSpec {
  return ATRIUM_TOUR_STOPS[normalizeStopIndex(index)]!;
}

export function createInitialTourState(): AtriumGuidedTourState {
  const first = ATRIUM_TOUR_STOPS[0]!;
  return {
    active: false,
    stopIndex: 0,
    stopId: first.id,
    segmentElapsedSec: 0,
    fromPos: DEFAULT_ATRIUM_OVERVIEW_POS,
    fromTarget: DEFAULT_ATRIUM_OVERVIEW_TARGET,
    lastCancelReason: 'none',
  };
}

export function startGuidedTour(
  fromPos: Vec3Tuple = DEFAULT_ATRIUM_OVERVIEW_POS,
  fromTarget: Vec3Tuple = DEFAULT_ATRIUM_OVERVIEW_TARGET,
  stopIndex = 0,
): AtriumGuidedTourState {
  const idx = normalizeStopIndex(stopIndex);
  const stop = ATRIUM_TOUR_STOPS[idx]!;
  return {
    active: true,
    stopIndex: idx,
    stopId: stop.id,
    segmentElapsedSec: 0,
    fromPos: [fromPos[0], fromPos[1], fromPos[2]],
    fromTarget: [fromTarget[0], fromTarget[1], fromTarget[2]],
    lastCancelReason: 'none',
  };
}

export function jumpToTourStop(
  _state: AtriumGuidedTourState,
  stopIndex: number,
  currentPos: Vec3Tuple,
  currentTarget: Vec3Tuple,
): AtriumGuidedTourState {
  return startGuidedTour(currentPos, currentTarget, stopIndex);
}

export function cancelGuidedTour(
  state: AtriumGuidedTourState,
  reason: Exclude<TourCancelReason, 'none'> = 'user_stop',
): AtriumGuidedTourState {
  if (!state.active && state.lastCancelReason === reason) {
    return state;
  }
  return {
    ...state,
    active: false,
    lastCancelReason: reason,
  };
}

export function advanceGuidedTour(
  state: AtriumGuidedTourState,
  dtSec: number,
): { state: AtriumGuidedTourState; stopChanged: boolean } {
  if (!state.active || !Number.isFinite(dtSec) || dtSec <= 0) {
    return { state, stopChanged: false };
  }

  let curStopIdx = state.stopIndex;
  let elapsed = state.segmentElapsedSec + Math.min(dtSec, 30);
  let fromPos = state.fromPos;
  let fromTarget = state.fromTarget;
  let stopChanged = false;

  let guard = 0;
  while (guard < 8) {
    const spec = ATRIUM_TOUR_STOPS[curStopIdx]!;
    const totalSegment = spec.glideSec + spec.dwellSec;
    if (elapsed < totalSegment) break;
    elapsed -= totalSegment;
    fromPos = spec.cameraPos;
    fromTarget = spec.target;
    curStopIdx = normalizeStopIndex(curStopIdx + 1);
    stopChanged = true;
    guard += 1;
  }

  const nextSpec = ATRIUM_TOUR_STOPS[curStopIdx]!;
  return {
    stopChanged,
    state: {
      active: true,
      stopIndex: curStopIdx,
      stopId: nextSpec.id,
      segmentElapsedSec: elapsed,
      fromPos,
      fromTarget,
      lastCancelReason: 'none',
    },
  };
}

/**
 * Zero-allocation C2 smoothstep spherical-orbit + lookAt target camera sampler.
 * During glide: interpolates target + spherical (radius, azimuth, polar) smoothly.
 * During dwell: holds target with a delicate sinusoidal architectural parallax breathe.
 */
export function sampleGuidedTourPose(
  state: AtriumGuidedTourState,
  outPos: MutableVec3Like,
  outTarget: MutableVec3Like,
): void {
  const spec = ATRIUM_TOUR_STOPS[state.stopIndex]!;
  const glideSec = Math.max(0.1, spec.glideSec);
  const rawU = clamp01(state.segmentElapsedSec / glideSec);
  const ease = smoothstepC2(rawU);

  const tx = state.fromTarget[0] + (spec.target[0] - state.fromTarget[0]) * ease;
  const ty = state.fromTarget[1] + (spec.target[1] - state.fromTarget[1]) * ease;
  const tz = state.fromTarget[2] + (spec.target[2] - state.fromTarget[2]) * ease;
  outTarget.set(tx, ty, tz);

  cartesianToSphericalOffset(state.fromPos, state.fromTarget, scratchFromSph);
  cartesianToSphericalOffset(spec.cameraPos, spec.target, scratchToSph);

  const deltaTheta = shortestAngleDelta(scratchFromSph.theta, scratchToSph.theta);
  const radius = scratchFromSph.radius + (scratchToSph.radius - scratchFromSph.radius) * ease;
  let theta = scratchFromSph.theta + deltaTheta * ease;
  let phi = scratchFromSph.phi + (scratchToSph.phi - scratchFromSph.phi) * ease;

  // Delicate architectural Steadicam micro-parallax during dwell (zero velocity discontinuity)
  if (state.segmentElapsedSec > glideSec) {
    const dwellT = state.segmentElapsedSec - glideSec;
    const dwellFade = smoothstepC2(Math.min(1, dwellT / 0.8));
    theta += Math.sin(dwellT * 0.75) * 0.042 * dwellFade;
    phi = Math.max(MIN_POLAR, Math.min(MAX_POLAR, phi + Math.sin(dwellT * 0.55) * 0.012 * dwellFade));
  }

  const sinPhi = Math.sin(phi);
  const px = tx + radius * sinPhi * Math.sin(theta);
  const py = Math.max(1.15, ty + radius * Math.cos(phi));
  const pz = tz + radius * sinPhi * Math.cos(theta);
  outPos.set(px, py, pz);
}
