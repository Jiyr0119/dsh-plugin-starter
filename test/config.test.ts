import { describe, expect, it } from 'vitest'
import { Config } from '../src/index'

/** Schemastery exposes `.volatile()` fields as live getters, not plain values. */
interface LiveField<T> { get(): T }

const resolve = (input: Record<string, unknown>): { greeting: LiveField<string>; includeTimestamp: LiveField<boolean> } =>
  Config(input) as unknown as { greeting: LiveField<string>; includeTimestamp: LiveField<boolean> }

describe('Config', () => {
  it('resolves defaults', () => {
    const value = resolve({})
    expect(value.greeting.get()).toBe('Hello')
    expect(value.includeTimestamp.get()).toBe(true)
  })

  it('keeps explicit values', () => {
    const value = resolve({ greeting: 'Hi', includeTimestamp: false })
    expect(value.greeting.get()).toBe('Hi')
    expect(value.includeTimestamp.get()).toBe(false)
  })

  it('marks every field volatile so the settings form can edit them live', () => {
    const dict = (Config as unknown as { dict?: Record<string, { meta?: { volatile?: unknown } }> }).dict
    expect(dict?.greeting?.meta?.volatile).toBeDefined()
    expect(dict?.includeTimestamp?.meta?.volatile).toBeDefined()
  })
})
