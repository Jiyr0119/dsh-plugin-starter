/**
 * Identity guard: the strings that must agree across the manifest, the bundler, the
 * composition patch, the shared constants, the locale metadata and the READMEs.
 *
 * One of them drifting is silent: a bundle id that misses the package name mounts
 * nothing, an unquoted scoped name kills the patch parse, a namespace that does not
 * match the Host service leaves the panel reporting `no-remote`.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'
import { name as pluginName } from '../src/index'
import { PACKAGE_NAME, REMOTE_NAMESPACE, TAB_ID, TAB_KIND } from '../src/shared'

const root = join(import.meta.dirname, '..')
const read = (file: string): string => readFileSync(join(root, file), 'utf8')

describe('package identity', () => {
  const manifest = JSON.parse(read('package.json')) as {
    name: string
    description: string
    main: string
    engines?: { dsh?: string }
    exports: Record<string, unknown>
    files: string[]
    dependencies?: Record<string, string>
    devDependencies?: Record<string, string>
    peerDependencies?: Record<string, string>
    dsh?: {
      bundle?: { patch?: string }
      client?: { platform?: string, inject?: string[] }
    }
  }
  const patch = read('cordis.patch.yml')
  const en = JSON.parse(read('locale/en.json')) as { meta: { title: string, description: string, detail?: string } }
  const zh = JSON.parse(read('locale/zh.json')) as { meta: { title: string, description: string, detail?: string } }
  const readme = read('README.md')
  const readmeZh = read('README.zh.md')

  it('agrees on the package name across the manifest, the shared constants and the bundler', () => {
    expect(manifest.name).toBe(PACKAGE_NAME)
    expect(manifest.main).toBe('lib/index.js')
    expect(read('tsdown.config.ts')).toContain(`const ID = '${PACKAGE_NAME}'`)
    expect(read('src/shared.ts')).toContain(`PACKAGE_NAME = '${PACKAGE_NAME}'`)
    // The bundle id is the full package name; the client entry point is the built
    // CommonJS bundle the loader registers under that id.
    expect(manifest.exports['./client']).toMatchObject({
      types: './lib/types/client/index.d.ts',
      default: './lib/client.js',
    })
  })

  it('derives the tab kind, row id and Remote namespace from the package name', () => {
    // `remote.<namespace>` is a plain identifier the client can inject; the
    // `plugin-`-prefixed slug names the tab kind, the composition row and the exported
    // plugin name; the tab id is the package name itself.
    expect(REMOTE_NAMESPACE).toMatch(/^[a-z][A-Za-z0-9]*$/u)
    // Prototype-safe: a namespace such as `constructor`, `toString` or `__proto__` would
    // resolve an inherited member instead of a mounted face.
    expect(Object.hasOwn(Object.prototype, REMOTE_NAMESPACE)).toBe(false)
    expect(REMOTE_NAMESPACE).not.toBe('prototype')
    expect(TAB_KIND).toMatch(/^plugin-[a-z][a-z0-9_-]*$/u)
    expect(TAB_KIND).not.toBe(PACKAGE_NAME)
    // The prefix is the hijack guard: a package named `guide` must never register the
    // shipped `guide` kind, and a plugin name is never a bare shipped key.
    expect(TAB_KIND.startsWith('plugin-')).toBe(true)
    expect(TAB_KIND).not.toBe('guide')
    expect(TAB_ID).toBe(PACKAGE_NAME)
    expect(pluginName).toBe(TAB_KIND)
    expect(read('src/shared.ts')).toContain(`REMOTE_NAMESPACE = '${REMOTE_NAMESPACE}'`)
    expect(read('src/shared.ts')).toContain(`TAB_KIND = '${TAB_KIND}'`)
    // Both the Remote mount and the namespace injection name the injected service.
    expect(read('src/client/index.tsx')).toContain(`'remote.${REMOTE_NAMESPACE}'`)
    // The face is read as an own property, never inherited from `Object.prototype`.
    expect(read('src/client/index.tsx')).toContain(`Object.hasOwn(remote, '${REMOTE_NAMESPACE}')`)
    // The Host business-error code rides on the namespace, as in the full template.
    expect(read('src/host/remote.ts')).toContain(`'${REMOTE_NAMESPACE}/bad-request'`)
  })

  it('quotes the composition patch and keeps its row id equal to the exported plugin name', () => {
    expect(patch).toContain(`id: '${pluginName}'`)
    expect(patch).toContain(`name: '${PACKAGE_NAME}'`)
    // A bare `@` scalar is what crashes `dsh web` while parsing the patch.
    expect(patch).not.toMatch(/name:\s+@/u)
  })

  it('declares the client bundle the loader expects', () => {
    expect(manifest.dsh?.bundle?.patch).toBe('./cordis.patch.yml')
    expect(manifest.dsh?.client?.platform).toBe('web')
    // Every client entry this plugin relies on: the locale service, the slot runtime
    // and the right-sidebar owner of the slots it writes into.
    expect(manifest.dsh?.client?.inject).toEqual([
      '@deepseek-ai/dsh-client-locale',
      '@deepseek-ai/dsh-client-ui-renderer',
      '@deepseek-ai/dsh-client-ui-sidebar-right',
    ])
  })

  it('declares one DSH release line and ships only files that exist', () => {
    const line = /^>=0\.(\d+)\.\S+ <0\.(\d+)\.0-0$/u.exec(manifest.engines?.dsh ?? '')
    expect(line).not.toBeNull()
    expect(Number(line?.[2])).toBe(Number(line?.[1]) + 1)
    expect(manifest.files).toEqual(expect.arrayContaining([
      'lib', 'src', 'locale', 'icon.svg', 'cordis.patch.yml', 'README.md', 'README.zh.md', 'LICENSE',
    ]))
    for (const entry of manifest.files) {
      if (entry === 'lib') continue // build output, produced by `pnpm build`
      expect(existsSync(join(root, entry)), `files entry "${entry}" must exist`).toBe(true)
    }
    expect(manifest.exports['./icon']).toBe('./icon.svg')
    expect(manifest.exports['./locale/*.json']).toBe('./locale/*.json')
  })

  it('keeps the platform packages as devDependencies and only the Config schema at runtime', () => {
    expect(manifest.dependencies).toEqual({ '@deepseek-ai/schemastery': '^3.19.0' })
    expect(manifest.devDependencies?.['@deepseek-ai/dsh-typert-protocol']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies?.['@deepseek-ai/dsh-client-ui-sidebar-right']).toBe('0.3.0-rc.5')
    expect(manifest.devDependencies?.['@deepseek-ai/cordis']).toBe('~4.2.1')
    // React comes from the browser module table; the Host build keeps the platform
    // packages external so the runtime's single instances stay single.
    expect(manifest.peerDependencies?.['react']).toBeTypeOf('string')
    expect(read('tsdown.config.ts')).toContain("'@deepseek-ai/dsh-typert-protocol'")
    expect(read('tsdown.config.ts')).toContain("'@deepseek-ai/schemastery'")
  })

  it('writes one display title and description through the metadata, the tab and the READMEs', () => {
    const title = en.meta.title
    expect(title.trim().length).toBeGreaterThan(0)
    expect(zh.meta.title).toBe(title)
    expect(en.meta.description.trim().length).toBeGreaterThan(0)
    expect(zh.meta.description.trim().length).toBeGreaterThan(0)
    // No `meta.detail`: the manager falls back to this README, and a declared document
    // without a file would replace it with a Retry card.
    expect(en.meta.detail).toBeUndefined()
    expect(zh.meta.detail).toBeUndefined()
    expect(readme.split('\n')[0]).toBe(`# ${title}`)
    expect(readmeZh.split('\n')[0]).toBe(`# ${title}`)
    for (const body of [readme, readmeZh]) {
      expect(body).toContain(PACKAGE_NAME)
      expect(body).toContain(TAB_KIND)
      expect(body).toContain(REMOTE_NAMESPACE)
      // The two naming rules the derivation guards: the `plugin-` tab-kind prefix and
      // the prototype-safe namespace. A rename that drops either must fail here.
      expect(body).toContain('plugin-')
      expect(body).toContain('Object.prototype')
    }
  })
})
