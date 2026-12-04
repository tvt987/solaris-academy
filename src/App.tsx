import { Suspense, lazy, useEffect, useMemo, useRef, useState } from 'react';
import type {
  CodeGradeReport,
  CodingChallenge,
  Course,
  Currency,
  LearnerState,
  Locale,
  QuizGradeReport,
  Sm2Rating,
  ThemeMode,
  WorkspaceTab,
} from './types/lms';
import { COURSES } from './data/courses';
import { CODING_CHALLENGES, FLASHCARDS, QUIZ_QUESTIONS } from './data/sandbox';
import { tCopy } from './data/i18n';
import {
  calculateCourseCompletion,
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
import { Header } from './components/Header';
import { HeroSection } from './components/HeroSection';
import { CatalogSection } from './components/CatalogSection';
import { StudioShortcutLegend } from './components/StudioShortcutLegend';
import { CheckCircleIcon, RotateIcon, SolarisMark } from './components/Icons';
import {
  STUDIO_EVENTS,
  shouldIgnoreKeyboardEvent,
} from './engines/studioRuntime';

// Route-level React.lazy code-splitting keeps initial entry JS ultra-lean
const AlgorithmVisualizerLab = lazy(() => import('./components/AlgorithmVisualizerLab'));
const SystemDesignCapacityLab = lazy(() => import('./components/SystemDesignCapacityLab'));
const CodeSandboxLab = lazy(() => import('./components/CodeSandboxLab'));
const FlashcardTrainer = lazy(() => import('./components/FlashcardTrainer'));
const CertificateModal = lazy(() => import('./components/CertificateModal'));
const CheckoutModal = lazy(() => import('./components/CheckoutModal'));

const UI_PREFS_KEY = 'solaris_academy_ui_v2';

interface UiPrefs {
  locale: Locale;
  currency: Currency;
  theme: ThemeMode;
}

function loadUiPrefs(): UiPrefs {
  // Default boot theme: Crisp Oxford Academic Paper ('light')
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

function WorkspaceFallback({ locale }: { locale: Locale }) {
  return (
    <div className="mx-auto max-w-7xl px-4 py-16 sm:px-6">
      <div className="sol-card flex flex-col items-center justify-center rounded-2xl p-10 text-center">
        <div className="h-8 w-8 animate-spin rounded-full border-2 border-blue-700 border-t-transparent" />
        <p className="mt-3 font-code text-xs font-semibold text-[var(--sol-text-muted)]">
          {locale === 'vi' ? 'Đang nạp module học tập...' : 'Loading Solaris workspace module...'}
        </p>
      </div>
    </div>
  );
}

export function App() {
  const initialPrefs = useMemo(() => loadUiPrefs(), []);
  const [locale, setLocale] = useState<Locale>(initialPrefs.locale);
  const [currency, setCurrency] = useState<Currency>(initialPrefs.currency);
  const [theme, setTheme] = useState<ThemeMode>(initialPrefs.theme);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('catalog');
  const [learner, setLearner] = useState<LearnerState>(() => loadInitialLearnerState());

  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(COURSES[0]?.id ?? null);
  const [activeChallengeId, setActiveChallengeId] = useState<string>(
    CODING_CHALLENGES[0]?.id ?? 'lab-dotnet-idempotency',
  );
  const [flashcardCourseFilter, setFlashcardCourseFilter] = useState<string>('all');
  const [certCourseId, setCertCourseId] = useState<string>(COURSES[0]?.id ?? 'dotnet-10');
  const [initialVerifyQuery, setInitialVerifyQuery] = useState<string>('');
  const [toast, setToast] = useState<string | null>(null);
  const [shortcutLegendOpen, setShortcutLegendOpen] = useState<boolean>(false);
  const activeTabRef = useRef<WorkspaceTab>(activeTab);
  const toastTimerRef = useRef<number | null>(null);
  const hasHydratedIdbRef = useRef(false);

  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);

  const notify = (message: string) => {
    setToast(message);
    if (toastTimerRef.current !== null) {
      window.clearTimeout(toastTimerRef.current);
    }
    toastTimerRef.current = window.setTimeout(() => setToast(null), 2800);
  };

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const verifyParam = params.get('verify');
    if (verifyParam) {
      setInitialVerifyQuery(verifyParam);
      setActiveTab('certificate');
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

  // Wave 9 VIP Pro Studio Global Keyboard Shortcuts (preserves SM-2 FlashcardTrainer Space flip!)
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
        return;
      }
      const target = e.target as HTMLElement | null;
      if (
        shouldIgnoreKeyboardEvent(
          target,
          e.key,
          e.ctrlKey || e.metaKey || e.altKey
        )
      ) {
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
        window.scrollTo({ top: 0, behavior: 'smooth' });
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

  const copy = tCopy(locale);

  const levelProgress = useMemo(() => calculateLevelProgress(learner.xp), [learner.xp]);

  const totalLessons = useMemo(
    () => COURSES.reduce((acc, c) => acc + c.modules.reduce((mAcc, m) => mAcc + m.lessons.length, 0), 0),
    [],
  );

  const deckStats = useMemo(
    () =>
      computeDeckRetentionStats(
        FLASHCARDS.map((f) => f.id),
        learner.sm2States,
      ),
    [learner.sm2States],
  );

  const activeHeroCourse = useMemo(() => {
    const enrolledFirst = COURSES.find((c) => learner.enrolledCourseIds.includes(c.id));
    return enrolledFirst ?? COURSES[0]!;
  }, [learner.enrolledCourseIds]);

  const activeHeroCourseStats = useMemo(
    () =>
      calculateCourseCompletion(
        activeHeroCourse,
        learner.completedLessons,
        learner.solvedChallenges,
      ),
    [activeHeroCourse, learner.completedLessons, learner.solvedChallenges],
  );

  const handleToggleLesson = (lessonId: string) => {
    hasHydratedIdbRef.current = true;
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
  };

  const handleLaunchLab = (course: Course) => {
    setActiveChallengeId(course.featuredLabId);
    setActiveTab('sandbox');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handlePracticeCards = (courseId: string) => {
    setFlashcardCourseFilter(courseId);
    setActiveTab('flashcards');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleOpenCertificate = (courseId: string) => {
    setCertCourseId(courseId);
    setActiveTab('certificate');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  };

  const handleToggleCart = (courseId: string) => {
    hasHydratedIdbRef.current = true;
    setLearner((prev) => {
      const inCart = prev.cartCourseIds.includes(courseId);
      const nextCart = inCart
        ? prev.cartCourseIds.filter((id) => id !== courseId)
        : [...prev.cartCourseIds, courseId];
      return { ...prev, cartCourseIds: nextCart };
    });
  };

  const handleSetCart = (courseIds: string[]) => {
    hasHydratedIdbRef.current = true;
    setLearner((prev) => ({ ...prev, cartCourseIds: Array.from(new Set(courseIds)) }));
  };

  const handleChallengePassed = (challenge: CodingChallenge, report: CodeGradeReport) => {
    hasHydratedIdbRef.current = true;
    const alreadySolved = learner.solvedChallenges.includes(challenge.id);
    setLearner((prev) => {
      const solved = prev.solvedChallenges.includes(challenge.id)
        ? prev.solvedChallenges
        : [...prev.solvedChallenges, challenge.id];
      const bonusXp = prev.solvedChallenges.includes(challenge.id) ? 15 : report.xpAwarded;
      return bumpActivity({ ...prev, solvedChallenges: solved }, bonusXp);
    });
    notify(
      alreadySolved
        ? locale === 'vi'
          ? `Vượt qua 100% test case (+15 XP ôn luyện)`
          : `All assertions passed (+15 practice XP)`
        : locale === 'vi'
          ? `Hoàn thành Lab ${challenge.title.vi} (+${report.xpAwarded} XP)`
          : `Mastered ${challenge.title.en} (+${report.xpAwarded} XP)`,
    );
  };

  const handleQuizCompleted = (domainKey: string, report: QuizGradeReport) => {
    hasHydratedIdbRef.current = true;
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
    notify(
      locale === 'vi'
        ? `Hoàn tất bài thi kiến trúc: ${report.scorePct}% (+${report.xpAwarded} XP)`
        : `Architecture Quiz graded: ${report.scorePct}% (+${report.xpAwarded} XP)`,
    );
  };

  const handleRateFlashcard = (cardId: string, rating: Sm2Rating) => {
    hasHydratedIdbRef.current = true;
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
  };

  const handleResetDeck = () => {
    hasHydratedIdbRef.current = true;
    setLearner((prev) => ({ ...prev, sm2States: {} }));
    notify(locale === 'vi' ? 'Đã đặt lại lịch ôn SM-2' : 'SM-2 deck schedule reset');
  };

  const handleCompleteEnrollment = (courseIds: string[]) => {
    hasHydratedIdbRef.current = true;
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
    notify(
      locale === 'vi'
        ? `Đã mở khóa ${courseIds.length} khóa học (+100 XP)`
        : `Unlocked ${courseIds.length} tracks (+100 XP)`,
    );
  };

  const handleResetAllProgress = () => {
    hasHydratedIdbRef.current = true;
    const fresh = createDefaultLearnerState();
    setLearner(fresh);
    notify(locale === 'vi' ? 'Đã khôi phục hồ sơ học tập mặc định' : 'Local progress reset to default profile');
  };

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
        onSelectTab={(tab) => {
          setActiveTab(tab);
          window.scrollTo({ top: 0, behavior: 'smooth' });
        }}
        onToggleLocale={() => setLocale((l) => (l === 'en' ? 'vi' : 'en'))}
        onToggleCurrency={() => setCurrency((c) => (c === 'VND' ? 'USD' : 'VND'))}
        onToggleTheme={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
        onToggleShortcuts={() => setShortcutLegendOpen((prev) => !prev)}
      />

      <main className="flex-1">
        {activeTab === 'catalog' && (
          <>
            <HeroSection
              locale={locale}
              learner={learner}
              levelProgress={levelProgress}
              activeCourse={activeHeroCourse}
              activeCourseStats={activeHeroCourseStats}
              dueCardsCount={deckStats.dueCards}
              totalLessons={totalLessons}
              onNavigateTab={(tab) => {
                setActiveTab(tab);
                window.scrollTo({ top: 0, behavior: 'smooth' });
              }}
              onScrollToCatalog={() => {
                document.getElementById('catalog-section')?.scrollIntoView({ behavior: 'smooth' });
              }}
            />

            <CatalogSection
              courses={COURSES}
              locale={locale}
              currency={currency}
              learner={learner}
              expandedCourseId={expandedCourseId}
              onSelectExpandedCourse={setExpandedCourseId}
              onToggleLesson={handleToggleLesson}
              onLaunchLab={handleLaunchLab}
              onPracticeCards={handlePracticeCards}
              onOpenCertificate={handleOpenCertificate}
              onToggleCart={handleToggleCart}
              onNotify={notify}
            />
          </>
        )}

        <Suspense fallback={<WorkspaceFallback locale={locale} />}>
          {activeTab === 'algorithms' && <AlgorithmVisualizerLab locale={locale} />}

          {activeTab === 'system-design' && (
            <SystemDesignCapacityLab locale={locale} onNotify={notify} />
          )}

          {activeTab === 'sandbox' && (
            <CodeSandboxLab
              courses={COURSES}
              challenges={CODING_CHALLENGES}
              questions={QUIZ_QUESTIONS}
              locale={locale}
              activeChallengeId={activeChallengeId}
              solvedChallenges={learner.solvedChallenges}
              onSelectChallenge={setActiveChallengeId}
              onChallengePassed={handleChallengePassed}
              onQuizCompleted={handleQuizCompleted}
              onJumpToCertificate={handleOpenCertificate}
            />
          )}

          {activeTab === 'flashcards' && (
            <FlashcardTrainer
              courses={COURSES}
              cards={FLASHCARDS}
              locale={locale}
              sm2States={learner.sm2States}
              initialCourseFilter={flashcardCourseFilter}
              onRateCard={handleRateFlashcard}
              onResetDeck={handleResetDeck}
            />
          )}

          {activeTab === 'certificate' && (
            <CertificateModal
              courses={COURSES}
              locale={locale}
              learner={learner}
              selectedCourseId={certCourseId}
              initialVerifyQuery={initialVerifyQuery}
              onSelectCourseId={setCertCourseId}
              onUpdateStudentName={(name) => {
                hasHydratedIdbRef.current = true;
                setLearner((prev) => ({ ...prev, studentName: name }));
              }}
              onNotify={notify}
            />
          )}

          {activeTab === 'checkout' && (
            <CheckoutModal
              courses={COURSES}
              locale={locale}
              currency={currency}
              learner={learner}
              onSetCart={handleSetCart}
              onToggleCart={handleToggleCart}
              onCompleteEnrollment={handleCompleteEnrollment}
              onNotify={notify}
            />
          )}
        </Suspense>
      </main>

      {/* Footer */}
      <footer className="no-print border-t border-[var(--sol-border)] bg-[var(--sol-surface)]">
        <div className="mx-auto flex max-w-7xl flex-col items-center justify-between gap-3 px-4 py-5 text-xs text-[var(--sol-text-muted)] sm:flex-row sm:px-6">
          <div className="flex items-center gap-2.5 text-center sm:text-left">
            <SolarisMark className="h-6 w-6 shrink-0" />
            <span>{copy.footer.tagline}</span>
          </div>
          <button
            type="button"
            onClick={handleResetAllProgress}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--sol-border-strong)] px-3 py-1.5 font-code text-[11px] font-semibold text-[var(--sol-text-secondary)] transition-colors hover:border-rose-500/50 hover:text-rose-600"
          >
            <RotateIcon className="h-3.5 w-3.5" />
            <span>{copy.footer.resetProgress}</span>
          </button>
        </div>
      </footer>

      <StudioShortcutLegend
        open={shortcutLegendOpen}
        locale={locale}
        onClose={() => setShortcutLegendOpen(false)}
      />

      {/* Toast Notification */}
      {toast && (
        <div
          role="status"
          aria-live="polite"
          className="no-print fixed bottom-5 right-4 z-50 flex max-w-sm items-center gap-2 rounded-xl border border-emerald-600/40 bg-slate-900/95 px-4 py-3 text-xs font-semibold text-emerald-300 shadow-2xl backdrop-blur-md"
        >
          <CheckCircleIcon className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{toast}</span>
        </div>
      )}
    </div>
  );
}

export default App;
