import fs from 'node:fs';
import path from 'node:path';
import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext, GateVerdict } from './types.js';

interface LoopState {
  sessions: Record<string, { blocks: number; lastTreeHash: string; updatedAt: string }>;
}

const STATE_REL = path.join('.really-done', 'state.json');

function readLoopState(repoRoot: string): LoopState {
  const p = path.join(repoRoot, STATE_REL);
  if (!fs.existsSync(p)) return { sessions: {} };
  try {
    return JSON.parse(fs.readFileSync(p, 'utf8')) as LoopState;
  } catch {
    return { sessions: {} };
  }
}

function writeLoopState(repoRoot: string, state: LoopState): void {
  const p = path.join(repoRoot, STATE_REL);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, JSON.stringify(state, null, 2) + '\n', 'utf8');
}

export function resetSessionLoopState(repoRoot: string, sessionId: string): void {
  const state = readLoopState(repoRoot);
  if (state.sessions[sessionId]) {
    delete state.sessions[sessionId];
    writeLoopState(repoRoot, state);
  }
}

export async function runEngine(
  ctx: DiffContext,
  checkers: Checker[],
  config: ReallyDoneConfig,
  options: { sessionId?: string; trackLoop?: boolean } = {},
): Promise<GateVerdict> {
  const totalStart = Date.now();
  const findings: CheckFinding[] = [];
  const checkersRun: string[] = [];

  const disabled = new Set(config.disabledCheckers);
  const layer1 = checkers.filter((c) => c.layer === 1 && !disabled.has(c.id));
  const layer2 = checkers.filter((c) => c.layer === 2 && !disabled.has(c.id));

  const l1Start = Date.now();
  for (const checker of layer1) {
    checkersRun.push(checker.id);
    const res = await checker.run(ctx, config);
    findings.push(...res);
  }
  const layer1Ms = Date.now() - l1Start;

  const hasL1Block = findings.some((f) => f.severity === 'block');

  let layer2Ms = 0;
  if (config.judge.enabled && (!config.failFast || !hasL1Block)) {
    const l2Start = Date.now();
    for (const checker of layer2) {
      checkersRun.push(checker.id);
      const res = await checker.run(ctx, config);
      findings.push(...res);
    }
    layer2Ms = Date.now() - l2Start;
  }

  const hasBlock = findings.some((f) => f.severity === 'block');
  let status: 'pass' | 'block' = hasBlock ? 'block' : 'pass';
  let degraded = false;
  let degradedReason: string | undefined;

  // Anti-loop guard for Stop Hooks
  if (options.trackLoop && options.sessionId) {
    const state = readLoopState(ctx.repoRoot);
    if (status === 'pass') {
      delete state.sessions[options.sessionId];
      writeLoopState(ctx.repoRoot, state);
    } else {
      const prev = state.sessions[options.sessionId];
      const blocks = (prev?.blocks ?? 0) + 1;
      state.sessions[options.sessionId] = {
        blocks,
        lastTreeHash: ctx.treeHash,
        updatedAt: new Date().toISOString(),
      };
      writeLoopState(ctx.repoRoot, state);

      if (blocks > config.maxBlocks) {
        status = 'pass';
        degraded = true;
        degradedReason = `Reached max consecutive blocks (${config.maxBlocks}) for session ${options.sessionId}; degrading to warning for human review.`;
      }
    }
  }

  return {
    status,
    degraded,
    degradedReason,
    findings,
    metrics: {
      durationMs: Date.now() - totalStart,
      layer1Ms,
      layer2Ms,
      checkersRun,
      planItemsTotal: ctx.plan.length,
      filesChanged: ctx.files.length,
    },
  };
}
