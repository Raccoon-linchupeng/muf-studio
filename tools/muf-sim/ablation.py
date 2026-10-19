# -*- coding: utf-8 -*-
"""
对照实验：定位「沙河 96.8% vs 苍穹 2.5%」的根因
=================================================
两个候选原因：
  (A) 城池坚固值 N 不对称（沙河 17 / 苍穹 13，差 4 点）
  (B) 卡池强度差异（苍穹的高攻击力在 MUF 里无处兑换）

方法：把 N 全部拉平到 15，看失衡是否消失。
  若消失 → 主因是 (A) N 不对称
  若仍在 → 主因是 (B) 卡池结构，N 只是放大器
"""
import statistics
import muf_sim as M

FACTIONS = ['sand', 'sky', 'chibi', 'mirror']


def run_uniform_N(N: int = 15, n: int = 1500):
    """把所有阵营的 N 临时拉平"""
    backup = {f: M.FACTION[f]['N'] for f in FACTIONS}
    for f in FACTIONS:
        M.FACTION[f]['N'] = N
    out = {}
    for f1 in FACTIONS:
        for f2 in FACTIONS:
            r = M.simulate(f1, f2, n=n)
            out[(f1, f2)] = r
    for f in FACTIONS:
        M.FACTION[f]['N'] = backup[f]
    return out


def matrix(res, title):
    print(f'\n{title}')
    print(f'{"P0 \\ P1":<10}' + ''.join(f'{M.FACTION[f]["name"][:4]:>10}' for f in FACTIONS))
    for f1 in FACTIONS:
        row = f'{M.FACTION[f1]["name"][:4]:<10}'
        for f2 in FACTIONS:
            row += f'{res[(f1, f2)]["win1"]:>10.1%}'
        print(row)


def mirror_check(res):
    """对称性检查：P0 vs P1 与 P1 vs P0 应该互补"""
    print('\n对称性自检（A vs B 胜率 + B vs A 胜率 应≈1）：')
    bad = 0
    for i, f1 in enumerate(FACTIONS):
        for f2 in FACTIONS[i + 1:]:
            s = res[(f1, f2)]['win1'] + res[(f2, f1)]['win1']
            flag = '' if 0.90 <= s <= 1.10 else '  ⚠️ 偏差过大'
            if flag: bad += 1
            print(f'  {M.FACTION[f1]["name"]} vs {M.FACTION[f2]["name"]}: {s:.3f}{flag}')
    print(f'  → 不对称对数：{bad}')


if __name__ == '__main__':
    print('=' * 70)
    print('对照实验：N 不对称 vs 卡池结构')
    print('=' * 70)

    print('\n【现状】N = 沙河17 / 苍穹13 / 赤壁15 / 镜庭15')
    cur = {(f1, f2): M.simulate(f1, f2, n=1500) for f1 in FACTIONS for f2 in FACTIONS}
    matrix(cur, '现状胜率矩阵（P0 视角）')

    print('\n【实验组】N 全部拉平到 15')
    uni = run_uniform_N(15, n=1500)
    matrix(uni, 'N=15 统一后胜率矩阵（P0 视角）')

    print('\n' + '=' * 70)
    print('结论：沙河 vs 苍穹 这一对的胜率变化')
    print('=' * 70)
    a1 = cur[('sand', 'sky')]['win1']; a2 = uni[('sand', 'sky')]['win1']
    b1 = cur[('sky', 'sand')]['win1']; b2 = uni[('sky', 'sand')]['win1']
    print(f'  沙河(先) vs 苍穹:  现状 {a1:.1%}  →  N拉平 {a2:.1%}   (Δ {a2-a1:+.1%})')
    print(f'  苍穹(先) vs 沙河:  现状 {b1:.1%}  →  N拉平 {b2:.1%}   (Δ {b2-b1:+.1%})')
    if abs(a1 - 0.5) > 0.3 and abs(a2 - 0.5) > 0.3:
        print('  → 拉平 N 后失衡仍在 ⇒ 主因是【卡池结构】，N 只是放大器')
    elif abs(a1 - 0.5) > 0.3 and abs(a2 - 0.5) <= 0.3:
        print('  → 拉平 N 后失衡消失 ⇒ 主因是【N 不对称】')
    else:
        print('  → 两者都不严重，需进一步分离')

    mirror_check(cur)

    print('\n各阵营平均对局长度（现状）：')
    for f in FACTIONS:
        rs = [cur[(f, x)]['avg_rounds'] for x in FACTIONS] + [cur[(x, f)]['avg_rounds'] for x in FACTIONS]
        print(f'  {M.FACTION[f]["name"]}: {statistics.mean(rs):.1f} 回合')
