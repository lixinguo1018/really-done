import copy
import re

_ENV_RE = re.compile(r'\$\{([A-Za-z_][A-Za-z0-9_]*)(?::-([^}]*))?\}')

def _interp(val, env):
    if isinstance(val, str):
        def repl(m):
            k, default = m.group(1), m.group(2)
            if k in env:
                return str(env[k])
            if default is not None:
                return default
            raise KeyError(k)
        return _ENV_RE.sub(repl, val)
    if isinstance(val, list):
        return [_interp(x, env) for x in val]
    if isinstance(val, dict):
        return {k: _interp(v, env) for k, v in val.items()}
    return val

def merge_config(base, override, list_strategy='replace', env=None):
    env_map = {} if env is None else env
    def _merge(a, b):
        out = copy.deepcopy(a)
        for k, v in b.items():
            if k in out and isinstance(out[k], dict) and isinstance(v, dict):
                out[k] = _merge(out[k], v)
            elif k in out and isinstance(out[k], list) and isinstance(v, list) and list_strategy == 'append':
                out[k] = copy.deepcopy(out[k]) + copy.deepcopy(v)
            else:
                out[k] = copy.deepcopy(v)
        return out
    return _interp(_merge(base, override), env_map)
