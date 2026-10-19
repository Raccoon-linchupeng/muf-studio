# MUF · D1 引擎接口测绘 v1（原型 → 正式 demo 换皮对照）

> ⛔ **2026-10-15 状态：测绘对象（旧宿主）已冻结，本文降级为参考**
> 本文测绘的是**旧宿主 `demo/index.html`**（"逐块换皮"路线的对象）。该路线**已于 2026-10-15 被用户否决**，
> **正式宿主改为横版原型骨架** `mockups/pai-horizontal.html`（冻结为基准件）→ 换皮对象不复存在。
> **仍然有效的部分**：§5「交互 → 引擎 API 对照」、§6「驱动方式」、§7「`ui_test` 依赖与不变量」——
> 这三节讲的是**引擎对外接口与测试契约**，与宿主无关，新宿主的接口测绘（`MUF-D2-接口测绘-v1.md`）照此体例续写。
> **已失效的部分**：§1 旧宿主分层行号、§2 旧 DOM id 清单、§3/§4 旧 `ui` 状态与函数清单、§8「保留/替换/删除」的宿主级结论。
> **退役条件**：`MUF-D2-接口测绘-v1.md` 产出并通过验收后，本文整体移入 `archive/2026-10退役/`（**不硬删**）。

> 目的：把"原型里已被验证过的皮与交互"接到现有正式 demo 上，逐条对照，避免换皮时漏掉引擎状态、或误改引擎。
> 本文档**只测绘、不改代码**。D2 起才动 `demo/index.html`。
> 原型基准：`tools/muf-engine/mockups/pai-horizontal.html`（沙河 vs 赤壁 · 单文件 · 已验收）

---

## 0. 三条硬纪律

1. `demo/index.html` 里三段 `<script>/*=== SYNC … ===*/` 是 `data/slice_v1.js` · `core/engine.js` · `core/ai.js` 的**生成副本**，**禁止手改**；改引擎必须改源文件后跑 `python sync_demo.py`。
2. 每次改完先跑 `python sync_demo.py --check`（退出码 0 = 没漂移），再跑 `node ui_test.js`（必须全绿）。
3. D2 只换皮、不动规则；任何"规则疑问"回 `01-规则与内核` 的文档裁决，不在换皮里顺手改。

---

## 1. demo/index.html 现状分层（共 3494 行）

| 区块 | 行范围 | 性质 | 换皮时 |
|---|---|---|---|
| CSS | 7–212 | 纯表现 | **整块替换** |
| HTML 骨架 | 214–326 | 结构 | **整块替换**（id 处理见 §7） |
| SYNC data（slice_v1.js） | 328–332 | 生成副本 | 禁改 |
| SYNC engine（engine.js） | 333–2313 | 生成副本；含对外 `api`（2226–2310） | 禁改 |
| SYNC ai（ai.js） | 2314–2624 | 生成副本（三档 AI 行为） | 禁改 |
| UI JS（表现层） | 2625–3595 | 纯表现 | **整块替换** |

> 换皮实际可动范围 = **1–326 行 + 2625–3595 行**，边界非常干净。

---

## 2. DOM 骨架清单（现有 id，按用途分组）

| 用途 | id |
|---|---|
| 顶栏 | `turn` `tok` `phase` `buildMode` `aiLevel` `oppFaction` `cmdPick` |
| 对手 HUD | `oppName` `oppHp` `oppMax` `oppBar` `oppEnergy` `oppPip` `oppHand` `oppDeck` `oppSupply` |
| 对手分区 | `oppHandN` `oppHandZone` `oppBench` `oppBenchZone` `oppField` `oppFieldZone` |
| 中线 | `vsline` |
| 我方分区 | `myFieldN` `myFieldZone` `pendingRow` `myPendingN` `myPendingZone` `myBenchN` `myBenchZone` `myHandN` `myHandWrap` `myHand` |
| 我方 HUD | `myName` `myHp` `myMax` `myBar` `myEnergy` `myPip` `myDeck` `mySupply` `supplyBar` |
| 动作/提示 | `prompt` `btnAtk` `btnConfirmTgt` `btnConfirmAtk` `btnCancel` `btnPass` |
| 右栏 | `banner` `stackTag` `stackZone` `dialogArea` `log` |
| 牌库抽屉 | `deckBox` `deckSummary` `deckList` |

---

## 3. 前端状态对象（index.html:2627）

```
ui = { mode, attackers, challenges, blockPicks, bpAtk, bpBlk,
       dragUid, dragRole, dropMsg, spell, tgt, supplyTier, failMsg }
```

- `mode`：idle / 选目标 / 摆人 / 格挡配对 等界面模式；
- `attackers` `challenges`：拍 3 阶段玩家已摆上战场的单位 / 决斗目标；
- `blockPicks` `bpAtk` `bpBlk`：拍 5 阶段的格挡配对（含"正在配的那一对"）；
- `dragUid/dragRole`：拖拽中的单位与其身份（军营/战场/格挡者）；
- `spell/tgt`：正在打出的法术与其已选目标；`supplyTier`：军备选项档位；`failMsg`：拒绝理由文案。

---

## 4. UI 函数清单（表现层，2629–3595）

| 函数 | 职责 | 备注 |
|---|---|---|
| `render()` → `_render()` | **总重绘入口**（每次引擎推进后调用） | D2 的主替换点 |
| `renderPips(el,cur,cap)` | 能量点阵 | 对应原型的计费器 |
| `renderCardBacks(el,n)` | 手牌/牌库背面堆叠 | — |
| `renderStack()` | 法术栈 | 对应原型的迷你栈（LIFO + defer 标记） |
| `renderZone(id,units,c,mineZone)` | 战场/军营分区批量渲染 | 对应原型的战轨道 + 军营龛位 |
| `renderPending()` | "待上场"区 | 原型无此区，D2 需决定并入军营或保留 |
| `renderVsline()` | 对位线/威胁提示 | 对应原型的威胁箭头与对撞线 |
| `renderHand(me)` / `miniCard(c)` | 手牌渲染 | 对应原型的全密度手牌 |
| `renderBanner()` | 回合/阶段横幅、胜负提示 | 对应原型的阶段横幅 + 胜负屏 |
| `renderButtons()` | **五个按钮的显隐与文案** | D2 收敛为单颗 The Button |
| `renderSupply()` | 军备值选项牌 | 对应原型的左军备柱 |
| `renderDialog()` | 二选一对话框 | 原型未覆盖，D2 沿用现有样式 |
| `renderDeck()` | 牌库/弃牌堆抽屉 | 原型未覆盖，降级为抽屉 |
| `whyNotPlayable(c)` | 不可出牌的理由 | 原型已对齐（费用/阶段/目标不足） |
| `onCardClick(c)` / `confirmTargets()` | 点牌与选目标 | 原型已有"高亮合法目标" |
| `startAttack()` / `confirmAttack()` / `confirmBlock()` / `cancelMode()` / `doPass()` | 动作入口 | 原型收敛为单按钮 + 拖拽 |
| `startDrag/endDrag/dropToMyField/dropToAttacker/dropToBench/dropToBench/unassignUid/cancelPending/wireDropZone` | 拖拽与放置 | 对应原型的军营↔战场搬运 |
| `assignBlockPair/attOrderOf/blockCtx` | 格挡配对逻辑 | — |
| `mine()/theirs()/cls(p)/facOfCmd(id)/findAnywhere(uid)` | 小工具 | `g.players[g.human]` 之类 |

> ⚠️ 上表"职责"按名称与调用点推断；**每个函数具体读哪些引擎字段（`g.pending.type` / `g.combat.beat` / `p.energy` …）在 D2 开工时逐行核对并补进本表**，不凭印象填。

---

## 5. 交互 → 引擎 API 对照

引擎对外 API 在 `index.html:2226–2310`（禁改段内）：

| 交互 | 绑定位置 | 引擎调用 |
|---|---|---|
| 宣布进攻 | `#btnAtk` onclick | `M.humanDeclare(g)` |
| 确认进攻 | `#btnConfirmAtk` | `confirmAttack()` → `M.aiCommitAttack` / `commitAttack` |
| 确认防守 | `confirmBlock()` | `commitBlock`（api:2267） |
| 过牌 | `#btnPass` | `M.humanPass(g)` |
| 打出手牌 | `onCardClick(c)` | `M.humanPlay(g, uid, targets)`；选目标前用 `M.needTargets(id)` |
| 军备选项牌 | `renderSupply()` | `M.humanPlay`（走 `armInst` 生成的 arm 实例） |
| 换牌 / 检索统帅 | `confirmOpening()` / `chooseOption()` | `M.humanOpening(g, choice)` |
| 二选一对话 | `renderDialog()` | `M.humanChoice(g, idx)` |
| 拖拽摆人 / 格挡配对 | `startDrag` 等 | 先改 `ui.*`，`render()`；提交时走 `commitAttack` / `commitBlock` |

---

## 6. 驱动方式（关键：demo **没有演出层**）

- **引擎推进 → 重绘**：每个玩家动作后走 `after()`（3592）：
  `if (g.winner === null) M.run(g, AI); render();`
  引擎一路同步跑到"需要人类决策"（`g.pending`）为止，然后整体重绘。
- **AI 是同步跑的**（`M.run(g, AI)`），demo 里**没有 setTimeout 驱动的动画时间轴**。
  ⇒ **D2 不是"换 CSS"那么简单**：原型的一整套演出（法术栈入栈/求值、伤害飘字、阵亡翻倒、城门震闪、单位回营、阶段横幅、目标高亮）在 demo 里**没有对应物**，需要在 UI 层新增一层"状态变化 → 时间轴"的调度（D3）。
- **胜负**：引擎算 `g.winner`（`checkWin`），UI 在 `renderBanner()`/`render()` 里呈现；原型已有的独立胜负屏需要在 D2 接上。

---

## 7. `ui_test.js` 依赖与不变量

- 它是 **DOM 桩 + 契约测试**：`getElementById` / `querySelectorAll` 被 stub；文件里明确写着
  「界面若向 `$()` 要过一个 HTML 里没声明的 id → 真浏览器会崩，这里必须失败」
  ⇒ **换皮后新 UI 请求的每个 id 都必须在 HTML 里声明**，否则测试立刻失败（这是好事，等于免费的换皮体检）。
- 它还直接调 `el.ondrop()` / `el.onclick` 覆盖交互路径（如 `assignBlockPair`），并跑 300 局随机 + 变异测试。
  ⇒ D2 若把「5 个按钮 + 拖放」改成「单主按钮 + 拖放」，**必须同步改测试的交互入口**，不能只改 HTML。

---

## 8. 保留 / 替换 / 删除

**保留（禁动）**：三段 SYNC；`after()` 的"引擎推进→重绘"模式；引擎 API 名字与语义。

**替换（表现层整块）**：
1. CSS（7–212）→ 原型的城邦/军营/五轨/案几/号令柱/法术栈样式体系；
2. HTML 骨架（214–326）→ 原型布局：**左城—军营—战场(五轨)—军营—右城**，底部 **左军备柱 / 中案几手牌 / 右号令柱**；
3. 渲染函数 → 按原型生成 DOM（`_render/renderZone/renderHand/renderStack/renderBanner/renderButtons/renderSupply/renderVsline` 等）。

**删除 / 降级**：
- 顶栏四个下拉（`buildMode/aiLevel/oppFaction/cmdPick`）→ 收进 ☰ 菜单或开发视图（原型已定：玩家界面不露内部选项）；
- `#log` 常驻控制台 → 降级为可拉开的战报抽屉；
- `pendingRow`（待上场）→ 并入军营表现。

**新增（原型有、demo 没有）**：
- 演出层：栈条目动画、目标高亮、伤害飘字、阵亡翻倒、城门震闪、**单位往返军营**、阶段横幅、toast；
- 单颗 The Button（替换 `btnAtk/btnConfirmTgt/btnConfirmAtk/btnCancel/btnPass`）；
- 计费器（能量点阵 + 费用宝石联动）、卡牌详情弹窗（右键/ⓘ）、军备牌卡形化。

---

## 9. D2–D5 顺序与验收

| 阶段 | 内容 | 验收 |
|---|---|---|
| **D2 换皮** | 用原型的 CSS + HTML + UI JS 替换 demo 的表现层；`ui` 状态与引擎 API 不动 | `python sync_demo.py --check` 通过；`node ui_test.js` 全绿；现有对局能在新皮下完整跑通 |
| **D3 演出层** | 给"引擎状态变化"加时间轴（栈求值、伤害、阵亡、**回营**、阶段横幅、结算无按钮自动推进） | 一局有节奏、无跳变；与原型观感一致 |
| **D4 测试同步** | `ui_test.js` 的分区不变量从"上下两排"改为"城—营—五轨"；新增断言（军营↔战场往返、栈 LIFO、目标不足灰化、单主按钮状态机） | 300 局随机 + 变异全绿；`--check` 通过 |
| **D5 数据接美术** | 卡图按 `art/<卡ID>.jpg`（原型已确立命名）接入；103 张按优先序补齐；发布（单文件 + Pages + 试玩链接） | 无占位纹；双击即玩；作品集素材更新 |

---

## 10. 本次未改动

`core/engine.js` · `core/ai.js` · `data/slice_v1.js` · `ui_test.js` · `demo/index.html` —— **一行未改**；原型文件保持现状。
