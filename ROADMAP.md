# Roadmap

> 基线:**v0.5.0(npm `latest`)** · 目标平台:**DSH 0.2.2-rc.5**

本文件只写**已经核对过平台能力**的条目:每条都注明依据与验收条件,不为了加功能而加功能。
This roadmap lists work grounded in verified platform capabilities, with an acceptance check per item.

## 0. 定位 / What this is

一个**模板与参考实现**,不是功能插件。判断标准只有一条:**能不能让下一个插件少踩坑**。
因此这里的"功能"指的是脚手架、检查、文档与流水线,不是业务能力。

**进入「下一步」的证据门槛**:一条工作要排进版本,必须能指向 `docs/checklist.md` 里的一条真实坑,
或一条可用离线测试复现的结构缺陷。只有"意向"没有证据的条目,写进「待观察」而不是「下一步」。

## 1. 已完成 / Shipped

| 版本 | 内容 |
|---|---|
| 0.1.0 | 双半区骨架(Host Config + Typert Remote、右侧栏 tab、8 语言)、构建链、26 个测试、冒烟、双语文档 |
| 0.2.0 | tag 驱动的 npm 发布流水线(OIDC trusted publishing + provenance)、README 双语、装配一致性守卫 |
| 0.4.0 | 兼容矩阵:`.github/workflows/compat.yml` 按 `pinned / next / alpha` 三条腿自动跑 typecheck+build+test+smoke,`scripts/compat.mjs` 从 DSH 包自身的 cordis peer 推导配对 |
| 0.3.0 | 面板从「输入名字→问好」换成 Host 快照 + 可取消流式探针(keyed slot 的 `inject` 面、会话闭包状态、流式 Remote);插件管理展示元数据(locale + icon);`scripts/scaffold.mjs` 一条命令生成全量或 host-only 包。**未单独发布**:npm 上 0.2.0 之后直接是 0.4.0,本行内容随 0.4.0 上线 |
| 0.5.0 | 生成即自洽:生成器的展示身份 sweep(`--title` 写进插件管理元数据与 8 语言标签)、全量形态默认不再继承模板截图、生成 README 不再引用已删文件/不再谎报用例数;双语黄金路径(前置条件、首个真功能配方、保留/替换测试表)与英文踩坑摘要;隔离 `DSH_HOME` 的安装层预检(已在 CI 里阻塞);生成包自带独立的 `remote.<ns>` 命名空间与 `/命令` |

## 2. 下一步 / Next

### 0.6 — 确定性截图捕获(capture)· 规模 M

`dsh-workspace-explorer` 的 `tools/screenshot/` 表明:用真实组件 + 固定 fixture 渲染,可以得到可复现的
PNG。把它搬进模板,让新插件第一天就有自己的截图 —— 但要落在证据门槛内:本仓库当前**没有**任何截图
基础(无 `tools/`、无 playwright、`smoke-client.mjs` 只调 `apply()` 不渲染),兄弟仓的"三次 sha256 一致"
只是文字声明、无基线与 CI,且两仓 CSS 都没有 `font-family`,跨 OS 像素确定性未证明。

**开工闸门(三条全过才动手)**
1. 同机连续两次 capture,4 个文件 sha256 全等(样本:en/zh × running/cancelled);
2. 维护者明文确认"dev-only 捕获工具不算第二条构建链"(`ROADMAP` 非目标只反对再引入一条**构建**链);
3. webp/PNG 取舍已定(现有 README 是 webp,兄弟仓 capture 只产 PNG,两仓都没有编码步骤入仓)。

**范围**:`tools/screenshot/`、`pnpm screenshots`、4 张图、README 生成说明;harness 运行时从 `/package.json`
读 bundle id,避免 `.js/.html` 逃出身份改写;`--host-only` 同步删除工具、脚本与 playwright devDep;
`npm pack --dry-run` 不含 `tools/`。**不做**:compat 三腿跑截图、8 语言矩阵、伪造平台 UI(guide 页首图仍人工实拍)。

### 0.7 — 视觉回归门禁(regression)· 闸门后

触发条件 = 0.6 的闸门 1 通过 **且** 单台固定 runner 上连续两次 CI capture 字节一致。
本仓与兄弟仓都没有基线文件,跨 runner 的字体栅格化不可控,所以这条不排期,只写触发条件。
候选实现(择一,届时再评):`git diff --exit-code docs/images` 或 vitest browser 的 `toMatchScreenshot`
(自带基线与阈值,但需要第三个 test project)。

## 3. 明确不做 / Non-goals

- ❌ 不做业务功能(文件树、Git、终端都不属于模板)。
- ❌ 不引入第二个**构建**链(例如 Vite/Webpack),tsdown 已经覆盖两种产物;dev-only 的捕获/审计工具不在此列。
- ❌ 不依赖 `@deepseek-ai/dsh-client-ui-primitives`;需要控件就自绘。
- ❌ 不手改 README 双语文档里的图;没有真实截图就不放图。
- ❌ 不把模板自己的截图带进生成包(0.5.0 起默认删除,`--screenshots` 才保留)。

## 4. 持续工程 / Ongoing

| 类别 | 事项 |
|---|---|
| 平台漂移 | 每次 DSH rc 发布后 24h 内跑一遍 `test/typecheck/build/smoke/preflight`,核对 `dsh.client.inject` 的行名 |
| 依赖 | tsdown / lightningcss / vitest 升级后重跑可复现性检查(class map 排序) |
| 文档 | `docs/checklist.md` 每踩一个新坑补一条,格式固定为「症状 → 原因 → 做法」;英文摘要 `docs/checklist.en.md` 同步"会静默失败"的那几条 |
| 发布 | 版本号与 CHANGELOG 同一次提交;tag 与版本号必须一致(工作流会拒绝) |
| 生成 | 改动 `scripts/scaffold.mjs` 后跑 `test/scaffold.test.ts`;改了 README 结构要确认生成物里没有断链 |
