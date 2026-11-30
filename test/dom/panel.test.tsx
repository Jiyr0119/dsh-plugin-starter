import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Panel } from '../../src/client/panel'
import type { GreetOutcome } from '../../src/client/remote'

const t = (key: string): string => key

const ok = (message: string, at: string | null = '2026-01-01T00:00:00.000Z'): GreetOutcome =>
  ({ ok: true, message, at })

const button = (): HTMLButtonElement => screen.getByRole('button') as HTMLButtonElement

describe('Panel', () => {
  it('sends the typed name and renders the Host greeting', async () => {
    const greet = vi.fn(async (): Promise<GreetOutcome> => ok('Hello, Ada'))
    render(<Panel t={t} greet={greet} />)

    fireEvent.change(screen.getByLabelText('panel.nameLabel'), { target: { value: 'Ada' } })
    fireEvent.click(screen.getByRole('button', { name: 'panel.greet' }))

    expect(greet).toHaveBeenCalledWith('Ada')
    expect(await screen.findByText('Hello, Ada')).not.toBeNull()
    expect(screen.getByText(/2026-01-01T00:00:00\.000Z/u)).not.toBeNull()
  })

  it('hides the timestamp when the Host returns null', async () => {
    const greet = vi.fn(async (): Promise<GreetOutcome> => ok('Hello, world', null))
    render(<Panel t={t} greet={greet} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.greet' }))

    expect(await screen.findByText('Hello, world')).not.toBeNull()
    expect(screen.queryByText('panel.atLabel')).toBeNull()
  })

  it('renders a failure instead of throwing', async () => {
    const greet = vi.fn(async (): Promise<GreetOutcome> => ({ ok: false, code: 'no-remote', error: 'remote is not mounted' }))
    render(<Panel t={t} greet={greet} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.greet' }))

    expect(await screen.findByText(/remote is not mounted/u)).not.toBeNull()
  })

  it('disables the button while the call is in flight', async () => {
    let release: (value: GreetOutcome) => void = () => {}
    const greet = vi.fn((): Promise<GreetOutcome> => new Promise((resolve) => { release = resolve }))
    render(<Panel t={t} greet={greet} />)

    fireEvent.click(screen.getByRole('button', { name: 'panel.greet' }))
    await waitFor(() => expect(button().disabled).toBe(true))

    release(ok('Hello, world'))
    await waitFor(() => expect(button().disabled).toBe(false))
  })
})
