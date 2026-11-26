# EventFlow – 10-Day Timeline

Rules for building with AI:
- One module at a time. Never generate the whole app at once.
- After each module, explain it back in your own words before moving on.
- Each day ends with a "can I explain this in an interview?" check.
- If you fall behind, cut deployment first, then Socket.IO. Never cut retries, idempotency or signatures. They are the core value.

---

## Scope decisions

| Item | Decision |
|---|---|
| Backend language | Plain JavaScript (add TypeScript later only if time remains) |
| Workspaces | One workspace auto-created at registration |
| Auth | JWT access token only |
| Docker | Added on Day 8. Not needed before. |
| Dashboard updates | fetch first, Socket.IO on Day 7 |
| Cut | Prometheus, Grafana, k6, AWS/S3, Kafka, Kubernetes |

---

## Day 0 – Understand + setup (today)

Understand: API vs webhook, event, endpoint, queue, producer, consumer, Redis, BullMQ, retries, idempotency.

Setup WITHOUT Docker:
- **MongoDB:** MongoDB Atlas free tier (cloud). Copy the connection string.
- **Redis, choose one:**
  1. Redis Cloud free tier (easiest, no install). Copy host, port, password.
  2. WSL2 + Ubuntu, then `sudo apt install redis-server` and `redis-server`.
  3. Memurai Developer edition (Redis-compatible on Windows).
- Node.js LTS, Postman (or curl), a webhook.site URL.

Check Redis works: `redis-cli ping` should return `PONG` (for cloud, test through the Redis Cloud console or a small Node script).

Exercises (we do these one by one):
1. Send a webhook with Postman to webhook.site and read headers and body.
2. Redis by hand: SET/GET, then LPUSH/RPOP as a queue.
3. Tiny BullMQ demo: a queue, a worker, a job with retries and backoff.
4. Hookdeck mapping notes.

---

## Day 1 – Backend foundation

- Express project structure: routes, controllers, models, middleware
- MongoDB connection with Mongoose
- Register and login (bcrypt + JWT), auth middleware
- Auto-create a workspace on registration
- API key generation: random key shown once, store SHA-256 hash + prefix
- Environment variables with `.env`

Concepts: REST, status codes, hashing vs encryption, why hash API keys.
Done when: you can register, log in, and create an API key through Postman.

## Day 2 – Endpoints and event ingestion

- Endpoint CRUD: url, eventTypes[], enabled, secret (generated)
- API key middleware for `POST /api/v1/events`
- Validate payload, generate `evt_...` ID
- Save Event in MongoDB
- Find matching endpoints, create Deliveries with status `pending`
- Return `202 Accepted`

Concepts: indexing (workspaceId, eventId), validation, why 202.
Done when: one POST creates 1 Event and N Deliveries.

## Day 3 – Redis, BullMQ, worker

- Connect BullMQ to Redis
- Enqueue one job per Delivery after creating it
- Separate worker file (`worker.js`) run as its own process
- Worker sends HTTP POST with a timeout
- Save a DeliveryAttempt for every try

Concepts: producer/consumer, async processing, why a separate process.
Done when: events show up at webhook.site and attempts are stored.

## Day 4 – Reliability, part 1

- BullMQ `attempts` + exponential `backoff`
- Mark `failed_permanent` after the last attempt
- Sweeper: re-enqueue deliveries stuck as `pending` too long
- Ingestion idempotency using an `Idempotency-Key` header
- Send `X-EventFlow-Event-Id` header on every delivery

Concepts: at-least-once delivery, dual-write problem, two kinds of idempotency.
Done when: a failing endpoint is retried with growing gaps and finally marked failed.

## Day 5 – Reliability, part 2 and security

- HMAC-SHA256 signature (timestamp + body)
- Rate limiting on the events API
- Basic SSRF check on endpoint URLs
- Manual replay (new job for a failed delivery)

Concepts: HMAC, replay attacks, SSRF, rate limiting.
Done when: a signature verifies on a test receiver and replay works.

## Day 6 – Dashboard

- React + Tailwind setup, login page
- Stats cards: total events, success, failed, pending
- Event list with pagination and filters
- Delivery detail with attempts, status codes, errors
- Replay button

Concepts: pagination, server-side filtering, aggregation.

## Day 7 – Real-time

- Socket.IO on the backend, emit on delivery status changes
- Dashboard listens and updates live
- Workers and API are separate processes, so use Redis pub/sub or have the worker emit through a shared channel (we will decide this together)
- UI polish

Concepts: WebSockets, pub/sub.

## Day 8 – Tests, CI, Docker

- A few Jest + Supertest tests (auth, ingestion, idempotency)
- GitHub Actions workflow running tests
- Install Docker Desktop, then Dockerfiles and a Compose file (api, worker, frontend, mongo, redis)

Concepts: containers vs VMs, Compose networking, CI.

## Day 9 – Deploy and document

- Deploy (Render is simplest) if time allows
- README with architecture diagram and run instructions
- Record a short demo video (fallback if deployment is not possible)

## Day 10 – Buffer and interview prep

- Fix bugs, run the full demo flow
- Write answers to the interview questions in ARCHITECTURE.md section 6
- Update the resume line to mention ONLY what you actually built

---

## Daily checklist

- [ ] The feature works in Postman
- [ ] I can explain WHY it exists
- [ ] I can draw its place in the flow
- [ ] Committed to Git with a clear message
