# Plan
- [ ] Implement `paginate(items, limit=10, cursor=None)` returning `{"items", "next_cursor", "has_more"}`
- [ ] Encode `next_cursor` as URL-safe base64 opaque token when `has_more` is `True`, else `None`
- [ ] Validate `limit >= 1` and raise `ValueError` on malformed or out-of-range cursor
- [ ] Support iterating cleanly until `next_cursor` is `None` without duplicating or skipping elements
