# MUF · 效果原语表 v1

> **第 3 步产出**（关门清单：第 0 步数据层 ✅ → 第 1 步规则关门 ✅ → 第 2 步内容关门 ✅ → **第 3 步 本表**）。
> 数据源：`tools/muf-engine/data/muf_data.json`（= 主表 103 卡 + 36 统帅级 + 12 军备）。
> 用途：**引擎的工作量 = 本表的动作算子数**（不是卡数）。第 4 步照本表实现，第 5 步重跑基线。
>
> ✅ **2026-10-13 状态**：**第 4 步已按本表实现完毕** —— 四阵营全卡池可玩（`core/engine.js` **v3.0** · `demo/index.html` **v3.0**，103 常规卡 / 12 军备 / 12 统帅）；**第 5 步（重跑基线）待启动**（数值冻结中）。

---

## 〇 · 口径（2026-10-09 定，2/3/4 条按 LoR 官方口径对齐）

| # | 口径 | 定案 | LoR 依据 |
|---|---|---|---|
| 1 | **"保留至生效"类**（SD-01/19、CB-06） | ✅ **支持**：引擎维护一个"**延迟待生效 buff 槽**"，下一次符合条件的打出事件消耗它 | —（MUF 自定义） |
| 2 | **光环类**（SD-12、GD-23、MC-02、CC-03 Lv2、珀尔修斯 Lv2…） | **照 LoR 的 Aura 口径**：源**在场时**持续生效的连续效果；**默认只作用于场上的单位**（不含手牌/牌库/弃牌堆），除非明文写"各处"；**多来源叠加**；实现为**静态重算**（读属性时重算），**不是事件**；**被沉默后，来自他者的 Aura 会重新生效** | <https://wiki.leagueoflegends.com/en-us/LoR:Keywords/Aura>：*"A continuous effect that applies **as long as the source card is on the board**. … its effect **only applies to units on the board**. Other effects can be applied over Auras."* LoR 明文：*"**Aura effects (from another source) will be re-applied** to the Silenced unit."* |
| 3 | **"各处"类**（SD-14、GD-21、CC-03 Lv2、SD-25 等） | **照 LoR 的 Everywhere 口径**：作用于该卡牌的**所有实例**——活着/死了/手牌/牌库/场上/弃牌堆/**尚未生成的**；**每张卡只生效一次**；可被"沉默 / 移除 / 死亡"等常规手段清除 | <https://wiki.leagueoflegends.com/en-us/Template:LoR_Keywords>：*"**all instances** of the specified card that exist or could ever exist … living, dead, in hand, in deck, in play, not yet created, in discard. … the effect will **only apply once to every card**, and can be removed through normal effects … like Capturing units, Silencing units or units Dying."*<br>另：LoR 确有为"手牌中的牌"赋予触发的先例（如 *"Allies in hand have 'Nightfall: …'"*）→ **GD-21 的形态在 LoR 有原型，保留** |
| 4 | **动态数值**（CB-17 按阵亡数、CB-21 按火攻次数、CB-27 按护盾层数、CC-03 Lv3 按统帅等级和、SD-08 按满足阈值的单位数…） | **参数写成表达式**（读取全局计数器 / 状态），不是常量 | LoR 同类先例：*"I cost 1 less **for each ally in play**"*；Hallowed 的 *"+(Hallowed stack number)\|+0"*；Deep 的 *"units with the Deep keyword have +3\|+3, **including when in deck or hand**"* |
| 5 | **"每拥有 N 点…"的边界**（GC-02 Lv3 天赐神力「每 10 点攻击力造成 2 点」） | ✅ **整除**（20 攻 = 2 次；25 攻 = 2 次，余数舍去） | —（用户裁定） |

---

## 一 · 四张词表（引擎照此实现）

### 1.1 触发钩子 `trigger`（12）

| ID | 含义 |
|---|---|
| `NONE` | 无触发，法术/效果直接结算 |
| `PLAY` | 打出此牌时 |
| `ATTACK` | 攻击时 |
| `BLOCK` | 格挡时 |
| `TURN_START` | 回合开始时 |
| `NEXT_TURN_START` | 下个回合开始时（延迟） |
| `TURN_END` | 回合结束时 |
| `DEATH` | 亡语（阵亡时） |
| `UPGRADE` | 升级时（统帅） |
| `KILL` | 击杀时 |
| `GLOBAL_DEATH` | 任一（我方）单位阵亡时 —— 全局事件钩子 |
| `STATIC` | 在场时（光环 / 持续检查） |
| `SKILL` | 命名技能施放（火攻 / 织镜 / 天赐神力 / 呼唤你的名字） |

### 1.2 动作算子 `action`（27）—— ⭐ 引擎的核心工作量

| ID | 含义 | 备注 |
|---|---|---|
| `DAMAGE` | 造成伤害（单体 / 多目标 / 全体 / ×N 次） | 目标与次数由目标选择器 + 修正器给 |
| `BUFF` | 增益 +A/+H | 参数可为常量或**表达式** |
| `DEBUFF` | 减益 −A/−H | |
| `GRANT_KW` | 赋予关键词（疾步/不屈/决斗/无双/无法行动/法术护盾） | 层数仅护盾用 |
| `GRANT_EFFECT` | 赋予一个"非关键词"的持续效果（如 CB-09 不可被低攻格挡） | |
| `GRANT_TRIGGER` | 元效果：**给目标挂一个触发**（GD-21） | ⚠️ **高成本** |
| `DRAW` | 抽牌 | |
| `TUTOR` | 定向检索（抽指定类型） | SD-13/17 |
| `CREATE` | 生成牌（手牌/牌库/弃牌堆） | |
| `SUMMON` | 召唤衍生单位 | |
| `COPY_CARD` | 复制牌 | |
| `COPY_UNIT` | 召唤复制体（复制一个单位） | MZ-25 |
| `MOVE_CARD` | 牌在区域间移动（弃牌堆→牌库） | SD-13 |
| `DESTROY` | 击杀 / 消灭 | |
| `REMOVE` | 移除（离场） | |
| `DISPELL` | 解除状态（增益 / 护盾 / 锁链） | |
| `CHAIN` | 施加 / 解除「锁链」 | 赤壁 |
| `CITY_DAMAGE` | 对城邦造成伤害 | GD-04 |
| `CITY_HEAL` | 回复城邦 | 当前无卡使用（预留） |
| `SET_STAT` | 属性设定（降低为 / 提升至某值） | GD-20 / GD-25 |
| `DONATE_STAT` | 把自身身材赋予另一单位（GD-19） | |
| `COST_MOD` | 费用修正（本回合 / 本牌局） | |
| `GAIN_TOKEN` | 获得进攻权 | GD-14 |
| `TRANSFER_DMG` | 伤害转移 | 拉美西斯 Lv3 |
| `SPELL_AMP` | 法术伤害 +N（光环） | 映心照法 Lv1 |
| `COUNTER` | 反制（格挡 1 个技能或法术） | MZ-24 |
| `PENDING_BUFF` | 挂"延迟待生效"buff（下一次符合条件的打出消耗） | 口径 1 |

### 1.3 目标选择器 `target`（19）

`SELF` · `ALLY_1` · `ALLY_NONCMD_1` · `ALLY_STRONGEST` · `ALLY_NONCMD_STRONGEST` · `ALLY_ALL` · `ALLY_CMD_1` · `ALLY_CMD_STRONGEST` · `ALLY_CMD_ALL` · `ALLY_CMD_EVERYWHERE`(各处统帅) · `ALLY_EVERYWHERE`(各处单位) · `ALLY_SPECIFIC`(指定某牌，如诸葛亮/阿喀琉斯) · `ENEMY_1` · `ENEMY_N`(不大于 N) · `ENEMY_NONCMD_1` · `ENEMY_ALL` · `ENEMY_LEAST` · `CITY` · `HAND` / `DECK` / `DISCARD`（区域）

**过滤器**（附加在目标上）：属性阈值（`生命值不小于 X` / `攻击力不小于 X` / `攻击力不大于 X`）、状态（`未被施加锁链` / `已被施加锁链` / `有法术护盾`）、位置（`处于战场`）。

### 1.4 修正器 `modifier`（4 类）

- **持续期**：`PERMANENT` 永久 / `THIS_TURN` 本回合 / `NEXT_TURN` 下个回合 / `THIS_GAME` 本牌局（保留至生效）
- **次数**：`×N` / `共 N 次` / `2 次技能`
- **条件**：`若…`（触发条件或效果条件）
- **选择**：`或`（让玩家二选一，如 MZ-14）

---

## 二 · 全量拆解

> 一行 = 一个"效果片"（一张卡可拆多片）。`params` 为 `表达式` 者按口径 4。

### 2.1 沙河王座（SD）

| card | trigger | cond | action | target | params | duration |
|---|---|---|---|---|---|---|
| SD-01 | DEATH | — | PENDING_BUFF | 下一个打出的我方单位 | +0/+1 | THIS_GAME |
| SD-02 | PLAY + TURN_END | — | BUFF | SELF | +0/+1 | PERMANENT |
| SD-03 | NONE | 目标是统帅→改参数 | BUFF | ALLY_1 | +0/+3 ／ +2/+3(若统帅) | PERMANENT |
| SD-04 | NONE | 本回合我方单位阵亡 | DAMAGE + BUFF | ENEMY_1 ／ ALLY_1 | 2 ／ +0/+2 | PERMANENT |
| SD-05 | DEATH | — | BUFF | ALLY_CMD_STRONGEST | +0/+3 | PERMANENT |
| SD-06 | NONE | — | GRANT_KW(疾步) | ALLY_STRONGEST | — | THIS_TURN |
| SD-07 | PLAY + TURN_END | — | BUFF | ALLY_NONCMD_STRONGEST | +0/+1 | PERMANENT |
| SD-08 | PLAY | — | BUFF(×N) | SELF | +0/+2 × `count(我方单位 生命值≥6)` | PERMANENT |
| SD-09 | NONE | 目标生命值≥8 | DAMAGE | ENEMY_1(过滤) | 5 | — |
| SD-10 | BLOCK | — | BUFF | SELF | +3/+3 | PERMANENT |
| SD-11 | DEATH | — | DRAW | — | 1 | — |
| SD-12 | STATIC | — | BUFF | ALLY_ALL(场上, 生命值≥5) | +1/+0 | 源在场 |
| SD-13 | NONE | — | MOVE_CARD | DISCARD → DECK | 1 张统帅 | — |
| SD-14 | NONE | — | BUFF + DRAW | ALLY_CMD_EVERYWHERE + — | +0/+2 ／ 1 | PERMANENT |
| SD-15 | DEATH | — | DAMAGE | ENEMY_ALL(生命值≤3) | 3 | — |
| SD-16 | NONE | 目标处于战场→+1 | DAMAGE(2 段) | ENEMY_ALL | 1 ／ +1(若在战场) | — |
| SD-17 | NONE | 牌库无统帅→改抽普通 | TUTOR + DRAW | DECK | 1 统帅 ／ 1 | — |
| SD-19 | NONE | — | PENDING_BUFF | 下一个打出的我方统帅 | +0/+3 | THIS_GAME |
| SD-20 | NONE | 造成击杀 | DAMAGE + COPY_CARD | ENEMY_1 ／ HAND | 2 ／ 1 张自身 | — |
| SD-21 | NONE | 本回合我方有单位阵亡 | GRANT_KW(法术护盾) | ALLY_CMD_1 | 1 层 | PERMANENT |
| SD-22 | NONE | — | BUFF | ALLY_1 | +0/+2 | THIS_TURN |
| SD-24 | TURN_START | 我方有 Lv3 统帅在场 | SUMMON | — | 神礼士兵(SD-25) | — |
| SD-25 | DEATH | — | BUFF + GRANT_KW | ALLY_CMD_STRONGEST | +4/+4 ／ 1 层护盾 | PERMANENT |
| *SD-18 / SD-23 / SD-26* | — | — | *无效果（纯身材 / 关键词）* | — | — | — |

### 2.2 苍穹神域（GD）

| card | trigger | cond | action | target | params | duration |
|---|---|---|---|---|---|---|
| GD-04 | NONE | — | DAMAGE（二选一） | ENEMY_NONCMD_1 ／ CITY | 3 ／ 1 | — |
| GD-06 | NONE | — | BUFF + DRAW | ALLY_1 | +2/+0 ／ 1 | PERMANENT |
| GD-07 | PLAY | — | BUFF | SELF | +3/+0 | THIS_TURN |
| GD-08 | PLAY | — | GRANT_KW(不屈) | SELF | — | THIS_TURN |
| GD-09 | NONE | — | DAMAGE | ENEMY_N(2) | 2 each | — |
| GD-10 | DEATH | — | BUFF | ALLY_ALL(攻击力≥5) | +0/+2 | PERMANENT |
| GD-11 | ATTACK | — | GRANT_KW(疾步) | SELF | — | PERMANENT |
| GD-12 | NONE | — | GRANT_KW + BUFF | ALLY_1(攻击力≥5) | 1 层护盾 ／ +2/+0 | PERMANENT |
| GD-13 | PLAY | — | SKILL(呼唤你的名字) | — | — | — |
| GD-14 | PLAY + TURN_START | 我方有攻击力≥20 的单位 | GAIN_TOKEN | SELF | — | — |
| GD-15 | NONE | — | GRANT_KW(无双) | ALLY_1(攻击力≥8) | — | PERMANENT |
| GD-16 | ATTACK | — | BUFF | SELF | +3/+0 | THIS_TURN |
| GD-18 | TURN_END | — | DEBUFF | SELF | −2/−0 | PERMANENT |
| GD-19 | TURN_START | 阿喀琉斯在场 | DESTROY + DONATE_STAT | SELF → ALLY_SPECIFIC(阿喀琉斯) | — | — |
| GD-20 | NONE | — | SET_STAT + CREATE | ENEMY_NONCMD_1 ／ HAND | 攻击力→3 ／ 1 张「美杜莎的凝视」 | PERMANENT |
| **GD-21** | NONE | — | **GRANT_TRIGGER** | ALLY_EVERYWHERE | 挂 `PLAY+TURN_START → BUFF +1/+0` | PERMANENT |
| GD-22 | DEATH | — | COST_MOD | HAND(单位牌 攻击力≥8) | −1 | PERMANENT |
| GD-23 | STATIC(TURN_START 检查) | 每回合首次 我方攻击力≥8 单位阵亡 | CREATE | HAND | 1 张相同的牌 | — |
| GD-24 | NONE | 目标有法术护盾→×3 | DAMAGE(1 或 3 段) | ENEMY_1 | 2 ／ 2×3 | — |
| GD-25 | NONE | — | SET_STAT | ALLY_1 | 攻击力→8 | PERMANENT |
| *GD-01/02/03/05/17* | — | — | *无效果（纯身材 / 关键词）* | — | — | — |

### 2.3 赤壁（CB）

| card | trigger | cond | action | target | params | duration |
|---|---|---|---|---|---|---|
| CB-02 | TURN_END | — | CHAIN(施加) | ENEMY_ALL(未被锁链) | — | PERMANENT |
| CB-03 | NONE | — | CHAIN(施加) | ENEMY_1 | — | — |
| CB-05 | NONE + NEXT_TURN_START | — | DAMAGE(2 段) | ENEMY_1 | 2 ／ 2 | — |
| CB-06 | NONE | — | PENDING_BUFF | 下一个打出的我��赤壁单位 | +1/+1 | THIS_GAME |
| CB-07 | NONE | — | GRANT_KW + BUFF | ALLY_NONCMD_1 | 疾步 ／ +1/+0 | THIS_TURN |
| CB-09 | NONE | — | GRANT_EFFECT | ALLY_1 | "攻击力≤3 的单位无法格挡此牌" | PERMANENT |
| CB-10 | NONE | — | CHAIN + DAMAGE | ENEMY_1 | — ／ 2 | — |
| CB-11 | NONE | — | GRANT_KW(法术护盾) | ALLY_1 | 1 层 | PERMANENT |
| CB-12 | NONE + NEXT_TURN_START | — | DRAW(2 段) | — | 1 ／ 1 | — |
| CB-13 | DEATH | — | CREATE | HAND | 2 张「连锁」 | — |
| CB-14 | NONE | — | COST_MOD | HAND(法术牌) | −1 | PERMANENT |
| CB-15 | NONE | — | DAMAGE(×5) | ENEMY_1 | 1 × 5 | — |
| CB-17 | GLOBAL_DEATH | 我方赤壁单位阵亡 | BUFF | SELF | +1/+1 | PERMANENT |
| CB-18 | NONE | — | DEBUFF | ENEMY_ALL(已被锁链) | −2/−0 | THIS_TURN |
| CB-19 | NONE | — | CHAIN + DRAW | ENEMY_N(2) ／ — | — ／ 2 | — |
| CB-20 | NONE | — | DISPELL(锁链) + CHAIN(施加) | ALLY_ALL ／ ENEMY_ALL(未被锁链) | — | — |
| CB-21 | NONE | — | GRANT_KW(无双) + BUFF(表达式) | ALLY_1 | 无双 ／ +1/+0 × `count(本牌局火攻次数)` | PERMANENT |
| CB-22 | NONE | — | GRANT_KW(法术护盾) + BUFF(表达式) | ALLY_1 | 1 层 ／ +0/+1 × `count(本牌局天降陨星次数)` | PERMANENT |
| CB-23 | PLAY + DEATH | — | SUMMON | — | 2 × 火计船(CB-24) | — |
| CB-24 | ATTACK | — | SKILL(火攻) | — | — | — |
| CB-25 | NONE | 目标已被锁链→改解除 | CHAIN(施加 / 解除) | ENEMY_1 | — | — |
| CB-26 | NONE | — | GRANT_KW(法术护盾) | ALLY_SPECIFIC(诸葛亮) | 1 层 | PERMANENT |
| CB-27 | NONE | — | DAMAGE(表达式) | ENEMY_1 | 3 × `诸葛亮护盾层数` | — |
| *CB-01/04/08/16* | — | — | *无效果（纯身材 / 关键词）* | — | — | — |

### 2.4 镜庭（MZ）

| card | trigger | cond | action | target | params | duration |
|---|---|---|---|---|---|---|
| MZ-13 | NONE | — | BUFF | ALLY_1 | +1/+1 | THIS_TURN |
| MZ-14 | NONE | — | BUFF（二选一） | ALLY_1 | +0/+2 或 +2/+0 | PERMANENT |
| MZ-15 | NONE | 造成击杀 | DAMAGE + DRAW | ENEMY_1 ／ — | 2 ／ 1 | — |
| MZ-16 | NONE | — | DISPELL(护盾) | ENEMY_NONCMD_1 | 全部层数失效 | — |
| MZ-17 | NONE | — | BUFF | ALLY_1 | +2/+2 | THIS_TURN |
| MZ-18 | NONE | — | DISPELL(增益) | ENEMY_1 | 全部 | — |
| MZ-19 | NONE | — | GRANT_KW(无法行动) | ENEMY_1 | — | THIS_TURN |
| MZ-20 | NONE | — | BUFF | ALLY_ALL | +1/+1 | PERMANENT |
| MZ-21 | NONE | — | BUFF + GRANT_KW + DRAW | ALLY_1 | +2/+2 ／ 1 层护盾 ／ 1 | PERMANENT |
| MZ-22 | NONE | — | CREATE（随机） | HAND | 1 张 `本回合已打出的法术` | — |
| MZ-23 | NONE | — | CREATE | HAND | 1 张 `指定统帅牌` | — |
| MZ-24 | NONE | — | COUNTER | 1 个技能或法术 | — | — |
| MZ-25 | NONE | — | COPY_UNIT | ALLY_NONCMD_1 | 1 个复制体 | — |

### 2.5 统帅 36 条（CH/GC/CC/MC）

| cmdr | lv | trigger | action | target | params | duration |
|---|---|---|---|---|---|---|
| CH-01 拉美西斯二世 | Lv1 | GLOBAL_DEATH | BUFF | SELF | +0/+1 | PERMANENT |
| | Lv2 | TURN_START | GRANT_KW(法术护盾) | SELF | 若无法术护盾则 1 层 | PERMANENT |
| | Lv3 | STATIC | TRANSFER_DMG | SELF ← 我方城邦所受伤害 | — | 源在场 |
| CH-02 图特摩斯三世 | Lv1 | TURN_END | BUFF | SELF + ALLY_NONCMD_STRONGEST | +1/+1 各 | PERMANENT |
| | Lv2 | UPGRADE + TURN_START | SUMMON | — | 法老战车（场上无法老战车时） | — |
| | Lv3 | TURN_START | BUFF | SELF + ALLY_NONCMD_STRONGEST | +2/+2 各 | PERMANENT |
| CH-03 克利奥帕特拉七世 | Lv1 | PLAY + GLOBAL_DEATH | BUFF ／ COPY_CARD | ALLY_CMD_ALL ／ DECK | +0/+2 ／ 1 张阵亡统帅 | PERMANENT |
| | Lv2 | UPGRADE | CREATE + BUFF | HAND ／ ALLY_CMD_ALL | 1 张自身 ／ +0/+3 | PERMANENT |
| | Lv3 | TURN_START | CITY_DAMAGE | CITY(敌) | `Σ 我方所有统帅等级` | — |
| GC-01 阿喀琉斯 | Lv1 | STATIC | BUFF | SELF | +0/+2，条件 `我方持进攻权` | THIS_TURN |
| | Lv2 | UPGRADE | DAMAGE | ENEMY_ALL(生命值≥5) | 2 | — |
| | Lv3 | TURN_END | DESTROY | ENEMY_ALL(攻击力≤3) | — | — |
| GC-02 赫拉克勒斯 | Lv1 | TURN_START | CREATE | HAND | 1 张「跻身神列」 | — |
| | Lv2 | ATTACK | BUFF(表达式) | SELF | +2/+0 × `count(战场我方 攻击力≥8)` | PERMANENT |
| | Lv3 | ATTACK | SKILL(天赐神力) | — | 每 10 点攻击力 → 2 点城邦伤害（**整除**） | — |
| GC-03 珀尔修斯 | Lv1 | PLAY + ATTACK | BUFF | SELF | +2/+2 | PERMANENT |
| | Lv2 | STATIC | DEBUFF | ENEMY_NONCMD_ALL | −2/−0 | 源在场 |
| | Lv3 | KILL | BUFF + GRANT_KW | SELF | +4/+0 ／ 不屈（击杀统帅时） | PERMANENT |
| CC-01 周瑜 | Lv1 | PLAY + TURN_START | CREATE | HAND | 1 张「连锁」 | — |
| | Lv2 | TURN_START | CHAIN + （条件）GAIN_SUPPLY | ENEMY_LEAST(未被锁链) | 全敌锁链时 → 我方 +3 军备值 | — |
| | Lv3 | STATIC | COST_MOD | HAND(锁链类法术牌) | −1 | 源在场 |
| CC-02 黄盖 | Lv1 | ATTACK | SKILL(火攻 ×1) | — | — | — |
| | Lv2 | ATTACK | SKILL(火攻 ×2) | — | — | — |
| | Lv3 | UPGRADE | GRANT_KW(决斗) + BUFF | ALLY_ALL | 决斗 ／ +2/+2 | PERMANENT |
| CC-03 诸葛亮 | Lv1 | PLAY + TURN_START | TUTOR(二选一) | 「夜观天象」或「天降陨星」 | 1 张入上手牌 | — |
| | Lv2 | STATIC | COST_MOD | 各处「天降陨星」法术牌 | −2 | 源在场 |
| | Lv3 | TURN_START | GRANT_KW + GRANT_EFFECT | SELF ／ 「天降陨星」 | 1 层护盾 ／ 天降陨星可额外指定 1 目标 | PERMANENT |
| MC-01 千镜织华 | Lv1 | ATTACK（我方） | SKILL(织镜 ×1) | — | 条件 `此牌不在战场`（军营即可） | — |
| | Lv2 | ATTACK（我方） | SKILL(织镜 ×2) | — | 同上 | — |
| | Lv3 | — | GRANT_KW(强化) | ALLY_STRONGEST | 额外赋予本牌特性（不可叠加者不重复） | PERMANENT |
| MC-02 映心照法 | Lv1 | STATIC | SPELL_AMP | 我方全部法术 | +1，条件 `本牌有法术护盾`（持续检查） | 条件生效 |
| | Lv2 | UPGRADE + TURN_END | COPY_CARD | HAND | 复制我方场上所有统帅牌 ／ 复制本回合最后打出的法术 | — |
| | Lv3 | PLAY（我方法术） | BUFF | ALLY_STRONGEST | +1/+1 | PERMANENT |
| MC-03 镜外无名 | Lv1 | STATIC | BUFF_AMP | SELF | 受到的增益 ×1.5 | 源在场 |
| | Lv2 | STATIC | BUFF_AMP | SELF | 受到的增益 ×2.0 | 源在场 |
| | Lv3 | UPGRADE | CREATE | HAND | 2 张「镜花水月」 | — |

### 2.6 军备值选项 12 条

| 城·档 | trigger | action | target | params | duration |
|---|---|---|---|---|---|
| SD-1 奠基之石 | PLAY | SUMMON + MERGE_STAT | SELF ← 场上已有基石 | 身材相加 | PERMANENT |
| SD-2 夯土成垒 | TURN_END | BUFF | ALLY_NONCMD_STRONGEST | +0/+2 | PERMANENT |
| SD-3 铭于丰碑 | PLAY + NEXT_TURN_START(×3) | BUFF | ALLY_1(指定) | +0/+1 ×4（立即 + 后 3 回合） | PERMANENT |
| GD-1 竞技场新秀 | — | *无效果* | — | — | — |
| GD-2 英雄礼赞 | NONE | BUFF | ALLY_1 | +1/+0 | THIS_TURN |
| GD-3 功业加身 | NEXT_TURN_START | BUFF | ALLY_1 | +2/+1 | PERMANENT |
| CB-1 巡哨舟 | — | *无效果* | — | — | — |
| CB-2 流矢 | NONE | DAMAGE | ENEMY_1 | 1（法术伤害） | — |
| CB-3 连环计 | NONE | CHAIN + DEBUFF | ENEMY_1 | 锁链 ／ −1/−0 | PERMANENT |
| MZ-1 照以成锐 | NONE | SET_STAT | ALLY_NONCMD_1 | 攻击力→3（若已≥3 则无效果） | THIS_TURN |
| MZ-2 惜墨如金 | NONE | COST_MOD（随机） | HAND(法术牌) | −1 | PERMANENT |
| MZ-3 远见之镜 | PLAY | BUFF | SELF | +2/+2，条件 `本牌局已打出 6 次法术` | PERMANENT |

---

## 三 · 统计与高成本清单

### 3.1 规模

| 项 | 数量 |
|---|---|
| 触发钩子 | **12** |
| **动作算子** | **27** ← 引擎的核心实现单元 |
| 目标选择器 | **19**（+ 过滤器） |
| 修正器 | 4 类 |
| 覆盖的效果条目 | **103 卡 + 36 统帅级 + 12 军备 = 151** |
| 拆出的效果片 | **约 195 行** |

> **引擎工作量 ≈ 27 个动作算子 + 12 个触发钩子 = 39 个实现单元**（目标/修正是共享词表，不按卡数线性增长）。这是 demo 工期可估算的分母。

### 3.2 ⚠️ 高成本清单（需要"新系统"而非"一个函数"）

| 项 | 涉及卡 | 为什么贵 |
|---|---|---|
| **元效果 GRANT_TRIGGER** | GD-21 | 要给"牌"挂触发（LoR 的 grant）；二期可裁剪 |
| **静态重算 + 事件混合** | GD-23、MC-02 Lv1、CC-01 Lv3、CC-03 Lv2、珀尔修斯 Lv2、SD-12 | 需要"属性读取时重算 + 事件监听"两套机制共存 |
| **动态表达式** | SD-08、CB-17、CB-21、CB-22、CB-27、CC-03 Lv3、GC-02 Lv2/Lv3 | 需要全局计数器 / 状态读取 |
| **反制 COUNTER** | MZ-24 | 要在栈上拦截"技能或法术"，且区分可不可反制 |
| **延迟触发** | CB-05、CB-12、SD-03(军备)、SD-19、CB-06、SD-01 | "NEXT_TURN_START" 与"保留至生效"槽 |
| **条件目标 / 每回合首次** | GD-23、CC-01 Lv2、CB-20、CB-25 | 目标过滤 + "每回合首次"计数 |
| **复制体 / 牌复制** | MZ-25、MC-02 Lv2、SD-20、CB-13、MZ-22、MZ-23 | 需要"牌/单位的实例复制" |

### 3.3 顺带确认的两件事

1. **CC-01 Lv2 的"获得 3 点军备值"** 是一条**无卡面先例**的算子（`GAIN_SUPPLY`）——建议正式加进动作词表（已在表内标注）。
2. **SD-1 奠基之石的"合并"** 需要 `MERGE_STAT`（与场上已有基石合体、身材相加）——这是 MUF 独有算子，LoR 无对应（LoR 的 Attach 语义不同）。

---

*本表是**引擎实现规格**。第 4 步照此写引擎；口径若调整，改动会局部收口在这张表内。*
