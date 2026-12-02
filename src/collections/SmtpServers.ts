import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { verifySmtpServerRecord } from '@/lib/domains'
import { smtpConfigFromFields } from '@/lib/smtp'

export const SmtpServers: CollectionConfig = {
  slug: 'smtp-servers',
  labels: { singular: 'SMTP server', plural: 'SMTP servers' },
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'host', 'port', 'status', 'sentCount', 'default', 'enabled'],
    group: 'Configuration',
    description:
      "Every relay this workspace can send through. Mail from a domain goes through that domain's own server when it has one, otherwise through the default server. No restart or environment change is needed to add one.",
  },
  fields: [
    {
      name: 'name',
      type: 'text',
      required: true,
      admin: {
        description: 'Shown next to every message this server delivers, e.g. `Mailgun EU`.',
      },
    },
    {
      name: 'enabled',
      type: 'checkbox',
      defaultValue: true,
      admin: {
        description: 'Disabled servers are never chosen. Existing domains pointing at them fail to send.',
      },
    },
    {
      name: 'default',
      type: 'checkbox',
      defaultValue: false,
      admin: {
        description:
          'The fallback server for domains without their own relay. Only one server is the default; saving this one clears the others.',
      },
    },
    {
      name: 'host',
      type: 'text',
      required: true,
      admin: { description: 'Relay hostname, e.g. `smtp.postmarkapp.com` or `[10.0.0.5]` for an IP.' },
    },
    {
      name: 'port',
      type: 'number',
      required: true,
      defaultValue: 587,
      min: 1,
      max: 65535,
    },
    {
      name: 'secure',
      type: 'checkbox',
      defaultValue: false,
      label: 'Use implicit TLS (port 465)',
    },
    {
      name: 'username',
      type: 'text',
      admin: { description: 'Leave empty for a relay that accepts mail without authentication.' },
    },
    {
      name: 'password',
      type: 'text',
      access: { read: () => false },
      admin: { description: 'Never returned by the API. Leave empty to keep the saved password.' },
    },
    {
      name: 'fromEmail',
      type: 'text',
      label: 'Fallback from address',
      admin: {
        description:
          'Used by admin mail (invites, password resets) and by the Send screen. Sending from other addresses of a verified domain needs no change here.',
      },
    },
    {
      name: 'fromName',
      type: 'text',
      label: 'Fallback from name',
    },
    {
      name: 'status',
      type: 'select',
      defaultValue: 'unverified',
      options: [
        { label: 'Unverified', value: 'unverified' },
        { label: 'Verified', value: 'verified' },
        { label: 'Failed', value: 'failed' },
      ],
      admin: {
        position: 'sidebar',
        description: 'Result of the connection test run when the server is saved, and again whenever its host or port changes.',
      },
    },
    { name: 'lastCheckedAt', type: 'date', admin: { position: 'sidebar' } },
    { name: 'lastError', type: 'text', admin: { readOnly: true } },
    { name: 'sentCount', type: 'number', defaultValue: 0, admin: { position: 'sidebar', readOnly: true } },
    { name: 'lastSentAt', type: 'date', admin: { position: 'sidebar', readOnly: true } },
  ],
  hooks: {
    beforeChange: [
      async ({ data, originalDoc, operation, req }) => {
        const next = { ...data }

        // A password the browser cannot read comes back empty; keep the stored one
        // unless the editor typed a replacement.
        if (operation === 'update' && !next.password && originalDoc?.password) {
          next.password = originalDoc.password
        }

        // Exactly one default: promote this one and demote the rest.
        if (next.default) {
          const others = await req.payload.find({
            collection: 'smtp-servers',
            where: {
              default: { equals: true },
              ...(originalDoc?.id ? { id: { not_equals: originalDoc.id } } : {}),
            },
            limit: 100,
            depth: 0,
            overrideAccess: true,
          })
          for (const other of others.docs) {
            await req.payload.update({
              collection: 'smtp-servers',
              id: other.id,
              data: { default: false },
              overrideAccess: true,
            })
          }
        }

        // Pointing a server somewhere else starts it unverified again.
        const config = smtpConfigFromFields({ ...originalDoc, ...next }, 'server')
        const previous = smtpConfigFromFields(originalDoc, 'server')
        if (config && previous && (config.host !== previous.host || config.port !== previous.port)) {
          next.status = 'unverified'
          next.lastCheckedAt = null
          next.lastError = null
        }

        return next
      },
    ],
    beforeDelete: [
      async ({ id, req }) => {
        // Domains pointing at a deleted server fall back to the default, but their
        // stored choice would then fail validation on the next save.
        const linked = await req.payload.find({
          collection: 'domains',
          where: { smtpServer: { equals: id } },
          limit: 100,
          depth: 0,
          overrideAccess: true,
        })
        for (const domain of linked.docs) {
          await req.payload.update({
            collection: 'domains',
            id: domain.id,
            data: { smtpServer: null },
            overrideAccess: true,
          })
        }
      },
    ],
    afterChange: [
      async ({ doc, previousDoc, req, context }) => {
        if (context?.skipSmtpCheck) return
        // Storing the check result is itself an update, so only check idle records
        // or a changed relay — otherwise the hook would call the same record forever.
        const now = smtpConfigFromFields(doc as Record<string, any>, 'server')?.label
        const before = smtpConfigFromFields(previousDoc as Record<string, any>, 'server')?.label
        const isNew = !previousDoc
        const relayChanged = Boolean(now && before && now !== before)
        const stale = !doc.lastCheckedAt
        if (!isNew && !relayChanged && !stale) return
        await verifySmtpServerRecord(req.payload, doc as Record<string, any>)
      },
    ],
  },
  timestamps: true,
  access: {
    read: adminOnly,
    create: adminOnly,
    update: adminOnly,
    delete: adminOnly,
  },
  versions: false,
  authorship: false,
}
