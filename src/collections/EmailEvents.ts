import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'

export const EmailEvents: CollectionConfig = {
  slug: 'email-events',
  admin: {
    useAsTitle: 'type',
    defaultColumns: ['type', 'email', 'createdAt'],
    group: 'Sending',
  },
  fields: [
    {
      name: 'email',
      type: 'relationship',
      relationTo: 'emails',
      required: true,
      index: true,
    },
    { name: 'type', type: 'text', required: true, index: true },
    { name: 'message', type: 'text' },
    { name: 'data', type: 'json' },
  ],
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
