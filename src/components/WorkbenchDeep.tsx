import { useState } from 'react';
import { COURSES } from '../data/courses';
import { CODING_CHALLENGES, FLASHCARDS, QUIZ_QUESTIONS } from '../data/sandbox';
import type {
  CodeGradeReport,
  CodingChallenge,
  Course,
  Currency,
  LearnerState,
  Locale,
  QuizGradeReport,
  Sm2Rating,
  WorkspaceTab,
} from '../types/lms';
import AlgorithmVisualizerLab from './AlgorithmVisualizerLab';
import { CatalogSection } from './CatalogSection';
import CertificateModal from './CertificateModal';
import CheckoutModal from './CheckoutModal';
import CodeSandboxLab from './CodeSandboxLab';
import FlashcardTrainer from './FlashcardTrainer';
import SystemDesignCapacityLab from './SystemDesignCapacityLab';

export interface WorkbenchDeepProps {
  activeTab: WorkspaceTab;
  locale: Locale;
  currency: Currency;
  learner: LearnerState;
  initialVerifyQuery: string;
  onSelectTab: (tab: WorkspaceTab) => void;
  onToggleLesson: (lessonId: string) => void;
  onToggleCart: (courseId: string) => void;
  onSetCart: (courseIds: string[]) => void;
  onChallengePassed: (challenge: CodingChallenge, report: CodeGradeReport) => void;
  onQuizCompleted: (domainKey: string, report: QuizGradeReport) => void;
  onRateFlashcard: (cardId: string, rating: Sm2Rating) => void;
  onResetDeck: () => void;
  onCompleteEnrollment: (courseIds: string[]) => void;
  onUpdateStudentName: (name: string) => void;
  onNotify: (message: string) => void;
}

export default function WorkbenchDeep({
  activeTab,
  locale,
  currency,
  learner,
  initialVerifyQuery,
  onSelectTab,
  onToggleLesson,
  onToggleCart,
  onSetCart,
  onChallengePassed,
  onQuizCompleted,
  onRateFlashcard,
  onResetDeck,
  onCompleteEnrollment,
  onUpdateStudentName,
  onNotify,
}: WorkbenchDeepProps) {
  const [expandedCourseId, setExpandedCourseId] = useState<string | null>(COURSES[0]?.id ?? null);
  const [activeChallengeId, setActiveChallengeId] = useState<string>(
    CODING_CHALLENGES[0]?.id ?? 'lab-dotnet-idempotency',
  );
  const [flashcardCourseFilter, setFlashcardCourseFilter] = useState<string>('all');
  const [certCourseId, setCertCourseId] = useState<string>(COURSES[0]?.id ?? 'dotnet-10');

  const handleLaunchLab = (course: Course) => {
    setActiveChallengeId(course.featuredLabId);
    onSelectTab('sandbox');
  };

  const handlePracticeCards = (courseId: string) => {
    setFlashcardCourseFilter(courseId);
    onSelectTab('flashcards');
  };

  const handleOpenCertificate = (courseId: string) => {
    setCertCourseId(courseId);
    onSelectTab('certificate');
  };

  const isVi = locale === 'vi';
  const workbenchTabs: ReadonlyArray<{ id: WorkspaceTab; label: string }> = [
    { id: 'catalog', label: isVi ? '6 Lộ Trình Kỹ Sư' : '6 Engineering Tracks' },
    { id: 'algorithms', label: isVi ? 'Mô Phỏng Thuật Toán' : 'Algorithm Visualizer' },
    { id: 'system-design', label: isVi ? 'Định Cỡ FAANG' : 'System Design Sizing' },
    { id: 'sandbox', label: isVi ? 'Chấm Code AST' : 'Zero-Eval AST Grader' },
    { id: 'flashcards', label: isVi ? 'Thẻ Nhớ SM-2' : 'SM-2 Retention Deck' },
    { id: 'certificate', label: isVi ? 'Chứng Chỉ A4 HMAC' : 'A4 HMAC Certificate' },
    { id: 'checkout', label: isVi ? 'Học Phí & VietQR' : 'Tuition & VietQR' },
  ];

  return (
    <div id="workbench-deep-section" className="border-t border-[var(--sol-border)]">
      {/* Below-the-Fold Deep Engineering Workbench Switcher */}
      <div className="no-print border-b border-[var(--sol-border)] bg-[var(--sol-elevated)]">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-2.5 sm:px-6">
          <span className="font-code text-[11px] font-bold tracking-wider text-[#4a2c20] dark:text-[#d4af62]">
            {isVi
              ? 'PHÒNG LAB KỸ SƯ CHUYÊN SÂU · HỌC VIỆN SOLARIS'
              : 'DEEP ENGINEERING WORKBENCH · OXFORD CURRICULUM'}
          </span>
          <div className="flex flex-wrap items-center gap-1">
            {workbenchTabs.map((t) => {
              const active = activeTab === t.id;
              return (
                <button
                  key={t.id}
                  type="button"
                  onClick={() => onSelectTab(t.id)}
                  className={`cursor-pointer rounded-lg border px-2.5 py-1 text-xs font-bold transition ${
                    active
                      ? 'border-[#4a2c20] bg-[#4a2c20] text-[#f5efe4]'
                      : 'border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text-secondary)] hover:border-[#b48a3e]'
                  }`}
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>
      </div>

      <div className={activeTab === 'catalog' ? 'block' : 'hidden'}>
        <CatalogSection
          courses={COURSES}
          locale={locale}
          currency={currency}
          learner={learner}
          expandedCourseId={expandedCourseId}
          onSelectExpandedCourse={setExpandedCourseId}
          onToggleLesson={onToggleLesson}
          onLaunchLab={handleLaunchLab}
          onPracticeCards={handlePracticeCards}
          onOpenCertificate={handleOpenCertificate}
          onToggleCart={onToggleCart}
          onNotify={onNotify}
        />
      </div>

      {activeTab === 'algorithms' && <AlgorithmVisualizerLab locale={locale} />}

      <div className={activeTab === 'system-design' ? 'block' : 'hidden'}>
        <SystemDesignCapacityLab locale={locale} onNotify={onNotify} />
      </div>

      {activeTab === 'sandbox' && (
        <CodeSandboxLab
          courses={COURSES}
          challenges={CODING_CHALLENGES}
          questions={QUIZ_QUESTIONS}
          locale={locale}
          activeChallengeId={activeChallengeId}
          solvedChallenges={learner.solvedChallenges}
          onSelectChallenge={setActiveChallengeId}
          onChallengePassed={onChallengePassed}
          onQuizCompleted={onQuizCompleted}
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
          onRateCard={onRateFlashcard}
          onResetDeck={onResetDeck}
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
          onUpdateStudentName={onUpdateStudentName}
          onNotify={onNotify}
        />
      )}

      {activeTab === 'checkout' && (
        <CheckoutModal
          courses={COURSES}
          locale={locale}
          currency={currency}
          learner={learner}
          onSetCart={onSetCart}
          onToggleCart={onToggleCart}
          onCompleteEnrollment={onCompleteEnrollment}
          onNotify={onNotify}
        />
      )}
    </div>
  );
}
