import { describe, expect, it } from 'vitest';
import {
  CAMPUS_PHASE_LIST,
  CAMPUS_PHASE_ORDER,
  CAMPUS_PHASE_SPECS,
  computeCampusChoreographyTargets,
  createInitialCampusDirectorState,
  getCampusPhaseSpec,
  nextCampusPhase,
  prevCampusPhase,
  selectCampusPhase,
  stepCampusDirector,
  toggleCampusAutoCycle,
  type CampusActivityPhaseId,
} from '../campusActivityDirector';

describe('campusActivityDirector — Oxford Atrium Living Lecture Choreography Engine', () => {
  it('1. exposes all 4 phases in deterministic order with bilingual EN/VI labels and summaries', () => {
    expect(CAMPUS_PHASE_ORDER).toEqual([
      'lecture_brief',
      'live_qa',
      'lab_demo',
      'honors_award',
    ]);
    expect(CAMPUS_PHASE_LIST).toHaveLength(4);
    expect(CAMPUS_PHASE_SPECS.lecture_brief.label).toEqual({
      en: 'Lecture Brief',
      vi: 'Giảng Bài 3D',
    });
    expect(CAMPUS_PHASE_SPECS.live_qa.label).toEqual({
      en: 'Live Q&A',
      vi: 'Sinh Viên Hỏi Đáp',
    });
    expect(CAMPUS_PHASE_SPECS.lab_demo.label).toEqual({
      en: 'Lab Demo',
      vi: 'Thí Nghiệm Quỹ Đạo',
    });
    expect(CAMPUS_PHASE_SPECS.honors_award.label).toEqual({
      en: 'Honors Award',
      vi: 'Vinh Danh Học Bổng',
    });

    for (const spec of CAMPUS_PHASE_LIST) {
      expect(spec.durationSec).toBeGreaterThan(4);
      expect(spec.summary.en.length).toBeGreaterThan(12);
      expect(spec.summary.vi.length).toBeGreaterThan(12);
    }
  });

  it('2. initializes cleanly at Lecture Brief with autoCycle enabled by default', () => {
    const state = createInitialCampusDirectorState();
    expect(state.phase).toBe('lecture_brief');
    expect(state.autoCycle).toBe(true);
    expect(state.phaseElapsedSec).toBe(0);
    expect(state.transitionCount).toBe(0);
  });

  it('3. falls back safely to lecture_brief on invalid initial phase', () => {
    const state = createInitialCampusDirectorState(
      'unknown_phase' as CampusActivityPhaseId,
      false,
    );
    expect(state.phase).toBe('lecture_brief');
    expect(state.autoCycle).toBe(false);
    expect(getCampusPhaseSpec('unknown_phase' as CampusActivityPhaseId).id).toBe('lecture_brief');
  });

  it('4. wraps nextCampusPhase and prevCampusPhase cleanly across all 4 phases', () => {
    expect(nextCampusPhase('lecture_brief')).toBe('live_qa');
    expect(nextCampusPhase('live_qa')).toBe('lab_demo');
    expect(nextCampusPhase('lab_demo')).toBe('honors_award');
    expect(nextCampusPhase('honors_award')).toBe('lecture_brief');

    expect(prevCampusPhase('lecture_brief')).toBe('honors_award');
    expect(prevCampusPhase('honors_award')).toBe('lab_demo');
    expect(prevCampusPhase('lab_demo')).toBe('live_qa');
    expect(prevCampusPhase('live_qa')).toBe('lecture_brief');
  });

  it('5. selectCampusPhase switches phase immediately, resets elapsed timer, and increments transitionCount', () => {
    const initial = createInitialCampusDirectorState('lecture_brief', true);
    const ticked = stepCampusDirector(initial, 3.2);
    const qaState = selectCampusPhase(ticked, 'live_qa', { disableAutoCycle: true });

    expect(qaState.phase).toBe('live_qa');
    expect(qaState.autoCycle).toBe(false);
    expect(qaState.phaseElapsedSec).toBe(0);
    expect(qaState.transitionCount).toBe(1);
  });

  it('6. toggleCampusAutoCycle flips auto-cycle state cleanly without losing active phase', () => {
    const manual = selectCampusPhase(createInitialCampusDirectorState(), 'lab_demo', {
      disableAutoCycle: true,
    });
    expect(manual.autoCycle).toBe(false);

    const resumed = toggleCampusAutoCycle(manual);
    expect(resumed.autoCycle).toBe(true);
    expect(resumed.phase).toBe('lab_demo');
    expect(resumed.phaseElapsedSec).toBe(0);

    const pausedAgain = toggleCampusAutoCycle(resumed);
    expect(pausedAgain.autoCycle).toBe(false);
    expect(pausedAgain.phase).toBe('lab_demo');
  });

  it('7. stepCampusDirector advances automatically through phases when autoCycle is active', () => {
    const start = createInitialCampusDirectorState('lecture_brief', true);
    const duration = getCampusPhaseSpec('lecture_brief').durationSec;

    const mid = stepCampusDirector(start, duration * 0.5);
    expect(mid.phase).toBe('lecture_brief');
    expect(mid.transitionCount).toBe(0);

    const next = stepCampusDirector(mid, duration * 0.6);
    expect(next.phase).toBe('live_qa');
    expect(next.transitionCount).toBe(1);
    expect(next.phaseElapsedSec).toBeCloseTo(duration * 0.1, 4);

    // Advance across multiple phases deterministically
    const jump = stepCampusDirector(next, duration * 2.1);
    expect(jump.phase).toBe('honors_award');
    expect(jump.transitionCount).toBe(3);
  });

  it('8. stepCampusDirector never changes phase when autoCycle is disabled and ignores invalid dt', () => {
    const locked = createInitialCampusDirectorState('live_qa', false);
    const afterLongWait = stepCampusDirector(locked, 25);
    expect(afterLongWait.phase).toBe('live_qa');
    expect(afterLongWait.transitionCount).toBe(0);
    expect(afterLongWait.phaseElapsedSec).toBe(25);

    expect(stepCampusDirector(locked, -4)).toBe(locked);
    expect(stepCampusDirector(locked, Number.NaN)).toBe(locked);
    expect(stepCampusDirector(locked, Number.POSITIVE_INFINITY)).toBe(locked);
  });

  it('9. computeCampusChoreographyTargets drives distinct actor cues for every phase', () => {
    const lecture = computeCampusChoreographyTargets('lecture_brief');
    const qa = computeCampusChoreographyTargets('live_qa');
    const lab = computeCampusChoreographyTargets('lab_demo');
    const honors = computeCampusChoreographyTargets('honors_award');

    // Phase 1: Lecture Brief -> notes & moderate hologram
    expect(lecture.studentTypingEnergy).toBeGreaterThan(0.8);
    expect(lecture.qaHandRaise).toBe(0);
    expect(lecture.qaArcIntensity).toBe(0);
    expect(lecture.laurelGlowIntensity).toBe(0);

    // Phase 2: Live Q&A -> raised hand, response arc, professor turns left toward student
    expect(qa.qaHandRaise).toBe(1);
    expect(qa.qaArcIntensity).toBe(1);
    expect(qa.professorHeadYaw).toBeLessThan(-0.4);
    expect(qa.droneFocus).toBe('qa_student');

    // Phase 3: Lab Demo -> expanded accelerated hologram + students leaning forward
    expect(lab.hologramScale).toBeGreaterThan(lecture.hologramScale);
    expect(lab.hologramSpinSpeed).toBeGreaterThan(lecture.hologramSpinSpeed * 2);
    expect(lab.studentLeanForward).toBe(1);
    expect(lab.droneFocus).toBe('hologram');

    // Phase 4: Honors Award -> golden laurel ring + applause
    expect(honors.laurelGlowIntensity).toBe(1);
    expect(honors.professorApplause).toBe(1);
    expect(honors.studentApplause).toBe(1);
    expect(honors.droneFocus).toBe('podium');
  });
});
