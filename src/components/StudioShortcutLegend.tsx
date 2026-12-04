import type { Locale } from '../types/lms';

interface StudioShortcutLegendProps {
  open: boolean;
  locale: Locale;
  onClose: () => void;
}

export function StudioShortcutLegend({
  open,
  locale,
  onClose,
}: StudioShortcutLegendProps) {
  if (!open) return null;

  const items = [
    {
      keys: '1 – 5',
      desc:
        locale === 'vi'
          ? 'Chuyển tab: Khóa Học 3D · Thuật Toán · Kiến Trúc · Code Lab · SM-2'
          : 'Switch tabs: 3D Tracks · Algorithms · System Design · Sandbox · SM-2',
    },
    {
      keys: 'Space',
      desc:
        locale === 'vi'
          ? 'Dừng/chạy gói tin 3D Topology (hoặc lật thẻ ở tab SM-2)'
          : 'Play/pause 3D Topology traffic (or flip card in SM-2 tab)',
    },
    {
      keys: 'R',
      desc:
        locale === 'vi'
          ? 'Đặt lại góc camera 3D về góc Isometric chuẩn'
          : 'Smoothly reset 3D camera to Isometric preset',
    },
    {
      keys: 'L',
      desc:
        locale === 'vi'
          ? 'Chuyển đổi nhanh ngôn ngữ EN / VI'
          : 'Toggle English / Vietnamese interface',
    },
    {
      keys: '? / Esc',
      desc:
        locale === 'vi'
          ? 'Mở hoặc đóng bảng phím tắt Studio'
          : 'Open or dismiss VIP Pro Studio hotkey legend',
    },
  ];

  return (
    <div
      role="dialog"
      aria-modal="false"
      aria-label={locale === 'vi' ? 'Phím tắt Solaris Studio' : 'Solaris Studio Keyboard Shortcuts'}
      data-testid="studio-shortcut-legend"
      className="no-print fixed right-4 bottom-4 z-50 w-[min(92vw,380px)] rounded-2xl border border-[var(--sol-border-strong)] bg-[var(--sol-surface)]/95 p-4 text-[var(--sol-text)] shadow-2xl backdrop-blur-xl"
    >
      <div className="flex items-center justify-between gap-2 border-b border-[var(--sol-border)] pb-2.5">
        <div>
          <div className="font-code text-[10px] font-bold tracking-[0.15em] uppercase text-blue-700 dark:text-blue-400">
            VIP PRO STUDIO · HOTKEYS
          </div>
          <div className="font-editorial text-base font-bold">
            {locale === 'vi' ? 'Phím Tắt Phòng Lab 3D' : 'Engineering Studio Shortcuts'}
          </div>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label={locale === 'vi' ? 'Đóng bảng phím tắt' : 'Close keyboard shortcuts'}
          className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-lg border border-[var(--sol-border-strong)] bg-[var(--sol-bg)] text-[var(--sol-text-secondary)] transition-colors hover:border-blue-600 hover:text-blue-700 dark:hover:text-blue-300"
        >
          <svg
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
            className="h-3.5 w-3.5"
            aria-hidden="true"
          >
            <path d="M18 6 6 18" />
            <path d="m6 6 12 12" />
          </svg>
        </button>
      </div>

      <ul className="mt-3 space-y-2">
        {items.map((item) => (
          <li
            key={item.keys}
            className="flex items-start justify-between gap-3 text-xs leading-snug"
          >
            <kbd className="shrink-0 rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-bg)] px-2 py-0.5 font-code text-[10px] font-bold text-blue-700 dark:text-blue-300">
              {item.keys}
            </kbd>
            <span className="text-right text-[var(--sol-text-secondary)]">{item.desc}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
