# MUF 双端协作同步（Loomy ↔ WorkBuddy）

> 用途：这是 Loomy 与 WorkBuddy 之间**唯一可读写的共享状态面**。
> 约定：双方都不修改对方的记忆目录；要同步的事实、读数、任务状态，只写进本文件。
> 原则：数字必须来自闸门/构建的原始输出，不凭记忆手写；未跑就写“未跑”。

- 最近更新：2026-11-22（T1 回归补齐后）
- 维护人：Loomy（本轮）；WorkBuddy 可追加，但请保留“原始读数”出处
- 权威源（冲突时以它们为准）：
  - 规则口径：`README.md` §二
  - 项目状态：`07-史料与索引/MUF-项目状态卡-v1.md`
  - 征途实机：`过程记录/MUF-征途模式-实机排查与修复报告-20261122.md`
  - 变更记录：`CHANGELOG.md`

---

## 1. 当前快照

| 项 | 值 |
|---|---|
| 版本 | **`0.6.2`**（2026-11-23 把 35 个积压批次追溯切成 8 个节点：`0.2.0`→`0.6.2`。口径：**中版本=重大更新 / 小版本=一个中小批次的测试与修复**；此前自 10-20 起一直是 `0.1.0-alpha.1`） |
| 最后提交 | 以 `git log -1` 为准（本轮三提交：引擎 C1+征途+战报 / 闸门与量具 / 文档与版本治理）。**本文件不写死哈希**——写死会立刻过期 |
| 发布产物 | `dist/index.html` 0.94 MB（`dist/` 已 gitignore，不入库）。**SHA 以 `python tools/release/release_check.py` 现场输出为准**；当前构建应满足 `dirty:false` 且戳里的 build == `git rev-parse --short HEAD` |
| 线上 | ✅ **已验收**：`muf-demo.pages.dev` = v0.6.2 · `build 3b1c3be` · `dirty:false`，与本地 dist 逐位一致（`verify_online.js` 绿）；`tag v0.6.2` 已打 |
| 构建戳 | `v0.6.2` · `dirty:false`（`release_check.py --strict` 必须 0 警告才算"可发布构建"） |
| 工作区 | 干净（本轮 3 个 commit，未推 GitHub） |
| 记录状态 | `CHANGELOG.md` 已对齐（11-23 C1 区块，含 U28 修复与当前读数）；11-22 旧读数保留为历史并有"以本条为准"的说明；体验台账已补 T1–T5b 条目 |

---

## 2. T1 回归读数（2026-11-22 本轮实测）

环境：Node `v24.14.0`；jsdom `30.1.3`（npm ci，36 包）；playwright-core 取自 Loomy 运行时；本机 Edge。

| 闸门 | 读数 | 状态 |
|---|---|---|
| `card_test.js` | 165/165，0 卡名漂移 | ✅ |
| `arm_test.js` | 全部通过 | ✅ |
| `journey_test.js 40` | 40/40，0 平局 / 0 崩溃 | ✅ |
| `journey_supply_test.js` | 全部断言通过 | ✅ |
| `journey_run_test.js 32` | 1024 run：通关 277 / 阵亡 747 / 崩溃 0；3.0 关 / 8.7 回合；补给 2029 次 | ✅ |
| `headless_test.js 50` | 7 / 43 / 0 / 0；中位 11，最小 7，最大 24 | ✅ |
| `headless_test.js 200` | 33 / 167 / 0 / 0；中位 11，最小 6，最大 26 | ✅ |
| `ui_test.js` | 全绿（静态 4 + DOM A–J + 详情 103 张） | ✅ |
| `ui_stress.js 30` | 30 局 / 1883 步全部通过 | ✅ |
| `probe_journey.js` | 62/62 | ✅ |
| `probe_tutorial.js` | 通过 | ✅ |
| 其余 jsdom / 纯 Node probe | **29/29 通过**（T4 后） | ✅ |
| `probe_bench.js` / `probe_cmd_ui.js` | T3 后均 exit 0（14 项 / 9 项） | ✅ |
| `probe_choice.js` | T4 后 exit 0（11 项） | ✅ |
| `probe_lvfoil.js`（Edge） | 全通过 | ✅ |
| `probe_perf.js`（Edge） | exit 0；load 367ms、render 0.61ms、2 帧 >33ms、最长帧 1145.9ms | ✅（读数，不是判定） |
| `release/smoke.js` | 0.94 MB，v0.1.0-alpha.1 | ✅ |
| `sync_demo.py --check` | 14/14 段一致 | ✅ |

> 结论：引擎/数据层闸门为绿；**T1–T5b 后 F1–F4 全部关闭**，jsdom 组 29/29、`probe_ux` 61/61。

---

## 3. T1 发现的失败（4 项）

| ID | 闸门 | 现象 | 当前判断 | 处理状态 |
|---|---|---|---|---|
| F1 | `probe_bench.js` | `victim` undefined，崩在 `:47` | 探针连续 `humanPlayAI` 未还权：第 1 次后 `active=1`，后 6 次被拒，`bench=1` | ✅ 已修（T3） |
| F2 | `probe_cmd_ui.js` | 6 条硬失败：1 条进度条 / 0 张升级牌 / 无横幅 | 同一根因：第二次统帅没上场；后续断言连锁失败 | ✅ 已修（T3） |
| F3 | `probe_choice.js` | “选 +2/+0 已生效（2→2）” | 选项走 `human(fn, 420)`，探针只等 400ms；法术仍在栈上 | ✅ 已修（T4） |
| F4 | `probe_ux.js U28` | `withTgt[0]` undefined；`.stackicon[data-tgt]` 为 0 | **时序 flaky**：部署动画的渲染锁未释放时 `render()` 被抑制，栈面板不渲染；非 UI 规则回归 | ✅ 已修（T5 定位 + T5b 修复） |

原始输出：`.workbuddy/tmp/t1/`（gitignored，含 `probe_*.raw.txt`）。

### T3 修复结果（2026-11-22）

- `probe_bench.js`：新增 `playAs(g,p,fn)`，每次出牌前设 `active=p.idx`、出牌后还原；`fillBench` 每张都校验 `benchCount` 递增。
- `probe_cmd_ui.js`：两次统帅出牌都走 `playAs`，并校验返回 true。
- 结果：`probe_bench` exit 0（14 项）；`probe_cmd_ui` exit 0（9 项）。
- 反证：T1 原始输出就是修复前状态——`probe_bench` 崩在 `:47`，`probe_cmd_ui` 6 条硬失败；修复后同两条命令均 exit 0。
- 仅改测试前置，未动引擎/数据/数值。

### T4 修复结果（2026-11-22）

- `probe_choice.js`：点「+2/+0」后不再裸等 400ms；按拍 7 语义双方连续过牌，确定性地把栈结算完（同 `card_test` 的 flush）。
- CC-03 段改为**重开一局隔离**，避免 MZ-14 结算推进回合后，CC-03 的回合开始二选一被误判成“弹窗没关”。
- 原断言“弹窗必须关闭”改为“**这一次的 csPick 被消费**”（按对象身份 `!== pc0`）；若弹窗还开，必须是新的 csPick。
- 结果：`probe_choice` exit 0（11 项）；jsdom 组 **29/29 probe 全绿**。
- 反证：T1 的 F3 原始输出（`2→2`）；若点击不消费旧 pc，`!== pc0` 与“手牌 +1”都会红。

### T5 定位结果（2026-11-22）

- **F4 / U28 根因：时序 flaky，不是 UI 回归。**
- 机制：部署动画会触发 `renderLock()`（`_fxHold > 0`）；`render()` 在 `renderHold()` 为真时只置 `_renderPending` 并提前返回，不执行 `renderStack()`。此时 `.stackicon` 不渲染，`withTgt` 为空，`withTgt[0]` 抛错。看门狗 `FX_HOLD_MAX = 4000ms`。
- U28 在部署后只等 **500ms** 就设栈并 `render()`，锁释放时序不稳定 → 有时仍挂锁（T1 全量跑红），有时已释放（本次全量跑绿）。
- 证据：
  - 单独 `node probe_ux.js --only U28` → 通过（干净页面，锁已释放）。
  - 同一代码全量 `node probe_ux.js` → T1 时 U28 红，本次 U28 绿。**代码未变，结果翻转 ⇒ 时序 flaky**。
  - 直接构造栈 + `render()`（无部署动画）→ `icons=2、withTgt=1、data-tgt=单位 uid`，证明 `renderStack` 逻辑正确。
- 结论：**无需改 UI；T5b 应修 U28 的等待/解锁方式**（等锁释放或显式解锁后再渲染），而非改规则或改断言。
- T5 只做定位，未改探针断言、未改 UI。

### T5b 修复结果（2026-11-23）

- `probe_ux.js` U28：裸等 500ms 改为 `waitForFunction(() => !renderHold())`（上限 8s）再补一次 `render()`；断言未动。
- 结果：`probe_ux --only U28` **1/1**；全量 `probe_ux` **61/61**（362.3s）。
- 与 T5 的 flaky 结论一致：修的是等待方式，不是规则或 UI。

---

## 4. 任务队列（一次只做一个）

| 任务 | 内容 | 状态 |
|---|---|---|
| T1 | 全量回归补齐（纯 Node + jsdom + Edge） | ✅ 完成 |
| T2 | 建立本同步文档 | ✅ 完成 |
| T3 | 修 F1 + F2（同一根因：探针还权） | ✅ 完成 |
| T4 | 修 F3（改为确定性地把栈结算完，不靠裸 sleep） | ✅ 完成 |
| T5 | 定位 F4（U28）：先出根因，不改断言 | ✅ 完成 |
| T5b | 修 U28：等渲染锁释放后再 render | ✅ 完成 |
| T6 | 复跑受影响闸门 + 对齐 CHANGELOG / 体验台账 / 本文件 | ✅ 完成 |

---

## 5. 不做 / 边界

- 数值冻结：不调平衡、不跑胜率定价。
- 不改 `.workbuddy/memory/`；WorkBuddy 自己同步它的记忆。
- 不以 `dist/` 当源码；发布物只从 `demo/index.html` 三步重建。
- 不手写测试数字；本文件里的数字必须能指向闸门输出。
- 本文件只做“状态同步”，不替代 `README` / 项目状态卡 / 实机报告。

---

## 7. WorkBuddy 追加：C1 战斗结算按轨（2026-11-23 02:00–03:00）

> 本节由 WorkBuddy 追加。**不覆盖** Loomy 的 §1–§5 原文；凡与本节冲突的字段，以本节为准（并已同步进 `CHANGELOG.md` 与 `.workbuddy/memory/`）。

### 7.1 用户裁决 + 改动
1. 城池伤害**按轨即时结算**，胜负仍在整场战斗结束后判；
2. 城破在早轨，**后续轨道继续结算**（不再影响胜负）——两边城可能同一回合都破，按先后判输赢；
3. **「完美格挡」保持结果导向**（城池 0 伤就算），不因攻击者提前阵亡改写。

`core/engine.js`：删掉 `resolveCombat` 的全局 `blocked={}` 快照与"全部轨道跑完再统一算城伤"的收尾 ⇒ 每轨结算完立刻 `damageCity()`；逐轨重新解析格挡者（前轨亡语打死本轨格挡者 → 本轨按未格挡）；无双溢出改用**本轨起手血量**；新增 `g.cityBreakFirst` 并由 `checkWin()` 优先按先破判负。

### 7.2 新增闸门
`probe_c1.js`（5 组）：A 早轨未格挡伤害不被后轨亡语倒推 · B 前轨亡语打死本轨格挡者 → 吃满 · C 溢出按本轨起手血量 · D 多轨城伤日志顺序 · E 同回合双破按先破判负（两个方向）。反证 3 方向（`NOSELF_CITY` / `OLD_HP` / `NO_FIRST_BREAK`）均 exit=1。CI 的 `for f in probe_*.js` 自动纳入。

### 7.3 读数（2026-11-23 当次原始输出）
| 闸门 | 读数 |
|---|---|
| `probe_c1.js` | 5/5 ✅ |
| `card_test.js` | 165/165、0 卡名漂移 ✅ |
| `ui_test.js` | 全绿（真玩家路径 52 步 / 格挡机会 6）✅ |
| `arm_test.js` | 全绿 ✅ |
| `sim_scenarios.js` | 3/3 ✅ |
| `probe_combat3.js` | 全绿 ✅ |
| `headless_test.js 50` | 7 / 43 / 0 / 0；中位 11 ✅（与 C1 前完全一致） |
| `journey_test.js 40` | 40/40 ✅ |
| `journey_supply_test.js` | 全绿 ✅ |
| `journey_run_test.js 32` | 1024 run：**通关 276 / 阵亡 748 / 0**；3.0 关 / 8.7 回合；补给 2020 次 ✅ |
| `probe_journey.js` | 62/62 ✅ |
| `ui_stress.js 30` | 30 局 / 1883 步 ✅ |
| `probe_ux.js` | 61/61 ✅（357.7s；U36/U60/U28 见 7.4） |
| `sync_demo.py --check` | 14/14 ✅ |
| `release/smoke.js` | 0.94 MB ✅ |

**与 §2 的差异全部可归因**：`journey_run` 277/747/2029 → **276/748/2020**（通关 −1、补给 −9），是 C1 改变战斗结算的直接结果，属预期；其余读数逐项一致。

### 7.4 三条闸门的"量具"修正（不是 UI 退化，§2 里相关读数请按此重读）
- **U60（推镜）**：原判法「打一记 city → 睡 N 毫秒 → 快照一次」**不可能稳**——推镜 820ms 自清、震屏轻击约 190ms 自清，要一个采样点同时落进「过渡完成 300ms」和「震屏 190ms 前」，交集为空。改为**同步读判接线** + **挂 class 读 CSS 契约判幅度**（scale∈(1.0,1.061]、|位移| 14.7px≤24）。四条判据各配专属反证（拆 `focusCity` / 幅度改 1.35 / 拆 `shakeScreen` / 删降级 CSS，只红对应项）。
- **U36（飘字）**：原采样是外层每 60ms 一次 `evaluate`，页内一忙往返就慢 ⇒ 1 秒飘字只采到 3 个点（判据要 ≥5）。改为页内 rAF 按毫秒记账（250–295 帧），门槛由 `@floatUpDrift` 关键帧推（实测 380–430ms，取 300ms）。反证：飘字改 absolute 挂 `.niche` → 可见度 0。
- **U28（法术栈，对应 §3 的 F4）**：**已修**。T5 定位的"时序 flaky"结论正确，但 T5b 一直没做。机制已单独 A/B 钉住：锁内 `render()` → `.stackicon` 0 个（`withTgt[0]` undefined 崩溃根因），等锁释放后 → 正常。已把裸等 500ms 改为 `waitForFunction(!renderHold())`，连跑 3 次绿。
- 顺手还原两处被无关改短的等待（U10 150→600、U56 600→1800）；U10 那处会读到动画未完成坐标 ⇒ 右键落空 ⇒ 详情断言**假绿**。

### 7.5 发布产物与一个并发告警
- 当前 `dist/index.html`：0.94 MB · SHA256 `49b04105eb2b1d5cf387ace0cb0e421e795f4e56e573995101780d05333db2a9` · `build:1649dc2 dirty:true`。**取代 §1 的 `e8122a43…`**。
- ✅ 构建**可复现**：同一工作区连续两次 `build.py` 得到完全相同的 SHA ⇒ SHA 可以当身份用。
- ⚠️ **dist 被并发改写过**：02:31 我构建出 0.94 MB / `49b04105`，02:48 再读却是 11.2 MB / `e38f880a`（未外置的 `demo/index.html` 直拷版），02:53 重建才恢复。⇒ **发布前必须现构建一遍再上传**，别相信 dist 里躺着的东西；也请确认不是 T6 的构建脚本走了另一条路径。

### 7.6 对 §1 的两处更正
- "记录状态：`CHANGELOG.md` 仍是旧读数（283/741、SHA 263a00b）" —— **已过期**。CHANGELOG 已于 11-23 写入 C1 章节（276/748、SHA `49b04105`），并显式标注旧节数字作废。
- "最后提交 `1649dc2`" 仍成立，但工作区又多了本轮改动（未提交）。

---

## 6. 变更日志

- 2026-11-22 · Loomy：建立本文件；写入 T1 全量回归读数与 F1–F4。
- 2026-11-22 · Loomy：T3 完成；`probe_bench` / `probe_cmd_ui` 加 `playAs` 还权，均 exit 0；F1/F2 关闭。
- 2026-11-22 · Loomy：T4 完成；`probe_choice` 确定性结算 + CC-03 隔离，exit 0；jsdom 组 29/29；F3 关闭。
- 2026-11-22 · Loomy：T5 完成；F4 / U28 定位为**时序 flaky**（部署动画渲染锁未释放抑制 `render()`），非 UI 回归；未改断言/UI。
- 2026-11-23 · Loomy：T5b 完成；U28 改为等 `renderHold()` 释放后再 `render()`，`probe_ux` 全量 61/61。
- 2026-11-23 · Loomy：T6 完成；复跑受影响探针（jsdom 29/29、`probe_ux` 61/61）；对齐 CHANGELOG（已由 C1 区块接管）、体验台账（补 T1–T5b 条目）；F1–F4 全部关闭。
- 2026-11-23 · WorkBuddy：C1 战斗结算按轨落地（`probe_c1` 5/5 + 3 反证）；`journey_run` 读数更新为 276/748/2020；**T5 的 T5b 已做**（U28 改为等 `renderHold()` 释放，连跑 3 绿）；U60/U36 量具改为同步/页内采样；`dist` 重建为 `49b04105…`。详见 §7。

### 7.7 版本号治理（2026-11-23 补的机制，两边都要遵守）
- 诊断：`VERSION` 自 10-20 起没动过，CHANGELOG 顶部堆了 **35 个 `## [Unreleased]`**（最早 10-28）—— **所有闸门全绿，没有一格会因为"忘了切版本号"变红**。
- 已做：按**历史里程碑**把 35 批追溯切成 8 个节点 —— `0.2.0`(10-28 规则改版·重大) → `0.3.0`(10-29/30 演出换代·重大) → `0.3.1`(11-02/03 瘦身+教学+弃牌堆·修复) → `0.4.0`(11-14/16 征途模式·重大) → `0.5.0`(11-19/20 决斗体系+审计·重大) → `0.6.0`(11-21 事件流换代+单遍按轨·重大) → `0.6.1`(11-22 征途实机修复+战报·修复) → **`0.6.2`(11-23 C1·修复) = 当前**。正文一字未改、只分组；顶部留空 `## [Unreleased]`，并写明"追溯切分、不补造历史 tag"。
- 三个新脚本：`tools/release/version.py`（推导/写 VERSION，保住 alpha/beta 阶段）· `tools/release/release_check.py`（VERSION ↔ CHANGELOG 章节 ↔ tag 单调 ↔ dist 戳，接进 CI）· `tools/release/verify_online.js`（线上是否等于本地 dist）。
- 反证：`release_check` 三方向都判红（章节缺失 / 版本号回退 / dist 是旧构建），退出码 1→0 已验。
- 规则细则见 `07-史料与索引/MUF-发布路线与GitHub版本管理方案-v1.md` §11。
- ⛔ **下次开工别再把新批次写成 `## [Unreleased]` 就完事**：要发版就把条目归入 `## [x.y.z]`，再跑 §11.3 那七步。
