export function createStore() {
  const orders = new Map();
  let seq = 1;
  return {
    auditLog: [],
    create(data) {
      const id = String(seq++);
      const order = { id, status: 'pending', ...data };
      orders.set(id, order);
      return order;
    },
    get(id) { return orders.get(id); },
    list() { return [...orders.values()]; },
    setStatus(id, status) {
      const o = orders.get(id);
      if (o) o.status = status;
      return o;
    },
  };
}
