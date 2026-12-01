import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'

export const Webhooks: CollectionConfig = {
  slug: 'webhooks',
  admin: {
    useAsTitle: 'endpoint',
    defaultColumns: ['endpoint', 'events', 'status', 'createdAt'],
    group: 'Developer',
    description:
      'Register webhooks in the Operations console: the signing secret is shown only once.',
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
    { name: 'endpoint', type: 'text', required: true },
    { name: 'events', type: 'text', hasMany: true, required: true },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'enabled',
      options: [
        { label: 'Enabled', value: 'enabled' },
        { label: 'Disabled', value: 'disabled' },
      ],
      admin: { position: 'sidebar' },
    },
    {
      name: 'signingSecret',
      type: 'text',
      required: true,
      access: { read: () => false },
      admin: { hidden: true },
    },
    { name: 'description', type: 'text' },
    { name: 'lastTriggeredAt', type: 'date' },
  ],
  hooks: {
    beforeValidate: [({ data }) => ensureResendId(data)],
  },
  timestamps: true,
  access: {
    read: adminOnly,
    // The signing secret is only shown once, so creation goes through /admin/webhooks/new.
    create: () => false,
    update: adminOnly,
    delete: adminOnly,
  },
  versions: false,
  authorship: false,
}
