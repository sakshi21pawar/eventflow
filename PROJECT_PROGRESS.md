# EventFlow — Project Progress Tracker

## Project Overview
EventFlow is a high-reliability webhook event delivery and management platform built with Node.js, Express, MongoDB, and Redis/BullMQ.

---

## Status Summary

| Day | Module / Milestone | Status |
|:---:|:---|:---:|
| **Day 1** | **Backend Foundation** | **Completed** (Verified) |
| **Day 2** | **Endpoints & Event Ingestion** | **Completed** (Verified) |
| **Day 3** | **Redis, BullMQ & Worker Process** | **In Progress** (Redis & BullMQ Queue Configured) |
| Day 4 | Reliability: Retries, Backoff & Ingestion Idempotency | Pending |
| Day 5 | Reliability: HMAC Signatures & Security | Pending |
| Day 6 | Dashboard UI | Pending |
| Day 7 | Real-time Updates (Socket.IO) | Pending |
| Day 8 | Automated Tests, CI & Docker | Pending |
| Day 9 | Deployment & Documentation | Pending |
| Day 10 | Buffer, Review & Final Verification | Pending |

---

## Day 2: Endpoints & Event Ingestion (In Progress)

### Scope Breakdown
- **Module 1**: Endpoint Management (CRUD, workspace isolation, signing secrets) &rarr; **Implemented, Verified**
- **Module 2**: Event Model &rarr; **Implemented, Verified**
- **Module 3**: Event Ingestion API (`POST /api/v1/events`) &rarr; **Implemented, Ready for Manual Verification**

---

### Module 2 & 3: Event Ingestion Details

#### Files Created or Modified
```text
backend/
└── src/
    ├── app.js                         # Modified: Mounted eventRoutes at /api/v1/events
    ├── utils/
    │   └── ids.js                     # Created: Cryptographic eventId generator (evt_...)
    ├── models/
    │   ├── Event.js                   # Created: Event schema (workspaceId, eventId, type, data)
    │   └── Delivery.js                # Created: Delivery schema (workspaceId, eventId, endpointId, status, attemptCount)
    ├── middleware/
    │   └── authApiKey.js              # Created: Producer authentication via SHA-256 API key lookup
    ├── controllers/
    │   └── event.controller.js        # Created: Event ingestion, endpoint matching & delivery creation
    └── routes/
        └── event.routes.js            # Created: Ingestion route POST /api/v1/events
```

#### Manual Testing Checklist (Hoppscotch)
- [ ] 1. Ingest event without API key &rarr; Expect `401 Unauthorized`.
- [ ] 2. Ingest event with invalid API key &rarr; Expect `401 Unauthorized`.
- [ ] 3. Ingest event with missing payload &rarr; Expect `400 Bad Request`.
- [ ] 4. Ingest event matching registered enabled endpoints &rarr; Expect `202 Accepted` with `eventId` and `deliveriesCreated > 0`.
- [ ] 5. Ingest event via `x-api-key` header &rarr; Expect `202 Accepted`.
- [ ] 6. Ingest event with no matching endpoints &rarr; Expect `202 Accepted` with `deliveriesCreated: 0`.
- [ ] 7. Cross-tenant isolation &rarr; Verify API key only creates deliveries for endpoints within its own workspace.

---

## Day 3: Redis, BullMQ & Worker Process (In Progress)

### Completed: Redis Connection & BullMQ Queue Setup
- Installed `ioredis` and `bullmq`.
- Configured centralized Redis configuration in `src/config/redis.js` with `maxRetriesPerRequest: null`.
- Added Redis environment variables (`REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) to `.env` and `.env.example`.
- Created reusable BullMQ `deliveryQueue` in `src/queues/delivery.queue.js`.
- Verified live Redis connection with `PING` -> `PONG` and queue initialization.

### Completed: Queue Integration & Webhook Worker (Module 4)
- Modified `src/controllers/event.controller.js` to enqueue `{ deliveryId }` jobs to `deliveryQueue` after MongoDB records are created.
- Created `src/workers/delivery.worker.js` containing BullMQ job processor (`concurrency: 5`), MongoDB record hydration, 10s timeout HTTP POST dispatch, and Delivery status updating (`success` / `failed`).
- Created `src/workers/worker.js` as independent standalone process entry point with MongoDB connection and graceful shutdown handlers.
- Added `npm run worker` script to `package.json`.
- Verified end-to-end webhook delivery against a live mock HTTP server with both 200 OK success and 500 failure responses.

### Pending
- Module 5: Retry handling & exponential backoff (BullMQ `attempts` and `backoff`).
- Idempotency and Sweeper recovery.
- HMAC signatures & SSRF protection.

---

### Module 1: Endpoint Management Details

#### Files Created or Modified
```text
backend/
└── src/
    ├── app.js                         # Modified: Mounted endpointRoutes at /api/endpoints
    ├── models/
    │   └── Endpoint.js                # Created: Mongoose model for webhook destinations
    ├── controllers/
    │   └── endpoint.controller.js     # Created: CRUD handlers with workspace scoping & secret masking
    └── routes/
        └── endpoint.routes.js         # Created: REST route endpoints protected by authJwt
```

#### Schema & Fields (`Endpoint.js`)
- `workspaceId`: `ObjectId`, ref `'Workspace'`, required, indexed.
- `name`: `String`, required, trimmed.
- `url`: `String`, required, trimmed, validated HTTP/HTTPS URL.
- `subscribedEvents`: `[String]`, required (non-empty array of event strings).
- `signingSecret`: `String`, required (generated `whsec_...` random hex).
- `enabled`: `Boolean`, default `true`.
- `timestamps`: `true`.

#### Features Implemented
1. `POST /api/endpoints`: Creates endpoint, auto-generates `signingSecret`, scopes to `req.user.workspaceId`, returns secret once.
2. `GET /api/endpoints`: Lists endpoints for authenticated workspace; excludes `signingSecret`.
3. `GET /api/endpoints/:id`: Retrieves single endpoint; enforces workspace isolation; excludes `signingSecret`.
4. `PUT /api/endpoints/:id`: Updates name, URL, subscribed events, and enabled flag; blocks altering workspaceId or signingSecret.
5. `DELETE /api/endpoints/:id`: Deletes endpoint scoped to workspace.

#### Manual Testing Checklist (Hoppscotch)
- [ ] 1. Create Endpoint (`POST /api/endpoints`) with valid JWT &rarr; Expect `201 Created` with `signingSecret`.
- [ ] 2. Create Endpoint with invalid URL &rarr; Expect `400 Bad Request`.
- [ ] 3. List Endpoints (`GET /api/endpoints`) with JWT &rarr; Expect `200 OK` without `signingSecret`.
- [ ] 4. Get Endpoint by ID (`GET /api/endpoints/:id`) &rarr; Expect `200 OK` without `signingSecret`.
- [ ] 5. Update Endpoint (`PUT /api/endpoints/:id`) &rarr; Expect `200 OK` with updated fields.
- [ ] 6. Cross-Workspace Access Test &rarr; Attempt to access Endpoint with another user's JWT &rarr; Expect `404 Not Found`.
- [ ] 7. Delete Endpoint (`DELETE /api/endpoints/:id`) &rarr; Expect `200 OK`.
- [ ] 8. Verify Deleted Endpoint (`GET /api/endpoints/:id`) &rarr; Expect `404 Not Found`.

---

## Day 1: Backend Foundation (Completed)

### Summary of Completed Objectives
1. Express backend project structure using ES Modules (`"type": "module"`).
2. MongoDB connection architecture via Mongoose without hardcoded credentials.
3. Environment variable validation and loading via `dotenv`.
4. User Registration (`POST /api/auth/register`) with automatic Workspace creation and password hashing (`bcryptjs`).
5. User Login (`POST /api/auth/login`) with credential verification and JWT access token issuance.
6. Initial Mongoose models (`User`, `Workspace`, `ApiKey`) with appropriate references and indexing.
7. API Key generation (`POST /api/keys`) protected by JWT authentication (SHA-256 stored, raw key returned once).
8. Express application structure with CORS, JSON body parsing, and centralized error handling.
