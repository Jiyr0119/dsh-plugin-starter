import { describe, expect, it } from 'vitest'
import { DICTS, LOCALE_IDS } from '../src/client/locales'

const REFERENCE = 'zh'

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
      }
    }
  })

  it('translates every key the panel asks for', () => {
    const used = [
      'tab.title', 'guide.title', 'guide.description',
      'panel.heading', 'panel.subtitle', 'panel.section.host', 'panel.section.stream',
      'panel.refresh', 'panel.loading', 'panel.atLabel',
      'panel.field.node', 'panel.field.platform', 'panel.field.pid',
      'panel.field.uptime', 'panel.field.workspace',
      'panel.watch.start', 'panel.watch.stop', 'panel.watch.idle', 'panel.watch.running',
      'panel.watch.done', 'panel.watch.cancelled', 'panel.watch.ticks',
      'panel.error', 'panel.error.noRemote', 'panel.error.badResponse', 'panel.error.local',
      'panel.crashed',
      'command.label', 'command.description',
    ]
    for (const id of LOCALE_IDS) {
      for (const key of used) expect(DICTS[id][key], `${id} is missing ${key}`).toBeTypeOf('string')
    }
  })
})
