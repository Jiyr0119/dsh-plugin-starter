# {{TITLE}}

一个两半都接好的 DeepSeek Harness 插件：右侧栏面板，以及它调用的 Host Remote 方法。

从右侧栏的引导页（或标签栏）打开这个标签页，输入名字，点「打招呼」：面板向 Host 发一次一元 `greet` 调用，Host 用配置好的问候前缀和当前时间戳作答。面板会显示加载状态，在 live region（`role="status"`）里播报回复，并在 alert（`role="alert"`）里报告失败。

这是一个干净的起点：Host `Config`、一个一元 Typert Remote 方法、一个带 `plugin-` 前缀的 keyed 侧栏标签页、8 种语言词典、Host 冒烟检查、客户端 bundle 冒烟检查（含 CSS 热更新）、DOM 测试和 apply 安全性测试都齐了。把示例问候换成你自己的方法即可，不需要先删任何东西。

## 环境要求

| 工具 | 用途 |
| --- | --- |
| Node.js 22+ | 构建与测试运行在它上面 |
| pnpm 11 | 这些脚本 |
| DSH 0.3.0-rc.x | 提供侧栏、槽位与 Remote 服务，以及 `preflight` 用到的 `dsh` CLI |

## 开发

```sh
pnpm install
pnpm test        # Host、Remote 编解码、身份、语言、样式、客户端入口与 DOM 用例
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # 加载两个构建产物，并在记录型桩上下文里运行 apply()
pnpm check:build # 证明构建后清单里的每个导出都真实存在
pnpm preflight   # 装进一次性 profile 并检查组合行（需要 dsh CLI）
pnpm compat --dsh next --dry-run   # 换一条 DSH 发布线会锁定哪些版本?
```

`vitest.config.ts` 声明了两个工程：`node` 跑 Host、编解码、身份、语言、样式与客户端入口守卫用例；`dom`（jsdom + React Testing Library）跑 `test/dom/panel.test.tsx`。

## 在 DSH 里试用

`pnpm preflight` 是安全的检查方式：它把本包装进一次性 `DSH_HOME`，运行 `dsh --dump-config`，断言组合行（`id: '{{SLUG}}'`，带 `plugin-` 前缀的 slug）与包名都在配置里。

想在真实 profile 里试用，请先构建，再把当前目录作为本地依赖加入：

```sh
pnpm build
dsh plugin --profile web add -w "file:$PWD"
```

然后打开右侧栏：标签页显示 **{{TITLE}}**，也会出现在引导页里。标签 kind 是 `{{SLUG}}`，所以名为 `guide` 的包会变成 `plugin-guide`，永远不会顶替内置的引导页。没有声明 `sidebar.right.pane.tab` 槽位的 profile 不会挂载标签页，但插件仍会加载；Host 侧注册为 `{{NAMESPACE}}` Cordis 服务，客户端通过 `remote.{{NAMESPACE}}` 访问它。

## 包里有什么

```
src/
  index.ts                 Host 入口：Config（greeting）+ apply() 注册 Remote 服务
  shared.ts                包名、Remote 命名空间、带 plugin- 前缀的标签 kind、wire 类型
  host/remote.ts           GreetingService：@Remote greet({ name }) → { message, at }
  client/index.tsx         浏览器入口：语言词典、keyed 侧栏标签页、挂载 Remote
  client/remote.ts         手写 greet descriptor + strict codec + callGreet()
  client/panel.tsx         面板界面：输入、提交、加载、回复、错误
  client/panel.module.css  只用 token 的样式、窄栏换行、焦点环
  client/locales.ts        8 种语言词典
  client/register-slot.ts  安全的 keyed 槽位注册（优先级、重复保护、清理）
test/
  host.test.ts             Config + greet 行为：默认值、校验、取消
  remote.test.ts           descriptor 形状、codec、callGreet 的失败映射
  identity.test.ts         包名、bundle id、带 plugin- 前缀的组合行、命名空间、语言与 README 互相一致
  locales.test.ts          8 语言 key 对齐，以及面板用到的每个 key
  style.test.ts            仅 token 配色、窄栏换行、焦点环、live region 始终渲染
  client.test.ts           apply 安全性：重复 apply、注册抛错、继承的 Remote 面、清理
  dom/panel.test.tsx       输入 → 点击 → 结果、表单提交、加载、错误态
  dom/setup.ts             jsdom 工程的 Testing Library 清理
locale/{en,zh}.json        插件管理展示的标题与描述
icon.svg                   导出为 ./icon
scripts/
  smoke-client.mjs         加载 lib/client.js，在桩 ctx 里运行 apply()，检查标签 + Remote + CSS 热更新
  smoke-host.mjs           加载 lib/index.js，解析 Config，在真实 Cordis 上下文里调用 greet()
  check-build.mjs          证明构建后清单里的每个导出都真实存在
  preflight.mjs            装进一次性 profile，检查组合行能挂载
  compat.mjs               把平台 devDependencies 指向另一条 DSH 发布线
cordis.patch.yml           组合行（带引号的 id + 包名）
tsdown.config.ts           Host ESM + 客户端 CJS bundle、CSS Modules 内联、装饰器降级
tsconfig.json              类型检查 + 测试配置
tsconfig.build.json        声明文件输出到 lib/types
vitest.config.ts           node + jsdom 两个测试工程
package.json
README.md / README.zh.md
LICENSE
.github/workflows/         ci.yml、compat.yml、publish.yml
```

## 定制

- **问候语**：`src/index.ts` 里的 `Config` 声明了 `greeting`（默认 `Hello`）。Host 会去掉首尾空白、空值时回退到 `Hello`，并把过长的值截到 `GREETING_MAX` 个字符。要改默认值就改这里；设置表单按 profile 编辑它，面板显示 Host 实际回答的内容。
- **Host 方法**：`greet` 在 `src/host/remote.ts` 的 `GreetingService` 上（`@Remote` 方法的参数名要保持简单标识符，并以 `signal` 结尾）。在它旁边加一个 `@Remote` 方法，再到 `src/client/remote.ts` 里描述它，并从面板调用。
- **面板界面**：`src/client/panel.tsx` 负责表单、加载态、live 状态区与 alert；`src/client/panel.module.css` 负责样式（只用 alias token，输入框与按钮都有焦点环，390px 以下按钮占满整行）。`src/client/index.tsx` 是唯一直接面对平台的文件：它注册词典、keyed 槽位条目和 Remote contribution。
- **名字与身份**：bundle id 是完整包名（`{{PACKAGE_NAME}}`）；标签 kind、组合行 id 与导出的插件名是带 `plugin-` 前缀的 slug `{{SLUG}}`（这个前缀让名为 `guide` 的包无法顶替内置引导页）；Typert 命名空间是 `{{NAMESPACE}}`，即包名 slug 的 camelCase，若会撞上 `Object.prototype` 成员则加 `p` 前缀（`constructor` → `pconstructor`，`remote.<namespace>` 因此永远不会解析到继承属性）；标签 id 是包名。清单、`tsdown.config.ts`、`cordis.patch.yml`、`src/shared.ts` 与两份 README 一旦不同步，`test/identity.test.ts` 就会失败。
- **展示元数据**：`locale/en.json` 与 `locale/zh.json` 保存插件管理不激活就要显示的标题和描述；`icon.svg` 是插件图标。`package.json` 通过 `./locale/*.json` 与 `./icon` 导出，并用 `files` 带上它们。
- **平台包**：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-typert-protocol` 与 `@deepseek-ai/dsh-client-ui-sidebar-right` 只做 devDependency，并在构建中保持外置——运行时由 DSH 从自己的安装树解析。React 是由浏览器模块表提供的 peer dependency；`@deepseek-ai/schemastery` 是唯一的运行时依赖（Host 的 `Config` schema 用得到）。

## 检查

- `pnpm test` 跑 Host、编解码、身份、语言、样式、客户端入口与 DOM 用例；`pnpm typecheck` 检查两半。
- `test/identity.test.ts` 把包名、bundle id、带 `plugin-` 前缀的组合行与标签 kind、原型安全的命名空间、标签 id、语言元数据与 README 钉在一起。
- `test/client.test.ts` 用桩上下文驱动 `apply()`：重复 apply 不会重复注册；标签类型或槽位注册抛错不会让 `apply()` 抛错；继承的原型成员不会被当作 Remote 面；teardown 会释放每一项注册。
- `.github/workflows/ci.yml` 依次运行 test、typecheck、build、`check:build`、`smoke`、`preflight`；`compat.yml` 换另一条 DSH 发布线重问同样的问题；`publish.yml` 通过 npm trusted publishing 发布 `v*` 标签。

## 许可

MIT —— 见 `LICENSE`。
