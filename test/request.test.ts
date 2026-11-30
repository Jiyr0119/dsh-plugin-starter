import { describe, expect, it } from 'vitest'
import { NAME_MAX, parseGreetRequest } from '../src/host/request'

describe('parseGreetRequest', () => {
  it('defaults to world for an empty payload', () => {
    expect(parseGreetRequest(undefined)).toEqual({ name: 'world' })
    expect(parseGreetRequest(null)).toEqual({ name: 'world' })
    expect(parseGreetRequest({})).toEqual({ name: 'world' })
  })

  it('trims a valid name', () => {
    expect(parseGreetRequest({ name: '  Ada  ' })).toEqual({ name: 'Ada' })
  })

  it('rejects a non-object payload', () => {
    expect(() => parseGreetRequest('Ada')).toThrow(/must be an object/)
    expect(() => parseGreetRequest([{ name: 'Ada' }])).toThrow(/must be an object/)
  })

  it('rejects a non-string name', () => {
    expect(() => parseGreetRequest({ name: 42 })).toThrow(/must be a string/)
  })

  it('rejects blank and oversized names', () => {
    expect(() => parseGreetRequest({ name: '   ' })).toThrow(/must not be blank/)
    expect(() => parseGreetRequest({ name: 'a'.repeat(NAME_MAX + 1) })).toThrow(/at most/)
  })

  it('accepts a name at the limit', () => {
    const name = 'a'.repeat(NAME_MAX)
    expect(parseGreetRequest({ name })).toEqual({ name })
  })

  it('rejects control characters', () => {
    expect(() => parseGreetRequest({ name: 'Ada\u0000' })).toThrow(/control characters/)
    expect(() => parseGreetRequest({ name: 'Ada\nGrace' })).toThrow(/control characters/)
  })
})
