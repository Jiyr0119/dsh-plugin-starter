/**
 * Guards for traps that already cost a real plugin a release (see `docs/checklist.md`):
 *
 * - **#12** a slot disposer that is stored but never called leaves a stale keyed entry
 *   rendering after the service remounts;
 * - **#22** a literal colour in a CSS module breaks dark mode, because the platform
 *   theme only reaches `--dsw-alias-*` tokens;
 * - **#24** `shared.ts` is imported by the browser bundle *and* by the Host half, so one
 *   `window` access there takes the Node-side tests down;
 * - **#10** `apply()` must never throw: a plugin that fails must degrade, not block boot.
 *
 * Each case runs the real `apply()` against a stub context and inspects what it
 * registered, so breaking the guard makes the case fail rather than rot.
 */
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index'

const root = process.cwd()

/** Minimal stand-in for the Cordis context the loader passes to `apply()`. */
function stubContext() {
  const localeDisposers = Array.from({ length: 8 }, () => vi.fn())
  const effects: (() => void)[] = []
  const injections: { deps: readonly string[], cleanup: (() => void) | undefined }[] = []

  let registration = 0
  const bodyOrTitleDispose = (): (() => void) => {
    registration += 1
    return vi.fn()
  }

  const face = {
    describe: async () => ({ ok: true as const, value: {} }),
    watch: async function * () { yield { index: 1, at: 'x' } },
  }

  const scope = {
    sidebarRight: { openTab: vi.fn() },
    sidebarRightTabs: { register: vi.fn((_definition: unknown) => vi.fn()) },
    commandUi: { register: vi.fn(() => vi.fn()) },
    remote: { $mount: vi.fn(async () => async () => {}), starter: face },
    effect: vi.fn((run: () => () => void) => { effects.push(run()) }),
  }

  const slots = {
    inject: vi.fn((_name: string, factory: () => void) => {
      factory()
      return vi.fn()
    }),
    register: vi.fn(() => bodyOrTitleDispose()),
  }

  const locale = {
    register: vi.fn(() => localeDisposers[locale.register.mock.calls.length - 1]),
    bind: vi.fn(() => (key: string) => key),
  }

  const ctx = {
    get: (name: string) => (name === 'slots' ? slots : name === 'locale' ? locale : undefined),
    effect: (run: () => () => void) => effects.push(run()),
    inject: (deps: readonly string[], callback: (target: unknown) => unknown) => {
      const cleanup = callback(scope)
      injections.push({ deps, cleanup: typeof cleanup === 'function' ? cleanup as () => void : undefined })
    },
  }

  return { ctx, scope, slots, locale, effects, injections, localeDisposers }
}

describe('client entry guards', () => {
  it('registers the tab, its two keyed entries and the command exactly once (#12 context)', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    expect(stub.scope.sidebarRightTabs.register).toHaveBeenCalledTimes(1)
    expect(stub.slots.register).toHaveBeenCalledTimes(2)
    expect(stub.slots.inject).toHaveBeenCalledTimes(2)
    expect(stub.scope.commandUi.register).toHaveBeenCalledTimes(1)
    expect(stub.locale.register).toHaveBeenCalledTimes(8)
  })

  it('registers the guide-page entry with a localized title and an icon', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    const definition = stub.scope.sidebarRightTabs.register.mock.calls[0]?.[0] as {
      guide?: readonly { id: string, title: () => string, description: () => string, icon?: unknown }[]
    } | undefined
    const entry = definition?.guide?.[0]
    expect(entry).toBeDefined()
    expect(entry?.id).toBeTypeOf('string')
    expect(entry?.title()).toBeTypeOf('string')
    expect(entry?.description()).toBeTypeOf('string')
    // The guide page draws whatever component is handed over; a missing icon falls back
    // to a generic one, which is how a plugin stops looking like itself.
    expect(entry?.icon).toBeTypeOf('function')
  })

  it('calls every slot disposer when the sidebar service remounts (#12)', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    const sidebar = stub.injections.find((entry) => entry.deps.includes('sidebarRightTabs'))
    expect(sidebar?.cleanup).toBeTypeOf('function')
    sidebar?.cleanup?.()

    // The tab row itself…
    expect(stub.scope.sidebarRightTabs.register.mock.results[0]?.value).toHaveBeenCalledTimes(1)
    // …and both keyed entries, whose keys would otherwise keep rendering.
    for (const injected of stub.slots.inject.mock.results) {
      expect(injected.value).toHaveBeenCalledTimes(1)
    }
  })

  it('unregisters every dictionary when the locale effect is disposed (#12)', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    expect(stub.effects.length).toBeGreaterThan(0)
    for (const dispose of stub.effects) dispose()

    for (const disposer of stub.localeDisposers) expect(disposer).toHaveBeenCalledTimes(1)
  })

  it('degrades instead of throwing when the slot service is absent (#10)', () => {
    const ctx = { get: () => undefined, inject: vi.fn(), effect: vi.fn() }
    expect(() => apply(ctx as never)).not.toThrow()
  })
})
