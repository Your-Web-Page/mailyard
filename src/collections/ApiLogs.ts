import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'

export const ApiLogs: CollectionConfig = {
  slug: 'api-logs',
  admin: {
    useAsTitle: 'endpoint',
    defaultColumns: ['method', 'endpoint', 'statusCode', 'createdAt'],
    group: 'Developer',
  },
  fields: [
    { name: 'requestId', type: 'text', index: true },
    { name: 'method', type: 'text', required: true },
    { name: 'endpoint', type: 'text', required: true, index: true },
    { name: 'statusCode', type: 'number', required: true },
    { name: 'apiKeyName', type: 'text' },
    { name: 'userAgent', type: 'text' },
    { name: 'durationMs', type: 'number' },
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
