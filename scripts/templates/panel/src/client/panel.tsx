/**
 * The panel: a small form that asks the Host for a greeting.
 *
 * Kept free of platform services so `test/dom/panel.test.tsx` can render it with stub
 * `t` and `greet` props: everything platform-shaped lives in `index.tsx`. Three
 * behaviours are pinned by that test:
 * - the form submits on click and on Enter, cannot double-submit while a request is in
 *   flight, and the button reports the loading state;
 * - the reply is announced in a live region (`role="status"`), with the Host timestamp;
 * - a failure renders next to the form as an alert, localized for the codes this panel
 *   knows (`no-remote`, `bad-response`) and as the Host's own message otherwise.
 */
import { useId, useRef, useState, type FormEvent, type JSX } from 'react'
import styles from './panel.module.css'
import { NAME_MAX } from '../shared'
import type { GreetOutcome } from './remote'

/** Resolve a CSS-module class name, falling back to the literal key. */
const C = (key: string): string => styles[key] ?? key

/** Failure codes the panel explains in the reader's language; other codes carry a Host message. */
const FAILURE_KEYS: Readonly<Record<string, string>> = {
  'no-remote': 'panel.error.noRemote',
  'bad-response': 'panel.error.badResponse',
}

/** Props handed to the panel by the slot wrapper. */
export interface PanelProps {
  /** Localized strings for this plugin's namespace (the slot's `locale` seat). */
  readonly t: (key: string) => string
  /** Host call, injected by `index.tsx`; never throws. */
  readonly greet: (name: string) => Promise<GreetOutcome>
}

/** What the last request ended as. */
type Phase = 'idle' | 'loading' | 'done' | 'failed'

/** One failed greeting, as the panel renders it. */
interface Failure {
  readonly code: string
  readonly text: string
}

/**
 * Render the greeting form.
 * @param props - localized `t` plus the injected Host call.
 * @returns the panel body.
 */
export function Panel({ t, greet }: PanelProps): JSX.Element {
  const inputId = useId()
  const [name, setName] = useState('')
  const [phase, setPhase] = useState<Phase>('idle')
  const [reply, setReply] = useState<{ readonly message: string, readonly at: string } | null>(null)
  const [failure, setFailure] = useState<Failure | null>(null)
  // A ref, not state: the guard must hold across the awaits even when React batches two
  // clicks into one render.
  const inFlight = useRef(false)

  const submit = async (event: FormEvent<HTMLFormElement>): Promise<void> => {
    event.preventDefault()
    if (inFlight.current) return
    inFlight.current = true
    setPhase('loading')
    setFailure(null)
    const outcome = await greet(name)
    inFlight.current = false
    if (outcome.ok) {
      setReply(outcome.result)
      setPhase('done')
      return
    }
    setReply(null)
    setFailure({ code: outcome.code, text: outcome.error })
    setPhase('failed')
  }

  const loading = phase === 'loading'
  const failureKey = failure === null ? undefined : FAILURE_KEYS[failure.code]
  const failureText = failure === null ? '' : failureKey !== undefined ? t(failureKey) : failure.text
  const statusText = loading ? t('panel.loading') : reply !== null ? reply.message : ''
  const replyTime = reply === null ? '' : new Date(reply.at).toLocaleTimeString()

  return (
    <section className={C('panel')} aria-labelledby={`${inputId}-heading`}>
      <header className={C('header')}>
        <h2 id={`${inputId}-heading`} className={C('heading')}>{t('panel.heading')}</h2>
        <p className={C('lead')}>{t('panel.lead')}</p>
      </header>
      <form className={C('form')} onSubmit={(event) => { void submit(event) }}>
        <label className={C('label')} htmlFor={inputId}>{t('panel.input.label')}</label>
        <input
          id={inputId}
          className={C('input')}
          type="text"
          name="name"
          value={name}
          onChange={(event) => { setName(event.target.value) }}
          placeholder={t('panel.input.placeholder')}
          maxLength={NAME_MAX}
          autoComplete="off"
          disabled={loading}
        />
        <div className={C('actions')}>
          <button className={C('button')} type="submit" disabled={loading}>
            {loading ? t('panel.submit.loading') : t('panel.submit')}
          </button>
        </div>
      </form>
      <div
        className={C('status')}
        role="status"
        aria-live="polite"
        aria-busy={loading}
        aria-label={t('panel.result.label')}
      >
        {statusText.length > 0 && <span className={C('statusText')}>{statusText}</span>}
        {reply !== null && !loading && <time className={C('time')} dateTime={reply.at}>{replyTime}</time>}
      </div>
      {failure !== null && (
        <p className={C('error')} role="alert">
          <span>{failureText}</span>
          {failureKey !== undefined && failure.text.length > 0 && (
            <span className={C('errorDetail')}>{failure.text}</span>
          )}
        </p>
      )}
    </section>
  )
}
