import { ApiError } from './errors'

export async function readJson<T = Record<string, unknown>>(request: Request): Promise<T> {
  try {
    const parsed = await request.json()
    if (parsed === null || typeof parsed !== 'object') {
      throw new ApiError(400, 'validation_error', 'Request body must be a JSON object.')
    }
    return parsed as T
  } catch (error) {
    if (error instanceof ApiError) throw error
    throw new ApiError(400, 'validation_error', 'Invalid JSON body.')
  }
}

export function parseLimit(url: URL, fallback = 20, max = 100): number {
  const raw = url.searchParams.get('limit')
  if (!raw) return fallback
  const value = Number.parseInt(raw, 10)
  if (Number.isNaN(value) || value < 1) return fallback
  return Math.min(value, max)
}

export function requireString(value: unknown, field: string): string {
  if (typeof value !== 'string' || value.trim() === '') {
    throw new ApiError(422, 'missing_required_field', `Missing \`${field}\` field`)
  }
  return value.trim()
}

export function optionalString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined
}

export function stringArray(value: unknown): string[] | undefined {
  if (value == null) return undefined
  if (typeof value === 'string') return [value]
  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string')
  }
  return undefined
}

export function boolValue(value: unknown): boolean | undefined {
  return typeof value === 'boolean' ? value : undefined
}

export function numberValue(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) return value
  if (typeof value === 'string' && value.trim() !== '') {
    const parsed = Number(value)
    return Number.isFinite(parsed) ? parsed : undefined
  }
  return undefined
}
