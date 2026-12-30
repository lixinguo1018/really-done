def merge_config(base, override, list_strategy='replace', env=None):
    return {**base, **override}
