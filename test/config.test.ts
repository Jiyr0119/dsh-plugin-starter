import { describe, expect, it } from 'vitest'
import { Config } from '../src/index'
import { DEFAULT_INTERVAL_MS, DEFAULT_TICKS } from '../src/shared'

/** Schemastery exposes `.volatile()` fields as live getters, not plain values. */
interface LiveField<T> { get(): T }

type Resolved = {
  showWorkspacePath: LiveField<boolean>
  ticks: LiveField<number>
  tickIntervalMs: LiveField<number>
}

const resolve = (input: Record<string, unknown>): Resolved => Config(input) as unknown as Resolved

describe('Config', () => {
  it('resolves defaults', () => {
    const value = resolve({})
    // Host paths are opt-in: a fresh profile does not expose the working directory.
    expect(value.showWorkspacePath.get()).toBe(false)
    expect(value.ticks.get()).toBe(DEFAULT_TICKS)
    expect(value.tickIntervalMs.get()).toBe(DEFAULT_INTERVAL_MS)
  })

  it('keeps explicit values', () => {
    const value = resolve({ showWorkspacePath: true, ticks: 2, tickIntervalMs: 100 })
    expect(value.showWorkspacePath.get()).toBe(true)
    expect(value.ticks.get()).toBe(2)
    expect(value.tickIntervalMs.get()).toBe(100)
  })

  it('marks every field volatile so the settings form can edit them live', () => {
    const dict = (Config as unknown as { dict?: Record<string, { meta?: { volatile?: unknown } }> }).dict
    for (const field of ['showWorkspacePath', 'ticks', 'tickIntervalMs']) {
      expect(dict?.[field]?.meta?.volatile, `${field} must be volatile`).toBeDefined()
    }
  })
})
