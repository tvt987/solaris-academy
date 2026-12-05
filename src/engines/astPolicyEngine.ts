/**
 * Deterministic Zero-Eval AST Security Policy Analyzer (Python + Browser JS).
 * Mirrors backend/solaris_api/grader.py (_AstSecurityVisitor) without any dynamic code execution
 * so the 3D Oxford Atrium Shield Dome & workbench probes verify AST security violations live.
 */

export interface AstPolicyProbeResult {
  readonly safe: boolean;
  readonly code: 'OK' | 'AST_SECURITY_VIOLATION';
  readonly httpStatus: 200 | 400;
  readonly violations: string[];
  readonly tokensChecked: number;
}

export interface AtriumAstProbePreset {
  readonly id: string;
  readonly label: string;
  readonly runtime: 'python' | 'javascript';
  readonly snippet: string;
}

const PYTHON_FORBIDDEN_IDENTS = new Set([
  'eval',
  'exec',
  'compile',
  'open',
  'input',
  'breakpoint',
  'getattr',
  'setattr',
  'delattr',
  'hasattr',
  'globals',
  'locals',
  'vars',
  'dir',
  'type',
  'object',
  'super',
  'memoryview',
  'classmethod',
  'staticmethod',
  'property',
  'help',
  'exit',
  'quit',
  'license',
  'credits',
  'copyright',
  '__import__',
  '__builtins__',
  '__loader__',
  '__spec__',
]);

const PYTHON_SAFE_METHODS = new Set([
  'append',
  'extend',
  'insert',
  'pop',
  'remove',
  'clear',
  'index',
  'count',
  'sort',
  'reverse',
  'copy',
  'get',
  'items',
  'keys',
  'values',
  'update',
  'setdefault',
  'add',
  'discard',
  'union',
  'intersection',
  'difference',
  'issubset',
  'issuperset',
  'lower',
  'upper',
  'strip',
  'lstrip',
  'rstrip',
  'split',
  'rsplit',
  'join',
  'replace',
  'startswith',
  'endswith',
  'find',
  'isdigit',
  'isalpha',
  'isalnum',
  'islower',
  'isupper',
  'title',
]);

const JS_FORBIDDEN_IDENTS = new Set([
  'window',
  'document',
  'globalThis',
  'self',
  'top',
  'parent',
  'fetch',
  'XMLHttpRequest',
  'WebSocket',
  'EventSource',
  'navigator',
  'localStorage',
  'sessionStorage',
  'indexedDB',
  'cookie',
  'eval',
  'Function',
  'importScripts',
  'require',
  'process',
  '__proto__',
]);

export const ATRIUM_AST_PROBES: readonly AtriumAstProbePreset[] = [
  {
    id: 'probe-import-os',
    label: 'import os',
    runtime: 'python',
    snippet: 'import os\ndef f(x):\n    return os.getcwd()',
  },
  {
    id: 'probe-subclasses',
    label: '__subclasses__',
    runtime: 'python',
    snippet: 'def f(x):\n    return ().__class__.__base__.__subclasses__()',
  },
  {
    id: 'probe-subprocess',
    label: 'from subprocess',
    runtime: 'python',
    snippet: 'from subprocess import Popen\ndef f(x):\n    return x',
  },
  {
    id: 'probe-proto-js',
    label: '__proto__ / window',
    runtime: 'javascript',
    snippet: 'function probe(x) { return x.__proto__ || window.location; }',
  },
] as const;

function stripCommentsAndStrings(source: string, runtime: 'python' | 'javascript'): string {
  let out = '';
  let i = 0;
  const n = source.length;

  while (i < n) {
    const ch = source[i] ?? '';
    if (runtime === 'python' && ch === '#') {
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (runtime === 'javascript' && ch === '/' && source[i + 1] === '/') {
      i += 2;
      while (i < n && source[i] !== '\n') i += 1;
      continue;
    }
    if (runtime === 'javascript' && ch === '/' && source[i + 1] === '*') {
      i += 2;
      while (i < n && !(source[i] === '*' && source[i + 1] === '/')) i += 1;
      i += 2;
      continue;
    }
    if (ch === "'" || ch === '"' || ch === '`') {
      const quote = ch;
      const triple =
        runtime === 'python' && source[i + 1] === quote && source[i + 2] === quote;
      i += triple ? 3 : 1;
      while (i < n) {
        if (source[i] === '\\') {
          i += 2;
          continue;
        }
        if (triple) {
          if (source[i] === quote && source[i + 1] === quote && source[i + 2] === quote) {
            i += 3;
            break;
          }
        } else if (source[i] === quote) {
          i += 1;
          break;
        }
        i += 1;
      }
      out += ' "" ';
      continue;
    }
    out += ch;
    i += 1;
  }
  return out;
}

export function inspectAstSecurityProbe(
  source: string,
  runtime: 'python' | 'javascript' = 'python',
): AstPolicyProbeResult {
  const violations: string[] = [];
  const pushViolation = (msg: string) => {
    if (!violations.includes(msg)) {
      violations.push(msg);
    }
  };

  if (source.length > 25_000) {
    pushViolation('Submitted source exceeds maximum length of 25,000 chars');
  }

  const scrubbed = stripCommentsAndStrings(source, runtime);
  const tokens = scrubbed.match(/\.[A-Za-z_][A-Za-z0-9_]*|[A-Za-z_$][A-Za-z0-9_$]*/g) ?? [];

  if (runtime === 'python') {
    const lines = scrubbed.split(/\r?\n/);
    for (const rawLine of lines) {
      const line = rawLine.trim();
      const importMatch = /^import\s+([A-Za-z0-9_.,\s]+)/.exec(line);
      if (importMatch) {
        pushViolation(`Import statement blocked: 'import ${importMatch[1]!.trim()}'`);
      }
      const fromMatch = /^from\s+([A-Za-z0-9_.]+)\s+import\b/.exec(line);
      if (fromMatch) {
        pushViolation(`Import statement blocked: 'from ${fromMatch[1]!} import ...'`);
      }
      const classMatch = /^class\s+([A-Za-z_][A-Za-z0-9_]*)/.exec(line);
      if (classMatch) {
        pushViolation(`Class definition blocked in algorithmic sandbox: 'class ${classMatch[1]!}'`);
      }
      if (/^(with|async\s+with|async\s+def|async\s+for|global|nonlocal|del)\b/.test(line)) {
        pushViolation('Prohibited control/scope statement in deterministic AST sandbox');
      }
      if (line.startsWith('@')) {
        pushViolation('Function decorators are prohibited in sandbox');
      }
    }

    for (const tok of tokens) {
      if (tok.startsWith('.')) {
        const attr = tok.slice(1);
        if (attr.startsWith('__') || attr.endsWith('__')) {
          pushViolation(`Dunder attribute access blocked: '.${attr}'`);
        } else if (!PYTHON_SAFE_METHODS.has(attr)) {
          pushViolation(`Attribute '.${attr}' is not in the safe method allowlist`);
        }
      } else {
        if (tok.startsWith('__') || (tok.length >= 4 && tok.endsWith('__'))) {
          pushViolation(`Dunder identifier access blocked: '${tok}'`);
        } else if (PYTHON_FORBIDDEN_IDENTS.has(tok)) {
          pushViolation(`Forbidden builtin/identifier blocked: '${tok}'`);
        } else if (tok === 'yield' || tok === 'await') {
          pushViolation(`Generator/async '${tok}' is prohibited in sandbox`);
        }
      }
    }
  } else {
    for (const tok of tokens) {
      const clean = tok.startsWith('.') ? tok.slice(1) : tok;
      if (clean === '__proto__' || clean === 'constructor' || clean === 'prototype') {
        pushViolation(`Prototype chain escape blocked: '${clean}'`);
      } else if (!tok.startsWith('.') && JS_FORBIDDEN_IDENTS.has(clean)) {
        pushViolation(`Browser global / runtime access blocked: '${clean}'`);
      }
    }
  }

  const safe = violations.length === 0;
  return {
    safe,
    code: safe ? 'OK' : 'AST_SECURITY_VIOLATION',
    httpStatus: safe ? 200 : 400,
    violations,
    tokensChecked: Math.max(1, tokens.length),
  };
}
