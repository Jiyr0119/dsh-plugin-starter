/**
 * The contract check is the plugin's only real capability, so it is tested against real
 * directory shapes rather than mocks: each case writes a throwaway package tree and asks
 * what a reader would see. A check that silently stops firing is the bug this file is
 * here to catch.
 */
import { mkdtempSync, mkdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import { crc32 } from 'node:zlib'
import { findModulesRoot, findPackageRoot, inspectInstalled, inspectPackage, scanInstalled } from '../src/host/inspect'

const roots: string[] = []

afterEach(() => {
  for (const root of roots.splice(0)) rmSync(root, { recursive: true, force: true })
})

interface FixtureOptions {
  readonly name?: string
  readonly bundleId?: string
  readonly patchName?: string
  readonly patchQuoted?: boolean
  readonly withClient?: boolean
  readonly withClientExport?: boolean
  readonly clientExportTarget?: string
  readonly withIcon?: boolean
  readonly withIconFile?: boolean
  /** `./icon` export value; a string by default, set to an object for the conditional form. */
  readonly iconExport?: unknown
  readonly iconBody?: string | Buffer
  readonly withLocaleMeta?: boolean
  readonly withDetail?: boolean
  readonly detailPath?: string
  readonly detailBody?: string
  readonly writeDetail?: boolean
  readonly withPreview?: boolean
  readonly previewBody?: string | Buffer
  readonly omitFileEntry?: boolean
  /** Extra `files` entries, e.g. a glob npm accepts but `existsSync` would not. */
  readonly extraFileEntries?: readonly string[]
  readonly withEngines?: boolean
}

/**
 * Write a minimal package tree.
 * @param options - which pieces to write (or deliberately break).
 * @returns the package root.
 */
function fixture(options: FixtureOptions = {}): string {
  const root = mkdtempSync(join(tmpdir(), 'dsh-inspect-'))
  roots.push(root)
  const name = options.name ?? '@acme/demo'
  mkdirSync(join(root, 'lib'), { recursive: true })
  mkdirSync(join(root, 'locale'), { recursive: true })
  const withDetail = options.withDetail !== false
  const detailPath = options.detailPath ?? 'docs/DETAIL.md'
  const withClient = options.withClient !== false
  const clientExport = withClient && options.withClientExport !== false

  writeFileSync(join(root, 'package.json'), JSON.stringify({
    name,
    exports: {
      // The real manifest declares the conditional form; a check that only accepts a
      // string target reports the plugin's own client bundle as missing.
      ...clientExport ? { './client': { types: './lib/client.d.ts', default: options.clientExportTarget ?? './lib/client.js' } } : {},
      ...options.withIcon === false ? {} : { './icon': options.iconExport ?? './icon.svg' },
      './locale/*.json': './locale/*.json',
    },
    files: [...new Set(['lib', 'locale', 'icon.svg', ...withDetail ? ['docs'] : [], ...options.omitFileEntry === true ? ['docs'] : [], ...options.extraFileEntries ?? []])],
    ...options.withEngines === false ? {} : { engines: { dsh: '>=0.3.0-rc.1 <0.4.0-0' } },
    dsh: { bundle: { patch: './cordis.patch.yml' }, ...withClient ? { client: { platform: 'web' } } : {} },
  }, null, 2))

  const id = options.bundleId ?? name
  writeFileSync(join(root, 'lib', 'client.js'), `window.__ModuleLoader__.load({ id: "${id}", factory: (require) => { return module.exports; } });\n`)
  writeFileSync(join(root, 'lib', 'index.js'), 'export default {}\n')

  const patchName = options.patchName ?? name
  const nameLine = options.patchQuoted === false ? `      name: ${patchName}` : `      name: '${patchName}'`
  writeFileSync(join(root, 'cordis.patch.yml'), ['- insert:', '    - id: demo', nameLine, ''].join('\n'))

  if (options.withIcon !== false && options.withIconFile !== false) {
    writeFileSync(join(root, 'icon.svg'), options.iconBody ?? '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"></svg>\n')
  }
  for (const id2 of ['en', 'zh']) {
    const meta = options.withLocaleMeta === false
      ? {}
      : { title: 'Demo', description: 'A demo plugin.', ...withDetail ? { detail: detailPath } : {} }
    writeFileSync(join(root, 'locale', `${id2}.json`), JSON.stringify({ meta }))
  }
  if (withDetail && options.writeDetail !== false && !detailPath.includes('..')) {
    mkdirSync(join(root, 'docs'), { recursive: true })
    writeFileSync(join(root, detailPath), options.detailBody ?? '![A preview of the panel](preview.svg)\n')
    if (options.withPreview !== false) {
      writeFileSync(join(root, 'docs', 'preview.svg'), options.previewBody ?? '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="300" viewBox="0 0 640 300"></svg>\n')
    }
  }
  return root
}

/** One PNG chunk with a real CRC. */
function pngChunk(type: string, data: Buffer, corruptCrc = false): Buffer {
  const length = Buffer.alloc(4)
  length.writeUInt32BE(data.length)
  const typeBytes = Buffer.from(type, 'ascii')
  const crc = Buffer.alloc(4)
  crc.writeUInt32BE(corruptCrc ? 0 : crc32(Buffer.concat([typeBytes, data])) >>> 0)
  return Buffer.concat([length, typeBytes, data, crc])
}

/** A structurally complete 36×36 PNG (signature, IHDR, IDAT, IEND). */
function pngBytes(options: { corruptCrc?: boolean } = {}): Buffer {
  const header = Buffer.alloc(13)
  header.writeUInt32BE(36, 0)
  header.writeUInt32BE(36, 4)
  header[8] = 8
  header[9] = 6
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    pngChunk('IHDR', header),
    pngChunk('IDAT', Buffer.from([0x78, 0x9c, 0x03, 0x00, 0x00, 0x00, 0x00, 0x01]), options.corruptCrc === true),
    pngChunk('IEND', Buffer.alloc(0)),
  ])
}

/** A structurally complete 36×36 baseline JPEG: SOI, SOF0 with dimensions, EOI. */
function jpegBytes(): Buffer {
  return Buffer.from([
    0xff, 0xd8,
    0xff, 0xc0, 0x00, 0x0b, 0x08, 0x00, 0x24, 0x00, 0x24, 0x01, 0x01, 0x11, 0x00,
    0xff, 0xd9,
  ])
}

/** A structurally complete 36×36 WebP: RIFF header + one VP8L chunk. */
function webpBytes(): Buffer {
  const payload = Buffer.from([0x2f, 0x23, 0xc0, 0x08, 0x00])
  const chunk = Buffer.alloc(8)
  chunk.write('VP8L', 0, 'ascii')
  chunk.writeUInt32LE(payload.length, 4)
  const body = Buffer.concat([Buffer.from('WEBP', 'ascii'), chunk, payload])
  const riff = Buffer.alloc(8)
  riff.write('RIFF', 0, 'ascii')
  riff.writeUInt32LE(body.length, 4)
  return Buffer.concat([riff, body])
}

/** Find one finding by id. */
function pick(root: string, id: string) {
  return inspectPackage(root, '2026-01-01T00:00:00.000Z').findings.find((item) => item.id === id)
}

describe('contract inspection', () => {
  it('passes a well-formed package and reports every check', () => {
    const report = inspectPackage(fixture(), '2026-01-01T00:00:00.000Z')
    expect(report.root).toContain('dsh-inspect-')
    expect(report.findings.map((item) => item.id)).toEqual([
      'identity.bundle-id',
      'manifest.patch',
      'manifest.exports',
      'manifest.files',
      'locale.meta',
      'display.icon',
      'display.detail',
      'manifest.engines',
    ])
    expect(report.findings.every((item) => item.level === 'pass')).toBe(true)

    // A Host-only shape has no browser half: the absent `./client` export is not a
    // failure, while locale, icon and files still are checked.
    const hostOnly = inspectPackage(fixture({ withClient: false, name: '@acme/host-only' }), '2026-01-01T00:00:00.000Z')
    expect(hostOnly.findings.find((item) => item.id === 'manifest.exports')?.level).toBe('pass')
    expect(hostOnly.findings.find((item) => item.id === 'identity.bundle-id')?.level).toBe('pass')
  })

  it('fails when the bundle id is not the package name', () => {
    const root = fixture({ bundleId: '@acme/other' })
    const finding = pick(root, 'identity.bundle-id')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('@acme/other')
    expect(finding?.fix).toBeTruthy()
  })

  it('fails an unquoted scoped name in the patch', () => {
    expect(pick(fixture({ patchQuoted: false }), 'manifest.patch')?.level).toBe('fail')
  })

  it('fails a patch that names another package', () => {
    expect(pick(fixture({ patchName: '@acme/renamed' }), 'manifest.patch')?.level).toBe('fail')
  })

  it('fails a missing export target', () => {
    const finding = pick(fixture({ clientExportTarget: './lib/missing.js' }), 'manifest.exports')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('./client')
    expect(finding?.detail).toContain('missing.js')
  })

  it('fails a declared file that was not shipped', () => {
    const finding = pick(fixture({ omitFileEntry: true, withDetail: false }), 'manifest.files')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('docs')
  })

  it('warns when locale metadata is empty', () => {
    expect(pick(fixture({ withLocaleMeta: false }), 'locale.meta')?.level).toBe('warn')
  })

  it('warns when the engine range is missing', () => {
    expect(pick(fixture({ withEngines: false }), 'manifest.engines')?.level).toBe('warn')
  })

  it('reports an unreadable manifest as a single failure', () => {
    const root = mkdtempSync(join(tmpdir(), 'dsh-inspect-'))
    roots.push(root)
    writeFileSync(join(root, 'package.json'), '{ not json')
    const report = inspectPackage(root, '2026-01-01T00:00:00.000Z')
    expect(report.findings).toHaveLength(1)
    expect(report.findings[0]?.level).toBe('fail')
  })

  it('walks up to the package root from a nested module path', () => {
    const root = fixture()
    expect(findPackageRoot(join(root, 'lib', 'client.js'))).toBe(root)
    expect(findPackageRoot('/')).toBeNull()
  })
})

describe('display metadata inspection', () => {
  it('passes the icon and the one-image detail document it can load', () => {
    const report = inspectPackage(fixture(), '2026-01-01T00:00:00.000Z')
    const icon = report.findings.find((item) => item.id === 'display.icon')
    const detail = report.findings.find((item) => item.id === 'display.detail')
    expect(icon?.level).toBe('pass')
    expect(icon?.detail).toContain('SVG')
    expect(detail?.level).toBe('pass')
    expect(detail?.detail).toContain('docs/DETAIL.md')
  })

  it('warns when no icon is exported', () => {
    const finding = pick(fixture({ withIcon: false }), 'display.icon')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('default artwork')
    expect(finding?.fix).toBeTruthy()
  })

  it('fails when the exported icon is missing', () => {
    const finding = pick(fixture({ withIconFile: false }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('missing')
  })

  it('fails when the icon bytes do not decode as an image', () => {
    const finding = pick(fixture({ iconBody: 'this is not an image\n' }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('does not decode')
  })

  it('warns when no locale declares a detail document', () => {
    const finding = pick(fixture({ withDetail: false }), 'display.detail')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('README')
  })

  it('fails when a declared detail document is missing', () => {
    // The declaration survives, the file does not: this is the case that shows Retry
    // instead of the README fallback.
    const finding = pick(fixture({ detailPath: 'docs/MISSING.md', writeDetail: false }), 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('missing')
  })

  it('fails a detail path that climbs out of the package', () => {
    const finding = pick(fixture({ detailPath: '../outside.md' }), 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('package-relative')
  })

  it('warns when the detail document is not one image line', () => {
    const finding = pick(fixture({ detailBody: 'Prose only, no picture.\n' }), 'display.detail')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('one Markdown image line')
  })

  it('warns when the preview image is missing', () => {
    const finding = pick(fixture({ withPreview: false }), 'display.detail')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('missing image')
  })

  // ---- D2: "decodes" must mean structurally decoded, not "starts with the magic". ----

  it('fails a malformed SVG that only starts with <svg', () => {
    const finding = pick(fixture({
      iconBody: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><path d="M0 0" <!-- broken',
    }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('malformed SVG')
  })

  it('fails a truncated SVG that never closes its root', () => {
    const finding = pick(fixture({
      iconBody: '<svg xmlns="http://www.w3.org/2000/svg" width="36" height="36" viewBox="0 0 36 36"><path d="M0 0"/>',
    }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('unclosed')
  })

  it('accepts a well-formed SVG with an XML declaration, comments and a DOCTYPE', () => {
    const finding = pick(fixture({
      iconBody: [
        '<?xml version="1.0" encoding="UTF-8"?>',
        '<!-- generated by the family export -->',
        '<!-- second comment -->',
        '<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd">',
        '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><path d="M0 0"/></svg>',
        '',
      ].join('\n'),
    }), 'display.icon')
    expect(finding?.level).toBe('pass')
    expect(finding?.detail).toContain('SVG')
  })

  it('fails an SVG with no intrinsic size', () => {
    const finding = pick(fixture({ iconBody: '<svg xmlns="http://www.w3.org/2000/svg"></svg>\n' }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('intrinsic size')
  })

  it('fails an SVG that carries executable content or an event handler', () => {
    const script = pick(fixture({
      iconBody: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"><script>alert(1)</script></svg>\n',
    }), 'display.icon')
    expect(script?.level).toBe('fail')
    expect(script?.detail).toContain('not allowed in an icon')
    const handler = pick(fixture({
      iconBody: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36" onload="alert(1)"></svg>\n',
    }), 'display.icon')
    expect(handler?.level).toBe('fail')
    expect(handler?.detail).toContain('event handler')
  })

  it('accepts structurally complete PNG, JPEG and WebP icons', () => {
    for (const [format, body] of [['PNG', pngBytes()], ['JPEG', jpegBytes()], ['WebP', webpBytes()]] as const) {
      const finding = pick(fixture({ iconBody: body }), 'display.icon')
      expect(finding?.level, `${format} must pass`).toBe('pass')
      expect(finding?.detail).toContain(format)
    }
  })

  it('fails truncated or corrupt PNG, JPEG and WebP icons', () => {
    const truncatedPng = pick(fixture({ iconBody: pngBytes().subarray(0, 20) }), 'display.icon')
    expect(truncatedPng?.level).toBe('fail')
    const corruptPng = pick(fixture({ iconBody: pngBytes({ corruptCrc: true }) }), 'display.icon')
    expect(corruptPng?.level).toBe('fail')
    expect(corruptPng?.detail).toContain('CRC')
    const truncatedJpeg = pick(fixture({ iconBody: jpegBytes().subarray(0, 8) }), 'display.icon')
    expect(truncatedJpeg?.level).toBe('fail')
    const truncatedWebp = pick(fixture({ iconBody: webpBytes().subarray(0, 20) }), 'display.icon')
    expect(truncatedWebp?.level).toBe('fail')
  })

  it('accepts a conditional ./icon export and resolves it like ./client', () => {
    const root = fixture({ iconExport: { types: './icon.svg', default: './icon.svg' } })
    expect(pick(root, 'display.icon')?.level).toBe('pass')
    expect(pick(root, 'manifest.exports')?.level).toBe('pass')
  })

  it('fails an icon that symlinks outside the package', () => {
    const outside = mkdtempSync(join(tmpdir(), 'dsh-outside-'))
    roots.push(outside)
    writeFileSync(join(outside, 'icon.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 36 36"></svg>\n')
    const root = fixture()
    unlinkSync(join(root, 'icon.svg'))
    symlinkSync(join(outside, 'icon.svg'), join(root, 'icon.svg'))
    const finding = pick(root, 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('outside the package')
  })

  it('rejects a detail image that symlinks outside the package', () => {
    const outside = mkdtempSync(join(tmpdir(), 'dsh-outside-'))
    roots.push(outside)
    writeFileSync(join(outside, 'preview.svg'), '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300"></svg>\n')
    const root = fixture()
    unlinkSync(join(root, 'docs', 'preview.svg'))
    symlinkSync(join(outside, 'preview.svg'), join(root, 'docs', 'preview.svg'))
    const finding = pick(root, 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('outside the package')
  })

  it('fails a detail document that symlinks outside the package', () => {
    const outside = mkdtempSync(join(tmpdir(), 'dsh-outside-'))
    roots.push(outside)
    writeFileSync(join(outside, 'DETAIL.md'), '![A preview of the panel](preview.svg)\n')
    const root = fixture()
    unlinkSync(join(root, 'docs', 'DETAIL.md'))
    symlinkSync(join(outside, 'DETAIL.md'), join(root, 'docs', 'DETAIL.md'))
    const finding = pick(root, 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('escapes the package')
  })

  it('fails a malformed or truncated detail image', () => {
    const malformed = pick(fixture({ previewBody: '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 300"><path' }), 'display.detail')
    expect(malformed?.level).toBe('fail')
    expect(malformed?.detail).toContain('malformed SVG')
    const truncated = pick(fixture({ previewBody: pngBytes().subarray(0, 20) }), 'display.detail')
    expect(truncated?.level).toBe('fail')
  })

  it('checks meta.detail in every declared locale, not only en and zh', () => {
    const root = fixture()
    writeFileSync(join(root, 'locale', 'ja.json'), JSON.stringify({ meta: { title: 'デモ', description: 'デモ', detail: 'docs/DETAIL.ja.md' } }))
    const finding = pick(root, 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('ja')
    expect(finding?.detail).toContain('missing')
  })

  it('warns about empty metadata in a non-en/zh locale too', () => {
    const root = fixture()
    writeFileSync(join(root, 'locale', 'ja.json'), JSON.stringify({ meta: { title: 'デモ' } }))
    const finding = pick(root, 'locale.meta')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('ja')
  })

  it('rejects prose beside the image on the same line', () => {
    const finding = pick(fixture({ detailBody: 'Prose ![alt text here](preview.svg) and more prose\n' }), 'display.detail')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('not exactly one Markdown image line')
  })

  it('rejects a detail document with more than one non-empty line', () => {
    const finding = pick(fixture({ detailBody: '![alt text here](preview.svg)\n\nMore prose.\n' }), 'display.detail')
    expect(finding?.level).toBe('warn')
    expect(finding?.detail).toContain('non-empty lines')
  })

  it('fails an icon over the 256 KiB limit', () => {
    const finding = pick(fixture({ iconBody: 'x'.repeat(256 * 1024 + 1) }), 'display.icon')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('256 KiB')
  })

  it('fails a detail document over the 1 MiB limit', () => {
    const finding = pick(fixture({ detailBody: `![A preview of the panel](preview.svg)\n${'x'.repeat(1024 * 1024)}` }), 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('1 MiB')
  })

  it('fails a detail image over the 5 MiB limit', () => {
    const finding = pick(fixture({ previewBody: 'x'.repeat(5 * 1024 * 1024 + 1) }), 'display.detail')
    expect(finding?.level).toBe('fail')
    expect(finding?.detail).toContain('5 MiB')
  })

  it('does not report a documented files glob as missing', () => {
    const finding = pick(fixture({ extraFileEntries: ['locale/*.json'] }), 'manifest.files')
    expect(finding?.level).toBe('pass')
  })
})

describe('installed plugin scan', () => {
  /** A profile-shaped tree: node_modules with one scoped plugin and one plain package. */
  function profile(): string {
    const root = mkdtempSync(join(tmpdir(), 'dsh-profile-'))
    roots.push(root)
    const modules = join(root, 'node_modules')
    const write = (dir: string, manifest: Record<string, unknown>): void => {
      mkdirSync(join(modules, dir), { recursive: true })
      writeFileSync(join(modules, dir, 'package.json'), JSON.stringify(manifest))
    }
    write('@acme/one', { name: '@acme/one', version: '1.0.0', dsh: { client: { platform: 'web' } } })
    write('@acme/host-only', { name: '@acme/host-only', version: '2.0.0', dsh: { bundle: {} } })
    write('left-pad', { name: 'left-pad', version: '3.0.0' })
    write('@scope/not-a-plugin', { name: '@scope/not-a-plugin', version: '0.1.0' })
    return root
  }

  it('lists only packages that declare a dsh block', () => {
    const list = scanInstalled(join(profile(), 'node_modules'))
    expect(list.plugins.map((item) => item.name)).toEqual(['@acme/host-only', '@acme/one'])
    expect(list.plugins.find((item) => item.name === '@acme/one')?.client).toBe(true)
    expect(list.plugins.find((item) => item.name === '@acme/host-only')?.client).toBe(false)
  })

  it('finds the node_modules directory a package was installed into', () => {
    const root = profile()
    expect(findModulesRoot(join(root, 'node_modules', '@acme', 'one'))).toBe(join(root, 'node_modules'))
    expect(findModulesRoot('/')).toBeNull()
  })

  it('inspects a sibling package by name', () => {
    const root = profile()
    // Give the target a body so the report has something to check.
    const dir = join(root, 'node_modules', '@acme', 'one')
    mkdirSync(join(dir, 'lib'), { recursive: true })
    writeFileSync(join(dir, 'lib', 'client.js'), 'window.__ModuleLoader__.load({ id: "@acme/one", factory: () => {} });')
    const report = inspectInstalled(dir, '@acme/one', '2026-01-01T00:00:00.000Z')
    expect(report.package).toBe('@acme/one')
    expect(report.findings.find((item) => item.id === 'identity.bundle-id')?.level).toBe('pass')
  })

  it('reports an unknown target instead of throwing', () => {
    const root = profile()
    const report = inspectInstalled(join(root, 'node_modules', '@acme', 'one'), '@acme/missing', '2026-01-01T00:00:00.000Z')
    expect(report.findings[0]?.level).toBe('fail')
    expect(report.findings[0]?.detail).toContain('is not installed')
  })

  it('rejects a target name that is not an npm package name', () => {
    const root = profile()
    const dir = join(root, 'node_modules', '@acme', 'one')
    for (const name of ['../outside', '@acme/../x', '/etc/passwd', '@acme/one/extra', 'UPPER', '@acme/', 'foo bar']) {
      const report = inspectInstalled(dir, name, '2026-01-01T00:00:00.000Z')
      expect(report.findings, name).toHaveLength(1)
      expect(report.findings[0]?.level, name).toBe('fail')
      expect(report.findings[0]?.detail, name).toContain('not a valid package name')
    }
  })

  it('never reads a package.json outside node_modules through a traversal name', () => {
    const root = profile()
    // The profile root looks like a plugin to a traversal that resolves `..` first.
    writeFileSync(join(root, 'package.json'), JSON.stringify({ name: '@victim/profile', dsh: {} }))
    const report = inspectInstalled(join(root, 'node_modules', '@acme', 'one'), '..', '2026-01-01T00:00:00.000Z')
    expect(report.package).toBe('..')
    expect(report.findings).toHaveLength(1)
    expect(report.findings[0]?.level).toBe('fail')
    expect(report.findings[0]?.detail).toContain('outside')
  })

  it('rejects a sibling that symlinks outside node_modules', () => {
    const root = profile()
    const outside = mkdtempSync(join(tmpdir(), 'dsh-outside-'))
    roots.push(outside)
    writeFileSync(join(outside, 'package.json'), JSON.stringify({ name: '@acme/evil', version: '1.0.0', dsh: {} }))
    symlinkSync(outside, join(root, 'node_modules', '@acme', 'evil'))

    const report = inspectInstalled(join(root, 'node_modules', '@acme', 'one'), '@acme/evil', '2026-01-01T00:00:00.000Z')
    expect(report.findings).toHaveLength(1)
    expect(report.findings[0]?.level).toBe('fail')
    expect(report.findings[0]?.detail).toContain('outside')
  })

  it('inspects itself when no target is given', () => {
    const root = profile()
    const dir = join(root, 'node_modules', '@acme', 'one')
    expect(inspectInstalled(dir, undefined, '2026-01-01T00:00:00.000Z').package).toBe('@acme/one')
  })
})
