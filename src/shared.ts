/**
 * Values and wire types shared by both halves. This module must stay
 * dependency-free: the client half is bundled for the browser, and the bundle-purity
 * plugin rejects platform imports other than the loader externals.
 */

/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export const PACKAGE_NAME = '@jiyr0119/dsh-plugin-starter'

/** Cordis service key and Typert Remote namespace of the Host half. */
export const STARTER_NAMESPACE = 'starter'

/**
 * Slash-command name (`/starter`) that opens the tab, without the leading slash.
 * Command names are unique across contributions, so a second plugin generated from
 * this template must not keep this value — `scripts/scaffold.mjs` rewrites it.
 */
export const COMMAND_NAME = 'starter'

/** Sidebar tab implementation id (unique across plugins) and its `kind`. */
export const TAB_ID = PACKAGE_NAME
export const TAB_KIND = 'plugin-starter'

/** Tick bounds accepted by `watch`; the Host clamps to this range. */
export const TICKS_MIN = 1
export const TICKS_MAX = 20

/** Defaults used when Config is absent (tests, older schemastery). */
export const DEFAULT_TICKS = 5
export const DEFAULT_INTERVAL_MS = 400

/** One Host snapshot, rendered as rows in the panel. */
export interface Diagnostics {
  /** Node runtime version the Host runs on. */
  readonly node: string
  /** `process.platform` of the Host. */
  readonly platform: string
  /** `process.arch` of the Host. */
  readonly arch: string
  /** Host process id. */
  readonly pid: number
  /** Whole seconds since the Host process started. */
  readonly uptimeSeconds: number
  /** ISO-8601 timestamp the Host process started at. */
  readonly startedAt: string
  /** Host working directory, or null when Config hides it. */
  readonly workspace: string | null
  /** ISO-8601 timestamp of this snapshot. */
  readonly at: string
}

/** Validated `watch` request payload (client → Host). */
export interface WatchRequest {
  /** How many ticks to emit; omitted falls back to the plugin setting. */
  readonly ticks?: number
}

/** One item of the `watch` stream. */
export interface WatchTick {
  /** 1-based position in this stream. */
  readonly index: number
  /** ISO-8601 timestamp of the Host-side emission. */
  readonly at: string
}
