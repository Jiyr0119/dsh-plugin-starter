/**
 * Starter plugin — browser half.
 *
 * What this file demonstrates, in the order the platform needs it:
 * 1. recover the slot runtime and the locale service (declared in `inject`);
 * 2. register the eight dictionaries under this plugin's own namespace;
 * 3. register a native right-sidebar tab whose body is a keyed slot entry carrying
 *    `locale` (the typed `t` seat) and an `inject` face — the panel receives its Host
 *    calls as props instead of importing module-level singletons;
 * 4. mount every contribution independently, so one refused registration cannot take
 *    the others with it — slot writes go through `registerSlot()` (`register-slot.ts`),
 *    which owns the explicit priority, the duplicate-apply guard and the catch that
 *    keeps a delayed-declaration failure from becoming a boot-fatal microtask;
 * 5. mount the handwritten Remote contribution, then wait for `remote.starter`;
 * 6. contribute one `/` command that opens the tab.
 *
 * `apply()` is wrapped in a try/catch on purpose: a throwing entry during web boot
 * fails activation for the entire client, so a plugin must degrade, never crash.
 *
 * Everything stateful lives in this closure. There is deliberately no module-level
 * `let`: a second client context would otherwise share the first one's services.
 */
import { Component, type JSX, type ReactNode } from 'react'
import { COMMAND_NAME, PACKAGE_NAME, TAB_ID, TAB_KIND } from '../shared'
import type { InstallEvent, InstallRequest, ScaffoldRequest, WatchRequest, WatchTick } from '../shared'
import { DICTS, LOCALE_IDS } from './locales'
import { Panel, type PanelProps } from './panel'
import { registerSlot, type SlotsLike } from './register-slot'
import {
  STARTER_CONTRIBUTION,
  callDescribe,
  callInspect,
  callInstalled,
  callInstall,
  callScaffold,
  callWatch,
  type DescribeOutcome,
  type RemoteLike,
  type StarterFace,
} from './remote'

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = 'dsh-plugin-starter'

/**
 * Shadowing rank for the keyed slots this plugin registers into.
 *
 * `sidebar.right.pane.tab` and `.title` are keyed slots whose cells are the tab id —
 * this package's own name, unique per plugin — so the entries never share a cell with
 * shipped UI and there is nothing to shadow. `0` is the platform default (shipped
 * entries use it; the dynamic-package facade hands out negative ranks), but the
 * template states it on purpose: omitting it leaves a second live copy of the same
 * bundle colliding with the platform's "same cell + same priority throws" rule, and a
 * future default change would then move this plugin into a cell it does not own.
 */
const SLOT_PRIORITY = 0

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface SidebarRightLike {
  openTab?(kind: string, options?: unknown): void
}

interface SidebarRightTabsLike {
  register(definition: unknown): () => void
  /** Present on the platform service; optional so an older composition still mounts. */
  entries?(): readonly { id?: string }[]
}

interface CommandUiLike {
  register(contribution: {
    name: string
    label?: () => string
    description?: () => string
    available(session: { sessionId: string }): boolean
    ui: { kind: 'action'; run(session: { sessionId: string }): void }
  }): () => void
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
 *
 * Placeholder on purpose: this is the template's star, not your plugin's identity. When
 * you rename the package, replace the path with your own mark — the guide page draws it
 * at 16px next to the platform's own tools.
 */
function StarGlyph({ size = 16, className }: { size?: number; className?: string }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <path d="M8 2.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L8 11l-3.4 1.9.7-3.9L2.4 6.3l3.9-.5z" />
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
  // so a generated package cannot accidentally show the template's title here.
  const title = props.useTabInfo?.().tab.title ?? props.t?.('tab.title') ?? DICTS.en['tab.title']
  return <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}><StarGlyph size={13} /><span>{title}</span></span>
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
  /** The mounted `remote.starter` face, read at call time by the injected callbacks. */
  let face: StarterFace | null = null
  /** The right-sidebar navigation face, once mounted. */
  let sidebar: SidebarRightLike | null = null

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
    ctx.inject(['sidebarRight', 'sidebarRightTabs'], (scope) => {
      const services = scope as unknown as {
        sidebarRight?: SidebarRightLike
        sidebarRightTabs?: SidebarRightTabsLike
        effect(fn: () => (() => void) | void): unknown
      }
      const nav = services.sidebarRight
      const tabs = services.sidebarRightTabs
      if (nav === undefined || tabs === undefined) return
      sidebar = nav

      // The tab *type* is its own registry cell: a second live copy of this bundle would
      // make `tabs.register` throw "tab type id … is already registered". That throw
      // must not abort the slot seats below, so it is both preflighted and isolated.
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
            // Switching tabs or collapsing the sidebar keeps the panel mounted, so its
            // local state and scroll position survive.
            keepMounted: true,
            title: () => tr('tab.title'),
            guide: [{
              id: COMMAND_NAME,
              order: 20,
              title: () => tr('guide.title'),
              description: () => tr('guide.description'),
              icon: StarGlyph,
            }],
          })
        } catch (error) {
          console.error(`[${NS}] tab type registration failed; the tab is unavailable:`, error)
        }
      }

      // The body is a keyed slot entry: `locale` supplies the typed `t` seat and
      // `inject` supplies the Host calls as props. A host-for-client
      // contribution may still be mounting, so the callbacks read `face` when called.
      // `registerSlot` states the priority, skips this package's own duplicate, reports
      // a foreign occupant, and puts the controller on the service-scoped fiber: when
      // the sidebar service remounts, the stale key is released instead of rendering.
      const disposeBody = registerSlot(services, slots, {
        name: 'sidebar.right.pane.tab',
        key: TAB_ID,
        locale: NS,
        priority: SLOT_PRIORITY,
        inject: () => ({
          describe: (): Promise<DescribeOutcome> => callDescribe(face),
          inspect: (target?: string) => callInspect(face, target),
          listInstalled: () => callInstalled(face),
          scaffold: (request: ScaffoldRequest) => callScaffold(face, request),
          watch: (request: WatchRequest, signal: AbortSignal): AsyncIterable<WatchTick> => callWatch(face, request, signal),
          install: (request: InstallRequest, signal: AbortSignal): AsyncIterable<InstallEvent> => callInstall(face, request, signal),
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
        if (sidebar === nav) sidebar = null
      }
    })
  } catch (error) {
    // Older composition without the right sidebar: the plugin still loads, but say why
    // the tab is missing instead of degrading silently.
    console.warn(`[${NS}] right sidebar unavailable; the tab is not mounted:`, error)
  }

  // ---------- the slash command that opens the tab ----------
  try {
    ctx.inject(['commandUi'], (scope) => {
      const commandUi = (scope as unknown as { commandUi?: CommandUiLike }).commandUi
      if (commandUi === undefined) return
      try {
        return commandUi.register({
          name: COMMAND_NAME,
          label: () => tr('command.label'),
          description: () => tr('command.description'),
          // The command only opens the tab, so it is offered only while the sidebar
          // face is mounted; otherwise picking it would do nothing at all.
          available: () => sidebar !== null,
          ui: {
            kind: 'action',
            run: () => { sidebar?.openTab?.(TAB_KIND) },
          },
        })
      } catch (error) {
        console.error(`[${NS}] command registration failed; /${COMMAND_NAME} is unavailable:`, error)
        return undefined
      }
    })
  } catch (error) {
    // No command surface: the tab is still reachable from the guide page.
    console.warn(`[${NS}] command surface unavailable:`, error)
  }

  // ---------- own Remote namespace ----------
  try {
    ctx.inject(['remote'], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const remote = scoped.remote
      if (remote === undefined || typeof remote.$mount !== 'function') return
      let disposed = false
      let release: (() => Promise<void>) | null = null
      void remote.$mount(STARTER_CONTRIBUTION).then((dispose) => {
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
    // Two names on purpose: `remote` to read the parent, `remote.starter` so this
    // callback runs only after the namespace service itself exists.
    ctx.inject(['remote', 'remote.starter'], (scope) => {
      const scoped = scope as unknown as { remote?: RemoteLike; effect(fn: () => () => void): void }
      const mounted = scoped.remote?.starter
      if (mounted === undefined) return
      face = mounted
      scoped.effect(() => () => { face = null })
    })
  } catch (error) {
    // No Remote surface: the injected calls report `no-remote` instead of throwing.
    console.warn(`[${NS}] Remote surface unavailable; Host calls report no-remote:`, error)
  }
}
