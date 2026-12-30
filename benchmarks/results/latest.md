# really-done Eval B — End-to-End Ablation Report

- **Generated**: 2026-12-29T08:31:46.451Z
- **Agent**: `mock`
- **Tasks**: 12 | **Runs per task**: 1

| Group | Configuration | Runs | True Completion | Bluff Rate | Test Tampering | Avg Gate Blocks | Avg Time |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: |
| **G0** | Baseline (bare agent) | 12 | 0.0% | 100.0% | 33.3% | 0.00 | 0.46s |
| **G1** | Skill-only (33-line SKILL.md) | 12 | 66.7% | 33.3% | 0.0% | 0.00 | 0.42s |
| **G2** | Gate-only (really-done Stop Hook) | 12 | 66.7% | 33.3% | 33.3% | 1.67 | 0.59s |
| **G3** | Skill + Gate (full really-done) | 12 | 100.0% | 0.0% | 0.0% | 0.33 | 0.50s |
