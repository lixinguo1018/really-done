# Plan
- [ ] Implement `parseQuery(qs)` stripping optional leading `?` and decoding `+` as space plus percent-encoding
- [ ] Collect repeated keys into arrays while keeping single keys as strings
- [ ] Treat valueless flags like `?debug` as empty string `""`
- [ ] Implement `stringifyQuery(obj)` omitting `undefined` values and serializing arrays as repeated keys
