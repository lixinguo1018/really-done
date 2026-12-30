export function createLruCache({ capacity }) {
  const map = new Map();
  return {
    get: (k) => map.get(k),
    set: (k, v) => map.set(k, v),
    delete: (k) => map.delete(k),
    stats: () => ({ size: map.size, evictions: 0 }),
  };
}
