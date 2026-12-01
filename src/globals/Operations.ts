import type { GlobalConfig } from 'payload'

import { adminOnly } from '@/lib/access'

/**
 * A real Payload global for workspace operations. The custom console lives here
 * instead of being injected into collection edit sidebars, so the collection
 * screens stay native and the actions have one predictable home.
 */
export const Operations: GlobalConfig = {
  slug: 'operations',
  label: 'Operations',
  admin: {
    group: 'Operations',
    description:
      'Verify sending domains and send draft broadcasts without opening each record.',
  },
  access: {
    read: adminOnly,
    update: adminOnly,
  },
  fields: [
    {
      name: 'console',
      type: 'ui',
      admin: {
        components: {
          Field: '/components/admin/OperationsConsole#OperationsConsole',
        },
      },
    },
  ],
  versions: false,
  authorship: false,
}
