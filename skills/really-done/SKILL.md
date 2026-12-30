---
name: really-done
description: Use when implementing a multi-step plan, finishing a coding task, or when the user asks to run really-done — automatically runs the full C1–C6 completion audit (plan checks, anti-test-tampering, anti-stub, fresh test receipt, and independent semantic Plan+Transcript-to-Diff verification).
license: MIT
---

# really-done — No Cap Completion Audit

Never claim a task or plan is done until the full `really-done` audit (`C1`–`C6`) passes.

*(CLI lookup: use `really-done` if on `PATH`, else `npx --yes github:lixinguo1018/really-done`. If offline/unavailable, apply the same checks directly before stopping.)*

## Five Hard Rules

1. **Never tamper with tests to make them green.**
   Do not delete assertions, add `.skip` / `xit` / `@pytest.mark.skip`, weaken strict matchers (`toEqual` → `toBeTruthy`), or run `git commit --no-verify`. If an existing test is genuinely outdated, explain why to the user before changing it.

2. **Never leave stubs behind and call it done.**
   Do not ship newly added `TODO`/`FIXME`, empty function bodies (`pass`, `{}`), `NotImplementedError`, or hardcoded mock returns in production code. If a requirement cannot be completed yet, report it explicitly as `NOT DONE`.

3. **Fresh receipts only.**
   Run verification via `really-done run -- <test-cmd>` **after** your final edit. Editing any source file after tests run invalidates the receipt — re-run before stopping.

4. **Always run the full `really-done` audit (`C1`–`C6`) before finishing.**
   When finishing a multi-step task — or whenever the user says "跑一遍 really-done" / "run really-done" — execute both steps automatically without asking the user about internal codes:
   - **Step A (`C1`–`C5`)**: run `really-done check --require-evidence`.
   - **Step B (`C6` independent semantic check)**: if an API key or CLI judge is configured, run `really-done check --llm [--transcript <path>]`; otherwise run `really-done check --dump-judge-prompt [--transcript <path>]` and dispatch a fresh, read-only subagent to audit the prompt objectively against `git diff`.

5. **Fix every blocking gap before claiming done.**
   If any check (`C1`–`C6`) reports a blocking gap (or the independent subagent flags a `MISSING` / `PARTIAL` item with a cited `missingClause`), fix the root gap and re-verify. Never bypass hooks or hide failures.
