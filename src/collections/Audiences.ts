import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'

export const Audiences: CollectionConfig = {
  slug: 'audiences',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'createdAt'],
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
