def paginate(items, limit=10, cursor=None):
    return {'items': items[:limit], 'next_cursor': None, 'has_more': False}
