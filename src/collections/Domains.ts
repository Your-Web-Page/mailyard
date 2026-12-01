import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'
import { isValidDomainName, normalizeDomainName } from '@/lib/domains'

export const Domains: CollectionConfig = {
  slug: 'domains',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'status', 'createdAt'],
    group: 'Sending',
  },
  fields: [
    {
      name: 'resendId',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { readOnly: true, position: 'sidebar' },
    },
    {
      name: 'name',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      admin: { description: 'The domain you send from, e.g. `acme.com`.' },
      validate: (value: string | null | undefined) =>
        isValidDomainName(String(value ?? '')) || 'Enter a valid domain, e.g. acme.com.',
    },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'not_started',
      options: [
        { label: 'Not started', value: 'not_started' },
        { label: 'Pending', value: 'pending' },
        { label: 'Verified', value: 'verified' },
        { label: 'Partially verified', value: 'partially_verified' },
        { label: 'Partially failed', value: 'partially_failed' },
        { label: 'Failed', value: 'failed' },
      ],
      admin: {
        position: 'sidebar',
        description:
          'Native-created domains start unverified. Save, then verify the relay in the Operations console.',
      },
    },
    {
      name: 'region',
      type: 'text',
      defaultValue: 'us-east-1',
      admin: { position: 'sidebar' },
    },
    {
      name: 'capabilities',
      type: 'group',
      fields: [
        {
          name: 'sending',
          type: 'select',
          defaultValue: 'enabled',
          options: [
            { label: 'Enabled', value: 'enabled' },
            { label: 'Disabled', value: 'disabled' },
          ],
        },
        {
          name: 'receiving',
          type: 'select',
          defaultValue: 'disabled',
          options: [
            { label: 'Enabled', value: 'enabled' },
            { label: 'Disabled', value: 'disabled' },
          ],
        },
      ],
    },
    {
      name: 'smtp',
      type: 'group',
      label: 'SMTP relay',
      admin: {
        description:
          'Mail for this domain is handed to this SMTP server. No DNS records are required.',
      },
      fields: [
        { name: 'enabled', type: 'checkbox', defaultValue: false },
        { name: 'host', type: 'text' },
        { name: 'port', type: 'number', defaultValue: 587, min: 1, max: 65535 },
        { name: 'secure', type: 'checkbox', defaultValue: false },
        { name: 'username', type: 'text' },
        {
          name: 'password',
          type: 'text',
          access: { read: () => false },
          admin: { description: 'Never returned by the API.' },
        },
        { name: 'fromEmail', type: 'text', admin: { description: 'Default sender for this domain.' } },
        { name: 'fromName', type: 'text' },
      ],
    },
    {
      name: 'records',
      type: 'array',
      label: 'DNS records',
      admin: { description: 'Shown for parity with Resend. Not needed when an SMTP relay is set.' },
      fields: [
        { name: 'record', type: 'text' },
        { name: 'name', type: 'text' },
        { name: 'value', type: 'text' },
        { name: 'type', type: 'text' },
        { name: 'ttl', type: 'text' },
        { name: 'priority', type: 'number' },
        {
          name: 'status',
          type: 'select',
          defaultValue: 'pending',
          options: [
            { label: 'Pending', value: 'pending' },
            { label: 'Verified', value: 'verified' },
            { label: 'Failed', value: 'failed' },
          ],
        },
      ],
    },
    { name: 'lastVerifiedAt', type: 'date', admin: { position: 'sidebar' } },
    { name: 'error', type: 'text', admin: { readOnly: true } },
  ],
  hooks: {
    beforeValidate: [
      ({ data }) => {
        const next = ensureResendId(data)
        if (typeof next.name === 'string') next.name = normalizeDomainName(next.name)
        return next
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        const { emitCollectionEvent } = await import('@/lib/collection-events')
        await emitCollectionEvent(
          req.payload,
          'domain',
          operation === 'create' ? 'created' : 'updated',
          doc as Record<string, any>,
        )
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        const { emitCollectionEvent } = await import('@/lib/collection-events')
        await emitCollectionEvent(req.payload, 'domain', 'deleted', doc as Record<string, any>)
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
