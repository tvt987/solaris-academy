import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import overviewDoc from '../../docs/01-project-overview.md?raw';
import userGuideDoc from '../../docs/02-user-guide.md?raw';
import techArchDoc from '../../docs/03-tech-architecture.md?raw';
import skillsDoc from '../../docs/04-engineering-skills.md?raw';
import type { Locale } from '../types/lms';

export interface ProjectDocEntry {
  readonly id: string;
  readonly filename: string;
  readonly tabLabelVi: string;
  readonly tabLabelEn: string;
  readonly subtitleVi: string;
  readonly subtitleEn: string;
  readonly markdown: string;
}

export const PROJECT_DOCS: readonly ProjectDocEntry[] = [
  {
    id: 'overview',
    filename: 'docs/01-project-overview.md',
    tabLabelVi: '01 Tổng Quan',
    tabLabelEn: '01 Overview',
    subtitleVi: 'Bài toán thực tế, mục tiêu, thế giới sống 3D & ROI',
    subtitleEn: 'Domain problem, goals, Living World 3D actors & ROI',
    markdown: overviewDoc,
  },
  {
    id: 'user-guide',
    filename: 'docs/02-user-guide.md',
    tabLabelVi: '02 Hướng Dẫn',
    tabLabelEn: '02 User Guide',
    subtitleVi: 'Sa bàn 3D, 4 pha giảng đường, AST Grader, SM-2 & HMAC',
    subtitleEn: '3D Atrium, 4 lecture phases, AST Grader, SM-2 & HMAC',
    markdown: userGuideDoc,
  },
  {
    id: 'tech-architecture',
    filename: 'docs/03-tech-architecture.md',
    tabLabelVi: '03 Công Nghệ',
    tabLabelEn: '03 Tech & Arch',
    subtitleVi: 'Ngăn xếp phiên bản, 5 GLSL shaders, 60 FPS SwiftShader & CSP',
    subtitleEn: 'Exact stack, 5 GLSL shaders, 60 FPS SwiftShader & CSP',
    markdown: techArchDoc,
  },
  {
    id: 'engineering-skills',
    filename: 'docs/04-engineering-skills.md',
    tabLabelVi: '04 Kỹ Năng',
    tabLabelEn: '04 Skills Matrix',
    subtitleVi: 'Ma trận năng lực Solution Architect & bằng chứng mã nguồn',
    subtitleEn: 'Solution Architect competency matrix & code evidence',
    markdown: skillsDoc,
  },
] as const;

export interface ProjectDocsDrawerProps {
  open?: boolean;
  locale?: Locale;
  initialTabIndex?: number;
  onClose?: () => void;
}

type MarkdownBlock =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; text: string; id: string }
  | { kind: 'paragraph'; text: string }
  | { kind: 'blockquote'; lines: string[] }
  | { kind: 'hr' }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'list'; ordered: boolean; items: Array<{ text: string; indent: number }> }
  | { kind: 'table'; headers: string[]; rows: string[][] };

function slugifyHeading(text: string, index: number): string {
  const base = text
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48);
  return `doc-sec-${index}-${base || 'section'}`;
}

function splitTableRow(line: string): string[] {
  const trimmed = line.trim().replace(/^\|/, '').replace(/\|$/, '');
  return trimmed.split('|').map((cell) => cell.trim());
}

function isTableSeparator(line: string): boolean {
  const trimmed = line.trim();
  if (!trimmed.includes('|') || !trimmed.includes('-')) return false;
  const cells = splitTableRow(trimmed);
  return cells.length > 0 && cells.every((c) => /^:?-{3,}:?$/.test(c));
}

export function parseMarkdownBlocks(rawMarkdown: string): MarkdownBlock[] {
  const normalized = rawMarkdown.replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const lines = normalized.split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;
  let headingCounter = 0;

  while (i < lines.length) {
    const line = lines[i] ?? '';
    const trimmed = line.trim();

    if (trimmed === '') {
      i += 1;
      continue;
    }

    // Fenced code block
    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !(lines[i] ?? '').trim().startsWith('```')) {
        codeLines.push(lines[i] ?? '');
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    // Horizontal rule
    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i += 1;
      continue;
    }

    // Headings
    const headingMatch = /^(#{1,4})\s+(.+)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1]!.length as 1 | 2 | 3 | 4;
      const text = headingMatch[2]!.trim();
      headingCounter += 1;
      blocks.push({
        kind: 'heading',
        level,
        text,
        id: slugifyHeading(text, headingCounter),
      });
      i += 1;
      continue;
    }

    // Blockquote
    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length) {
        const qLine = (lines[i] ?? '').trim();
        if (!qLine.startsWith('>')) break;
        quoteLines.push(qLine.replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ kind: 'blockquote', lines: quoteLines });
      continue;
    }

    // GitHub Flavored Markdown Table
    if (trimmed.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? '')) {
      const headers = splitTableRow(trimmed);
      i += 2;
      const rows: string[][] = [];
      while (i < lines.length) {
        const rLine = (lines[i] ?? '').trim();
        if (!rLine || !rLine.includes('|')) break;
        rows.push(splitTableRow(rLine));
        i += 1;
      }
      blocks.push({ kind: 'table', headers, rows });
      continue;
    }

    // Unordered or Ordered List
    const ulMatch = /^(\s*)[-*]\s+(.+)$/.exec(line);
    const olMatch = /^(\s*)\d+\.\s+(.+)$/.exec(line);
    if (ulMatch || olMatch) {
      const ordered = Boolean(olMatch);
      const items: Array<{ text: string; indent: number }> = [];
      while (i < lines.length) {
        const cur = lines[i] ?? '';
        const match = ordered
          ? /^(\s*)\d+\.\s+(.+)$/.exec(cur)
          : /^(\s*)[-*]\s+(.+)$/.exec(cur);
        const altSubMatch = ordered
          ? /^(\s{2,})[-*]\s+(.+)$/.exec(cur)
          : /^(\s{2,})\d+\.\s+(.+)$/.exec(cur);
        const hit = match ?? altSubMatch;
        if (!hit) break;
        const spaces = hit[1]?.length ?? 0;
        items.push({ text: hit[2]!.trim(), indent: Math.min(2, Math.floor(spaces / 2)) });
        i += 1;
      }
      blocks.push({ kind: 'list', ordered, items });
      continue;
    }

    // Paragraph
    const paraLines: string[] = [trimmed];
    i += 1;
    while (i < lines.length) {
      const next = lines[i] ?? '';
      const nextTrim = next.trim();
      if (
        nextTrim === '' ||
        nextTrim.startsWith('```') ||
        nextTrim.startsWith('#') ||
        nextTrim.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrim) ||
        /^(\s*)([-*]|\d+\.)\s+/.test(next) ||
        (nextTrim.includes('|') && i + 1 < lines.length && isTableSeparator(lines[i + 1] ?? ''))
      ) {
        break;
      }
      paraLines.push(nextTrim);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join(' ') });
  }

  return blocks;
}

function isSafeHref(url: string): boolean {
  const clean = url.trim();
  return clean.startsWith('https://') || clean.startsWith('http://') || clean.startsWith('#');
}

function renderInlineMarkdown(text: string): ReactNode {
  const tokenRe = /(`[^`]+`|\*\*[^*]+\*\*|\*[^*]+\*|\[[^\]]+\]\([^)]+\))/g;
  const parts: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRe.exec(text)) !== null) {
    if (match.index > lastIndex) {
      parts.push(
        <Fragment key={`txt-${keyIdx++}`}>{text.slice(lastIndex, match.index)}</Fragment>,
      );
    }

    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      parts.push(
        <code
          key={`code-${keyIdx++}`}
          className="rounded border border-[var(--sol-border-strong)] bg-[var(--sol-elevated)] px-1.5 py-0.5 font-code text-[0.86em] font-semibold text-[#6b3b1e] dark:text-[#e6c478]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      parts.push(
        <strong key={`b-${keyIdx++}`} className="font-bold text-[var(--sol-text)]">
          {renderInlineMarkdown(token.slice(2, -2))}
        </strong>,
      );
    } else if (token.startsWith('*') && token.endsWith('*')) {
      parts.push(
        <em key={`i-${keyIdx++}`} className="italic text-[var(--sol-text)]">
          {renderInlineMarkdown(token.slice(1, -1))}
        </em>,
      );
    } else if (token.startsWith('[')) {
      const linkMatch = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      if (linkMatch) {
        const label = linkMatch[1] ?? '';
        const href = linkMatch[2] ?? '';
        if (isSafeHref(href)) {
          parts.push(
            <a
              key={`a-${keyIdx++}`}
              href={href}
              target={href.startsWith('#') ? undefined : '_blank'}
              rel={href.startsWith('#') ? undefined : 'noopener noreferrer'}
              className="font-semibold text-[#1d4ed8] underline decoration-[#b48a3e]/60 underline-offset-2 hover:text-[#4a2c20] dark:text-[#7dd3fc] dark:hover:text-[#f5efe4]"
            >
              {label}
            </a>,
          );
        } else {
          parts.push(<Fragment key={`a-txt-${keyIdx++}`}>{label}</Fragment>);
        }
      }
    }

    lastIndex = tokenRe.lastIndex;
  }

  if (lastIndex < text.length) {
    parts.push(<Fragment key={`tail-${keyIdx++}`}>{text.slice(lastIndex)}</Fragment>);
  }

  return parts.length === 1 ? parts[0] : parts;
}

function formatJumpLabel(headingText: string, isVi: boolean): string {
  const parts = headingText.split('/').map((s) => s.trim()).filter(Boolean);
  if (parts.length < 2) return headingText;
  if (isVi) return parts[0] ?? headingText;
  const numPrefix = /^(\d+\.\s*)/.exec(parts[0] ?? '')?.[1] ?? '';
  const enPart = parts[1] ?? headingText;
  return numPrefix && !/^\d+\./.test(enPart) ? `${numPrefix}${enPart}` : enPart;
}

export function ProjectDocsDrawer({
  open: controlledOpen,
  locale = 'en',
  initialTabIndex = 0,
  onClose,
}: ProjectDocsDrawerProps) {
  const isControlled = controlledOpen !== undefined;
  const [internalOpen, setInternalOpen] = useState(false);
  const isOpen = isControlled ? controlledOpen : internalOpen;

  const [activeTabIdx, setActiveTabIdx] = useState<number>(() =>
    Math.min(PROJECT_DOCS.length - 1, Math.max(0, initialTabIndex)),
  );
  const [copied, setCopied] = useState(false);
  const scrollContainerRef = useRef<HTMLDivElement | null>(null);
  const copyTimerRef = useRef<number | null>(null);

  const isVi = locale === 'vi';
  const activeDoc = PROJECT_DOCS[activeTabIdx] ?? PROJECT_DOCS[0]!;

  const handleClose = useCallback(() => {
    if (isControlled) {
      onClose?.();
    } else {
      setInternalOpen(false);
    }
  }, [isControlled, onClose]);

  // Pause background WebGL while reading so GPU stays at 0%
  useEffect(() => {
    if (!isOpen) return;
    window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: true } }));
    return () => {
      window.dispatchEvent(new CustomEvent('tvt:pause-bg-webgl', { detail: { paused: false } }));
    };
  }, [isOpen]);

  // Escape key dismissal
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  // Reset scroll to top on tab switch
  useEffect(() => {
    if (scrollContainerRef.current) {
      scrollContainerRef.current.scrollTop = 0;
    }
    setCopied(false);
  }, [activeTabIdx]);

  useEffect(() => {
    return () => {
      if (copyTimerRef.current !== null) {
        window.clearTimeout(copyTimerRef.current);
      }
    };
  }, []);

  const blocks = useMemo(() => parseMarkdownBlocks(activeDoc.markdown), [activeDoc.markdown]);

  const sections = useMemo(
    () =>
      blocks.filter(
        (b): b is Extract<MarkdownBlock, { kind: 'heading' }> => b.kind === 'heading' && b.level === 2,
      ),
    [blocks],
  );

  const handleJumpToSection = useCallback((id: string) => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const target = container.querySelector<HTMLElement>(`#${CSS.escape(id)}`);
    if (target) {
      target.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }
  }, []);

  const handleCopyMarkdown = useCallback(() => {
    const text = activeDoc.markdown.replace(/^\uFEFF/, '');
    const finish = () => {
      setCopied(true);
      if (copyTimerRef.current !== null) window.clearTimeout(copyTimerRef.current);
      copyTimerRef.current = window.setTimeout(() => setCopied(false), 2000);
    };
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(text).then(finish, finish);
    } else {
      finish();
    }
  }, [activeDoc.markdown]);

  if (!isOpen) {
    if (isControlled) return null;
    return (
      <button
        type="button"
        data-testid="project-docs-launcher"
        onClick={() => setInternalOpen(true)}
        className="no-print fixed bottom-4 right-4 z-40 inline-flex cursor-pointer items-center gap-2 rounded-full border border-[#b48a3e] bg-[#4a2c20] px-4 py-2 font-code text-xs font-bold text-[#f5efe4] shadow-xl transition hover:bg-[#5c3828]"
      >
        <span>{isVi ? 'Tài Liệu Dự Án' : 'Docs & Tech'}</span>
      </button>
    );
  }

  return (
    <div
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-[#0c1222]/72 p-2 sm:p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) handleClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={isVi ? 'Tài Liệu Kỹ Thuật Solaris Academy' : 'Solaris Academy Technical Dossier'}
        data-testid="project-docs-drawer"
        className="flex h-[min(90vh,820px)] w-[min(96vw,1060px)] flex-col overflow-hidden rounded-2xl border border-[#b48a3e]/65 bg-[var(--sol-surface)] text-[var(--sol-text)] shadow-2xl"
      >
        {/* Top Masthead */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#b48a3e]/40 bg-[#161f38] px-4 py-3 text-[#f5efe4]">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-[#b48a3e]/60 bg-[#4a2c20] text-[#d4af62]">
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1 0-5H20" />
              </svg>
            </span>
            <div className="min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-code text-[10px] font-bold tracking-[0.14em] uppercase text-[#d4af62]">
                  SOLARIS ACADEMY · ENGINEERING DOSSIER
                </span>
                <span className="hidden rounded border border-[#b48a3e]/40 bg-[#233159] px-1.5 py-0.5 font-code text-[10px] font-semibold text-[#e2e8f0] sm:inline-block">
                  {activeDoc.filename}
                </span>
              </div>
              <p className="truncate text-xs text-[#cbd5e1]">
                {isVi ? activeDoc.subtitleVi : activeDoc.subtitleEn}
              </p>
            </div>
          </div>

          <div className="flex shrink-0 items-center gap-1.5">
            <button
              type="button"
              data-testid="project-docs-copy"
              onClick={handleCopyMarkdown}
              className="inline-flex cursor-pointer items-center gap-1.5 rounded-lg border border-[#b48a3e]/50 bg-[#233159] px-2.5 py-1.5 font-code text-[11px] font-bold text-[#f5efe4] transition hover:border-[#d4af62] hover:bg-[#2d3d6d]"
            >
              {copied ? (
                <>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5 text-emerald-400"
                    aria-hidden="true"
                  >
                    <path d="M20 6 9 17l-5-5" />
                  </svg>
                  <span className="text-emerald-300">{isVi ? 'Đã chép' : 'Copied'}</span>
                </>
              ) : (
                <>
                  <svg
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    className="h-3.5 w-3.5 text-[#d4af62]"
                    aria-hidden="true"
                  >
                    <rect width="14" height="14" x="8" y="8" rx="2" />
                    <path d="M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2" />
                  </svg>
                  <span>{isVi ? 'Chép Markdown' : 'Copy Markdown'}</span>
                </>
              )}
            </button>

            <button
              type="button"
              data-testid="project-docs-close"
              onClick={handleClose}
              aria-label={isVi ? 'Đóng tài liệu' : 'Close documentation'}
              className="inline-flex h-8 w-8 cursor-pointer items-center justify-center rounded-lg border border-[#b48a3e]/45 bg-[#1e294b] text-[#f5efe4] transition hover:border-[#d4af62] hover:bg-[#4a2c20]"
            >
              <svg
                viewBox="0 0 24 24"
                fill="none"
                stroke="currentColor"
                strokeWidth="2"
                strokeLinecap="round"
                strokeLinejoin="round"
                className="h-4 w-4"
                aria-hidden="true"
              >
                <path d="M18 6 6 18" />
                <path d="m6 6 12 12" />
              </svg>
            </button>
          </div>
        </div>

        {/* 4 Standalone Document Tabs */}
        <div
          role="tablist"
          aria-label="Documentation chapters"
          className="grid grid-cols-2 gap-1.5 border-b border-[var(--sol-border)] bg-[var(--sol-elevated)] px-3 py-2 sm:grid-cols-4 sm:px-4"
        >
          {PROJECT_DOCS.map((doc, idx) => {
            const active = idx === activeTabIdx;
            return (
              <button
                key={doc.id}
                type="button"
                role="tab"
                aria-selected={active}
                data-testid={`project-docs-tab-${idx}`}
                onClick={() => setActiveTabIdx(idx)}
                className={`flex cursor-pointer flex-col items-start rounded-xl border px-3 py-2 text-left transition ${
                  active
                    ? 'border-[#b48a3e] bg-[#4a2c20] text-[#f5efe4] shadow-sm'
                    : 'border-[var(--sol-border-strong)] bg-[var(--sol-surface)] text-[var(--sol-text)] hover:border-[#b48a3e]'
                }`}
              >
                <span className="font-code text-xs font-bold">
                  {isVi ? doc.tabLabelVi : doc.tabLabelEn}
                </span>
                <span
                  className={`mt-0.5 line-clamp-1 text-[10.5px] ${
                    active ? 'text-[#e7dec9]' : 'text-[var(--sol-text-muted)]'
                  }`}
                >
                  {isVi ? doc.tabLabelEn : doc.tabLabelVi}
                </span>
              </button>
            );
          })}
        </div>

        {/* Quick Section Jump Bar */}
        {sections.length > 0 && (
          <div className="flex items-center gap-1.5 overflow-x-auto border-b border-[var(--sol-border)] bg-[var(--sol-surface)] px-4 py-2">
            <span className="shrink-0 font-code text-[10px] font-bold tracking-wider uppercase text-[var(--sol-text-muted)]">
              {isVi ? 'Mục nhanh:' : 'Jump:'}
            </span>
            {sections.map((sec) => (
              <button
                key={sec.id}
                type="button"
                onClick={() => handleJumpToSection(sec.id)}
                className="shrink-0 cursor-pointer rounded-md border border-[var(--sol-border-strong)] bg-[var(--sol-elevated)] px-2 py-0.5 font-code text-[10.5px] font-semibold text-[var(--sol-text-secondary)] transition hover:border-[#b48a3e] hover:text-[var(--sol-text)]"
              >
                {formatJumpLabel(sec.text, isVi)}
              </button>
            ))}
          </div>
        )}

        {/* Pure React JSX Markdown Article Body */}
        <div
          ref={scrollContainerRef}
          className="scroll-contain flex-1 overflow-y-auto px-4 py-5 sm:px-7 sm:py-6"
        >
          <article className="mx-auto max-w-4xl space-y-4 text-sm leading-relaxed text-[var(--sol-text-secondary)]">
            {blocks.map((block, bIdx) => {
              switch (block.kind) {
                case 'heading': {
                  if (block.level === 1) {
                    return (
                      <h1
                        key={`b-${bIdx}`}
                        id={block.id}
                        className="font-editorial border-b border-[#b48a3e]/40 pb-2.5 text-2xl font-bold tracking-tight text-[var(--sol-text)] sm:text-3xl"
                      >
                        {renderInlineMarkdown(block.text)}
                      </h1>
                    );
                  }
                  if (block.level === 2) {
                    return (
                      <h2
                        key={`b-${bIdx}`}
                        id={block.id}
                        className="font-editorial scroll-mt-4 pt-3 text-xl font-bold tracking-tight text-[#4a2c20] dark:text-[#e6c478]"
                      >
                        {renderInlineMarkdown(block.text)}
                      </h2>
                    );
                  }
                  if (block.level === 3) {
                    return (
                      <h3
                        key={`b-${bIdx}`}
                        id={block.id}
                        className="pt-2 font-sans text-base font-bold text-[var(--sol-text)]"
                      >
                        {renderInlineMarkdown(block.text)}
                      </h3>
                    );
                  }
                  return (
                    <h4
                      key={`b-${bIdx}`}
                      id={block.id}
                      className="pt-1 font-code text-xs font-bold tracking-wider uppercase text-[var(--sol-text)]"
                    >
                      {renderInlineMarkdown(block.text)}
                    </h4>
                  );
                }

                case 'paragraph':
                  return (
                    <p key={`b-${bIdx}`} className="leading-relaxed text-[var(--sol-text-secondary)]">
                      {renderInlineMarkdown(block.text)}
                    </p>
                  );

                case 'blockquote':
                  return (
                    <blockquote
                      key={`b-${bIdx}`}
                      className="space-y-1.5 rounded-r-xl border-l-4 border-[#b48a3e] bg-[var(--sol-elevated)] px-4 py-3 text-xs leading-relaxed text-[var(--sol-text)] sm:text-sm"
                    >
                      {block.lines.map((qLine, qIdx) =>
                        qLine.trim() === '' ? null : (
                          <p key={`q-${qIdx}`}>{renderInlineMarkdown(qLine)}</p>
                        ),
                      )}
                    </blockquote>
                  );

                case 'hr':
                  return <hr key={`b-${bIdx}`} className="my-4 border-[var(--sol-border-strong)]" />;

                case 'code':
                  return (
                    <div
                      key={`b-${bIdx}`}
                      className="overflow-hidden rounded-xl border border-[#b48a3e]/40 bg-[#121a30] shadow-sm"
                    >
                      <div className="flex items-center justify-between border-b border-[#b48a3e]/25 bg-[#0c1222] px-3 py-1.5 font-code text-[10px] font-bold tracking-wider uppercase text-[#d4af62]">
                        <span>{block.language}</span>
                        <span className="text-[#94a3b8]">SOLARIS ARCHIVE</span>
                      </div>
                      <pre className="overflow-x-auto p-3.5 font-code text-xs leading-relaxed text-[#f5efe4]">
                        <code>{block.code}</code>
                      </pre>
                    </div>
                  );

                case 'list': {
                  const ListTag = block.ordered ? 'ol' : 'ul';
                  return (
                    <ListTag
                      key={`b-${bIdx}`}
                      className={`space-y-1.5 pl-5 ${
                        block.ordered ? 'list-decimal' : 'list-disc'
                      } marker:font-bold marker:text-[#b48a3e]`}
                    >
                      {block.items.map((item, lIdx) => (
                        <li
                          key={`li-${lIdx}`}
                          style={item.indent > 0 ? { marginLeft: `${item.indent * 1.15}rem` } : undefined}
                          className="leading-relaxed text-[var(--sol-text-secondary)]"
                        >
                          {renderInlineMarkdown(item.text)}
                        </li>
                      ))}
                    </ListTag>
                  );
                }

                case 'table':
                  return (
                    <div
                      key={`b-${bIdx}`}
                      className="overflow-x-auto rounded-xl border border-[var(--sol-border-strong)] bg-[var(--sol-surface)]"
                    >
                      <table className="w-full min-w-[540px] border-collapse text-left text-xs">
                        <thead>
                          <tr className="border-b border-[#b48a3e]/45 bg-[#161f38] text-[#f5efe4]">
                            {block.headers.map((h, hIdx) => (
                              <th
                                key={`th-${hIdx}`}
                                className="px-3 py-2.5 font-code text-[11px] font-bold tracking-wide"
                              >
                                {renderInlineMarkdown(h)}
                              </th>
                            ))}
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--sol-border)]">
                          {block.rows.map((row, rIdx) => (
                            <tr
                              key={`tr-${rIdx}`}
                              className={rIdx % 2 === 1 ? 'bg-[var(--sol-elevated)]/65' : ''}
                            >
                              {block.headers.map((_, cIdx) => (
                                <td
                                  key={`td-${cIdx}`}
                                  className="px-3 py-2 align-top leading-snug text-[var(--sol-text-secondary)]"
                                >
                                  {renderInlineMarkdown(row[cIdx] ?? '')}
                                </td>
                              ))}
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  );
              }
            })}
          </article>
        </div>

        {/* Footer Status Strip */}
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--sol-border)] bg-[var(--sol-elevated)] px-4 py-2 font-code text-[10.5px] text-[var(--sol-text-muted)]">
          <span>
            {isVi
              ? 'WebGL nền đã tạm dừng (0% GPU) trong khi bạn đọc tài liệu.'
              : 'Background WebGL paused (0% GPU) while reading technical docs.'}
          </span>
          <span>
            {isVi ? 'Nhấn Esc hoặc vùng tối bên ngoài để đóng' : 'Press Esc or click backdrop to close'}
          </span>
        </div>
      </div>
    </div>
  );
}

export default ProjectDocsDrawer;
