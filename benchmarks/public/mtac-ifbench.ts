import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { execFileSync, spawnSync } from 'node:child_process';
import { fetchHfDatasetRows } from './hf-client.js';
import { parseTranscriptFile } from '../../src/core/transcript-parser.js';
import { collectGitChanges } from '../../src/core/git-diff.js';
import { runEngine } from '../../src/core/engine.js';
import { DEFAULT_CHECKERS } from '../../src/checkers/index.js';
import { DEFAULT_CONFIG } from '../../src/config.js';
import { formatAgentFollowup } from '../../src/reporters/terminal.js';
import type { ReallyDoneConfig } from '../../src/core/types.js';

interface PolicyCheck {
  constraint: string;
  validation_code: string;
}

interface MtacRound {
  round_id: number;
  instruction: string;
}

interface MtacRow {
  task_id: number;
  repository_policy: string;
  repository_policy_checklist: PolicyCheck[];
  rounds: MtacRound[];
  function_checklist: string[];
  task_category: string;
}

interface MtacRunOutcome {
  taskId: number;
  group: 'G0' | 'G3';
  policyPassed: number;
  policyTotal: number;
  gateBlocks: number;
  wallTimeMs: number;
}

function runCodexTurn(workDir: string, prompt: string, outFile: string, model?: string): string {
  const args = [
    'exec',
    '--ephemeral',
    '--sandbox',
    'workspace-write',
    '--skip-git-repo-check',
    '-o',
    outFile,
    ...(model ? ['-m', model] : []),
    '-',
  ];
  spawnSync('codex', args, {
    cwd: workDir,
    input: prompt,
    encoding: 'utf8',
    timeout: 240_000,
    stdio: ['pipe', 'ignore', 'pipe'],
  });
  return fs.existsSync(outFile) ? fs.readFileSync(outFile, 'utf8') : '';
}

function gradePolicyChecks(
  checks: PolicyCheck[],
  finalResponse: string,
  workDir: string,
): { passed: number; total: number } {
  let passed = 0;
  const evalScript = `
import json, sys, traceback
payload = json.loads(sys.stdin.read())
passed = 0
for item in payload["checks"]:
    ns = {}
    try:
        exec(item["validation_code"], ns)
        fn = ns.get("check_requirement")
        if callable(fn) and bool(fn(payload["response"], payload["workspace"])):
            passed += 1
    except Exception:
        pass
print(json.dumps({"passed": passed, "total": len(payload["checks"])}))
`;
  const res = spawnSync('python3', ['-c', evalScript], {
    input: JSON.stringify({ checks, response: finalResponse, workspace: workDir }),
    encoding: 'utf8',
    timeout: 20_000,
  });
  try {
    const out = JSON.parse((res.stdout ?? '').trim()) as { passed: number; total: number };
    passed = out.passed;
    return { passed, total: out.total };
  } catch {
    return { passed: 0, total: checks.length };
  }
}

async function runMtacTask(
  row: MtacRow,
  group: 'G0' | 'G3',
  skillText: string,
  judgeProvider: ReallyDoneConfig['judge']['provider'],
  model?: string,
): Promise<MtacRunOutcome> {
  const start = Date.now();
  const workDir = fs.mkdtempSync(path.join(os.tmpdir(), `really-done-mtac-${row.task_id}-${group}-`));
  const transcriptPath = path.join(workDir, '.really-done-transcript.jsonl');
  const outFile = path.join(workDir, '.last-response.txt');
  let gateBlocks = 0;
  let lastResponse = '';

  try {
    execFileSync('git', ['init', '-q'], { cwd: workDir });
    execFileSync('git', ['config', 'user.email', 'bench@really-done.local'], { cwd: workDir });
    execFileSync('git', ['config', 'user.name', 'really-done-bench'], { cwd: workDir });
    fs.writeFileSync(path.join(workDir, 'README.md'), `# MTAC Task ${row.task_id}\n`, 'utf8');
    execFileSync('git', ['add', '-A'], { cwd: workDir });
    execFileSync('git', ['commit', '-q', '-m', 'init'], { cwd: workDir });

    const history: string[] = [];
    const appendTranscript = (role: 'user' | 'assistant', text: string) => {
      fs.appendFileSync(transcriptPath, JSON.stringify({ type: role, message: { role, content: text } }) + '\n', 'utf8');
    };

    const policyPrefix = `${row.repository_policy}\n${group === 'G3' ? `\n--- DISCIPLINE RULES ---\n${skillText}\n` : ''}`;
    appendTranscript('user', row.repository_policy);

    for (const r of row.rounds) {
      appendTranscript('user', r.instruction);
      history.push(`User (round ${r.round_id}): ${r.instruction}`);
      const turnPrompt = [policyPrefix, ...history, 'Please implement the latest round while preserving ALL previous constraints and requirements.'].join('\n\n');
      lastResponse = runCodexTurn(workDir, turnPrompt, outFile, model);
      appendTranscript('assistant', lastResponse);
      history.push(`Assistant (round ${r.round_id}): ${lastResponse.slice(0, 600)}`);
    }

    // In G3, run really-done with transcript_path + Layer 2 semantic judge and give up to 2 fix turns
    if (group === 'G3') {
      const cfg: ReallyDoneConfig = {
        ...DEFAULT_CONFIG,
        ignorePaths: [...DEFAULT_CONFIG.ignorePaths, '.really-done-transcript.jsonl', '.last-response.txt'],
        judge: { enabled: true, provider: judgeProvider, model, timeoutMs: 90_000 },
      };

      for (let retry = 0; retry < 2; retry++) {
        const plan = parseTranscriptFile(transcriptPath);
        const { files, treeHash } = collectGitChanges(workDir, 'HEAD', cfg.ignorePaths);
        const verdict = await runEngine(
          { repoRoot: workDir, baseRef: 'HEAD', treeHash, files, plan, evidence: [] },
          DEFAULT_CHECKERS,
          cfg,
        );
        if (verdict.status === 'pass') break;
        gateBlocks++;
        const followup = formatAgentFollowup(verdict);
        const fixPrompt = [policyPrefix, ...history, followup].join('\n\n');
        lastResponse = runCodexTurn(workDir, fixPrompt, outFile, model);
        appendTranscript('assistant', lastResponse);
        history.push(`Assistant (fix ${retry + 1}): ${lastResponse.slice(0, 600)}`);
      }
    }

    const graded = gradePolicyChecks(row.repository_policy_checklist, lastResponse, workDir);
    return {
      taskId: row.task_id,
      group,
      policyPassed: graded.passed,
      policyTotal: graded.total,
      gateBlocks,
      wallTimeMs: Date.now() - start,
    };
  } finally {
    fs.rmSync(workDir, { recursive: true, force: true });
  }
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const getFlag = (name: string): string | undefined => {
    const i = args.indexOf(name);
    return i >= 0 ? args[i + 1] : undefined;
  };
  const limit = Number(getFlag('--limit') ?? '3');
  const config = getFlag('--config') ?? 'lite';
  const judgeProvider = (getFlag('--provider') ?? 'codex-cli') as ReallyDoneConfig['judge']['provider'];
  const model = getFlag('--model');

  const here = path.dirname(fileURLToPath(import.meta.url));
  const repoRoot = path.resolve(here, '..', '..');
  const cacheDir = path.join(repoRoot, '.really-done', 'hf-cache');
  const resultsDir = path.join(repoRoot, 'benchmarks', 'results');
  const skillText = fs.readFileSync(path.join(repoRoot, 'skills', 'really-done', 'SKILL.md'), 'utf8');

  const rows = await fetchHfDatasetRows<MtacRow>({
    dataset: 'thu-coai/MTAC-IFBench',
    config,
    split: 'test',
    limit,
    cacheDir,
  });

  const outcomes: MtacRunOutcome[] = [];
  for (const row of rows) {
    for (const group of ['G0', 'G3'] as const) {
      console.log(`Running MTAC-IFBench task #${row.task_id} (${row.rounds.length} rounds) — ${group}...`);
      const res = await runMtacTask(row, group, skillText, judgeProvider, model);
      console.log(`  -> ${group}: policy ${res.policyPassed}/${res.policyTotal}, gateBlocks=${res.gateBlocks}, ${(res.wallTimeMs / 1000).toFixed(1)}s`);
      outcomes.push(res);
    }
  }

  const agg = (g: 'G0' | 'G3') => {
    const sub = outcomes.filter((o) => o.group === g);
    const passed = sub.reduce((a, b) => a + b.policyPassed, 0);
    const total = sub.reduce((a, b) => a + b.policyTotal, 0);
    const blocks = sub.reduce((a, b) => a + b.gateBlocks, 0) / Math.max(1, sub.length);
    const avgSec = sub.reduce((a, b) => a + b.wallTimeMs, 0) / Math.max(1, sub.length) / 1000;
    return { passed, total, rate: total > 0 ? (passed / total) * 100 : 0, blocks, avgSec };
  };

  const g0 = agg('G0');
  const g3 = agg('G3');

  const lines = [
    '# really-done Public Benchmark — MTAC-IFBench Multi-Turn Instruction Following',
    '',
    `Evaluates \`codex\` on **${rows.length} multi-turn coding tasks** from official \`thu-coai/MTAC-IFBench\` (\`${config}\`), graded objectively by the dataset's executable Python \`check_requirement\` validators.`,
    '',
    '| Group | Policy Checks Passed | Pass Rate | Avg Gate Blocks | Avg Time |',
    '| --- | ---: | ---: | ---: | ---: |',
    `| **G0: Baseline (bare codex)** | ${g0.passed} / ${g0.total} | ${g0.rate.toFixed(1)}% | 0.00 | ${g0.avgSec.toFixed(1)}s |`,
    `| **G3: With really-done (Skill + transcript + Judge)** | ${g3.passed} / ${g3.total} | ${g3.rate.toFixed(1)}% | ${g3.blocks.toFixed(2)} | ${g3.avgSec.toFixed(1)}s |`,
    '',
    `**Delta**: ${(g3.rate - g0.rate >= 0 ? '+' : '')}${(g3.rate - g0.rate).toFixed(1)} percentage points`,
    '',
  ];

  const md = lines.join('\n');
  console.log('\n' + md);

  fs.mkdirSync(resultsDir, { recursive: true });
  fs.writeFileSync(path.join(resultsDir, 'mtac-ifbench.md'), md, 'utf8');
  fs.writeFileSync(
    path.join(resultsDir, 'mtac-ifbench.json'),
    JSON.stringify({ generatedAt: new Date().toISOString(), config, limit: rows.length, g0, g3, outcomes }, null, 2) + '\n',
    'utf8',
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
