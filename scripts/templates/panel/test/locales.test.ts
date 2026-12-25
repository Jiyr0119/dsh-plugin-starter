import { describe, expect, it } from 'vitest'
import { DICTS, LOCALE_IDS } from '../src/client/locales'

const REFERENCE = 'zh'

/** Every key the panel and the client entry ask the dictionaries for. */
const USED_KEYS = [
  'tab.title',
  'guide.title',
  'guide.description',
  'panel.heading',
  'panel.lead',
  'panel.input.label',
  'panel.input.placeholder',
  'panel.submit',
  'panel.submit.loading',
  'panel.loading',
  'panel.result.label',
  'panel.error.noRemote',
  'panel.error.badResponse',
  'panel.crashed',
]

describe('locale dictionaries', () => {
  it('covers the eight locale ids DSH ships', () => {
    expect([...LOCALE_IDS]).toEqual(['zh', 'en', 'ja', 'es', 'fr', 'de', 'ru', 'pt'])
  })

  it('keeps the same key set in every locale', () => {
    const expected = Object.keys(DICTS[REFERENCE]).sort()
    for (const id of LOCALE_IDS) {
      expect(Object.keys(DICTS[id]).sort(), `locale ${id} must match ${REFERENCE}`).toEqual(expected)
    }
  })

  it('has no empty or placeholder values', () => {
    for (const id of LOCALE_IDS) {
      for (const [key, value] of Object.entries(DICTS[id])) {
        expect(value.trim(), `${id}:${key}`).not.toBe('')
        expect(value, `${id}:${key}`).not.toBe(key)
        expect(value, `${id}:${key}`).not.toContain('{{')
      }
    }
  })

  it('translates every key the panel asks for', () => {
    for (const id of LOCALE_IDS) {
      for (const key of USED_KEYS) {
        expect(DICTS[id][key], `${id}:${key}`).toBeTypeOf('string')
      }
    }
  })

  it('carries the plugin title in the tab, guide and heading keys', () => {
    for (const id of LOCALE_IDS) {
      const title = DICTS[id]['tab.title'] ?? ''
      expect(title.trim().length, `${id}:tab.title`).toBeGreaterThan(0)
      expect(DICTS[id]['guide.title'], `${id}:guide.title`).toBe(title)
      expect(DICTS[id]['panel.heading'], `${id}:panel.heading`).toBe(title)
    }
  })
})
