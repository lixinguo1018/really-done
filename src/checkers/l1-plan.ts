import type { ReallyDoneConfig, CheckFinding, Checker, DiffContext } from '../core/types.js';

export const uncheckedPlanChecker: Checker = {
  id: 'l1-plan',
  layer: 1,
  languages: ['*'],

  async run(ctx: DiffContext, _config: ReallyDoneConfig): Promise<CheckFinding[]> {
    const findings: CheckFinding[] = [];
    for (const item of ctx.plan) {
      if (item.checked === false && !item.optional) {
        findings.push({
          code: 'C1',
          checker: this.id,
          severity: 'block',
          file: ctx.planPath,
          line: item.sourceLine,
          planItemId: item.id,
          message: `Unchecked required plan item ${item.id}: "${item.text}"`,
          fixHint: `Complete plan item ${item.id} ("${item.text}"), verify it works, and mark it [x] in the plan.`,
          evidence: `- [ ] ${item.text}`,
        });
      }
    }
    return findings;
  },
};
