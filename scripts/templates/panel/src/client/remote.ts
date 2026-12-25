/**
 * Client-side access to the `{{NAMESPACE}}` Remote namespace.
 *
 * Third-party namespaces are not statically known to the client bundle, so the plugin
 * mounts its own Host-for-Client contribution: `ctx.remote.$mount(contribution)`. Once
 * mounted, the namespace appears as `ctx.remote.{{NAMESPACE}}`. The package can then
 * inject the fully-qualified service name `remote.{{NAMESPACE}}`, which is how the panel
 * waits for the namespace instead of racing the mount.
 *
 * The descriptor is handwritten because the official Typert tooling only emits
 * descriptors for the DSH monorepo layout. `$mount` requires the wire shape: every codec
 * is `mode: 'strict'` and carries a `create()` factory.
 */
import { NAME_MAX, PACKAGE_NAME, REMOTE_NAMESPACE } from '../shared'
import type { GreetRequest, GreetResult } from '../shared'

/** One Remote failure as it crosses the wire (a `RemoteError` instance on success paths). */
export interface RemoteFailureLike {
  readonly code?: string
  readonly message?: string
}

/** Wire envelope of one unary Remote call. */
export type RemoteResultLike<T> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error?: RemoteFailureLike }

/** A strict codec: shape must match the wire payload. */
export interface StrictCodec<Value = unknown> {
  readonly mode: 'strict'
  readonly typeSymbol: string
  readonly create: () => { parse(value: unknown): Value }
  readonly description?: string
}

/** One invocation parameter. */
export interface GreetParameter {
  readonly name: string
  readonly wire: string
  readonly source: 'json'
  readonly codec: StrictCodec
  readonly description?: string
}

/** One direct Remote method descriptor. */
export interface GreetDescriptor {
  readonly id: string
  readonly service: string
  readonly namespace: string
  readonly method: string
  readonly invocation: { readonly kind: 'direct' }
  readonly parameters: readonly GreetParameter[]
  readonly cancellation?: { readonly parameter: 'signal' }
  readonly result: StrictCodec
  readonly description?: string
}

/** Host-for-Client contribution consumed by `ctx.remote.$mount()`. */
export interface GreetContribution {
  readonly package: string
  readonly descriptors: readonly GreetDescriptor[]
}

/** The mounted namespace face: one unary `greet` method. */
export interface GreetFace {
  greet(request: GreetRequest, signal?: AbortSignal): Promise<RemoteResultLike<unknown>>
}

/** Structural subset of `ctx.remote` used by this plugin. */
export interface RemoteLike {
  $mount(contribution: GreetContribution): Promise<() => Promise<void>>
  readonly {{NAMESPACE}}?: GreetFace
}

/** Result of one greeting call, flattened for rendering. */
export type GreetOutcome =
  | { readonly ok: true; readonly result: GreetResult }
  | { readonly ok: false; readonly code: string; readonly error: string }

/**
 * Build a strict codec whose `parse` is the documented client-side check.
 * @param typeSymbol - wire type name, `<package>#<namespace>/<method>:<part>`.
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

const GREET_REQUEST_CODEC = strictCodec<GreetRequest>(
  `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/greet:request`,
  (value) => {
    if (value === undefined || value === null) return {}
    const raw = asRecord(value, 'greet.request')
    if (raw.name === undefined) return {}
    const name = asString(raw.name, 'greet.request.name')
    if (name.length > NAME_MAX) throw new TypeError(`greet.request.name must be at most ${NAME_MAX} characters`)
    return { name }
  },
  'who the greeting addresses; omitted or blank greets the generic "there".',
)

const GREET_RESULT_CODEC = strictCodec<GreetResult>(
  `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/greet:result`,
  (value) => {
    const raw = asRecord(value, 'greet.result')
    const at = asString(raw.at, 'greet.result.at')
    if (Number.isNaN(Date.parse(at))) throw new TypeError('greet.result.at must be an ISO timestamp')
    return { message: asString(raw.message, 'greet.result.message'), at }
  },
  'the greeting message and the Host timestamp.',
)

/** The contribution mounted once per client context. */
export const GREET_CONTRIBUTION: GreetContribution = {
  package: PACKAGE_NAME,
  descriptors: [
    {
      id: `${PACKAGE_NAME}#${REMOTE_NAMESPACE}/greet`,
      service: REMOTE_NAMESPACE,
      namespace: REMOTE_NAMESPACE,
      method: 'greet',
      invocation: { kind: 'direct' },
      parameters: [{ name: 'request', wire: 'request', source: 'json', codec: GREET_REQUEST_CODEC }],
      cancellation: { parameter: 'signal' },
      result: GREET_RESULT_CODEC,
      description: 'Greet one name with the Host-configured greeting.',
    },
  ],
}

/**
 * Call `greet` on the mounted namespace and flatten the outcome for the panel.
 *
 * A missing namespace is a transient state (`no-remote`): the panel shows a message and
 * lets the reader try again. A malformed request or response is `bad-response`; a Host
 * business refusal keeps its own `code` and message so the panel can show it as-is; a
 * transport throw becomes `bad-response` with the thrown message. Never throws.
 * @param face - the mounted namespace, or null while it is absent.
 * @param name - display name to greet; blank greets the generic "there".
 * @returns a renderable success or failure value.
 */
export async function callGreet(face: GreetFace | null, name: string): Promise<GreetOutcome> {
  if (face === null) return { ok: false, code: 'no-remote', error: 'the {{NAMESPACE}} Remote is not mounted' }
  let request: GreetRequest
  try {
    request = GREET_REQUEST_CODEC.create().parse({ name })
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
  try {
    const result = await face.greet(request)
    if (!result.ok) {
      return {
        ok: false,
        code: result.error?.code ?? 'remote-failed',
        error: result.error?.message ?? 'the Host refused the call',
      }
    }
    return { ok: true, result: GREET_RESULT_CODEC.create().parse(result.value) }
  } catch (error) {
    return { ok: false, code: 'bad-response', error: String((error as Error)?.message ?? error) }
  }
}
