import type { Payload } from 'payload'

import { SmtpNotConfiguredError } from './mail-error'

export type SmtpConfig = {
  host: string
  port: number
  secure: boolean
  username?: string | null
  password?: string | null
  fromEmail?: string | null
  fromName?: string | null
  /** `server` = an SMTP server added in the admin panel. */
  source: 'server' | 'domain' | 'settings' | 'env'
  label: string
  /** The `smtp-servers` record, when the relay comes from the admin panel. */
  id?: string | number
}

type SmtpFields = {
  host?: string | null
  port?: number | null
  secure?: boolean | null
  username?: string | null
  password?: string | null
  fromEmail?: string | null
  fromName?: string | null
}

export function smtpConfigFromFields(
  fields: SmtpFields | undefined | null,
  source: SmtpConfig['source'],
): SmtpConfig | null {
  if (!fields?.host) return null
  const port = Number(fields.port) || (fields.secure ? 465 : 587)
  const id = (fields as { id?: string | number }).id
  return {
    host: fields.host,
    port,
    secure: Boolean(fields.secure),
    username: fields.username || undefined,
    password: fields.password || undefined,
    fromEmail: fields.fromEmail || undefined,
    fromName: fields.fromName || undefined,
    source,
    label: `${fields.host}:${port}`,
    ...(source === 'server' && id ? { id } : {}),
  }
}

export function envSmtp(): SmtpConfig | null {
  const host = process.env.SMTP_HOST
  if (!host) return null
  return smtpConfigFromFields(
    {
      host,
      port: Number(process.env.SMTP_PORT || 587),
      secure: process.env.SMTP_SECURE === 'true',
      username: process.env.SMTP_USER,
      password: process.env.SMTP_PASS,
      fromEmail: process.env.SMTP_FROM_EMAIL,
      fromName: process.env.SMTP_FROM_NAME,
    },
    'env',
  )
}

async function findServer(payload: Payload, id: unknown) {
  if (!id) return null
  try {
    return (await payload.findByID({
      collection: 'smtp-servers',
      id: typeof id === 'object' ? String((id as { id?: unknown }).id) : String(id),
      depth: 0,
      overrideAccess: true,
    })) as Record<string, any> | null
  } catch {
    return null
  }
}

/** The server flagged as default, or — when nobody flagged one — the oldest enabled one. */
export async function defaultSmtpServer(payload: Payload) {
  const flagged = await payload.find({
    collection: 'smtp-servers',
    where: { and: [{ default: { equals: true } }, { enabled: { equals: true } }] },
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  if (flagged.docs[0]) return flagged.docs[0] as Record<string, any>

  const oldest = await payload.find({
    collection: 'smtp-servers',
    where: { enabled: { equals: true } },
    sort: 'createdAt',
    limit: 1,
    depth: 0,
    overrideAccess: true,
  })
  return (oldest.docs[0] as Record<string, any> | undefined) ?? null
}

/** The relay a domain sends through: its own server → the default server → legacy settings → env. */
export async function resolveDomainSmtpServer(payload: Payload, domain?: Record<string, any> | null) {
  const own = await findServer(payload, domain?.smtpServer)
  if (own?.enabled) return own
  return defaultSmtpServer(payload)
}

/**
 * Resolution order: the domain's server → the default server added in the admin
 * panel → legacy per-domain relay → the workspace relay in Settings → environment
 * variables. No DNS or MX lookups happen anywhere in the send path.
 */
export async function resolveSmtp(payload: Payload, domain?: Record<string, any> | null): Promise<SmtpConfig> {
  // A domain's own legacy relay stays ahead of the default server so that adding
  // the first server never silently moves mail that installation already routes.
  if (!domain?.smtpServer && domain?.smtp?.enabled) {
    const config = smtpConfigFromFields(domain.smtp, 'domain')
    if (config) return { ...config, label: `domain ${config.label}` }
  }

  const server = await resolveDomainSmtpServer(payload, domain)
  if (server) return smtpConfigFromFields(server, 'server') as SmtpConfig

  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  const workspace = smtpConfigFromFields(settings?.smtp, 'settings')
  if (workspace) return workspace

  const env = envSmtp()
  if (env) return env

  throw new SmtpNotConfiguredError()
}

/** Counts the send on the server record, so the admin list shows real traffic per relay. */
export async function recordServerSend(payload: Payload, smtp: SmtpConfig) {
  if (smtp.source !== 'server' || !smtp.id) return
  try {
    const current = await payload.findByID({
      collection: 'smtp-servers',
      id: smtp.id,
      depth: 0,
      overrideAccess: true,
    })
    await payload.update({
      collection: 'smtp-servers',
      id: smtp.id,
      data: {
        sentCount: Number((current as Record<string, any>)?.sentCount ?? 0) + 1,
        lastSentAt: new Date().toISOString(),
      },
      overrideAccess: true,
    })
  } catch (error) {
    payload.logger.error({ err: error }, 'Could not update SMTP server counters')
  }
}

/** Settings for the whole workspace, with env fallbacks applied. */
export async function workspaceSettings(payload: Payload) {
  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  const env = envSmtp()
  const server = await defaultSmtpServer(payload).catch(() => null)
  const relay = server ? smtpConfigFromFields(server, 'server') : null

  const smtpHost = relay?.host || settings?.smtp?.host || env?.host || ''
  return {
    smtpHost,
    smtpPort: Number(relay?.port || settings?.smtp?.port || env?.port || 587),
    smtpSecure: Boolean(relay?.secure ?? settings?.smtp?.secure ?? env?.secure ?? false),
    smtpUsername: relay?.username || settings?.smtp?.username || env?.username || '',
    smtpPassword: relay?.password || settings?.smtp?.password || env?.password || '',
    /** The server that admin mail goes out through, if one was added in the panel. */
    smtpServer: server,
    smtpServerName: server?.name ? String(server.name) : '',
    fromEmail:
      relay?.fromEmail || settings?.smtp?.fromEmail || env?.fromEmail || server?.username || '',
    fromName: relay?.fromName || settings?.smtp?.fromName || env?.fromName || server?.name || '',
    relaxDomainCheck:
      typeof settings?.relaxDomainCheck === 'boolean' ? settings.relaxDomainCheck : process.env.RESEND_RELAX_DOMAINS === 'true',
    rateLimitPerSecond: Number(
      settings?.rateLimitPerSecond || process.env.RATE_LIMIT_PER_SECOND || 10,
    ),
    webhookRetries: typeof settings?.webhookRetries === 'number' ? settings.webhookRetries : 2,
  }
}
