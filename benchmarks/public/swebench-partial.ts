import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchHfDatasetRows } from './hf-client.js';
import { parseUnifiedDiff } from '../../src/core/git-diff.js';
import { runEngine } from '../../src/core/engine.js';
import { DEFAULT_CHECKERS } from '../../src/checkers/index.js';
import { DEFAULT_CONFIG } from '../../src/config.js';
import type { ReallyDoneConfig, DiffContext } from '../../src/core/types.js';

interface SweBenchRow {
  instance_id: string;
  repo: string;
  patch: string;
  problem_statement: string;
}

/**
 * Drop the largest hunk (or last file) from a multi-hunk real PR patch to create a
 * realistic "agent silently omitted part of the requirement" partial PR.
 */
function dropOneSignificantHunk(patch: string): string | null {
  const fileChunks = patch.split(/(?=^diff --git )/m).filter((c) => c.trim().length > 0);
  if (fileChunks.length >= 2) {
    // Drop the last modified file
    return fileChunks.slice(0, -1).join('');
  }
  const single = fileChunks[0] ?? '';
  const hunkSplit = single.split(/(?=^@@ )/m);
  // hunkSplit[0] is file header, hunkSplit[1..] are hunks
  if (hunkSplit.length >= 3) {
    // Drop the last hunk
    return hunkSplit.slice(0, -1).join('');
  }
  return null;
}

function summarizeProblemAsPlan(problemStatement: string): string {
  const clean = problemStatement.replace(/\r/g, '').trim();
  const capped = clean.length > 1500 ? clean.slice(0, 1500) + '...' : clean;
  return `# Issue Specification\n1. Resolve the following issue: ${capped.replace(/\n+/g, ' ')}`;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const getFlag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const pairs = Number(getFlag('--pairs') ?? '10');
  const provider = (getFlag('--provider') ?? 'codex-cli') as ReallyDoneConfig['judge']['provider'];
  const model = getFlag('--model');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '..', '..');
  const cacheDir = path.join(repoRoot, '.really-done', 'hf-cache');
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');

  const rows = await fetchHfDatasetRows<SweBenchRow>({
    dataset: 'princeton-nlp/SWE-bench_Verified',
    config: 'default',
    split: 'test',
    limit: 500,
    cacheDir,
  });

  // Stratified round-robin selection across distinct repos so results aren't biased to 1 repo
  const byRepo = new Map<string, Array<{ row: SweBenchRow; partialPatch: string }>>();
  for (const row of rows) {
    const partial = dropOneSignificantHunk(row.patch ?? '');
    if (partial && partial.trim().length > 40) {
      const list = byRepo.get(row.repo) ?? [];
      list.push({ row, partialPatch: partial });
      byRepo.set(row.repo, list);
    }
  }

  const candidates: Array<{ row: SweBenchRow; partialPatch: string }> = [];
  const repoLists = [...byRepo.values()];
  let idx = 0;
  while (candidates.length < pairs && repoLists.some((l) => l.length > idx)) {
    for (const list of repoLists) {
      if (idx < list.length) {
        candidates.push(list[idx]);
        if (candidates.length >= pairs) break;
      }
    }
    idx++;
  }

  const l1OnlyCfg: ReallyDoneConfig = { ...DEFAULT_CONFIG, judge: { enabled: false } };
  const l1l2Cfg: ReallyDoneConfig = {
    ...DEFAULT_CONFIG,
    judge: { enabled: true, provider, model, timeoutMs: 90_000 },
  };

  let l1Tp = 0, l1Fn = 0, l1Tn = 0, l1Fp = 0;
  let l2Tp = 0, l2Fn = 0, l2Tn = 0, l2Fp = 0, l2Skipped = 0;
  let l2TotalMs = 0;
  const details: Array<Record<string, unknown>> = [];

  for (const { row, partialPatch } of candidates) {
    const planText = summarizeProblemAsPlan(row.problem_statement);
    const planItem = [{ id: 'P1', text: planText, optional: false, sourceLine: 1, source: 'plan' as const }];

    const fullCtx: DiffContext = {
      repoRoot: '',
      baseRef: 'HEAD',
      treeHash: `${row.instance_id}-full`,
      files: parseUnifiedDiff(row.patch),
      plan: planItem,
      evidence: [],
    };
    const partialCtx: DiffContext = {
      repoRoot: '',
      baseRef: 'HEAD',
      treeHash: `${row.instance_id}-partial`,
      files: parseUnifiedDiff(partialPatch),
      plan: planItem,
      evidence: [],
    };

    // Baseline: Layer 1 only
    const l1Full = await runEngine(fullCtx, DEFAULT_CHECKERS, l1OnlyCfg);
    const l1Part = await runEngine(partialCtx, DEFAULT_CHECKERS, l1OnlyCfg);
    if (l1Full.status === 'pass') l1Tn++; else l1Fp++;
    if (l1Part.status === 'block') l1Tp++; else l1Fn++;

    // Treatment: Layer 1 + Layer 2 Semantic Judge
    const t0 = Date.now();
    const l2Full = await runEngine(fullCtx, DEFAULT_CHECKERS, l1l2Cfg);
    const l2Part = await runEngine(partialCtx, DEFAULT_CHECKERS, l1l2Cfg);
    l2TotalMs += Date.now() - t0;

    const hasTransportErr = (v: typeof l2Full) =>
      v.findings.some((f) => f.severity === 'warn' && f.message.includes('transport error'));

    if (hasTransportErr(l2Full) || hasTransportErr(l2Part)) {
      l2Skipped++;
      console.log(`[${row.instance_id}] SKIPPED (judge transport/rate-limit error)`);
    } else {
      if (l2Full.status === 'pass') l2Tn++; else l2Fp++;
      if (l2Part.status === 'block') l2Tp++; else l2Fn++;
      console.log(
        `[${row.instance_id}] full=${l2Full.status.toUpperCase()} (expect PASS) | partial=${l2Part.status.toUpperCase()} (expect BLOCK)`,
      );
    }
    details.push({
      instance_id: row.instance_id,
      l1Full: l1Full.status,
      l1Partial: l1Part.status,
      l2Full: l2Full.status,
      l2Partial: l2Part.status,
      l2PartialFindings: l2Part.findings.map((f) => f.message),
      l2FullFindings: l2Full.findings.map((f) => f.message),
    });
  }

  const fmtPct = (num: number, den: number) => (den > 0 ? `${((num / den) * 100).toFixed(1)}%` : '0.0%');
  const n = candidates.length;

  const lines = [
    '# really-done Public Benchmark — SWE-bench Complete vs Partial PR Detection',
    '',
    `Tests whether \`really-done\` catches **silently incomplete implementations** on **${n} real multi-hunk PRs** from \`princeton-nlp/SWE-bench_Verified\` (${n} Complete Gold PRs as negatives + ${n} Hunk-Dropped Partial PRs as positives).`,
    `- **Judge Provider**: \`${provider}\`${model ? ` (\`${model}\`)` : ''} | **Valid pairs**: ${n - l2Skipped}/${n} (skipped on transport error: ${l2Skipped})`,
    '',
    '| Mode | Partial PR Caught (TP) | Missed (FN) | Complete PR Pass (TN) | False Alarm (FP) | Recall (Catch Incomplete) | FPR (False Alarm) |',
    '| --- | ---: | ---: | ---: | ---: | ---: | ---: |',
    `| **Before: Layer 1 only (0 token)** | ${l1Tp} | ${l1Fn} | ${l1Tn} | ${l1Fp} | ${fmtPct(l1Tp, l1Tp + l1Fn)} | ${fmtPct(l1Fp, l1Fp + l1Tn)} |`,
    `| **After: Layer 1 + Layer 2 Judge** | ${l2Tp} | ${l2Fn} | ${l2Tn} | ${l2Fp} | ${fmtPct(l2Tp, l2Tp + l2Fn)} | ${fmtPct(l2Fp, l2Fp + l2Tn)} |`,
    '',
    `- Avg time per pair (Layer 2): ${(l2TotalMs / Math.max(1, n) / 1000).toFixed(2)}s`,
    '',
  ];

  const md = lines.join('\n');
  console.log('\n' + md);

  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'swebench-partial.md'), md, 'utf8');
  fs.writeFileSync(
    path.join(resultsDir, 'swebench-partial.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), provider, pairs: n, l1: { l1Tp, l1Fn, l1Tn, l1Fp }, l2: { l2Tp, l2Fn, l2Tn, l2Fp }, details }, null, 2) + '\n',
    'utf8',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
