/**
 * Identity guard: the places that must agree about this package — the npm name, the
 * composition row, the exported plugin name, the display metadata and the README title.
 * Each one drifts silently (a row that never activates, a manager entry showing the
 * wrong name), so this test reads the files instead of trusting any single one.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { name as pluginName } from '../src/index'

const root = join(import.meta.dirname, '..')
const read = (file: string): string => readFileSync(join(root, file), 'utf8')

describe('package identity', () => {
  const manifest = JSON.parse(read('package.json')) as {
    name: string
    description: string
    engines?: { dsh?: string }
    exports?: Record<string, unknown>
    files?: string[]
    dsh?: { bundle?: { patch?: string }, client?: unknown }
    devDependencies?: Record<string, string>
  }
  const patch = read('cordis.patch.yml')
  const en = JSON.parse(read('locale/en.json')) as { meta?: { title?: string, description?: string, detail?: string } }
  const zh = JSON.parse(read('locale/zh.json')) as { meta?: { title?: string, description?: string, detail?: string } }
  const readme = read('README.md')
  const readmeZh = read('README.zh.md')

  it('keeps the npm name, the row id and the exported plugin name in step', () => {
    // One derived name (the slash command or the Agent tool) is both the exported plugin
    // name and the composition row id; the patch names the npm package and that row.
    expect(pluginName).toMatch(/^[a-z][a-z0-9_-]*$/u)
    expect(patch).toMatch(new RegExp(`^\\s*-\\s*id:\\s*['"]?${pluginName}['"]?\\s*$`, 'mu'))
    expect(patch).toContain(`name: '${manifest.name}'`)
    expect(manifest.name).toMatch(/^(?:@[a-z0-9][a-z0-9-._~]*\/)?[a-z0-9][a-z0-9-._~]*$/u)
    // The bundle patch is what makes this directory a DSH plugin; both the manifest
    // declaration and the file have to exist.
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    expect(existsSync(join(root, 'cordis.patch.yml'))).toBe(true)
  })

  it('declares a Host-only package whose manifest promises only files that ship', () => {
    expect(manifest.dsh?.client).toBeUndefined()
    expect(existsSync(join(root, 'src/client'))).toBe(false)
    expect(manifest.description.trim().length).toBeGreaterThan(0)
    expect(manifest.engines?.dsh).toBeTypeOf('string')
    const dependencies = Object.keys(manifest.devDependencies ?? {})
    // Platform packages are devDependencies only: the DSH runtime resolves them from
    // its own install tree, and the build keeps them external.
    expect(dependencies).toContain('@deepseek-ai/cordis')
    expect(dependencies.some((dependency) => dependency.startsWith('@deepseek-ai/dsh-'))).toBe(true)
    for (const file of ['lib', 'src', 'locale', 'icon.svg', 'cordis.patch.yml', 'README.md', 'README.zh.md', 'LICENSE']) {
      expect(manifest.files, `files must ship ${file}`).toContain(file)
    }
    expect(manifest.exports?.['./locale/*.json']).toBe('./locale/*.json')
    expect(manifest.exports?.['./icon']).toBe('./icon.svg')
    expect(manifest.exports?.['./package.json']).toBe('./package.json')
    expect(manifest.exports?.['.']).toMatchObject({ types: './lib/types/index.d.ts', default: './lib/index.js' })
    expect(existsSync(join(root, 'icon.svg'))).toBe(true)
    expect(read('icon.svg').length).toBeGreaterThan(0)
  })

  it('writes one display title and description through every surface a reader sees', () => {
    const title = en.meta?.title
    expect(title?.trim().length).toBeGreaterThan(0)
    expect(zh.meta?.title).toBe(title)
    expect(en.meta?.description?.trim().length).toBeGreaterThan(0)
    expect(zh.meta?.description?.trim().length).toBeGreaterThan(0)
    // No `meta.detail`: the manager falls back to this README, and a declared document
    // without a file would replace it with a Retry card.
    expect(en.meta?.detail).toBeUndefined()
    expect(zh.meta?.detail).toBeUndefined()
    expect(readme.split('\n')[0]).toBe(`# ${title}`)
    expect(readmeZh.split('\n')[0]).toBe(`# ${title}`)
    // The READMEs name both the package and the derived command/tool, so a rename
    // cannot leave half the prose behind.
    for (const body of [readme, readmeZh]) {
      expect(body).toContain(manifest.name)
      expect(body).toContain(pluginName)
    }
  })
})
