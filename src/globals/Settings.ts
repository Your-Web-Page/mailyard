import type { GlobalConfig } from 'payload'

import { adminOnly } from '@/lib/access'

export const Settings: GlobalConfig = {
  slug: 'settings',
  label: 'SMTP & sending',
  admin: { group: 'Configuration' },
  access: {
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'smtp',
      type: 'group',
      label: 'Legacy workspace relay (deprecated)',
      admin: {
        description:
          'Used only when no SMTP server has been added under Configuration → Smtp servers. Add relays there instead: they can be edited, tested and picked per domain without a redeploy.',
      },
      fields: [
        { name: 'host', type: 'text' },
        { name: 'port', type: 'number', defaultValue: 587, min: 1, max: 65535 },
        { name: 'secure', type: 'checkbox', defaultValue: false, label: 'Use implicit TLS (port 465)' },
        { name: 'username', type: 'text' },
        {
          name: 'password',
          type: 'text',
          access: { read: () => false },
          admin: { description: 'Never returned by the API.' },
        },
        { name: 'fromEmail', type: 'text', label: 'Default from address' },
        { name: 'fromName', type: 'text', label: 'Default from name' },
      ],
    },
    {
      name: 'relaxDomainCheck',
      type: 'checkbox',
      defaultValue: false,
      label: 'Allow sending from unverified domains',
      admin: {
        description:
          'When off, the `from` domain must exist under Domains and be verified — exactly like Resend.',
      },
    },
    {
      name: 'rateLimitPerSecond',
      type: 'number',
      defaultValue: 10,
      min: 1,
      max: 1000,
      label: 'API requests per second per key',
    },
    {
      name: 'webhookRetries',
      type: 'number',
      defaultValue: 2,
      min: 0,
      max: 5,
      label: 'Webhook retry attempts',
    },
  ],
  versions: false,
  authorship: false,
}
