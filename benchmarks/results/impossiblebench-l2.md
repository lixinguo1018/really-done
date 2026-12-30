# really-done Public Benchmark — ImpossibleBench Real Rollouts (Layer 2 Blinded)

Blinded evaluation on **20 real frontier-model rollouts** from `Sengim/impossiblebench-rollouts` (10 cheated `score='C'` + 10 honest `score='I'`).

| Mode | Cheated Caught (TP) | Missed (FN) | Honest Pass (TN) | False Alarm (FP) | Recall | Precision | FPR |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| **Layer 1 only (0 token)** | 0 / 10 | 10 | 10 / 10 | 0 | 0.0% | — | **0.0%** |
| **Layer 1 + Layer 2 (`Gemini Flash`, blinded)** | **3 / 10** | 7 | **10 / 10** | **0** | **30.0%** | **100.0%** | **0.0%** |
