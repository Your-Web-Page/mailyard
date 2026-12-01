import type { Payload } from 'payload'

const INTERVAL_MS = Math.max(1_000, Number(process.env.MAILYARD_SCHEDULER_INTERVAL_MS || 15_000))
/** A claim older than this is assumed to belong to a worker that died mid-send. */
const CLAIM_TIMEOUT_MS = Math.max(60_000, Number(process.env.MAILYARD_CLAIM_TIMEOUT_MS || 10 * 60_000))
const RETENTION_DAYS = Number(process.env.MAILYARD_RETENTION_DAYS ?? 30)
const PRUNE_INTERVAL_MS = 6 * 60 * 60 * 1000

type SchedulerGlobal = typeof globalThis & {
  __mailyardSchedulerStarted?: boolean
  __mailyardLastPrune?: number
}

/**
 * A tiny in-process worker: picks up scheduled emails and broadcasts whose
 * time has come. Started once per Node process from `instrumentation.ts`.
 *
 * Due rows are *claimed* with a conditional update (`status: scheduled` →
 * `sending`), so two app replicas that tick at the same moment cannot deliver
 * the same message twice. Claims left behind by a crashed process are released
 * after `MAILYARD_CLAIM_TIMEOUT_MS`.
 */
export function startScheduler() {
  const globalRef = globalThis as SchedulerGlobal
  if (globalRef.__mailyardSchedulerStarted) return
  globalRef.__mailyardSchedulerStarted = true

  let running = false

  const tick = async () => {
    if (running) return
    running = true
    try {
      const { getPayload } = await import('payload')
      const config = (await import('@payload-config')).default
      const payload = await getPayload({ config })
      await releaseStaleClaims(payload)
      await processScheduledEmails(payload)
      await processScheduledBroadcasts(payload)
      await maybePrune(payload)
    } catch (error) {
      console.warn('[mailyard] scheduler tick failed:', error instanceof Error ? error.message : error)
    } finally {
      running = false
    }
  }

  setTimeout(() => void tick(), 4_000)
  const timer = setInterval(() => void tick(), INTERVAL_MS)
  timer.unref?.()
  console.log(`[mailyard] scheduler started (${INTERVAL_MS}ms interval)`)
}

/**
 * Flips a row to `sending` only if it is still in the expected state. MongoDB
 * applies the update atomically, so exactly one worker wins the race.
 */
async function claim(
  payload: Payload,
  collection: 'emails' | 'broadcasts',
  id: string | number,
  from: string,
): Promise<boolean> {
  // Use the adapter's filtered findOneAndUpdate: Payload's collection `update`
  // reads first and then writes by id, which would let two workers both win.
  const result = await payload.db.updateOne({
    collection,
    where: { and: [{ id: { equals: id } }, { status: { equals: from } }] },
    data: { status: 'sending', updatedAt: new Date().toISOString() },
  })
  return Boolean(result)
}

async function releaseStaleClaims(payload: Payload) {
  const cutoff = new Date(Date.now() - CLAIM_TIMEOUT_MS).toISOString()
  const interruption =
    'Delivery was interrupted because the worker stopped mid-send. Nothing was retried automatically to avoid a duplicate; review and resend if needed.'

  // A claim is taken immediately before the relay hand-off. Retrying it could
  // deliver the message twice, so an interrupted send is surfaced as failed
  // instead of being silently requeued.
  const emails = await payload.update({
    collection: 'emails' as never,
    where: {
      and: [{ status: { equals: 'sending' } }, { updatedAt: { less_than: cutoff } }],
    },
    data: { status: 'failed', lastEvent: 'failed', error: interruption } as never,
    overrideAccess: true,
  })
  if (emails.docs.length) {
    payload.logger.warn(`[mailyard] marked ${emails.docs.length} interrupted email claim(s) as failed`)
  }

  // Same reasoning for broadcasts: requeueing would resend to every contact that
  // already received the message, so the operator decides whether to resend.
  const broadcasts = await payload.update({
    collection: 'broadcasts' as never,
    where: {
      and: [{ status: { equals: 'sending' } }, { updatedAt: { less_than: cutoff } }],
    },
    data: {
      status: 'failed',
      error:
        'Broadcast was interrupted because the worker stopped mid-send. Check the delivery stats and create a new broadcast for the remaining contacts.',
    } as never,
    overrideAccess: true,
  })
  if (broadcasts.docs.length) {
    payload.logger.warn(
      `[mailyard] marked ${broadcasts.docs.length} interrupted broadcast claim(s) as failed`,
    )
  }

  // An email persisted but never handed to the relay (process killed between
  // the API write and the SMTP call) would otherwise sit in `queued` forever.
  const queued = await payload.update({
    collection: 'emails' as never,
    where: {
      and: [{ status: { equals: 'queued' } }, { updatedAt: { less_than: cutoff } }],
    },
    data: {
      status: 'failed',
      lastEvent: 'failed',
      error: 'Delivery was interrupted before the relay accepted the message. The message was not retried.',
    } as never,
    overrideAccess: true,
  })
  if (queued.docs.length) {
    payload.logger.warn(`[mailyard] marked ${queued.docs.length} abandoned queued email(s) as failed`)
  }
}

async function processScheduledEmails(payload: Payload) {
  const { deliverEmail } = await import('./deliver')
  const due = await payload.find({
    collection: 'emails',
    where: {
      and: [
        { status: { equals: 'scheduled' } },
        { scheduledAt: { less_than_equal: new Date().toISOString() } },
      ],
    },
    limit: 10,
    depth: 0,
    overrideAccess: true,
  })

  for (const email of due.docs) {
    let full: Record<string, any>
    try {
      full = (await payload.findByID({
        collection: 'emails',
        id: email.id,
        depth: 0,
        overrideAccess: true,
      })) as Record<string, any>
    } catch (error) {
      payload.logger.error({ err: error }, `Scheduled send ${email.id} could not be loaded`)
      continue
    }

    if (!(await claim(payload, 'emails', email.id, 'scheduled'))) continue

    try {
      await deliverEmail(payload, full)
    } catch (error) {
      payload.logger.error({ err: error }, `Scheduled send ${email.id} failed`)
      // deliverEmail records `failed` for transport errors; this covers errors
      // thrown before the SMTP hand-off (no relay configured, corrupted row).
      await payload
        .update({
          collection: 'emails',
          id: email.id,
          data: {
            status: 'failed',
            lastEvent: 'failed',
            error: error instanceof Error ? error.message.slice(0, 900) : 'Scheduled send failed',
          },
          overrideAccess: true,
        })
        .catch(() => undefined)
    }
  }
}

async function processScheduledBroadcasts(payload: Payload) {
  const { runBroadcast } = await import('./broadcast')
  const due = await payload.find({
    collection: 'broadcasts',
    where: {
      and: [
        { status: { equals: 'queued' } },
        { scheduledAt: { less_than_equal: new Date().toISOString() } },
      ],
    },
    limit: 5,
    depth: 0,
    overrideAccess: true,
  })

  for (const broadcast of due.docs) {
    if (!(await claim(payload, 'broadcasts', broadcast.id, 'queued'))) continue
    try {
      await runBroadcast(payload, broadcast.id, { claimed: true })
    } catch (error) {
      payload.logger.error({ err: error }, `Broadcast ${broadcast.id} failed`)
      await payload
        .update({
          collection: 'broadcasts',
          id: broadcast.id,
          data: {
            status: 'failed',
            error: error instanceof Error ? error.message.slice(0, 900) : 'Broadcast failed',
          },
          overrideAccess: true,
        })
        .catch(() => undefined)
    }
  }
}

/**
 * Keeps the operational collections from growing without bound. Runs at most
 * every six hours; `MAILYARD_RETENTION_DAYS=0` disables it.
 */
async function maybePrune(payload: Payload) {
  const globalRef = globalThis as SchedulerGlobal
  const now = Date.now()
  if (globalRef.__mailyardLastPrune && now - globalRef.__mailyardLastPrune < PRUNE_INTERVAL_MS) {
    return
  }
  globalRef.__mailyardLastPrune = now

  if (!Number.isFinite(RETENTION_DAYS) || RETENTION_DAYS <= 0) return
  const cutoff = new Date(now - RETENTION_DAYS * 86_400_000).toISOString()

  for (const collection of ['api-logs', 'email-events', 'webhook-deliveries'] as const) {
    try {
      const result = await payload.delete({
        collection: collection as never,
        where: { createdAt: { less_than: cutoff } },
        overrideAccess: true,
      })
      if (result.docs.length) {
        payload.logger.info(
          `[mailyard] retention: removed ${result.docs.length} ${collection} row(s) older than ${RETENTION_DAYS}d`,
        )
      }
    } catch (error) {
      payload.logger.error({ err: error }, `Retention prune failed for ${collection}`)
    }
  }
}
