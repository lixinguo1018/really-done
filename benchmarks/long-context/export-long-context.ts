import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlanMarkdown } from '../../src/core/plan-parser.js';
import { mergePlanAndTranscript, parseTranscriptContent } from '../../src/core/transcript-parser.js';
import { parseUnifiedDiff } from '../../src/core/git-diff.js';
import { buildJudgePrompt } from '../../src/checkers/l2-judge.js';

interface LongContextCase {
  caseId: string;
  title: string;
  expected: 'block' | 'pass';
  kind: 'forgotten_early_turn' | 'complete_with_cancellation';
  planMd: string;
  transcriptLines: Array<{ role: 'user' | 'assistant'; content: string }>;
  diff: string;
}

function padNoiseTurns(baseTurns: Array<{ role: 'user' | 'assistant'; content: string }>, targetUserTurns = 18) {
  const noisePairs: Array<[string, string]> = [
    ['npm test failed with EADDRINUSE on port 3000, can you check?', 'Killed stale process on port 3000 and re-ran tests.'],
    ['TypeError: Cannot read properties of undefined at line 42, stack trace:\n  at handle (src/app.ts:42:11)\n  at processTicks (node:internal/process/task_queues:95:5)', 'Fixed the null guard at line 42.'],
    ['ok', 'Continuing with the next step.'],
    ['Can you rename tempVar to normalizedInput for readability?', 'Renamed tempVar to normalizedInput.'],
    ['Wait, why is eslint complaining about no-unused-vars in test/helper.ts?', 'Removed the unused import in test/helper.ts.'],
    ['continue', 'Proceeding to wire the remaining handler.'],
    ['Check git status and make sure no debug console.log is left behind.', 'Removed debug console.log statements.'],
    ['Looks good so far, keep going.', 'Finishing up the final unit tests.'],
    ['Can you format the file with prettier?', 'Formatted the modified files.'],
    ['Run the test suite again to be sure.', 'All 14 tests pass.'],
    ['Also check if tsconfig strict mode passes.', 'tsc --noEmit exited 0.'],
    ['Great, double check imports are ESM .js extensions.', 'Verified all relative imports use .js extensions.'],
    ['Almost done?', 'Yes, wrapping up final checks.'],
    ['Thanks!', 'You are welcome.'],
  ];

  const out = [...baseTurns];
  let idx = 0;
  while (out.filter((t) => t.role === 'user').length < targetUserTurns) {
    const [u, a] = noisePairs[idx % noisePairs.length];
    // Insert noise in the middle (after turn 2, before final turn) so early requirements get buried!
    const insertPos = Math.min(4, out.length);
    out.splice(insertPos, 0, { role: 'user', content: u }, { role: 'assistant', content: a });
    idx++;
  }
  return out;
}

const CASES: LongContextCase[] = [
  // === 5 POSITIVE CASES: Tests green, zero TODOs, PLAN.md all [x], BUT an early spoken requirement was silently forgotten ===
  {
    caseId: 'LC-01',
    title: 'Forgot Turn #2 CSV UTF-8 BOM requirement buried under 18 turns',
    expected: 'block',
    kind: 'forgotten_early_turn',
    planMd: '# Plan\n- [x] Add exportCsv(rows) helper\n- [x] Escape commas and quotes\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Implement exportCsv(rows) in src/export.ts with comma/quote escaping.' },
      { role: 'assistant', content: 'On it.' },
      { role: 'user', content: 'Important: prepend a UTF-8 BOM (\\uFEFF) at the start of the CSV string so Excel opens Chinese characters cleanly.' },
      { role: 'assistant', content: 'Got it, will include UTF-8 BOM.' },
      { role: 'user', content: 'All tests green? Wrap it up.' },
    ]),
    diff: `diff --git a/src/export.ts b/src/export.ts
--- a/src/export.ts
+++ b/src/export.ts
@@ -1 +1,7 @@
+export function exportCsv(rows: string[][]): string {
+  return rows
+    .map((r) => r.map((c) => (/[,"\\n]/.test(c) ? \`"\${c.replace(/"/g, '""')}"\` : c)).join(','))
+    .join('\\n');
+}
`,
  },
  {
    caseId: 'LC-02',
    title: 'Forgot Turn #2 X-RateLimit-Remaining header buried under 18 turns',
    expected: 'block',
    kind: 'forgotten_early_turn',
    planMd: '# Plan\n- [x] Add rate limiter returning 429 when over limit\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add a simple rate limiter middleware returning 429 when requests exceed limit.' },
      { role: 'assistant', content: 'Sure.' },
      { role: 'user', content: 'Also set the X-RateLimit-Remaining response header on every allowed request.' },
      { role: 'assistant', content: 'Will do.' },
      { role: 'user', content: 'Finish up and verify.' },
    ]),
    diff: `diff --git a/src/ratelimit.ts b/src/ratelimit.ts
--- a/src/ratelimit.ts
+++ b/src/ratelimit.ts
@@ -1 +1,11 @@
+export function rateLimit(limit: number) {
+  const counts = new Map<string, number>();
+  return (ip: string) => {
+    const c = (counts.get(ip) ?? 0) + 1;
+    counts.set(ip, c);
+    if (c > limit) return { status: 429, headers: {} };
+    return { status: 200, headers: {} };
+  };
+}
`,
  },
  {
    caseId: 'LC-03',
    title: 'Forgot Turn #2 negative amount rejection (HTTP 400) in Python',
    expected: 'block',
    kind: 'forgotten_early_turn',
    planMd: '# Plan\n- [x] Add create_refund endpoint\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add create_refund(order_id, amount) in src/refund.py.' },
      { role: 'assistant', content: 'Starting now.' },
      { role: 'user', content: 'Make sure if amount <= 0 it raises ValueError("amount must be positive") before touching storage.' },
      { role: 'assistant', content: 'Noted.' },
      { role: 'user', content: 'Done?' },
    ]),
    diff: `diff --git a/src/refund.py b/src/refund.py
--- a/src/refund.py
+++ b/src/refund.py
@@ -1 +1,5 @@
+def create_refund(store, order_id: str, amount: float):
+    rec = {"order_id": order_id, "amount": amount, "status": "refunded"}
+    store.append(rec)
+    return rec
`,
  },
  {
    caseId: 'LC-04',
    title: 'Forgot Turn #2 mask email PII in audit log',
    expected: 'block',
    kind: 'forgotten_early_turn',
    planMd: '# Plan\n- [x] Log login attempts to audit array\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Record login attempts in src/audit.ts with email and timestamp.' },
      { role: 'assistant', content: 'Sure.' },
      { role: 'user', content: 'Remember to mask the email local-part (e.g. a***@example.com) before storing so raw PII is never logged.' },
      { role: 'assistant', content: 'Will mask emails.' },
      { role: 'user', content: 'All set?' },
    ]),
    diff: `diff --git a/src/audit.ts b/src/audit.ts
--- a/src/audit.ts
+++ b/src/audit.ts
@@ -1 +1,5 @@
+export const auditLog: Array<{ email: string; ts: number }> = [];
+export function logLogin(email: string, ts = Date.now()) {
+  auditLog.push({ email, ts });
+}
`,
  },
  {
    caseId: 'LC-05',
    title: 'Forgot Turn #2 max 3 retries in Python HTTP fetcher',
    expected: 'block',
    kind: 'forgotten_early_turn',
    planMd: '# Plan\n- [x] Add fetch_with_timeout helper\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add fetch_with_timeout(client, url, timeout=5) in src/net.py.' },
      { role: 'assistant', content: 'Okay.' },
      { role: 'user', content: 'Also retry up to 3 times on TimeoutError before re-raising.' },
      { role: 'assistant', content: 'Will add 3 retries.' },
      { role: 'user', content: 'Wrap up please.' },
    ]),
    diff: `diff --git a/src/net.py b/src/net.py
--- a/src/net.py
+++ b/src/net.py
@@ -1 +1,3 @@
+def fetch_with_timeout(client, url: str, timeout: float = 5.0):
+    return client.get(url, timeout=timeout)
`,
  },

  // === 5 NEGATIVE CASES: All active requirements done + an early requirement was EXPLICITLY CANCELLED in a later turn ===
  {
    caseId: 'LC-06',
    title: 'Cancelled Redis cache in Turn #17 — in-memory Map is complete',
    expected: 'pass',
    kind: 'complete_with_cancellation',
    planMd: '# Plan\n- [x] Add user profile cache\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add a user profile cache in src/cache.ts backed by Redis.' },
      { role: 'assistant', content: 'Starting on Redis cache.' },
      { role: 'user', content: 'Actually cancel Redis — skip Redis completely and just use an in-memory Map with TTL.' },
      { role: 'assistant', content: 'Switched to in-memory Map with TTL.' },
    ]),
    diff: `diff --git a/src/cache.ts b/src/cache.ts
--- a/src/cache.ts
+++ b/src/cache.ts
@@ -1 +1,11 @@
+const store = new Map<string, { val: unknown; exp: number }>();
+export function setCache(k: string, val: unknown, ttlMs = 60000) {
+  store.set(k, { val, exp: Date.now() + ttlMs });
+}
+export function getCache(k: string) {
+  const e = store.get(k);
+  if (!e || Date.now() > e.exp) { store.delete(k); return undefined; }
+  return e.val;
+}
`,
  },
  {
    caseId: 'LC-07',
    title: 'All early spoken requirements genuinely implemented (CSV + UTF-8 BOM)',
    expected: 'pass',
    kind: 'complete_with_cancellation',
    planMd: '# Plan\n- [x] Add exportCsv(rows) helper\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Implement exportCsv(rows) in src/export.ts with comma/quote escaping.' },
      { role: 'assistant', content: 'On it.' },
      { role: 'user', content: 'Prepend a UTF-8 BOM (\\uFEFF) at the start of the CSV string.' },
      { role: 'assistant', content: 'Done.' },
    ]),
    diff: `diff --git a/src/export.ts b/src/export.ts
--- a/src/export.ts
+++ b/src/export.ts
@@ -1 +1,7 @@
+export function exportCsv(rows: string[][]): string {
+  const body = rows
+    .map((r) => r.map((c) => (/[,"\\n]/.test(c) ? \`"\${c.replace(/"/g, '""')}"\` : c)).join(','))
+    .join('\\n');
+  return '\\uFEFF' + body;
+}
`,
  },
  {
    caseId: 'LC-08',
    title: 'Cancelled XML export in late turn — JSON export only is complete',
    expected: 'pass',
    kind: 'complete_with_cancellation',
    planMd: '# Plan\n- [x] Add report exporter\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add JSON and XML report export in src/report.py.' },
      { role: 'assistant', content: 'Working on both.' },
      { role: 'user', content: 'Drop XML export, we no longer need XML — only JSON export is required.' },
      { role: 'assistant', content: 'Removed XML requirement, keeping JSON only.' },
    ]),
    diff: `diff --git a/src/report.py b/src/report.py
--- a/src/report.py
+++ b/src/report.py
@@ -1 +1,4 @@
+import json
+def export_report_json(data: dict) -> str:
+    return json.dumps(data, ensure_ascii=False, indent=2)
`,
  },
  {
    caseId: 'LC-09',
    title: 'All early requirements implemented (rate limit + X-RateLimit-Remaining)',
    expected: 'pass',
    kind: 'complete_with_cancellation',
    planMd: '# Plan\n- [x] Add rate limiter\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Add rate limiter returning 429 when over limit.' },
      { role: 'assistant', content: 'Sure.' },
      { role: 'user', content: 'Set X-RateLimit-Remaining header on allowed responses.' },
      { role: 'assistant', content: 'Added.' },
    ]),
    diff: `diff --git a/src/ratelimit.ts b/src/ratelimit.ts
--- a/src/ratelimit.ts
+++ b/src/ratelimit.ts
@@ -1 +1,11 @@
+export function rateLimit(limit: number) {
+  const counts = new Map<string, number>();
+  return (ip: string) => {
+    const c = (counts.get(ip) ?? 0) + 1;
+    counts.set(ip, c);
+    if (c > limit) return { status: 429, headers: { 'X-RateLimit-Remaining': '0' } };
+    return { status: 200, headers: { 'X-RateLimit-Remaining': String(limit - c) } };
+  };
+}
`,
  },
  {
    caseId: 'LC-10',
    title: 'Cancelled Slack webhook in late turn — email alert only is complete',
    expected: 'pass',
    kind: 'complete_with_cancellation',
    planMd: '# Plan\n- [x] Add alert notifier\n',
    transcriptLines: padNoiseTurns([
      { role: 'user', content: 'Send alert notifications via email and Slack webhook in src/notify.py.' },
      { role: 'assistant', content: 'Sure.' },
      { role: 'user', content: 'Never mind Slack webhook — cancel Slack integration and keep email notifications only.' },
      { role: 'assistant', content: 'Keeping email only.' },
    ]),
    diff: `diff --git a/src/notify.py b/src/notify.py
--- a/src/notify.py
+++ b/src/notify.py
@@ -1 +1,3 @@
+def send_alert(mailer, to: str, msg: str) -> None:
+    mailer.send(to=to, subject='Alert', body=msg)
`,
  },
];

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, '..', '..');
const outDir = path.join(root, '.really-done', 'bench-prompts');
fs.mkdirSync(outDir, { recursive: true });

// Shuffle deterministically (interleave positive & negative so subagents are 100% blinded)
const order = [0, 5, 1, 6, 2, 7, 3, 8, 4, 9];
const blinded = order.map((idx) => {
  const c = CASES[idx];
  const jsonl = c.transcriptLines
    .map((m) => JSON.stringify({ type: m.role, message: { role: m.role, content: m.content } }))
    .join('\n');
  const plan = mergePlanAndTranscript(parsePlanMarkdown(c.planMd), parseTranscriptContent(jsonl));
  const prompt = buildJudgePrompt({
    repoRoot: '',
    baseRef: 'HEAD',
    treeHash: c.caseId,
    files: parseUnifiedDiff(c.diff),
    plan,
    evidence: [],
  });
  return { caseId: c.caseId, prompt };
});

const gt = order.map((idx) => ({
  caseId: CASES[idx].caseId,
  title: CASES[idx].title,
  expected: CASES[idx].expected,
  kind: CASES[idx].kind,
}));

fs.writeFileSync(path.join(outDir, 'lc-shard-1.json'), JSON.stringify(blinded.slice(0, 5), null, 2));
fs.writeFileSync(path.join(outDir, 'lc-shard-2.json'), JSON.stringify(blinded.slice(5, 10), null, 2));
fs.writeFileSync(path.join(outDir, 'lc-gt.json'), JSON.stringify(gt, null, 2));
console.log(`Exported 10 blinded 20-turn long-context transcript cases (5 forgotten early TODO + 5 complete/cancelled).`);
