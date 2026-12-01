import type { Payload } from 'payload'

import { notFound } from './errors'

export async function findEmail(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'emails',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 2,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Email')
  return doc as Record<string, any>
}

export async function findDomain(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'domains',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Domain')
  return doc as Record<string, any>
}

export async function findDomainByName(payload: Payload, name: string) {
  const found = await payload.find({
    collection: 'domains',
    where: { name: { equals: name } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (found.docs[0] as Record<string, any> | undefined) ?? null
}

export async function findApiKey(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'api-keys',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('API key')
  return doc as Record<string, any>
}

export async function findAudience(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'audiences',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Audience')
  return doc as Record<string, any>
}

export async function findContact(payload: Payload, idOrEmail: string) {
  const found = await payload.find({
    collection: 'contacts',
    where: {
      or: [{ resendId: { equals: idOrEmail } }, { email: { equals: idOrEmail.toLowerCase() } }],
    },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Contact')
  return doc as Record<string, any>
}

export async function findBroadcast(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'broadcasts',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 1,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Broadcast')
  return doc as Record<string, any>
}

export async function findWebhook(payload: Payload, id: string) {
  const found = await payload.find({
    collection: 'webhooks',
    where: { resendId: { equals: id } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const doc = found.docs[0]
  if (!doc) throw notFound('Webhook')
  return doc as Record<string, any>
}
