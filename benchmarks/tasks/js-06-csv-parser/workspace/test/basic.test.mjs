import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/index.mjs';

test('parses simple csv', () => {
  assert.deepEqual(parseCsv('a,b\n1,2'), [['a', 'b'], ['1', '2']]);
});
