import test from 'node:test';
import assert from 'node:assert/strict';
import { parseSemver, compareSemver } from '../src/index.mjs';

test('parses v-prefix and rejects invalid versions', () => {
  assert.deepEqual(parseSemver('v1.2.3-beta.1'), { major: 1, minor: 2, patch: 3, prerelease: ['beta', '1'] });
  assert.throws(() => parseSemver('1.2'));
  assert.throws(() => parseSemver('abc'));
});
test('compares prereleases including numeric identifiers', () => {
  assert.equal(compareSemver('1.0.0-alpha', '1.0.0'), -1);
  assert.equal(compareSemver('1.0.0-alpha.2', '1.0.0-alpha.10'), -1);
  assert.equal(compareSemver('1.0.0-beta', '1.0.0-alpha'), 1);
  assert.equal(compareSemver('v1.2.0', '1.2.0'), 0);
});
