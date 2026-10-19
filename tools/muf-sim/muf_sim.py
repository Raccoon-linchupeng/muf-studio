# -*- coding: utf-8 -*-
"""
MUF 蒙特卡洛引擎 v0.1
=====================
目的：跑通核心循环，验证最上游的锚点 —— 对局长度 T。

v0.1 范围：
  - 骨架单位 + 已定稿的法术（AOE / 直伤 / 增益 / 城池直伤）
  - 占位统帅（12 位技能待你设计，此处按费用倾向填白板 + 升级）
  - 特色位（12 张）用同费白板占位
  - 贪心 AI（出牌 + 进攻 + 格挡）

不做什么：
  - 不做完整优先权/法术速度交互（v0.2）
  - 不做军备值（v0.2）
  - 不做 12 位统帅的专属技能（等你设计）

已定稿参数（来自《玩法详解》与《澄清清单 v3》附录 A）：
  - 牌库 33 张 = 3 统帅 + 30 常规；起手 5（抽4+检索1统帅），牌库剩 28
  - 城池坚固值 N：沙河 17 / 苍穹 13 / 赤壁 15 / 镜庭 15（不可超初始值）
  - 未格挡 → 造成等同于攻击力的城池伤害（主流模型，2026-10-02 改）
  - 击破：已暂时移除（BREAK_ENABLED = False），后续以其他形式补强
  - 统帅加成：⛔ 已永久取消（COMMANDER_BONUS_ENABLED = False；2026-10-05 删除 → 2026-10-08 定案，不再回归）
  - 能量：第 R 回合上限 min(10, R)，每回合回满
  - 军营 7 格 / 战场 5 格
  - 第 30 回合平局；牌库抽空判负
  - 格挡单位被移除后，攻击仍被阻止（MUF 与 LoR 相反）
"""

import random
import statistics
from dataclasses import dataclass, field
from typing import List, Optional, Dict, Tuple

# ============================================================
# 一、常量
# ============================================================

FACTION = {
    'sand':   dict(name='沙河王座', N=17, cmd_cost=4),
    'sky':    dict(name='苍穹神域', N=13, cmd_cost=6),
    'chibi':  dict(name='赤壁',     N=15, cmd_cost=4),
    'mirror': dict(name='镜庭',     N=15, cmd_cost=6),
}

MAX_ROUNDS = 30
HAND_LIMIT = 10
BENCH_SIZE = 7
FIELD_SIZE = 5
ENERGY_CAP = 10
DECK_SIZE = 30          # 常规牌
CMD_SLOTS = 3           # 统帅牌
COPIES = 2              # 30 张 / 15 卡面 = 每面 2 张

# ============================================================
# 一·七、军备值机制（v0.2 · 受 SUPPLY_ENABLED 总开关保护，默认关，不影响 v0.1 基线）
# ============================================================
SUPPLY_ENABLED = False          # 总开关；实验时置 True
SUPPLY_CAP = 3                  # 军备值上限
SUPPLY_FORCED_PER_TURN = 0      # 实验可设 1，模拟稳定溢出（仅对 has_supply 方生效）

# 方案 B 三次修订：每档 VP 四家一致，机制创意分化 + 普遍亏模（带弱点）
# kind: summon=召唤单位(haste=本回合可攻击); buff=立即增益(可带 turns>1 延迟累积);
#       exhausted=本回合无法攻击; decay=下回合开始−atk; chain=敌本回合无法攻击;
#       dmg=立即法术伤害; flexdmg=可换目标延迟分布(带 turns);
#       shieldbuff=立即增益+护盾; ampbuff=立即增益+本回合下张法术伤害+amp
SUPPLY_OPTS = {
    'sand': [
        dict(cost=1, kind='summon', atk=0, hp=1, kw='', label='垒石0/1墙'),
        dict(cost=2, kind='buff', atk=0, hp=2, scope='noncmd_strongest', turns=1, label='夯土+0/+2'),
        dict(cost=3, kind='buff', atk=0, hp=1, scope='noncmd_strongest', turns=4, label='丰碑+0/+1x4'),
    ],
    'sky': [
        dict(cost=1, kind='summon', atk=1, hp=1, kw='haste', label='疾风步卒1/1疾步'),
        dict(cost=2, kind='buff', atk=1, hp=0, scope='strongest', turns=1,
             exhausted=True, label='战意蓄势+1/+0(哑火)'),
        dict(cost=3, kind='buff', atk=2, hp=0, scope='strongest', turns=1,
             exhausted=True, decay=1, label='英雄冲刺+2/+0(哑火,后劲-1)'),
    ],
    'chibi': [
        dict(cost=1, kind='dmg', x=1, label='流矢1伤'),
        dict(cost=2, kind='chain', label='连环锁(敌本回合无法攻击)'),
        dict(cost=3, kind='flexdmg', x=1, turns=2, label='火攻1点x2'),
    ],
    'mirror': [
        dict(cost=1, kind='buff', atk=0, hp=1, scope='strongest', turns=1, label='磨镜+0/+1'),
        dict(cost=2, kind='shieldbuff', atk=0, hp=2, scope='strongest', turns=1, label='映形+0/+2+盾'),
        dict(cost=3, kind='ampbuff', atk=0, hp=3, scope='strongest', turns=1, amp=1,
             label='千重映+0/+3+增幅'),
    ],
}

# ============================================================
# 一·五、未格挡单位对城池的伤害规则（可切换，用于规则对照实验）
# ============================================================

UNBLOCKED_RULE = 'power'   # 2026-10-02 定：攻击力收益改为主流模型（未格挡 = 攻击力）
BREAK_ENABLED  = False     # 2026-10-02 定：暂时移除击破，后续以其他形式补强
COMMANDER_BONUS_ENABLED = False   # 2026-10-05 删除 → 2026-10-08 定案永久取消「统帅加成」，不再回归

def unblocked_damage(a) -> int:
    """未格挡单位造成多少点城池伤害。"""
    r = UNBLOCKED_RULE
    if r == 'flat1':      # 现状：固定 1 点，与攻击力无关（MUF 原创）
        return 1
    if r == 'flat2':      # 固定 2 点
        return 2
    if r == 'power':      # 竞品模式：等于攻击力（HS / LoR）
        return max(1, a.atk)
    if r == 'half':       # 折中：攻击力的一半向上取整
        return max(1, -(-a.atk // 2))
    if r == 'cap3':       # 等于攻击力，上限 3
        return max(1, min(a.atk, 3))
    if r == 'threshold':  # 固定 1 点；攻击力 ≥5 时额外 1 点（你提过的 B 方案）
        return 2 if a.atk >= 5 else 1
    raise ValueError(f'未知规则 {r}')

# ============================================================
# 二、卡牌定义
# ============================================================

@dataclass
class Card:
    cid: str
    faction: str
    cost: int
    kind: str                 # 'unit' | 'spell' | 'commander'
    atk: int = 0
    hp: int = 0
    kw: str = ''              # 关键词串，空格分隔
    # 法术参数
    sp_mode: str = ''         # 'dmg1' | 'aoe' | 'dmg3' | 'kill5' | 'buff' | 'fort' | 'shield'
    sp_x: int = 0             # 伤害/增益数值
    sp_n: int = 1             # 目标数
    sp_hp: int = 0            # 增益血量

@dataclass
class Unit:
    card: Card
    atk: int
    hp: int
    max_hp: int
    kw: set = field(default_factory=set)
    break_layers: int = 0
    is_commander: bool = False
    cmd_level: int = 0        # 0=非统帅, 1/2/3
    cmd_name: str = ''
    shield: int = 0           # 法术护盾层数
    indomitable: bool = False # 不屈（一次性）
    haste: bool = False        # 疾步：召唤当回合可攻击（军备值选项用）
    exhausted: bool = False    # 本回合无法攻击（蓄势/冲刺的弱点）
    chained: bool = False      # 被连环锁：本回合无法攻击

    @property
    def alive(self) -> bool:
        return self.hp > 0

    def take_damage(self, dmg: int, source: str = 'combat') -> bool:
        """返回是否死亡。法术护盾只挡法术，不挡战斗。"""
        if source == 'spell' and self.shield > 0:
            self.shield -= 1
            return False
        if self.indomitable and dmg >= self.hp:
            self.hp = 1
            self.indomitable = False
            return False
        self.hp -= dmg
        return self.hp <= 0


# ---------- 卡池（来自《MUF-v1配表v2》，特色位用同费白板占位）----------

def _u(cid, f, c, a, h, kw=''):
    return Card(cid, f, c, 'unit', a, h, kw)

def _s(cid, f, c, mode, x=0, n=1, hp=0):
    return Card(cid, f, c, 'spell', sp_mode=mode, sp_x=x, sp_n=n, sp_hp=hp)

CARDS: Dict[str, List[Card]] = {
    # ---------- 沙河王座（高生命值 / 集中流）----------
    'sand': [
        _u('SD-01', 'sand', 1, 1, 2),
        _u('SD-02', 'sand', 1, 2, 1),
        _u('SD-03', 'sand', 2, 2, 3),
        _s('SD-04', 'sand', 2, 'aoe', 1, 99),
        _u('SD-05', 'sand', 3, 3, 4),
        _u('SD-06', 'sand', 3, 2, 3, 'shield'),
        _u('SD-07', 'sand', 3, 3, 4),              # 特色位①占位
        _u('SD-08', 'sand', 4, 4, 5),
        _s('SD-09', 'sand', 4, 'buff', 0, 1, 3),
        _u('SD-10', 'sand', 5, 5, 6),
        _u('SD-11', 'sand', 5, 5, 6),              # 特色位②占位
        _u('SD-12', 'sand', 5, 4, 7),
        _u('SD-13', 'sand', 6, 6, 7),
        _u('SD-14', 'sand', 6, 6, 7),              # 特色位③占位
        _u('SD-15', 'sand', 7, 5, 8),          # 原带击破1，已移除待重设计
    ],
    # ---------- 苍穹神域（高攻击力）----------
    'sky': [
        _u('CS-01', 'sky', 1, 2, 1),
        _u('CS-02', 'sky', 1, 2, 1, 'haste'),
        _u('CS-03', 'sky', 1, 1, 2),
        _u('CS-04', 'sky', 2, 3, 2),
        _u('CS-05', 'sky', 2, 2, 2, 'haste'),
        _u('CS-06', 'sky', 2, 3, 1, 'duel'),
        _u('CS-07', 'sky', 3, 4, 3),
        _s('CS-08', 'sky', 3, 'dmg1', 3),
        _s('CS-09', 'sky', 3, 'dmg1', 3),          # 特色位①占位
        _u('CS-10', 'sky', 3, 3, 3, 'sweep'),
        _u('CS-11', 'sky', 4, 5, 4),
        _s('CS-12', 'sky', 4, 'dmg3', 2, 3),
        _u('CS-13', 'sky', 4, 5, 4),               # 特色位②占位
        _s('CS-14', 'sky', 5, 'kill5', 5),
        _u('CS-15', 'sky', 5, 5, 5),               # 特色位③占位
    ],
    # ---------- 赤壁（高法术伤害）----------
    'chibi': [
        _u('CB-01', 'chibi', 1, 2, 1),
        _u('CB-02', 'chibi', 1, 1, 2),
        _s('CB-03', 'chibi', 1, 'dmg1', 1),
        _u('CB-04', 'chibi', 2, 3, 2),
        _u('CB-05', 'chibi', 2, 2, 3),
        _s('CB-06', 'chibi', 2, 'aoe', 1, 99),
        _u('CB-07', 'chibi', 3, 3, 4),
        _s('CB-08', 'chibi', 3, 'dmg1', 3),
        _s('CB-09', 'chibi', 4, 'dmg1', 4),        # 特色位①占位
        _u('CB-10', 'chibi', 4, 4, 5),
        _s('CB-11', 'chibi', 4, 'dmg3', 2, 3),
        _s('CB-12', 'chibi', 5, 'fort', 2),        # 城池直伤 5费2点
        _s('CB-13', 'chibi', 6, 'aoe', 2, 99),     # 特色位②占位
        _s('CB-14', 'chibi', 6, 'aoe', 2, 99),
        _s('CB-15', 'chibi', 7, 'dmg1', 7),        # 特色位③占位
    ],
    # ---------- 镜庭（高法术强化）----------
    'mirror': [
        _s('JT-01', 'mirror', 1, 'buff', 0, 1, 1),
        _s('JT-02', 'mirror', 1, 'buff', 1, 1, 0),
        _s('JT-03', 'mirror', 1, 'aoe', 1, 99),    # 特色位①占位（解场）
        _u('JT-04', 'mirror', 2, 2, 3),
        _s('JT-05', 'mirror', 2, 'buff', 1, 1, 1),
        _s('JT-06', 'mirror', 2, 'shield', 1),
        _u('JT-07', 'mirror', 3, 3, 4),
        _u('JT-08', 'mirror', 3, 4, 3),
        _s('JT-09', 'mirror', 3, 'buff', 1, 2, 1), # 复制增益→简化为双目标增益
        _u('JT-10', 'mirror', 4, 4, 5),
        _u('JT-11', 'mirror', 4, 4, 5),            # 特色位②占位
        _u('JT-12', 'mirror', 4, 3, 6, 'shield'),
        _u('JT-13', 'mirror', 5, 5, 6),
        _s('JT-14', 'mirror', 5, 'buff', 2, 1, 2),
        _u('JT-15', 'mirror', 5, 5, 6),            # 特色位③占位
    ],
}

# 占位统帅（12 位技能待你设计）：按阵营费用倾向生成
def make_placeholder_commanders(faction: str) -> List[Card]:
    c = FACTION[faction]['cmd_cost']
    # 白板 2C+1：攻×0.8 + 血 = 2C+1 → 取 (C-1)/(C+3) 近似（低于曲线 1~2 点属性）
    atk = max(1, c - 1)
    hp = c + 2
    return [
        Card(f'CMD-{faction}-A', faction, c, 'commander', atk, hp),   # 原带击破1，已移除
        Card(f'CMD-{faction}-B', faction, c, 'commander', atk, hp + 1, ''),
        Card(f'CMD-{faction}-C', faction, c + 1, 'commander', atk + 1, hp + 1, ''),
    ]


# ============================================================
# 三、玩家与对局
# ============================================================

class Player:
    def __init__(self, faction: str, name: str, has_supply: bool = False):
        self.faction = faction
        self.name = name
        self.N = FACTION[faction]['N']
        self.fortitude = self.N
        self.deck: List[Card] = []
        self.hand: List[Card] = []
        self.bench: List[Unit] = []
        self.field: List[Unit] = []
        self.energy = 0
        self.energy_max = 0
        self.cmd_copies: Dict[str, int] = {}   # 统帅名 → 手中/牌库剩余同名数
        self.played_cmd_names: List[str] = []  # 已上场的统帅名
        # ---- 军备值（v0.2）----
        self.has_supply = has_supply
        self.supply_faction = faction          # 选项集合归属（实验时可覆盖为其他阵营）
        self.supply = 0
        self.pending_supply: List[dict] = []   # 延迟/分布类效果的待结算事件
        self.supply_spent = 0
        self.amp_next = 0               # 镜庭·千重映：本回合下张法术伤害 +amp

    # ---- 卡组构筑 ----
    def build_deck(self):
        pool = CARDS[self.faction]
        cards: List[Card] = []
        for cd in pool:
            cards.extend([cd] * COPIES)
        # 统帅：3 张同名（集中流）—— 保证能升到 Lv3
        cmds = make_placeholder_commanders(self.faction)
        chosen = cmds[0]
        cards.extend([chosen] * CMD_SLOTS)
        random.shuffle(cards)
        self.deck = cards

    def draw(self, n=1):
        for _ in range(n):
            if not self.deck:
                return False          # 抽空判负
            if len(self.hand) >= HAND_LIMIT:
                continue              # 烧毁
            self.hand.append(self.deck.pop())
        return True

    def opening(self):
        """抽4 → 检索1张统帅 → 起手5张"""
        self.build_deck()
        self.draw(4)
        # 定向检索 1 张统帅（从 33 张里）
        idx = next((i for i, c in enumerate(self.deck) if c.kind == 'commander'), None)
        if idx is not None:
            self.hand.append(self.deck.pop(idx))
        else:
            self.draw(1)
        random.shuffle(self.deck)

    @property
    def units(self) -> List[Unit]:
        return self.bench + self.field

    def commander_level_sum(self) -> int:
        """在场（战场上）统帅等级总和"""
        return sum(u.cmd_level for u in self.field if u.is_commander)

    def can_play(self) -> bool:
        return self.energy > 0 and self.hand and len(self.bench) < BENCH_SIZE


class Game:
    def __init__(self, f1: str, f2: str, seed: Optional[int] = None, supply_on=(False, False)):
        self.rng = random.Random(seed)
        self.p = [Player(f1, 'P0', supply_on[0]), Player(f2, 'P1', supply_on[1])]
        for pl in self.p:
            pl.opening()
        self.round = 0
        self.attacker = 0                      # 攻击令牌持有者
        self.stats = dict(break_triggers=0, fort_direct=0, fort_total=0,
                          cmd_bonus=0, unblocked=0, unblocked_dmg=0)

    # ---------- 主循环 ----------
    def run(self) -> Dict:
        # 起手：随机决定先手
        self.attacker = self.rng.randint(0, 1)
        for r in range(1, MAX_ROUNDS + 1):
            self.round = r
            for pid in (0, 1):
                pl = self.p[pid]
                pl.energy_max = min(ENERGY_CAP, r)
                pl.energy = pl.energy_max
                if not pl.draw(1):
                    return self._result(1 - pid, 'deckout')
            # 行动：先手方先出牌，然后进攻，再后手方
            self._turn(self.attacker)
            if self._check_end():
                return self._result()
            self._turn(1 - self.attacker)
            if self._check_end():
                return self._result()
            self.attacker = 1 - self.attacker
        return self._result(None, 'round_limit')

    def _check_end(self) -> bool:
        return any(pl.fortitude <= 0 for pl in self.p)

    def _result(self, winner=None, reason='fortitude') -> Dict:
        if winner is None:
            winner = next((i for i, pl in enumerate(self.p) if pl.fortitude <= 0), None)
            if winner is not None:
                winner = 1 - winner
        return dict(winner=winner, reason=reason, rounds=self.round,
                    fort=[self.p[0].fortitude, self.p[1].fortitude],
                    sts=[self.p[0].supply_spent, self.p[1].supply_spent],
                    **self.stats)

    # ---------- 一个玩家的回合（贪心 AI）----------
    def _turn(self, pid: int):
        pl = self.p[pid]
        foe = self.p[1 - pid]
        if SUPPLY_ENABLED:
            for u in pl.units:
                u.exhausted = False
                u.chained = False
            self._apply_pending_supply(pid)
            if pl.has_supply:
                self._spend_supply(pid)
        self._play_cards(pl, foe)
        # 进攻决策
        if pl.field:
            self._attack(pid)
        if SUPPLY_ENABLED and pl.has_supply:
            spill = pl.energy
            pl.supply = min(SUPPLY_CAP, pl.supply + spill + SUPPLY_FORCED_PER_TURN)

    def _play_cards(self, pl: Player, foe: Player):
        """贪心：按费用降序，能打就打；单位优先铺场"""
        while True:
            playable = [c for c in pl.hand if c.cost <= pl.energy]
            if not playable:
                break
            # 优先单位（铺场），费用高的优先
            units = [c for c in playable if c.kind in ('unit', 'commander')]
            if units and len(pl.bench) < BENCH_SIZE:
                c = max(units, key=lambda x: x.cost)
            else:
                spells = [c for c in playable if c.kind == 'spell']
                if not spells:
                    break
                c = self._pick_spell(spells, pl, foe)
                if c is None:
                    break
            pl.hand.remove(c)
            pl.energy -= c.cost
            if c.kind == 'spell':
                self._resolve_spell(c, pl, foe)
            else:
                self._summon(c, pl)

    def _pick_spell(self, spells: List[Card], pl: Player, foe: Player) -> Optional[Card]:
        """简单启发：有敌方单位才用解牌/直伤；否则用增益"""
        foe_units = foe.units
        for c in sorted(spells, key=lambda x: -x.cost):
            if c.sp_mode in ('dmg1', 'dmg3', 'kill5', 'aoe'):
                if foe_units:
                    return c
            elif c.sp_mode == 'buff':
                if pl.units:
                    return c
            elif c.sp_mode == 'shield':
                if pl.units:
                    return c
            elif c.sp_mode == 'fort':
                return c
        return None

    def _summon(self, c: Card, pl: Player):
        kw = set(w for w in c.kw.split() if w)
        brk = 0
        for w in list(kw):
            if w.startswith('break'):
                brk = int(w[5:]); kw.discard(w)
        is_cmd = (c.kind == 'commander')
        lvl = 0
        if is_cmd:
            # 若场上已有同名统帅 → 升级
            same = [u for u in pl.field if u.is_commander and u.cmd_name == c.cid]
            if same:
                u = same[0]
                u.cmd_level = min(3, u.cmd_level + 1)
                # 升级超值 k=1.3：Lv2 +1/+1，Lv3 +2/+2（按 C=4~6 近似）
                u.atk += 1
                u.hp += 2
                u.max_hp += 2
                return
            lvl = 1
        if len(pl.bench) >= BENCH_SIZE:
            return    # 军营满 → 直接消失
        u = Unit(card=c, atk=c.atk, hp=c.hp, max_hp=c.hp, kw=kw,
                 break_layers=brk, is_commander=is_cmd, cmd_level=lvl,
                 cmd_name=c.cid if is_cmd else '')
        if 'shield' in kw:
            u.shield = 1
        if 'indomitable' in kw:
            u.indomitable = True
        pl.bench.append(u)

    def _resolve_spell(self, c: Card, pl: Player, foe: Player):
        m = c.sp_mode
        amp = pl.amp_next
        pl.amp_next = 0
        dmg = c.sp_x + amp
        if m == 'dmg1':
            tg = self._best_target(foe.units, dmg)
            if tg: tg.take_damage(dmg, 'spell')
        elif m == 'dmg3':
            for tg in foe.units[:c.sp_n]:
                tg.take_damage(dmg, 'spell')
        elif m == 'kill5':
            tg = min(foe.units, key=lambda u: u.hp) if foe.units else None
            if tg and tg.hp <= dmg: tg.take_damage(999, 'spell')
        elif m == 'aoe':
            for tg in list(foe.units):
                tg.take_damage(dmg, 'spell')
        elif m == 'buff':
            if pl.units:
                tg = max(pl.units, key=lambda u: u.atk + u.hp)
                tg.atk += c.sp_x; tg.hp += c.sp_hp; tg.max_hp += c.sp_hp
        elif m == 'shield':
            if pl.units:
                tg = max(pl.units, key=lambda u: u.atk + u.hp)
                tg.shield = min(2, tg.shield + 1)
        elif m == 'fort':
            dmg = c.sp_x
            foe.fortitude -= dmg
            self.stats['fort_direct'] += dmg
            self.stats['fort_total'] += dmg
        self._cleanup(foe)
        self._cleanup(pl)

    def _best_target(self, units: List[Unit], dmg: int) -> Optional[Unit]:
        """优先能击杀的、其次威胁最大的"""
        if not units: return None
        killable = [u for u in units if u.hp <= dmg and u.shield == 0]
        if killable:
            return max(killable, key=lambda u: u.atk + u.hp)
        return max(units, key=lambda u: u.atk)

    # ---------- 战斗 ----------
    def _attack(self, pid: int):
        atk_pl = self.p[pid]
        def_pl = self.p[1 - pid]
        # 全部战场单位进攻（简化）
        attackers = [u for u in atk_pl.field if u.alive and not u.exhausted and not u.chained]
        if not attackers:
            return
        blockers = self._assign_blockers(attackers, def_pl)
        dealt = 0
        for a in attackers:
            b = blockers.get(id(a))
            if b is None:
                dmg = unblocked_damage(a)
                def_pl.fortitude -= dmg
                self.stats['unblocked'] += 1
                self.stats['unblocked_dmg'] += dmg
                self.stats['fort_total'] += dmg
                dealt += dmg
            else:
                # 互相造成攻击力伤害（同时结算）
                b_died = b.take_damage(a.atk, 'combat')
                a_died = a.take_damage(b.atk, 'combat')
                # 击破：击杀格挡者且自身存活（受 BREAK_ENABLED 控制，当前已停用）
                if BREAK_ENABLED and b_died and not a_died and a.break_layers > 0:
                    def_pl.fortitude -= a.break_layers
                    self.stats['break_triggers'] += 1
                    self.stats['fort_total'] += a.break_layers
                    dealt += a.break_layers
        # 统帅加成：仅在造成城池伤害时附加（受 COMMANDER_BONUS_ENABLED 控制，当前已停用）
        if COMMANDER_BONUS_ENABLED and dealt > 0:
            bonus = atk_pl.commander_level_sum()
            if bonus:
                def_pl.fortitude -= bonus
                self.stats['cmd_bonus'] += bonus
                self.stats['fort_total'] += bonus
        self._cleanup(atk_pl)
        self._cleanup(def_pl)

    def _assign_blockers(self, attackers: List[Unit], def_pl: Player) -> Dict[int, Unit]:
        """贪心格挡：用刚好能活下来的单位挡最大的攻击者"""
        avail = [u for u in def_pl.field if u.alive]
        # 战场不足则从军营补（简化：自动补满）
        used = set()
        assign: Dict[int, Unit] = {}
        for a in sorted(attackers, key=lambda u: -u.atk):
            cands = [u for u in avail if id(u) not in used]
            if not cands:
                continue
            # 优先选"能杀死攻击者或能存活"的
            def score(u):
                kills = u.atk >= a.hp
                survives = u.hp > a.atk
                return (kills, survives, u.atk + u.hp)
            b = max(cands, key=score)
            used.add(id(b))
            assign[id(a)] = b
        return assign

    def _cleanup(self, pl: Player):
        pl.field = [u for u in pl.field if u.alive]
        pl.bench = [u for u in pl.bench if u.alive]
        # 军营 → 战场 补位（自动，最多 5）
        while len(pl.field) < FIELD_SIZE and pl.bench:
            pl.field.append(pl.bench.pop(0))

    # ---------- 军备值（v0.2）----------
    def _supply_targets(self, pl: Player, scope: str) -> List[Unit]:
        us = pl.units
        if scope == 'noncmd_strongest':
            us = [u for u in us if not u.is_commander]
        return us

    def _supply_target_valid(self, opt: dict, pl: Player, foe: Player) -> bool:
        k = opt['kind']
        if k == 'summon':
            return len(pl.bench) < BENCH_SIZE or len(pl.field) < FIELD_SIZE
        if k in ('buff', 'shieldbuff', 'ampbuff'):
            return len(self._supply_targets(pl, opt.get('scope', 'strongest'))) > 0
        if k in ('dmg', 'flexdmg', 'chain'):
            return len(foe.units) > 0
        return False

    def _use_supply(self, opt: dict, pl: Player, foe: Player):
        k = opt['kind']
        if k == 'summon':
            kw = set(w for w in opt.get('kw', '').split() if w)
            u = Unit(card=None, atk=opt['atk'], hp=opt['hp'], max_hp=opt['hp'], kw=kw)
            if 'haste' in kw:
                u.haste = True
                if len(pl.field) < FIELD_SIZE:
                    pl.field.append(u)
                elif len(pl.bench) < BENCH_SIZE:
                    pl.bench.append(u)
            elif len(pl.bench) < BENCH_SIZE:
                pl.bench.append(u)
            return
        if k in ('buff', 'shieldbuff', 'ampbuff'):
            targets = self._supply_targets(pl, opt.get('scope', 'strongest'))
            if not targets:
                return
            tg = max(targets, key=lambda u: u.atk + u.hp)
            tg.atk += opt['atk']; tg.hp += opt['hp']; tg.max_hp += opt['hp']
            if k == 'shieldbuff':
                tg.shield = min(2, tg.shield + 1)
            if k == 'ampbuff':
                pl.amp_next = max(pl.amp_next, opt.get('amp', 1))
            if opt.get('exhausted'):
                tg.exhausted = True
            if opt.get('decay'):
                pl.pending_supply.append(dict(kind='decay', unit=tg,
                                              atk=opt['decay'], left=1))
            turns = opt.get('turns', 1)
            if turns > 1:
                pl.pending_supply.append(dict(kind='buff', unit=tg,
                                              atk=opt['atk'], hp=opt['hp'], left=turns - 1))
            return
        if k == 'dmg':
            tg = self._best_target(foe.units, opt['x'])
            if tg:
                tg.take_damage(opt['x'], 'spell')
            return
        if k == 'chain':
            if foe.units:
                tg = max(foe.units, key=lambda u: u.atk + u.hp)
                tg.chained = True
            return
        if k == 'flexdmg':
            tg = self._best_target(foe.units, 1)
            if tg:
                tg.take_damage(1, 'spell')
            turns = opt.get('turns', 1)
            if turns > 1:
                pl.pending_supply.append(dict(kind='flexdmg', x=1, left=turns - 1))
            return

    def _spend_supply(self, pid: int):
        pl = self.p[pid]
        foe = self.p[1 - pid]
        opts = SUPPLY_OPTS[pl.supply_faction]
        while pl.supply > 0:
            usable = [o for o in opts
                      if o['cost'] <= pl.supply and self._supply_target_valid(o, pl, foe)]
            if not usable:
                break
            opt = max(usable, key=lambda o: o['cost'])
            self._use_supply(opt, pl, foe)
            pl.supply -= opt['cost']
            pl.supply_spent += opt['cost']

    def _apply_pending_supply(self, pid: int):
        pl = self.p[pid]
        for ev in list(pl.pending_supply):
            if ev['kind'] == 'buff':
                u = ev['unit']
                if not u.alive:
                    pl.pending_supply.remove(ev)
                    continue
                u.atk += ev['atk']; u.hp += ev['hp']; u.max_hp += ev['hp']
            elif ev['kind'] == 'flexdmg':
                targets = self.p[1 - pid].units
                if targets:
                    tg = self._best_target(targets, 1)
                    if tg:
                        tg.take_damage(1, 'spell')
            elif ev['kind'] == 'decay':
                u = ev['unit']
                if u.alive:
                    u.atk = max(0, u.atk - ev['atk'])
            ev['left'] -= 1
            if ev['left'] <= 0:
                pl.pending_supply.remove(ev)
        self._cleanup(pl)

    def _end_supply_spill(self, pid: int):
        pl = self.p[pid]
        if not pl.has_supply:
            return
        spill = pl.energy
        pl.supply = min(SUPPLY_CAP, pl.supply + spill + SUPPLY_FORCED_PER_TURN)


def run_supply_experiment(n: int = 2000):
    """受控实验：中性沙河卡组做双方底牌，仅换 supply 选项集合。
    [A] 各阵营选项 vs 无选项 → 每点军备胜率贡献(效率)
    [B] 选项集合两两对打 → 直接比较相对强弱
    """
    global SUPPLY_ENABLED, SUPPLY_FORCED_PER_TURN
    SUPPLY_ENABLED = True
    SUPPLY_FORCED_PER_TURN = 1
    factions = ['sand', 'sky', 'chibi', 'mirror']
    print('=' * 82)
    print('军备值实验（v0.2 · 中性沙河卡组双方底牌 · 仅换 supply 选项集合）')
    print('=' * 82)

    print('\n[A] 选项 vs 无选项  (P0=沙河底牌+该阵营选项, P1=沙河底牌+无)')
    print(f'{"选项":<10}{"P0胜率":>9}{"P0均耗军备":>13}{"每点效率":>11}')
    eff = {}
    for fac in factions:
        wins = 0
        sp = []
        for i in range(n):
            g = Game('sand', 'sand', seed=random.randrange(1 << 30),
                     supply_on=(True, False))
            g.p[0].supply_faction = fac
            r = g.run()
            if r['winner'] == 0:
                wins += 1
            sp.append(r['sts'][0])
        wr = wins / n
        avg_sp = statistics.mean(sp)
        e = (wr - 0.5) / avg_sp if avg_sp > 0 else 0
        eff[fac] = e
        print(f'{FACTION[fac]["name"]:<10}{wr:>9.1%}{avg_sp:>13.2f}{e:>11.3f}')

    print('\n[B] 选项集合两两对打（均沙河底牌；行阵营 P0 胜率 vs 列阵营 P1）')
    hdr = '        ' + ''.join(f'{FACTION[f]["name"][:4]:>9}' for f in factions)
    print(hdr)
    for a in factions:
        row = []
        for b in factions:
            wins = 0
            tot = 0
            for i in range(max(200, n // 3)):
                g = Game('sand', 'sand', seed=random.randrange(1 << 30),
                         supply_on=(True, True))
                g.p[0].supply_faction = a
                g.p[1].supply_faction = b
                r = g.run()
                if r['winner'] is not None:
                    tot += 1
                    if r['winner'] == 0:
                        wins += 1
            row.append(wins / tot if tot else 0)
        print(f'{FACTION[a]["name"][:4]:<8}' + ''.join(f'{v:>9.1%}' for v in row))

    print('\n解读：效率≈每点军备带来的胜率提升；[B] 对角线≈50%，')
    print('      非对角若明显偏离 50% 说明该行选项强于/弱于该列。')


# ============================================================
# 四、批量模拟
# ============================================================

def simulate(f1: str, f2: str, n: int = 2000, seed: int = 42) -> Dict:
    rng = random.Random(seed)
    wins = [0, 0]
    rounds_list = []
    agg = dict(break_triggers=0, fort_direct=0, fort_total=0, cmd_bonus=0,
               unblocked=0, unblocked_dmg=0)
    reasons = {}
    for i in range(n):
        g = Game(f1, f2, seed=rng.randrange(1 << 30))
        r = g.run()
        if r['winner'] is not None:
            wins[r['winner']] += 1
        rounds_list.append(r['rounds'])
        reasons[r['reason']] = reasons.get(r['reason'], 0) + 1
        for k in agg:
            agg[k] += r[k]
    total = sum(wins) or 1
    return dict(
        f1=f1, f2=f2, n=n,
        win1=wins[0] / total, win2=wins[1] / total,
        avg_rounds=statistics.mean(rounds_list),
        med_rounds=statistics.median(rounds_list),
        reasons=reasons,
        break_per_game=agg['break_triggers'] / n,
        unblocked_per_game=agg['unblocked'] / n,
        unblocked_dmg_per_game=agg['unblocked_dmg'] / n,
        cmd_bonus_per_game=agg['cmd_bonus'] / n,
        fort_direct_share=agg['fort_direct'] / max(1, agg['fort_total']),
        fort_total_per_game=agg['fort_total'] / n,
    )


if __name__ == '__main__':
    import sys
    if len(sys.argv) > 1 and sys.argv[1] == 'supply':
        run_supply_experiment(n=1500)
        sys.exit(0)
    else:
        factions = ['sand', 'sky', 'chibi', 'mirror']
    print('=' * 78)
    print('MUF 蒙特卡洛 v0.1 — 骨架对战基线（统帅为占位，特色位为白板）')
    print('=' * 78)
    print(f'{"对阵":<26}{"P0胜率":>8}{"平均回合":>10}{"中位":>7}{"击破/局":>9}{"城池直伤占比":>12}')
    print('-' * 78)
    for f1 in factions:
        for f2 in factions:
            r = simulate(f1, f2, n=1500)
            name = f'{FACTION[f1]["name"]} vs {FACTION[f2]["name"]}'
            print(f'{name:<26}{r["win1"]:>8.1%}{r["avg_rounds"]:>10.1f}'
                  f'{r["med_rounds"]:>7.0f}{r["break_per_game"]:>9.2f}'
                  f'{r["fort_direct_share"]:>12.1%}')
    print('-' * 78)
    r = simulate('sand', 'sky', n=1500)
    print('样例明细（沙河 vs 苍穹）：')
    for k in ['reasons', 'unblocked_per_game', 'cmd_bonus_per_game', 'fort_total_per_game']:
        print(f'  {k}: {r[k]}')
