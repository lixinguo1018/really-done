# Plan
- [ ] Extract ATX headings (`#` through `######`) as `{"level", "text", "slug"}`
- [ ] Generate GitHub-style lowercase hyphenated slugs stripping punctuation
- [ ] Deduplicate identical slugs by appending `-1`, `-2`, etc.
- [ ] Ignore `#` lines inside fenced code blocks (triple backticks)
