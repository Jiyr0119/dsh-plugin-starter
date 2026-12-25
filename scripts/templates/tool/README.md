# {{TITLE}}

A Host-only DeepSeek Harness plugin that registers one Agent tool: `{{DERIVED_NAME}}`.

The model calls the tool with `{ "text": "hello" }`; `execute` returns the canonical value `{ "text": "hello", "length": 5 }`, and the declared `render` turns that into the model-facing text `5 characters: hello`. That is the example; replace the definition in `src/index.ts` with your own tool.

The tool name is derived from the package name (`{{PACKAGE_NAME}}`), with the scope folded in: this separates the common cross-scope collisions, but names that differ only in punctuation can still fold to the same tool name — pick a distinct package name if the tool name has to differ. Parameters are validated by `defineTool` before `execute` runs, and the output schema is enforced against whatever `execute` returns.

## Requirements

| Tool | Why |
| --- | --- |
| Node.js 22+ | the build and tests run on it |
| pnpm 11 | these scripts; the first install writes the lockfile |
| DSH 0.3.0-rc.x | provides `ctx.tools`, `defineTool` and the `dsh` CLI used by `preflight` |

## Develop

```sh
pnpm install
pnpm test        # behavior + identity cases
pnpm typecheck
pnpm build       # lib/index.js + lib/types
pnpm smoke       # loads lib/index.js and runs apply() against a recording stub
pnpm check:build # proves every manifest export exists after the build
pnpm preflight   # installs into a throwaway profile and checks the row composes (needs the dsh CLI)
pnpm compat --dsh next --dry-run   # which versions would another DSH line pin?
```

## Try it in DSH

`pnpm preflight` is the safe check: it installs this package into a throwaway `DSH_HOME`, runs `dsh --dump-config` and asserts that the composition row (`id: {{DERIVED_NAME}}`) and the package name are present.

To try it in a real profile, build first and add the checkout as a local dependency:

```sh
pnpm build
dsh plugin --profile web add -w "file:$PWD"
```

Then ask the agent to use `{{DERIVED_NAME}}` on some text. A profile without the tool registry (`tools` service) will not activate this plugin — the `inject` declaration keeps it pending instead of crashing.

## What is in the package

```
src/
  index.ts               Host entry: inject ['tools'], registers {{DERIVED_NAME}}
test/
  plugin.test.ts         behavior: registration, execute, render, validation, cleanup
  identity.test.ts       npm name, row id, metadata and README agree
locale/{en,zh}.json      Plugin Manager title and description
icon.svg                 exported as ./icon
scripts/
  smoke-host.mjs         loads lib/index.js and runs apply() against a recording stub
  preflight.mjs          installs into a throwaway profile and checks the row composes
  check-build.mjs        proves every manifest export exists after `pnpm build`
  compat.mjs             points the platform devDependencies at another DSH line
cordis.patch.yml         composition row (id + package name)
tsdown.config.ts         Host (ESM) build
tsconfig.json            typecheck + test config
tsconfig.build.json      declaration emit into lib/types
vitest.config.ts         node test project
package.json
README.md / README.zh.md
LICENSE
.github/workflows/       ci.yml, compat.yml, publish.yml
```

## Customize

- **Behavior**: edit `defineTool({...})` in `src/index.ts`. `parameters` is the tool's input schema (per-parameter `required: true` plus a description); `output.schema` is the value `execute` must return; `output.render(args, value)` builds the `text` content blocks the model sees. `test/plugin.test.ts` covers registration, execution, rendering, validation and cleanup.
- **Tool name**: `TOOL_NAME` in `src/index.ts` is derived from the package name and the scope participates. `name` (the plugin name), the `cordis.patch.yml` row `id`, the locale descriptions and both READMEs must move with it — `test/identity.test.ts` fails when they drift.
- **Display metadata**: `locale/en.json` and `locale/zh.json` hold the title and description Plugin Manager shows without activating the plugin; `icon.svg` is the plugin icon. `package.json` exports `./locale/*.json` and `./icon`, and ships them through `files`.
- **Platform packages**: `@deepseek-ai/cordis` and `@deepseek-ai/dsh-tools` are devDependencies and stay external in the build — the DSH runtime resolves them from its own install tree. Do not move them into `dependencies`.

## Checks

- `pnpm test` runs the behavior and identity cases; `pnpm typecheck` checks the Host source and tests against the pinned `@deepseek-ai/dsh-tools` types.
- `test/identity.test.ts` pins the npm name, the composition row, the exported plugin name, the display metadata and the README title to each other.
- `.github/workflows/ci.yml` runs test, typecheck, build, `check:build`, `smoke` and `preflight`; `compat.yml` re-asks the question for another DSH line; `publish.yml` publishes a `v*` tag through npm trusted publishing.

## License

MIT — see `LICENSE`.
