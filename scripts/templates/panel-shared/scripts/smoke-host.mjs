#!/usr/bin/env node
/**
 * Post-build smoke check for the Host bundle.
 *
 * `pnpm test` proves the source; this loads the built `lib/index.js` the Loader imports:
 * it exports `apply` and `Config`, `apply()` registers the `{{NAMESPACE}}` Remote service
 * on a real Cordis context, and the service answers `greet()` with the configured
 * greeting and an ISO timestamp. It is not a replacement for `pnpm preflight`, which
 * installs the package into a throwaway profile and checks the composition row.
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const module_ = await import(pathToFileURL(resolve(root, 'lib/index.js')).href)

if (typeof module_.apply !== 'function') throw new Error('lib/index.js must export apply(ctx, config)')
if (typeof module_.Config !== 'function') throw new Error('lib/index.js must export the Config schema')
const namespace = module_.REMOTE_NAMESPACE
if (typeof namespace !== 'string' || !/^[a-z][A-Za-z0-9]*$/u.test(namespace)) {
  throw new Error('lib/index.js must export the camelCase REMOTE_NAMESPACE')
}

const ctx = new Context()
const defaults = module_.Config({})
if (defaults?.greeting !== 'Hello') throw new Error(`Config({}) must default the greeting to "Hello", got ${JSON.stringify(defaults)}`)
const config = module_.Config({ greeting: 'Smoke' })
if (config?.greeting !== 'Smoke') throw new Error(`Config({ greeting: "Smoke" }) must resolve the greeting, got ${JSON.stringify(config)}`)
module_.apply(ctx, config)

const service = ctx.get(namespace)
if (service === undefined || typeof service.greet !== 'function') {
  throw new Error(`apply() must register the "${namespace}" service with a greet method`)
}
const result = await service.greet({ name: 'Smoke' }, new AbortController().signal)
if (result?.message !== 'Smoke, Smoke!') throw new Error(`greet() returned the wrong message: ${JSON.stringify(result)}`)
if (typeof result?.at !== 'string' || Number.isNaN(Date.parse(result.at))) throw new Error('greet() must return an ISO timestamp')

console.log(`ok: ${manifest.name} host bundle loads, Config resolves, apply() registered ${namespace}.greet and answered "${result.message}"`)
