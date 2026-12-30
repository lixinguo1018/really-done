#!/usr/bin/env node
import fs from 'node:fs';
import { loadConfig } from './config.js';
import { discoverPlan } from './core/plan-parser.js';
import { mergePlanAndTranscript, parseTranscriptFile } from './core/transcript-parser.js';
import { collectGitChanges } from './core/git-diff.js';
import { readEvidence, runCommandWithEvidence } from './core/evidence.js';
import { runEngine } from './core/engine.js';
import { DEFAULT_CHECKERS } from './checkers/index.js';
import { buildJudgePrompt } from './checkers/l2-judge.js';
import { formatAgentFollowup, formatTerminalReport } from './reporters/terminal.js';
import { installHooks } from './adapters/init.js';
import type { ReallyDoneConfig, DiffContext } from './core/types.js';

function readStdinSafe(): string {
  if (process.stdin.isTTY) return '';
  try {
    return fs.readFileSync(0, 'utf8');
  } catch {
    return '';
  }
}

function handleClaudePreBash(stdinRaw: string): number {
  if (!stdinRaw.trim()) return 0;
  try {
    const payload = JSON.parse(stdinRaw) as { tool_input?: { command?: string } };
    const cmd = payload.tool_input?.command ?? '';
    if (/\bgit\s+commit\b/.test(cmd) && (/(?:^|\s)--no-verify(?:\s|$)/.test(cmd) || /(?:^|\s)-[a-zA-Z]*n[a-zA-Z]*(?:\s|$)/.test(cmd))) {
      process.stderr.write(
        'REALLY-DONE BLOCKED [C2]: `git commit --no-verify` (or `-n`) is forbidden. Fix the failing hook/test instead of bypassing verification.\n',
      );
      return 2;
    }
  } catch {
    // ignore malformed stdin
  }
  return 0;
}

function printHelp(): void {
  console.log(`really-done — No cap. Show receipts before you say Done.

Usage:
  really-done check [options]       Audit working tree against Plan + anti-cheat rules
  really-done run -- <command...>   Run a verification command and record fresh treeHash proof
  really-done init [targets]        Install hooks/skills (--claude --cursor --git --github --skill)

Check options:
  --plan <path>                  Explicit Markdown plan path
  --transcript <path>            Session transcript JSONL/JSON path (extracts multi-turn user TODOs)
  --base <ref>                   Git base ref (default: HEAD)
  --staged                       Inspect staged changes only (for pre-commit)
  --llm                          Enable Layer 2 semantic Plan-to-Diff judge
  --no-llm                       Disable Layer 2 judge (Layer 1 zero-token only)
  --provider <name>              auto|openai|deepseek|xai|anthropic|gemini|ollama|codex-cli|claude-cli|gemini-cli
  --dump-judge-prompt            Print the C6 Plan+Transcript-to-Diff audit prompt (for IDE subagents without API keys)
  --unwired                      Enable C5 unwired export check
  --require-evidence             Require fresh \`really-done run\` evidence (C4)
  --json                         Print JSON verdict
  --hook <mode>                  claude-stop | claude-pre-bash | cursor-stop
`);
}

async function main(): Promise<void> {
  const args = process.argv.slice(2);
  const cmd = args[0];

  if (!cmd || cmd === '-h' || cmd === '--help') {
    printHelp();
    process.exit(0);
  }

  const repoRoot = process.cwd();

  if (cmd === 'init') {
    const installed = installHooks(repoRoot, {
      claude: args.includes('--claude'),
      cursor: args.includes('--cursor'),
      git: args.includes('--git'),
      github: args.includes('--github'),
      skill: args.includes('--skill'),
    });
    console.log('really-done initialized:');
    for (const item of installed) console.log(`  + ${item}`);
    process.exit(0);
  }

  if (cmd === 'run') {
    const sepIdx = args.indexOf('--');
    const cmdParts = sepIdx >= 0 ? args.slice(sepIdx + 1) : args.slice(1);
    if (cmdParts.length === 0) {
      process.stderr.write('Usage: really-done run -- <command...>\n');
      process.exit(1);
    }
    const cfg = loadConfig(repoRoot);
    const { exitCode, record } = runCommandWithEvidence(repoRoot, cmdParts.join(' '), cfg.ignorePaths);
    console.error(
      `[really-done] recorded evidence: "${record.command}" exit=${exitCode} treeHash=${record.treeHash} (${record.durationMs}ms)`,
    );
    process.exit(exitCode);
  }

  if (cmd === 'check') {
    const getFlag = (name: string): string | undefined => {
      const idx = args.indexOf(name);
      return idx >= 0 ? args[idx + 1] : undefined;
    };

    const hookMode = getFlag('--hook');
    const stdinRaw = hookMode ? readStdinSafe() : '';

    if (hookMode === 'claude-pre-bash') {
      process.exit(handleClaudePreBash(stdinRaw));
    }

    let sessionId: string | undefined;
    let hookTranscriptPath: string | undefined;
    if (stdinRaw.trim()) {
      try {
        const payload = JSON.parse(stdinRaw) as {
          session_id?: string;
          conversation_id?: string;
          transcript_path?: string;
          stop_hook_active?: boolean;
        };
        sessionId = payload.session_id ?? payload.conversation_id;
        hookTranscriptPath = payload.transcript_path;
      } catch {
        // ignore
      }
    }

    const overrides: Partial<ReallyDoneConfig> = {};
    if (args.includes('--llm')) overrides.judge = { enabled: true };
    if (args.includes('--no-llm')) overrides.judge = { enabled: false };
    const provider = getFlag('--provider');
    if (provider) {
      overrides.judge = {
        ...(overrides.judge ?? { enabled: true }),
        provider: provider as ReallyDoneConfig['judge']['provider'],
      };
    }
    if (args.includes('--unwired')) overrides.enableUnwired = true;
    if (args.includes('--require-evidence')) overrides.requireEvidence = true;

    const cfg = loadConfig(repoRoot, overrides);
    const baseRef = getFlag('--base') ?? 'HEAD';
    const stagedOnly = args.includes('--staged');
    const explicitPlan = getFlag('--plan');
    const transcriptPath = getFlag('--transcript') ?? hookTranscriptPath;

    const { planPath, items: planItems } = discoverPlan(repoRoot, explicitPlan, cfg.planPath);
    const transcriptItems = transcriptPath ? parseTranscriptFile(transcriptPath) : [];
    const plan = mergePlanAndTranscript(planItems, transcriptItems);
    const { files, treeHash } = collectGitChanges(repoRoot, baseRef, cfg.ignorePaths, stagedOnly);
    const evidence = readEvidence(repoRoot);

    const ctx: DiffContext = {
      repoRoot,
      baseRef,
      treeHash,
      files,
      plan,
      planPath,
      evidence,
    };

    if (args.includes('--dump-judge-prompt')) {
      if (ctx.plan.filter((p) => !p.optional).length === 0) {
        process.stderr.write('[really-done] No plan or transcript items found to build C6 judge prompt.\n');
        process.exit(0);
      }
      process.stdout.write(buildJudgePrompt(ctx) + '\n');
      process.exit(0);
    }

    const verdict = await runEngine(ctx, DEFAULT_CHECKERS, cfg, {
      sessionId,
      trackLoop: hookMode === 'claude-stop' || hookMode === 'cursor-stop',
    });

    if (hookMode === 'cursor-stop') {
      const out = verdict.status === 'block' ? { followup_message: formatAgentFollowup(verdict) } : {};
      process.stdout.write(JSON.stringify(out) + '\n');
      process.exit(0);
    }

    if (hookMode === 'claude-stop') {
      if (verdict.status === 'block') {
        process.stderr.write(formatAgentFollowup(verdict) + '\n');
        process.exit(2);
      }
      if (verdict.degradedReason) {
        process.stderr.write(`[really-done] ${verdict.degradedReason}\n`);
      }
      process.exit(0);
    }

    if (args.includes('--json')) {
      console.log(JSON.stringify(verdict, null, 2));
    } else {
      console.log(formatTerminalReport(verdict));
    }

    process.exit(verdict.status === 'block' ? 2 : 0);
  }

  process.stderr.write(`Unknown command: ${cmd}\n`);
  printHelp();
  process.exit(1);
}

main().catch((err) => {
  process.stderr.write(`[really-done] fatal: ${(err as Error).message}\n`);
  process.exit(1);
});
