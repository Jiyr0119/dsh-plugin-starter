/**
 * Apply-safety guards for the browser entry: the failure modes that are not a crash in
 * this plugin's own code but a crash *inside* DSH boot.
 *
 * `apply()` runs during web boot; a throwing entry can fail activation for the entire
 * client. These cases drive the real `apply()` against a recording stub context and pin
 * five behaviours:
 * - one apply registers the tab type, both keyed slot entries, the eight dictionaries
 *   and the Remote contribution exactly once;
 * - a duplicate apply (a market double install, a reloaded bundle) skips the tab type
 *   and both slot entries instead of throwing or double-registering;
 * - a throwing `tabs.register` or `slots.register` is isolated: `apply()` does not throw
 *   and the registrations after the failure still run;
 * - the Remote face is read only as an own property of the namespace object: a member
 *   inherited from `Object.prototype` is not a mounted face, and the call reports
 *   `no-remote` instead;
 * - every registration is released when its injection scope or locale effect is torn
 *   down (a sidebar service remount must not leave a stale keyed entry behind).
 */
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index'
import { PACKAGE_NAME, REMOTE_NAMESPACE, TAB_ID, TAB_KIND } from '../src/shared'
import type { GreetResult } from '../src/shared'
import type { GreetOutcome } from '../src/client/remote'

/** The reply the stub Host face answers with. */
const reply: GreetResult = { message: 'Hello, Ada!', at: '2026-01-01T00:00:00.000Z' }

interface StubOptions {
  /** Make `tabs.register` throw. */
  failTabType?: boolean
  /** Make the first `slots.register` call throw; later calls succeed. */
  failFirstSlot?: boolean
  /** Make every `ctx.inject` call throw. */
  failInject?: boolean
  /** Expose the namespace face through the prototype chain instead of as an own property. */
  inheritedFace?: boolean
}

interface SlotOptionsLike {
  readonly name: string
  readonly key?: string
  readonly locale?: string
  readonly priority?: number
  readonly inject?: () => Record<string, unknown>
}

interface SlotRegistration {
  readonly options: SlotOptionsLike
  readonly component: unknown
}

interface TabTypeLike {
  readonly id?: string
  readonly kind?: string
  readonly guide?: readonly { readonly id?: string }[]
}

/** Minimal stand-in for the Cordis context the loader passes to `apply()`. */
function stubContext(options: StubOptions = {}) {
  const warnings = vi.spyOn(console, 'warn').mockImplementation(() => {})
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {})

  const effects: (() => void)[] = []
  const injections: { readonly deps: readonly string[], readonly cleanup: (() => void) | undefined }[] = []
  const localeDisposers: ReturnType<typeof vi.fn>[] = []
  const tabTypeDisposers: ReturnType<typeof vi.fn>[] = []
  const slotDisposers: ReturnType<typeof vi.fn>[] = []
  const injectCleanups: ReturnType<typeof vi.fn>[] = []
  const tabTypes: TabTypeLike[] = []
  const slotRegistrations: SlotRegistration[] = []

  const face = { greet: vi.fn(async () => ({ ok: true as const, value: reply })) }
  const mount = vi.fn(async () => async () => {})
  const remote: Record<string, unknown> = options.inheritedFace === true
    ? Object.assign(Object.create({ [REMOTE_NAMESPACE]: face }), { $mount: mount })
    : { $mount: mount, [REMOTE_NAMESPACE]: face }

  let failedSlot = false
  const scope = {
    sidebarRightTabs: {
      entries: () => tabTypes.map((definition) => ({ id: definition.id })),
      register: vi.fn((definition: TabTypeLike) => {
        if (options.failTabType === true) throw new Error('tab type id is already registered')
        tabTypes.push(definition)
        const cleanup = vi.fn()
        tabTypeDisposers.push(cleanup)
        return cleanup
      }),
    },
    effect: vi.fn((run: () => () => void) => { effects.push(run()) }),
    remote,
  }

  const slots = {
    spec: vi.fn(() => ({ kind: 'keyed' as const })),
    // The platform ledger, reduced to what `registerSlot()` preflights: the existing
    // entries of a slot, each carrying the registering package.
    entries: vi.fn((name: string) => slotRegistrations
      .filter((entry) => entry.options.name === name)
      .map((entry) => ({
        module: PACKAGE_NAME,
        options: { key: entry.options.key, priority: entry.options.priority },
      }))),
    inject: vi.fn((_name: string, factory: () => (() => void) | void) => {
      factory()
      const cleanup = vi.fn()
      injectCleanups.push(cleanup)
      return cleanup
    }),
    register: vi.fn((slotOptions: SlotOptionsLike, component: unknown) => {
      if (options.failFirstSlot === true && !failedSlot) {
        failedSlot = true
        throw new Error('slot is already occupied at this priority')
      }
      slotRegistrations.push({ options: slotOptions, component })
      const cleanup = vi.fn()
      slotDisposers.push(cleanup)
      return cleanup
    }),
  }

  const locale = {
    register: vi.fn(() => {
      const dispose = vi.fn()
      localeDisposers.push(dispose)
      return dispose
    }),
    bind: vi.fn(() => (key: string) => key),
  }

  const ctx = {
    get: (name: string) => (name === 'slots' ? slots : name === 'locale' ? locale : undefined),
    effect: (run: () => () => void) => effects.push(run()),
    inject: (deps: readonly string[], callback: (target: unknown) => unknown) => {
      if (options.failInject === true) throw new Error('injection refused')
      const cleanup = callback(scope)
      injections.push({ deps, cleanup: typeof cleanup === 'function' ? cleanup as () => void : undefined })
    },
  }

  return {
    ctx, slots, locale, mount, remote, face,
    warnings, errors, effects, injections,
    localeDisposers, tabTypeDisposers, slotDisposers, injectCleanups,
    tabTypes, slotRegistrations,
  }
}

/** The injected face of the tab-body registration. */
function bodyFace(stub: ReturnType<typeof stubContext>): { greet: (name: string) => Promise<GreetOutcome> } | undefined {
  const body = stub.slotRegistrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
  return body?.options.inject?.() as { greet: (name: string) => Promise<GreetOutcome> } | undefined
}

afterEach(() => { vi.restoreAllMocks() })

describe('client entry', () => {
  it('registers the tab type, both keyed entries, the dictionaries and the Remote mount once', async () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    // The tab type is keyed by the package name (unique across plugins), carries the
    // `plugin-`-prefixed kind and contributes a guide entry that opens it.
    expect(stub.tabTypes).toHaveLength(1)
    expect(stub.tabTypes[0]?.id).toBe(TAB_ID)
    expect(stub.tabTypes[0]?.kind).toBe(TAB_KIND)
    expect(stub.tabTypes[0]?.kind).toMatch(/^plugin-/u)
    expect(stub.tabTypes[0]?.guide?.[0]?.id).toBe(TAB_KIND)

    expect(stub.slots.register).toHaveBeenCalledTimes(2)
    expect(stub.slots.inject).toHaveBeenCalledTimes(2)
    expect(stub.locale.register).toHaveBeenCalledTimes(8)
    expect(stub.mount).toHaveBeenCalledTimes(1)

    const names = stub.slotRegistrations.map((entry) => entry.options.name).sort()
    expect(names).toEqual(['sidebar.right.pane.tab', 'sidebar.right.pane.tab.title'])
    for (const entry of stub.slotRegistrations) {
      expect(entry.options.key).toBe(TAB_ID)
      expect(entry.options.priority).toBe(0)
    }
    const body = stub.slotRegistrations.find((entry) => entry.options.name === 'sidebar.right.pane.tab')
    expect(body?.options.locale).toBe(PACKAGE_NAME)

    // The injected Host call reaches the mounted namespace face and parses its reply.
    const face = bodyFace(stub)
    expect(face?.greet).toBeTypeOf('function')
    const outcome = await face?.greet('Ada')
    expect(outcome).toEqual({ ok: true, result: reply })
    expect(stub.face.greet).toHaveBeenCalledWith({ name: 'Ada' })
    expect(stub.errors).not.toHaveBeenCalled()
  })

  it('does not double-register when the same bundle is applied twice', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    expect(() => { apply(stub.ctx as never) }).not.toThrow()
    // The second copy skips the tab type and both keyed entries; the first copy's cells
    // stay owned by it, and the duplicate load is reported instead of silent.
    expect(stub.tabTypes).toHaveLength(1)
    expect(stub.tabTypes[0]?.kind).toBe(TAB_KIND)
    expect(stub.slots.register).toHaveBeenCalledTimes(2)
    expect(stub.slots.inject).toHaveBeenCalledTimes(2)
    expect(stub.warnings).toHaveBeenCalled()
    expect(stub.errors).not.toHaveBeenCalled()
  })

  it('keeps the slot entries when the tab type registration throws', async () => {
    const stub = stubContext({ failTabType: true })
    expect(() => { apply(stub.ctx as never) }).not.toThrow()

    // The failed type is isolated: both keyed entries, the dictionaries and the Remote
    // mount still happen, and the injected call still works.
    expect(stub.tabTypes).toHaveLength(0)
    expect(stub.slots.register).toHaveBeenCalledTimes(2)
    expect(stub.slotRegistrations.map((entry) => entry.options.name))
      .toEqual(['sidebar.right.pane.tab', 'sidebar.right.pane.tab.title'])
    expect(stub.locale.register).toHaveBeenCalledTimes(8)
    expect(stub.mount).toHaveBeenCalledTimes(1)
    expect(stub.errors).toHaveBeenCalled()
    const outcome = await bodyFace(stub)?.greet('Ada')
    expect(outcome).toEqual({ ok: true, result: reply })
  })

  it('keeps the title entry and the rest when the body registration throws', () => {
    const stub = stubContext({ failFirstSlot: true })
    expect(() => { apply(stub.ctx as never) }).not.toThrow()

    // `registerSlot()` catches inside the injection callback: the failed body is
    // reported, and the title entry registered after it still lands.
    expect(stub.slots.register).toHaveBeenCalledTimes(2)
    expect(stub.slotRegistrations.map((entry) => entry.options.name))
      .toEqual(['sidebar.right.pane.tab.title'])
    expect(stub.tabTypes).toHaveLength(1)
    expect(stub.locale.register).toHaveBeenCalledTimes(8)
    expect(stub.mount).toHaveBeenCalledTimes(1)
    expect(stub.errors).toHaveBeenCalled()
  })

  it('degrades without throwing when the services are absent or injection is refused', () => {
    const absent = { get: () => undefined, effect: vi.fn(), inject: vi.fn() }
    expect(() => { apply(absent as never) }).not.toThrow()
    expect(absent.inject).not.toHaveBeenCalled()

    const stub = stubContext({ failInject: true })
    expect(() => { apply(stub.ctx as never) }).not.toThrow()
    expect(stub.tabTypes).toHaveLength(0)
    expect(stub.slots.register).not.toHaveBeenCalled()
    expect(stub.warnings).toHaveBeenCalled()
  })

  it('does not treat an inherited prototype member as a mounted Remote face', async () => {
    const stub = stubContext({ inheritedFace: true })
    apply(stub.ctx as never)

    // `remote.<namespace>` is inherited, not an own property: it must not be adopted as
    // the face. The call reports `no-remote` instead of invoking the inherited member.
    expect(stub.tabTypes).toHaveLength(1)
    expect(stub.slotRegistrations).toHaveLength(2)
    const outcome = await bodyFace(stub)?.greet('Ada')
    expect(outcome).toMatchObject({ ok: false, code: 'no-remote' })
    expect(stub.face.greet).not.toHaveBeenCalled()
  })

  it('releases the tab type and both keyed entries when the sidebar scope is torn down', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    const sidebar = stub.injections.find((entry) => entry.deps.includes('sidebarRightTabs'))
    expect(sidebar?.cleanup).toBeTypeOf('function')
    sidebar?.cleanup?.()

    for (const dispose of [...stub.tabTypeDisposers, ...stub.slotDisposers, ...stub.injectCleanups]) {
      expect(dispose).toHaveBeenCalledTimes(1)
    }
  })

  it('unregisters every dictionary when the locale effect is disposed', () => {
    const stub = stubContext()
    apply(stub.ctx as never)

    expect(stub.localeDisposers).toHaveLength(8)
    for (const dispose of stub.effects) dispose()

    for (const disposer of stub.localeDisposers) expect(disposer).toHaveBeenCalledTimes(1)
  })
})
