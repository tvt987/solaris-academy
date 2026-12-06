import { memo } from 'react';
import type { LevelProgress } from '../engines/progression';
import type { Currency, Locale, ThemeMode, WorkspaceTab } from '../types/lms';
import {
  AwardIcon,
  BoltIcon,
  BookIcon,
  CartIcon,
  CpuIcon,
  LayersIcon,
  MoonIcon,
  NetworkScaleIcon,
  SolarisMark,
  SunIcon,
  TerminalIcon,
} from './Icons';

export interface HeaderProps {
  locale: Locale;
  currency: Currency;
  theme: ThemeMode;
  activeTab: WorkspaceTab;
  cartCount: number;
  dueCardsCount: number;
  levelProgress: LevelProgress;
  onSelectTab: (tab: WorkspaceTab) => void;
  onToggleLocale: () => void;
  onToggleCurrency: () => void;
  onToggleTheme: () => void;
  onToggleShortcuts?: () => void;
  onOpenDocs?: () => void;
  onPrefetchDocs?: () => void;
}

export const Header = memo(function Header({
  locale,
  currency,
  theme,
  activeTab,
  cartCount,
  dueCardsCount,
  levelProgress,
  onSelectTab,
  onToggleLocale,
  onToggleCurrency,
  onToggleTheme,
  onToggleShortcuts,
  onOpenDocs,
  onPrefetchDocs,
}: HeaderProps) {
  const isVi = locale === 'vi';

  const navItems: ReadonlyArray<{
    id: WorkspaceTab;
    label: string;
    mobileLabel: string;
    icon: typeof BookIcon;
    badge?: number;
  }> = [
    {
      id: 'catalog',
      label: isVi ? 'Khóa học' : 'Courses',
      mobileLabel: isVi ? 'Khóa' : 'Tracks',
      icon: BookIcon,
    },
    {
      id: 'algorithms',
      label: isVi ? 'Thuật toán' : 'Algorithms',
      mobileLabel: isVi ? 'Thuật' : 'Algos',
      icon: CpuIcon,
    },
    {
      id: 'system-design',
      label: isVi ? 'Thiết kế HT' : 'System Sizing',
      mobileLabel: isVi ? 'Tải' : 'Scale',
      icon: NetworkScaleIcon,
    },
    {
      id: 'sandbox',
      label: isVi ? 'Code AST' : 'AST Code',
      mobileLabel: 'AST',
      icon: TerminalIcon,
    },
    {
      id: 'flashcards',
      label: isVi ? 'Ôn SM-2' : 'SM-2 Deck',
      mobileLabel: 'SM-2',
      icon: LayersIcon,
      badge: dueCardsCount > 0 ? dueCardsCount : undefined,
    },
    {
      id: 'certificate',
      label: isVi ? 'Chứng chỉ' : 'Certificate',
      mobileLabel: isVi ? 'Bằng' : 'Cert',
      icon: AwardIcon,
    },
    {
      id: 'checkout',
      label: isVi ? 'Học phí' : 'Tuition',
      mobileLabel: isVi ? 'Giỏ' : 'Cart',
      icon: CartIcon,
      badge: cartCount > 0 ? cartCount : undefined,
    },
  ];

  return (
    <header className="no-print sticky top-0 z-40 border-b border-[#b48a3e]/35 bg-[var(--sol-surface)]">
      <div className="mx-auto flex h-12 max-w-[1440px] items-center justify-between gap-2 px-3 sm:px-4">
        {/* Oxford Library Mahogany & Brass Brand Identity (<=48px slim masthead) */}
        <div className="flex shrink-0 items-center gap-2">
          <SolarisMark className="h-7 w-7 shrink-0" />
          <div className="flex items-center gap-1.5">
            <span className="font-editorial whitespace-nowrap text-base font-bold tracking-tight text-[var(--sol-text)]">
              Solaris Academy
            </span>
            <span className="hidden rounded border border-[#b48a3e]/45 bg-[#4a2c20] px-1.5 py-0.5 font-code text-[10px] font-bold text-[#f5efe4] sm:inline-block">
              v5.0
            </span>
          </div>
        </div>

        {/* Desktop Workspace Navigation */}
        <nav
          aria-label="Workspace navigation"
          className="hidden items-center gap-0.5 rounded-lg border border-[var(--sol-border-strong)] bg-[var(--sol-elevated)] p-0.5 lg:flex"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                data-tab={item.id}
                onClick={() => onSelectTab(item.id)}
                className={`flex cursor-pointer items-center gap-1 whitespace-nowrap rounded-md px-2 py-1 text-[11px] font-bold transition ${
                  active
                    ? 'bg-[#4a2c20] text-[#f5efe4] shadow-xs'
                    : 'text-[var(--sol-text-secondary)] hover:bg-[var(--sol-surface)] hover:text-[var(--sol-text)]'
                }`}
              >
                <Icon className="h-3.5 w-3.5 shrink-0" />
                <span>{item.label}</span>
                {item.badge !== undefined && (
                  <span
                    className={`ml-0.5 inline-flex h-4 min-w-4 items-center justify-center rounded-full px-1 font-code text-[9.5px] font-bold ${
                      active
                        ? 'bg-[#d4af62] text-[#1a120b]'
                        : 'bg-[#b48a3e]/20 text-[#6e4914] dark:text-[#f5efe4]'
                    }`}
                  >
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Right Controls */}
        <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
          <div className="hidden items-center gap-1 rounded-md border border-[var(--sol-border)] bg-[var(--sol-elevated)] px-2 py-1 font-code text-[10.5px] font-bold text-[var(--sol-text-secondary)] xl:flex">
            <BoltIcon className="h-3.5 w-3.5 text-[#b48a3e]" />
            <span>LV.{levelProgress.level}</span>
            <span className="text-emerald-700 dark:text-emerald-400">{levelProgress.currentXp} XP</span>
          </div>

          {onOpenDocs && (
            <button
              type="button"
              data-testid="project-docs-launcher"
              onClick={onOpenDocs}
              onMouseEnter={onPrefetchDocs}
              onFocus={onPrefetchDocs}
              aria-label={isVi ? 'Mở Tài Liệu Dự Án & Kiến Trúc' : 'Open Project Docs & Architecture'}
              className="inline-flex h-7 cursor-pointer items-center gap-1 whitespace-nowrap rounded-md border border-[#b48a3e]/75 bg-[#4a2c20] px-1.5 font-code text-[10px] font-bold text-[#f5efe4] shadow-xs transition hover:border-[#d4af62] hover:bg-[#5c3828] sm:px-2 sm:text-[10.5px]"
            >
              <BookIcon className="h-3.5 w-3.5 shrink-0 text-[#d4af62]" />
              <span className="hidden xl:inline">{isVi ? 'Tài Liệu' : 'Docs & Tech'}</span>
              <span className="xl:hidden">{isVi ? 'Tài liệu' : 'Docs'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={onToggleLocale}
            aria-label="Switch language"
            data-testid="toggle-locale"
            className="cursor-pointer rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] px-1.5 py-1 font-code text-[10px] font-bold text-[var(--sol-text)] transition hover:border-[#b48a3e] sm:px-2 sm:text-[10.5px]"
          >
            {locale === 'en' ? 'EN / VI' : 'VI / EN'}
          </button>

          <button
            type="button"
            onClick={onToggleCurrency}
            aria-label="Switch currency"
            data-testid="toggle-currency"
            className="cursor-pointer rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] px-1.5 py-1 font-code text-[10px] font-bold text-[var(--sol-text)] transition hover:border-emerald-700 sm:px-2 sm:text-[10.5px]"
          >
            {currency === 'VND' ? 'VNĐ' : 'USD'}
          </button>

          {onToggleShortcuts && (
            <button
              type="button"
              data-testid="shortcut-legend-trigger"
              onClick={onToggleShortcuts}
              aria-label="Keyboard shortcuts (?)"
              title="Keyboard shortcuts (?)"
              className="hidden h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] font-code text-xs font-bold text-[#4a2c20] transition hover:border-[#b48a3e] sm:flex dark:text-[#d4af62]"
            >
              ?
            </button>
          )}

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label="Toggle parchment surface contrast"
            data-testid="toggle-theme"
            className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text)] transition hover:border-[#b48a3e]"
          >
            {theme === 'dark' ? <SunIcon className="h-3.5 w-3.5" /> : <MoonIcon className="h-3.5 w-3.5" />}
          </button>
        </div>
      </div>

      {/* Mobile Navigation Bar (Zero truncation & zero overflow at 390x844) */}
      <nav
        aria-label="Mobile workspace navigation"
        className="grid grid-cols-7 gap-0.5 border-t border-[var(--sol-border)] bg-[var(--sol-surface)] px-1 py-1 lg:hidden"
      >
        {navItems.map((item) => {
          const Icon = item.icon;
          const active = activeTab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              data-mobile-tab={item.id}
              onClick={() => onSelectTab(item.id)}
              className={`relative flex min-w-0 flex-col items-center justify-center gap-0.5 rounded-md px-0.5 py-1 text-[9.5px] font-bold transition ${
                active
                  ? 'bg-[#4a2c20] text-[#f5efe4]'
                  : 'text-[var(--sol-text-secondary)] hover:bg-[var(--sol-elevated)]'
              }`}
            >
              <div className="relative">
                <Icon className="h-3.5 w-3.5" />
                {item.badge !== undefined && (
                  <span className="absolute -right-2 -top-1 inline-flex h-3 min-w-3 items-center justify-center rounded-full bg-[#b48a3e] px-0.5 font-code text-[8px] font-bold text-[#1a120b]">
                    {item.badge}
                  </span>
                )}
              </div>
              <span className="whitespace-nowrap">{item.mobileLabel}</span>
            </button>
          );
        })}
      </nav>
    </header>
  );
});
