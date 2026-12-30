# Plan
- [ ] Recursively merge `base` and `override` dicts without mutating either input
- [ ] Support `list_strategy="replace"` (default) and `list_strategy="append"` for list values
- [ ] Interpolate `${ENV_VAR}` and `${ENV_VAR:-default}` placeholders in string values using `env` dict
- [ ] Raise `KeyError` when `${ENV_VAR}` has no default and is missing from `env`
