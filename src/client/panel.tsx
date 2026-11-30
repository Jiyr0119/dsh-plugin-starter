/**
 * The panel. Kept free of platform services so the DOM test can render it with a stub
 * `greet`: everything platform-shaped lives in `index.tsx`.
 */
import { useCallback, useState, type FormEvent, type JSX } from 'react'
import styles from './panel.module.css'
import type { GreetOutcome } from './remote'

/** Resolve a CSS-module class name, falling back to the literal key. */
const C = (key: string): string => styles[key] ?? key

/** Props handed to the panel by the slot wrapper. */
export interface PanelProps {
  /** Localized strings for this plugin's namespace. */
  readonly t: (key: string) => string
  /** Host call; injected so tests never need the Remote. */
  readonly greet: (name: string) => Promise<GreetOutcome>
}

/**
 * Render the starter panel.
 * @param props - localization + Host call.
 */
export function Panel({ t, greet }: PanelProps): JSX.Element {
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const [outcome, setOutcome] = useState<GreetOutcome | null>(null)

  const submit = useCallback((event: FormEvent<HTMLFormElement>) => {
    event.preventDefault()
    if (busy) return
    setBusy(true)
    void greet(name).then(
      (result) => { setOutcome(result); setBusy(false) },
      () => { setOutcome({ ok: false, code: 'local-error', error: 'unexpected failure' }); setBusy(false) },
    )
  }, [busy, greet, name])

  return (
    <section className={C('panel')} aria-labelledby="dsh-starter-heading">
      <header className={C('header')}>
        <h2 id="dsh-starter-heading" className={C('heading')}>{t('panel.heading')}</h2>
        <p className={C('subtitle')}>{t('panel.subtitle')}</p>
      </header>
      <form className={C('form')} onSubmit={submit}>
        <label className={C('label')} htmlFor="dsh-starter-name">{t('panel.nameLabel')}</label>
        <div className={C('row')}>
          <input
            id="dsh-starter-name"
            className={C('input')}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder={t('panel.namePlaceholder')}
            maxLength={64}
            autoComplete="off"
          />
          <button type="submit" className={C('button')} disabled={busy}>
            {busy ? t('panel.loading') : t('panel.greet')}
          </button>
        </div>
      </form>
      <div role="status" aria-live="polite" className={C('output')}>
        {outcome === null
          ? <p className={C('hint')}>{t('panel.hint')}</p>
          : outcome.ok
            ? (
                <>
                  <p className={C('message')}>{outcome.message}</p>
                  {outcome.at === null ? null : <p className={C('meta')}>{t('panel.atLabel')} {outcome.at}</p>}
                </>
              )
            : <p className={C('error')}>{t('panel.error')} {outcome.error}</p>}
      </div>
    </section>
  )
}
