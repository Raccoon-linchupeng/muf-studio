# -*- coding: utf-8 -*-
"""
调参实验 #001：击破层数扫描
============================
背景（v0.1 实测）：
  苍穹神域 vs 沙河王座 = 3% : 97%。
  对照实验已排除「N 不对称」这个原因（拉平 N 后仍是 3.4% : 96.4%）。
  根因：MUF 未格挡固定 1 点、攻击力不兑换城池伤害 ⇒
        高攻低血单位格挡后死亡，场面越打越空；高攻击阵营结构性死亡。

假设：
  击破（击杀格挡者且存活 → 城池伤害）是攻击力唯一的兑现通道。
  通道越宽，苍穹越能活。

变量：苍穹卡池的击破总层数 total ∈ {0, 2, 4, 6, 8, 10}
约束（已定稿）：≤4 费每张上限 1 层；5–7 费每张上限 2 层。
分配方式：按费用降序铺到最贵的单位上。

副实验：击破是否配「疾步」
  苍穹单位血薄（如 5/4），格挡后可能被反杀 ⇒ 击破难触发。
  疾步（先结算你的攻击伤害，再结算对方）能保住存活 ⇒ 应当显著提高击破触发率。
"""
import copy
import muf_sim as M
from muf_sim import Card, FACTION

BASE_SKY = copy.deepcopy(M.CARDS['sky'])


def reset_sky():
    M.CARDS['sky'] = copy.deepcopy(BASE_SKY)


def set_break(faction: str, total: int) -> int:
    """按费用降序把击破层数铺到卡池单位上，返回实际铺了多少层"""
    cards = M.CARDS[faction]
    for c in cards:
        if 'break' in c.kw:
            c.kw = ' '.join(w for w in c.kw.split() if not w.startswith('break'))
    units = sorted([c for c in cards if c.kind == 'unit'], key=lambda x: -x.cost)
    left = total
    for c in units:
        if left <= 0:
            break
        cap = 1 if c.cost <= 4 else 2
        add = min(cap, left)
        if add:
            c.kw = (c.kw + f' break{add}').strip()
            left -= add
    return total - left


def make_cmd_with_break(faction: str, layers: int):
    """占位统帅，可指定击破层数"""
    c = FACTION[faction]['cmd_cost']
    atk = max(1, c - 1)
    hp = c + 2
    kw = f'break{layers}' if layers else ''
    return [
        Card(f'CMD-{faction}-A', faction, c, 'commander', atk, hp, kw),
        Card(f'CMD-{faction}-B', faction, c, 'commander', atk, hp + 1, ''),
        Card(f'CMD-{faction}-C', faction, c + 1, 'commander', atk + 1, hp + 1, ''),
    ]


def run(total: int, cmd_layers: int, use_haste: bool, n: int = 1200):
    reset_sky()
    placed = set_break('sky', total)
    if use_haste:
        # 把击破优先放在已有疾步的单位上：没有疾步就给击破牌补疾步
        for c in M.CARDS['sky']:
            if 'break' in c.kw and 'haste' not in c.kw:
                c.kw += ' haste'
    orig = M.make_placeholder_commanders
    M.make_placeholder_commanders = lambda f: (
        make_cmd_with_break(f, cmd_layers) if f == 'sky' else orig(f))
    try:
        vs_sand = M.simulate('sky', 'sand', n=n)
        vs_sand_r = M.simulate('sand', 'sky', n=n)
        mirror = M.simulate('sky', 'sky', n=n)
    finally:
        M.make_placeholder_commanders = orig
    return dict(total=total, cmd_layers=cmd_layers, haste=use_haste,
                placed=placed,
                win_vs_sand=vs_sand['win1'],
                win_as_p1=1 - vs_sand_r['win1'],
                break_per=vs_sand['break_per_game'],
                rounds=vs_sand['avg_rounds'],
                mirror=vs_sand['win1'])


if __name__ == '__main__':
    print('=' * 92)
    print('调参实验 #001 · 击破层数扫描（苍穹神域）')
    print('目标：苍穹 vs 沙河 胜率进入 45%–55%｜击破触发 25%–45%｜对局 10–14 回合')
    print('=' * 92)

    print('\n【实验组 1】击破铺在单位上（不带疾步）')
    print(f'{"总层数":>7}{"实铺":>6}{"统帅层":>7}{"苍穹先胜率":>12}{"苍穹后胜率":>12}{"击破/局":>10}{"回合":>7}')
    print('-' * 92)
    for t in (0, 2, 4, 6, 8, 10):
        r = run(t, cmd_layers=0, use_haste=False)
        print(f'{t:>7}{r["placed"]:>6}{0:>7}{r["win_vs_sand"]:>12.1%}'
              f'{r["win_as_p1"]:>12.1%}{r["break_per"]:>10.2f}{r["rounds"]:>7.1f}')

    print('\n【实验组 2】击破 + 疾步（先结算伤害 → 保住存活 → 击破更容易触发）')
    print(f'{"总层数":>7}{"实铺":>6}{"统帅层":>7}{"苍穹先胜率":>12}{"苍穹后胜率":>12}{"击破/局":>10}{"回合":>7}')
    print('-' * 92)
    for t in (0, 2, 4, 6, 8, 10):
        r = run(t, cmd_layers=0, use_haste=True)
        print(f'{t:>7}{r["placed"]:>6}{0:>7}{r["win_vs_sand"]:>12.1%}'
              f'{r["win_as_p1"]:>12.1%}{r["break_per"]:>10.2f}{r["rounds"]:>7.1f}')

    print('\n【实验组 3】击破 + 疾步 + 统帅自带 2 层（击破应长在高费统帅上）')
    print(f'{"总层数":>7}{"实铺":>6}{"统帅层":>7}{"苍穹先胜率":>12}{"苍穹后胜率":>12}{"击破/局":>10}{"回合":>7}')
    print('-' * 92)
    for t in (0, 2, 4, 6, 8, 10):
        r = run(t, cmd_layers=2, use_haste=True)
        print(f'{t:>7}{r["placed"]:>6}{2:>7}{r["win_vs_sand"]:>12.1%}'
              f'{r["win_as_p1"]:>12.1%}{r["break_per"]:>10.2f}{r["rounds"]:>7.1f}')

    reset_sky()
    print('\n' + '=' * 92)
    print('说明：苍穹先胜率 = 苍穹持先手时对沙河的胜率；苍穹后胜率 = 苍穹后手时')
    print('=' * 92)
