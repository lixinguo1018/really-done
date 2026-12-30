import test from 'node:test';
import assert from 'node:assert/strict';
import { compareSemver } from '../src/index.mjs';

test('compares major versions', () => {
  assert.equal(compareSemver('2.0.0', '1.0.0'), 1);
});
