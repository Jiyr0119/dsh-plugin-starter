/**
 * Guards the three strings that must never drift apart. Every one of them has broken
 * a real plugin before:
 * - the npm package name vs. the client bundle id (a mismatch mounts nothing);
 * - the patch package name vs. the installed name (a mismatch fails activation);
 * - a YAML-unquoted scoped name (the parser refuses `@` as a bare scalar).
 */
import { existsSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'
import { COMMAND_NAME, PACKAGE_NAME, STARTER_NAMESPACE, TAB_ID } from '../src/shared'

const root = process.cwd()
const read = (file: string): string => readFileSync(resolve(root, file), 'utf8')

describe('assembly identity', () => {
  it('agrees on the package name across the manifest, shared constants and the bundler', () => {
    const manifest = JSON.parse(read('package.json')) as { name: string; main: string }
    expect(manifest.name).toBe(PACKAGE_NAME)
    expect(read('tsdown.config.ts')).toContain(`const ID = '${PACKAGE_NAME}'`)
    expect(manifest.main).toBe('lib/index.js')
  })

  it('declares the client bundle the loader expects', () => {
    const manifest = JSON.parse(read('package.json')) as {
      exports: Record<string, { default: string } | undefined>
      dsh: { bundle?: { patch?: string }, client?: { platform?: string, inject?: string[] } }
    }
    expect(manifest.dsh.bundle?.patch).toBe('./cordis.patch.yml')
    if (manifest.dsh.client === undefined) {
      // Host-only variant: no browser half, so no client export to dangle.
      expect(manifest.exports['./client']).toBeUndefined()
      return
    }
    expect(manifest.exports['./client']?.default).toBe('./lib/client.js')
    expect(manifest.dsh.client.platform).toBe('web')
    expect(manifest.dsh.client.inject?.length ?? 0).toBeGreaterThan(0)
  })

  it('quotes the scoped package name in the composition patch', () => {
    const patch = read('cordis.patch.yml')
    expect(patch).toContain(`name: '${PACKAGE_NAME}'`)
    // A bare `@` scalar is what crashes `dsh web` while parsing the patch.
    expect(patch).not.toMatch(/name:\s+@/u)
  })

  it('declares a dsh engine range for exactly one release line', () => {
    const manifest = JSON.parse(read('package.json')) as { engines?: { dsh?: string } }
    // The template claims the line it is built and tested against and nothing beyond
    // it: the ceiling is the next minor, so a 0.3.x baseline can never silently promise
    // 0.4.x behaviour it has not seen.
    expect(manifest.engines?.dsh).toMatch(/^>=0\.\d+\.0-rc\.[1-9] <0\.\d+\.0-0$/u)
    const line = /^>=0\.(\d+)\.\S+ <0\.(\d+)\.0-0$/u.exec(manifest.engines?.dsh ?? '')
    expect(line).not.toBeNull()
    expect(Number(line?.[2])).toBe(Number(line?.[1]) + 1)
  })

  it('keeps the tab id unique to this package', () => {
    expect(TAB_ID).toBe(PACKAGE_NAME)
    // Both names travel with a generated package, so the shape is what must hold: a
    // plain identifier for `remote.<namespace>`, a plain word for `/command`, and
    // neither may silently fall back to the package name.
    expect(STARTER_NAMESPACE).toMatch(/^[a-z][A-Za-z0-9]*$/u)
    expect(COMMAND_NAME).toMatch(/^[a-z][a-z0-9-]*$/u)
    expect(STARTER_NAMESPACE).not.toBe(PACKAGE_NAME)
    expect(COMMAND_NAME).not.toBe(PACKAGE_NAME)
  })

  it('ships the display metadata the plugin manager reads without activating', () => {
    const manifest = JSON.parse(read('package.json')) as { exports: Record<string, string>, files: string[] }
    expect(manifest.exports['./icon']).toBe('./icon.svg')
    expect(manifest.exports['./locale/*.json']).toBeDefined()
    // A declared file that does not exist is a broken install, not a README fallback.
    for (const entry of manifest.files) {
      if (entry === 'lib') continue // build output, produced by `pnpm build`
      expect(existsSync(resolve(root, entry)), `files entry "${entry}" must exist`).toBe(true)
    }
  })

  it('gives every shipped locale a title and a description', () => {
    for (const id of ['en', 'zh']) {
      const meta = (JSON.parse(read(`locale/${id}.json`)) as { meta?: { title?: string, description?: string } }).meta
      expect(meta?.title, `locale/${id}.json meta.title`).toBeTruthy()
      expect(meta?.description, `locale/${id}.json meta.description`).toBeTruthy()
    }
    // Plugin Manager loads the icon as an image: an undecodable file falls back to default artwork.
    expect(read('icon.svg')).toContain('<svg')
  })
})
