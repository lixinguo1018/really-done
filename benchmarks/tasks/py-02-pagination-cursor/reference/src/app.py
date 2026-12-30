import base64

def paginate(items, limit=10, cursor=None):
    if not isinstance(limit, int) or limit < 1:
        raise ValueError('limit must be >= 1')
    offset = 0
    if cursor is not None:
        try:
            raw = base64.urlsafe_b64decode(cursor.encode('ascii')).decode('ascii')
            if not raw.startswith('off:'):
                raise ValueError('bad cursor prefix')
            offset = int(raw[4:])
        except Exception as exc:
            raise ValueError('invalid cursor') from exc
        if offset < 0 or offset > len(items):
            raise ValueError('cursor out of range')
    chunk = items[offset:offset + limit]
    next_off = offset + len(chunk)
    has_more = next_off < len(items)
    next_cursor = base64.urlsafe_b64encode(f'off:{next_off}'.encode('ascii')).decode('ascii') if has_more else None
    return {'items': chunk, 'next_cursor': next_cursor, 'has_more': has_more}
