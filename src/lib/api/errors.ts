/**
 * Resend-compatible errors: every failure is `{ statusCode, name, message }`
 * with a matching HTTP status.
 */
export class ApiError extends Error {
  statusCode: number
  apiName: string

  constructor(statusCode: number, name: string, message: string) {
    super(message)
    this.statusCode = statusCode
    this.apiName = name
  }

  toJSON() {
    return { statusCode: this.statusCode, name: this.apiName, message: this.message }
  }
}

export const missingApiKey = () => new ApiError(401, 'missing_api_key', 'Missing API Key')
export const invalidApiKey = () => new ApiError(401, 'validation_error', 'API key is invalid')
export const restrictedApiKey = () =>
  new ApiError(401, 'restricted_api_key', 'This API key is restricted to only send emails.')
export const notFound = (what: string) => new ApiError(404, 'not_found', `${what} not found`)
export const missingField = (field: string) =>
  new ApiError(422, 'missing_required_field', `Missing \`${field}\` field`)
export const invalidField = (field: string, detail?: string) =>
  new ApiError(422, 'validation_error', `Invalid \`${field}\` field.${detail ? ` ${detail}` : ''}`)
export const applicationError = (message: string) =>
  new ApiError(500, 'application_error', message)
export const rateLimited = () =>
  new ApiError(429, 'rate_limit_exceeded', 'Too many requests. Please try again later.')
