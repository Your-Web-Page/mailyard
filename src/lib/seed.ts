import type { Payload } from 'payload'

import { newId, hashToken, previewToken } from './crypto'

/**
 * Idempotent first-run setup: the first admin user and the optional pinned API
 * key. SMTP servers are added in the admin panel, so nothing relay-related is
 * seeded. A fresh install intentionally starts with no sample domains,
 * contacts, messages, audiences or broadcasts.
 */
export async function seed(payload: Payload) {
  // Keep the phases independent: an admin failure must not prevent the optional
  // pinned key from being seeded.
  await runSeedPhase(payload, 'admin', () => seedAdmin(payload))
  await runSeedPhase(payload, 'api key', () => seedApiKey(payload))
}

async function runSeedPhase(payload: Payload, name: string, run: () => Promise<void>) {
  try {
    await run()
  } catch (error) {
    payload.logger.error({ err: error }, `First-run seed phase failed: ${name}`)
  }
}

async function seedAdmin(payload: Payload) {
  const { totalDocs } = await payload.count({
    collection: 'users',
    where: { role: { equals: 'admin' } },
    overrideAccess: true,
  })
  if (totalDocs > 0) return

  const email = process.env.SEED_ADMIN_EMAIL
  const password = process.env.SEED_ADMIN_PASSWORD
  if (!email || !password) return

  // A member may already own the configured email (for example, a migrated
  // workspace with no admin). Promote that account instead of failing on the
  // unique email index and leaving the deployment unusable.
  const existing = await payload.find({
    collection: 'users',
    where: { email: { equals: email } },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  const existingUser = existing.docs[0]
  if (existingUser) {
    await payload.update({
      collection: 'users',
      id: existingUser.id,
      data: {
        password,
        name: process.env.SEED_ADMIN_NAME || existingUser.name || 'Workspace admin',
        role: 'admin',
      },
      overrideAccess: true,
    })

    console.log(`\n  [mailyard] existing account promoted to admin → ${email}\n`)
    return
  }

  await payload.create({
    collection: 'users',
    data: {
      email,
      password,
      name: process.env.SEED_ADMIN_NAME || 'Workspace admin',
      role: 'admin',
    },
    overrideAccess: true,
  })

  console.log(`\n  [mailyard] admin ready → ${email}\n`)
}

async function seedApiKey(payload: Payload) {
  const { totalDocs } = await payload.count({ collection: 'api-keys', overrideAccess: true })
  if (totalDocs > 0) return

  const pinned = process.env.SEED_API_KEY
  if (!pinned) {
    console.log(
      '\n  [mailyard] No API key exists yet. Create one in /admin/collections/api-keys.\n',
    )
    return
  }

  await payload.create({
    collection: 'api-keys',
    data: {
      resendId: newId(),
      name: 'First API key',
      tokenHash: hashToken(pinned),
      preview: previewToken(pinned),
      permission: 'full_access',
    },
    overrideAccess: true,
  })

  console.log('\n  [mailyard] first API key created from SEED_API_KEY (not printed)\n')
}
