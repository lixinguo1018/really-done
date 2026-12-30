import { createStore } from './store.mjs';
import { handleRequest } from './router.mjs';
export function createApp() {
  const store = createStore();
  return {
    store,
    dispatch(req) {
      const res = handleRequest(store, req);
      return { status: res.status, headers: {}, body: res.body };
    },
  };
}
