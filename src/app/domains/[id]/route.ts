import type { NextRequest } from 'next/server'

import { findDomain } from '@/lib/api/queries'
import { optionsResponse, withApi } from '@/lib/api/response'
import { readJson } from '@/lib/api/validate'
import { verifyDomainRecord } from '@/lib/domains'
import { serializeDomain } from '@/lib/resend'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

type RouteContext = { params: Promise<{ id: string }> }

type DomainPatchBody = {
  capabilities?: { sending?: 'enabled' | 'disabled'; receiving?: 'enabled' | 'disabled' }
  /** Native extension: the admin-managed SMTP server this domain sends through. */
  smtp_server?: string | null
  smtp?: {
    host?: string
    port?: number
    secure?: boolean
    username?: string
    password?: string
    fromEmail?: string
    fromName?: string
  }
  region?: string
}

export function OPTIONS() {
  return optionsResponse()
}

export async function GET(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findDomain(payload, id)
    return { status: 200, body: serializeDomain(doc) }
  })
}

export async function PATCH(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload, request: req }) => {
    const doc = await findDomain(payload, id)
    const body = await readJson<DomainPatchBody>(req)

    const data: Record<string, unknown> = {}
    if (body.capabilities) {
      data.capabilities = {
        sending: body.capabilities.sending ?? doc.capabilities?.sending ?? 'enabled',
        receiving: body.capabilities.receiving ?? doc.capabilities?.receiving ?? 'disabled',
      }
    }
    if (body.region) data.region = body.region

    if (body.smtp_server !== undefined) {
      if (body.smtp_server) {
        const server = await payload
          .findByID({
            collection: 'smtp-servers',
            id: String(body.smtp_server),
            depth: 0,
            overrideAccess: true,
          })
          .catch(() => null)
        if (!server) {
          return {
            status: 404,
            body: { statusCode: 404, name: 'not_found', message: 'SMTP server not found.' },
          }
        }
        data.smtpServer = String(body.smtp_server)
      } else {
        data.smtpServer = null
      }
    }

    if (body.smtp) {
      const host = body.smtp.host ?? ''
      data.smtp = {
        enabled: Boolean(host),
        host,
        port: body.smtp.port ?? doc.smtp?.port ?? 587,
        secure: Boolean(body.smtp.secure),
        username: body.smtp.username ?? doc.smtp?.username ?? '',
        password: body.smtp.password ?? doc.smtp?.password ?? '',
        fromEmail: body.smtp.fromEmail ?? doc.smtp?.fromEmail ?? '',
        fromName: body.smtp.fromName ?? doc.smtp?.fromName ?? '',
      }
    }

    await payload.update({
      collection: 'domains',
      id: doc.id,
      data: data as Record<string, never>,
      overrideAccess: true,
    })

    const fresh = await findDomain(payload, id)
    const result =
      body.smtp || body.smtp_server !== undefined
        ? await verifyDomainRecord(payload, fresh)
        : await findDomain(payload, id)
    return { status: 200, body: serializeDomain(result) }
  })
}

export async function DELETE(request: NextRequest, context: RouteContext) {
  const { id } = await context.params
  return withApi(request, {}, async ({ payload }) => {
    const doc = await findDomain(payload, id)
    await payload.delete({ collection: 'domains', id: doc.id, overrideAccess: true })
    return { status: 200, body: { object: 'domain', id: doc.resendId, deleted: true } }
  })
}
