import { describe, expect, it } from 'vitest'
import { readField } from '../src/host/config'

describe('readField', () => {
  it('returns a plain value unchanged', () => {
    expect(readField('Hi', 'Hello')).toBe('Hi')
    expect(readField(false, true)).toBe(false)
  })

  it('reads through a live getter', () => {
    let current = 'Hi'
    const field = { get: (): string => current }
    expect(readField(field, 'Hello')).toBe('Hi')
    current = 'Hey'
    expect(readField(field, 'Hello')).toBe('Hey')
  })

  it('falls back when the field is absent or the getter throws', () => {
    expect(readField(undefined, 'Hello')).toBe('Hello')
    expect(readField({ get: (): string => { throw new Error('gone') } }, 'Hello')).toBe('Hello')
  })
})
