import type { Payload } from 'payload'

import { SendError, SmtpNotConfiguredError } from '@/lib/mail-error'
import { workspaceSettings } from '@/lib/smtp'
import { authenticate, type ApiKeyDoc } from './auth'
import { ApiError, applicationError, rateLimited, restrictedApiKey } from './errors'
import { consume, type RateInfo } from './ratelimit'

export const CORS_HEADERS: Record<string, string> = {
  'access-control-allow-origin': '*',
  'access-control-allow-methods': 'GET, POST, PATCH, PUT, DELETE, OPTIONS',
  'access-control-allow-headers': 'Authorization, Content-Type, Idempotency-Key',
  'access-control-max-age': '86400',
}

export function optionsResponse(): Response {
  return new Response(null, { status: 204, headers: CORS_HEADERS })
}

export type ApiContext = {
  payload: Payload
  apiKey: ApiKeyDoc
  rate: RateInfo
  request: Request
  requestId: string
  url: URL
}

export type ApiResult = { status?: number; body: unknown; headers?: Record<string, string> }

export type ApiOptions = {
  /** `full` endpoints reject sending-only keys, exactly like Resend. */
  access?: 'full' | 'send'
}

let limitCache: { value: number; at: number } | null = null

// Attachments are capped at 8 MB before base64 encoding, so a legitimate send
// stays below this. Anything larger is rejected before the body is parsed.
const MAX_BODY_BYTES = Number(process.env.MAILYARD_MAX_BODY_BYTES || 12 * 1024 * 1024)

async function rateLimitFor(payload: Payload): Promise<number> {
  if (limitCache && Date.now() - limitCache.at < 30_000) return limitCache.value
  const settings = await workspaceSettings(payload)
  const value = Number(settings.rateLimitPerSecond) || 10
  limitCache = { value, at: Date.now() }
  return value
}

export function jsonResponse(
  body: unknown,
  options: {
    status?: number
    rate?: RateInfo
    requestId?: string
    headers?: Record<string, string>
  } = {},
): Response {
  const headers = new Headers(CORS_HEADERS)
  headers.set('content-type', 'application/json; charset=utf-8')
  headers.set('cache-control', 'no-store')
  if (options.rate) {
    headers.set('ratelimit-limit', String(options.rate.limit))
    headers.set('ratelimit-remaining', String(options.rate.remaining))
    headers.set('ratelimit-reset', String(options.rate.reset))
  }
  if (options.requestId) headers.set('x-request-id', options.requestId)
  for (const [key, value] of Object.entries(options.headers ?? {})) headers.set(key, value)
  return new Response(JSON.stringify(body), { status: options.status ?? 200, headers })
}

/**
 * Wraps a Resend-compatible endpoint with authentication, rate limiting,
 * request logging and error serialization.
 */
export async function withApi(
  request: Request,
  options: ApiOptions,
  handler: (ctx: ApiContext) => Promise<ApiResult>,
): Promise<Response> {
  const started = Date.now()
  const requestId = crypto.randomUUID()
  const url = new URL(request.url)
  const method = request.method.toUpperCase()

  let payload: Payload | null = null
  let apiKey: ApiKeyDoc | null = null
  let rate: RateInfo = { allowed: true, limit: 0, remaining: 0, reset: 0 }

  try {
    const auth = await authenticate(request)
    payload = auth.payload
    apiKey = auth.apiKey

    if ((options.access ?? 'full') === 'full' && apiKey.permission === 'sending_access') {
      throw restrictedApiKey()
    }

    rate = consume(String(apiKey.resendId), await rateLimitFor(payload))
    if (!rate.allowed) throw rateLimited()

    const declared = Number(request.headers.get('content-length') ?? 0)
    if (Number.isFinite(declared) && declared > MAX_BODY_BYTES) {
      throw new ApiError(
        413,
        'payload_too_large',
        `Request body exceeds the ${Math.round(MAX_BODY_BYTES / (1024 * 1024))}MB limit.`,
      )
    }

    const result = await handler({
      payload,
      apiKey,
      rate,
      request,
      requestId,
      url,
    })

    await logRequest(payload, {
      requestId,
      method,
      endpoint: url.pathname,
      statusCode: result.status ?? 200,
      apiKeyName: apiKey.name,
      userAgent: request.headers.get('user-agent') ?? undefined,
      durationMs: Date.now() - started,
    })

    return jsonResponse(result.body, {
      status: result.status ?? 200,
      rate,
      requestId,
      headers: result.headers,
    })
  } catch (error) {
    const apiError = normalizeError(error)

    if (!(error instanceof ApiError)) {
      const details = (error as { data?: { errors?: unknown } })?.data?.errors
      console.error(
        '[mailyard] unhandled API error:',
        error,
        details ? `details=${JSON.stringify(details)}` : '',
      )
    }

    if (payload) {
      await logRequest(payload, {
        requestId,
        method,
        endpoint: url.pathname,
        statusCode: apiError.statusCode,
        apiKeyName: apiKey?.name,
        userAgent: request.headers.get('user-agent') ?? undefined,
        durationMs: Date.now() - started,
      })
    }

    return jsonResponse(apiError.toJSON(), {
      status: apiError.statusCode,
      rate,
      requestId,
      headers: apiError.statusCode === 429 ? { 'retry-after': String(rate.reset || 1) } : undefined,
    })
  }
}

/** Maps transport failures onto Resend's error names instead of a generic 500. */
function normalizeError(error: unknown): ApiError {
  if (error instanceof ApiError) return error
  if (error instanceof SendError) return applicationError(error.message)
  if (error instanceof SmtpNotConfiguredError) return applicationError(error.message)
  return new ApiError(500, 'internal_server_error', 'Internal server error')
}

async function logRequest(
  payload: Payload,
  data: {
    requestId: string
    method: string
    endpoint: string
    statusCode: number
    apiKeyName?: string | null
    userAgent?: string
    durationMs: number
  },
) {
  try {
    await payload.create({
      collection: 'api-logs',
      data: {
        requestId: data.requestId,
        method: data.method,
        endpoint: data.endpoint,
        statusCode: data.statusCode,
        apiKeyName: data.apiKeyName ?? null,
        userAgent: data.userAgent ?? null,
        durationMs: data.durationMs,
      },
      overrideAccess: true,
    })
  } catch {
    // Logging must never break an API response.
  }
}
