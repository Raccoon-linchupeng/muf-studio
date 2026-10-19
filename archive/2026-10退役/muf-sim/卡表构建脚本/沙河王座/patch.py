# -*- coding: utf-8 -*-
"""沙河表数值补丁：按《MUF-机制定价锚提案-v1》重算 总VP/预算/Δ（纯值写回，不引入公式）"""
import openpyxl, io, sys
P = 'MUF-沙河王座卡牌清单-v2.xlsx'
wb = openpyxl.load_workbook(P)
ws = wb['常规卡']
# 行号 = 1-based；SD-0n -> 第 n+1 行
# (费, 总VP, 效果文本覆盖, 速度覆盖)
UPD = {
 2:  (1, 3.0, None, None),   3:  (3, 7.0, None, None),   4:  (3, 3.0, None, None),
 5:  (4, 3.6, None, None),   6:  (5, 10.0, None, None),  7:  (2, 1.4, None, None),
 8:  (3, 6.0, None, None),   9:  (4, 9.0, None, None),   10: (3, 7.0, "对 1 名生命值不小于 8 的单位造成 5 点伤害", None),
 11: (6, 13.0, None, None),  12: (2, 6.0, None, None),   13: (2, 5.5, None, None),
 14: (2, 5.8, None, None),   15: (5, 8.1, None, None),   16: (7, 16.5, None, None),
 17: (4, 7.0, "对所有敌方单位造成 1 点伤害；若该单位处于战场，则额外造成 1 点伤害", None),
 18: (2, 5.0, None, None),   19: (6, 13.0, None, None),  20: (3, 3.5, None, None),
 21: (2, 3.4, None, None),   22: (1, 0.8, None, None),   23: (1, 1.4, None, None),
 24: (2, 5.0, None, None),   25: (8, 18.2, None, None),  26: (8, 17.0, None, None),
}
for r, (cost, tot, text, spd) in UPD.items():
    if ws.cell(r, 4).value != cost:
        print('⚠️ 行%d 费用不符：表里 %s，脚本 %s' % (r, ws.cell(r, 4).value, cost)); sys.exit(1)
    typ = ws.cell(r, 5).value
    budget = 2 * cost + (1 if typ == '单位' else -1)
    ws.cell(r, 15, tot)
    ws.cell(r, 16, budget)
    ws.cell(r, 17, round(tot - budget, 1))
    if text: ws.cell(r, 11, text)
    if spd:  ws.cell(r, 6, spd)
    for j in (15, 16, 17):
        ws.cell(r, j).number_format = '0.0'
# 费用曲线：3费5张 / 4费3张（SD-09 由 4→3、SD-16 由 3→4 相抵，仍 4 费 3 张？）
wb.save(P)
print('沙河 patched')
