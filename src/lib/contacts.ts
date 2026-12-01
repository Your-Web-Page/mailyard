import type { Payload } from 'payload'

import { ApiError, notFound } from './api/errors'
import { newId } from './crypto'
import { isValidEmail } from './utils'

export type ContactInput = {
  audience_id?: string
  email?: string
  first_name?: string
  last_name?: string
  unsubscribed?: boolean
  properties?: Record<string, unknown>
}

/**
 * Creates a contact, or refreshes the existing one when the same address is
 * already in the audience (Resend's dashboard behaves the same way).
 */
export async function createContactRecord(
  payload: Payload,
  audience: Record<string, any>,
  input: ContactInput,
) {
  const email = String(input.email ?? '').trim().toLowerCase()
  if (!email) throw new ApiError(422, 'missing_required_field', 'Missing `email` field')
  if (!isValidEmail(email)) throw new ApiError(422, 'validation_error', 'Invalid `email` field.')

  const existing = await payload.find({
    collection: 'contacts',
    where: {
      and: [{ audience: { equals: audience.id } }, { email: { equals: email } }],
    },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })

  const data = {
    first_name: input.first_name ?? '',
    last_name: input.last_name ?? '',
    unsubscribed: Boolean(input.unsubscribed),
    properties: input.properties ?? {},
  }

  if (existing.docs[0]) {
    const doc = await payload.update({
      collection: 'contacts',
      id: existing.docs[0].id,
      data,
      depth: 1,
      overrideAccess: true,
    })
    return { doc: doc as Record<string, any>, created: false }
  }

  const doc = await payload.create({
    collection: 'contacts',
    data: {
      resendId: newId(),
      audience: audience.id,
      email,
      ...data,
    },
    depth: 1,
    overrideAccess: true,
  })

  return { doc: doc as Record<string, any>, created: true }
}

export async function requireAudience(payload: Payload, resendId: string) {
  const found = await payload.find({
    collection: 'audiences',
    where: { resendId: { equals: resendId } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0] as Record<string, any> | undefined
  if (!doc) throw notFound('Audience')
  return doc
}
