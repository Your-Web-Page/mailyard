# Deployment

This page takes you from a Linux host to a running, TLS-protected Mailyard instance. The supported
topology is one Next.js application process, one MongoDB database and one SMTP relay, behind a
TLS-terminating reverse proxy.

```
Internet ──443──▶ Caddy / nginx ──HTTP──▶ 127.0.0.1:3000 (Mailyard)
                                              │
                              ┌───────────────┴───────────────┐
                              ▼                               ▼
                        MongoDB 8                      SMTP relay
                    (Docker volume)                (Postfix, SES, …)
```

## Requirements

| Requirement | Notes |
| --- | --- |
| Docker Engine 24+ with Compose v2 | Docker Desktop works on macOS/Windows for evaluation; use a Linux host for production. |
| Node.js 24.22.3+ | Only for `npm run self-host` and local checks. The application itself runs in the image. |
| A public DNS name | Example: `mail.example.com`. It must point at the host that terminates TLS. |
| An SMTP relay | A relay that accepts authenticated submission and is authorised to send for your domain. Plain direct-to-MX is not used. |
| 2 GB RAM / 2 vCPU | A small single-tenant deployment. Size MongoDB and the app for your message volume. |

Ports `80` and `443` must be reachable from the internet. Do not publish port `3000` or `27017` to
the public interface.

## Option A — one-command bootstrap (recommended)

From the repository root:

```bash
npm run self-host
```

The script asks for:

- the public URL (for example `https://mail.example.com`);
- the first admin email and name;
- the SMTP host, port, TLS mode and credentials;
- optionally, an existing `.env.production` replacement.

It generates the Payload secret, the MongoDB password and a first admin password, writes
`.env.production` with mode `0600` on Unix and an owner-only Windows ACL, then runs Docker Compose and waits for
`/api/health`. The generated admin password is printed once; save it in your password manager.

Useful variants:

```bash
npm run self-host -- --no-up        # write .env.production and stop before Docker
npm run self-host -- --force        # replace an existing .env.production
SELF_HOST_ENV_FILE=./staging.env npm run self-host
```

`--no-up` is useful when you want to review the generated file before starting containers. After
reviewing it, start with the manual command below.

## Option B — manual Compose deployment

```bash
cp .env.production.example .env.production
chmod 600 .env.production

# Generate independent secrets.
openssl rand -hex 32     # PAYLOAD_SECRET
openssl rand -hex 24     # MONGO_PASSWORD (letters/digits only is safest)

# Edit at least these values:
#   APP_URL=https://mail.example.com
#   PAYLOAD_SECRET=<generated>
#   MONGO_PASSWORD=<generated>
#   SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD
#   SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS / SMTP_FROM_EMAIL
${EDITOR:-vi} .env.production
```

Start the stack:

```bash
docker compose --env-file .env.production up -d --build
docker compose --env-file .env.production ps
curl -fsS http://127.0.0.1:3000/api/health
```

`--env-file` is not optional. Compose reads `MONGO_USER`, `MONGO_PASSWORD`, `APP_PORT`,
`MAILYARD_IMAGE` and `APP_ENV_FILE` from it, and the app receives the same file as its environment.
The app is published only on `127.0.0.1:${APP_PORT:-3000}`.

### Using the published container

The CI workflow builds and publishes `ghcr.io/your-web-page/mailyard`. GitHub only lets that token
push when the organization's default workflow permission is read and write; `Your-Web-Page` sets it
to read, so until an organization owner changes **Organization settings → Actions → General** the
image job builds the image, warns that the push was skipped and does not fail. Tags produced from a
`v*` git tag are `X.Y.Z`, `X.Y` and `sha-…`; a push to `main` also produces `latest`. Pull the image,
then start Compose without rebuilding:

```bash
export MAILYARD_IMAGE=ghcr.io/your-web-page/mailyard:1.0.0
docker compose --env-file .env.production pull app
docker compose --env-file .env.production up -d --no-build
```

If the package is private, authenticate first:

```bash
echo "$GHCR_TOKEN" | docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin
```

Set `MAILYARD_IMAGE` in `.env.production` if you want the value to survive shell sessions. Leave it
unset to build `mailyard:local` from this checkout.

### Local Docker build

```bash
npm run docker:build
docker image inspect mailyard:local --format '{{.Config.User}} {{.Config.Healthcheck.Test}}'
```

The image runs as the unprivileged `nextjs` user, includes a `HEALTHCHECK` against
`/api/health`, and uses `node:24.22.3-bookworm-slim`.

## Option C — Dokploy

`docker-compose.dokploy.yml` is a self-contained stack for a
[Dokploy](https://dokploy.com) server: it runs the published image **and its own MongoDB**, and it
publishes no host ports, because Dokploy's Traefik reaches the app over the project network.

1. In Dokploy, create (or open) the project for Mailyard, then add a **Compose** service.
2. Point it at this repository: provider **GitHub**, repository **`Your-Web-Page/mailyard`**,
   branch **`main`**, compose path **`./docker-compose.dokploy.yml`**.
3. Open the service's **Environment** tab and paste the keys from `.env.dokploy.example`, then fill
   the five values it marks as required: `APP_URL`, `PAYLOAD_SECRET`, `MONGO_PASSWORD`,
   `SEED_ADMIN_EMAIL` and `SEED_ADMIN_PASSWORD`. Compose refuses to start while any of them is
   empty, naming the missing one. `MONGO_PASSWORD` must be letters, digits, `-` or `_`, because it
   is embedded in the MongoDB connection URI; `openssl rand -hex 24` is a safe way to generate it.
   Add the `SMTP_*` relay values when you have them; without a relay the app reports `degraded` and
   sending fails with a clear error until one is configured in the admin panel.
4. Add a **domain** to the `app` service: service name **`app`**, container port **`3000`** (for
   example `https://mail.example.com`). Dokploy issues the TLS certificate and forwards the original
   host, so the domain must match `APP_URL` exactly. Do not publish a host port for this stack.
5. Deploy. The stack waits for MongoDB to pass its healthcheck, then starts the app. A **healthy**
   container means MongoDB is reachable **and** the admin account exists: without
   `SEED_ADMIN_EMAIL`/`SEED_ADMIN_PASSWORD` (or an already seeded admin) `/api/health` answers 503
   and Dokploy will not route the domain to it.
6. Sign in at `https://<your-domain>/admin/login` and change the seeded admin password.
7. Back up the `mongo-data` volume (Dokploy → Volumes) with `mongodump`; on this stack the command
   needs no `--env-file` because Dokploy already applies its environment:

   ```bash
   docker compose -p <dokploy-compose-project> -f docker-compose.dokploy.yml \
     exec -T mongo mongosh --username "$MONGO_USER" --password "$MONGO_PASSWORD" \
     --authenticationDatabase admin --eval 'db.adminCommand({ ping: 1 }).ok'
   ```

   For a full dump/restore, adapt the `mongodump`/`mongorestore` commands under
   [Data, backups and restore](#data-backups-and-restore) to that project name and drop the
   `--env-file` flag.

`MAILYARD_IMAGE` selects the image; pin a release tag in production. The workflow publishes
`ghcr.io/your-web-page/mailyard` only when the organization allows workflow write permissions. If
no image exists yet or the pull is denied, log in to GHCR on the server (`docker login ghcr.io`) with
an account that has `read:packages`, or set `MAILYARD_IMAGE` to an image you built and pushed
elsewhere.

### Moving an existing Mailyard onto Dokploy

Run the Dokploy stack as its own project next to the old one, not on the same host port. Point
`APP_URL` and the Dokploy domain at the final hostname, keep the old stack running while you verify,
and copy the database over with `mongodump` on the old stack and `mongorestore` into the Dokploy
`mongo` service. Copy `PAYLOAD_SECRET` too: rotating it signs everyone out and invalidates existing
attachment download links. When the new deployment answers `/api/health` with 200 and admin sign-in
works, stop the old stack. Set `MAILYARD_IMAGE` to an image this repository can actually pull: the
Dokploy file defaults to `ghcr.io/your-web-page/mailyard:latest` only while the package exists. An
image name left over from a repository you no longer control fails to pull.

To run the same stack locally for a check:

```bash
APP_URL=http://localhost:3000 MAILYARD_IMAGE=mailyard:local \
  PAYLOAD_SECRET=$(openssl rand -hex 32) MONGO_PASSWORD=localonly123 \
  SEED_ADMIN_EMAIL=admin@example.com SEED_ADMIN_PASSWORD=local-check-password \
  docker compose -p mailyard-dokploy -f docker-compose.dokploy.yml up -d
docker compose -p mailyard-dokploy -f docker-compose.dokploy.yml ps   # both services healthy
```

The `app` service has no published port in this file, so check it from another container on the
same project network:

```bash
docker run --rm --network mailyard-dokploy_default curlimages/curl:latest \
  -s -o /dev/null -w '%{http_code}\n' http://app:3000/api/health
```

## TLS and reverse proxy

Terminate TLS on the host. Keep the upstream on loopback and preserve the original `Host` header so
Payload's CSRF origin checks and generated links match `APP_URL`.

Caddy:

```
mail.example.com {
  encode zstd gzip
  reverse_proxy 127.0.0.1:3000
}
```

nginx:

```nginx
server {
  listen 443 ssl http2;
  server_name mail.example.com;

  # ssl_certificate / ssl_certificate_key ...

  location / {
    proxy_pass http://127.0.0.1:3000;
    proxy_http_version 1.1;
    proxy_set_header Host $host;
    proxy_set_header X-Forwarded-Proto $scheme;
    proxy_set_header X-Forwarded-For $proxy_add_x_forwarded_for;
    proxy_read_timeout 60s;
  }
}
```

Set `APP_URL` to the exact public origin, without a trailing slash or path:
`https://mail.example.com`. `APP_URL` is read at runtime, so one image works for any hostname. The
legacy `NEXT_PUBLIC_APP_URL` is a build-time fallback; do not use it for containers.

Do not run the app behind a path prefix. It owns `/`, `/admin`, `/api` and the Payload routes.

## First boot

1. Open `https://mail.example.com/admin/login` and sign in with `SEED_ADMIN_EMAIL` /
   `SEED_ADMIN_PASSWORD`. These must have been set before the first start; if either is missing, no
   admin is created and health reports `admin: missing`.
2. Change the admin password. The seed password is only used when no admin account exists.
3. Open **Configuration → SMTP & sending**, confirm the relay, and use **Verify** on a domain after
   you create one.
4. Create the first API key in **Developer → API keys** if `SEED_API_KEY` was empty. The full token
   is shown once and only its hash is stored.
5. Create a domain (for example `example.com`) and verify it against the relay. DNS records shown in
   the domain are informational; the relay must be authorised to send for the domain.
6. Send a transactional test with the API or the admin **Send** screen. With the local development
   SMTP sink, the message is written under `.tmp/mail/`; with a real relay, check the destination.

A fresh database contains no sample domains, contacts, audiences, broadcasts, emails or webhooks.
When the seed admin variables were set and no admin existed, it contains that admin account, the seeded
relay policy and, only if you pinned one, the first API key.

## Health and readiness

`GET /api/health` is public and unauthenticated by design:

- `200` with `status: "ok"` — MongoDB responds, an admin account exists and a relay is configured.
- `200` with `status: "degraded"` — MongoDB and the admin account work but no relay is configured;
  the dashboard and API still answer, and sending fails with a clear error.
- `503` with `status: "unhealthy"` — MongoDB is unreachable, no admin account exists, or the admin
  lookup failed. Fix `DATABASE_URI`/MongoDB, add the seed admin variables and restart when there is no
  admin, or promote an existing member. Restarting alone will not fix the first or last condition.

The image health check and a load balancer should use this endpoint. Alert on `503` and on
`status != "ok"` if you depend on mail delivery. The endpoint never returns connection strings or
driver internals.

## Data, backups and restore

All durable state is in MongoDB: users, settings, emails (including base64 attachment content),
events, API logs, domains, audiences, contacts, broadcasts, webhooks and delivery records. The app
container is stateless apart from the build output. The named volume `mongo-data` holds the database.

Take an encrypted backup on a schedule:

```bash
docker compose --env-file .env.production exec -T mongo sh -c \
  'mongodump --username "$MONGO_INITDB_ROOT_USERNAME" \
            --password "$MONGO_INITDB_ROOT_PASSWORD" \
            --authenticationDatabase admin \
            --db mailyard --gzip --archive' \
  > "mailyard-$(date -u +%Y%m%dT%H%M%SZ).archive.gz"
```

Back up `.env.production` separately and encrypt it. It contains `PAYLOAD_SECRET`, which is required
to validate existing sessions and attachment-download signatures. Store the backup off the host.
Test the restore procedure before you need it.

Restore (this replaces current data):

```bash
# Stop writes first.
docker compose --env-file .env.production stop app

cat mailyard-20260101T000000Z.archive.gz | \
  docker compose --env-file .env.production exec -T mongo sh -c \
  'mongorestore --username "$MONGO_INITDB_ROOT_USERNAME" \
                --password "$MONGO_INITDB_ROOT_PASSWORD" \
                --authenticationDatabase admin --gzip --archive --drop'

docker compose --env-file .env.production start app
```

`--drop` removes collections in the target database before restoring them. Keep the old volume
until the restored instance has been verified. If you rotate `PAYLOAD_SECRET`, all existing sessions
and signed attachment URLs become invalid; that is intentional.

For an external MongoDB, use the same `mongodump`/`mongorestore` commands with your connection URI
and a replica-set-aware backup tool if you need point-in-time recovery.

## Upgrades and rollback

```bash
# 1. Back up first.
# 2. Fetch the new source or image.
git pull
docker compose --env-file .env.production build --pull
docker compose --env-file .env.production up -d

# Or, for a published image:
export MAILYARD_IMAGE=ghcr.io/your-web-page/mailyard:1.2.3
docker compose --env-file .env.production pull app
docker compose --env-file .env.production up -d --no-build
```

There is no separate migration command. Payload creates or updates MongoDB indexes on startup; take
a backup anyway, especially while Payload 4 is in beta. To roll back, set `MAILYARD_IMAGE` to the
previous tag (or check out the previous commit and rebuild), then restore the matching backup if the
new version changed persisted data. Do not downgrade a database that has been written by a newer
schema without a backup.

Release checklist:

1. `npm run check` passes locally.
2. CI is green on the exact commit.
3. Create and push an annotated tag: `git tag -a v1.2.3 -m "Mailyard 1.2.3" && git push origin v1.2.3`.
4. Confirm the GHCR workflow completed and the tag exists.
5. Deploy the tag, not a moving `latest`, in production.
6. Run the post-deploy checks below.

## Post-deploy checks

```bash
curl -fsS https://mail.example.com/api/health
curl -fsS -o /dev/null -w '%{http_code}\n' https://mail.example.com/admin/login
docker compose --env-file .env.production logs --tail=100 app
```

Then sign in, confirm the dashboard has no unexpected data, send one test message, verify the event
and webhook behaviour you depend on, and confirm the first API key is the one you expect. A health
check returning 200 proves the process can reach MongoDB; it does not prove the relay accepts your
credentials or that DNS/SPF/DKIM alignment is correct.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `APP_URL is not set` / process exits | Set `APP_URL` in `.env.production` and restart. Production refuses to boot without a database, a secret and an origin. |
| `PAYLOAD_SECRET still looks like an example value` | Generate one with `openssl rand -hex 32`; do not reuse the template value. |
| `/api/health` is 503 | MongoDB is unreachable or no admin account exists. Check `docker compose ps`, the Mongo logs, `DATABASE_URI`, and the `users` collection. |
| Health is `degraded` | MongoDB is fine but no relay is configured. Set it in **Configuration → SMTP & sending** or `SMTP_HOST`. |
| Login succeeds but admin pages redirect | Your account has the `member` role. An admin must promote it or create an admin account. Members only see their own account. |
| `403` on admin save / API action | Open the app through the exact `APP_URL` origin over HTTPS; a mismatched host breaks CSRF/origin checks. |
| SMTP authentication fails | Use port 465 with `SMTP_SECURE=true` for implicit TLS, or 587 with `false` for STARTTLS. Check provider app passwords and outbound firewall rules. |
| Webhook signature mismatch | Sign the exact raw body with the endpoint's `whsec_` secret using the `svix-id` and `svix-timestamp` headers sent with the delivery. |
| Docker build fails on `npm ci` | The lockfile must match `package.json`; do not edit dependencies without updating `package-lock.json`. |
| GHCR push denied | The repository's Actions settings need `Read and write permissions`, or the workflow needs `packages: write` (it already declares it). Check package visibility for pulls. |

## Production checklist

- [ ] `APP_URL` is the final HTTPS origin; port 3000 is not exposed publicly.
- [ ] `PAYLOAD_SECRET`, `MONGO_PASSWORD` and the admin password are unique and stored in a secret manager.
- [ ] `SEED_ADMIN_PASSWORD` is no longer the template value; the admin password has been changed.
- [ ] MongoDB is unexposed, backed up and the restore has been tested.
- [ ] The SMTP relay is authenticated, authorised for every sending domain, and has SPF/DKIM configured.
- [ ] At least one API key exists and the old seed/test keys have been removed.
- [ ] `/api/health` is monitored; alerts cover 503 and `degraded`.
- [ ] Logs are shipped or rotated; `MAILYARD_RETENTION_DAYS` matches your policy.
- [ ] You deploy a tagged image, not an unreviewed `latest`.
