import nodemailer from 'nodemailer'

import type { SmtpConfig } from './smtp'

export type MailTransport = ReturnType<typeof nodemailer.createTransport>

export function createTransport(config: SmtpConfig): MailTransport {
  return nodemailer.createTransport({
    host: config.host,
    port: config.port,
    secure: config.secure,
    auth: config.username
      ? { user: config.username, pass: config.password ?? '' }
      : undefined,
    connectionTimeout: 15_000,
    greetingTimeout: 15_000,
    socketTimeout: 30_000,
    // A relay that only offers a self-signed certificate in local development
    // can be opted into explicitly; verification is on by default.
    tls:
      process.env.SMTP_TLS_REJECT_UNAUTHORIZED === 'false'
        ? { rejectUnauthorized: false }
        : undefined,
  })
}

export async function verifySmtp(
  config: SmtpConfig,
): Promise<{ ok: boolean; error?: string }> {
  const transport = createTransport(config)
  try {
    await transport.verify()
    return { ok: true }
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : 'SMTP verification failed' }
  } finally {
    transport.close()
  }
}
