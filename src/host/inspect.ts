/**
 * Contract inspection for an installed plugin package.
 *
 * Why this exists: the four failures that cost a plugin author the most time are all
 * silent — a bundle id that does not match the package name mounts nothing (#1), an
 * unquoted scoped name in the patch kills the boot (#2), a missing export falls back
 * to default artwork (#29), and locale metadata that never shipped leaves the manager
 * showing the package name. The display resources it reads add two more silent
 * failures: an icon that does not decode renders the default artwork, and a detail
 * document that is missing, oversized or malformed replaces the README fallback with
 * a "Retry" error. The platform reports none of them; `dsh plugin add` parses the
 * patch but cannot know what the browser bundle will register.
 *
 * The checks read the *installed* package, so this runs against the real copy a profile
 * mounted, not against the repository it came from. Every check is independent and
 * never throws: a broken package still produces a report that says what broke.
 *
 * @module @jiyr0119/dsh-plugin-starter/host/inspect
 */
import { existsSync, readdirSync, readFileSync, realpathSync, statSync } from 'node:fs'
import { basename, dirname, join, resolve, sep } from 'node:path'
import type { ContractFinding, ContractReport, InstalledList, InstalledPlugin } from '../shared'

/** How far up from a module location to look for the package root. */
const MAX_ROOT_WALK = 8

/** Size limit the Plugin Manager enforces on an icon (`pluginManager` icon bytes). */
const ICON_MAX_BYTES = 256 * 1024

/** Size limit on a detail document (`pluginManager.detailMaxBytes`, 1 MiB default). */
const DETAIL_MAX_BYTES = 1024 * 1024

/** Size limit on one detail image (`pluginManager.detailImageMaxBytes`, 5 MiB default). */
const DETAIL_IMAGE_MAX_BYTES = 5 * 1024 * 1024

/**
 * Find the package root that owns a module path.
 * @param from - absolute file path (usually `import.meta.url`-derived).
 * @returns the nearest ancestor holding a `package.json`, or null.
 */
export function findPackageRoot(from: string): string | null {
  let dir = resolve(from)
  for (let step = 0; step < MAX_ROOT_WALK; step += 1) {
    if (existsSync(join(dir, 'package.json'))) return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
  return null
}

/** Read a file, returning null instead of throwing. */
function readOrNull(file: string): string | null {
  try {
    return readFileSync(file, 'utf8')
  } catch {
    return null
  }
}

/** True when a path exists and is a regular file. */
function isFile(file: string): boolean {
  try {
    return statSync(file).isFile()
  } catch {
    return false
  }
}

/** One finding helper; keeps the checks below readable. */
function finding(id: string, level: ContractFinding['level'], detail: string, fix?: string): ContractFinding {
  return fix === undefined ? { id, level, detail } : { id, level, detail, fix }
}

/** The minimum shape this module reads from `package.json`. */
interface Manifest {
  name?: unknown
  exports?: unknown
  files?: unknown
  engines?: unknown
  icon?: unknown
  dsh?: { bundle?: { patch?: unknown }, client?: unknown }
}

/** Read and shape-check `package.json`. */
function readManifest(root: string): { manifest: Manifest | null, problem?: string } {
  const text = readOrNull(join(root, 'package.json'))
  if (text === null) return { manifest: null, problem: 'package.json is not readable' }
  try {
    const parsed: unknown = JSON.parse(text)
    if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return { manifest: null, problem: 'package.json is not an object' }
    }
    return { manifest: parsed as Manifest }
  } catch {
    return { manifest: null, problem: 'package.json is not valid JSON' }
  }
}

/** The `id` the client bundle registers itself under. */
function bundleId(root: string): { id: string | null, problem?: string } {
  const text = readOrNull(join(root, 'lib/client.js'))
  if (text === null) return { id: null, problem: 'lib/client.js is missing (run the build)' }
  const match = /__ModuleLoader__\.load\(\{\s*id:\s*"([^"]+)"/u.exec(text)
  if (match === null) return { id: null, problem: 'lib/client.js does not register a module id' }
  return { id: match[1] ?? null }
}

/**
 * Resolve one `exports` entry to the file it ultimately names.
 *
 * A package-root plugin commonly declares the conditional form
 * (`{ types, default }`); treating anything but a string as "not declared" reported a
 * false failure for the plugin's own client bundle.
 *
 * @param value - the `exports` entry.
 * @returns the first usable file path, or null when the entry declares none.
 */
function exportTarget(value: unknown): string | null {
  if (typeof value === 'string') return value
  if (value === null || typeof value !== 'object' || Array.isArray(value)) return null
  const conditions = value as Record<string, unknown>
  for (const condition of ['default', 'import', 'require']) {
    const candidate = conditions[condition]
    if (typeof candidate === 'string') return candidate
  }
  return null
}

/** Read a file as bytes, returning null instead of throwing. */
function readBytes(file: string): Buffer | null {
  try {
    return readFileSync(file)
  } catch {
    return null
  }
}

/** File size in bytes, or null when it cannot be read. */
function sizeOf(file: string): number | null {
  try {
    return statSync(file).size
  } catch {
    return null
  }
}

/**
 * Resolve a manifest path inside the package root.
 *
 * The lexical check alone is not enough: a file that resolves inside the package can
 * still be a symlink to a file anywhere on disk, and the platform tells plugin authors
 * that links leaving the package are rejected. Compare real paths when the target
 * exists, so such a link is reported instead of silently inspected.
 *
 * @param root - package directory.
 * @param target - relative path from the manifest.
 * @returns the absolute path, or null when it escapes the package.
 */
function insidePackage(root: string, target: string): string | null {
  return containedPath(root, resolve(root, target.replace(/^\.\//u, '')))
}

/**
 * True when `child` is `parent` or sits underneath it.
 * @param parent - absolute directory.
 * @param child - absolute path.
 * @returns whether the child is contained.
 */
function within(parent: string, child: string): boolean {
  return child === parent || child.startsWith(`${parent}${sep}`)
}

/**
 * Require an absolute path to stay inside the package, following symlinks.
 * @param root - package directory.
 * @param absolute - absolute target path.
 * @returns the path, or null when it is outside the package or a link escapes it.
 */
function containedPath(root: string, absolute: string): string | null {
  const base = resolve(root)
  const target = resolve(absolute)
  if (!within(base, target)) return null
  if (!existsSync(target)) return target
  let realBase = base
  try {
    realBase = realpathSync(base)
  } catch {
    // The package root itself is expected to exist; keep the lexical root if it does not.
  }
  try {
    return within(realBase, realpathSync(target)) ? target : null
  } catch {
    return null
  }
}

/** Accepted image formats. */
type ImageFormat = 'SVG' | 'PNG' | 'JPEG' | 'WebP'

/** The result of structurally decoding one image file. */
interface ImageInspection {
  /** Magic-byte format that was recognised. */
  readonly format: ImageFormat
  /** Why the bytes are not a complete, well-formed image of that format, if they are not. */
  readonly problem: string | null
}

/** The namespace a standalone SVG file must declare. */
const SVG_NAMESPACE = 'http://www.w3.org/2000/svg'

/** The eight bytes every PNG starts with. */
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const

/**
 * Elements that run code or load another document. The Plugin Manager renders the file
 * in its own surface, so executable content is a failure rather than a style choice.
 */
const FORBIDDEN_SVG_ELEMENTS = new Set(['script', 'foreignobject', 'iframe', 'embed', 'object', 'audio', 'video', 'canvas'])

/** Four numbers, comma- or whitespace-separated. */
const VIEW_BOX = /^\s*-?(?:\d+\.?\d*|\.\d+)(?:\s*,\s*|\s+)-?(?:\d+\.?\d*|\.\d+)(?:\s*,\s*|\s+)-?(?:\d+\.?\d*|\.\d+)(?:\s*,\s*|\s+)-?(?:\d+\.?\d*|\.\d+)\s*$/u

/** A positive CSS length. */
const LENGTH = /^(?:\d+\.?\d*|\.\d+)(?:px|pt|pc|mm|cm|in|em|ex|%)?$/u

/**
 * Decode UTF-8, rejecting malformed byte sequences instead of replacing them.
 * @param bytes - file contents.
 * @returns the text, or null when the bytes are not valid UTF-8.
 */
function decodeUtf8(bytes: Buffer): string | null {
  try {
    return new TextDecoder('utf-8', { fatal: true }).decode(bytes)
  } catch {
    return null
  }
}

/**
 * True when every `&` in a text node starts a well-formed XML entity reference.
 * @param text - character data between tags.
 * @returns whether the text is safe to parse.
 */
function entitiesOk(text: string): boolean {
  for (let index = text.indexOf('&'); index !== -1; index = text.indexOf('&', index + 1)) {
    if (!/^(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-f]+);/iu.test(text.slice(index + 1))) return false
  }
  return true
}

/**
 * Check the root element: it must be `<svg>` in the SVG namespace with a usable size.
 * @param local - local element name.
 * @param attrs - the root element's attributes.
 * @param fullName - the element name as written, possibly namespace-prefixed.
 * @returns the problem, or null when the root is a usable SVG root.
 */
function svgRootProblem(local: string, attrs: Map<string, string>, fullName: string): string | null {
  if (local.toLowerCase() !== 'svg') return `root element is <${local}>, not <svg>`
  const prefix = fullName.includes(':') ? fullName.slice(0, fullName.indexOf(':')) : ''
  const namespace = prefix === '' ? attrs.get('xmlns') : attrs.get(`xmlns:${prefix}`)
  if (namespace !== SVG_NAMESPACE) return 'does not declare the SVG namespace'
  const viewBox = attrs.get('viewBox')
  if (viewBox !== undefined) return VIEW_BOX.test(viewBox) ? null : 'has a viewBox that is not four numbers'
  const width = attrs.get('width')
  const height = attrs.get('height')
  if (width === undefined || height === undefined) return 'has no intrinsic size (viewBox or width and height)'
  if (!LENGTH.test(width) || !LENGTH.test(height)) return 'has a width/height that is not a length'
  if (!(Number.parseFloat(width) > 0) || !(Number.parseFloat(height) > 0)) return 'has a zero or negative width/height'
  return null
}

/**
 * Parse an XML document strictly enough to know a renderer can decode it: balanced
 * tags with quoted attributes, one `<svg>` root, no executable content, and a size.
 *
 * A regex for `<svg` is what let a truncated file pass as "decodable"; the point of
 * this pass is that a half-written SVG fails here instead of rendering the default
 * artwork in the Plugin Manager.
 *
 * @param text - the whole document, UTF-8 decoded.
 * @returns the problem, or null when the document is a well-formed SVG.
 */
function scanSvg(text: string): string | null {
  const body = text.replace(/^\uFEFF/u, '')
  const stack: string[] = []
  let rootSeen = false
  let rootChecked = false
  let index = 0
  while (index < body.length) {
    const lt = body.indexOf('<', index)
    const chunk = lt === -1 ? body.slice(index) : body.slice(index, lt)
    if (chunk.trim().length > 0) {
      if (stack.length === 0) return 'has text outside the root element'
      if (!entitiesOk(chunk)) return 'has an unescaped & in text'
    }
    if (lt === -1) break
    index = lt
    if (body.startsWith('<!--', index)) {
      const end = body.indexOf('-->', index + 4)
      if (end === -1) return 'has an unterminated comment'
      index = end + 3
      continue
    }
    if (body.startsWith('<![CDATA[', index)) {
      if (stack.length === 0) return 'has CDATA outside the root element'
      const end = body.indexOf(']]>', index + 9)
      if (end === -1) return 'has unterminated CDATA'
      index = end + 3
      continue
    }
    if (/^<!doctype/iu.test(body.slice(index, index + 9))) {
      if (rootSeen) return 'has a DOCTYPE after the root element'
      let cursor = index + 9
      let subset = false
      while (cursor < body.length) {
        const char = body[cursor]
        if (char === '[') subset = true
        else if (char === ']') subset = false
        else if (char === '>' && !subset) break
        cursor += 1
      }
      if (cursor >= body.length) return 'has an unterminated DOCTYPE'
      index = cursor + 1
      continue
    }
    if (body.startsWith('<?', index)) {
      const end = body.indexOf('?>', index + 2)
      if (end === -1) return 'has an unterminated processing instruction'
      index = end + 2
      continue
    }
    if (body.startsWith('</', index)) {
      const end = body.indexOf('>', index + 2)
      if (end === -1) return 'has an unterminated closing tag'
      const name = body.slice(index + 2, end).trim()
      if (!/^[A-Za-z_][\w:.-]*$/u.test(name)) return 'has a malformed closing tag'
      const open = stack.pop()
      if (open === undefined) return `closes </${name}> without an open element`
      if (open !== name) return `closes <${open}> with </${name}>`
      index = end + 1
      continue
    }
    // An opening tag: find its `>` while respecting quoted attribute values.
    let cursor = index + 1
    let quote: string | null = null
    while (cursor < body.length) {
      const char = body[cursor] ?? ''
      if (quote === null) {
        if (char === '"' || char === "'") quote = char
        else if (char === '>') break
        else if (char === '<') return 'has an unescaped < inside a tag'
      } else if (char === quote) {
        quote = null
      }
      cursor += 1
    }
    if (cursor >= body.length) return 'has an unterminated tag'
    let raw = body.slice(index + 1, cursor).trim()
    const selfClosing = raw.endsWith('/')
    if (selfClosing) raw = raw.slice(0, -1).trimEnd()
    const nameMatch = /^([A-Za-z_][\w:.-]*)/u.exec(raw)
    if (nameMatch === null) return 'has a malformed opening tag'
    const name = nameMatch[1] ?? ''
    const local = name.includes(':') ? name.slice(name.indexOf(':') + 1) : name
    if (stack.length === 0) {
      if (rootSeen) return 'has more than one root element'
      rootSeen = true
    }
    if (FORBIDDEN_SVG_ELEMENTS.has(local.toLowerCase())) return `contains <${local}>, which is not allowed in an icon`
    const attrs = new Map<string, string>()
    let rest = raw.slice(nameMatch[0].length).replace(/^\s+/u, '')
    while (rest.length > 0) {
      const attrName = /^([A-Za-z_:][\w:.-]*)/u.exec(rest)
      if (attrName === null) return `has a malformed attribute in <${local}>`
      const key = attrName[1] ?? ''
      rest = rest.slice(attrName[0].length).replace(/^\s*/u, '')
      if (!rest.startsWith('=')) return `has a valueless attribute "${key}"`
      rest = rest.slice(1).replace(/^\s*/u, '')
      const quoteChar = rest[0]
      if (quoteChar !== '"' && quoteChar !== "'") return `has an unquoted attribute "${key}"`
      const close = rest.indexOf(quoteChar, 1)
      if (close === -1) return `has an unterminated attribute "${key}"`
      if (attrs.has(key)) return `repeats the attribute "${key}"`
      attrs.set(key, rest.slice(1, close))
      rest = rest.slice(close + 1).replace(/^\s+/u, '')
    }
    for (const [key, value] of attrs) {
      if (/^on/iu.test(key)) return `has an event handler attribute "${key}"`
      if ((key === 'href' || key === 'xlink:href') && !/^(?:#|data:)/iu.test(value)) return 'links to an external resource'
    }
    if (stack.length === 0 && !rootChecked) {
      rootChecked = true
      const problem = svgRootProblem(local, attrs, name)
      if (problem !== null) return problem
    }
    if (!selfClosing) stack.push(name)
    index = cursor + 1
  }
  if (!rootSeen || !rootChecked) return 'is not an SVG document'
  if (stack.length > 0) return `leaves <${stack[stack.length - 1] ?? ''}> unclosed`
  return null
}

/** Lazily built CRC-32 table (the polynomial PNG chunks use). */
let crcTable: Uint32Array | null = null

/**
 * CRC-32 of a byte range.
 * @param bytes - file contents.
 * @param start - first byte (inclusive).
 * @param end - last byte (exclusive).
 * @returns the unsigned CRC.
 */
function crc32(bytes: Buffer, start: number, end: number): number {
  if (crcTable === null) {
    crcTable = new Uint32Array(256)
    for (let n = 0; n < 256; n += 1) {
      let c = n
      for (let k = 0; k < 8; k += 1) c = (c & 1) !== 0 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
      crcTable[n] = c >>> 0
    }
  }
  let crc = 0xffffffff
  for (let index = start; index < end; index += 1) {
    crc = ((crcTable[(crc ^ (bytes[index] ?? 0)) & 0xff] ?? 0) ^ (crc >>> 8)) >>> 0
  }
  return (crc ^ 0xffffffff) >>> 0
}

/**
 * Walk a PNG's chunks: signature, IHDR first, CRC per chunk, IDAT present, IEND last.
 * @param bytes - file contents.
 * @returns the problem, or null for a complete PNG.
 */
function pngProblem(bytes: Buffer): string | null {
  if (bytes.length < 8 || !PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return 'is not a PNG file'
  if (bytes.length < 8 + 25 + 12) return 'is a truncated PNG'
  let offset = 8
  let sawHeader = false
  let sawData = false
  while (offset < bytes.length) {
    if (offset + 12 > bytes.length) return 'ends in the middle of a PNG chunk'
    const length = bytes.readUInt32BE(offset)
    const type = bytes.toString('ascii', offset + 4, offset + 8)
    const end = offset + 12 + length
    if (length > 0x7fffffff || end > bytes.length) return 'ends before its PNG chunk does'
    if (!/^[A-Za-z]{4}$/u.test(type)) return 'has a malformed PNG chunk type'
    if (crc32(bytes, offset + 4, end - 4) !== bytes.readUInt32BE(end - 4)) return `has a bad CRC in its ${type} chunk`
    if (!sawHeader) {
      if (type !== 'IHDR' || length !== 13) return 'does not start with a PNG IHDR header'
      sawHeader = true
      if (bytes.readUInt32BE(offset + 8) === 0 || bytes.readUInt32BE(offset + 12) === 0) return 'declares a zero PNG width or height'
    } else if (type === 'IDAT') {
      sawData = true
    } else if (type === 'IEND') {
      if (length !== 0) return 'has a non-empty PNG IEND chunk'
      if (end !== bytes.length) return 'has trailing bytes after its PNG IEND chunk'
      return sawData ? null : 'has no PNG image data'
    }
    offset = end
  }
  return 'has no PNG IEND chunk'
}

/**
 * Walk a JPEG's marker segments: SOI, a frame header with dimensions, EOI last.
 * @param bytes - file contents.
 * @returns the problem, or null for a complete JPEG.
 */
function jpegProblem(bytes: Buffer): string | null {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 'is not a JPEG file'
  let offset = 2
  let dimensions = false
  while (offset < bytes.length) {
    if (bytes[offset] !== 0xff) return 'has a malformed JPEG marker'
    while (bytes[offset] === 0xff) offset += 1
    const marker = bytes[offset]
    if (marker === undefined) return 'ends inside a JPEG marker'
    offset += 1
    if (marker === 0xd9) {
      if (!dimensions) return 'has no JPEG frame header'
      return offset === bytes.length ? null : 'has trailing bytes after its JPEG end marker'
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) continue
    if (offset + 2 > bytes.length) return 'ends before a JPEG segment length'
    const length = bytes.readUInt16BE(offset)
    if (length < 2 || offset + length > bytes.length) return 'ends before a JPEG segment does'
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      if (length < 7) return 'has a truncated JPEG frame header'
      if (bytes.readUInt16BE(offset + 3) === 0 || bytes.readUInt16BE(offset + 5) === 0) return 'declares a zero JPEG width or height'
      dimensions = true
    }
    offset += length
    if (marker === 0xda) {
      // Entropy-coded data follows until the next real marker. `0xFF00` is a stuffed
      // data byte and `0xFFD0`-`0xFFD7` are restart markers: both belong to the scan.
      while (offset < bytes.length - 1) {
        if (bytes[offset] === 0xff) {
          const next = bytes[offset + 1]
          if (next !== undefined && next !== 0x00 && (next < 0xd0 || next > 0xd7)) break
        }
        offset += 1
      }
      if (offset >= bytes.length - 1) return 'has no JPEG end marker'
    }
  }
  return 'has no JPEG end marker'
}

/**
 * Check the payload of a WebP image chunk (VP8, VP8L or VP8X).
 * @param type - the chunk fourcc.
 * @param bytes - file contents.
 * @param start - payload start offset.
 * @param size - payload size.
 * @returns the problem, or null.
 */
function webpChunkProblem(type: string, bytes: Buffer, start: number, size: number): string | null {
  if (type === 'VP8X') return size === 10 ? null : 'has a malformed WebP extended header'
  if (type === 'VP8L') {
    if (size < 5 || bytes[start] !== 0x2f) return 'has a malformed WebP lossless header'
    return null
  }
  if (size < 10) return 'has a truncated WebP lossy header'
  if (((bytes[start] ?? 0) & 1) !== 0) return 'is not a WebP key frame'
  if (bytes[start + 3] !== 0x9d || bytes[start + 4] !== 0x01 || bytes[start + 5] !== 0x2a) return 'has a malformed WebP lossy header'
  const width = bytes.readUInt16LE(start + 6) & 0x3fff
  const height = bytes.readUInt16LE(start + 8) & 0x3fff
  return width > 0 && height > 0 ? null : 'declares a zero WebP width or height'
}

/**
 * Walk a RIFF/WebP container: its size field, chunk sizes and one image chunk.
 * @param bytes - file contents.
 * @returns the problem, or null for a complete WebP.
 */
function webpProblem(bytes: Buffer): string | null {
  if (bytes.length < 12 || bytes.toString('ascii', 0, 4) !== 'RIFF' || bytes.toString('ascii', 8, 12) !== 'WEBP') return 'is not a WebP file'
  if (bytes.readUInt32LE(4) + 8 !== bytes.length) return 'is a truncated or padded WebP file'
  let offset = 12
  let image = false
  while (offset < bytes.length) {
    if (offset + 8 > bytes.length) return 'ends in the middle of a WebP chunk'
    const type = bytes.toString('ascii', offset, offset + 4)
    const size = bytes.readUInt32LE(offset + 4)
    const end = offset + 8 + size
    if (end > bytes.length) return 'ends before its WebP chunk does'
    if (type === 'VP8 ' || type === 'VP8L' || type === 'VP8X') {
      const problem = webpChunkProblem(type, bytes, offset + 8, size)
      if (problem !== null) return problem
      image = true
    }
    offset = end + (size % 2)
  }
  return image ? null : 'has no WebP image chunk'
}

/**
 * Structurally decode an image: magic bytes identify the format, then a format-specific
 * pass proves the file is complete and well-formed instead of merely starting with the
 * right bytes. This is what "the image decodes" is checked to mean.
 * @param bytes - file contents.
 * @returns the recognised format and any decode problem, or null when unrecognised.
 */
function inspectImage(bytes: Buffer | null): ImageInspection | null {
  if (bytes === null || bytes.length < 4) return null
  if (PNG_SIGNATURE.every((byte, index) => bytes[index] === byte)) return { format: 'PNG', problem: pngProblem(bytes) }
  if (bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) return { format: 'JPEG', problem: jpegProblem(bytes) }
  if (bytes.length >= 12 && bytes.toString('ascii', 0, 4) === 'RIFF' && bytes.toString('ascii', 8, 12) === 'WEBP') return { format: 'WebP', problem: webpProblem(bytes) }
  const text = decodeUtf8(bytes)
  if (text === null) return null
  if (!text.replace(/^\uFEFF/u, '').trimStart().startsWith('<')) return null
  return { format: 'SVG', problem: scanSvg(text) }
}

/** Compact file size for a finding detail. */
function kib(bytes: number): string {
  return `${Math.max(1, Math.round(bytes / 1024))} KiB`
}

/**
 * Check the icon the Plugin Manager loads without activating the plugin.
 *
 * The manifest may name it with a top-level `icon` (which takes priority) or the
 * `./icon` export. An accepted filename is not proof the bytes render, so the check
 * reads the file and identifies the format.
 *
 * @param root - package root.
 * @param manifest - parsed manifest.
 * @param exportsMap - the manifest's `exports` object.
 * @returns the finding for `display.icon`.
 */
function checkIcon(root: string, manifest: Manifest, exportsMap: Record<string, unknown>): ContractFinding {
  const topLevel = typeof manifest.icon === 'string' && manifest.icon.length > 0 ? manifest.icon : null
  // `./icon` may be a condition map (`{ default, import }`), the same shape most
  // package-root plugins use for `./client`; only a missing target is "not exported".
  const exported = exportTarget(exportsMap['./icon'])
  const declared = topLevel ?? exported
  if (declared === null) {
    return finding('display.icon', 'warn', 'no icon is exported; Plugin Manager draws its default artwork', 'export ./icon with a 36x36 self-contained image')
  }
  const file = insidePackage(root, declared)
  if (file === null) return finding('display.icon', 'fail', `${declared} resolves outside the package`, 'keep the icon inside the package')
  if (!isFile(file)) return finding('display.icon', 'fail', `${declared} is missing`, 'ship the icon and list it in files')
  const size = sizeOf(file) ?? 0
  if (size > ICON_MAX_BYTES) {
    return finding('display.icon', 'fail', `${declared} is ${kib(size)}, over the 256 KiB limit`, 'compress or simplify the icon')
  }
  const bytes = readBytes(file)
  const inspection = inspectImage(bytes)
  if (inspection === null) {
    return finding('display.icon', 'fail', `${declared} does not decode as SVG, PNG, JPEG or WebP`, 'replace the icon with a decodable image')
  }
  if (inspection.problem !== null) {
    return finding('display.icon', 'fail', `${declared} is a malformed ${inspection.format}: it ${inspection.problem}`, 'replace the icon with a complete, well-formed image')
  }
  return finding('display.icon', 'pass', `${declared} (${inspection.format}, ${kib(size)})`)
}

/** The declared detail document of one locale. */
interface DetailDocument {
  /** Locale id that declares it. */
  readonly locale: string
  /** Path as written in `meta.detail`. */
  readonly path: string
}

/** One locale file found under `locale/`. */
interface LocaleFile {
  /** Locale id (file name without `.json`). */
  readonly id: string
  /** Its parsed `meta` object, or null when the file is unreadable or has none. */
  readonly meta: Record<string, unknown> | null
}

/**
 * Read every declared locale under `locale/`, not just the two this starter ships:
 * a plugin with eight locales must have all eight checked.
 * @param root - package root.
 * @returns the locale files in id order; empty when the directory is unreadable.
 */
function readLocaleFiles(root: string): LocaleFile[] {
  const dir = join(root, 'locale')
  let names: string[] = []
  try {
    names = readdirSync(dir).filter((name) => name.endsWith('.json')).sort()
  } catch {
    return []
  }
  const files: LocaleFile[] = []
  for (const name of names) {
    const id = name.slice(0, -'.json'.length)
    const text = readOrNull(join(dir, name))
    if (text === null) {
      files.push({ id, meta: null })
      continue
    }
    try {
      const parsed: unknown = JSON.parse(text)
      const raw = parsed !== null && typeof parsed === 'object' ? (parsed as { meta?: unknown }).meta : null
      const meta = raw !== null && typeof raw === 'object' && !Array.isArray(raw) ? raw as Record<string, unknown> : null
      files.push({ id, meta })
    } catch {
      files.push({ id, meta: null })
    }
  }
  return files
}

/**
 * Check the detail document and its single feature image.
 *
 * `meta.detail` is optional (the details page falls back to the README), but once a
 * locale declares it the named file must exist: a malformed path or a missing file
 * shows a failure with Retry instead of that fallback. The document itself should be
 * exactly one image line, with the image beside it.
 *
 * @param root - package root.
 * @returns the finding for `display.detail`.
 */
function checkDetail(root: string): ContractFinding {
  const documents: DetailDocument[] = []
  for (const locale of readLocaleFiles(root)) {
    const detail = locale.meta?.detail
    if (typeof detail === 'string' && detail.length > 0) documents.push({ locale: locale.id, path: detail })
  }
  if (documents.length === 0) {
    return finding('display.detail', 'warn', 'no locale declares meta.detail; the details page falls back to the README', 'declare meta.detail and ship a one-image document under docs/')
  }

  const fatal: string[] = []
  const soft: string[] = []
  for (const document of documents) {
    const { path } = document
    if (!path.endsWith('.md') && !path.endsWith('.markdown')) {
      fatal.push(`${document.locale}: meta.detail must end in .md or .markdown`)
      continue
    }
    if (path.startsWith('/') || path.includes('\\') || /(?:^|\/)\.\.(?:\/|$)/u.test(path)) {
      fatal.push(`${document.locale}: ${path} is not a package-relative path`)
      continue
    }
    const file = insidePackage(root, path)
    if (file === null) {
      fatal.push(`${document.locale}: ${path} escapes the package`)
      continue
    }
    if (!isFile(file)) {
      fatal.push(`${document.locale}: ${path} is missing`)
      continue
    }
    const size = sizeOf(file) ?? 0
    if (size > DETAIL_MAX_BYTES) fatal.push(`${document.locale}: ${path} is over 1 MiB`)

    const body = readOrNull(file) ?? ''
    // "Exactly one image line" means the document is one non-blank line and that line
    // is a Markdown image: prose beside the image, or a blank-line layout, is not the
    // one-image document the details page expects.
    const lines = body.split(/\r?\n/u).map((line) => line.trim()).filter((line) => line.length > 0)
    if (lines.length !== 1) {
      soft.push(`${document.locale}: ${path} has ${lines.length} non-empty lines (expected one image line)`)
      continue
    }
    const imageLine = /^!\[([^\]]*)\]\(([^)\s]+)\)$/u.exec(lines[0] ?? '')
    if (imageLine === null) {
      soft.push(`${document.locale}: ${path} is not exactly one Markdown image line`)
      continue
    }
    const alt = imageLine[1] ?? ''
    if (alt.trim().length === 0) soft.push(`${document.locale}: ${path} image has no alternative text`)
    const reference = imageLine[2] ?? ''
    if (/^(?:[a-z][a-z0-9+.-]*:|\/|#)/iu.test(reference)) {
      soft.push(`${document.locale}: ${path} image must be a relative package file`)
      continue
    }
    const image = containedPath(root, resolve(dirname(file), reference))
    if (image === null) {
      // A link or `..` that leaves the package is a packaging violation, not a
      // cosmetic warning: the image will not ship with the installed copy.
      fatal.push(`${document.locale}: ${path} references an image outside the package (${reference})`)
      continue
    }
    if (!isFile(image)) {
      soft.push(`${document.locale}: ${path} references a missing image (${reference})`)
      continue
    }
    const imageSize = sizeOf(image) ?? 0
    if (imageSize > DETAIL_IMAGE_MAX_BYTES) fatal.push(`${document.locale}: ${reference} is over 5 MiB`)
    const bytes = readBytes(image)
    const inspection = inspectImage(bytes)
    if (inspection === null) {
      fatal.push(`${document.locale}: ${reference} does not decode as SVG, PNG, JPEG or WebP`)
    } else if (inspection.problem !== null) {
      fatal.push(`${document.locale}: ${reference} is a malformed ${inspection.format}: it ${inspection.problem}`)
    }
  }

  const declared = documents.map((document) => document.path).join(', ')
  if (fatal.length > 0) {
    return finding('display.detail', 'fail', [...fatal, ...soft].join('; '), 'ship the declared document and its image, inside `files`')
  }
  if (soft.length > 0) {
    return finding('display.detail', 'warn', soft.join('; '), 'keep the document to one image line with alternative text and a relative image')
  }
  return finding('display.detail', 'pass', `${declared} with one image`)
}

/**
 * Check the installed package against the rules in `docs/checklist.md`.
 * @param root - package root to inspect.
 * @param now - ISO timestamp for the report (injected so tests are deterministic).
 * @returns findings in a fixed order; never throws.
 */
export function inspectPackage(root: string, now: string = new Date().toISOString()): ContractReport {
  const findings: ContractFinding[] = []
  const { manifest, problem } = readManifest(root)
  if (manifest === null) {
    return {
      checkedAt: now,
      package: '',
      root,
      findings: [finding('identity.manifest', 'fail', problem ?? 'package.json is not readable', 'restore package.json')],
    }
  }

  const name = typeof manifest.name === 'string' ? manifest.name : ''

  const hasClient = manifest.dsh?.client !== undefined

  // 1. The bundle id must equal the package name: a mismatch mounts nothing. A
  //    Host-only package has no browser bundle at all, so there is nothing to register.
  if (!hasClient) {
    findings.push(finding('identity.bundle-id', 'pass', 'host-only package: no browser bundle to register'))
  } else {
    const bundle = bundleId(root)
    if (bundle.problem !== undefined) {
      findings.push(finding('identity.bundle-id', 'fail', bundle.problem, 'run the package build'))
    } else {
      findings.push(bundle.id === name
        ? finding('identity.bundle-id', 'pass', `bundle id ${name}`)
        : finding('identity.bundle-id', 'fail', `bundle id "${bundle.id ?? ''}" ≠ name "${name}"`, 'point the bundler id at the package name'))
    }
  }

  // 2. The composition patch must exist, name this package, and quote the scope.
  const patchPath = manifest.dsh?.bundle?.patch
  if (typeof patchPath !== 'string' || patchPath.length === 0) {
    findings.push(finding('manifest.patch', 'fail', 'dsh.bundle.patch is not declared', 'declare ./cordis.patch.yml'))
  } else {
    const patchFile = join(root, patchPath.replace(/^\.\//u, ''))
    const patch = readOrNull(patchFile)
    if (patch === null) {
      findings.push(finding('manifest.patch', 'fail', `${patchPath} is missing`, 'ship the patch file'))
    } else if (/name:\s+@/u.test(patch)) {
      findings.push(finding('manifest.patch', 'fail', 'scoped name is unquoted in the patch', 'quote it: name: \'@scope/pkg\''))
    } else if (!patch.includes(`name: '${name}'`) && !patch.includes(`name: "${name}"`)) {
      findings.push(finding('manifest.patch', 'fail', `patch does not name ${name}`, 'name the package in the patch row'))
    } else {
      findings.push(finding('manifest.patch', 'pass', `${patchPath} names ${name}`))
    }
  }

  // 3. The exports the plugin manager reads without activating the plugin.
  const exportsMap = (manifest.exports !== null && typeof manifest.exports === 'object' ? manifest.exports : {}) as Record<string, unknown>
  const exportProblems: string[] = []
  const checkExport = (key: string, label: string): void => {
    const target = exportTarget(exportsMap[key])
    if (target === null) {
      exportProblems.push(`${key} is not declared`)
      return
    }
    const file = insidePackage(root, target)
    if (file === null) exportProblems.push(`${key} → ${target} resolves outside the package`)
    else if (!isFile(file)) exportProblems.push(`${key} → ${target} is missing`)
    void label
  }
  // A Host-only package legitimately has no browser bundle, so there is no `./client`
  // export to resolve; the locale and icon exports still decide what the manager shows.
  if (hasClient) checkExport('./client', 'client')
  checkExport('./icon', 'icon')
  if (exportsMap['./locale/*.json'] === undefined) exportProblems.push('./locale/*.json is not declared')
  else if (!isFile(join(root, 'locale/en.json'))) exportProblems.push('./locale/en.json is missing')
  findings.push(exportProblems.length === 0
    ? finding('manifest.exports', 'pass', `${hasClient ? 'client, ' : ''}icon and locale exports resolve`)
    : finding('manifest.exports', 'fail', exportProblems.join('; '), 'declare the exports and ship the files'))

  // 4. Declared `files` entries must exist: a missing one is a broken install.
  //    npm accepts globs (`locale/*.json` is the documented example), so an entry with
  //    a wildcard is not stat-ed literally — doing so reported a healthy package as broken.
  const files = Array.isArray(manifest.files) ? manifest.files.filter((entry): entry is string => typeof entry === 'string') : []
  const missingFiles = files.filter((entry) => !entry.includes('*') && !entry.startsWith('!') && !existsSync(join(root, entry)))
  findings.push(missingFiles.length === 0
    ? finding('manifest.files', 'pass', `${files.length} declared entries present`)
    : finding('manifest.files', 'fail', `missing: ${missingFiles.join(', ')}`, 'drop the entry or ship the file'))

  // 5. Locale metadata: without it the plugin manager falls back to the package name.
  //    Every declared locale is checked, not just the two this starter ships: a plugin
  //    with eight locales should not pass because `en` and `zh` happen to be complete.
  const locales = readLocaleFiles(root)
  const metaProblems: string[] = []
  if (locales.length === 0) metaProblems.push('locale/*.json is missing')
  for (const locale of locales) {
    if (locale.meta === null) {
      metaProblems.push(`locale/${locale.id}.json is not valid JSON`)
      continue
    }
    if (typeof locale.meta.title !== 'string' || locale.meta.title.length === 0) metaProblems.push(`${locale.id}: meta.title is empty`)
    if (typeof locale.meta.description !== 'string' || locale.meta.description.length === 0) metaProblems.push(`${locale.id}: meta.description is empty`)
  }
  findings.push(metaProblems.length === 0
    ? finding('locale.meta', 'pass', `${locales.length} declared locale(s) carry a title and a description`)
    : finding('locale.meta', 'warn', metaProblems.join('; '), 'fill meta.title and meta.description'))

  // 6. The display resources the Plugin Manager reads without activating the plugin.
  //    Both fail silently: a missing icon means default artwork, and a broken detail
  //    document means an error card where the README fallback would have been.
  findings.push(checkIcon(root, manifest, exportsMap))
  findings.push(checkDetail(root))

  // 7. The engine range is what decides whether a Harness will refuse this plugin.
  const engines = (manifest.engines !== null && typeof manifest.engines === 'object' ? manifest.engines : {}) as Record<string, unknown>
  const dshRange = engines.dsh
  findings.push(typeof dshRange === 'string' && dshRange.trim().length > 0
    ? finding('manifest.engines', 'pass', `engines.dsh ${dshRange}`)
    : finding('manifest.engines', 'warn', 'engines.dsh is not declared', 'declare the DSH line this plugin supports'))

  return { checkedAt: now, package: name, root, findings }
}

/**
 * Find the `node_modules` directory a package was installed into.
 * @param packageRoot - absolute package directory.
 * @returns the nearest ancestor named `node_modules`, or null.
 */
export function findModulesRoot(packageRoot: string): string | null {
  let dir = resolve(packageRoot)
  for (let step = 0; step < MAX_ROOT_WALK; step += 1) {
    if (basename(dir) === 'node_modules') return dir
    const parent = dirname(dir)
    if (parent === dir) return null
    dir = parent
  }
  return null
}

/** Read one installed package's identity, or null when it is not a plugin. */
function readInstalled(dir: string): InstalledPlugin | null {
  const text = readOrNull(join(dir, 'package.json'))
  if (text === null) return null
  try {
    const parsed = JSON.parse(text) as { name?: unknown, version?: unknown, dsh?: unknown }
    if (typeof parsed.name !== 'string' || parsed.name.length === 0) return null
    // Only packages that declare a `dsh` block are plugins; a transitive dependency is not.
    if (parsed.dsh === null || typeof parsed.dsh !== 'object') return null
    const client = (parsed.dsh as { client?: unknown }).client
    return {
      name: parsed.name,
      version: typeof parsed.version === 'string' ? parsed.version : '0.0.0',
      client: client !== null && typeof client === 'object',
    }
  } catch {
    return null
  }
}

/**
 * List the DSH plugins installed beside this one.
 *
 * The panel offers them as inspection targets, so this answers "what else is in this
 * profile that I could check" without asking the platform for a plugin inventory.
 * @param modulesRoot - `node_modules` directory of the profile.
 * @returns plugins in name order; an unreadable tree yields an empty list.
 */
export function scanInstalled(modulesRoot: string): Omit<InstalledList, 'canScaffold'> {
  const plugins: InstalledPlugin[] = []
  let entries: string[] = []
  try {
    entries = readdirSync(modulesRoot).filter((name) => !name.startsWith('.'))
  } catch {
    return { root: modulesRoot, plugins }
  }
  const visit = (dir: string): void => {
    const found = readInstalled(dir)
    if (found !== null) plugins.push(found)
  }
  for (const entry of entries) {
    const path = join(modulesRoot, entry)
    if (entry.startsWith('@')) {
      let scoped: string[] = []
      try {
        scoped = readdirSync(path).filter((name) => !name.startsWith('.'))
      } catch {
        continue
      }
      for (const child of scoped) visit(join(path, child))
    } else if (entry !== '.bin') {
      visit(path)
    }
  }
  plugins.sort((a, b) => a.name.localeCompare(b.name))
  return { root: modulesRoot, plugins }
}

/**
 * npm package names the panel may inspect. The panel takes this value from a `<select>`
 * of installed names, but it crosses the wire, so it is validated here as well: a name
 * such as `..` would otherwise traverse out of `node_modules` and read any
 * `package.json` on disk.
 */
const PACKAGE_NAME_PATTERN = /^(?:@[a-z0-9-]+\/)?[a-z0-9._-]+$/u

/**
 * Inspect this package or a sibling installed in the same profile.
 * @param selfRoot - package directory of the running plugin.
 * @param name - target package name; empty or missing inspects `selfRoot`.
 * @param now - ISO timestamp for the report.
 * @returns the report; an unknown target yields a single failing finding.
 */
export function inspectInstalled(selfRoot: string, name?: string, now: string = new Date().toISOString()): ContractReport {
  if (name === undefined || name.length === 0) return inspectPackage(selfRoot, now)
  if (!PACKAGE_NAME_PATTERN.test(name)) {
    return {
      checkedAt: now,
      package: name,
      root: '',
      findings: [finding('identity.manifest', 'fail', `${name} is not a valid package name`, 'pass the npm package name shown by the plugin manager')],
    }
  }
  const modulesRoot = findModulesRoot(selfRoot)
  if (modulesRoot === null) {
    return {
      checkedAt: now,
      package: name,
      root: '',
      findings: [finding('identity.manifest', 'fail', 'node_modules not found next to this plugin', 'install the package with dsh plugin add')],
    }
  }
  const target = resolve(modulesRoot, name)
  // Lexical `resolve` is not enough: `..`-free names can still be symlinks, so the
  // real path has to stay inside this profile's `node_modules`.
  const contained = containedPath(modulesRoot, target)
  if (contained === null) {
    return {
      checkedAt: now,
      package: name,
      root: '',
      findings: [finding('identity.manifest', 'fail', `${name} resolves outside this profile's node_modules`, 'install the plugin with dsh plugin add')],
    }
  }
  if (!existsSync(join(contained, 'package.json'))) {
    return {
      checkedAt: now,
      package: name,
      root: contained,
      findings: [finding('identity.manifest', 'fail', `${name} is not installed in this profile`, 'install it, or pick another target')],
    }
  }
  return inspectPackage(realpathSync(contained), now)
}
