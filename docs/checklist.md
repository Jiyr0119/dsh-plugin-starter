# DSH 插件踩坑清单 / Plugin pitfalls checklist

> 每一条都来自真实发布过的插件（`dsh-workspace-explorer` v0.2–v0.18）或本模板自身的生成/安装/模板闭环。
> 按「症状 → 原因 → 做法」写，便于新插件直接对照。Scaffold 已经把能自动化的部分编码进构建与测试，
> 其余靠这份清单人工核对。
>
> 英文摘要见 [`checklist.en.md`](checklist.en.md)：只收「会静默失败」或原因容易被误读的那些条
> （不报错、不生效、形状不对、安装失败但看不出为什么）。

## 一、清单与装配

**1. 装完插件，UI 完全不出现，控制台也没有报错**
原因：client bundle 的 `id` 与 npm 包名不一致。client-modules 按**包名**键控模块，不一致就静默不挂载。
做法：`tsdown.config.ts` 里写死 `const ID = '<包名，含 scope>'`，不要用 `pkg.name` 动态拼；
`test/assembly.test.ts` 会守住这一点。

**2. `dsh web` 启动直接崩溃，报 `bad indentation of a mapping entry`**
原因：`cordis.patch.yml` 里作用域包名没加引号（`@` 不能作为 YAML 裸标量起始字符），或者写了 JS 风格
`/* */` 注释（YAML 只认 `#`）。
做法：`name: '@scope/pkg'` 必须带引号；注释只用 `#`。装进临时 profile 跑一次 `--dump-config` 验证。

**3. 插件装了但行为没变，或者出现两条同名插件**
原因：`package.json` 的 `dsh.bundle.patch` 没声明，或 profile 里残留旧行。
做法：`dsh.bundle.patch` 指向 `./cordis.patch.yml`；卸载后确认组合里没有同名 row。

**4. 启动时报 `Cannot find module` / 平台服务拿不到**
原因：把平台包写进了 `dependencies`，或者 `engines.dsh` 没写。
做法：平台包只做 devDependency + `neverBundle`；`engines.dsh` 决定安装兼容性（优先于 peerDependencies）。

## 二、构建

**5. rolldown/oxc 不认识 `@Remote`，Host 产物直接语法错误**
原因：标准装饰器不会自动降级。
做法：构建期用 TypeScript `transpileModule` 预处理（本仓库 `standardDecorators` 插件），Vitest 侧同样要加，
否则导入 `src/host/remote.ts` 的测试全挂。

**6. `tsdown` 升级后构建 FATAL（`transformPlugin`）**
原因：0.6.x 与 rolldown 不兼容。
做法：锁 `tsdown ^0.22` + `lightningcss ^1.32`；`external` / `noExternal` 已弃用但可用，
升级时改 `deps.neverBundle` / `deps.alwaysBundle`。

**7. 构建产物把 `react` 打进去了，运行时出现两份 React**
原因：external 列表漏了 `react/jsx-runtime`（JSX 转换用的是它）。
做法：`react`、`react/jsx-runtime`、`react-dom`、`@deepseek-ai/cordis` 全部外置；
bundle-purity 插件会拒绝其它 `@deepseek-ai/*` 运行时导入。

**8. `lib/types` 在构建后消失**
原因：tsdown `clean: true` 清空 `outDir`，而 `tsc -p tsconfig.build.json` 之后才写声明。
做法：tsdown `clean: false`，用 `npm run build` 串行执行。

**9. 每次构建产物 diff 很大，但内容等价**
原因：lightningcss 的 CSS Modules 导出顺序不稳定。
做法：生成 class map 时对 key 排序（本仓库 `tsdown.config.ts` 已处理）。

## 三、客户端运行时

**10. `apply()` 抛错，整个前端白屏**
原因：web boot 要求所有插件条目激活成功。
做法：`apply()` 外层 try/catch，降级只打 `console.warn`；组件用错误边界包住。

**11. 面板注册了但渲染崩，控制台 `slot entry crashed`**
原因：直接依赖平台 UI primitives（模块表里没有，或版本变了）。
做法：自绘控件，复制样式与行为，只引用 `--dsw-alias-*` 令牌；图标用内联 SVG。

**12. 槽位注册在服务重挂载后重复，出现两份 UI**
原因：`slots.inject(name, cb)` 的 disposer 没保存、没调用。
做法：把 inject 返回值作为 disposer，在 `return () => {...}` 里调用（keyed slot 尤其重要）。

**13. 切换 tab / 折叠侧栏后状态丢失**
原因：没有声明 `keepMounted`。
做法：右侧栏 tab 定义加 `keepMounted: true`，需要跨刷新则自己持久化。

**14. 面板抢占了平台的 details 列，工具详情打不开**
原因：调用了 `layout.openDetails`。
做法：用原生右侧栏 tab（`sidebarRightTabs`），旧版兜底再用 `shell.overlay` 浮层。

**15. `ctx.inject(['remote', 'remote.xxx'])` 回调不触发**
原因：只注入了父服务 `remote`；命名空间是独立 Cordis 服务，父服务就绪时它还不在。
做法：两个名字都注入，并在回调里读 `remote.xxx`。

**16. 第三方 Remote 命名空间在客户端不存在**
原因：平台只在 `dsh-api-remotes` 里静态挂载内置命名空间。
做法：客户端 `ctx.remote.$mount(contribution)` 自己挂载；codec 必须是 `mode: 'strict'` 且带 `create()`。

## 四、Host / Remote

**17. 方法参数报 `cannot parse parameter`**
原因：SRC 反射回退要求方法参数是**唯一简单标识符**。
做法：签名固定 `(request, signal)`，不要解构、默认值、rest。

**18. 畸形请求导致 500 或写出工作区**
原因：SRC 回退只校验 JSON 安全值，不校验业务类型。
做法：方法内部显式校验每个字段（本仓库 `src/host/request.ts`），越界/符号链接/大小上限全部自己守。

**19. 取消不生效，rg/子进程跑到底**
原因：没有把 `signal` 传到底层。
做法：`signal.throwIfAborted()` + 子进程 `kill`；`write` 这类不可中断操作在开始时检查一次即可。

## 五、设置与 i18n

**20. 设置页不出现，或者改了不生效**
原因：`Config` 字段没有 `.volatile()`，或者 Host 在挂载时把值快照下来了。
做法：字段加 `.volatile()`；Host 每次调用时通过 getter 读取（本仓库 `src/host/config.ts`）。

**21. 界面出现原始 key，或者某种语言下是中文**
原因：词典 key 不对齐，或用了内置语言 id 注册自己的词典。
做法：`zh` 为基准，8 种语言 key 集合一致（有测试）；只注册自己的命名空间；
`bind()` 缺词时回退 `en`。

**22. 硬编码了颜色 / 字号，深色模式下看不清**
原因：用了字面量颜色。
做法：只用 `--dsw-alias-*`，参考同类型内置页面；字面量颜色只用于图标素材。

## 六、验证与发布

**23. 「编译通过」就当完成**
事实：编译通过只证明语法。至少要有：单元测试、DOM 测试、真实 profile 安装 + `--dump-config`、
浏览器里打开一次。
做法：`pnpm test && pnpm typecheck && pnpm build && pnpm smoke`，再走一遍「Try the scaffold in DSH」。

**24. `apply()` 里访问 `window` 导致 Node 侧测试挂**
原因：client 与 host 共享了模块。
做法：`shared.ts` 只放常量与类型；任何 `window`/`document` 访问都留在 client 侧。

**25. pnpm 9/10 装插件报 `ERR_PNPM_ADDING_TO_ROOT`**
做法：命令加 `-w`，或写 `~/.dsh/profiles/web/.npmrc`：`ignore-workspace-root-check=true`。

## 七、提交到 awesome-dsh-plugin

**26. 直接改 README 提 PR，CI 失败**
原因：README 由 `data/plugins/*.yml` + `scripts/generate-readme.mjs` 生成。
做法：改 YAML，本地跑生成与 `--check`，再提 PR。先提双语 issue，再提双语 PR。

**27. 把 fork 当成上游**
做法：`gh api repos/<repo> --jq .parent` 核实；提交一律走官方 `awesome-dsh-plugin/awesome-dsh-plugin`。

**28. 描述像广告**
做法：只说功能，用 standalone / single-purpose / zero-config 这类事实词，加 `dsh-plugin` topic，
仓库有 `dsh.bundle` 声明。

**29. 插件管理里标题是包名、描述是一长串、图标是默认占位图**
原因：bundle 没有导出 `./locale/*.json` 的 `meta`，也没有导出 `./icon`；插件管理在**不激活**插件的前提下
读这些资源，读不到就静默回退到 `package.json` 的 `name`/`description` 和默认画稿。
做法：写 `locale/en.json` + `locale/zh.json`（`meta.title` / `meta.description`，英文标题用句首大写）、
`icon.svg`（36×36、自包含、不自绘底图），manifest 补 `exports['./locale/*.json']` 与 `exports['./icon']`，
`files` 带上它们；`test/assembly.test.ts` 会守住「声明了就必须存在」。

**30. 平台 API 改了，`tsc` 仍然通过，运行时静默不生效**
原因：客户端平台服务全靠手写结构类型（`SlotsLike`、`SidebarRightTabsLike`…），平台包只在运行时从
module table 解析，编译期看不到真实签名。
做法：平台客户端包只做 **devDependency + `import type`**（类型被擦除，bundle 里不会多一行代码），
写一份 `test/platform-contract.test.ts`，用 `satisfies SidebarRightTabDefinition`、`satisfies CommandContribution`、
`expectTypeOf<...>().toMatchTypeOf<...>()` 把每处手写契约钉在真实类型上；平台改签名时 `typecheck` 变红。

**31. 流式 Remote 在客户端拿不到数据，或网关报 method not mounted**
原因：Host 方法加了 `@Remote({ mode: 'stream' })`，但客户端 descriptor 少了 `mode: 'stream'`，
调用就走了 `invoke()`（一元 RPC），返回一个普通对象而不是可迭代流。
做法：Host 返回 async iterable，客户端 descriptor 补 `mode: 'stream'`；`invokeSelected` 只认这一个字段
（`descriptor.mode !== undefined → invokeStream`）。取消照旧：Host 末位 `signal` + descriptor 的
`cancellation: { parameter: 'signal' }`，客户端把 `AbortSignal` 作为多出来的最后一个实参传入。

**32. 升到 React 19 后 `tsc` 报 `Cannot find namespace 'JSX'`**
原因：React 19 的 `@types/react` 删掉了全局 `JSX` 命名空间，`JSX.Element` 只存在于 `React.JSX`。
用全局写法（未 import `JSX`）的组件与返回类型会一起报错。
做法：从 `react` 导入 `type JSX`（`import { type JSX } from 'react'`）或写 `React.JSX.Element`；
同一次升级里 `useRef` 必须带初始值（`useRef<T>(undefined)`），`ReactDOM.render` / `findDOMNode` /
字符串 ref / 函数组件的 `defaultProps` 都已移除。React 仍从 loader 的 module table 取，不要打进 bundle。

**33. 刚发布的平台版本装不上，报 `ERR_PNPM_MINIMUM_RELEASE_AGE_VIOLATION`**
原因：pnpm 11 默认拒绝「发布未满一天」的版本（供应链策略）；平台刚出 rc，锁文件里的版本比策略窗口还新，
`pnpm install --frozen-lockfile` 直接失败，CI 也是同一条红线。
做法：如果命中，在仓库根新建 `pnpm-workspace.yaml`（包含 `packages: ['.']`）并用 `minimumReleaseAgeExclude`
精确列出这几个版本，只解除对**这些版本**的等待，不放宽其他包；等它们满一天后删掉对应行即可。

**34. 装完之后不知道这个插件是干什么的**
原因：模板把「能跑」当成「有用」—— 首屏全是 Node 版本、PID、运行时长这类诊断数据，它们只证明通路，
没有回答「我为什么要装它、下一步做什么」。
做法：标题下一句先写清这个插件是什么；把演示拆成一步一步，每步只做一件事，诊断数据降级成某一步的
证据；最后一步给出**可以直接复制**的下一条命令，并且这条命令在生成的包里也要成立 —— 生成包不带模板自己的
生成脚本，点名它就成了一条悬空指令。`test/dom` 守住步骤与命令存在。

**35. 插件只能靠 `/命令` 找到,右侧栏引导页里没有它**
原因：注册右侧栏 tab 时没给 `guide` 条目。引导页是插件唯一被"列出来"的地方，缺了这一条，用户只能
恰好知道命令名才找得到面板。
做法：`sidebarRightTabs.register` 里带上 `guide: [{ id, order, title, description, icon }]`；
`title` / `description` 走自己的语言命名空间（八种语言同 key 集），`icon` 换成自己的图形 —— 模板里的
星标只是占位，不改就会和别人的插件长得一样。模板与生成包各有一条守卫测试盯着这个入口，丢一处就红。

**36. 在应用里点「生成」什么都没发生,或者只生成了半套**
原因：把生成器当 API 直接调用，却没校验参数、没检查目标目录是否为空，或者把用户输入拼进 shell 命令 ——
参数里的空格、引号和分号会被 shell 拆开，目录非空时又写到一半才失败；如果只回传退出码或 stdout 的片段，
面板就拿不到原因，看起来就是「点了没反应」。
做法：用 `execFile` 加参数数组传 `--name` / `--title` / `--host-only`，不经过 shell；先校验包名与目标目录
（必须为空或不存在，且真实路径不能在 `~/.dsh`、活动 profile 或模板包内部），再校验显示标题（去首尾空白后
最多 120 字符，不能含换行或控制字符），不满足就直接拒绝并把原因回给面板；stdout 与 stderr 合并回传，只截取
末尾做展示；给子进程设超时（如 120 秒），超时也按失败处理。面板拿到 `{ ok, directory, output }` 后，成功
显示生成目录与输出末尾，失败显示原因，而不是静默什么都不发生。

**37. 插件管理里标题和图标都在,详情页却只剩一个 Retry 按钮**
原因：`locale/*.json` 声明了 `meta.detail`,但指向的文档不存在、路径带 `..` 或反斜杠、超过 1 MiB,
或者文档里不是「一行配图」—— 插件管理在详情页**不会**回退到 README,而是把失败画成卡片。图标同理:
文件名对、但字节不是可解码的 SVG/PNG/JPEG/WebP(或超过 256 KiB)时,插件行静默回退默认画稿。
做法：`meta.detail` 用相对包根、`/` 分隔、以 `.md`/`.markdown` 结尾的路径,文档与配图都放进 `files`
(通常就是 `docs`);文档只留一行 `![有意义的替代文本](preview.svg)`,配图自包含、无文字、明暗可读、
≤5 MiB;图标按家族规范画(36×36、墨色 `#7C8698` + 一处品牌蓝 `#247BBF`、不自绘底图)。
`test/metadata.test.ts` 从仓库侧守,面板第 03 步的 `display.icon` / `display.detail` 两项从已装副本侧守。

**38. 插件第二次装载后,标签页或整块面板静默消失;控制台只有一条微任务错误,或者什么都没有**
原因：平台槽位账本「同一 cell + 同一 priority」注册必 throw(`single` 是槽本身,`keyed` 是同一个 key,
`list` 是同一个 id);而 `slots.inject` 在槽尚未声明时的延迟路径会把回调错误从 `queueMicrotask` 裸抛,
任何插件的 `try`/`catch` 都接不住 —— required client entry 失败,web boot 直接崩。市场双装、重载 bundle
时第二次 `apply()` 必踩这条,异常还会中止它之后的所有注册,于是「一部分 UI 不见了,但没人报错」。
做法：统一走 `src/client/register-slot.ts` 的 `registerSlot(ctx, slots, options, component)`:
显式写 `priority`(替换平台已有 cell 用 `-1`,自己新 key/id 用 `0`)并注明依据;先用 `entries()` 预检 ——
本包名残留 = 重复 apply(`console.warn` 后跳过),他人占位 = `console.error` 后跳过;注册放在 `ctx.effect`
里、用 `slots.inject` 等声明,注册调用在回调内部 `catch`,绝不让错误外抛;标签页类型这类服务注册同样先查
`entries()` 再注册、单独 `catch`;`package.json` 的 `dsh.client.inject` 必须列出所注册槽的 owner 包
(本模板的 `sidebar.right.pane.tab` / `.title` 属于 `@deepseek-ai/dsh-client-ui-sidebar-right`)。
`test/client-slots.test.ts` 用忠实复刻账本语义的测试替身守住顺序置换、重复 apply + dispose、
单点失败隔离,以及 owner 包覆盖。

**39. 同级插件热更新后样式不生效,必须整页刷新;构建产物里的 CSS 模块只在「页面还没有这个 style 标签」时注入**
原因：注入片段写成「`document.querySelector('style[data-plugin-css=...]') === null` 才创建标签并写入
`textContent`」。热更新会重新执行新 bundle，但旧 bundle 注入的 `<style>` 还在页面里，`querySelector` 不为
`null`，新 CSS 被整段跳过，直到整页刷新才生效。
做法：按 `data-plugin-css` 查已有标签；存在就复用，仅在 `tag.textContent !== css` 时改写 `textContent`；
不存在才 `createElement('style')`、写 `dataset.plugin` / `dataset.pluginCss` 并 `appendChild`。类名 pattern
保持 `[hash]_[local]`。`test/dom/css-injection.test.tsx` 用带旧标签的文档执行 `dsh-css-modules-inline` 的
`load()` 产物，`smoke-client` 对构建后的 `lib/client.js` 做同样的热重跑，`check:build` 静态拒绝把
`textContent` 写入包在旧的 `querySelector(...) === null` 守卫里。

**40. 打包的 Desktop 应用里点「安装到 DSH」，报 `pnpm: command not found`（或 `spawn pnpm ENOENT`）**
原因：`deps` / `build` 阶段直接 spawn `pnpm`，但打包的 Desktop 应用不保证用户 `PATH` 上有全局 pnpm；
launcher 其实自带 pnpm runtime（`profileContext.packageManager`），只是没被用上。`dsh web` 这类 CLI
启动的 profile 才是依赖 `PATH` 上的 pnpm 的情况。
做法：从 profile 的 `profileContext.packageManager` 取 launcher 的 pnpm 调用（`{ command, args, env }`），
把 `args` 拼在 `install --ignore-workspace` / `build` 参数前面，用 `execFile` 以参数数组执行、不过 shell；
`env` 只覆盖 `ELECTRON_RUN_AS_NODE`、自带 `PATH` 等必要项，其余继承 Host 环境；profile 没提供时再回退到
`pnpm`。`deps` 必须带 `--ignore-workspace`：生成目录是独立包，落在某个 pnpm workspace 里时不能去动外层的
依赖树（生成器 `--verify` 也是这么装的）。命令设超时（deps 240s / build 180s），取消时靠 `AbortSignal`
杀掉子进程。`test/host-install.test.ts` 用假可执行文件覆盖 launcher 透传、默认 `pnpm` 参数与
`--ignore-workspace`、输出末尾与中止杀进程。

**41. 目录明明在 `~/.dsh` 之外，生成或安装却被拒；或一个符号链接把目标指进了模板包/profile 却放行**
原因：边界只覆盖了 `~/.dsh` 与 `DSH_HOME`：活动 profile 不一定在 `~/.dsh` 下 —— 自定义 launcher 会用
`profileContext` 把 profile（`dir`）和 DSH home（`home`）指到别处，而旧实现只看 `$DSH_HOME` /
`$DSH_PROFILE_DIR` 环境变量，这一根完全没被检查；`~/.dsh` 自己若是指向别处的符号链接，按字面比较就绕过
了；`DSH_HOME` 里的 `~` 也没展开。目标路径虽然会 canonical 化，但受保护根不完整、也没全部 canonical 化，
一个符号链接就能让「干净」的字面路径落进受保护目录。
做法：先展开 `~`，再 `canonicalPath`（对不存在的尾部逐级向上找最近存在的祖先做 `realpath`，再拼回后缀），
然后用同一个 `protectedRoot(packageRoot, target, profile)` 判定四类受保护根：模板包自身、`~/.dsh`、活动
DSH home、活动 profile —— 每个根都先 canonical 化。活动 profile（`dir`）与 DSH home（`home`）**以 launcher
的 `profileContext` 为准**；`$DSH_HOME` / `$DSH_PROFILE_DIR` 只在拿不到 `profileContext`（裸上下文/CLI）
时作回退。生成（`scaffold`）与安装（`install`）共用这套判定；安装必须先判边界、再看目录/清单/包名，这样
`~/.dsh` 下不存在的路径报的是 `directory-not-allowed` 而不是 `not-generated`。
`test/host-install.test.ts` 覆盖 `DSH_PROFILE_DIR`、未规范化的 `DSH_HOME`、`profileContext` 提供的根
优先于环境变量、以及指向受保护根的符号链接。

**42. 调 `installBundle` 被拒（相对路径 / `~`）、提示 `already-installed`，或把 `overridden` 当成「重启后生效」**
原因：插件管理器要的是**绝对本地目录**，不是包名或相对路径；已经在 profile 里装过同名 bundle 时它返回
`already-installed`；profile 是启动型（无 HMR）或改的是 Host 模块时，它只把变更保存下来，返回
`restart-required`，不会立刻生效。`overridden` 不是「已保存待重启」——它表示这次变更没有按预期应用；把它
当成功会让用户以为重启后就会生效。
做法：传给 `installBundle` 的 spec 用 `canonicalPath` 之后的绝对目录，选项 `{ enabled: true }`；读取返回的
`application`：`failed` 时把 `error.code` / `diagnostic`（以及 `incompatible` / `platforms` /
`pendingBuilds`）映射成 `register-failed` 或 `already-installed`；**只有 `restart-required`** 按「成功但需
重启」处理 —— `done` 带 `restartRequired: true`，跳过可观察校验，并提示重启；`overridden` 或任何未知值一律
报 `register-failed`（把 `application` 值写进原因），绝不报成重启成功。`test/host-install.test.ts` 覆盖
`already-installed` 的返回与 reject 两种形态、`restart-required`，以及 `overridden`/未知值失败的负例。

**43. 安装流报「成功」但插件其实没生效；失败/取消原因丢失或状态说错；或不是生成包的目录白跑完 deps/build 才被拒**
原因：只信 `installBundle` 的返回，没有从插件管理器读回真实状态；失败原因只放在 `done.message` 或只放在
`output`，面板只显示一句通用错误；只检查 `package.json` 有包名，不检查 `dsh.bundle.patch`，非法/缺失/逃出
目录的 patch 要等 `register` 才被拒；把失败当异常抛出、流没有终态，面板卡在「进行中」；插件管理器一旦开始
注册就可能已经应用变更，晚到的取消若直接报 `cancelled` 就是谎报。
做法：任何命令开始前先校验目标：清单声明了 `dsh.bundle.patch`，且该路径（canonical 化后）是生成目录内的
普通文件 —— 缺失、不是文件、`..`/绝对路径/符号链接逃出目录都直接 `not-generated`，不跑 deps/build。
`application === 'applied'` 后再用 `listBundles({ names: [name] })` 校验：bundle 必须在列表里、
`enabled === true` 且没有 `error`，否则 `verify-failed`。`register`/`verify` 失败时，原因同时写进该阶段
`output`（管理器错误码、诊断、不兼容包/支持平台、待批准的构建脚本；verify 写原因文本）与 `done.message`
（单行摘要，`code` 排在最前，长日志只留尾部）；面板把本地化的 `code` 当主文案，Host 的 `done.message`
作为副行保留，并显示 `output` 尾部。任何拒绝、失败、取消、意外异常都以**恰好一个** `done` 事件收尾，并带
稳定 `code`（`directory-not-allowed`、`not-generated`、`name-invalid`、`plugin-manager-unavailable`、
`deps-failed`、`build-failed`、`register-failed`、`already-installed`、`verify-failed`、`cancelled`、
`install-failed`）；`cancelled` 按「已停止」而非报错呈现；流没等到 `done` 就结束由面板兜底成
`bad-response`。取消：注册开始前（含命令执行中、阶段之间）中止会杀掉子进程并报 `cancelled`；`register`
一旦开始就等管理器返回真实结果（`applied` → 继续 verify、`restart-required` → 成功带重启、`failed` →
`register-failed`、`cancelled` → `cancelled`），`applied` 之后校验跑完、不回滚。

**44. 干净模板里把平台包放进 `dependencies` 或打进产物，运行时行为失灵；或 `inject` 写错后插件静默不激活**
原因：`@deepseek-ai/cordis`、`@deepseek-ai/dsh-commands`、`@deepseek-ai/dsh-tools`、`@deepseek-ai/dsh-typert-protocol`、
`@deepseek-ai/dsh-client-ui-sidebar-right` 由正在运行的 DSH 从自己的安装树解析；干净模板把它们放在
`devDependencies` 只是为了拿类型，构建时用 `neverBundle` 保持外置。放进 `dependencies` 会多装/多打一份
注册表与协议对象，或让 loader 解析到重复实例；`panel` 的浏览器半区还依赖 loader 模块表提供 React
（`react`/`react-dom`/`react/jsx-runtime`/`react-dom/client` 外置，React 放 peer），它唯一的运行时依赖是
`Config` schema 用的 `@deepseek-ai/schemastery`。`inject` 服务名写错（`commands` / `tools` / `slots`+`locale`）
时 Cordis 让插件一直 pending，控制台不报错、命令/工具/面板就是不出现。
做法：平台包只进 `devDependencies`（`@deepseek-ai/cordis` 同时在 `peerDependencies` 声明），tsdown 的
`neverBundle` 列出全部 Host 平台包，client bundle 只允许 loader externals；`export const inject = ['commands']`
对应 `ctx.commands`、`['tools']` 对应 `ctx.tools`、`['slots', 'locale']` 对应面板的槽位与词典服务；注册放进
`ctx.effect(() => ctx.commands.register(...))` / `ctx.tools.register(...)`，卸载/重载时自动注销；
`test/identity.test.ts` 守住「平台包只在 devDependencies + 清单只承诺真实存在的导出」，`test/plugin.test.ts` /
`test/host.test.ts` 用记录型桩上下文验证注册、结果与清理；最后用 `pnpm preflight` 证明它能在真实 profile 里
安装并组合（`--dump-config` 出现该行）——加载与激活仍需启动 DSH 后确认；改了平台包版本后跑
`pnpm compat --dsh next --dry-run` 与 `typecheck`。
Guard: `scripts/templates/shared/test/identity.test.ts`, `scripts/templates/panel/test/identity.test.ts`,
`scripts/templates/{command,tool}/test/plugin.test.ts`, `scripts/templates/panel/test/host.test.ts`, `pnpm preflight`.

**45. 两个插件撞了同一个斜杠命令或 Agent 工具名；或派生名不合法（数字开头、含 `.`、占了 `run_code`）**
原因：命令名与工具名是全局注册表里的键；只取裸包名、忽略 scope 就会撞（`@a/echo` 与 `@b/echo`）；npm
允许 `.`/`~`/数字开头，而平台命令要求 `/^[a-z][a-z0-9_-]*$/`、工具要求 snake_case，且 PTC 的程序入口
`run_code` 是保留名。
做法：从包名派生时把 scope 折进去（`@a/echo` → `a-echo` / `a_echo`）；命令：`.`→`_`、`~`→`-`、其它
非法字符→`-`、数字开头补 `cmd-`、截到 48 字符；工具：非字母数字折成 `_`、数字开头补 `t_`、截到 60 字符、
`run_code` → `plugin_run_code`。派生名同时写进 `COMMAND_NAME`/`TOOL_NAME`、导出 `name`（= `cordis.patch.yml`
行 `id`）、`package.json` description、两份 locale 描述与两份 README；`test/identity.test.ts` 把包名、行
`id`、导出名、元数据与 README 标题钉在一起；模板仓的 `scaffold` 生成器测试里，派生名用例守住唯一性、合法字符集、
数字前缀与保留名。
Guard: 模板仓的 `scaffold` 生成器测试, `scripts/templates/*/test/identity.test.ts`.

**46. 干净模板生成完仍带着 starter 的 demo/Remote/安装流水线/文档；或 `--template` 与旧 `--host-only`、`--screenshots` 组合出半成品**
原因：从 starter 整棵复制再删文件很容易漏（README、CI、测试、模板源码、lockfile）；旧 `--host-only` 与新
`--template` 同时出现时规则不清；`--screenshots` 的图只属于 `full` 模板；未知模板若先建目录再报错，会留下
空目标。
做法：`command`/`tool` 不复制 starter，而是从 `scripts/templates/shared/` + `scripts/templates/<id>/` 叠加
`LICENSE`/`icon.svg`/`.gitignore`/`tsconfig.build.json` 组装；`panel` 在 `shared/` 上再叠 `panel-shared/`
（双 bundle 构建/测试件、双冒烟）与 `panel/` 两层，后层覆盖前层。干净模板都不复制 `pnpm-lock.yaml`（首次
`pnpm install` 自己解析），所以随包 CI/publish/compat 用 `--no-frozen-lockfile`（提交 lockfile 后可自行收紧），
`--template` 显式值优先于旧的 `--host-only`（后者只作 `host-only` 别名，Host 桥不再转发旧参数）；
`--screenshots` 与干净模板组合直接拒绝；未知模板在创建目标目录前拒绝（Host 桥返回稳定 `template-invalid`，
面板本地化）。模板仓的 `scaffold` 生成器测试用「干净包必须缺席/必须存在」清单（panel 另有一份不许出现
starter demo/install/Remote 示例的残留词表）守住，`test/host-scaffold.test.ts` 用假生成器验证参数解析与拒绝，
`test/dom/panel.test.tsx` 守住五卡片与 `template-invalid`；缺 `--template` 值的报错必须列全五个模板（`panel`
不能落在一个手写清单之外），clean 模板的 `identity written in N file(s)` 统计真正写入占位符的文件；三个干净
模板真跑 `--verify`（install/test/typecheck/build/smoke）与 `pnpm preflight`。
Guard: 模板仓的 `scaffold` 生成器测试, `test/host-scaffold.test.ts`, `test/dom/panel.test.tsx`.

**47. 干净的客户端模板构建通过，页面却白屏、样式或 live region 不对，或 Host `@Remote` 语法报错**
原因：客户端 bundle 的 id 与 npm 包名不一致时 loader 什么都不挂载；`dsh.client.inject` 漏了槽位 owner 包
（`@deepseek-ai/dsh-client-ui-sidebar-right`）或 `locale`/`renderer`，槽位永不解锁；CSS Modules 没有内联成
`<style data-plugin-css="<包名>/<文件>.css">` 并复用旧标签，热更新后样式仍是旧的；Host 的标准装饰器
（`@Remote`）没被降级——tsdown 与 vitest 都会在解析 `src/host/remote.ts` 时直接语法错误，而 `vitest.config.ts`
里根级 plugin 不会被 `test.projects` 继承，装饰器插件必须按工程各注册一次；把 React/cordis/平台包打进 bundle
会出现第二份运行时；把 live region 在空闲时用 `.status:empty { display:none }` 隐藏，会把它移出无障碍树，
读屏器可能读不到之后的内容。
做法：`tsdown.config.ts` 写死 `const ID = '<完整包名>'`，client 只允许 loader externals（`react`、
`react/jsx-runtime`、`react-dom`、`react-dom/client`、`@deepseek-ai/cordis`），Host 用 `neverBundle` 外置平台包；
`dsh.client.platform: 'web'` 与 `inject` 列全 owner 包；CSS Modules 走内联插件并复用/就地改写旧 `<style>` 标签；
tsdown 与 vitest 都用 `typescript.transpileModule` 降级装饰器；live region 始终渲染 `role="status"` 容器，
不用 `:empty` 隐藏；`test/identity.test.ts` 钉 bundle id 与 `tsdown` 的 `ID`，`test/style.test.ts` 钉只用
`--dsw-alias-*` token / 390px 换行 / 焦点环 / 状态区域保持渲染，`test/dom/panel.test.tsx` 在 jsdom 里渲染
真实面板，`smoke-client.mjs` 对构建后的 `lib/client.js` 做热更新重跑，`pnpm build && pnpm smoke && pnpm preflight`
逐层验证。
Guard: `scripts/templates/panel/test/identity.test.ts`, `test/style.test.ts`, `test/dom/panel.test.tsx`,
`scripts/templates/panel-shared/scripts/smoke-client.mjs`.

**48. 干净的侧栏面板模板：标签页不出现、点了没反应、词典漏 key，或错误直接把面板打崩/把原型成员当挂载面**
原因：keyed 槽位注册没走 `registerSlot()`（同一 cell + 同一 priority 会 throw，重复 apply 或延迟声明会把整次
`apply()` 拖下水）；Remote 命名空间是异步挂载的，面板没等 `ctx.inject(['remote', 'remote.<namespace>'])` 就调用
`remote.<namespace>`，或没先 `ctx.remote.$mount(GREET_CONTRIBUTION)`；读取挂载面时直接 `remote.<namespace>`
或真值判断，会从 `Object.prototype` 上取到继承成员（`constructor`、`toString` 等）并把它当已挂载的 face；
8 本词典 key 不一致，某种语言露出原始 key；`callGreet` 对 Host 业务错误码（`<namespace>/bad-request`）、
no-remote、bad-response 不做区分；面板渲染抛错或 `apply()` 抛错让整个 web boot 失败。
做法：`inject = ['slots', 'locale']`，两处 keyed 槽位（`sidebar.right.pane.tab` + `.title`，key = `TAB_ID`，
priority 0）都经 `registerSlot()`，`ctx.inject(['remote', 'remote.<namespace>'])` 等到命名空间后再渲染，先
`$mount` 手写 descriptor（`mode: 'strict'` + `create()`），再用 `Object.hasOwn(remote, '<namespace>')` 只认
own property（继承成员按未挂载处理，`callGreet` 返回 `no-remote`）；`apply()` try/catch + 面板错误边界；8 语言
词典同 key 集，`test/locales.test.ts` 断言面板用到的每个 key 都在；`callGreet` 把 no-remote / bad-response /
Host 业务码分开返回，面板用始终渲染的 `role="status"` 区域播报回复（`aria-live="polite"`、`aria-busy` 随加载
变化）、`role="alert"` 报错；`test/remote.test.ts` 覆盖 descriptor 形状、codec 与失败映射，
`test/dom/panel.test.tsx` 覆盖输入→提交→回复、加载态与阻止重复发送、错误与重试，`test/client.test.ts` 用
桩上下文驱动真实 `apply()`：重复 apply 不重复注册、tab 类型或槽位注册抛错被隔离、继承的原型成员不被当作
Remote 面、teardown 释放全部注册。
Guard: `scripts/templates/panel/test/remote.test.ts`, `test/client.test.ts`, `test/locales.test.ts`,
`test/dom/panel.test.tsx`, `scripts/templates/panel-shared/scripts/smoke-client.mjs`.

**49. 侧栏面板模板的身份/标题对不上：tab kind 顶替内置页面、命名空间撞上原型保留名、标题把词典/JSDoc 写坏**
原因：`panel` 有三套派生身份——bundle id 必须等于完整包名（客户端模块表键）；标签页 kind 是全局注册表键，
裸 slug 遇到 `guide`/`file` 等内置 kind 会顶替平台页面；组合行 `id` 与导出 `name` 必须跟 kind 一致；Typert
命名空间是 `remote.<namespace>` 的属性名，`constructor`/`toString`/`__proto__` 或 `prototype` 会解析到
`Object.prototype` 上的成员；只取裸包名还会跨 scope 撞名，数字开头在命令/标识符里非法；标题进 `locales.ts`
的单引号字符串与 JSDoc 时，引号、反斜杠、`*/` 不转义会写坏 TS，而用替换字符串写标题时 `$&`/`$1` 会被当成
替换模式插回匹配文本。
做法：`panel` 的 kind / 行 `id` / 导出 `name` 用 `panelKind()` = **`plugin-` + `commandName()`**（`.`→`_`、
`~`→`-`、数字开头补 `cmd-`、截 48）；命名空间用 `identifierName()`：camelCase，若是 `Object.prototype` 成员或
`prototype`（或数字开头）则加 `p` 前缀；bundle id 保留完整包名。示例：`@acme/notes` → `plugin-acme-notes` /
`acmeNotes`；`@a/todo.panel` → `plugin-a-todo_panel` / `aTodoPanel`；`2fa-notes` → `plugin-cmd-2fa-notes` /
`p2faNotes`；`guide` → `plugin-guide` / `guide`；`constructor` → `plugin-constructor` / `pconstructor`。
`{{SLUG}}` 进 `TAB_KIND`、`cordis.patch.yml` 行 `id`、导出 `name`、`smoke-client` 断言与两份 README；
`{{NAMESPACE}}` 进 `REMOTE_NAMESPACE`、服务/descriptor、`remote.<namespace>` 注入、`Object.hasOwn` 守卫与
`<namespace>/bad-request`；`{{TITLE_LITERAL}}` 在 TS 里产出转义后的单引号字面量、在 JSON 里产出 JSON 字符串，
`{{TITLE}}` 落在 `.ts`/`.tsx` 时把 `*/` 转义成 `*\/`，标题写入（含 full/host-only 的 `rewriteDisplayIdentity`）
一律用回调替换；`test/identity.test.ts` 钉包名、bundle id、kind 前缀、行 `id`、命名空间非原型成员、tab id、
locale 与 README，模板仓的 `scaffold` 生成器测试覆盖 `@acme/notes`、`@a/todo.panel`、`2fa-notes`、`guide`、
`constructor` 的派生与含引号/`*/`/`$&`/`$1` 的标题。
Guard: `scripts/templates/panel/test/identity.test.ts`, 模板仓的 `scaffold` 生成器测试.
