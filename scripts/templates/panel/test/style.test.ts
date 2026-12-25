/**
 * Static guards for the panel stylesheet: colours come from the platform's alias
 * tokens (so light/dark themes are inherited), tight rows wrap and long unbroken text
 * breaks inside a narrow sidebar, and the input and button keep a visible keyboard
 * focus ring.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = join(import.meta.dirname, '..')
const css = readFileSync(join(root, 'src/client/panel.module.css'), 'utf8')

/** The declaration block of one selector's first occurrence. */
function blockOf(selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
  return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(css)?.[1] ?? ''
}

describe('panel styles', () => {
  it('uses only --dsw-alias-* tokens for colour', () => {
    // Literal colours ignore the platform theme; token values are the only ones that
    // follow light/dark. Icons are SVG currentColor and unaffected.
    expect(css).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/iu)
    expect(css).not.toMatch(/:\s*(?:white|black|red|green|blue)\b/iu)
  })

  it('lets tight rows wrap and long strings break on a narrow pane', () => {
    for (const selector of ['.header', '.actions', '.error']) {
      expect(blockOf(selector), `${selector} must wrap`).toContain('flex-wrap: wrap')
    }
    for (const selector of ['.heading', '.lead', '.statusText', '.error', '.errorDetail']) {
      expect(blockOf(selector), `${selector} needs overflow-wrap`).toContain('overflow-wrap: anywhere')
    }
    expect(css).toMatch(/@media \(max-width: 390px\)/u)
  })

  it('gives the input and the button a visible keyboard focus ring', () => {
    expect(blockOf('.input:focus-visible')).toContain('outline:')
    expect(blockOf('.button:focus-visible')).toContain('outline:')
  })

  it('keeps the live status region rendered and in the accessibility tree', () => {
    // A `role="status"` region hidden while empty may not announce the first reply; the
    // box stays rendered from the first paint, with its min-height reserving the space.
    expect(blockOf('.status')).not.toContain('display: none')
    expect(css).not.toMatch(/\.status[^{}]*:empty/u)
  })
})
