/**
 * Starter plugin — Host half.
 *
 * Two things happen here and nowhere else:
 * 1. `Config` declares the persisted settings. Fields marked `.volatile()` are
 *    projected into the platform settings form, edited without remounting the plugin,
 *    and stored in the profile composition (they survive restarts).
 * 2. `apply()` registers one Cordis service. The service is a Typert Remote, so the
 *    browser half can call `greet()` without a hand-rolled HTTP route.
 *
 * Keep `apply()` free of side effects that can throw: during web boot a throwing
 * entry fails activation for the whole client.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { StarterService } from './host/remote'
import type { ConfigField } from './host/config'

/** Resolved shape of the plugin settings (volatile fields arrive as live getters). */
export interface StarterConfig {
  /** Prefix used by the greeting rendered on the Host. */
  readonly greeting?: ConfigField<string>
  /** Whether the Remote response carries the Host timestamp. */
  readonly includeTimestamp?: ConfigField<boolean>
}

/** Persisted settings. Order here is the order in the settings form. */
export const Config = z.object({
  greeting: z.string().default('Hello').volatile(),
  includeTimestamp: z.boolean().default(true).volatile(),
})

/** Plugin entry consumed by the Cordis Loader. */
export default {
  Config,
  /**
   * Mount the `starter` Remote service.
   * @param ctx - the plugin's Cordis context; the service is disposed with it.
   * @param config - resolved settings from `Config`.
   */
  apply(ctx: Context, config: StarterConfig): void {
    new StarterService(ctx, config)
  },
}
