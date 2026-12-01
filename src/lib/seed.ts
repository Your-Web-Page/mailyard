import type { Payload } from 'payload'

import { newId, hashToken, previewToken } from './crypto'

/**
 * Idempotent first-run setup: workspace SMTP settings, the first admin user,
 * and the optional pinned API key. A fresh install intentionally starts with
 * no sample domains, contacts, messages, audiences or broadcasts.
 */
export async function seed(payload: Payload) {
  // Keep the phases independent: a bad SMTP value must not prevent the admin
  // account from being created (or recovered), and an admin failure must not
  // prevent the optional pinned key from being seeded.
  await runSeedPhase(payload, 'settings', () => seedSettings(payload))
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

async function seedSettings(payload: Payload) {
  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  if (settings?.smtp?.host) return
  if (!process.env.SMTP_HOST) return

  await payload.updateGlobal({
    slug: 'settings',
    data: {
      smtp: {
        host: process.env.SMTP_HOST,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        username: process.env.SMTP_USER || '',
        password: process.env.SMTP_PASS || '',
        fromEmail: process.env.SMTP_FROM_EMAIL || '',
        fromName: process.env.SMTP_FROM_NAME || '',
      },
      relaxDomainCheck: process.env.RESEND_RELAX_DOMAINS === 'true',
      rateLimitPerSecond: Number(process.env.RATE_LIMIT_PER_SECOND || 10),
    },
    overrideAccess: true,
  })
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
