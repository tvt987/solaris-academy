import { memo } from 'react';
import type { LevelProgress } from '../engines/progression';
import type { LearnerState, Locale, WorkspaceTab } from '../types/lms';
import SystemTopology3DStage from './SystemTopology3DStage';

export interface HeroSectionProps {
  locale: Locale;
  learner: LearnerState;
  levelProgress: LevelProgress;
  dueCardsCount: number;
  totalLessons: number;
  onNavigateTab: (tab: WorkspaceTab) => void;
  onScrollToWorkbench: () => void;
}

export const HeroSection = memo(function HeroSection({
  locale,
  learner,
  levelProgress,
  dueCardsCount,
  totalLessons,
  onNavigateTab,
  onScrollToWorkbench,
}: HeroSectionProps) {
  return (
    <section className="relative border-b border-[var(--sol-border)] sol-grid-backdrop">
      <SystemTopology3DStage
        locale={locale}
        learner={learner}
        levelProgress={levelProgress}
        dueCardsCount={dueCardsCount}
        totalLessons={totalLessons}
        onNavigateTab={onNavigateTab}
        onScrollToWorkbench={onScrollToWorkbench}
      />
    </section>
  );
});
