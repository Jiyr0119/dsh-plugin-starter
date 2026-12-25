#!/usr/bin/env node
/**
 * Post-build artifact check.
 *
 * `tsdown` writes `lib/index.js` and `tsc` writes `lib/types`; a build-order change can
 * silently ship a package whose `types` entry points at nothing, and npm accepts it. This
 * script reads the manifest and asserts that every export this package promises exists on
 * disk — run it after `pnpm build`, before packing or publishing.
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

// `lib/index.js` is what the Loader imports; a types entry without it is useless.
requirePath('bundle', 'lib/index.js')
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

const entries = statSync(resolve(root, 'lib/index.js')).size
console.log(`ok: ${manifest.name} exports resolve; lib/index.js is ${entries} bytes and lib/types is present`)
