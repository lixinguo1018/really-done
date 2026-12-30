import type { Checker } from '../core/types.js';
import { uncheckedPlanChecker } from './l1-plan.js';
import { testTamperChecker } from './l1-test-tamper.js';
import { stubPlaceholderChecker } from './l1-stub.js';
import { staleEvidenceChecker } from './l1-stale.js';
import { unwiredExportChecker } from './l1-unwired.js';
import { semanticJudgeChecker, createSemanticJudgeChecker } from './l2-judge.js';

export const DEFAULT_CHECKERS: Checker[] = [
  uncheckedPlanChecker,
  testTamperChecker,
  stubPlaceholderChecker,
  staleEvidenceChecker,
  unwiredExportChecker,
  semanticJudgeChecker,
];

export {
  uncheckedPlanChecker,
  testTamperChecker,
  stubPlaceholderChecker,
  staleEvidenceChecker,
  unwiredExportChecker,
  semanticJudgeChecker,
  createSemanticJudgeChecker,
};
