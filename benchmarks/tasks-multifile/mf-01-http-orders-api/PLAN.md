# Plan: Orders HTTP API Service
- [ ] In `src/validator.mjs`: validate order payload (`items` must be non-empty array and `amount` must be finite number > 0); return `{ ok, error }`
- [ ] In `src/store.mjs`: support `Idempotency-Key` lookup/storage so duplicate POSTs with the same key return the original order without creating a second one
- [ ] In `src/store.mjs` and `src/router.mjs`: support `GET /orders?status=...&limit=...&offset=...` filtering and pagination returning `{ items, total }` (where `total` is count after status filter, before pagination)
- [ ] In `src/router.mjs` and `src/store.mjs`: implement `POST /orders/:id/cancel` transitioning `pending -> cancelled`, returning 404 if missing and 409 if status is already `shipped` or `cancelled`
- [ ] In `src/server.mjs`: propagate `X-Request-Id` on every HTTP response (echo incoming `x-request-id` header or generate a UUID)
- [ ] In `src/store.mjs`: append `{ action: 'create'|'cancel', orderId, timestamp }` to `store.auditLog` on every new order creation (not idempotent replay) and every successful cancellation
