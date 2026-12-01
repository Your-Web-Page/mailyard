#!/usr/bin/env node
/**
 * End-to-end smoke test for the Resend-compatible API.
 *
 *   BASE_URL=http://localhost:3000 SEED_API_KEY=re_... node scripts/smoke.mjs
 *
 * Requires the app and an SMTP relay (npm run smtp:dev) to be running.
 */
import http from 'node:http'
import { createHmac } from 'node:crypto'

const BASE = process.env.BASE_URL || 'http://localhost:3000'
const KEY = process.env.SEED_API_KEY || ''
// These are overridable because the app may run in a container while the smoke
// process and its receiver run on the host. Defaults match a host-run app.
const SMTP_HOST = process.env.SMOKE_SMTP_HOST || '127.0.0.1'
const SMTP_PORT = Number(process.env.SMOKE_SMTP_PORT || 1025)
const WEBHOOK_PUBLIC_HOST = process.env.SMOKE_WEBHOOK_PUBLIC_HOST || '127.0.0.1'
const WEBHOOK_BIND = process.env.SMOKE_WEBHOOK_BIND || '127.0.0.1'
const ATTACHMENT_PUBLIC_URL = process.env.SMOKE_ATTACHMENT_PUBLIC_URL || `${BASE}/docs`

if (!KEY) {
  console.error('SEED_API_KEY is required (the pinned first API key configured on the app; see docs/development.md).')
  process.exit(1)
}

let passed = 0
let failed = 0
const failures = []

function check(name, ok, detail) {
  if (ok) {
    passed += 1
    console.log(`  ok   ${name}`)
  } else {
    failed += 1
    failures.push({ name, detail })
    console.log(`  FAIL ${name}${detail ? ` — ${detail}` : ''}`)
  }
}

async function api(method, path, options = {}) {
  const { body, key = KEY, headers = {}, noRetry = false } = options

  // A warmed server answers faster than the 10 req/s budget, so act like a real
  // client and honour Retry-After. The burst test opts out to observe the 429.
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(`${BASE}${path}`, {
      method,
      headers: {
        ...(key ? { authorization: `Bearer ${key}` } : {}),
        ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
        ...headers,
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
    })
    const text = await response.text()
    let json = null
    try {
      json = text ? JSON.parse(text) : null
    } catch {
      json = null
    }

    if (response.status === 429 && !noRetry && attempt < 3) {
      const retryAfter = Number(response.headers.get('retry-after')) || 1
      await new Promise((resolve) => setTimeout(resolve, retryAfter * 1000))
      continue
    }

    return { status: response.status, headers: response.headers, json, text }
  }
}

function cookieFrom(headers) {
  const cookies = headers.getSetCookie?.() ?? []
  return cookies.map((cookie) => cookie.split(';')[0]).filter(Boolean).join('; ')
}

/** Native Payload REST calls use the admin session cookie, not an API key. */
async function native(method, path, options = {}) {
  const { body, cookie, headers = {}, redirect = 'follow' } = options
  const response = await fetch(`${BASE}${path}`, {
    method,
    redirect,
    headers: {
      origin: BASE,
      ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  })
  const text = await response.text()
  let json = null
  try {
    json = text ? JSON.parse(text) : null
  } catch {
    json = null
  }
  return { status: response.status, headers: response.headers, json, text }
}

const RUN = Date.now().toString(36)
const DOMAIN = 'smoke.test'
const FROM = `Smoke <hello@${DOMAIN}>`

async function main() {
  console.log(`\nMailyard smoke test → ${BASE}\n`)

  const home = await fetch(BASE)
  check('landing page responds 200', home.status === 200)
  const docs = await fetch(`${BASE}/docs`)
  check('docs page responds 200', docs.status === 200)

  const healthResponse = await fetch(`${BASE}/api/health`)
  const healthBody = await healthResponse.json().catch(() => null)
  check(
    'health reports database, admin and relay ready',
    healthResponse.status === 200 &&
      healthBody?.checks?.database === 'ok' &&
      healthBody?.checks?.admin === 'ok' &&
      healthBody?.checks?.smtp === 'configured',
    `${healthResponse.status} ${JSON.stringify(healthBody?.checks)}`,
  )

  console.log('\n— authentication')
  const noAuth = await api('POST', '/emails', {
    body: { from: FROM, to: 'a@b.co', subject: 'x' },
    key: null,
  })
  check('401 missing_api_key', noAuth.status === 401 && noAuth.json?.name === 'missing_api_key', JSON.stringify(noAuth.json))

  const badKey = await api('POST', '/emails', {
    body: { from: FROM, to: 'a@b.co', subject: 'x' },
    key: 're_not_a_real_key',
  })
  check('401 invalid key', badKey.status === 401 && badKey.json?.name === 'validation_error', JSON.stringify(badKey.json))

  console.log('\n— admin boundaries')
  const adminEmail = process.env.SEED_ADMIN_EMAIL
  const adminPassword = process.env.SEED_ADMIN_PASSWORD
  if (adminEmail && adminPassword) {
    const adminLogin = await native('POST', '/api/users/login', {
      body: { email: adminEmail, password: adminPassword },
    })
    const adminCookie = cookieFrom(adminLogin.headers)
    check(
      'admin can sign in to the native admin API',
      adminLogin.status === 200 && Boolean(adminCookie),
      `${adminLogin.status} ${adminLogin.text.slice(0, 80)}`,
    )

    const memberEmail = `smoke-member-${RUN}@example.com`
    const memberPassword = 'smoke-member-password-123'
    const memberCreate = await native('POST', '/api/users', {
      cookie: adminCookie,
      body: { email: memberEmail, password: memberPassword, name: 'Smoke member', role: 'member' },
    })
    const memberId = memberCreate.json?.doc?.id ?? memberCreate.json?.id
    check(
      'admin can create a team member',
      (memberCreate.status === 200 || memberCreate.status === 201) && Boolean(memberId),
      `${memberCreate.status} ${memberCreate.text.slice(0, 80)}`,
    )

    const memberLogin = await native('POST', '/api/users/login', {
      body: { email: memberEmail, password: memberPassword },
    })
    const memberCookie = cookieFrom(memberLogin.headers)
    check(
      'member can sign in to the admin panel',
      memberLogin.status === 200 && Boolean(memberCookie),
      String(memberLogin.status),
    )

    const memberUsers = await native('GET', '/api/users', { cookie: memberCookie })
    const memberDocs = memberUsers.json?.docs ?? []
    check(
      'member only sees their own team record',
      memberUsers.status === 200 && memberDocs.length === 1 && memberDocs[0]?.id === memberId,
      `${memberUsers.status} ${JSON.stringify(memberDocs.map((doc) => doc.id))}`,
    )

    const adminId = adminLogin.json?.user?.id
    const memberAdminRecord = adminId
      ? await native('GET', `/api/users/${adminId}`, { cookie: memberCookie })
      : { status: 0 }
    check('member cannot read the admin account', memberAdminRecord.status >= 400, String(memberAdminRecord.status))

    const memberUserCreate = await native('POST', '/api/users', {
      cookie: memberCookie,
      body: { email: `member-created-${RUN}@example.com`, password: 'smoke-member-password-456', role: 'admin' },
    })
    check('member cannot create users', memberUserCreate.status === 403, String(memberUserCreate.status))

    const memberSendPage = await native('GET', '/admin/send', { cookie: memberCookie, redirect: 'manual' })
    const memberSendLocation = memberSendPage.headers.get('location') ?? ''
    check(
      'member is redirected away from the admin send page',
      [303, 307, 308].includes(memberSendPage.status) && memberSendLocation.includes('/admin/account'),
      `${memberSendPage.status} ${memberSendLocation}`,
    )

    const adminSettings = await native('GET', '/api/globals/settings', { cookie: adminCookie })
    check('admin can read SMTP settings', adminSettings.status === 200, String(adminSettings.status))

    const adminSendPage = await native('GET', '/admin/send', { cookie: adminCookie, redirect: 'manual' })
    check('admin can open the admin send page', adminSendPage.status === 200, `${adminSendPage.status} ${adminSendPage.text.slice(0, 80)}`)

    const adminUsers = await native('GET', '/api/users?limit=100', { cookie: adminCookie })
    check(
      'admin can list team members',
      adminUsers.status === 200 && (adminUsers.json?.docs?.length ?? 0) >= 1,
      `${adminUsers.status} ${adminUsers.json?.docs?.length ?? 'no docs'}`,
    )

    const memberAccountPage = await native('GET', '/admin/account', { cookie: memberCookie, redirect: 'manual' })
    check('member can open their own account page', memberAccountPage.status === 200, String(memberAccountPage.status))

    const memberApiKeyPage = await native('GET', '/admin/api-keys/new', { cookie: memberCookie, redirect: 'manual' })
    check(
      'member is redirected away from the admin API key page',
      [303, 307, 308].includes(memberApiKeyPage.status),
      String(memberApiKeyPage.status),
    )

    const memberWebhookPage = await native('GET', '/admin/webhooks/new', { cookie: memberCookie, redirect: 'manual' })
    check(
      'member is redirected away from the admin webhook page',
      [303, 307, 308].includes(memberWebhookPage.status),
      String(memberWebhookPage.status),
    )

    const memberSettings = await native('GET', '/api/globals/settings', { cookie: memberCookie })
    check('member cannot read SMTP settings', memberSettings.status === 403, String(memberSettings.status))

    const memberOperations = await native('GET', '/api/globals/operations', { cookie: memberCookie })
    check(
      'member cannot read the operations global',
      memberOperations.status === 403,
      String(memberOperations.status),
    )

    const memberDomain = await native('POST', '/api/domains', {
      cookie: memberCookie,
      body: { name: `member-${RUN}.test` },
    })
    check('member cannot create domains through the admin REST API', memberDomain.status === 403, String(memberDomain.status))

    if (memberId) {
      const removed = await native('DELETE', `/api/users/${memberId}`, { cookie: adminCookie })
      check('smoke member removed', removed.status === 200, String(removed.status))
    }
  } else {
    console.log('  skip  set SEED_ADMIN_EMAIL and SEED_ADMIN_PASSWORD to test admin boundaries')
  }

  console.log('\n— validation')
  const missingFrom = await api('POST', '/emails', { body: { to: 'a@b.co', subject: 'x' } })
  check(
    '422 missing from',
    missingFrom.status === 422 && /Missing `from`/.test(missingFrom.json?.message || ''),
    JSON.stringify(missingFrom.json),
  )

  const badTo = await api('POST', '/emails', { body: { from: FROM, to: 'not-an-email', subject: 'x' } })
  check('422 invalid to', badTo.status === 422, JSON.stringify(badTo.json))

  console.log('\n— domains')
  let created = await api('POST', '/domains', {
    body: { name: DOMAIN, smtp: { host: SMTP_HOST, port: SMTP_PORT, secure: false } },
  })
  if (created.status === 409) {
    // Re-running the suite reuses the domain created by an earlier pass.
    const all = await api('GET', '/domains?limit=100')
    const existing = all.json?.data?.find((domain) => domain.name === DOMAIN)
    created = { status: 201, json: existing }
  }
  check(
    'domain created and SMTP-verified (201)',
    created.status === 201 && created.json?.status === 'verified',
    JSON.stringify(created.json),
  )
  const domainId = created.json?.id

  const domains = await api('GET', '/domains')
  check('domain list shape', domains.json?.object === 'list' && Array.isArray(domains.json?.data))

  const verified = await api('POST', `/domains/${domainId}/verify`)
  check('domain verify → verified', verified.status === 200 && verified.json?.status === 'verified', JSON.stringify(verified.json))
  check('domain exposes records array', Array.isArray(verified.json?.records) && verified.json.records.length > 0)



  console.log('\n— sending')
  const sent = await api('POST', '/emails', {
    body: {
      from: FROM,
      to: 'alice@example.com',
      subject: `Smoke ${RUN}`,
      html: '<h1>Hello</h1><p>Body</p>',
      tags: [{ name: 'suite', value: 'smoke' }],
    },
  })
  check('send returns 200 with an id', sent.status === 200 && typeof sent.json?.id === 'string', JSON.stringify(sent.json))
  check(
    'rate limit headers on every response',
    Boolean(sent.headers.get('ratelimit-limit') && sent.headers.get('ratelimit-remaining')),
  )
  const emailId = sent.json?.id

  const fetched = await api('GET', `/emails/${emailId}`)
  check('email retrievable by id', fetched.status === 200 && fetched.json?.id === emailId)
  check('email last_event is an unprefixed enum', fetched.json?.last_event === 'sent', JSON.stringify(fetched.json?.last_event))
  check('email exposes message_id', typeof fetched.json?.message_id === 'string' && fetched.json.message_id.length > 0, JSON.stringify(fetched.json?.message_id))
  check('html preserved', String(fetched.json?.html).includes('<h1>Hello</h1>'))
  check(
    'tags serialized as [{ name, value }]',
    Array.isArray(fetched.json?.tags) &&
      fetched.json.tags.length === 1 &&
      fetched.json.tags[0]?.name === 'suite' &&
      fetched.json.tags[0]?.value === 'smoke',
    JSON.stringify(fetched.json?.tags),
  )

  const list = await api('GET', '/emails?limit=5')
  check('email list shape', list.json?.object === 'list' && Array.isArray(list.json?.data) && list.json.data.length > 0)

  const missing = await api('GET', '/emails/00000000-0000-0000-0000-000000000000')
  check('404 unknown email', missing.status === 404 && missing.json?.name === 'not_found', JSON.stringify(missing.json))

  console.log('\n— attachments')
  const withAttachment = await api('POST', '/emails', {
    body: {
      from: FROM,
      to: 'bob@example.com',
      subject: 'Attachment',
      html: '<p>see attached</p>',
      attachments: [
        {
          filename: 'hello.txt',
          content: Buffer.from('hello world').toString('base64'),
          content_type: 'text/plain',
        },
      ],
    },
  })
  check('attachment send 200', withAttachment.status === 200, JSON.stringify(withAttachment.json))
  const attachments = await api('GET', `/emails/${withAttachment.json?.id}/attachments`)
  check(
    'attachment metadata (name + size)',
    attachments.json?.data?.[0]?.filename === 'hello.txt' && attachments.json?.data?.[0]?.size === 11,
    JSON.stringify(attachments.json),
  )

  const attachmentId = attachments.json?.data?.[0]?.id
  const downloadUrl = attachments.json?.data?.[0]?.download_url
  check(
    'attachment has a signed download url',
    typeof downloadUrl === 'string' && Boolean(attachments.json?.data?.[0]?.expires_at),
    JSON.stringify(attachments.json?.data?.[0]),
  )

  const attachmentMeta = await api('GET', `/emails/${withAttachment.json?.id}/attachments/${attachmentId}`)
  check(
    'single attachment retrievable',
    attachmentMeta.status === 200 && attachmentMeta.json?.id === attachmentId,
    JSON.stringify(attachmentMeta.json),
  )

  if (typeof downloadUrl === 'string') {
    const download = await fetch(downloadUrl)
    const downloaded = await download.text()
    check('signed download returns the bytes', download.status === 200 && downloaded === 'hello world', `${download.status} ${downloaded.slice(0, 20)}`)

    const tampered = await fetch(downloadUrl.replace(/signature=./, 'signature=0'))
    check('tampered download signature rejected', tampered.status === 403, String(tampered.status))
  } else {
    check('signed download returns the bytes', false, 'no signed download URL')
    check('tampered download signature rejected', false, 'no signed download URL')
  }

  const pathAttachment = await api('POST', '/emails', {
    body: {
      from: FROM,
      to: 'path@example.com',
      subject: 'Path attachment',
      html: '<p>remote</p>',
      attachments: [{ filename: 'page.html', path: ATTACHMENT_PUBLIC_URL }],
    },
  })
  check('attachments accept a remote path', pathAttachment.status === 200, JSON.stringify(pathAttachment.json))
  const pathMeta = await api('GET', `/emails/${pathAttachment.json?.id}/attachments`)
  check(
    'path attachment downloaded and stored',
    (pathMeta.json?.data?.[0]?.size ?? 0) > 100 && pathMeta.json?.data?.[0]?.content_type?.includes('text/html'),
    JSON.stringify(pathMeta.json?.data?.[0]),
  )

  console.log('\n— idempotency & batch')
  const idem = `smoke-${RUN}`
  const first = await api('POST', '/emails', {
    body: { from: FROM, to: 'idem@example.com', subject: 'Idem', html: '<p>x</p>' },
    headers: { 'idempotency-key': idem },
  })
  const second = await api('POST', '/emails', {
    body: { from: FROM, to: 'idem@example.com', subject: 'Idem', html: '<p>x</p>' },
    headers: { 'idempotency-key': idem },
  })
  check('idempotent replay returns the same id', Boolean(first.json?.id) && first.json.id === second.json?.id, `${first.json?.id} vs ${second.json?.id}`)

  const batch = await api('POST', '/emails/batch', {
    body: [
      { from: FROM, to: 'c@example.com', subject: 'B1', html: '<p>1</p>' },
      { from: FROM, to: 'd@example.com', subject: 'B2', html: '<p>2</p>' },
    ],
  })
  check('batch returns two ids', batch.status === 200 && batch.json?.data?.length === 2, JSON.stringify(batch.json))

  console.log('\n— api keys')
  const newKey = await api('POST', '/api-keys', { body: { name: 'Smoke key', permission: 'sending_access' } })
  check('key created with re_ token', newKey.status === 201 && String(newKey.json?.token).startsWith('re_'))
  const restricted = await api('GET', '/domains', { key: newKey.json?.token })
  check(
    'sending-only key rejected on full endpoints',
    restricted.status === 401 && restricted.json?.name === 'restricted_api_key',
    JSON.stringify(restricted.json),
  )
  const scopedSend = await api('POST', '/emails', {
    body: { from: FROM, to: 'e@example.com', subject: 'Scoped', html: '<p>x</p>' },
    key: newKey.json?.token,
  })
  check('sending-only key can send', scopedSend.status === 200)
  const deletedKey = await api('DELETE', `/api-keys/${newKey.json?.id}`)
  check('key deleted', deletedKey.status === 200 && deletedKey.json?.deleted === true)

  console.log('\n— audiences & contacts')
  const audience = await api('POST', '/audiences', { body: { name: `Smoke ${RUN}` } })
  check('audience created', audience.status === 201 && Boolean(audience.json?.id))
  const audienceId = audience.json?.id

  const contact = await api('POST', `/audiences/${audienceId}/contacts`, {
    body: { email: 'fan@example.com', first_name: 'Fan', last_name: 'One' },
  })
  check('contact created', contact.status === 201 && Boolean(contact.json?.id))

  const contactGet = await api('GET', '/contacts/fan@example.com')
  check('contact lookup by email', contactGet.status === 200 && contactGet.json?.email === 'fan@example.com', JSON.stringify(contactGet.json))

  const duplicate = await api('POST', `/audiences/${audienceId}/contacts`, {
    body: { email: 'fan@example.com', first_name: 'Fan', last_name: 'Updated' },
  })
  check('duplicate contact updates in place', duplicate.json?.id === contact.json?.id)

  const contactsList = await api('GET', `/audiences/${audienceId}/contacts`)
  check('audience contacts list has one row', contactsList.json?.data?.length === 1, String(contactsList.json?.data?.length))

  console.log('\n— broadcasts')
  const broadcast = await api('POST', '/broadcasts', {
    body: {
      name: `Broadcast ${RUN}`,
      audience_id: audienceId,
      from: FROM,
      subject: 'News',
      html: '<h1>News</h1>',
    },
  })
  check('broadcast draft created', broadcast.status === 201 && broadcast.json?.status === 'draft', JSON.stringify(broadcast.json))

  const broadcastSend = await api('POST', `/broadcasts/${broadcast.json?.id}/send`, { body: {} })
  check('broadcast send 200', broadcastSend.status === 200, JSON.stringify(broadcastSend.json))
  const broadcastGet = await api('GET', `/broadcasts/${broadcast.json?.id}`)
  check('broadcast marked sent', broadcastGet.json?.status === 'sent', JSON.stringify(broadcastGet.json?.status))

  console.log('\n— webhooks')
  // Remove endpoints left over from earlier runs so the local receiver only
  // sees this run's deliveries.
  const staleHooks = await api('GET', '/webhooks?limit=100')
  for (const stale of staleHooks.json?.data ?? []) {
    if (String(stale.endpoint).includes(`${WEBHOOK_PUBLIC_HOST}:4321`)) {
      await api('DELETE', `/webhooks/${stale.id}`)
    }
  }

  const received = []
  const server = http.createServer((request, response) => {
    let body = ''
    request.on('data', (chunk) => {
      body += chunk
    })
    request.on('end', () => {
      received.push({ headers: request.headers, body })
      response.writeHead(200)
      response.end('ok')
    })
  })
  await new Promise((resolve) => server.listen(4321, WEBHOOK_BIND, resolve))

  const hook = await api('POST', '/webhooks', {
    body: { endpoint: `http://${WEBHOOK_PUBLIC_HOST}:4321/hook`, events: ['email.sent'] },
  })
  check('webhook created with whsec_ secret', hook.status === 201 && String(hook.json?.signing_secret).startsWith('whsec_'), JSON.stringify(hook.json))

  const hookSend = await api('POST', '/emails', {
    body: { from: FROM, to: 'hook@example.com', subject: 'Hook', html: '<p>hook</p>' },
  })
  check('email for webhook sent', hookSend.status === 200)
  await new Promise((resolve) => setTimeout(resolve, 1500))

  check('webhook receiver got a delivery', received.length >= 1, `${received.length} deliveries`)
  const delivery = received[received.length - 1]
  if (delivery) {
    const id = delivery.headers['svix-id']
    const timestamp = delivery.headers['svix-timestamp']
    const signature = delivery.headers['svix-signature']
    const key = Buffer.from(String(hook.json.signing_secret).replace('whsec_', ''), 'base64')
    const expected = createHmac('sha256', key).update(`${id}.${timestamp}.${delivery.body}`).digest('base64')
    check('svix signature verifies', signature === `v1,${expected}`)

    let parsed = null
    try {
      parsed = JSON.parse(delivery.body)
    } catch {
      parsed = null
    }
    check('webhook payload shape', parsed?.type === 'email.sent' && parsed?.data?.id === hookSend.json?.id)
  }

  const hookEvents = await api('GET', `/webhooks/${hook.json?.id}/events`)
  check('webhook delivery logged', (hookEvents.json?.data?.length ?? 0) >= 1)
  await new Promise((resolve) => server.close(resolve))
  // Keep repeated runs clean: this endpoint is gone after the test.
  await api('DELETE', `/webhooks/${hook.json?.id}`)

  console.log('\n— relay failure')
  let deadDomain = await api('POST', '/domains', {
    body: { name: 'fail.test', smtp: { host: SMTP_HOST, port: 9, secure: false, username: '', password: '' } },
  })
  if (deadDomain.status === 409) {
    const allDomains = await api('GET', '/domains?limit=100')
    deadDomain = { status: 201, json: allDomains.json?.data?.find((domain) => domain.name === 'fail.test') }
  }
  check('domain with an unreachable relay is still created', deadDomain.status === 201, JSON.stringify(deadDomain.json))

  const firstPage = await api('GET', '/domains?limit=1')
  check(
    'list endpoints paginate',
    firstPage.json?.object === 'list' && firstPage.json?.data?.length === 1 && firstPage.json?.has_more === true,
    JSON.stringify({ n: firstPage.json?.data?.length, more: firstPage.json?.has_more }),
  )
  const nextPage = await api('GET', `/domains?limit=1&after=${firstPage.json?.data?.[0]?.id}`)
  check(
    'after cursor moves to the next page',
    nextPage.status === 200 && nextPage.json?.data?.[0]?.id !== firstPage.json?.data?.[0]?.id,
    JSON.stringify(nextPage.json?.data?.[0]?.id),
  )
  const deadSend = await api('POST', '/emails', {
    body: { from: 'x@fail.test', to: 'y@example.com', subject: 'Nope', html: '<p>n</p>' },
  })
  // Strict workspaces reject the unverified domain before the relay is used;
  // relaxed development workspaces reach the dead relay and surface its error.
  if (deadSend.status === 403) {
    check(
      'unverified domain rejected before the dead relay',
      deadSend.json?.name === 'validation_error' && /not verified/i.test(String(deadSend.json?.message)),
      JSON.stringify(deadSend.json),
    )
  } else {
    check(
      'dead relay returns 500 application_error with the SMTP message',
      deadSend.status === 500 && deadSend.json?.name === 'application_error' && Boolean(deadSend.json?.message),
      JSON.stringify(deadSend.json),
    )
  }
  await api('DELETE', `/domains/${deadDomain.json?.id}`)

  console.log('\n— scheduling')
  const scheduled = await api('POST', '/emails', {
    body: { from: FROM, to: 'later@example.com', subject: 'Later', html: '<p>later</p>', scheduled_at: 'in 2 hours' },
  })
  check('scheduled email created', Boolean(scheduled.json?.id), JSON.stringify(scheduled.json))

  const scheduledGet = await api('GET', `/emails/${scheduled.json.id}`)
  check('scheduled email marked scheduled', scheduledGet.json?.last_event === 'scheduled', JSON.stringify(scheduledGet.json?.last_event))

  const rescheduled = await api('PATCH', `/emails/${scheduled.json.id}`, { body: { scheduled_at: 'in 3 hours' } })
  check('reschedule returns the email', rescheduled.status === 200 && Boolean(rescheduled.json?.scheduled_at), JSON.stringify(rescheduled.json))

  const canceled = await api('POST', `/emails/${scheduled.json.id}/cancel`)
  check('cancel marks it canceled', canceled.status === 200 && canceled.json?.last_event === 'canceled', JSON.stringify(canceled.json?.last_event))

  const soon = await api('POST', '/emails', {
    body: {
      from: FROM,
      to: 'soon@example.com',
      subject: 'Soon',
      html: '<p>soon</p>',
      scheduled_at: new Date(Date.now() + 3000).toISOString(),
    },
  })
  console.log('  … waiting for the scheduler (20s)')
  await new Promise((resolve) => setTimeout(resolve, 20_000))
  const soonGet = await api('GET', `/emails/${soon.json?.id}`)
  check(
    'scheduler delivered the scheduled email',
    soonGet.json?.last_event === 'sent',
    JSON.stringify({ last: soonGet.json?.last_event }),
  )

  console.log('\n— rate limiting')
  const burst = await Promise.all(
    Array.from({ length: 30 }, () => api('GET', '/emails?limit=1', { noRetry: true })),
  )
  const limited = burst.filter((result) => result.status === 429)
  check(
    'burst returns 429 rate_limit_exceeded',
    limited.length > 0 && limited[0].json?.name === 'rate_limit_exceeded',
    `${limited.length} of 30 limited`,
  )

  console.log(`\n${passed} passed, ${failed} failed\n`)
  if (failed) {
    for (const failure of failures) console.log(`  FAIL ${failure.name} — ${failure.detail}`)
    process.exit(1)
  }
}

main().catch((error) => {
  console.error(error)
  process.exit(1)
})
