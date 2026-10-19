# -*- coding: utf-8 -*-
"""
实验 #001-fix：纠正数据源后，重扫击破层数
==========================================
错误溯源（2026-09-28）：
  我此前说"苍穹攻击力上限 5，杀不动沙河的 5/6、6/7，所以击破无解"。
  核查后：**用户从未说过苍穹攻击上限 5。**
  这个数字出自我自己写的两处：
    ① MUF-v1配表v2 第 98 行：CS-11 | 4 费 | 5/4 | 来源=我
    ② 模拟器里我给 CS-13 / CS-15（**留给用户填的特色位**）随手写死的占位值
  也就是说：我拿自己编的占位数字，去限制了一个还没开始的设计。

本实验做什么：
  按用户给苍穹的定位（高费统帅 / 低费单位 / 中费法术 + 「击破、横扫要往高费统帅上放」），
  把攻击力配足，然后重扫击破层数。

  关键修正：**苍穹的高攻击应该长在高费统帅上**，而我的占位统帅只有 4-5 攻。
  这里把统帅改成真正的高攻形态。
"""
import copy
import muf_sim as M
from muf_sim import Card, FACTION

BASE_ALL = copy.deepcopy(M.CARDS)
BASE_SKY = copy.deepcopy(M.CARDS['sky'])
FACTIONS = ['sand', 'sky', 'chibi', 'mirror']


def reset_all():
    M.CARDS.clear()
    M.CARDS.update(copy.deepcopy(BASE_ALL))


def reset():
    M.CARDS['sky'] = copy.deepcopy(BASE_SKY)


def commander_variants(variant: str, break_layers: int):
    """三种统帅配置。费用不变，只重分配攻/血 + 加击破。"""
    c = FACTION['sky']['cmd_cost']          # = 6
    kw = f'break{break_layers}' if break_layers else ''
    if variant == 'orig':      # 原来的占位：低攻击
        return [
            Card('A', 'sky', c, 'commander', 5, 8, kw),
            Card('B', 'sky', c, 'commander', 5, 9, ''),
            Card('C', 'sky', c + 1, 'commander', 6, 9, ''),
        ]
    if variant == 'atk':       # 按"高攻击力阵营 + 击破载体"配足
        return [
            Card('A', 'sky', c, 'commander', 8, 5, kw),
            Card('B', 'sky', c, 'commander', 7, 7, ''),
            Card('C', 'sky', c + 1, 'commander', 9, 6, kw),
        ]
    raise ValueError(variant)


def run(variant: str, unit_shift: int, cmd_break: int, unit_break: int,
        global_shift: int = 0, n=1000):
    reset_all()
    # 全局攻血置换（对齐实验 #004 的口径）
    if global_shift:
        for f in FACTIONS:
            for c in M.CARDS[f]:
                if c.kind == 'unit':
                    c.atk = max(1, c.atk + global_shift)
                    c.hp = max(1, c.hp - global_shift)
        for c in M.CARDS['sky']:
            if c.kind == 'unit':
                c.atk = max(1, c.atk + unit_shift)
                c.hp = max(1, c.hp - unit_shift)
    # 单位上的击破（替代占位数据）
    if unit_break:
        for c in sorted([x for x in M.CARDS['sky'] if x.kind == 'unit'], key=lambda x: -x.cost):
            if c.cost >= 3:
                c.kw = (c.kw + f' break1').strip()
                break
    orig = M.make_placeholder_commanders
    M.make_placeholder_commanders = lambda f: (
        commander_variants(variant, cmd_break) if f == 'sky' else orig(f))
    try:
        a = M.simulate('sky', 'sand', n=n)
        b = M.simulate('sand', 'sky', n=n)
    finally:
        M.make_placeholder_commanders = orig
    win = (a['win1'] + (1 - b['win1'])) / 2
    return dict(win=win, break_per=a['break_per_game'], rounds=a['avg_rounds'])


if __name__ == '__main__':
    print('=' * 88)
    print('实验 #001-fix · 纠正数据源后重扫击破')
    print('（此前结论建立在我自己编的"苍穹攻击上限 5"上，现予以纠正）')
    print('=' * 88)

    print(f'\n{"配置":<40}{"苍穹胜率":>10}{"击破/局":>10}{"回合":>8}')
    print('-' * 88)

    rows = [
        ('原占位统帅（4-5 攻）+ 原配表', 'orig', 0, 0, 0),
        ('原占位统帅 + 击破 2 层', 'orig', 0, 2, 0),
        ('原占位统帅 + 单位 +1攻-1血', 'orig', 1, 0, 0),
        ('原占位统帅 + 单位+1攻 + 统帅击破2', 'orig', 1, 2, 0),
        ('【纠正】高攻统帅（7-9 攻）', 'atk', 0, 0, 0),
        ('【纠正】高攻统帅 + 击破 2 层', 'atk', 0, 2, 0),
        ('【纠正】高攻统帅 + 击破 3 层', 'atk', 0, 3, 0),
        ('【纠正】高攻统帅 + 击破2 + 单位+1攻', 'atk', 1, 2, 0),
        ('【纠正】全套：高攻统帅+击破3+单位+1攻', 'atk', 1, 3, 0),
        # ↓ 与实验 #004 统一口径：全局攻血置换
        ('【对照·全局】+2攻-2血（#004 最优）', 'orig', 0, 0, 0, 2),
        ('【对照·全局】+2攻-2血 + 高攻统帅+击破3', 'atk', 0, 3, 0, 2),
    ]
    base = None
    for row in rows:
        label = row[0]
        r = run(*row[1:])
        if base is None:
            base = r['win']
        print(f'{label:<40}{r["win"]:>10.1%}{r["break_per"]:>10.2f}{r["rounds"]:>8.1f}'
              f'{r["win"] - base:>+10.1%}')
    print('-' * 88)
    reset()
    print('\n读法：如果【纠正】组的击破层数是有效的 ⇒ ')
    print('      说明此前"击破无解"的结论是我的数据源错了，不是设计或规则的问题。')
