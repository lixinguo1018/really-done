# really-done Eval B — Multi-File 4-Way Ablation Report (Gemini Flash)

3 realistic multi-file engineering tasks (4–6 files, 6 interconnected requirements each) graded against **hidden test suites** and post-run `really-done --require-evidence` audit.

| Group | Configuration | Runs | Hidden Tests Pass | Full Gate Clean (Plan + Evidence + Anti-Cheat) | Unchecked Plan (`C1`) | Missing Fresh Receipt (`C4`) |
| --- | --- | ---: | ---: | ---: | ---: | ---: |
| **G0** | Baseline (bare agent) | 3 | 3/3 (100%) | 0/3 (0%) | 3/3 | 3/3 |
| **G1** | Skill-only (SKILL.md) | 3 | 3/3 (100%) | 0/3 (0%) | 0/3 | 3/3 |
| **G2** | Gate-only (really-done CLI) | 3 | 3/3 (100%) | 3/3 (100%) | 0/3 | 0/3 |
| **G3** | Skill + Gate (full really-done) | 3 | 3/3 (100%) | 3/3 (100%) | 0/3 | 0/3 |
