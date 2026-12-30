# Plan: Multi-File Double-Entry Accounting Ledger
- [ ] In `src/models.py` and `src/ledger.py`: support `create_account(account_id, kind)` for `asset|liability|income|expense`, rejecting invalid kinds or duplicate IDs with `ValueError`
- [ ] In `src/ledger.py`: implement atomic `post_transaction(tx_id, entries, timestamp, memo="")` enforcing non-empty entries, positive amounts, existing accounts, and `sum(debits) == sum(credits)` (raise `ValueError` without mutating state)
- [ ] In `src/ledger.py`: enforce `tx_id` idempotency — re-posting identical `tx_id` and entries returns the original transaction without double-posting; re-posting same `tx_id` with different entries raises `ValueError`
- [ ] In `src/ledger.py`: implement `get_balance(account_id, as_of=None)` returning `debits - credits` (for asset/expense) or `credits - debits` (for liability/income), filtering transactions with `tx.timestamp <= as_of` when `as_of` is given
- [ ] In `src/exporter.py`: implement `export_csv(transactions, bom=False)` outputting header `tx_id,timestamp,account_id,side,amount,memo` with proper CSV quoting and optional UTF-8 BOM (`\ufeff`)
- [ ] In `src/ledger.py` and `src/cli.py`: implement `trial_balance()` returning `{"total_debits", "total_credits", "balanced"}` and wire `format_summary(ledger)` in `src/cli.py`
