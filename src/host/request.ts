/**
 * Pure request validation for the `watch` Remote method.
 *
 * The gateway's source-mode fallback only proves the payload is JSON-safe; it does
 * not check business types. Every Remote method therefore validates its own input,
 * and this module is the testable half of that rule. It imports nothing, so the unit
 * test runs without the platform packages.
 */
import { TICKS_MAX, TICKS_MIN } from '../shared'
import type { WatchRequest } from '../shared'

export { TICKS_MAX, TICKS_MIN }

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
 * Validate an untrusted `watch` payload and clamp it to the accepted tick range.
 * @param value - decoded wire value.
 * @param fallback - tick count used when the payload omits one.
 * @returns the normalized request.
 * @throws BadRequestError when the payload is not an object or `ticks` has the wrong type.
 */
export function parseWatchRequest(value: unknown, fallback: number): WatchRequest {
  const ticks = clamp(fallback)
  if (value === undefined || value === null) return { ticks }
  if (typeof value !== 'object' || Array.isArray(value)) {
    throw new BadRequestError('request', 'request must be an object')
  }
  const raw = value as Record<string, unknown>
  if (raw.ticks === undefined) return { ticks }
  if (typeof raw.ticks !== 'number' || !Number.isFinite(raw.ticks)) {
    throw new BadRequestError('ticks', 'ticks must be a finite number')
  }
  return { ticks: clamp(Math.trunc(raw.ticks)) }
}

/**
 * Clamp a tick count into the accepted range.
 * @param value - requested count, possibly out of range or not an integer.
 * @returns a whole number within `[TICKS_MIN, TICKS_MAX]`.
 */
function clamp(value: number): number {
  if (!Number.isFinite(value)) return TICKS_MIN
  return Math.min(TICKS_MAX, Math.max(TICKS_MIN, Math.trunc(value)))
}
