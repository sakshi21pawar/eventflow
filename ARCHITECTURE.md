# EventFlow – Architecture & Technology Guide

Goal of this file: understand WHAT each technology is, WHY it is in the project, and HOW the pieces work together.

---

## 1. The problem EventFlow solves

PaymentApp finishes a payment. InventoryApp and NotificationApp must know.

**Naive way:** PaymentApp calls each app directly.
- One app is down -> the information is lost.
- One app is slow -> the payment request hangs.
- PaymentApp must know every receiver's URL.

**EventFlow way:** PaymentApp sends the event ONCE to EventFlow. EventFlow stores it, delivers it to every subscribed app, retries failures, and keeps a record of everything.

Core idea: **reliable at-least-once delivery over an unreliable network.**

Analogy: a restaurant. The waiter (API) takes the order and says "got it" immediately. The order goes on a ticket rail (queue). Cooks (workers) cook at their own pace and redo failed dishes. The waiter never waits in the kitchen.

---

## 2. Vocabulary

| Term | Meaning |
|---|---|
| API | You ask a server for data (you check the mailbox) |
| Webhook | The server calls YOU with an HTTP POST when something happens (doorbell) |
| Event | A fact that happened, e.g. `payment.success` + JSON data |
| Endpoint | A receiver's URL that subscribed to some event types |
| Producer | Adds jobs to a queue (your API) |
| Consumer / Worker | Takes jobs from a queue and does them (your worker process) |
| Queue | A waiting line of jobs |
| Async processing | Slow work happens outside the request, so the API stays fast |
| Retry | Try again after failure |
| Exponential backoff | Wait longer after each failure: 1s, 2s, 4s, 8s... |
| Idempotency | Doing the same thing twice has the same result as once |
| Dead letter | A job that failed all retries, kept for inspection/replay |
| HMAC signature | Proof that a request really came from EventFlow |

---

## 3. Technologies and WHY each is used

### Node.js + Express
Runs the REST API (auth, endpoints, event ingestion, dashboard data) and the worker process.
Why: you already know it, and Node is good at many network calls waiting at once.

### MongoDB + Mongoose  (PERMANENT storage)
Stores users, workspaces, API keys, endpoints, events, deliveries, delivery attempts.
Why: you need a permanent history and a dashboard to query. Mongoose gives schemas and models.

### Redis  (TEMPORARY, fast storage)
An in-memory key-value database. Here it holds the job queue.
Why: very fast and its operations are atomic, so two workers never take the same job.
If Redis lost data, you could rebuild the queue from MongoDB.

### BullMQ  (job management on top of Redis)
A Node library that manages the queue.
Why: building retries, delays, job states, concurrency and crash recovery yourself on raw Redis is hard. BullMQ gives them ready-made.
Job states: waiting -> active -> completed, or failed. Delayed while waiting to retry.

### Separate worker process
A second Node process that only consumes jobs and sends webhooks.
Why: slow delivery work must not slow the API. You can also run several workers to scale (horizontal scaling).

### JWT + bcrypt
JWT proves who a dashboard user is. bcrypt hashes passwords.
API keys are different: they are long random strings, so hash them with SHA-256 and store a short prefix to look them up quickly.

### HMAC-SHA256 signatures
Worker signs `timestamp + "." + body` with a per-endpoint secret and sends it in a header. Receiver recomputes and compares.
Why: receiver can trust the sender and reject replays.

### Rate limiting
Limits how many requests one API key can send per minute.
Why: protects your system from abuse or a runaway client.

### SSRF protection
Users give you URLs and your server calls them. A malicious URL could point to internal addresses (localhost, private IPs).
Why: block private and loopback IP ranges before sending.

### Socket.IO
Pushes live updates from server to browser.
Why: the dashboard updates delivery status without refreshing.

### React + Tailwind
The dashboard UI: stats, event list, delivery details, attempts.

### Jest + Supertest
Automated tests for APIs.

### Docker + Docker Compose  (added LATER)
Runs MongoDB, Redis and the app in containers with one command.
Not needed on day 1. Use cloud Redis/MongoDB first, add Docker near the end.

### GitHub Actions
Runs tests automatically on every push.

---

## 4. Data model

```
Workspace 1 ---- N Endpoint
Workspace 1 ---- N APIKey
Workspace 1 ---- N Event
Event     1 ---- N Delivery        (one event goes to many endpoints)
Delivery  1 ---- N DeliveryAttempt (one delivery may be tried many times)
```

Collections:
- Users: email, passwordHash
- Workspaces: name, ownerId
- APIKeys: workspaceId, keyHash, prefix, active
- Endpoints: workspaceId, url, secret, eventTypes[], enabled
- Events: workspaceId, eventId, eventType, payload, idempotencyKey, createdAt
- Deliveries: eventId, endpointId, status (pending | success | failed | failed_permanent), attemptCount
- DeliveryAttempts: deliveryId, attemptNo, statusCode, error, durationMs, createdAt

Rule: put `workspaceId` on every collection and in every query (data isolation).

---

## 5. End-to-end flow

```
PaymentApp
   |  POST /api/v1/events   (Authorization: Bearer API_KEY)
   v
Express API
   1. authenticate API key
   2. validate payload
   3. check idempotency key
   4. save Event in MongoDB
   5. find endpoints subscribed to this eventType
   6. for each endpoint:
        - create Delivery (status = pending) in MongoDB
        - add job to BullMQ queue (stored in Redis)
   7. respond 202 Accepted immediately
                         |
                         v
                Redis (BullMQ queue)
                         |
                         v
Worker process
   1. take a job
   2. load Delivery + Endpoint from MongoDB
   3. POST to destination URL with timeout + signature + event ID header
   4. save a DeliveryAttempt (status code, error, time)
   5. success -> Delivery = success
      failure -> BullMQ retries with exponential backoff
      retries exhausted -> Delivery = failed_permanent
   6. emit Socket.IO event
                         |
                         v
React dashboard shows live status; user can replay failed deliveries
```

Comparison with Hookdeck:
- Source = your POST /events API
- Destination = Endpoint
- Connection = subscription (eventTypes)
- Hookdeck's "event" = your Delivery
- Retry rule = BullMQ attempts + backoff

---

## 6. Important design decisions (interview answers)

1. **Why 202, not 200?** Processing is asynchronous. The event is accepted, not yet delivered.
2. **Why MongoDB if Redis has the jobs?** Redis is temporary. MongoDB is the permanent source of truth and powers history and the dashboard.
3. **What if a worker crashes mid-job?** BullMQ notices the stalled job and makes it available again. So delivery is at-least-once.
4. **Why can receivers get duplicates?** The receiver may process an event but the reply is lost, so we retry. We send a stable event/delivery ID header so receivers can deduplicate.
5. **Two kinds of idempotency:** (a) ingestion: producer sends an `Idempotency-Key` so retries do not create duplicate events; (b) delivery: stable ID header for receivers.
6. **Dual-write problem:** saving to MongoDB then enqueuing to Redis are two steps; a crash in between leaves a pending delivery with no job. Fix: create the Delivery as `pending` first, then enqueue, and run a small sweeper that re-enqueues old pending deliveries.
7. **Dead letter:** BullMQ has no built-in dead-letter queue. A delivery marked `failed_permanent` in MongoDB acts as one, and manual replay creates a fresh job.
8. **Why a separate worker?** Isolation and independent scaling.

---

## 7. Hookdeck mapping exercises (today)

1. Create Source -> Destination (webhook.site) -> Connection.
2. Send a POST and inspect the event.
3. Make the destination fail and watch retries.
4. Replay a failed event.
5. Add a second destination and see one request become two deliveries.
6. Add a filter rule on the Connection (matches your eventType subscription).

For each step, write one line: "Hookdeck did X, in EventFlow this is component Y."
