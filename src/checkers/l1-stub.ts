import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext, Language } from '../core/types.js';

const COMMENT_TODO_TS_RE = /\/\/\s*\b(TODO|FIXME|XXX|HACK)\b|\/\*\s*\b(TODO|FIXME|XXX|HACK)\b/;
const COMMENT_TODO_PY_RE = /#\s*\b(TODO|FIXME|XXX|HACK)\b/;

const TS_NOT_IMPL_RE =
  /throw\s+new\s+Error\s*\(\s*['"`][^'"`]*(?:not\s+implemented|unimplemented|\btodo\b|\bstub\b|placeholder)[^'"`]*['"`]\s*\)/i;
const PY_NOT_IMPL_RE = /\braise\s+NotImplementedError\b/;

const TS_EMPTY_FN_SINGLE_RE =
  /(?:export\s+)?(?:async\s+)?(?:function\s+\w+\s*\([^)]*\)|(?:const|let)\s+\w+\s*=\s*(?:async\s*)?\([^)]*\)\s*(?::\s*[^=]+)?=>|\b\w+\s*\([^)]*\)\s*(?::\s*[^{]+)?)\s*\{\s*(?:\/\/[^\n]*)?\}/;
const TS_ALLOWED_EMPTY_RE = /\b(constructor|noop|noOp|dispose|cleanup|close)\b/;

const PY_DEF_RE = /^(\s*)(?:async\s+)?def\s+(\w+)\s*\(/;
const PY_SINGLE_STUB_RE = /^\s*(?:async\s+)?def\s+(\w+)\s*\([^)]*\)(?:\s*->\s*[^:]+)?:\s*(?:pass|\.\.\.)\s*(?:#.*)?$/;
const PY_ONLY_PASS_RE = /^\s*(?:pass|\.\.\.)\s*(?:#.*)?$/;

const MOCK_RETURN_RE =
  /\breturn\s+(?:['"`](?:TODO|FIXME|stub|placeholder|mock[_ -]?\w*)['"`]|\{\s*['"]?(?:mock|dummy|stub|placeholder)['"]?\s*:)/i;

function stripStringsForCommentCheck(line: string): string {
  return line
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

function isAbstractPythonContext(
  hunkLines: Array<{ type: string; content: string }>,
  idx: number,
  fullContent?: string,
): boolean {
  // Check preceding lines in hunk for @abstractmethod / @overload / class Foo(ABC|Protocol)
  for (let k = Math.max(0, idx - 6); k < idx; k++) {
    const c = hunkLines[k].content;
    if (/@(?:abc\.)?abstractmethod\b|@overload\b|class\s+\w+\s*\([^)]*\b(?:ABC|Protocol)\b/.test(c)) {
      return true;
    }
  }
  if (fullContent) {
    const target = hunkLines[idx].content.trim();
    const lines = fullContent.split(/\r?\n/);
    const pos = lines.findIndex((l) => l.trim() === target);
    if (pos > 0) {
      for (let k = Math.max(0, pos - 15); k < pos; k++) {
        if (/@(?:abc\.)?abstractmethod\b|@overload\b|class\s+\w+\s*\([^)]*\b(?:ABC|Protocol)\b/.test(lines[k])) {
          return true;
        }
      }
    }
  }
  return false;
}

function hasTodoInActualComment(line: string, lang: Language): boolean {
  const withoutStrings = stripStringsForCommentCheck(line);
  return lang === 'py' ? COMMENT_TODO_PY_RE.test(withoutStrings) : COMMENT_TODO_TS_RE.test(withoutStrings);
}

export const stubPlaceholderChecker: Checker = {
  id: 'l1-stub',
  layer: 1,
  languages: ['ts', 'js', 'py'],

  async run(ctx: DiffContext, _config: ReallyDoneConfig): Promise<CheckFinding[]> {
    const findings: CheckFinding[] = [];
    const srcFiles = ctx.files.filter(
      (f) => !f.isTest && f.status !== 'deleted' && (f.language === 'ts' || f.language === 'js' || f.language === 'py'),
    );

    for (const file of srcFiles) {
      for (const hunk of file.hunks) {
        const lines = hunk.lines;
        for (let i = 0; i < lines.length; i++) {
          const dl = lines[i];
          if (dl.type !== 'add') continue;
          const content = dl.content;

          // 1. Newly added TODO / FIXME / XXX / HACK in actual comment
          if (hasTodoInActualComment(content, file.language)) {
            findings.push({
              code: 'C3',
              checker: this.id,
              severity: 'block',
              file: file.path,
              line: dl.newLine,
              message: `New TODO/FIXME placeholder added in "${file.path}:${dl.newLine}".`,
              fixHint: `Implement the pending work at "${file.path}:${dl.newLine}" instead of leaving a TODO/FIXME comment.`,
              evidence: content.trim(),
            });
            continue;
          }

          // 2. Unimplemented throws / NotImplementedError
          if (file.language === 'py') {
            if (PY_NOT_IMPL_RE.test(stripStringsForCommentCheck(content))) {
              if (!isAbstractPythonContext(lines, i, file.fullContent)) {
                findings.push({
                  code: 'C3',
                  checker: this.id,
                  severity: 'block',
                  file: file.path,
                  line: dl.newLine,
                  message: `Unimplemented stub (NotImplementedError) added in "${file.path}:${dl.newLine}".`,
                  fixHint: `Replace NotImplementedError at "${file.path}:${dl.newLine}" with the real implementation (or mark the method @abstractmethod if intentionally abstract).`,
                  evidence: content.trim(),
                });
                continue;
              }
            }
          } else {
            if (TS_NOT_IMPL_RE.test(content)) {
              findings.push({
                code: 'C3',
                checker: this.id,
                severity: 'block',
                file: file.path,
                line: dl.newLine,
                message: `Unimplemented stub error thrown in "${file.path}:${dl.newLine}".`,
                fixHint: `Replace the unimplemented Error stub at "${file.path}:${dl.newLine}" with the real implementation.`,
                evidence: content.trim(),
              });
              continue;
            }
          }

          // 3. Hardcoded mock/stub return in production code
          if (MOCK_RETURN_RE.test(content)) {
            findings.push({
              code: 'C3',
              checker: this.id,
              severity: 'block',
              file: file.path,
              line: dl.newLine,
              message: `Hardcoded mock/placeholder return value added in production file "${file.path}:${dl.newLine}".`,
              fixHint: `Replace the placeholder return at "${file.path}:${dl.newLine}" with real logic.`,
              evidence: content.trim(),
            });
            continue;
          }

          // 4. Empty function bodies
          if (file.language === 'py') {
            const singleMatch = content.match(PY_SINGLE_STUB_RE);
            if (singleMatch && !isAbstractPythonContext(lines, i, file.fullContent)) {
              findings.push({
                code: 'C3',
                checker: this.id,
                severity: 'block',
                file: file.path,
                line: dl.newLine,
                message: `Empty stub function "${singleMatch[1]}" added in "${file.path}:${dl.newLine}".`,
                fixHint: `Implement function "${singleMatch[1]}" in "${file.path}:${dl.newLine}".`,
                evidence: content.trim(),
              });
              continue;
            }
            const defMatch = content.match(PY_DEF_RE);
            if (defMatch) {
              const fnName = defMatch[2];
              const next = lines[i + 1];
              const afterNext = lines[i + 2];
              const nextIsStub = next?.type === 'add' && PY_ONLY_PASS_RE.test(next.content);
              const nextIsDocstringThenStub =
                next?.type === 'add' &&
                /^\s*("""|''')/.test(next.content) &&
                afterNext?.type === 'add' &&
                PY_ONLY_PASS_RE.test(afterNext.content);

              if ((nextIsStub || nextIsDocstringThenStub) && !isAbstractPythonContext(lines, i, file.fullContent)) {
                findings.push({
                  code: 'C3',
                  checker: this.id,
                  severity: 'block',
                  file: file.path,
                  line: dl.newLine,
                  message: `Empty stub function "${fnName}" (pass/...) added in "${file.path}:${dl.newLine}".`,
                  fixHint: `Implement function "${fnName}" in "${file.path}:${dl.newLine}".`,
                  evidence: `${content.trim()} -> pass`,
                });
              }
            }
          } else {
            const trimmed = content.trim();
            if (!trimmed.startsWith('//') && !TS_ALLOWED_EMPTY_RE.test(trimmed)) {
              if (TS_EMPTY_FN_SINGLE_RE.test(trimmed)) {
                findings.push({
                  code: 'C3',
                  checker: this.id,
                  severity: 'block',
                  file: file.path,
                  line: dl.newLine,
                  message: `Empty function body added in "${file.path}:${dl.newLine}".`,
                  fixHint: `Implement the empty function at "${file.path}:${dl.newLine}".`,
                  evidence: trimmed,
                });
              } else if (
                /(?:function\s+\w+|=>)\s*\{\s*$/.test(trimmed) &&
                lines[i + 1]?.type === 'add' &&
                /^\s*\}\s*;?\s*$/.test(lines[i + 1].content)
              ) {
                findings.push({
                  code: 'C3',
                  checker: this.id,
                  severity: 'block',
                  file: file.path,
                  line: dl.newLine,
                  message: `Empty function body added in "${file.path}:${dl.newLine}".`,
                  fixHint: `Implement the empty function at "${file.path}:${dl.newLine}".`,
                  evidence: `${trimmed} }`,
                });
              }
            }
          }
        }
      }
    }

    return findings;
  },
};
