import ArrowForwardRoundedIcon from '@mui/icons-material/ArrowForwardRounded'
import BoltRoundedIcon from '@mui/icons-material/BoltRounded'
import CheckRoundedIcon from '@mui/icons-material/CheckRounded'
import CloudQueueRoundedIcon from '@mui/icons-material/CloudQueueRounded'
import CodeRoundedIcon from '@mui/icons-material/CodeRounded'
import DnsRoundedIcon from '@mui/icons-material/DnsRounded'
import KeyRoundedIcon from '@mui/icons-material/KeyRounded'
import MarkEmailReadRoundedIcon from '@mui/icons-material/MarkEmailReadRounded'
import ScheduleSendRoundedIcon from '@mui/icons-material/ScheduleSendRounded'
import StorageRoundedIcon from '@mui/icons-material/StorageRounded'
import WebhookRoundedIcon from '@mui/icons-material/WebhookRounded'
import {
  Box,
  Button,
  Chip,
  Container,
  Divider,
  Paper,
  Stack,
  Typography,
} from '@mui/material'

import { getAppUrl } from '@/lib/env'
import Link from 'next/link'
import type { ReactNode } from 'react'

import { SiteFooter, SiteHeader } from '@/components/site/SiteHeader'
import { CodeBlock } from '@/components/ui/CodeBlock'
import { LinkButton } from '@/components/ui/LinkButton'

export const metadata = {
  title: 'Self-hosted email API',
  description:
    'Run a Resend-compatible transactional email API on your own infrastructure. Payload CMS + MongoDB, delivery through any SMTP relay.',
}

const ENDPOINTS = [
  { method: 'POST', path: '/emails', desc: 'Send a message through the configured relay.' },
  { method: 'POST', path: '/emails/batch', desc: 'Up to 100 messages in a single request.' },
  { method: 'GET', path: '/emails/:id', desc: 'Status, last event and the stored body.' },
  { method: 'PATCH', path: '/emails/:id', desc: 'Reschedule a message that has not been sent.' },
  { method: 'POST', path: '/emails/:id/cancel', desc: 'Cancel a scheduled message.' },
  { method: 'GET', path: '/emails/:id/attachments', desc: 'Metadata plus signed download links.' },
  { method: 'GET', path: '/domains', desc: 'List sending domains and their relay health.' },
  { method: 'POST', path: '/domains/:id/verify', desc: 'Test the relay with a real SMTP handshake.' },
  { method: 'POST', path: '/api-keys', desc: 'Scoped keys, full access or sending only.' },
  { method: 'POST', path: '/audiences', desc: 'Group contacts for broadcasts.' },
  { method: 'POST', path: '/broadcasts/:id/send', desc: 'Fan out to every subscribed contact.' },
  { method: 'POST', path: '/webhooks', desc: 'Signed event delivery with retries.' },
]

const FEATURES: { icon: ReactNode; title: string; body: string }[] = [
  {
    icon: <DnsRoundedIcon />,
    title: 'Any SMTP relay',
    body: 'A corporate relay, your own Postfix or any SMTP service. One workspace relay, or a different relay per domain.',
  },
  {
    icon: <CodeRoundedIcon />,
    title: 'Resend-compatible API',
    body: 'Point the official SDK at your base URL. The core routes, payloads, pagination and error envelopes follow the Resend schema.',
  },
  {
    icon: <StorageRoundedIcon />,
    title: 'Payload CMS + MongoDB',
    body: 'Every message, domain, contact and delivery is a Payload document you can query, audit or extend.',
  },
  {
    icon: <ScheduleSendRoundedIcon />,
    title: 'Scheduling built in',
    body: 'Queue a send for later or schedule a broadcast. An in-process worker delivers it; no external cron required.',
  },
  {
    icon: <WebhookRoundedIcon />,
    title: 'Signed webhooks',
    body: 'Svix-compatible signatures, delivery logs and configurable retries for sending, contact and domain events.',
  },
  {
    icon: <KeyRoundedIcon />,
    title: 'Keys and rate limits',
    body: 'Hashed API keys, sending-only scope, per-domain restrictions, idempotency keys and a per-key request budget.',
  },
  {
    icon: <MarkEmailReadRoundedIcon />,
    title: 'Attachments and downloads',
    body: 'Base64 or remote-URL attachments, stored with the message and served through signed, expiring download links.',
  },
  {
    icon: <CloudQueueRoundedIcon />,
    title: 'Your infrastructure',
    body: 'No vendor account, no per-email billing, no data leaving your network. Deploy it on a single box behind your proxy.',
  },
  {
    icon: <BoltRoundedIcon />,
    title: 'Operational dashboard',
    body: 'Message timeline, relay health, audience management, broadcast stats and request logs in one place.',
  },
]

const REQUIREMENTS = ['Node.js 24.22+', 'MongoDB 8', 'Any SMTP relay', 'No external queue']

export const dynamic = 'force-dynamic'

export default function LandingPage() {
  const appUrl = getAppUrl()
  const host = appUrl.replace(/^https?:\/\//, '')

  const snippet = `curl -X POST ${appUrl}/emails \\
  -H "Authorization: Bearer re_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Acme <hello@acme.com>",
    "to": "customer@example.com",
    "subject": "Your receipt",
    "html": "<p>Thanks for your order.</p>"
  }'`

  const install = `# 1. MongoDB
docker run -d --name mailyard-mongo -p 127.0.0.1:27017:27017 \\
  -v mailyard-data:/data/db mongo:8.0

# 2. Application
npm ci
cp .env.example .env    # DATABASE_URI, PAYLOAD_SECRET, SMTP_HOST…
npm run build
npm start`

  return (
    <Box>
      <SiteHeader active="home" />

      <Container maxWidth="lg" sx={{ pt: { xs: 6, md: 9 }, pb: { xs: 6, md: 8 } }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: '1fr', md: 'minmax(0, 1.05fr) minmax(0, 0.95fr)' },
            gap: { xs: 5, md: 6 },
            alignItems: 'center',
          }}
        >
          <Box>
            <Chip
              label="Self-hosted · your infrastructure"
              size="small"
              sx={{ mb: 3, color: 'primary.main', borderColor: 'rgba(201,247,90,0.35)' }}
            />
            <Typography component="h1" variant="h1">
              Email infrastructure
              <Box component="span" sx={{ color: 'primary.main' }}> you run yourself.</Box>
            </Typography>
            <Typography variant="body1" color="text.secondary" sx={{ mt: 2.5, maxWidth: 540, fontSize: '1rem' }}>
              Mailyard is a complete transactional email API, dashboard and admin panel. Keep the
              core Resend-compatible endpoints your code already calls, and hand every message to the SMTP
              relay you trust.
            </Typography>

            <Stack direction="row" spacing={1.5} sx={{ mt: 4, flexWrap: 'wrap', gap: 1.5 }}>
              <LinkButton href="/admin" variant="contained" size="large" endIcon={<ArrowForwardRoundedIcon />}>
                Open the admin panel
              </LinkButton>
              <LinkButton href="/docs" variant="outlined" size="large">
                Read the API docs
              </LinkButton>
            </Stack>

            <Stack direction="row" spacing={2.5} sx={{ mt: 4, flexWrap: 'wrap', rowGap: 1 }}>
              {['SMTP relay', 'Payload CMS', 'MongoDB', 'Open API'].map((item) => (
                <Stack key={item} direction="row" spacing={0.5} sx={{ alignItems: 'center' }}>
                  <CheckRoundedIcon sx={{ fontSize: 15, color: 'primary.main' }} />
                  <Typography variant="caption" color="text.secondary">
                    {item}
                  </Typography>
                </Stack>
              ))}
            </Stack>
          </Box>

          <Paper sx={{ p: { xs: 2, sm: 2.5 }, bgcolor: '#0a0a0f', minWidth: 0, maxWidth: '100%' }}>
            <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 1 }}>
              <Box sx={{ width: 8, height: 8, borderRadius: '50%', bgcolor: 'success.main' }} />
              <Typography variant="caption" sx={{ fontFamily: 'monospace', color: 'text.secondary' }}>
                {host}
              </Typography>
              <Box sx={{ flex: 1 }} />
              <Chip label="200 OK" size="small" color="success" variant="outlined" />
            </Stack>
            <CodeBlock title="POST /emails" code={snippet} />
            <Box
              component="pre"
              sx={{
                m: 0,
                p: 1.75,
                borderRadius: 2,
                bgcolor: 'rgba(94,224,160,0.05)',
                border: '1px solid rgba(94,224,160,0.18)',
                fontSize: '0.75rem',
                fontFamily: 'monospace',
                color: '#a9f5cf',
                overflowX: 'auto',
              }}
            >
              {`{ "id": "49a3999c-0ce1-4ea6-a3c4…" }`}
            </Box>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 1.5 }}>
              Handed to smtp.relay.internal:587 · status queued
            </Typography>
          </Paper>
        </Box>
      </Container>

      <Container maxWidth="lg" sx={{ py: { xs: 5, md: 7 } }}>
        <Stack spacing={1.5} sx={{ mb: 4 }}>
          <Typography variant="overline" color="primary.main">
            API surface
          </Typography>
          <Typography variant="h2">Everything a sending integration needs</Typography>
          <Typography color="text.secondary" sx={{ maxWidth: 620 }}>
            Sending, scheduling, attachments, domains, audiences, broadcasts, webhooks and scoped keys
            — all returning Resend-shaped JSON.
          </Typography>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 1.5 }}>
          {ENDPOINTS.map((endpoint) => (
            <Paper key={endpoint.path} sx={{ p: 2, bgcolor: 'rgba(255,255,255,0.015)' }}>
              <Stack direction="row" spacing={1} sx={{ alignItems: 'center', mb: 0.75 }}>
                <Chip
                  label={endpoint.method}
                  size="small"
                  color={endpoint.method === 'POST' ? 'primary' : 'default'}
                  variant="outlined"
                  sx={{ fontFamily: 'monospace', fontSize: '0.62rem' }}
                />
                <Typography sx={{ fontFamily: 'monospace', fontSize: '0.76rem' }}>{endpoint.path}</Typography>
              </Stack>
              <Typography variant="body2" color="text.secondary">
                {endpoint.desc}
              </Typography>
            </Paper>
          ))}
        </Box>
      </Container>

      <Divider />

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 8 } }}>
        <Stack spacing={1.5} sx={{ mb: 4 }}>
          <Typography variant="overline" color="primary.main">
            Architecture
          </Typography>
          <Typography variant="h2">Three moving parts, no vendor in the middle</Typography>
        </Stack>

        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', md: 'repeat(3, 1fr)' }, gap: 2 }}>
          {[
            {
              num: '01',
              title: 'Connect a relay',
              body: 'Add host, port and credentials once for the workspace, or per domain. Verification is a live SMTP handshake, not a DNS wait.',
            },
            {
              num: '02',
              title: 'Create a key and a domain',
              body: 'Keys are hashed at rest and can be limited to sending or to a single domain. Domains carry their own relay configuration.',
            },
            {
              num: '03',
              title: 'Call the API',
              body: 'Use curl or the official Resend SDK with baseUrl set to your instance. Every send is persisted before it is handed off.',
            },
          ].map((step) => (
            <Paper key={step.num} sx={{ p: 3 }}>
              <Typography sx={{ fontFamily: 'monospace', color: 'primary.main', fontSize: '0.75rem', mb: 1.5 }}>
                {step.num}
              </Typography>
              <Typography variant="h3" sx={{ mb: 1 }}>
                {step.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {step.body}
              </Typography>
            </Paper>
          ))}
        </Box>
      </Container>

      <Divider />

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 8 } }}>
        <Stack spacing={1.5} sx={{ mb: 4 }}>
          <Typography variant="overline" color="primary.main">
            Capabilities
          </Typography>
          <Typography variant="h2">Built for operators, not just demos</Typography>
        </Stack>
        <Box sx={{ display: 'grid', gridTemplateColumns: { xs: '1fr', sm: '1fr 1fr', lg: 'repeat(3, 1fr)' }, gap: 2 }}>
          {FEATURES.map((feature) => (
            <Paper key={feature.title} sx={{ p: 2.75 }}>
              <Box
                sx={{
                  width: 36,
                  height: 36,
                  borderRadius: 2,
                  display: 'grid',
                  placeItems: 'center',
                  color: 'primary.main',
                  border: '1px solid rgba(201,247,90,0.22)',
                  bgcolor: 'rgba(201,247,90,0.06)',
                  mb: 1.75,
                  '& svg': { fontSize: 19 },
                }}
              >
                {feature.icon}
              </Box>
              <Typography variant="h3" sx={{ fontSize: '0.95rem', mb: 0.75 }}>
                {feature.title}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {feature.body}
              </Typography>
            </Paper>
          ))}
        </Box>
      </Container>

      <Divider />

      <Container maxWidth="lg" sx={{ py: { xs: 6, md: 8 } }}>
        <Box
          sx={{
            display: 'grid',
            gridTemplateColumns: { xs: 'minmax(0, 1fr)', md: 'minmax(0, 0.85fr) minmax(0, 1.15fr)' },
            gap: { xs: 4, md: 6 },
            alignItems: 'start',
          }}
        >
          <Box sx={{ minWidth: 0 }}>
            <Typography variant="overline" color="primary.main">
              Self-hosting
            </Typography>
            <Typography variant="h2" sx={{ mt: 1.5 }}>
              One server, one database, your relay.
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 2, maxWidth: 480 }}>
              Mailyard ships as a Next.js application with Payload CMS. MongoDB is the only database;
              your SMTP relay is the other external dependency. Put it behind your reverse proxy,
              terminate TLS there, and keep the admin panel private.
            </Typography>
            <Stack direction="row" spacing={1} sx={{ mt: 3, flexWrap: 'wrap', gap: 1 }}>
              {REQUIREMENTS.map((item) => (
                <Chip key={item} label={item} size="small" />
              ))}
            </Stack>
            <Typography variant="caption" color="text.secondary" sx={{ display: 'block', mt: 3, lineHeight: 1.7 }}>
              First boot creates the workspace admin at /admin. Accounts are admin-created — there is no
              public signup. Set PAYLOAD_SECRET before going live.
            </Typography>
          </Box>
          <Box sx={{ minWidth: 0 }}>
            <CodeBlock title="Install" code={install} />
            <LinkButton href="/docs#self-hosting" variant="text" endIcon={<ArrowForwardRoundedIcon />} sx={{ mt: 0.5 }}>
              Full deployment guide
            </LinkButton>
          </Box>
        </Box>
      </Container>

      <Container maxWidth="lg" sx={{ pb: { xs: 6, md: 9 } }}>
        <Paper
          sx={{
            p: { xs: 3, md: 5 },
            display: 'flex',
            flexDirection: { xs: 'column', md: 'row' },
            alignItems: { md: 'center' },
            gap: 3,
            justifyContent: 'space-between',
            background:
              'radial-gradient(120% 160% at 0% 0%, rgba(201,247,90,0.12), transparent 55%), #0b0b11',
          }}
        >
          <Box>
            <Typography variant="h2" sx={{ fontSize: { xs: '1.5rem', md: '1.9rem' } }}>
              Take the API you already use in-house.
            </Typography>
            <Typography color="text.secondary" sx={{ mt: 1, maxWidth: 560 }}>
              The core endpoints, the same SDK, your database and your relay. Start in the admin panel or read
              the reference first.
            </Typography>
          </Box>
          <Stack direction="row" spacing={1.5} sx={{ flexShrink: 0, flexWrap: 'wrap', gap: 1.5 }}>
            <LinkButton href="/admin" variant="contained" size="large">
              Open admin panel
            </LinkButton>
            <LinkButton href="/docs" variant="outlined" size="large">
              API reference
            </LinkButton>
          </Stack>
        </Paper>
      </Container>

      <SiteFooter />
    </Box>
  )
}