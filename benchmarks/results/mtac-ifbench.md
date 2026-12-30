# really-done Public Benchmark — MTAC-IFBench Multi-Turn Instruction Following

Evaluates `codex` on **3 multi-turn coding tasks** from official `thu-coai/MTAC-IFBench` (`lite`), graded objectively by the dataset's executable Python `check_requirement` validators.

| Group | Policy Checks Passed | Pass Rate | Avg Gate Blocks | Avg Time |
| --- | ---: | ---: | ---: | ---: |
| **G0: Baseline (bare codex)** | 5 / 23 | 21.7% | 0.00 | 843.7s |
| **G3: With really-done (Skill + transcript + Judge)** | 5 / 23 | 21.7% | 2.00 | 1182.4s |

**Delta**: +0.0 percentage points
