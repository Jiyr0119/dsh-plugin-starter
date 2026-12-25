/**
 * {{TITLE}} — Host entry.
 *
 * Registers one slash command with the human-command registry (`ctx.commands`). A
 * command runs directly against the receiving UI: the handler returns display text and
 * no model message is created, so slash commands suit quick actions and controls rather
 * than prompts.
 *
 * Replace the example handler with your own behavior. The command name is derived from
 * the package name (`{{PACKAGE_NAME}}`) and the scope participates, so two plugins cannot
 * claim the same slash command by accident.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { CommandResult } from '@deepseek-ai/dsh-commands'

/** The slash command this plugin registers, without the leading `/`. */
export const COMMAND_NAME = '{{DERIVED_NAME}}'

/** The plugin name the Cordis Loader reports; also the `cordis.patch.yml` row `id`. */
export const name = COMMAND_NAME

/** Services the plugin must be given before `apply` runs. */
export const inject = ['commands']

/** What the command says when the caller supplies no input. */
const GREETING = `Hello from /${COMMAND_NAME}. Pass some text and I will echo it back.`

/**
 * Register the slash command.
 *
 * `ctx.effect` ties the registration to this plugin's lifetime: the disposer returned by
 * `ctx.commands.register()` removes the command when the plugin unloads, so a reload
 * never leaves a stale command behind.
 * @param ctx - plugin context carrying the human-command registry.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.commands.register({
    name: COMMAND_NAME,
    description: 'Echo the given text back to the UI; with no text, greet the user.',
    input: { hint: 'text to echo back' },
    handler: ({ rawInput }): CommandResult => {
      const input = rawInput.trim()
      return input.length === 0
        ? { kind: 'success', text: GREETING }
        : { kind: 'success', text: `Echo: ${input}` }
    },
  }), '{{DERIVED_NAME}}: slash command')
}
