import type { Payload } from 'payload'

import { ApiError } from './api/errors'
import { newId } from './crypto'
import { buildDnsRecords } from './dns'
import { envSmtp, resolveDomainSmtpServer, smtpConfigFromFields } from './smtp'
import { verifySmtp } from './transport'

const DOMAIN_RE = /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)+$/

export type DomainInput = {
  name: string
  region?: string
  smtp?: {
    host?: string
    port?: number
    secure?: boolean
    username?: string
    password?: string
    fromEmail?: string
    fromName?: string
  } | null
  capabilities?: { sending?: 'enabled' | 'disabled'; receiving?: 'enabled' | 'disabled' }
}

export function isValidDomainName(input: string): boolean {
  return DOMAIN_RE.test(normalizeDomainName(input))
}

export function normalizeDomainName(input: string): string {
  const value = String(input ?? '')
    .trim()
    .toLowerCase()
    .replace(/^https?:\/\//, '')
    .replace(/\/.*$/, '')
    .replace(/\.$/, '')
  return value
}

export async function createDomainRecord(payload: Payload, input: DomainInput) {
  const name = normalizeDomainName(input.name)
  if (!isValidDomainName(name)) {
    throw new ApiError(422, 'validation_error', 'Invalid `name` field. Must be a valid domain.')
  }

  const existing = await payload.find({
    collection: 'domains',
    where: { name: { equals: name } },
    limit: 1,
    overrideAccess: true,
  })
  if (existing.docs.length) {
    throw new ApiError(409, 'validation_error', 'Domain already exists.')
  }

  const smtp = input.smtp ? smtpConfigFromFields(input.smtp, 'domain') : null
  let status: 'verified' | 'failed' | 'not_started' = 'not_started'
  let error: string | null = null

  if (smtp) {
    const check = await verifySmtp(smtp)
    status = check.ok ? 'verified' : 'failed'
    error = check.error ?? null
  }

  const doc = await payload.create({
    collection: 'domains',
    data: {
      resendId: newId(),
      name,
      region: input.region || 'us-east-1',
      status,
      capabilities: {
        sending: input.capabilities?.sending ?? 'enabled',
        receiving: input.capabilities?.receiving ?? 'disabled',
      },
      smtp: {
        enabled: Boolean(input.smtp?.host),
        host: input.smtp?.host ?? '',
        port: input.smtp?.port ?? 587,
        secure: Boolean(input.smtp?.secure),
        username: input.smtp?.username ?? '',
        password: input.smtp?.password ?? '',
        fromEmail: input.smtp?.fromEmail ?? '',
        fromName: input.smtp?.fromName ?? '',
      },
      records: buildDnsRecords(name, smtp?.host, status === 'verified'),
      lastVerifiedAt: status === 'verified' ? new Date().toISOString() : null,
      error,
    },
    overrideAccess: true,
  })

  return doc as Record<string, any>
}

/**
 * Tests an SMTP server added in the admin panel immediately after it is saved.
 * Admin mail stays usable even when a relay is unreachable: only real sends
 * (audits, invites, password resets) fail, and the error is recorded on the record.
 */
export async function verifySmtpServerRecord(payload: Payload, doc: Record<string, any>) {
  const config = smtpConfigFromFields(doc, 'server')
  if (!config) return

  const check = await verifySmtp(config)
  try {
    // `context` skips this hook, so storing the result cannot re-enter it.
    await payload.update({
      collection: 'smtp-servers',
      id: doc.id,
      data: {
        status: check.ok ? 'verified' : 'failed',
        lastCheckedAt: new Date().toISOString(),
        lastError: check.ok ? null : (check.error ?? 'Connection failed').slice(0, 900),
      },
      overrideAccess: true,
      context: { skipSmtpCheck: true },
    })
  } catch (error) {
    payload.logger.error({ err: error }, 'Could not store the SMTP server check result')
  }
}

/**
 * In an SMTP-native deployment, "verify" tests the relay the domain sends
 * through rather than waiting for DNS. Both paths end in the same status.
 */
export async function verifyDomainRecord(payload: Payload, doc: Record<string, any>) {
  // Tests exactly the relay `resolveSmtp` would use for this domain.
  let smtp: ReturnType<typeof smtpConfigFromFields> = null
  if (!doc.smtpServer && doc.smtp?.enabled) {
    smtp = smtpConfigFromFields(doc.smtp, 'domain')
  }
  if (!smtp) {
    const server = await resolveDomainSmtpServer(payload, doc)
    smtp = server ? smtpConfigFromFields(server, 'server') : null
  }
  if (!smtp) {
    const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
    smtp = smtpConfigFromFields(settings?.smtp, 'settings') ?? envSmtp()
  }

  if (!smtp) {
    const failed = await payload.update({
      collection: 'domains',
      id: doc.id,
      data: {
        status: 'failed',
        error:
          'No SMTP server configured. Add one under Smtp servers, or pick one for this domain.',
      },
      overrideAccess: true,
    })
    return failed as Record<string, any>
  }

  const check = await verifySmtp(smtp)
  const updated = await payload.update({
    collection: 'domains',
    id: doc.id,
    data: {
      status: check.ok ? 'verified' : 'failed',
      lastVerifiedAt: check.ok ? new Date().toISOString() : doc.lastVerifiedAt ?? null,
      error: check.error ?? null,
      records: buildDnsRecords(doc.name, smtp.host, check.ok),
    },
    overrideAccess: true,
  })

  return updated as Record<string, any>
}
