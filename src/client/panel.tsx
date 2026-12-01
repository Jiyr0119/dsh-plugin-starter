/**
 * The panel: a Host snapshot plus a cancellable probe stream.
 *
 * Kept free of platform services so the DOM test can render it with stub `describe`
 * and `watch` props: everything platform-shaped lives in `index.tsx`, which injects
 * those two callbacks through the slot's `inject` face.
 */
import { useCallback, useEffect, useId, useRef, useState, type JSX } from 'react'
import styles from './panel.module.css'
import type { DescribeOutcome } from './remote'
import type { Diagnostics, WatchRequest, WatchTick } from '../shared'

/** Resolve a CSS-module class name, falling back to the literal key. */
const C = (key: string): string => styles[key] ?? key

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

/** Props handed to the panel by the slot wrapper. */
export interface PanelProps {
  /** Localized strings for this plugin's namespace (the slot's `locale` seat). */
  readonly t: (key: string) => string
  /** Snapshot call, injected by `index.tsx`; never throws. */
  readonly describe: () => Promise<DescribeOutcome>
  /** Stream call, injected by `index.tsx`; throws a coded error when it cannot open. */
  readonly watch: (request: WatchRequest, signal: AbortSignal) => AsyncIterable<WatchTick>
}

/**
 * Render the starter panel.
 * @param props - localization plus the two injected Host calls.
 */
export function Panel({ t, describe, watch }: PanelProps): JSX.Element {
  // Generated, not fixed: `keepMounted` tabs can appear in two panes at once, and a
  // duplicated id would break `aria-labelledby` and the field associations in both.
  const headingId = useId()
  const [snapshot, setSnapshot] = useState<DescribeOutcome | null>(null)
  const [loading, setLoading] = useState(false)
  const [phase, setPhase] = useState<Phase>('idle')
  const [ticks, setTicks] = useState<readonly WatchTick[]>([])
  const [failure, setFailure] = useState<{ readonly code: string, readonly error: string } | null>(null)
  const stream = useRef<AbortController | null>(null)
  const mounted = useRef(true)
  // The slot host calls `inject()` per render, so the injected callbacks may be new
  // identities every time. Read them through a ref: the effects below must run once,
  // not once per injected identity.
  const call = useRef({ describe, watch })
  call.current = { describe, watch }

  const refresh = useCallback(() => {
    setLoading(true)
    void call.current.describe().then((outcome) => {
      if (!mounted.current) return
      setSnapshot(outcome)
      setFailure(outcome.ok ? null : { code: outcome.code, error: outcome.error })
      setLoading(false)
    })
  }, [])

  const start = useCallback(() => {
    stream.current?.abort()
    const controller = new AbortController()
    stream.current = controller
    setTicks([])
    setFailure(null)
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
        setFailure({ code: (error as { code?: string }).code ?? 'local-error', error: String((error as Error)?.message ?? error) })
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
        <p className={C('phase')}>{phaseText(t, phase)}</p>
        <ol className={C('ticks')}>
          {ticks.map((tick) => (
            <li key={tick.index} className={C('tick')}>
              <span className={C('tickIndex')}>#{tick.index}</span>
              <span className={C('tickTime')}>{tick.at.slice(11, 19)}</span>
            </li>
          ))}
        </ol>
        {ticks.length === 0 ? null : <p className={C('meta')}>{t('panel.watch.ticks')} {ticks.length}</p>}
      </section>

      {/* `aria-busy` holds the announcement until the call settles, so a screen
          reader hears the outcome instead of the stale line. */}
      <div role="status" aria-live="polite" aria-busy={loading || phase === 'running'} className={C('output')}>
        {failure === null
          ? null
          : <p className={C('error')}>{t('panel.error')} {failureText(t, failure)}</p>}
      </div>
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
    case 'failed': return t('panel.error')
    default: return t('panel.watch.idle')
  }
}

/**
 * Localized text for one failure, falling back to the carried diagnostic.
 * @param t - namespace-bound translate.
 * @param failure - the failed call.
 * @returns the line shown after the "call failed" prefix.
 */
function failureText(t: (key: string) => string, failure: { readonly code: string, readonly error: string }): string {
  const key = FAILURE_KEYS[failure.code]
  return key === undefined ? failure.error : t(key)
}
