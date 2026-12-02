# Mailyard

A self-hosted **Resend-compatible email API**: the core HTTP API your Resend SDK already speaks
for sending, domains, audiences and webhooks, backed by **Payload CMS 4 + MongoDB**, and delivered
through **your own SMTP relay** instead of direct-to-MX connections.

> Payload 4 is currently published as `4.0.0-beta.12`. The app pins that exact version; keep the
> pin when upgrading until a stable 4.x is released.

Point the Resend SDK at this host and your existing code keeps working:

```ts
import { Resend } from 'resend'

const resend = new Resend('re_...', { baseUrl: 'http://localhost:3000' })

await resend.emails.send({
  from: 'Acme <hello@acme.com>',
  to: 'customer@example.com',
  subject: 'Your receipt',
  html: '<p>Thanks for your order.</p>',
})
```

## What's inside

| Piece | Choice |
| --- | --- |
| Framework | Next.js 16 (App Router); the dashboard is Payload's native admin |
| CMS / data layer | Payload CMS 4.0 beta.12 (`@payloadcms/db-mongodb`), TypeScript 6 |
| Database | MongoDB 8 |
| Delivery | Nodemailer → any SMTP relay (your own Postfix, a corporate relay or any SMTP service) |
| UI | Public site: Material UI v9 dark theme. Admin: Payload's native UI, a custom dashboard and an **Operations** global for domain checks and broadcast sending |
| Runtime | Node 24.22+ (`fnm use` / see `.node-version`) |

## Documentation

Operator documentation lives in [`docs/`](docs/README.md):

- [Deployment](docs/deployment.md) — Docker Compose, the GHCR image, TLS, first boot, backups, upgrades and checks.
- [Configuration](docs/configuration.md) — every environment variable, roles, secret storage and rotation.
- [Operations](docs/operations.md) — domains, API keys, sending, scheduling, webhooks, retention and incidents.
- [Architecture](docs/architecture.md) — request flow, data model, scaling and failure semantics.
- [Development](docs/development.md) — local setup, typecheck/build, the 75-check smoke suite, CI and releases.

## Quickstart

```bash
# 1. MongoDB (Docker is easiest)
docker run -d --name mailyard-mongo -p 127.0.0.1:27017:27017 mongo:8.0

# 2. Environment
cp .env.example .env        # then set DATABASE_URI, PAYLOAD_SECRET, SMTP_*

# 3. Install
npm ci

# 4. Local SMTP sink (prints every message, writes .tmp/mail/*.eml)
npm run smtp:dev

# 5. App
npm run dev                 # http://localhost:3000
```

Sign in at `/admin/login` with the `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` you set in
`.env`. Change the example password before the first boot. If `SEED_API_KEY` is set, that exact
first key is created and never printed; otherwise create the first key in
`/admin/collections/api-keys`.

`npm run dev` needs Next 16 + Payload 4, which require **Node 24.22.3 or newer**. The repo pins it
with `.node-version`; `source scripts/env.sh` puts an fnm-managed copy on `PATH`.

## Production deployment

The app is one Node process plus MongoDB and your SMTP relay. `Dockerfile` and `docker-compose.yml` run it with a
non-root container, an authenticated MongoDB that is not published to the host, health checks,
restart policies and stdout logging.

Two Compose files ship with the repository:

- `docker-compose.yml` — a single host with a reverse proxy you run (Caddy, nginx), MongoDB and the app.
- `docker-compose.dokploy.yml` — a Dokploy stack: the published image plus its own MongoDB, no host
  ports, with Dokploy's Traefik handling TLS. Fill `.env.dokploy.example` into the service's
  environment and point a Dokploy domain at container port `3000`. Steps are in
  [Deployment](docs/deployment.md#option-c-dokploy). SMTP servers are added in the admin panel (**Configuration → Smtp servers**) — as many as you need, one default, and one per sending domain — so no restart or redeploy is needed ([Configuration](docs/configuration.md#smtp-servers)).

### One command

Prerequisites: Docker Engine/Desktop with Compose v2, and Node 24.22.3+ for the bootstrap command
(the app itself runs in Docker). Then:

```bash
npm run self-host
```

That script asks for the public URL and SMTP relay (including username/password and implicit TLS), generates `PAYLOAD_SECRET`, the MongoDB
password and a first admin password, writes `.env.production` with `0600` on Unix and an owner-only
Windows ACL, builds and starts the stack, then waits
for `/api/health`. The generated admin password is printed once — save it. It will not overwrite an
existing `.env.production`; pass `-- --force` to replace one deliberately.

### Manual configuration

If you prefer to manage the file yourself:

```bash
cp .env.production.example .env.production
openssl rand -hex 32   # PAYLOAD_SECRET
openssl rand -hex 24   # MONGO_PASSWORD (letters and digits only)
```

Set in `.env.production`:

| Variable | Why |
| --- | --- |
| `APP_URL` | Exact public origin, e.g. `https://mail.example.com`. Read at runtime, so the same image works for any domain. |
| `PAYLOAD_SECRET` | At least 32 random characters. The app refuses to boot with an empty or example value in production. |
| `MONGO_PASSWORD` | Used by compose for MongoDB auth and for the app's connection URI. |
| `SEED_ADMIN_EMAIL` / `SEED_ADMIN_PASSWORD` | First-boot admin. Required for a usable fresh install; change the example password before the first start. |
| `SMTP_HOST` / `SMTP_PORT` / `SMTP_SECURE` | Your relay endpoint. Implicit TLS is usually port 465 (`true`); STARTTLS is 587 (`false`). |
| `SMTP_USER` / `SMTP_PASS` | Relay credentials. Leave both blank only for an open relay; they can also be set later in the admin panel. |

### Start

```bash
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production ps
curl -fsS http://127.0.0.1:3000/api/health
```

`--env-file` is required: the compose file reads `MONGO_PASSWORD`, `MONGO_USER` and `APP_PORT` from it
and passes the same file to the app as its environment (`APP_URL`, `PAYLOAD_SECRET`, `SMTP_*`, …). On first boot the admin account is created only when `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD` are set and no admin exists yet; without them no admin is created and health reports `admin: missing`. If `SEED_API_KEY` is empty, create the first API key in the admin; if set, it is stored hashed and never printed.

```bash
docker compose --env-file .env.production logs app | grep '\[mailyard\]'
```

The service is healthy when `/api/health` returns 200. `degraded` means MongoDB and an admin account
are fine but no SMTP relay is configured yet; `unhealthy` (503) means MongoDB is unreachable or no
admin account exists. A fresh database contains only the seed admin when the seed variables were
set, the relay policy and the optional pinned API key: no sample domains, contacts or mail.

### 3. TLS

Compose publishes the app on `127.0.0.1:3000` only. Put a TLS terminator in front of it — Caddy on
the host is two lines:

```
mail.example.com {
  reverse_proxy 127.0.0.1:3000
}
```

With nginx, proxy to `http://127.0.0.1:3000` and keep `proxy_set_header Host $host;` so generated
links and Payload's CSRF origin stay correct. Set `APP_URL` to the `https://` origin; the app sends
HSTS and a restrictive CSP, and refuses to boot in production when `APP_URL` or `PAYLOAD_SECRET` is
missing.

### Backups and upgrades

```bash
# backup (data lives in the mongo-data volume)
docker compose --env-file .env.production exec -T mongo sh -c \
  'mongodump --archive --gzip --uri "mongodb://$MONGO_INITDB_ROOT_USERNAME:$MONGO_INITDB_ROOT_PASSWORD@127.0.0.1:27017/mailyard?authSource=admin"' \
  > "mailyard-$(date +%F).archive.gz"

# upgrade
docker compose --env-file .env.production build --pull
docker compose --env-file .env.production up -d
```

The container is stateless: rebuilds and restarts keep all data in the volume. Take a backup before
every upgrade, and restore with `mongorestore --archive --gzip --drop`.

### Operating notes

- **Health:** the image healthcheck and any load balancer should use `GET /api/health`. It pings
  MongoDB and reports whether a relay is configured; it needs no credentials.
- **Retention:** API logs, email events and webhook deliveries are pruned after
  `MAILYARD_RETENTION_DAYS` (default 30; `0` keeps them forever). Emails themselves are kept.
- **Scaling:** due emails and broadcasts are claimed with a conditional MongoDB update, so several
  app replicas can run the scheduler without sending the same message twice. Claims left by a
  crashed worker are released after `MAILYARD_CLAIM_TIMEOUT_MS`. The rate limiter is per process, so
  N replicas allow N× the configured per-key rate.
- **Logs:** everything goes to stdout/stderr (`docker compose logs -f app`), which Docker rotates;
  configure the daemon's log driver if you need longer retention.
- **MongoDB:** it is not exposed to the host. For high availability, point `DATABASE_URI` at a
  replica set instead of the bundled service.
- **Internal webhooks:** by default outbound webhook and attachment URLs must be public HTTPS.
  Set `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true` to allow localhost/LAN receivers in production.

### CI and the container package

The GitHub Actions workflow at `.github/workflows/ci.yml` is the release gate. On every push, pull
request and `v*` tag it:

1. installs from `package-lock.json` with `npm ci`;
2. runs `npm run typecheck` and `npm run build`;
3. starts MongoDB 8 and a local SMTP sink, waits for `/api/health`, and runs the 75-check
   `npm run smoke` suite;
4. builds the multi-stage image and publishes it to
   `ghcr.io/your-web-page/mailyard` on non-pull-request events. The `main` branch gets `latest`;
   `v1.2.3` tags get `1.2.3`, `1.2` and a commit tag. Pull requests build `linux/amd64` without
   pushing; releases build `linux/amd64` and `linux/arm64`.

The workflow uses `GITHUB_TOKEN` with `packages: write`; it needs no repository secrets. The
`Your-Web-Page` organization currently caps workflow tokens at read, which only an organization owner
can change (**Organization settings → Actions → General**); until then the image job builds, skips
the push with a warning and does not fail. Deploy a version tag rather than `latest` in production.
Full commands and troubleshooting are in [Deployment](docs/deployment.md#using-the-published-container).

### Hardening checklist

- Terminate TLS before exposing the app and keep `APP_URL` on the `https://` origin.
- Change the seeded admin password after the first login. Accounts are created by an admin in `/admin/collections/users`; there is no public signup.
- Use a unique `PAYLOAD_SECRET` per deployment (rotating it signs everyone out and invalidates
  attachment download links).
- Keep MongoDB unpublished and backed up; `SEED_API_KEY` is optional and never printed.
- Run one scheduler per database, or rely on the atomic claims and accept the duplicate-free
  multi-replica behaviour above.

## Why SMTP instead of domains

Resend asks you to publish DNS records so *it* can send for your domain. Mailyard does the opposite:
you bring a relay you already trust, and Mailyard authenticates nothing to recipient servers at all —
the relay does.

- **Workspace relay** — Admin → *Configuration → SMTP & sending*, or `SMTP_HOST` / `SMTP_PORT` / `SMTP_USER` /
  `SMTP_PASS` env vars (used as a fallback when the database has no relay).
- **Per-domain relay** — Admin → *Domains*, or `POST /domains` with an `smtp` object. Verification
  opens a real SMTP connection (`transporter.verify()`), so the domain becomes `verified` the moment
  the relay accepts the credentials.
- **`RESEND_RELAX_DOMAINS=true`** — skip the domain check entirely and let any `from` address fall
  back to the workspace relay. Convenient for local tests; off by default in `.env.example`.

DNS records still appear on domain objects (SPF/DMARC) for Resend API parity, but they are
informational: the relay signs with its own DKIM selector.

## Resend compatibility

Base URL: `http://localhost:3000`. Auth: `Authorization: Bearer re_…`.

| Method | Path | Notes |
| --- | --- | --- |
| POST | `/emails` | Send one email. `Idempotency-Key` supported. |
| GET | `/emails` | Cursor pagination: `limit`, `after`, `before`. |
| GET | `/emails/:id` | Returns the Resend email object. |
| PATCH | `/emails/:id` | Reschedule a scheduled email. |
| POST | `/emails/:id/cancel` | Cancel a scheduled email. |
| GET | `/emails/:id/attachments` | Attachment metadata. |
| POST | `/emails/batch` | Up to 100 messages. |
| POST/GET | `/domains` | `smtp` is a Mailyard extension. |
| GET/PATCH/DELETE | `/domains/:id` | |
| POST | `/domains/:id/verify` | Tests the SMTP relay. |
| POST/GET | `/api-keys` | Token returned once. |
| PATCH/DELETE | `/api-keys/:id` | |
| POST/GET | `/audiences` | |
| GET/DELETE | `/audiences/:id` | Deleting cascades contacts. |
| GET/POST | `/audiences/:id/contacts` | |
| GET/PATCH/DELETE | `/audiences/:id/contacts/:contactId` | |
| POST/GET | `/contacts` | `audience_id` required (falls back when only one audience exists). |
| GET/PATCH/DELETE | `/contacts/:idOrEmail` | |
| POST/GET | `/broadcasts` | |
| GET/PATCH/DELETE | `/broadcasts/:id` | Edits/deletes are draft-only. |
| POST | `/broadcasts/:id/send` | Sends now or with `{ scheduled_at }`. |
| POST | `/broadcasts/:id/cancel` | |
| POST/GET | `/webhooks` | Returns `signing_secret` on create. |
| GET/PATCH/DELETE | `/webhooks/:id` | |
| GET | `/webhooks/:id/events` | Delivery log. |

This is the supported surface. Newer Resend resources (`/segments`, `/topics`, `/templates`,
`/suppressions`, `/events`, `/logs`) are not implemented yet; the SDK's core `emails`,
`domains`, `audiences`, `contacts`, `broadcasts`, `apiKeys` and `webhooks` calls are.

Every response includes `ratelimit-limit`, `ratelimit-remaining` and `ratelimit-reset`; errors use
`{ statusCode, name, message }` with names such as `missing_api_key`, `validation_error`,
`restricted_api_key`, `not_found`, `rate_limit_exceeded` and `application_error`.

Webhook deliveries carry Svix-compatible `svix-id`, `svix-timestamp` and `svix-signature` headers.
The signature is `base64(HMAC-SHA256(base64(secret without whsec_), "${id}.${timestamp}.${body}"))`.

## The admin panel

`/admin` is both the CMS and the product console:

| Route | What it is |
| --- | --- |
| `/admin` | Operations dashboard: 14-day volume, relay health, recent messages, quick actions and an API snippet. |
| `/admin/send` | Compose a transactional email through the same persist-then-relay path as `POST /emails`, with optional scheduling. |
| `/admin/api-keys/new` | Create an API key and reveal its token once; the database stores only a hash and preview. |
| `/admin/webhooks/new` | Register a webhook and reveal its signing secret once. |
| `/admin/globals/operations` | The single home for operational actions: verify domains, send drafts, and open the developer create screens. It is a real Payload global, not UI injected into collection edit views. |
| `/admin/collections/*` | Emails, domains, API keys, audiences, contacts, broadcasts, webhooks, deliveries, API logs and users, using Payload's native list/edit views. |
| `/admin/globals/settings` | Workspace relay and sending policy. |

The old `/dashboard` URLs and `/login` map to their matching admin collection, so bookmarks keep
their destination. Branding comes from `src/components/admin/Logo.tsx` and
`src/components/admin/Icon.tsx`.

## Payload version

This build pins **Payload `4.0.0-beta.12`**, the current Payload 4 beta, with TypeScript `6.0.3`,
React `19.3.1` and Next `16.4.6`. There is no stable 4.x release yet, so the exact beta version is
pinned in `package.json`; test and review each Payload 4 upgrade before deploying it. The custom
admin screens use Payload 4's supported component/import-map APIs, and operational actions live in
the `Operations` global rather than in collection edit sidebars.

## Architecture

```
src/
  app/
    (app)/                  marketing and docs (custom UI)
    (payload)/              Payload admin + REST/GraphQL routes
    emails|domains|...      Resend-compatible route handlers
  collections/              Payload collections (emails, domains, contacts, …)
  globals/Operations.ts     operational console (verify domains, send drafts)
  globals/Settings.ts       workspace SMTP relay + policy
  lib/
    compose.ts              validate → domain check → persist → deliver
    deliver.ts              nodemailer handoff, status + event recording
    webhooks.ts             signed fan-out with delivery log
    scheduler.ts            in-process worker for scheduled emails/broadcasts
    api/                    auth, rate limit, errors, response wrapper
```

**Send path:** `POST /emails` → validate (Resend-shaped 422s) → domain authorization → persist a
Payload document with a UUID (`resendId`) → nodemailer hands it to the relay → status `sent`
(or `bounced` if the relay rejects a recipient) → `email.sent` / `email.bounced` webhooks. The API
returns Resend's `last_event` values un-prefixed (`sent`, `scheduled`, `failed`, …); a relay failure
is reported as `500 application_error` carrying the SMTP error.

**Security defaults:** there is no public signup. The first account comes from the seed env vars and
every later account is created by an admin. `PAYLOAD_SECRET` is mandatory in production; webhook
endpoints must be HTTPS, with loopback HTTP allowed in development only. Admins manage the workspace,
relay, domains, API keys, webhooks and all messages. Members can sign in to their own account only;
they cannot read operational collections, use the relay, mint API keys or open the admin send screen.

**Scheduling:** `scheduled_at` accepts ISO 8601 or `in 5 minutes`. The worker started by
`src/instrumentation.ts` polls every `MAILYARD_SCHEDULER_INTERVAL_MS` (default 15s) and delivers due
messages. No external cron.

**Admin:** `/admin` is the full Payload admin for every collection, including secrets you cannot read
back (API token hashes, SMTP passwords, webhook signing secrets are `access.read: false`).

## Scripts

```bash
npm run dev            # Next dev server
npm run build          # production build (Payload + Next)
npm run start          # run the build
npm run typecheck      # tsc --noEmit
npm run check          # typecheck + production build
npm run smtp:dev       # local SMTP capture server on 127.0.0.1:1025
npm run smoke          # end-to-end API test against BASE_URL (see below)
npm run generate:types # regenerate payload-types.ts
npm run docker:build   # build mailyard:local
npm run docker:up      # compose up with .env.production
```

`npm run smoke` needs the server running and an API key:

```bash
BASE_URL=http://localhost:3000 \
SEED_API_KEY=re_local_smoke_key_0123456789abcdef \
SEED_ADMIN_EMAIL=ci@example.com \
SEED_ADMIN_PASSWORD=ci-password-not-for-production \
npm run smoke
```

When the app runs in production mode, start it with `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true` so the
suite's loopback webhook receiver and remote-attachment fixture are permitted. Leave that flag off
for real deployments; CI enables it only for the smoke job.

The admin variables enable the admin-boundary checks; without them the suite still runs but reports
fewer assertions. It exercises sends, batch, retrieval, error shapes, domains, keys, audiences, contacts, broadcasts,
webhooks (including signature verification against a local receiver), attachments (base64, remote
path, signed download), rate limiting and the scheduler.

## Limitations (honest list)

- Inbound email / Resend's receiving API is not implemented, and neither are templates, segments,
  topics, contact imports or the metrics endpoints.
- `email.delivered` is emitted only when a relay reports final delivery; with plain SMTP the terminal
  signal is the relay's `250` response, recorded as `email.sent`.
- Open/click tracking is not generated locally (no tracking pixel or link rewriting).
- Attachments are capped at 8 MB total (Resend allows 40 MB): base64 content lives in the email's
  MongoDB document, and BSON documents cannot exceed 16 MB.
- The rate limiter is per-process memory: each replica has its own budget, so N replicas allow N×
  the configured per-key rate.
- Scheduled work runs inside the web process. Due rows are claimed atomically, so multiple replicas
  do not double-send; a claim left by a crashed process is released after
  `MAILYARD_CLAIM_TIMEOUT_MS` (default 10 minutes).
- Webhook fan-out is in-process and best-effort: each endpoint is retried (Settings → retries) but a
  process crash between the SMTP handoff and the HTTP call loses that event.
- `email.opened`, `email.clicked`, `email.complained` and `email.received` are accepted for API
  compatibility but never generated here (no tracking pixel, no inbound mail).
