# Operations

This is the day-two guide: onboarding, domains, API keys, sending, scheduling, webhooks, data
retention and incident response. Deployment and TLS are covered in [Deployment](deployment.md).

## First-run checklist

- [ ] Sign in at `/admin/login` with the seeded admin and change the password.
- [ ] Add your SMTP servers under **Configuration → Smtp servers**, tick *default* on the one that should
      carry general mail, and check each shows *verified*.
- [ ] Create the first sending domain, pick its server, and verify it against that relay.
- [ ] Create an API key and store the token in the calling service's secret store. It cannot be read again.
- [ ] Send one transactional message and inspect its event/status in **Sending → Emails**.
- [ ] Create a webhook and exercise the receiver's signature verification if you depend on events.
- [ ] Configure a backup schedule and test a restore.
- [ ] Point monitoring at `/api/health` and the container health check.

## The workspace is intentionally empty

A fresh Mailyard database contains the first admin, Settings and optionally one pinned API key. It
does **not** seed a demo domain, contacts, audiences, broadcasts, emails or webhooks. This is
deliberate: nothing can accidentally send from a fake domain, and the dashboard counts start at zero.

If you are upgrading an installation that was created by an older seed, it may still contain a
domain matching `SMTP_FROM_EMAIL`. Remove it in **Sending → Domains** after checking that no live
traffic depends on it. The current seed no longer creates one.

To wipe a disposable development database (not a production database):

```bash
docker compose --env-file .env.production exec -T mongo sh -c \
  'mongosh --username "$MONGO_INITDB_ROOT_USERNAME" \
           --password "$MONGO_INITDB_ROOT_PASSWORD" \
           --authenticationDatabase admin mailyard --eval "db.dropDatabase()"'
```

Then restart the app to re-seed the admin/settings. For production, never drop the database to
"clean" it; use the admin UI or targeted deletions, and take a backup first.

## Roles

| Role | Access |
| --- | --- |
| Admin | Full workspace: sending, domains, API keys, audiences, broadcasts, webhooks, settings, users, logs, all emails. |
| Member | Own account only. No operational collections, no send screen, no API keys, no settings. |

There is no public signup. Add people in **Users** as an admin and give them the `member` role unless
they need to operate the relay. A member who needs API access should receive a scoped API key from an
admin instead of being promoted.

To disable someone immediately, delete their user. To invalidate every browser session at once,
rotate `PAYLOAD_SECRET` and restart (this also invalidates old attachment links). Deleting an API key
stops the calling service on its next request.

## Domains and the relay

Mailyard is SMTP-native. "Verify" opens a real SMTP connection to the relay with
`transporter.verify()`. It does not wait for DNS propagation and it does not publish records for you.

1. **Sending → Domains → Create**. Enter the domain (`example.com`).
2. Pick the SMTP server the domain sends through, or leave it on the default.
3. Click **Verify**. A `verified` domain means the relay accepted the connection/credentials.
4. Configure SPF, DKIM and DMARC at your DNS provider for the relay you use. The records shown in the
   domain object are informational Resend-compatibility data, not a DNS manager.
5. Test with a real recipient before switching production traffic.

Sending from a domain that is not in Domains and verified returns a domain error unless
`RESEND_RELAX_DOMAINS=true` (development only). A `sending_access` API key restricted to a domain can
only send from that domain.

### Changing the relay

Use **Configuration → Smtp servers** for the relays and the domain's **SMTP server** field to choose one. After
changing credentials, re-verify each domain and send a test. The old env values remain as fallback
but do not overwrite the stored Settings.

## API keys

Create keys in **Developer → API keys** (or `POST /api-keys` with an existing full-access key). The raw
token (`re_…`) is returned exactly once; the database stores only a hash and a short preview.

- **Full access** manages messages, domains, audiences, contacts, broadcasts, webhooks and keys.
- **Sending access** can send mail, optionally restricted to one domain, and cannot manage resources.

Use one key per calling service, name it after the service, and delete it when the service is
retired. Never put a key in front-end JavaScript, a mobile app or a public repository. The API
expects `Authorization: Bearer re_…`; it does not accept browser cookies.

Keys are rate-limited per key and per process. The limit is returned in every response as
`ratelimit-limit`, `ratelimit-remaining` and `ratelimit-reset`. A `429` includes
`rate_limit_exceeded`; retry after the reset, not in a tight loop.

## Sending mail

### API

```bash
curl -fsS https://mail.example.com/emails \
  -H "Authorization: Bearer $MAILYARD_API_KEY" \
  -H 'Content-Type: application/json' \
  -H 'Idempotency-Key: receipt-2026-06-01-001' \
  -d '{
    "from": "Acme <hello@example.com>",
    "to": ["customer@example.net"],
    "subject": "Your receipt",
    "html": "<p>Thanks for your order.</p>",
    "text": "Thanks for your order."
  }'
```

The response contains a Resend-shaped email object with `id`, `last_event` and `message_id`.
`Idempotency-Key` prevents a retried POST from creating a second message. Batch up to 100 with
`POST /emails/batch`. Scheduled sends accept ISO 8601 or a relative phrase such as `in 5 minutes`;
inspect and cancel them with `GET /emails/:id` and `POST /emails/:id/cancel`.

Remote attachments are fetched over HTTPS by the server (or from a base64 payload). Outbound URLs must
be public HTTPS by default; `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true` permits private receivers but
widens SSRF exposure. Attachment bytes are stored in MongoDB, capped at 8 MB total; the request body
cap is `MAILYARD_MAX_BODY_BYTES` (default 12 MiB).

### Admin send screen

`/admin/send` uses the same persist-then-relay path and supports scheduling. It is admin-only. The
message is recorded even when the relay rejects it, so the error and status are visible in the email
record.

### Statuses and events

`queued` and `sending` are transient; terminal outcomes are `sent`, `bounced`, `failed`, `canceled`
and (for scheduled mail) `scheduled`. `delivered` is only emitted if the relay reports final delivery.
With plain SMTP, the terminal success signal is the relay's `250`, recorded as `email.sent`.
`email.opened` and `email.clicked` are not generated because Mailyard does not inject a tracking pixel
or rewrite links. `email.received` is not available because inbound mail is not implemented.

## Scheduling and broadcasts

The app starts one in-process scheduler per Node process. Every
`MAILYARD_SCHEDULER_INTERVAL_MS` it claims due scheduled emails and broadcasts with a conditional
MongoDB update, hands them to the relay, and records the result. A claim abandoned by a crashed
process is released after `MAILYARD_CLAIM_TIMEOUT_MS`.

- Multiple replicas may run the scheduler: atomic claims prevent the same row being sent twice.
- Set `MAILYARD_DISABLE_SCHEDULER=true` on web replicas if you move scheduling to a dedicated process;
  otherwise scheduled mail waits forever if every process disables it.
- Scheduled work is best effort around process crashes. A crash between the SMTP handoff and the
  status write can leave a message in `sending`; inspect and reconcile it before resending.

Broadcasts are drafts until sent. `POST /broadcasts/:id/send` sends now or schedules with
`scheduled_at`; cancel with `POST /broadcasts/:id/cancel`. Editing/deleting is draft-only. Broadcast
recipients come from the target audience's contacts; a contact without a valid email is skipped and
reported in the broadcast's result.

## Webhooks

Create an endpoint in **Developer → Webhooks** or `POST /webhooks`. The signing secret is returned
once. Deliveries include Svix-compatible headers:

- `svix-id`
- `svix-timestamp`
- `svix-signature`

The signature is
`base64(HMAC-SHA256(base64(secret without "whsec_"), "${id}.${timestamp}.${body}"))`.
Verify it against the exact raw request body, reject stale timestamps, and deduplicate by `svix-id`.

Delivery is in-process and best effort. Each endpoint is retried according to Settings
(`webhookRetries`) but a process crash between the SMTP handoff and the HTTP call loses that event.
Use webhooks as notifications, not as the only source of truth; reconcile through `GET /webhooks/:id/events`
and the email records. Outbound webhook URLs must be public HTTPS unless
`MAILYARD_ALLOW_PRIVATE_OUTBOUND=true` is set for internal receivers.

## Data lifecycle and retention

| Data | Retention |
| --- | --- |
| Emails (including attachment bytes) | Kept until deleted through the admin/API or database. |
| Email events | Pruned after `MAILYARD_RETENTION_DAYS` (default 30; `0` disables pruning). |
| API logs | Same pruning window. |
| Webhook deliveries | Same pruning window. |
| Users, domains, settings, API key hashes, webhook endpoints | Kept until deleted. |
| MongoDB backups | Your backup policy; test restores. |

MongoDB documents have a 16 MB BSON limit. Mailyard caps attachment content so stored messages stay
under it, but very large HTML/text plus attachments can still be rejected by MongoDB; keep messages
reasonable and use links for large files. Back up the database and `.env.production` together.

### Deleting content

- Delete an email or broadcast in the admin UI when it is no longer needed.
- Delete an audience only after confirming its contacts are not needed; deleting cascades contacts.
- Deleting an API key is immediate for new requests; in-flight requests may complete.
- For a full development reset, see [the workspace reset above](#the-workspace-is-intentionally-empty).
  There is no "delete all" button in the UI by design.

## Monitoring and logging

Use `/api/health` for readiness and uptime. Alert on:

- any `503` or `status: "unhealthy"`, including `checks.admin: "missing"` (no one can sign in);
- `status: "degraded"` if mail delivery is expected;
- repeated `401`/`403` from the API (bad keys or origin/proxy configuration);
- `429` spikes (rate limit too low or a client retry loop);
- `failed`/`bounced` email counts above your baseline;
- webhook delivery failures and growing retry backlogs;
- MongoDB disk usage and backup success.

Application logs go to stdout/stderr. The Compose file uses Docker's `json-file` driver with
rotation (`10m`, 5 files) for both services; ship logs off-host for longer retention. Logs never
include API tokens or SMTP passwords by design, but treat error text from upstream relays as
potentially sensitive.

## Incident response

### A key leaked

1. Delete the key in **Developer → API keys**.
2. Search API logs for its last use and anomalous endpoints.
3. Create a replacement, update the caller, and verify a test send.
4. If the key was committed, rotate it and clean the repository history.

### SMTP credentials leaked or relay compromised

1. Rotate the password at the relay provider.
2. Update Settings (or the domain override), then restart/re-verify if needed.
3. Check recent email records and relay logs for unauthorised sends.
4. Consider temporarily setting `MAILYARD_DISABLE_SCHEDULER=true` while investigating scheduled work.

### Sessions compromised

Rotate `PAYLOAD_SECRET` and restart. Every browser session and signed attachment URL becomes invalid.
Users must sign in again. Review **Users** for unknown accounts and delete them.

### MongoDB lost or corrupted

Stop the app, restore the latest tested dump (see [Deployment](deployment.md#data-backups-and-restore)),
then start the app and check `/api/health`, the admin counts and one send. Do not continue writing to
a database you intend to restore.

### Duplicate or stuck sends

Inspect the email/broadcast status and `MAILYARD_CLAIM_TIMEOUT_MS`. A stale `sending` row may be
released automatically; do not resend blindly because the relay may already have accepted the
message. Use the `message_id`, relay logs and recipient feedback to decide.

### The app is healthy but mail fails

Health reports relay configuration, not relay correctness. Test the relay credentials and network
path, verify the domain, confirm SPF/DKIM with the provider, and inspect the email's `error` field. A
`500 application_error` is returned when SMTP handoff fails; it is not an internal crash.

## Security posture

- No public signup; admins create accounts.
- API keys are hashed, never recoverable, and rate-limited.
- Admin cookie sessions are HttpOnly, SameSite=Lax, Secure in production and protected by Payload's
  CSRF checks. The JWT lifetime is seven days; `PAYLOAD_SECRET` rotation revokes all sessions.
- Webhook and attachment URLs are HTTPS-only by default; private/loopback outbound requires an
  explicit opt-in.
- Secrets in Settings (SMTP password, webhook signing secret, API hashes, attachment content) have
  field-level read access disabled and are not returned by the API.
- The container runs as a non-root user with `no-new-privileges`, and MongoDB is not published to the
  host in the provided Compose file.
- The public docs/landing pages contain no secrets and no account data.

This is a single-tenant self-hosted tool, not a hardened multi-tenant SaaS. Run it on infrastructure
you control, keep MongoDB private, terminate TLS, and review the dependency advisory feed for Payload,
Next.js and Nodemailer.
