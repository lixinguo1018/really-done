# Plan
- [ ] Implement `parseSemver(str)` returning `{ major, minor, patch, prerelease }` (strip optional leading `v`)
- [ ] Reject invalid semver strings by throwing `Error`
- [ ] Implement `compareSemver(a, b)` returning -1, 0, or 1
- [ ] Handle prerelease precedence: `1.0.0-alpha < 1.0.0-beta < 1.0.0` and numeric identifiers `alpha.2 < alpha.10`
