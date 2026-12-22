# dsh-plugin-starter

[English](README.md) | **中文**

<!-- badges:start -->
[![License](https://img.shields.io/github/license/Jiyr0119/dsh-plugin-starter)](LICENSE)
[![CI](https://github.com/Jiyr0119/dsh-plugin-starter/actions/workflows/ci.yml/badge.svg)](https://github.com/Jiyr0119/dsh-plugin-starter/actions/workflows/ci.yml)
[![npm](https://img.shields.io/npm/v/@jiyr0119/dsh-plugin-starter)](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter)
[![npm downloads](https://img.shields.io/npm/dt/@jiyr0119/dsh-plugin-starter)](https://www.npmjs.com/package/@jiyr0119/dsh-plugin-starter)
![DSH](https://img.shields.io/badge/DSH-0.3.0--rc.x-4c8dff)
[![Awesome DSH Plugin](https://awesome-dsh-plugin.com/badge.svg)](https://awesome-dsh-plugin.com)
<!-- badges:end -->

一个已经能构建、能测试、能安装、能挂载的 **DeepSeek Harness(DSH)原生插件骨架**。它是
[`dsh-workspace-explorer`](https://github.com/Jiyr0119/dsh-workspace-explorer) 剥离业务逻辑后的脚手架。

## 为什么不直接用官方模板?


`dsh-doc` 给的是**文件形状**:21 行 `package.json` + 手写 `client.js`。这够把插件挂上去,不够长期维护。
本仓库沿用同一份契约,把工程补在周围:

| | 官方模板 | 本模板 |
|---|---|---|
| 源码 | 手写 JS + `client.js` | TSX 编译成 loader bundle + 纯 Node ESM |
| 改名 | 手改约 10 处 | 一条命令重写身份、八种语言与 README |
| 构建 | 「用部署方的工具链」 | tsdown + lightningcss、`check:build`、`exports` 真能解析 |
| 测试 | 无 | 202 个用例:身份一致、语言对齐、请求校验、平台契约、展示元数据、DOM、契约检查、兼容探测 |
| 升级 | 等用户报错 | 每天三腿矩阵(pinned / next / alpha),cordis 从平台自己的 peer 读 |
| 详情页 | 回退到 README | 一行配图的详情文档(`meta.detail`)+ 家族图标,两者都由契约检查守住 |
| 装完之后 | — | 契约检查读 profile 里真正挂载的那一份,报出那些不吭声的失败 |

如果它替你省下过一次调试,点个 star 能让下一个插件作者找到它。

## 截图

面板截图：先是当前版本的真实运行实拍，下面是保留作版式参考的历史截图（0.7/旧版）。

## 真实运行面板

![DSH 0.3.0-rc.3 中运行的「插件起步模板」v0.8.2 真实面板（中文界面）](docs/images/panel-v0.8.2.png)

当前构建的实拍：**DSH 0.3.0-rc.3** web、隔离 profile、`@jiyr0119/dsh-plugin-starter` **v0.8.2**
（0.x.2 构建）、**中文界面**。1280×800 深色主题整页截图，展示发布形态的面板：第 01 步的「工作区」
显示 `—`（从 0.8.2 起 `showWorkspacePath` 默认关闭），第 03 步按契约规则检查装进 profile 的这一份；
左下角的标注写着插件名与版本。面板随 DSH 的界面语言切换，英文界面使用同一组步骤与
`locale/en.json` / `src/client/locales.ts` 的文案。

## 历史截图（0.7/旧版）

下面六张图是 0.7 及更早构建的实拍与渲染，只作版式参考——**没有一张是上方当前 0.8.2 构建的实拍**。

装进 profile 之后,插件会在右侧栏的引导页里多出一个星标条目,和平台自带工具排在一起（图为 DSH `0.2.2-rc.5` 上的旧版）:

![右侧栏引导页里的「插件起步模板」条目](docs/images/guide-zh.webp)

点开它就是一个原生标签页。面板本身就是这个模板的引导页,五步按顺序排好:第 01 步用一次一元 Typert Remote
调用读回 Host 快照,证明两半是通的;第 02 步跑一条随时可停的流;第 03 步把装进 profile 的这一份按「坏了
也不会报错」的规则逐项检查(包名与 bundle id、组合行、导出、打包文件、语言元数据、展示元数据、引擎范围);
第 04 步把要改的两个文件和重新构建的命令交到你手上;第 05 步不离开 DSH 就能生成一个新插件:

![插件起步模板面板:Host 快照与正在接收的流](docs/images/panel-zh.webp)

`停止` 会 abort 面板持有的 `AbortController`,网关把信号当作方法的保留末位参数转给 Host,Host 在流中途
停下,而不是把五拍发完 —— 通路变成虚线,状态行写「已取消」:

![取消流之后的同一个面板](docs/images/cancel-zh.webp)

面板随 DSH 的界面语言切换，八种语言齐全；英文界面下的同一组截图见
[README.md](README.md)。由于是历史截图，与当前构建的差异如下：

- 引导页两张是在 DSH `0.2.2-rc.5` 上的实拍。英文卡片仍是旧标题 `Plugin Starter`，两张卡片都还是旧
  描述；当前元数据标题是 `Plugin starter` / `插件起步模板`，描述见 `locale/*.json`。
- 面板与取消四张是 0.8 开发期用平台令牌在 380px（2x 下 760px）对 0.7 面板做的确定性渲染。契约报告只有
  六项，而当前构建报八项（图标与详情两项是之后加的）；第 01 步还显示着真实的宿主工作目录路径
  （`/Users/...`）。从 0.8.2 起该路径默认隐藏，要在设置里打开 `showWorkspacePath` 才会显示。

它们只作版式示意，本轮没有重拍；当前面板见[真实运行面板](#真实运行面板)。

**你能拿到什么**

- **两半都接好,而且接了真东西** — Host 入口带 `Config`(可热改、持久化)和两个 Typert Remote 方法:
  一个一元快照、一个**可取消的流**。浏览器 bundle 注册**原生右侧栏标签页**,其正文是带 `locale` 与
  `inject` 座位的 keyed slot 条目,外加 `/starter` 命令和八种语言。
- **难以重新摸索的构建链** — tsdown + lightningcss、`window.__ModuleLoader__` 包装、Host 半区的标准装饰器降级、
  平台模块外置、CSS Modules 内联。
- **能抓住经典错误的测试** — 清单/打包器/补丁三处包名一致、补丁加引号、语言 key 对齐、请求校验、
  Host 服务的端到端执行、对照已发布平台类型的编译期契约,以及渲染真实面板组件的 DOM 测试。
- **能装,不只是能编译** — `locale/{en,zh}.json` 的展示元数据带 `meta.detail`,详情文档 `docs/DETAIL.md`
  只嵌一张自包含的 `docs/preview.svg`,再加家族规范的 `icon.svg` 导出;插件管理里看到的是真实标题、
  描述、详情页和图标,而不是包名和默认占位图。
- **平台不替你做的契约检查** — 第 03 步读的是 profile 真正挂载的那一份，专查那些「哪儿都不报错」的失败：
  bundle id 与包名不一致、组合行里的作用域没加引号、导出的文件不存在、声明的打包文件没发出去、语言元数据
  为空、引擎范围缺失 —— 再加上插件管理不激活就要读的展示资源:图标解不出来、详情文档缺失/超限/不是
  一行配图。每条都带观测值和修法,一个按钮把整份报告复制走。
- **不离开 DSH 就能生成下一个插件** — 第 05 步填包名、目标目录、可选标题,并勾选是否 host-only;点「生成」
  后由 Host 侧的 `scaffold` Remote 调用本仓库自带的生成器,返回 `{ ok, directory, output }`:生成目录与
  合并输出(stdout/stderr)的末尾,失败时带回原因。目标目录必须为空或尚不存在。
- **构建后冒烟检查** — 真的加载 `lib/client.js`,断⾔ bundle id,并用桩客户端上下文调用 `apply()`。
- **记录踩坑的文档** — [`docs/checklist.md`](docs/checklist.md) 把脚手架里编码的每个坑列成「症状 → 原因 → 做法」;
  [`docs/checklist.en.md`](docs/checklist.en.md) 是其中「会静默失败」那些条的英文摘要。

```
src/
  index.ts            Host 入口:Config + 一个服务
  host/config.ts      读取热改设置(volatile getter)
  host/remote.ts      Typert Remote 服务(@Remote describe + 一条流)
  host/request.ts     零依赖的请求校验(有单元测试)
  client/index.tsx    语言 + keyed slot 标签页(locale/inject 座位)+ 命令 + Remote 挂载
  client/register-slot.ts  安全注册槽位:显式 priority、去重、逐点 catch
  client/panel.tsx    Host 快照 + 可取消探针(DOM 测试)
  client/remote.ts    手写 descriptor:一元 + 流($mount)
  client/locales.ts   zh/en/ja/es/fr/de/ru/pt,单一命名空间
  shared.ts           两半共用的名字与 wire 类型
test/                 202 个单元 + DOM + 契约用例
locale/{en,zh}.json   插件管理的标题/描述/详情文档
icon.svg              36×36 家族图标,以 ./icon 导出
docs/DETAIL.md        `meta.detail` 指向的详情文档
docs/DETAIL.zh.md     它的中文版
docs/preview.svg      两份文档共用的那张配图
docs/images/          README 截图（0.8.2 实拍 + 历史 en/zh 图）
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
| DSH `0.3.0-rc.2` CLI | `dsh plugin add` 往 profile 里装插件,平台 devDependencies 也钉在这条线 | `dsh --version` |

`dsh` 来自 `@deepseek-ai/dsh` 包(`npm i -g @deepseek-ai/dsh@0.3.0-rc.2`),或者来自你本来就在跑的 Harness。
它把 profile 放在 `$DSH_HOME/profiles`(默认 `~/.dsh/profiles`);把 `DSH_HOME` 指到临时目录是
`pnpm preflight` 的做法,所以验证不会碰你真正的 profile。

`0.3.0-rc.2` 的 CLI 自己声明的是 `node: ^24.22.3 || >=26.13.1`。在 Node 22 上 npm 只会警告,CLI 仍能跑;
CI 用的是 Node 24,也就是本模板验证过的那套组合。

`dsh plugin add -w file:$PWD` 链接的是这个工作区而不是 tarball,所以**先 build 再 add**:`pnpm build`。

## 快速开始

```bash
pnpm install
pnpm test        # 202 个用例:语言、请求校验、Config、Host 服务、装配一致性、平台契约、展示元数据、DOM、兼容探测
pnpm typecheck
pnpm build       # lib/index.js + lib/client.js + lib/types
pnpm smoke       # 加载构建产物并用桩上下文调用 apply()
```

`showWorkspacePath` 默认关闭。需要第 01 步显示 Host 工作目录、`listInstalled` 返回 profile 的
`node_modules` 路径、契约报告带上被检查包的根目录时，在插件设置里打开这个可热改的 `Config` 字段。
默认关闭时这些字段为 `null` / 空，复制出的报告也会省略 `root` 行。

### 在 DSH 里试用这个脚手架

```bash
# 0) 与下面 1–2 等价,但隔离且可重复(需要 dsh CLI)
pnpm preflight

# 1) 手动:一次性的临时 profile,不碰 ~/.dsh
export DSH_HOME=$(mktemp -d)
dsh plugin --profile preflight add -w "file:$PWD"
dsh --profile preflight --dump-config | grep -A1 plugin-starter
rm -rf "$DSH_HOME"

# 2) 真实 profile:右侧栏引导页出现标签页
dsh plugin --profile web add -w "file:$PWD"
```

然后打开右侧栏 → 引导页 → **插件起步模板**,或者输入 `/starter`([截图](#截图))。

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

# --screenshots 保留模板的 docs/images(默认删除:那些图拍的是本模板的标签页)
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --screenshots

# --verify 会在生成的包内跑 install / test / typecheck / build / smoke
node scripts/scaffold.mjs ../my-plugin --name @me/my-plugin --verify
```

同样的生成也可以从面板发起:右侧栏标签页的第 05 步填包名、目标目录、可选标题和是否 host-only,不用离开
DSH 就能把新插件生成出来。目标目录和上面的命令一样 —— 必须是空目录,或者还不存在 —— 且不能落在本包、
`~/.dsh` 或当前 profile(`DSH_HOME`)内部。可选的显示标题(`--title` 或面板里的「显示标题」)最多 120 个
字符,不能含换行或控制字符。

生成器会改写所有必须一致的标识字符串 —— npm 名、client bundle id、`PACKAGE_NAME`、组合行、语言命名空间、
标签页 kind,以及**展示身份**:插件管理标题(`--title`,缺省为裸包名)、八种语言里的标签页/引导页/命令文案、
README 里的入口名。它会丢掉模板自己的 ROADMAP/CHANGELOG 与来源说明、模板截图,以及只在模板里才成立的
章节;拒绝非空目标目录;`--host-only` 还会删掉浏览器半区,并把构建、Vitest、冒烟配置换成 Host-only 版本。
`test/scaffold.test.ts` 守住两种形态，包括「没有模板身份残留」和「生成 README 列出的每个路径都存在」。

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
| `locale/en.json`、`locale/zh.json` | `meta.title` / `meta.description` / `meta.detail` —— 插件管理不激活就要读的展示元数据与详情文档 |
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

两个最花时间的坑:**`mode: 'stream'` 是唯一决定「走网关流 socket 还是当一元 RPC」的字段**(漏了它,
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
| `test/compat.test.ts` | 护栏 | 保留 —— 不可用的 `next`/`alpha` 腿带原因跳过；`pinned` 仍真跑且会红 |
| `test/request.test.ts` | 示例 | 按你自己的入参校验重写 |
| `test/host-service.test.ts` | 示例 | 重写 —— 断言的是 `describe`/`watch` 的返回 |
| `test/dom/panel.test.tsx` | 示例 | 重写 —— 渲染的是示例面板 |
| `test/dom/css-injection.test.tsx` | 护栏 | 保留 —— 热更新就地替换已有 style 标签的 CSS |
| `test/guards.test.ts` | 护栏 | 保留 —— 槽位 disposer、`apply()` 不许抛出 |
| `test/client-slots.test.ts` | 护栏 | 保留 —— 槽位账本语义:priority、重复 apply 幂等、单点失败隔离 |
| `test/static-guards.test.ts` | 护栏 | 保留 —— 不许字面量颜色、`shared.ts` 不许浏览器全局 |
| `test/docs.test.ts` | 护栏 | 保留 —— 两份 README 与 CHANGELOG 不许漂移 |
| `test/inspect.test.ts` | 护栏 | 保留 —— 契约检查要报出真正坏掉的项(含展示元数据) |
| `test/metadata.test.ts` | 护栏 | 保留 —— 图标、详情文档与配图必须一直可发布 |
| `test/host-scaffold.test.ts` | 仅模板 | 生成的包里没有生成器可驱动,相关用例自动跳过 |
| `test/scaffold.test.ts` | 仅模板 | 不会进入生成的包 |

## 兼容矩阵

平台包锁定在模板编写时的那条线(`0.3.0-rc.2`)——这带来可复现的构建,也带来盲区。
`.github/workflows/compat.yml` 每天检查三条腿(`pinned` / `next` / `alpha`);能解析的腿会真跑
`typecheck + build + test + smoke`,平台破坏性变更会变成一条红色任务,而不是一条用户反馈。

```bash
pnpm compat --dsh next --dry-run   # 这条腿会钉哪几个版本?
pnpm compat --dsh alpha            # 把 package.json 切到这条腿
pnpm compat --reset                # 还原
```

cordis 版本**从 DSH 包自身的 peer 依赖读取**,不靠猜:`0.3.0-rc.2` 声明的是 `@deepseek-ai/cordis ~4.2.0`,
把上一条线的 `cordis 4.1.0` 混进来,Remote 服务在构造时就会直接失败——这正是矩阵要暴露的那类问题。

`pinned`（`0.3.0-rc.2`）是精确版本，每次都会真跑。`next` 与 `alpha` 是移动的 dist-tag，所以先用一个
`probe` 任务问注册表：标签不存在、三个平台包对标签指向的版本不一致，或该版本还没发布时，这一腿会被跳过
（显示为 skipped/neutral），原因以 notice 写进 probe 日志 —— 上游尚未发布不算兼容性失败。能解析的腿会
真跑 `typecheck + build + test + smoke`，那里失败仍然是红的：矩阵没有用 `continue-on-error`。
`pnpm compat --probe next alpha` 可在本地问同样的问题，不改 `package.json`。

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
9. **客户端状态放在 `apply()` 的闭包里,不要用模块级 `let`。** 标签页正文是 keyed slot 条目,通过 `locale`
   座位拿到文案、通过 `inject` 面拿到 Host 调用,所以第二个客户端上下文不会共享第一个的服务。
10. **取消是一条端到端的链路。** 面板 abort 自己持有的 `AbortController`,网关把信号当作方法的保留末位参数
    转给 Host,Host 在流中途停下。
11. **客户端插件跑在 React 19 上。** `react`、`react/jsx-runtime`、`react-dom`、`react-dom/client` 全部外置,
    由 loader 的模块表提供;本包按 `@types/react` / `@types/react-dom` `~19.3` 编译,并声明 `^19.3.1` 的
    peer。全局 `JSX` 命名空间已删除 —— 从 `react` 导入 `type JSX`;`useRef` 必须带参数。
12. **每一次槽位注册都走 `registerSlot()`**(`src/client/register-slot.ts`):调用点显式写出 `priority` 并
    注明理由;先用 `entries()` 预检,第二次装载时跳过而不是抛错;控制器交给 `ctx.effect`;注册调用在
    inject 回调内部 catch —— 延迟声明路径是 `queueMicrotask` 里裸抛,插件的 `try`/`catch` 接不住。
13. **CSS Modules 热更新就地替换。** bundle 注入的 `<style data-plugin-css="<包名>/<文件>.css">` 在页面里已存在时
    复用该标签,只在 CSS 内容不同时改写 `textContent`,不再「只有查不到标签才注入」。热更新后的 bundle
    无需整页刷新就能生效;`test/dom/css-injection.test.tsx` 用带旧标签的页面执行生成片段,构建后检查再守住
    真实的构建产物。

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

<!-- family:start -->
## DSH 插件系列

同一作者（@jiyr0119）的其余插件（GitHub · npm）：

- [任务舱 · Mission Deck](https://github.com/Jiyr0119/dsh-mission-deck) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-mission-deck) — 会话级任务卡：冻结验收、记录证据、stale 校验、关闭校验
- [工作区文件检索 · Workspace Explorer](https://github.com/Jiyr0119/dsh-workspace-explorer) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-workspace-explorer) — 右侧栏文件树、搜索、@ 引用与冲突检测编辑
- [Git 审阅 · Git Review](https://github.com/Jiyr0119/dsh-git-review) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-git-review) — 右侧栏逐文件 diff、按 hunk 暂存提交
- [本地服务控制台 · Service Console](https://github.com/Jiyr0119/dsh-service-console) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-service-console) — 发现本地端口与服务，安全查看/停止/重启
- [写入前审阅闸门 · Write Gate](https://github.com/Jiyr0119/dsh-write-gate) · [npm](https://www.npmjs.com/package/@jiyr0119/dsh-write-gate) — write / edit / apply_patch 执行前人工放行或拒绝
<!-- family:end -->

## 许可

MIT © 2026 Jiyr0119
