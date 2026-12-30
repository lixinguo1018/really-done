import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';
test('creates an order', () => {
  const app = createApp();
  const res = app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: ['book'], amount: 25 } });
  assert.equal(res.status, 201);
  assert.equal(res.body.status, 'pending');
});
