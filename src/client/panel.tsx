/**
 * The panel: a Host snapshot plus a cancellable probe stream.
 *
 * Kept free of platform services so the DOM test can render it with stub `describe`
 * and `watch` props: everything platform-shaped lives in `index.tsx`, which injects
 * those two callbacks through the slot's `inject` face.
 *
 * Three things this component teaches by example, all pinned by `test/dom`:
 * - a missing Remote is a transient state, not an error: `describe` is retried on a
 *   short backoff before `no-remote` is shown;
 * - the probe phase lives in a live region, so "done"/"cancelled" are announced while
 *   the running chatter is held back by `aria-busy`;
 * - a failure is reported next to the call that failed, once.
 */
import { useCallback, useEffect, useId, useRef, useState, type JSX } from 'react'
import styles from './panel.module.css'
import type { DescribeOutcome } from './remote'
import type { Diagnostics, WatchRequest, WatchTick } from '../shared'

/** Resolve a CSS-module class name, falling back to the literal key. */
const C = (key: string): string => styles[key] ?? key

/**
 * Backoffs used while the Remote namespace is still mounting. A tab restored by
 * `keepMounted` or by a session can render before the Host-for-Client contribution is
 * mounted, and that gap is not a failure the user can act on.
 */
const DEFAULT_RETRY_DELAYS_MS: readonly number[] = [250, 750]

/**
 * Failure codes this panel can explain itself. Anything else — a Host business
 * refusal — carries its own diagnostic text, which is shown as-is.
 */
const FAILURE_KEYS: Record<string, string> = {
  'no-remote': 'panel.error.noRemote',
  'bad-response': 'panel.error.badResponse',
  'local-error': 'panel.error.local',
}

/** Where the probe currently stands. */
type Phase = 'idle' | 'running' | 'done' | 'cancelled' | 'failed'

/** One failed call, as the panel renders it. */
interface Failure {
  readonly code: string
  readonly error: string
}

/** Props handed to the panel by the slot wrapper. */
export interface PanelProps {
  /** Localized strings for this plugin's namespace (the slot's `locale` seat). */
  readonly t: (key: string) => string
  /** Snapshot call, injected by `index.tsx`; never throws. */
  readonly describe: () => Promise<DescribeOutcome>
  /** Stream call, injected by `index.tsx`; throws a coded error when it cannot open. */
  readonly watch: (request: WatchRequest, signal: AbortSignal) => AsyncIterable<WatchTick>
  /**
   * Backoff schedule (milliseconds) for the transient `no-remote` state. Empty means
   * "do not retry"; tests pass `[]` to keep the failure path deterministic.
   */
  readonly retryDelaysMs?: readonly number[]
}

/** Wait for `ms`; used between Remote-availability retries. */
const wait = (ms: number): Promise<void> => new Promise((resolve) => { setTimeout(resolve, ms) })

/**
 * Render the starter panel.
 * @param props - localization, the two injected Host calls and the retry policy.
 */
export function Panel({ t, describe, watch, retryDelaysMs = DEFAULT_RETRY_DELAYS_MS }: PanelProps): JSX.Element {
  // Generated, not fixed: `keepMounted` tabs can appear in two panes at once, and a
  // duplicated id would break `aria-labelledby` and the field associations in both.
  const headingId = useId()
  const [snapshot, setSnapshot] = useState<DescribeOutcome | null>(null)
  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [ticks, setTicks] = useState<readonly WatchTick[]>([])
  const [snapshotFailure, setSnapshotFailure] = useState<Failure | null>(null)
  const [streamFailure, setStreamFailure] = useState<Failure | null>(null)
  const stream = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  // The slot host calls `inject()` per render, so the injected callbacks may be new
  // identities every time. Read them through a ref: the effects below must run once,
  // not once per injected identity.
  const call = useRef({ describe, watch })
  call.current = { describe, watch }
  // Same reasoning for the retry policy: a literal array prop must not restart the
  // mount effect and re-issue `describe` on every render.
  const backoff = useRef(retryDelaysMs)
  backoff.current = retryDelaysMs

  const refresh = useCallback(() => {
    setLoading(true)
    void (async () => {
      const delays = backoff.current
      for (let attempt = 0; ; attempt += 1) {
        const outcome = await call.current.describe()
        if (!mounted.current) return
        // `no-remote` right after mount means "the namespace is still mounting", not
        // "you did something wrong": retry before showing an error.
        if (!outcome.ok && outcome.code === 'no-remote' && attempt < delays.length) {
          await wait(delays[attempt])
          if (!mounted.current) return
          continue
        }
        setSnapshot(outcome)
        setSnapshotFailure(outcome.ok ? null : { code: outcome.code, error: outcome.error })
        // A previous stream failure must not leave a stale "failed" line behind.
        if (outcome.ok) setPhase((current) => (current === 'failed' ? 'idle' : current))
        setLoading(false)
        return
      }
    })()
  }, [])

  const start = useCallback(() => {
    stream.current?.abort()
    const controller = new AbortController()
    stream.current = controller
    setTicks([])
    setStreamFailure(null)
    setPhase('running')
    void (async () => {
      try {
        for await (const tick of call.current.watch({}, controller.signal)) {
          if (!mounted.current) return
          setTicks((previous) => [...previous, tick])
        }
        if (!mounted.current) return
        setPhase(controller.signal.aborted ? 'cancelled' : 'done')
      } catch (error) {
        if (!mounted.current) return
        if (controller.signal.aborted) {
          setPhase('cancelled')
          return
        }
        setPhase('failed')
        setStreamFailure({ code: (error as { code?: string }).code ?? 'local-error', error: String((error as Error)?.message ?? error) })
      }
    })()
  }, [])

  const stop = useCallback(() => { stream.current?.abort() }, [])

  useEffect(() => {
    mounted.current = true
    refresh()
    return () => {
      mounted.current = false
      stream.current?.abort()
    }
  }, [refresh])

  const rows: readonly (readonly [string, string])[] = snapshot !== null && snapshot.ok
    ? diagnosticsRows(t, snapshot.diagnostics)
    : []

  return (
    <section className={C('panel')} aria-labelledby={headingId}>
      <header className={C('header')}>
        <h2 id={headingId} className={C('heading')}>{t('panel.heading')}</h2>
        <p className={C('subtitle')}>{t('panel.subtitle')}</p>
      </header>

      <section className={C('block')} aria-label={t('panel.section.host')}>
        <div className={C('blockHeader')}>
          <h3 className={C('blockTitle')}>{t('panel.section.host')}</h3>
          <button type="button" className={C('button')} onClick={refresh} disabled={loading}>
            {loading ? t('panel.loading') : t('panel.refresh')}
          </button>
        </div>
        {/* The answer belongs to this block: a failed snapshot must not report itself
            at the bottom of the panel, away from the rows it could not fill. */}
        {snapshotFailure === null
          ? null
          : <p className={C('error')} role="alert">{t('panel.error')} {failureText(t, snapshotFailure)}</p>}
        {snapshot === null && loading ? <p className={C('meta')}>{t('panel.loading')}</p> : null}
        <dl className={C('fields')}>
          {rows.map(([label, value]) => (
            <div key={label} className={C('field')}>
              <dt className={C('key')}>{label}</dt>
              <dd className={C('value')}>{value}</dd>
            </div>
          ))}
        </dl>
        {snapshot !== null && snapshot.ok
          ? <p className={C('meta')}>{t('panel.atLabel')} {snapshot.diagnostics.at.slice(11, 19)}</p>
          : null}
      </section>

      <section className={C('block')} aria-label={t('panel.section.stream')}>
        <div className={C('blockHeader')}>
          <h3 className={C('blockTitle')}>{t('panel.section.stream')}</h3>
          {/* Independent of the snapshot call: a slow `describe` must not block the probe. */}
          <button
            type="button"
            className={C('button')}
            onClick={phase === 'running' ? stop : start}
          >
            {phase === 'running' ? t('panel.watch.stop') : t('panel.watch.start')}
          </button>
        </div>
        {/* The live region carries the phase, so a screen reader hears "done" and
            "cancelled" — the point of the cancellation demo. `aria-busy` keeps the
            running period quiet instead of narrating every tick. */}
        <p className={C('phase')} role="status" aria-live="polite" aria-busy={phase === 'running'}>
          {phase === 'failed' ? '' : phaseText(t, phase)}
        </p>
        <ol className={C('ticks')}>
          {ticks.map((tick) => (
            <li key={tick.index} className={C('tick')}>
              <span className={C('tickIndex')}>#{tick.index}</span>
              <span className={C('tickTime')}>{tick.at.slice(11, 19)}</span>
            </li>
          ))}
        </ol>
        {ticks.length === 0 ? null : <p className={C('meta')}>{t('panel.watch.ticks')} {ticks.length}</p>}
        {/* One error, one prefix: the failed phase line is blank above, so the reason
            is stated once, next to the stream it belongs to. */}
        {streamFailure === null
          ? null
          : <p className={C('error')} role="alert">{t('panel.error')} {failureText(t, streamFailure)}</p>}
      </section>
    </section>
  )
}

/**
 * Label/value rows for one snapshot.
 * @param t - namespace-bound translate.
 * @param diagnostics - the Host snapshot.
 * @returns rows in display order.
 */
function diagnosticsRows(t: (key: string) => string, diagnostics: Diagnostics): readonly (readonly [string, string])[] {
  return [
    [t('panel.field.node'), diagnostics.node],
    [t('panel.field.platform'), `${diagnostics.platform} ${diagnostics.arch}`],
    [t('panel.field.pid'), String(diagnostics.pid)],
    [t('panel.field.uptime'), uptime(diagnostics.uptimeSeconds)],
    [t('panel.field.workspace'), diagnostics.workspace ?? '—'],
  ]
}

/**
 * Compact duration for the uptime row.
 * @param seconds - whole seconds since the Host started.
 * @returns e.g. `42s`, `3m 07s`, `2h 11m`.
 */
function uptime(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds))
  const hours = Math.floor(total / 3600)
  const minutes = Math.floor((total % 3600) / 60)
  const rest = total % 60
  if (hours > 0) return `${hours}h ${String(minutes).padStart(2, '0')}m`
  if (minutes > 0) return `${minutes}m ${String(rest).padStart(2, '0')}s`
  return `${rest}s`
}

/**
 * Localized line for the probe phase.
 * @param t - namespace-bound translate.
 * @param phase - current phase.
 * @returns the paragraph text.
 */
function phaseText(t: (key: string) => string, phase: Phase): string {
  switch (phase) {
    case 'running': return t('panel.watch.running')
    case 'done': return t('panel.watch.done')
    case 'cancelled': return t('panel.watch.cancelled')
    // `failed` renders no phase line: the error paragraph states it once.
    case 'failed': return ''
    default: return t('panel.watch.idle')
  }
}

/**
 * Localized text for one failure, falling back to the carried diagnostic.
 * @param t - namespace-bound translate.
 * @param failure - the failed call.
 * @returns the line shown after the "call failed" prefix.
 */
function failureText(t: (key: string) => string, failure: Failure): string {
  const key = FAILURE_KEYS[failure.code]
  return key === undefined ? failure.error : t(key)
}
