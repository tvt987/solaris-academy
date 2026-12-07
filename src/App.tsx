import { Suspense, lazy, startTransition, useCallback, useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { CheckCircleIcon, RotateIcon, SolarisMark } from './components/Icons';
import { StudioShortcutLegend } from './components/StudioShortcutLegend';
import {
  calculateLevelProgress,
  toIsoDateOnly,
  updateDailyStreak,
} from './engines/progression';
import { computeDeckRetentionStats, createInitialSm2State, reviewSm2Card } from './engines/sm2';
import {
  createDefaultLearnerState,
  loadInitialLearnerState,
  loadLearnerStateFromIndexedDb,
  persistLearnerState,
} from './engines/storage';
import { STUDIO_EVENTS, shouldIgnoreKeyboardEvent } from './engines/studioRuntime';
import type {
  CodeGradeReport,
  CodingChallenge,
  Currency,
  LearnerState,
  Locale,
  QuizGradeReport,
  Sm2Rating,
  ThemeMode,
  WorkspaceTab,
} from './types/lms';

// Single consolidated below-the-fold & secondary-tab chunk (Rule 5 TCP-Burst Cure)
type WorkbenchDeepComponent = typeof import('./components/WorkbenchDeep').default;
let resolvedWorkbenchDeep: WorkbenchDeepComponent | null = null;
let workbenchDeepPromise: Promise<{ default: WorkbenchDeepComponent }> | null = null;

function loadWorkbenchDeep(): Promise<{ default: WorkbenchDeepComponent }> {
  if (!workbenchDeepPromise) {
    workbenchDeepPromise = import('./components/WorkbenchDeep').then((mod) => {
      resolvedWorkbenchDeep = mod.default;
      return mod;
    });
  }
  return workbenchDeepPromise;
}

const WorkbenchDeep = lazy(loadWorkbenchDeep);

type ProjectDocsDrawerComponent = typeof import('./components/ProjectDocsDrawer').default;
let resolvedProjectDocsDrawer: ProjectDocsDrawerComponent | null = null;
let projectDocsDrawerPromise: Promise<{ default: ProjectDocsDrawerComponent }> | null = null;

function loadProjectDocsDrawer(): Promise<{ default: ProjectDocsDrawerComponent }> {
  if (!projectDocsDrawerPromise) {
    projectDocsDrawerPromise = import('./components/ProjectDocsDrawer').then((mod) => {
      resolvedProjectDocsDrawer = mod.default;
      return mod;
    });
  }
  return projectDocsDrawerPromise;
}

const ProjectDocsDrawer = lazy(loadProjectDocsDrawer);

const UI_PREFS_KEY = 'solaris_academy_ui_v2';
const TOTAL_SOLARIS_LESSONS = 54;
const FLASHCARD_IDS = [
  'fc-dotnet-1',
  'fc-dotnet-2',
  'fc-dotnet-3',
  'fc-react-1',
  'fc-react-2',
  'fc-react-3',
  'fc-rag-1',
  'fc-rag-2',
  'fc-rag-3',
  'fc-sd-1',
  'fc-sd-2',
  'fc-sd-3',
  'fc-ts-1',
  'fc-ts-2',
  'fc-ts-3',
  'fc-sql-1',
  'fc-sql-2',
  'fc-sql-3',
];

interface UiPrefs {
  locale: Locale;
  currency: Currency;
  theme: ThemeMode;
}

function loadUiPrefs(): UiPrefs {
  const defaults: UiPrefs = { locale: 'en', currency: 'VND', theme: 'light' };
  if (typeof window === 'undefined') return defaults;
  try {
    const raw = window.localStorage.getItem(UI_PREFS_KEY);
    if (!raw) return defaults;
    const parsed = JSON.parse(raw) as Partial<UiPrefs>;
    return {
      locale: parsed.locale === 'vi' ? 'vi' : 'en',
      currency: parsed.currency === 'USD' ? 'USD' : 'VND',
      theme: parsed.theme === 'dark' ? 'dark' : 'light',
    };
  } catch {
    return defaults;
  }
}

function bumpActivity(state: LearnerState, deltaXp: number): LearnerState {
  const todayIso = toIsoDateOnly(new Date());
  const streak = updateDailyStreak(state.streakDays, state.lastActiveDateIso, todayIso);
  const nextWeekly = [...state.weeklyActivity];
  if (nextWeekly.length === 7) {
    nextWeekly[6] = (nextWeekly[6] ?? 0) + 1;
  }
  return {
    ...state,
    xp: Math.max(0, state.xp + deltaXp),
    streakDays: streak.streakDays,
    lastActiveDateIso: streak.lastActiveDateIso,
    weeklyActivity: nextWeekly,
  };
}

export function App() {
  const initialPrefs = useMemo(() => loadUiPrefs(), []);
  const [locale, setLocale] = useState<Locale>(initialPrefs.locale);
  const [currency, setCurrency] = useState<Currency>(initialPrefs.currency);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('catalog');
  const [renderedTab, setRenderedTab] = useState<WorkspaceTab>('catalog');
  const [learner, setLearner] = useState<LearnerState>(() => loadInitialLearnerState());
  const [initialVerifyQuery, setInitialVerifyQuery] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);
  const [shortcutLegendOpen, setShortcutLegendOpen] = useState<boolean>(false);
  const [docsOpen, setDocsOpen] = useState<boolean>(false);
  const [deepMounted, setDeepMounted] = useState<boolean>(false);

  const activeTabRef = useRef<WorkspaceTab>(activeTab);
  const docsOpenRef = useRef<boolean>(docsOpen);
  const toastTimerRef = useRef<number | null>(null);
  const scrollTimerRef = useRef<number | null>(null);
  const hasHydratedIdbRef = useRef(false);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  useEffect(() => {
    docsOpenRef.current = docsOpen;
  }, [docsOpen]);

  // Wave 14/15 Anti-Lag: post-T=0 idle prefetch + pre-mount via startTransition (0 B T=0 delta, 0ms tab-click mount)
  useEffect(() => {
    if (deepMounted) return;
    const prefetchTimer = window.setTimeout(() => {
      void loadWorkbenchDeep()
        .then(() => {
          startTransition(() => setDeepMounted(true));
        })
        .catch(() => {});
    }, 120);
    const docsPrefetchTimer = window.setTimeout(() => {
      void loadProjectDocsDrawer().catch(() => {});
    }, 260);
    const onMountEvent = () => startTransition(() => setDeepMounted(true));
    window.addEventListener(STUDIO_EVENTS.mountWorkbench, onMountEvent);
    return () => {
      window.clearTimeout(prefetchTimer);
      window.clearTimeout(docsPrefetchTimer);
      window.removeEventListener(STUDIO_EVENTS.mountWorkbench, onMountEvent);
    };
  }, [deepMounted]);

  const notify = useCallback((message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  }, []);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyParam = params.get('verify');
    if (verifyParam) {
      setInitialVerifyQuery(verifyParam);
      setActiveTab('certificate');
      setRenderedTab('certificate');
      setDeepMounted(true);
    }
  }, []);

  useEffect(() => {
    let active = true;
    void loadLearnerStateFromIndexedDb().then((stored) => {
      if (!active || !stored || hasHydratedIdbRef.current) return;
      hasHydratedIdbRef.current = true;
      setLearner((current) => (stored.xp > current.xp ? stored : current));
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    persistLearnerState(learner);
  }, [learner]);

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.lang = locale;
    try {
      window.localStorage.setItem(
        UI_PREFS_KEY,
        JSON.stringify({ locale, currency, theme } satisfies UiPrefs),
      );
    } catch {
      // Ignore storage errors
    }
  }, [locale, currency, theme]);

  const scheduleSmoothJumpToWorkbench = useCallback(() => {
    if (scrollTimerRef.current !== null) {
      window.cancelAnimationFrame(scrollTimerRef.current);
    }
    scrollTimerRef.current = window.requestAnimationFrame(() => {
      scrollTimerRef.current = null;
      document.getElementById('workbench-deep-section')?.scrollIntoView({ behavior: 'auto' });
    });
  }, []);

  const scrollToWorkbenchExplicit = useCallback(() => {
    startTransition(() => {
      setDeepMounted(true);
    });
    scheduleSmoothJumpToWorkbench();
  }, [scheduleSmoothJumpToWorkbench]);

  const handleSelectWorkspaceTab = useCallback(
    (tab: WorkspaceTab) => {
      setActiveTab(tab);
      startTransition(() => {
        setDeepMounted(true);
        setRenderedTab(tab);
      });
      scheduleSmoothJumpToWorkbench();
    },
    [scheduleSmoothJumpToWorkbench],
  );

  // Global Studio Keyboard Shortcuts (Rule 12 safe: explicit keydown only)
  useEffect(() => {
    const tabHotkeys: Record<string, WorkspaceTab> = {
      '1': 'catalog',
      '2': 'algorithms',
      '3': 'system-design',
      '4': 'sandbox',
      '5': 'flashcards',
    };
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setShortcutLegendOpen((open) => (open ? false : open));
        setDocsOpen((open) => (open ? false : open));
        return;
      }
      if (docsOpenRef.current) {
        return;
      }
      const target = e.target as HTMLElement | null;
      if (shouldIgnoreKeyboardEvent(target, e.key, e.ctrlKey || e.metaKey || e.altKey)) {
        return;
      }
      if (e.key === '?') {
        e.preventDefault();
        setShortcutLegendOpen((open) => !open);
        return;
      }
      const mappedTab = tabHotkeys[e.key];
      if (mappedTab) {
        e.preventDefault();
        setActiveTab(mappedTab);
        startTransition(() => {
          setDeepMounted(true);
          setRenderedTab(mappedTab);
        });
        document.getElementById('workbench-deep-section')?.scrollIntoView({ behavior: 'auto' });
        return;
      }
      if (e.code === 'Space' || e.key === ' ') {
        if (activeTabRef.current === 'flashcards') return;
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(STUDIO_EVENTS.toggleSim));
        return;
      }
      const lower = e.key.toLowerCase();
      if (lower === 'r') {
        e.preventDefault();
        window.dispatchEvent(new CustomEvent(STUDIO_EVENTS.resetCamera));
        return;
      }
      if (lower === 'l') {
        e.preventDefault();
        setLocale((prev) => (prev === 'en' ? 'vi' : 'en'));
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const deferredLearner = useDeferredValue(learner);
  const levelProgress = useMemo(
    () => calculateLevelProgress(deferredLearner.xp),
    [deferredLearner.xp],
  );
  const deckStats = useMemo(
    () => computeDeckRetentionStats(FLASHCARD_IDS, deferredLearner.sm2States),
    [deferredLearner.sm2States],
  );

  const handleToggleLesson = (lessonId: string) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => {
        const exists = prev.completedLessons.includes(lessonId);
        if (exists) {
          return {
            ...prev,
            completedLessons: prev.completedLessons.filter((id) => id !== lessonId),
          };
        }
        return bumpActivity(
          {
            ...prev,
            completedLessons: [...prev.completedLessons, lessonId],
          },
          25,
        );
      });
    });
  };

  const handleToggleCart = (courseId: string) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => {
        const inCart = prev.cartCourseIds.includes(courseId);
        const nextCart = inCart
          ? prev.cartCourseIds.filter((id) => id !== courseId)
          : [...prev.cartCourseIds, courseId];
        return { ...prev, cartCourseIds: nextCart };
      });
    });
  };

  const handleSetCart = (courseIds: string[]) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => ({ ...prev, cartCourseIds: Array.from(new Set(courseIds)) }));
    });
  };

  const handleChallengePassed = (challenge: CodingChallenge, report: CodeGradeReport) => {
    hasHydratedIdbRef.current = true;
    const alreadySolved = learner.solvedChallenges.includes(challenge.id);
    startTransition(() => {
      setLearner((prev) => {
        const solved = prev.solvedChallenges.includes(challenge.id)
          ? prev.solvedChallenges
          : [...prev.solvedChallenges, challenge.id];
        const bonusXp = prev.solvedChallenges.includes(challenge.id) ? 15 : report.xpAwarded;
        return bumpActivity({ ...prev, solvedChallenges: solved }, bonusXp);
      });
    });
    notify(
      alreadySolved
        ? locale === 'vi'
          ? 'Vượt qua 100% test case (+15 XP ôn luyện)'
          : 'All assertions passed (+15 practice XP)'
        : locale === 'vi'
          ? `Hoàn thành Lab ${challenge.title.vi} (+${report.xpAwarded} XP)`
          : `Mastered ${challenge.title.en} (+${report.xpAwarded} XP)`,
    );
  };

  const handleQuizCompleted = (domainKey: string, report: QuizGradeReport) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => {
        const prevBest = prev.quizBestScores[domainKey] ?? 0;
        return bumpActivity(
          {
            ...prev,
            quizBestScores: {
              ...prev.quizBestScores,
              [domainKey]: Math.max(prevBest, report.scorePct),
            },
          },
          report.xpAwarded,
        );
      });
    });
    notify(
      locale === 'vi'
        ? `Hoàn tất bài thi kiến trúc: ${report.scorePct}% (+${report.xpAwarded} XP)`
        : `Architecture Quiz graded: ${report.scorePct}% (+${report.xpAwarded} XP)`,
    );
  };

  const handleRateFlashcard = (cardId: string, rating: Sm2Rating) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => {
        const existing = prev.sm2States[cardId] ?? createInitialSm2State(cardId);
        const updated = reviewSm2Card(existing, rating);
        return bumpActivity(
          {
            ...prev,
            sm2States: {
              ...prev.sm2States,
              [cardId]: updated,
            },
          },
          rating === 'again' ? 5 : 15,
        );
      });
    });
  };

  const handleResetDeck = () => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => ({ ...prev, sm2States: {} }));
    });
    notify(locale === 'vi' ? 'Đã đặt lại lịch ôn SM-2' : 'SM-2 deck schedule reset');
  };

  const handleCompleteEnrollment = (courseIds: string[]) => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner((prev) => {
        const merged = Array.from(new Set([...prev.enrolledCourseIds, ...courseIds]));
        return bumpActivity(
          {
            ...prev,
            enrolledCourseIds: merged,
            cartCourseIds: [],
          },
          100,
        );
      });
    });
    notify(
      locale === 'vi'
        ? `Đã mở khóa ${courseIds.length} khóa học (+100 XP)`
        : `Unlocked ${courseIds.length} tracks (+100 XP)`,
    );
  };

  const handleResetAllProgress = () => {
    hasHydratedIdbRef.current = true;
    startTransition(() => {
      setLearner(createDefaultLearnerState());
    });
    notify(locale === 'vi' ? 'Đã khôi phục hồ sơ học tập mặc định' : 'Local progress reset to default profile');
  };

  const handleToggleLocale = useCallback(() => setLocale((l) => (l === 'en' ? 'vi' : 'en')), []);
  const handleToggleCurrency = useCallback(
    () => setCurrency((c) => (c === 'VND' ? 'USD' : 'VND')),
    [],
  );
  const handleToggleTheme = useCallback(
    () => setTheme((t) => (t === 'dark' ? 'light' : 'dark')),
    [],
  );
  const handleToggleShortcuts = useCallback(() => setShortcutLegendOpen((prev) => !prev), []);
  const handleOpenDocs = useCallback(() => {
    setShortcutLegendOpen(false);
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    setDocsOpen(true);
  }, []);
  const handleCloseDocs = useCallback(() => {
    setDocsOpen(false);
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
  }, []);
  const handlePrefetchDocs = useCallback(() => {
    void loadProjectDocsDrawer();
  }, []);
  const handleSelectWorkbenchTabInline = useCallback((tab: WorkspaceTab) => {
    setActiveTab(tab);
    startTransition(() => setRenderedTab(tab));
  }, []);
  const handleUpdateStudentName = useCallback((name: string) => {
    hasHydratedIdbRef.current = true;
    setLearner((prev) => ({ ...prev, studentName: name }));
  }, []);

  const isVi = locale === 'vi';
  const ActiveWorkbench = resolvedWorkbenchDeep ?? WorkbenchDeep;
  const ActiveDocsDrawer = resolvedProjectDocsDrawer ?? ProjectDocsDrawer;

  return (
    <div className="flex min-h-screen flex-col bg-[var(--sol-bg)] text-[var(--sol-text)]">
      <Header
        locale={locale}
        currency={currency}
        theme={theme}
        activeTab={activeTab}
        cartCount={learner.cartCourseIds.length}
        dueCardsCount={deckStats.dueCards}
        levelProgress={levelProgress}
        onSelectTab={handleSelectWorkspaceTab}
        onToggleLocale={handleToggleLocale}
        onToggleCurrency={handleToggleCurrency}
        onToggleTheme={handleToggleTheme}
        onToggleShortcuts={handleToggleShortcuts}
        onOpenDocs={handleOpenDocs}
        onPrefetchDocs={handlePrefetchDocs}
      />

      <main className="flex-1">
        {/* Persistent 3D Distributed Architecture Atrium (Never unmounts across tabs!) */}
        <HeroSection
          locale={locale}
          learner={learner}
          levelProgress={levelProgress}
          dueCardsCount={deckStats.dueCards}
          totalLessons={TOTAL_SOLARIS_LESSONS}
          onNavigateTab={handleSelectWorkspaceTab}
          onScrollToWorkbench={scrollToWorkbenchExplicit}
        />

        {/* Single Consolidated Deferred Deep Engineering Workbench */}
        {deepMounted ? (
          <Suspense
            fallback={
              <div id="workbench-deep-section" className="mx-auto min-h-[1020px] max-w-7xl px-4 py-14 sm:px-6">
                <div className="sol-card flex flex-col items-center justify-center rounded-2xl p-10 text-center">
                  <p className="font-code text-xs font-semibold text-[var(--sol-text-muted)]">
                    {isVi
                      ? 'Đang nạp Phòng Lab Kỹ Sư Solaris...'
                      : 'Loading Solaris Deep Engineering Workbench...'}
                  </p>
                </div>
              </div>
            }
          >
            <ActiveWorkbench
              activeTab={renderedTab}
              locale={locale}
              currency={currency}
              learner={deferredLearner}
              initialVerifyQuery={initialVerifyQuery}
              onSelectTab={handleSelectWorkbenchTabInline}
              onToggleLesson={handleToggleLesson}
              onToggleCart={handleToggleCart}
              onSetCart={handleSetCart}
              onChallengePassed={handleChallengePassed}
              onQuizCompleted={handleQuizCompleted}
              onRateFlashcard={handleRateFlashcard}
              onResetDeck={handleResetDeck}
              onCompleteEnrollment={handleCompleteEnrollment}
              onUpdateStudentName={handleUpdateStudentName}
              onNotify={notify}
            />
          </Suspense>
        ) : (
          <div id="workbench-deep-section" className="min-h-[1020px] border-t border-[var(--sol-border)]">
            <div className="no-print border-b border-[var(--sol-border)] bg-[var(--sol-elevated)]">
              <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
                <span className="font-code text-[11px] font-bold tracking-wider text-[#4a2c20] dark:text-[#d4af62]">
                  {isVi
                    ? 'PHÒNG LAB KỸ SƯ CHUYÊN SÂU · HỌC VIỆN SOLARIS'
                    : 'DEEP ENGINEERING WORKBENCH · OXFORD CURRICULUM'}
                </span>
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      ['catalog', isVi ? '6 Lộ Trình Kỹ Sư' : '6 Engineering Tracks'],
                      ['algorithms', isVi ? 'Mô Phỏng Thuật Toán' : 'Algorithm Visualizer'],
                      ['system-design', isVi ? 'Định Cỡ FAANG' : 'System Design Sizing'],
                      ['sandbox', isVi ? 'Chấm Code AST' : 'Zero-Eval AST Grader'],
                      ['flashcards', isVi ? 'Thẻ Nhớ SM-2' : 'SM-2 Retention Deck'],
                      ['certificate', isVi ? 'Chứng Chỉ A4 HMAC' : 'A4 HMAC Certificate'],
                      ['checkout', isVi ? 'Học Phí & VietQR' : 'Tuition & VietQR'],
                    ] as ReadonlyArray<[WorkspaceTab, string]>
                  ).map(([tabId, label]) => (
                    <button
                      key={tabId}
                      type="button"
                      onClick={() => {
                        setActiveTab(tabId);
                        startTransition(() => {
                          setRenderedTab(tabId);
                          setDeepMounted(true);
                        });
                      }}
                      className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                        activeTab === tabId
                          ? 'border-[#4a2c20] bg-[#4a2c20] text-[#f5efe4]'
                          : 'border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text-secondary)] hover:border-[#b48a3e]'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            </div>
            <section className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
              <span className="font-code text-xs font-bold tracking-widest text-blue-700 dark:text-blue-400">
                {isVi ? 'DANH MỤC ĐÀO TẠO' : 'CURRICULUM CATALOG'}
              </span>
              <h2 className="font-editorial mt-1 text-2xl font-semibold tracking-tight text-[var(--sol-text)] sm:text-4xl">
                {isVi ? 'Sáu Lộ Trình Kỹ Sư Production' : 'Six Flagship Production Tracks'}
              </h2>
              <p className="mt-1.5 max-w-2xl text-sm text-[var(--sol-text-secondary)]">
                {isVi
                  ? 'Cuộn xuống hoặc chọn thẻ chuyên đề phía trên để mở toàn bộ 6 lộ trình thực chiến và thẻ nhớ SM-2.'
                  : 'Scroll down or select any workbench tab above to open all 6 production tracks and the SM-2 retention deck.'}
              </p>
            </section>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="no-print border-t border-[var(--sol-border)] bg-[var(--sol-surface)]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--sol-text-muted)] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <SolarisMark className="h-6 w-6 shrink-0" />
            <span>
              {isVi
                ? 'Solaris Academy · Phát triển bởi Trương Văn Tình (TVT Studio). Nền tảng EdTech Kiểm Định Trực Tiếp.'
                : 'Solaris Academy · Built by Truong Van Tinh (TVT Studio). Deterministic EdTech Engineering.'}
            </span>
          </div>
          <button
            type="button"
            onClick={handleResetAllProgress}
            className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[var(--sol-border-strong)] px-3 py-1.5 font-code text-[11px] font-semibold text-[var(--sol-text-secondary)] transition-colors hover:border-rose-600/60 hover:text-rose-700"
          >
            <RotateIcon className="h-3.5 w-3.5" />
            <span>{isVi ? 'Đặt Lại Dữ Liệu Học Tập' : 'Reset Local Progress'}</span>
          </button>
        </div>
      </footer>

      <StudioShortcutLegend
        open={shortcutLegendOpen}
        locale={locale}
        onClose={() => setShortcutLegendOpen(false)}
      />

      {docsOpen && (
        <Suspense fallback={null}>
          <ActiveDocsDrawer
            open={docsOpen}
            locale={locale}
            onClose={handleCloseDocs}
          />
        </Suspense>
      )}

      {/* Toast Notification (Rule 11 solid architectural fill) */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-4 z-50 flex max-w-sm items-center gap-2 rounded-xl border border-emerald-600/50 bg-[#151e36] px-4 py-3 text-xs font-semibold text-emerald-300 shadow-2xl"
        >
          <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
