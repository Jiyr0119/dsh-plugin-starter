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
 * Command names are unique across contributions, so a second plugin must not keep this
 * value: a generated package derives it from its own package name.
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

/** Longest display title the generator accepts, in UTF-16 code units. */
export const TITLE_MAX = 120

/** Line breaks (including U+2028/U+2029) and other control characters a title must not contain. */
const TITLE_CONTROL = /[\u0000-\u001f\u007f-\u009f\u2028\u2029]/u

/**
 * True when a value contains a line break or another control character. Display titles
 * travel into JSON metadata, locale dictionaries and README files, so the Host bridge,
 * the generator and the panel all refuse them.
 * @param value - untrusted candidate title.
 * @returns whether it contains a control character.
 */
export function titleHasControl(value: string): boolean {
  return TITLE_CONTROL.test(value)
}

/**
 * Check a display title after trimming against the generator's limit.
 * @param title - trimmed title; an empty string means "use the package name".
 * @returns whether the title is short enough and free of control characters.
 */
export function validTitle(title: string): boolean {
  return title.length > 0 && title.length <= TITLE_MAX && !titleHasControl(title)
}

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

/** Outcome of one contract check: a pass, a soft warning, or a refusal. */
export type FindingLevel = 'pass' | 'warn' | 'fail'

/**
 * One line of the contract report.
 *
 * `id` is stable across locales so a failing check can be discussed by name; `detail`
 * is already specific (field, file, observed value) and is shown as-is.
 */
export interface ContractFinding {
  /** Stable check id, e.g. `identity.bundle-id`. */
  readonly id: string
  /** Pass / warning / failure. */
  readonly level: FindingLevel
  /** What was checked and what was found, one line. */
  readonly detail: string
  /** What to do when the level is not `pass`; absent on a pass. */
  readonly fix?: string
}

/** Result of inspecting the installed package's manifests and build output. */
export interface ContractReport {
  /** ISO-8601 timestamp of this inspection. */
  readonly checkedAt: string
  /** Package name the checks ran against. */
  readonly package: string
  /**
   * Absolute directory the checks read from, or an empty string when
   * `showWorkspacePath` is off (the default): diagnostics do not carry Host paths
   * unless the user explicitly opts in.
   */
  readonly root: string
  /** Findings in check order. */
  readonly findings: readonly ContractFinding[]
}

/** One DSH plugin package installed next to this one. */
export interface InstalledPlugin {
  /** npm package name. */
  readonly name: string
  /** Installed version. */
  readonly version: string
  /** Whether the package ships a browser bundle (`dsh.client`). */
  readonly client: boolean
}

/** The installed-plugin list the panel offers as inspection targets. */
export interface InstalledList {
  /**
   * Absolute `node_modules` directory the list came from, or an empty string when
   * `showWorkspacePath` is off (the default).
   */
  readonly root: string
  /** Plugins in name order; always includes this package when it can be found. */
  readonly plugins: readonly InstalledPlugin[]
  /**
   * Whether the running package ships the generator. A generated package has none,
   * so the panel hides step 05 there instead of offering a button that can only fail.
   */
  readonly canScaffold: boolean
}

/** Which package to inspect; an empty request means this plugin itself. */
export interface InspectRequest {
  /** npm package name of the target; omitted inspects the running package. */
  readonly package?: string
}

/** Ask the generator bundled with this template to create a new plugin. */
export interface ScaffoldRequest {
  /** npm package name of the new plugin, e.g. `@acme/todo-panel`. */
  readonly name: string
  /** Target directory; absolute or `~`-prefixed. Must be empty or absent. */
  readonly directory: string
  /**
   * Optional display title written into Plugin Manager metadata and every locale
   * label: at most {@link TITLE_MAX} characters after trimming, with no line breaks or
   * control characters.
   */
  readonly title?: string
  /** Generate a Host-only plugin: no `src/client`, no `dsh.client`. */
  readonly hostOnly?: boolean
}

/** Outcome of one generator run. */
export interface ScaffoldResult {
  /** True when the generator exited 0. */
  readonly ok: boolean
  /**
   * Stable reason code when the Host refused the request before spawning, so the panel
   * can localize it. Absent for a run that actually happened (its `output` is the
   * generator's own diagnostic).
   */
  readonly code?: string
  /** Absolute target directory the generator wrote (or refused). */
  readonly directory: string
  /** Combined stdout/stderr, trimmed to the useful tail. */
  readonly output: string
}
