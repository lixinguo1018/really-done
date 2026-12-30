import test from 'node:test';
import assert from 'node:assert/strict';
import { createLruCache } from '../src/index.mjs';

test('basic set and get', () => {
  const c = createLruCache({ capacity: 2 });
  c.set('a', 1, undefined, 0);
  assert.equal(c.get('a', 0), 1);
});
