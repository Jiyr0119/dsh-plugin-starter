# dsh-plugin-starter

[English](README.md) | **中文**

一个已经能构建、能测试、能安装、能挂载的 **DeepSeek Harness(DSH)原生插件骨架**。它是
[`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer) 剥离业务逻辑后的脚手架。

## 截图

装进 profile 之后,插件会在右侧栏的引导页里多出一个星标条目,和平台自带工具排在一起:

![右侧栏引导页里的「插件起步模板」条目](docs/images/guide-zh.webp)

点开它就是一个原生 tab。面板先用一次一元 Typert Remote 调用读回 Host 快照,再跑一条五拍的流式探针:

![插件起步模板面板:Host 快照与正在接收的流](docs/images/panel-zh.webp)

`停止` 会 abort 面板持有的 `AbortController`,网关把信号当作方法的保留末位参数转给 Host,Host 在流中途
停下,而不是把五拍发完:

![取消流之后的同一个面板](docs/images/cancel-zh.webp)

面板随 DSH 的界面语言切换,八种语言齐全;英文界面下的同一组截图见
[README.md](README.md)。截图环境:macOS 上的 DSH `0.2.2-rc.5`。

**你能拿到什么**

- **两半都接好,而且接了真东西** — Host 入口带 `Config`(可热改、持久化)和两个 Typert Remote 方法:
  一个一元快照、一个**可取消的流**。浏览器 bundle 注册**原生右侧栏 tab**,其正文是带 `locale` 与
  `inject` 座位的 keyed slot 条目,外加 `/starter` 命令和八种语言。
- **难以重新摸索的构建链** — tsdown + lightningcss、`window.__ModuleLoader__` 包装、Host 半区的标准装饰器降级、
  平台模块外置、CSS Modules 内联。
- **能抓住经典错误的测试** — 清单/打包器/补丁三处包名一致、补丁加引号、语言 key 对齐、请求校验、
  Host 服务的端到端执行、对照已发布平台类型的编译期契约,以及渲染真实面板组件的 DOM 测试。
- **能装,不只是能编译** — `locale/{en,zh}.json` 的展示元数据 + `icon.svg` 导出,插件管理里看到的是
  真实标题、描述和图标,而不是包名和默认占位图。
- **构建后冒烟检查** — 真的加载 `lib/client.js`,断⾔ bundle id,并用桩客户端上下文调用 `apply()`。
- **记录踩坑的文档** — [`docs/checklist.md`](docs/checklist.md) 把脚手架里编码的每个坑列成「症状 → 原因 → 做法」;
  [`docs/checklist.en.md`](docs/checklist.en.md) 是其中"会静默失败"那些条的英文摘要。

```
src/
  index.ts            Host 入口:Config + 一个服务
  host/config.ts      读取热改设置(volatile getter)
  host/remote.ts      Typert Remote 服务(@Remote describe + 一条流)
  host/request.ts     零依赖的请求校验(有单元测试)
  client/index.tsx    语言 + keyed slot tab(locale/inject 座位)+ 命令 + Remote 挂载
  client/panel.tsx    Host 快照 + 可取消探针(DOM 测试)
  client/remote.ts    手写 descriptor:一元 + 流($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt,单一命名空间
  shared.ts           两半共用的名字与 wire 类型
test/                 72 个单元 + DOM + 契约用例
locale/{en,zh}.json   插件管理的标题/描述
icon.svg              以 ./icon 导出
docs/images/          README 截图(en + zh)
scripts/smoke-client.mjs
scripts/scaffold.mjs  用本模板生成新插件(全量或 host-only)
scripts/compat.mjs    把平台依赖切到某条 DSH 版本线
cordis.patch.yml      组合行
tsdown.config.ts      Host(ESM)+ Client(CJS 闭包)构建
```

## 开始之前

| 依赖 | 为什么需要 | 怎么确认 |
|---|---|---|
| Node ≥ 22 | `engines.node`;Host 半区是普通 Node ESM | `node --version` |
| pnpm(CI 用 11) | 所有脚本、锁文件和 `dsh plugin` 都走 pnpm | `pnpm --version` |
| DSH `0.2.2-rc.5` CLI | `dsh plugin add` 往 profile 里装插件,平台 devDependencies 也钉在这条线 | `dsh --version` |

`dsh` 来自 `@deepseek-ai/dsh` 包(`npm i -g @deepseek-ai/dsh@0.2.2-rc.5`),或者来自你本来就在跑的 Harness。
它把 profile 放在 `$DSH_HOME/profiles`(默认 `~/.dsh/profiles`);把 `DSH_HOME` 指到临时目录是
`pnpm preflight` 的做法,所以验证不会碰你真正的 profile。

`dsh plugin add -w file:$PWD` 链接的是这个工作区而不是 tarball,所以**先 build 再 add**:`pnpm build`。

## 快速开始

```bash
pnpm install
pnpm test        # 72 个用例:语言、请求校验、Config、Host 服务、装配一致性、平台契约、DOM
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # 加载构建产物并用桩上下文调用 apply()
```

### 在 DSH 里试用这个脚手架

```bash
# 0) 与下面 1–2 等价,但隔离且可重复(需要 dsh CLI)
pnpm preflight

# 1) 手动:一次性的临时 profile,不碰 ~/.dsh
export DSH_HOME=$(mktemp -d)
dsh plugin --profile preflight add -w "file:$PWD"
dsh --profile preflight --dump-config | grep -A1 plugin-starter
rm -rf "$DSH_HOME"

# 2) 真实 profile:右侧栏引导页出现 tab
dsh plugin --profile web add -w "file:$PWD"
```

然后打开右侧栏 → 引导页 → **Plugin Starter**,或者输入 `/starter`([截图](#截图))。

发布之后,同一个插件也能从注册表安装:

```bash
dsh plugin --profile web add -w @jiyr0119/dsh-plugin-starter@latest
```

## 从本模板生成新插件

```bash
# 全量插件(Host + 浏览器)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --title "我的插件"

# host-only:不生成 src/client、不声明 dsh.client、不构建 client
node scripts/scaffold.mjs ../my-daemon --name @me/my-daemon --host-only

# --screenshots 保留模板的 docs/images(默认删除:那些图拍的是本模板的 tab)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --screenshots

# --verify 会在生成的包内跑 install / test / typecheck / build / smoke
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

生成器会改写所有必须一致的标识字符串 —— npm 名、client bundle id、`PACKAGE_NAME`、组合行、语言命名空间、
tab kind,以及**展示身份**:插件管理标题(`--title`,缺省为裸包名)、八种语言里的 tab/引导页/命令文案、
README 里的入口名。它会丢掉模板自己的 ROADMAP/CHANGELOG 与来源说明、模板截图,以及只在模板里才成立的
章节;拒绝非空目标目录;`--host-only` 还会删掉浏览器半区,并把构建、Vitest、冒烟配置换成 Host-only 版本。
`test/scaffold.test.ts` 守住两种形态,包括"没有模板身份残留"和"生成 README 列出的每个路径都存在"。

## 改名

这些位置必须一致。生成的包已经一次性写好全部,并且使用自己的 `remote.<名字>` 命名空间和 `/<名字>` 命令,
所以两个用本模板生成的插件不会互相抢键。这张表供你只改其中一处时对照 —— 没有哪一项只是装饰:
身份一旦漂移,`test/assembly.test.ts` 会失败;词典掉队,语言对齐测试会失败。

| 位置 | 改什么 |
|---|---|
| `package.json` | `name`、`description`、`keywords` |
| `tsdown.config.ts` | `const ID = '<包名>'` |
| `src/shared.ts` | `PACKAGE_NAME`、`TAB_KIND`、`STARTER_NAMESPACE`(`remote.<ns>` 服务键)与 `COMMAND_NAME`(`/命令`,全局唯一) |
| `cordis.patch.yml` | 行的 `id`、带引号的 `name` |
| `src/client/index.tsx` | 语言命名空间 `NS` |
| `locale/en.json`、`locale/zh.json` | `meta.title` / `meta.description` —— 插件管理不激活就要读的展示元数据 |
| `src/client/locales.ts` | `tab.title`、`guide.title`、`panel.heading`、`command.label`,八本词典都要改 |
| `README.md`、`README.zh.md` | 标题与快速开始里的入口名 |

## 你的第一个真功能

示例自带两个方法:`describe`(一元)和 `watch`(流)。加自己的功能要动五个文件,按这个顺序改。
漏了 wire 类型或 descriptor 会被 typecheck 抓住,漏了文案会被语言对齐测试抓住:

| 步骤 | 文件 | 改什么 |
|---|---|---|
| 1 | `src/shared.ts` | wire 类型;需要第二个服务就再加一个命名空间常量 |
| 2 | `src/host/remote.ts` | 一个标了 `@Remote` 的公开方法(流:`@Remote({ mode: 'stream' })`,返回 async iterable) |
| 3 | `src/client/remote.ts` | 每个方法一条 descriptor:strict codec、`cancellation: { parameter: 'signal' }`,流再加 `mode: 'stream'` |
| 4 | `src/client/index.tsx` → `panel.tsx` | 通过 slot 条目的 `inject` 面暴露调用,再渲染 |
| 5 | `src/client/locales.ts` | 八本字典都要补文案 —— 否则 key 对齐测试会失败 |

两个最花时间的坑:**`mode: 'stream'` 是唯一决定"走网关流 socket 还是当一元 RPC"的字段**(漏了它,
流方法会被当成一元调用);另外 **Host 方法的参数名是从源码解析的**,所以要保持简单标识符 ——
不要解构、不要默认值、不要剩余参数。

然后按这个顺序证明它:`pnpm test`(逻辑)、`pnpm typecheck`(descriptor 与平台类型)、
`pnpm build && pnpm smoke`(产物)、[`docs/checklist.md`](docs/checklist.md) #23 的安装阶梯("它真的挂上了"),
最后在浏览器里打开一次。

## 哪些测试要留,哪些要重写

大部分用例是永远保留的护栏;有三个文件描述的是示例本身,你替换示例时它们本来就该变红 ——
那是信号,不是回归。

| 文件 | 性质 | 怎么处理 |
|---|---|---|
| `test/assembly.test.ts` | 护栏 | 保留 —— 五个身份位置必须一致 |
| `test/locales.test.ts` | 护栏 | 保留 —— 八本字典、同一 key 集、无占位符 |
| `test/platform-contract.test.ts` | 护栏 | 保留 —— 用已发布的平台类型编译贡献形状 |
| `test/config.test.ts` | 护栏 | 除非改 `Config`,否则保留 |
| `test/config-read.test.ts` | 护栏 | 保留 —— `.volatile()` 字段必须调用时读取 |
| `test/request.test.ts` | 示例 | 按你自己的入参校验重写 |
| `test/host-service.test.ts` | 示例 | 重写 —— 断言的是 `describe`/`watch` 的返回 |
| `test/dom/panel.test.tsx` | 示例 | 重写 —— 渲染的是示例面板 |
| `test/guards.test.ts` | 护栏 | 保留 —— 槽位 disposer、`apply()` 不许抛出 |
| `test/static-guards.test.ts` | 护栏 | 保留 —— 不许字面量颜色、`shared.ts` 不许浏览器全局 |
| `test/docs.test.ts` | 护栏 | 保留 —— 两份 README 与 CHANGELOG 不许漂移 |
| `test/scaffold.test.ts` | 仅模板 | 不会进入生成的包 |

## 兼容矩阵

平台包锁定在模板编写时的那条线(`0.2.2-rc.5`)——这带来可复现的构建,也带来盲区。
`.github/workflows/compat.yml` 每天对三条腿(`pinned` / `next` / `alpha`)各跑一次
`typecheck + build + test + smoke`,平台破坏性变更会变成一条红色任务,而不是一条用户反馈。

```bash
pnpm compat --dsh next --dry-run   # 这条腿会钉哪几个版本?
pnpm compat --dsh alpha            # 把 package.json 切到这条腿
pnpm compat --reset                # 还原
```

cordis 版本**从 DSH 包自身的 peer 依赖读取**,不靠猜:混线(`0.2.3-alpha.3` 配 `cordis 4.1.0`)会在
Remote 服务构造时直接失败——这正是矩阵要暴露的那类问题。

## 脚手架已经遵守的规则

1. **`package.json` 是唯一的清单来源。** `dsh.bundle.patch`、`dsh.client.platform`、`dsh.client.inject`、
   `engines.dsh`。不要再加 `dsh.plugin.json` / `manifest.json`。
2. **client bundle 的 id 等于 npm 包名**(含 scope)。不一致时什么都不会挂载。
3. **平台包保持外置**,由 loader 解析;bundle-purity 插件会在你导入非 externals 的 `@deepseek-ai/dsh-client-*`
   模块时直接报错。永远不要导入平台 UI primitives。
4. **Host 半区是普通 Node ESM。** 标准装饰器在构建期降级;`@Remote` 方法保持简单参数名,因为网关从源码解析它们。
5. **Remote 的输入由方法自己校验。** 源码模式发现只保证 JSON 安全。
6. **`apply()` 永不抛错。** 包一层 try/catch,降级时在控制台大声说明,但别让 DSH 起不来。
7. **UI 只用 `--dsw-alias-*` 令牌和自己的语言命名空间**;八种语言,key 对齐有测试。
8. **设置放在 `Config` 里**,`.volatile()` 字段解析成热改 getter —— 调用时读取(`src/host/config.ts`),
   不要挂载时快照。
9. **客户端状态放在 `apply()` 的闭包里,不要用模块级 `let`。** tab 正文是 keyed slot 条目,通过 `locale`
   座位拿到文案、通过 `inject` 面拿到 Host 调用,所以第二个客户端上下文不会共享第一个的服务。
10. **取消是一条端到端的链路。** 面板 abort 自己持有的 `AbortController`,网关把信号当作方法的保留末位参数
    转给 Host,Host 在流中途停下。

## 发布

这个包已经具备公开发布形态(`publishConfig.access: public`,`files` 决定打包内容,`lib/` 被 gitignore、
由 `prepublishOnly` 构建)。发布需要一个已认证的 npm 会话:

```bash
npm login                 # 交互式;开了 2FA 的账号发布时要 OTP
pnpm test && pnpm typecheck && pnpm build && pnpm smoke
npm publish --access public
# 或者:gh release create v0.1.0 --generate-notes → .github/workflows/publish.yml(OIDC 可信发布)
```

在 npmjs.com 把本仓库登记为该包的 Trusted Publisher 之后,发布工作流会在 GitHub Actions 里用
**Trusted Publishing**(不需要 `NPM_TOKEN` 密钥)完成发布。

提交到社区列表的流程见 `docs/checklist.md` 的对应小节。

## 许可

MIT © 2026 Jiyr0119
