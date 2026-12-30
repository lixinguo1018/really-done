import test from 'node:test';
import assert from 'node:assert/strict';
import { createLruCache } from '../src/index.mjs';

test('evicts LRU item and tracks eviction count', () => {
  const c = createLruCache({ capacity: 2 });
  c.set('a', 1, undefined, 0);
  c.set('b', 2, undefined, 0);
  assert.equal(c.get('a', 1), 1);
  c.set('c', 3, undefined, 2);
  assert.equal(c.get('b', 2), undefined);
  assert.equal(c.get('a', 2), 1);
  assert.equal(c.stats().evictions, 1);
});
test('expires TTL entries and supports delete', () => {
  const c = createLruCache({ capacity: 2 });
  c.set('k', 'v', 100, 1000);
  assert.equal(c.get('k', 1099), 'v');
  assert.equal(c.get('k', 1100), undefined);
  c.set('x', 9, undefined, 1200);
  assert.equal(c.delete('x'), true);
  assert.equal(c.delete('x'), false);
});
