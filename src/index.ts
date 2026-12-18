/**
 * Starter plugin — Host half.
 *
 * Two things happen here and nowhere else:
 * 1. `Config` declares the persisted settings. Fields marked `.volatile()` are
 *    projected into the platform settings form, edited without remounting the plugin,
 *    and stored in the profile composition (they survive restarts).
 * 2. `apply()` registers one Cordis service. The service is a Typert Remote, so the
 *    browser half can call `describe()`/`watch()` without a hand-rolled HTTP route.
 *
 * Keep `apply()` free of side effects that can throw: during web boot a throwing
 * entry fails activation for the whole client.
 */
import type { Context } from '@deepseek-ai/cordis'
import z from '@deepseek-ai/schemastery'
import { DEFAULT_INTERVAL_MS, DEFAULT_TICKS, TICKS_MAX, TICKS_MIN } from './shared'
import { StarterService } from './host/remote'
import type { ConfigField } from './host/config'

/** Resolved shape of the plugin settings (volatile fields arrive as live getters). */
export interface StarterConfig {
  /**
   * Whether diagnostics replies carry Host filesystem paths: the working directory in
   * `describe`, the profile `node_modules` root in `listInstalled` and the inspected
   * package root in `inspect`. Off by default; enable it in the plugin settings when
   * you need those paths, since they are specific to the machine running the Host.
   */
  readonly showWorkspacePath?: ConfigField<boolean>
  /** How many ticks `watch` emits when the request omits a count. */
  readonly ticks?: ConfigField<number>
  /** Delay between ticks, in milliseconds. */
  readonly tickIntervalMs?: ConfigField<number>
}

/** Persisted settings. Order here is the order in the settings form. */
export const Config = z.object({
  showWorkspacePath: z.boolean().default(false).volatile(),
  ticks: z.number().default(DEFAULT_TICKS).min(TICKS_MIN).max(TICKS_MAX).step(1).volatile(),
  tickIntervalMs: z.number().default(DEFAULT_INTERVAL_MS).min(0).max(5000).step(50).volatile(),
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
