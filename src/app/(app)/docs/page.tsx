import {
  Box,
  Chip,
  Container,
  Divider,
  Link as MuiLink,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  Typography,
} from '@mui/material'

import { getAppUrl } from '@/lib/env'
import type { ReactNode } from 'react'

import { SiteFooter, SiteHeader } from '@/components/site/SiteHeader'
import { CodeBlock } from '@/components/ui/CodeBlock'

export const metadata = {
  title: 'API reference',
  description: 'Resend-compatible API reference and self-hosting guide for Mailyard.',
}

const NAV = [
  {
    title: 'Getting started',
    links: [
      ['quickstart', 'Quick start'],
      ['auth', 'Authentication'],
      ['errors', 'Errors & rate limits'],
    ],
  },
  {
    title: 'Emails',
    links: [
      ['send', 'Send an email'],
      ['batch', 'Batch send'],
      ['retrieve', 'Retrieve, list, cancel'],
      ['attachments', 'Attachments'],
    ],
  },
  {
    title: 'Sending setup',
    links: [
      ['domains', 'Domains'],
      ['api-keys', 'API keys'],
    ],
  },
  {
    title: 'Audience',
    links: [
      ['contacts', 'Audiences & contacts'],
      ['broadcasts', 'Broadcasts'],
      ['webhooks', 'Webhooks'],
    ],
  },
  {
    title: 'Operations',
    links: [
      ['self-hosting', 'Self-hosting'],
      ['security', 'Security'],
      ['compat', 'Compatibility notes'],
    ],
  },
]

const SEND_FIELDS: [string, string, ReactNode][] = [
  ['from', 'string', 'Required. Use Name <a@b.com> for a display name.'],
  ['to', 'string | string[]', 'Required. Up to 50 recipients.'],
  ['subject', 'string', 'Required.'],
  ['html / text', 'string', 'Either or both. Plain text is derived from HTML when omitted.'],
  ['cc / bcc / reply_to', 'string | string[]', 'Optional recipient lists.'],
  ['headers', 'object', 'Custom headers. Envelope headers are ignored.'],
  ['attachments', 'array', '{ filename, content, content_type } as base64 (8 MB total), or { filename, path } with an HTTPS URL the API downloads.'],
  ['tags', 'array', '[{ name, value }] — echoed back in the same shape.'],
  ['scheduled_at', 'string', 'ISO 8601 or natural language (in 1 min).'],
]

const ERRORS: [string, string, string][] = [
  ['missing_api_key', '401', 'No Authorization header.'],
  ['validation_error', '401 / 422', 'Bad token, or an invalid field in the body.'],
  ['restricted_api_key', '401', 'A sending-only key hit a full-access endpoint.'],
  ['not_found', '404', 'Unknown email, domain, contact, audience or webhook.'],
  ['rate_limit_exceeded', '429', 'Key exceeded its per-second budget.'],
  ['application_error', '500', 'The SMTP relay rejected or refused the message.'],
]

const ENV_VARS: [string, string][] = [
  ['DATABASE_URI', 'mongodb://127.0.0.1:27017/mailyard'],
  ['PAYLOAD_SECRET', 'Required in production. openssl rand -hex 32'],
  ['APP_URL', 'Public origin read at runtime, e.g. https://mail.example.com'],
  ['APP_NAME', 'Workspace name shown in the admin panel'],
  ['SMTP_HOST / SMTP_PORT', 'Fallback relay when no server is added in the admin panel and the domain has none'],
  ['SMTP_USER / SMTP_PASS', 'Relay credentials, if the relay requires auth'],
  ['SMTP_FROM_EMAIL / SMTP_FROM_NAME', 'Default sender for Payload admin mail'],
  ['SMTP_SECURE', 'true for implicit TLS, normally on port 465'],
  ['SMTP_TLS_REJECT_UNAUTHORIZED', 'false only for a self-signed internal relay'],
  ['RESEND_RELAX_DOMAINS', 'true accepts unverified From domains; development only'],
  ['RATE_LIMIT_PER_SECOND', 'Per-key request budget, default 10'],
  ['MAILYARD_SCHEDULER_INTERVAL_MS', 'Scheduler poll interval, default 15000'],
  ['MAILYARD_CLAIM_TIMEOUT_MS', 'Releases claims from a crashed worker, default 600000'],
  ['MAILYARD_RETENTION_DAYS', 'Prunes api logs, email events and webhook deliveries, default 30; 0 keeps forever'],
  ['MAILYARD_DISABLE_SCHEDULER', 'true when scheduled work runs in a separate worker'],
  ['MAILYARD_ALLOW_PRIVATE_OUTBOUND', 'true allows localhost/LAN webhook and attachment URLs'],
  ['MAILYARD_MAX_BODY_BYTES', 'API request body cap, default 12 MiB'],
  ['SEED_ADMIN_EMAIL / SEED_ADMIN_PASSWORD', 'First-boot admin credentials; required for a usable fresh install'],
  ['SEED_API_KEY', 'Optional exact first API key; otherwise create one in the admin'],
]

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <Box component="section" id={id} sx={{ scrollMarginTop: 90, mb: 5 }}>
      <Typography variant="h2" sx={{ fontSize: '1.35rem', mb: 1.5 }}>
        {title}
      </Typography>
      {children}
    </Box>
  )
}

function Method({ children }: { children: string }) {
  return (
    <Chip
      label={children}
      size="small"
      variant="outlined"
      color={children === 'POST' ? 'primary' : children === 'DELETE' ? 'error' : 'default'}
      sx={{ fontFamily: 'monospace', fontSize: '0.62rem', mr: 0.75, height: 19 }}
    />
  )
}

function FieldTable({ rows, head }: { rows: [string, string, ReactNode][]; head: string[] }) {
  return (
    <Paper sx={{ overflowX: 'auto', my: 2 }}>
      <Table size="small">
        <TableHead>
          <TableRow>
            {head.map((cell) => (
              <TableCell key={cell}>{cell}</TableCell>
            ))}
          </TableRow>
        </TableHead>
        <TableBody>
          {rows.map((row) => (
            <TableRow key={row[0]}>
              <TableCell sx={{ fontFamily: 'monospace', fontSize: '0.75rem', whiteSpace: 'nowrap' }}>
                {row[0]}
              </TableCell>
              <TableCell sx={{ color: 'text.secondary', whiteSpace: 'nowrap' }}>{row[1]}</TableCell>
              <TableCell sx={{ color: 'text.secondary' }}>{row[2]}</TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>
    </Paper>
  )
}

function Mono({ children }: { children: ReactNode }) {
  return (
    <Box component="code" sx={{ fontFamily: 'monospace', fontSize: '0.82em', color: '#d9e8a8' }}>
      {children}
    </Box>
  )
}

export const dynamic = 'force-dynamic'

export default function DocsPage() {
  const appUrl = getAppUrl()

  return (
    <Box>
      <SiteHeader active="docs" />

      <Container maxWidth="lg" sx={{ py: { xs: 4, md: 6 } }}>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: '220px minmax(0, 1fr)' }, gap: { xs: 3, md: 6 } }}>
          <Box component="nav" sx={{ position: { md: 'sticky' }, top: { md: 86 }, alignSelf: 'start', display: { xs: 'none', md: 'block' } }}>
            <Stack spacing={2.5}>
              {NAV.map((group) => (
                <Box key={group.title}>
                  <Typography variant="overline" sx={{ color: 'text.secondary', display: 'block', mb: 0.75 }}>
                    {group.title}
                  </Typography>
                  <Stack spacing={0.5}>
                    {group.links.map(([id, label]) => (
                      <MuiLink key={id} href={`#${id}`} underline="hover" sx={{ color: 'text.secondary', fontSize: '0.8rem' }}>
                        {label}
                      </MuiLink>
                    ))}
                  </Stack>
                </Box>
              ))}
            </Stack>
          </Box>

          <Box sx={{ maxWidth: 820, minWidth: 0 }}>
            <Chip label="API reference" size="small" sx={{ mb: 2, color: 'primary.main', borderColor: 'rgba(201,247,90,0.35)' }} />
            <Typography component="h1" variant="h1" sx={{ fontSize: { xs: '2rem', md: '2.6rem' } }}>
              Build against a documented HTTP API
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1.5, mb: 4, maxWidth: 680 }}>
              Mailyard implements the core Resend API for sending and operations: emails, domains,
              API keys, audiences, contacts, broadcasts and webhooks, with Resend-shaped request
              bodies, list envelopes and error names. Newer resources such as segments, topics,
              templates, suppressions and the events/logs endpoints are not implemented yet. The only
              addition is an optional <Mono>smtp</Mono> object on domain creation. Base URL:{' '}
              <Mono>{appUrl}</Mono>
            </Typography>

            <Section id="quickstart" title="Quick start">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                Create an API key at Developer → API keys → New API key in the admin panel, then
                send with curl or the official SDK.
              </Typography>
              <CodeBlock
                title="Send your first email"
                code={`curl -X POST ${appUrl}/emails \\
  -H "Authorization: Bearer re_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Acme <hello@acme.com>",
    "to": "dev@example.com",
    "subject": "Hello",
    "html": "<h1>It works</h1>"
  }'`}
              />
              <CodeBlock
                title="Node.js — the official Resend SDK, unmodified"
                code={`import { Resend } from 'resend'\n\nconst resend = new Resend('re_...', { baseUrl: '${appUrl}' })\n\nconst { data } = await resend.emails.send({\n  from: 'Acme <hello@acme.com>',\n  to: 'dev@example.com',\n  subject: 'Hello',\n  html: '<h1>It works</h1>',\n})\n\nconsole.log(data?.id)`}
              />
            </Section>

            <Section id="auth" title="Authentication">
              <Typography variant="body2" color="text.secondary">
                Every request needs a bearer token: <Mono>Authorization: Bearer re_...</Mono>. Keys are
                created at Developer → API keys → New API key, or with <Mono>POST /api-keys</Mono>; the
                full token is returned once and stored hashed.
              </Typography>
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 0.75 } }}>
                <li>
                  <strong>full_access</strong> — every endpoint.
                </li>
                <li>
                  <strong>sending_access</strong> — only <Mono>POST /emails</Mono> and{' '}
                  <Mono>/emails/batch</Mono>. Other endpoints return <Mono>restricted_api_key</Mono>.
                </li>
                <li>
                  <strong>domain restricted</strong> — a sending key bound to one domain returns 403 for a
                  different From domain.
                </li>
              </Box>
            </Section>

            <Section id="send" title="Send an email">
              <Typography variant="body2" color="text.secondary">
                <Method>POST</Method> <Mono>/emails</Mono> returns <Mono>{'{ "id": "…" }'}</Mono>.
              </Typography>
              <FieldTable head={['Field', 'Type', 'Notes']} rows={SEND_FIELDS} />
              <Typography variant="body2" color="text.secondary">
                Set an <Mono>Idempotency-Key</Mono> header (1–256 characters) to make retries safe: a
                duplicate within the stored key returns the original id.
              </Typography>
            </Section>

            <Section id="batch" title="Batch send">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 1 }}>
                <Method>POST</Method> <Mono>/emails/batch</Mono> accepts up to 100 email objects and
                returns <Mono>{'{ "data": [{ "id": "…" }] }'}</Mono>.
              </Typography>
              <CodeBlock
                title="Batch"
                code={`curl -X POST ${appUrl}/emails/batch \\
  -H "Authorization: Bearer re_..." \\
  -H "Content-Type: application/json" \\
  -d '[{"from":"a@acme.com","to":"b@example.com","subject":"One","html":"<p>1</p>"}]'`}
              />
            </Section>

            <Section id="retrieve" title="Retrieve, list, cancel">
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 1 } }}>
                <li>
                  <Method>GET</Method> <Mono>/emails/{'{id}'}</Mono> — the email object, including{' '}
                  <Mono>last_event</Mono>.
                </li>
                <li>
                  <Method>GET</Method> <Mono>/emails</Mono> — <Mono>limit</Mono>, <Mono>after</Mono>,{' '}
                  <Mono>before</Mono> cursors. Returns <Mono>{'{ object: "list", has_more, data }'}</Mono>. The
                  same parameters work on every list endpoint.
                </li>
                <li>
                  <Method>PATCH</Method> <Mono>/emails/{'{id}'}</Mono> — reschedule with a new{' '}
                  <Mono>scheduled_at</Mono>.
                </li>
                <li>
                  <Method>POST</Method> <Mono>/emails/{'{id}'}/cancel</Mono> — cancel a scheduled message.
                </li>
              </Box>
              <Typography variant="body2" color="text.secondary">
                Scheduled messages are picked up by the in-process worker within 15 seconds of their time,
                then handed to SMTP. There is no external cron to configure.
              </Typography>
            </Section>

            <Section id="attachments" title="Attachments">
              <Typography variant="body2" color="text.secondary">
                Send attachments as base64 <Mono>content</Mono> or as a hosted <Mono>path</Mono>. The API
                stores the bytes with the message. <Method>GET</Method>{' '}
                <Mono>/emails/{'{id}'}/attachments</Mono> returns metadata with a signed{' '}
                <Mono>download_url</Mono> and <Mono>expires_at</Mono>; the download itself needs no API key
                for seven days. <Method>GET</Method>{' '}
                <Mono>/emails/{'{id}'}/attachments/{'{attachment_id}'}</Mono> returns one attachment.
              </Typography>
              <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1 }}>
                Total attachment size is capped at 8 MB per message.
              </Typography>
            </Section>

            <Section id="domains" title="Domains">
              <Typography variant="body2" color="text.secondary">
                <Method>POST</Method> <Mono>/domains</Mono> registers a sending domain. In addition to{' '}
                <Mono>name</Mono> and <Mono>region</Mono>, Mailyard accepts an optional <Mono>smtp</Mono>{' '}
                object so a domain can be verified instantly by testing its relay.
              </Typography>
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                On a saved domain, <strong>Verify relay</strong> opens the relay connection and updates
                the status. Domains created in the admin panel need no DNS records when an SMTP relay
                is set.
              </Typography>
              <CodeBlock
                title="Create a domain with its own relay"
                code={`curl -X POST ${appUrl}/domains \\
  -H "Authorization: Bearer re_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "name": "acme.com",
    "smtp": {
      "host": "smtp.your-relay.com",
      "port": 587,
      "username": "server-token",
      "password": "server-token"
    }
  }'`}
              />
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 0.75 } }}>
                <li>
                  <Method>GET</Method> <Mono>/domains</Mono> and <Mono>/domains/{'{id}'}</Mono>
                </li>
                <li>
                  <Method>PATCH</Method> <Mono>/domains/{'{id}'}</Mono> — update capabilities or the relay.
                </li>
                <li>
                  <Method>POST</Method> <Mono>/domains/{'{id}'}/verify</Mono> — open an SMTP connection and
                  report whether the relay accepts this workspace.
                </li>
                <li>
                  <Method>DELETE</Method> <Mono>/domains/{'{id}'}</Mono>
                </li>
              </Box>
              <Typography variant="body2" color="text.secondary">
                Domain objects include a <Mono>records</Mono> array for API parity. In an SMTP-native
                deployment those entries are informational: the relay signs with its own DKIM selector.
              </Typography>
            </Section>

            <Section id="api-keys" title="API keys">
              <Typography variant="body2" color="text.secondary">
                <Method>POST</Method> <Mono>/api-keys</Mono> with <Mono>{'{ name, permission?, domain_id? }'}</Mono>{' '}
                returns <Mono>{'{ id, token }'}</Mono> — the only time the token is returned.{' '}
                <Method>GET</Method> lists keys (tokens shown as previews), <Method>PATCH</Method> updates
                scope and <Method>DELETE</Method> revokes.
              </Typography>
            </Section>

            <Section id="contacts" title="Audiences & contacts">
              <Typography variant="body2" color="text.secondary">
                Audiences group contacts for broadcasts. Both the top-level and audience-scoped contacts
                routes are available: <Mono>POST|GET /audiences/{'{id}'}/contacts</Mono>,{' '}
                <Mono>GET /contacts/{'{id_or_email}'}</Mono>, <Mono>PATCH|DELETE /contacts/{'{id}'}</Mono>.
                Creating a contact with an address already in the audience updates that record instead of
                duplicating it.
              </Typography>
            </Section>

            <Section id="broadcasts" title="Broadcasts">
              <Typography variant="body2" color="text.secondary">
                Create a draft with <Method>POST</Method> <Mono>/broadcasts</Mono>, then send with{' '}
                <Method>POST</Method> <Mono>/broadcasts/{'{id}'}/send</Mono> (optionally{' '}
                <Mono>{'{ scheduled_at }'}</Mono>). Every subscribed contact gets its own email document,
                so bounces and failures are tracked per recipient. On a saved draft,{' '}
                <strong>Send broadcast now</strong> sends immediately and updates the per-recipient
                stats when it finishes.
              </Typography>
            </Section>

            <Section id="webhooks" title="Webhooks">
              <Typography variant="body2" color="text.secondary">
                Register an HTTPS endpoint with the events you care about. Deliveries carry
                Svix-compatible headers: <Mono>svix-id</Mono>, <Mono>svix-timestamp</Mono> and{' '}
                <Mono>svix-signature</Mono>. Failures retry up to the limit in Settings. Register one
                at Developer → Webhooks → New webhook; the signing secret is shown once.
              </Typography>
              <CodeBlock
                title="Verify a delivery"
                code={`import { createHmac } from 'node:crypto'\n\nconst key = Buffer.from(secret.replace('whsec_', ''), 'base64')\nconst expected = createHmac('sha256', key)\n  .update(\`\${id}.\${timestamp}.\${rawBody}\`)\n  .digest('base64')\n\nconst valid = signature === \`v1,\${expected}\``}
              />
              <Typography variant="body2" color="text.secondary">
                Emitted events: <Mono>email.sent</Mono>, <Mono>email.bounced</Mono>,{' '}
                <Mono>email.failed</Mono>, <Mono>email.scheduled</Mono>, <Mono>contact.*</Mono>,{' '}
                <Mono>domain.*</Mono> and <Mono>webhook.test</Mono>.
              </Typography>
            </Section>

            <Section id="errors" title="Errors & rate limits">
              <Typography variant="body2" color="text.secondary">
                Errors use Resend&apos;s envelope: <Mono>{'{ statusCode, name, message }'}</Mono>.
              </Typography>
              <FieldTable
                head={['Name', 'Status', 'When']}
                rows={ERRORS.map((row) => [row[0], row[1], row[2]] as [string, string, ReactNode])}
              />
              <Typography variant="body2" color="text.secondary">
                Every response includes <Mono>ratelimit-limit</Mono>, <Mono>ratelimit-remaining</Mono> and{' '}
                <Mono>ratelimit-reset</Mono>; 429s also include <Mono>retry-after</Mono>. The default
                budget is 10 requests per second per key and is configurable in Settings.
              </Typography>
            </Section>

            <Divider sx={{ my: 4 }} />

            <Section id="self-hosting" title="Self-hosting">
              <Typography variant="body2" color="text.secondary" sx={{ mb: 2 }}>
                Mailyard is a Next.js application with Payload CMS. The dashboard is Payload's native admin at /admin. MongoDB is the only database; an SMTP relay is required to deliver mail, and Payload's own auth mail uses that relay too.
                Run it on a single machine behind your reverse proxy; terminate TLS there so cookies and
                API keys never travel in clear text.
              </Typography>
              <CodeBlock
                title="Deploy with Docker (recommended)"
                code={`cp .env.production.example .env.production
# then set APP_URL, PAYLOAD_SECRET, MONGO_PASSWORD and SMTP_*
docker compose --env-file .env.production up -d --build
curl -fsS http://127.0.0.1:3000/api/health`}
              />
              <CodeBlock
                title="Deploy"
                code={`docker run -d --name mailyard-mongo -p 127.0.0.1:27017:27017 \\
  -v mailyard-data:/data/db mongo:8.0\n\nnpm ci\ncp .env.example .env\nnpm run build\nnpm start`}
              />
              <FieldTable
                head={['Variable', 'Value']}
                rows={ENV_VARS.map(([name, value]) => [name, 'string', value])}
              />
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 0.75 } }}>
                <li>First boot seeds the workspace admin only when SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD are set, and creates the first API key only when SEED_API_KEY is set. Without both admin values there is no way to sign in; health reports admin: missing.</li>
                <li>A fresh install has no sample domains, contacts or messages.</li>
                <li>There is no public signup: the first account comes from the seed env vars and admins create teammates in /admin/collections/users. Members are limited to their own account.</li>
                <li>Back up the MongoDB volume; it holds messages, contacts, domains and API key hashes.</li>
                <li>Scheduled sends are claimed atomically, so several replicas can run the scheduler without double-sending; the API rate limiter is per process, so each replica has its own budget.</li>
                <li><Mono>GET /api/health</Mono> reports database, admin-account and relay status; point your container healthcheck and uptime monitor at it.</li>
              </Box>
            </Section>

            <Section id="security" title="Security">
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 0.75 } }}>
                <li>API keys are stored as SHA-256 hashes and can only be read once.</li>
                <li>Payload field access hides token hashes, relay passwords, webhook secrets and attachment bytes from REST responses.</li>
                <li>Cookie sessions are HttpOnly, SameSite=Lax and Secure in production; Payload enforces CSRF on cookie auth. The cookie is a stateless 7-day JWT — rotate PAYLOAD_SECRET to revoke every session at once.</li>
                <li>Webhook and attachment URLs must be HTTPS. Loopback HTTP is allowed in development, or in production with MAILYARD_ALLOW_PRIVATE_OUTBOUND=true for internal receivers.</li>
                <li>PAYLOAD_SECRET is mandatory in production, so sessions cannot be forged after a bad deploy.</li>
              </Box>
            </Section>

            <Section id="compat" title="Compatibility notes">
              <Box component="ul" sx={{ pl: 2.5, color: 'text.secondary', typography: 'body2', '& li': { mb: 0.75 } }}>
                <li>Inbound email, templates, segments, topics, contact imports and the metrics endpoints are not implemented.</li>
                <li>The Email object matches Resend&apos;s schema: unprefixed last_event, message_id, and tags as [{'{ name, value }'}].</li>
                <li>email.delivered, email.opened, email.clicked and email.complained are not generated locally.</li>
                <li>Attachments are capped at 8 MB per message because bytes live in the MongoDB document.</li>
                <li>Webhook fan-out and rate limiting are in-process; run a single instance or add a queue before scaling out.</li>
                <li>Payload&apos;s admin lives at /admin and its REST API at /api — separate from the Resend routes.</li>
              </Box>
            </Section>
          </Box>
        </Box>
      </Container>

      <SiteFooter />
    </Box>
  )
}