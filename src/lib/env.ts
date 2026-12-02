/**
 * Environment inspection for self-hosted deployments.
 *
 * `next build` and `next dev` only warn, because a laptop without a relay is a
 * legitimate setup. A production server process calls `assertEnv()` before it
 * starts serving: a deployment with a guessed secret or no database should fail
 * loudly at boot instead of accepting traffic it cannot honour.
 */

export type EnvProblem = { level: 'error' | 'warn'; message: string }

const LOOPBACK = new Set(['localhost', '127.0.0.1', '::1', '0.0.0.0'])

/**
 * Public origin used in API messages, attachment links and metadata.
 *
 * `APP_URL` is read on the server at runtime. `NEXT_PUBLIC_APP_URL` is kept as
 * a fallback for existing installs, but it is inlined at build time, which is
 * why a container image should be configured with `APP_URL`.
 */
export function getAppUrl(env: NodeJS.ProcessEnv = process.env): string {
  const raw = env.APP_URL || env.NEXT_PUBLIC_APP_URL || 'http://localhost:3000'
  return raw.replace(/\/+$/, '')
}

/** Workspace name shown in the dashboard; read at runtime like `APP_URL`. */
export function getAppName(env: NodeJS.ProcessEnv = process.env): string {
  return env.APP_NAME || env.NEXT_PUBLIC_APP_NAME || 'Mailyard'
}

export function isLoopbackHost(hostname: string): boolean {
  return LOOPBACK.has(hostname.toLowerCase())
}

export function inspectEnv(env: NodeJS.ProcessEnv = process.env): EnvProblem[] {
  const problems: EnvProblem[] = []
  const production = env.NODE_ENV === 'production'
  const fatal = (message: string) => problems.push({ level: production ? 'error' : 'warn', message })
  const warn = (message: string) => problems.push({ level: 'warn', message })

  if (!env.DATABASE_URI?.trim()) {
    fatal('DATABASE_URI is not set. Point it at MongoDB, e.g. mongodb://user:pass@host:27017/mailyard?authSource=admin')
  }
  if (!env.PAYLOAD_SECRET?.trim()) {
    fatal('PAYLOAD_SECRET is not set. Generate one with `openssl rand -hex 32`.')
  } else if (env.PAYLOAD_SECRET.trim().length < 32) {
    fatal('PAYLOAD_SECRET is shorter than 32 characters. Generate one with `openssl rand -hex 32`.')
  } else if (
    production &&
    /^(replace|change|example|placeholder|generate|build-only)/i.test(env.PAYLOAD_SECRET.trim())
  ) {
    fatal('PAYLOAD_SECRET still looks like an example value. Generate one with `openssl rand -hex 32`.')
  }

  const url = env.APP_URL || env.NEXT_PUBLIC_APP_URL || ''
  if (!url) {
    fatal('APP_URL is not set. Use the public origin, e.g. https://mail.example.com')
  } else {
    let parsed: URL | null = null
    try {
      parsed = new URL(url)
    } catch {
      fatal(`APP_URL is not a valid URL: ${url}`)
    }
    if (parsed) {
      if (production && parsed.protocol !== 'https:' && !isLoopbackHost(parsed.hostname)) {
        warn(
          `APP_URL uses ${parsed.protocol}// — sessions, API keys and reset links would travel in clear text. Terminate TLS in front of the app and set APP_URL to the https origin.`,
        )
      }
      if (production && isLoopbackHost(parsed.hostname)) {
        warn(
          'APP_URL still points at localhost. Attachment links and password-reset links will not work for anyone else. Set APP_URL to the public origin.',
        )
      }
    }
  }

  if (
    production &&
    ['change-me-please', 'password123', 'changeme', 'replace_before_the_first_boot'].includes(
      env.SEED_ADMIN_PASSWORD ?? '',
    )
  ) {
    warn(
      'SEED_ADMIN_PASSWORD is still an example value. If this is a fresh database the first admin will get that password — change it before or right after the first boot.',
    )
  }

  if (production && (!env.SEED_ADMIN_EMAIL?.trim() || !env.SEED_ADMIN_PASSWORD)) {
    warn(
      'SEED_ADMIN_EMAIL/SEED_ADMIN_PASSWORD are not both set. A fresh database will have no admin to sign in with; existing databases are unaffected.',
    )
  }

  if (!env.SMTP_HOST?.trim()) {
    warn(
      'SMTP_HOST is not set. Sending only works if a server is added under Configuration → Smtp servers (or per domain).',
    )
  }

  if (env.MAILYARD_DISABLE_SCHEDULER === 'true') {
    warn('MAILYARD_DISABLE_SCHEDULER=true: scheduled emails and broadcasts will not be sent by this process.')
  }

  return problems
}

/**
 * Logs every problem and throws when production configuration is unusable.
 * Called once from `instrumentation.ts` before the HTTP server accepts traffic.
 */
export function assertEnv(env: NodeJS.ProcessEnv = process.env): EnvProblem[] {
  const problems = inspectEnv(env)
  for (const problem of problems) {
    const line = `[mailyard] ${problem.level.toUpperCase()}: ${problem.message}`
    if (problem.level === 'error') console.error(line)
    else console.warn(line)
  }

  const errors = problems.filter((problem) => problem.level === 'error')
  if (errors.length) {
    throw new Error(
      `Refusing to start with an invalid environment (${errors.length} error${errors.length === 1 ? '' : 's'} above).`,
    )
  }
  return problems
}
