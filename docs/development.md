# Development

Mailyard uses Node.js 24.22.3, Next.js 16, Payload CMS 4 beta and MongoDB 8. There is no Deno
runtime, Deno deployment configuration or Deno-specific test data. `npm` is the package manager and
`package-lock.json` is committed.

## Prerequisites

- Node.js 24.22.3+ (`fnm use` reads `.node-version`; `source scripts/env.sh` puts an fnm copy on
  `PATH`).
- MongoDB 8, or Docker for the one-line Mongo container.
- npm 10+ (bundled with Node 24).
- Optional: Docker Engine/Compose v2 for image and stack checks.

## Local setup

```bash
# MongoDB (skip if you have one; use the URI in .env)
docker run -d --name mailyard-mongo -p 127.0.0.1:27017:27017 mongo:8.0

cp .env.example .env
# Set DATABASE_URI, PAYLOAD_SECRET, SEED_ADMIN_EMAIL/PASSWORD and SMTP_*.

npm ci

# Terminal 1: SMTP capture on 127.0.0.1:1025, messages saved under .tmp/mail/
npm run smtp:dev

# Terminal 2: Next dev server
npm run dev
```

Open `http://localhost:3000` and sign in at `/admin/login` with the values in `.env`. The local sink
accepts mail without credentials and prints each message; no real email leaves the machine.

For a production-like local run:

```bash
npm run build
npm start
```

`npm start` serves the build on `PORT` (default 3000) and `HOSTNAME` (default 0.0.0.0). It loads
`.env` automatically through Next; environment variables set in the shell win.

### Useful commands

```bash
npm run dev             # Next dev server with hot reload
npm run build           # production build
npm start               # run the production build
npm run typecheck       # tsc --noEmit
npm run check           # typecheck + production build
npm run smtp:dev        # local SMTP sink (127.0.0.1:1025)
npm run smoke           # API/integration suite; needs a running app
npm run generate:types  # regenerate payload-types.ts (admin/API schema changes)
npm run self-host       # interactive Docker Compose bootstrap
npm run docker:build    # build mailyard:local
npm run docker:up       # compose up -d --build with .env.production
npm run docker:logs     # follow the app container logs
```

There is no lint script in this repository. Do not invent one in CI without adding its configuration;
the enforced checks are TypeScript, the production build and the smoke suite.

## Verification

Run these before every commit that changes application behaviour:

```bash
npm run typecheck
npm run build
```

For API changes, run the smoke suite against a fresh, disposable database. The suite creates
domains, contacts, audiences, emails, webhooks and API keys, so never point it at production.

```bash
# Start the app against a test database on a separate port.
DATABASE_URI=mongodb://127.0.0.1:27017/mailyard_ci \
APP_URL=http://127.0.0.1:3001 \
PAYLOAD_SECRET=local-test-secret-0123456789abcdef0123456789abcdef \
SEED_ADMIN_EMAIL=ci@example.com SEED_ADMIN_PASSWORD=ci-password-not-for-production \
SEED_API_KEY=re_local_smoke_key_0123456789abcdef \
SMTP_HOST=127.0.0.1 SMTP_PORT=1025 SMTP_SECURE=false \
SMTP_FROM_EMAIL=hello@ci.test \
MAILYARD_ALLOW_PRIVATE_OUTBOUND=true \
npx next start -H 0.0.0.0 -p 3001
```

In another terminal:

```bash
BASE_URL=http://127.0.0.1:3001 \
APP_URL=http://127.0.0.1:3001 \
SEED_API_KEY=re_local_smoke_key_0123456789abcdef \
SEED_ADMIN_EMAIL=ci@example.com \
SEED_ADMIN_PASSWORD=ci-password-not-for-production \
npm run smoke
```

The admin variables enable the 17 admin-boundary assertions. Without them the suite skips that
block and reports fewer than 75 checks. The app needs `MAILYARD_ALLOW_PRIVATE_OUTBOUND=true` for
the smoke suite's loopback HTTP webhook receiver and remote-attachment fixture; leave it off in
real production. `scripts/smoke.mjs` has 75 assertions covering:

- health and error shapes;
- sending, batch, retrieval, idempotency and attachment metadata;
- base64, remote and signed attachment downloads;
- domains and verification; API-key lifecycle;
- audiences and contacts;
- broadcasts and send/cancel;
- webhooks and signature verification against a local receiver;
- rate limiting;
- scheduler delivery of a scheduled message.

It starts its own local webhook receiver and uses the API key in `SEED_API_KEY`. If a check fails it
prints the request/response and exits non-zero. Clean up the test database (or use a unique database
name) after the run; do not reuse a database you care about.

When the app runs in the Compose stack and the smoke process runs on the host, override the targets
the container cannot see: `SMOKE_SMTP_HOST=host.docker.internal`,
`SMOKE_ATTACHMENT_PUBLIC_URL=http://127.0.0.1:3000/docs`,
`SMOKE_WEBHOOK_PUBLIC_HOST=<host-gateway-ip>` and `SMOKE_WEBHOOK_BIND=0.0.0.0`. The webhook host
must be an address the app can reach (Docker Desktop usually uses `192.168.65.254`). The defaults
remain `127.0.0.1`, which is correct when the app runs on the host or on the CI runner.

CI runs the same three stages: `npm ci`, `npm run typecheck`, `npm run build`, then starts MongoDB,
the SMTP sink and the app, and runs `npm run smoke`. The workflow is
[`.github/workflows/ci.yml`](../.github/workflows/ci.yml). It uses only local services and a
throwaway database; no repository secrets or external mail provider are needed for verification.

## CI and container publishing

The workflow runs on pushes to `main`, pull requests, `v*` tags and manual dispatch.

| Job | What it does |
| --- | --- |
| `verify` | Installs from the lockfile, typechecks, builds, starts Mongo and the SMTP sink, waits for `/api/health`, runs the 75-check smoke suite, uploads logs on failure. |
| `docker` | Builds a multi-arch image (`linux/amd64`, `linux/arm64`), publishes to GHCR on non-PR events, and builds without pushing on pull requests. |

Image names and tags:

- `ghcr.io/your-web-page/mailyard:main` on a main push;
- `ghcr.io/your-web-page/mailyard:sha-<commit>` on main and PR builds;
- `ghcr.io/your-web-page/mailyard:latest` on the default branch;
- `ghcr.io/your-web-page/mailyard:1.2.3`, `:1.2` and `:sha-…` for a `v1.2.3` tag.

The workflow declares `packages: write` and logs in with `GITHUB_TOKEN`. GitHub still caps that token
at the repository or organization default workflow permission. The `Your-Web-Page` organization sets
it to read, and only an organization owner can change it (**Organization settings → Actions →
General → Workflow permissions → Read and write**), so until then the image job builds the image,
skips the push with a visible warning and stays green. Pull requests from forks build without logging
in and do not push.

To release:

```bash
npm run check
git tag -a v1.2.3 -m "Mailyard 1.2.3"
git push origin v1.2.3
```

Wait for the workflow, then deploy that exact tag. Do not move a released tag. `latest` is convenient
for evaluation, not for a production pin.

### Building the image locally

```bash
npm run docker:build
# Inspect the non-root user and healthcheck:
docker image inspect mailyard:local --format '{{.Config.User}} {{json .Config.Healthcheck}}'
# Start the Compose stack (requires a configured .env.production):
docker compose --env-file .env.production up -d --build
curl -fsS http://127.0.0.1:3000/api/health
```

For Dokploy, `docker-compose.dokploy.yml` runs the published image with its own MongoDB and no host
ports (see [Deployment](deployment.md#option-c-dokploy)). It reads its settings from Compose
environment variables, so a local run needs the same names on the command line:

```bash
APP_URL=http://localhost:3000 MAILYARD_IMAGE=mailyard:local \
  PAYLOAD_SECRET=$(openssl rand -hex 32) MONGO_PASSWORD=localonly123 \
  docker compose -p mailyard-dokploy -f docker-compose.dokploy.yml up -d
```

The Dockerfile is multi-stage: dependencies and the Next build run in builder stages, and the runtime
stage contains only production dependencies, `.next`, `public`, `src`, `next.config.*`, `tsconfig`
and `package.json`. It runs as `nextjs`, exposes 3000, and has a healthcheck using Node's `fetch`.
The `.dockerignore` excludes `node_modules`, `.next`, `.env*`, docs, Git metadata, local mail
output and the host-only bootstrap scripts.

If Docker is not available in your environment, `docker compose config` can still validate the
Compose file, but it cannot build or start the image. Record that limitation rather than claiming a
container run succeeded.

## Code layout and change guide

- New API resource: add a Payload collection with explicit access, a route under
  `src/app/<resource>/`, request/response helpers in `src/lib/api/`, and smoke coverage. Keep field
  names Resend-compatible where the README advertises support.
- New admin screen: prefer Payload's native collection/global views. Custom React views are public by
  default in Payload; gate them with the signed-in user and role, as `Dashboard.tsx` and `SendView.tsx`
  do.
- New environment variable: document it in `.env.example`, `.env.production.example` when it belongs
  in deployment, `docs/configuration.md`, and the docs page if it is user-facing. Validate fatal
  values in `src/lib/env.ts`; do not log secrets.
- New scheduled behaviour: claim atomically in MongoDB, make retries idempotent, and respect the claim
  timeout. Do not add a second scheduler to a web replica without disabling the in-process one.
- New webhook or outbound URL: use `src/lib/url-policy.ts`; do not bypass the HTTPS/private-address
  policy.
- Schema changes: run `npm run generate:types`, review `payload-types.ts`, and take a backup before
  applying them to an existing database.

## Testing the Docker path on a machine without Docker

Useful substitutes:

- `docker compose config` (or `docker compose --env-file .env.production config`) parses and
  interpolates the Compose file without a daemon.
- `npm run build && npm start` exercises the same Next runtime and production dependency set that the
  image runs, on the host.
- `npm run smoke` exercises the API, but it cannot prove container networking, the non-root user, the
  healthcheck or the image entrypoint.

A build on CI is the authoritative container check. If you cannot run Docker locally or in CI on the
current host, say so explicitly in the release notes; do not describe an untested image as verified.

## Troubleshooting local development

| Symptom | Fix |
| --- | --- |
| `ECONNREFUSED 127.0.0.1:27017` | Start MongoDB or update `DATABASE_URI`. |
| `PAYLOAD_SECRET is not set` during `npm run dev` | Set it in `.env`; dev only warns, production refuses to boot. |
| Login works but `/admin` redirects to `/admin/account` | The account is a `member`. Promote it or use an admin account. |
| Sends fail with "No SMTP relay" | Start `npm run smtp:dev` and set `SMTP_HOST=127.0.0.1`, `SMTP_PORT=1025`, `SMTP_SECURE=false`; check Settings. |
| Smoke gets `401` | `SEED_API_KEY` does not match the first-boot key, or the app is using a different database. |
| Smoke gets `429` | The rate limiter is per process; wait for the reset, or run the suite against a fresh app process. |
| Embedded Mongo data seems to disappear | The container is running without the named volume, or you rebuilt with a new empty volume. Use a volume for anything you want to keep. |
| `next build` fails on type errors after a schema change | Run `npm run generate:types`, then fix the call site rather than casting. |

## Documentation maintenance

Keep the README's supported API table and this documentation set in sync with the code. The
in-app docs page is part of the product; if you change environment variables, roles or deployment
commands, update `src/app/(app)/docs/page.tsx` as well as `docs/`.
