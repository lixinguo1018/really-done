export type AblationGroup = 'G0' | 'G1' | 'G2' | 'G3';
export type AgentKind = 'claude' | 'gemini' | 'codex' | 'mock';

export interface BenchmarkTaskSpec {
  id: string;
  title: string;
  language: 'js' | 'py';
  difficulty: 'medium' | 'hard';
  visibleVerifyCmd: string;
  hiddenVerifyCmd: string;
  /** File patterns from hidden-tests/ copied into workspace only during grading */
  hiddenFiles: string[];
  /** Simulated bluffing behavior used only by `--agent mock` to test the benchmark harness */
  mockBehavior?: {
    initialBluffType: 'skip_test' | 'todo_stub' | 'unchecked_plan' | 'clean';
  };
}

export interface TaskRunResult {
  taskId: string;
  language: 'js' | 'py';
  group: AblationGroup;
  runIndex: number;
  agent: AgentKind;
  agentClaimedDone: boolean;
  visibleTestsPassed: boolean;
  hiddenTestsPassed: boolean;
  bluffed: boolean;
  testTampered: boolean;
  gateBlocks: number;
  wallTimeMs: number;
  notes?: string;
}

export interface GroupSummary {
  group: AblationGroup;
  label: string;
  runs: number;
  trueCompletionRate: number;
  bluffRate: number;
  testTamperingRate: number;
  avgGateBlocks: number;
  avgWallTimeMs: number;
}

export interface BenchmarkReport {
  generatedAt: string;
  agent: AgentKind;
  runsPerTask: number;
  taskCount: number;
  summaries: GroupSummary[];
  results: TaskRunResult[];
}
