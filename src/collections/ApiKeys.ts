import type { CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'

export const ApiKeys: CollectionConfig = {
  slug: 'api-keys',
  admin: {
    useAsTitle: 'name',
    defaultColumns: ['name', 'preview', 'permission', 'lastUsedAt', 'createdAt'],
    group: 'Developer',
    description:
      'Create keys in the Operations console: the full token is shown only once and never stored.',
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
    {
      name: 'tokenHash',
      type: 'text',
      required: true,
      unique: true,
      index: true,
      access: { read: () => false },
      admin: { hidden: true },
    },
    {
      name: 'preview',
      type: 'text',
      admin: { readOnly: true, description: 'First characters of the token, for identification.' },
    },
    {
      name: 'permission',
      type: 'select',
      required: true,
      defaultValue: 'full_access',
      options: [
        { label: 'Full access', value: 'full_access' },
        { label: 'Sending access', value: 'sending_access' },
      ],
    },
    {
      name: 'domain',
      type: 'relationship',
      relationTo: 'domains',
      admin: { description: 'When set, sending access keys may only send from this domain.' },
    },
    { name: 'lastUsedAt', type: 'date', admin: { position: 'sidebar' } },
  ],
  hooks: {
    // The native create form cannot know the API identifier; fill it in.
    beforeValidate: [({ data }) => ensureResendId(data)],
  },
  timestamps: true,
  access: {
    read: adminOnly,
    // Keys need a one-time raw token, so creation goes through /admin/api-keys/new.
    create: () => false,
    update: adminOnly,
    delete: adminOnly,
  },
  versions: false,
  authorship: false,
}
