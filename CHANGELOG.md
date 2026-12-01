# Changelog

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
