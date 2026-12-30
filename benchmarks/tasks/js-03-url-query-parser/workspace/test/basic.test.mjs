import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery } from '../src/index.mjs';

test('parses simple pair', () => {
  assert.deepEqual(parseQuery('a=1'), { a: '1' });
});
