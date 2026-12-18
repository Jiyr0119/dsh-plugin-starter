/**
 * Regression guard for the CSS-module injection snippet in `tsdown.config.ts`.
 *
 * The bundle injects a `<style data-plugin-css="<package>/<file>.css">` tag. A hot
 * update re-runs that snippet in a document where the previous bundle's tag is still
 * present; if the snippet skips whenever `querySelector(...) === null` is false, the
 * old CSS stays in the page until a full reload.
 *
 * These cases run the real `dsh-css-modules-inline` load() output against jsdom: an
 * existing stale tag must be reused and its textContent replaced in place (only when
 * the CSS differs), a missing tag must still be created once, and the generated class
 * names stay `<hash>_<local>`.
 */
import { resolve } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import tsdownConfig from '../../tsdown.config'
import { PACKAGE_NAME } from '../../src/shared'

const root = process.cwd()

/** The plugin object the client config registers under this name. */
type CssPlugin = {
  name: string
  load(this: { addWatchFile(file: string): void }, virtualId: string): Promise<string | null> | string | null
}

const configs = (Array.isArray(tsdownConfig) ? tsdownConfig : [tsdownConfig]) as { plugins?: unknown[] }[]
const cssPlugin = (configs[1]?.plugins ?? []).find((plugin): plugin is CssPlugin =>
  typeof plugin === 'object' && plugin !== null && (plugin as { name?: unknown }).name === 'dsh-css-modules-inline')

/** Every `load()` result in these cases comes from the real build plugin. */
async function injectionCode(): Promise<string> {
  if (cssPlugin === undefined) throw new Error('tsdown client config has no dsh-css-modules-inline plugin')
  const cssFile = resolve(root, 'src/client/panel.module.css')
  const virtualId = `\0dsh-css:${cssFile}.mjs`
  const code = await cssPlugin.load.call({ addWatchFile() {} }, virtualId)
  if (typeof code !== 'string') throw new Error('dsh-css-modules-inline load() returned no code')
  return code
}

/** Read the generated CSS text and tag id without executing anything. */
function readParts(code: string): { css: string, tagId: string } {
  const css = JSON.parse(/^const css = (".*");$/mu.exec(code)?.[1] ?? 'null') as string
  const tagId = JSON.parse(/^const tagId = (".*");$/mu.exec(code)?.[1] ?? 'null') as string
  return { css, tagId }
}

/** Run the generated module body verbatim, with the real jsdom document in scope. */
function runInjection(code: string): { css: string, tagId: string, classMap: Record<string, string> } {
  const parts = readParts(code)
  // `export default` becomes the return value; the rest runs exactly as the bundle's
  // closure runs it.
  const runnable = code.replace(/export default\s+/u, 'return ')
  const run = new Function('document', runnable) as (document: Document) => Record<string, string>
  return { ...parts, classMap: run(document) }
}

/** A `<style>` tag matching the selector a previous bundle injected. */
function staleTag(tagId: string, text: string): HTMLStyleElement {
  const tag = document.createElement('style')
  tag.dataset.plugin = PACKAGE_NAME
  tag.dataset.pluginCss = tagId
  tag.textContent = text
  document.head.appendChild(tag)
  return tag
}

const styleTags = (): HTMLStyleElement[] => [...document.head.querySelectorAll<HTMLStyleElement>('style[data-plugin-css]')]

/** Count assignments to `textContent` on one element without changing its behaviour. */
function spyTextWrites(element: HTMLElement): () => number {
  const descriptor = Object.getOwnPropertyDescriptor(Node.prototype, 'textContent')
  if (descriptor?.get === undefined || descriptor.set === undefined) throw new Error('textContent is not configurable')
  let writes = 0
  Object.defineProperty(element, 'textContent', {
    configurable: true,
    get() { return descriptor.get?.call(this) as string | null },
    set(value: string | null) { writes += 1; descriptor.set?.call(this, value) },
  })
  return () => writes
}

afterEach(() => {
  document.head.replaceChildren()
})

describe('CSS module hot-update injection', () => {
  it('replaces an existing stale tag in place and keeps the tag unique', async () => {
    const code = await injectionCode()
    const { css, tagId } = readParts(code)
    const old = staleTag(tagId, '.old-rule{color:red}')

    runInjection(code)

    expect(styleTags()).toHaveLength(1)
    expect(styleTags()[0]).toBe(old)
    expect(old.dataset.plugin).toBe(PACKAGE_NAME)
    expect(old.dataset.pluginCss).toBe(tagId)
    expect(old.textContent).toBe(css)
    expect(old.textContent).not.toContain('.old-rule')
  })

  it('writes textContent only when the CSS differs from what is already there', async () => {
    const code = await injectionCode()
    const { css, tagId } = readParts(code)
    // Same CSS as the bundle: the tag is already current and must not be rewritten.
    const current = staleTag(tagId, css)
    const writesCurrent = spyTextWrites(current)
    runInjection(code)
    expect(writesCurrent()).toBe(0)
    expect(current.textContent).toBe(css)

    // Stale CSS: the update is written once, in place.
    document.head.replaceChildren()
    const old = staleTag(tagId, '.old-rule{color:red}')
    const writesStale = spyTextWrites(old)
    runInjection(code)
    expect(writesStale()).toBe(1)
    expect(old.textContent).toBe(css)
    expect(styleTags()).toHaveLength(1)
  })

  it('creates and appends the tag when the document has none yet', async () => {
    const code = await injectionCode()
    const { css, tagId, classMap } = runInjection(code)

    expect(styleTags()).toHaveLength(1)
    const tag = styleTags()[0] as HTMLStyleElement
    expect(tag.parentElement).toBe(document.head)
    expect(tag.dataset.plugin).toBe(PACKAGE_NAME)
    expect(tag.dataset.pluginCss).toBe(tagId)
    expect(tagId).toBe(`${PACKAGE_NAME}/panel.module.css`)
    expect(tag.textContent).toBe(css)
    expect(Object.keys(classMap).length).toBeGreaterThan(0)
  })

  it('keeps the `<hash>_<local>` class-name pattern', async () => {
    const { classMap } = runInjection(await injectionCode())
    expect(Object.keys(classMap)).toContain('panel')
    for (const [local, value] of Object.entries(classMap)) {
      // lightningcss emits `<hash>_<local>`; the local suffix must stay intact.
      expect(value.endsWith(`_${local}`), `${local} → ${value}`).toBe(true)
      const hash = value.slice(0, value.length - local.length - 1)
      expect(hash, `${local} lost its hash`).toMatch(/^[A-Za-z0-9_-]+$/u)
      expect(hash.length).toBeGreaterThan(0)
    }
  })

  it('never gates the textContent write behind `querySelector(...) === null`', async () => {
    const code = await injectionCode()
    const injection = /if \(typeof document !== 'undefined'[^\n]*\{([\s\S]*?)\n\}/u.exec(code)?.[1]
    expect(injection, 'generated code must contain the injection block').toBeDefined()
    // The old snippet's shape: the write only happened when no tag existed yet.
    expect(injection).not.toMatch(/querySelector\([^\n]*\)\s*===\s*null/u)
    expect(injection).not.toMatch(/querySelector\([^\n]*\)\s*===\s*null[\s\S]*?textContent\s*=/u)
    // It must still reuse-or-create and only write when the CSS differs.
    expect(injection).toMatch(/querySelector\(/u)
    expect(injection).toMatch(/textContent\s*!==\s*css/u)
    expect(injection).toMatch(/textContent\s*=\s*css/u)
    // The only null guard may wrap createElement/appendChild, never the CSS write.
    const createBlock = /\bif \([^\n]*=== null\) \{([\s\S]*?)\n  \}/u.exec(injection ?? '')?.[1]
    expect(createBlock ?? '').toMatch(/createElement\('style'\)/u)
    expect(createBlock ?? '').not.toMatch(/textContent/u)
  })
})
