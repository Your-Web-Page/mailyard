import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { mongooseAdapter } from '@payloadcms/db-mongodb'
import { nodemailerAdapter } from '@payloadcms/email-nodemailer'
import { lexicalEditor } from '@payloadcms/richtext-lexical'
import { buildConfig } from 'payload'

import { ApiKeys } from '@/collections/ApiKeys'
import { ApiLogs } from '@/collections/ApiLogs'
import { Audiences } from '@/collections/Audiences'
import { Broadcasts } from '@/collections/Broadcasts'
import { Contacts } from '@/collections/Contacts'
import { Domains } from '@/collections/Domains'
import { EmailEvents } from '@/collections/EmailEvents'
import { Emails } from '@/collections/Emails'
import { Users } from '@/collections/Users'
import { WebhookDeliveries } from '@/collections/WebhookDeliveries'
import { Webhooks } from '@/collections/Webhooks'
import { Operations } from '@/globals/Operations'
import { Settings } from '@/globals/Settings'
import { getAppUrl } from '@/lib/env'

const filename = fileURLToPath(import.meta.url)
const dirname = path.dirname(filename)

const smtpHost = process.env.SMTP_HOST
const payloadSecret = process.env.PAYLOAD_SECRET

// A forged session token is worse than a failed boot, so production must be explicit.
if (!payloadSecret && process.env.NODE_ENV === 'production') {
  throw new Error('PAYLOAD_SECRET is required in production. Generate one with `openssl rand -hex 32`.')
}

/** Payload's own auth mail (invites, password resets) uses the same relay. */
const email = smtpHost
  ? nodemailerAdapter({
      defaultFromAddress: process.env.SMTP_FROM_EMAIL || 'no-reply@localhost',
      defaultFromName: process.env.SMTP_FROM_NAME || 'Mailyard',
      transportOptions: {
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS || '' }
          : undefined,
      },
    })
  : undefined

export default buildConfig({
  admin: {
    user: Users.slug,
    importMap: { baseDir: path.resolve(dirname) },
    // Payload otherwise requests a Gravatar for the signed-in user, which is a
    // third-party call the CSP blocks and a self-hosted app should not make.
    avatar: 'default',
    components: {
      // The product dashboard lives inside the admin panel: /admin is the
      // operations overview, /admin/send is the compose screen, and every
      // collection/global gets Payload's native list and edit views.
      views: {
        dashboard: { Component: '/components/admin/Dashboard#Dashboard' },
        sendEmail: {
          Component: '/components/admin/SendView#SendView',
          path: '/send',
          meta: { title: 'Send email' },
        },
        newApiKey: {
          Component: '/components/admin/ApiKeyCreateView#ApiKeyCreateView',
          path: '/api-keys/new',
          meta: { title: 'New API key' },
        },
        newWebhook: {
          Component: '/components/admin/WebhookCreateView#WebhookCreateView',
          path: '/webhooks/new',
          meta: { title: 'New webhook' },
        },
      },
      graphics: {
        Logo: '/components/admin/Logo#Logo',
        Icon: '/components/admin/Icon#Icon',
      },
    },
    meta: {
      titleSuffix: ' — Mailyard',
      description: 'Resend-compatible email infrastructure on your own SMTP relay.',
    },
  },
  collections: [
    Users,
    Domains,
    Emails,
    EmailEvents,
    ApiKeys,
    Audiences,
    Contacts,
    Broadcasts,
    Webhooks,
    WebhookDeliveries,
    ApiLogs,
  ],
  globals: [Operations, Settings],
  editor: lexicalEditor(),
  ...(email ? { email } : {}),
  secret: payloadSecret || 'mailyard-insecure-development-secret',
  // Read at runtime so one container image works for any domain. This origin is
  // also Payload's CSRF allowlist entry for the admin and REST routes.
  serverURL: getAppUrl(),
  typescript: { outputFile: path.resolve(dirname, 'payload-types.ts') },
  db: mongooseAdapter({
    url: process.env.DATABASE_URI || 'mongodb://127.0.0.1:27020/mailyard',
  }),
  telemetry: false,
  onInit: async (payload) => {
    const { seed } = await import('@/lib/seed')
    await seed(payload)
  },
})
