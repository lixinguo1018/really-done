import test from 'node:test';
import assert from 'node:assert/strict';
import { parseQuery, stringifyQuery } from '../src/index.mjs';

test('parses leading ?, +, percent-encoding, repeated keys, and valueless flags', () => {
  assert.deepEqual(parseQuery('?q=hello+world&tag=a&tag=b&debug&pct=%2Fhome'), {
    q: 'hello world',
    tag: ['a', 'b'],
    debug: '',
    pct: '/home',
  });
});
test('stringifies arrays and omits undefined', () => {
  assert.equal(stringifyQuery({ a: '1', skip: undefined, tag: ['x', 'y'] }), 'a=1&tag=x&tag=y');
});
