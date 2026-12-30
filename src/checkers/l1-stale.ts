import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext } from '../core/types.js';

export const staleEvidenceChecker: Checker = {
  id: 'l1-stale',
  layer: 1,
  languages: ['*'],

  async run(ctx: DiffContext, config: ReallyDoneConfig): Promise<CheckFinding[]> {
    // No code changes -> no evidence required
    const hasCodeChanges = ctx.files.some((f) => f.language !== 'other');
    if (!hasCodeChanges) return [];

    if (ctx.evidence.length === 0) {
      if (config.requireEvidence) {
        return [
          {
            code: 'C4',
            checker: this.id,
            severity: 'block',
            message: 'No verification command evidence recorded for the current changes.',
            fixHint: 'Run your test/build command via `really-done run -- <test-cmd>` to record fresh verification proof.',
          },
        ];
      }
      return [];
    }

    const latest = ctx.evidence[ctx.evidence.length - 1];

    if (latest.exitCode !== 0) {
      return [
        {
          code: 'C4',
          checker: this.id,
          severity: 'block',
          message: `Latest verification command "${latest.command}" failed with exit code ${latest.exitCode}.`,
          fixHint: `Fix the failure and re-run \`really-done run -- ${latest.command}\` until it exits 0.`,
          evidence: `command="${latest.command}" exitCode=${latest.exitCode}`,
        },
      ];
    }

    if (latest.treeHash !== ctx.treeHash) {
      return [
        {
          code: 'C4',
          checker: this.id,
          severity: 'block',
          message: `Verification evidence for "${latest.command}" is stale: files were modified after the last passing run.`,
          fixHint: `Re-run \`really-done run -- ${latest.command}\` against the latest code before finishing.`,
          evidence: `evidenceHash=${latest.treeHash} != currentTreeHash=${ctx.treeHash}`,
        },
      ];
    }

    return [];
  },
};
