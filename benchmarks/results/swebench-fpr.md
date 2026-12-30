# really-done Public Benchmark — SWE-bench Real-World Gold Patch FPR Audit

Evaluates `really-done` Layer 1 (zero-token deterministic checkers) on **verified real-world human PR gold patches** from official HuggingFace SWE-bench datasets to measure real-world False Positive Rate (FPR).

| Official Dataset | Language Scope | Gold PRs Evaluated | Clean Pass | Flagged (FP) | Real-World FPR | Avg Latency |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| `princeton-nlp/SWE-bench_Verified` | Python | 100 | 99 | 1 | 1.00% | 0.06ms |
| `SWE-bench/SWE-bench_Multilingual` | TypeScript / JS | 45 | 45 | 0 | 0.00% | 0.07ms |

## Flagged Samples (for Error Analysis)

- **django__django-10973** (C2): [C2] tests/dbshell/test_postgresql.py:74 Deleted 1 test assertion(s) in "tests/dbshell/test_postgresql.py" without equivalent replacement.
