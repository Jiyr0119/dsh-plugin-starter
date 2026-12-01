import { describe, expect, it } from 'vitest'
import { TICKS_MAX, TICKS_MIN, parseWatchRequest } from '../src/host/request'

describe('parseWatchRequest', () => {
  it('falls back to the configured count for an empty payload', () => {
    expect(parseWatchRequest(undefined, 4)).toEqual({ ticks: 4 })
    expect(parseWatchRequest(null, 4)).toEqual({ ticks: 4 })
    expect(parseWatchRequest({}, 4)).toEqual({ ticks: 4 })
  })

  it('accepts an explicit count inside the range', () => {
    expect(parseWatchRequest({ ticks: 3 }, 4)).toEqual({ ticks: 3 })
    expect(parseWatchRequest({ ticks: TICKS_MIN }, 4)).toEqual({ ticks: TICKS_MIN })
    expect(parseWatchRequest({ ticks: TICKS_MAX }, 4)).toEqual({ ticks: TICKS_MAX })
  })

  it('clamps instead of refusing an out-of-range count', () => {
    expect(parseWatchRequest({ ticks: 0 }, 4)).toEqual({ ticks: TICKS_MIN })
    expect(parseWatchRequest({ ticks: -7 }, 4)).toEqual({ ticks: TICKS_MIN })
    expect(parseWatchRequest({ ticks: TICKS_MAX + 100 }, 4)).toEqual({ ticks: TICKS_MAX })
  })

  it('truncates a fractional count and clamps the configured fallback too', () => {
    expect(parseWatchRequest({ ticks: 2.9 }, 4).ticks).toBe(2)
    expect(parseWatchRequest({}, 0).ticks).toBe(TICKS_MIN)
    expect(parseWatchRequest({}, 999).ticks).toBe(TICKS_MAX)
  })

  it('rejects a payload that is not an object', () => {
    expect(() => parseWatchRequest('3', 4)).toThrow(/must be an object/)
    expect(() => parseWatchRequest([3], 4)).toThrow(/must be an object/)
  })

  it('rejects a non-numeric count', () => {
    expect(() => parseWatchRequest({ ticks: '3' }, 4)).toThrow(/finite number/)
    expect(() => parseWatchRequest({ ticks: Number.NaN }, 4)).toThrow(/finite number/)
    expect(() => parseWatchRequest({ ticks: Number.POSITIVE_INFINITY }, 4)).toThrow(/finite number/)
  })
})
