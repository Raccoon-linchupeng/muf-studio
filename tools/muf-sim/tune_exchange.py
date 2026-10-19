# -*- coding: utf-8 -*-
"""
调参实验 #003：未格挡单位的城池伤害规则 —— 到底要不要像竞品一样兑换攻击力？
============================================================================
你要的那个"准确的结果"。

候选规则：
  flat1      固定 1 点（MUF 原创，现状）
  flat2      固定 2 点
  threshold  固定 1 点，攻击力 ≥5 时额外 1 点（你提过的 B 方案）
  half       攻击力的一半向上取整
  cap3       等于攻击力，上限 3
  power      等于攻击力（HS / LoR 模式，完全兑换）

平衡性单一指标：**各阵营平均胜率的极差**
  （每个阵营对所有对手的平均胜率，取 max − min。越小越平衡，0 = 完全平衡）

同时观测：对局长度、胜利进度来源占比（因为改兑换规则会剧烈压缩对局长度）。
"""
import statistics
import muf_sim as M

FACTIONS = ['sand', 'sky', 'chibi', 'mirror']
NAMES = {f: M.FACTION[f]['name'] for f in FACTIONS}

RULES = [
    ('flat1',     '固定 1 点（MUF 原创）'),
    ('flat2',     '固定 2 点'),
    ('threshold', '固定1点 + 攻击≥5 额外1点'),
    ('half',      '攻击力的一半（向上取整）'),
    ('cap3',      '等于攻击力，上限 3'),
    ('power',     '等于攻击力（HS/LoR 模式）'),
]

N_GAMES = 800


def run_rule(rule: str):
    M.UNBLOCKED_RULE = rule
    res = {}
    for f1 in FACTIONS:
        for f2 in FACTIONS:
            res[(f1, f2)] = M.simulate(f1, f2, n=N_GAMES)
    return res


def summarize(res):
    """每个阵营对所有对手的平均胜率（含镜像），以及极差"""
    avg = {}
    for f in FACTIONS:
        ws = [res[(f, x)]['win1'] for x in FACTIONS] + \
             [1 - res[(x, f)]['win1'] for x in FACTIONS if x != f]
        avg[f] = statistics.mean(ws)
    spread = max(avg.values()) - min(avg.values())
    return avg, spread


if __name__ == '__main__':
    print('=' * 100)
    print('调参实验 #003 · 未格挡单位的城池伤害规则对照')
    print(f'每组对阵 {N_GAMES} 局｜四阵营平均胜率越接近 50% 越平衡｜极差越小越平衡')
    print('=' * 100)

    print(f'\n{"规则":<24}' + ''.join(f'{NAMES[f][:4]:>9}' for f in FACTIONS)
          + f'{"极差":>9}{"平均回合":>10}')
    print('-' * 100)

    allres = {}
    for rule, label in RULES:
        res = run_rule(rule)
        allres[rule] = res
        avg, spread = summarize(res)
        rounds = statistics.mean([res[(a, b)]['avg_rounds'] for a in FACTIONS for b in FACTIONS])
        row = f'{label:<24}'
        for f in FACTIONS:
            row += f'{avg[f]:>9.1%}'
        row += f'{spread:>9.1%}{rounds:>10.1f}'
        print(row)

    print('-' * 100)
    print('\n【现象 1】改成全额兑换后，对局会短到什么程度？')
    for rule, label in RULES:
        res = allres[rule]
        rounds = statistics.mean([res[(a, b)]['avg_rounds'] for a in FACTIONS for b in FACTIONS])
        print(f'  {label:<24} 平均 {rounds:>5.1f} 回合')

    print('\n【现象 2】最失衡的一对：沙河 vs 苍穹')
    print(f'{"规则":<24}{"沙河先手胜率":>14}{"苍穹平均胜率":>14}')
    print('-' * 100)
    for rule, label in RULES:
        res = allres[rule]
        a = res[('sand', 'sky')]['win1']
        b = 1 - res[('sand', 'sky')]['win1']
        c = 1 - res[('sky', 'sand')]['win1']
        print(f'{label:<24}{a:>14.1%}{(b + c) / 2:>14.1%}')

    print('\n【现象 3】胜利进度来自哪里（对方视角的平均每局伤害来源）')
    print(f'{"规则":<24}{"未格挡伤害占比":>16}{"击破占比":>10}{"统帅加成占比":>14}{"法术直伤占比":>14}')
    print('-' * 100)
    for rule, label in RULES:
        res = allres[rule]
        tot = unb = chk = cmd = direct = 0.0
        for a in FACTIONS:
            for b in FACTIONS:
                r = res[(a, b)]
                tot += r['fort_total_per_game']
                unb += r.get('unblocked_dmg_per_game', 0)
                chk += r['break_per_game']
                cmd += r['cmd_bonus_per_game']
                direct += r['fort_total_per_game'] * r['fort_direct_share']
        print(f'{label:<24}{unb / max(tot, 1):>16.1%}{chk / max(tot, 1):>10.1%}'
              f'{cmd / max(tot, 1):>14.1%}{direct / max(tot, 1):>14.1%}')

    print('\n' + '=' * 100)
    print('怎么读：')
    print('  · 若极差在各种规则下都很接近 ⇒ 兑换规则不是平衡的主因 ⇒ 可以放心按自己的模式设计')
    print('  · 若某条规则极差显著更小 ⇒ 那条规则才是关键，但要连带看它对对局长度的破坏')
    print('=' * 100)
