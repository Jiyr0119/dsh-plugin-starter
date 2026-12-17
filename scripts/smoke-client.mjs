/**
 * Post-build smoke check for the browser bundle.
 *
 * It answers the four questions a `build` alone cannot:
 * 1. does `lib/client.js` register itself under the exact package name?
 * 2. does the factory execute and export `apply` / `inject`?
 * 3. does `apply()` survive a minimal but realistic client context without throwing?
 * 4. does the tab body arrive as a keyed, localized slot entry carrying its Host calls?
 *
 * It is not a replacement for a real browser run; it catches the wiring mistakes that
 * would otherwise only show up as "the tab never appears".
 */
import { createRequire } from 'node:module'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'

const require = createRequire(import.meta.url)
const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))

const calls = { tabs: 0, slots: 0, commands: 0, mounts: 0 }
/** Every `slots.register(options, component)` call, so the wiring can be inspected. */
const registered = []
let bundle = null

globalThis.window = {
  __ModuleLoader__: {
    load(module) { bundle = module },
  },
}

await import(pathToFileURL(resolve(root, 'lib/client.js')).href)

if (bundle === null) throw new Error('lib/client.js never called window.__ModuleLoader__.load()')
if (bundle.id !== manifest.name) {
  throw new Error(`bundle id "${bundle.id}" must equal the package name "${manifest.name}"`)
}

const exported = bundle.factory((id) => {
  if (id === 'react' || id === 'react/jsx-runtime') return require(id)
  throw new Error(`unexpected external require: ${id}`)
})

if (typeof exported.apply !== 'function') throw new Error('bundle does not export apply()')
if (!Array.isArray(exported.inject)) throw new Error('bundle does not export an inject list')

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
  register(options) { registered.push(options); return {} },
}
const locale = {
  register() { return dispose },
  bind() { return (key) => key },
}
const ctx = {
  get(name) {
    if (name === 'slots') return slots
    if (name === 'locale') return locale
    return undefined
  },
  effect,
  inject(_deps, callback) {
    calls.tabs += 1
    return callback({
      sidebarRight: { openTab() {} },
      sidebarRightTabs: { register() { return dispose } },
      commandUi: { register() { calls.commands += 1; return dispose } },
      effect,
      remote: {
        async $mount() { calls.mounts += 1; return async () => {} },
        starter: {
          async describe() {
            return { ok: true, value: { node: '22.0.0', platform: 'test', arch: 'x64', pid: 1, uptimeSeconds: 0, startedAt: 'x', workspace: null, at: 'x' } }
          },
          async *watch() { yield { index: 1, at: 'x' } },
          async inspect() {
            return { ok: true, value: { checkedAt: 'x', root: '/tmp', findings: [] } }
          },
          async scaffold() {
            return { ok: true, value: { ok: true, directory: '/tmp/x', output: 'ok' } }
          },
        },
      },
    })
  },
}

exported.apply(ctx)

if (calls.slots < 2) throw new Error('expected the tab body and chip title to be registered')
if (calls.commands < 1) throw new Error('expected the /starter command to be registered')
if (calls.mounts < 1) throw new Error('expected the Remote contribution to be mounted')

// The body must be the keyed, localized entry whose injected face the panel renders from.
const body = registered.find((options) => options.name === 'sidebar.right.pane.tab')
if (body === undefined) throw new Error('the tab body was never registered')
if (body.key !== manifest.name) throw new Error(`the tab body must be keyed by "${manifest.name}", got "${String(body.key)}"`)
if (typeof body.locale !== 'string') throw new Error('the tab body must declare its locale namespace')
if (body.priority !== 0) throw new Error(`the tab body must state its slot priority (0), got ${String(body.priority)}`)
const title = registered.find((options) => options.name === 'sidebar.right.pane.tab.title')
if (title === undefined) throw new Error('the tab title was never registered')
if (title.priority !== 0) throw new Error(`the tab title must state its slot priority (0), got ${String(title.priority)}`)
const face = typeof body.inject === 'function' ? body.inject() : undefined
if (typeof face?.describe !== 'function') throw new Error('the tab body must inject describe()')
if (typeof face?.watch !== 'function') throw new Error('the tab body must inject watch()')
if (typeof face?.scaffold !== 'function') throw new Error('the tab body must inject scaffold()')

console.log(`ok: ${manifest.name} registers a keyed slot body with locale + injected Host calls, a command and a mounted Remote`)
