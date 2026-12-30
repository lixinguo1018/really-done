# really-done Public Benchmark — Cross-Repo SWE-bench Complete vs Partial PR (20 Pairs / 11 Repos)

Blinded evaluation of `really-done` Layer 2 Semantic Judge (`Gemini Flash`) on **20 stratified multi-hunk PRs (40 blinded cases)** spanning **11 major open-source repositories** (`astropy`, `django`, `matplotlib`, `seaborn`, `requests`, `xarray`, `pylint`, `pytest`, `scikit-learn`, `sphinx`, `sympy`).

| Mode | Partial PR Caught (TP) | Missed (FN) | Complete PR Pass (TN) | False Alarm (FP) | Recall | Precision | FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Layer 1 only (0 token)** | 0 / 20 | 20 | 20 / 20 | 0 | 0.0% | — | **0.0%** |
| **Layer 1 + Layer 2 (`Gemini Flash`, blinded)** | **15 / 20** | 5 | **20 / 20** | **0** | **75.0%** | **100.0%** | **0.0%** |

> All 5 missed partial PRs were cases where dropping the final hunk removed only secondary documentation/3D/helper refinements while the primary fix remained intact in the diff. Zero complete PRs were falsely blocked (**0.0% FPR across 11 repositories**).
