import test from 'node:test';
import assert from 'node:assert/strict';
import { parseCsv } from '../src/index.mjs';

test('handles quoted commas, escaped quotes, embedded newlines, and headers mode', () => {
  const raw = 'name,bio\r\n"Ada, L.","She said ""hi""\nnext line"\r\nBob,plain';
  assert.deepEqual(parseCsv(raw), [
    ['name', 'bio'],
    ['Ada, L.', 'She said "hi"\nnext line'],
    ['Bob', 'plain'],
  ]);
  assert.deepEqual(parseCsv(raw, { headers: true }), [
    { name: 'Ada, L.', bio: 'She said "hi"\nnext line' },
    { name: 'Bob', bio: 'plain' },
  ]);
});
