# {{TITLE}}

一个仅 Host 的 DeepSeek Harness 插件，注册一个 Agent 工具：`{{DERIVED_NAME}}`。

模型用 `{ "text": "hello" }` 调用它；`execute` 返回规范值 `{ "text": "hello", "length": 5 }`，声明的 `render` 再把它投影成模型看到的内容 `5 characters: hello`。这只是示例，把 `src/index.ts` 里的定义换成你自己的工具即可。

工具名由包名（`{{PACKAGE_NAME}}`）派生并把 scope 折算进去，能分开常见的跨 scope 撞名；只在标点上不同的包名仍可能折叠成同一个工具名，需要不同工具名时请换一个包名。`defineTool` 会在 `execute` 之前校验参数，`output.schema` 则约束 `execute` 的返回值。

## 环境要求

| 工具 | 用途 |
| --- | --- |
| Node.js 22+ | 构建与测试运行在它上面 |
| pnpm 11 | 这些脚本；首次安装会生成锁文件 |
| DSH 0.3.0-rc.x | 提供 `ctx.tools`、`defineTool`，以及 `preflight` 用到的 `dsh` CLI |

## 开发

```sh
pnpm install
pnpm test        # 行为用例 + 身份一致性用例
pnpm typecheck
pnpm build       # lib/index.js + lib/types
pnpm smoke       # 加载 lib/index.js，并在记录型桩上下文里运行 apply()
pnpm check:build # 证明构建后清单里的每个导出都真实存在
pnpm preflight   # 装进一次性 profile 并检查组合行（需要 dsh CLI）
pnpm compat --dsh next --dry-run   # 换一条 DSH 发布线会锁定哪些版本?
```

## 在 DSH 里试用

`pnpm preflight` 是安全的检查方式：它把本包装进一次性 `DSH_HOME`，运行 `dsh --dump-config`，断言组合行（`id: {{DERIVED_NAME}}`）与包名都在配置里。

想在真实 profile 里试用，请先构建，再把当前目录作为本地依赖加入：

```sh
pnpm build
dsh plugin --profile web add -w "file:$PWD"
```

然后让 agent 用 `{{DERIVED_NAME}}` 处理一段文本。没有工具注册表（`tools` 服务）的 profile 不会激活本插件——`inject` 声明会让它保持等待，而不是崩溃。

## 包里有什么

```
src/
  index.ts               Host 入口：inject ['tools']，注册 {{DERIVED_NAME}}
test/
  plugin.test.ts         行为：注册、execute、render、参数校验、卸载清理
  identity.test.ts       包名、组合行、元数据与 README 互相一致
locale/{en,zh}.json      插件管理展示的标题与描述
icon.svg                 导出为 ./icon
scripts/
  smoke-host.mjs         加载 lib/index.js，在记录型桩上下文里运行 apply()
  preflight.mjs          装进一次性 profile，检查组合行能挂载
  check-build.mjs        证明构建后清单里的每个导出都真实存在
  compat.mjs             把平台 devDependencies 指向另一条 DSH 发布线
cordis.patch.yml         组合行（id + 包名）
tsdown.config.ts         Host（ESM）构建
tsconfig.json            类型检查 + 测试配置
tsconfig.build.json      声明文件输出到 lib/types
vitest.config.ts         Node 测试工程
package.json
README.md / README.zh.md
LICENSE
.github/workflows/       ci.yml、compat.yml、publish.yml
```

## 定制

- **行为**：改 `src/index.ts` 里的 `defineTool({...})`。`parameters` 是工具输入 schema（每个参数可写 `required: true` 并带 description）；`output.schema` 是 `execute` 必须返回的值；`output.render(args, value)` 生成模型看到的 `text` 内容块。`test/plugin.test.ts` 覆盖注册、执行、渲染、参数校验与卸载清理。
- **工具名**：`src/index.ts` 的 `TOOL_NAME` 由包名派生，scope 参与其中。`name`（插件名）、`cordis.patch.yml` 的行 `id`、语言描述和两份 README 都要一起改——它们一旦不同步，`test/identity.test.ts` 就会失败。
- **展示元数据**：`locale/en.json` 与 `locale/zh.json` 保存插件管理不激活就要显示的标题和描述；`icon.svg` 是插件图标。`package.json` 通过 `./locale/*.json` 与 `./icon` 导出，并用 `files` 带上它们。
- **平台包**：`@deepseek-ai/cordis` 与 `@deepseek-ai/dsh-tools` 只做 devDependency，并在构建中保持外置——运行时由 DSH 从自己的安装树解析。不要把它们挪进 `dependencies`。

## 检查

- `pnpm test` 跑行为与身份一致性用例；`pnpm typecheck` 用锁定版本的 `@deepseek-ai/dsh-tools` 类型检查 Host 源码与测试。
- `test/identity.test.ts` 把 npm 包名、组合行、导出的插件名、展示元数据与 README 标题钉在一起。
- `.github/workflows/ci.yml` 依次运行 test、typecheck、build、`check:build`、`smoke`、`preflight`；`compat.yml` 换另一条 DSH 发布线重问同样的问题；`publish.yml` 通过 npm trusted publishing 发布 `v*` 标签。

## 许可

MIT —— 见 `LICENSE`。
