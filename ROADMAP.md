# Roadmap

> 基线:**v0.5.0(npm `latest`)** · 工作区:**v0.6.0(未发布)** · 目标平台:**DSH 0.2.2-rc.5**

本文件只写**已经核对过平台能力**的条目:每条都注明依据与验收条件,不为了加功能而加功能。
This roadmap lists work grounded in verified platform capabilities, with an acceptance check per item.

## 0. 定位 / What this is

一个**模板与参考实现**,不是功能插件。判断标准只有一条:**能不能让下一个插件少踩坑**。
因此这里的"功能"指的是脚手架、检查、文档与流水线,不是业务能力。

**进入「下一步」的证据门槛**:一条工作要排进版本,必须能指向 `docs/checklist.md` 里的一条真实坑,
或一条可用离线测试复现的结构缺陷。只有"意向"没有证据的条目,写进「待观察」而不是「下一步」;
确实要靠外部条件(浏览器、平台未公开 API、母语审校)才能验证的,写清"靠什么条件解锁"。

## 1. 已完成 / Shipped

| 版本 | 内容 |
|---|---|
| 0.1.0 | 双半区骨架(Host Config + Typert Remote、右侧栏 tab、8 语言)、构建链、26 个测试、冒烟、双语文档 |
| 0.2.0 | tag 驱动的 npm 发布流水线(OIDC trusted publishing + provenance)、README 双语、装配一致性守卫 |
| 0.4.0 | 兼容矩阵:`.github/workflows/compat.yml` 按 `pinned / next / alpha` 三条腿自动跑 typecheck+build+test+smoke,`scripts/compat.mjs` 从 DSH 包自身的 cordis peer 推导配对 |
| 0.3.0 | 面板从「输入名字→问好」换成 Host 快照 + 可取消流式探针;插件管理展示元数据;`scripts/scaffold.mjs` 一条命令生成全量或 host-only 包。**未单独发布**:内容随 0.4.0 上线 |
| 0.5.0 | 生成即自洽:展示身份 sweep(`--title` 进插件管理元数据与 8 语言标签)、全量形态默认不继承模板截图、生成 README 不再引用已删文件/不再谎报用例数、生成包拥有自己的 `remote.<ns>` 与 `/<command>`;双语黄金路径与英文踩坑摘要;`pnpm preflight` 安装层预检并阻塞 CI;测试 48→55 |

## 2. 下一步 / Next

### 0.6 — 教得对:参考实现不再静默误导 · 进行中(工作区)

依据:下面每一条都是**代码里可复现的结构缺陷**或 README 与表格的自相矛盾,不是"感觉可以更好"。
面板问题的用户侧证据来自代码本身(`keepMounted` 恢复、live region 挂错位置、失败前缀重复),
生成物问题来自 `/tmp` 生成探针(实测:`'Starter'` 字面量残留、8 语言病句、悬空脚本引用)。

**范围**
- 面板状态机:首开竞态按退避自动重试;phase 进 live region、`aria-busy` 只控 running;失败只报一次且贴近
  失败的那张卡;首帧有卡片内加载态;刷新成功清掉残留的 failed 阶段。
- 生成物自洽:`TabTitle` 去掉 `'Starter'` 字面量;命令描述不再嵌入标题(8 语言);命名空间与命令名按
  scope 派生(`@a/todo-panel` 与 `@b/todo.panel` 不再撞 `todoPanel`);生成包文档不再悬空。
- 质量网:正常形态补 Host 产物冒烟(`lib/index.js`);`check:build` 断言 exports 产物存在;
  `test/guards.test.ts` 守 checklist #12 / #22 / #24 / #10;docs 测试守 CHANGELOG 与当前版本一致。
- 文档:README「三个文件描述示例」与表格一致、类型检查承诺改准、改名表补齐展示身份。

**验收**:每个新断言先写一条会失败的用例;`test / typecheck / build / check:build / smoke / preflight` 全绿;
守卫逐条做"故意破坏必须红"的演练;生成两种形态各跑一次 `--verify`。

### 0.7 — 确定性截图捕获(capture)· 规模 M

`dsh-workspace-explorer` 的 `tools/screenshot/` 表明:用真实组件 + 固定 fixture 渲染可以得到可复现的 PNG。
把它搬进模板,让新插件第一天就有自己的截图。本仓库当前**零截图基础**(无 `tools/`、无 playwright、
`smoke-client.mjs` 只调 `apply()` 不渲染),兄弟仓的"三次 sha256 一致"只是文字声明、无基线与 CI,且两仓 CSS
都没有 `font-family`,跨 OS 像素确定性未证明 —— 所以它排在 0.6 之后:先修可见行为,再一次性拍图,避免重拍两轮。

**开工条件(不是重复确认,而是两条决策 + 一条完成判据 + 一条豁免)**
1. **决策:格式与打包**。现有 README 是 webp,兄弟仓 capture 只产 PNG,两仓都没有编码步骤入仓。选定一种,
   并决定 `files` 是否继续包含 `docs/images`(现在会随 npm 包发布,`npm pack` 43 项含 6 张 webp / 268KB)。
2. **决策:工具是否随生成包旅行**。0.5.0 的非目标只说不带模板**截图**;若要求"新插件第一天就有截图",
   工具必须旅行,`--host-only` 的删除清单要同步扩(`tools/screenshot`、`screenshots` 脚本、playwright devDep)。
3. **完成判据(不是开工闸门)**:同机连续两次 capture,4 个文件(en/zh × running/cancelled)sha256 全等,
   并把哈希写进仓库;否则仍是"文字声明"。
4. **价值豁免**:capture 不指向 checklist 条目、也不是离线可复现的缺陷,按第 0 节的证据门槛需要维护者显式
   把"文档新鲜度 / 可复现性"记为第三类合格证据。没有这条豁免,capture 就只能停在「待观察」。

**范围**:`tools/screenshot/`(harness 运行时从 `/package.json` 读 bundle id)、`pnpm screenshots`、4 张图、
双语生成说明(guide 页首图仍人工实拍,且要注明同视口/同主题,避免两种来源混排)。**不做**:compat 三腿跑截图、
8 语言截图矩阵、伪造平台 UI。

### 0.8 — 视觉回归门禁(regression)· 只写触发条件

触发条件 = 0.7 的完成判据通过 **且** 单台固定 runner 上连续两次 CI capture 字节一致。启动时还要补三件事:
固定 runner 镜像、固定浏览器版本、基线更新责任人。本仓与兄弟仓都没有基线文件,跨 runner 的字体栅格化不可控,
所以这条不排期。

## 3. 明确不做 / Non-goals

- ❌ 不做业务功能(文件树、Git、终端都不属于模板)。
- ❌ 不引入第二个**构建**链(例如 Vite/Webpack),tsdown 已经覆盖两种产物;dev-only 的捕获/审计工具不在此列。
- ❌ 不依赖 `@deepseek-ai/dsh-client-ui-primitives`;需要控件就自绘。
- ❌ 不手改 README 双语文档里的图;没有真实截图就不放图。
- ❌ 不把模板自己的截图带进生成包(0.5.0 起默认删除,`--screenshots` 才保留)。
- ❌ 不做平台未提供的 RTL 与对比度自动化:DSH 0.2.2-rc.5 的 8 种语言没有 RTL,平台 token 值不在 devDeps
  —— 两者都等平台先给证据(见 0.7 的浏览器实测)。
- ❌ 不为演示面板增加业务功能(更多诊断指标、主题、动效、设置项扩展);面板只演示"模式",不演示产品。

## 4. 持续工程 / Ongoing

| 类别 | 事项 |
|---|---|
| 平台漂移 | 每次 DSH rc 发布后 24h 内跑一遍 `test/typecheck/build/check:build/smoke/preflight`,核对 `dsh.client.inject` 的行名 |
| 依赖 | tsdown / lightningcss / vitest 升级后重跑可复现性检查(class map 排序)与 `check:build` |
| 文档 | `docs/checklist.md` 每踩一个新坑补一条,格式固定为「症状 → 原因 → 做法」;英文摘要 `docs/checklist.en.md` 同步"会静默失败"的那几条 |
| 发布 | 版本号与 CHANGELOG 同一次提交;tag 与版本号必须一致(工作流会拒绝);发版后确认 CHANGELOG 顶部不再写"未发布" |
| 生成 | 改动 `scripts/scaffold.mjs` 后跑 `test/scaffold.test.ts`;改了 README 结构要确认生成物里没有断链 |
| 分发 | 采用数据仍接近 0,提交社区列表与发布说明比再加功能更能验证"用户需要什么"(按 `docs/checklist.md` 第七节) |
