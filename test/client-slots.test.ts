/**
 * Regression tests for client slot registration — the failure mode that is not a
 * crash in this plugin's own code but a crash *inside* DSH boot.
 *
 * Why a hand-written ledger instead of the platform `SlotCore`: the platform packages
 * are runtime-only here (devDependency types, no runtime import), and `SlotCore` is a
 * browser-side module the Node test project cannot import without dragging the whole
 * client runtime in. This double therefore mirrors the platform rules that matter,
 * line by line from `@deepseek-ai/dsh-client-ui-slots` / `dsh-client-ui-renderer`:
 *
 * - `register()` throws when the target slot is not declared, and when the same cell
 *   (single: the slot; keyed: same key; list: same id) is already taken **at the same
 *   priority** — a different priority shadows instead of throwing;
 * - `inject()` runs the callback synchronously when the slot is declared, and otherwise
 *   waits for the declaration. A callback that throws while already declared throws
 *   back to the caller (catchable); a callback that throws on a *delayed* declaration is
 *   rethrown from a `queueMicrotask` (boot-fatal — no plugin catch can see it);
 * - `entries()` exposes the raw ledger, and every entry carries the registering package
 *   (`module`) so a plugin can tell its own leftover entry from someone else's
 *   occupant.
 *
 * The tests below are named after the rule they protect, not after the implementation.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { apply } from '../src/client/index'
import { registerSlot } from '../src/client/register-slot'
import { PACKAGE_NAME, TAB_ID } from '../src/shared'

// ---------------------------------------------------------------------------
// The slot ledger double
// ---------------------------------------------------------------------------

type SlotKind = 'single' | 'keyed' | 'list'

interface LedgerEntry {
  component: unknown
  options: {
    key?: string
    id?: string
    order?: number
    label?: unknown
    priority?: number
  }
  /** Diagnostics label of who registered (platform: fiber name). */
  registrant?: string
  /** Package name of the registering loader entry (platform: `entryName(ctx)`). */
  module?: string
}

interface LedgerRecord {
  kind?: SlotKind
  epoch: number
  entries: LedgerEntry[]
}

/** What the wrapper passes to `slots.register()`. */
interface RegisterOptionsLike {
  name: string
  key?: string
  id?: string
  order?: number
  label?: string | (() => string)
  priority?: number
  locale?: string
  inject?: () => Record<string, unknown>
}

/** The minimal `slots` service face this plugin uses. */
interface SlotsFace {
  spec?(name: string): { kind: SlotKind } | undefined
  entries?(name: string): readonly LedgerEntry[]
  inject(name: string, callback: () => (() => void) | void): (() => void) | void
  register(options: RegisterOptionsLike, component: unknown): (() => void) | void
}

/** A faithful-enough copy of the platform ledger. */
class SlotLedger {
  private readonly records = new Map<string, LedgerRecord>()
  private readonly listeners = new Map<string, Set<() => void>>()
  /** Errors the platform would rethrow from a microtask: boot-fatal, unpreventable. */
  readonly delayedFailures: unknown[] = []
  /** Number of `register()` calls that reached the ledger (duplicate attempts count). */
  attempts = 0

  /** Declare a slot, firing every waiting `inject()` listener synchronously. */
  declare(name: string, kind: SlotKind): void {
    const record = this.records.get(name) ?? { epoch: 0, entries: [] }
    record.kind = kind
    record.epoch += 1
    this.records.set(name, record)
    for (const listener of [...(this.listeners.get(name) ?? [])]) listener()
  }

  /** Seed a cell as if another package had registered there while our callback waited. */
  seed(name: string, kind: SlotKind, options: RegisterOptionsLike, module: string): LedgerEntry {
    const record = this.records.get(name) ?? { epoch: 0, entries: [] }
    record.kind = kind
    const entry = makeEntry(options, module)
    record.entries = [...record.entries, entry]
    this.records.set(name, record)
    return entry
  }

  spec(name: string): { kind: SlotKind } | undefined {
    const kind = this.records.get(name)?.kind
    return kind === undefined ? undefined : { kind }
  }

  entries(name: string): readonly LedgerEntry[] {
    return this.records.get(name)?.entries ?? []
  }

  /** Platform `SlotCore.register`: undeclared throws; same cell + same priority throws. */
  register(options: RegisterOptionsLike, component: unknown, module: string): () => void {
    this.attempts += 1
    const record = this.records.get(options.name)
    if (record?.kind === undefined) {
      throw new Error(`slot "${options.name}" is not declared (a parent entry's children table must declare it)`)
    }
    const kind = record.kind
    const priority = options.priority ?? 0
    const hint = (entry: LedgerEntry): string =>
      `at priority ${priority}${entry.registrant === undefined ? '' : ` (registered by ${entry.registrant})`} — register at a different priority to shadow it (lowest renders)`
    if (kind === 'single') {
      const occupant = record.entries.find((entry) => (entry.options.priority ?? 0) === priority)
      if (occupant !== undefined) throw new Error(`single slot "${options.name}" already has a registration ${hint(occupant)}`)
    } else if (kind === 'keyed') {
      if (options.key === undefined) throw new Error(`keyed slot "${options.name}" requires options.key`)
      const occupant = record.entries.find((entry) => entry.options.key === options.key && (entry.options.priority ?? 0) === priority)
      if (occupant !== undefined) {
        throw new Error(`keyed slot "${options.name}" already has an entry for key "${options.key}" ${hint(occupant)}`)
      }
    } else {
      if (options.id === undefined) throw new Error(`list slot "${options.name}" requires options.id`)
      const occupant = record.entries.find((entry) => entry.options.id === options.id && (entry.options.priority ?? 0) === priority)
      if (occupant !== undefined) {
        throw new Error(`list slot "${options.name}" already has an entry with id "${options.id}" ${hint(occupant)}`)
      }
    }
    const entry = makeEntry(options, module)
    record.entries = [...record.entries, entry].sort((left, right) =>
      (left.options.priority ?? 0) - (right.options.priority ?? 0))
    return () => {
      record.entries = record.entries.filter((candidate) => candidate !== entry)
    }
  }

  /** Platform `SlotRegistry.inject`: sync when declared, wait otherwise, fatal on late throws. */
  inject(name: string, callback: () => (() => void) | void): () => void {
    let stopped = false
    let active: (() => void) | undefined
    let activeEpoch: number | undefined
    const detach = (): void => {
      const set = this.listeners.get(name)
      if (set === undefined) return
      set.delete(changed)
      if (set.size === 0) this.listeners.delete(name)
    }
    const reconcile = (): void => {
      if (stopped) return
      const spec = this.spec(name)
      const epoch = this.records.get(name)?.epoch ?? 0
      if (active !== undefined && activeEpoch === epoch) return
      const previous = active
      active = undefined
      activeEpoch = undefined
      previous?.()
      if (spec === undefined) return
      const effect = callback()
      active = typeof effect === 'function' ? effect : undefined
      activeEpoch = epoch
    }
    const changed = (): void => {
      try {
        reconcile()
      } catch (error) {
        stopped = true
        detach()
        this.delayedFailures.push(error)
        const failure = error instanceof Error ? error : new Error(String(error))
        // The platform rethrows here, out of reach of every plugin `try`/`catch`.
        queueMicrotask(() => { throw failure })
      }
    }
    const set = this.listeners.get(name) ?? new Set<() => void>()
    set.add(changed)
    this.listeners.set(name, set)
    try {
      reconcile()
    } catch (error) {
      stopped = true
      detach()
      throw error
    }
    return () => {
      stopped = true
      detach()
      const dispose = active
      active = undefined
      dispose?.()
    }
  }
}

function makeEntry(options: RegisterOptionsLike, module: string): LedgerEntry {
  return {
    component: undefined,
    options: {
      ...(options.key === undefined ? {} : { key: options.key }),
      ...(options.id === undefined ? {} : { id: options.id }),
      ...(options.order === undefined ? {} : { order: options.order }),
      ...(options.label === undefined ? {} : { label: options.label }),
      ...(options.priority === undefined ? {} : { priority: options.priority }),
    },
    registrant: module,
    module,
  }
}

/** Wrap the ledger as the `slots` service, stamping entries with the registering package. */
function slotsFor(ledger: SlotLedger, module: string = PACKAGE_NAME): SlotsFace {
  return {
    spec: (name) => ledger.spec(name),
    entries: (name) => ledger.entries(name),
    inject: (name, callback) => ledger.inject(name, callback),
    register: (options, component) => ledger.register(options, component, module),
  }
}

// ---------------------------------------------------------------------------
// The client context double
// ---------------------------------------------------------------------------

/** A tab-type registry that throws on a duplicate id, like the platform one. */
class FakeTabRegistry {
  private readonly ids = new Set<string>()
  readonly definitions: { id: string }[] = []
  register(definition: { id: string }): () => void {
    if (this.ids.has(definition.id)) throw new Error(`sidebarRight: tab type id "${definition.id}" is already registered`)
    this.ids.add(definition.id)
    this.definitions.push(definition)
    return () => {
      this.ids.delete(definition.id)
      const index = this.definitions.indexOf(definition)
      if (index >= 0) this.definitions.splice(index, 1)
    }
  }
  entries(): readonly { id: string }[] { return [...this.definitions] }
}

function makeClient(ledger: SlotLedger) {
  const disposers: (() => void)[] = []
  const effect = (fn: () => (() => void) | void): (() => void) | void => {
    const dispose = fn()
    if (typeof dispose === 'function') disposers.push(dispose)
    return dispose
  }
  const tabs = new FakeTabRegistry()
  const remoteFace = {
    describe: async () => ({ ok: true as const, value: {} }),
    watch: async function * () { yield { index: 1, at: 'x' } },
    inspect: async () => ({ ok: true as const, value: { checkedAt: 'x', root: '/tmp', findings: [] } }),
    scaffold: async () => ({ ok: true as const, value: { ok: true, directory: '/tmp/x', output: 'ok' } }),
  }
  const scope = {
    sidebarRight: { openTab() {} },
    sidebarRightTabs: tabs,
    commandUi: { register: () => () => {} },
    remote: { $mount: async () => async () => {}, starter: remoteFace },
    effect,
  }
  const locale = {
    register: () => () => {},
    bind: () => (key: string) => key,
  }
  const ctx = {
    get(name: string): unknown {
      if (name === 'slots') return slotsFor(ledger)
      if (name === 'locale') return locale
      return undefined
    },
    effect,
    inject(_deps: readonly string[], callback: (target: unknown) => unknown): unknown {
      const cleanup = callback(scope)
      if (typeof cleanup === 'function') disposers.push(cleanup as () => void)
      return cleanup
    },
  }
  return {
    ctx,
    ledger,
    tabs,
    disposers,
    /** Unload the client fiber: every effect, injection and registration cleanup runs. */
    dispose(): void {
      for (const dispose of disposers.splice(0)) dispose()
    },
  }
}

const TAB_BODY = 'sidebar.right.pane.tab'
const TAB_TITLE = 'sidebar.right.pane.tab.title'

let warn: ReturnType<typeof vi.spyOn> | undefined
let error: ReturnType<typeof vi.spyOn> | undefined
afterEach(() => {
  warn?.mockRestore()
  error?.mockRestore()
  warn = undefined
  error = undefined
  vi.restoreAllMocks()
})

function quietConsole(): void {
  warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  error = vi.spyOn(console, 'error').mockImplementation(() => {})
}

const entriesOf = (ledger: SlotLedger, name: string): readonly LedgerEntry[] => ledger.entries(name)

// ---------------------------------------------------------------------------
// Tests
// ---------------------------------------------------------------------------

describe('slot ledger double', () => {
  it('reproduces the platform rules the plugin must survive', () => {
    const ledger = new SlotLedger()
    const slots = slotsFor(ledger)

    // Undeclared: register throws, inject waits.
    expect(() => slots.register({ name: TAB_BODY, key: TAB_ID }, null)).toThrow(/is not declared/u)
    expect(() => slots.inject(TAB_BODY, () => {})).not.toThrow()
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)

    // Declared: sync injection; duplicate cell + priority throws; other priority shadows.
    ledger.declare(TAB_BODY, 'keyed')
    slots.register({ name: TAB_BODY, key: TAB_ID, priority: 0 }, null)
    expect(() => slots.register({ name: TAB_BODY, key: TAB_ID, priority: 0 }, null)).toThrow(/already has an entry for key/u)
    expect(() => slots.register({ name: TAB_BODY, key: TAB_ID, priority: -1 }, null)).not.toThrow()
    expect(entriesOf(ledger, TAB_BODY).map((entry) => entry.options.priority)).toEqual([-1, 0])
  })
})

describe('client slot registration', () => {
  it('registerSlot is idempotent and owns its disposer through ctx.effect', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    const slots = slotsFor(ledger)
    const disposers: (() => void)[] = []
    const ctx = {
      effect(fn: () => (() => void) | void): (() => void) | void {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return dispose
      },
    }

    const first = registerSlot(ctx, slots, { name: TAB_BODY, key: TAB_ID, priority: 0 }, () => null)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
    // A second copy of the same plugin asks for the same cell: skip, do not throw.
    const second = registerSlot(ctx, slots, { name: TAB_BODY, key: TAB_ID, priority: 0 }, () => null)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
    expect(warn?.mock.calls.flat().join(' ')).toMatch(/duplicate apply|already registered/u)
    // Both returns are safe to call, even though only the first owns an entry.
    second()
    first()
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)
    // …and the caller fiber's effect is the other owner of the same lifecycle.
    for (const dispose of disposers.splice(0)) dispose()
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)
  })

  it('still registers on an older platform with no spec()/entries() preflight', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    const disposers: (() => void)[] = []
    const slots = {
      inject: (name: string, callback: () => (() => void) | void) => ledger.inject(name, callback),
      register: (options: RegisterOptionsLike, component: unknown) => ledger.register(options, component, PACKAGE_NAME),
    }
    const ctx = {
      effect(fn: () => (() => void) | void): (() => void) | void {
        const dispose = fn()
        if (typeof dispose === 'function') disposers.push(dispose)
        return dispose
      },
    }
    registerSlot(ctx, slots, { name: TAB_BODY, key: TAB_ID, priority: 0 }, () => null)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
    for (const dispose of disposers.splice(0)) dispose()
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)
  })

  it('registers both keyed seats with an explicit slot priority', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    ledger.declare(TAB_TITLE, 'keyed')
    const client = makeClient(ledger)

    apply(client.ctx as never)

    const body = entriesOf(ledger, TAB_BODY)
    const title = entriesOf(ledger, TAB_TITLE)
    expect(body).toHaveLength(1)
    expect(title).toHaveLength(1)
    // Omitted priority means 0 on the platform, but the template states it, so a
    // platform default change or a copy-paste into a shared cell cannot shift this.
    expect(body[0]?.options.priority).toBe(0)
    expect(title[0]?.options.priority).toBe(0)
    expect(body[0]?.options.key).toBe(TAB_ID)
    expect(title[0]?.options.key).toBe(TAB_ID)
    // The ledger stamps the loader entry package; the idempotency guard relies on it.
    expect(body[0]?.module).toBe(PACKAGE_NAME)
  })

  it('waits for delayed declarations and registers both seats in either arrival order', () => {
    quietConsole()
    for (const order of [[TAB_BODY, TAB_TITLE], [TAB_TITLE, TAB_BODY]] as const) {
      const ledger = new SlotLedger()
      const client = makeClient(ledger)
      apply(client.ctx as never)
      expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)

      for (const name of order) ledger.declare(name, 'keyed')

      expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
      expect(entriesOf(ledger, TAB_TITLE)).toHaveLength(1)
      expect(ledger.delayedFailures).toEqual([])
    }
  })

  it('is a no-op on a second apply: no duplicate tab type, no duplicate slot entries', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    ledger.declare(TAB_TITLE, 'keyed')
    const client = makeClient(ledger)

    apply(client.ctx as never)
    expect(client.tabs.definitions).toHaveLength(1)
    expect(ledger.attempts).toBe(2)

    expect(() => apply(client.ctx as never)).not.toThrow()

    expect(client.tabs.definitions).toHaveLength(1)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
    expect(entriesOf(ledger, TAB_TITLE)).toHaveLength(1)
    // The second apply must decide from the ledger, not race the platform throw.
    expect(ledger.attempts).toBe(2)
    // A duplicate skipped on purpose is reported, not silently swallowed.
    expect(warn?.mock.calls.flat().join(' ')).toMatch(/already registered|duplicate/u)
  })

  it('re-registers after a teardown, so remounting the client is not a dead end', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    ledger.declare(TAB_TITLE, 'keyed')
    const client = makeClient(ledger)

    apply(client.ctx as never)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)

    client.dispose()
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(0)
    expect(entriesOf(ledger, TAB_TITLE)).toHaveLength(0)
    expect(client.tabs.definitions).toHaveLength(0)

    apply(client.ctx as never)
    expect(entriesOf(ledger, TAB_BODY)).toHaveLength(1)
    expect(entriesOf(ledger, TAB_TITLE)).toHaveLength(1)
    expect(ledger.attempts).toBe(4)
  })

  it('keeps the other seat when one keyed cell is occupied by another package', () => {
    quietConsole()
    const ledger = new SlotLedger()
    ledger.declare(TAB_BODY, 'keyed')
    ledger.declare(TAB_TITLE, 'keyed')
    // Another package already owns our body cell at the same priority: registering
    // there can only throw, and that throw must not abort the rest of the plugin.
    ledger.seed(TAB_BODY, 'keyed', { name: TAB_BODY, key: TAB_ID, priority: 0 }, '@acme/other-plugin')
    const client = makeClient(ledger)

    expect(() => apply(client.ctx as never)).not.toThrow()

    expect(entriesOf(ledger, TAB_BODY).filter((entry) => entry.module === PACKAGE_NAME)).toHaveLength(0)
    expect(entriesOf(ledger, TAB_TITLE).filter((entry) => entry.module === PACKAGE_NAME)).toHaveLength(1)
    // The occupant is named loudly; a silent missing tab is the failure we are fixing.
    expect(error?.mock.calls.flat().join(' ')).toContain(TAB_BODY)
    expect(error?.mock.calls.flat().join(' ')).toContain('@acme/other-plugin')
  })

  it('does not turn a lost delayed-declaration race into a boot-fatal microtask', () => {
    quietConsole()
    const ledger = new SlotLedger()
    const client = makeClient(ledger)

    apply(client.ctx as never)
    // The cell is taken between our `apply` and the slot's declaration.
    ledger.seed(TAB_BODY, 'keyed', { name: TAB_BODY, key: TAB_ID, priority: 0 }, '@acme/other-plugin')
    ledger.declare(TAB_BODY, 'keyed')
    ledger.declare(TAB_TITLE, 'keyed')

    expect(ledger.delayedFailures).toEqual([])
    expect(entriesOf(ledger, TAB_BODY).filter((entry) => entry.module === PACKAGE_NAME)).toHaveLength(0)
    expect(entriesOf(ledger, TAB_TITLE).filter((entry) => entry.module === PACKAGE_NAME)).toHaveLength(1)
  })

  it('lists the owner package of every registered slot in dsh.client.inject', () => {
    const manifest = JSON.parse(readFileSync(join(process.cwd(), 'package.json'), 'utf8')) as {
      dsh: { client: { inject: string[] } }
    }
    const source = readFileSync(join(process.cwd(), 'src/client/index.tsx'), 'utf8')
    const registered = [...source.matchAll(/name:\s*'(sidebar\.[^']+)'/gu)].map((match) => match[1])
    expect(new Set(registered)).toEqual(new Set([TAB_BODY, TAB_TITLE]))

    // Declared beside the registrations on purpose: a new slot the client registers
    // into must name the package that declares it, or `apply` can run before the
    // declaration exists and the failure moves into the uncatchable microtask path.
    const owners: Record<string, string> = {
      [TAB_BODY]: '@deepseek-ai/dsh-client-ui-sidebar-right',
      [TAB_TITLE]: '@deepseek-ai/dsh-client-ui-sidebar-right',
    }
    for (const slot of registered) expect(owners[slot], `${slot} needs an owner entry`).toBeDefined()
    for (const slot of registered) expect(manifest.dsh.client.inject).toContain(owners[slot])
    // The `slots` service itself comes from the renderer package.
    expect(manifest.dsh.client.inject).toContain('@deepseek-ai/dsh-client-ui-renderer')
  })
})
