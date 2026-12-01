import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'

export const Broadcasts: CollectionConfig = {
  slug: 'broadcasts',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'audience', 'status', 'createdAt'],
    group: 'Audience',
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
    { name: 'name', type: 'text', required: true },
    { name: 'audience', type: 'relationship', relationTo: 'audiences', index: true },
    { name: 'from', type: 'text' },
    { name: 'subject', type: 'text' },
    { name: 'preview_text', type: 'text' },
    { name: 'reply_to', type: 'text', hasMany: true },
    { name: 'html', type: 'textarea', maxLength: 5_000_000, admin: { rows: 14 } },
    { name: 'text', type: 'textarea', maxLength: 5_000_000, admin: { rows: 6 } },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'draft',
      options: [
        { label: 'Draft', value: 'draft' },
        { label: 'Queued', value: 'queued' },
        { label: 'Sending', value: 'sending' },
        { label: 'Sent', value: 'sent' },
        { label: 'Canceled', value: 'canceled' },
        { label: 'Failed', value: 'failed' },
      ],
      admin: { position: 'sidebar' },
    },
    { name: 'scheduledAt', type: 'date' },
    { name: 'sentAt', type: 'date' },
    {
      name: 'stats',
      type: 'group',
      fields: [
        { name: 'recipients', type: 'number', defaultValue: 0 },
        { name: 'sent', type: 'number', defaultValue: 0 },
        { name: 'failed', type: 'number', defaultValue: 0 },
      ],
    },
    { name: 'error', type: 'text' },
  ],
  hooks: {
    beforeValidate: [({ data }) => ensureResendId(data)],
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
