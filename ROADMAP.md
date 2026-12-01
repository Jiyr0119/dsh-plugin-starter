# Roadmap

> 基线:**v0.2.0** · 目标平台:**DSH 0.2.2-rc.5**(npm `latest`)

本文件只写**已经核对过平台能力**的条目:每条都注明依据与验收条件,不为了加功能而加功能。
This roadmap lists work grounded in verified platform capabilities, with an acceptance check per item.

---

## 0. 定位 / What this is

一个**模板与参考实现**,不是功能插件。判断标准只有一条:**能不能让下一个插件少踩坑**。
因此这里的"功能"指的是脚手架、检查、文档与流水线,不是业务能力。

## 1. 已完成 / Shipped

| 版本 | 内容 |
|---|---|
| 0.1.0 | 双半区骨架(Host Config + Typert Remote、右侧栏 tab、8 语言)、构建链、26 个测试、冒烟、双语文档 |
| 0.2.0 | tag 驱动的 npm 发布流水线(OIDC trusted publishing + provenance)、README 双语、装配一致性守卫 |

## 2. 下一步 / Next

### 0.3 — 让"复制粘贴"变成"一条命令" · 规模 M

现在的改名要动 5 处(manifest、tsdown ID、shared、patch、locale NS),靠 `test/assembly.test.ts` 兜底。
下一步把它变成脚本:

- `node scripts/rename.mjs @scope/name` — 改 5 处 + 更新 README 标题,然后跑测试确认没漂移;
- 依据:Cordis 包名即 client bundle id(`dsh-client-modules` 的键),这是唯一不能猜的约束;
- 验收:在一个空目录跑一次,`pnpm test && pnpm build && pnpm smoke` 全绿,且 `grep` 不到旧包名。

### 0.3 — Host-only 变体 · 规模 S

`dsh-write-gate` 证明了很多插件只需要 Host 半区(没有浏览器 bundle、没有 i18n 词典)。
模板应当能生成两种形态:

- `--host-only` 时不生成 `src/client`、`dsh.client`、tsdown 的 client 配置;
- 验收:生成的 host-only 包能被 `dsh plugin add` 装上并出现在 `--dump-config` 里。

### 0.4 — 兼容矩阵 · 规模 S

现在 CI 只测一个 DSH 版本线。

- 在 CI 里对 `0.2.2-rc.5` 与 npm `next` 各跑一次 `typecheck` + `build`(不跑真机);
- 依据:`engines.dsh` 决定安装兼容性,但类型与产物形状要自己盯;
- 验收:rc 更新时红/绿能区分"平台破坏性变更"与"本包问题"。

### 0.4 — 截图与视觉回归 · 规模 M

`dsh-workspace-explorer` 的 `tools/screenshot/` 已经证明:用真实组件 + 固定 fixture 渲染出的截图
可以做到三次运行 PNG sha256 一致。把同一套搬到模板里,让新插件第一天就有可复现的截图。

## 3. 明确不做 / Non-goals

- ❌ 不做业务功能(文件树、Git、终端都不属于模板)。
- ❌ 不引入第二个构建链(例如 Vite/Webpack),tsdown 已经覆盖两种产物。
- ❌ 不依赖 `@deepseek-ai/dsh-client-ui-primitives`;需要控件就自绘。
- ❌ 不手改 README 双语文档里的图;没有截图就不放图。

## 4. 持续工程 / Ongoing

| 类别 | 事项 |
|---|---|
| 平台漂移 | 每次 DSH rc 发布后 24h 内跑一遍 `test/typecheck/build/smoke`,核对 `dsh.client.inject` 的行名 |
| 依赖 | tsdown / lightningcss / vitest 升级后重跑可复现性检查(class map 排序) |
| 文档 | `docs/checklist.md` 每踩一个新坑补一条,格式固定为「症状 → 原因 → 做法」 |
| 发布 | 版本号与 CHANGELOG 同一次提交;tag 与版本号必须一致(工作流会拒绝) |
