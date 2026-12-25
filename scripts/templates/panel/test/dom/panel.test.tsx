/**
 * The panel, rendered for real in jsdom: the form sends the typed name, the reply is
 * announced in the live status region with its Host timestamp, a click while a request
 * is in flight cannot double-submit, and every failure lands in the alert — localized
 * for the codes the panel knows, and as the Host's own message otherwise.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { DICTS } from '../../src/client/locales'
import { Panel } from '../../src/client/panel'
import type { GreetOutcome } from '../../src/client/remote'

/** English dictionary lookup, so the assertions read the real copy. */
const t = (key: string): string => DICTS.en[key] ?? key

const AT = '2026-01-01T00:00:00.000Z'

/** A successful greeting outcome. */
const ok = (message = 'Hello, Ada!', at = AT): GreetOutcome => ({ ok: true, result: { message, at } })

/** A failed greeting outcome. */
const failure = (code: string, error: string): GreetOutcome => ({ ok: false, code, error })

/** The form element that owns the labelled input. */
function formOf(): HTMLFormElement {
  const input = screen.getByLabelText(DICTS.en['panel.input.label'])
  const form = input.closest('form')
  if (form === null) throw new Error('the input must live inside the form')
  return form
}

describe('Panel', () => {
  it('renders the localized heading, lead, labelled input and submit button', () => {
    render(<Panel t={t} greet={vi.fn(async () => ok())} />)

    expect(screen.getByRole('heading', { level: 2 }).textContent).toBe(DICTS.en['panel.heading'])
    expect(screen.getByText(DICTS.en['panel.lead'])).not.toBeNull()
    expect(screen.getByLabelText(DICTS.en['panel.input.label'])).not.toBeNull()
    // A native submit button is what makes Enter in the input submit the form in a
    // browser; there is no custom key handler to drift from it.
    const button = screen.getByRole('button', { name: DICTS.en['panel.submit'] }) as HTMLButtonElement
    expect(button.type).toBe('submit')
    // The idle status region is already in the accessibility tree (the stylesheet keeps
    // it rendered; see `test/style.test.ts`), so the first reply has a live region to
    // announce into.
    expect(screen.getByRole('status').textContent).toBe('')
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('sends the typed name and announces the reply in the live region', async () => {
    const greet = vi.fn(async () => ok('Hello, Ada!'))
    render(<Panel t={t} greet={greet} />)

    fireEvent.change(screen.getByLabelText(DICTS.en['panel.input.label']), { target: { value: 'Ada' } })
    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))

    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Hello, Ada!')
    })
    expect(greet).toHaveBeenCalledWith('Ada')
    // The timestamp is real: the Host's ISO instant is carried on the `<time>` element.
    const time = screen.getByRole('status').querySelector('time')
    expect(time?.getAttribute('datetime')).toBe(AT)
    expect(screen.queryByRole('alert')).toBeNull()
  })

  it('submits the form, shows the loading state and blocks a second send', async () => {
    let resolve: ((outcome: GreetOutcome) => void) | undefined
    const greet = vi.fn(() => new Promise<GreetOutcome>((done) => { resolve = done }))
    render(<Panel t={t} greet={greet} />)

    const input = screen.getByLabelText(DICTS.en['panel.input.label'])
    fireEvent.change(input, { target: { value: '  Grace  ' } })
    // Enter in the input triggers implicit form submission in a browser (the button is
    // `type="submit"`); jsdom's fireEvent does not run implicit submission, so drive the
    // form's submit event directly. This pins the handler that path reaches.
    fireEvent.submit(formOf())

    await waitFor(() => {
      expect(screen.getByRole('button').textContent).toBe(DICTS.en['panel.submit.loading'])
    })
    expect(screen.getByRole('status').textContent).toContain(DICTS.en['panel.loading'])
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('true')
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(true)
    expect((input as HTMLInputElement).disabled).toBe(true)

    // A second submit while the first is in flight must not send another request.
    fireEvent.submit(formOf())
    expect(greet).toHaveBeenCalledTimes(1)

    resolve?.(ok('Hello, Grace!'))
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Hello, Grace!')
    })
    expect(screen.getByRole('status').getAttribute('aria-busy')).toBe('false')
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false)
    // The typed name is passed through as typed; the Host owns trimming.
    expect(greet).toHaveBeenCalledWith('  Grace  ')
  })

  it('shows a localized alert when the Remote is not mounted yet', async () => {
    const greet = vi.fn(async () => failure('no-remote', 'the {{NAMESPACE}} Remote is not mounted'))
    render(<Panel t={t} greet={greet} />)

    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(DICTS.en['panel.error.noRemote'])
    expect(alert.textContent).toContain('Remote is not mounted')
    expect(screen.getByRole('status').textContent).toBe('')
    expect((screen.getByRole('button') as HTMLButtonElement).disabled).toBe(false)
    expect(greet).toHaveBeenCalledWith('')
  })

  it('shows a localized alert when the Host reply cannot be parsed', async () => {
    render(<Panel t={t} greet={async () => failure('bad-response', 'greet.result.message must be a string')} />)

    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain(DICTS.en['panel.error.badResponse'])
    expect(alert.textContent).toContain('greet.result.message must be a string')
  })

  it('shows the Host message for a Host business refusal instead of a generic error', async () => {
    render(<Panel t={t} greet={async () => failure('{{NAMESPACE}}/bad-request', 'name is too long (61 > 60 characters)')} />)

    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))

    const alert = await screen.findByRole('alert')
    expect(alert.textContent).toContain('name is too long (61 > 60 characters)')
    expect(alert.textContent).not.toContain('panel.error')
  })

  it('clears the alert and announces the reply when a retry succeeds', async () => {
    const greet = vi.fn()
      .mockResolvedValueOnce(failure('no-remote', 'the {{NAMESPACE}} Remote is not mounted'))
      .mockResolvedValueOnce(ok('Hello, Ada!'))
    render(<Panel t={t} greet={greet} />)

    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))
    await screen.findByRole('alert')

    fireEvent.click(screen.getByRole('button', { name: DICTS.en['panel.submit'] }))
    await waitFor(() => {
      expect(screen.getByRole('status').textContent).toContain('Hello, Ada!')
    })
    expect(screen.queryByRole('alert')).toBeNull()
    expect(greet).toHaveBeenCalledTimes(2)
  })
})
