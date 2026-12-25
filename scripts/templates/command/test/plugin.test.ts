/**
 * Behavior of the slash command: it registers through the injected `commands` service,
 * derives its name from the package, answers with the expected `CommandResult`, and
 * unregisters when the plugin's effect is disposed.
 *
 * The Host registry is the only service this plugin touches, so the test supplies a
 * minimal stand-in for the Cordis context: an `effect` that runs its callback, and a
 * `register` that records the definition. That keeps the test about this plugin's
 * behavior rather than about the platform's registry.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CommandDefinition, CommandInvocation } from '@deepseek-ai/dsh-commands'
import { describe, expect, it } from 'vitest'
import { apply, COMMAND_NAME, inject, name } from '../src/index'

/** Run `apply` against a recording stub; return the registration and its disposers. */
function registeredCommand(): { commands: CommandDefinition[], disposers: (() => void)[] } {
  const commands: CommandDefinition[] = []
  const disposers: (() => void)[] = []
  const ctx = {
    effect(run: () => () => void) {
      const dispose = run()
      disposers.push(dispose)
      return dispose
    },
    commands: {
      register(definition: CommandDefinition) {
        commands.push(definition)
        return () => {
          const index = commands.indexOf(definition)
          if (index >= 0) commands.splice(index, 1)
        }
      },
    },
  } as unknown as Context
  apply(ctx)
  return { commands, disposers }
}

/** Call a command handler with the one invocation field this plugin reads. */
const invoke = (rawInput: string): CommandInvocation => ({ rawInput }) as CommandInvocation

describe(`/${COMMAND_NAME}`, () => {
  it('registers one command derived from the package name under inject [commands]', () => {
    expect(inject).toEqual(['commands'])
    expect(COMMAND_NAME).toMatch(/^[a-z][a-z0-9_-]*$/u)
    expect(name).toBe(COMMAND_NAME)

    const { commands } = registeredCommand()
    expect(commands).toHaveLength(1)
    const definition = commands[0]
    expect(definition?.name).toBe(COMMAND_NAME)
    expect(definition?.description.trim().length).toBeGreaterThan(0)
    expect(definition?.input?.hint.trim().length).toBeGreaterThan(0)
  })

  it('echoes the given text and greets when the input is empty', async () => {
    const { commands } = registeredCommand()
    const definition = commands[0]
    expect(definition).toBeDefined()
    if (definition === undefined) return

    // The handler may answer synchronously; `Promise.resolve` normalizes it for `.resolves`.
    await expect(Promise.resolve(definition.handler(invoke('  hello  ')))).resolves.toEqual({ kind: 'success', text: 'Echo: hello' })
    await expect(Promise.resolve(definition.handler(invoke('   ')))).resolves.toMatchObject({
      kind: 'success',
      text: expect.stringContaining(`/${COMMAND_NAME}`),
    })
  })

  it('removes the registration when the effect is disposed', () => {
    const { commands, disposers } = registeredCommand()
    expect(commands).toHaveLength(1)
    for (const dispose of disposers) dispose()
    expect(commands).toHaveLength(0)
  })
})
