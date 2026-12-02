/** The SMTP relay refused or rejected the message. */
export class SendError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'SendError'
  }
}

/** No workspace or domain relay exists, so nothing can be delivered. */
export class SmtpNotConfiguredError extends Error {
  constructor() {
    super(
      'No SMTP server is configured. Add one under Configuration → Smtp servers, or set SMTP_HOST in the environment.',
    )
    this.name = 'SmtpNotConfiguredError'
  }
}
