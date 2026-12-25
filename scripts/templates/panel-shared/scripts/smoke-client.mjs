#!/usr/bin/env node
/**
 * Post-build smoke check for the browser bundle.
 *
 * It answers the questions a `build` alone cannot:
 * 1. does `lib/client.js` register itself under the exact package name?
 * 2. does the factory execute and export `apply` / `inject`?
 * 3. does `apply()` survive a minimal but realistic client context without throwing?
 * 4. does the tab body arrive as a keyed, localized slot entry carrying its Host call,
 *    and does that call reach the mounted `{{NAMESPACE}}` Remote namespace?
 * 5. does a warm hot-update (a second bundle run with the old style tag in the page)
 *    replace the stylesheet in place instead of leaving the stale CSS behind?
 *
 * It is not a replacement for a real browser run; it catches the wiring mistakes that
 * would otherwise show up as "the tab never appears" or "the CSS only changes after a
 * full reload".
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { JSDOM } from 'jsdom'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

const calls = { tabs: 0, slots: 0, mounts: 0 }
/** Every `slots.register(options, component)` call, so the wiring can be checked. */
const registered = []
/** The Host-for-Client contribution `ctx.remote.$mount()` received. */
let mounted = null
/** The right-sidebar tab type `sidebarRightTabs.register()` received. */
let tabType = null
let bundle = null

// The real document lets the bundle's CSS-module snippet run for real, the way it does
// in the browser. The loader is attached to the jsdom window `lib/client.js` expects.
const dom = new JSDOM('<!doctype html><html><head></head><body></body></html>', { url: 'http://localhost/' })
globalThis.window = dom.window
globalThis.document = dom.window.document
dom.window.__ModuleLoader__ = {
  load(module) { bundle = module },
}

await import(pathToFileURL(resolve(root, 'lib/client.js')).href)

if (bundle === null) throw new Error('lib/client.js never called window.__ModuleLoader__.load()')
if (bundle.id !== manifest.name) {
  throw new Error(`bundle id "${bundle.id}" must equal the package name "${manifest.name}"`)
}

/** Execute the bundle factory; a second call simulates the post-hot-update rerun. */
const loadExports = () => bundle.factory((id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return require(id)
  throw new Error(`unexpected external require: ${id}`)
})
const exported = loadExports()

if (typeof exported.apply !== 'function') throw new Error('bundle does not export apply()')
if (!Array.isArray(exported.inject)) throw new Error('bundle does not export an inject list')
for (const service of ['slots', 'locale']) {
  if (!exported.inject.includes(service)) throw new Error(`inject must include "${service}"`)
}

const dispose = () => {}
const effects = []
const effect = (fn) => {
  const cleanup = fn()
  if (typeof cleanup === 'function') effects.push(cleanup)
  return cleanup
}
const slots = {
  inject(_name, fn) {
    calls.slots += 1
    const cleanup = fn()
    return typeof cleanup === 'function' ? cleanup : dispose
  },
  register(options) { registered.push(options); return dispose },
}
const locale = {
  register() { return dispose },
  bind() { return (key) => key },
}
// The real `{{NAMESPACE}}` Remote face: one unary method answering the same envelope
// the gateway returns, so the panel's injected `greet` runs its codec for real.
const remoteFace = {
  async greet(request) {
    const name = typeof request?.name === 'string' && request.name.trim().length > 0 ? request.name.trim() : 'there'
    return { ok: true, value: { message: `Hello, ${name}!`, at: '2026-01-01T00:00:00.000Z' } }
  },
}
const ctx = {
  get(name) {
    if (name === 'slots') return slots
    if (name === 'locale') return locale
    return undefined
  },
  effect,
  inject(_deps, callback) {
    return callback({
      sidebarRightTabs: {
        entries() { return [] },
        register(definition) { calls.tabs += 1; tabType = definition; return dispose },
      },
      effect,
      remote: {
        async $mount(contribution) { calls.mounts += 1; mounted = contribution; return async () => {} },
        {{NAMESPACE}}: remoteFace,
      },
    })
  },
}

exported.apply(ctx)

if (calls.tabs < 1) throw new Error('expected the right-sidebar tab type to be registered')
if (calls.mounts < 1) throw new Error('expected the Remote contribution to be mounted')
if (mounted === null) throw new Error('the Remote contribution was never passed to $mount()')
if (tabType === null) throw new Error('the right-sidebar tab type was never registered')

// The tab kind (and the guide entry id) carry the `plugin-` prefix: a package named
// `guide` must register `plugin-guide`, never the shipped `guide` page's kind.
if (tabType.id !== manifest.name) throw new Error(`the tab type id must be "${manifest.name}", got "${String(tabType.id)}"`)
if (tabType.kind !== '{{SLUG}}') throw new Error(`the tab kind must be "{{SLUG}}", got "${String(tabType.kind)}"`)
if (tabType.kind === 'guide' || !String(tabType.kind).startsWith('plugin-')) {
  throw new Error(`the tab kind must be plugin-prefixed, got "${String(tabType.kind)}"`)
}
if (tabType.guide?.[0]?.id !== '{{SLUG}}') {
  throw new Error(`the guide entry id must be "{{SLUG}}", got "${String(tabType.guide?.[0]?.id)}"`)
}

// The mounted contribution must describe one unary `greet` method on this namespace.
const descriptor = mounted.descriptors?.find((entry) => entry.method === 'greet')
if (descriptor === undefined) throw new Error('the mounted contribution has no greet descriptor')
if (descriptor.namespace !== '{{NAMESPACE}}' || descriptor.service !== '{{NAMESPACE}}') {
  throw new Error(`the greet descriptor must target namespace "{{NAMESPACE}}", got "${String(descriptor.namespace)}"`)
}
if (descriptor.mode !== undefined) throw new Error('greet is unary; the descriptor must not declare a stream mode')
if (descriptor.cancellation?.parameter !== 'signal') throw new Error('the greet descriptor must declare the signal cancellation parameter')

// The body must be the keyed, localized entry whose injected face the panel renders from.
const body = registered.find((options) => options.name === 'sidebar.right.pane.tab')
if (body === undefined) throw new Error('the tab body was never registered')
if (body.key !== manifest.name) throw new Error(`the tab body must be keyed by "${manifest.name}", got "${String(body.key)}"`)
if (body.locale !== manifest.name) throw new Error(`the tab body must declare its locale namespace "${manifest.name}", got "${String(body.locale)}"`)
if (body.priority !== 0) throw new Error(`the tab body must state its slot priority (0), got ${String(body.priority)}`)
const title = registered.find((options) => options.name === 'sidebar.right.pane.tab.title')
if (title === undefined) throw new Error('the tab title was never registered')
if (title.key !== manifest.name) throw new Error(`the tab title must be keyed by "${manifest.name}", got "${String(title.key)}"`)
if (title.priority !== 0) throw new Error(`the tab title must state its slot priority (0), got ${String(title.priority)}`)
const face = typeof body.inject === 'function' ? body.inject() : undefined
if (typeof face?.greet !== 'function') throw new Error('the tab body must inject greet()')
const outcome = await face.greet('Smoke')
if (outcome?.ok !== true) throw new Error(`the injected greet() must succeed, got ${JSON.stringify(outcome)}`)
if (outcome.result?.message !== 'Hello, Smoke!') throw new Error(`greet() returned the wrong message: ${JSON.stringify(outcome.result)}`)
if (typeof outcome.result?.at !== 'string' || Number.isNaN(Date.parse(outcome.result.at))) {
  throw new Error('greet() must return an ISO timestamp')
}

// Hot-update guard: the first run created one style tag; make its CSS stale (what a
// reloaded bundle sees) and run the factory again. The snippet must reuse that tag and
// replace its textContent — not skip because the old tag is still in the document.
const styleTags = () => [...document.querySelectorAll('style[data-plugin-css]')]
const injected = styleTags()
if (injected.length !== 1) throw new Error(`expected exactly one injected style tag, found ${injected.length}`)
const styleTag = injected[0]
const tagId = styleTag.dataset.pluginCss
const freshCss = styleTag.textContent
if (styleTag.dataset.plugin !== manifest.name) throw new Error(`style tag data-plugin must be "${manifest.name}"`)
if (typeof tagId !== 'string' || !tagId.startsWith(`${manifest.name}/`)) {
  throw new Error(`style tag data-plugin-css must start with "${manifest.name}/", got "${String(tagId)}"`)
}
if (typeof freshCss !== 'string' || freshCss.length === 0) throw new Error('the injected style tag carries no CSS')
styleTag.textContent = '/* stale CSS from the previous bundle */'
loadExports()
const afterHotUpdate = styleTags()
if (afterHotUpdate.length !== 1) throw new Error('a hot update must not append a second style tag')
if (afterHotUpdate[0] !== styleTag) throw new Error('a hot update must reuse the existing style tag')
if (styleTag.textContent !== freshCss) throw new Error('a hot update left the stale CSS in place')
if (styleTag.dataset.plugin !== manifest.name || styleTag.dataset.pluginCss !== tagId) {
  throw new Error('a hot update lost the style tag dataset identity')
}

console.log(`ok: ${manifest.name} registers a plugin-prefixed tab ({{SLUG}}), a keyed slot body with locale + an injected Host call, mounts the {{NAMESPACE}} Remote, and rewrites its style tag in place on hot update`)
