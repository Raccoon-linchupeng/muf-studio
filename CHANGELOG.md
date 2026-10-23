# Changelog

> 格式参考 [Keep a Changelog](https://keepachangelog.com/zh-CN/1.1.0/)；版本号遵循 SemVer。
> 测试数字只从 CI / 本地闸门输出粘贴，不手写。

## [Unreleased]

### 新增
- **卡面美术补齐**：常规卡 **103/103**、军备 **12/12** 全部接线（此前 23/127）。
  - 赤壁 27 · 沙河 26 · 苍穹 25 · 镜庭 25 · 军备 12，全部 512×682 q88，水印已裁净。
  - demo 单文件 1.1MB → **4.5MB**，内联图 128 处，**残留外链 0**。
- **镜庭视觉主题 v2** `05-阵营与决策/MUF-镜庭视觉主题-v2.md`（v1 已作废并挂横幅）：
  千重世家 / 贵族镜宫 / 未来复古主义（与永阙互为反义）/ 高奇幻电影级画质。
- **美术闸门工具** `mockups/gate_check.py`：按标准 §一 的**规定尺寸**（G1 134×179 / G2 48×64 / G3 300×300 主体区）测三闸门。
- **军备 12 件立绘**：`ARM_ART` 12 条全满，不再有阵营字纹占位。

### 变更
- **美术验收标准 v1** 补两条硬教训：① **「定影靶值」不可跨阵营复用**（苍穹曾因套用沙河的「中位 61」被压暗 30–60 级）② **闸门须在交付尺寸上测**（笔触比对分辨率敏感）。
- **闸门阈值分档**：镜庭 G3 放宽到 ≤0.65（理由＝细节密度，不是画种）。

### 修复
- 人机抢跑：延迟下沉进 `advance()`，玩家动作先 0 帧渲染、AI 再思考。
- 卡面四类统一：特性图标移入立绘区底部居中；三段条（攻/类型/血）；统帅卡面只显本名。
- 江夏守军对军备单位不生效（`facOf` 认 ARM 前缀）。

### 已知问题
- 统帅 Lv1 十二张图**已存在但未接线**（`ART{}` 无条目）；Lv2 缺 4、Lv3 缺 8。
- 军备 `GD-2`（背景出现方尖碑，违苍穹禁例）、`MZ-2`（画面语义错，与 MZ-3 撞构图）为占位。
- `GATE` 映射缺镜庭（`gate-mz.jpg` 有图未接）。
- 详见 `KNOWN_ISSUES.md`。

### 测试
`card_test` 163/163 · `ui_test` 全绿（含详情冒烟 103 张）· `arm_test` · `probe_dex` / `cb17` / `armdelay` / `bench` / `cmd_ui` / `deckcfg` / `vspick` 九项全 PASS · `sync --check` 4/4。

### 新增（发布线，2026-10-20）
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
