/// <reference types="vite/client" />
import { describe, expect, it } from 'vitest';
import {
  clampFrameDelta,
  createFpsTelemetryTracker,
  createRafLifecycleController,
  resolveMotionScale,
  shouldIgnoreKeyboardEvent,
  smoothExpAlpha,
} from '../studioRuntime';

const SOURCE_MODULES = import.meta.glob<string>(
  ['../../**/*.ts', '../../**/*.tsx', '!../../**/*.test.ts'],
  { query: '?raw', eager: true, import: 'default' },
);

const INDEX_HTML_MODULES = import.meta.glob<string>('../../../index.html', {
  query: '?raw',
  eager: true,
  import: 'default',
});

async function readTextAsset(relativePath: string): Promise<string> {
  const fsMod = (await import(/* @vite-ignore */ 'node:' + 'fs')) as {
    readFileSync: (path: URL, encoding: 'utf-8') => string;
  };
  return fsMod.readFileSync(new URL(relativePath, import.meta.url), 'utf-8');
}

describe('Solaris Academy Studio Runtime & Wave 11-14 Hardening Gates', () => {
  it('clamps frame delta cleanly across 60Hz, 120Hz, negative jumps & tab-switch spikes', () => {
    expect(clampFrameDelta(1016.67, 1000)).toBeCloseTo(0.01667, 4);
    expect(clampFrameDelta(1008.33, 1000)).toBeCloseTo(0.00833, 4);
    expect(clampFrameDelta(6000, 1000)).toBe(0.05);
    expect(clampFrameDelta(900, 1000)).toBe(0);
    expect(clampFrameDelta(Number.NaN, 1000)).toBe(0);
  });

  it('produces frame-rate-independent exponential smoothing identical at 60Hz and 120Hz', () => {
    const alpha60 = smoothExpAlpha(5.0, 1 / 60);
    const alpha120 = smoothExpAlpha(5.0, 1 / 120);
    const twoHalfSteps = 1 - (1 - alpha120) * (1 - alpha120);
    expect(twoHalfSteps).toBeCloseTo(alpha60, 6);
  });

  it('throttles FPS telemetry snapshots to >=500ms intervals for zero 60Hz React re-renders', () => {
    const tracker = createFpsTelemetryTracker(500);
    let emits = 0;
    for (let i = 1; i <= 35; i += 1) {
      const snap = tracker.recordFrame(16.6667, i * 16.6667);
      if (snap) {
        emits += 1;
        expect(snap.fps).toBe(60);
        expect(snap.frameTimeMs).toBeCloseTo(16.7, 1);
      }
    }
    expect(emits).toBe(1);
    tracker.reset(2000);
    expect(tracker.recordFrame(16.67, 2100)).toBeNull();
  });

  it('pauses rAF lifecycle when tab hidden OR scrolled off-screen OR disposed', () => {
    const ctrl = createRafLifecycleController(true, true);
    expect(ctrl.shouldRun()).toBe(true);
    expect(ctrl.setTabVisible(false)).toBe(false);
    expect(ctrl.setTabVisible(true)).toBe(true);
    expect(ctrl.setInViewport(false)).toBe(false);
    expect(ctrl.setInViewport(true)).toBe(true);
    expect(ctrl.markDisposed()).toBe(false);
    expect(ctrl.setTabVisible(true)).toBe(false);
  });

  it('honors prefers-reduced-motion and manual simulation pause scale', () => {
    expect(resolveMotionScale(false, false)).toBe(1);
    expect(resolveMotionScale(true, false)).toBeLessThan(0.5);
    expect(resolveMotionScale(false, true)).toBe(0);
  });

  it('guards studio keyboard shortcuts against form inputs, modifiers & focused buttons', () => {
    expect(shouldIgnoreKeyboardEvent({ tagName: 'INPUT' }, 'r', false)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'TEXTAREA' }, '1', false)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'SELECT' }, 'l', false)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'DIV', isContentEditable: true }, '?', false)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'BODY' }, 'r', true)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'BUTTON' }, ' ', false)).toBe(true);
    expect(shouldIgnoreKeyboardEvent({ tagName: 'BODY' }, ' ', false)).toBe(false);
  });

  it('enforces Wave 11-14 WebGL2 fenceSync, preserveDrawingBuffer:false, ClientPerfTelemetryGuard & 5-ray LOS', () => {
    const stageUiSrc =
      Object.entries(SOURCE_MODULES).find(([file]) =>
        file.endsWith('SystemTopology3DStage.tsx'),
      )?.[1] ?? '';
    const runtimeSrc =
      Object.entries(SOURCE_MODULES).find(([file]) =>
        file.endsWith('oxfordAtriumStageRuntime.ts'),
      )?.[1] ?? '';

    expect(stageUiSrc).toContain('stage-fps-pill');
    expect(runtimeSrc).toContain('preserveDrawingBuffer: false');
    expect(runtimeSrc).toContain('fenceSync');
    expect(runtimeSrc).toContain('clientWaitSync');
    expect(runtimeSrc).toContain('ClientPerfTelemetryGuard');
    expect(runtimeSrc).toContain('skipFirstN: 5');
    expect(runtimeSrc).toContain('visibilitychange');
    expect(runtimeSrc).toContain('document.hidden');
    expect(runtimeSrc).toContain('IntersectionObserver');
    expect(runtimeSrc).toContain('threshold: 0.05');
    expect(runtimeSrc).toContain('prefers-reduced-motion: reduce');
    expect(runtimeSrc).toContain('heroLineOfSightClear');
    expect(runtimeSrc).not.toContain('PointLight');
  });

  it('enforces Rule 11/12 CSS smoothness, zero backdrop-blur & strict zero unsafe-eval CSP', async () => {
    const css = await readTextAsset('../../index.css');
    expect(css).toContain('@media (prefers-reduced-motion: reduce)');
    expect(css).toContain('content-visibility: auto');
    expect(css).toContain('overflow-x: clip');
    expect(css).toContain('overscroll-behavior: contain');
    expect(css).not.toContain('scroll-behavior: smooth');
    expect(css).toContain('cubic-bezier(0.22, 1, 0.36, 1)');

    for (const [file, content] of Object.entries(SOURCE_MODULES)) {
      expect(content, `Forbidden backdrop-blur in ${file}`).not.toContain('backdrop-blur');
    }

    const html = Object.values(INDEX_HTML_MODULES)[0] ?? '';
    expect(html).toContain('Content-Security-Policy');
    expect(html).not.toContain('unsafe-eval');
    expect(html).not.toContain('fonts.googleapis.com');
  });

  it('ensures zero UI emojis/dingbats and decoding="async" on every img element', () => {
    const disallowedRe = /[\u2600-\u27BF\u{1F300}-\u{1FAFF}]/gu;
    const hits: string[] = [];
    for (const [file, content] of Object.entries(SOURCE_MODULES)) {
      const matches = content.match(disallowedRe);
      if (matches) {
        hits.push(`${file}: ${matches.join(',')}`);
      }
      if (file.endsWith('.tsx')) {
        const imgTags = content.match(/<img[\s\S]*?\/>/g) ?? [];
        for (const tag of imgTags) {
          expect(tag, `Missing decoding="async" in ${file}`).toContain('decoding="async"');
        }
      }
    }
    expect(hits).toEqual([]);
  });
});
