/**
 * {{TITLE}} — Host entry.
 *
 * Registers one Agent tool with the tool registry (`ctx.tools`). The tool is declared
 * with `defineTool` from `@deepseek-ai/dsh-tools`: the model sees its name, description
 * and parameter schema, the registry validates calls before `execute`, and the declared
 * output schema plus `render` turn the canonical result into model-facing content.
 *
 * The example echoes a string back with its length. Replace it with your own tool; the
 * tool name is derived from the package name (`{{PACKAGE_NAME}}`) with the scope folded
 * in, so two plugins cannot claim the same tool name by accident.
 */
import type { Context } from '@deepseek-ai/cordis'
import { defineTool } from '@deepseek-ai/dsh-tools'

/** The Agent tool name; also the plugin name and the `cordis.patch.yml` row `id`. */
export const TOOL_NAME = '{{DERIVED_NAME}}'

/** The plugin name the Cordis Loader reports; also the `cordis.patch.yml` row `id`. */
export const name = TOOL_NAME

/** Services the plugin must be given before `apply` runs. */
export const inject = ['tools']

/**
 * Register the example Agent tool.
 *
 * `ctx.effect` ties the registration to this plugin's lifetime: the disposer returned by
 * `ctx.tools.register()` removes the tool when the plugin unloads, so a reload never
 * leaves a stale definition behind.
 * @param ctx - plugin context carrying the tool registry.
 */
export function apply(ctx: Context): void {
  ctx.effect(() => ctx.tools.register(defineTool({
    name: TOOL_NAME,
    description: 'Echo text back with its character length. Replace this example tool with your own.',
    parameters: {
      text: { type: 'string', required: true, description: 'Text to echo back to the model.' },
    },
    output: {
      schema: {
        type: 'object',
        additionalProperties: false,
        properties: {
          text: { type: 'string', required: true },
          length: { type: 'integer', required: true },
        },
      },
      render: (_args, value) => [{ type: 'text', text: `${value.length} characters: ${value.text}` }],
    },
    async execute(args) {
      return { text: args.text, length: args.text.length }
    },
  })), '{{DERIVED_NAME}}: agent tool')
}
