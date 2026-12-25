/**
 * {{TITLE}} — Host entry.
 *
 * Registers one Typert Remote service (`remote.{{NAMESPACE}}`) whose `greet` method
 * answers the sidebar panel. The greeting prefix comes from `Config` (`greeting`), so a
 * profile can change the wording without editing this package: the settings form edits
 * it, the Loader resolves it, and `apply()` hands it to the service.
 *
 * To extend the plugin: add a `@Remote` method beside `greet` in `src/host/remote.ts`,
 * add its descriptor and call helper in `src/client/remote.ts`, and call it from the
 * panel. The client half (`src/client/index.tsx`) needs no change for a new method once
 * the injected face exposes it.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { GreetingService } from './host/remote'
import { TAB_KIND } from './shared'

export { DEFAULT_GREETING, GreetingService } from './host/remote'
export type { GreetingConfig } from './host/remote'
export { PACKAGE_NAME, REMOTE_NAMESPACE, TAB_ID, TAB_KIND } from './shared'
export type { GreetRequest, GreetResult } from './shared'

/**
 * The plugin name the Cordis Loader reports; also the `cordis.patch.yml` row `id`.
 * It is the `plugin-`-prefixed slug (`TAB_KIND`), so a package named `guide` reports
 * `plugin-guide` and can never be mistaken for a shipped component.
 */
export const name = TAB_KIND

/** Resolved plugin settings. */
export interface Config {
  /** Greeting prefix: replies read `<greeting>, <name>!`; blank falls back to `Hello`. */
  readonly greeting?: string
}

/** Persisted settings: the greeting prefix used by the Host's `greet` method. */
export const Config = z.object({
  greeting: z.string().default('Hello'),
})

/**
 * Mount the plugin: one Typert Remote service on `remote.{{NAMESPACE}}`.
 * @param ctx - owning Cordis context; the service is rejected when it is disposed.
 * @param config - resolved settings from {@link Config}; omitted in tests, `{}` is fine.
 */
export function apply(ctx: Context, config: Config = {}): void {
  new GreetingService(ctx, config)
}
