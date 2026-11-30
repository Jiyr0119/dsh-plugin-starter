/**
 * Pure request validation for the `greet` Remote method.
 *
 * The gateway's source-mode fallback only proves the payload is JSON-safe; it does
 * not check business types. Every Remote method therefore validates its own input,
 * and this module is the testable half of that rule. It imports nothing, so the unit
 * test runs without the platform packages.
 */
import { NAME_MAX } from '../shared'

export { NAME_MAX }
import type { GreetRequest } from '../shared'

/** A field-level validation failure, converted to a RemoteError at the boundary. */
export class BadRequestError extends Error {
  /** Offending wire field. */
  readonly field: string

  /**
   * @param field - wire field that failed validation.
   * @param message - human diagnostic.
   */
  constructor(field: string, message: string) {
    super(message)
    this.name = 'BadRequestError'
    this.field = field
  }
}

/**
 * Validate an untrusted `greet` payload.
 * @param value - decoded wire value.
 * @returns the normalized request (`name` defaults to `world`).
 * @throws BadRequestError when a present field has the wrong type or is out of range.
 */
export function parseGreetRequest(value: unknown): GreetRequest {
  if (value === undefined || value === null) return { name: 'world' }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('request', 'request must be an object')
  }
  const raw = value as Record<string, unknown>
  if (raw.name === undefined) return { name: 'world' }
  if (typeof raw.name !== 'string') throw new BadRequestError('name', 'name must be a string')
  const name = raw.name.trim()
  if (name === '') throw new BadRequestError('name', 'name must not be blank')
  // Control characters would corrupt the rendered line in the panel and in logs.
  // eslint-disable-next-line no-control-regex
  if (/[\u0000-\u001f\u007f]/u.test(name)) throw new BadRequestError('name', 'name must not contain control characters')
  if (name.length > NAME_MAX) throw new BadRequestError('name', `name must be at most ${NAME_MAX} characters`)
  return { name }
}
