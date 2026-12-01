import type { Payload } from 'payload'

import { sendEmail } from './compose'
import { htmlToText } from './utils'

type BroadcastDoc = Record<string, any>

/** Contacts are read in pages so large audiences are not silently truncated. */
const CONTACT_PAGE_SIZE = 200

/**
 * Flips a draft/queued broadcast to `sending` only if it is still in one of
 * those states. MongoDB applies the filtered update atomically, so concurrent
 * send-now clicks and scheduler ticks have exactly one winner.
 */
export async function claimBroadcast(
  payload: Payload,
  broadcastId: string | number,
): Promise<BroadcastDoc | null> {
  // Payload's collection `update` reads matching docs and then updates them by
  // id, which is not atomic. The database adapter's `updateOne` is a single
  // filtered findOneAndUpdate, so exactly one concurrent caller can match.
  const result = await payload.db.updateOne({
    collection: 'broadcasts',
    where: {
      and: [
        { id: { equals: broadcastId } },
        { status: { in: ['draft', 'queued'] } },
      ],
    },
    data: { status: 'sending', updatedAt: new Date().toISOString() },
  })

  return (result as BroadcastDoc | null) ?? null
}

/**
 * Sends a broadcast to every subscribed contact in its audience, one email per
 * recipient, through the same SMTP path as the transactional API.
 *
 * Callers other than the scheduler must let this function claim the row. The
 * scheduler already claims `queued → sending` before calling, so it passes
 * `claimed: true` to avoid a second claim.
 */
export async function runBroadcast(
  payload: Payload,
  broadcastId: string | number,
  options: { claimed?: boolean } = {},
) {
  const broadcast = (await payload.findByID({
    collection: 'broadcasts',
    id: broadcastId,
    depth: 1,
    overrideAccess: true,
  })) as BroadcastDoc

  if (!broadcast) throw new Error('Broadcast not found')
  if (broadcast.status === 'sent') return broadcast
  if (!broadcast.audience) throw new Error('Broadcast has no audience')
  if (!broadcast.from || !broadcast.subject) throw new Error('Broadcast is missing a sender or subject')
  if (!broadcast.html && !broadcast.text) throw new Error('Broadcast is missing html or text content')

  if (!options.claimed) {
    const claimed = await claimBroadcast(payload, broadcast.id)
    if (!claimed) {
      const latest = (await payload.findByID({
        collection: 'broadcasts',
        id: broadcast.id,
        depth: 0,
        overrideAccess: true,
      })) as BroadcastDoc | null

      if (latest?.status === 'sent') return latest
      throw new Error(
        latest?.status === 'sending'
          ? 'This broadcast is already being sent.'
          : 'This broadcast cannot be sent from its current status.',
      )
    }
  }

  const audienceId =
    typeof broadcast.audience === 'object' ? broadcast.audience.id : broadcast.audience

  let recipients = 0
  let sent = 0
  let failed = 0
  let page = 1

  for (;;) {
    const contacts = await payload.find({
      collection: 'contacts',
      where: {
        and: [{ audience: { equals: audienceId } }, { unsubscribed: { not_equals: true } }],
      },
      limit: CONTACT_PAGE_SIZE,
      page,
      depth: 0,
      overrideAccess: true,
    })

    recipients += contacts.docs.length

    for (const contact of contacts.docs as BroadcastDoc[]) {
      try {
        const { doc } = await sendEmail(payload, {
          from: broadcast.from,
          to: contact.email,
          subject: broadcast.subject,
          html: broadcast.html ?? '',
          text: broadcast.text || (broadcast.html ? htmlToText(broadcast.html) : ''),
          reply_to: broadcast.reply_to ?? [],
          broadcastId: broadcast.id,
          apiKeyName: 'Broadcast',
        })
        if (doc.status === 'failed') failed += 1
        else sent += 1
      } catch {
        failed += 1
      }
    }

    if (!contacts.hasNextPage) break
    page += 1
  }

  const updated = await payload.update({
    collection: 'broadcasts',
    id: broadcast.id,
    data: {
      status: failed > 0 && sent === 0 ? 'failed' : 'sent',
      sentAt: new Date().toISOString(),
      stats: { recipients, sent, failed },
      error: failed > 0 ? `${failed} recipient(s) could not be delivered` : null,
    },
    overrideAccess: true,
  })

  return updated
}
