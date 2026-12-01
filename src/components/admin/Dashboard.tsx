import { Gutter, PayloadLink as Link } from '@payloadcms/ui'
import { redirect } from 'next/navigation'
import type { Payload } from 'payload'

import { getAppUrl } from '@/lib/env'
import { workspaceSettings } from '@/lib/smtp'
import { formatDateTime, relativeTime } from '@/lib/utils'

import styles from './admin.module.css'

type DashboardUser =
  | { email?: string | null; name?: string | null; role?: string | null }
  | null
  | undefined

type DashboardProps = {
  payload?: Payload
  user?: DashboardUser
}

const DAY_MS = 86_400_000
const number = new Intl.NumberFormat('en-US')

function startOfDay(date: Date): Date {
  const copy = new Date(date)
  copy.setHours(0, 0, 0, 0)
  return copy
}

function greeting(date: Date): string {
  const hour = date.getHours()
  if (hour < 12) return 'Good morning'
  if (hour < 18) return 'Good afternoon'
  return 'Good evening'
}

function statusTone(status: string): string {
  switch (status) {
    case 'sent':
    case 'delivered':
      return styles.statusSuccess
    case 'failed':
    case 'bounced':
    case 'complained':
      return styles.statusError
    case 'queued':
    case 'sending':
      return styles.statusWarning
    case 'scheduled':
      return styles.statusInfo
    default:
      return styles.statusMuted
  }
}

/**
 * Replaces Payload's default dashboard at /admin. The view is rendered inside
 * the admin template, so it only provides page content.
 *
 * Custom admin views are public by default, hence the explicit signed-in check
 * before any query runs.
 */
export async function Dashboard({ payload: providedPayload, user }: DashboardProps) {
  // Custom admin views are public by default, so gate before any query or
  // Payload initialization happens.
  if (!user) redirect('/admin/login')
  if (user.role !== 'admin') redirect('/admin/account')

  let payload = providedPayload
  if (!payload) {
    const [{ getPayload }, configModule] = await Promise.all([
      import('payload'),
      import('@payload-config'),
    ])
    payload = await getPayload({ config: configModule.default })
  }


  const now = new Date()
  const today = startOfDay(now)
  const windowStart = new Date(today.getTime() - 13 * DAY_MS)

  const days = Array.from({ length: 14 }, (_, index) => {
    const start = new Date(windowStart.getTime() + index * DAY_MS)
    return {
      start,
      end: new Date(start.getTime() + DAY_MS),
      label: start.toLocaleDateString('en-US', { weekday: 'short' }),
      title: start.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }),
    }
  })

  const [[totalEmails, todayEmails, sentWindow, failedWindow, contacts, audiences, domains, verifiedDomains, keys, recent, settings], dayCounts] =
    await Promise.all([
      Promise.all([
        payload.count({ collection: 'emails', overrideAccess: true }),
        payload.count({
          collection: 'emails',
          where: { createdAt: { greater_than_equal: today.toISOString() } },
          overrideAccess: true,
        }),
        payload.count({
          collection: 'emails',
          where: {
            and: [
              { createdAt: { greater_than_equal: windowStart.toISOString() } },
              { status: { in: ['sent', 'delivered'] } },
            ],
          },
          overrideAccess: true,
        }),
        payload.count({
          collection: 'emails',
          where: {
            and: [
              { createdAt: { greater_than_equal: windowStart.toISOString() } },
              { status: { in: ['failed', 'bounced', 'complained'] } },
            ],
          },
          overrideAccess: true,
        }),
        payload.count({ collection: 'contacts', overrideAccess: true }),
        payload.count({ collection: 'audiences', overrideAccess: true }),
        payload.count({ collection: 'domains', overrideAccess: true }),
        payload.count({
          collection: 'domains',
          where: { status: { in: ['verified', 'partially_verified'] } },
          overrideAccess: true,
        }),
        payload.count({ collection: 'api-keys', overrideAccess: true }),
        payload.find({
          collection: 'emails',
          sort: '-createdAt',
          limit: 7,
          depth: 0,
          overrideAccess: true,
        }),
        workspaceSettings(payload),
      ]),
      Promise.all(
        days.map((day) =>
          payload.count({
            collection: 'emails',
            where: {
              and: [
                { createdAt: { greater_than_equal: day.start.toISOString() } },
                { createdAt: { less_than: day.end.toISOString() } },
              ],
            },
            overrideAccess: true,
          }),
        ),
      ),
    ])

  const windowTotal = sentWindow.totalDocs + failedWindow.totalDocs
  const successRate = windowTotal > 0 ? Math.round((sentWindow.totalDocs / windowTotal) * 100) : null
  const chartCounts = dayCounts.map((day) => day.totalDocs)
  const chartMax = Math.max(...chartCounts, 1)
  const firstName =
    (user.name ?? '').trim().split(/\s+/)[0] || (user.email ?? 'operator').split('@')[0]
  const appUrl = getAppUrl()

  return (
    <Gutter>
      <div className={styles.page}>
        <header className={styles.header}>
          <div>
            <p className={styles.eyebrow}>Mailyard · operations</p>
            <h1 className={styles.title}>
              {greeting(now)}, {firstName}
            </h1>
            <p className={styles.subtitle}>
              {settings.smtpHost
                ? `Every message is stored here first and handed to ${settings.smtpHost}:${settings.smtpPort}.`
                : 'No SMTP relay is configured yet — sending stays disabled until one is set.'}
            </p>
          </div>
          <div className={styles.actions}>
            <Link className={styles.primaryButton} href="/admin/send">
              Send email
            </Link>
            <a className={styles.secondaryButton} href="/docs" target="_blank" rel="noreferrer">
              API reference
            </a>
          </div>
        </header>

        {!settings.smtpHost ? (
          <div className={styles.warning} role="status">
            <span>
              <strong>No relay configured.</strong> The API accepts requests but cannot deliver
              them.
            </span>
            <Link className={styles.inlineLink} href="/admin/globals/settings">
              Configure SMTP →
            </Link>
          </div>
        ) : null}

        <div className={styles.stats}>
          <section className={styles.stat}>
            <p className={styles.statLabel}>Emails today</p>
            <p className={styles.statValue}>{number.format(todayEmails.totalDocs)}</p>
            <p className={styles.statHint}>{number.format(totalEmails.totalDocs)} all time</p>
          </section>
          <section className={styles.stat}>
            <p className={styles.statLabel}>Accepted · 14 days</p>
            <p className={styles.statValue}>{number.format(sentWindow.totalDocs)}</p>
            <p className={styles.statHint}>
              {successRate === null ? 'No delivery attempts yet' : `${successRate}% of attempts`}
            </p>
          </section>
          <section className={styles.stat}>
            <p className={styles.statLabel}>Failures · 14 days</p>
            <p className={styles.statValue}>{number.format(failedWindow.totalDocs)}</p>
            <p className={styles.statHint}>
              <Link className={styles.inlineLink} href="/admin/collections/emails">
                Review messages
              </Link>
            </p>
          </section>
          <section className={styles.stat}>
            <p className={styles.statLabel}>Contacts</p>
            <p className={styles.statValue}>{number.format(contacts.totalDocs)}</p>
            <p className={styles.statHint}>
              <Link className={styles.inlineLink} href="/admin/collections/audiences">
                {number.format(audiences.totalDocs)} audience
                {audiences.totalDocs === 1 ? '' : 's'}
              </Link>
              {' · '}
              <Link className={styles.inlineLink} href="/admin/collections/contacts">
                view contacts
              </Link>
            </p>
          </section>
        </div>

        <div className={styles.mainGrid}>
          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Volume · last 14 days</h2>
              <Link className={styles.cardLink} href="/admin/collections/emails">
                All messages
              </Link>
            </div>
            <div className={styles.chart} role="img" aria-label="Emails created per day over the last 14 days">
              {days.map((day, index) => {
                const count = chartCounts[index] ?? 0
                const height = count === 0 ? 3 : Math.max(3, Math.round((count / chartMax) * 100))
                return (
                  <div className={styles.barCol} key={day.title}>
                    <div className={styles.barTrack}>
                      <div
                        className={styles.bar}
                        style={{ height: `${height}%` }}
                        title={`${day.title}: ${count} message${count === 1 ? '' : 's'}`}
                      />
                    </div>
                    <span className={styles.barLabel}>{day.label}</span>
                  </div>
                )
              })}
            </div>
            <div className={styles.chartFooter}>
              <span>{number.format(chartCounts.reduce((sum, value) => sum + value, 0))} messages in range</span>
              <span>{number.format(totalEmails.totalDocs)} stored</span>
            </div>
          </section>

          <section className={styles.card}>
            <div className={styles.cardHeader}>
              <h2 className={styles.cardTitle}>Relay & workspace</h2>
              <Link className={styles.cardLink} href="/admin/globals/settings">
                Edit
              </Link>
            </div>
            <div className={styles.metaList}>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Relay</span>
                <span className={styles.metaValue}>
                  {settings.smtpHost ? (
                    <span className={styles.mono}>
                      {settings.smtpHost}:{settings.smtpPort}
                      {settings.smtpSecure ? ' · TLS' : ''}
                    </span>
                  ) : (
                    'Not configured'
                  )}
                </span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Default sender</span>
                <span className={styles.metaValue}>{settings.fromEmail || '—'}</span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Rate limit</span>
                <span className={styles.metaValue}>
                  {settings.rateLimitPerSecond} req/s per key
                </span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>Domains</span>
                <span className={styles.metaValue}>
                  {number.format(verifiedDomains.totalDocs)} of {number.format(domains.totalDocs)} verified
                </span>
              </div>
              <div className={styles.metaRow}>
                <span className={styles.metaKey}>API keys</span>
                <span className={styles.metaValue}>{number.format(keys.totalDocs)}</span>
              </div>
            </div>

            <ul className={styles.quickList}>
              <li>
                <Link href="/admin/globals/operations">
                  Open the operations console <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
              <li>
                <Link href="/admin/send">
                  Send a message <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
              <li>
                <Link href="/admin/collections/domains/create">
                  Add a sending domain <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
              <li>
                <Link href="/admin/api-keys/new">
                  Create an API key <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
              <li>
                <Link href="/admin/webhooks/new">
                  Register a webhook <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
              <li>
                <Link href="/admin/collections/api-logs">
                  Inspect API requests <span className={styles.quickArrow}>↗</span>
                </Link>
              </li>
            </ul>
          </section>
        </div>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Recent messages</h2>
            <Link className={styles.cardLink} href="/admin/collections/emails">
              View all
            </Link>
          </div>
          {recent.docs.length ? (
            <div className={styles.tableWrap}>
              <table className={styles.table}>
                <thead>
                  <tr>
                    <th>Message</th>
                    <th>Status</th>
                    <th>Created</th>
                  </tr>
                </thead>
                <tbody>
                  {recent.docs.map((email: Record<string, any>) => (
                    <tr key={String(email.id)}>
                      <td>
                        <div className={styles.subjectCell}>
                          <Link
                            className={styles.subjectLink}
                            href={`/admin/collections/emails/${email.id}`}
                          >
                            {email.subject || '(no subject)'}
                          </Link>
                          <span className={styles.recipient}>
                            {Array.isArray(email.to) ? email.to.join(', ') : email.to}
                          </span>
                        </div>
                      </td>
                      <td>
                        <span className={`${styles.status} ${statusTone(String(email.status ?? ''))}`}>
                          {String(email.status ?? 'unknown').replace(/_/g, ' ')}
                        </span>
                      </td>
                      <td title={formatDateTime(email.createdAt)}>
                        <span className={styles.recipient}>{relativeTime(email.createdAt)}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className={styles.empty}>
              No messages yet. Send one from the API or use{' '}
              <Link className={styles.inlineLink} href="/admin/send">
                Send email
              </Link>
              .
            </p>
          )}
        </section>

        <section className={styles.card}>
          <div className={styles.cardHeader}>
            <h2 className={styles.cardTitle}>Send through the API</h2>
            <Link className={styles.cardLink} href="/admin/collections/api-keys">
              Manage keys
            </Link>
          </div>
          <pre className={styles.codeBlock}>{`curl -X POST ${appUrl}/emails \\
  -H "Authorization: Bearer re_..." \\
  -H "Content-Type: application/json" \\
  -d '{
    "from": "Acme <hello@yourdomain.com>",
    "to": "customer@example.com",
    "subject": "Your receipt",
    "html": "<p>Thanks for your order.</p>"
  }'`}</pre>
          <p className={styles.codeNote}>
            Point the Resend SDK at <span className={styles.mono}>{appUrl}</span> — the core
            endpoints, pagination and error envelopes are compatible.
          </p>
        </section>
      </div>
    </Gutter>
  )
}
