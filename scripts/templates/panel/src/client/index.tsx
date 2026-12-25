/**
 * {{TITLE}} — browser half.
 *
 * What this file does, in the order the platform needs it:
 * 1. recover the slot runtime and the locale service (declared in `inject`);
 * 2. register the eight dictionaries under this plugin's own namespace;
 * 3. register a native right-sidebar tab whose body is a keyed slot entry carrying
 *    `locale` (the typed `t` seat) and an `inject` face — the panel receives its Host
 *    call as a prop instead of importing a module-level singleton;
 * 4. mount the handwritten Remote contribution, then wait for `remote.{{NAMESPACE}}` so
 *    the panel can call `greet` through the injected callback;
 * 5. mount every contribution independently, so one refused registration cannot take
 *    the others with it. Slot writes go through `registerSlot()` (`register-slot.ts`),
 *    which owns the explicit priority, the duplicate-apply guard and the catch that
 *    keeps a delayed-declaration failure from becoming a boot-fatal microtask.
 *
 * `apply()` is wrapped in a try/catch on purpose: a throwing entry during web boot fails
 * activation for the entire client, so a plugin must degrade, never crash.
 *
 * Everything stateful lives in this closure. There is deliberately no module-level
 * `let`: a second client context would otherwise share the first one's services.
 */
import { Component, type JSX, type ReactNode } from 'react'
import { PACKAGE_NAME, TAB_ID, TAB_KIND } from '../shared'
import { DICTS, LOCALE_IDS } from './locales'
import { Panel, type PanelProps } from './panel'
import { registerSlot, type SlotsLike } from './register-slot'
import { GREET_CONTRIBUTION, callGreet, type GreetFace, type RemoteLike } from './remote'

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = PACKAGE_NAME

/**
 * Shadowing rank for the keyed slots this plugin registers into.
 *
 * `sidebar.right.pane.tab` and `.title` are keyed slots whose cells are the tab id —
 * this package's own name, unique per plugin — so the entries never share a cell with
 * shipped UI and there is nothing to shadow. `0` is the platform default, but the
 * template states it on purpose: omitting it leaves a second live copy of the same
 * bundle colliding with the platform's "same cell + same priority throws" rule, and a
 * future default change would move this plugin into a cell it does not own.
 */
const SLOT_PRIORITY = 0

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface SidebarRightTabsLike {
  register(definition: unknown): () => void
  /** Present on the platform service; optional so an older composition still mounts. */
  entries?(): readonly { id?: string }[]
}

interface CtxLike {
  get(name: string): unknown
  effect(fn: () => (() => void) | void): unknown
  inject(deps: string[], callback: (scope: unknown) => unknown): unknown
}

/** Services this plugin needs before `apply()` runs. */
export const inject = ['slots', 'locale']

/** Render-error boundary: one broken tab must not unmount the DSH shell. */
class SafeBoundary extends Component<{ fallback: ReactNode; children?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  componentDidCatch(error: unknown): void {
    console.error(`[${NS}] render error caught:`, error)
  }
  render(): ReactNode { return this.state.failed ? this.props.fallback : this.props.children }
}

/**
 * Sidebar chip / guide icon, drawn inline (never import the platform primitives).
 * Replace the path with your own mark when you give the plugin its own identity; the
 * guide page draws it at 16px next to the platform's own tools.
 */
function PanelGlyph({ size = 16, className }: { size?: number; className?: string }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinecap="round" strokeLinejoin="round">
      <rect x="2.2" y="2.8" width="11.6" height="10.4" rx="2" />
      <path d="M5 6.4h6M5 9h4" />
    </svg>
  )
}

/** The panel, wrapped so a render error degrades to one localized line. */
function PanelSeat(props: PanelProps): JSX.Element {
  return (
    <SafeBoundary fallback={<p role="alert" style={{ margin: 0, padding: '12px 16px', color: 'var(--dsw-alias-state-error-primary)' }}>{props.t('panel.crashed')}</p>}>
      <Panel {...props} />
    </SafeBoundary>
  )
}

interface TabTitleProps {
  /** Typed translate seat, supplied because the entry registers `locale: NS`. */
  t?: (key: string) => string
  useTabInfo?: () => { tab: { title: string } }
}

/** Chip title for the tab strip: icon + platform-provided title. */
function TabTitle(props: TabTitleProps): JSX.Element {
  // Never a literal fallback: the dictionary is the only source of the display name,
  // so the chip cannot drift from the locale metadata.
  const title = props.useTabInfo?.().tab.title ?? props.t?.('tab.title') ?? DICTS.en['tab.title']
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><PanelGlyph size={13} /><span>{title}</span></span>
}

/**
 * Mount the plugin into a client context.
 * @param ctx - plugin context from the loader.
 */
export function apply(ctx: CtxLike): void {
  try {
    applyImpl(ctx)
  } catch (error) {
    console.error(`[${NS}] apply failed (plugin degraded, DSH unaffected):`, error)
  }
}

function applyImpl(ctx: CtxLike): void {
  const slots = ctx.get('slots') as SlotsLike | undefined
  if (slots === undefined) return

  /** Translation fallback: the bound dictionary, then `en`, then the raw key. */
  let tr = (key: string): string => DICTS.en[key] ?? key
  /** The mounted `remote.{{NAMESPACE}}` face, read at call time by the injected callback. */
  let face: GreetFace | null = null

  // ---------- locale ----------
  const locale = ctx.get('locale') as LocaleLike | undefined
  if (locale !== undefined) {
    try {
      ctx.effect(() => {
        const disposers = LOCALE_IDS.map((id) => locale.register(NS, id, DICTS[id]))
        return () => { for (const dispose of disposers) { try { dispose() } catch { /* owned by the locale service */ } } }
      })
      const bound = locale.bind(NS)
      tr = (key: string): string => {
        const value = bound(key)
        return value === key ? (DICTS.en[key] ?? DICTS.zh[key] ?? key) : value
      }
    } catch (error) {
      console.warn(`[${NS}] locale init failed, falling back to en:`, String(error))
    }
  }

  // ---------- native right-sidebar tab ----------
  try {
    ctx.inject(['sidebarRightTabs'], (scope) => {
      const services = scope as unknown as {
        sidebarRightTabs?: SidebarRightTabsLike
        effect(fn: () => (() => void) | void): unknown
      }
      const tabs = services.sidebarRightTabs
      if (tabs === undefined) return

      // The tab *type* is its own registry cell: a second live copy of this bundle would
      // make `tabs.register` throw "tab type id … is already registered". That throw
      // must not abort the slot seats below, so it is both preflighted and isolated.
      // `TAB_KIND` carries the `plugin-` prefix so this kind can never take over a
      // shipped sidebar page (`guide`, `file`, …): a package named `guide` registers
      // `plugin-guide`, not `guide`.
      let disposeType: () => void = () => {}
      const existing = typeof tabs.entries === 'function'
        ? tabs.entries().find((definition) => definition.id === TAB_ID)
        : undefined
      if (existing !== undefined) {
        console.warn(`[${NS}] tab type "${TAB_ID}" is already registered; skipping duplicate apply`)
      } else {
        try {
          disposeType = tabs.register({
            id: TAB_ID,
            kind: TAB_KIND,
            priority: 'extension',
            // Switching tabs or collapsing the sidebar keeps the panel mounted, so a
            // typed name and a visible reply survive.
            keepMounted: true,
            title: () => tr('tab.title'),
            guide: [{
              id: TAB_KIND,
              order: 20,
              title: () => tr('guide.title'),
              description: () => tr('guide.description'),
              icon: PanelGlyph,
            }],
          })
        } catch (error) {
          console.error(`[${NS}] tab type registration failed; the tab is unavailable:`, error)
        }
      }

      // The body is a keyed slot entry: `locale` supplies the typed `t` seat and
      // `inject` supplies the Host call as a prop. The Remote namespace may still be
      // mounting, so the injected callback reads `face` when it is called.
      const disposeBody = registerSlot(services, slots, {
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        locale: NS,
        priority: SLOT_PRIORITY,
        inject: () => ({
          greet: (name: string) => callGreet(face, name),
        }),
      }, PanelSeat as unknown as (props: never) => ReactNode)
      const disposeTitle = registerSlot(services, slots, {
        name: 'sidebar.right.pane.tab.title',
        key: TAB_ID,
        locale: NS,
        priority: SLOT_PRIORITY,
      }, ((props: TabTitleProps) => (
        <SafeBoundary fallback={null}><TabTitle {...props} /></SafeBoundary>
      )) as unknown as (props: never) => ReactNode)
      // Every cleanup is idempotent: the slots' own fiber effects may already have run
      // when this injection scope is torn down.
      return () => {
        disposeBody()
        disposeTitle()
        disposeType()
      }
    })
  } catch (error) {
    // Older composition without the right sidebar: the plugin still loads, but say why
    // the tab is missing instead of degrading silently.
    console.warn(`[${NS}] right sidebar unavailable; the tab is not mounted:`, error)
  }

  // ---------- own Remote namespace ----------
  try {
    ctx.inject(['remote'], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const remote = scoped.remote
      if (remote === undefined || typeof remote.$mount !== 'function') return
      let disposed = false
      let release: (() => Promise<void>) | null = null
      void remote.$mount(GREET_CONTRIBUTION).then((dispose) => {
        if (disposed) { void dispose(); return }
        release = dispose
      }).catch((error: unknown) => {
        console.warn(`[${NS}] remote mount failed`, String((error as Error)?.message ?? error))
      })
      scoped.effect(() => () => {
        disposed = true
        const dispose = release
        release = null
        if (dispose !== null) void dispose()
      })
    })
    // Two names on purpose: `remote` to read the parent, `remote.{{NAMESPACE}}` so this
    // callback runs only after the namespace service itself exists.
    ctx.inject(['remote', 'remote.{{NAMESPACE}}'], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const remote: RemoteLike | undefined = scoped.remote
      // Read the face as an own property: `remote.{{NAMESPACE}}` must be a mounted
      // namespace, never a member inherited from `Object.prototype`. The derived
      // namespace is prototype-safe (`--name constructor` → `pconstructor`), and this
      // guard keeps the read safe even if a value were ever passed in by another route.
      if (remote === undefined || !Object.hasOwn(remote, '{{NAMESPACE}}')) return
      const mounted: GreetFace | null | undefined = remote.{{NAMESPACE}}
      if (mounted === undefined || mounted === null || typeof mounted.greet !== 'function') return
      face = mounted
      scoped.effect(() => () => { face = null })
    })
  } catch (error) {
    // No Remote surface: the injected call reports `no-remote` instead of throwing.
    console.warn(`[${NS}] Remote surface unavailable; the greeting reports no-remote:`, error)
  }
}
