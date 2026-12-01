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
  source: 'domain' | 'settings' | 'env'
  label: string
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

/**
 * Resolution order: the domain's own relay → the workspace relay stored in
 * Payload → environment variables. This is what makes the clone SMTP-native:
 * no DNS or MX lookups happen anywhere in the send path.
 */
export async function resolveSmtp(payload: Payload, domain?: Record<string, any> | null): Promise<SmtpConfig> {
  if (domain?.smtp?.enabled) {
    const config = smtpConfigFromFields(domain.smtp, 'domain')
    if (config) return config
  }

  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  const workspace = smtpConfigFromFields(settings?.smtp, 'settings')
  if (workspace) return workspace

  const env = envSmtp()
  if (env) return env

  throw new SmtpNotConfiguredError()
}

/** Settings for the whole workspace, with env fallbacks applied. */
export async function workspaceSettings(payload: Payload) {
  const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
  const env = envSmtp()
  const smtpHost = settings?.smtp?.host || env?.host || ''
  return {
    smtpHost,
    smtpPort: Number(settings?.smtp?.port || env?.port || 587),
    smtpSecure: Boolean(settings?.smtp?.secure ?? env?.secure ?? false),
    smtpUsername: settings?.smtp?.username || env?.username || '',
    smtpPassword: settings?.smtp?.password || env?.password || '',
    fromEmail: settings?.smtp?.fromEmail || env?.fromEmail || '',
    fromName: settings?.smtp?.fromName || env?.fromName || '',
    relaxDomainCheck:
      typeof settings?.relaxDomainCheck === 'boolean' ? settings.relaxDomainCheck : process.env.RESEND_RELAX_DOMAINS === 'true',
    rateLimitPerSecond: Number(
      settings?.rateLimitPerSecond || process.env.RATE_LIMIT_PER_SECOND || 10,
    ),
    webhookRetries: typeof settings?.webhookRetries === 'number' ? settings.webhookRetries : 2,
  }
}
