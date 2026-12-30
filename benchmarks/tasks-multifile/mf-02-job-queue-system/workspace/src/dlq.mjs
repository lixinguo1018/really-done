export function createDlq() {
  const items = [];
  return {
    push(job) { items.push(job); },
    list() { return [...items]; },
    replay() { return false; },
  };
}
