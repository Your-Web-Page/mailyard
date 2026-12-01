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
      'No SMTP relay is configured. Add one in Dashboard → Settings, or set SMTP_HOST in the environment.',
    )
    this.name = 'SmtpNotConfiguredError'
  }
}
