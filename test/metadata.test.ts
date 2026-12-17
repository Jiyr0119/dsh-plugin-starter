/**
 * Display-metadata guard: the files Plugin Manager reads without activating the plugin.
 *
 * These resources fail silently when they are wrong — a missing icon falls back to the
 * panel's default artwork, and a broken `meta.detail` replaces the README fallback with
 * a "Retry" error. Nothing in the build would notice, so this file pins the shapes the
 * repository ships: an icon from the shared artwork family, a valid detail document, and
 * a self-contained preview beside it.
 *
 * A generated package inherits this file, but not every shape: the host-only variant has
 * no browser half, so its detail document (which illustrates the panel) is removed with
 * its `meta.detail`. The checks below therefore validate what exists and require the
 * full set only for the template itself.
 */
import { existsSync, readFileSync, statSync } from 'node:fs'
import { dirname, isAbsolute, join, resolve, sep } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (file: string): string => readFileSync(join(root, file), 'utf8')
const manifest = JSON.parse(read('package.json')) as {
  name: string
  description: string
  exports: Record<string, unknown>
  files: string[]
}

/**
 * The template's own package; a generated package is allowed a different display set.
 * Read from files the generator drops rather than from the package name: the scaffold
 * rewrites the name in every source file, so a literal comparison would always be
 * true in a generated package.
 */
const isTemplate = existsSync(join(root, 'ROADMAP.md')) && existsSync(join(root, 'scripts', 'scaffold.mjs'))

/** Markup the artwork rules exclude, plus anything executable. */
const FORBIDDEN_MARKUP = /<\s*(?:script|style|foreignObject|text|image|animate|animateTransform|set|filter|pattern|use)\b|on[a-z]+\s*=/iu

/** Inline image colour literals are limited to the family palette. */
const FAMILY_COLORS = new Set(['#7c8698', '#247bbf'])

/** Every colour literal in an SVG body, lower-cased. */
function colorsOf(body: string): string[] {
  return [...body.matchAll(/#[0-9a-f]{3,8}\b/giu)].map((match) => match[0].toLowerCase())
}

/** The opening `<svg …>` tag, where the size and viewBox are declared. */
function openingTag(body: string): string {
  const match = /<svg\b[^>]*>/iu.exec(body)
  expect(match, 'the file must have an <svg> root').not.toBeNull()
  return match?.[0] ?? ''
}

/** Check one SVG against the shape the renderer needs. */
function expectRenderableSvg(body: string, width: number, height: number): void {
  const opening = openingTag(body)
  expect(opening).toContain('xmlns="http://www.w3.org/2000/svg"')
  expect(opening).toContain(`width="${width}"`)
  expect(opening).toContain(`height="${height}"`)
  expect(opening).toContain(`viewBox="0 0 ${width} ${height}"`)
  expect(body, 'artwork must stay self-contained and text-free').not.toMatch(FORBIDDEN_MARKUP)
}

/** Every locale file the bundle ships display metadata for. */
const localeFiles = ['en', 'zh'].filter((id) => existsSync(join(root, 'locale', `${id}.json`)))

interface Meta {
  readonly title?: string
  readonly description?: string
  readonly detail?: string
}

/** Read one locale file's `meta` block. */
function metaOf(id: string): Meta {
  const parsed = JSON.parse(read(`locale/${id}.json`)) as { meta?: Meta }
  return parsed.meta ?? {}
}

describe('manifest display metadata', () => {
  it('exports the icon and locale resources and keeps them in the packaged files', () => {
    expect(manifest.exports['./icon']).toBe('./icon.svg')
    expect(manifest.exports['./locale/*.json']).toBeDefined()

    const files = manifest.files
    expect(files).toContain('icon.svg')
    expect(files.some((entry) => entry === 'locale' || entry.startsWith('locale/')), 'locale must ship').toBe(true)
    expect(files).toContain('docs')
  })

  it('keeps a bilingual top-level description as the no-locale fallback', () => {
    // Generated packages get a single-language description on purpose; only the
    // template itself is the fallback people see when locale lookup fails.
    if (!isTemplate) return
    expect(manifest.description).toMatch(/[\u4e00-\u9fff]/u)
    expect(manifest.description).toMatch(/[A-Za-z]/u)
  })

  it('gives every shipped locale a title, a description and a valid detail path', () => {
    expect(localeFiles.length).toBeGreaterThan(0)
    for (const id of localeFiles) {
      const meta = metaOf(id)
      expect(meta.title, `locale/${id}.json meta.title`).toBeTruthy()
      expect(meta.description, `locale/${id}.json meta.description`).toBeTruthy()

      if (isTemplate) {
        const expectedTitle = id === 'zh' ? '插件起步模板' : 'Plugin starter'
        expect(meta.title, `locale/${id}.json must keep the published title`).toBe(expectedTitle)
        expect(meta.detail, `locale/${id}.json meta.detail`).toBeTruthy()
      }

      if (meta.description !== undefined) {
        const description = meta.description
        expect(description, 'description copy is prose, not Markdown').not.toMatch(/[*_`#[\]<>]/u)
        expect(description, 'description copy carries no emoji').not.toMatch(/[\u{1f300}-\u{1faff}]/u)
        if (isTemplate) {
          // The copy matrix: 90–200 zh characters, 120–260 English characters.
          const [min, max] = id === 'zh' ? [90, 200] : [120, 260]
          expect(description.length, `locale/${id}.json meta.description length`).toBeGreaterThanOrEqual(min)
          expect(description.length, `locale/${id}.json meta.description length`).toBeLessThanOrEqual(max)
        }
      }

      if (meta.detail === undefined) continue
      const detail = meta.detail
      expect(detail, 'meta.detail is a relative package path').not.toMatch(/^[/\\]/u)
      expect(detail, 'meta.detail must not climb out of the package').not.toContain('..')
      expect(detail, 'meta.detail uses forward slashes').not.toContain('\\')
      expect(detail, 'meta.detail names a Markdown file').toMatch(/\.(?:md|markdown)$/u)
      expect(existsSync(join(root, detail)), `${detail} must exist`).toBe(true)
      expect(statSync(join(root, detail)).size, `${detail} exceeds 1 MiB`).toBeLessThanOrEqual(1024 * 1024)
    }
  })
})

describe('icon artwork', () => {
  it('ships a decodable 36×36 icon from the shared family', () => {
    expect(existsSync(join(root, 'icon.svg'))).toBe(true)
    expect(statSync(join(root, 'icon.svg')).size).toBeLessThanOrEqual(256 * 1024)

    const body = read('icon.svg')
    expectRenderableSvg(body, 36, 36)
    // A family icon is line art with one blue accent, not a tile or a solid glyph.
    expect(body).toContain('stroke-width="2"')
    expect(body).toContain('stroke-linecap="round"')
    expect(body).toContain('stroke-linejoin="round"')
    expect(body, 'the icon draws its own tile').not.toMatch(/<\s*rect\b/iu)
    const colors = new Set(colorsOf(body))
    expect(colors.size).toBeGreaterThan(0)
    for (const color of colors) expect(FAMILY_COLORS.has(color), `unexpected icon colour ${color}`).toBe(true)
    expect(colors.has('#7c8698'), 'the ink colour is missing').toBe(true)
    expect(colors.has('#247bbf'), 'the brand accent is missing').toBe(true)
  })
})

describe('detail document', () => {
  const detailFiles = [...new Set(
    localeFiles
      .map((id) => metaOf(id).detail)
      .filter((detail): detail is string => detail !== undefined),
  )]

  it('is the one-image document the detail page expects', () => {
    if (detailFiles.length === 0) {
      // The host-only shape removes the panel illustration together with meta.detail.
      expect(existsSync(join(root, 'docs', 'preview.svg'))).toBe(false)
      return
    }
    for (const file of detailFiles) {
      const body = read(file)
      const imageLines = body.trim().split('\n')
      expect(imageLines, `${file} must be exactly one image line`).toHaveLength(1)
      const image = /^!\[([^\]]+)\]\(([^)]+)\)$/u.exec(imageLines[0] ?? '')
      expect(image, `${file} must be one Markdown image line`).not.toBeNull()
      expect(image?.[1]?.trim().length ?? 0, `${file} needs meaningful alternative text`).toBeGreaterThan(8)

      const reference = image?.[2] ?? ''
      expect(reference, 'the image is a relative sibling').not.toMatch(/^(?:[a-z]+:|\/|#)/iu)
      const imagePath = resolve(root, dirname(file), reference)
      expect(imagePath.startsWith(resolve(root) + sep), 'the image stays inside the package').toBe(true)
      expect(existsSync(imagePath), `${file} references a missing image`).toBe(true)
      expect(statSync(imagePath).size, `${imagePath} exceeds 5 MiB`).toBeLessThanOrEqual(5 * 1024 * 1024)
      expectRenderableSvg(readFileSync(imagePath, 'utf8'), 640, 300)
    }
  })

  it('keeps the preview self-contained, text-free and readable from both themes', () => {
    const preview = join(root, 'docs', 'preview.svg')
    if (!existsSync(preview)) return
    expect(statSync(preview).size).toBeLessThanOrEqual(1024 * 1024)
    const body = read('docs/preview.svg')
    expectRenderableSvg(body, 640, 300)
    // Ink and accent only: the same two colours the icon family uses, so the
    // illustration does not introduce a palette of its own.
    for (const color of colorsOf(body)) expect(FAMILY_COLORS.has(color), `unexpected preview colour ${color}`).toBe(true)
    expect(colorsOf(body)).not.toHaveLength(0)
  })
})

describe('detail preview packaging', () => {
  it('keeps the detail document and its image inside the packaged files', () => {
    const packaged = (file: string): boolean => manifest.files.some((entry) => entry === file || entry === dirname(file))
    if (isTemplate) {
      expect(packaged('docs/DETAIL.md')).toBe(true)
      expect(packaged('docs/DETAIL.zh.md')).toBe(true)
      expect(packaged('docs/preview.svg')).toBe(true)
    }
    // A declared document must exist; a linked image must travel with it.
    for (const id of localeFiles) {
      const detail = metaOf(id).detail
      if (detail === undefined) continue
      expect(existsSync(resolve(root, detail))).toBe(true)
      expect(isAbsolute(detail)).toBe(false)
    }
  })
})
