/**
 * Static guards for two traps that already broke a real plugin (`docs/checklist.md`):
 *
 * - **#22** a literal colour in a CSS module ignores the platform theme, so dark mode
 *   loses the text;
 * - **#24** `shared.ts` is imported by the browser bundle *and* by the Host half, so one
 *   `window` access there takes the Node-side tests down.
 *
 * They read files only: no app import, so breaking the tree fails on the assertion
 * instead of on module evaluation.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()

describe('style guard (#22)', () => {
  /** Every CSS file the client bundle can inline (none in the host-only shape). */
  const clientDir = join(root, 'src/client')
  const cssFiles = existsSync(clientDir)
    ? readdirSync(clientDir).filter((name) => name.endsWith('.css')).map((name) => join('src/client', name))
    : []

  it('has CSS modules to check at all', () => {
    // A host-only package has no browser half, so there is nothing to check here.
    if (!existsSync(clientDir)) return
    expect(cssFiles.length).toBeGreaterThan(0)
  })

  it('uses only --dsw-alias-* tokens for colour', () => {
    // Hex, rgb()/hsl() and named colours ignore the platform theme; token values are the
    // only ones that follow light/dark. Icons are SVG fill="currentColor" and unaffected.
    for (const file of cssFiles) {
      const body = readFileSync(join(root, file), 'utf8')
      expect(body, `${file} hardcodes a colour`).not.toMatch(/#[0-9a-f]{3,8}\b|\b(?:rgba?|hsla?)\(/iu)
      expect(body, `${file} names a colour`).not.toMatch(/:\s*(?:white|black|red|green|blue)\b/iu)
    }
  })
})

describe('shared module guard (#24)', () => {
  it('keeps src/shared.ts free of browser globals', () => {
    const body = readFileSync(resolve(root, 'src/shared.ts'), 'utf8')
    // The Host half imports this module too; one `window` reference takes its tests down.
    expect(body).not.toMatch(/\b(?:window|document|navigator|localStorage)\b/u)
  })
})

describe('narrow-pane guard', () => {
  const panelCss = join(root, 'src/client/panel.module.css')

  /** The declaration block of one class selector. */
  function blockOf(css: string, selector: string): string {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/gu, '\\$&')
    return new RegExp(`${escaped}\\s*\\{([^}]*)\\}`, 'u').exec(css)?.[1] ?? ''
  }

  it('lets tight rows wrap and long strings break inside a narrow right sidebar', () => {
    // A host-only shape has no browser half, so there is no panel CSS to check.
    if (!existsSync(panelCss)) return
    const css = readFileSync(panelCss, 'utf8')

    // The sidebar can be dragged to ~390px; the step header, card footer and the
    // target/finding rows must wrap rather than push the pane wider.
    for (const selector of ['.stepHead', '.cardFoot', '.contractFoot', '.targetRow']) {
      expect(blockOf(css, selector), `${selector} must wrap`).toContain('flex-wrap: wrap')
    }
    // Paths, commands and generator output are unbroken strings: they need a break point.
    for (const selector of ['.code', '.pathValue', '.findingDetail', '.scaffoldOutput']) {
      expect(blockOf(css, selector), `${selector} needs overflow-wrap`).toContain('overflow-wrap: anywhere')
    }
    // The narrow layout itself is declared, not left to chance.
    expect(css).toMatch(/@media \(max-width: 390px\)/u)
  })

  it('gives the checkbox a visible keyboard focus ring', () => {
    if (!existsSync(panelCss)) return
    const css = readFileSync(panelCss, 'utf8')
    // Native checkboxes follow the browser default, which is invisible against the
    // platform surface; every other control in the panel already has a ring.
    expect(css).toMatch(/\.checkbox:focus-visible\s*\{[^}]*outline:/u)
  })
})
