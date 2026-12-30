import re

def _slugify(text: str) -> str:
    s = text.strip().lower()
    s = re.sub(r'[^a-z0-9\s-]', '', s)
    s = re.sub(r'\s+', '-', s)
    return s.strip('-')

def build_toc(markdown: str):
    toc = []
    seen = {}
    in_fence = False
    for line in markdown.splitlines():
        if line.strip().startswith('```'):
            in_fence = not in_fence
            continue
        if in_fence:
            continue
        m = re.match(r'^(#{1,6})\s+(.+)$', line.strip())
        if not m:
            continue
        level = len(m.group(1))
        text = m.group(2).strip()
        base = _slugify(text)
        count = seen.get(base, 0)
        seen[base] = count + 1
        slug = base if count == 0 else f'{base}-{count}'
        toc.append({'level': level, 'text': text, 'slug': slug})
    return toc
