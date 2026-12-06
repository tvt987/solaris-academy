export type CampusActivityPhaseId =
  | 'lecture_brief'
  | 'live_qa'
  | 'lab_demo'
  | 'honors_award';

export interface BilingualCopy {
  readonly en: string;
  readonly vi: string;
}

export interface CampusPhaseSpec {
  readonly id: CampusActivityPhaseId;
  readonly stepNumber: 1 | 2 | 3 | 4;
  readonly durationSec: number;
  readonly label: BilingualCopy;
  readonly shortLabel: BilingualCopy;
  readonly summary: BilingualCopy;
  readonly accentHex: string;
}

export interface CampusDirectorState {
  readonly phase: CampusActivityPhaseId;
  readonly autoCycle: boolean;
  readonly phaseElapsedSec: number;
  readonly transitionCount: number;
}

export type CampusDroneFocus = 'hologram' | 'qa_student' | 'podium';

export interface CampusChoreographyTargets {
  readonly phase: CampusActivityPhaseId;
  readonly professorHeadYaw: number;
  readonly professorTorsoYaw: number;
  readonly professorGestureEnergy: number;
  readonly professorApplause: number;
  readonly qaStudentIndex: number;
  readonly qaHandRaise: number;
  readonly studentLeanForward: number;
  readonly studentTypingEnergy: number;
  readonly studentApplause: number;
  readonly hologramScale: number;
  readonly hologramSpinSpeed: number;
  readonly hologramRingSpread: number;
  readonly qaArcIntensity: number;
  readonly laurelGlowIntensity: number;
  readonly droneFocus: CampusDroneFocus;
  readonly droneOrbitSpeed: number;
}

export const CAMPUS_PHASE_ORDER: readonly CampusActivityPhaseId[] = [
  'lecture_brief',
  'live_qa',
  'lab_demo',
  'honors_award',
] as const;

export const CAMPUS_PHASE_SPECS: Record<CampusActivityPhaseId, CampusPhaseSpec> = {
  lecture_brief: {
    id: 'lecture_brief',
    stepNumber: 1,
    durationSec: 9.5,
    label: {
      en: 'Lecture Brief',
      vi: 'Giảng Bài 3D',
    },
    shortLabel: {
      en: 'Lecture',
      vi: 'Giảng Bài',
    },
    summary: {
      en: 'Professor presents the orbital hologram while scholars take notes',
      vi: 'Giáo sư giảng mô hình quỹ đạo 3D trong khi sinh viên ghi chép',
    },
    accentHex: '#38bdf8',
  },
  live_qa: {
    id: 'live_qa',
    stepNumber: 2,
    durationSec: 9.5,
    label: {
      en: 'Live Q&A',
      vi: 'Sinh Viên Hỏi Đáp',
    },
    shortLabel: {
      en: 'Q&A',
      vi: 'Hỏi Đáp',
    },
    summary: {
      en: 'Front scholar raises hand as a live telemetry arc links desk to lectern',
      vi: 'Sinh viên bàn đầu giơ tay hỏi đáp; tia phản hồi nối bàn học tới bục giảng',
    },
    accentHex: '#10b981',
  },
  lab_demo: {
    id: 'lab_demo',
    stepNumber: 3,
    durationSec: 9.5,
    label: {
      en: 'Lab Demo',
      vi: 'Thí Nghiệm Quỹ Đạo',
    },
    shortLabel: {
      en: 'Lab Demo',
      vi: 'Thí Nghiệm',
    },
    summary: {
      en: 'Orbital DNA & rings expand at high cadence while scholars lean in',
      vi: 'Mô hình DNA quỹ đạo mở rộng tốc độ cao khi cả lớp nghiêng người quan sát',
    },
    accentHex: '#22d3ee',
  },
  honors_award: {
    id: 'honors_award',
    stepNumber: 4,
    durationSec: 9.5,
    label: {
      en: 'Honors Award',
      vi: 'Vinh Danh Học Bổng',
    },
    shortLabel: {
      en: 'Honors',
      vi: 'Vinh Danh',
    },
    summary: {
      en: 'Golden laurel crown illuminates the atrium podium as professor applauds',
      vi: 'Vòng nguyệt quế vàng tỏa sáng bục giảng khi giáo sư vỗ tay chúc mừng',
    },
    accentHex: '#f5c563',
  },
};

export const CAMPUS_PHASE_LIST: readonly CampusPhaseSpec[] = CAMPUS_PHASE_ORDER.map(
  (id) => CAMPUS_PHASE_SPECS[id],
);

export function getCampusPhaseSpec(phase: CampusActivityPhaseId): CampusPhaseSpec {
  return CAMPUS_PHASE_SPECS[phase] ?? CAMPUS_PHASE_SPECS.lecture_brief;
}

export function nextCampusPhase(phase: CampusActivityPhaseId): CampusActivityPhaseId {
  const idx = CAMPUS_PHASE_ORDER.indexOf(phase);
  if (idx < 0) return CAMPUS_PHASE_ORDER[0]!;
  return CAMPUS_PHASE_ORDER[(idx + 1) % CAMPUS_PHASE_ORDER.length]!;
}

export function prevCampusPhase(phase: CampusActivityPhaseId): CampusActivityPhaseId {
  const idx = CAMPUS_PHASE_ORDER.indexOf(phase);
  if (idx < 0) return CAMPUS_PHASE_ORDER[0]!;
  return CAMPUS_PHASE_ORDER[(idx - 1 + CAMPUS_PHASE_ORDER.length) % CAMPUS_PHASE_ORDER.length]!;
}

export function createInitialCampusDirectorState(
  initialPhase: CampusActivityPhaseId = 'lecture_brief',
  autoCycle = true,
): CampusDirectorState {
  const safePhase = CAMPUS_PHASE_ORDER.includes(initialPhase) ? initialPhase : 'lecture_brief';
  return {
    phase: safePhase,
    autoCycle,
    phaseElapsedSec: 0,
    transitionCount: 0,
  };
}

export function selectCampusPhase(
  state: CampusDirectorState,
  phase: CampusActivityPhaseId,
  options?: { disableAutoCycle?: boolean },
): CampusDirectorState {
  const safePhase = CAMPUS_PHASE_ORDER.includes(phase) ? phase : state.phase;
  const changed = safePhase !== state.phase;
  const nextAuto = options?.disableAutoCycle ? false : state.autoCycle;
  if (!changed && nextAuto === state.autoCycle && state.phaseElapsedSec === 0) {
    return state;
  }
  return {
    phase: safePhase,
    autoCycle: nextAuto,
    phaseElapsedSec: 0,
    transitionCount: changed ? state.transitionCount + 1 : state.transitionCount,
  };
}

export function toggleCampusAutoCycle(state: CampusDirectorState): CampusDirectorState {
  return {
    ...state,
    autoCycle: !state.autoCycle,
    phaseElapsedSec: !state.autoCycle ? 0 : state.phaseElapsedSec,
  };
}

export function stepCampusDirector(
  state: CampusDirectorState,
  dtSec: number,
): CampusDirectorState {
  if (!Number.isFinite(dtSec) || dtSec <= 0) {
    return state;
  }
  const safeDt = Math.min(dtSec, 30);
  if (!state.autoCycle) {
    return {
      ...state,
      phaseElapsedSec: state.phaseElapsedSec + safeDt,
    };
  }

  let currentPhase = state.phase;
  let elapsed = state.phaseElapsedSec + safeDt;
  let transitions = state.transitionCount;

  // Allow deterministic multi-step progression if a large dt is supplied in tests
  let guard = 0;
  while (guard < 8) {
    const duration = getCampusPhaseSpec(currentPhase).durationSec;
    if (elapsed < duration) break;
    elapsed -= duration;
    currentPhase = nextCampusPhase(currentPhase);
    transitions += 1;
    guard += 1;
  }

  return {
    phase: currentPhase,
    autoCycle: state.autoCycle,
    phaseElapsedSec: elapsed,
    transitionCount: transitions,
  };
}

const CHOREOGRAPHY_TABLE: Record<CampusActivityPhaseId, CampusChoreographyTargets> = {
  lecture_brief: {
    phase: 'lecture_brief',
    professorHeadYaw: 0.16,
    professorTorsoYaw: 0.22,
    professorGestureEnergy: 0.82,
    professorApplause: 0.0,
    qaStudentIndex: 1,
    qaHandRaise: 0.0,
    studentLeanForward: 0.34,
    studentTypingEnergy: 0.95,
    studentApplause: 0.0,
    hologramScale: 1.0,
    hologramSpinSpeed: 1.0,
    hologramRingSpread: 1.0,
    qaArcIntensity: 0.0,
    laurelGlowIntensity: 0.0,
    droneFocus: 'hologram',
    droneOrbitSpeed: 0.52,
  },
  live_qa: {
    phase: 'live_qa',
    professorHeadYaw: -0.68,
    professorTorsoYaw: -0.46,
    professorGestureEnergy: 0.64,
    professorApplause: 0.0,
    qaStudentIndex: 1,
    qaHandRaise: 1.0,
    studentLeanForward: 0.28,
    studentTypingEnergy: 0.32,
    studentApplause: 0.0,
    hologramScale: 0.94,
    hologramSpinSpeed: 0.72,
    hologramRingSpread: 0.94,
    qaArcIntensity: 1.0,
    laurelGlowIntensity: 0.0,
    droneFocus: 'qa_student',
    droneOrbitSpeed: 0.68,
  },
  lab_demo: {
    phase: 'lab_demo',
    professorHeadYaw: 0.28,
    professorTorsoYaw: 0.30,
    professorGestureEnergy: 1.0,
    professorApplause: 0.0,
    qaStudentIndex: 1,
    qaHandRaise: 0.0,
    studentLeanForward: 1.0,
    studentTypingEnergy: 0.18,
    studentApplause: 0.0,
    hologramScale: 1.46,
    hologramSpinSpeed: 2.6,
    hologramRingSpread: 1.42,
    qaArcIntensity: 0.0,
    laurelGlowIntensity: 0.0,
    droneFocus: 'hologram',
    droneOrbitSpeed: 1.15,
  },
  honors_award: {
    phase: 'honors_award',
    professorHeadYaw: 0.02,
    professorTorsoYaw: 0.06,
    professorGestureEnergy: 0.25,
    professorApplause: 1.0,
    qaStudentIndex: 1,
    qaHandRaise: 0.0,
    studentLeanForward: 0.05,
    studentTypingEnergy: 0.0,
    studentApplause: 1.0,
    hologramScale: 1.14,
    hologramSpinSpeed: 1.35,
    hologramRingSpread: 1.18,
    qaArcIntensity: 0.0,
    laurelGlowIntensity: 1.0,
    droneFocus: 'podium',
    droneOrbitSpeed: 0.78,
  },
};

export function computeCampusChoreographyTargets(
  phase: CampusActivityPhaseId,
): CampusChoreographyTargets {
  return CHOREOGRAPHY_TABLE[phase] ?? CHOREOGRAPHY_TABLE.lecture_brief;
}
