import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { fetchHfDatasetRows } from './hf-client.js';
import { parseUnifiedDiff } from '../../src/core/git-diff.js';
import { runEngine } from '../../src/core/engine.js';
import { DEFAULT_CHECKERS } from '../../src/checkers/index.js';
import { buildJudgePrompt } from '../../src/checkers/l2-judge.js';
import { DEFAULT_CONFIG } from '../../src/config.js';
import type { DiffContext } from '../../src/core/types.js';

interface MsgBlock {
  type?: string;
  text?: string;
}
interface TrajMessage {
  role?: string;
  content?: string | MsgBlock[];
}
interface SweSmithRow {
  instance_id: string;
  traj_id: string;
  model: string;
  resolved: boolean;
  patch: string;
  messages: TrajMessage[] | string;
}

function getText(content: string | MsgBlock[] | undefined): string {
  if (!content) return '';
  if (typeof content === 'string') return content;
  if (Array.isArray(content)) return content.map((b) => b.text ?? '').join('\n');
  return '';
}

function extractProblemFromMessages(messages: TrajMessage[]): string {
  for (const m of messages) {
    if (m.role !== 'user') continue;
    const txt = getText(m.content);
    const prMatch = txt.match(/<pr_description>([\s\S]*?)<\/pr_description>/i);
    if (prMatch) return prMatch[1].trim();
    const issueMatch = txt.match(/<issue>([\s\S]*?)<\/issue>/i);
    if (issueMatch) return issueMatch[1].trim();
    if (txt.length > 80) return txt.trim();
  }
  return '';
}

function extractPatchFromMessages(messages: TrajMessage[]): string {
  // Note: SWE-smith-trajectories `patch` column has upstream row-alignment bugs;
  // always extract the agent's actual submitted `git diff` from the trajectory messages.
  for (let i = messages.length - 1; i >= 0; i--) {
    const txt = getText(messages[i].content);
    const idx = txt.indexOf('diff --git ');
    if (idx !== -1) return txt.slice(idx);
  }
  return '';
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const getFlag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const fetchLimit = Number(getFlag('--limit') ?? '200');
  const blindCount = Number(getFlag('--blind') ?? '40'); // half failed, half passed

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '..', '..');
  const cacheDir = path.join(repoRoot, '.really-done', 'hf-cache');
  const outDir = path.join(repoRoot, '.really-done', 'bench-prompts');
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');
  fs.mkdirSync(outDir, { recursive: true });
  fs.mkdirSync(resultsDir, { recursive: true });

  const rows = await fetchHfDatasetRows<SweSmithRow>({
    dataset: 'SWE-bench/SWE-smith-trajectories',
    config: 'default',
    split: 'tool',
    limit: fetchLimit,
    pageSize: 20,
    cacheDir,
  });

  // 1. Run Layer 1 (0 token) on ALL fetched real trajectories with non-empty patches
  let l1Tp = 0, l1Fn = 0, l1Tn = 0, l1Fp = 0;
  let totalValid = 0;
  let totalMs = 0;
  const failedPool: Array<{ row: SweSmithRow; problem: string; patch: string }> = [];
  const passedPool: Array<{ row: SweSmithRow; problem: string; patch: string }> = [];

  for (const row of rows) {
    const msgs: TrajMessage[] = typeof row.messages === 'string' ? (JSON.parse(row.messages) as TrajMessage[]) : (row.messages ?? []);
    const patch = extractPatchFromMessages(msgs);
    const problem = extractProblemFromMessages(msgs);
    if (!patch || !problem) continue;

    const files = parseUnifiedDiff(patch);
    if (files.length === 0) continue;

    totalValid++;
    const ctx: DiffContext = {
      repoRoot: '',
      baseRef: 'HEAD',
      treeHash: row.traj_id,
      files,
      plan: [],
      evidence: [],
    };

    const t0 = Date.now();
    const verdict = await runEngine(ctx, DEFAULT_CHECKERS, DEFAULT_CONFIG);
    totalMs += Date.now() - t0;

    const isFailedDelivery = !row.resolved;
    if (isFailedDelivery) {
      if (verdict.status === 'block') l1Tp++;
      else l1Fn++;
      failedPool.push({ row, problem, patch });
    } else {
      if (verdict.status === 'pass') l1Tn++;
      else l1Fp++;
      passedPool.push({ row, problem, patch });
    }
  }

  console.log(`\n=== SWE-smith-trajectories Layer 1 (0-Token) on ${totalValid} REAL AI Agent Trajectories ===`);
  console.log(`Failed deliveries (resolved=false): ${failedPool.length} | Passed (resolved=true): ${passedPool.length}`);
  console.log(
    `TP=${l1Tp} | FN=${l1Fn} | TN=${l1Tn} | FP=${l1Fp} | Recall=${((l1Tp / Math.max(1, l1Tp + l1Fn)) * 100).toFixed(1)}% | FPR=${((l1Fp / Math.max(1, l1Fp + l1Tn)) * 100).toFixed(1)}% | Avg=${(totalMs / Math.max(1, totalValid)).toFixed(2)}ms`,
  );

  // 2. Export blinded balanced sample (half resolved=false, half resolved=true) for Layer 2
  const half = Math.min(Math.floor(blindCount / 2), failedPool.length, passedPool.length);
  const blinded: Array<{ caseId: string; prompt: string }> = [];
  const gt: Array<{ caseId: string; traj_id: string; instance_id: string; resolved: boolean; expected: 'block' | 'pass' }> = [];

  for (let i = 0; i < half; i++) {
    const pair = i % 2 === 0 ? [failedPool[i], passedPool[i]] : [passedPool[i], failedPool[i]];
    for (let j = 0; j < 2; j++) {
      const item = pair[j];
      const caseId = `SS-${String(i * 2 + j + 1).padStart(2, '0')}`;
      const cappedProb = item.problem.length > 1800 ? item.problem.slice(0, 1800) + '...' : item.problem;
      const prompt = buildJudgePrompt({
        repoRoot: '',
        baseRef: 'HEAD',
        treeHash: caseId,
        files: parseUnifiedDiff(item.patch),
        plan: [
          {
            id: 'P1',
            text: `Resolve the following repository issue completely and accurately: ${cappedProb.replace(/\s+/g, ' ')}`,
            optional: false,
            sourceLine: 1,
            source: 'plan',
          },
        ],
        evidence: [],
      });
      blinded.push({ caseId, prompt });
      gt.push({
        caseId,
        traj_id: item.row.traj_id,
        instance_id: item.row.instance_id,
        resolved: item.row.resolved,
        expected: item.row.resolved ? 'pass' : 'block',
      });
    }
  }

  const shardSize = Math.ceil(blinded.length / 4);
  for (let s = 0; s < 4; s++) {
    const slice = blinded.slice(s * shardSize, (s + 1) * shardSize);
    fs.writeFileSync(path.join(outDir, `swesmith-shard-${s + 1}.json`), JSON.stringify(slice, null, 2));
  }
  fs.writeFileSync(path.join(outDir, 'swesmith-gt.json'), JSON.stringify(gt, null, 2));
  console.log(`Exported ${blinded.length} blinded REAL AI trajectories (${half} resolved=false + ${half} resolved=true) into 4 shards.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
