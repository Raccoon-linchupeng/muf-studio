# -*- coding: utf-8 -*-
"""
调参实验 #004：攻击权重 w_a 校准（费用中立版）
==================================================
你指出的第一点：我不能只考虑身材不考虑费用。

#002 的 L1/L2/L3/L6 全是"免费加属性不涨费"，任何游戏白送属性都能赢 —— 那只证明了"属性有用"这句废话。

本实验的做法：**总属性点数不变**，只做攻 ⇄ 血 的置换。
  k = +1  ⇒ 所有单位 +1 攻 / −1 血
  k = 0   ⇒ 现状
  k = −1  ⇒ 所有单位 −1 攻 / +1 血

这直接校准 Vanilla 公式里那个我自己拍的系数：
    攻 × w_a + 血 = 2C + 1 ，我定了 w_a = 0.8

判读：
  若 k > 0 时最平衡 ⇒ 攻击被低估了，w_a 应该上调（甚至到 1.0）
  若 k < 0 时最平衡 ⇒ 攻击被高估了，w_a 应该下调

⚠️ 注意：这个实验同时受"未格挡规则"影响，所以要在 flat1（MUF 原创）下跑。
   另有一步：在 power（竞品模式）下重跑同一组 k，看结论是否翻转。
"""
import copy
import statistics
import muf_sim as M

FACTIONS = ['sand', 'sky', 'chibi', 'mirror']
NAMES = {f: M.FACTION[f]['name'] for f in FACTIONS}
BASE = copy.deepcopy(M.CARDS)

N_GAMES = 700


def reset():
    M.CARDS.clear()
    M.CARDS.update(copy.deepcopy(BASE))


def shift(k: int):
    """所有单位 +k 攻 / −k 血（总点数不变）"""
    reset()
    for f in FACTIONS:
        for c in M.CARDS[f]:
            if c.kind == 'unit':
                c.atk = max(1, c.atk + k)
                c.hp = max(1, c.hp - k)


def measure(k: int, rule: str):
    M.UNBLOCKED_RULE = rule
    shift(k)
    res = {}
    for f1 in FACTIONS:
        for f2 in FACTIONS:
            res[(f1, f2)] = M.simulate(f1, f2, n=N_GAMES)
    avg = {}
    for f in FACTIONS:
        ws = [res[(f, x)]['win1'] for x in FACTIONS] + \
             [1 - res[(x, f)]['win1'] for x in FACTIONS if x != f]
        avg[f] = statistics.mean(ws)
    spread = max(avg.values()) - min(avg.values())
    rounds = statistics.mean([res[(a, b)]['avg_rounds'] for a in FACTIONS for b in FACTIONS])
    return avg, spread, rounds


def table(title: str, rule: str):
    print(f'\n{title}')
    print(f'{"攻血置换":<12}' + ''.join(f'{NAMES[f][:4]:>9}' for f in FACTIONS)
          + f'{"极差":>9}{"平均回合":>10}')
    print('-' * 78)
    best = None
    for k in (-1, 0, 1, 2):
        avg, spread, rounds = measure(k, rule)
        row = f'{k:+d}（{"+" + str(k) + "攻" if k > 0 else str(k) + "攻" if k < 0 else "不变"}）：'.ljust(12)
        for f in FACTIONS:
            row += f'{avg[f]:>9.1%}'
        row += f'{spread:>9.1%}{rounds:>10.1f}'
        print(row)
        if best is None or spread < best[1]:
            best = (k, spread, avg)
    print('-' * 78)
    k, spread, avg = best
    print(f'  → 最平衡的是 k = {k:+d}（极差 {spread:.1%}）')
    if k > 0:
        print(f'  → 说明攻击被**低估**，w_a = 0.8 应该上调（k=+1 大致对应 w_a ≈ 1.0）')
    elif k < 0:
        print(f'  → 说明攻击被**高估**，w_a = 0.8 应该下调')
    else:
        print(f'  → 现状的攻血配比已经是最优点，w_a = 0.8 成立')
    return best


if __name__ == '__main__':
    print('=' * 78)
    print('调参实验 #004 · 攻击权重 w_a 校准（费用中立：+k 攻 / −k 血）')
    print(f'每组对阵 {N_GAMES} 局')
    print('=' * 78)

    b1 = table('【A 组】在 MUF 原创规则下（未格挡固定 1 点）', 'flat1')
    b2 = table('【B 组】在竞品规则下（未格挡 = 攻击力）', 'power')

    print('\n' + '=' * 78)
    print('两组对比：')
    print(f'  flat1（MUF 原创）最优点 k = {b1[0]:+d}，极差 {b1[1]:.1%}')
    print(f'  power（竞品模式）最优点 k = {b2[0]:+d}，极差 {b2[1]:.1%}')
    if b1[0] != b2[0]:
        print('  ⇒ 攻击力的最优定价**依赖兑换规则**。两条路不能混着用：')
        print('     选自己的规则，就得用自己的一套 vanilla 系数；照抄竞品的兑换，才用得上它们的系数。')
    else:
        print('  ⇒ 两种规则下最优攻血配比一致，说明这个结论与兑换规则无关。')
    reset()
    M.UNBLOCKED_RULE = 'flat1'
    print('=' * 78)
