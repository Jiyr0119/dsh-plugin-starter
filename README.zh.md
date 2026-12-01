# dsh-plugin-starter

[English](README.md) | **中文**

一个已经能构建、能测试、能安装、能挂载的 **DeepSeek Harness(DSH)原生插件骨架**。它是
[`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer) 剥离业务逻辑后的脚手架。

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
- **记录踩坑的文档** — [`docs/checklist.md`](docs/checklist.md) 把脚手架里编码的每个坑列成「症状 → 原因 → 做法」。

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
test/                 48 个单元 + DOM + 契约用例
locale/{en,zh}.json   插件管理的标题/描述
icon.svg              以 ./icon 导出
scripts/smoke-client.mjs
scripts/scaffold.mjs  用本模板生成新插件(全量或 host-only)
scripts/compat.mjs    把平台依赖切到某条 DSH 版本线
cordis.patch.yml      组合行
tsdown.config.ts      Host(ESM)+ Client(CJS 闭包)构建
```

## 快速开始

```bash
pnpm install
pnpm test        # 48 个用例:语言、请求校验、Config、Host 服务、装配一致性、平台契约、DOM
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # 加载构建产物并用桩上下文调用 apply()
```

### 在 DSH 里试用这个脚手架

```bash
# 1) 临时 profile:证明补丁能解析、行能进组合
dsh plugin --profile preflight add -w "file:$PWD"
dsh --profile preflight --dump-config | grep -A1 plugin-starter
rm -rf ~/.dsh/profiles/preflight

# 2) 真实 profile:右侧栏引导页出现 tab
dsh plugin --profile web add -w "file:$PWD"
```

然后打开右侧栏 → 引导页 → **Plugin Starter**,或者输入 `/starter`。

发布之后,同一个插件也能从注册表安装:

```bash
dsh plugin --profile web add -w @jiyr0119/dsh-plugin-starter@latest
```

## 从本模板生成新插件

```bash
# 全量插件(Host + 浏览器)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin

# host-only:不生成 src/client、不声明 dsh.client、不构建 client
node scripts/scaffold.mjs ../my-daemon --name @me/my-daemon --host-only

# --verify 会在生成的包内跑 install / test / typecheck / build / smoke
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

生成器会改写所有必须一致的标识字符串,丢掉模板自己的 ROADMAP/CHANGELOG 与来源说明,拒绝非空目标目录;
`--host-only` 还会删掉浏览器半区,并把构建、Vitest、冒烟配置换成 Host-only 版本。两种形态都由
`test/scaffold.test.ts` 守着。

## 改名(必须一起改的五个地方)

上面的脚本会一次改完这五处;这张表是它写了什么,供你只改其中一处时对照。

| 位置 | 改什么 |
|---|---|
| `package.json` | `name`、`description`、`keywords` |
| `tsdown.config.ts` | `const ID = '<包名>'` |
| `src/shared.ts` | `PACKAGE_NAME`、`TAB_KIND`(想要别的服务键再改 `STARTER_NAMESPACE`) |
| `cordis.patch.yml` | 行的 `id`、带引号的 `name` |
| `src/client/index.tsx` | 语言命名空间 `NS` |

一旦这几处漂移,`test/assembly.test.ts` 会失败 —— 这正是它的用途。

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
