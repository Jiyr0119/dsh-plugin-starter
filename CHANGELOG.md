# Changelog

## [0.11.2] - 2026-12-25

**面板底部的 Star 引导。** starter 自己的右侧栏面板在第 05 步之后新增一行 Star 提示与 CTA 链接;8 语言
词典补 `star.ask` / `star.cta`;README 双语顶部加居中 Star CTA;生成的新插件不继承 starter 的这条引导;
测试 280→285。

### 新增 Added

- **面板 Star 行** — `src/client/panel.tsx` 在第 05 步之后渲染一行 `star.ask` 提示 + `star.cta` 外链:
  普通 `<a href="https://github.com/Jiyr0119/dsh-plugin-starter" target="_blank" rel="noreferrer">`,
  点击不发请求、不写文件、不触发 Remote;`src/client/panel.module.css` 用现有 `--dsw-alias-*` token 与
  `--dsw-radius-*` 圆角,窄宽度可换行,`:focus-visible` 有可见焦点环。
- **8 语言文案** — `src/client/locales.ts` 的 `zh/en/ja/es/fr/de/ru/pt` 八本词典新增
  `star.ask`(⭐ 提示)与 `star.cta`(★ 链接文案),文案沿用 `dsh-workspace-explorer`。
- **README 顶部 CTA** — `README.md` 与 `README.zh.md` 在 badges 块之后、正文之前加居中 Star CTA,
  链接指向本仓库 `https://github.com/Jiyr0119/dsh-plugin-starter`。
- **生成物不带 starter 的 Star 引导** — `scripts/scaffold.mjs` 在生成 `full` / `host-only` 包时移除
  `starter-star` 标记包围的面板行、样式与词典键,README CTA 随 badges 一起剥离,并把仅 starter 使用的
  `test/dom/star.test.tsx` 列入不随生成物旅行的文件;`scripts/templates/` 未改动,五个模板行为不变。

### 测试 Tests

- **新增 `test/dom/star.test.tsx` 4 例** — 8 语言 `star.ask` / `star.cta` 齐全且与 explorer 文案一致;
  面板渲染本地化键、链接指向本仓库且 `target="_blank"` / `rel="noreferrer"`,并位于第 05 步之后的面板底部;
  用真实词典渲染中文文案;两份 README 的居中 CTA 位于 badges 之后、首个章节之前。
- **`test/scaffold.test.ts` 新增 1 例** — 生成 `full` 与 `host-only` 包后,README、面板源码、样式与词典都不含
  starter 的 Star 引导,`test/dom/star.test.tsx` 不随生成物旅行,剥离后的 `panel.tsx` 仍能通过 TypeScript 解析。
- 测试总数 280→285,测试文件 19→20;README 双语的用例数与测试表同步,ROADMAP 基线同步到 v0.11.2。

### 验证 Verification

- 在 Node 24.22.3 / pnpm 11.28.5 下:`pnpm install --frozen-lockfile`(已是最新)、`pnpm build`、
  `pnpm typecheck`、`pnpm test`(20 个文件 285 例)、`pnpm check:build`、`pnpm smoke` 全部通过;
  `lib/` 已重新构建(`lib/` 为 ignored 产物)。
- 生成的 `full` 与 `host-only` 包各真跑一次 `--verify`(install/test/typecheck/build/smoke)全部通过;
  生成物 README 与源码中均不含 starter 的 Star 引导。

## [0.11.1] - 2026-12-25

**适配 DSH 0.3.0-rc.5。** 仓库与五个模板的 `@deepseek-ai/dsh-*` 平台依赖从 0.3.0-rc.4 对齐到
0.3.0-rc.5;`engines.dsh` 范围不变(已接受 rc.5);按实际发布包核对 rc.4→rc.5 的 API、槽位与
Remote 面,所用平台包除 `package.json` 外逐字节一致,无需源码改动;依赖安装、构建、类型检查与
完整测试通过。

### 变更 Changed

- **平台依赖对齐 DSH 0.3.0-rc.5** — 根包 devDependencies 的 `dsh-client-ui-commands` /
  `dsh-client-ui-sidebar-right` / `dsh-typert-protocol` 与干净模板的 `dsh-commands` /
  `dsh-tools` / `dsh-client-ui-sidebar-right` / `dsh-typert-protocol` 全部从 `0.3.0-rc.4`
  升级到 `0.3.0-rc.5`;`pnpm-lock.yaml` 重新解析并实际安装 rc.5;`@deepseek-ai/cordis` 保持
  `~4.2.1`(rc.5 的 DSH 包仍声明该 peer),`@deepseek-ai/schemastery` 保持 `^3.19.0`。
- **engines 核对** — `engines.dsh` 仍是 `>=0.3.0-rc.1 <0.4.0-0`:semver 实测接受 `0.3.0-rc.5`
  (同一 `0.3.0` 元组内的 prerelease),并继续拒绝 `0.4.0-0` / `0.4.0-alpha.1`;根包与三个干净
  模板保持同一范围,未改动。
- **rc.4→rc.5 变更面核对** — 对比 npm 发布包:本仓库使用的 `dsh-typert-protocol`、
  `dsh-client-ui-commands`、`dsh-client-ui-sidebar-right`、`dsh-commands`、`dsh-tools`,以及
  `dsh-client-locale`、`dsh-client-ui-renderer` 与 CLI `@deepseek-ai/dsh`,除 `package.json`
  的版本号与内部 pin 外全部文件逐字节一致;`sidebar.right.pane.tab` / `.title` 槽位、
  `Remote` / `RemoteError` / `TypertRemoteService` 等 Remote 契约与 client 注入面均无变化;
  官方说明里的 pwsh 参数兼容与后台状态显示不在本插件使用的面上。无需源码改动。
- **CI 与当前状态文档钉线** — `.github/workflows/ci.yml` 的全局 CLI、`compat.yml` 的
  `pinned` 腿、模板内置工作流与 `scripts/compat.mjs` 注释从 rc.4 升到 rc.5;README 双语与
  ROADMAP 中「当前钉线 / 目标平台」的表述同步到 rc.5(0.11.0 与 0.8.5 的历史条目保持原样)。
  模板 `identity.test.ts` 与 `test/scaffold.test.ts` 的版本断言改为 `0.3.0-rc.5`。

### 验证 Verification

- 在 `pnpm@11` 下实际安装 `0.3.0-rc.5`(更新 lockfile,`--frozen-lockfile` 复装通过);`pnpm build`、
  `pnpm typecheck`、`pnpm test`(19 个文件 280 例)、`pnpm smoke`、`pnpm check:build` 全部通过;
  `node scripts/preflight.mjs --skip-build` 在本机已装 CLI(0.3.0-rc.3)的一次性 `DSH_HOME` 上通过;
  `node scripts/compat.mjs --dsh next --dry-run` 解析 `next → 0.3.0-rc.5`(cordis `~4.2.1`);
  五个模板各生成一次并跑 `--verify`(install / test / typecheck / build / smoke)全部通过;`lib/` 已重新构建。

## [0.11.0] - 2026-12-23

**第五个模板:侧栏面板。** `--template panel` 生成干净的 Host + 浏览器插件——Host `Config` + 一元 `greet`
Remote 方法,带 `plugin-` 前缀的右侧栏标签页 + 8 语言面板 + 手写 descriptor + DOM 与 apply 安全测试;第 05 步
变成五张模板卡片;仓库自身的 DSH 钉线对齐到 0.3.0-rc.4;测试 270→280。

### 新增 Added

- **第五张模板卡片 `panel`** — `PLUGIN_TEMPLATES = ['full', 'host-only', 'command', 'tool', 'panel']`;
  第 05 步渲染五张原生 radio 卡片(**侧栏面板 / Sidebar panel** 排最后,`panel.scaffold.template.panel` /
  `.desc` 两条新词条进 8 本词典);请求仍发 `template`,旧 `hostOnly` 仍被接受,未知模板仍是
  `template-invalid`;CLI 加 `--template panel`(`--host-only` 仍是旧别名,`--screenshots` 仍只属于 `full`)。
- **干净面板模板 `panel`** — 由 `scripts/templates/shared/` + `scripts/templates/panel-shared/` +
  `scripts/templates/panel/` 三层叠加组装(后层覆盖前层:`panel-shared` 把 Host-only 构建/测试件换成双 bundle
  版本,`panel` 的 `identity.test.ts` 覆盖 `shared` 的那份);纯生成 39 个文件、7 个测试文件 42 个用例
  (Host 5、Remote 6、身份 7、语言 5、样式 4、客户端 8、DOM 7);不带 starter demo、示例 Remote 方法、安装
  流水线、`docs/`、ROADMAP/CHANGELOG、生成器,也不复制 `pnpm-lock.yaml`(CI/publish/compat 用
  `--no-frozen-lockfile`)。`panel-shared` 提供:双 bundle `tsdown`(Host ESM + client CJS 闭包、CSS Modules
  内联与热更新复用、标准装饰器降级、`neverBundle` 外置平台包)、双工程 `vitest`(node + jsdom,装饰器插件按
  工程注册)、`smoke-client`(加载 `lib/client.js`、桩上下文 `apply()`、tab kind + Remote + CSS 热更新)、
  `smoke-host`、`check-build`、`preflight`、`compat` 与三条 CI 工作流。
- **Host 半区** — `src/index.ts`:`Config`(`greeting`,默认 `Hello`,`@deepseek-ai/schemastery`)+
  `apply()` 注册 `GreetingService`;`src/host/remote.ts`:`@Remote greet({ name })` 返回 `{ message, at }`
  (ISO 时间戳),校验请求对象/字符串类型/长度(名字 ≤60、问候前缀 ≤40、空白回退 `Hello`),响应 `signal`
  取消,非法请求抛 `RemoteError('<namespace>/bad-request')`(如 `acmeNotes/bad-request`);导出
  `name = TAB_KIND`。
- **客户端半区** — `src/client/index.tsx`:`inject = ['slots', 'locale']`,8 语言词典按自己的命名空间注册,
  keyed 槽位 `sidebar.right.pane.tab` + `.title`(key = `TAB_ID`,priority 0,经 `registerSlot()`),
  `$mount(GREET_CONTRIBUTION)` 后用 `ctx.inject(['remote', 'remote.<namespace>'])` 等命名空间挂载,并以
  `Object.hasOwn(remote, '<namespace>')` 只读 own property(继承成员不算已挂载),渲染错误边界 + `apply()`
  try/catch;`panel.tsx`:输入、提交、加载、回复 live region(`role="status"` 始终渲染,不用 `:empty` 隐藏)、
  失败 alert(`role="alert"`);`panel.module.css`:只用 `--dsw-alias-*` token、390px 窄栏换行、焦点环;
  `remote.ts`:手写 `greet` descriptor、strict codec、`callGreet()`(no-remote / bad-response / Host 业务码
  原样保留);`register-slot.ts`:显式 priority、`entries()` 预检、重复/占位跳过、清理;新增
  `test/client.test.ts`(8 例)覆盖重复 apply、tab 类型/槽位注册抛错隔离、继承的 Remote 面不被采用、
  teardown 释放全部注册。
- **派生身份三分法** — `panel` 的 bundle id = 完整包名(客户端模块表键);标签页 kind、`cordis.patch.yml`
  行 `id` 与导出 `name` = **`plugin-<slug>`**(`@acme/notes` → `plugin-acme-notes`;`@a/todo.panel` →
  `plugin-a-todo_panel`;`2fa-notes` → `plugin-cmd-2fa-notes`;`guide` → `plugin-guide`;数字开头补 `cmd-`、
  截 48);前缀是防劫持:`guide`/`file` 等是内置侧栏 kind,裸 slug 会顶替平台页面。Typert 命名空间 = camelCase
  标识符,但对 `Object.prototype` 成员与 `prototype` 加 `p` 前缀(`@acme/notes` → `acmeNotes`;`@a/todo.panel`
  → `aTodoPanel`;`2fa-notes` → `p2faNotes`;`constructor` → `pconstructor`;`guide` → `guide`),客户端以
  `remote.<namespace>` 访问;`TAB_ID` 仍是包名。
- **模板占位符扩充** — 新增 `{{SLUG}}`、`{{NAMESPACE}}`、`{{TITLE_LITERAL}}`;`TITLE_LITERAL` 在 TS/JS
  里产出单引号字符串字面量(转义反斜杠与单引号)、在 `.json` 里产出 JSON 字符串;`{{TITLE}}` 落在 `.ts`/
  `.tsx` 时把 `*/` 转义成 `*\/`(带 `*/` 的标题不会提前闭合 JSDoc);GitHub Actions 的 `${{ ... }}` 仍由
  lookbehind 排除;`--template` 缺值错误列全五个模板。
- **starter 面板 5 卡片** — 卡片由 `PLUGIN_TEMPLATES` 驱动,测试断言五张卡片的顺序与可选值;`panel` 请求在
  wire 契约测试与 DOM 请求测试里都有覆盖。

### 修复 Fixed

- **panel tab kind 防劫持** — 标签 kind / 行 `id` / 导出 `name` 从裸 slug 改为 `plugin-<slug>`:名为 `guide`
  的包现在是 `plugin-guide`,不会顶替内置引导页;`test/scaffold.test.ts` 与 `test/host-scaffold.test.ts` 分别
  用真实生成器与假生成器覆盖;生成的 `test/identity.test.ts` 断言 kind 带 `plugin-` 前缀且不等于 `guide`。
- **原型安全命名空间 + own-property 读取** — `identifierName` 对 `Object.prototype` 成员与 `prototype`
  加 `p` 前缀(`constructor` → `pconstructor`),client 用 `Object.hasOwn(remote, '<namespace>')` 读取挂载面,
  继承的原型成员按 `no-remote` 处理;`src/host/remote.ts` 的业务错误码同步为 `<namespace>/bad-request`;
  生成的 `test/identity.test.ts` 断言命名空间不是原型成员,`test/client.test.ts` 覆盖继承面不被采用。
- **live region 留在无障碍树里** — 面板的 `role="status"` 区域始终渲染(不再用 `.status:empty { display:none }`
  在空闲时隐藏),`aria-live="polite"` / `aria-busy` 随加载变化;`test/style.test.ts` 增加「状态区域保持渲染」
  用例;DOM 测试名从「按 Enter 提交」改为「提交表单、加载态与阻止重复发送」(与真实行为一致,不夸大键盘
  支持)。
- **`$&` / `$1` 标题替换 bug** — `rewriteDisplayIdentity` 与 clean 模板标题写入改用回调替换而非替换字符串:
  标题含 `$&`、`$1` 时,full/host-only 的词典与 README 不再把匹配文本/捕获组插回来;panel 标题同时含引号、
  `*/`、`$&`、`$1` 也能生成可编译的 `locales.ts` 与 JSDoc;补两条标题测试(`Ada's "notes" */ $& $1`、
  `A $& B $1 C`)。
- **日志与报错口径** — clean 模板的 `identity written in N file(s)` 改为统计真正写入占位符的文件并列出
  文件名(不再写死 6 个);缺 `--template` 值的报错列出全部五个模板(含 `panel`),不再漏掉第五个模板。
- **元数据描述与文档** — `locale/{en,zh}.json` 的 `meta.description` 改为描述五步面板、五张模板与一键安装;
  README/ROADMAP/checklist 同步最终派生规则与计数。

### 变更 Changed

- **仓库自身对齐 DSH 0.3.0-rc.4** — `.github/workflows/ci.yml` 的全局 `dsh` CLI 与 `compat.yml` 的 pinned
  腿从 rc.2 升到 rc.4,`scripts/compat.mjs` 注释同步;`@deepseek-ai/cordis` 的 dev/peer 依赖
  `~4.2.0`→`~4.2.1`;`pnpm-lock.yaml` 随之更新;README/ROADMAP 的平台钉线口径统一到 rc.4。

### 测试 Tests

- **270 → 280**:`test/scaffold.test.ts` 16→22(+6:panel 干净包、panel 派生、panel 带引号标题;评审加固:
  `guide` 防劫持、`constructor` 原型安全、full 模板 `$&`/`$1` 标题,缺 `--template` 报错与 `$&`/`*/` 断言并入
  既有用例);`test/host-scaffold.test.ts` 20→23(+3:干净 panel 经 Host 桥、经 `StarterService.scaffold` 跑
  panel、`guide` 前缀经 Host 桥);`test/dom/panel.test.tsx` 64→65(+1:发送 panel 模板请求;四卡片断言改为
  五卡片);`test/locales.test.ts` key 清单同步 +2。
- 生成包自计数:full 258(238 通过 + 20 跳过)、host-only 164(144 + 20);干净 panel 42 个用例(7 个文件:
  Host 5、Remote 6、身份 7、语言 5、样式 4、客户端 8、DOM 7),纯生成 39 个文件。
  `node scripts/scaffold.mjs <tmp> --name @acme/notes --template panel --verify`
  (install/test/typecheck/build/smoke)与生成包内 `pnpm preflight` 通过(组合行 `plugin-acme-notes`);
  `--name guide --template panel` 生成 `plugin-guide` 行、`REMOTE_NAMESPACE = 'guide'`;command/tool 模板
  `--verify` 仍通过。
- `test/docs.test.ts`、`test/metadata.test.ts`、`test/assembly.test.ts` 全绿。

### 文档 Docs

- README/README.zh:模板表 **侧栏面板** 行更新为 `plugin-<slug>` 的 kind/行 id、`<namespace>/bad-request`;
  派生名段落重写 panel 规则与示例(`plugin-acme-notes`/`acmeNotes`、`plugin-a-todo_panel`/`aTodoPanel`、
  `plugin-cmd-2fa-notes`/`p2faNotes`、`plugin-guide`/`guide`、`plugin-constructor`/`pconstructor`)并说明
  `plugin-` 前缀与原型安全的原因;干净包段落更新 panel 为 7 个测试文件 42 例(含 `test/client.test.ts`
  apply 安全套件);生成包计数 257/163/33→258/164/42;用例数 276→280;文件树、测试表与截图说明同步。
- `docs/checklist.md` #44–#49 与 `docs/checklist.en.md` #24–#29 同步最终实现:panel 派生身份(#49/#29:
  `plugin-` 前缀防劫持、原型安全命名空间、`Object.hasOwn` 读取、`<namespace>/bad-request`、`$&`/`$1` 与
  `*/` 标题转义)、槽位/Remote/8 语言/apply 安全(#48/#28:去掉「Enter 提交」夸大、补 live region 与
  own-property、`test/client.test.ts` 覆盖)、干净客户端构建(#47/#27:live region 不用 `:empty` 隐藏)与
  #46/#26(缺 `--template` 报错列全五个模板)。
- `docs/DETAIL.md` / `docs/DETAIL.zh.md` / `docs/preview.svg`:仍为五张模板卡片 + 安装阶段示意,图与替代
  文字不含旧派生名/计数,本轮无需改动。
- ROADMAP:基线 v0.11.0(待发布;npm `latest` 为 v0.8.5),0.11.0 行更新为最终派生规则(防劫持前缀、原型安全、
  `<namespace>/bad-request`、7 文件 42 例、39 文件、full 258 / host-only 164、测试 270→280);capture 与视觉
  回归顺延为 0.12/0.13;`package.json` 0.10.0→0.11.0。

## [0.10.0] - 2026-12-23

**模板库:同一个生成器现在产出四种插件。** 第 05 步换成四张模板卡片(`full` 带界面起步 / `host-only`
纯后台起步 / `command` 斜杠命令 / `tool` Agent 工具);干净的命令/工具模板从 `scripts/templates/` 组装出
独立 Host-only 包,不带 starter demo、Remote 服务、安装流水线与生成器;测试 255→270。

### 新增 Added

- **四张模板卡片** — `PLUGIN_TEMPLATES = ['full', 'host-only', 'command', 'tool']` 成为两半共用的 wire
  常量;第 05 步用原生 radio 卡片渲染四张卡片(带界面起步 / 纯后台起步 / 斜杠命令 / Agent 工具,各带一行
  说明),默认仍选 `full`;生成请求带 `template`,旧的 `hostOnly` 字段仍被接受(`template` 优先),未知模板
  返回稳定错误码 `template-invalid`,面板把它本地化而不是显示生成器原始输出(含 Remote 错误信封形态)。
- **生成器 CLI `--template`** — `--template full|host-only|command|tool`;`--host-only` 保留为
  `--template host-only` 的旧别名,显式 `--template` 优先;`--screenshots` 只属于 `full` 模板,与干净模板
  组合直接拒绝;未知模板在创建目标目录前拒绝。Host 桥(`src/host/scaffold.ts`)先解析模板再以
  `--template <id>` 传给脚本(不再转发 `--host-only`);请求层拒绝时保留 `template-invalid` 与目标目录。
- **干净模板 `command` / `tool`** — 不再「复制 starter 再裁剪」,而是由 `scripts/templates/shared/` +
  `scripts/templates/<id>/` 叠加 `LICENSE`/`icon.svg`/`.gitignore`/`tsconfig.build.json` 组装:没有 starter
  demo、`src/host`、`src/shared.ts`、Remote 服务、安装流水线、`docs/`、ROADMAP/CHANGELOG、生成器、模板源码
  或浏览器半区,也不复制 `pnpm-lock.yaml`(首次 `pnpm install` 自己解析);保留 `build`/`test`/`typecheck`/
  `smoke`/`check:build`/`compat`/`preflight` 与三条 CI 工作流,以及一个行为测试、一个身份守卫。
- **`command` 模板** — `src/index.ts` 导出 `inject = ['commands']`、`COMMAND_NAME`、`name` 与 `apply`:
  `ctx.effect(() => ctx.commands.register(...))` 注册一条斜杠命令,带输入回显文本(`/cmd hello` →
  `Echo: hello`),空输入给问候;handler 返回 `CommandResult`;`cordis.patch.yml` 行 `id` 与导出 `name` 一致。
- **`tool` 模板** — `src/index.ts` 导出 `inject = ['tools']`、`TOOL_NAME`、`name` 与 `apply`:
  `ctx.effect(() => ctx.tools.register(defineTool({...})))`,用 `@deepseek-ai/dsh-tools` 的 `defineTool`
  声明 `parameters { text }`、输出 schema `{ text, length }` 与 `render`(渲染成 `N characters: …`),
  `execute` 返回 `{ text, length }`;参数校验与输出校验由 `defineTool` 完成。
- **派生名唯一且合法** — 命令名:scope 参与(`@a/echo` → `a-echo`),`.`→`_`、`~`→`-`、其它非法字符→`-`、
  数字开头补 `cmd-`、截到 48 字符;工具名:scope 参与(`@acme/word-count` → `acme_word_count`),非字母数字
  折成 `_`、数字开头补 `t_`、截到 60 字符、保留的程序入口名 `run_code` → `plugin_run_code`。派生名同时
  写进 `COMMAND_NAME`/`TOOL_NAME`、`name`(= 行 `id`)、`package.json`/locale 描述与两份 README。
- **模板占位符替换** — `{{PACKAGE_NAME}}`、`{{TITLE}}`、`{{DERIVED_NAME}}`;`.json` 里的 `{{TITLE}}` 做
  JSON 转义(带引号/反斜杠的标题不会写坏清单或 locale),GitHub Actions 的 `${{ ... }}` 由 lookbehind 排除。
- **8 语言 +5 词条** — 3 张新模板卡片 4 条(`command`/`tool` 标题与说明)+ `template-invalid` 1 条;
  八本词典 key 集保持一致。

### 测试 Tests

- **255 → 270**:`test/scaffold.test.ts` 10→16(+6:command 干净包、tool 干净包、派生名唯一/合法/保留名、
  `--host-only` 旧别名与 `--template` 优先、未知模板与 `--screenshots` 拒绝、带引号标题不被写坏,以及
  `expectCleanTemplate` 的「必须缺席/必须存在」清单与 starter 残留词表);`test/host-scaffold.test.ts`
  16→20(+4:干净 command 经 Host 桥生成、模板参数解析与旧别名、`template-invalid` 在起进程前拒绝、
  `StarterService.scaffold` 跑干净 tool);`test/dom/panel.test.tsx` 59→64(+5:四卡片与所选 `template`、
  command/tool 请求、`template-invalid` 两种形态本地化、`PLUGIN_TEMPLATES` 编解码接受/拒绝);
  `test/locales.test.ts` 的 key 清单同步 +5。
- 生成包自计数:full 254(237 通过 + 17 跳过,无生成器可驱动)、host-only 161(144 + 17);干净模板分别
  6 / 7 个用例且 README 不报用例数。两个干净模板真跑 `--verify`(install/test/typecheck/build/smoke)与
  `pnpm preflight` 通过。
- `test/docs.test.ts`、`test/metadata.test.ts`、`test/assembly.test.ts` 全绿。

### 文档 Docs

- README/README.zh:第 05 步改为四张模板卡片;新增模板表(四个模板各生成什么 + 先改哪里:命令 handler /
  工具 `defineTool` 的 `parameters`/`render`/`execute`)、`--template` 用法与 `--host-only` 旧别名、
  `--screenshots` 仅 full、派生名规则、干净包组成与平台包口径、生成包用例计数(full 254 / host-only 161 /
  干净模板 6、7);用例数 255→270;文件树补 `scripts/templates/` 与 `test/` 新计数;测试表更新
  `test/host-scaffold.test.ts`(生成包内部分跳过)与 `test/scaffold.test.ts`;截图如实标注未为 0.9.0/0.10.0
  重拍。
- `docs/DETAIL.md` / `docs/DETAIL.zh.md` / `docs/preview.svg`:最后一步示意图改为四张模板卡片 + 安装阶段,
  替代文字同步。
- `docs/checklist.md` 新增 #44–#46(43→46),`docs/checklist.en.md` 同步 #24–#26(23→26):干净模板的平台包
  只做 devDependency 且保持外置、`inject` 服务名与 `ctx.effect` 清理;命令/工具派生名的唯一性、合法字符集、
  数字开头前缀与 `run_code` 保留名;干净模板「组装而非裁剪」、`--template` 优先级、`--screenshots` 限制、
  `template-invalid` 与 `--verify`/preflight 实证。
- ROADMAP:基线升到 v0.10.0(待发布;npm `latest` 为 v0.8.5),已完成表补 0.10.0 行,截图捕获与视觉回归
  顺延为 0.11/0.12;`package.json` 0.9.0→0.10.0。

## [0.9.0] - 2026-12-23

**一键可用闭环:生成插件后不用切到终端,面板里直接「安装到 DSH」。** 第 05 步改为两张模板卡片(带界面 /
纯后台);生成成功后新 Host 流 `starter.install` 按 `deps → build → register → verify` 把插件装进正在
运行的 profile,逐阶段上报进度、失败原因与输出末尾,支持停止/重试与重启提示;打包的 Desktop 用 launcher
自带 pnpm;测试 202→255。

### 新增 Added

- **模板形态改成两张卡片** — 第 05 步原来的 host-only 勾选框换成两个原生 radio 卡片:**带界面插件**
  (Host 与浏览器两半,自带右侧栏面板)/ **纯后台插件**(只生成 Host 半区,不注册浏览器界面)。安装进行中
  「生成」按钮禁用;重新生成会中止上一轮安装并清空其阶段行。生成包仍带安装代码与 `install` Remote,
  但 `canScaffold: false` 让面板不渲染第 05 步(生成包不带生成脚本),README 也不承诺该步。
- **新 Host 流 `starter.install`** — 输入 `{ directory }`(生成器返回的目录,绝对路径或 `~` 开头),按
  `deps`(`pnpm install --ignore-workspace`)→ `build`(`pnpm build`)→ `register`(插件管理器
  `installBundle(directory, { enabled: true })`)→ `verify`(`listBundles({ names })` 确认已列出、已启用、
  无错误)四个阶段执行;每阶段以 `stage` 事件上报(`start` / `ok` / `failed`,带 `detail` 与失败时的
  `output` 末尾),流始终以恰好一个 `done` 事件收尾(`ok`、`name`、`directory`、可选 `code`、`message`、
  `restartRequired`)。任何阶段开始前的拒绝只发 `done`;稳定错误码:`directory-not-allowed`、
  `not-generated`、`name-invalid`、`plugin-manager-unavailable`、`deps-failed`、`build-failed`、
  `register-failed`、`already-installed`、`verify-failed`、`cancelled`、`install-failed`。
- **安装流水线 `src/host/install.ts`** — 插件管理器通过 Cordis 上下文 `ctx.get('pluginManager')` 以结构
  接口取得,Host 侧不 import 平台包;命令用 `execFile` 加参数数组、不过 shell,`deps` 带
  `--ignore-workspace`(生成目录当独立包,不碰外层 pnpm workspace),带超时(deps 240s / build 180s)与
  `AbortSignal`;`deps`/`build` 优先走 profile 的 `profileContext.packageManager` 提供的 launcher 自带
  pnpm(打包的 Desktop 应用没有全局 pnpm 也能装),否则回退 `PATH` 上的 `pnpm`。只有 `restart-required`
  视为「成功但需重启」(`restartRequired: true`、跳过可观察校验);`overridden` 或未知 `application` 是
  `register-failed`,不谎报重启成功;`failed` 把管理器错误码/诊断/不兼容包/支持平台/待批准构建脚本写进
  `register` 阶段 `output` 与 `done.message`(verify 失败同理),`already-installed` 映射成稳定 code。
  取消在注册开始前生效(杀正在跑的命令);`register` 一旦开始就等管理器返回真实结果再上报,`applied` 后
  校验跑完、不回滚。
- **安装前校验「确实是生成包」** — `src/host/install.ts` 在任何命令前检查清单声明了 `dsh.bundle.patch`,
  且该路径 canonical 化后是生成目录内的普通文件;缺失、不是文件、`..`/绝对路径/符号链接逃出目录都直接
  `not-generated`,不白跑 `deps`/`build`。
- **路径边界统一到 `protectedRoot`** — `src/host/scaffold.ts` 导出 `normalizeDirectory`、`canonicalPath`、
  `within`、`isValidPackageName` 与 `protectedRoot(packageRoot, target, profile)`,生成与安装共用同一套
  canonical/realpath 判定:模板包自身、`~/.dsh`、活动 DSH home、活动 profile 都拒绝;符号链接指进去同样
  拒绝。活动 profile(`profileContext.dir`)与 DSH home(`profileContext.home`)以 launcher 提供为准,
  `$DSH_HOME` / `$DSH_PROFILE_DIR` 是裸上下文/CLI 下的回退。
- **面板安装体验** — 生成成功后出现「安装到 DSH」按钮:逐阶段列表(带文字状态,不只靠颜色)、本地化失败
  原因 + Host 原文副行 + 输出末尾、停止与重试、成功消息与重启提示;`cancelled` 按「已停止」呈现而非报错;
  流没等到 `done` 就结束按 `bad-response` 失败;旧 Host 没有安装器时以 `local-error` 收尾。
- **8 语言词条** — 新增 38 条(模板卡片 5 条 + 安装流程 33 条:阶段名/状态、按钮、错误码、Host 说明、
  成功与重启提示),移除旧的 `panel.scaffold.hostOnly`,八本词典 key 集保持一致。

### 修复 Fixed

- **`$DSH_PROFILE_DIR` 与未规范化受保护根的边界** — 生成器此前只检查 `~/.dsh` 与 `DSH_HOME`:活动
  profile 不在 `~/.dsh` 下时(自定义 launcher 用 `DSH_PROFILE_DIR` 指到别处)完全没覆盖,`~/.dsh` 自身是
  符号链接时按字面比较会绕过,`DSH_HOME` 里的 `~` 也没展开。现在四类受保护根统一先 `canonicalPath` 再比较,
  并补上活动 profile 目录;生成与安装都以 `profileContext` 的根为准、环境变量回退。
- **`overridden` 不再算重启成功** — 只有 `restart-required` 是「已保存、重启后生效」;`overridden` 或未知
  `application` 一律按 `register-failed` 上报,避免把没应用的变更说成重启即可生效。
- **取消与注册的竞态** — 注册开始前中止会杀子进程并报 `cancelled`;`register` 一旦开始就等管理器返回真实
  结果再上报,`applied` 后校验跑完、不回滚,晚到的取消不会把已生效的安装说成「已取消」。
- **失败的 register/verify 必须带原因** — 管理器只给 code、给不兼容包/平台、或只给诊断时,原因都会出现在
  失败阶段 `output` 与 `done.message`;面板在本地化文案下保留 Host 原文,诊断不再被一句通用错误吞掉。
- **生成包 README 不再承诺看不到的面板** — `scripts/scaffold.mjs` 的 `trimGeneratedClaims` 在所有生成
  形态下移除 install/stream 示例、规则 14 与安装说明,`--screenshots` 时去掉 0.9.0 画面说明,文件树把
  `client/panel.tsx` 改成 `snapshot + probe`;生成包不再引用已隐藏的第 05 步/安装控件。

### 测试 Tests

- **202 → 255**:新增 `test/host-install.test.ts`(35 例,真实临时目录 + 注入的假命令执行器与假插件
  管理器:四阶段顺序与事件、`--ignore-workspace`、launcher pnpm 透传、`dsh.bundle.patch` 缺失/非文件/
  逃出目录的 `not-generated`、全部拒绝/失败码、`already-installed` 两种形态、`restart-required` 成功、
  `overridden`/未知值失败、`listBundles` 每种失败形态、取消与注册竞态、`runPnpmCommand` 真实子进程参数/
  输出末尾/中止杀进程、canonical 与 `profileContext`/`DSH_PROFILE_DIR`/`DSH_HOME` 边界、
  `StarterService.install` 的上下文取用);`test/dom/panel.test.tsx` 41→59(+18:模板卡片、安装流阶段/
  失败/取消/重试/重启提示、Host 原文副行、`callInstall` 编解码与畸形事件);`test/locales.test.ts` 的
  key 清单同步(38 条新增、1 条移除);`test/scaffold.test.ts` 加一条断言:生成包的 `test/dom/panel.test.tsx`
  不得写死 `'starter'` 命名空间(随包重写为 `STARTER_NAMESPACE`)。
- `test/docs.test.ts`、`test/metadata.test.ts`、`test/assembly.test.ts` 全绿:README 规则编号双语一致、
  demo 行数与 prose 一致、图标/详情文档/预览图仍可发布。

### 文档 Docs

- README/README.zh:第 05 步与功能列表改写为「生成后可在面板内一键安装」、两张模板形态、四阶段与稳定
  错误码、`--ignore-workspace`、Desktop 自带 pnpm、`restart-required` 重启语义、`overridden`/未知值失败、
  patch 预检与失败原因落点、`profileContext` 边界;测试表新增 `test/host-install.test.ts`、用例数
  202→255;截图全部如实标注为 0.9.0 之前的历史图(v0.8.2 实拍 + 0.7/旧版)并说明未重拍;规则 14 更新;
  文件树补 `host/install.ts`;「你的第一个真功能」改为六个 Remote 方法并说明 `install` 示例。
- `docs/DETAIL.md` / `docs/DETAIL.zh.md` / `docs/preview.svg`:配图示意补上第 05 步两张模板卡片与四个
  安装阶段,替代文字同步为「生成并安装进 DSH」。
- `docs/checklist.md` #40–#43 与 `docs/checklist.en.md` #20–#23 按最终实现重写(39→43 / 19→23):
  自带 pnpm + `--ignore-workspace`、`profileContext` 根优先且环境变量回退的 canonical 边界、
  `installBundle` 绝对路径与 `already-installed`/只有 `restart-required` 算重启成功、patch 预检、
  `listBundles` 校验、失败原因写进 `output` + `done.message`、取消与注册竞态。
- ROADMAP:基线升到 v0.9.0(待发布;npm `latest` 为 v0.8.5),已完成表补 0.8.4/0.8.5/0.9.0 行,截图捕获与
  视觉回归顺延为 0.10/0.11;`package.json` 0.8.5→0.9.0。

## [0.8.5] - 2026-12-22

**适配 DSH 0.3.0-rc.4（适配最新 RC）。** 平台 devDependencies 升到 DSH 0.3.0-rc.4；测试与类型检查通过。

## [0.8.4] - 2026-12-22

**0.8.4 = UI 规范统一（无功能变更）。** UI 统一：checkRow 命中区 ≥24px、圆角改用 --dsw-radius-* token；脚手架生成 README 时剥离原作者徽章与系列链接；README 补 Awesome 徽章。

## [0.8.3] - 2026-12-18

> 线上热修：CSS Modules 在同级插件热更新后样式不更新，必须整页刷新。根因是 `tsdown.config.ts` 的
> `dsh-css-modules-inline` 只在页面上还没有对应 `<style>` 标签时注入；新 bundle 看到旧 bundle 留下的标签
> 就整段跳过。模板与由它生成的插件都带这段代码，一起修掉，并补上先红后绿的回归与构建后检查。

### 修复 Fixed

- **CSS Modules 热更新就地替换，不再依赖整页刷新** — `tsdown.config.ts` 的 `dsh-css-modules-inline` 原先写成
  `if (document.querySelector('style[data-plugin-css=...]') === null) { 创建并写 textContent }`；热更新重跑
  新 bundle 时旧标签仍在文档里，`querySelector` 不为 `null`，新 CSS 被跳过。现在改为按 `data-plugin-css`
  查已有标签：存在就复用（仅当 `tag.textContent !== css` 时才写 `textContent`），不存在才
  `createElement('style')`、写 `dataset.plugin` / `dataset.pluginCss`、`appendChild`。`dataset`、tagId 与
  `[hash]_[local]` 类名 pattern 保持不变；所有生成的插件（全量与 host-only 形态由生成器继承或清理）同步生效。
- **构建后检查覆盖真实产物** — `scripts/check-build.mjs` 静态读取 `lib/client.js`，若仍出现
  `querySelector(...) === null` 守卫或缺少条件式 `textContent` 写入则失败；`scripts/smoke-client.mjs` 用
  jsdom 先跑一次 bundle 生成 `<style>`，把其 `textContent` 改成旧 CSS 后再跑一次 factory，断言复用同一标签、
  只有一个标签、内容已更新且 `dataset` 保留。

### 测试 Tests

- **197 → 202**：新增 `test/dom/css-injection.test.tsx`（5 例，jsdom 执行真实 `dsh-css-modules-inline` 的
  `load()` 产物）：① 已有旧标签时就地替换、标签唯一、dataset/tagId 保留；② 内容相同不写 `textContent`
  （setter 计数 0）、内容不同只写一次（计数 1）；③ 无标签时创建并追加到 `head`；④ 类名保持
  `<hash>_<local>`；⑤ 静态断言生成片段不再把 `textContent` 写入包在 `querySelector(...) === null` 里，
  仅创建块可含 null 守卫。先红（旧实现 3 项失败：旧标签未更新、写入计数 0、静态旧模式；无标签创建/类名
  pattern 2 项通过）后绿（5 项全通过）。
- **生成包回归**：`test/scaffold.test.ts` 的全量生成包继承新 `tsdown.config.ts` 与新测试，host-only 形态随
  `test/dom` 一并删除；两种生成包各自 `pnpm test`、`pnpm typecheck`、`pnpm build`、`pnpm check:build`、
  `pnpm smoke` 通过。

### 文档 Docs

- README/README.zh 新增规则 13（CSS Modules 热更新就地替换）、测试表加入 `test/dom/css-injection.test.tsx`、
  用例数 197→202；`docs/checklist.md` 新增 #39 与 `docs/checklist.en.md` 对应条目（38→39）；ROADMAP 基线
  与 0.8.3 行补记；`package.json` 0.8.2→0.8.3。

## [0.8.2] - 2026-12-18

> 收尾加固。补齐生成器/契约检查的边界与标题校验，默认不再回传宿主路径；兼容矩阵把「上游版本尚未发布」
> 判为可解释的跳过而不是红色失败；对比度与截图/文档口径收口。

### 修复 Fixed

- **`scaffold` 显示标题限长并拒绝控制字符（M9 残余）** — 标题会写进 `package.json`、`locale/*.json`、
  八语言词典与 README，之前无长度上限。Host 桥（`src/host/scaffold.ts`）、生成器 CLI
  （`scripts/scaffold.mjs`）与面板表单三处统一为：去首尾空白后最多 120 字符；出现换行、Tab 或其它
  控制字符（`U+0000–U+001F`、`U+007F–U+009F`）直接拒绝，稳定错误码 `title-invalid`；面板在字段旁
  渲染本地化错误并挂 `aria-invalid`/`aria-describedby`，八语言词条同步。被拒绝的请求不会创建目标目录。
- **目录 realpath 边界复核并补测** — 生成器原有白名单（拒绝模板包内部、`~/.dsh`、默认与活动
  `DSH_HOME` 的 profile、已存在非空目录/普通文件，符号链接按真实路径判定）再次以测试钉住：新增
  「`~/.dsh` 与活动 `DSH_HOME` 根自身」「目标是普通文件」「符号链接指向活动 `DSH_HOME`」三类用例。
- **诊断路径默认隐藏（L6）** — `showWorkspacePath` 默认由 `true` 改为 `false`：`describe` 的
  `workspace` 默认 `null`，`listInstalled.root` 与 `inspect` 报告 `root` 默认空串，复制出的报告省略
  `root` 行；只有用户在插件设置里显式打开该可热改 `Config` 字段才回传这些宿主绝对路径。字段说明、
  接口注释、README/README.zh 同步说明开启方式。
- **兼容矩阵：上游版本不可用不再判红** — 新增 `scripts/compat.mjs --probe <leg>...` 与
  `.github/workflows/compat.yml` 的 `probe` 任务。`next`/`alpha` 腿在启动前先问注册表：dist-tag 缺失、
  三个平台包指向不同版本、标签指向的版本尚未发布（或注册表不可达）时，该腿输出 `false`、任务被跳过
  （skipped/neutral），原因以 `::notice` 打印在 probe 日志里；`pinned`（`0.3.0-rc.2`）不依赖 probe，
  始终真跑。能解析的腿仍真跑 `typecheck + build + test + smoke`，失败仍是红色；没有使用
  `continue-on-error`。版本存在但 cordis peer 契约坏掉仍按真实失败判红（不会被当成「不可用」吞掉）。
  新增 `test/compat.test.ts`：用 PATH 上的假 `npm` 覆盖缺失 tag、未发布版本、tag 分叉、注册表不可达、
  peer 契约破坏、pinned 真跑/真红、解析后重写清单与不可用时不改写清单（10 例，不触网、不写仓库清单）。
- **AA 对比度：表单占位文字** — `.input::placeholder` 原先用 `--dsw-alias-label-dimmed`（浅色
  `#e1e5ee`，白底约 1.3:1，不达 4.5:1），改为 `--dsw-alias-label-secondary`（浅色 `#61666b`，约
  5.8:1）并加 `opacity: 1`；`label-dimmed` 从此只用于 `:disabled`（对比豁免）。复核其余信息性小字
  （步骤号、状态、时间戳、层级标签、字段标签、finding 详情/修法）均为 `label-secondary`/`label-primary`。

### 测试 Tests

- **177 → 197**：`test/compat.test.ts` +10、`test/host-scaffold.test.ts` +5（标题 3、目录边界 2）、
  `test/host-service.test.ts` +2（路径默认隐藏/显式开启）、`test/dom/panel.test.tsx` +2（标题字段错误、
  隐藏路径时报告省略 root）、`test/scaffold.test.ts` +1（CLI 标题 121 字符/换行拒绝、120 接受）。
  `test/config.test.ts`、`test/locales.test.ts` 随默认值与新词条更新。

### 文档 Docs

- **README：加入真实运行面板截图** — README/README.zh 新增「真实运行面板 / Live panel」一节，引用 DSH
  `0.3.0-rc.3` 隔离 profile 的 0.8.2 中文界面实拍（`docs/images/panel-v0.8.2.png`，1280×800 深色整页，
  左下角标注插件名/版本）；`screenshots.json` 同步登记该图。旧六张图保留但改标为「历史截图（0.7/旧版）」：
  引导页两张是 DSH `0.2.2-rc.5` 实拍（旧标题 `Plugin Starter` 与旧描述），面板/取消四张是 0.8 开发期
  对 0.7 面板的确定性渲染（契约六项、显示宿主路径），不再说成当前构建的实拍。
- **README/README.zh** 补 `showWorkspacePath` 显式开启方式、目标目录/标题约束、`pinned` 与
  `next`/`alpha` 的跳过语义、`test/compat.test.ts` 表项；快速开始的入口名改为 `Plugin starter` /
  「插件起步模板」；测试计数 167/177 → 197。ROADMAP 基线补 0.8.1、0.8.2 两行。

## [0.8.1] - 2026-12-17

> 崩溃安全修复。平台 slot 账本「同一 cell + 同一 priority 必 throw」,槽未声明时
> `slots.inject` 的延迟失败又走 `queueMicrotask` 裸抛 —— 任何插件 `try`/`catch` 都接不住。
> 本版本把模板里每一处 slot 注册变成可复用、可测试的安全范式,避免下游插件复制出同一类 boot 崩溃。

### 修复 Fixed

- **右侧栏两处 keyed 注册不再把整次 apply 拖下水** — `sidebar.right.pane.tab` 与 `.title`
  现在都带显式 `priority: 0`(注释写明依据:cell 是本插件独有的 tab id,`0` 是平台默认,
  动态包 facade 才拿负数),经新的 `src/client/register-slot.ts` 注册:注册控制器交给
  `ctx.effect`,由服务作用域 fiber 拥有;卸载/声明塌陷时释放,重复 `apply()` 或双装载时先查
  `entries()` —— 自己包名的残留按重复 apply 跳过并 `warn`,他人占位则 `console.error` 指出
  占用者后跳过,两者都不再抛。
- **单点注册失败不再中止其余注册** — 标签页类型注册单独 `try/catch`(先查
  `sidebarRightTabs.entries()`),命令、Remote、locale 的失败各自留痕;延迟声明路径的错误
  在 inject 回调内部 `catch`,不会再变成不可捕获的微任务崩溃。空 `catch` 全部改成带槽位/
  服务名的日志。
- **`dsh.client.inject` 覆盖被注册 slot 的 owner 包** — 核对结果:两个 keyed 槽由
  `@deepseek-ai/dsh-client-ui-sidebar-right` 声明,`slots` 服务由
  `@deepseek-ai/dsh-client-ui-renderer` 提供,均已在列表中;新增静态守卫,新增槽位却漏写
  owner 时会变红。

### 新增 Added

- **安全注册范式随模板与脚手架一起走** — 新增 `src/client/register-slot.ts`(零平台运行时
  依赖,`PACKAGE_NAME` 区分「自己的残留」与「他人的占位」),`scaffold` 生成的新插件整份继承;
  host-only 形态随 `src/client` 一起删除,对应测试文件也在删除列表中。
- **回归测试 167 → 177** — 新增 `test/client-slots.test.ts`(10 例):手写忠实复刻平台账本
  语义的测试替身(未声明/同 cell 同 priority/影子 priority/延迟声明/微任务重抛),覆盖顺序
  置换、重复 apply + dispose、单点失败隔离、旧平台无 `spec()`/`entries()` 的降级,以及
  注册槽位与 `dsh.client.inject` owner 的对应关系。
- **文档** — `docs/checklist.md` 补 #38、`docs/checklist.en.md` 补英文摘要;两份 README
  增加规则 12(每次槽位注册都走 `registerSlot()`)、文件树与测试表条目。

## [0.8.0] - 2026-12-17

> 0.7.0 未单独发布:契约自检、五步面板与应用内生成向导随本版本上线;本版本再补齐展示元数据,
> 并把契约检查扩展到 Plugin Manager 在不激活插件时读取的那些资源。

### 变更 Changed

- **基线迁移到 DSH `0.3.0-rc.2`** — 平台 devDependencies 从 `0.2.2-rc.5` 换到 `0.3.0-rc.2`,
  `engines.dsh` 从 `>=0.2.2-rc.5 <0.3.0-0` 改为 `>=0.3.0-rc.1 <0.4.0-0`(只承诺已验证的 0.3 线),
  `@deepseek-ai/cordis` 的 dev/peer 从 `~4.1.0` 换到 `~4.2.0` —— 这不是跟着改的数字:`0.3.0-rc.2` 的
  `dsh-typert-protocol` 自己声明 `~4.2.0` peer,`scripts/compat.mjs` 就是按这条 peer 推导配对的。
- **客户端运行时是 React 19** — `react` / `react-dom` 升到 `^19.3.1`,`@types/react` / `@types/react-dom`
  到 `~19.3`,peer 声明改为 `^19.3.1`。React 19 类型里全局 `JSX` 命名空间已删除,`src/client/index.tsx`
  的 `JSX.Element` 改为从 `react` 导入 `type JSX`;这也是本次唯一要改的代码 —— 面板只用
  `useState/useRef/useEffect/useId/useCallback`、class error boundary 与 `locale`/`inject` 座位,
  没有 `ReactDOM.render`、`findDOMNode`、`defaultProps`、字符串 ref 这些 React 19 移除的 API。
- **升级指南逐条核对过,其余条目不触及本模板** — `v0.2.3-alpha.2` 的 `react-19-client-runtime`(已适配)、
  `theme-standard-prop` / `responsive-standard-props`(模板不手写 `GlobalStandardProps`,也不注入自己的
  主题源,`useTheme`/`useMediaQuery`/`useMobile` 由平台在 slot 作用域提供)、`slot-class-name-props`(不用
  `contextMenu.button` 与 `conversation.hero.brand.mark`)、`client-packages-dynamic-plugins`(模板不导入
  平台 UI 包,`test/platform-contract.test.ts` 早就走 `<package>/client` 入口)、`v0.2.3-alpha.3` 的
  `environment-protocol-1`(与执行环境无关)、`v0.3.0-alpha.1` 的 `client-ui-rewind-removed`(不引用)。
- **守卫与流水线跟随基线** — `test/assembly.test.ts` 的 `engines.dsh` 断言不再钉死 `<0.3.0-0`,改为
  「上界 = 下一条 minor」,下次换基线只改 `package.json` 而不用改断言;`ci.yml` 安装的 CLI 与
  `compat.yml` 的 `pinned` 腿同步到 `0.3.0-rc.2`。
- **新平台版本能被当天装上** — pnpm 11 默认拒绝发布不满一天的版本,`pnpm install --frozen-lockfile`
  会以 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION` 失败。开发期曾用 `pnpm-workspace.yaml` 的
  `minimumReleaseAgeExclude` 精确豁免这几个 `0.3.0-rc.2` 包;但该文件缺 `packages` 字段会让 pnpm
  直接拒绝执行,所以最终**删掉了它** —— 这些版本已超过 24h,策略不再拦,生成包也不会继承这个坑。
  两条都进了 `docs/checklist.md` #33。

### 新增 Added

- **应用内生成向导(第 05 步)** — 面板新增第 05 步:填包名、目标目录、可选标题并勾选是否 host-only,
  点「生成」后由 Host 侧新增的 `scaffold(request, signal)` Remote 调用包内自带的 `scripts/scaffold.mjs`
  生成新插件包。生成走 Node 子进程,参数以数组传入、不经过 shell,并带 120 秒超时;目标目录必须为空或
  不存在,非空直接失败并回传原因,超时或生成器非零退出同样按失败处理。成功返回
  `{ ok, directory, output }`(生成目录 + stdout/stderr 合并后的末尾),面板显示生成目录与输出末尾;
  失败则显示原因。测试:新增 Host 侧与 DOM 用例。
- **契约检查可查任意已装插件** — Host 侧新增 `listInstalled` 与带目标的 `inspect({ package })`:扫描
  profile 的 `node_modules`,只认声明了 `dsh` 块的包;面板 03 步多了「检查对象」下拉,默认本插件,切换即
  重查。这样它不再只能照自己,而是能看同一 profile 里任何一个插件装得对不对 —— 官方模板和 `dsh plugin add`
  都不提供这个视角。
- **README 首屏给出对照** — 新增「为什么不直接用官方模板?」一节(中英双语),用一张六行表把差异落在可验证
  的点上(源码形态、改名、构建、测试、升级、装完之后),并加上 CI / 兼容矩阵 / npm 三个 badge;
  生成的包会整节删掉,不会继续自称模板。
- **契约自检(真能力,不是好看)** — Host 侧新增 `inspect` 一元 Remote 与
  `src/host/inspect.ts`:读 profile 真正挂载的那一份,逐项检查「坏了也不报错」的规则 —— 包名与 bundle id
  是否一致、组合行是否存在且作用域带引号、`exports` 指向的文件是否真在、`files` 声明的文件是否都发了、
  `locale/{en,zh}.json` 的 `meta` 是否为空、`engines.dsh` 是否存在。每条带观测值与修法,一键复制整份报告。
  这与官方「22 行模板」的差别就在这里:官方给文件形状,这一步给的是"装上了到底对不对"的判定。
- **引导页入口有了守卫** — 生成出来的包本来就会带上右侧栏引导页的星标条目(`guide` + 本地化
  `guide.title` / `guide.description` + 图标),但没有任何测试守它,生成器一次改动就可能悄悄弄丢。
  现在 `test/scaffold.test.ts` 断言生成的 `index.tsx` 有 `guide` 与 `icon`、八种语言的字串齐备且标题等于
  `--title`,`test/guards.test.ts` 断言模板自己注册的条目带 id / 标题 / 描述 / 图标组件。
  同时把八种语言的 `guide.description` 改写成不绑定模板语境的句子(原来写着"三步",而面板已经是四步),
  并把 `StarGlyph` 标成"占位图标,发布前换成自己的"。`docs/checklist.md` 补 #35。
- **合同检查的测试** — 新增 `test/inspect.test.ts`(10 例,真实临时目录,每条检查都有"故意弄坏必须红"),
  Host 服务侧 2 例(报告来自本包、取消通道生效),DOM 3 例(逐条渲染、失败落位、报告可复制)。
- **市场收录元数据** — 仓库根新增 `screenshots.json`,按顺序声明 6 张现有截图(英文三张、中文三张),
  dsh-market 详情页会用它们而不是从 README 里猜;生成的包不带这个文件(`STARTER_ONLY_FILES`)。
- 仓库补上 `dsh-plugin` topic,并提供给 awesome-dsh-plugin 一条收录条目。
- **展示元数据补齐(与另外四个本地插件同一套)** — `icon.svg` 按家族规范重绘:36×36、墨线 `#7C8698`
  两像素圆头、一处品牌蓝 `#247BBF` 强调,保留五角星识别但不再是整颗纯蓝实心,也不自绘底图;
  `locale/{en,zh}.json` 增加 `meta.detail`(分别指向 `docs/DETAIL.md` / `docs/DETAIL.zh.md`),并把
  `meta.description` 重写成"做什么 + 在右侧栏哪里找 + 数据边界"的同构中英文;新增 `docs/DETAIL.md`、
  `docs/DETAIL.zh.md` 与自包含、无文字、640×300 的 `docs/preview.svg`。`exports` 的 `./icon`、
  `./locale/*.json` 与 `files` 里的 `locale` / `icon.svg` / `docs` 保持齐全,生成的包会把详情文档一起带走。
- **契约检查覆盖展示元数据** — 第 03 步新增 `display.icon` 与 `display.detail` 两项:图标是否真的可解码
  (SVG/PNG/JPEG/WebP、≤256 KiB),`meta.detail` 指向的文档是否存在、是否在包内、是否 ≤1 MiB、是否正好
  一行配图且配图可读(≤5 MiB)。这两类失败在平台侧都是静默的 —— 图标坏了回退默认画稿,详情文档坏了
  用报错卡替代 README 回退 —— 现在对任意已装插件都能在面板里看到观测值与修法。选择它的依据是
  `ROADMAP.md` 的证据门槛:它指向 `docs/checklist.md` #29 / #37 的真实静默失败,且可离线测试复现,
  不需要截图 capture 的三条开工闸门。

### 设计 Redesign

- **面板从「诊断台」改成「三步引导」** — 以前首屏是 Node / PID / 运行时长的调试转储,装完的人看完
  不知道这个插件是干什么的。现在标题下一句先回答"这是一个能跑的骨架",然后三步各做一件事:
  **01 通路自检**(一元调用,快照降级为证据:运行时 + 工作区两行)、**02 流式调用**(Host → 浏览器
  一条通路轨道,每拍一个点;「停止」后轨道变虚线并写「已取消」)、**03 换成你的插件**(Host 半区 /
  浏览器半区两个入口,加一条 `pnpm build && dsh plugin add` 命令和复制按钮)。
- **状态不靠颜色** — 「已连通 / 连接中 / 未连通」是文字 + 色点;颜色仍只走 `--dsw-alias-*` 令牌
  (静态守卫 #22 不变);phase 仍是 live region,`aria-busy` 仍抑制运行期播报。
- **动效只留一处** — 待收点的 1.1s 呼吸是面板里唯一的动画,`prefers-reduced-motion` 下停用。
- **第 03 步刻意不点名生成器** — 生成的包里没有 `scripts/scaffold.mjs`,指向它会是悬空指令
  (`test/scaffold.test.ts` 的 U6 会变红);所以这一步只写"生成出来的包和模板里都成立"的下一动作。
- **文案一并重写** — 面板、引导页条目、插件管理描述都改成「先讲做什么,再讲下一步」;
  `docs/checklist.md` 补 #34(首屏只放诊断数据,用户看不懂)。
- **测试 72 → 167** — 新增契约检查 15 例(10 个真实目录用例 + Host 服务 2 + DOM 3)、状态徽标、复制命令、
  「面板不许点名生成器」;本版本再加展示元数据 24 例(9 个契约检查目录用例 + 7 个元数据守卫 + 8 个 DOM/静态守卫),
  第一轮补解码/路径边界/生成器形态/竞态/读屏等级 22 例,发布前收口再补目录边界、复制播报、表单校验与
  旧报告清理 13 例。
- **对比度与表面修正** — 说明性文字原来用 `label-caption`(浅色 2.13:1)与 `label-tertiary`(3.71:1),
  现在统一到 `label-secondary`;浅色主题里 `bg-layer-2` 与页面同为白色(1.000),卡片改用
  `bg-module-platform`;描边降到 0.5px(与平台其余部件一致);按钮与复制控件 22/24px → 28px(达到 WCAG
  2.2 的 24px 最小目标);间距收进 6px 节奏。
- **截图** — 面板与取消状态四张在 0.8 开发期用平台令牌在 380px 下重渲染(旧的平台外壳图被替换);
  它们仍是 0.7 面板的六项契约报告,早于本版本新增的 `display.icon` / `display.detail`,README 已
  标注为版式示意;引导页两张保留 0.2.2-rc.5 实拍。用最终八项构建重拍属 ROADMAP 0.9 的确定性 capture。

### 修复 Fixed

- **契约自检不再误报条件导出与 Host-only** — `manifest.exports` 原来只认字符串目标,而真实 manifest 的
  `./client` 是 `{ types, default }` 条件导出,于是插件检查自己时反而报「`./client` 未声明」;Host-only
  包本来就没有浏览器半区,也被判失败(bundle id 检查去找一个不存在的 `lib/client.js`)。现在按
  `default` / `import` / `require` 解析条件导出,并且只在声明了 `dsh.client` 时才要求客户端 bundle。
- **生成的包跑自己的测试不再必红** — `test/host-service.test.ts` 的契约自检用例原来断言报告根目录以
  `dsh-plugin-starter` 结尾;生成包落在别的目录名下时这条本来就该失败。现在对照 `process.cwd()`
  (包根),并把期望的检查数从 6 提到 8(含 `display.icon` / `display.detail`)。
- **`pnpm` 在这个 checkout 里完全跑不了** — 本版本开发期新增的 `pnpm-workspace.yaml` 只有
  `minimumReleaseAgeExclude` 却没有 `packages`,pnpm 直接 `ERROR packages field missing or empty`,
  `pnpm install / test / build` 全断,而它还会被 `scripts/scaffold.mjs` 原样复制进生成包。该文件已删除:
  0.3.0-rc.2 的包已超过 24h,策略不再拦;生成包也不再继承这个坑。
- **展示资源自检真正做结构化解码,而不是只认魔数** — `display.icon` / `display.detail` 现在对 SVG 做
  良构校验(成对标签与引号、单一 `<svg>` 根与命名空间、viewBox/宽高、禁止 script/foreignObject 与事件
  属性),对 PNG 逐块校验长度与 CRC,对 JPEG 校验 SOF/EOI,对 WebP 校验 RIFF 大小与图像块;截断或畸形
  一律 fail。路径校验跟随 `realpath`,指向包外的符号链接被拒绝;条件 `./icon` 与 `./client` 一样走
  `exportTarget`;`meta.detail` 与 `locale.meta` 扫描 `locale/*.json` 里的全部已声明语言;详情文档必须
  恰好一行 Markdown 图片。三个大小上限分支(256 KiB / 1 MiB / 5 MiB)都有用例。
- **生成包按形态说话** — 全量生成包的 `meta.description` 与 README 不再宣称生成器和第 05 步(生成器
  不随包发出,第 05 步会隐藏);仅 Host 包不再引用已删除的 DETAIL/preview/`meta.detail` 与浏览器半区。
  两种形态的文案由 `scripts/scaffold.mjs` 按 `--host-only` 写出,`test/scaffold.test.ts` 断言这些说法
  不会残留。
- **`canScaffold` 首开竞态** — `listInstalled` 暂时无回答(Remote 尚未挂载)不再等同于「没有生成器」;
  面板按 250/750ms 退避重试,只有 Host 明确回答 `canScaffold: false` 才隐藏第 05 步,恢复的 tab 不会
  永久失去生成能力。
- **生成器与契约检查的目录边界(发布阻塞)** — Host 侧 `scaffold` 在启动子进程前用 realpath 校验目标:
  拒绝 `~/.dsh`、激活的 `DSH_HOME`/profile、正在运行的包内部、已存在的非空目录以及指向这些根的符号
  链接;拒绝以稳定码 `directory-not-allowed` 返回,面板按 8 语言本地化。`inspectInstalled` 先按 npm
  包名正则校验,再用 realpath 要求目标落在本 profile 的 `node_modules` 内,`..` 与包外符号链接都
  只能得到 fail,不再能读任意 `package.json`。

### 打磨 Polish

- **契约报告直接给出修法** — warn / fail 行在观测值下面多一行本地化的「修法」,不用再去猜 `title`
  tooltip;pass 行不占这一行。新增 `panel.contract.fix` 与两条检查标签,八种语言同步。
- **契约报告不再只靠色点分级** — 每行在标签前显示本地化的「通过/注意/失败」文字徽标,失败行加粗描边;
  汇总行成为 `role="status" aria-live="polite"` 的 polite live region,色点只作装饰。两个复制按钮的
  可访问名带上了复制对象(报告/命令),不再是一排同名的「复制」。
- **复制、生成表单与检查对象的无障碍收口** — 复制成功/失败都写入常驻 `role="status"` live region
  (剪贴板被拒不再静默);生成表单改为 `onSubmit` 自定义校验,输入挂 `aria-invalid`/`aria-describedby`、
  错误用 `role="alert"` 播报;生成输出 `<pre>` 可聚焦(`tabIndex=0`);切换检查对象时立即清空旧报告,
  不再让上一个包的结果挂在新对象标签下。
- **生成表单不能空提交** — 包名与目标目录都是必填,任一为空时「生成」按钮禁用;生成成功的结果块成为
  `role="status"` 的 polite live region,读屏能听到落在哪个目录,而失败仍走 `role="alert"`。
- **契约检查沿用首开退避** — 与快照调用一样,命名空间还没挂好时的 `no-remote` 先按 250/750ms 退避重试,
  重试耗尽才报错;恢复的 tab 不会再在首屏闪一条本可避免的失败。
- **390px 的右侧栏不再横向溢出** — 步骤头、卡片脚、契约汇总与检查对象行允许换行,长路径/命令/生成输出
  在任意处断词;窄屏下面板收紧内边距、事实行改为纵向排列,长工作区路径换行而不是被挤成省略号。
- **复选框有可见键盘焦点** — 生成表单的 host-only 复选框补 `:focus-visible` 描边,与面板其余控件一致。

### 已知 Known

- `docs/images/` 的 6 张截图不是当前 0.8 构建的实拍:`guide-{en,zh}.webp` 是 DSH `0.2.2-rc.5` 上的
  实拍;`{panel,cancel}-{en,zh}.webp` 是 0.8 开发期对 0.7 面板的 380px 确定性渲染(六项契约报告,
  没有展示资源两项)。重拍与自动化 capture 是 0.9 的工作(见 `ROADMAP.md`),在那之前 README 如实标注。

## [0.6.0] - 2026-12-03

主题:**参考实现要"教得对"**。这一版不加新能力,只把模板示例里会静默误导下一个插件作者的地方修掉;
截图 capture 顺延到 0.7(`ROADMAP.md`)。

### 修复 Fixed

- **首开竞态不再是错误** — `remote.<ns>` 还没挂好时 `describe` 返回 `no-remote`,面板以前直接显示错误、只能
  手动刷新;现在按 250ms / 750ms 退避重试,只有重试耗尽才报错。可注入 `retryDelaysMs` 便于测试。
  `keepMounted` 恢复的 tab 与会话恢复会放大这个竞态,所以它比"再加一个状态"更值得修。
- **流式与取消状态可被读屏感知** — phase 文案原来在普通 `<p>`,唯一的 live region 只装错误文本,`aria-busy`
  还挂在空区域上;现在 phase 本身是 `role="status"`,运行中 `aria-busy` 抑制逐 tick 播报,结束时播报
  done / cancelled。
- **失败只报一次** — 失败时 phase 行与错误块各带一次 "Call failed:";现在失败态不渲染 phase 行,错误紧贴在
  失败的那张卡里(快照错误进 Host 卡,流错误进探针卡),刷新成功还会清掉残留的 failed 阶段。
- **空卡有加载态** — 首次快照未到时卡片内有读取行,不再只靠按钮文案变化。
- **生成包不再残留 `'Starter'` 字面量** — `TabTitle` 的兜底改成 `DICTS.en['tab.title']`,它不被展示身份
  sweep 覆盖,是生成包"以自己身份出现"的最后一个漏网点。
- **命令描述去掉标题 token** — 8 种语言的 `command.description` 原来把标题套进句子,生成后出现
  "Open the Todo Panel panel" / "Todo Paneln-Panel" / "打开Todo Panel面板";现在描述只说面板,不再嵌入标题。
- **命名空间与命令名按 scope 派生** — `@a/todo-panel` 与 `@b/todo.panel` 以前都派生出 `todoPanel`;现在
  `@acme/todo-panel` → `remote.acmeTodoPanel` / `/acme-todo-panel`,两个 scope 不会互相抢键。
- **生成包文档不再悬空** — 「改名」段落不再自称"上面的脚本",`docs/checklist.en.md` 也不再让读者运行生成包里
  已被删除的 `scripts/scaffold.mjs`。
- **README 事实对齐** — 「三个文件描述示例」与表格一致(此前写五个),类型检查的承诺改成准确表述
  (wire 类型/descriptor 由 typecheck 守,文案由语言对齐测试守)。
- **CHANGELOG 与发版事实对齐** — 0.5.0 已发布(npm latest,tag `v0.5.0`),标题不再是"未发布"。

### 新增 Added

- **正常形态的 Host 产物冒烟** — `pnpm smoke` 以前只加载 `lib/client.js`;新增 `scripts/smoke-host.mjs`,
  加载构建后的 `lib/index.js`、验 `Config`、在真实 Cordis `Context` 上跑 `apply()`。删掉 `lib/index.js` 时它必须红。
- **`check:build` 产物校验** — 按 `package.json` 的 `exports` 逐个断言产物存在(陷阱 #8:`lib/types` 会在
  tsdown 的 `clean` 之后消失);接进 CI 与 `prepublishOnly`。
- **守卫测试 `test/guards.test.ts`** — #12 槽位 disposer 必须被调用、#22 CSS 只许 `--dsw-alias-*` 令牌、
  #24 `shared.ts` 不许出现浏览器全局、#10 `apply()` 不许抛出。每条都能被故意破坏变红。
- **`test/docs.test.ts` 增加发版一致性断言** — CHANGELOG 必须有当前版本的小节、全文最多一个 Unreleased、
  每个已发布小节都带日期;另加"README 里说的示例测试数必须等于表格里的 demo 行数"(上一版这里写的是五,
  实际是三个)。

### 测试 Tests

- 55 → 72 个用例。面板 8 → 15(首开重试、播报、失败去重、卡片内三态);新增 `test/guards.test.ts`(4)、
  `test/static-guards.test.ts`(3)、docs 一致性 4 → 6、scaffold 7 → 8(scope 不撞名)。
- 每条守卫都做过"故意破坏必须红"的演练:删掉 disposer 调用、加一条 `#fff`、在 `shared.ts` 里引用 `window`、
  删掉 `lib/index.js`、删掉 `lib/types`,守卫与脚本分别变红,恢复后转绿。

## [0.5.0] - 2026-12-03

### 新增 Added

- **生成物不再顶着模板的身份(display identity)** — 以前 `--title` 只写进 `package.json` 的 description,
  生成包的插件管理标题仍是 "Plugin starter",八种语言的 tab/引导页/命令文案、README 入口名也全是模板的。
  现在 `rewriteIdentity` 之后还有一遍展示身份 sweep:插件管理 `meta.title`/`meta.description`、`src/client/locales.ts`
  里 `tab.title`/`guide.title`/`panel.heading`/`command.label` 的八种语言值、以及 README 里的入口名,
  全部改成 `--title`(缺省为裸包名)。命令名 `/starter` 与服务键 `remote.starter` 有意保留 —— 它们是代码标识符,
  不是展示串。
- **模板截图不再跟着生成包走** — 全量形态默认删除 `docs/images`、README 的 `## Screenshots`/`## 截图` 章节
  和指向它的链接(与 `ROADMAP.md` 的非目标一致:生成包里的图必须属于生成包)。需要示例图时显式 `--screenshots`。
- **生成 README 不再说谎** — 删掉只在模板里成立的「从本模板生成新插件」章节与 `scripts/scaffold.mjs` 文件树行;
  用例数不再硬编码,改由生成包内真实存在的测试文件推导(模板 54 → 生成包 48);「哪些测试要留」表里
  指向本形态未复制文件的整行会被删除;`package.json` 的 `scaffold` 脚本一并移除。
- **服务身份不再与模板共用** — 生成包的 `STARTER_NAMESPACE` 由包名推导(`todo-panel` → `todoPanel`),
  `COMMAND_NAME` 用裸包名(`/todo-panel`),`remote.starter` 属性、`starter/bad-request` 错误码、
  客户端冒烟桩里的键一起跟着改。在此之前,两个用本模板生成的插件会抢同一个 `remote.starter` 命名空间
  和 `/starter` 命令(平台要求命令名全局唯一)。常量也收进 `src/shared.ts` 的 `COMMAND_NAME`,
  测试改为从常量推导而不是硬编码。
- **`pnpm preflight`** — 安装层预检:把 `DSH_HOME` 指到临时目录,`dsh plugin add -w file:$PWD` 之后断言
  `--dump-config` 里出现本包的行(即 `docs/checklist.md` #1–#3、#23 要求的人工步骤)。本地实测 1.8s,不碰真实 profile。
  先做成独立的非阻塞 workflow(需要从 registry 装 DSH CLI,模板的 CI 不该一开始就红);2026-12-03 在
  `ubuntu-latest` 上连续两次绿(53s / 1m15s)之后并入 `ci.yml` 的 verify job,现在会阻塞合并。
- **双语黄金路径文档** — 「开始之前」前置条件表(Node ≥ 22 / pnpm / DSH 0.2.2-rc.5,以及"先 build 再 add"、
  `DSH_HOME` 隔离);「你的第一个真功能」五步配方(shared → host → descriptor → inject 面 → 八语言);
  「哪些测试要留,哪些要重写」表(护栏 vs 示例)。
- **英文踩坑摘要** — `docs/checklist.en.md`:只收"不报错、不生效、形状不对"的那些条,统一
  「症状 → 原因 → 做法 → 本仓库的守卫」。

### 修复 Fixed

- **`ROADMAP.md` 版本号自相矛盾** — 基线仍写 v0.2.0,已发布表里 0.4.0(兼容矩阵)与 0.3.0 顺序颠倒,
  而「下一步」仍叫「0.4 — 截图与视觉回归」。现在:基线 v0.4.0、0.3.0 标注未单独发布、
  Next 拆成 `0.6 capture`(带三条开工闸门)与 `0.7 regression`(只写触发条件)。
  另加一条治理规则:进「下一步」必须能指向 checklist 里的一条真实坑或一条可复现的结构缺陷。
- **中英规则条数不一致** — 英文 10 条、中文只有 8 条(缺"闭包状态"与"取消端到端")。中文补齐,
  并新增 `test/docs.test.ts` 守住两边编号与条数一致,防止再漂。
- **生成包 README 断链** — 引用 `scripts/scaffold.mjs`、`test/scaffold.test.ts` 与 `docs/images/`,
  而这些在生成包里已被删除;现在按"文件不存在就删掉描述它的行"处理。

### 测试 Tests

- 48 → 55 个用例:新增 `test/docs.test.ts`(4 条:规则编号对齐、黄金路径章节、英文摘要、链接可达)与
  `test/scaffold.test.ts` 的 3 条生成物断言(展示身份 + 无模板截图 + 文件树/用例数真实、`--screenshots` 保留、
  服务身份隔离),
  原有 host-only 与身份改写断言保持。

### 文档 Docs

- **README 截图** — 两份 README 各加三张实拍图(右侧栏引导页里的入口、流式接收中、取消之后),中英文界面各一套,
  放在 `docs/images/`(WebP,总量 ~270KB)。截图用一份临时 profile 装上本包、在 DSH `0.2.2-rc.5` 里跑出来,
  不是手绘示意图。
- **`--host-only` 生成的包不再带这些图** — `docs/images` 进 `HOST_ONLY_REMOVE`,README 的截图章节和两条指向
  它的链接一起删掉;同时修掉一个旧 bug:替换「两半都接好」那条 bullet 的正则缺 `m` 标志,所以它一直没生效。
  (0.5.0 起全量形态也默认不带 —— 见上。)

## [0.4.0] - 2026-12-01

### 新增 Added

- **兼容矩阵** — `.github/workflows/compat.yml` 按 `pinned` / `next` / `alpha` 三条腿,每天(以及改动
  `package.json`、`src/`、`test/`、锁文件时)各跑一次 `typecheck + build + test + smoke`,部署时不依赖人工记忆。
- **`scripts/compat.mjs`** — 把三条平台 devDependency 切到某条 DSH 版本线。cordis 版本**不靠猜**:
  从该 DSH 包自身的 `peerDependencies` 读取并同步写入 dev/peer,因此混线会被立刻暴露,而不是在用户机器上。
  支持 `--dry-run` 与 `--reset`,npm 脚本为 `pnpm compat`。

### 发现 Found

- `0.2.3-alpha.3` 与 `cordis 4.1.0` 混用会让 `TypertRemoteService` 在构造时抛
  `Cannot read properties of undefined (reading 'reflect')`;按 `0.2.3-alpha.3` 声明的 `~4.2.0-alpha.2`
  配对后,同一份代码 typecheck / build / 48 个测试 / smoke 全绿——模板对下一条版本线是兼容的。

## [0.3.0] - 2026-12-01

> 未单独发布:npm 上 0.2.0 之后直接是 0.4.0,本节内容随 0.4.0 一起上线。
> Not published on its own: npm went 0.2.0 → 0.4.0, and these changes ship inside 0.4.0.

### 新增 Added

- **Host 快照 + 可取消的流式探针** — 面板不再演示「输入名字→问好」:上半部分读一次 Host 进程快照
  (Node、平台/架构、PID、运行时长、工作区),下半部分跑一条 `@Remote({ mode: 'stream' })` 的流,面板
  abort 即停,Host 在流中途停下。设置项变为 `showWorkspacePath` / `ticks` / `tickIntervalMs`。
- **`scripts/scaffold.mjs`** — 一条命令从模板生成新插件,一次改写全部标识字符串(npm 名、client bundle id、
  `PACKAGE_NAME`、组合行、locale 命名空间、tab kind),丢掉模板自己的 ROADMAP/CHANGELOG 与来源说明,
  拒绝非空目标,并支持 `--verify` 在生成包内跑 install/test/typecheck/build/smoke。
- **`--host-only` 变体** — 不生成 `src/client`、不声明 `dsh.client`、不构建 client,附带 Host 版冒烟脚本;
  生成的包已验证可被 `dsh plugin add` 装上并出现在 `--dump-config`。
- **插件管理的展示元数据** — `locale/{en,zh}.json` 的 `meta.title`/`meta.description` 与 `icon.svg`
  (导出为 `./icon`),插件行不再回退到包名和默认占位图。
- **平台契约测试** — 平台客户端包只做 devDependency + `import type`,用 `satisfies`/`expectTypeOf`
  把手写的 tab 定义、命令贡献、descriptor、`useTabInfo` 与服务名钉在真实类型上。

### 变更 Changed

- 客户端状态收进 `apply()` 的闭包,tab 正文改为带 `locale` 与 `inject` 座位的 keyed slot 条目,
  不再使用模块级可变变量。
- bundle 构建从 `external`/`noExternal` 迁到 `deps.neverBundle`/`alwaysBundle`(构建不再有弃用警告)。
- `files` 补 `src`/`locale`/`icon.svg`,消掉 `exports["./src/*"]` 与产物不一致的问题;
  补 `keywords: dsh-plugin`、收短 description。

### 修复 Fixed

- 面板渲染崩溃时不再静默消失,改为一行本地化提示;`no-remote`/`bad-response`/`local-error` 三种失败码
  走本地化,不再把英文异常直接上屏。
- 生成面板的 `aria-labelledby` 与表单关联改用 `useId`,`keepMounted` 双面板时不再重复 id。
- 流按钮不再被快照加载状态连带禁用;注入回调换身份时不再触发重复请求。

### 文档 Docs

- README 双语补「从本模板生成新插件」;`docs/checklist.md` 新增流式 descriptor 与展示元数据两条踩坑。

## [0.2.0] - 2026-12-01

### 新增 Added

- **tag 驱动的 npm 发布** — 推一个 `v*` tag(或创建 Release)就自动跑 test / typecheck / build / smoke,
  校验 tag 与 `package.json` 版本一致后以 OIDC trusted publishing + `--provenance` 发布,不需要 `NPM_TOKEN`。
- **ROADMAP.md** — 模板的定位、已交付、下一步(改名脚本、host-only 变体、兼容矩阵、截图回归)与明确不做的事。

### 文档 Docs

- README 双语(English + 中文),首行语言切换;`package.json` 描述改为中英并列。

## [0.1.0] - 2026-11-30

### 初始 Initial

- 双半区骨架:Host(`Config` + 一个 Typert Remote 方法)+ 浏览器(右侧栏 tab、`/starter` 命令、八种语言)。
- 构建链:tsdown + lightningcss、`__ModuleLoader__` 包装、标准装饰器降级、bundle purity 守卫。
- 26 个用例(含 DOM)、`smoke` 加载产物、装配一致性守卫、双语文档。
