/**
 * Compile-time contract with the platform.
 *
 * The plugin deliberately does not import platform modules at runtime: the browser
 * bundle must stay resolvable from the loader's module table alone. The cost of that
 * separation is that a platform signature change would otherwise surface only as a
 * silent no-op in the running app. These assertions pay it back — the platform
 * packages are devDependencies read through `import type`, so `pnpm typecheck` fails
 * the day a contract we hand-write drifts, while the shipped bundle stays identical.
 *
 * Every assertion mirrors one hand-written shape in `src/client`:
 * - `SidebarRightTabDefinition` / `SidebarRightGuideEntry` ← the tab registered in `client/index.tsx`;
 * - `CommandContribution` ← the `/starter` command;
 * - `InvocationDescriptor` ← the handwritten descriptors in `client/remote.ts`;
 * - `UseSidebarRightTabInfo` ← the `useTabInfo` prop `TabTitle` reads;
 * - `keyof Context` ← the service names `apply()` injects by hand.
 */
import { describe, expect, expectTypeOf, it } from 'vitest'
import type { Context } from '@deepseek-ai/cordis'
import type {
  SidebarRightGuideEntry,
  SidebarRightTabDefinition,
  UseSidebarRightTabInfo,
} from '@deepseek-ai/dsh-client-ui-sidebar-right/client'
import type { CommandContribution } from '@deepseek-ai/dsh-client-ui-commands/client'
import type { InvocationDescriptor, InvocationParameterDescriptor } from '@deepseek-ai/dsh-typert-protocol'
import { STARTER_CONTRIBUTION, type StarterDescriptor, type StarterParameter } from '../src/client/remote'
import { COMMAND_NAME, STARTER_NAMESPACE, TAB_ID, TAB_KIND } from '../src/shared'

/**
 * Client services `index.tsx` reaches through `ctx.get()`/`ctx.inject()`.
 *
 * `slots`, `locale` and `remote` are deliberately absent: their owning packages are
 * not devDependencies here, so `keyof Context` cannot vouch for them. The three
 * below are the ones whose absence silently degrades the tab.
 */
const SERVICE_NAMES: (keyof Context)[] = ['sidebarRight', 'sidebarRightTabs', 'commandUi']

/** The tab definition shape used by `sidebarRightTabs.register` in `client/index.tsx`. */
const TAB_DEFINITION = {
  id: TAB_ID,
  kind: TAB_KIND,
  priority: 'extension',
  keepMounted: true,
  title: () => '',
  guide: [{ id: COMMAND_NAME, order: 20, title: () => '', description: () => '' }],
} satisfies SidebarRightTabDefinition

/** The guide entry shape, asserted separately because the tab above nests one. */
const GUIDE_ENTRY = { id: COMMAND_NAME, order: 20, title: () => '', description: () => '' } satisfies SidebarRightGuideEntry

/** The `/starter` command shape used by `commandUi.register`. */
const COMMAND = {
  name: COMMAND_NAME,
  label: () => '',
  description: () => '',
  available: () => true,
  ui: { kind: 'action', run: () => {} },
} satisfies CommandContribution

describe('platform contract', () => {
  it('registers a tab definition the platform accepts', () => {
    expect(TAB_DEFINITION.priority).toBe('extension')
    expect(TAB_DEFINITION.keepMounted).toBe(true)
    expect(TAB_DEFINITION.id).toBe(TAB_ID)
    expect(GUIDE_ENTRY.order).toBe(20)
  })

  it('registers a command contribution the platform accepts', () => {
    expect(COMMAND.name).toBe(COMMAND_NAME)
    expect(COMMAND.available()).toBe(true)
    expect(COMMAND.ui.kind).toBe('action')
  })

  it('keeps the handwritten descriptor fields aligned with the wire contract', () => {
    // Identity, receiver and cancellation: the fields the gateway reads before dispatch.
    expectTypeOf<Pick<StarterDescriptor, 'id' | 'service' | 'namespace' | 'method' | 'cancellation' | 'mode'>>()
      .toMatchTypeOf<Pick<InvocationDescriptor, 'id' | 'service' | 'namespace' | 'method' | 'cancellation' | 'mode'>>()
    expectTypeOf<StarterDescriptor['invocation']>()
      .toMatchTypeOf<Extract<InvocationDescriptor['invocation'], { kind: 'direct' }>>()
    expectTypeOf<Pick<StarterParameter, 'name' | 'wire' | 'source'>>()
      .toMatchTypeOf<Pick<InvocationParameterDescriptor, 'name' | 'wire' | 'source'>>()
    expect(STARTER_CONTRIBUTION.descriptors.every((descriptor) => descriptor.namespace === STARTER_NAMESPACE)).toBe(true)
  })

  it('reads only fields the tab-info hook actually provides', () => {
    // `TabTitle` renders `useTabInfo().tab.title`; the platform must keep providing it.
    expectTypeOf<ReturnType<UseSidebarRightTabInfo>['tab']>().toMatchTypeOf<{ readonly title: string }>()
  })

  it('injects service names the platform still provides', () => {
    // A renamed service would otherwise surface only as a tab that never appears.
    expect(SERVICE_NAMES).toEqual(['sidebarRight', 'sidebarRightTabs', 'commandUi'])
    expectTypeOf<typeof SERVICE_NAMES[number]>().toMatchTypeOf<keyof Context>()
  })
})
