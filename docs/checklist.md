# DSH 插件踩坑清单 / Plugin pitfalls checklist

> 每一条都来自真实发布过的插件（`dsh-workspace-explorer` v0.2–v0.18）。按「症状 → 原因 → 做法」写，
> 便于新插件直接对照。Scaffold 已经把能自动化的部分编码进构建与测试，其余靠这份清单人工核对。
>
> 英文摘要见 [`checklist.en.md`](checklist.en.md)：只收「会静默失败」的那些条（不报错、不生效、形状不对）。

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
做法：在仓库根的 `pnpm-workspace.yaml` 里用 `minimumReleaseAgeExclude` 精确列出这几个版本（本模板已列好
0.3.0-rc.2 那六个），只是解除对**这些版本**的等待，不放宽其他包；等它们满一天后删掉对应行即可。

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
