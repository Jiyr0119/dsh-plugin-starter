/**
 * Values and wire types shared by both halves. This module must stay
 * dependency-free: the client half is bundled for the browser, and the bundle-purity
 * plugin rejects platform imports other than the loader externals.
 */

/** Must equal `package.json` `name` and `ID` in `tsdown.config.ts`. */
export const PACKAGE_NAME = '{{PACKAGE_NAME}}'

/**
 * Typert Remote namespace and Cordis service key (`remote.<namespace>`): the camelCase
 * identifier from the package-name slug, prefixed with `p` if it would otherwise be an
 * `Object.prototype` member (`constructor` → `pconstructor`).
 */
export const REMOTE_NAMESPACE = '{{NAMESPACE}}'

/** Sidebar tab implementation id (unique across plugins; also the slot key). */
export const TAB_ID = PACKAGE_NAME

/**
 * Sidebar tab kind, composition row `id` and exported plugin `name`: the package-name
 * slug with a `plugin-` prefix. The prefix is load-bearing — a tab kind is a global
 * registry key, so a package named `guide` must become `plugin-guide`, never `guide`,
 * or it would take over the shipped guide page.
 */
export const TAB_KIND = '{{SLUG}}'

/** Longest display name the Host accepts in a greeting. */
export const NAME_MAX = 60

/** Longest configured greeting prefix the Host keeps. */
export const GREETING_MAX = 40

/** Request of the unary `greet` Remote method. */
export interface GreetRequest {
  /** Who the greeting is for; omitted or blank greets the generic "there". */
  readonly name?: string
}

/** Result of the unary `greet` Remote method. */
export interface GreetResult {
  /** Greeting text: `<configured greeting>, <name>!`. */
  readonly message: string
  /** ISO-8601 timestamp of when the Host answered. */
  readonly at: string
}
