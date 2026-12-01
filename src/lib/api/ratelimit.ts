export type RateInfo = {
  allowed: boolean
  limit: number
  remaining: number
  reset: number
}

type Bucket = { windowStart: number; count: number }

const WINDOW_MS = 1000
const buckets = new Map<string, Bucket>()

/**
 * Fixed-window limiter, one bucket per API key. Resend exposes the same four
 * headers on every response; the numbers here feed those headers.
 */
export function consume(key: string, limit: number): RateInfo {
  const now = Date.now()
  if (buckets.size > 5000) buckets.clear()

  const bucket = buckets.get(key)
  if (!bucket || now - bucket.windowStart >= WINDOW_MS) {
    buckets.set(key, { windowStart: now, count: 1 })
    return { allowed: true, limit, remaining: Math.max(0, limit - 1), reset: 1 }
  }

  bucket.count += 1
  const remaining = Math.max(0, limit - bucket.count)
  const reset = Math.max(1, Math.ceil((WINDOW_MS - (now - bucket.windowStart)) / 1000))
  return { allowed: bucket.count <= limit, limit, remaining, reset }
}
