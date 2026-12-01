import { ValidationError, type CollectionConfig } from 'payload'

import { adminOnly } from '@/lib/access'
import { ensureResendId } from '@/lib/collection-ids'
import { isValidEmail } from '@/lib/utils'

export const Contacts: CollectionConfig = {
  slug: 'contacts',
  admin: {
    useAsTitle: 'email',
    defaultColumns: ['email', 'first_name', 'last_name', 'audience', 'unsubscribed'],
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
    {
      name: 'audience',
      type: 'relationship',
      relationTo: 'audiences',
      required: true,
      index: true,
    },
    {
      name: 'email',
      type: 'text',
      required: true,
      index: true,
      validate: (value: string | null | undefined) =>
        (typeof value === 'string' && isValidEmail(value.trim())) ||
        'Enter a valid email address.',
    },
    { name: 'first_name', type: 'text' },
    { name: 'last_name', type: 'text' },
    { name: 'unsubscribed', type: 'checkbox', defaultValue: false },
    {
      name: 'properties',
      type: 'json',
      admin: { description: 'Arbitrary key/value data attached to the contact.' },
    },
  ],
  hooks: {
    beforeValidate: [
      async ({ data, operation, req }) => {
        const next = ensureResendId(data)
        if (typeof next.email === 'string') next.email = next.email.trim().toLowerCase()

        if (operation === 'create' && next.email && next.audience) {
          const audienceId =
            typeof next.audience === 'object' ? next.audience?.id : next.audience
          if (audienceId) {
            const existing = await req.payload.find({
              collection: 'contacts',
              where: {
                and: [
                  { audience: { equals: audienceId } },
                  { email: { equals: next.email } },
                ],
              },
              limit: 1,
              depth: 0,
              overrideAccess: true,
            })
            if (existing.docs.length) {
              throw new ValidationError({
                collection: 'contacts',
                errors: [
                  {
                    path: 'email',
                    message: 'A contact with this email already exists in that audience.',
                  },
                ],
                req,
              })
            }
          }
        }

        return next
      },
    ],
    afterChange: [
      async ({ doc, operation, req }) => {
        const { emitCollectionEvent } = await import('@/lib/collection-events')
        await emitCollectionEvent(
          req.payload,
          'contact',
          operation === 'create' ? 'created' : 'updated',
          doc as Record<string, any>,
        )
      },
    ],
    afterDelete: [
      async ({ doc, req }) => {
        const { emitCollectionEvent } = await import('@/lib/collection-events')
        await emitCollectionEvent(req.payload, 'contact', 'deleted', doc as Record<string, any>)
      },
    ],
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
