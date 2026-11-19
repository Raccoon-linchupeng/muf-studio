#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""MUF 数值模型 P0 骨架：把「人工填好的总VP」变成「可复算的逐项账本」。

只读，不写回主表，不改任何卡牌数值，不跑胜率模拟。

用法（项目根目录下）：
  ./.venv/Scripts/python.exe tools/muf-pricing/recalc.py              打印重算表
  ./.venv/Scripts/python.exe tools/muf-pricing/recalc.py --check      对账，diff 非 0 则退出码 1
  ./.venv/Scripts/python.exe tools/muf-pricing/recalc.py --csv        逐项明细（可导进 Excel 手算核对）
  ./.venv/Scripts/python.exe tools/muf-pricing/recalc.py --whatif speed.action=1.0
      假设分析：临时换一个系数，看全表 Δ 怎么变。只输出，不写任何文件。
  ./.venv/Scripts/python.exe tools/muf-pricing/recalc.py --self-test
      反证：基线必须绿 → 改系数必须变 → 还原必须绿 → 篡改 declared 必须被抓。
"""
from __future__ import print_function

import argparse
import io
import json
import os
import re
import sys
from decimal import Decimal, ROUND_HALF_UP

HERE = os.path.dirname(os.path.abspath(__file__))
D = lambda x: Decimal(str(x))
ZERO = Decimal(0)
ONE = Decimal(1)


def load(name):
    with io.open(os.path.join(HERE, name), encoding='utf-8') as f:
        return json.load(f)


def coef(P, path):
    node = P['coefficients']
    for part in path.split('.'):
        if not isinstance(node, dict) or part not in node:
            raise KeyError('未知系数: ' + path)
        node = node[part]
    if isinstance(node, dict):
        if 'value' not in node:
            raise KeyError('这是系数组不是系数: ' + path)
        return D(node['value'])
    return D(node)


def set_coef(P, path, value):
    node = P['coefficients']
    parts = path.split('.')
    for p in parts[:-1]:
        node = node[p]
    last = parts[-1]
    if isinstance(node[last], dict) and 'value' in node[last]:
        node[last]['value'] = float(value)
    else:
        node[last] = float(value)


def budget(P, card):
    key = {'unit': 'unit', 'spell': 'spell',
           'commander': 'commander_per_level', 'arm': 'unit'}[card['kind']]
    expr = P['budget'][key]
    if not re.match(r'^[0-9C\.\*\+\-\/\(\) ]+$', expr):
        raise ValueError('预算表达式含非法字符: ' + expr)
    return eval(expr, {'__builtins__': {}}, {'C': D(card['cost'])})


def line_vp(P, line):
    op = line['op']
    qty = D(line.get('qty', 1))
    if op == 'flat':
        v = qty * coef(P, line['coef'])
    elif op == 'damage_single':
        v = qty * coef(P, 'damage_single')
    elif op == 'damage_city':
        v = qty * coef(P, 'damage_city')
    elif op == 'aoe':
        n = D(line['N'])
        v = qty * (ONE + coef(P, 'aoe_decay') * (n - ONE)) * coef(P, 'aoe_damage_vp')
    else:
        raise ValueError('未知 op: ' + op)
    if 'factor' in line:
        f = line['factor']
        v *= coef(P, f) if isinstance(f, str) else D(f)
    return v


def calc(P, card):
    lines = [(l, line_vp(P, l)) for l in card['lines']]
    raw = sum((v for _, v in lines), ZERO)
    for m in card.get('modifiers', []):
        if m['op'] != 'multiply':
            raise ValueError('未知 modifier: ' + m['op'])
        raw *= coef(P, m['coef'])
    places = int(card.get('round_to', 2))
    vp = raw.quantize(D(1).scaleb(-places), rounding=ROUND_HALF_UP)
    bud = budget(P, card)
    delta = vp - bud
    d_vp, d_bud, d_delta = (D(card['vp_declared']), D(card['budget_declared']),
                            D(card['delta_declared']))
    diff = (vp - d_vp, bud - d_bud, delta - d_delta)
    return {'id': card['id'], 'name': card['name'], 'lines': lines, 'raw': raw,
            'vp': vp, 'budget': bud, 'delta': delta, 'declared': (d_vp, d_bud, d_delta),
            'diff': diff, 'ok': diff == (ZERO, ZERO, ZERO)}


def compute_all(P, V):
    return [calc(P, c) for c in V['cards']]


def render(rows):
    print('%-8s %-14s %8s %8s %8s %8s %7s' %
          ('ID', '卡名', '总VP', '预算', 'Δ', '主表Δ', '对账'))
    print('-' * 68)
    for r in rows:
        print('%-8s %-14s %8s %8s %8s %8s %7s' %
              (r['id'], r['name'], r['vp'], r['budget'], r['delta'],
               r['declared'][2], 'OK' if r['ok'] else 'DIFF'))
    n_ok = sum(1 for r in rows if r['ok'])
    print('-' * 68)
    print('对账 %d/%d 张一致；Δ 合计 %s' % (n_ok, len(rows), sum((r['delta'] for r in rows), ZERO)))


def render_csv(rows):
    out = [('card', 'line', 'op', 'qty', 'N', 'line_vp', 'raw_total', 'vp_calc',
            'budget_calc', 'delta_calc', 'vp_declared', 'diff')]
    for r in rows:
        for i, (l, v) in enumerate(r['lines'], 1):
            out.append((r['id'], i, l['op'], l.get('qty', 1), l.get('N', ''),
                        v, r['raw'], r['vp'], r['budget'], r['delta'],
                        r['declared'][0], r['diff'][0]))
    for row in out:
        print(','.join(str(x) for x in row))


def self_test(P, V):
    import copy
    base = compute_all(P, V)
    assert all(r['ok'] for r in base), '基线不全绿，后续反证无意义'
    print('[1/4] 基线 diff=0                       PASS')

    P2 = copy.deepcopy(P)
    set_coef(P2, 'damage_single', 3.0)
    changed = [r for r in compute_all(P2, V) if r['diff'][2] != ZERO]
    assert len(changed) >= 3, '改系数后 Δ 没变，模型是死抄数字'
    print('[2/4] 改 damage_single 2→3，%d 张 Δ 跟着变   PASS' % len(changed))

    restored = compute_all(P, V)
    assert all(r['ok'] for r in restored), '还原后没能回到基线'
    print('[3/4] 还原系数后再次 diff=0             PASS')

    V2 = copy.deepcopy(V)
    V2['cards'][0]['vp_declared'] = D(V2['cards'][0]['vp_declared']) + ONE
    caught = [r for r in compute_all(P, V2) if not r['ok']]
    assert caught, '把主表值改错竟然没报错 = 假绿'
    print('[4/4] 篡改 declared 被抓到               PASS')
    print('反证通过：这把尺子会随系数变化，也会发现对不上账。')


def main():
    try:
        sys.stdout.reconfigure(encoding='utf-8')
    except (AttributeError, ValueError):
        pass
    ap = argparse.ArgumentParser(description='MUF 数值模型 P0 重算器（只读）')
    ap.add_argument('--check', action='store_true', help='只判对账结果，用退出码表示')
    ap.add_argument('--csv', action='store_true', help='输出逐项明细，供 Excel 手算复核')
    ap.add_argument('--whatif', action='append', default=[], metavar='PATH=VALUE',
                    help='临时覆盖系数，只输出不写回')
    ap.add_argument('--self-test', action='store_true', help='反证：系数敏感度 + 假绿检测')
    args = ap.parse_args()

    P, V = load('pricing.json'), load('valuation.json')
    for item in args.whatif:
        if '=' not in item:
            ap.error('--whatif 需要 PATH=VALUE')
        path, value = item.split('=', 1)
        set_coef(P, path, value)
        print('[whatif] %s = %s （仅本次运行，未写文件）' % (path, value))

    if args.self_test:
        self_test(P, V)
        return 0

    rows = compute_all(P, V)
    if args.csv:
        render_csv(rows)
    elif args.check:
        bad = [r for r in rows if not r['ok']]
        for r in bad:
            print('DIFF %s: vp %s budget %s delta %s' %
                  (r['id'], r['diff'][0], r['diff'][1], r['diff'][2]))
        print('%d/%d 一致' % (len(rows) - len(bad), len(rows)))
    else:
        render(rows)
    return 0 if all(r['ok'] for r in rows) else 1


if __name__ == '__main__':
    sys.exit(main())
