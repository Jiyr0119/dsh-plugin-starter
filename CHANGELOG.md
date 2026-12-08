# Changelog

## [0.7.0] — 未发布 / Unreleased

### 新增 Added

- **市场收录元数据** — 仓库根新增 `screenshots.json`,按顺序声明 6 张现有截图(英文三张、中文三张),
  dsh-market 详情页会用它们而不是从 README 里猜;生成的包不带这个文件(`STARTER_ONLY_FILES`)。
- 仓库补上 `dsh-plugin` topic,并提供给 awesome-dsh-plugin 一条收录条目。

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
