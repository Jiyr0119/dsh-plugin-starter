/**
 * The `starter` Typert Remote service.
 *
 * The wire shapes a real plugin needs:
 *
 * - `describe` — unary: one snapshot of the Host process. It declares the reserved
 *   final `signal` parameter, so the gateway hands it a cancellation channel.
 * - `watch` — stream: an async generator of ticks, decorated with
 *   `@Remote({ mode: 'stream' })`. The gateway multiplexes it over the stream socket
 *   and stops it when the client aborts.
 *
 * `listInstalled`, `inspect` and `scaffold` are plain unary methods on the same
 * service: they read the installed package and drive the generator this package ships.
 * `install` is the second stream: it runs the generated plugin through the Host install
 * pipeline and reports each stage, looking the running profile's plugin manager up
 * through the context so this service never imports a platform package.
 *
 * Inheriting `TypertRemoteService` and marking a public method with `@Remote` is all
 * the wiring a third-party Host half needs: the gateway discovers the endpoint through
 * its source-mode reflection (this package has no generated Typert artifacts), and
 * takes care of peer identity, authorization, argument plumbing and cancellation. The
 * client mounts the matching descriptors from `src/client/remote.ts`.
 *
 * Method signatures stay `(…, signal)`: source-mode discovery parses parameter names
 * from `Function.prototype.toString`, so they must be simple identifiers — no
 * destructuring, no defaults, no rest parameters.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/remote
 */
import { existsSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { dirname, join } from 'node:path'
import type { Context } from '@deepseek-ai/cordis'
import { Remote, RemoteError, TypertRemoteService } from '@deepseek-ai/dsh-typert-protocol'
import { DEFAULT_INTERVAL_MS, DEFAULT_TICKS, STARTER_NAMESPACE } from '../shared'
import type { ContractFinding, ContractReport, Diagnostics, InspectRequest, InstallEvent, InstallRequest, InstalledList, ScaffoldRequest, ScaffoldResult, WatchRequest, WatchTick } from '../shared'
import { findModulesRoot, findPackageRoot, inspectInstalled, scanInstalled } from './inspect'
import { runInstall } from './install'
import type { InstallManager, InstallPackageManager } from './install'
import { runScaffold } from './scaffold'
import type { ProfileRoots } from './scaffold'
import type { StarterConfig } from '../index'
import { readField } from './config'
import { BadRequestError, parseWatchRequest } from './request'

declare module '@deepseek-ai/dsh-typert-protocol' {
  interface RemoteErrorDetailsMap {
    /** The owner refused a payload that failed business validation. */
    'starter/bad-request': { readonly field?: string }
  }
}

/**
 * The launcher profile facts this service reads from `ctx.get('profileContext')`: the
 * active profile directory, the DSH home that holds it, and the launcher's pnpm
 * invocation. The real record (`ProfileContext` in `@deepseek-ai/dsh-app-boot`) also
 * carries `patchPath`, `installAnchor`, `startedBundles`, ... — fields this service does
 * not need — and service inspection hides part of the record, so only the structural
 * fields used here are read. Every field is optional so a bare Cordis context (tests,
 * embedded use) or a partially supplied one still works; missing roots fall back to
 * `DSH_HOME` / `DSH_PROFILE_DIR` and the default `~/.dsh`.
 */
interface StarterProfileContext {
  /** Directory of the active profile. */
  readonly dir?: string
  /** DSH home holding the profiles. */
  readonly home?: string
  /** Launcher-owned pnpm invocation (the Desktop app bundles one). */
  readonly packageManager?: InstallPackageManager
}

/** Host half of the plugin: one namespace with unary and streaming methods. */
export class StarterService extends TypertRemoteService {
  private readonly config: StarterConfig
  /**
   * The owning Cordis context, kept so `install` can look up the running profile's
   * plugin manager (`context.get('pluginManager')`) without importing the platform
   * package. A profile without a manager yields `undefined`, not a throw.
   */
  private readonly context: Context

  /**
   * @param ctx - owning Cordis context; the service is rejected when it is disposed.
   * @param config - resolved plugin settings, read on every call so live edits apply.
   */
  constructor(ctx: Context, config: StarterConfig = {}) {
    super(ctx, STARTER_NAMESPACE)
    this.config = config
    this.context = ctx
  }

  /**
   * Whether diagnostics may carry Host filesystem paths. `showWorkspacePath` is off by
   * default, so a reply only contains the working directory, the profile `node_modules`
   * root or the inspected package root after the user explicitly opts in.
   * @returns true only when the live setting is exactly `true`.
   */
  private showPaths(): boolean {
    return readField(this.config.showWorkspacePath, false) === true
  }

  /**
   * Read the launcher's profile facts from `ctx.get('profileContext')`. The Host is
   * launched by DSH with this service provided before any plugin mounts; a bare context
   * (unit tests, embedded use) yields undefined instead of a throw.
   * @returns the profile facts, or undefined when the context has none.
   */
  private profileContext(): StarterProfileContext | undefined {
    const profile = this.context.get('profileContext') as StarterProfileContext | null | undefined
    if (profile === undefined || profile === null || typeof profile !== 'object') return undefined
    return profile
  }

  /**
   * The active profile roots for the shared path boundary check: `profileContext.dir`
   * and `profileContext.home` when the launcher supplies them. A profile may live
   * outside `~/.dsh` and the DSH home may be custom; passing the launcher's roots keeps
   * both protected, and `protectedRoot` falls back to `DSH_HOME` / `DSH_PROFILE_DIR`
   * when a field is absent.
   * @returns the roots, or undefined for a bare context (which uses the env fallback).
   */
  private profileRoots(): ProfileRoots | undefined {
    const profile = this.profileContext()
    if (profile === undefined) return undefined
    return {
      ...(typeof profile.dir === 'string' ? { dir: profile.dir } : {}),
      ...(typeof profile.home === 'string' ? { home: profile.home } : {}),
    }
  }

  /**
   * Read one snapshot of the Host process.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the snapshot; `workspace` is null unless `showWorkspacePath` is enabled.
   */
  @Remote
  async describe(signal: AbortSignal): Promise<Diagnostics> {
    signal.throwIfAborted()
    return {
      node: process.versions.node,
      platform: process.platform,
      arch: process.arch,
      pid: process.pid,
      uptimeSeconds: Math.floor(process.uptime()),
      startedAt: new Date(Date.now() - process.uptime() * 1000).toISOString(),
      workspace: this.showPaths() ? process.cwd() : null,
      at: new Date().toISOString(),
    }
  }

  /**
   * Check the installed package against the silent-failure rules in `docs/checklist.md`.
   *
   * This is the method the demo is really about: it reads the copy the profile mounted,
   * so it reports what the running plugin actually ships, not what the repository says.
   * @param signal - cancellation channel owned by the gateway.
   * @returns one report; a package root that cannot be found is itself a finding.
   */
  @Remote
  async listInstalled(signal: AbortSignal): Promise<InstalledList> {
    signal.throwIfAborted()
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    const modules = root === null ? null : findModulesRoot(root)
    const canScaffold = root !== null && existsSync(join(root, 'scripts', 'scaffold.mjs'))
    if (modules === null) return { root: '', plugins: [], canScaffold }
    const list = scanInstalled(modules)
    return { ...list, root: this.showPaths() ? list.root : '', canScaffold }
  }

  @Remote
  async inspect(request: InspectRequest, signal: AbortSignal): Promise<ContractReport> {
    signal.throwIfAborted()
    const target = typeof request?.package === 'string' ? request.package : undefined
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    if (root === null) {
      const orphan: ContractFinding = {
        id: 'identity.manifest',
        level: 'fail',
        detail: 'package root not found from the running Host module',
        fix: 'install the built package, not a loose module',
      }
      return { checkedAt: new Date().toISOString(), package: '', root: '', findings: [orphan] }
    }
    const report = inspectInstalled(root, target)
    // The report is copied into issues; its absolute root is a Host path like the
    // workspace, so it travels only when the user enabled `showWorkspacePath`.
    return this.showPaths() ? report : { ...report, root: '' }
  }

  /**
   * Generate a new plugin from this template with the bundled generator.
   *
   * The browser half never touches the filesystem: it sends the target directory and
   * the name, and this method expands `~`, validates the name and runs the generator —
   * `{ ok: false }` describes both a refused request and a failed run.
   *
   * The boundary check uses the launcher's active profile roots
   * (`profileContext.dir` / `.home`), so a profile kept outside `~/.dsh` or a custom
   * DSH home is still protected; without a profile context it falls back to
   * `DSH_HOME` / `DSH_PROFILE_DIR`.
   * @param request - `{ name, directory, title?, hostOnly?, template? }` from the panel;
   *   an explicit `template` (`full`, `host-only`, `command`, `tool` or `panel`) wins
   *   over the legacy `hostOnly` flag.
   * @param signal - cancellation channel owned by the gateway.
   * @returns the generator outcome; a package root that cannot be found is itself a
   *   failed result rather than a rejection.
   */
  @Remote
  async scaffold(request: ScaffoldRequest, signal: AbortSignal): Promise<ScaffoldResult> {
    signal.throwIfAborted()
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    if (root === null) {
      const directory = typeof request?.directory === 'string' ? request.directory : ''
      return { ok: false, directory, output: 'package root not found from the running Host module' }
    }
    return runScaffold(root, request, this.profileRoots())
  }

  /**
   * Install a generated plugin directory into the running DSH profile as a stream.
   *
   * The Host half runs `deps → build → register → verify` and emits a `stage` event as
   * each stage starts, ends or fails; exactly one `done` event closes the stream,
   * including for refusals, failures and cancellation, so the panel never has to handle
   * a rejected stream. The manager is resolved through `ctx.get('pluginManager')` —
   * absent in profiles without plugin management, which becomes the
   * `plugin-manager-unavailable` refusal.
   *
   * The deps and build stages run the launcher's pnpm invocation when
   * `profileContext.packageManager` supplies one (the packaged Desktop app bundles its
   * runtime), and fall back to `pnpm` on `PATH` otherwise.
   *
   * The target directory is refused when it lies inside the template package, `~/.dsh`,
   * the active DSH home or the active profile; the active roots come from
   * `profileContext.dir` / `.home` with `DSH_HOME` / `DSH_PROFILE_DIR` as the fallback.
   * @param request - `{ directory }` returned by `scaffold`, absolute or `~`-prefixed.
   * @param signal - cancellation channel owned by the gateway; aborting kills a running
   *   child process and stops before the next stage with a `cancelled` done event. Once
   *   the plugin manager is registering, the call is awaited and its real outcome is
   *   reported instead of a cancellation.
   * @returns stage progress events followed by one final `done` event.
   */
  @Remote({ mode: 'stream' })
  async *install(request: InstallRequest, signal: AbortSignal): AsyncIterable<InstallEvent> {
    const root = findPackageRoot(dirname(fileURLToPath(import.meta.url)))
    if (root === null) {
      const directory = typeof request?.directory === 'string' ? request.directory : ''
      yield {
        kind: 'done',
        ok: false,
        name: '',
        directory,
        code: 'install-failed',
        message: 'package root not found from the running Host module',
      }
      return
    }
    // The launcher's profile facts ride along: its pnpm invocation (the Desktop app
    // bundles one) so the generated plugin installs and builds with the same runtime the
    // Plugin Manager uses, and its active profile roots so the boundary check protects
    // a profile or DSH home that lives outside `~/.dsh`.
    const profile = this.profileContext()
    const manager = this.context.get('pluginManager') as InstallManager | undefined
    yield * runInstall(request, root, manager, signal, {
      packageManager: profile?.packageManager,
      profile: this.profileRoots(),
    })
  }

  /**
   * Emit ticks at the configured pace until the count is reached or the caller aborts.
   * @param request - `{ ticks? }`; clamps to the accepted range.
   * @param signal - cancellation channel owned by the gateway; aborting stops the loop.
   * @returns one item per tick.
   */
  @Remote({ mode: 'stream' })
  async *watch(request: WatchRequest, signal: AbortSignal): AsyncIterable<WatchTick> {
    signal.throwIfAborted()
    let ticks: number
    try {
      ticks = parseWatchRequest(request, readField(this.config.ticks, DEFAULT_TICKS)).ticks ?? DEFAULT_TICKS
    } catch (error) {
      if (error instanceof BadRequestError) {
        throw new RemoteError('starter/bad-request', error.message, { field: error.field })
      }
      throw error
    }
    const interval = readField(this.config.tickIntervalMs, DEFAULT_INTERVAL_MS)
    const pace = Number.isFinite(interval) ? Math.max(0, interval) : DEFAULT_INTERVAL_MS
    for (let index = 1; index <= ticks; index += 1) {
      await sleep(pace, signal)
      yield { index, at: new Date().toISOString() }
    }
  }
}

/**
 * Sleep that ends early — with an abort error — when the caller cancels.
 * @param ms - delay in milliseconds.
 * @param signal - cancellation channel.
 * @returns nothing.
 */
function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise<void>((resolve, reject) => {
    if (signal.aborted) {
      reject(signal.reason ?? new Error('aborted'))
      return
    }
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort)
      resolve()
    }, ms)
    function onAbort(): void {
      clearTimeout(timer)
      reject(signal.reason ?? new Error('aborted'))
    }
    signal.addEventListener('abort', onAbort, { once: true })
  })
}
