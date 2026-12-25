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
      'panel.heading', 'panel.lead',
      'panel.status.connected', 'panel.status.connecting', 'panel.status.disconnected',
      'panel.step.host.title', 'panel.step.host.desc',
      'panel.step.stream.title', 'panel.step.stream.desc',
      'panel.step.contract.title', 'panel.step.contract.desc',
      'panel.contract.run', 'panel.contract.pass', 'panel.contract.warn', 'panel.contract.fail',
      'panel.contract.fix',
      'panel.contract.target', 'panel.contract.self',
      'panel.contract.id.identity.manifest', 'panel.contract.id.identity.bundle-id',
      'panel.contract.id.manifest.patch', 'panel.contract.id.manifest.exports',
      'panel.contract.id.manifest.files', 'panel.contract.id.locale.meta',
      'panel.contract.id.display.icon', 'panel.contract.id.display.detail',
      'panel.contract.id.manifest.engines',
      'panel.step.next.title', 'panel.step.next.desc', 'panel.step.next.edit',
      'panel.step.next.run', 'panel.step.next.docs',
      'panel.half.host', 'panel.half.client',
      'panel.step.scaffold.title', 'panel.step.scaffold.desc',
      'panel.scaffold.name', 'panel.scaffold.directory', 'panel.scaffold.title',
      'panel.scaffold.run', 'panel.scaffold.running',
      'panel.scaffold.output', 'panel.scaffold.failed',
      'panel.scaffold.error.name', 'panel.scaffold.error.directory',
      'panel.scaffold.error.name-invalid', 'panel.scaffold.error.directory-not-allowed',
      'panel.scaffold.error.title-invalid', 'panel.scaffold.error.template-invalid',
      'panel.scaffold.template.legend', 'panel.scaffold.template.full',
      'panel.scaffold.template.full.desc', 'panel.scaffold.template.hostOnly',
      'panel.scaffold.template.hostOnly.desc',
      'panel.scaffold.template.command', 'panel.scaffold.template.command.desc',
      'panel.scaffold.template.tool', 'panel.scaffold.template.tool.desc',
      'panel.scaffold.template.panel', 'panel.scaffold.template.panel.desc',
      'panel.install.run', 'panel.install.running', 'panel.install.cancel',
      'panel.install.retry', 'panel.install.installed', 'panel.install.success',
      'panel.install.restartHint', 'panel.install.failed', 'panel.install.cancelled',
      'panel.install.stages', 'panel.install.output', 'panel.install.hostMessage',
      'panel.install.stage.deps', 'panel.install.stage.build',
      'panel.install.stage.register', 'panel.install.stage.verify',
      'panel.install.stage.status.pending', 'panel.install.stage.status.running',
      'panel.install.stage.status.ok', 'panel.install.stage.status.failed',
      'panel.install.error.directory-not-allowed', 'panel.install.error.not-generated',
      'panel.install.error.name-invalid', 'panel.install.error.plugin-manager-unavailable',
      'panel.install.error.deps-failed', 'panel.install.error.build-failed',
      'panel.install.error.register-failed', 'panel.install.error.already-installed',
      'panel.install.error.verify-failed', 'panel.install.error.install-failed',
      'panel.install.error.no-remote', 'panel.install.error.bad-response',
      'panel.install.error.local-error',
      'panel.meta.runtime', 'panel.meta.uptime', 'panel.meta.workspace',
      'panel.atLabel', 'panel.refresh', 'panel.loading',
      'panel.endpoint.host', 'panel.endpoint.client',
      'panel.watch.start', 'panel.watch.stop', 'panel.watch.idle', 'panel.watch.running',
      'panel.watch.done', 'panel.watch.cancelled', 'panel.watch.ticks',
      'panel.copy', 'panel.copied', 'panel.copy.failed',
      'panel.error', 'panel.error.noRemote', 'panel.error.badResponse', 'panel.error.local',
      'panel.crashed',
      'command.label', 'command.description',
    ]
    for (const id of LOCALE_IDS) {
      for (const key of used) expect(DICTS[id][key], `${id} is missing ${key}`).toBeTypeOf('string')
    }
  })
})
