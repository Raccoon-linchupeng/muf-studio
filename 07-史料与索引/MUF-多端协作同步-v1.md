# MUF · 多端协作同步 v2（Loomy / WorkBuddy / 后续接入的 AI）

> **用途**：所有 AI 会话之间**唯一可读写的共享状态面**——事实、读数、任务、锁，只写这里，不靠口口相传。
> **文件名（2026-11-23）**：由 `MUF-双端协作同步-v1.md` 改名为 `MUF-多端协作同步-v1.md`（用户改的）；内部版本仍记 v2，因为内容是**多端协议**而不是双端。旧名只出现在历史日志里。
> **原则**：数字必须来自闸门 / 构建的**原始输出**，不手写、不凭记忆；未跑就写「未跑」。

- 最近更新：2026-11-23（v2：多端协议 + `v0.6.2` 上线后快照）
- 维护人：**谁改谁写**（不再固定单一维护人；交接格式见 §0.5）
- 权威源（冲突时以它们为准）：
  - 规则口径：`README.md` §二
  - 项目状态：`07-史料与索引/MUF-项目状态卡-v1.md`
  - 变更记录：`CHANGELOG.md`（**版本节点的唯一出处**）
  - 版本与发布口径：`07-史料与索引/MUF-发布路线与GitHub版本管理方案-v1.md` §11
  - 工作历程：`07-史料与索引/MUF-工作成果时间线-v1.md`

---

## 0 · 协作总则（**新会话先读这一节**）

### 0.1 六个角色（按「工作面」分，不按人；谁接都能套）

| 代号 | 角色 | 工作面（负责的文件） | 常见任务 |
|---|---|---|---|
| **A** | 规则内核 | `core/engine.js` · `core/journey*.js` · `core/run.js` · `core/ai.js` | 结算顺序、关键词、模式策略、AI |
| **B** | 界面与演出 | `ui/ui_v2.js` | 布局、演出、面板、拖拽、可感知性 |
| **C** | 数据与数值 | `MUF-完整卡牌清单-v1.xlsx` · `tools/xlsx构建工具/*` · `data/*` | 卡池、Δ/VP、公式、导出 |
| **D** | 闸门与量具 | `*_test.js` · `probe_*.js` · `sim_*.js` | 断言、反证、假绿排查 |
| **E** | 美术管线 | `mockups/art/*` · `make_cmd_art.py` · 提示词包 | 出图、接线、调色、闸门 |
| **F** | 文档与发布 | `CHANGELOG.md` · `VERSION` · `07/` · `tools/release/*` | 版本号、tag、dist、上线验收 |

**一人多角色是常态**，但**同一时刻一个文件只能有一个 owner**。

### 0.2 文件所有权矩阵

| 类别 | 文件 | 规则 |
|---|---|---|
| **独占写**（同一时段只允许一个会话改） | `core/*.js` · `ui/ui_v2.js` · `data/*` · 主表 xlsx · `VERSION` · `CHANGELOG.md` | 动之前先在 §4 写一行锁；改完写读数并释放 |
| **只由 F 角色动** | `VERSION` · `tools/release/*` · `git tag` · 上传 `dist` | 其他人**不得**改版本号、不得打 tag |
| **生成物，谁都不手改** | `tools/muf-engine/demo/index.html` · `dist/*` · `demo/_art_index.json` | 只通过三步重建产出（`splice_ui_v2.py` → `sync_demo.py` → `inline_art.py`） |
| **只追加**（不重写别人的） | 本文件 §6 · 各会话自己的 `.workbuddy/memory/` | 追加即可，别编辑别人的历史条目 |
| **可以随便改** | 自己新增的断言 · 自己的临时脚本 · `过程记录/`（已 gitignore） | — |

### 0.3 认领与锁（三行就够）

```
1. 领任务：在 §4 表里加一行，owner 写自己的代号，状态 = 进行中，并写上开始时刻
2. 过程中：动了独占写文件，就在该行备注里写「锁：<文件名>」
3. 结束：把读数（原样粘贴闸门输出）+ 未完成项写回去，状态改「已完成」，**并释放锁**
```

- 超过 **2 小时**没更新 ⇒ 视为放弃，别人可以接管（接管时写一句「接管自 <代号>」）。
- 两个会话要改同一个独占文件时：**后到的让路**；先到的可以把改动降级成"建议 patch 文本"写进 §4 备注。

### 0.4 五个禁令（每条都是真踩过的）

1. **不手改构建产物**。`demo/index.html`、`dist/index.html` 是生成物，手改等于制造"源与产物不一致"。
   反证/试验一律**复制副本 + `--target`**。⛔ 2026-11-23 有人往 `dist/index.html` 追加再截回，换行被改、SHA 变了，
   最后是从线上把原文件下回来才恢复。
2. **不 `git checkout --` / `git restore` 别人的文件**。多会话共用一个工作区时，这会静默吃掉对方未提交的改动。
   要回退基线就「另存 → 生成基线 → 用副本还原」，或走支持 `--target` 的闸门。
3. **不并发跑重型闸门**。`probe_ux`(≈6min) / `ui_stress` / `probe_tutorial` / `verify_fixes.sh` 必须**串行**。
   并发会出现 `uid 重复 / pending=opening / 0 步` 这类**假红**，还会把真红淹掉。
4. **不写死读数、SHA、提交号**。这类硬事实过期最快，而且没有任何闸门会报警。要么写「以 X 命令现场输出为准」，
   要么标明「这是 `<日期> <commit>` 当时的读数」。
5. **不改别人的 `.workbuddy/memory/`**。各自维护；共享事实只走本文件。

### 0.5 交接必须写什么（每轮收工前，缺一不可）

```
- 改了哪些文件（逐个列）
- 闸门读数：命令 + 原样输出（不要只写"全绿"，要写 165/165 这种）
- 反证：新断言改回旧代码时必须变红，贴出红的样子
- 未完成 / 已知风险（要能让人接着干）
- 下一步建议（一条就够）
```

---

## 1 · 当前快照

| 项 | 值 |
|---|---|
| 版本 | **`0.6.2`**（口径：中版本=重大更新，小版本=一个中小批次的测试与修复；不用 alpha/beta/rc；`0.1.0-alpha.1` 是带 tag 上线的历史号，保留不改写） |
| 线上 | ✅ **已验收**：`muf-demo.pages.dev` = `v0.6.2 · build 3b1c3be · dirty:false`，与本地 `dist` **逐位一致**（`verify_online.js` 绿） |
| tag | `v0.6.2` 已打（**发布验收后才打**）；历史 tag：`v0.1.0-alpha.1`、`v0.0.1-import` |
| 最后提交 | 以 `git log -1` 为准——**本文件不写死哈希**，写死即过期 |
| 发布产物 | `dist/index.html` 0.94 MB + `dist/assets/` 6.31 MB；SHA 与发布事实见 `RELEASE.json` |
| 构建戳 | `release_check.py --strict` 必须 0 警告；`RELEASE.json` 记录"已发布构建"，HEAD 前进不算过期 |
| 工作区 | 干净；**未 push GitHub**（私有仓需过代理 `127.0.0.1:7897` + 用户授权） |

---

## 2 · 最近一次全量读数（2026-11-23，原样）

| 闸门 | 读数 |
|---|---|
| `card_test.js` | **165/165**，0 卡名漂移 |
| `ui_test.js` | 全绿（静态 4 项 + DOM A–J + 详情冒烟 103 张；真玩家路径 52 步 / 格挡机会 6） |
| `arm_test.js` | 全部通过 |
| `sim_scenarios.js` | 3/3 |
| `probe_combat3.js` | 全绿 |
| `probe_c1.js` | **5/5**（C1 按轨结算；3 方向反证均 exit=1） |
| `probe_journey.js` | 62/62 |
| `probe_ux.js` | **61/61**（≈360s，真 Edge；U28/U36/U60 已改量具） |
| `journey_test.js 40` | 40/40 |
| `journey_run_test.js 32` | 1024 run：**通关 276 / 阵亡 748 / 崩溃 0**；3.0 关 / 8.7 回合 |
| `headless_test.js 50` | 7 / 43 / 0 / 0；中位 11 |
| `ui_stress.js 30` | 30 局 / 1883 步，不变量零违反 |
| `sync_demo.py --check` | 14/14 段 |
| `release_check.py --strict` | 0 警告（发布当天） |

> ⚠️ 这些是 **2026-11-23** 的读数。任何人改动 `core/` 或 `ui_v2.js` 后，都必须重跑受影响的那几条并更新本表。

---

## 3 · 挂起 / 已知问题

| ID | 项 | 状态 | 谁能接 |
|---|---|---|---|
| P1 | **PDF 重跑**（F 维唯一在途缺口） | 挂起｜`MEMORY` 有令「未要求不动 PDF」⇒ **需用户点头** | F |
| P2 | **30 秒动图**（E 维唯一缺口） | 未开工 | B/E |
| P3 | `probe_perf` **最长帧 1145.9ms** | 未定位（首屏解码 or 渲染堆积？） | D/B |
| P4 | 拍 7 的**两条 `resolveCombat` 入口**（有栈 / 无栈） | 保养项，动它会改战斗时序 ⇒ 需单独一轮 + 全量反证 | A |
| P5 | 首次上手 **#09** | 挂起：**用户自行设计**，别照旧原型做 | 用户 |
| P6 | 征途 A/F 修复的**真机截图** | 未补 | B |
| P7 | `KNOWN_ISSUES.md` 是否已跟上 `0.6.2` | 待核对 | F |

---

## 4 · 任务队列（一次只做一个；带 owner 与锁）

| # | 任务 | owner | 锁（动到的独占文件） | 状态 | 读数 / 备注 |
|---|---|---|---|---|---|
| — | *（空，下一批开工时在这里认领）* | — | — | — | — |

> 完成后把闸门输出粘进「读数」，状态改「已完成」，**并在 §6 追加一行日志**。

---

## 5 · 不做 / 边界

- **数值冻结**：不调平衡、不跑胜率定价（Δ 离群只挂账）。
- **不改别人的 memory 目录**；共享事实只写本文件。
- **不以 `dist/` 当源码**；发布物只从 `demo/index.html` 三步重建。
- **不改 `archive/`、`其他-零价值留档/`、`07/M-UNIVERSE'S FIGHT.md`**（废弃口径只标记、不重写）。
- **不补造历史 tag**：`0.2.0`～`0.6.1` 是文档层追溯切分，当时没有独立构建产物。
- **规则改动后**：所有「实测 / 胜率」引用按铁律作废，别拿旧数据说事。

---

## 6 · 变更日志

- 2026-11-22 · Loomy：建立本文件；写入 T1 全量回归读数与 F1–F4。
- 2026-11-22 · Loomy：T3 完成；`probe_bench` / `probe_cmd_ui` 加 `playAs` 还权，均 exit 0；F1/F2 关闭。
- 2026-11-22 · Loomy：T4 完成；`probe_choice` 确定性结算 + CC-03 隔离，exit 0；jsdom 组 29/29；F3 关闭。
- 2026-11-22 · Loomy：T5 完成；F4 / U28 定位为**时序 flaky**（部署动画渲染锁未释放抑制 `render()`）。
- 2026-11-23 · WorkBuddy：C1 战斗结算按轨落地（`probe_c1` 5/5 + 3 反证）；U28 改等 `renderHold()`；U36/U60 量具改页内采样 / 同步读。
- 2026-11-23 · WorkBuddy：版本治理 —— 35 个 `[Unreleased]` 追溯切成 8 节点（`0.2.0`→`0.6.2`）；新增 `version.py` / `release_check.py` / `verify_online.js` / `RELEASE.json`；`release_check` 进 CI。
- 2026-11-23 · WorkBuddy：**`v0.6.2` 上线并验收**（`verify_online` 逐位一致，5 个外置资源 200）。
- 2026-11-23 · WorkBuddy：本文件升级为 v2 多端协议（§0 角色/所有权/锁/禁令/交接 + §8 冲突处置）。
- 2026-11-23 · WorkBuddy：新增《MUF-工作成果时间线-v1》（09-27 → 11-23 工作日记）。

---

## 7 · 历史记录（已过期，仅作溯源）

<details>
<summary>2026-11-22 T1 回归的 4 个失败（F1–F4）与处置</summary>

| ID | 闸门 | 现象 | 根因 | 处置 |
|---|---|---|---|---|
| F1 | `probe_bench.js` | `victim` undefined，崩在 `:47` | 探针连续 `humanPlayAI` 未还权（第 2 次起 `active=1` 被拒） | ✅ 加 `playAs` |
| F2 | `probe_cmd_ui.js` | 6 条硬失败（进度条 / 升级牌 / 横幅） | 同 F1：第二位统帅没上场 | ✅ 同修 |
| F3 | `probe_choice.js` | "选 +2/+0 已生效（2→2）" | 选项走 `human(fn, 420)`，探针只等 400ms | ✅ 确定性结算栈 |
| F4 | `probe_ux.js U28` | `withTgt[0]` undefined | 部署演出 `renderLock()` 未释放 ⇒ `render()` 只登记 `_renderPending` | ✅ 11-23 改等锁释放 |

> 教训写在 `MEMORY`：**判"既有失败"之前，先查测试驱动有没有还权**（`canPlay` 返回 `'turn'` 就是签名）。

</details>

<details>
<summary>2026-11-23 C1（战斗结算按轨）的三条用户裁决</summary>

1. 城池伤害**按轨即时结算**，胜负仍在整场战斗结束后判；
2. 城破在早轨，**后续轨道继续结算**（两边城可能同回合都破，按**先破**判输赢）；
3. **「完美格挡」保持结果导向**（城池 0 伤就算），不因攻击者提前阵亡改写。

实现与闸门细节见 `CHANGELOG.md` 的 `## [0.6.2]`。

</details>

---

## 8 · 冲突处置 SOP（发现文件"被别人改过"时）

```
① 先看清是什么：git log --oneline -3 · git diff --stat · git status --porcelain
② 判断归属：并行会话的改动（时间戳/内容风格），还是产物漂移（sync --check 红）
③ 分类处理：
   · 产物漂移          → 跑三步重建，不要手改
   · 别人的源码改动    → **让路**：把自己的改动整理成 patch 文本写进 §4 备注，等对方收工
   · 明显是坏值/半成品 → 在 §4 写「发现 X 文件异常，疑似 <会话> 未完成」，**不擅自回滚**
④ 闸门报红：先隔离重跑（`--only` / 单文件）拿干净读数，再归因；别拿并发跑的读数下结论
⑤ 收工：按 §0.5 写交接，并在 §6 追加一行
```

---

## 附录 · 常用命令（照抄即可）

```bash
# 三步重建（改完 ui_v2.js / engine.js 必须做，顺序不能换）
python tools/muf-engine/splice_ui_v2.py
python tools/muf-engine/sync_demo.py
python tools/muf-engine/inline_art.py          # 必须最后

# 漂移校验
python tools/muf-engine/sync_demo.py --check    # 必须 14/14

# 可感知性闸门（真 Edge，必须串行）
export NODE_PATH=/c/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules
node tools/muf-engine/probe_ux.js               # 61 条，≈6min
node tools/muf-engine/probe_ux.js --only U60    # 单条
node tools/muf-engine/probe_ux.js --only U60 --target <副本.html>   # 反证用副本，别碰产物

# 发布
python tools/release/version.py --bump          # 小版本 +1（中小批次）
python tools/release/version.py --minor         # 中版本 +1（重大更新）
python tools/release/release_check.py --strict
python tools/release/build.py && node tools/release/smoke.js
node tools/release/verify_online.js             # 上传后必须绿
```
