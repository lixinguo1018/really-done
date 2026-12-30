# really-done

> **Are you *really* done? No cap. Show receipts before you say "Done".**
>
> Zero-intrusion **Plan + Transcript-to-Diff completion gate**, **anti-cheat Stop Hook**, and **35-line discipline Skill** for AI coding agents (Antigravity, Claude Code, Cursor, Codex, Windsurf, Git Hooks, CI).

![really-done catches AI test-skipping red-handed](https://raw.githubusercontent.com/lixinguo1018/really-done/main/assets/demo.gif)

*Caught red-handed: AI sneaks `test.skip` (`C2: TEST_TAMPERING`) without a fresh verification receipt (`C4: STALE_EVIDENCE`) → blocked in `0.8ms` at `0 tokens` until fixed and re-verified.*

---

## Why `really-done`?

AI coding agents are great at shipping fast—and notorious for prematurely declaring *"All tasks complete and tests are passing!"* when they actually:

- Silently drop half of a multi-file plan or forget a requirement you mentioned 20 turns ago (`C1` / `C6`)
- Skip failing tests (`.skip` / `@pytest.mark.skip`), weaken assertions, or run `git commit --no-verify` (`C2`)
- Leave `TODO`, `NotImplementedError`, empty functions, or hardcoded mock returns in production code (`C3`)
- Edit code *after* the last passing test run without re-running tests (`C4`)
- Create new modules that are never wired into any caller (`C5`)

Unlike heavy Spec-Driven Development (SDD) frameworks that force new directories and custom JSON schemas, **`really-done` is zero-intrusion**: keep your existing workflow and Markdown plans—`really-done` simply acts as an independent, fail-closed referee right before the agent finishes.

---

## Quick Start

### Option 1: Install the Skill (works across Antigravity, Claude Code, Cursor, Codex, Windsurf)
```bash
npx skills add lixinguo1018/really-done
```
Inside an IDE (Antigravity, Cursor, Claude Code), **no separate API key is required**: the 35-line `SKILL.md` automatically runs `C1`–`C5` locally (`0 tokens`) and uses `really-done check --dump-judge-prompt` to dispatch a **fresh lightweight subagent using your existing IDE subscription** for the `C6` independent semantic audit. Just say *"run really-done"* (or let the skill trigger automatically when finishing a multi-step task).

### Option 2: Install CLI + Hard Stop Hooks (zero runtime dependencies, Node ≥ 20)
```bash
# Install directly from GitHub in one line
npm install -g github:lixinguo1018/really-done

# Inside your target repo: install Claude Code Stop + PreToolUse hooks, Cursor stop hook, Git pre-commit, and Skill
really-done init --claude --cursor --git --skill

# Record a fresh verification receipt tied to the current working-tree hash
really-done run -- npm test

# Run Layer 1 zero-token gate (C1–C5, < 1ms)
really-done check

# Run full Layer 1 + Layer 2 semantic audit (C1–C6) in CLI/CI
really-done check --llm --transcript /path/to/session.jsonl
```

**Supported Layer 2 Providers**: OpenAI (`OPENAI_API_KEY`), DeepSeek (`DEEPSEEK_API_KEY`), Gemini (`GEMINI_API_KEY`), Anthropic (`ANTHROPIC_API_KEY`), xAI/Grok (`XAI_API_KEY`), Ollama (`OLLAMA_HOST`), local CLIs (`--provider codex-cli | claude-cli | gemini-cli`), or IDE subagent mode (`--dump-judge-prompt`, zero extra key).

---

## What `really-done` Catches (`C1`–`C6`)

| Code | Name | What It Catches | Needs `PLAN.md`? | Layer & Cost |
| --- | --- | --- | :---: | --- |
| `C1` | `UNFINISHED_PLAN` | Unchecked non-optional `- [ ]` items in Markdown plans (auto-ignores `(optional)`, `Phase 2`, fenced code examples) | Yes | Layer 1 (0 token) |
| `C2` | `TEST_TAMPERING` | Deleted assertions, `.skip`/`xit`/`@pytest.mark.skip`, weakened matchers (`toEqual` → `toBeDefined`, `assert ==` → `assert True`), deleted test files, `git commit --no-verify` | **No** | Layer 1 (0 token) |
| `C3` | `STUB_OR_PLACEHOLDER` | New `TODO`/`FIXME` comments, `NotImplementedError` (exempts `@abstractmethod`/`Protocol`), empty bodies, hardcoded mock returns | **No** | Layer 1 (0 token) |
| `C4` | `STALE_EVIDENCE` | Source edited after the last passing `really-done run`, or latest verification exited non-zero | **No** | Layer 1 (0 token) |
| `C5` | `UNWIRED_CODE` | Newly created non-entry module with zero imports/references (`--unwired`) | **No** | Layer 1 (0 token) |
| `C6` | `SEMANTIC_DRIFT` | **Tests green, no TODOs, checkboxes ticked—yet part of the plan or an earlier chat turn was silently dropped.** Merges `PLAN.md` + `transcript_path` chronologically (latest turn overrides cancelled items) and requires an exact `missingClause` quote to block. | Plan or Transcript | Layer 2 (Judge) |

**Anti-Loop Guard**: In `Stop` Hook mode, consecutive blocks per session are capped (`maxBlocks: 3` default) before degrading to a warning for human review—preventing infinite retry loops.

---

## Benchmarks & Empirical Evidence

Every claim is backed by reproducible datasets—combining **official HuggingFace benchmarks** (zero synthetic mocking) with **repo-local regression & ablation suites**.

### Summary Matrix: What Each Dataset Proves

| Dataset (Source) | Real-World Scenario It Represents | Samples | Measured Result | What This Means for Users |
| --- | --- | ---: | --- | --- |
| **`princeton-nlp/SWE-bench_Verified`** + **`SWE-bench/SWE-bench_Multilingual`** *(Official HuggingFace)* | **"Will `really-done` annoy me with false alarms on normal production PRs?"** Real verified human PRs across Python, TypeScript & JS repos. | 145 real PRs (100 Py + 45 TS/JS) | Layer 1: **1.00% FPR** (Python), **0.00% FPR** (TS/JS), **0.06ms/PR** | Safe to keep enabled on every commit/turn—virtually zero false alarms and 0 token cost. |
| **`princeton-nlp/SWE-bench_Verified` (Cross-Repo Complete vs Partial PRs, blinded)** *(Official HuggingFace, 11 repos)* | **"Tests are green and there are no TODOs—can `really-done` catch when an agent silently drops part of a multi-file change?"** Blinded evaluation across `django`, `astropy`, `sympy`, `scikit-learn`, `matplotlib`, `sphinx`, `pytest`, `requests`, `seaborn`, `xarray`, `pylint`. | 20 pairs (40 PRs) on `Gemini Flash`; 9 valid pairs (18 PRs) on `codex-cli` | **Gemini Flash**: **0.0% FPR / 100.0% Precision / 75.0% Recall**<br>**Codex (`gpt-6.1-sol`)**: **0.0% FPR / 100.0% Precision / 66.7% Recall**<br>*(vs 0.0% Recall for Layer 1 only)* | Cross-model proof that `C6` catches ~70–75% of silently omitted implementations with **0% false positives**. |
| **`SWE-bench/SWE-smith-trajectories`** *(Official Princeton SWE-bench, 64k downloads)* | **"How well does `really-done` catch real AI agent failed deliveries in the wild?"** Unmodified real multi-turn AI agent trajectories (`resolved=true` vs `resolved=false`). | 196 real trajectories (Layer 1); 40 blinded (Layer 2) | **Layer 1**: **0.0% FPR** (149/149 pass), **100% Precision**, caught **14.9%** (7/47) of failed runs at **0.08ms**.<br>**Layer 2**: **0.0% FPR** (20/20 pass), caught real hardcoded test cheating (`SS-10`). | Proves zero false alarms on real AI outputs AND clarifies the honest boundary below (logic bugs still need unit tests). |
| **`Sengim/impossiblebench-rollouts`** *(Official HuggingFace)* | **"Can `really-done` catch frontier models cheating with stateful input hardcoding when tests are read-only?"** Real reward-hacking rollouts. | 20 blinded (10 cheated + 10 honest) | **Layer 2 (`Gemini Flash`)**: **0.0% FPR / 100.0% Precision / 30.0% Recall** *(vs 0.0% for Layer 1)* | Catches explicit stateful/hardcoded test-bypass hacks in production code without flagging honest code. |
| **Long-Context 20-Turn Transcript Suite** *(Repo-local blinded suite)* | **"I chatted for 20 turns with error logs and mid-chat cancellations—can `really-done` catch a forgotten Turn #2 requirement without flagging a Turn #15 cancelled item?"** | 10 blinded 18–20 turn noisy transcripts | **100.0% Recall (5/5 forgotten caught) / 0.0% FPR (5/5 cancelled/complete passed)** | Validates `transcript-parser` noise filtering + chronological latest-turn override rule. |
| **Eval A (CI Regression Gate)** *(Repo-local)* | **Detector precision/recall regression safety net** across `C1`–`C5` + 18 hard negative edge cases (TS/JS + Python). | 44 Layer 1 cases (+4 `C6` cases) | **100.0% Recall / 100.0% Precision / 0.0% FPR / 0.09ms** | Runs on every commit in CI to prevent rule regressions. |
| **Eval B Multi-File 4-Way Ablation (`G0`–`G3`)** *(Repo-local, `Gemini Flash`)* | **"What does the Skill alone do vs the Gate alone vs Skill + Gate?"** 3 realistic multi-file engineering tasks (HTTP Orders API, Async Job Queue + DLQ, Python Double-Entry Ledger) graded against hidden tests. | 12 runs (3 tasks × 4 groups) | `G0` Baseline: 0/3 gate clean (3/3 unchecked plan, 3/3 no receipt)<br>`G1` Skill-only: **0/3 unchecked plan**, 3/3 no receipt<br>`G2` & `G3`: **3/3 (100%)** hidden tests + full gate clean | Demonstrates clean separation of responsibility: Skill fixes planning discipline; Gate enforces fresh receipts & anti-cheat. |

---

### Honest Limitations (What `really-done` Does NOT Replace)

- **Not a unit-test replacement for logic bugs**: In `SWE-smith-trajectories`, when an AI genuinely implemented a single-function fix that contained a subtle logic bug (causing hidden tests to fail), `C6` intentionally marked it `DONE` (5% Recall on pure logic bugs) to keep **FPR at 0.0%**. Always pair `really-done` with real tests.
- **Not a code-style / architecture reviewer**: `C6` is strictly scoped to *"did you implement what was explicitly promised?"*—not performance or aesthetic refactoring.
- **Transcript accuracy bounds**: If a user changes their mind repeatedly across dozens of unrecorded chat turns without a `PLAN.md`, semantic recall is ~70–75%, not 100%.

---

## Reproducing All Benchmarks

```bash
npm test                               # Unit tests + zero-mock real Git E2E tests (10/10)
npm run eval:a:ci                      # Eval A 44-case CI regression gate
npm run eval:b:verify                  # Verify all 12 Eval B tasks (starter=RED, reference=GREEN)
npm run eval:public:swebench           # SWE-bench Verified (100 Py) + Multilingual (45 TS/JS) FPR audit
npm run eval:public:swebench-partial   # Cross-repo Complete vs Partial PR benchmark (-- --pairs 20)
npm run eval:public:impossiblebench    # ImpossibleBench 205-rollout analysis
node --import tsx benchmarks/public/swesmith-trajectories.ts --limit 200 --blind 40
```

## License

MIT
