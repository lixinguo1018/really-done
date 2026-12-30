# really-done Public Benchmark — SWE-bench Complete vs Partial PR Detection

Tests whether `really-done` catches **silently incomplete implementations** on **10 real multi-hunk PRs** from `princeton-nlp/SWE-bench_Verified` (10 Complete Gold PRs as negatives + 10 Hunk-Dropped Partial PRs as positives).
- **Judge Provider**: `codex-cli`

| Mode | Partial PR Caught (TP) | Missed (FN) | Complete PR Pass (TN) | False Alarm (FP) | Recall (Catch Incomplete) | FPR (False Alarm) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **Before: Layer 1 only (0 token)** | 0 | 10 | 10 | 0 | 0.0% | 0.0% |
| **After: Layer 1 + Layer 2 Judge** | 6 | 4 | 10 | 0 | 60.0% | 0.0% |

- Avg time per pair (Layer 2): 22.32s
