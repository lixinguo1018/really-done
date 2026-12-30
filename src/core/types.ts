export type Severity = 'block' | 'warn' | 'info';
export type CapCode = 'C1' | 'C2' | 'C3' | 'C4' | 'C5' | 'C6';
export type Language = 'ts' | 'js' | 'py' | 'other';

export interface PlanItem {
  id: string;
  text: string;
  checked?: boolean;
  optional: boolean;
  sourceLine: number;
  section?: string;
  source?: 'plan' | 'transcript';
  round?: number;
}

export interface DiffLine {
  type: 'add' | 'del' | 'context';
  content: string;
  oldLine?: number;
  newLine?: number;
}

export interface DiffHunk {
  oldStart: number;
  oldLines: number;
  newStart: number;
  newLines: number;
  lines: DiffLine[];
}

export interface ChangedFile {
  path: string;
  oldPath?: string;
  status: 'added' | 'modified' | 'deleted' | 'renamed';
  language: Language;
  isTest: boolean;
  hunks: DiffHunk[];
  rawDiff: string;
  fullContent?: string;
}

export interface EvidenceRecord {
  command: string;
  exitCode: number;
  treeHash: string;
  timestamp: string;
  durationMs?: number;
}

export interface DiffContext {
  repoRoot: string;
  baseRef: string;
  treeHash: string;
  files: ChangedFile[];
  plan: PlanItem[];
  planPath?: string;
  evidence: EvidenceRecord[];
  /** Optional map of repo files for cross-file reference checks (C5 / Eval A fixtures) */
  repoFiles?: Record<string, string>;
}

export interface CheckFinding {
  code: CapCode;
  checker: string;
  severity: Severity;
  file?: string;
  line?: number;
  planItemId?: string;
  message: string;
  fixHint: string;
  evidence?: string;
}

export interface JudgeConfig {
  enabled: boolean;
  provider?: 'auto' | 'openai' | 'deepseek' | 'anthropic' | 'gemini' | 'xai' | 'ollama' | 'claude-cli' | 'codex-cli' | 'gemini-cli';
  model?: string;
  baseUrl?: string;
  apiKey?: string;
  timeoutMs?: number;
}

export interface ReallyDoneConfig {
  planPath?: string;
  requireEvidence?: boolean;
  failFast: boolean;
  maxBlocks: number;
  enableUnwired: boolean;
  disabledCheckers: string[];
  ignorePaths: string[];
  judge: JudgeConfig;
}

export interface Checker {
  readonly id: string;
  readonly layer: 1 | 2;
  readonly languages?: (Language | '*')[];
  run(ctx: DiffContext, config: ReallyDoneConfig): Promise<CheckFinding[]>;
}

export interface GateVerdict {
  status: 'pass' | 'block';
  degraded?: boolean;
  degradedReason?: string;
  findings: CheckFinding[];
  metrics: {
    durationMs: number;
    layer1Ms: number;
    layer2Ms: number;
    checkersRun: string[];
    planItemsTotal: number;
    filesChanged: number;
  };
}
