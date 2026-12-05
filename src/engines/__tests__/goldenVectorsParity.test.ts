import { describe, expect, it } from 'vitest';
import goldenVectors from '../../../tests/golden_vectors.json';
import { ATRIUM_AST_PROBES, inspectAstSecurityProbe } from '../astPolicyEngine';
import { scanCodeSafety } from '../grader';
import {
  DEFAULT_MAX_STEPS,
  MAX_COLLECTION_SIZE,
  MAX_EXPONENT,
  MAX_RECURSION_DEPTH,
  compileSafeSandboxFunction,
} from '../jsInterpreter';
import {
  DAY_MS,
  INITIAL_EASE_FACTOR,
  MIN_EASE_FACTOR,
  createInitialSm2State,
  previewSm2Intervals,
  reviewSm2Card,
} from '../sm2';
import type { Sm2CardState, Sm2Rating } from '../../types/lms';

const NON_TEST_SOURCES = import.meta.glob<string>(
  ['../../**/*.ts', '../../**/*.tsx', '!../../**/*.test.ts'],
  { query: '?raw', eager: true, import: 'default' },
);

const INDEX_HTML_RAW = import.meta.glob<string>('../../../index.html', {
  query: '?raw',
  eager: true,
  import: 'default',
});

describe('Shared Golden Vectors Parity (tests/golden_vectors.json)', () => {
  it('1. enforces exact bounded tree-walker resource constants across JS interpreter', () => {
    expect(DEFAULT_MAX_STEPS).toBe(goldenVectors.resourceBounds.maxSteps);
    expect(MAX_RECURSION_DEPTH).toBe(goldenVectors.resourceBounds.maxRecursionDepth);
    expect(MAX_COLLECTION_SIZE).toBe(goldenVectors.resourceBounds.maxCollectionSize);
    expect(MAX_EXPONENT).toBe(goldenVectors.resourceBounds.maxExponent);
  });

  it('2. guarantees zero eval / new Function calls across non-test frontend source & strict CSP', () => {
    const evalCallRe = /(?<![A-Za-z0-9_$.])eval\s*\(/;
    const newFnRe = /\bnew\s+Function\s*\(/;

    for (const [path, src] of Object.entries(NON_TEST_SOURCES)) {
      expect(evalCallRe.test(src), `Forbidden eval() found in ${path}`).toBe(false);
      expect(newFnRe.test(src), `Forbidden new Function() found in ${path}`).toBe(false);
    }

    const html = Object.values(INDEX_HTML_RAW)[0] ?? '';
    expect(html).toContain(goldenVectors.zeroEvalInvariants.requiredCspDirective);
    expect(html).not.toContain('unsafe-eval');
  });

  it('3. blocks all 10 canonical malicious Python AST payloads + __subclasses__ probe with HTTP 400 AST_SECURITY_VIOLATION', () => {
    expect(goldenVectors.pythonMaliciousAstPayloads).toHaveLength(10);

    for (const vec of goldenVectors.pythonMaliciousAstPayloads) {
      const res = inspectAstSecurityProbe(vec.code, 'python');
      expect(res.safe, `Expected ${vec.id} to be blocked`).toBe(false);
      expect(res.httpStatus).toBe(vec.expectedHttpStatus);
      expect(res.code).toBe(vec.expectedCode);
      expect(res.violations.join(' ')).toContain(vec.expectedViolationSubstring);
    }

    const subProbe = goldenVectors.pythonSubclassesEscapeProbe;
    const subRes = inspectAstSecurityProbe(subProbe.code, 'python');
    expect(subRes.safe).toBe(false);
    expect(subRes.httpStatus).toBe(400);
    expect(subRes.code).toBe('AST_SECURITY_VIOLATION');
    expect(subRes.violations.join(' ')).toContain(subProbe.expectedViolationSubstring);

    for (const preset of ATRIUM_AST_PROBES) {
      const check = inspectAstSecurityProbe(preset.snippet, preset.runtime);
      expect(check.safe).toBe(false);
      expect(check.code).toBe('AST_SECURITY_VIOLATION');
    }
  });

  it('4. blocks all browser JS AST security probes (window, document, fetch, __proto__, constructor)', () => {
    for (const probe of goldenVectors.jsMaliciousAstProbes) {
      const scan = scanCodeSafety(probe.code);
      expect(scan.safe, `Expected scanCodeSafety to block ${probe.id}`).toBe(false);

      const policy = inspectAstSecurityProbe(probe.code, 'javascript');
      expect(policy.safe, `Expected inspectAstSecurityProbe to block ${probe.id}`).toBe(false);
      expect(policy.code).toBe('AST_SECURITY_VIOLATION');
    }
  });

  it('5. terminates infinite loops, deep recursion (>64), oversized collections (>10,000), and exponents (>1,000)', () => {
    const bv = goldenVectors.boundedExecutionVectors;

    const spinFn = compileSafeSandboxFunction(bv.jsInfiniteLoop.code, bv.jsInfiniteLoop.functionName);
    expect(() => spinFn(...bv.jsInfiniteLoop.args)).toThrow(bv.jsInfiniteLoop.expectedErrorSubstring);

    const recFn = compileSafeSandboxFunction(bv.jsDeepRecursion.code, bv.jsDeepRecursion.functionName);
    expect(() => recFn(...bv.jsDeepRecursion.args)).toThrow(bv.jsDeepRecursion.expectedErrorSubstring);

    const colFn = compileSafeSandboxFunction(
      bv.jsOversizedCollection.code,
      bv.jsOversizedCollection.functionName,
    );
    expect(() => colFn(...bv.jsOversizedCollection.args)).toThrow(
      bv.jsOversizedCollection.expectedErrorSubstring,
    );

    const powFn = compileSafeSandboxFunction(
      bv.jsOversizedExponent.code,
      bv.jsOversizedExponent.functionName,
    );
    expect(() => powFn(...bv.jsOversizedExponent.args)).toThrow(
      bv.jsOversizedExponent.expectedErrorSubstring,
    );

    const safePowFn = compileSafeSandboxFunction('function okPow(x) { return x ** 10; }', 'okPow');
    expect(safePowFn(2)).toBe(1024);
  });

  it('6. verifies exact SM-2 Good, Easy, and Again Ease-Factor / Interval parity against golden_vectors.json', () => {
    expect(INITIAL_EASE_FACTOR).toBe(goldenVectors.sm2Vectors.initialEaseFactor);
    expect(MIN_EASE_FACTOR).toBe(goldenVectors.sm2Vectors.minEaseFactor);

    const t0 = Date.UTC(2026, 10, 27, 0, 0, 0);

    for (const seq of [goldenVectors.sm2Vectors.goodSequence, goldenVectors.sm2Vectors.easySequence]) {
      for (const step of seq) {
        const inputState: Sm2CardState = {
          cardId: 'gv-card',
          repetitions: step.inRepetitions,
          intervalDays: step.inIntervalDays,
          easeFactor: step.inEaseFactor,
          dueAt: t0,
          lapses: step.inLapses,
          lastRating: null,
          reviewsCount: step.step - 1,
        };
        const out = reviewSm2Card(inputState, step.rating as Sm2Rating, t0);
        expect(out.repetitions).toBe(step.outRepetitions);
        expect(out.intervalDays).toBe(step.outIntervalDays);
        expect(out.easeFactor).toBe(step.outEaseFactor);
        expect(out.lapses).toBe(step.outLapses);
        expect(out.dueAt).toBe(t0 + step.outIntervalDays * DAY_MS);

        const isMastered = out.repetitions >= 3 && out.intervalDays >= 10;
        expect(isMastered).toBe(step.isMastered);
        expect(previewSm2Intervals(out, t0)).toEqual(step.preview);
      }
    }

    const af = goldenVectors.sm2Vectors.againFloorSequence;
    let state: Sm2CardState = {
      ...createInitialSm2State('gv-again', t0),
      repetitions: af.startRepetitions,
      intervalDays: af.startIntervalDays,
      easeFactor: af.startEaseFactor,
    };
    for (let i = 0; i < af.iterations; i += 1) {
      state = reviewSm2Card(state, 'again', t0);
      expect(state.dueAt).toBe(t0 + af.expectedDueOffsetMinutes * 60 * 1000);
    }
    expect(state.repetitions).toBe(af.expectedFinalRepetitions);
    expect(state.intervalDays).toBe(af.expectedFinalIntervalDays);
    expect(state.easeFactor).toBe(af.expectedFinalEaseFactor);
    expect(state.lapses).toBe(af.expectedFinalLapses);
  });
});
