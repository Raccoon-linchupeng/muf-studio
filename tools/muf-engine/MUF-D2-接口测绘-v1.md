# MUF · D2 引擎接口测绘 v1（横版原型 → 正式 demo 施工图）

> **口径日期**：2026-10-15 ｜ **本文只测绘、不改代码**；动 `demo/index.html` 前必须先读完
> **宿主**：`tools/muf-engine/mockups/pai-horizontal.html`（已验收 = 终态形态，**冻结为基准件，不改**）→ 复刻件写回 `demo/index.html`（**交付路径不变**）
> **引擎**：**单一 `core/engine.js`（v3.0），不 fork 副本**（用户 2026-10-15 裁决）
> **上游**：`MUF-横版界面规格-v1.md`（UI Spec）· `MUF-横版成品路线与分步规划-v1.md`（阶段 1 = 本文）
> **与 D1 的关系**：D1 测绘的旧宿主已冻结、已降级；本文体例照 D1，但对象换成原型骨架。

---

## 0 · 三条硬纪律

1. **三段 SYNC 禁手改**（`data/slice_v1.js` / `core/engine.js` / `core/ai.js` 的内联副本 = 生成物）；改源文件后跑 `python sync_demo.py`。
2. **页面里零第二套时序**：原型自带的演示层（`SCENE` / `B` / `phase` / `playCheck` / `laneDamage` / `runCombat` / `resolveStack` / "结算按钮"）**整块拆掉**；一切判断读 `g.pending` / `g.combat.beat` / `g.phase` / `g.stack`。
3. **先跑通、后加皮**：第一版验收 = **能打完一局 + 美术全占位**（同 2026-10-09 做 `demo/index.html` 的套路）。

---

## 1 · 原型分层（`pai-horizontal.html`，1376 行）

| 区块 | 行范围 | 性质 | 施工时 |
|---|---|---|---|
| `<style>` | 7–441 | 纯表现（`:root` 令牌 → 各区块 → `@media 1400`） | **整块保留**（终态视觉，一行不改） |
| HTML 骨架 | 443–586 | 结构（stage / topbar / board / bottom / overlay / toast / banner / 3 个 fscreen） | **整块保留** |
| `<script src="real-cards.js">` | **588–589** | ⛔ **外链数据**（`gen-real-cards.py` 生成） | **必须换成三段 SYNC 内联块**（见 §8） |
| `<script>` 表现层 + 演示层 | 590–1374 | `KWICON`/`ccCard`/`handCard`/`render*`/演出层 **（留）** ＋ `SCENE`/`B`/`phase`/`playCheck`/`laneDamage`/`runCombat`/`freshBoard`/`rollTurn` **（拆）** | **拆一半、留一半** |

> 换行：原型是 **LF**；`sync_demo.py` 会按宿主自己的换行风格统一（`nl_of()`），无需手工处理。

---

## 2 · 原型 DOM 清单（47 个静态 id + 1 个动态）

| 用途 | id | 备注 |
|---|---|---|
| ☰ 菜单 | `menuBtn` `menuPop` `restartBtn` `coachMenuBtn` `resetViewBtn` `devBeatBtn` `devEndWinBtn` `devEndLoseBtn` | 后三个是**开发项** |
| 顶栏 | `turnPill` | 回合丸（`.beattabs` 走 `body.devmode`，无 id） |
| 我方城邦 | `myGate` `myTally` `myHp` | ⚠️ **缺**：城池上限、血条元素无 id |
| 敌方城邦 | `foeTally` | ⚠️ **缺**：敌方城邦容器**根本没有 id**（`<div class="city right">`） |
| 军营 | `myBench` `foeBench` | 7 个 `.niche[data-niche="1..7"]` **无 id** |
| 战场 | `battle` `stackZone` `stackCard` `seal` | 5 条 `.lane[data-lane="1..5"]` **无 id** |
| 底部 | `guide` `armdock` `hand` `pips` `mainBtn` `mainBtnText` `deckInfo` | 能量数值在 `.managem b`（**无 id**） |
| 卡牌详情 | `overlay` `dcard` | `dclose` 由 JS 动态生成（**动态 id**） |
| 演出 | `toast` `phaseBanner` | — |
| 标题屏 | `titleScreen` `startBtn` `skipCoachBtn` | 已带 `open` |
| 引导屏 | `coachScreen` `coachTag` `coachTitle` `coachBody` `coachDots` `coachSkip` `coachNext` | — |
| 结算屏 | `endScreen` `endWord` `endSub` `endStats` `endAgain` `endHome` `endDevTag` | — |

**类选择器契约（`ui_test` 的字符串断言会用到）**：`.cc`（卡面）· `.ordbadge`（序位）· `.ribbon.blk` / `.ribbon.city` · `.slotm.mine` / `.slotm.foe` · `.collide` · `.threat-arrow` · `.hc`（手牌）· `.hcc` · `.armcard` · `.niche` · `.lane` · `.kwicons`。

---

## 3 · ⭐ 与 `ui_test` 契约的差异（本文最关键的一节）

`ui_test.js` 的机制（实测）：
- 从 `demo/index.html` **正则抽真实声明过的 id 集合**（`id="…"`）；`getElementById` **只认这些**，其余返回 `null` **并记账**（真浏览器行为）→ 一有未声明 id 立刻失败。
- ⛔ **出现任何 `<script src=…>` 直接判失败**（自包含硬要求）。
- 内联脚本 **最后一段 = 界面脚本**，前面若干段 = 内核；跑完必须 `MUF / MUF_AI / MUF_DATA` 齐。
- `document.querySelectorAll` 只解析 `#dialogArea select[data-a]`。
- `checkBoard()` = **桌面分区不变量**（`children` 数必须 == 引擎数量；空态必须 0 节点；计数标签必须含数字；栈标签必须对；不得渲染 `null`/`undefined`；能量数值 + 点阵都要在）。

**旧契约 → 新宿主的映射与缺口**：

| `ui_test` 要的 | 原型现状 | 处置 |
|---|---|---|
| `myHand`（我方手牌） | ✅ `#hand` | 改选择器（或给 `#hand` 加别名 id） |
| `myBenchZone` / `oppBenchZone` | ⚠️ `#myBench` / `#foeBench` = **恒 7 个 `.niche` 孩子** | ❗**不变量必须重写**：判据从"children 数 == bench.length"改成"`.niche .cc` 总数 == bench.length" |
| `myFieldZone` / `oppFieldZone` | ⛔ **没有独立容器**（卡直接挂在 `.lane` 里） | **新增** 两个半边容器 id（也满足交接单 §3-R7：预告单位另进 `#myPendingZone`） |
| `oppHandZone`（敌方手牌） | ⛔ **完全缺失**（原型连对手手牌张数都不露） | **新增**（表 B 已列"补回"：叠放牌背 + 张数） |
| `oppBench` / `oppField` / `myBenchN` / `myFieldN` / `myHandN`（计数标签 ×6） | ⛔ 无 | **新增** 隐藏计数节点（或把判据改读 `.cap` / `#deckInfo` 文本） |
| `stackZone` / `stackTag` | ✅ `#stackZone`（栈内容）／⛔ 无计数标签 | **新增** `#stackTag`（写"栈 N 张 · 栈顶先结算"／空态"法术栈为空"） |
| `myEnergy` / `myPip` / `oppEnergy` / `oppPip` | ⛔ 无独立 id（`.managem b` + `#pips`，且**只有我方**） | **新增** 4 个 id（敌方能量也要能读） |
| `dialogArea` | ⛔ 无（原型把二选一做进了详情/演出层） | **新增** `#dialogArea`（承载 `g.pendingChoice` 的二选一） |
| `cmdPick` / `oppFaction` / `aiLevel` / `buildMode` | 旧宿主顶栏下拉 | **收进 ☰ 菜单**，**id 必须保留**（否则 `ui_test` 抽不到 → 判失败） |
| 字符串契约 | `.ord` ✓（原型用 `.ordbadge`）｜`⇠ 挡` ✗（原型用"已格挡"）｜`⇢ 去挡` ✗（原型用"格挡"）｜卡 `class` 含 `unit` ✗（原型用 `.cc` + 阵营类） | **二选一**：改宿主文案去迁就测试，或改测试断言（**建议改测试** —— 不动已验收的终态视觉） |

> **结论（重要）**：阶段 3 **不是"改测试选择器"那么简单**。宿主与测试**两头都要动**：
> ① 宿主**补 6 类容器/id**（敌方手牌、两个战场半边、计数标签、栈标签、能量×4、`#dialogArea`）；
> ② 测试**改 4 处判据**（7 龛不变量、字符串契约、加载路径、状态签名锚点）。
> **建议顺序：先补容器（2.x 阶段顺手做），再改测试** —— 这样 `ui_test` 全程都还能跑，不至于"拆完测试没护栏"。

---

## 4 · 数据源切换：`REAL` → `MUF_DATA`

| 项 | 原型现状 | 施工后 |
|---|---|---|
| 数据来源 | `<script src="real-cards.js">` → 全局 `REAL.{cards, commanders, armaments_sd}` | **三段 SYNC 内联** → 全局 `MUF_DATA`（来自 `data/slice_v1.js`） |
| 读取点 | `cardView()` / `isCommander()` / `hasKw()` / `armCardHtml()` / `renderArm()` / `openDetail()` | 逐点替换为 `MUF_DATA.*`，**字段名逐条核对**（`faction_code` / `keywords_list` / `spell_speed` / `flavor` 是否同名，施工时用脚本比对，**不凭印象**） |
| 单位状态 | 原型自建 `{id,hp,atk,slot,lane,homeSlot}` | **换成引擎单位对象**（`u.uid` / `u.atk` / `u.hp` / `u.cardId` / `u.kw` / `u.shield` / `u.buffs`）——`ccCard()` 的入参要从"原型单位"改成"引擎单位" |

> ⚠️ 这是全流程**最容易出错的一步**：原型里每一处 `REAL.` 和每一处自建字段都是待改点。施工时**先 grep 全部 `REAL.` 调用点并列表**，逐个换，不许漏。

---

## 5 · 前端状态对象 `ui{}`（设计）

旧 demo 的 `ui{}`（`mode / attackers / challenges / blockPicks / bpAtk / bpBlk / dragUid / dragRole / dropMsg / spell / tgt / supplyTier / failMsg`）**保留语义**，但按下表对接新交互：

| 字段 | 用途 | 新宿主对应 |
|---|---|---|
| `mode` | 界面态（idle / 选目标 / 摆人 / 格挡配对） | 保留；**必须由 `g.pending.type` 推导**，不许自己另立阶段变量 |
| `attackers` | 拍 3 已摆上战场的单位（草稿） | 保留；落点 = 五轨我方半边 |
| `blockPicks` / `bpAtk` / `bpBlk` | 拍 5 格挡配对（**格挡真源**） | 保留；`assignBlockPair` 写入 |
| `dragUid` / `dragRole` | 拖拽中单位与身份 | 保留；`wireDrag` 迁移 |
| `spell` / `tgt` | 正在打出的法术与已选目标 | 保留（法宝/选目标脉冲高亮） |
| `supplyTier` | 军备选项档位 | 保留（左军备柱三张牌） |
| `failMsg` | 拒绝理由（`whyNotPlayable`） | 保留（toast） |

---

## 6 · 交互 → 引擎 API 对照

| 交互 | 新宿主位置 | 引擎调用 |
|---|---|---|
| 单主按钮（推进） | `#mainBtn` | 按 `g.pending.type` 分派（UI Spec §6.2 映射表） |
| 打出单位 / 法术 | 手牌点选 → 目标脉冲 → 确认 | `M.humanPlay(g, uid, targets)`；选目标前 `M.needTargets(id)` / `M.groups(g,p,id)` |
| 宣布进攻 | 拍 3 窗口（主按钮「出击」） | `M.humanDeclare(g)` |
| 确认出击（摆人） | 拖拽/点选到五轨我方半边 | `M.humanCommitAttack(g, uids, ch)` |
| 确认防守（分配格挡） | 拖至来袭者所在轨 / 退回军营 | `M.humanCommitBlock(g, pairs)` |
| 过牌 / 结束回合 | 主按钮（蓝态 / 金态） | `M.humanPass(g)` |
| 军备选项牌 | 左军备柱三张牌 | `M.humanPlay`（arm 实例） |
| 起手换牌 / 检索统帅 | 标题屏之后、开局两屏 | `M.humanOpening(g, 'keep'|'redraw')` |
| 二选一（CC-03 Lv1 / MZ-14） | **新增 `#dialogArea`** | `M.humanChoice(g, idx)` |
| 卡牌详情 | 右键 / `ⓘ` | 只读（`MUF_DATA` + `KWDETAIL`） |
| 拖拽落点 | `.lane` / `.niche` 的 `ondrop` | **只改 `ui.*` + `render()`**；提交时走上表命令（**属性式绑定，零几何测量** ⇒ 无头测试可直调 `el.ondrop()`） |
| ⭐ **位置类交互（2026-10-15 加，真格位）** | `#myBench .niche`（点/落点）· `.lane` · **来袭者卡本身也是落点** | **三种等价路径**：① 拖（军营→某格／军营→某轨／军营→来袭者卡）② 点选（点单位选中 → 点格/轨）③ 出单位时点手牌 → 进"选格位"再点某格。API：`M.humanPlay(g,uid,tgt,格位)` · `M.humanCommitAttack(g,uids,ch,{uid:轨位})` · `M.humanReorderBench(g,uid,格位)`（换格免费）。草稿态（`ui.attackers` / `ui.pairs`）**也画到轨上**（拖上去即站上去）。⚠️ **拖拽期间只动 class、绝不 `render()`**（重绘会换掉被拖元素 → 拖动中断） |

---

## 7 · 驱动方式

- **旧 demo**：`after()` → `if (g.winner === null) M.run(g, AI); render();` — 引擎一路同步跑到"需要人类决策"（`g.pending`）为止，再整屏重绘。**这条模式原样保留**。
- **新增**：`g.pending.type` 变化 → `setMainBtn()`（单主按钮状态机）；`g.stack` / `g.combat.beat` 变化 → 栈渲染与阶段横幅。
- **演出层**：原型那套（法术栈求值动画 / 伤害飘字 / 阵亡翻倒 / 单位回营 / 城门震闪 / toast / 阶段横幅）**要保留**，但触发源从"演示脚本的阶段变量"换成**引擎状态的前后差**（比较 `prevG` 与 `g`）。⚠️ 这是"看起来一样、实现完全不同"的一处，别照抄原型的 `setTimeout` 时序。

---

## 8 · 三段 SYNC 注入锚点

`sync_demo.py`（**不用改**：它只认 `demo/index.html`）：
- 标记格式：`<script>/*=== SYNC <相对路径> ===*/` + 正文 + `/*=== /SYNC ===*/</script>`（换行必须与宿主一致，脚本自动处理）。
- 三段：`data/slice_v1.js` · `core/engine.js` · `core/ai.js`。
- 它还能把老式 `<script src="../data/slice_v1.js"></script>` **自动换成标记块** —— 但原型的外链是 `real-cards.js`，**不在自动名单里**。
  ⇒ **施工时必须手工放好三段标记块**（放在原 `<script src="real-cards.js">` 的位置），之后 `python sync_demo.py` 才能接管。
- ⛔ 放好之后，宿主里**不许再有 `<script src=…>`**（`ui_test` 会直接判失败）。

---

## 9 · 施工顺序（每步都要过闸）

```
① 复刻 pai-horizontal.html → demo/index.html（视觉一行不改，先确认"打开就是原型的样子"）
② 手工放三段 SYNC 标记块，删掉 real-cards.js 外链  → sync_demo.py 接管，--check 3/3
③ 补测试契约容器（我的/敌手牌背面、两个战场半边、计数标签、栈标签、能量×4、#dialogArea、#myPendingZone）
④ 拆演示层（SCENE/B/phase/playCheck/laneDamage/runCombat/resolveStack/结算按钮）
⑤ 换数据源 REAL → MUF_DATA（逐点核对字段）
⑥ 接驱动层 render(g)：城邦/令牌/能量/军备/手牌/五轨/军营/牌库
⑦ 单主按钮状态机（g.pending.type → 文案/色态/可用）
⑧ 交互层（出牌 / 拖拽摆人 / 格挡配对 / 目标选择）
⑨ 演出层改为"引擎状态差"驱动
⑩ 清"拍 N"文案；迁 ui_test 契约（改 4 处判据）；跑全闸
```

**每步闸门**：`python sync_demo.py --check`（3/3）+ `node ui_test.js`（全绿）+ 视觉用 `_anchors/` 对比（无头截图见 §10）。

---

## 10 · 本次未改动

`core/engine.js` · `core/ai.js` · `data/slice_v1.js` · `demo/index.html` · `ui_test.js` · `mockups/pai-horizontal.html` —— **一行未改**。

> 📸 **视觉比对锚点**：`mockups/_anchors/a01-board-1920.png`（主界面）· `a06-board-1366.png`（窄屏断点）· `a02-title-1920.png` · `a03-coach-1920.png` · `a04-win-1920.png` · `a05-lose-1920.png` · `a07-title-1366.png`。
> 重拍命令（**必须 `dangerouslyDisableSandbox`**）：
> `msedge.exe --headless --disable-gpu --hide-scrollbars --user-data-dir=<项目>/.workbuddy/tmp/edge-muf --window-size=1920,1080 --virtual-time-budget=12000 --screenshot=<out>.png "file:///…/demo/index.html?play=1"`
