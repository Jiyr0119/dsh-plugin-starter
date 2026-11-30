/**
 * Values and wire types shared by both halves. This module must stay
 * dependency-free: the client half is bundled for the browser, and the bundle-purity
 * plugin rejects platform imports other than the loader externals.
 */

/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export const PACKAGE_NAME = '@jiyr0119/dsh-plugin-starter'

/** Cordis service key and Typert Remote namespace of the Host half. */
export const STARTER_NAMESPACE = 'starter'

/** Sidebar tab implementation id (unique across plugins) and its `kind`. */
export const TAB_ID = PACKAGE_NAME
export const TAB_KIND = 'plugin-starter'

/** Maximum accepted name length after trimming. */
export const NAME_MAX = 64

/** Validated `greet` request payload (client → Host). */
export interface GreetRequest {
  /** Who to greet. */
  readonly name: string
}

/** `greet` response payload (Host → client). */
export interface GreetResult {
  /** Rendered greeting. */
  readonly message: string
  /** ISO-8601 timestamp of the Host-side handling, or null when Config disables it. */
  readonly at: string | null
}
