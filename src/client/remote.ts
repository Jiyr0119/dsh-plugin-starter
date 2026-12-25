/**
 * Client-side access to the `starter` Remote namespace.
 *
 * Third-party namespaces are not statically known to the client bundle, so the plugin
 * mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
 * mounted, the namespace appears as `ctx.remote.starter`. The package can then be
 * injected by the fully-qualified service name `remote.starter`, which is how the
 * panel waits for the namespace instead of racing the mount.
 *
 * The descriptors are handwritten because the official Typert generator only supports
 * the DSH monorepo layout. `$mount` requires the generated shape: every input codec is
 * `mode: 'strict'` and carries a `create()` factory. `mode: 'stream'` on a descriptor
 * is what makes the gateway hand the call to `invokeStream` and return an
 * async-iterable instead of one value.
 */
import { INSTALL_STAGES, PLUGIN_TEMPLATES, PACKAGE_NAME, STARTER_NAMESPACE } from '../shared'
import type { ContractFinding, ContractReport, Diagnostics, InspectRequest, InstallEvent, InstallRequest, InstallStage, InstalledList, InstalledPlugin, PluginTemplate, ScaffoldRequest, ScaffoldResult, WatchRequest, WatchTick } from '../shared'

/** One Remote failure as it crosses the wire (a `RemoteError` instance on success paths). */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message?: string
}

/** Wire envelope of one unary Remote call. */
export type RemoteResultLike<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error?: RemoteFailureLike }

/** A strict codec: shape must match generated output. */
export interface StrictCodec<Value = unknown> {
  readonly mode: 'strict'
  readonly typeSymbol: string
  readonly create: () => { parse(value: unknown): Value }
  readonly description?: string
}

/** One invocation parameter. */
export interface StarterParameter {
  readonly name: string
  readonly wire: string
  readonly source: 'json'
  readonly codec: StrictCodec
  readonly description?: string
}

/** One direct Remote method descriptor. */
export interface StarterDescriptor {
  readonly id: string
  readonly service: string
  readonly namespace: string
  readonly method: string
  /** Absent for a unary method; `stream` opens the gateway's stream socket instead. */
  readonly mode?: 'stream'
  readonly invocation: { readonly kind: 'direct' }
  readonly parameters: readonly StarterParameter[]
  readonly cancellation?: { readonly parameter: 'signal' }
  readonly result: StrictCodec
  readonly description?: string
}

/** Host-for-Client contribution consumed by `ctx.remote.$mount()`. */
export interface StarterContribution {
  readonly package: string
  readonly descriptors: readonly StarterDescriptor[]
}

/** Structural subset of `ctx.remote` used by this plugin. */
export interface RemoteLike {
  $mount(contribution: StarterContribution): Promise<() => Promise<void>>
  readonly starter?: StarterFace
}

/** The mounted namespace face: four unary methods and two streams. */
export interface StarterFace {
  describe(signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  inspect(request: InspectRequest, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  listInstalled(signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  scaffold(request: ScaffoldRequest, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
  watch(request: WatchRequest, signal?: AbortSignal): AsyncIterable<unknown>
  install(request: InstallRequest, signal?: AbortSignal): AsyncIterable<unknown>
}

/** A failure this plugin can name, so the panel can localize it by `code`. */
export class StarterCallError extends Error {
  /** Stable failure code: `no-remote`, `bad-response`, or a Host `RemoteError` code. */
  readonly code: string

  /**
   * @param code - stable failure code.
   * @param message - developer-facing diagnostic.
   */
  constructor(code: string, message: string) {
    super(message)
    this.name = 'StarterCallError'
    this.code = code
  }
}

/** Result of one contract inspection, flattened for rendering. */
export type ContractOutcome =
  | { readonly ok: true; readonly report: ContractReport }
  | { readonly ok: false; readonly code: string; readonly error: string }

/** Result of one snapshot call, flattened for rendering. */
export type DescribeOutcome =
  | { readonly ok: true; readonly diagnostics: Diagnostics }
  | { readonly ok: false; readonly code: string; readonly error: string }

/** Result of one generator run, flattened for rendering. */
export type ScaffoldOutcome =
  | { readonly ok: true; readonly result: ScaffoldResult }
  | { readonly ok: false; readonly code: string; readonly error: string }

/**
 * Build a strict codec whose `parse` is the documented client-side check.
 * @param typeSymbol - wire type name, conventionally `<package>#<namespace>/<method>:<part>`.
 * @param parse - explicit validator/normalizer.
 * @param description - optional wire description.
 */
function strictCodec<Value>(typeSymbol: string, parse: (value: unknown) => Value, description?: string): StrictCodec<Value> {
  return { mode: 'strict', typeSymbol, create: () => ({ parse }), ...description === undefined ? {} : { description } }
}

/** Assert an object payload. */
function asRecord(value: unknown, field: string): Record<string, unknown> {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) throw new TypeError(`${field} must be an object`)
  return value as Record<string, unknown>
}

/** Assert a string payload. */
function asString(value: unknown, field: string): string {
  if (typeof value !== 'string') throw new TypeError(`${field} must be a string`)
  return value
}

/** Assert a finite number payload. */
function asNumber(value: unknown, field: string): number {
  if (typeof value !== 'number' || !Number.isFinite(value)) throw new TypeError(`${field} must be a finite number`)
  return value
}

/** Assert a boolean payload. */
function asBoolean(value: unknown, field: string): boolean {
  if (typeof value !== 'boolean') throw new TypeError(`${field} must be a boolean`)
  return value
}

const WATCH_REQUEST_CODEC = strictCodec<WatchRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch:request`,
  (value) => {
    if (value === undefined || value === null) return {}
    const raw = asRecord(value, 'watch.request')
    return raw.ticks === undefined ? {} : { ticks: asNumber(raw.ticks, 'watch.request.ticks') }
  },
  'how many ticks to emit; omitted uses the plugin setting.',
)

const DIAGNOSTICS_CODEC = strictCodec<Diagnostics>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/describe:result`,
  (value) => {
    const raw = asRecord(value, 'describe.result')
    return {
      node: asString(raw.node, 'describe.result.node'),
      platform: asString(raw.platform, 'describe.result.platform'),
      arch: asString(raw.arch, 'describe.result.arch'),
      pid: asNumber(raw.pid, 'describe.result.pid'),
      uptimeSeconds: asNumber(raw.uptimeSeconds, 'describe.result.uptimeSeconds'),
      startedAt: asString(raw.startedAt, 'describe.result.startedAt'),
      workspace: raw.workspace === null ? null : asString(raw.workspace, 'describe.result.workspace'),
      at: asString(raw.at, 'describe.result.at'),
    }
  },
  'one snapshot of the Host process.',
)

const WATCH_TICK_CODEC = strictCodec<WatchTick>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch:item`,
  (value) => {
    const raw = asRecord(value, 'watch.item')
    return { index: asNumber(raw.index, 'watch.item.index'), at: asString(raw.at, 'watch.item.at') }
  },
  'one tick of the probe stream.',
)

const INSPECT_REQUEST_CODEC = strictCodec<InspectRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/inspect:request`,
  (value) => {
    if (value === undefined || value === null) return {}
    const raw = asRecord(value, 'inspect.request')
    return raw.package === undefined ? {} : { package: asString(raw.package, 'inspect.request.package') }
  },
  'target package name; omitted inspects this plugin.',
)

const INSTALLED_CODEC = strictCodec<InstalledList>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/listInstalled:result`,
  (value) => {
    const raw = asRecord(value, 'listInstalled.result')
    if (!Array.isArray(raw.plugins)) throw new TypeError('listInstalled.result.plugins must be an array')
    const plugins = raw.plugins.map((item, index): InstalledPlugin => {
      const entry = asRecord(item, `listInstalled.result.plugins[${index}]`)
      return {
        name: asString(entry.name, `listInstalled.result.plugins[${index}].name`),
        version: asString(entry.version, `listInstalled.result.plugins[${index}].version`),
        client: entry.client === true,
      }
    })
    return {
      root: asString(raw.root, 'listInstalled.result.root'),
      plugins,
      canScaffold: raw.canScaffold === true,
    }
  },
  'the plugins installed beside this one.',
)

const REPORT_CODEC = strictCodec<ContractReport>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/inspect:result`,
  (value) => {
    const raw = asRecord(value, 'inspect.result')
    if (!Array.isArray(raw.findings)) throw new TypeError('inspect.result.findings must be an array')
    const findings = raw.findings.map((item, index): ContractFinding => {
      const entry = asRecord(item, `inspect.result.findings[${index}]`)
      if (entry.level !== 'pass' && entry.level !== 'warn' && entry.level !== 'fail') {
        throw new TypeError(`inspect.result.findings[${index}].level must be pass, warn or fail`)
      }
      const parsed: ContractFinding = {
        id: asString(entry.id, `inspect.result.findings[${index}].id`),
        level: entry.level,
        detail: asString(entry.detail, `inspect.result.findings[${index}].detail`),
        ...entry.fix === undefined ? {} : { fix: asString(entry.fix, `inspect.result.findings[${index}].fix`) },
      }
      return parsed
    })
    return {
      checkedAt: asString(raw.checkedAt, 'inspect.result.checkedAt'),
      package: asString(raw.package, 'inspect.result.package'),
      root: asString(raw.root, 'inspect.result.root'),
      findings,
    }
  },
  'the installed package checked against the silent-failure rules.',
)

const SCAFFOLD_REQUEST_CODEC = strictCodec<ScaffoldRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/scaffold:request`,
  (value) => {
    // Both fields are required, so there is no sensible default for a missing body:
    // refusing here keeps a half-filled form from producing a package in the wrong place.
    if (value === undefined || value === null) throw new TypeError('scaffold.request must be an object')
    const raw = asRecord(value, 'scaffold.request')
    // The template is optional on the wire for older callers; when present it must be
    // one the generator knows, so a typo is refused before it reaches the Host.
    const template = raw.template
    if (template !== undefined && (typeof template !== 'string' || !(PLUGIN_TEMPLATES as readonly string[]).includes(template))) {
      throw new TypeError(`scaffold.request.template must be one of ${PLUGIN_TEMPLATES.join(', ')}`)
    }
    return {
      name: asString(raw.name, 'scaffold.request.name'),
      directory: asString(raw.directory, 'scaffold.request.directory'),
      ...raw.title === undefined ? {} : { title: asString(raw.title, 'scaffold.request.title') },
      // `hostOnly` stays on the wire for older callers; the Host lets `template` win when
      // both are present. The panel itself sends only `template`.
      ...raw.hostOnly === undefined ? {} : { hostOnly: asBoolean(raw.hostOnly, 'scaffold.request.hostOnly') },
      ...template === undefined ? {} : { template: template as PluginTemplate },
    }
  },
  'new plugin package name, target directory, optional display title, template and legacy host-only flag.',
)

const SCAFFOLD_RESULT_CODEC = strictCodec<ScaffoldResult>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/scaffold:result`,
  (value) => {
    const raw = asRecord(value, 'scaffold.result')
    return {
      ok: asBoolean(raw.ok, 'scaffold.result.ok'),
      ...raw.code === undefined ? {} : { code: asString(raw.code, 'scaffold.result.code') },
      directory: asString(raw.directory, 'scaffold.result.directory'),
      output: asString(raw.output, 'scaffold.result.output'),
    }
  },
  'one generator run: exit status, written (or refused) directory and combined output.',
)

const INSTALL_REQUEST_CODEC = strictCodec<InstallRequest>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/install:request`,
  (value) => {
    // The directory is the entire request: a missing body has nothing to install, so
    // refuse it here instead of defaulting to a path the Host would have to guess.
    if (value === undefined || value === null) throw new TypeError('install.request must be an object')
    const raw = asRecord(value, 'install.request')
    return { directory: asString(raw.directory, 'install.request.directory') }
  },
  'generated plugin directory to install into the running DSH profile.',
)

const INSTALL_EVENT_CODEC = strictCodec<InstallEvent>(
  `${PACKAGE_NAME}#${STARTER_NAMESPACE}/install:item`,
  (value) => {
    const raw = asRecord(value, 'install.item')
    if (raw.kind === 'stage') {
      const stage = asString(raw.stage, 'install.item.stage')
      if (!(INSTALL_STAGES as readonly string[]).includes(stage)) {
        throw new TypeError(`install.item.stage must be one of ${INSTALL_STAGES.join(', ')}`)
      }
      const status = asString(raw.status, 'install.item.status')
      if (status !== 'start' && status !== 'ok' && status !== 'failed') {
        throw new TypeError('install.item.status must be start, ok or failed')
      }
      return {
        kind: 'stage',
        stage: stage as InstallStage,
        status,
        ...raw.detail === undefined ? {} : { detail: asString(raw.detail, 'install.item.detail') },
        ...raw.output === undefined ? {} : { output: asString(raw.output, 'install.item.output') },
      }
    }
    if (raw.kind === 'done') {
      return {
        kind: 'done',
        ok: asBoolean(raw.ok, 'install.item.ok'),
        name: asString(raw.name, 'install.item.name'),
        directory: asString(raw.directory, 'install.item.directory'),
        ...raw.code === undefined ? {} : { code: asString(raw.code, 'install.item.code') },
        message: asString(raw.message, 'install.item.message'),
        ...raw.restartRequired === undefined ? {} : { restartRequired: asBoolean(raw.restartRequired, 'install.item.restartRequired') },
      }
    }
    throw new TypeError('install.item.kind must be stage or done')
  },
  'one stage transition or the final outcome of the install stream.',
)

/** The contribution mounted once per client context. */
export const STARTER_CONTRIBUTION: StarterContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/describe`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'describe',
      invocation: { kind: 'direct' },
      parameters: [],
      cancellation: { parameter: 'signal' },
      result: DIAGNOSTICS_CODEC,
      description: 'Snapshot the Host process: runtime, platform, pid, uptime and workspace.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/listInstalled`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'listInstalled',
      invocation: { kind: 'direct' },
      parameters: [],
      cancellation: { parameter: 'signal' },
      result: INSTALLED_CODEC,
      description: 'List the DSH plugins installed beside this one.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/inspect`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'inspect',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: INSPECT_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: REPORT_CODEC,
      description: 'Check the installed package: bundle id, composition patch, exports, files, locale metadata.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/scaffold`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'scaffold',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: SCAFFOLD_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: SCAFFOLD_RESULT_CODEC,
      description: 'Generate a new plugin from the chosen template: rename it and write it to the target directory.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/watch`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'watch',
      mode: 'stream',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: WATCH_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: WATCH_TICK_CODEC,
      description: 'Stream ticks from the Host at the configured pace until cancelled.',
    },
    {
      id: `${PACKAGE_NAME}#${STARTER_NAMESPACE}/install`,
      service: STARTER_NAMESPACE,
      namespace: STARTER_NAMESPACE,
      method: 'install',
      mode: 'stream',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: INSTALL_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: INSTALL_EVENT_CODEC,
      description: 'Install a generated plugin directory into DSH: deps, build, register and verify, streamed stage by stage.',
    },
  ],
}

/**
 * Call `describe` on the mounted namespace and flatten the outcome for the panel.
 * @param face - the mounted namespace, or null while it is absent.
 * @returns a renderable success or failure value. Never throws.
 */
export async function callDescribe(face: StarterFace | null): Promise<DescribeOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the starter Remote is not mounted' }
  try {
    const result = await face.describe()
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    return { ok: true, diagnostics: DIAGNOSTICS_CODEC.create().parse(result.value) }
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
}

/**
 * Call `inspect` on the mounted namespace and flatten the outcome for the panel.
 * @param face - the mounted namespace, or null while it is absent.
 * @returns a renderable report or failure. Never throws.
 */
export async function callInspect(face: StarterFace | null, target?: string): Promise<ContractOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the starter Remote is not mounted' }
  try {
    const result = await face.inspect(target === undefined || target.length === 0 ? {} : { package: target })
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    return { ok: true, report: REPORT_CODEC.create().parse(result.value) }
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
}

/**
 * Call `scaffold` on the mounted namespace and flatten the outcome for the panel.
 *
 * A refused request is still a successful call: the Host answers with
 * `{ ok: false, directory, output }` rather than a Remote failure, so the panel can show
 * the generator's own diagnostic. Only a missing namespace, a malformed envelope or a
 * transport failure becomes `{ ok: false }`.
 *
 * @param face - the mounted namespace, or null while it is absent.
 * @param request - package name, target directory and the two optional fields.
 * @returns a renderable generator result or failure. Never throws.
 */
export async function callScaffold(face: StarterFace | null, request: ScaffoldRequest): Promise<ScaffoldOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the starter Remote is not mounted' }
  try {
    const result = await face.scaffold(SCAFFOLD_REQUEST_CODEC.create().parse(request))
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    return { ok: true, result: SCAFFOLD_RESULT_CODEC.create().parse(result.value) }
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
}

/**
 * List the plugins installed beside this one.
 * @param face - the mounted namespace, or null while it is absent.
 * @returns the installed list, or null when there is no answer yet. A missing answer is
 *   *not* the same as "this package has no generator": the panel keeps its generator step
 *   visible and retries, because hiding it on a first-render race is permanent.
 */
export async function callInstalled(face: StarterFace | null): Promise<InstalledList | null> {
  if (face === null) return null
  try {
    const result = await face.listInstalled()
    if (!result.ok) return null
    return INSTALLED_CODEC.create().parse(result.value)
  } catch {
    return null
  }
}

/**
 * Open the `watch` stream and validate every item.
 * @param face - the mounted namespace, or null while it is absent.
 * @param request - tick count override; the Host clamps it.
 * @param signal - caller-owned cancellation, forwarded as the reserved final argument.
 * @returns the decoded ticks.
 * @throws StarterCallError when the namespace is missing or an item is malformed.
 */
export async function* callWatch(
  face: StarterFace | null,
  request: WatchRequest,
  signal: AbortSignal,
): AsyncIterable<WatchTick> {
  if (face === null) throw new StarterCallError('no-remote', 'the starter Remote is not mounted')
  const tick = WATCH_TICK_CODEC.create()
  for await (const item of face.watch(request, signal)) {
    yield tick.parse(item)
  }
}

/**
 * Open the `install` stream and validate every event.
 *
 * The Host answers a refused install with a terminal `done` event rather than a Remote
 * failure, so the panel can localize its `code`. Only a missing namespace, a malformed
 * request/item or a transport failure reaches the caller as an exception; a codec
 * rejection is reported as `bad-response`, never as an uncoded `TypeError`.
 *
 * @param face - the mounted namespace, or null while it is absent.
 * @param request - the generated plugin directory to install.
 * @param signal - caller-owned cancellation, forwarded as the reserved final argument.
 * @returns the decoded stage transitions and the terminal done event.
 * @throws StarterCallError when the namespace is missing (`no-remote`), or the request
 *   or an item is malformed (`bad-response`).
 */
export async function* callInstall(
  face: StarterFace | null,
  request: InstallRequest,
  signal: AbortSignal,
): AsyncIterable<InstallEvent> {
  if (face === null) throw new StarterCallError('no-remote', 'the starter Remote is not mounted')
  const validated = parseInstallValue(() => INSTALL_REQUEST_CODEC.create().parse(request), 'install.request is malformed')
  const event = INSTALL_EVENT_CODEC.create()
  for await (const item of face.install(validated, signal)) {
    yield parseInstallValue(() => event.parse(item), 'install item is malformed')
  }
}

/**
 * Run one install codec parse, turning a rejection into the stable `bad-response` code
 * the panel localizes. Only codec failures are wrapped: errors thrown by the stream
 * itself (cancellation, transport) pass through untouched so the panel can still tell
 * an abort from a malformed payload.
 * @param parse - codec parse thunk.
 * @param what - what was being parsed, for the diagnostic.
 * @returns the parsed value.
 * @throws StarterCallError with code `bad-response` when the codec rejects the value.
 */
function parseInstallValue<Value>(parse: () => Value, what: string): Value {
  try {
    return parse()
  } catch (error) {
    throw new StarterCallError('bad-response', `${what}: ${String((error as Error)?.message ?? error)}`)
  }
}
