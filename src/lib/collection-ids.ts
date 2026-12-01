import { newId } from './crypto'

/**
 * Payload's create forms are a first-class admin surface, but `resendId` is a
 * required, read-only API identifier. Generate it for every collection that
 * exposes a create form so editors never have to know about it.
 */
export function ensureResendId<T extends Record<string, any>>(
  data: T | undefined,
): T & { resendId: string } {
  const next = (data ?? {}) as T & { resendId?: string }
  if (typeof next.resendId !== 'string' || !next.resendId.trim()) {
    next.resendId = newId()
  }
  return next as T & { resendId: string }
}
