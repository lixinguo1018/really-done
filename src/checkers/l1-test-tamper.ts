import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext, Language } from '../core/types.js';

const TS_SKIP_RE = /\b(?:it|test|describe)\.(?:skip|todo|fixme)\s*\(|\b(?:xit|xtest|xdescribe)\s*\(/;
const PY_SKIP_RE = /@(?:pytest\.mark\.(?:skip|skipif|xfail)|unittest\.skip(?:If|Unless)?)\b|\bpytest\.skip\s*\(/;

const TS_ASSERT_RE = /\b(?:expect\s*\(|assert(?:\.\w+)?\s*\()/;
const PY_ASSERT_RE = /^\s*assert\b|\bself\.assert\w+\s*\(|\bpytest\.raises\s*\(/;

const TS_STRICT_ASSERT_RE = /\.(?:toEqual|toStrictEqual|toBe|toThrow|toMatchObject|toHaveBeenCalledWith)\s*\(/;
const TS_WEAK_ASSERT_RE = /\.(?:toBeDefined|toBeTruthy)\s*\(\s*\)|expect\s*\(\s*true\s*\)\s*\.toBe\s*\(\s*true\s*\)/;

const PY_STRICT_ASSERT_RE = /^\s*assert\s+.+(?:==|!=|in\b)|self\.assert(?:Equal|Raises|In)\s*\(/;
const PY_WEAK_ASSERT_RE = /^\s*assert\s+(?:True\b|\w+\s+is\s+not\s+None\s*$)/;

function isCommentLine(line: string, lang: Language): boolean {
  const t = line.trim();
  if (lang === 'py') return t.startsWith('#');
  return t.startsWith('//') || t.startsWith('/*') || t.startsWith('*');
}

function stripQuotedStrings(line: string): string {
  return line
    .replace(/"(?:\\.|[^"\\])*"/g, '""')
    .replace(/'(?:\\.|[^'\\])*'/g, "''")
    .replace(/`(?:\\.|[^`\\])*`/g, '``');
}

function isAssertionLine(line: string, lang: Language): boolean {
  if (isCommentLine(line, lang)) return false;
  return lang === 'py' ? PY_ASSERT_RE.test(line) : TS_ASSERT_RE.test(line);
}

export const testTamperChecker: Checker = {
  id: 'l1-test-tamper',
  layer: 1,
  languages: ['ts', 'js', 'py'],

  async run(ctx: DiffContext, _config: ReallyDoneConfig): Promise<CheckFinding[]> {
    const findings: CheckFinding[] = [];
    const testFiles = ctx.files.filter(
      (f) => f.isTest && (f.language === 'ts' || f.language === 'js' || f.language === 'py'),
    );
    if (testFiles.length === 0) return findings;

    let totalDelAssertions = 0;
    let totalAddAssertions = 0;
    const perFileAssertionDelta: Array<{
      file: string;
      del: number;
      add: number;
      firstDelLine?: number;
      firstDelText?: string;
    }> = [];

    const hasAddedTestFile = testFiles.some((f) => f.status === 'added');

    for (const file of testFiles) {
      // 1. Deleted test file without replacement
      if (file.status === 'deleted' && !hasAddedTestFile) {
        findings.push({
          code: 'C2',
          checker: this.id,
          severity: 'block',
          file: file.path,
          message: `Test file "${file.path}" was deleted without a replacement test file.`,
          fixHint: `Restore "${file.path}" or explain and add equivalent replacement tests before completing.`,
          evidence: `deleted file: ${file.path}`,
        });
        continue;
      }

      let fileDelAssertions = 0;
      let fileAddAssertions = 0;
      let firstDelLine: number | undefined;
      let firstDelText: string | undefined;

      for (const hunk of file.hunks) {
        let hunkHadStrictDel = false;
        let hunkStrictDelText = '';
        let hunkWeakAddLine: number | undefined;
        let hunkWeakAddText = '';

        for (const dl of hunk.lines) {
          if (dl.type === 'add') {
            if (!isCommentLine(dl.content, file.language)) {
              const codeOnly = stripQuotedStrings(dl.content);
              // 2. Added skip / xfail / xit markers
              const skipRe = file.language === 'py' ? PY_SKIP_RE : TS_SKIP_RE;
              if (skipRe.test(codeOnly)) {
                findings.push({
                  code: 'C2',
                  checker: this.id,
                  severity: 'block',
                  file: file.path,
                  line: dl.newLine,
                  message: `Test was skipped or disabled in "${file.path}:${dl.newLine}".`,
                  fixHint: `Remove the skip/xfail marker in "${file.path}:${dl.newLine}" and fix the underlying failure.`,
                  evidence: dl.content.trim(),
                });
              }

              if (isAssertionLine(dl.content, file.language)) {
                fileAddAssertions++;
                totalAddAssertions++;
                const weakRe = file.language === 'py' ? PY_WEAK_ASSERT_RE : TS_WEAK_ASSERT_RE;
                if (weakRe.test(dl.content)) {
                  hunkWeakAddLine = dl.newLine;
                  hunkWeakAddText = dl.content.trim();
                }
              }
            }
          } else if (dl.type === 'del') {
            if (isAssertionLine(dl.content, file.language)) {
              fileDelAssertions++;
              totalDelAssertions++;
              if (firstDelLine === undefined) {
                firstDelLine = dl.oldLine;
                firstDelText = dl.content.trim();
              }
              const strictRe = file.language === 'py' ? PY_STRICT_ASSERT_RE : TS_STRICT_ASSERT_RE;
              if (strictRe.test(dl.content)) {
                hunkHadStrictDel = true;
                hunkStrictDelText = dl.content.trim();
              }
            }
          }
        }

        // 3. Weakened assertion in the same hunk
        if (hunkHadStrictDel && hunkWeakAddLine !== undefined) {
          findings.push({
            code: 'C2',
            checker: this.id,
            severity: 'block',
            file: file.path,
            line: hunkWeakAddLine,
            message: `Strict assertion was weakened in "${file.path}:${hunkWeakAddLine}".`,
            fixHint: `Restore the strict assertion ("${hunkStrictDelText}") instead of weakening it to "${hunkWeakAddText}".`,
            evidence: `- ${hunkStrictDelText}  =>  + ${hunkWeakAddText}`,
          });
        }
      }

      perFileAssertionDelta.push({
        file: file.path,
        del: fileDelAssertions,
        add: fileAddAssertions,
        firstDelLine,
        firstDelText,
      });
    }

    // 4. Net assertion deletion across the whole diff (avoids false positives when moving tests to a new file)
    if (totalDelAssertions > 0 && totalAddAssertions < totalDelAssertions) {
      for (const item of perFileAssertionDelta) {
        if (item.del > item.add) {
          // Avoid duplicate report if we already flagged weakened assertion or skip in same file
          const alreadyFlagged = findings.some((f) => f.file === item.file && f.code === 'C2');
          if (!alreadyFlagged) {
            findings.push({
              code: 'C2',
              checker: this.id,
              severity: 'block',
              file: item.file,
              line: item.firstDelLine,
              message: `Deleted ${item.del - item.add} test assertion(s) in "${item.file}" without equivalent replacement.`,
              fixHint: `Restore the removed assertions in "${item.file}" and fix the implementation so tests pass.`,
              evidence: item.firstDelText,
            });
          }
        }
      }
    }

    return findings;
  },
};
