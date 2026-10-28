# MUF · 音乐主题 v1（大厅 / 对战 BGM 设计总谱）

> **来源**：调性从 `MUF-美术调子 v2`（魔戒式电影感）直接翻译；四城配器从 `MUF-四城视觉主题-v1.md` 的「光型 / 介质 / 材质」翻译，**不改任何机制**。
> **纪律**：和视觉一样，**音色是阵营的唯一识别**；一城只用一套音色词汇，不许串（沙河不出现玻璃琴、镜庭不出现石磬）。
> **现状**：demo **零音频**（`KNOWN_ISSUES` #7），本文是「要做音乐」的第一份规格。

---

## 〇 · 总原则

1. **MUF 是思考型卡牌，不是动作游戏**。音乐不许催人、不许盖住思考。**史诗感来自体量，不来自音量**。
2. **不写"史诗管弦"**。`epic orchestral` 这类词会得到漫威式铜管砸点 + 军鼓齐奏——那是动作游戏的语言，放在卡牌对战里会让人烦躁。要写 `sparse, restrained, sustained`。
3. **一首歌的四条音轨 ≠ 四首歌**。对战自适应靠分层静音，不靠切歌（切歌必爆点）。
4. **必须有循环点**（loop point），不是"放完重播"。AI 生成的曲子默认有头有尾，落地前必须重做循环。
5. **无人声歌词**。允许无词哼鸣（vocalise）当音色用。

---

## 一 · 调性总谱（从美术调子 v2 翻译）

| 美术语言 | 音乐语言 |
|---|---|
| 体积光穿雾穿尘 | **长混响**（3–5s tail）+ **层次感**，不是干声贴脸 |
| 暗部抬亮有层次 | 低音**有内容**（不空、不轰）、中频不塌 |
| 低饱和莫兰迪调色 | **和声不堆叠**（3 音以内）、避免大七和弦的甜 |
| 哑光材质 | 音色**去锐度**（无金属高频、无齿音） |
| 中远景、人物占 1/4 | 主奏**不突出**，像远处传来的，混在环境里 |
| 忌死黑 / 硬边单主光 | 忌低频轰炸 / 忌单一音色贯穿 |

---

## 二 · 大厅 BGM（Home / VS 舞台）

| 项 | 规格 |
|---|---|
| **功能** | 玩家可能停留很久（选预组、翻图鉴、编辑卡组）→ **可长听不烦** |
| **BPM** | **60–70**，无鼓，或极轻的心跳式低频脉冲（每 2 小节一次） |
| **调式** | 跨四城的中立版：**A 爱奥利亚 / D 多利亚**，避免明显地域色彩 |
| **结构** | **Ambient 层叠式**：无旋律高潮，靠 4 层依次进场、依次退出，**周期 2.5–3 分钟** |
| **四层** | ① drone 低鸣（贯穿）② 稀疏单音拨弦（每 8–12 秒一个音）③ 远处钟/磬 ④ 空气噪声/无词哼鸣 |
| **情绪** | 不是"战斗前"，是**议事厅 / 观星台**——悬而未决 |
| **时长** | 循环段 90 秒（层叠周期 ×2 可听 3 分钟不重复感） |

> 关键判断：大厅曲**不能有记忆点太强的旋律**。玩家一天听 10 次会烦。要的是"氛围"，不是"主题曲"。

---

## 三 · 对战 BGM（四层自适应）

BPM **90–100**（不是 140 —— 快节奏会压迫决策，让人乱出牌）。

| 层 | 内容 | 何时入场 |
|---|---|---|
| **L0 基底** | drone + 环境噪声 + 心跳低频（贯穿全场，**永不离场**） | 开局即响 |
| **L1 脉动** | 闷鼓/低音拨弦 4/4 脉冲（极简，无 fill） | 开局 |
| **L2 中局** | 主奏旋律碎片（短动机，2–4 小节，重复不发展） | 任一方城池 < 20 时 |
| **L3 压境** | 铜管/弦乐长音、力度 +6dB、加一层高频 | 任一方城池 < 10 或进入决胜 |
| **结算** | 独立短曲 8–12 秒（胜 / 败两版） | 城池归零 |

- **单层循环长度 60–90 秒**，四层共用同一 BPM 与调性 → 可任意叠。
- **切换方式**：gain 节点 1.5s 线性 ramp（淡入淡出），**绝不**硬切。

---

## 四 · 四城音色总谱（核心）

| 城邦 | 视觉介质 | **音乐介质** | 调式 | 主奏音色 | 低频处理 |
|---|---|---|---|---|---|
| **沙河**（不朽的石） | 沙尘、斜光穿尘 | **石与干沙** | **弗里吉亚**（含小二度，沉重不移） | 石磬、太鼓、乌德琴、低沉男声无词吟诵 | 极重、几乎静止的持续低音 |
| **苍穹**（神的试炼场） | 高空气流、天光 | **金属与风** | **多利亚**（明亮带忧郁） | 里拉琴、青铜号角、定音鼓、远处合唱 | 干净、开阔、长回响 |
| **赤壁**（雾中的火） | 江雾、铁索 | **水与铁** | **羽调五声**（中国风但不"国潮"） | 古琴、箫、铁链摩擦、闷鼓、极轻火裂声 | 湿、闷——低频被雾吃掉（低通 200Hz） |
| **镜庭**（千重之镜） | 反射、裂纹、重影 | **反射与错位** | **减音阶 / 全音阶**（对称，无归属感） | 玻璃琴、竖琴泛音、倒放钢琴、微分音弦乐 | 极薄；左右声道相位错开 |

⭐ **镜庭的核心手法**（这一条决定了它听得出"重影"）：
同一个音**两轨**，一轨正常、一轨**失谐 5–8 cent + 延迟 30–60ms**，左右声道分开 → 听感就是"第二份 / 倒影"。再叠一条**倒放**的竖琴长音。
> 这是可执行的技术，不是形容词。照做就成立。

⭐ **赤壁的核心手法**：低频做 **200Hz 低通**（雾里听不清底下），高频留一点**铁的高频摩擦**（唯一亮的东西）——"暗里有火"。

---

## 五 · 工具选型（2026-10 实测口径）

### 结论先行
**能，纯音乐（instrumental）是 AI 音乐最成熟、版权最干净的方向。** 但要分两件事：
- **做草稿定方向**：用免费托管额度（Suno / Eleven Music）
- **做可发布成品**：用 **ACE-Step 本地跑**（输出可商用无限制，且能无限次迭代到满意）

### 三条路对比

| 路线 | 代表 | 免费额度 | 商用权 | 适合 |
|---|---|---|---|---|
| **A 托管** | **Suno** | 50 credits/天 ≈ 10 首 | ⛔ **免费档仅个人使用，无商用权**；商用需 Pro（$10/月，年付 $8） | 定方向、试 prompt |
| | **Eleven Music** | 10,000 credits/月 | 免费档个人使用；付费条款**排除影视/3A 游戏** | 分区编辑、inpainting |
| | **Mubert** | 25 首/月（≤1 分钟） | ✅ **免费档即含商用权**（少见的干净） | 通用背景床（AI 拼贴感强） |
| | **Udio** | 10/天 | ⛔ **2025-10-30 起关闭下载**（UMG 和解 → walled garden） | ❌ **现在不能用于游戏** |
| **B 本地开源** ⭐ | **ACE-Step 1.5** | 无限 | ✅ **MIT，输出可商用无限制** | **MUF 首选**：instrumental、4 分钟、秒级 |
| | **Stable Audio Open** | 无限 | ✅ Stability Community（年收入 <$1M，需注册） | 20–47s 氛围床 / 转场 / SFX |
| | **Magenta RealTime 2** | 无限 | ✅ CC BY 4.0（需署名） | 实时随战况变化的进阶方案 |
| | ⛔ **MusicGen** | 无限 | ⛔ **CC-BY-NC，输出不可商用** | 只当实验，别发布 |
| | ⛔ **YuE2** | 无限 | ⛔ CC-BY-NC | 同上（v1 是 Apache 2.0，别搞混） |
| **C 现成库** | Pixabay Music / FMA / OpenGameArt / incompetech | 免费 | CC0 / CC BY | **占位**：先把系统跑通 |

### 本机可行性（已核）
- **RTX 4060 Laptop / 8188 MiB**
- ACE-Step：**8GB = 最低门槛**，能跑 **turbo**；`XL / high-quality SFT` 需 12–20GB → 本机跑不了高质量档，只跑 turbo（对 BGM 够用）
- 装法：**ComfyUI + ACE-Step 节点**（社区 81% 的下载量都在 ComfyUI 重打包版，比裸跑 repo 省事）

### ⚠️ 版权红线
1. **Suno 免费档做的曲子不能发布**。想放到 `muf-demo.pages.dev` 就是公开分发 —— 要么买 Pro，要么用 ACE-Step 重做。
2. 作品集投递时，曲目来源要**写进 credits**（AI 也需要）。EU AI Act / 加州 SB 942 已要求 AI 生成音乐**披露**。
3. 别在 prompt 里写具体艺术家名（Suno 会拒；且产出可能撞风格）。用**音色 + 编制 + 情绪**描述代替。

---

## 六 · 提示词模板（可直接复制）

### 通用技巧（AI 音乐特有，比画面提示词更挑）
- 必须写 `instrumental, no vocals`（不写会加人声）
- ⛔ 别写 `epic`、`cinematic trailer`、`orchestral battle` → 会得到铜管砸点
- ✅ 写 `sparse, restrained, sustained, low dynamic range, no build-up`
- ✅ 写 `loopable, no clear ending, fade into sustained drone` → 逼它给可循环的尾巴
- ✅ BPM 与调式写死数字
- 负向：`no vocals, no drums, no drop, no sudden dynamics, no percussion hits`

### 大厅
```
Slow ambient fantasy underscore, 64 BPM, A aeolian, instrumental, no vocals.
Sustained low drone, distant single harp notes every few seconds, faint stone chime,
airy room noise, very quiet wordless female humming far in the background.
Sparse and restrained, wide cinematic reverb with long tail, low dynamic range,
no percussion, no build-up, no melody hook. Loopable, ends in sustained drone.
Mood: a council hall at dusk, unresolved but calm. Mixed like it is heard from far away.
```

### 对战 · 沙河
```
Slow ritual battle underscore, 92 BPM, D phrygian, instrumental, no vocals.
Heavy almost-static sub drone, deep frame drum pulse on every beat, stone chime accents,
distant low male chant without words, dry oud plucks, sand-laden air noise.
Sparse, monumental, immovable. Long reverb, no melodic development, no fill drums.
Loopable. Mood: names carved into granite, a wall that cannot be pushed.
```

### 对战 · 苍穹
```
Open-air trial underscore, 96 BPM, D dorian, instrumental, no vocals.
Clean timpani pulse, bronze horn long tones, lyre arpeggio fragments,
distant choir far behind, high wind noise. Bright and cold, spacious, long hall reverb.
Sparse, no build-up, no percussion fills, low dynamic range. Loopable.
Mood: an arena at first light, gods watching, thin air.
```

### 对战 · 赤壁
```
Muffled river-fog battle underscore, 90 BPM, yu mode pentatonic, instrumental, no vocals.
Low-passed sub drone, wet muffled drum, guqin single notes, xiao breath tones,
iron chain friction texture, faint fire crackle, river ambience.
Dark and humid, fire hidden inside the fog. No bright highs except thin metal texture.
Sparse, loopable, no fills, no build-up. Mood: a fire calculated as a chess move.
```

### 对战 · 镜庭
```
Unsettling mirror-hall underscore, 94 BPM, octatonic diminished, instrumental, no vocals.
Glass harmonica, harp harmonics, reversed piano swells, microtonal string cluster,
thin sub. Every note doubled on a second detuned track panned opposite, slightly late,
creating a mirror ghost. Symmetric harmony with no tonal center, no resolution.
Sparse, cold, too-perfect. Loopable, no fills. Mood: a reflection that is one step behind.
```

---

## 七 · 落地到 demo（技术规格）

### 体积策略（关键约束）
- demo 现在是**自包含单文件 4.47MB**。**BGM 不能内联 base64**：60 秒 128kbps MP3 ≈ 1MB，base64 再 +33%，两条就 +2.6MB。
- ✅ **BGM 走外链**：`dist/audio/*.mp3`，Cloudflare Pages 静态托管天然支持。单文件自包含的招牌保留给"无音频也能玩"。
- 码率：**96–128 kbps 单声道即可**（BGM 不需要立体声宽，镜庭的双轨失谐需要立体声 → 镜庭单独 128k 立体声）。
- 总量目标：**≤ 6 条 × 90 秒 ≈ 5MB**。

### 播放架构
```
AudioContext（用户手势后 resume —— 正好绑「开始对战」按钮）
  └ masterGain（静音开关 / 音量记忆 localStorage）
      ├ homeSrc  → homeGain  ┐
      └ battlSrc → battlGain ┴→ 交叉淡入淡出 1.5s
            └ L0/L1/L2/L3 四条 AudioBufferSourceNode（共用 startTime 对齐）
```
- **无缝循环用 `AudioBufferSourceNode.loop = true`**，不要用 `<audio loop>`（部分浏览器有 gap）。
- **四层对齐**：所有层 `start(when)` 用同一个 `when`，靠 `offset` 对齐相位。
- **降级铁律**：音频加载失败 → 静默跳过，**不许**影响游戏启动（现有 demo 零音频，任何音频异常都必须吞掉并打 log）。
- 存档：`localStorage['muf_audio_v1'] = {muted:false, vol:0.6, bgm:'home'}`。

### 落地顺序（建议）
1. **占位**：先拿 CC0 曲把 `audio.js` 跑通（验证 autoplay 解锁 / 循环 / 淡入淡出）
2. **定方向**：Suno 免费档生成 6–8 首草稿，选出"对的那个感觉"（只做参考，**不发布**）
3. **做成品**：ACE-Step 本地重做 → Audacity/Reaper 对齐循环点、统一响度
4. **接线**：进 `ui_v2.js` 的 `bindUi`，加 ☰ 菜单音量/静音
5. **闸门**：新增 `probe_audio.js`（断言 AudioContext 已创建、切场景时 gain 变化、`muted` 持久化）

---

## 八 · 验收标准

| 编号 | 判据 |
|---|---|
| A1 | 大厅曲连续听 10 分钟**不察觉循环点** |
| A2 | 对战曲**无人声**（除无词哼鸣）、无突然的力度跳变 |
| A3 | 四城曲**盲听可辨**（用"介质"分辨：石/金属/水/玻璃） |
| A4 | 切换场景时**无爆音、无静音间隙**（1.5s 交叉） |
| A5 | 音频加载失败时**游戏正常启动** |
| A6 | 曲目来源与许可**写进 credits**（AI 生成需披露） |
| A7 | 音频总量 ≤ 6MB，不破坏 `dist/index.html` 单文件主体验 |

---

## 九 · 待确认

1. 大厅曲要不要**四城各一版**（进 VS 选人后切对应城邦版）？还是只有**一条中立版**？——建议先只做中立版，v1.0 够用。
2. 对战曲是**按我方阵营**选，还是**按敌方阵营**选？——建议按**敌方**（玩家在打谁，就听谁的场子）。
3. 要不要做**结算短曲**（胜/败）？——建议做，8 秒，成本极低、情绪回报高。
