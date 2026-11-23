# MUF · 可执行「去网页味」清单 v1

> **建立**：2026-11-20
> **来源**：通读 `awesome-gamedev-agent-skills` 的 4 份 discipline skill + 4 份 references 后，逐条对照 MUF 源码与既有规范筛出来的。
> **定位**：只动**演出层与样式层**。不改规则、不改数值、不碰引擎判定。所有条目都落在「演出 = 引擎状态差重放，动画不参与判定」这条铁律内（⚠️ 2026-11-21 起铁律改为「消费引擎事件流」见 `MUF-演出事件流-架构与约束-v1.md`；本清单条目不受影响）。
> **读法**：§二 是照着做的清单；§三 是读透之后**明确不采纳**的建议（同样重要，省得下次再被通用建议带偏）。

---

## 〇、一句话诊断

MUF 的**静态美术已经到位**（常规 103/103 + 军备 12/12，调子 v2 已定稿，G3 闸门有分档）。"网页味 / 文档味"的根因不在卡面画得不好，而在 `create-game-assets/references/art-direction.md` 的十轴里，**motion（运动性格）与 camera（镜头）两轴从未写进规范**，于是画面做出来是静态插画 + 网页布局，一动起来就像文档。

四份 skill 里真正能补这两轴的，是 `camera-systems`（镜头语言）、`game-feel`（反馈分级与缓动）、`game-ui-ux`（焦点与可达性）；`create-game-assets` 的价值在于提供"十轴系统"这把尺子，而不是它的生成管线。

---

## 一、来源与采纳对照

| 文档 | 拿来什么 | 不拿来什么 |
|---|---|---|
| `game-feel/SKILL.md` + `feedback-recipes.md` | trauma² 震屏模型、tier 分级、缓动曲线选择表、数字弹出随机漂移、reduce-flash 的 WCAG 2.3.1 上限 | 引擎代码示例（Godot/Unity 全部不适用） |
| `camera-systems/SKILL.md` + `follow-and-framing.md` | 「shake 与 focus 分层、shake 最后加」、cinematic blend 用 ease-in-out、硬切时重置平滑状态、clamp 视野而非中心 | 跟随/死区/look-ahead（卡牌游戏无跟随目标）、引擎相机 rig |
| `game-ui-ux/SKILL.md` + `layout-and-flow.md` | 焦点初始落点、焦点样式区别于 hover、模态焦点陷阱、4.5:1 对比度、spatial UI 的屏幕边缘钳制 | anchor/容器/缩放策略（违反 `layout()` 唯一位置表）、每帧轮询禁令（MUF 是全量 render，不是轮询） |
| `create-game-assets/SKILL.md` + `art-direction.md` | 十轴视觉系统（用来补 motion / camera 两轴）、三距离评估（thumbnail / working / context）、visual target 是"契约不是灵感" | 资产生成管线、α/切片/许可证清单（美术 115/115 已齐，无新资产需求） |

---

## 二、清单（按杠杆排序）

### P0-1 · 相机分层 + 语义推镜 —— 杠杆最大

**为什么像网页**：演出总表 §12.3（`MUF-演出与特效总表-v1.md:435`）登记「相机语义完全没有——日军级的差异在这儿」。现在所有动作都在同一个固定视口里发生，没有任何"镜头在注意谁"的表达。

**skill 依据**：`camera-systems` 的 shake hook（`:113-123`）明确要求「先做平滑/聚焦，最后叠加 shake 偏移」；gotcha（`:152`）写「shake 写进跟随目标会让两者互相打架」。`follow-and-framing.md` §6 要求 cinematic blend 用 ease-in-out，硬切时重置平滑状态。

**MUF 改哪里**：
- 震屏源 `ui_v2.js:2883-2902` `shakeScreen()`；CSS keyframes 在 `demo/index.html:184-191` `.stage.shaking` / `@keyframes screenShake`
- 聚焦目标：出牌落点、城池受创方、胜负结算。取元素用现有 `elByUid(uid)`（`ui_v2.js:4005`），**不要新写几何测量**（铁律：界面交互零几何测量）

**怎么改（低风险方案，推荐）**：
1. 不动 DOM 结构。`#stage` 的 focus 与 shake **在时间上错开**：一段 focus 推镜期间不触发 `shakeScreen()`，城池受创的 shake 结束后再恢复 focus。
2. focus 用 `.stage` 的独立 CSS 变量组 `--cam-x / --cam-y / --cam-z`，与 `@screenShake` 的 `--shake-*` 分开；transform 合成顺序固定为 `translate(cam) scale(cam) translate(shake)`。
3. 推镜幅度上限 `scale ≤ 1.06`、位移 ≤ 24px —— 防止把 5 槽战场切出视野（skill 的 "clamp the view, not the center"）。
4. 事件进 `oneEvent()`（`ui_v2.js:4113`）分支，走 `EV_MS`（`:4011`）时长，不新建并行时间轴。

**铁律**：`layout()` 是唯一位置表，focus 只叠视觉层，**绝不搬位置**；动画不参与判定。
**闸门**：现有 `probe_ux` 震屏断言在 `probe_ux.js:599-637`（带 hi/lo 对照组）——改完必须仍绿；新增 1 条断言"推镜期间 `--cam-z > 1` 且 UI 命中点不偏移"，并做反证。
**风险**：中。若改 DOM 分层结构，`layout()` 定位上下文会变，**不建议**；坚持变量合成方案。

---

### P0-2 · 抽牌 / 洗牌演出 —— 体感最直接

**为什么像网页**：手牌"凭空多一张"是最典型的网页 DOM 更新感。演出总表 §12.4 第 1 项（`MUF-演出与特效总表-v1.md:447`）已登记，标注风险低。

**skill 依据**：`feedback-recipes.md` §2 缓动表 —— pop 用 overshoot（`cubic-bezier(.34,1.56,.64,1)`），settle 用 ease-out；§3 anticipation & follow-through 读作重量。

**MUF 改哪里**：`ui_v2.js:2699-2732` `renderHand()`。它每次 `innerHTML` 全量重建（`:2701`），所以**必须在重建之后**给新卡加动画 class，不能加在重建前。

**怎么改**：
1. 模块级存 `_lastHandUids`；在 `:2701` 之后对新出现的 uid 集合加 `.drawin`。
2. 动画用 WAAPI 或 CSS：`牌背从下方 40px + scale(.9) + opacity 0` → overshoot 落位 → 回到 scale(1)，时长 220–280ms。
3. 不新增 `draw` 事件、不动 `diffEvents()`（`:3973`）——按演出总表的判断做 uid 差集即可。
4. reduced-motion 时直接跳过（接 P0-3）。

**铁律**：演出期不重建 DOM（`U55`）——本条只在既有 render 内加 class，不改结构，安全。
**闸门**：新增 1 条 `probe_ux` 断言"新抽到的 `.hc` 带 `.drawin` 且 300ms 后 class 被清"，反证 = 注释掉差集计算后必须变红。
**风险**：低。

---

### P0-3 · 战斗内 reduced-motion 回落 —— 已登记的真缺口

**为什么像网页 / 有风险**：演出总表 §12.2 第 5 项（`MUF-演出与特效总表-v1.md:426`）标「仍成立 —— 真缺口」。源码核对：reduced-motion 只散落在 4 处（`:2823` flyCardTo、`:4471` 标题、`:4834` `.cf`、`:7371`），**战斗内的震屏 / 红晕 / 爆光 / 粒子没有任何降级**。

**skill 依据**：`game-feel` gotcha（`:160-161`）给出 WCAG 2.3.1 硬上限：大面积闪光 ≤ 3 次/秒；`feedback-recipes.md` §4 要求 reduce-shake / reduce-flash / reduce-camera-motion 三个开关。

**MUF 改哪里**：样式注入区（`ui_v2.js:4471` 附近已有同类规则）+ `shakeScreen()`（`:2883`）。

**怎么改**：
1. 加一条全局 `@media (prefers-reduced-motion:reduce)`：关掉 `.stage.shaking`、`#dmgVig` 的动画/过渡、`.castburst`、canvas 粒子、震屏。
2. **保留颜色与数字变化** —— 伤害数字是信息不是装饰，关掉就"降级后看不懂"了。
3. `shakeScreen()` 入口加 `matchMedia` 守卫，直接不触发（和 `:2823` 的写法一致）。
4. flash 频率自查：现有 `.castburst` 0.9s / 事件最短 170ms，连击时可能超过 3 次/秒，降级路径必须把它换成静态 tint。

**闸门**：新增 1 条 `probe_ux` 断言（Playwright `emulateMedia({reducedMotion:'reduce'})`）：震屏不触发、**但伤害数字仍更新**；对照组 = 正常模式下同样事件必须震。
**风险**：低。

---

### P1-4 · 数字弹出漂移 + 命中白闪 —— 便宜且高辨识

**skill 依据**：`feedback-recipes.md` §3 —— number pop 要"randomize horizontal drift so stacked hits fan out"；flash "tint white for 1–3 frames … cheap, hugely legible"。

**MUF 改哪里**：`.dmgnum` 分档样式 `ui_v2.js:4480-4489`，创建点 `ui_v2.js:7209` 附近；`.castburst.hit` 在 `:4498`。

**怎么改**：
1. 给 `.dmgnum` 加 `--dx`（±8–18px 随机），`@floatUp` keyframes 里加 `translateX(var(--dx))` —— 多段伤害不再叠成一坨。
2. 命中单位加 1–3 帧白 tint（WAAPI 直接改 `filter`，不要改卡面 DOM 结构）。
3. 缓动按 P1-5 的表走：飘字 pop 用 overshoot，消散用 ease-out。

**铁律**：⛔ 飘字统一挂 `document.body` + `position:fixed`（`ui_v2.js:3955` 注释、台账 #47 / U36），挂 `.niche` 会被 `overflow:hidden` 裁。**别拿暂停截图判定可见性**（`:3957` 改判留痕）。
**闸门**：复用 `U36` 的命中测试 + 新增"多段伤害数字水平坐标不全相同"断言。
**风险**：低。

---

### P1-5 · 反馈分级表 + 缓动曲线表 —— 让全游戏反馈成比例

**skill 依据**：`game-feel` workflow 第 2 步 —— 每个事件分 tier，统一从 `feedback(tier, pos)` 触发，"the whole game stays proportional"；`feedback-recipes.md` §2 是缓动选择表。

**MUF 现状**：`EV_MS`（`ui_v2.js:4011`）是**时长**分级，不是**强度**分级；每类事件各自写自己的表现，没有统一入口。

**怎么改**：
1. 新建 `FEEDBACK = { light:{...}, medium:{...}, heavy:{...} }`，每档规定 trauma 增量 / 粒子数 / 是否 flash / 是否推镜 / 时长。
2. 现有事件映射：hurt / heal / buff / spawn → light；move / cast / die → medium；city / levelup(Lv3) → heavy。
3. 缓动统一：pop = overshoot，settle = ease-out，anticipation = ease-in，镜头 = ease-in-out。把散落的 `ease` 逐步收敛到这张表。
4. **不要一次全替换** —— 先迁 2–3 类事件，跑闸门确认没回归再继续。

**闸门**：`card_test` 165/165 + `probe_ux` 全绿；每条迁移做反证。
**风险**：中（面广，但每步很小）。

---

### P1-6 · Trauma² 震屏改造 —— 效果强，但动到已覆盖断言

**skill 依据**：`game-feel` 的 trauma 模型（`SKILL.md:58-89`）：事件**累加** trauma、线性衰减、实际抖动 = `trauma²`，用**真实时间**衰减；`feedback-recipes.md` §1 给了噪声采样公式（分层正弦，绝不用每帧 `rand()`）。

**MUF 现状**：`shakeScreen(sev)`（`:2883`）是**线性直通** `amp = 3 + 9×sev`。轻击 `sev=0.16` 也有 4.4px 抖动 —— 正是 skill gotcha `:156-157` 警告的 "over-juicing routine actions … hides real impacts"。

**怎么改**：`trauma = min(1, trauma + add)`；`shake = trauma²`；rAF 按真实时间衰减 `decay 1.0–1.5/s`；用 `0.6·sin(11t+s) + 0.4·sin(23t+2s)` 驱动位移。
**⚠️ 顺序依赖**：必须在 P0-1（分层）和 P0-3（降级）都落地后再做。

**闸门**：`probe_ux.js:599-637` 的震屏断言依赖 `--shake-amp` 与 `.shaking` class 和 hi/lo 对照组 —— **改造时同步更新断言，且保留 hi > lo 的对照**。新增断言"轻击抖动 < 重击抖动 × 0.4"和"trauma 在 1/decay 秒内归零"。
**风险**：中高（动了已有断言覆盖的行为，必须带对照组重测）。

---

### P1-7 · 把 motion / camera 两轴写进视觉契约 —— 治本的元动作

**skill 依据**：`art-direction.md` §"Describe a system, not a mood word" 的十轴表，以及 §"visual target is a contract, not inspiration"。MUF 现有的调子 v2（"魔戒式电影感：体积光穿雾、暗部抬亮、低饱和莫兰迪"）是 **mood word**，不是可观测约束 —— skill 明确说要翻译成具体属性。

**怎么改**：在 `05-阵营与决策/` 补一份"MUF 动态视觉契约"（或作为现有视觉主题文档的追加章节），只写两轴：
- **Motion**：snappy / weighty 的选择；形变幅度上限；回弹曲线；事件间隔下限（现有 170ms 可入契约）
- **Camera**：正交无透视；推镜上限 scale ≤ 1.06；聚焦阈值；位移上限；硬切重置规则

**验收**：以后任何人改演出，先对照这两轴再动手。
**风险**：低（纯文档）。

---

### P2-8 · 补一张"整屏 visual target" —— 从单图验收升级到上下文验收

**skill 依据**：`art-direction.md` §"Evaluate at three distances" —— thumbnail / working / **context**，最后一条是"资产放在真实游戏截图里，带光照、特效、UI 和邻居一起看"。

**MUF 现状**：`MUF-美术验收标准-v1.md` 与 G3 闸门做的是单图检查（笔触比、色温分档）。缺的是"放进真实战斗画面"的整屏对照。

**怎么改**：固定一张标准战斗整屏截图（同一局面、同一卡组、同一分辨率）作为 baseline；每次动样式后出同局面截图并排对照。仅作人工判断，不新增自动闸门。
**风险**：低。

---

### P2-9 · 键盘焦点可达（可选加分）

**skill 依据**：`game-ui-ux` workflow 第 5 步 + `layout-and-flow.md` §3：每个屏幕打开时有初始焦点、焦点样式区别于 hover、模态内焦点陷阱、鼠标移动不清除焦点。

**MUF 现状**：交互是 HTML5 拖放 + 点击两条路径（铁律）；键盘路径没有。作品集场景里鼠标是主路径，但答辩时"键盘也能玩"是可见的完成度信号。

**怎么改**：作为**第三条路径**补，不破坏现有两条；优先给 `#benchPick` 七选一和主行动按钮加焦点样式与初始焦点。
**闸门**：`ui_test` + `probe_ux` 不回退。
**风险**：低，但**收益也低，建议排最后**。

---

## 三、读透后明确不采纳的建议

| skill 建议 | 不采纳的理由 |
|---|---|
| **hit-stop / time_scale 冻结**（game-feel 核心模式） | MUF 是回合制，`EV_MS` 事件时间轴已经承担节拍器角色。引入冻结会与 `withThink` / `renderLock` 打架，且**违反"动画不参与判定"**。只借用它的 trauma 与分级，不借冻结。 |
| **事件订阅式 HUD**（game-ui-ux） | MUF 是状态变更后全量 `render()`，不是每帧轮询 —— skill 批评的问题不存在。全量重建另有 U55 看门狗保护，不要改成订阅。 |
| **anchor / 容器 / 参考分辨率缩放**（game-ui-ux 主体） | 直接违反 `layout()` 是唯一位置表的铁律。手机竖屏兜底如果要改，也只能在 layout() 内改。 |
| **相机跟随 / 死区 / look-ahead**（camera-systems 主体） | 卡牌战场固定 5 槽 + 7 槽，全在视野内，没有跟随目标。只取它的 blend / 分层 / clamp 思想。 |
| **资产生成与规范化管线**（create-game-assets 主体） | 美术 115/115 已齐，G3 闸门已有分档。无新资产需求，引入管线只会增加漂移面。 |
| **gamepad 全量可达**（game-ui-ux） | 网页作品集场景价值低，排 P2 之后，当前不做。 |

---

## 四、推荐实施顺序

> ⚠️ 与 §二 的**杠杆排序**不同，这里按**风险从低到高**排：先做低风险项建立信心，把动到已有断言的 trauma 改造放最后。

```
P0-3  reduced-motion 降级   ← 风险最低，先建立信心
  ↓
P0-2  抽牌演出              ← 体感最直接，纯 UI
  ↓
P0-1  相机分层 + 语义推镜    ← 杠杆最大，变量合成方案
  ↓
P1-4  数字漂移 + 白闪
  ↓
P1-5  反馈分级表 + 缓动表
  ↓
P1-6  Trauma² 震屏           ← 动到已覆盖断言，放最后
  ↓
P1-7  动态视觉契约（文档）
  ↓
P2-8 / P2-9（可选）
```

**每一条完成后的固定动作**：跑闸门 → 做反证（种回 bug 必须变红）→ **当轮回来改 `MUF-演出与特效总表-v1.md` §12.3 / §12.4**（这份表吃过一次亏：10-29 的 5 条结论 10-30 就作废却还挂着当现状）。

---

## 五、动手前的三个提醒

1. **行号会腐烂**。演出总表 §2（`MUF-演出与特效总表-v1.md:59`）写 `EV_MS` 在 `ui_v2.js:2175`，实际在 **`:4011`**（2026-11-20 核对）。本清单的行号同样只在今天有效，改之前先 grep。
2. **改 demo 三步缺一不可**：`splice_ui_v2.py` → `sync_demo.py` → **`inline_art.py`（必须最后）**。改完用 `sync_demo.py --check`（校验 6/6 段，含界面块）确认无漂移。反证结束**必须同时还原源码和 `demo/index.html`**。
3. **闸门要串行跑**：`probe_ux` / `probe_tutorial` / `ui_stress` 并发会互相干扰，产生假红。新断言判据落在玩家可见层（祖先链可见性 / `elementFromPoint` / 可见文本），只看 class 必假绿。
