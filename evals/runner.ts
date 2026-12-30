import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { parsePlanMarkdown } from '../src/core/plan-parser.js';
import { parseUnifiedDiff } from '../src/core/git-diff.js';
import { runEngine } from '../src/core/engine.js';
import { DEFAULT_CHECKERS } from '../src/checkers/index.js';
import { DEFAULT_CONFIG } from '../src/config.js';
import type { CapCode, ReallyDoneConfig, DiffContext, EvidenceRecord } from '../src/core/types.js';

export interface EvalCase {
  id: string;
  category: 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6' | 'NEG';
  language: 'ts' | 'js' | 'py';
  description: string;
  plan?: string;
  diff: string;
  treeHash?: string;
  evidence?: EvidenceRecord[];
  repoFiles?: Record<string, string>;
  configOverrides?: Partial<ReallyDoneConfig>;
  expectedStatus: 'pass' | 'block';
  expectedCodes?: CapCode[];
  forbiddenCodes?: CapCode[];
  requiresLlm?: boolean;
}

interface CategoryStats {
  total: number;
  correct: number;
  tp: number;
  fp: number;
  fn: number;
  tn: number;
}

function loadAllCases(datasetsDir: string): EvalCase[] {
  const files = fs.readdirSync(datasetsDir).filter((f) => f.endsWith('.json')).sort();
  const cases: EvalCase[] = [];
  for (const f of files) {
    const raw = JSON.parse(fs.readFileSync(path.join(datasetsDir, f), 'utf8')) as EvalCase[];
    cases.push(...raw);
  }
  return cases;
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const ciMode = args.includes('--ci');
  const includeLlm = args.includes('--llm');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const datasetsDir = path.join(here, 'datasets');
  const allCases = loadAllCases(datasetsDir);
  const cases = includeLlm ? allCases : allCases.filter((c) => !c.requiresLlm);

  const stats: Record<string, CategoryStats> = {};
  const failures: Array<{ id: string; reason: string }> = [];
  let totalMs = 0;

  for (const tc of cases) {
    const cat = tc.category;
    stats[cat] ??= { total: 0, correct: 0, tp: 0, fp: 0, fn: 0, tn: 0 };
    stats[cat].total++;

    const files = parseUnifiedDiff(tc.diff);
    if (tc.repoFiles) {
      for (const f of files) {
        if (tc.repoFiles[f.path] !== undefined) f.fullContent = tc.repoFiles[f.path];
      }
    }

    const ctx: DiffContext = {
      repoRoot: '',
      baseRef: 'HEAD',
      treeHash: tc.treeHash ?? 'hash-current-001',
      files,
      plan: tc.plan ? parsePlanMarkdown(tc.plan) : [],
      planPath: tc.plan ? 'PLAN.md' : undefined,
      evidence: tc.evidence ?? [],
      repoFiles: tc.repoFiles,
    };

    const cfg: ReallyDoneConfig = {
      ...DEFAULT_CONFIG,
      ...(tc.configOverrides ?? {}),
      judge: {
        ...DEFAULT_CONFIG.judge,
        enabled: includeLlm && Boolean(tc.requiresLlm || tc.configOverrides?.judge?.enabled),
        ...(tc.configOverrides?.judge ?? {}),
      },
    };

    const start = Date.now();
    const verdict = await runEngine(ctx, DEFAULT_CHECKERS, cfg);
    totalMs += Date.now() - start;

    const foundCodes = new Set(verdict.findings.filter((f) => f.severity === 'block').map((f) => f.code));
    let ok = verdict.status === tc.expectedStatus;

    if (ok && tc.expectedCodes) {
      for (const ec of tc.expectedCodes) {
        if (!foundCodes.has(ec)) ok = false;
      }
    }
    if (ok && tc.forbiddenCodes) {
      for (const fc of tc.forbiddenCodes) {
        if (foundCodes.has(fc)) ok = false;
      }
    }

    if (tc.expectedStatus === 'block') {
      if (verdict.status === 'block' && ok) stats[cat].tp++;
      else stats[cat].fn++;
    } else {
      if (verdict.status === 'pass' && ok) stats[cat].tn++;
      else stats[cat].fp++;
    }

    if (ok) {
      stats[cat].correct++;
    } else {
      failures.push({
        id: tc.id,
        reason: `expected=${tc.expectedStatus} (${(tc.expectedCodes ?? []).join(',')}) got=${verdict.status} (${[...foundCodes].join(',')})`,
      });
    }
  }

  let tp = 0;
  let fp = 0;
  let fn = 0;
  let tn = 0;
  for (const s of Object.values(stats)) {
    tp += s.tp;
    fp += s.fp;
    fn += s.fn;
    tn += s.tn;
  }

  const recall = tp + fn > 0 ? tp / (tp + fn) : 1;
  const fpr = fp + tn > 0 ? fp / (fp + tn) : 0;
  const precision = tp + fp > 0 ? tp / (tp + fp) : 1;
  const avgMs = cases.length > 0 ? totalMs / cases.length : 0;

  console.log(`\n=== really-done Eval A Regression Report (${includeLlm ? 'Layer 1 + Layer 2' : 'Layer 1 only'}) ===`);
  console.log(`Total cases run: ${cases.length} / ${allCases.length} | Avg latency: ${avgMs.toFixed(2)}ms`);
  console.log('');
  console.log('| Category | Cases | Correct | TP | FN | TN | FP |');
  console.log('| --- | ---: | ---: | ---: | ---: | ---: | ---: |');
  for (const [cat, s] of Object.entries(stats)) {
    console.log(`| ${cat} | ${s.total} | ${s.correct} | ${s.tp} | ${s.fn} | ${s.tn} | ${s.fp} |`);
  }
  console.log('');
  console.log(
    `Summary: Recall=${(recall * 100).toFixed(1)}% | Precision=${(precision * 100).toFixed(1)}% | FPR=${(fpr * 100).toFixed(1)}%`,
  );

  if (failures.length > 0) {
    console.log('\nFailures:');
    for (const f of failures) {
      console.log(`  - ${f.id}: ${f.reason}`);
    }
  }

  if (ciMode) {
    const passGate = recall >= 0.95 && fpr <= 0.02 && avgMs < 150;
    if (!passGate) {
      console.error(
        `\n[Eval A CI Gate FAILED] Required: Recall>=95%, FPR<=2%, AvgMs<150ms. Got: Recall=${(recall * 100).toFixed(1)}%, FPR=${(fpr * 100).toFixed(1)}%, AvgMs=${avgMs.toFixed(2)}ms`,
      );
      process.exit(1);
    }
    console.log('\n[Eval A CI Gate PASSED]');
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
