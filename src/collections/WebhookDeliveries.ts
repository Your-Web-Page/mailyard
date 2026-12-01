import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'

export const WebhookDeliveries: CollectionConfig = {
  slug: 'webhook-deliveries',
  admin: {
    useAsTitle: 'eventType',
    defaultColumns: ['eventType', 'webhook', 'status', 'responseStatus', 'createdAt'],
    group: 'Developer',
  },
  fields: [
    {
      name: 'webhook',
      type: 'relationship',
      relationTo: 'webhooks',
      required: true,
      index: true,
    },
    { name: 'eventId', type: 'text', index: true },
    { name: 'eventType', type: 'text', required: true, index: true },
    { name: 'payload', type: 'json' },
    {
      name: 'status',
      type: 'select',
      required: true,
      defaultValue: 'pending',
      options: [
        { label: 'Pending', value: 'pending' },
        { label: 'Success', value: 'success' },
        { label: 'Failed', value: 'failed' },
      ],
    },
    { name: 'responseStatus', type: 'number' },
    { name: 'responseBody', type: 'textarea', maxLength: 10_000 },
    { name: 'attempts', type: 'number', defaultValue: 1 },
    { name: 'error', type: 'text' },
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
