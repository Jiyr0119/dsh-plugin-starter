/**
 * The starter's own "give a Star" prompt: a quiet row at the bottom of the panel, its
 * eight-language copy, and the centered CTA at the top of both READMEs.
 *
 * Starter-only: the generator drops this file together with the prompt itself, because
 * a generated plugin has no repository of its own to ask a Star for.
 */
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { Panel } from '../../src/client/panel'
import { DICTS, LOCALE_IDS } from '../../src/client/locales'
import type { ContractOutcome, DescribeOutcome } from '../../src/client/remote'
import type { Diagnostics, WatchTick } from '../../src/shared'

const REPO_URL = 'https://github.com/Jiyr0119/dsh-plugin-starter'

const diagnostics: Diagnostics = {
  node: '22.0.0',
  platform: 'darwin',
  arch: 'arm64',
  pid: 4242,
  uptimeSeconds: 65,
  startedAt: '2026-01-01T00:00:00.000Z',
  workspace: '/tmp/workspace',
  at: '2026-01-01T01:02:03.000Z',
}

const ok = async (): Promise<DescribeOutcome> => ({ ok: true, diagnostics })
const never = async function * (): AsyncIterable<WatchTick> {}
const inspectOk = async (): Promise<ContractOutcome> => ({
  ok: true,
  report: { checkedAt: '2026-01-01T00:00:00.000Z', package: '@x/y', root: '/tmp/pkg', findings: [] },
})

/** Identity translate: rendered text names the locale key the panel actually asked for. */
const t = (key: string): string => key

/** The shared two-line copy, matching dsh-workspace-explorer's dictionaries. */
const STAR_COPY: Record<string, { ask: string; cta: string }> = {
  zh: { ask: '⭐ 顺手留颗 Star，作者能高兴一整天', cta: '★ 给一颗 Star' },
  en: { ask: '⭐ Drop a Star if it helped — it makes the author\'s day', cta: '★ Give a Star' },
  ja: { ask: '⭐ お役に立ったら Star を。作者の励みになります', cta: '★ Star を付ける' },
  es: { ask: '⭐ Si te ha servido, deja una Star: alegra el día del autor', cta: '★ Dar una Star' },
  fr: { ask: '⭐ Une Star si ça vous aide — cela fait plaisir à l\'auteur', cta: '★ Donner une Star' },
  de: { ask: '⭐ Eine Star, wenn es hilft — das freut den Autor', cta: '★ Star geben' },
  ru: { ask: '⭐ Поставьте Star, если помогло — автор будет рад', cta: '★ Поставить Star' },
  pt: { ask: '⭐ Deixe uma Star se ajudou — alegra o dia do autor', cta: '★ Dar uma Star' },
}

describe('Star prompt', () => {
  it('pins the shared Star copy in all eight locales', () => {
    expect([...LOCALE_IDS]).toEqual(['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])
    for (const id of LOCALE_IDS) {
      expect(DICTS[id]['star.ask'], `${id} star.ask`).toBe(STAR_COPY[id]?.ask)
      expect(DICTS[id]['star.cta'], `${id} star.cta`).toBe(STAR_COPY[id]?.cta)
    }
  })

  it('renders the ask through localized keys as a safe external link at the panel bottom', async () => {
    render(<Panel t={t} describe={ok} watch={never} inspect={inspectOk} />)

    const link = await screen.findByRole('link', { name: 'star.cta' })
    expect(link.getAttribute('href')).toBe(REPO_URL)
    expect(link.getAttribute('target')).toBe('_blank')
    expect(link.getAttribute('rel')).toBe('noreferrer')
    expect(link.textContent).toBe('star.cta')
    expect(screen.getByText('star.ask')).not.toBeNull()

    // The ask is the last block of the panel, below step 05 rather than inside it.
    const panel = screen.getByText('panel.heading').closest('section')
    expect(panel).not.toBeNull()
    expect(panel?.lastElementChild?.contains(link)).toBe(true)
    expect(panel?.lastElementChild?.textContent).toContain('star.ask')
    expect(screen.getByRole('region', { name: 'panel.step.scaffold.title' })).not.toBeNull()
  })

  it('renders the real localized copy instead of the raw keys', async () => {
    const tr = (key: string): string => DICTS.zh[key] ?? key
    render(<Panel t={tr} describe={ok} watch={never} inspect={inspectOk} />)

    const link = await screen.findByRole('link', { name: STAR_COPY.zh.cta })
    expect(link.getAttribute('href')).toBe(REPO_URL)
    expect(screen.getByText(STAR_COPY.zh.ask)).not.toBeNull()
  })

  it('puts a centered Star CTA under the badges of both READMEs, pointing at this repository', () => {
    const root = process.cwd()
    for (const file of ['README.md', 'README.zh.md']) {
      const body = readFileSync(join(root, file), 'utf8')
      const cta = /<p align="center">\n  ⭐[^\n]*<a href="([^"]+)">([^<]+)<\/a>\n<\/p>/u.exec(body)
      expect(cta, `${file} needs a centered Star CTA`).not.toBeNull()
      expect(cta?.[1], `${file} must link to this repository`).toBe(REPO_URL)
      expect(cta?.[2]?.trim(), `${file} CTA needs a label`).not.toBe('')
      const badgesEnd = body.indexOf('<!-- badges:end -->')
      const firstHeading = body.search(/^## /mu)
      const ctaAt = body.indexOf(cta?.[0] ?? '')
      expect(ctaAt, `${file} CTA must follow the badges`).toBeGreaterThan(badgesEnd)
      expect(ctaAt, `${file} CTA must sit above the first section`).toBeLessThan(firstHeading)
    }
  })
})
