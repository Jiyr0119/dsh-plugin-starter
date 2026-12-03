/**
 * The two READMEs and the two checklists are maintained by hand, so they drift. These
 * cases pin the parts a reader acts on: the numbered rules must exist in both languages
 * with the same numbering, the golden-path sections must stay in both, and the English
 * digest must keep pointing at the full list.
 *
 * They read files only — no build, no network.
 */
import { existsSync, readFileSync } from 'node:fs'
import { join } from 'node:path'
import { describe, expect, it } from 'vitest'

const root = process.cwd()
const read = (file: string): string => readFileSync(join(root, file), 'utf8')

/** Numbered list items directly under a heading, stopping at the next `## `. */
function numberedItems(body: string, heading: RegExp): { numbers: number[], texts: string[] } {
  const start = heading.exec(body)
  if (start === null) return { numbers: [], texts: [] }
  const rest = body.slice(start.index + start[0].length)
  const next = /^## /mu.exec(rest)
  const section = next === null ? rest : rest.slice(0, next.index)
  const numbers: number[] = []
  const texts: string[] = []
  for (const match of section.matchAll(/^(\d+)\.\s+(\S.*)$/gmu)) {
    numbers.push(Number(match[1]))
    texts.push(match[2])
  }
  return { numbers, texts }
}

describe('bilingual docs', () => {
  const readme = read('README.md')
  const readmeZh = read('README.zh.md')

  it('numbers the rules identically in both languages', () => {
    const english = numberedItems(readme, /^## Rules this scaffold already follows$/mu)
    const chinese = numberedItems(readmeZh, /^## 脚手架已经遵守的规则$/mu)

    expect(english.numbers.length).toBeGreaterThanOrEqual(10)
    expect(chinese.numbers).toEqual(english.numbers)
    expect(english.numbers).toEqual(english.numbers.map((_, index) => index + 1))
  })

  it('keeps the golden-path sections in both languages', () => {
    expect(readme).toContain('## Before you start')
    expect(readmeZh).toContain('## 开始之前')
    expect(readme).toContain('## Your first real feature')
    expect(readmeZh).toContain('## 你的第一个真功能')
    expect(readme).toContain('## Which tests to keep, which to rewrite')
    expect(readmeZh).toContain('## 哪些测试要留,哪些要重写')
    // The install ladder is the one place that says when a plugin is really "done".
    expect(readme).toContain('docs/checklist.md')
    expect(readmeZh).toContain('docs/checklist.md')
    expect(readme).toContain('docs/checklist.en.md')
    expect(readmeZh).toContain('docs/checklist.en.md')
  })

  it('keeps an English digest that points at the full checklist', () => {
    const digest = read('docs/checklist.en.md')

    expect(digest).toContain('checklist.md')
    expect(digest).toMatch(/silent/iu)
    // Symptom → cause → fix, for the failures that produce no error at all.
    const entries = digest.split(/^\*\*\d+\.\s/mu).slice(1)
    expect(entries.length).toBeGreaterThanOrEqual(12)
    for (const entry of entries) {
      expect(entry, 'every digest entry needs a cause').toMatch(/Cause:/u)
      expect(entry, 'every digest entry needs a fix').toMatch(/Fix:/u)
    }
  })

  it('keeps the changelog in step with the package version', () => {
    // A generated package drops the starter's CHANGELOG along with its ROADMAP.
    if (!existsSync(join(root, 'CHANGELOG.md'))) return
    const version = (JSON.parse(read('package.json')) as { version: string }).version
    const changelog = read('CHANGELOG.md')
    const headings = [...changelog.matchAll(/^## \[([^\]]+)\](.*)$/gmu)].map((match) => ({
      version: match[1],
      rest: match[2],
    }))

    // A release that is not in the changelog cannot be explained later.
    expect(changelog).toContain(`## [${version}]`)
    // At most one section may be "unreleased", and it has to be the working one on top.
    const unreleased = headings.filter((heading) => /Unreleased|未发布/u.test(heading.rest))
    expect(unreleased.length).toBeLessThanOrEqual(1)
    if (unreleased.length === 1) expect(headings[0]?.version).toBe(version)
    // Every other section carries a date.
    for (const heading of headings) {
      if (/Unreleased|未发布/u.test(heading.rest)) continue
      expect(heading.rest, `## [${heading.version}] needs a date`).toMatch(/\d{4}-\d{2}-\d{2}/u)
    }
  })

  it('matches the number of demo tests in prose and table', () => {
    const words: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8 }
    const numerals: Record<string, number> = { 一: 1, 两: 2, 二: 2, 三: 3, 四: 4, 五: 5, 六: 6, 七: 7, 八: 8 }

    const englishRows = [...readme.matchAll(/^\| `test\/[^`]+` \| demo \|/gmu)].length
    const chineseRows = [...readmeZh.matchAll(/^\| `test\/[^`]+` \| 示例 \|/gmu)].length
    expect(englishRows).toBe(chineseRows)

    const stated = /(\w+) files describe the demo/u.exec(readme)?.[1].toLowerCase() ?? ''
    expect(words[stated], 'README prose must match the demo rows').toBe(englishRows)

    const statedZh = /有(\S?)个文件描述的是示例/u.exec(readmeZh)?.[1] ?? ''
    expect(numerals[statedZh], '中文 README 的示例文件数要和表格一致').toBe(chineseRows)
  })

  it('links to documentation that exists', () => {
    const links = new Set<string>()
    for (const body of [readme, readmeZh]) {
      for (const match of body.matchAll(/\]\((docs\/[\w./-]+)(?:#[\w-]+)?\)/gu)) links.add(match[1])
    }
    expect(links.size).toBeGreaterThan(0)
    for (const link of links) expect(existsSync(join(root, link)), `${link} is missing`).toBe(true)
    // Images are the exception: they are README-only and ship as files, not links.
    expect(existsSync(join(root, 'docs/checklist.md'))).toBe(true)
  })
})
