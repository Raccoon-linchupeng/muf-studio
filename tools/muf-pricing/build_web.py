#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""从主表 + 系数表 + 逐项账本生成单文件可视化原型 tools/muf-pricing/index.html。

只读主表，不写回，不改任何卡牌数值。
  ./.venv/Scripts/python.exe tools/muf-pricing/build_web.py          生成
  ./.venv/Scripts/python.exe tools/muf-pricing/build_web.py --check   漂移校验（产物数据段是否与源一致）
"""
from __future__ import print_function

import io
import json
import os
import re
import sys
from datetime import datetime

import openpyxl

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, '..', '..'))
XLSX = os.path.join(ROOT, 'MUF-完整卡牌清单-v1.xlsx')
TEMPLATE = os.path.join(HERE, 'index.template.tpl')
OUT = os.path.join(HERE, 'index.html')
START, END = '/*__DATA_START__*/', '/*__DATA_END__*/'


def load_json(name):
    with io.open(os.path.join(HERE, name), encoding='utf-8') as f:
        return json.load(f)


def num(v, default=0):
    return default if v is None or v == '' else v


def build_data():
    pricing = load_json('pricing.json')
    valuation = load_json('valuation.json')
    samples = {c['id']: c for c in valuation['cards']}
    wb = openpyxl.load_workbook(XLSX, data_only=False)
    cards = []

    ws = wb['常规卡']
    for r in range(2, ws.max_row + 1):
        v = [ws.cell(r, c).value for c in range(1, 16)]
        if not v[1]:
            continue
        vp, budget = num(v[12], None), num(v[13], None)
        if vp is None or budget is None:
            continue
        s = samples.get(v[1])
        parts = None
        if s:
            parts = []
            for line in s['lines']:
                p = {'label': line.get('note', line['op']), 'op': line['op'],
                     'qty': line.get('qty', 1)}
                for k in ('coef', 'N', 'factor'):
                    if k in line:
                        p[k] = line[k]
                parts.append(p)
        cards.append({
            'id': v[1], 'name': v[2], 'faction': v[0], 'group': 'regular',
            'cost': v[3], 'type': v[4], 'speed': v[5] or None,
            'vp': vp, 'budget': budget, 'delta': round(vp - budget, 4),
            'effect': v[9] or '', 'status': v[11] or '',
            'parts': parts, 'round_to': s['round_to'] if s else None,
            'speed_coef': ('speed.' + {'瞬时': 'instant', '同步': 'sync', '行动': 'action'}.get(v[5], 'sync')) if s else None,
            'context': s.get('context') if s else None,
            'source': s.get('source') if s else None,
        })

    ws = wb['统帅']
    for r in range(2, ws.max_row + 1):
        v = [ws.cell(r, c).value for c in range(1, 17)]
        if not v[1]:
            continue
        stats, kw, extra, budget = num(v[8]), num(v[9]), num(v[10]), num(v[12])
        vp = stats + kw + extra
        cards.append({
            'id': v[1], 'name': v[2], 'faction': v[0], 'group': 'commander',
            'cost': v[3], 'type': '统帅', 'speed': None, 'level': v[4],
            'vp': vp, 'budget': budget, 'delta': round(vp - budget, 4),
            'effect': v[14] or '', 'status': '',
            'parts': [
                {'label': '本级身材增量（攻+血）', 'op': 'flat', 'qty': stats, 'coef': 'stat_point'},
                {'label': '本级关键词价值', 'op': 'manual', 'qty': kw, 'raw': kw},
                {'label': '本级附加能力价值', 'op': 'manual', 'qty': extra, 'raw': extra},
            ],
            'round_to': 2, 'speed_coef': None, 'context': None,
            'source': '主表 统帅 sheet I/J/K 列（甲口径：每级独立预算）',
        })

    ws = wb['军备值选项']
    for r in range(2, ws.max_row + 1):
        v = [ws.cell(r, c).value for c in range(1, 14)]
        if not v[5]:
            continue
        vp, budget = num(v[7]), num(v[8])
        cards.append({
            'id': 'ARM-%s-%s' % (v[0][:2], v[1]), 'name': v[5], 'faction': v[0],
            'group': 'arm', 'cost': v[2], 'type': v[3], 'speed': v[4] or None,
            'vp': vp, 'budget': budget, 'delta': round(vp - budget, 4),
            'effect': v[6] or '', 'status': '亏幅 ' + str(v[10] or ''),
            'parts': None, 'round_to': None, 'speed_coef': None,
            'context': None, 'source': None,
        })

    gen = datetime.fromtimestamp(os.path.getmtime(XLSX)).strftime('%Y-%m-%d %H:%M')
    return {
        'meta': {
            'generated_from_mtime': gen,
            'source': 'MUF-完整卡牌清单-v1.xlsx（只读）',
            'decision': pricing.get('decisions', {}).get('commander_delta', {}).get('value', '未裁决'),
            'decision_note': pricing.get('decisions', {}).get('commander_delta', {}).get('definition', ''),
            'frozen': True,
            'total': len(cards),
            'expanded': sum(1 for c in cards if c['parts']),
        },
        'budget': pricing['budget'],
        'coefficients': pricing['coefficients'],
        'decisions': pricing.get('decisions', {}),
        'open_decisions': pricing.get('known_open_decisions', []),
        'cards': cards,
    }


def extract_data_block(html):
    if START not in html or END not in html:
        return None
    block = html.split(START, 1)[1].split(END, 1)[0]
    m = re.search(r'const DATA = (.*);\s*$', block, re.S)
    if not m:
        return None
    try:
        return json.loads(m.group(1))
    except ValueError:
        return None


def main():
    data = build_data()
    payload = json.dumps(data, ensure_ascii=False, separators=(',', ':'))
    with io.open(TEMPLATE, encoding='utf-8') as f:
        tpl = f.read()
    assert '/*__MUF_DATA__*/' in tpl, '模板缺少数据占位符'
    html = tpl.replace('/*__MUF_DATA__*/', 'const DATA = ' + payload + ';')

    if '--check' in sys.argv:
        if not os.path.exists(OUT):
            print('DRIFT: 产物不存在')
            return 1
        with io.open(OUT, encoding='utf-8') as f:
            old = extract_data_block(f.read())
        if old is None:
            print('DRIFT: 产物数据段无法解析')
            return 1
        print('CLEAN: 数据段与源一致' if old == data else 'DRIFT: 数据段与源不一致，请重跑生成')
        return 0 if old == data else 1

    with io.open(OUT, 'w', encoding='utf-8') as f:
        f.write(html)
    print('生成 %s（%d 字节）' % (OUT, len(html.encode('utf-8'))))
    print('卡牌 %d 行，其中已展开账本 %d 行（其余仅终值）' %
          (data['meta']['total'], data['meta']['expanded']))
    for g in ('regular', 'commander', 'arm'):
        ds = [c['delta'] for c in data['cards'] if c['group'] == g]
        if ds:
            print('  %-10s n=%3d  Δ均值 %+7.2f  离群(|Δ|>5) %d' %
                  (g, len(ds), sum(ds) / len(ds), sum(1 for d in ds if abs(d) > 5)))
    return 0


if __name__ == '__main__':
    sys.exit(main())
