# EventFlow dashboard API map

Dashboard reads use JWT Bearer authentication. Workspace-scoped routes use only the workspace ID in the authenticated token.

## Authentication

| Route | Auth | Frontend use |
| --- | --- | --- |
| `POST /api/auth/login` | Public | Login form |
| `POST /api/auth/register` | Public | First account setup |

## Existing product routes

| Route | Auth | Frontend use |
| --- | --- | --- |
| `POST /api/endpoints`, `GET /api/endpoints`, `GET/PUT/DELETE /api/endpoints/:id` | JWT | Endpoints stage |
| `POST /api/keys` | JWT | API Keys stage |
| `POST /api/v1/events` | API key | Producer integration, shown in Event Flow details |
| `POST /api/deliveries/:deliveryId/replay` | JWT | Deliveries stage |

## Dashboard routes

| Route | Data |
| --- | --- |
| `GET /api/dashboard/overview` | Workspace-scoped metrics, seven-day series, recent events/deliveries and endpoint health. Secrets are omitted. |
| `GET /api/dashboard/event-flow` | Safe API key names/prefixes, persistence counts, queue name and processing count. Queue-wide counts are withheld because jobs do not carry workspace metadata. Worker health is reported as `not_instrumented`. |
| `GET /api/dashboard/events` | Workspace-scoped event list with server-side pagination, search, type and date filters. |
| `GET /api/dashboard/events/types` | Event types present in the authenticated workspace. |
| `GET /api/dashboard/events/:eventId` | Event payload and associated deliveries, including safe endpoint name and URL fields. |

## Later-stage gaps

The backend does not yet provide delivery explorer/detail reads, API-key listing/revocation or a dedicated analytics endpoint. Those routes should be added with workspace scoping and pagination in their corresponding stages.
