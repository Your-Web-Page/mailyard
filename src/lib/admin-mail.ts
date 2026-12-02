import type { EmailAdapter, Payload, SendEmailOptions } from 'payload'

import { defaultSmtpServer, envSmtp, smtpConfigFromFields, type SmtpConfig } from './smtp'
import { createTransport, type MailTransport } from './transport'

/**
 * Payload's own email (audit reports, admin invites, password resets) is not tied
 * to an outgoing domain, so it always uses the **default** SMTP server added in the
 * admin panel, then the Settings relay, then the environment.
 *
 * The adapter is built once at boot but resolves the relay on every send and
 * caches one transport per configuration, so adding, editing or replacing the
 * default server in the panel takes effect on the next email without a restart.
 */
export function dynamicAdminEmailAdapter(): EmailAdapter {
  let cached: { signature: string; transport: MailTransport } | null = null

  const transportFor = (config: SmtpConfig) => {
    const signature = [
      config.host,
      config.port,
      config.secure ? 'tls' : 'plain',
      config.username ?? '',
      config.password ?? '',
    ].join('|')
    if (cached?.signature !== signature) {
      cached?.transport.close()
      cached = { signature, transport: createTransport(config) }
    }
    return cached.transport
  }

  const resolve = async (payload: Payload): Promise<SmtpConfig | null> => {
    try {
      const fromServer = smtpConfigFromFields(await defaultSmtpServer(payload), 'server')
      if (fromServer) return fromServer

      const settings = await payload.findGlobal({ slug: 'settings', depth: 0, overrideAccess: true })
      return smtpConfigFromFields(settings?.smtp, 'settings') ?? envSmtp()
    } catch (error) {
      payload.logger.error({ err: error }, 'Could not resolve the admin mail relay')
      return envSmtp()
    }
  }

  return ({ payload }) => ({
    name: 'mailyard-smtp',
    defaultFromAddress: process.env.SMTP_FROM_EMAIL || 'no-reply@localhost',
    defaultFromName: process.env.SMTP_FROM_NAME || 'Mailyard',
    sendEmail: async (message: SendEmailOptions) => {
      const config = await resolve(payload)
      if (!config) {
        throw new Error(
          'No SMTP server is configured for admin mail. Add one under Configuration → Smtp servers and mark it as default.',
        )
      }

      const fromAddress = config.fromEmail || process.env.SMTP_FROM_EMAIL || 'no-reply@localhost'
      const fromName = config.fromName || process.env.SMTP_FROM_NAME || 'Mailyard'

      const send: SendEmailOptions = { ...message, from: message.from || `${fromName} <${fromAddress}>` }
      // Payload may hand over a parsed address object; nodemailer wants the string.
      const inReplyTo = message.inReplyTo as unknown as { address?: string } | string | undefined
      if (inReplyTo && typeof inReplyTo === 'object' && inReplyTo.address) {
        send.inReplyTo = inReplyTo.address
      }
      return transportFor(config).sendMail(send)
    },
  })
}
