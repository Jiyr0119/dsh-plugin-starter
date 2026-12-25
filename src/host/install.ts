/**
 * Host-side install pipeline for a freshly generated plugin.
 *
 * The panel's generator writes a plugin directory; this module turns that directory
 * into a plugin the running DSH profile actually uses. It runs four ordered stages and
 * reports each one as it starts, ends or fails:
 *
 * - **deps** — `pnpm install --ignore-workspace` in the generated directory, so its own
 *   dependencies exist without touching a parent pnpm workspace (the generated package
 *   is standalone; the generator's `--verify` installs the same way);
 * - **build** — `pnpm build` in the generated directory, producing the Host and client
 *   bundles the profile mounts;
 * - **register** — the platform Plugin Manager installs the directory as a local profile
 *   dependency (`enabled: true`); with HMR the change applies live, a startup-only
 *   profile reports `restart-required`, and any other `application` value is reported
 *   as a failed registration rather than a success;
 * - **verify** — only after the change was applied: the bundle must be listed and
 *   enabled, so "installed" means observable, not merely saved to disk.
 *
 * Why the Host owns this: the browser cannot spawn `pnpm`, read the filesystem or reach
 * the Plugin Manager, and a failure at every step must arrive as a readable event
 * instead of a rejected stream. The pipeline therefore never throws: refusals and
 * failures close the stream with exactly one `done` event carrying a stable `code`.
 * Child processes run without a shell and under a timeout; the caller's `AbortSignal`
 * kills the running `pnpm` and stops the pipeline before the next stage. Once the
 * Plugin Manager call starts it is awaited to its real outcome (a manager may still
 * apply the change), so a late cancel never reports "cancelled" over an install that
 * actually went live.
 *
 * The Plugin Manager is reached through a structural interface ({@link InstallManager})
 * resolved from the Cordis context by the caller, so the Host half never imports a
 * platform package. {@link runInstall} takes that manager and a command runner as
 * arguments, which is what lets the unit tests exercise every path without a real
 * Plugin Manager or a real `pnpm`.
 *
 * The command stages run `pnpm` through the profile launcher's own invocation when it
 * supplies one ({@link InstallPackageManager}, read from `profileContext`): the packaged
 * Desktop app bundles its pnpm runtime and does not rely on `pnpm` being on `PATH`,
 * while `dsh web` and tests fall back to `pnpm` on `PATH`. Both forms run the same
 * `pnpm install --ignore-workspace` / `pnpm build` arguments, without a shell.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/install
 */
import { execFile } from 'node:child_process'
import type { ExecFileOptionsWithStringEncoding } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'
import type { InstallDoneEvent, InstallEvent, InstallRequest, InstallStage, InstallStageEvent } from '../shared'
import { canonicalPath, isValidPackageName, normalizeDirectory, protectedRoot, within } from './scaffold'
import type { ProfileRoots } from './scaffold'

/** The package manager both command stages run. It is passed as an argument array, never a shell. */
const PNPM_COMMAND = 'pnpm'

/** `pnpm install` copies a whole dependency tree and may compile native modules. */
export const DEPS_TIMEOUT_MS = 240_000

/** `pnpm build` runs the generated package's build pipeline (tsdown + declaration emit). */
export const BUILD_TIMEOUT_MS = 180_000

/** Upper bound for the captured child output; only the tail travels back over the wire. */
const MAX_BUFFER = 8 * 1024 * 1024

/** How much of the merged stdout/stderr tail a stage event carries. */
const OUTPUT_TAIL = 4000

/** Longest diagnostic excerpt folded into a `done` message. */
const MESSAGE_EXCERPT = 400

/**
 * One package the running DSH version rejects, as the manager reports it in
 * `error.incompatible`; mirrored from `IncompatiblePlugin` in the manager's public types.
 */
export interface InstallIncompatiblePlugin {
  /** Package name. */
  readonly name: string
  /** Package version. */
  readonly version: string
  /** Running DSH version that rejected it. */
  readonly runtimeVersion: string
  /** The requirements it fails, keyed `engines.dsh` or by DSH peer package name. */
  readonly requirements: Readonly<Record<string, string>>
}

/** The `error` field of a Plugin Manager change result or bundle record. */
export interface InstallManagerError {
  /** Stable management code, e.g. `already-installed`, `not-bundle`, `operation-error`. */
  readonly code: string
  /** The manager's own diagnostic text (pnpm output, compatibility details). */
  readonly diagnostic?: string
  /** Present with `incompatible-version`: the packages the running DSH version rejects. */
  readonly incompatible?: readonly InstallIncompatiblePlugin[]
  /** Present with `unsupported-platform`: the Host platforms the bundle supports. */
  readonly platforms?: readonly string[]
}

/**
 * The fields of the Plugin Manager's `ChangeResult` this pipeline reads. Mirrors the
 * public record (`@deepseek-ai/dsh-plugin-manager` `types.ts`) without importing it:
 * platform packages are runtime dependencies the Host half must not bundle.
 */
export interface InstallChangeResult {
  /** Whether the profile's persisted state changed. */
  readonly changed: boolean
  /**
   * What the manager observed: `applied` is live and observable; `restart-required`
   * saved the change without applying it; `failed` carries `error`; `cancelled` means
   * the manager stopped an installation and restored its files. `overridden` (and any
   * value not listed here) is not a live change and is reported as a failure.
   */
  readonly application: 'applied' | 'restart-required' | 'overridden' | 'failed' | 'cancelled'
  /** Last attempted step; successful installation reaches `enable`. */
  readonly stage: 'install' | 'enable' | 'remove'
  /** Target the operation named (the bundle name or the install spec). */
  readonly target: string
  /** Desired enablement after the change. */
  readonly enabled?: boolean
  /** Present when `application` is `failed`. */
  readonly error?: InstallManagerError | null
  /** Present with `restart-required`: why the change waits for the next start. */
  readonly restartReason?: string
  /** The bundle an installation added, once pnpm and the bundle check accepted it. */
  readonly bundle?: string
  /** The installed bundle's manifest version, when declared. */
  readonly version?: string
  /** Exact `allowBuilds` keys awaiting explicit script approval after a failed run. */
  readonly pendingBuilds?: readonly string[]
}

/**
 * The one bundle record the verify stage reads from `listBundles({ names })`. The real
 * `BundleInfo` carries more fields; only `name`, `enabled` and `error` decide whether
 * the installed plugin is observable.
 */
export interface InstallBundleRecord {
  /** npm package name of the bundle. */
  readonly name: string
  /** Whether the profile selects the bundle for activation. */
  readonly enabled: boolean
  /** Present when the bundle is listed but cannot be active (platform, compatibility, ...). */
  readonly error?: InstallManagerError | null
}

/**
 * Structural view of the running profile's Plugin Manager: the two Remote methods the
 * pipeline calls, with the option and result fields it relies on. `StarterService`
 * obtains the real object through `ctx.get('pluginManager')` and passes it here.
 */
export interface InstallManager {
  /**
   * Install a local directory as a profile dependency and activate it.
   * @param spec - absolute local directory path.
   * @param options - `{ enabled: true }` to select the bundle for activation.
   * @returns the persisted change and its observed application outcome.
   */
  installBundle(spec: string, options?: { readonly enabled?: boolean }): Promise<InstallChangeResult>
  /**
   * List installed bundles, optionally limited to the named ones.
   * @param options - `{ names: [name] }` limits the listing to the installed plugin.
   * @returns one record per listed bundle; an unknown name is omitted.
   */
  listBundles(options?: { readonly names?: readonly string[] }): Promise<readonly InstallBundleRecord[]>
}

/**
 * The launcher's pnpm invocation for this profile, mirroring `ProfilePnpmInvocation`
 * in `@deepseek-ai/dsh-app-boot`. A packaged app supplies a bundled runtime (for the
 * Desktop app: the app's own Node/Electron executable plus the path to `pnpm.mjs`, with
 * `ELECTRON_RUN_AS_NODE` and a `PATH` holding the bundled Node) because it cannot
 * assume `pnpm` is installed on the user's `PATH`; a CLI-launched profile omits it.
 */
export interface InstallPackageManager {
  /** Executable to spawn: `pnpm` on `PATH`, or the app's bundled runtime. */
  readonly command: string
  /** Arguments placed before the pnpm command, e.g. `['--expose-internals', '/…/pnpm.mjs']`. */
  readonly args: readonly string[]
  /** Environment overrides applied only to these commands, merged over the Host environment. */
  readonly env?: Readonly<Record<string, string>>
}

/** One command the pipeline runs in the generated directory. */
export interface InstallCommandRequest {
  /** Executable name or absolute path: `pnpm`, or the launcher's bundled runtime. */
  readonly command: string
  /** Arguments passed as an array, so no user input can reach a shell parser. */
  readonly args: readonly string[]
  /** Directory the command runs in: the canonical generated plugin directory. */
  readonly cwd: string
  /** Wall-clock limit for this command, in milliseconds. */
  readonly timeoutMs: number
  /** Cancellation channel; a real child process must be killed when it aborts. */
  readonly signal: AbortSignal
  /**
   * Environment overrides from the launcher's pnpm invocation, merged over the Host
   * environment; absent means the Host environment is inherited unchanged.
   */
  readonly env?: Readonly<Record<string, string>>
}

/** What one command run reported. */
export interface InstallCommandResult {
  /** True only when the command exited 0 without timing out or being cancelled. */
  readonly ok: boolean
  /** Merged stdout/stderr tail, at most {@link OUTPUT_TAIL} characters after clamping. */
  readonly output: string
}

/** Runs one command for a pipeline stage; tests inject a fake so no real `pnpm` runs. */
export type InstallCommandRunner = (request: InstallCommandRequest) => Promise<InstallCommandResult>

/** Optional collaborators of {@link runInstall}. */
export interface InstallOptions {
  /** Command runner; defaults to {@link runPnpmCommand} (`execFile`, no shell). */
  readonly runCommand?: InstallCommandRunner
  /**
   * Launcher-supplied pnpm invocation (`profileContext.packageManager`); absent or
   * undefined runs `pnpm` from `PATH`.
   */
  readonly packageManager?: InstallPackageManager | null
  /**
   * Active profile roots from `profileContext` (`dir` and `home`). They protect the
   * running profile and DSH home even when they live outside `~/.dsh`; absent fields
   * fall back to `DSH_HOME` / `DSH_PROFILE_DIR` and the default `~/.dsh`.
   */
  readonly profile?: ProfileRoots
}

/** A stable refusal code before any stage ran. */
type RefusalCode = 'not-generated' | 'name-invalid' | 'directory-not-allowed'

/** What target validation found: a ready directory, or the refusal to report. */
interface TargetCheck {
  /** Canonical absolute target directory (the `~` expansion when the request was empty). */
  readonly directory: string
  /** Package name read from the manifest, or an empty string when unreadable. */
  readonly name: string
  /** Present when the directory must not be installed. */
  readonly refusal?: { readonly code: RefusalCode, readonly message: string }
}

/** Outcome of one command stage: cancelled, exited 0, or failed with the output tail. */
type StageOutcome =
  | { readonly aborted: true }
  | { readonly aborted: false, readonly ok: boolean, readonly output: string }

/** Sentinel `untilAbort` resolves with when the caller cancels first. */
const ABORTED = Symbol('aborted')

/** A failed stage and the `done` event that closes the stream for it. */
interface FailureEvents {
  readonly stage: InstallStageEvent
  readonly done: InstallDoneEvent
}

/**
 * Run one pipeline command with `execFile` and no shell.
 *
 * `args` is an array, so a directory name with spaces, quotes or semicolons is one
 * argument and never shell syntax. `timeout` turns a hung `pnpm` into a failure, and
 * `signal` makes Node kill the child when the caller cancels. stdout and stderr are
 * merged and only the tail is kept, because the panel renders the end of the log.
 * Exported so the unit tests can run it against a scripted fake executable and prove
 * the real child-process path (arguments, working directory, output tail, abort kill)
 * without a real `pnpm`.
 * @param request - command, arguments, working directory, timeout and cancellation.
 * @returns the exit outcome and the merged output tail; never rejects.
 */
export function runPnpmCommand(request: InstallCommandRequest): Promise<InstallCommandResult> {
  return new Promise<InstallCommandResult>((settle) => {
    const options: ExecFileOptionsWithStringEncoding = {
      cwd: request.cwd,
      timeout: request.timeoutMs,
      maxBuffer: MAX_BUFFER,
      encoding: 'utf8',
      windowsHide: true,
      signal: request.signal,
      // The launcher's overrides (`ELECTRON_RUN_AS_NODE`, bundled `PATH`, ...) sit on
      // top of the Host environment, which still supplies HOME and the npm settings.
      ...(request.env === undefined ? {} : { env: { ...process.env, ...request.env } }),
    }
    execFile(request.command, [...request.args], options, (error, stdout, stderr) => {
      const output = tailText(`${stdout}${stderr}`)
      if (error === null) {
        settle({ ok: true, output })
        return
      }
      // A timeout or a signal still has a reason worth showing; only fall back to the
      // error message when the child printed nothing at all.
      settle({ ok: false, output: output.length > 0 ? output : tailText(error.message) })
    })
  })
}

/**
 * Race one promise against an abort signal, without ever leaving a rejection unhandled.
 * @param promise - work that may outlive the caller's patience.
 * @param signal - cancellation channel.
 * @returns the promise's value, or {@link ABORTED} when the signal fired first.
 */
function untilAbort<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | typeof ABORTED> {
  if (signal.aborted) {
    promise.catch(() => { /* the caller already stopped listening */ })
    return Promise.resolve(ABORTED)
  }
  return new Promise<T | typeof ABORTED>((resolve, reject) => {
    let settled = false
    const onAbort = (): void => {
      if (settled) return
      settled = true
      // The work may still reject later; claim the rejection so it is not reported as
      // unhandled after the abort already won the race.
      promise.catch(() => { /* abandoned after the caller cancelled */ })
      resolve(ABORTED)
    }
    signal.addEventListener('abort', onAbort, { once: true })
    promise.then(
      (value) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        resolve(value)
      },
      (error: unknown) => {
        if (settled) return
        settled = true
        signal.removeEventListener('abort', onAbort)
        reject(error)
      },
    )
  })
}

/**
 * Run one command stage with a fixed timeout and the caller's cancellation channel.
 * The runner is invoked even when it returns synchronously, and its thrown error or
 * rejection is reported as a failed stage (not an escape from the stream).
 * @param run - command runner, injectable for tests.
 * @param args - arguments after `pnpm`.
 * @param directory - canonical generated plugin directory.
 * @param timeoutMs - wall-clock limit for this command.
 * @param signal - cancellation channel.
 * @param packageManager - launcher-supplied pnpm invocation; absent uses `pnpm` on PATH.
 * @returns whether the caller cancelled, or whether the command exited 0.
 */
async function runStage(
  run: InstallCommandRunner,
  args: readonly string[],
  directory: string,
  timeoutMs: number,
  signal: AbortSignal,
  packageManager: InstallPackageManager | null | undefined,
): Promise<StageOutcome> {
  if (signal.aborted) return { aborted: true }
  const request: InstallCommandRequest = {
    command: packageManager?.command ?? PNPM_COMMAND,
    args: [...(packageManager?.args ?? []), ...args],
    cwd: directory,
    timeoutMs,
    signal,
    ...(packageManager?.env === undefined ? {} : { env: packageManager.env }),
  }
  const pending = Promise.resolve().then(() => run(request))
  let settled: InstallCommandResult | typeof ABORTED
  try {
    settled = await untilAbort(pending, signal)
  } catch (error) {
    if (signal.aborted) return { aborted: true }
    return { aborted: false, ok: false, output: tailText(messageOf(error)) }
  }
  if (settled === ABORTED || signal.aborted) return { aborted: true }
  // Clamp again so a misbehaving injected runner cannot push more than the wire tail
  // into a stage event.
  return { aborted: false, ok: settled.ok, output: tailText(settled.output) }
}

/**
 * Read the `dsh.bundle.patch` value a generated manifest declares.
 * @param manifest - parsed `package.json` value.
 * @returns the non-empty declared patch path, or undefined when the manifest is not an
 *   object or does not declare one.
 */
function declaredPatch(manifest: unknown): string | undefined {
  if (typeof manifest !== 'object' || manifest === null || Array.isArray(manifest)) return undefined
  const dsh = (manifest as { dsh?: unknown }).dsh
  if (typeof dsh !== 'object' || dsh === null) return undefined
  const bundle = (dsh as { bundle?: unknown }).bundle
  if (typeof bundle !== 'object' || bundle === null) return undefined
  const patch = (bundle as { patch?: unknown }).patch
  return typeof patch === 'string' && patch.trim().length > 0 ? patch : undefined
}

/**
 * Check that a declared bundle patch really is a file inside the generated directory.
 *
 * `dsh.bundle.patch` is what makes the directory a DSH plugin, so a directory without
 * one is not a generated plugin: the Plugin Manager would only refuse it with
 * `not-bundle` after deps and build already ran. Checking it here turns that into an
 * immediate `not-generated` refusal. The path must stay inside the directory the user
 * chose — a relative `..`, an absolute path outside, or a symlink leaving the tree may
 * not point the read at another package's patch file.
 * @param directory - canonical generated plugin directory.
 * @param rawPatch - the declared `dsh.bundle.patch` value.
 * @returns a reason to refuse, or undefined when the patch is a file inside the directory.
 */
function checkBundlePatch(directory: string, rawPatch: string): string | undefined {
  const patchPath = resolve(directory, rawPatch)
  const canonicalPatch = canonicalPath(patchPath)
  if (!within(directory, patchPath) || !within(directory, canonicalPatch)) {
    return `The dsh.bundle.patch path points outside the plugin directory: ${rawPatch}`
  }
  try {
    if (!statSync(canonicalPatch).isFile()) return `The dsh.bundle.patch path is not a file: ${rawPatch}`
  } catch {
    return `The dsh.bundle.patch file is missing: ${rawPatch}`
  }
  return undefined
}

/**
 * Expand, canonicalise and validate the request's directory.
 *
 * Order matters: a path inside a protected root is refused before anything is read
 * from it, so a non-existent path under `~/.dsh` or the template package is still
 * `directory-not-allowed` (not "not generated"); only then are existence, the
 * manifest, its name and the bundle patch checked. The canonical path is used for the
 * pipeline's working directory, the install spec and the `done` event, so the three
 * always name the same directory even when the request used `~` or a symlink.
 * @param request - untrusted install request.
 * @param packageRoot - directory of the running template package.
 * @param profile - active profile roots from `profileContext`; env is the fallback.
 * @returns the canonical target and its package name, or the refusal to report.
 */
function checkTarget(request: InstallRequest, packageRoot: string, profile?: ProfileRoots): TargetCheck {
  const raw = typeof request?.directory === 'string' ? request.directory : ''
  if (raw.trim().length === 0) {
    return {
      directory: '',
      name: '',
      refusal: { code: 'not-generated', message: 'A target directory is required; generate a plugin first' },
    }
  }
  const directory = canonicalPath(normalizeDirectory(raw))

  const blocked = protectedRoot(packageRoot, directory, profile)
  if (blocked !== undefined) {
    const message = blocked === 'package'
      ? 'The directory is inside the starter plugin package; choose a directory outside the package'
      : blocked === 'profile'
        ? 'The directory is inside the active DSH profile; choose a directory outside the profile'
        : 'The directory is inside ~/.dsh or the active DSH home; choose a directory outside it'
    return { directory, name: '', refusal: { code: 'directory-not-allowed', message } }
  }

  try {
    if (!statSync(directory).isDirectory()) {
      return { directory, name: '', refusal: { code: 'not-generated', message: 'The target path is not a directory' } }
    }
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return {
      directory,
      name: '',
      refusal: {
        code: 'not-generated',
        message: missing
          ? 'No generated plugin was found at this directory; generate a plugin first'
          : 'The target directory is not readable; generate a plugin first',
      },
    }
  }

  let text: string
  try {
    text = readFileSync(join(directory, 'package.json'), 'utf8')
  } catch (error) {
    const missing = (error as NodeJS.ErrnoException).code === 'ENOENT'
    return {
      directory,
      name: '',
      refusal: {
        code: 'not-generated',
        message: missing
          ? 'No package.json was found in the directory; generate the plugin first'
          : 'The package.json in the directory is not readable; generate the plugin again',
      },
    }
  }

  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return {
      directory,
      name: '',
      refusal: { code: 'not-generated', message: 'The package.json in the directory is not valid JSON; generate the plugin again' },
    }
  }

  const manifest = typeof parsed === 'object' && parsed !== null && !Array.isArray(parsed)
    ? parsed as { name?: unknown }
    : {}
  const name = typeof manifest.name === 'string' ? manifest.name : ''
  if (!isValidPackageName(name)) {
    return {
      directory,
      name,
      refusal: {
        code: 'name-invalid',
        message: `"${name}" is not a valid npm package name (lowercase, optional @scope/, no spaces)`,
      },
    }
  }

  // A generated plugin always declares a bundle patch and ships the file; without
  // one this is some other directory, not something to install into a profile.
  const patch = declaredPatch(parsed)
  if (patch === undefined) {
    return {
      directory,
      name,
      refusal: {
        code: 'not-generated',
        message: 'The directory is not a generated plugin: package.json does not declare dsh.bundle.patch',
      },
    }
  }
  const patchProblem = checkBundlePatch(directory, patch)
  if (patchProblem !== undefined) {
    return { directory, name, refusal: { code: 'not-generated', message: patchProblem } }
  }
  return { directory, name }
}

/**
 * Describe an accepted or refused install as its `done` event, omitting absent optional
 * fields so the wire payload stays minimal and stable for the client codec.
 * @param result - outcome fields without the `kind` tag.
 * @returns one `done` event.
 */
function doneEvent(result: Omit<InstallDoneEvent, 'kind'>): InstallDoneEvent {
  const { ok, name, directory, code, message, restartRequired } = result
  return {
    kind: 'done',
    ok,
    name,
    directory,
    message,
    ...(code === undefined ? {} : { code }),
    ...(restartRequired === undefined ? {} : { restartRequired }),
  }
}

/**
 * Build one progress event for a stage.
 * @param stage - pipeline stage name.
 * @param status - whether the stage started, ended or failed.
 * @param detail - one-line English description or failure reason.
 * @param output - merged command output tail; included whenever passed, even empty.
 * @returns one `stage` event.
 */
function stageEvent(stage: InstallStage, status: 'start' | 'ok' | 'failed', detail?: string, output?: string): InstallStageEvent {
  return {
    kind: 'stage',
    stage,
    status,
    ...(detail === undefined ? {} : { detail }),
    ...(output === undefined ? {} : { output }),
  }
}

/**
 * The `done` event for a cancellation: no code beyond `cancelled`, so the panel turns
 * the in-flight state into "cancelled" instead of an error alert.
 * @param name - package name, when it was read before the abort.
 * @param directory - canonical target, when it was resolved before the abort.
 * @returns one `done` event with `ok: false` and code `cancelled`.
 */
function cancelledDone(name: string, directory: string): InstallDoneEvent {
  return doneEvent({ ok: false, name, directory, code: 'cancelled', message: 'Installation was cancelled' })
}

/**
 * The manager-error fields read from a thrown value; a thrown `Error` may carry a
 * `code` (like `ManagementFailure`), `incompatible`, `platforms` or `diagnostic`, but
 * nothing is guaranteed, so `code` is optional here.
 */
type ManagerErrorFields = Omit<InstallManagerError, 'code'> & { readonly code?: string }

/**
 * One line naming why each package is incompatible with the running DSH version.
 * @param incompatible - the manager's `error.incompatible` list.
 * @returns the phrase, or undefined when the list is empty or absent.
 */
function incompatibleSummary(incompatible: readonly InstallIncompatiblePlugin[] | null | undefined): string | undefined {
  if (incompatible === null || incompatible === undefined || incompatible.length === 0) return undefined
  const shown = incompatible.slice(0, 3).map((item) => {
    const requirements = Object.entries(item.requirements)
      .map(([field, requirement]) => `${field} ${requirement}`)
      .join(', ')
    return requirements.length > 0
      ? `${item.name}@${item.version} needs ${requirements} (running DSH ${item.runtimeVersion})`
      : `${item.name}@${item.version} is incompatible with DSH ${item.runtimeVersion}`
  })
  const rest = incompatible.length - shown.length
  return `incompatible: ${shown.join('; ')}${rest > 0 ? `; +${String(rest)} more` : ''}`
}

/**
 * Name the Host platforms a bundle supports, when the manager reported them.
 * @param platforms - the manager's `error.platforms` list.
 * @returns the phrase, or undefined when the list is empty or absent.
 */
function platformsSummary(platforms: readonly string[] | null | undefined): string | undefined {
  if (platforms === null || platforms === undefined || platforms.length === 0) return undefined
  return `supported platforms: ${platforms.join(', ')}`
}

/**
 * One readable line for a manager error, whether or not it carries free-text diagnostic:
 * the code, then the diagnostic excerpt, the incompatible-package summary and the
 * supported platforms. A code-only refusal (`not-bundle`, `unexpected-package`, ...)
 * still names its code, and `incompatible-version` / `unsupported-platform` keep their
 * structured details even when `diagnostic` is absent.
 * @param error - the manager's structured error, or the fields read from a thrown one.
 * @returns the line, or undefined when the error is absent or empty.
 */
function describeManagerError(error: ManagerErrorFields | null | undefined): string | undefined {
  if (error === null || error === undefined) return undefined
  const parts: string[] = []
  if (error.code !== undefined) parts.push(error.code)
  const diagnostic = error.diagnostic?.trim() ?? ''
  if (diagnostic.length > 0) parts.push(summarize(diagnostic))
  const incompatible = incompatibleSummary(error.incompatible)
  if (incompatible !== undefined) parts.push(incompatible)
  const platforms = platformsSummary(error.platforms)
  if (platforms !== undefined) parts.push(platforms)
  return parts.length === 0 ? undefined : parts.join('; ')
}

/**
 * Read a thrown value as manager-shaped error fields when it carries any: a
 * `ManagementFailure`-like error exposes `code` and `incompatible`, another error may
 * expose `platforms` or `diagnostic`. Plain `Error`s carry none and fall back to their
 * message as the diagnostic.
 * @param error - value thrown by `installBundle`.
 * @returns the fields that were present, or undefined when it carries none.
 */
function managerErrorFrom(error: unknown): ManagerErrorFields | undefined {
  if (typeof error !== 'object' || error === null) return undefined
  const raw = error as { code?: unknown, diagnostic?: unknown, incompatible?: unknown, platforms?: unknown }
  const code = typeof raw.code === 'string' ? raw.code : undefined
  const diagnostic = typeof raw.diagnostic === 'string' ? raw.diagnostic : undefined
  const incompatible = Array.isArray(raw.incompatible) ? raw.incompatible as readonly InstallIncompatiblePlugin[] : undefined
  const platforms = Array.isArray(raw.platforms)
    ? raw.platforms.filter((item): item is string => typeof item === 'string')
    : undefined
  if (code === undefined && diagnostic === undefined && incompatible === undefined && platforms === undefined) return undefined
  return {
    ...(code === undefined ? {} : { code }),
    ...(diagnostic === undefined ? {} : { diagnostic }),
    ...(incompatible === undefined ? {} : { incompatible }),
    ...(platforms === undefined ? {} : { platforms }),
  }
}

/**
 * Map a failed or rejected registration onto a stage event and a `done` event.
 *
 * `already-installed` keeps its own code because the panel tells the person the plugin
 * is already in this profile instead of showing a generic failure. Every other failure
 * carries its reason in both places the panel renders: the `done` message gets a
 * one-line excerpt (`code; diagnostic; incompatible; platforms; reason`), and the failed
 * stage's `output` gets the full report tail-clamped to {@link OUTPUT_TAIL}. The code is
 * appended last so a long pnpm diagnostic cannot push it out of the tail. Pending build
 * approvals are named because the manager cannot install those scripts without explicit
 * permission.
 * @param name - package name read from the manifest.
 * @param directory - canonical target directory.
 * @param problem - the manager's `error`/`pendingBuilds`, a thrown value, or the reason
 *   to report when the manager gave neither (an `overridden`/unknown application).
 * @returns the failed register stage event and the final done event.
 */
function registrationFailure(
  name: string,
  directory: string,
  problem: {
    readonly error?: InstallManagerError | null
    readonly pendingBuilds?: readonly string[] | null
    readonly thrown?: { readonly value: unknown }
    readonly reason?: string
  },
): FailureEvents {
  const thrownCode = problem.thrown === undefined ? undefined : errorCodeOf(problem.thrown.value)
  const thrownMessage = problem.thrown === undefined ? undefined : messageOf(problem.thrown.value)
  const error: ManagerErrorFields = problem.error ?? (problem.thrown === undefined ? undefined : managerErrorFrom(problem.thrown.value)) ?? {}
  const errorCode = error.code ?? thrownCode
  // A thrown `ManagementFailure` carries its code as the error message; repeating it as
  // the diagnostic would only print the code twice, so the message is kept only when it
  // adds information beyond the code.
  const diagnostic = error.diagnostic ?? (thrownMessage !== undefined && thrownMessage !== errorCode ? thrownMessage : undefined)
  const pending = problem.pendingBuilds ?? []
  const pendingNote = pending.length > 0 ? ` (pending build approvals: ${pending.join(', ')})` : ''

  const alreadyInstalled = problem.error?.code === 'already-installed'
    || (problem.thrown !== undefined && isAlreadyInstalledError(problem.thrown.value))
  if (alreadyInstalled) {
    // Only a resolved manager error carries a separate diagnostic here; the thrown
    // message was the reason itself and is already summarized by the fixed sentence.
    const alreadyDiagnostic = problem.error?.diagnostic?.trim() ?? ''
    return {
      stage: stageEvent(
        'register',
        'failed',
        'The plugin is already installed in this profile',
        alreadyDiagnostic.length > 0 ? tailText(alreadyDiagnostic) : undefined,
      ),
      done: doneEvent({
        ok: false,
        name,
        directory,
        code: 'already-installed',
        message: alreadyDiagnostic.length > 0
          ? `The plugin is already installed in this profile: ${summarize(alreadyDiagnostic)}`
          : 'The plugin is already installed in this profile',
      }),
    }
  }

  const diagnosticText = diagnostic?.trim() ?? ''
  const incompatibleText = incompatibleSummary(error.incompatible)
  const platformsText = platformsSummary(error.platforms)
  const reasonText = problem.reason?.trim() ?? ''

  // Full report for the failed stage's output. The diagnostic comes first and the code
  // last, so the tail clamp drops the start of a long pnpm log, never the code.
  const reportParts = [
    ...(incompatibleText === undefined ? [] : [incompatibleText]),
    ...(platformsText === undefined ? [] : [platformsText]),
    ...(reasonText.length > 0 ? [reasonText] : []),
    ...(diagnosticText.length > 0 ? [diagnosticText] : []),
    ...(errorCode === undefined ? [] : [errorCode]),
  ]
  const output = reportParts.length > 0 ? tailText(reportParts.join('\n')) : undefined

  // One-line excerpt for the done message: the code first so it survives any truncation
  // of the diagnostic, then the structured details.
  const summaryParts = [
    ...(errorCode === undefined ? [] : [errorCode]),
    ...(diagnosticText.length > 0 ? [summarize(diagnosticText)] : []),
    ...(incompatibleText === undefined ? [] : [incompatibleText]),
    ...(platformsText === undefined ? [] : [platformsText]),
    ...(reasonText.length > 0 ? [reasonText] : []),
  ]
  const summary = summaryParts.length > 0 ? summaryParts.join('; ') : 'the plugin manager refused the installation'
  return {
    stage: stageEvent('register', 'failed', 'Plugin registration failed', output),
    done: doneEvent({
      ok: false,
      name,
      directory,
      code: 'register-failed',
      message: `Plugin registration failed: ${summary}${pendingNote}`,
    }),
  }
}

/**
 * Map a verification failure onto a stage event and a `done` event.
 *
 * The reason is carried three ways so no path can lose it: as the stage `detail` and
 * `output` tail, and inside the `done` message. `output` is included even though the
 * verify stage runs no child, because the panel renders a failed stage's output in the
 * same place as a failed command's log.
 * @param name - package name the bundle should be listed under.
 * @param directory - canonical target directory.
 * @param reason - lowercase phrase describing what the listing showed.
 * @returns the failed verify stage event and the final done event.
 */
function verificationFailure(name: string, directory: string, reason: string): FailureEvents {
  return {
    stage: stageEvent('verify', 'failed', reason, tailText(reason)),
    done: doneEvent({ ok: false, name, directory, code: 'verify-failed', message: `Verification failed: ${reason}` }),
  }
}

/**
 * Whether a thrown registration error is the manager's "already installed" refusal.
 * The installed manager reports it as `error.code` on a resolved `ChangeResult`; some
 * call paths (and HMR reloads) reject instead, so the code and the message are both
 * checked.
 * @param error - value thrown by `installBundle`.
 * @returns whether it means the plugin is already installed.
 */
function isAlreadyInstalledError(error: unknown): boolean {
  return errorCodeOf(error) === 'already-installed'
    || (error instanceof Error && /already[- ]installed/iu.test(error.message))
}

/**
 * Read a string `code` field from a thrown error, if it carries one.
 * @param error - caught value.
 * @returns the code, or undefined for errors without one.
 */
function errorCodeOf(error: unknown): string | undefined {
  if (typeof error === 'object' && error !== null) {
    const code = (error as { code?: unknown }).code
    if (typeof code === 'string') return code
  }
  return undefined
}

/**
 * Turn any caught value into a readable sentence fragment.
 * @param error - caught value.
 * @returns the error message, or the stringified value.
 */
function messageOf(error: unknown): string {
  return error instanceof Error ? error.message : String(error)
}

/**
 * Fold a multi-line diagnostic into one short line for a done message. Child output is
 * most informative at its end (pnpm prints the actual error last), so an overlong
 * diagnostic keeps its tail rather than its head.
 * @param text - diagnostic text, possibly multi-line.
 * @param max - longest message fragment kept, including the leading `...`.
 * @returns whitespace-collapsed text, truncated to the tail when it exceeds `max`.
 */
function summarize(text: string, max = MESSAGE_EXCERPT): string {
  const flat = text.replace(/\s+/gu, ' ').trim()
  return flat.length > max ? `...${flat.slice(-(max - 3))}` : flat
}

/**
 * Keep the useful end of a child's output.
 * @param text - merged stdout and stderr.
 * @returns the trimmed tail, at most {@link OUTPUT_TAIL} characters.
 */
function tailText(text: string): string {
  const trimmed = text.trimEnd()
  return trimmed.length > OUTPUT_TAIL ? trimmed.slice(-OUTPUT_TAIL) : trimmed
}

/**
 * Install a generated plugin directory into the running DSH profile.
 *
 * The stream is deterministic: validation refusals, a missing plugin manager, a
 * pre-aborted signal and unexpected internal failures emit only a `done` event;
 * otherwise each stage emits `start` and then `ok` or `failed` in the order
 * `deps → build → register → verify`, followed by exactly one `done`. Once
 * `register` starts, the Plugin Manager call is awaited to its real outcome and is
 * never raced against the caller's signal: the manager may still apply the change, so
 * an abort that lands mid-registration reports what actually happened (`applied` →
 * verify + success, `restart-required` → success with `restartRequired`, `failed` →
 * `register-failed`, `cancelled` → `cancelled`) instead of claiming a cancellation over
 * a live install. Before `register` starts (including between stages) and while a
 * `pnpm` command runs, an abort stops the pipeline: a running child is killed and the
 * stream closes with `done` `cancelled`. Once `applied`, verification runs to the end.
 *
 * The Plugin Manager is looked up before the first command runs: spending a dependency
 * install and a build on a profile that cannot register the result would only waste
 * time before the same `plugin-manager-unavailable` refusal.
 * @param request - `{ directory }` from the panel, absolute or `~`-prefixed.
 * @param packageRoot - directory of the running template package, for boundary checks.
 * @param manager - the running profile's plugin manager, or undefined when unavailable.
 * @param signal - cancellation channel owned by the gateway.
 * @param options - optional command runner, launcher pnpm invocation and active profile
 *   roots (`profileContext.dir` / `.home`).
 * @returns stage events followed by exactly one `done` event; the stream never rejects.
 */
export async function * runInstall(
  request: InstallRequest,
  packageRoot: string,
  manager: InstallManager | null | undefined,
  signal: AbortSignal,
  options: InstallOptions = {},
): AsyncGenerator<InstallEvent, void, void> {
  const runCommand = options.runCommand ?? runPnpmCommand
  const packageManager = options.packageManager ?? undefined
  const profile = options.profile
  let name = ''
  let directory = ''
  try {
    const target = checkTarget(request, packageRoot, profile)
    name = target.name
    directory = target.directory
    if (target.refusal !== undefined) {
      yield doneEvent({ ok: false, name, directory, code: target.refusal.code, message: target.refusal.message })
      return
    }
    if (signal.aborted) {
      yield cancelledDone(name, directory)
      return
    }
    if (manager === null || manager === undefined || typeof manager.installBundle !== 'function') {
      yield doneEvent({
        ok: false,
        name,
        directory,
        code: 'plugin-manager-unavailable',
        message: 'The DSH plugin manager is not available in this profile',
      })
      return
    }

    // Stage 1: dependencies.
    yield stageEvent('deps', 'start', 'Installing dependencies with pnpm install')
    // `--ignore-workspace` treats the generated directory as standalone, matching the
    // generator's own `--verify`; a plugin generated inside a parent pnpm workspace
    // would otherwise install (and possibly rewrite) the parent's dependency tree.
    const deps = await runStage(runCommand, ['install', '--ignore-workspace'], directory, DEPS_TIMEOUT_MS, signal, packageManager)
    if (deps.aborted) {
      yield cancelledDone(name, directory)
      return
    }
    if (!deps.ok) {
      yield stageEvent('deps', 'failed', 'pnpm install failed', deps.output)
      yield doneEvent({ ok: false, name, directory, code: 'deps-failed', message: 'Dependency installation failed' })
      return
    }
    yield stageEvent('deps', 'ok', 'Dependencies installed')

    // Stage 2: build.
    if (signal.aborted) {
      yield cancelledDone(name, directory)
      return
    }
    yield stageEvent('build', 'start', 'Building the plugin with pnpm build')
    const build = await runStage(runCommand, ['build'], directory, BUILD_TIMEOUT_MS, signal, packageManager)
    if (build.aborted) {
      yield cancelledDone(name, directory)
      return
    }
    if (!build.ok) {
      yield stageEvent('build', 'failed', 'pnpm build failed', build.output)
      yield doneEvent({ ok: false, name, directory, code: 'build-failed', message: 'Plugin build failed' })
      return
    }
    yield stageEvent('build', 'ok', 'Plugin built')

    // Stage 3: register the local directory with the running profile.
    if (signal.aborted) {
      yield cancelledDone(name, directory)
      return
    }
    yield stageEvent('register', 'start', 'Registering the plugin in the running DSH profile')
    if (signal.aborted) {
      // The caller cancelled while the register row was being delivered: stop here,
      // before the Plugin Manager is asked to change the profile. Once the call below
      // starts, its outcome is awaited and reported as it is.
      yield cancelledDone(name, directory)
      return
    }
    let change: InstallChangeResult
    try {
      // No abort race here: once the call starts the manager owns the change and may
      // still apply it, so the only honest report is its real outcome. The `signal.aborted`
      // checks above are the last chances to stop before anything is registered.
      change = await manager.installBundle(directory, { enabled: true })
    } catch (error) {
      const failure = registrationFailure(name, directory, { thrown: { value: error } })
      yield failure.stage
      yield failure.done
      return
    }

    // Read the application as a plain string: the declared union is narrower than what a
    // manager (or an older/newer platform) may actually return, and every value outside
    // the two success shapes must fail rather than be reported as an install.
    const application: string = typeof change.application === 'string' ? change.application : 'unknown'
    if (application === 'failed') {
      const failure = registrationFailure(name, directory, {
        error: change.error,
        pendingBuilds: change.pendingBuilds,
      })
      yield failure.stage
      yield failure.done
      return
    }
    if (application === 'cancelled') {
      yield stageEvent('register', 'failed', 'Plugin registration was cancelled')
      yield doneEvent({
        ok: false,
        name,
        directory,
        code: 'cancelled',
        message: 'Installation was cancelled by the plugin manager',
      })
      return
    }

    if (application === 'restart-required') {
      // Startup-only profile, Host module, ...: the change was saved but not applied, so
      // the bundle is not observable yet. There is nothing to verify and the panel must
      // say a restart is needed.
      yield stageEvent('register', 'ok', 'Plugin installed; takes effect after DSH restarts')
      yield stageEvent('verify', 'start', 'Waiting for DSH to restart before the bundle can be verified')
      yield stageEvent('verify', 'ok', 'Installed; takes effect after DSH restarts')
      yield doneEvent({
        ok: true,
        name,
        directory,
        restartRequired: true,
        message: `Plugin ${name} installed; takes effect after DSH restarts`,
      })
      return
    }

    if (application !== 'applied') {
      // `overridden` (or any value this pipeline does not know) is not a live change:
      // reporting it as a restart success would claim an install the manager did not
      // make. Report it as a failed registration with the application value named.
      const failure = registrationFailure(name, directory, {
        error: change.error,
        pendingBuilds: change.pendingBuilds,
        reason: `the plugin manager reported application "${application}" without applying the change`,
      })
      yield failure.stage
      yield failure.done
      return
    }

    yield stageEvent('register', 'ok', 'Plugin installed and applied')

    // Stage 4: verify the applied change is actually observable.
    yield stageEvent('verify', 'start', 'Verifying the bundle is installed and enabled')
    let listed: readonly InstallBundleRecord[]
    try {
      listed = await manager.listBundles({ names: [name] })
    } catch (error) {
      const failure = verificationFailure(name, directory, `could not read the bundle listing: ${summarize(messageOf(error))}`)
      yield failure.stage
      yield failure.done
      return
    }
    if (!Array.isArray(listed)) {
      const failure = verificationFailure(name, directory, 'the plugin manager returned no bundle listing')
      yield failure.stage
      yield failure.done
      return
    }
    const bundle = listed.find((entry): entry is InstallBundleRecord => entry !== null && typeof entry === 'object' && entry.name === name)
    if (bundle === undefined) {
      const failure = verificationFailure(name, directory, 'the bundle is not listed after installation')
      yield failure.stage
      yield failure.done
      return
    }
    const bundleError = bundle.error ?? undefined
    if (bundleError !== undefined) {
      const failure = verificationFailure(
        name,
        directory,
        `the bundle is listed with an error: ${describeManagerError(bundleError) ?? bundleError.code}`,
      )
      yield failure.stage
      yield failure.done
      return
    }
    if (bundle.enabled !== true) {
      const failure = verificationFailure(name, directory, 'the bundle is installed but not enabled')
      yield failure.stage
      yield failure.done
      return
    }
    yield stageEvent('verify', 'ok', 'Bundle is installed and enabled')
    yield doneEvent({ ok: true, name, directory, message: `Plugin ${name} installed and enabled` })
  } catch (error) {
    // Last line of defence: an unexpected throw must still close the stream with a
    // `done` event, because the panel cannot render a rejected generator.
    yield doneEvent({
      ok: false,
      name,
      directory,
      code: 'install-failed',
      message: `Installation failed unexpectedly: ${summarize(messageOf(error))}`,
    })
  }
}
