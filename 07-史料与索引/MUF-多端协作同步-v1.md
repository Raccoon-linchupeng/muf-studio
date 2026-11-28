# MUF · 多端协作同步 v2（Loomy / WorkBuddy / 后续接入的 AI）

> **用途**：所有 AI 会话之间**唯一可读写的共享状态面**——事实、读数、任务、锁，只写这里，不靠口口相传。
> **文件名（2026-11-23）**：由 `MUF-双端协作同步-v1.md` 改名为 `MUF-多端协作同步-v1.md`（用户改的）；内部版本仍记 v2，因为内容是**多端协议**而不是双端。旧名只出现在历史日志里。
> **原则**：数字必须来自闸门 / 构建的**原始输出**，不手写、不凭记忆；未跑就写「未跑」。

- 最近更新：2026-11-24（B 角色：体验修复 4 单——征途结算屏重做 / 补给页详情·角标 / ☰ 两处可见性 / 重复道具角标）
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

> ⛔ **本表是 2026-11-24 的快照，已过期**（版本 / 线上 / 工作区状态都变了）。按本文自己的原则「不写死读数」，
> **现状一律以 `07-史料与索引/MUF-项目状态卡-v1.md` 的「当前线上」表 + `git log -1` / `RELEASE.json` 为准**。
> 保留此表只为记录当时的协作上下文（谁锁了哪些文件、未 push 的原因）。

| 项 | 值（2026-11-24 时点，勿当现状） |
|---|---|
| 版本 | **`0.6.2`**（口径：中版本=重大更新，小版本=一个中小批次的测试与修复；不用 alpha/beta/rc；`0.1.0-alpha.1` 是带 tag 上线的历史号，保留不改写） |
| 线上 | ✅ **已验收**：`muf-demo.pages.dev` = `v0.6.2 · build 3b1c3be · dirty:false`，与本地 `dist` **逐位一致**（`verify_online.js` 绿） |
| tag | `v0.6.2` 已打（**发布验收后才打**）；历史 tag：`v0.1.0-alpha.1`、`v0.0.1-import` |
| 最后提交 | 以 `git log -1` 为准——**本文件不写死哈希**，写死即过期 |
| 发布产物 | `dist/index.html` 0.94 MB + `dist/assets/` 6.31 MB；SHA 与发布事实见 `RELEASE.json` |
| 构建戳 | `release_check.py --strict` 必须 0 警告；`RELEASE.json` 记录"已发布构建"，HEAD 前进不算过期 |
| 工作区 | **有未提交改动**（2026-11-24 体验修复 4 单：`ui_v2.js` / `probe_journey.js` / `probe_ux.js` / `ui_test.js` + 重建出的 `demo/*` / `CHANGELOG.md`）；**未 push GitHub**（私有仓需过代理 `127.0.0.1:7897` + 用户授权） |
| 本地 dist | 2026-11-24 重建（0.95 MB，`smoke` 通过）——**未上传线上**，线上仍是 `v0.6.2 · build 3b1c3be` 那次 |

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
| `probe_journey.js` | **78/78**（2026-11-24 由 74 增 4 条：J1n 专属牌详情 / J1o 角标，开局与「再走一次」各一遍；连跑 3 次全绿） |
| `probe_ux.js` | **71/71**（2026-11-26 增 U78 可升级进度条对齐、U79 增益到期≠伤害、U80 本回合四类到期统一；≈400s 真 Edge） |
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
| P6 | 征途 A/F 修复的**真机截图** | ✅ 已补（2026-11-24：结算屏 / 补给菜单 / 战斗页 ☰ 均已真机截图核对） | B |
| P7 | `KNOWN_ISSUES.md` 是否已跟上 `0.6.2` | 待核对 | F |

---

## 4 · 任务队列（一次只做一个；带 owner 与锁）

| # | 任务 | owner | 锁（动到的独占文件） | 状态 | 读数 / 备注 |
|---|---|---|---|---|---|
| T-241124-1 | 征途结算屏重做 | B | ui_v2.js（已释放） | ✅ 完成 | 真机算样式 + 截图核；probe_ux 63/63、probe_journey 78/78 |
| T-241124-2 | 补给页详情/角标三修 | B | ui_v2.js（已释放） | ✅ 完成 | probe_journey 74→78（J1n 专属牌详情 / J1o 角标） |
| T-241124-3 | ☰ 两处可见性（补给 z-index / 战斗 HUD 移右） | B | ui_v2.js（已释放） | ✅ 完成 | U71/U72 反证均判红；probe_ux 61→63 |
| T-241124-4 | 重复道具角标偶发少算 | B | ui_v2.js（已释放） | ✅ 完成 | 去 modId 去重；J1io 连跑 5 次稳绿 |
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
- ⛔ **别靠挪 `position:fixed` 元素的 `left` 给别的控件"让位"**（2026-11-24 踩过）：
  fixed 浮层与 topbar 的层叠/坐标在真机上不按预期兜底，而且 `pointer-events:none` 的浮层会骗过
  `elementFromPoint`（命中仍返回按钮，肉眼却被遮）。要共存就**改 DOM 结构**（把浮层变成同一 flex 容器里的子元素）
  或让两者左右分离，别用 `left` 数值对位。
- ⛔ **判"某元素在不在左边"前先看容器是否居中**（2026-11-24 踩过）：`.topbar` 是 `max-width + margin:0 auto`，
  1440 视口 ☰ 在 x16、1920 视口在 x96——只在 1440 下验证的 `left:64` 到 1920 就盖住按钮。
  结构化的 flex 排布天然免疫视口宽度，优先于坐标计算。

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
- 2026-11-24 · WorkBuddy（B）：**体验修复 4 单**，全在 `ui/ui_v2.js`：
  ① **征途结算屏重做** —— `#jnEnd` 补 `rgba(6,5,3,.84)+blur` 遮罩（原来无遮罩，牌桌/手牌/topbar 全透出＝两套结算叠一起）；
     内联裸框换 `.jnend-*` 正式卡片（暖金/暗红、四格战况、胶囊按钮）；结算期 `turnPill` 改征途语境。
  ② **补给页详情/角标三修** —— `defOf()` 加 stash 回退（征途 X 牌补给期未入 `M.CARD` ⇒ 右键详情会抛 TypeError 打不开）；
     新增 `jrModsFor()` 合并"已确认 `run.mods` + 待确认 `JRS.picks`"⇒ 装好一件立刻出角标/悬停/可右键查。
  ③ **☰ 菜单键两处可见性** —— 补给页 `#menuPop` z-index 60→300（原被 `.fscreen` 200 压住，打开却看不见）；
     战斗页 `jnHud` 从 fixed 浮层改成 **topbar 内 flex 子元素**，排在 ☰ 之后靠 `gap:12px` 留间隙（用户终裁「挪回左边、不要重叠」），
     ☰ 独占最左。⛔ 教训：`left:14→64` 这种"fixed 靠坐标让位"作废——`.topbar` 居中（1440 视口 ☰ x16 / 1920 视口 ☰ x96），
     按单一视口调的 left 在用户屏幕上会盖住 ☰。
  ④ **重复道具角标偶发少算** —— 补给池可抽两件同名道具，`jrModsFor` 按 modId 去重导致角标少算，去掉去重。
- 2026-11-24 · WorkBuddy（D）：新增闸门 U71（补给菜单可见可点）/ U72（战斗 HUD 在右、☰ 在左），
  判据落在 `elementFromPoint` + 计算样式 + 视口动态中线；**两条都做了反证**（`--target` 副本撤修 → 均判红）。
  `probe_journey` 74→78、`probe_ux` 61→63，`ui_test` / 漂移 14/14 / `smoke` 全绿；`dist` 重建（未上线）。

- 2026-11-25 · WorkBuddy：**v3 碰撞节奏 + 不屈演出 + 本回合护甲口径**三批一起落地。
  - `core/engine.js`：`applyHit` 判不屈**提前到扣血之前**（先推 `indomitable` 再推 `hurt(real)`）；`grantKw` 复位 `usedIndomitable`；`buff()` 记 `hpLeft`、`applyHit()` 消耗、`doTurnEnd()` 扣**余量**（修“护甲挡下的伤害到期再扣一遍”，用户报的 5/2 → 5/4）。
  - `ui/ui_v2.js`：`fxBuildGroups` 让 `indomitable` 不单独成组；`paintHpNow` 对不屈 uid 钳 1；新增 `indomFx()`（body/fixed 金白椭圆护罩 + 立字「不屈」）；v3 碰撞与无双贯穿波。
  - 新增闸门 `probe_indom.js` **22/22**（`--legacy` 反证 7 红）；`probe_ux` 64/64；`card_test` 165、`headless 300` 零崩溃、`probe_journey` 78/78；漂移 14/14。
  - 现行文档同步：`MUF-演出事件流-架构与约束-v1.md` 升 v1.1（10 种事件 / v3 参数表）、`MUF-演出与特效总表-v1.md` §12.3、`MUF-玩法详解` §4.2.1 + §8.2、`README.md`、术语表 v1.14。

- 2026-11-26 · WorkBuddy（用户截图报）：**可升级进度条半截闪烁**。`.cmdprog.ok` 误用 `tallyPulse`（带 translateX(-50%)）⇒ 条左移自身一半宽跑出军营格。改专属 `cmdReadyPulse`（只发光不动 transform）；新增 U78（含未达成对照，反证变红）。`probe_ux` 68→69、漂移 14/14、`ui_test` / `card_test 165` / `probe_indom 22` 全绿；`dist` 未上线。同步 CHANGELOG、体验台账 #75、引擎 README。

- 2026-11-26 · WorkBuddy（用户报，裁决「和 LOR 一样」）：**「本回合」增益到期被记成受到伤害**。引擎数值本来就对（扣 `hpLeft` 余量，等价 LOR 的 `min(cur,max)`），错在 `diffEvents` 兜底「血量变少就合成 hurt」。改为独立 `expire` 事件（引擎 `doTurnEnd` 推 + 快照 `tempHp` + diff 按「伤害只降 hp、不降 maxHp」判），演出走「增益光褪去 + 中性色数字 + 文案『增益消退 −N』」，不闪红/不震屏。新增 **U79**（含真伤害对照组 + 反证）；`probe_ux` 69→70、`ui_test` / `card_test 165` / `probe_indom 22` / `probe_journey 78` / 漂移 14/14 全绿。同步 CHANGELOG、台账 #76、事件流文档 v1.2（11 种事件）、总表 §12.3、术语表 v1.17、玩法详解 §4.2.1、引擎 README。
- 2026-11-26 · WorkBuddy（用户「先做完整落地」）：**本回合四类到期统一语义（P1+P2）**。把 `expire` 扩成 `parts:{atk,hp,kw}`，②③④ 三类补齐：P1 临时关键词卡面虚线冷青徽章 + 淡出（body 层 `.tempkw-proxy` 代理，因非战斗批次先 render 重建 DOM）；P2 攻击到期/减益结束中性灰白 `⚔±N`，`diffEvents` 靠快照 `tempAtk` 区分真 buff。新 **U80**（含真 buff/真伤害对照组 + 两次反证：还原攻击判据、关掉关键词徽章均变红，走 `--target` 副本零污染）。先产出可验证小样 `过程记录/MUF-本回合效果到期-关键词与攻减-小样-v1.html`（真机 Edge 验过）再落地。`probe_ux` 70→**71**、`ui_test` / `card_test 165` / `probe_indom 22` / `arm_test` / `sim_scenarios 3` / 漂移 14/14 全绿。三步重建 demo + inline_art 已跑，产物未上线。同步 CHANGELOG、台账 #77、术语表 v1.18、事件流架构 v1.3、总表 §12.3、状态卡、引擎 README、本回合效果文档 v2、时间线 §十七。

- 2026-11-26 · WorkBuddy（用户追问「什么增益消退？攻击力还是生命值？本回合疾步/不屈/减益是不是也要做」）：**四类「本回合」效果到期全盘实测**。结论：只有**生命值**这一类已修（走 `expire`）；**关键词到期零反馈（P1 真空缺，SD-06 / GD-08 / CB-07 / MZ-19）**、**攻击力到期用「强化」金色（P2）**、**本回合减益到期方向反了（P2，CB-18 显示 ⚔+2）**、**本回合 −N/−N 到期会误走 `heal`（P3 风险，当前无此卡）**。新建 `tools/muf-engine/MUF-本回合效果与到期表现-v1.md`（原样 / LOR / 现状对照 + 实测数据 + 统一方案 `expire.parts`）；台账 §3 登记四条待办。**本轮未改游戏代码。**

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

1. 城邦伤害**按轨即时结算**，胜负仍在整场战斗结束后判；
2. 城破在早轨，**后续轨道继续结算**（两边城可能同回合都破，按**先破**判输赢）；
3. **「完美格挡」保持结果导向**（城邦 0 伤就算），不因攻击者提前阵亡改写。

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
