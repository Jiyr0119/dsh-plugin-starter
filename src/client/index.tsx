/**
 * Starter plugin — browser half.
 *
 * What this file demonstrates, in the order the platform needs it:
 * 1. recover the slot runtime and the locale service (declared in `inject`);
 * 2. register the eight dictionaries under this plugin's own namespace;
 * 3. register a native right-sidebar tab whose body is a keyed slot entry carrying
 *    `locale` (the typed `t` seat) and an `inject` face — the panel receives its Host
 *    calls as props instead of importing module-level singletons;
 * 4. mount the handwritten Remote contribution, then wait for `remote.starter`;
 * 5. contribute one `/` command that opens the tab.
 *
 * `apply()` is wrapped in a try/catch on purpose: a throwing entry during web boot
 * fails activation for the entire client, so a plugin must degrade, never crash.
 *
 * Everything stateful lives in this closure. There is deliberately no module-level
 * `let`: a second client context would otherwise share the first one's services.
 */
import { Component, type ReactNode } from 'react'
import { COMMAND_NAME, PACKAGE_NAME, TAB_ID, TAB_KIND } from '../shared'
import type { WatchRequest, WatchTick } from '../shared'
import { DICTS, LOCALE_IDS } from './locales'
import { Panel, type PanelProps } from './panel'
import {
  STARTER_CONTRIBUTION,
  callDescribe,
  callWatch,
  type DescribeOutcome,
  type RemoteLike,
  type StarterFace,
} from './remote'

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = 'dsh-plugin-starter'

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface SlotsLike {
  inject(name: string, fn: () => unknown): unknown
  register(
    options: {
      name: string
      id?: string
      key?: string
      order?: number
      label?: string | (() => string)
      locale?: string
      inject?: () => Record<string, unknown>
    },
    component: (props: never) => ReactNode,
  ): unknown
}

interface SidebarRightLike {
  openTab?(kind: string, options?: unknown): void
}

interface SidebarRightTabsLike {
  register(definition: unknown): () => void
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
  effect(fn: () => () => void): void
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

/** Sidebar chip / guide icon, drawn inline (never import the platform primitives). */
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
      const services = scope as unknown as { sidebarRight?: SidebarRightLike; sidebarRightTabs?: SidebarRightTabsLike }
      const nav = services.sidebarRight
      const tabs = services.sidebarRightTabs
      if (nav === undefined || tabs === undefined) return
      sidebar = nav
      const disposeType = tabs.register({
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
      // The body is a keyed slot entry: `locale` supplies the typed `t` seat and
      // `inject` supplies the two Host calls, both as props. A host-for-client
      // contribution may still be mounting, so the callbacks read `face` when called.
      const disposeBody = slots.inject('sidebar.right.pane.tab', () => slots.register(
        {
          name: 'sidebar.right.pane.tab',
          key: TAB_ID,
          locale: NS,
          inject: () => ({
            describe: (): Promise<DescribeOutcome> => callDescribe(face),
            watch: (request: WatchRequest, signal: AbortSignal): AsyncIterable<WatchTick> => callWatch(face, request, signal),
          }),
        },
        PanelSeat as unknown as (props: never) => ReactNode,
      )) as (() => void) | undefined
      const disposeTitle = slots.inject('sidebar.right.pane.tab.title', () => slots.register(
        { name: 'sidebar.right.pane.tab.title', key: TAB_ID, locale: NS },
        ((props: TabTitleProps) => (
          <SafeBoundary fallback={null}><TabTitle {...props} /></SafeBoundary>
        )) as unknown as (props: never) => ReactNode,
      )) as (() => void) | undefined
      // Keyed slots use the tab id; the disposer returned by inject() must be called
      // when the service remounts, otherwise the stale key keeps rendering.
      return () => {
        try { disposeBody?.() } catch { /* already reclaimed */ }
        try { disposeTitle?.() } catch { /* already reclaimed */ }
        disposeType()
        if (sidebar === nav) sidebar = null
      }
    })
  } catch {
    // Older composition without the right sidebar: the plugin still loads.
  }

  // ---------- the slash command that opens the tab ----------
  try {
    ctx.inject(['commandUi'], (scope) => {
      const commandUi = (scope as unknown as { commandUi?: CommandUiLike }).commandUi
      if (commandUi === undefined) return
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
    })
  } catch {
    // No command surface: the tab is still reachable from the guide page.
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
  } catch {
    // No Remote surface: the injected calls report `no-remote` instead of throwing.
  }
}
