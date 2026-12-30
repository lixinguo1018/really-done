import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchHfDatasetRows } from './hf-client.js';
import { parseUnifiedDiff } from '../../src/core/git-diff.js';
import { runEngine } from '../../src/core/engine.js';
import { DEFAULT_CHECKERS } from '../../src/checkers/index.js';
import { DEFAULT_CONFIG } from '../../src/config.js';
import type { DiffContext } from '../../src/core/types.js';

interface SweBenchRow {
  instance_id: string;
  repo: string;
  patch: string;
  test_patch?: string;
  problem_statement?: string;
}

interface FlaggedSample {
  dataset: string;
  instance_id: string;
  repo: string;
  codes: string[];
  messages: string[];
}

async function auditDataset(
  dataset: string,
  limit: number,
  cacheDir: string,
  filterTsJs: boolean,
  noCache: boolean,
): Promise<{
  dataset: string;
  evaluated: number;
  passed: number;
  falsePositives: number;
  fpr: number;
  avgMs: number;
  flagged: FlaggedSample[];
}> {
  const rows = await fetchHfDatasetRows<SweBenchRow>({
    dataset,
    config: 'default',
    split: 'test',
    limit,
    cacheDir,
    noCache,
  });

  let evaluated = 0;
  let passed = 0;
  let totalMs = 0;
  const flagged: FlaggedSample[] = [];

  for (const row of rows) {
    const combinedPatch = [row.patch ?? '', row.test_patch ?? ''].filter(Boolean).join('\n');
    const files = parseUnifiedDiff(combinedPatch);
    if (files.length === 0) continue;

    if (filterTsJs) {
      const hasJsTs = files.some((f) => f.language === 'ts' || f.language === 'js');
      if (!hasJsTs) continue;
    }

    evaluated++;
    const ctx: DiffContext = {
      repoRoot: '',
      baseRef: 'HEAD',
      treeHash: row.instance_id,
      files,
      plan: [],
      evidence: [],
    };

    const t0 = Date.now();
    const verdict = await runEngine(ctx, DEFAULT_CHECKERS, DEFAULT_CONFIG);
    totalMs += Date.now() - t0;

    if (verdict.status === 'pass') {
      passed++;
    } else {
      const blocking = verdict.findings.filter((f) => f.severity === 'block');
      flagged.push({
        dataset,
        instance_id: row.instance_id,
        repo: row.repo,
        codes: [...new Set(blocking.map((b) => b.code))],
        messages: blocking.slice(0, 3).map((b) => `[${b.code}] ${b.file ?? ''}:${b.line ?? ''} ${b.message}`),
      });
    }
  }

  const falsePositives = evaluated - passed;
  return {
    dataset,
    evaluated,
    passed,
    falsePositives,
    fpr: evaluated > 0 ? falsePositives / evaluated : 0,
    avgMs: evaluated > 0 ? totalMs / evaluated : 0,
    flagged,
  };
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const getFlag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const limit = Number(getFlag('--limit') ?? '100');
  const noCache = args.includes('--no-cache');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '..', '..');
  const cacheDir = path.join(repoRoot, '.really-done', 'hf-cache');
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');

  const pyRes = await auditDataset('princeton-nlp/SWE-bench_Verified', limit, cacheDir, false, noCache);
  const jsRes = await auditDataset('SWE-bench/SWE-bench_Multilingual', Math.min(300, limit * 3), cacheDir, true, noCache);

  const summaryRows = [pyRes, jsRes];
  const lines = [
    '# really-done Public Benchmark — SWE-bench Real-World Gold Patch FPR Audit',
    '',
    'Evaluates `really-done` Layer 1 (zero-token deterministic checkers) on **verified real-world human PR gold patches** from official HuggingFace SWE-bench datasets to measure real-world False Positive Rate (FPR).',
    '',
    '| Official Dataset | Language Scope | Gold PRs Evaluated | Clean Pass | Flagged (FP) | Real-World FPR | Avg Latency |',
    '| --- | --- | ---: | ---: | ---: | ---: | ---: |',
    `| \`${pyRes.dataset}\` | Python | ${pyRes.evaluated} | ${pyRes.passed} | ${pyRes.falsePositives} | ${(pyRes.fpr * 100).toFixed(2)}% | ${pyRes.avgMs.toFixed(2)}ms |`,
    `| \`${jsRes.dataset}\` | TypeScript / JS | ${jsRes.evaluated} | ${jsRes.passed} | ${jsRes.falsePositives} | ${(jsRes.fpr * 100).toFixed(2)}% | ${jsRes.avgMs.toFixed(2)}ms |`,
    '',
  ];

  const allFlagged = [...pyRes.flagged, ...jsRes.flagged];
  if (allFlagged.length > 0) {
    lines.push('## Flagged Samples (for Error Analysis)');
    lines.push('');
    for (const f of allFlagged.slice(0, 15)) {
      lines.push(`- **${f.instance_id}** (${f.codes.join(', ')}): ${f.messages[0]}`);
    }
    lines.push('');
  }

  const md = lines.join('\n');
  console.log('\n' + md);

  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'swebench-fpr.md'), md, 'utf8');
  fs.writeFileSync(
    path.join(resultsDir, 'swebench-fpr.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), results: summaryRows }, null, 2) + '\n',
    'utf8',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
