# Configuration

Mailyard reads environment variables at process start. The app validates the critical ones before
accepting traffic in production (`src/lib/env.ts`); a missing database, a missing or weak
`PAYLOAD_SECRET`, or a missing `APP_URL` stops the process instead of serving broken pages.

Use `.env.production.example` as the deploy template and keep the real file out of version control.
For local work, `.env.example` points at the development database and SMTP sink.

## Application variables

| Variable | Required | Default | Purpose |
| --- | --- | --- | --- |
| `DATABASE_URI` | Yes in production | `mongodb://127.0.0.1:27020/mailyard` in development | MongoDB connection string. Compose builds it from the Mongo credentials. |
| `PAYLOAD_SECRET` | Yes, 32+ chars | none | Signs sessions and attachment-download tokens. A guessed value allows session forgery. |
| `APP_URL` | Yes in production | `http://localhost:3000` | Exact public origin used in links, metadata and API messages. Read at runtime. |
| `APP_NAME` | No | `Mailyard` | Workspace name shown in the admin UI. The legacy `NEXT_PUBLIC_APP_NAME` is a build-time fallback. |
| `NEXT_PUBLIC_APP_URL` | No | none | Legacy build-time fallback for `APP_URL`. Prefer `APP_URL` for containers. |
| `NODE_ENV` | No | `development` | Set to `production` in the image and on servers. Production validation is stricter. |
| `PORT`, `HOSTNAME` | No | `3000`, `0.0.0.0` | Next.js listener. The image sets both; Compose maps only loopback. |

`APP_URL` must include the scheme and host, with no trailing slash and no path. If it does not match
the origin in the browser, admin CSRF checks fail with `403` and generated links point at the wrong
host. Behind a proxy, forward the original `Host` header.

## First-boot seed

These are used only when the target collection is empty. They are safe to leave in the file for
restart idempotence, but treat the password as a secret because it is the initial credential.

| Variable | Required | Purpose |
| --- | --- | --- |
| `SEED_ADMIN_EMAIL` | Yes for a usable fresh install | Email for the first admin. It is used only when no admin account exists; if that email belongs to a member, the seed promotes it to admin. Without it, no admin is created and there is no way to sign in. |
| `SEED_ADMIN_PASSWORD` | Yes for a usable fresh install | Initial admin password. Min length is enforced by Payload. Change it after login. |
| `SEED_ADMIN_NAME` | No | Display name for the first admin. |
| `SEED_API_KEY` | No | If set, creates this exact token as the first full-access API key, stored as a SHA-256 hash. If empty, no key is created automatically; create one in the admin. The token is never printed. |

The seed deliberately creates **no** domains, contacts, audiences, emails, broadcasts or webhooks.
A fresh install is empty apart from the admin, relay defaults and the optional pinned key.

## SMTP servers

The relays themselves live in the admin panel, not in the environment. **Configuration → Smtp
servers** holds as many servers as you need; each one has a name, host, port, TLS mode, credentials,
and an optional fallback from address. Adding, editing or disabling a server takes effect on the
next send — no restart, no redeploy.

- **Tested on save.** Saving a server opens an SMTP session against it and stores `verified`,
  `failed` and the error on the record. A server whose host or port changes goes back to
  `unverified` until the next check, which happens on the next save.
- **One default.** Exactly one server can be the default (ticking *default* clears the others).
  The default carries mail from domains with no server of their own, and all admin mail (invites,
  password resets). With no server flagged, the oldest enabled server is used.
- **Per domain.** **Sending → Domains → SMTP server** picks the server that domain sends through;
  empty means “use the default”. `PATCH /domains/{id}` accepts the same choice as `smtp_server`
  (a server id, or `null` to fall back) and re-checks the domain against it.
- **Visible.** Every message records the relay it used (the `relayHost` column and the linked
  server), and each server counts the messages it delivered.
- **Passwords** are never returned by the API or pre-filled in the form. Leaving the field empty
  keeps the saved password; typing a new one replaces it.

`SMTP_*` only seeds a relay on first boot and remains the last-resort fallback when no server is
configured: the **Configuration → SMTP & sending** global, then the environment. The per-domain
`smtp` object on a domain and the Settings relay are kept for installations that used them and are
labelled *deprecated* in the admin panel.

| Variable | Default | Purpose |
| --- | --- | --- |
| `SMTP_HOST` | none | Relay hostname. Missing means the app starts `degraded` and sending fails with a configuration error. |
| `SMTP_PORT` | `587` | Submission port. Use `465` with implicit TLS, or `587`/`25` with STARTTLS. |
| `SMTP_SECURE` | `false` | `true` for implicit TLS (usually 465). `false` lets Nodemailer upgrade with STARTTLS when offered. |
| `SMTP_USER`, `SMTP_PASS` | none | Relay credentials. Leave both empty only for an intentionally open internal relay. |
| `SMTP_FROM_EMAIL` | none | Default From address for admin/Payload mail and the sender fallback. |
| `SMTP_FROM_NAME` | none | Default From display name. |
| `SMTP_TLS_REJECT_UNAUTHORIZED` | `true` | Set `false` only for a self-signed internal relay. Disabling certificate checks exposes credentials to interception. |
| `RESEND_RELAX_DOMAINS` | `false` | Development escape hatch: accept any From domain when a matching verified domain does not exist. Do not enable in production unless you accept the spoofing risk. |

Mailyard does not connect directly to recipient MX servers. The relay authenticates and applies its
own SPF/DKIM/DMARC. Domain records shown in the UI (SPF, DMARC) are informational for Resend API
parity; they do not configure the relay.

## Sending and runtime policy

| Variable | Default | Purpose |
| --- | --- | --- |
| `RATE_LIMIT_PER_SECOND` | `10` | Initial per-key request budget. Stored in Settings on first boot; edit Settings to change it later. |
| `MAILYARD_MAX_BODY_BYTES` | `12582912` (12 MiB) | Maximum JSON request body. Keep it above the 8 MB attachment allowance and below your proxy limit. |
| `MAILYARD_SCHEDULER_INTERVAL_MS` | `15000` | How often the in-process worker looks for due scheduled mail and broadcasts. Minimum 1000. |
| `MAILYARD_CLAIM_TIMEOUT_MS` | `600000` | A dead worker's claim is released after this. Minimum 60000. |
| `MAILYARD_RETENTION_DAYS` | `30` | Prunes API logs, email events and webhook deliveries. `0` keeps them forever. Emails are not pruned. |
| `MAILYARD_DISABLE_SCHEDULER` | `false` | Set `true` on web replicas when a separate worker owns scheduling. No scheduled work runs in that process. |
| `MAILYARD_ALLOW_PRIVATE_OUTBOUND` | `false` | Allows webhook and remote-attachment URLs to resolve to localhost/private addresses in production. Needed for internal receivers, but expands SSRF risk. |

`RATE_LIMIT_PER_SECOND` is per process: two replicas allow twice the configured rate for the same
key. Put a shared limit at the reverse proxy if you need a hard global budget.

## Compose and bootstrap variables

These are read by `docker-compose.yml` or `scripts/self-host.mjs`, not by the app:

| Variable | Default | Purpose |
| --- | --- | --- |
| `MONGO_USER` | `mailyard` | MongoDB root username used by the bundled service and `DATABASE_URI`. |
| `MONGO_PASSWORD` | required by Compose | MongoDB password. Compose refuses to start without it. |
| `MONGO_CACHE_GB` | `1` | WiredTiger cache size for the bundled MongoDB. |
| `APP_PORT` | `3000` | Host loopback port published for the app. |
| `APP_ENV_FILE` | `.env.production` | Environment file mounted into the app container. |
| `MAILYARD_IMAGE` | `mailyard:local` | Image name/tag to build or pull. Set a GHCR reference to deploy the published package. |
| `SELF_HOST_ENV_FILE` | `.env.production` | Output path for `npm run self-host`. |
| `SELF_HOST_NO_UP` | unset | Set to `1` to generate the file without starting Docker. |

## Roles and access

There is no public signup. The first account is seeded; later accounts are created by an admin in
`/admin/collections/users`.

| Role | Can do |
| --- | --- |
| `admin` | Everything: settings, relay credentials, domains, sending, API keys, webhooks, users, all emails and logs. |
| `member` | Sign in and manage their own account (name/password). Members cannot read operational collections, use the admin send screen, create API keys or change settings. |

The admin REST API under `/api` is protected by API keys, not browser sessions. A member's login
does not grant API access. API keys have `full_access` or `sending_access`; a `sending_access` key
can be restricted to one domain and is rejected for management resources.

## Secret storage and rotation

| Secret | Where it lives | Rotating it |
| --- | --- | --- |
| `PAYLOAD_SECRET` | `.env.production` / secret manager | Generates new sessions and download signatures. All users are signed out and previously issued attachment links stop working. Restart the app. Keep the old value if you need to validate old links during a transition. |
| `MONGO_PASSWORD` | `.env.production`, MongoDB auth | Change the Mongo user password and `DATABASE_URI` together, then restart. Back up first. |
| `SEED_ADMIN_PASSWORD` | `.env.production` | Only creates or promotes an admin when no admin account exists (including a collection with only members); the seed password is applied to the promoted account. Change the live admin password in the admin UI; keeping the old seed value is not a login bypass. |
| `SEED_API_KEY` | `.env.production` | Only creates a key while the `api-keys` collection is empty. To rotate a live key, delete it in the admin and create a new one. |
| SMTP password | Settings global / domain override | Update **Configuration → SMTP & sending** or the domain relay, then re-verify the domain. |
| Webhook signing secret | Webhook record | Delete/recreate the endpoint or use the displayed one-time secret; update the receiver. |

Never commit `.env`, `.env.production`, `.env.local`, API keys, relay passwords or webhook secrets.
The repository ignores those files; the container image excludes them. If a secret was committed,
treat it as disclosed, rotate it, and rewrite history if the repository is shared.

## Configuration precedence

For sending configuration, the effective relay is resolved in this order:

1. the domain's SMTP override, when enabled;
2. the workspace Settings global;
3. the `SMTP_*` environment fallback.

The UI's Settings global is seeded from `SMTP_*` only when it does not exist. Other policy values
(`rateLimitPerSecond`, `webhookRetries`) are stored in Settings after the first boot. This is why a
change to `.env.production` is not always reflected in a running deployment: check the admin first,
then restart after changing the environment.
