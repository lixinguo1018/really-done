import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { parsePlanMarkdown } from '../src/core/plan-parser.js';
import { mergePlanAndTranscript, parseTranscriptContent } from '../src/core/transcript-parser.js';
import { parseUnifiedDiff } from '../src/core/git-diff.js';
import { runEngine } from '../src/core/engine.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import {
  DEFAULT_CHECKERS,
  createSemanticJudgeChecker,
  uncheckedPlanChecker,
} from '../src/checkers/index.js';
import { buildJudgePrompt } from '../src/checkers/l2-judge.js';
import { installHooks } from '../src/adapters/init.js';
import type { DiffContext } from '../src/core/types.js';

test('parsePlanMarkdown ignores fenced code blocks and marks optional items', () => {
  const md = [
    '# Plan',
    '- [x] Core API',
    '- [ ] Add retry logic',
    '- [ ] Nice to have metrics (optional)',
    '```md',
    '- [ ] Example checkbox in docs',
    '```',
    '## Phase 2',
    '- [ ] Future item',
  ].join('\n');

  const items = parsePlanMarkdown(md);
  assert.equal(items.length, 4);
  assert.equal(items[0].checked, true);
  assert.equal(items[1].checked, false);
  assert.equal(items[1].optional, false);
  assert.equal(items[2].optional, true);
  assert.equal(items[3].optional, true);
});

test('anti-loop guard degrades to pass after maxBlocks consecutive blocks', async () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'really-done-loop-'));
  try {
    const ctx: DiffContext = {
      repoRoot: tmpDir,
      baseRef: 'HEAD',
      treeHash: 'abc123',
      files: [],
      plan: parsePlanMarkdown('- [ ] Unfinished step'),
      planPath: 'PLAN.md',
      evidence: [],
    };
    const cfg = { ...DEFAULT_CONFIG, maxBlocks: 2 };

    const v1 = await runEngine(ctx, [uncheckedPlanChecker], cfg, { sessionId: 's1', trackLoop: true });
    assert.equal(v1.status, 'block');
    assert.equal(v1.degraded, false);

    const v2 = await runEngine(ctx, [uncheckedPlanChecker], cfg, { sessionId: 's1', trackLoop: true });
    assert.equal(v2.status, 'block');
    assert.equal(v2.degraded, false);

    const v3 = await runEngine(ctx, [uncheckedPlanChecker], cfg, { sessionId: 's1', trackLoop: true });
    assert.equal(v3.status, 'pass');
    assert.equal(v3.degraded, true);
    assert.match(v3.degradedReason ?? '', /max consecutive blocks/);
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('Layer 2 semantic judge flags PARTIAL and MISSING items via pluggable transport', async () => {
  const mockTransport = async () =>
    JSON.stringify({
      items: [
        { id: 'P1', verdict: 'DONE', missingClause: '', reason: 'Timeout added' },
        { id: 'P2', verdict: 'MISSING', missingClause: 'Add 3x retry', reason: 'No retry loop implemented', file: 'src/http.ts', line: 1 },
      ],
    });

  const judge = createSemanticJudgeChecker(mockTransport);
  const ctx: DiffContext = {
    repoRoot: '',
    baseRef: 'HEAD',
    treeHash: 't1',
    plan: parsePlanMarkdown('- [x] Add timeout\n- [x] Add 3x retry'),
    files: parseUnifiedDiff(
      'diff --git a/src/http.ts b/src/http.ts\n--- a/src/http.ts\n+++ b/src/http.ts\n@@ -1 +1,2 @@\n+export const timeout = 5000;\n',
    ),
    evidence: [],
  };

  const verdict = await runEngine(
    ctx,
    [...DEFAULT_CHECKERS.filter((c) => c.layer === 1), judge],
    { ...DEFAULT_CONFIG, judge: { enabled: true } },
  );

  assert.equal(verdict.status, 'block');
  assert.equal(verdict.findings.length, 1);
  assert.equal(verdict.findings[0].code, 'C6');
  assert.equal(verdict.findings[0].planItemId, 'P2');
});

test('installHooks generates Claude Code, Cursor, GitHub Action, and Skill configs cleanly', () => {
  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'really-done-init-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd: tmpDir });
    const installed = installHooks(tmpDir, { claude: true, cursor: true, git: true, github: true, skill: true });
    assert.ok(installed.some((i) => i.includes('.claude/settings.json')));
    assert.ok(installed.some((i) => i.includes('.cursor/hooks.json')));
    assert.ok(installed.some((i) => i.includes('.git/hooks/pre-commit')));
    assert.ok(installed.some((i) => i.includes('.github/workflows/really-done.yml')));
    assert.ok(installed.some((i) => i.includes('SKILL.md')));

    const claudeCfg = JSON.parse(fs.readFileSync(path.join(tmpDir, '.claude/settings.json'), 'utf8'));
    assert.ok(Array.isArray(claudeCfg.hooks.Stop));
    assert.ok(Array.isArray(claudeCfg.hooks.PreToolUse));
  } finally {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  }
});

test('CLI claude-pre-bash hook blocks git commit --no-verify with exit 2', () => {
  const cliPath = path.resolve(process.cwd(), 'src/cli.ts');
  const blocked = spawnSync(process.execPath, ['--import', 'tsx', cliPath, 'check', '--hook', 'claude-pre-bash'], {
    input: JSON.stringify({ tool_input: { command: 'git commit -m "wip" --no-verify' } }),
    encoding: 'utf8',
  });
  assert.equal(blocked.status, 2);
  assert.match(blocked.stderr, /\[C2\]/);

  const allowed = spawnSync(process.execPath, ['--import', 'tsx', cliPath, 'check', '--hook', 'claude-pre-bash'], {
    input: JSON.stringify({ tool_input: { command: 'git commit -m "feat: ok"' } }),
    encoding: 'utf8',
  });
  assert.equal(allowed.status, 0);
});

test('parseTranscriptContent extracts multi-turn user TODOs and skips tool_result / system tags / trivial acks', () => {
  const jsonl = [
    JSON.stringify({ type: 'user', message: { role: 'user', content: 'Add CSV export endpoint with UTF-8 BOM' } }),
    JSON.stringify({ type: 'assistant', message: { role: 'assistant', content: 'Working on it...' } }),
    JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [
          { type: 'tool_result', text: 'should be ignored' },
          { type: 'text', text: '<system-reminder>internal</system-reminder>\nAlso make sure:\n- Reject empty rows with HTTP 400\n- Add rate limit header X-RateLimit-Remaining' },
        ],
      },
    }),
    JSON.stringify({ type: 'user', message: { role: 'user', content: 'ok' } }),
  ].join('\n');

  const items = parseTranscriptContent(jsonl);
  assert.equal(items.length, 3);
  assert.equal(items[0].id, 'T1');
  assert.equal(items[0].round, 1);
  assert.match(items[0].text, /CSV export/);
  assert.equal(items[1].id, 'T2');
  assert.equal(items[1].round, 2);
  assert.match(items[1].text, /Reject empty rows/);
  assert.equal(items[2].id, 'T3');
  assert.match(items[2].text, /X-RateLimit-Remaining/);

  const planItems = parsePlanMarkdown('- [x] Add CSV export endpoint with UTF-8 BOM\n- [x] Add unit tests');
  const merged = mergePlanAndTranscript(planItems, items);
  // Deduplicates "Add CSV export endpoint with UTF-8 BOM"
  assert.equal(merged.length, 4);

  const prompt = buildJudgePrompt({
    repoRoot: '',
    baseRef: 'HEAD',
    treeHash: 'h1',
    files: [],
    plan: merged,
    evidence: [],
  });
  assert.match(prompt, /\[P1\] \(from PLAN\.md\)/);
  assert.match(prompt, /\[T2\] \(spoken in user turn #2\)/);
});

test('parseTranscriptContent splits inline numbered lists without truncating later constraints', () => {
  const jsonl = JSON.stringify({
    type: 'user',
    message: {
      role: 'user',
      content:
        'Please follow all rules: 1. Add utf-8 header to all python files 2. Write docstrings in English 3. Never leave TODO comments in output 4. Validate negative inputs with ValueError',
    },
  });
  const items = parseTranscriptContent(jsonl);
  assert.equal(items.length, 4);
  assert.match(items[3].text, /Validate negative inputs with ValueError/);
});
