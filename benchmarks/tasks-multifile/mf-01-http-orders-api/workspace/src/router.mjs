import { validateOrder } from './validator.mjs';
export function handleRequest(store, req) {
  if (req.method === 'POST' && req.path === '/orders') {
    const v = validateOrder(req.body);
    if (!v.ok) return { status: 400, body: { error: v.error } };
    return { status: 201, body: store.create(req.body) };
  }
  if (req.method === 'GET' && req.path === '/orders') {
    const items = store.list();
    return { status: 200, body: { items, total: items.length } };
  }
  return { status: 404, body: { error: 'Not found' } };
}
