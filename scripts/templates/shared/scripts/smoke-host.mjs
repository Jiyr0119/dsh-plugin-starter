#!/usr/bin/env node
/**
 * Post-build smoke check for a clean Host-only plugin.
 *
 * `pnpm test` proves the source; this proves the built `lib/index.js` the Loader actually
 * imports: it loads as ESM with the plugin shape (`apply`, `inject`, `name`), and
 * `apply()` runs against a real Cordis context whose injected registries are stubs that
 * record what was registered. It is not a replacement for `pnpm preflight`, which
 * installs the package into a throwaway profile and checks the composition row.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const module_ = await import(pathToFileURL(resolve(root, 'lib/index.js')).href)

if (typeof module_.apply !== 'function') throw new Error('lib/index.js must export apply(ctx)')
if (!Array.isArray(module_.inject) || module_.inject.length === 0) throw new Error('lib/index.js must export inject [...]')
if (typeof module_.name !== 'string' || module_.name.length === 0) throw new Error('lib/index.js must export a non-empty name')

const ctx = new Context()
const registered = new Map()
for (const service of module_.inject) {
  // The registries this plugin injects are provided by the real DSH runtime; a recording
  // stub proves `apply()` used the injected service instead of assuming it is absent.
  ctx.provide(service, {
    register(definition) {
      if (typeof definition?.name !== 'string' || definition.name.length === 0) {
        throw new Error(`${service}.register() received a definition without a name`)
      }
      registered.set(service, definition)
      return () => { registered.delete(service) }
    },
  })
}

module_.apply(ctx, {})

if (registered.size !== module_.inject.length) {
  throw new Error(`apply() must register with every injected service (${module_.inject.join(', ')})`)
}
const summary = [...registered].map(([service, definition]) => `${service} "${definition.name}"`).join(', ')
console.log(`ok: ${manifest.name} host bundle loads, apply() ran on a Cordis context and registered ${summary}`)
