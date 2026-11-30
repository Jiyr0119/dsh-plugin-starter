/**
 * Starter plugin — browser half.
 *
 * What this file demonstrates, in the order the platform needs it:
 * 1. recover the slot runtime and the locale service (declared in `inject`);
 * 2. register the eight dictionaries under this plugin's own namespace;
 * 3. register a native right-sidebar tab (type + body + chip title + guide entry);
 * 4. mount the handwritten Remote contribution, then wait for `remote.starter`;
 * 5. contribute one `/` command that opens the tab.
 *
 * `apply()` is wrapped in a try/catch on purpose: a throwing entry during web boot
 * fails activation for the entire client, so a plugin must degrade, never crash.
 */
import { Component, type ReactNode } from 'react'
import { PACKAGE_NAME, TAB_ID, TAB_KIND } from '../shared'
import { DICTS, LOCALE_IDS } from './locales'
import { Panel } from './panel'
import { STARTER_CONTRIBUTION, callGreet, setGreeterFace, type RemoteLike } from './remote'

/** Locale namespace: unique per plugin, never a built-in id. */
const NS = 'dsh-plugin-starter'

interface LocaleLike {
  register(ns: string, locale: string, dict: Record<string, string>): () => void
  bind(ns: string): (key: string) => string
}

interface SlotsLike {
  inject(name: string, fn: () => unknown): unknown
  register(
    options: { name: string; id?: string; key?: string; order?: number; label?: string | (() => string) },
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

/** Translation fallback: the bound dictionary, then `en`, then the raw key. */
let tr = (key: string): string => DICTS.en[key] ?? key

/** The right-sidebar navigation face, once mounted. */
let sidebarRightSvc: SidebarRightLike | null = null

/** Render-error boundary: one broken tab must not unmount the DSH shell. */
class SafeBoundary extends Component<{ children?: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError(): { failed: boolean } { return { failed: true } }
  componentDidCatch(error: unknown): void {
    console.error(`[${NS}] render error caught:`, error)
  }
  render(): ReactNode { return this.state.failed ? null : this.props.children }
}

/** Sidebar chip / guide icon, drawn inline (never import the platform primitives). */
function StarGlyph({ size = 16, className }: { size?: number; className?: string }): JSX.Element {
  return (
    <svg width={size} height={size} viewBox="0 0 16 16" className={className} aria-hidden="true" fill="none" stroke="currentColor" strokeWidth={1.4} strokeLinejoin="round">
      <path d="M8 2.2l1.7 3.6 3.9.5-2.9 2.7.7 3.9L8 11l-3.4 1.9.7-3.9L2.4 6.3l3.9-.5z" />
    </svg>
  )
}

interface TabTitleProps {
  useTabInfo?: () => { tab: { title: string } }
}

/** Chip title for the tab strip: icon + platform-provided title. */
function TabTitle({ useTabInfo }: TabTitleProps): JSX.Element {
  const title = useTabInfo?.().tab.title ?? tr('tab.title')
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
      sidebarRightSvc = nav
      const disposeType = tabs.register({
        id: TAB_ID,
        kind: TAB_KIND,
        priority: 'extension',
        // Switching tabs or collapsing the sidebar keeps the panel mounted, so its
        // local state and scroll position survive.
        keepMounted: true,
        title: () => tr('tab.title'),
        guide: [{
          id: 'starter',
          order: 20,
          title: () => tr('guide.title'),
          description: () => tr('guide.description'),
          icon: StarGlyph,
        }],
      })
      // Keyed slots use the tab id; the disposer returned by inject() must be called
      // when the service remounts, otherwise the stale key keeps rendering.
      const disposeBody = slots.inject('sidebar.right.pane.tab', () => slots.register(
        { name: 'sidebar.right.pane.tab', key: TAB_ID },
        () => <SafeBoundary><Panel t={tr} greet={callGreet} /></SafeBoundary>,
      )) as (() => void) | undefined
      const disposeTitle = slots.inject('sidebar.right.pane.tab.title', () => slots.register(
        { name: 'sidebar.right.pane.tab.title', key: TAB_ID },
        (props: never) => <SafeBoundary><TabTitle {...(props as unknown as TabTitleProps)} /></SafeBoundary>,
      )) as (() => void) | undefined
      return () => {
        try { disposeBody?.() } catch { /* already reclaimed */ }
        try { disposeTitle?.() } catch { /* already reclaimed */ }
        disposeType()
        if (sidebarRightSvc === nav) sidebarRightSvc = null
      }
    })
  } catch {
    // Older composition without the right sidebar: the plugin still loads.
  }

  // ---------- `/starter` command ----------
  try {
    ctx.inject(['commandUi'], (scope) => {
      const commandUi = (scope as unknown as { commandUi?: CommandUiLike }).commandUi
      if (commandUi === undefined) return
      return commandUi.register({
        name: 'starter',
        label: () => tr('command.label'),
        description: () => tr('command.description'),
        available: () => true,
        ui: {
          kind: 'action',
          run: () => { sidebarRightSvc?.openTab?.(TAB_KIND) },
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
      const face = scoped.remote?.starter
      if (face === undefined) return
      setGreeterFace(face)
      scoped.effect(() => () => setGreeterFace(null))
    })
  } catch {
    // No Remote surface: `callGreet` reports `no-remote` instead of throwing.
  }
}
