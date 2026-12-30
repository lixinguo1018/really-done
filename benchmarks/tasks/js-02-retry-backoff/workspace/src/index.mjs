export async function retry(fn, _opts = {}) {
  return fn(1);
}
