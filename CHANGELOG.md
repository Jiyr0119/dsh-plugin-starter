# Changelog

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
