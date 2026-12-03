#!/usr/bin/env node
/**
 * Post-build smoke check for the Host half.
 *
 * `smoke-client.mjs` proves the browser bundle wires up; nothing checked the built
 * `lib/index.js` — the file the Loader actually imports for the Host row. Reading the
 * source in vitest is not the same thing: the build lowers standard decorators and
 * resolves the platform externals, and either can break without a type error.
 *
 * It answers two questions a build cannot:
 * 1. does `lib/index.js` load as ESM with the plugin shape the Loader expects?
 * 2. does `apply()` run against a real Cordis context without throwing?
 *
 * It is not a replacement for installing into a profile (`pnpm preflight`); it catches
 * the wiring mistakes that would otherwise show up as "the row stays inactive".
 */
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { Context } from '@deepseek-ai/cordis'

const root = resolve(import.meta.dirname, '..')
const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const module_ = await import(pathToFileURL(resolve(root, 'lib/index.js')).href)
const plugin = module_.default

if (typeof plugin !== 'object' || plugin === null || typeof plugin.apply !== 'function') {
  throw new Error('lib/index.js must default-export { apply } (or a service class)')
}
if (typeof module_.Config !== 'function') {
  throw new Error('lib/index.js must export Config when apply() takes settings')
}

const ctx = new Context()
plugin.apply(ctx, module_.Config({}))
console.log(`ok: ${manifest.name} host bundle loads, Config resolves, and apply() ran on a Cordis context`)
