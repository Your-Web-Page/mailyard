import config from '@payload-config'
import { getPayload } from 'payload'

import { workspaceSettings } from '@/lib/smtp'

export const dynamic = 'force-dynamic'
export const runtime = 'nodejs'

type MongoConnection = { db?: { admin: () => { ping: () => Promise<unknown> } } }

const CHECK_TIMEOUT_MS = 2_000

/**
 * MongoDB's driver waits 30s for server selection by default. A readiness probe
 * must answer faster than that, so each step gets a hard deadline; the losing
 * promise is left to settle on its own.
 */
function withDeadline<T>(promise: Promise<T>, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(label)), CHECK_TIMEOUT_MS)
    timer.unref?.()
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

/**
 * Readiness probe for Docker, load balancers and uptime monitors.
 *
 * 503 means the process cannot serve requests (MongoDB unreachable or no admin
 * account exists). A missing relay is reported as `degraded` with 200: the
 * dashboard and API still work, and the operator can fix the relay without the
 * container being restarted.
 */
export async function GET() {
  const started = Date.now()
  const checks: Record<string, string> = { database: 'unreachable', admin: 'unknown', smtp: 'unknown' }
  const warnings: string[] = []
  let status = 200
  let overall = 'ok'

  try {
    const payload = await withDeadline(getPayload({ config }), 'Timed out opening the database')
    const connection = (payload.db as unknown as { connection?: MongoConnection }).connection
    if (!connection?.db) throw new Error('MongoDB connection is not open')
    await withDeadline(connection.db.admin().ping(), 'MongoDB ping timed out')
    checks.database = 'ok'

    try {
      const admins = await withDeadline(
        payload.count({
          collection: 'users',
          where: { role: { equals: 'admin' } },
          overrideAccess: true,
        }),
        'Admin lookup timed out',
      )
      if (admins.totalDocs === 0) {
        checks.admin = 'missing'
        status = 503
        overall = 'unhealthy'
        warnings.push(
          'No admin account exists. Set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD and restart to create one, or promote an existing member.',
        )
      } else {
        checks.admin = 'ok'
      }
    } catch {
      checks.admin = 'unknown'
      status = 503
      overall = 'unhealthy'
      warnings.push(
        'Could not verify an admin account. Check the application logs and the users collection.',
      )
    }

    try {
      const settings = await withDeadline(workspaceSettings(payload), 'Settings lookup timed out')
      checks.smtp = settings.smtpHost ? 'configured' : 'missing'
      if (checks.smtp === 'missing') {
        if (status === 200) overall = 'degraded'
        warnings.push(
          'No SMTP relay configured. Sending fails until one is set in Dashboard → SMTP & settings, a domain override, or SMTP_HOST.',
        )
      }
    } catch {
      checks.smtp = 'unknown'
    }
  } catch (error) {
    status = 503
    overall = 'unhealthy'
    // Never echo connection strings or driver internals from a public endpoint.
    console.error('[mailyard] health check failed:', error)
    warnings.push('MongoDB is unreachable. Check DATABASE_URI and that the database is running.')
  }

  return Response.json(
    {
      status: overall,
      timestamp: new Date().toISOString(),
      uptime_seconds: Math.round(process.uptime()),
      latency_ms: Date.now() - started,
      checks,
      ...(warnings.length ? { warnings } : {}),
    },
    { status, headers: { 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } },
  )
}
