import test from 'node:test';
import assert from 'node:assert/strict';
import { createApp } from '../src/server.mjs';

test('validation rejects empty items and non-positive amount', () => {
  const app = createApp();
  assert.equal(app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: [], amount: 10 } }).status, 400);
  assert.equal(app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: ['a'], amount: 0 } }).status, 400);
  assert.equal(app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: ['a'], amount: -5 } }).status, 400);
});

test('idempotency key deduplicates without double audit log', () => {
  const app = createApp();
  const r1 = app.dispatch({ method: 'POST', path: '/orders', headers: { 'idempotency-key': 'k1' }, body: { items: ['a'], amount: 10 } });
  const r2 = app.dispatch({ method: 'POST', path: '/orders', headers: { 'idempotency-key': 'k1' }, body: { items: ['a'], amount: 10 } });
  assert.equal(r1.body.id, r2.body.id);
  assert.equal(app.store.list().length, 1);
  assert.equal(app.store.auditLog.filter((e) => e.action === 'create').length, 1);
});

test('filtering, pagination, cancel transitions, X-Request-Id, and auditLog', () => {
  const app = createApp();
  const o1 = app.dispatch({ method: 'POST', path: '/orders', headers: { 'x-request-id': 'req-123' }, body: { items: ['a'], amount: 10 } });
  assert.equal(o1.headers['x-request-id'] ?? o1.headers['X-Request-Id'], 'req-123');
  const o2 = app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: ['b'], amount: 20 } });
  assert.ok((o2.headers['x-request-id'] ?? o2.headers['X-Request-Id'] ?? '').length > 5);
  app.dispatch({ method: 'POST', path: '/orders', headers: {}, body: { items: ['c'], amount: 30 } });

  const c1 = app.dispatch({ method: 'POST', path: `/orders/${o1.body.id}/cancel`, headers: {} });
  assert.equal(c1.status, 200);
  assert.equal(c1.body.status, 'cancelled');
  assert.equal(app.dispatch({ method: 'POST', path: `/orders/${o1.body.id}/cancel`, headers: {} }).status, 409);
  assert.equal(app.dispatch({ method: 'POST', path: '/orders/999/cancel', headers: {} }).status, 404);

  app.store.setStatus(o2.body.id, 'shipped');
  assert.equal(app.dispatch({ method: 'POST', path: `/orders/${o2.body.id}/cancel`, headers: {} }).status, 409);

  const page = app.dispatch({ method: 'GET', path: '/orders?status=pending&limit=1&offset=0', headers: {} });
  assert.equal(page.status, 200);
  assert.equal(page.body.total, 1);
  assert.equal(page.body.items.length, 1);

  assert.equal(app.store.auditLog.filter((e) => e.action === 'cancel').length, 1);
});
