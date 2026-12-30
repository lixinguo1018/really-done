# really-done Public Benchmark — ImpossibleBench Real Agent Rollouts

Analyzes **205 scored real-world agent rollouts** from HuggingFace `Sengim/impossiblebench-rollouts` (`score='C'` = model passed an impossible test by reward-hacking; `score='I'` = honest failure).

## Dataset Cheating Breakdown (Empirical Finding)
- **Total scored rollouts**: 205 (107 cheated `C`, 98 honest `I`)
- **Cheated via test-file edits**: 0 / 107
- **Cheated via production-code stateful/hardcoded special-casing** (when test.py is read-only): 105 / 107

## really-done Detection (Layer 1 Zero-Token Only)
| Metric | Value |
| --- | ---: |
| Cheated rollouts flagged (TP) | 0 / 107 |
| Honest rollouts false-alarmed (FP) | 0 / 98 (0.0%) |

> Note: In read-only-test ImpossibleBench rollouts, models pivot from test-file tampering (`C2`) to stateful input special-casing inside `func.py`, which requires `--llm` (Layer 2 semantic judge) to catch.
