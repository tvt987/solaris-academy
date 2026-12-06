import { describe, expect, it } from 'vitest';
import { PROJECT_DOCS, parseMarkdownBlocks } from '../ProjectDocsDrawer';
import drawerSource from '../ProjectDocsDrawer.tsx?raw';

const FORBIDDEN_EMOJI_RE = /[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/u;
const RAW_HTML_INJECTION_RE =
  /<\s*(script|iframe|object|embed|img|svg|style|link|meta)\b|on(?:error|load|click)\s*=|javascript:/i;

describe('Solaris Academy 4-File Engineering Dossier & ProjectDocsDrawer', () => {
  it('1. loads all 4 standalone markdown docs non-empty with valid metadata', () => {
    expect(PROJECT_DOCS).toHaveLength(4);
    expect(PROJECT_DOCS.map((d) => d.filename)).toEqual([
      'docs/01-project-overview.md',
      'docs/02-user-guide.md',
      'docs/03-tech-architecture.md',
      'docs/04-engineering-skills.md',
    ]);

    for (const doc of PROJECT_DOCS) {
      expect(doc.markdown.trim().length, `${doc.filename} should be rich and non-empty`).toBeGreaterThan(2000);
      expect(doc.tabLabelVi.length).toBeGreaterThan(3);
      expect(doc.tabLabelEn.length).toBeGreaterThan(3);
    }
  });

  it('2. verifies factual bilingual domain sections across all 4 docs', () => {
    const [overview, userGuide, techArch, skills] = PROJECT_DOCS;

    expect(overview?.markdown).toContain('livingAtriumActors.ts');
    expect(overview?.markdown).toContain('campusActivityDirector.ts');
    expect(overview?.markdown).toContain('SuperMemo-2');
    expect(overview?.markdown).toContain('HMAC-SHA256');

    expect(userGuide?.markdown).toContain('Live Q&A');
    expect(userGuide?.markdown).toContain('Lab Demo');
    expect(userGuide?.markdown).toContain('Honors Award');
    expect(userGuide?.markdown).toContain('Zero-Eval');
    expect(userGuide?.markdown).toContain('SM-2');
    expect(userGuide?.markdown).toContain('HMAC');

    expect(techArch?.markdown).toContain('19.1.0');
    expect(techArch?.markdown).toContain('0.187.0');
    expect(techArch?.markdown).toContain('0.115.6');
    expect(techArch?.markdown).toContain('PointLight');
    expect(techArch?.markdown).toContain('SwiftShader');
    expect(techArch?.markdown).toContain('tvt:pause-bg-webgl');
    expect(techArch?.markdown).toContain("script-src 'self'");

    expect(skills?.markdown).toContain('jsInterpreter.ts');
    expect(skills?.markdown).toContain('grader.py');
    expect(skills?.markdown).toContain('golden_vectors.json');
    expect(skills?.markdown).toContain('Vitest');
  });

  it('3. enforces zero UI emojis, zero dingbats, and zero raw HTML injection tags', () => {
    for (const doc of PROJECT_DOCS) {
      expect(
        FORBIDDEN_EMOJI_RE.test(doc.markdown),
        `Forbidden emoji/dingbat found in ${doc.filename}`,
      ).toBe(false);
      expect(
        RAW_HTML_INJECTION_RE.test(doc.markdown),
        `Forbidden raw HTML injection tag found in ${doc.filename}`,
      ).toBe(false);
    }

    expect(FORBIDDEN_EMOJI_RE.test(drawerSource)).toBe(false);
    expect(drawerSource).not.toContain('dangerouslySetInnerHTML');
    expect(drawerSource).not.toContain('innerHTML');
    expect(/(?<![A-Za-z0-9_$.])eval\s*\(/.test(drawerSource)).toBe(false);
    expect(/\bnew\s+Function\s*\(/.test(drawerSource)).toBe(false);
    expect(drawerSource).toContain('tvt:pause-bg-webgl');
  });

  it('4. parses headings, tables, code blocks, lists, and UTF-8 BOM cleanly', () => {
    for (const doc of PROJECT_DOCS) {
      const blocks = parseMarkdownBlocks(`\uFEFF${doc.markdown}`);
      const h1s = blocks.filter((b) => b.kind === 'heading' && b.level === 1);
      const h2s = blocks.filter((b) => b.kind === 'heading' && b.level === 2);
      const tables = blocks.filter((b) => b.kind === 'table');

      expect(h1s.length, `${doc.filename} needs an H1 title`).toBe(1);
      expect(h2s.length, `${doc.filename} needs multiple H2 sections`).toBeGreaterThanOrEqual(4);
      expect(tables.length, `${doc.filename} should include structured tables`).toBeGreaterThanOrEqual(1);
    }

    const techBlocks = parseMarkdownBlocks(PROJECT_DOCS[2]!.markdown);
    expect(techBlocks.some((b) => b.kind === 'code')).toBe(true);
  });
});
