# MUF · 演出 / 动画 / 特效 总表 v1

> **最后更新 2026-10-29** · 盘点对象 = `tools/muf-engine/`（界面 v3.0）
> **这份文件的作用**：把散在两个文件里的全部演出/动画/特效**一次性摊开**，标明「在哪触发 / 由哪个函数驱动 / 参数是多少 / 是否真的接线」。
> 用途①：**改演出时知道动哪里**；②：**招募/作品集答辩时说得出"我做了哪些表现"**；③：**看出还缺什么**。
>
> ⛔ **与本项目其他演出口径的区别**：本表是**现状盘点**（事实记录）；
> `MUF-横版界面规格-v1.md` 是**静态版式蓝图**；`过程记录/MUF-新手教程演出方案-v1.md` 是**教学关的方案**。
> 三者不冲突，本表只回答「现在到底有什么」。

---

## 〇、一句话结论

**MUF 目前有 36 个 CSS 关键帧动画、8 类战斗事件演出、10 个 WebAudio 现场合成音效、5 首 BGM 曲目、1 套 canvas 粒子、1 套鼠标视差，外加约 30 项常驻视觉反馈（光/描边/徽标/渐变）。**
其中 **31 个关键帧在役、3 个从未接线、2 个被后来的声明覆盖**。

演出层的整体哲学（写在源码注释里，是硬约束）：

> **引擎是同步跑完的，所以演出只能"状态差重放"——动作前快照 → 跑 → 按前后差异把动画打在新画面上。⛔ 动画不参与任何判定。**

---

## 一、架构：演出层只有一条管道

```
玩家动作 human(fn, aiDelayMs)            ui_v2.js:645
   │
   ├─ snapState()      ← 动作【之前】的快照（单位 hp/zone/level/slot + 城池 hp + 栈深）   :2130
   │
   ├─ M.run(引擎同步结算)
   │
   ├─ render()         ← 先把【结果】画上屏（位置表是唯一真源）
   │
   ├─ snapState()      ← 动作【之后】的快照
   │
   └─ playEvents(diffEvents(before, after))                                              :2180
         │
         ├─ 按事件类型累加延时（EV_MS 表），逐条 setTimeout
         └─ oneEvent(e)  ← 单事件的视觉 + 音效 + 战报三连                                 :2240
```

**三条铁律（改演出时不可违反）**

| # | 铁律 | 落在哪 |
|---|---|---|
| 1 | ⛔ **动画不参与判定**：不改 `G`、不改 DOM 结构 | `playEvents` 整段包 try/catch，出错静默跳过 |
| 2 | **飞行体是纯装饰副本**：无 `data-uid`、`pointer-events:none`、700ms 自毁 | `flyCardTo` :1516 |
| 3 | **位置表唯一**：`layout()` 是唯一位置表，演出只做"叠一层光/影子"，绝不搬位置 | `layout()` :1056 |

---

## 二、事件时间轴（演出的"节奏器"）

> 位置：`ui_v2.js:2175` `var EV_MS = {...}`
> **这是全项目最重要的一个演出参数**——它决定"连击时每一件事停留多久"。
> 历史：原来统一 70ms/条 ⇒ 5 条动作 0.35 秒闪完，等于没演。现在按"重量"分级。

| 事件 | 时长 | 判据 / 意图 |
|---|---:|---|
| `city` 城池受创 | **480ms** | 最重：要看得见伤害数字 + 震屏收尾 |
| `die` 阵亡 | **420ms** | 次重：翻转 + 碎光要走完 |
| `levelup` 晋升 | **320ms** | 要留时间给"新能力"提示条读完第一眼 |
| `cast` 施法 | **300ms** | 爆光扩散（0.9s 动画，事件间隔短一点更连贯） |
| `move` 移动（上阵/回营） | **260ms** | 配合格子的 arriveIn 光晕 |
| `hurt` 受击 | **170ms** | 人能辨认一次视觉变化的**下限** |
| `heal` 增益 | **170ms** | 同 hurt |
| `spawn` 新单位出现 | **90ms** | 轻：飞行体已经在飞，事件本身不占时间 |
| 默认 | 200ms | 兜底 |

* **慢放模式**（对手回合逐动作）：`evGap()` = `base × 1.9 + random(120)`，并逐条触发 `foeTalk` + 名牌点亮。由 `withThink(ms, fn, true)` 开启，目前只在「宣布进攻 / 结束回合」两条路径上打开（`renderGuide` :1782 / :1784）。
* **上限**：`playEvents` 只播前 **24 条**事件（`ev.slice(0, 24)`），防止极端局面把画面拖住。

---

## 三、战斗演出逐类清单（8 类事件）

> 全部由 `oneEvent(e)` 分发，`ui_v2.js:2240`。**每一行都同时做三件事：视觉 + 音效 + 战报流水**，这是本项目演出的基本单元。

| 事件 | 视觉表现 | 实现 / CSS | 音效 | 备注 |
|---|---|---|---|---|
| **① 受击 hurt** | 单位上方飘 `−N`（红、24px 数字上浮 1s） | `.dmgnum` + `@floatUp` | `hurt` | 战报：「我方/敌方 名称 受到 N 点伤害」 |
| **② 增益 heal** | 飘 `+N`（绿 15px） | `.dmgnum.heal` | — | 2026-10-21 为"统帅 +0/+1 看不见"补的 |
| **③ 阵亡 die** | ① 原位放一圈**金色碎光环**（`.deathRing`，0.5s scale .35→1.5 扩散消散）② 在**卡面尺寸**的格子里叠一张装饰卡走 `dieFlip`（0→-12°→-82° 翻转 + 下沉 + 灰度化） | `@deathRing` / `@dieFlip` | `die` | ⚠️ 格子已空（结算后单位离场）就**跳过翻转**，只留战报记录——曾误挂到整条轨道导致"战场转了一下" |
| **④ 城池受创 city** | ① 城池面板左右抖 `@shake` ② **全屏震屏**（`.stage.shaking`，幅度/时长按剩余血量算）③ **红色暗角** `#dmgVig` 由外往内压 ④ 飘 `−N`（红 30px） | `@shake` / `@screenShake` / `#dmgVig` | `city` | 震辐 `amp = 3 + 9×sev` px，时长 `140 + 220×sev` ms，红晕 alpha `0.16 + 0.66×sev`；`sev = 1 − 剩余血量比例` |
| **⑤ 移动 move** | 目标格子一次**金色内发光呼吸**（`.niche.arrive-slot`，0.55s） | `@arriveIn` | `attack`/`card` | 上阵/回营共用；文案区分「上阵 / 回到军营」 |
| **⑥ 新单位 spawn** | 手牌位置 → 落点的**卡面飞行**（见 §四） | Web Animations API | `attack`/`card` | 2026-10-21 补：新出现的单位原来一条事件都没有 ⇒ 上阵既没声也没动画 |
| **⑦ 晋升 levelup** | **五连演出**（最重的一段，2026-10-27 加强）：① 卡面 `castPopSoft` 金光鼓一下（Lv3 时 1.2s 且加双层金描边）② 飘「Lv N 晋 升 / Lv3 · 满 级」金字 ③ **新能力提示条** `.lvupnote` 从卡下方升起 ④ 战场中央一次**金色爆光** `.castburst`（sepia+hue-rotate 偏金）⑤ 震屏 Lv3=0.55 / 其余=0.3 | `@castPopSoft` `@lvupNote` `@castPop` | `levelup` / `levelup3` | 提示条必须 `position:fixed` 挂 `body`——挂进 `.niche` 会被军营 `overflow:hidden` 裁掉（实测） |
| **⑧ 施法 cast** | 战场中央一次**爆光**（`.castburst`，0.9s，scale .3→1.9 消散） | `@castPop` | `card` | 法术结算统一表现 |

**另外两条不在事件表里的演出：**

* **出牌打击感的起点**：所有玩家动作先 `render()` 把结果画上屏，再 `playEvents` 倒回去讲一遍——**画面永远先于动画**，所以不会出现"点了没反应"。
* **AI 思考延迟**：交出主动权的按钮挂 1.0–2.2s 延迟（见 §六），期间显示"对手思考中"而不是让画面干等。

---

## 四、出牌飞行轨迹

> `captureFly(uid)` :1504 出发 → `flyCardTo(destEl)` :1516 落地。链路：手牌 click → `captureFly` → `human()` → `playEvents` 里收到 `spawn` 事件 → `flyCardTo`。

| 参数 | 值 |
|---|---|
| 时长 / 缓动 | **300ms**，`cubic-bezier(.32,.72,.3,1)`（末段减速，有向 Begrudgingly "落定"感） |
| 轨迹 | 三段 keyframe：起点 → 位移 55% 且**抬高 30px**（抛物线顶点）→ 落点 |
| 缩放 | 从手牌尺寸 → 目标格子尺寸，中途插值 50% |
| 透明度 | 1 → 1 → 0.85（落地微微透，与实卡衔接） |
| 兜底删除 | 700ms 后强制移除 |
| ⛔ 降级 | `prefers-reduced-motion: reduce` 时**直接 return**，不飞 |

* ⚠️ **关键坑（已修）**：必须取 `spawn` 事件里的**新 uid**——手牌那张的 uid 在上场后被引擎换成新实例，拿它找元素会找不到；且只在我方单位（`e.owner === G.human`）时才飞。

---

## 五、音频演出（全部 WebAudio 现场合成，**0 字节素材、0 版权**）

### 5.1 音效：10 个，全部现场合成

> `var SFX = (function(){...})()` :469 · 音源定义 `LIB` :530

| 名 | 触发时机 | 合成配方 |
|---|---|---|
| `click` | **任意按钮点击**（全局委托） | 1180→900Hz square 45ms |
| `card` | 出牌 / 施法 / 上阵到军营 | 1900Hz 带通噪声 70ms + 240→120Hz sine 120ms |
| `attack` | 上阵到战场 | 180→78Hz sawtooth 150ms + 900Hz 噪声 60ms |
| `hurt` | 单位受击 | 700Hz 噪声爆 90ms + 300→140Hz square 100ms |
| `die` | 阵亡 | 540→110Hz triangle 260ms（下滑 = 倒地） |
| `city` | 城池受创 | 92→62Hz sine 380ms（低频闷响）+ 320Hz 噪声 |
| `turn` | 主动权回到玩家 | 880Hz 短点 + 110ms 后 1320Hz（两声＝"该你了"） |
| `result` | 结算屏弹出 | 胜：C-E-G-C 上行四音；负：G-E-C-G 下行四音（每音 130ms 间隔） |
| `levelup` | 晋升 Lv2 | D5-A5-D6 **上行三音**（75ms 间隔）+ 低八度垫 500ms + 2349Hz 金属泛音 |
| `levelup3` | 晋升满级 Lv3 | 四音 + 147Hz 更低地基 900ms + 880/2349Hz 泛音，**尾巴更长** |

**让合成音"不像小游戏"的两条处理**（源码注释明确写了）：

1. **低频垫**：`lowshelf +4dB @200Hz` —— 电子音最缺的是"体重"。
2. **短混响**：`ConvolverNode` + 现场生成的 0.5s 衰减噪声脉冲响应，**干湿比 78:22** —— 给所有声音一个空间。

其他工程细节：同名音 **30ms 节流**（连打三张牌不会变机关枪）；静音时**不建节点**（闸门可察）；首次交互才 `resume()` AudioContext（浏览器策略）。

### 5.2 BGM：5 首，按我方主城邦自动选曲

> `var BGM = (function(){...})()` :385 · 数据 `data/bgm_v1.js`（SYNC 第 4 段，内联 base64）

| key | 城邦 | 来源曲名 |
|---|---|---|
| `cb` | 赤壁 | — |
| `sd` | 沙河王座 | Eclipse Legion (vitalezzz) |
| `gd` | 苍穹神域 | Epic Fight Theme (Tarush Singhal) |
| `mz` | 镜庭 | Heavenly Loop (isaiah658) |
| `home` | 标题 / 回落 | Oriental (Shadowfire452) |

统一处理：64kbps 单声道 44.1kHz · highpass 60Hz · loudnorm −16 LUFS · 20ms 淡入（`make_bgm_js.py` 生成，**不要手改**）。

| 机制 | 参数 |
|---|---|
| 切曲交叉淡出 | **0.8s** `linearRampToValueAtTime` |
| 基准音量 | **0.0275**（2026-10-27 用户"直接砍半"：0.055 → 0.0275） |
| 结算下压 duck | 降到 0.003，2.2s 后淡出 1.2s（让胜负音出来） |
| 循环 | `src.loop = true` |

### 5.3 音量体系

* 单条链路的 `master.gain = 0.5 × mufVolScale()`；BGM 走自己那条 `gainNode`，两条**同时**被一个滑杆缩放。
* 滑杆 0–100，**33 = 基准 1.0**，存 `localStorage['muf_vol']`；拖到 **0 = 全静**（两条都 `setMuted(true)`）。
* 旧静音开关 `localStorage['muf_mute']` 仍兼容。

---

## 六、等待与节奏演出（"对手在思考"这件事被演出出来了）

> `withThink(ms, fn, replaySlow)` :609 · `thinkChip` :635 · `thinkDim` :627

| 组成 | 表现 |
|---|---|
| **右上思考气泡** `#thinkChip` | 对手头像（`avatar-p2`）+ **呼吸金光圈**（`@thinkGlow` 1.6s）+ 文字「对手思考中」+ 三点依次明灭（`@thinkDot`，错峰 .2s/.4s） |
| **按钮置灰** `.thinking-dim` | `grayscale(1) + opacity .45 + pointer-events:none` —— 等待期间的按钮**点了没反应而不是报错** |
| **主按钮文字态** | 「结束回合」→「等待对手…」，回来时还原（LoR 的 Pass→Okay 同思路） |
| **回来时的脉冲** `.mainbtn.attn` | `@attnPulse` 0.8s ×2，金色光圈扩散 —— 告诉玩家"轮到你了" |
| **延迟值** | 宣布进攻/选 1600ms · 交行动 1400ms · 过牌 1000ms · 结束回合 2200ms（**都带 0–50% 抖动**，避免机器般的固定节奏） |
| ⛔ **落点原则**（2026-10-20 改刀） | 延迟挂在「**交出主动权**」的按钮上，**不能**挂在 `advance` 层——否则每次自己出牌都被延迟，变成"一卡一卡" |

**战报双通道**：延迟期间对手的每个动作还会走 `foeTalkFor(e)` → 顶部**对手短语气泡** `#foeTalk`（1.5s 自动收）+ **对手名牌点亮** `.title-mini.foe-glow`（1.1s）。这让"AI 内部那段"不至于完全黑箱。

---

## 七、常驻视觉反馈（非事件驱动，但构成"这游戏有生命"的主力）

> 大部分是纯 CSS，无任何 JS 开销。

### 7.1 战场空间

| 项 | 表现 | 位置 |
|---|---|---|
| 中缝过渡带 | `#battle::before` 左暖（沙河金 22%）→ 中央中性 → 右冷（赤壁青蓝 24%）；`#battle::after` 两侧 inset 接缝光 | `ensureStyles` :2709 |
| 状态光 | `.lane.lead-mine` 金色 inset 光晕 / `.lead-foe` 橙红 —— **只有一方在场 ⇒ 谁的刀会落在谁的城上**（对标 Marvel Snap 设计师自述做法） | `:2729` |
| 轨道底光 | `.lane::after` 低位细横线渐变，让"5 条轨"读得出来 | `:2717` |
| 统一暗角 | `.board` inset 90px 内阴影 —— 保证"这是一个棋盘" | `:2724` |
| 交锋光带 | `.collide` 对方夹的渐变横条 + 两端菱形端点 | demo :147 |
| 来袭箭头 | `.threat-arrow`：未被格挡的来袭者在自己轨道上有一段**呼吸红色箭头**（`@threat` 1.3s） | demo :151 |

### 7.2 单位与卡面

| 项 | 表现 |
|---|---|
| 锁链 | `.cc.chained` 红色 inset 双描边 + 外发光；`.chainbadge` 左下红徽章 |
| 交锋/牧区丝带 | `.ribbon.blk`（绿）/ `.ribbon.city`（红）标这条轨的结果 |
| 决斗指定 | `.cc.challenged` 橙红虚线描边 + 右上角「⚔ 决斗」小字 |
| 已选中目标 | `.cc.picked` 金色实线描边 |
| 可上榜目标 | `.cc.targetable` **蓝色呼吸光**（`@targetPulse` 1.2s） |
| 法术目标（悬停堆栈项） | `.cc.spell-target` 金色呼吸 + 右下**靶心**角标（`@spellTgtPulse` 1.1s） |
| 多目标结算序位 | `.tord` 左上角金色数字圆徽（① ② ③，位置即顺序，数字辅助） |
| 草稿态（已安排上阵/格挡） | `.ghost` + `.buffed` 金色外发光 |
| 升级可用 | 手牌 `.hc.up` 金框 + `.upbar`「升级 · LvN」金条；详情 `.dup` 金底横幅 |
| 统帅进度 | `.cmdprog` 进度条；达成时 `.ok` 变全金 + `@tallyPulse` 搏动 |
| 令牌标记 | `.tally.on` 城池上的徽标缓慢缩放（`@tallyPulse` 2.2s） |
| 城池血条 | `.ghp i::before` width transition .25s；`≤30%` 时面板 `@cityLowPulse` 红色缓慢搏动 |

### 7.3 资源 / 拒绝反馈

| 项 | 表现 |
|---|---|
| 费用不足 | 资源区**同时红闪 + 抖动**（`.cmdmana.short` 红边框 + `@manaShake` ×2），而不是只在屏幕底部弹 toast |
| 非法放置 | 目标整抖动 `@shake` 380ms + 一句人话 toast |
| 军备已用 | `.armusedmark` 半透蒙版「已用」+ 卡片降饱和 |

### 7.4 法术栈可视

`#stackZone.hot` 整体金色 drop-shadow；栈顶项 `.stackicon.first` 更亮的蓝；每个圆牌带 **序位金徽** `.sord`、**费用蓝徽** `.scost`、**速度标签** `.ssp`、**延迟标记** `.sdefer ⏳`、**「▼ 下一个结算」**标签；hover 出详情卡。

---

## 八、屏幕级演出（启动 / 标题 / 选组 / 结算）

### 8.1 首帧加载 `#bootVeil`

纯 CSS 品牌加载态（不依赖任何脚本/图片）：径向渐变底 + 「万界归墟」+ **滑动光条**（`@bvSlide` 1.15s）。首帧渲染完成由 UI 加 `.out` 淡出 0.28s 撤销。
目的：掩盖 4.5–7.3MB 单文件在慢设备上的"什么都没有"时间。

### 8.2 标题屏（"炫技层"，全部 CSS/JS，零新美术）

| # | 演出 | 实现 |
|---|---|---|
| ① | **金色余烬粒子** | `<canvas id="embers">` + **42 个粒子** requestAnimationFrame；各自浮动速度/半径/相位，透明度按 sin 呼吸，带 shadowBlur 6px 金色光晕；飘到顶 recycle 回底部。`jsdom` 下自动跳过（无 canvas 会污染测试） |
| ② | **鼠标视差** | 背景**反向**位移（−10/−7px）、卡片**正向**位移（+6/+4px），`translate3d` |
| ③ | 双半背景 **Ken Burns 缓慢推拉** | `.half.l` `@kbL` 30s / `.half.r` `@kbR` 26s，`infinite alternate`，永不循环对齐 |
| ④ | 中缝**焊接光带** | `.seam` 竖向渐变 + 22px 金色外光 |
| ⑤ | 标题**金属流光** | `.title-logo` 渐变裁字（background-clip:text）+ `@sweep` 9s 左右扫 |
| ⑥ | 卡片 + 按钮**错峰升起** | `@cardRise`：卡 .8s，按钮各 +0.12/0.2/0.28/0.36/0.44/0.5s 延迟 |
| ⑦ | 主按钮**高光扫过** | `.go::after` `@goShimmer` 4.2s |
| ⑧ | **卡带无缝滚动** | `.title-band .tb-track` 双倍 DOM + `@tbMarquee` 465s translateX(−50%)；两端 CSS mask 渐隐；**hover 暂停** |
| ⑨ | 卡片 hover / 按钮 hover | `translateY(-2px) scale(1.02)`，达成袅袅的"可点"暗示 |

### 8.3 VS 选组屏 / 结算屏 / 详情

* **VS 屏**：`.vs-tile` hover 上浮 2px、选中上浮 4px + 金色 inset；开放与否由 `.vs-card.sealed`（问号 + 绿框）表达。
* **结算屏** `#endScreen`：`.fscreen.open` 0.35s 淡入 + `backdrop-filter blur(4px)`；胜=金边金字、负=红边红字（「胜 利」/「城 破」）；同时 `SFX.result` + `BGM.duck()`。
* **详情卡** `.overlay`：`backdrop-filter blur(4px)` 0.72 黑底。

---

## 九、教学演出（2026-10-28 建成的三教程表现层）

| 组件 | 演出 |
|---|---|
| **统帅对话条** `#tutLine` | 48×54 统帅头像 + 台词；**呼吸缩放**（`@tcBreath` 3.2s）+ 整条 **上滑淡入**（`@tcFade` .26s）；浮在引导位上方 10px，`transform:translateX(-50%)` 居中 |
| **步骤高亮** `.tut-glow` | 1.5px 金色 outline + `@tutPulse` 2.2s 呼吸；右上角自动挂**顺序数字** `.tut-num` |
| **大下一步** `#tutBigNext` | 金色胶囊按钮 + `@tutPulse` 1.4s 持续脉冲（催动感） |
| **教学目标横幅** | 走 `banner()`（`@bannerIn` 1.5s） |
| **蜕变三要素卡** `#tutAscCard` | 幕布 `blur(2px)` + `@tcFade` .3s；左 graySalon 前态 → 箭头 → 右侧亮起后态；三行「属性 / 新能力 / 立绘」对照。**配合 §三⑦ 的晋升演出，升级后再弹一次把"三个东西变了"讲清楚** |
| **完成反馈幕** `#tutDoneScreen` | `blur(3px)` 幕布 + `@tcSlide` .3s 卡片滑入；左侧统帅立绘大图（<820px 自动隐藏立绘）+ 「〇〇 完 成」+ 自由模式/返回标题双出口 |
| **退出教学** | toast 一句人话，不弹确认框 |

---

## 十、完整关键帧档案（36 个）

> `✅ 在役 / ⛔ 从未接线 / ⚠️ 被后来的声明覆盖`

### A. 静态 CSS（`tools/muf-engine/demo/index.html`，第 85–624 行）

| 关键帧 | 行 | 作用于 | 状态 |
|---|---:|---|---|
| `tallyPulse` | 93 | `.tally.on` 令牌徽标；**也**给 `.cmdprog.ok` 用 | ✅ |
| `shake` | 95 | `.gate-shake` 城池抖动；`.shake` 非法放置抖动 | ✅ |
| `flash` | 97 | `.gate-flash::after` 城池红闪 | ⛔ **未接线** |
| `dropBreathe` | 124 | `.niche.dropok` 合法落点呼吸 | ✅ |
| `threat` | 154 | `.threat-arrow` 来袭箭头呼吸 | ✅ |
| `targetPulse` | 171 | `.cc.targetable` 可选目标蓝光呼吸 | ✅ |
| `spellTgtPulse` | 181 | `.cc.spell-target` 法术目标金光呼吸 | ✅ |
| `screenShake` | 185 | `.stage.shaking` 全屏震屏（幅度/时长由 CSS 变量驱动） | ✅ |
| `cityLowPulse` | 198 | `.city.lowhp` 低血慢搏动 | ✅ |
| `deathRing` | 205 | `.deathRing` 阵亡碎光环 | ✅ |
| `retreatOut` | 211 | `.cc.retreat` 终局存活单位返回军营 | ⛔ **未接线** |
| `arriveIn` | 213 | `.niche.arrive-slot` 单位到位光晕 | ✅ |
| `floatUp` | 250 | `.dmgnum` 伤害/治疗飘字 | ✅ |
| `dieFlip` | 254 | `.cc.dying` 阵亡翻转+下沉+灰度 | ✅ |
| `castPop` | 262 | `.castburst.go` 施法/晋升爆光 | ✅ |
| `bannerIn` | 272 | `.phasebanner.go` 阶段横幅 | ✅ |
| `kbL` / `kbR` | 286/287 | 标题左右半屏 Ken Burns | ✅ |
| `titleGlow` | 301 | `.title-logo` 呼吸光 | ⚠️ 被第 574 行的 `sweep` 覆盖 |
| `manaShake` | 448 | `.cmdmana.short` 费用不足抖动 | ✅ |
| `seal` | 520 | `.seal.go` 盖印「第 N 拍」 | ⛔ **未接线** |
| `sweep` | 578 | `.title-logo` 金属流光 | ✅ |
| `cardRise` | 583 | `.title-card` + 按钮错峰升起 | ✅ |
| `goShimmer` | 595 | `.title-btns .go::after` 高光扫过 | ✅ |
| `bandFloat` | 599 | `.title-band` 上下浮动 | ⚠️ 被 `tbMarquee` 覆盖 |
| `bvSlide` | 623 | `#bootVeil .bv-bar i` 加载光条 | ✅ |

### B. 运行时注入（`tools/muf-engine/ui/ui_v2.js` 的 `ensureStyles()`，第 2399 行起）

| 关键帧 | 行 | 作用于 | 状态 |
|---|---:|---|---|
| `thinkGlow` | 2452 | `#thinkChip .tav` 对手头像呼吸金圈 | ✅ |
| `thinkDot` | 2456 | `.think-dots i` 思考三点错峰明灭 | ✅ |
| `attnPulse` | 2458 | `.mainbtn.attn` 主动权回来时的脉冲 | ✅ |
| `tbMarquee` | 2506 | `.title-band .tb-track` 卡带无缝滚动（465s） | ✅ |
| `lvupNote` | 2514 | `.lvupnote` 晋升新能力提示条升起 | ✅ |
| `castPopSoft` | 2515 | `.cc.promote` / `.promote3` 晋升卡面鼓一下 | ✅ |
| `tutPulse` | 2520 | `.tut-glow` 教学高亮 + `#tutBigNext` | ✅ |
| `tcFade` | 2599 | 教学对话条 / 蜕变卡淡入 | ✅ |
| `tcSlide` | 2605 | `#tutDoneScreen .td-card` 完成幕滑入 | ✅ |
| `tcBreath` | 2606 | `.tut-coach .tc-ava` 统帅头像呼吸 | ✅ |

> ⚠️ **跨文件依赖**：`.cmdprog.ok` 用的是 A 区的 `tallyPulse`，却在 B 区（ui_v2）里被引用。
> **改 A 区的 keyframes 之前先确认 B 区没人引用它。**

### C. 无障碍降级（已实现）

```css
@media (prefers-reduced-motion: reduce) {
  .half.l,.half.r,.title-logo,.title-btns .go::after,.title-band,
  .title-card,.title-btns button { animation:none!important }
  .title-band .tb-track { animation:none }
  #bootVeil .bv-bar i { animation:none;width:100%;opacity:.5 }
}
```
外加 `flyCardTo()` 里的 JS 级判断——**两套保险**。只对开幕/标题生效；**战斗内的**,尚未做 reduced-motion 回落（见 §十二）。

---

## 十一、改演出要去哪里（维护入口）

| 想改的东西 | 文件 | 位置 |
|---|---|---|
| **战斗事件演出**（新增一类事件、改时长） | `ui/ui_v2.js` | `EV_MS` :2175 · `diffEvents` :2144 · `oneEvent` :2240 |
| **震屏/红晕的强度** | `ui/ui_v2.js` | `shakeScreen` :1548（amp/dur/vig 三个公式在同一处） |
| **飞行轨迹** | `ui/ui_v2.js` | `flyCardTo` :1516 |
| **音效配方** | `ui/ui_v2.js` | `LIB` :530 + `tone()` :503 / `noise()` :514 两个合成原语 |
| **混音/空间感** | `ui/ui_v2.js` | `AC()` :474（lowshelf +4dB / convolver 78:22 在这里） |
| **BGM 曲目 / 音量 / duck** | `ui/ui_v2.js` | `BGM` :385（VOL / DUCK 两常量）· 音频本体 `data/bgm_v1.js` ← 由 `make_bgm_js.py` 生成 |
| **新增运行时 CSS**（推荐放这里） | `ui/ui_v2.js` | `ensureStyles()` :2399（一个字符串数组，`#mufUiExtra`） |
| **静态版式 / 开幕关键帧** | `demo/index.html` | `<style>` 第 85–624 行 + bootVeil 615–625 |
| **思考节奏 / 延迟毫秒数** | `ui/ui_v2.js` | `withThink` :609 · 调用处的 1600/1400/1000/2200 |
| **教学演出** | `ui/ui_v2.js` | `tutApplyControls` :4384 · `tutAscCardShow` :4467 · `tutDoneShow` :4502 |

> ⛔ **构建顺序铁律**：改 `ui_v2.js` 后必须 `splice_ui_v2.py → sync_demo.py → inline_art.py`，改 `demo/index.html` 的静态 CSS 也要**重新 build dist**。
> ⚠️ **`splice_ui_v2.py` 只替换最后一段 `<script>`**——静态 CSS 只存在于 `demo/index.html` 里，**没有第二份源**，删了就没了。

---

## 十二、现状盘点：缺口与已知限制

> 🔗 **2026-10-29 二审**：本章之外另有**五项硬性发现**——① UI 事件串序 ≠ 引擎规则结算序（因果倒置）；② 军备 `aiDelayMs=900` 是从未生效的死通道；③ 战斗结算 34% 时长被无动画的 `move` 占用；④ `attack` 音效从未在攻击时响过；⑤ 确认防守无延迟。
> 全部带行号支撑、含可交互时间轴演示 → **`过程记录/MUF-演出优化方案集-v1.html` §1**。

### 12.0 二审增补（2026-10-29，按严重度排序）

| # | 发现 | 位置 | 后果 |
|---|---|---|---|
| **S1** | **UI 事件串序与引擎结算顺序不一致，且因果倒置**。`snapState` 按「我军营→我战场→敌营→敌战场」插入，`diffEvents` 单趟遍历 ⇒ 玩家先看到自己单位回家，再看到敌人倒下，最后才看到城池掉血。而引擎是「伤害→攻城→回营」。 | `ui_v2.js:2132 / :2144` vs `engine.js:1855` | 战斗读不出因果；**先制段 / 普通段完全不可见** |
| **S2** | **军备的 900ms 思考延迟是死代码**。<code>aiDelayMs=900</code> 传了，但 <code>advance():586</code> 要求 <code>G.active !== G.human</code> 才算 wait，而用军备恒在己方行动环节 ⇒ wait 恒为 0。 | `ui_v2.js:1489 / :4701 / :586` | 语法/类型/调用日志全部正常，只有运行时恒等于 0 —— **任何测试都发现不了** |
| **S3** | **战斗结算约 34% 时长被无动画的 `move` 占用**（3 打 2 +1 穿城：780ms / 2270ms）。而该处的 `@retreatOut` 从未接线。 | `EV_MS.move=260` × N | 高潮的三分之一是空隙 |
| **S4** | **`attack` 音效从未在攻击时播放**。<code>move</code> 事件里是按「走到战场」播 attack；战斗中单位是「战场→军营」，播的是 <code>card</code> ⇒ 真实战斗只有 hurt/die 两种声音。 | `ui_v2.js:2247` | 刀刀见血的对砍，听感＝中了一发法术 |
| **S5** | **确认防守（战斗结算）没有任何思考延迟**，是全架构唯一「交出主动权却零停顿」的入口；教学模式下 <code>withThink</code> 更被整体短路（延迟归 0）。 | `ui_v2.js:1730 / :612` | 情绪最高点无预备拍；新手学到的节奏与真实对局不是一回事 |

### 12.1 从未接线的资产（3 个）

| 资产 | 原本的意图 | 现状 |
|---|---|---|
| `.seal.go` / `@seal` | 「第 N 拍」盖印 ∪ 阶段切换的仪式感 | CSS 完好，**JS 里一次没调用**（注意别和 VS 屏的 `.vs-card.sealed` 混淆，那是另一回事） |
| `.cc.retreat` / `@retreatOut` | §7.3 第 9 步：战斗结束后存活单位各自动画返回军营 | 未接线；现在是渲染重绘时"直接出现在军营"，没有过渡 |
| `.gate-flash` / `@flash` | 城池受击瞬间的一记径向红光 | 被 `gate-shake` + `#dmgVig` 取代，但 CSS 没删 |

另外 **两条残留 CSS**（已放弃的设计，无 JS 引用）：`.infoico`（悬浮 ⓘ 按钮）、`.speedtag`（法术速度徽章）、`.lane-hot`（选格位期间的轨道聚焦态）。

### 12.2 已知限制（写死在源码注释里的）

1. **AI 内部结算不可见**：AI 决策过程没有逐步演出，只能靠战报抽屉补。
2. **技能类法术栈项不显示目标**：火攻 / 攻击时 / 织镜 / 格挡时这类**入栈时没有 `targets`**（目标在闭包里），因此不显示目标也不留序位徽标。
3. **事件上限 24 条**：极端连锁超过 24 条的尾部不播动画（但战报流水全留）。
4. **`:has()` 依赖**：`body:has(... .open) #menuBtn{visibility:hidden}` 等用了 CSS `:has()`，旧浏览器（2023 年前）不支持 ⇒ 会退化成"看得见点不动"。
5. **战斗内无 reduced-motion 回落**：只在开幕/标题层做了降级。

### 12.3 目前**没有**的演出（若要往"更有打击感"走，候选在这里）

| 缺口 | 说明 |
|---|---|
| 攻击/格挡的**位移冲撞** | 现在是"玩家值与特效同步变化"，没有单位撞上去再弹回的动作 |
| 抽牌 / 洗牌动画 | 抽牌是"卡直接出现在手上" |
| 卡面 3D hover / 翻牌 | 只有 2D 上浮 + 缩放 |
| **相机语义**（聚焦/推近/切镜） | 完全没有——日军级的差异在这儿 |
| 胜负处的满屏演出 | 只有静态卡 + jingle；没有"推界"级别的收尾 |
| 逐张布阵 / 逐个结算的**手动快进/减速开关** | 慢放只为一个隐式一次性 flag（`ui.slowReplay`）服务，玩家不可控 |

---

## 十三、速查卡（对外讲时用）

> **演出做了什么（一句话版）**
> ① **事件时间轴**：8 类战斗事件按"轻重"给 90–480ms 不等的停留，而不是统一步伐；
> ② **震屏与红晕**：城池受创时全屏抖动 + 暗角压红，且**越低血越强**；
> ③ **出牌飞行**：300ms 抛物线贝塞尔飞行体，纯装饰、不参与判定；
> ④ **晋升五连**：金光 + 浮字 + 新能力条 + 中央爆光 + 震屏；
> ⑤ **对手思考具象化**：头像呼吸 + 三点 + 按钮置灰 + 主按钮文字态 + 回来时脉冲 + 短语气泡；
> ⑥ **纯合成音频**：10 音效全用 WebAudio 现场振荡/噪声/卷积混响合成，0 字节素材；5 首 BGM 随城邦切换；
> ⑦ **开幕炫技层**：canvas 粒子 + 鼠标视差 + Ken Burns + 金属流光 + 错峰升起 + 卡带无缝滚动。
