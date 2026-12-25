# Roadmap

> 基线:**v0.11.2(待发布;npm `latest` 为 v0.8.5)** · 目标平台:**DSH 0.3.0-rc.5**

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
| 0.6.0 | 教得对:面板状态机(首开退避重试、phase 进 live region、失败只报一次且贴着失败卡、卡片内加载态)、生成物自洽(去掉 `'Starter'` 字面量、命令描述不再嵌标题、命名空间/命令按 scope 派生、文档无悬空引用)、质量网(正常形态 Host 产物冒烟、`check:build`、#12/#22/#24/#10 守卫、CHANGELOG 与版本一致性断言);测试 55→72 |
| 0.7.0 | 契约自检(读 profile 装的那一份,逐项报告静默失败)、五步面板重做、应用内生成向导、`listInstalled`/`inspect`/`scaffold` 三个 Remote 方法;**未单独发布**,内容随 0.8.0 上线 |
| 0.8.0 | 展示元数据统一:家族图标、`meta.detail` 与详情文档/预览图;契约检查新增 `display.icon`/`display.detail` 并改为结构化解码(SVG 良构、PNG CRC、JPEG/WebP 完整性、realpath 路径边界);生成包文案按形态改写;`canScaffold` 首开竞态修复;发布前收口生成/检查目录边界(拒绝 `~/.dsh`、profile、模板内部与非空目录)、复制/表单/旧报告无障碍;面板体验打磨(修法可见、生成表单必填与播报、契约检查退避、390px 换行、焦点环);测试 72→167 |
| 0.8.1 | 槽位注册崩溃安全:显式 `priority`、`entries()` 预检、逐点 catch、控制器交给 `ctx.effect`;新增 `src/client/register-slot.ts` 与 `test/client-slots.test.ts`;测试 167→177 |
| 0.8.2 | 收尾加固:`scaffold` 标题限长(≤120)并拒换行/控制字符、目录 realpath 边界补测;`showWorkspacePath` 默认 `false`,工作目录与诊断根路径仅在显式开启后回传;兼容矩阵 `next`/`alpha` 先 probe,上游未发布则带原因跳过、`pinned` 始终真跑且真红;占位文字对比度升到 `label-secondary`;截图说明如实标注未重拍;测试 177→197 |
| 0.8.3 | 热修 CSS Modules 热更新:注入片段改为「已有 `style[data-plugin-css]` 即复用并就地改写 `textContent`(内容不同才写),不存在才创建/追加」,保留 `dataset`/tagId 与 `[hash]_[local]`;新增 DOM 回归(`test/dom/css-injection.test.tsx`,先红后绿)、`smoke-client` 用真实构建产物做旧标签热重跑、`check:build` 静态拒绝旧 `querySelector(...) === null` 包裹;生成器全量与 host-only 形态继承/清理;测试 197→202 |
| 0.8.4 | UI 规范统一(无功能变更):`checkRow` 命中区 ≥24px、圆角改用 `--dsw-radius-*` token;生成 README 剥离原作者徽章与系列链接;README 补 Awesome 徽章 |
| 0.8.5 | 适配 DSH 0.3.0-rc.4:平台 devDependencies 升到 rc.4,测试与类型检查通过 |
| 0.9.0 | 一键可用闭环:面板第 05 步改为两张模板卡片(带界面 / 纯后台),生成成功后「安装到 DSH」经新 Host 流 `starter.install` 依次跑 `deps`(`pnpm install --ignore-workspace`)→ `build`(`pnpm build`)→ `register`(`installBundle(directory, { enabled: true })`)→ `verify`(`listBundles`),以 `stage` 事件逐阶段上报、恰好一个 `done` 收尾(拒绝/失败/取消都带稳定 `code`;`register`/`verify` 失败原因同时写进 `output` 与 `done.message`);只有 `restart-required` 算「成功但需重启」并跳过可观察校验,`overridden`/未知值报 `register-failed`;命令前先校验 `dsh.bundle.patch`(缺失/非文件/逃出目录即 `not-generated`);`deps`/`build` 优先用 `profileContext.packageManager` 自带的 pnpm(打包的 Desktop 没有全局 pnpm 也能装);生成与安装共用 canonical/realpath 边界(模板包、`~/.dsh`、活动 home/profile 以 `profileContext.dir`/`.home` 为准,`$DSH_HOME`/`$DSH_PROFILE_DIR` 回退);8 语言词条 +38/-1;测试 202→255(新增 `test/host-install.test.ts` 35 例、DOM 41→59) |
| 0.10.0 | 模板库:第 05 步改为四张模板卡片(`full` 带界面起步 / `host-only` 纯后台起步 / `command` 斜杠命令 / `tool` Agent 工具),请求发 `template`、旧 `hostOnly` 仍兼容、未知模板稳定 `template-invalid`;生成器 CLI 加 `--template full\|host-only\|command\|tool`(`--host-only` 旧别名,显式 `--template` 优先,`--screenshots` 仅 full);`command`/`tool` 从 `scripts/templates/shared/` + 各自 overlay 组装成干净 Host-only 包(无 starter demo/Remote/安装流水线/docs/ROADMAP/CHANGELOG/生成器/模板源码/client,不复制 lockfile;保留 build/test/typecheck/smoke/check:build/compat/preflight/CI);派生名唯一且合法(scope 参与;`command` 用 `a-z0-9_-`、数字开头补 `cmd-`;`tool` 用 snake_case、数字开头补 `t_`、`run_code`→`plugin_run_code`);8 语言 +5 词条;测试 255→270(scaffold 10→16、host-scaffold 16→20、DOM 59→64);生成包自计数 full 254(237+17)、host-only 161(144+17);两个干净模板真跑 `--verify` 与 `pnpm preflight` 通过 |
| 0.11.0 | 第五个模板「侧栏面板」:第 05 步扩为五张卡片(`full` / `host-only` / `command` / `tool` / `panel`),`--template panel` 由 `scripts/templates/shared/` + `panel-shared/` + `panel/` 三层组装成干净 Host + 浏览器包(Host `Config.greeting` + 一元 `greet({ name }) → { message, at }`,错误码 `<namespace>/bad-request`;右侧栏标签页 kind/行 id/导出 name = `plugin-<slug>` 防劫持(`guide` → `plugin-guide`),Remote 命名空间 = camelCase 且原型安全(`constructor` → `pconstructor`),client 以 `Object.hasOwn` 读挂载面;keyed 槽位 + 8 语言词典 + 输入/加载/回复/错误面板(`role="status"` 始终渲染)+ 手写 descriptor/strict codec/`callGreet` + 仅 token 的 CSS;7 个测试文件 42 例:Host 5/Remote 6/身份 7/语言 5/样式 4/客户端 8/DOM 7;纯生成 39 文件;双 bundle tsdown + CSS Modules 热更新 + 装饰器降级;双工程 vitest;双冒烟 + check:build + preflight + CI);占位符新增 `{{SLUG}}`/`{{NAMESPACE}}`/`{{TITLE_LITERAL}}`,标题里的 `*/`、引号与 `$&`/`$1` 安全;仓库自身钉线对齐 0.3.0-rc.4(CI 全局 CLI / pinned 腿 / `cordis ~4.2.1`);8 语言 +2 词条;测试 270→280(scaffold 16→22、host-scaffold 20→23、DOM 64→65);生成包自计数 full 258(238+20)、host-only 164(144+20),panel 42 例;panel 干净模板真跑 `--verify` 与 `pnpm preflight` 通过 |
| 0.11.1 | 适配 DSH 0.3.0-rc.5:仓库与模板的 `@deepseek-ai/dsh-*` 平台依赖从 rc.4 对齐到 rc.5,`engines.dsh` 保持不变(仍接受 rc.5);按实际发布包核对 rc.4→rc.5 的 API/槽位/Remote 面,所用平台包除 `package.json` 外逐字节一致,无源码改动;CI 全局 CLI 与 `pinned` 腿、README/ROADMAP 当前钉线同步到 rc.5;依赖安装、build、typecheck、完整测试、smoke、check:build、preflight 与五模板 `--verify` 通过 |
| 0.11.2 | 面板底部 Star 引导:第 05 步之后渲染 `star.ask` 提示 + `star.cta` 外链(`target="_blank"` / `rel="noreferrer"`,纯前端外链、不发请求);8 语言词典新增 `star.ask`/`star.cta`(沿用 explorer 文案);README 双语顶部加居中 Star CTA;生成器在 `full`/`host-only` 包中剥离 starter 的 Star 行/样式/词条/README CTA 与仅 starter 的 `test/dom/star.test.tsx`,生成的新插件不带 starter 引导;`scripts/templates/` 未改动;新增 `test/dom/star.test.tsx` 4 例与 scaffold 1 例;测试 280→285 |

## 2. 下一步 / Next

`0.8.0` 没有直接去做截图 capture:按第 0 节的证据门槛,展示元数据的契约检查可以先落地 —— 它指向
checklist #29 / #37 的真实静默失败,可离线测试复现,也不依赖下面的三条截图开工决策。截图与视觉回归
仍然排在 capture 的闸门之后。`0.9.0` 也没有做 capture:这个版本先把「生成 → 一键安装」闭环补齐(它指向
checklist #40–#43 的真实坑,可离线复现)。`0.10.0` 补的是模板库(四张模板卡片 + 干净模板,真实坑见
checklist #44–#46)。`0.11.0` 补的是第五个模板(侧栏面板,真实坑见 checklist #47–#49);capture 顺延为
`0.12`,开工条件不变。

### 0.12 — 确定性截图捕获(capture)· 规模 M

`dsh-workspace-explorer` 的 `tools/screenshot/` 表明:用真实组件 + 固定 fixture 渲染可以得到可复现的 PNG。
把它搬进模板,让新插件第一天就有自己的截图。本仓库当前**零截图基础**(无 `tools/`、无 playwright、
`smoke-client.mjs` 只调 `apply()` 不渲染),兄弟仓的"三次 sha256 一致"只是文字声明、无基线与 CI,且两仓 CSS
都没有 `font-family`,跨 OS 像素确定性未证明 —— 所以它排在 0.6 之后:0.6 已经把可见行为修完,现在可以一次性拍图,不用重拍两轮。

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

### 0.13 — 视觉回归门禁(regression)· 只写触发条件

触发条件 = 0.12 的完成判据通过 **且** 单台固定 runner 上连续两次 CI capture 字节一致。启动时还要补三件事:
固定 runner 镜像、固定浏览器版本、基线更新责任人。本仓与兄弟仓都没有基线文件,跨 runner 的字体栅格化不可控,
所以这条不排期。

## 3. 明确不做 / Non-goals

- ❌ 不做业务功能(文件树、Git、终端都不属于模板;面板里「生成 → 安装」与五张模板卡片只是模板自身的脚手架闭环,不是业务能力)。
- ❌ 不引入第二个**构建**链(例如 Vite/Webpack),tsdown 已经覆盖两种产物;dev-only 的捕获/审计工具不在此列。
- ❌ 不依赖 `@deepseek-ai/dsh-client-ui-primitives`;需要控件就自绘。
- ❌ 不手改 README 双语文档里的图;没有真实截图就不放图。
- ❌ 不把模板自己的截图带进生成包(0.5.0 起默认删除,`--screenshots` 仅 `full` 模板保留,干净模板没有截图)。
- ❌ 不做平台未提供的 RTL 与对比度自动化:DSH 0.3.0-rc.5 的 8 种语言没有 RTL,平台 token 值不在 devDeps
  —— 两者都等平台先给证据(见 0.12 的浏览器实测)。
- ❌ 不为演示面板增加业务功能(更多诊断指标、主题、动效、设置项扩展);面板只演示"模式",不演示产品 ——
  第 05 步的生成、一键安装与模板库是模板自身的脚手架闭环,不算业务功能。

## 4. 持续工程 / Ongoing

| 类别 | 事项 |
|---|---|
| 平台漂移 | 每次 DSH rc 发布后 24h 内跑一遍 `test/typecheck/build/check:build/smoke/preflight`,核对 `dsh.client.inject` 的行名 |
| 依赖 | tsdown / lightningcss / vitest 升级后重跑可复现性检查(class map 排序)与 `check:build` |
| 文档 | `docs/checklist.md` 每踩一个新坑补一条,格式固定为「症状 → 原因 → 做法」;英文摘要 `docs/checklist.en.md` 同步"会静默失败"的那几条 |
| 发布 | 版本号与 CHANGELOG 同一次提交;tag 与版本号必须一致(工作流会拒绝);发版后确认 CHANGELOG 顶部不再写"未发布" |
| 生成 | 改动 `scripts/scaffold.mjs` 或 `scripts/templates/` 后跑 `test/scaffold.test.ts` 与 `test/host-scaffold.test.ts`;改了顶层 README 结构要确认生成物里没有断链或已隐藏步骤的承诺;干净模板改动后各跑一次 `--verify` 与 `pnpm preflight` |
| 分发 | 采用数据仍接近 0,提交社区列表与发布说明比再加功能更能验证"用户需要什么"(按 `docs/checklist.md` 第七节) |
