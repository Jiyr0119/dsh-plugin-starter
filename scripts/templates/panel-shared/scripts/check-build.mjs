#!/usr/bin/env node
/**
 * Post-build artifact check.
 *
 * `tsdown` writes `lib/index.js` and `lib/client.js`; `tsc` writes `lib/types` after it.
 * A build-order change can silently ship a package whose `types` entry points at
 * nothing, and npm accepts it. This script reads the manifest and asserts that every
 * export this package promises exists on disk — run it after `pnpm build`, before
 * packing or publishing.
 *
 * Usage: node scripts/check-build.mjs
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { resolve } from 'node:path'

const root = resolve(import.meta.dirname, '..')

const manifest = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'))
const missing = []

/** Assert one path exists; wildcard-free only. */
function requirePath(label, target) {
  if (typeof target !== 'string' || target.includes('*')) return
  const path = resolve(root, target)
  if (!existsSync(path)) missing.push(`${label} → ${target}`)
}

requirePath('main', manifest.main)
for (const [key, value] of Object.entries(manifest.exports ?? {})) {
  if (typeof value === 'string') requirePath(`exports["${key}"]`, value)
  else if (value !== null && typeof value === 'object') {
    for (const [condition, target] of Object.entries(value)) requirePath(`exports["${key}"].${condition}`, target)
  }
}

// The Host and client bundles are what the Loader imports; a types entry without them
// is useless.
requirePath('host bundle', 'lib/index.js')
if (manifest.dsh?.client !== undefined) requirePath('client bundle', 'lib/client.js')
if (existsSync(resolve(root, 'lib'))) {
  const types = resolve(root, 'lib/types/index.d.ts')
  if (!existsSync(types)) missing.push('declarations → lib/types/index.d.ts')
}

if (missing.length > 0) {
  console.error('check-build failed: the manifest promises files the build did not produce')
  for (const line of missing) console.error(`  ${line}`)
  console.error('  hint: `pnpm build` must run tsdown first and tsc second, with tsdown `clean: false`')
  process.exit(1)
}

// The CSS-module injection has to survive a hot update: a reloaded bundle sees the
// previous bundle's `<style data-plugin-css=...>` tag already in the document. The
// artifact must reuse that tag and replace its textContent in place (only when the CSS
// differs); gating the write behind `querySelector(...) === null` skips it silently.
const clientPath = resolve(root, 'lib/client.js')
if (manifest.dsh?.client !== undefined && existsSync(clientPath)) {
  const client = readFileSync(clientPath, 'utf8')
  const legacyGuard = /querySelector\([^\n]*\)\s*===\s*null/u
  if (legacyGuard.test(client)) {
    console.error('check-build failed: lib/client.js still gates CSS module injection behind `querySelector(...) === null`')
    console.error('  hint: a hot-updated bundle would keep the previous stylesheet until a full reload')
    process.exit(1)
  }
  if (!/textContent\s*!==\s*css/u.test(client) || !/textContent\s*=\s*css/u.test(client)) {
    console.error('check-build failed: lib/client.js has no conditional in-place CSS update (`textContent !== css`)')
    process.exit(1)
  }
}

const hostBytes = statSync(resolve(root, 'lib/index.js')).size
const clientBytes = existsSync(clientPath) ? statSync(clientPath).size : 0
console.log(`ok: ${manifest.name} exports resolve; lib/index.js is ${hostBytes} bytes, lib/client.js is ${clientBytes} bytes and lib/types is present`)
