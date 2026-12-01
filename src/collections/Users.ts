import type { CollectionConfig } from 'payload'

import { adminOnly, adminOnlyField, adminOrSelf } from '@/lib/access'

export const Users: CollectionConfig = {
  slug: 'users',
  auth: {
    // Stateless JWTs suit a single-tenant, self-hosted workspace. Tokens live seven
    // days; rotating PAYLOAD_SECRET revokes every session at once.
    useSessions: false,
    tokenExpiration: 60 * 60 * 24 * 7,
    maxLoginAttempts: 8,
    lockTime: 10 * 60 * 1000,
  },
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'name', 'role', 'createdAt'],
  },
  fields: [
    { name: 'name', type: 'text' },
    {
      name: 'role',
      type: 'select',
      defaultValue: 'admin',
      options: [
        { label: 'Admin', value: 'admin' },
        { label: 'Member', value: 'member' },
      ],
      admin: { position: 'sidebar' },
      access: { create: adminOnlyField, update: adminOnlyField },
    },
  ],
  access: {
    read: adminOrSelf,
    create: adminOnly,
    update: adminOrSelf,
    delete: adminOnly,
  },
  versions: false,
  authorship: false,
}
