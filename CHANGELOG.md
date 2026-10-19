# Changelog

> 格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；版本号遵循 SemVer。
> 测试数字只从 CI / 本地闸门输出粘贴，不手写。

## [Unreleased]

### 新增
- **构建戳**：`VERSION` + git 短哈希 + 日期，注入发布构建；游戏内 `☰` 菜单底部显示。
- **发布构建脚本** `tools/release/build.py`：生成 `dist/index.html`（含版本戳）+ `robots.txt` + `_headers` + `SHA256SUMS.txt`。
- **发布冒烟** `tools/release/smoke.js`：体积 / 外链 / 版本戳 / 内联图 / 首页容器 / noindex。
- **CI**（`.github/workflows/ci.yml`）：从项目根跑全量闸门；tag 构建产物由 `release.yml` 上传。
- **用户操作手册** `07-史料与索引/MUF-上线操作手册-你需要做的-v1.md`。

### 修复
- **测试工程可移植化**：新增 `jsdom_loader.js`，10 个 probe + `ui_test`/`ui_stress` 统一载入；去掉 4 类绝对路径。
- `card_test` / `probe_combat3` 的 cwd 依赖；`audit_proto` 的「内联 SYNC = 3 段」过期断言（已 4 段）。
- `probe_slice3` 的 MC-01 用例：织镜改为「入法术栈」后，断言前未结算栈（补 `flushD`）。

### 测试
- `card_test` 163/163 · `sim_scenarios` 3/3 · `arm_test` · `ui_test` · `ui_stress 20/20` · `audit_proto` 0 · `headless 200` 0 崩溃 · 11 探针全过 · `sync --check` 4/4。

## [0.1.0-alpha.1] - 待定（T1 一测）

### 新增
- 4 阵营 103 常规 + 12 统帅（Lv1–Lv3）+ 12 军备
- 8 套预组 · 卡组配置 P1/P2（四步编辑器 / 导入导出）
- 教学 v4 · 内容总览 · VS 舞台 · AI 三档
- 美术接线 23/127（其余字纹兜底）

### 已知问题
- 见 `KNOWN_ISSUES.md`
