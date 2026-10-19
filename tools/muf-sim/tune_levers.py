# -*- coding: utf-8 -*-
"""
调参实验 #002：杠杆敏感度分析（苍穹为什么打不过沙河）
======================================================
#001 的结论（假设被证伪）：
  击破总层数 0 → 10，苍穹 vs 沙河 胜率从 2.4% 到 2.2%，**几乎不动**。
  击破触发次数只从 0.72 涨到 1.05（+46%），但胜率没有响应。

⇒ 说明：击破不是瓶颈。我此前在《设计内核》里的判断
  「击破是爽点①的唯一兑现通道，通道越宽越好」——**方向对，但顺序错了**：
  击破要生效，前提是**先能击杀格挡者**。苍穹攻击力上限 5，
  沙河有 5/6、6/7、7 费 5/8 —— **根本杀不动**，加多少层击破都是空转。

本实验目的：找出真正的杠杆。逐个单独施加，看哪个最敏感。

候选杠杆：
  L0 基线
  L1 苍穹单位攻击力 +1
  L2 苍穹单位攻击力 +2
  L3 苍穹单位血量 +1（解决"格挡后死"的问题）
  L4 沙河的 2 费全场 AOE 改为 4 费（削弱对铺场的克制）
  L5 给苍穹一张 7 费无条件击杀（对齐解牌高费锚点）
  L6 苍穹 +1 攻 且 +1 血（组合）
"""
import copy
import muf_sim as M
from muf_sim import Card, FACTION

BASE_SKY = copy.deepcopy(M.CARDS['sky'])
BASE_SAND = copy.deepcopy(M.CARDS['sand'])


def reset():
    M.CARDS['sky'] = copy.deepcopy(BASE_SKY)
    M.CARDS['sand'] = copy.deepcopy(BASE_SAND)


def apply_lever(name: str):
    reset()
    sky = M.CARDS['sky']
    sand = M.CARDS['sand']
    if name == 'L1':   # 苍穹攻击 +1
        for c in sky:
            if c.kind == 'unit': c.atk += 1
    elif name == 'L2':  # 苍穹攻击 +2
        for c in sky:
            if c.kind == 'unit': c.atk += 2
    elif name == 'L3':  # 苍穹血量 +1
        for c in sky:
            if c.kind == 'unit': c.hp += 1
    elif name == 'L4':  # 沙河 AOE 2费 → 4费
        for c in sand:
            if c.sp_mode == 'aoe': c.cost = 4
    elif name == 'L5':  # 给苍穹一张 7 费无条件击杀
        sky.append(Card('CS-X', 'sky', 7, 'spell', sp_mode='dmg1', sp_x=99))
    elif name == 'L6':  # 攻 +1 且 血 +1
        for c in sky:
            if c.kind == 'unit':
                c.atk += 1; c.hp += 1


def measure(name: str, n: int = 1000):
    apply_lever(name)
    a = M.simulate('sky', 'sand', n=n)      # 苍穹先手
    b = M.simulate('sand', 'sky', n=n)      # 苍穹后手
    win = (a['win1'] + (1 - b['win1'])) / 2  # 苍穹平均胜率
    return dict(lever=name, win=win,
                break_per=(a['break_per_game'] + b['break_per_game']) / 2,
                rounds=(a['avg_rounds'] + b['avg_rounds']) / 2)


LABEL = {
    'L0': '基线（什么都不改）',
    'L1': '苍穹单位攻击力 +1',
    'L2': '苍穹单位攻击力 +2',
    'L3': '苍穹单位血量 +1',
    'L4': '沙河 AOE 2费→4费',
    'L5': '苍穹加 7 费无条件击杀',
    'L6': '苍穹 +1攻 且 +1血',
}

if __name__ == '__main__':
    print('=' * 84)
    print('调参实验 #002 · 杠杆敏感度分析')
    print('指标：苍穹对沙河的平均胜率（先手/后手各跑一遍取平均）')
    print('目标区间：45%–55%')
    print('=' * 84)
    print(f'{"杠杆":<10}{"说明":<26}{"苍穹胜率":>10}{"击破/局":>10}{"回合":>8}{"相对基线":>10}')
    print('-' * 84)
    base = None
    for k in ['L0', 'L1', 'L2', 'L3', 'L4', 'L5', 'L6']:
        r = measure(k)
        if base is None:
            base = r['win']
        delta = r['win'] - base
        print(f'{k:<10}{LABEL[k]:<26}{r["win"]:>10.1%}{r["break_per"]:>10.2f}'
              f'{r["rounds"]:>8.1f}{delta:>+10.1%}')
    print('-' * 84)
    reset()
    print('\n读法：相对基线涨幅最大的那一行 = 真正的杠杆。')
    print('     若全都涨不动 ⇒ 说明失衡不在这几个变量里，需要回到结构层（曲线/费用倾向）改。')
