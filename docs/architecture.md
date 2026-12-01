# Architecture

Mailyard is one Next.js application process, one MongoDB database and one SMTP relay. The public
site, Payload admin and Resend-compatible HTTP API are served by the same process. There is no queue
broker, no worker service and no separate database for jobs. This keeps a self-hosted install small;
the trade-offs are listed at the end.

```
              Browser / SDK / webhook receiver
                          │
                          ▼
        ┌─────────────────────────────────────┐
        │ Next.js (Node 24, App Router)       │
        │  ├─ public site + /docs             │
        │  ├─ Payload admin (/admin)          │
        │  ├─ Payload REST/GraphQL            │
        │  ├─ Resend-compatible routes        │
        │  └─ instrumentation: scheduler      │
        └───────────────┬─────────────────────┘
                        │
          ┌─────────────┴──────────────┐
          ▼                            ▼
     MongoDB 8                    SMTP relay
     (all state)             (authenticated submission)
```

## Technology choices

| Layer | Choice | Why |
| --- | --- | --- |
| HTTP/app | Next.js 16 App Router on Node 24 | One deployable for marketing, API and admin. |
| Admin/data | Payload CMS 4 beta 12 + `@payloadcms/db-mongodb` | First-class admin UI, access control and collection APIs. |
| Database | MongoDB 8 | Document storage for emails with HTML and attachment bytes; simple single-node self-hosting. |
| Delivery | Nodemailer → SMTP | Bring your own relay and reputation; no direct-to-MX logic, no DNS record provisioning. |
| Public UI | Material UI v9 dark theme | Consistent landing/docs pages. |
| CI | GitHub Actions | Typecheck, production build, API smoke suite, multi-arch image, GHCR. |

Payload 4 is pinned to a beta. The API surface Mailyard uses is stable in this build, but a beta
upgrade may change internal admin APIs. Treat upgrades as application releases, not patch updates.

## Request flow: sending an email

1. **Authenticate.** `Authorization: Bearer re_…` is hashed and looked up in `api-keys`. Missing or
   unknown keys produce Resend-shaped `401`/`403` errors. Browser sessions are not accepted on the
   `/api` routes; the admin UI uses Payload's separate session.
2. **Rate limit.** A per-process, per-key token bucket checks `Settings.rateLimitPerSecond`
   (environment fallback). Every API response carries `ratelimit-limit`, `ratelimit-remaining` and
   `ratelimit-reset`.
3. **Parse and validate.** The body is capped by `MAILYARD_MAX_BODY_BYTES`. Required fields, recipient
   shapes, tag shapes and attachment limits are checked before anything is persisted. Errors use
   `{ statusCode, name, message }` with Resend-compatible names such as `validation_error`.
4. **Resolve the sender/relay.** The `from` domain must exist and be verified unless
   `RESEND_RELAX_DOMAINS=true`. The effective relay is the domain override, then workspace Settings,
   then the `SMTP_*` environment fallback.
5. **Persist first.** A Payload `emails` document is created with a Resend-style UUID (`resendId`),
   status `queued`, the request snapshot and (for base64) attachment bytes. The persist-first design
   means a relay failure still leaves an auditable record.
6. **Deliver.** Nodemailer submits the message to the relay. Status moves through `sending` to
   `sent`, `bounced` or `failed`; the relay host, message id and error are recorded.
7. **Emit events.** `email.sent`/`email.bounced`/`email.failed` are written to `email-events` and
   fanned out to matching webhook endpoints. Delivery attempts are recorded in
   `webhook-deliveries`. Webhook signing uses the Svix-compatible HMAC described in
   [Operations](operations.md#webhooks).

`GET /emails`, `GET /emails/:id`, attachments and the batch route read the same model. The API returns
Resend's `last_event` values without a prefix (`sent`, `scheduled`, `failed`, …). A relay rejection
is `500 application_error` carrying the SMTP error, not a validation error.

## Request flow: scheduled work

`src/instrumentation.ts` runs once per Node runtime. In production it calls `assertEnv()` before the
server accepts traffic, then starts the scheduler unless `MAILYARD_DISABLE_SCHEDULER=true`. During
`next build` it is skipped.

Every `MAILYARD_SCHEDULER_INTERVAL_MS` the scheduler:

1. claims due `emails` and `broadcasts` rows with a conditional MongoDB update (`status: scheduled` →
   `sending` and a claim timestamp);
2. sends each claimed row through the same compose/deliver path;
3. writes the terminal status and emits events;
4. releases claims older than `MAILYARD_CLAIM_TIMEOUT_MS` so a crashed process does not strand work;
5. prunes API logs, events and webhook deliveries older than `MAILYARD_RETENTION_DAYS` on its slower
   maintenance cadence (`0` disables pruning).

A claim is not a distributed lock with leases. Two replicas can both run the loop safely because
only one conditional update wins per row, but a process that crashes after the SMTP handoff and
before the status write can leave a row in `sending`; the timeout allows a later attempt. That is a
best-effort model, not exactly-once delivery. Relays are at-least-once at the SMTP boundary.

## Data model

All collections are Payload collections except the two globals. Access is enforced in
`src/collections/*` and `src/lib/access.ts`.

| Collection | Contents | Notes |
| --- | --- | --- |
| `users` | Admin/member accounts | Payload auth; JWT sessions; role field is admin-only. |
| `emails` | Message snapshot, status, events pointers, attachment bytes | Attachment `content` is write-only from the API's perspective. |
| `email-events` | `email.sent`, `email.bounced`, … | Pruned by retention. |
| `domains` | Domain, relay override, status, informational DNS records | Verification tests the relay connection. |
| `api-keys` | Token hash, preview, permission, optional domain | Raw token returned once; never stored. |
| `api-logs` | Request log for API calls | Pruned by retention; admin-only. |
| `audiences` | Contact groups | Deleting cascades contacts. |
| `contacts` | Email, name, audience relationship | Used by broadcasts. |
| `broadcasts` | Draft/scheduled/sent campaigns | Recipients resolved at send time. |
| `webhooks` | Endpoint, events, signing secret | Secret is not readable after creation. |
| `webhook-deliveries` | Attempts, response status, errors | Pruned by retention. |
| `settings` (global) | Workspace relay, domain policy, rate limit, webhook retries | Admin-only; read hides password. |

## Authentication and authorization boundaries

There are three distinct identities:

1. **Browser user** — Payload admin session cookie (HttpOnly, SameSite=Lax, Secure in production).
   Admin users reach every operational screen; members reach only their own account. Payload CSRF and
   origin checks apply.
2. **API key** — Bearer token on `/emails`, `/domains`, `/audiences`, `/contacts`, `/broadcasts`,
   `/webhooks`, `/api-keys`. Keys are stored as SHA-256 hashes and are not interchangeable with a
   browser session. `full_access` manages; `sending_access` sends and (when configured) is limited to
   one domain.
3. **Health/monitor** — no authentication for `GET /api/health`; it exposes only coarse status and
   never a connection string.

The public marketing/docs pages are unauthenticated but read-only. `/admin` routes are Payload's
own login-protected routes; custom admin components re-check the user because custom views are public
by default in Payload.

## Security controls

- Production startup fails on a missing database, missing/weak `PAYLOAD_SECRET`, or missing/invalid
  `APP_URL`. A placeholder secret is rejected.
- `PAYLOAD_SECRET` signs sessions and attachment download tokens. Rotating it revokes every session.
- Webhook and remote-attachment URLs must be public HTTPS by default. Private/loopback addresses need
  `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true`; this is an explicit SSRF trade-off for internal receivers.
- Secrets have collection field-level read access disabled: token hashes, SMTP passwords, webhook
  signing secrets and attachment bytes never appear in normal API responses.
- The image runs as a non-root user. Compose uses `no-new-privileges`, publishes the app only on
  loopback, and keeps MongoDB off the host network.
- API keys, relay passwords, webhook secrets and admin passwords are never written to application
  logs by Mailyard code.

Threat model: a single-tenant instance on infrastructure you control. It is not a multi-tenant SaaS,
does not defend against a compromised host or MongoDB, and does not provide inbound mail, suppression
lists, dedicated IPs, or reputation management. See the README's honest limitations list.

## Scaling and failure modes

| Concern | Current behaviour | Recommendation |
| --- | --- | --- |
| Web/API throughput | Stateless Next process behind a proxy | Add replicas behind a load balancer; use a shared MongoDB. |
| Rate limit | In-memory token bucket per process | Put a shared limiter at the proxy for a global cap. |
| Scheduled work | Atomic claims; every replica may run it | Leave one scheduler enabled, or set `MAILYARD_DISABLE_SCHEDULER` on web replicas. |
| Relay outage | Messages persist as `failed`; webhook events fire | Retry from the caller or the admin; inspect the SMTP error. |
| MongoDB outage | `/api/health` 503; requests fail | Use a replica set for production HA; restore from backup. |
| Webhook receiver outage | Bounded in-process retries; delivery log records failures | Make receivers idempotent; reconcile from the event log. |
| Process crash mid-send | Row may remain `sending` until claim timeout | Reconcile with relay logs; do not blindly resend. |

MongoDB stores attachment bytes in the email document. That keeps the deployment to one datastore,
but limits a single message to roughly the BSON 16 MB ceiling; Mailyard caps attachments at 8 MB and
the request body at 12 MiB. For very large files, send a link instead.

## Repository map

```
src/
  app/
    (app)/                 public landing, docs, shared layout
    (payload)/             Payload admin, REST and GraphQL
    api/health/            unauthenticated readiness
    emails|domains|...     Resend-compatible route handlers
  collections/             Payload schemas and access control
  globals/Settings.ts      relay, policy, webhook retries
  globals/Operations.ts    admin operations screen
  lib/
    compose.ts             validate → domain check → persist → deliver
    deliver.ts             Nodemailer handoff, status/event recording
    smtp.ts                relay resolution and settings
    scheduler.ts           in-process due-work worker
    webhooks.ts            signed fan-out and delivery log
    api/                   auth, rate limit, error/response wrappers
scripts/
  smoke.mjs                75-check API/integration suite
  self-host.mjs            interactive Compose bootstrap
  dev-smtp.js              local SMTP capture sink
docs/                      this documentation set
```

## Deliberate non-goals

Inbound mail, templates, segments, topics, suppressions, contact imports, metrics endpoints, open and
click tracking, and dedicated IP management are not implemented. The API accepts only the resources
listed in the README. Adding a resource means adding a Payload collection, an API route, access rules,
and smoke coverage; it is not a drop-in proxy for the full Resend platform.
