/**
 * Behavior of the Agent tool: it registers through the injected `tools` service with a
 * `defineTool` definition, its `execute` returns the canonical value declared by the
 * output schema, `render` projects that value into model-facing text, calls that break
 * the parameter schema are rejected before `execute`, and disposal removes the tool.
 *
 * The Host registry is the only service this plugin touches, so the test supplies a
 * minimal stand-in for the Cordis context: an `effect` that runs its callback, and a
 * `register` that records the definition. The tool itself still runs through the real
 * `defineTool` validation from `@deepseek-ai/dsh-tools`.
 */
import type { Context } from '@deepseek-ai/cordis'
import type { ToolDefinition, ToolRunContext } from '@deepseek-ai/dsh-tools'
import { describe, expect, it } from 'vitest'
import { apply, inject, name, TOOL_NAME } from '../src/index'

/** Run `apply` against a recording stub; return the registration and its disposers. */
function registeredTool(): { tools: ToolDefinition[], disposers: (() => void)[] } {
  const tools: ToolDefinition[] = []
  const disposers: (() => void)[] = []
  const ctx = {
    effect(run: () => () => void) {
      const dispose = run()
      disposers.push(dispose)
      return dispose
    },
    tools: {
      register(definition: ToolDefinition) {
        tools.push(definition)
        return () => {
          const index = tools.indexOf(definition)
          if (index >= 0) tools.splice(index, 1)
        }
      },
    },
  } as unknown as Context
  apply(ctx)
  return { tools, disposers }
}

/** The execution identity this tool reads: only the cancellation signal. */
const exec = (): ToolRunContext => ({ signal: new AbortController().signal }) as ToolRunContext

describe(TOOL_NAME, () => {
  it('registers one tool derived from the package name under inject [tools]', () => {
    expect(inject).toEqual(['tools'])
    expect(TOOL_NAME).toMatch(/^[a-z][a-z0-9_]*$/u)
    expect(name).toBe(TOOL_NAME)

    const { tools } = registeredTool()
    expect(tools).toHaveLength(1)
    const tool = tools[0]
    expect(tool?.name).toBe(TOOL_NAME)
    expect(tool?.description.trim().length).toBeGreaterThan(0)
    // The model sees the parameter schema; the canonical output is declared too.
    expect(tool?.parameters).toMatchObject({ type: 'object', properties: { text: { type: 'string' } } })
    expect(tool?.output.schema).toMatchObject({ type: 'object', additionalProperties: false })
  })

  it('echoes the text as its canonical value and renders it for the model', async () => {
    const { tools } = registeredTool()
    const tool = tools[0]
    expect(tool).toBeDefined()
    if (tool === undefined) return

    const result = await tool.execute({ text: 'hello' }, exec()) as { text: string, length: number }
    expect(result).toEqual({ text: 'hello', length: 5 })
    expect(tool.output.render({ text: 'hello' }, result)).toEqual([{ type: 'text', text: '5 characters: hello' }])
  })

  it('rejects calls whose arguments break the declared parameter schema', async () => {
    const { tools } = registeredTool()
    const tool = tools[0]
    expect(tool).toBeDefined()
    if (tool === undefined) return

    await expect(tool.execute({ text: 42 }, exec())).rejects.toThrow(/invalid arguments/iu)
    await expect(tool.execute({}, exec())).rejects.toThrow(/invalid arguments/iu)
  })

  it('removes the registration when the effect is disposed', () => {
    const { tools, disposers } = registeredTool()
    expect(tools).toHaveLength(1)
    for (const dispose of disposers) dispose()
    expect(tools).toHaveLength(0)
  })
})
