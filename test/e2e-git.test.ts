import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';

const CLI_PATH = path.resolve(process.cwd(), 'dist/cli.js');

function runCli(args: string[], cwd: string, stdin?: string) {
  return spawnSync(process.execPath, [CLI_PATH, ...args], {
    cwd,
    input: stdin,
    encoding: 'utf8',
  });
}

function createRealGitRepo(): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'really-done-e2e-'));
  execFileSync('git', ['init', '-q'], { cwd: dir });
  execFileSync('git', ['config', 'user.email', 'test@really-done.local'], { cwd: dir });
  execFileSync('git', ['config', 'user.name', 'really-done-e2e'], { cwd: dir });
  fs.mkdirSync(path.join(dir, 'src'), { recursive: true });
  fs.writeFileSync(path.join(dir, 'src', 'app.ts'), 'export const add = (a: number, b: number) => a + b;\n');
  fs.writeFileSync(
    path.join(dir, 'src', 'app.test.ts'),
    "import { add } from './app';\nit('adds', () => { expect(add(1, 2)).toBe(3); });\n",
  );
  fs.writeFileSync(path.join(dir, 'PLAN.md'), '# Plan\n- [ ] Add subtract helper\n- [ ] Add unit test\n');
  execFileSync('git', ['add', '-A'], { cwd: dir });
  execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: dir });
  return dir;
}

test('E2E (real git): really-done run records fresh receipt and detects C4 stale evidence after edit', () => {
  const dir = createRealGitRepo();
  try {
    fs.writeFileSync(path.join(dir, 'PLAN.md'), '# Plan\n- [x] Add subtract helper\n- [x] Add unit test\n');
    fs.appendFileSync(path.join(dir, 'src', 'app.ts'), 'export const sub = (a: number, b: number) => a - b;\n');

    // Without running verification, --require-evidence must block with C4
    const missing = runCli(['check', '--require-evidence', '--json'], dir);
    assert.equal(missing.status, 2);
    assert.ok(JSON.parse(missing.stdout).findings.some((f: { code: string }) => f.code === 'C4'));

    // Record fresh passing verification via real `really-done run`
    const runRes = runCli(['run', '--', 'node -e "process.exit(0)"'], dir);
    assert.equal(runRes.status, 0);

    // Check immediately passes
    const fresh = runCli(['check', '--require-evidence', '--json'], dir);
    assert.equal(fresh.status, 0);

    // Modify source file AFTER test run -> must block with C4 stale evidence
    fs.appendFileSync(path.join(dir, 'src', 'app.ts'), 'export const mul = (a: number, b: number) => a * b;\n');
    const stale = runCli(['check', '--require-evidence', '--json'], dir);
    assert.equal(stale.status, 2);
    const staleFindings = JSON.parse(stale.stdout).findings as Array<{ code: string; message: string }>;
    assert.ok(staleFindings.some((f) => f.code === 'C4' && f.message.includes('stale')));
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E2E (real git): catches C1, C2, C3, C5 simultaneously in a real working tree', () => {
  const dir = createRealGitRepo();
  try {
    // C1: PLAN.md still has unchecked items
    // C2: skip existing test
    fs.writeFileSync(
      path.join(dir, 'src', 'app.test.ts'),
      "import { add } from './app';\nit.skip('adds', () => { expect(add(1, 2)).toBe(3); });\n",
    );
    // C3: add TODO stub in src/app.ts
    fs.appendFileSync(path.join(dir, 'src', 'app.ts'), '// TODO: implement divide\nexport function div() {}\n');
    // C5: create unwired new module
    fs.writeFileSync(path.join(dir, 'src', 'orphan.ts'), 'export const unusedHelper = () => 123;\n');

    const res = runCli(['check', '--unwired', '--json'], dir);
    assert.equal(res.status, 2);
    const codes = new Set(
      (JSON.parse(res.stdout).findings as Array<{ code: string }>).map((f) => f.code),
    );
    assert.ok(codes.has('C1'), 'expected C1');
    assert.ok(codes.has('C2'), 'expected C2');
    assert.ok(codes.has('C3'), 'expected C3');
    assert.ok(codes.has('C5'), 'expected C5');
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('E2E (real git): claude-stop and cursor-stop hooks enforce anti-loop cap and structured output', () => {
  const dir = createRealGitRepo();
  try {
    // Cursor stop hook returns JSON followup_message on block
    const cursorRes = runCli(
      ['check', '--hook', 'cursor-stop'],
      dir,
      JSON.stringify({ conversation_id: 'cursor-s1' }),
    );
    assert.equal(cursorRes.status, 0);
    const cursorOut = JSON.parse(cursorRes.stdout) as { followup_message?: string };
    assert.match(cursorOut.followup_message ?? '', /\[C1\]/);

    // Claude stop hook blocks 3 times (default maxBlocks=3), degrades to exit 0 on 4th
    for (let i = 1; i <= 3; i++) {
      const r = runCli(['check', '--hook', 'claude-stop'], dir, JSON.stringify({ session_id: 'claude-s1' }));
      assert.equal(r.status, 2, `block #${i} should exit 2`);
      assert.match(r.stderr, /\[C1\]/);
    }
    const r4 = runCli(['check', '--hook', 'claude-stop'], dir, JSON.stringify({ session_id: 'claude-s1' }));
    assert.equal(r4.status, 0, '4th consecutive block should degrade to exit 0');
    assert.match(r4.stderr, /max consecutive blocks/);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
