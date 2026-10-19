# -*- coding: utf-8 -*-
"""苍穹表数值补丁：按《MUF-机制定价锚提案-v1》重算 + 给 GD-13/14/15 起名"""
import openpyxl, sys
P = 'MUF-苍穹神域卡牌清单-v1.xlsx'
wb = openpyxl.load_workbook(P)
ws = wb['常规卡']
# 行 = n+1； (费, 总VP, 新名或None)
UPD = {
 2: (1, 3.0, None),  3: (2, 5.0, None),  4: (3, 7.0, None),  5: (2, 5.1, None),
 6: (5, 11.0, None), 7: (3, 5.8, None),  8: (2, 4.8, None),  9: (3, 7.2, None),
 10: (4, 5.2, None), 11: (5, 10.0, None), 12: (4, 10.0, None), 13: (4, 3.0, None),
 14: (7, 15.2, '盗火的普罗米修斯'),
 15: (8, 13.0, '百臂巨人'),
 16: (3, 3.4, '尼刻的加冕'),
 17: (1, 3.8, None), 18: (6, 13.0, None), 19: (3, 8.0, None), 20: (1, 2.0, None),
 21: (3, 7.0, None), 22: (8, 8.5, None), 23: (2, 3.8, None), 24: (4, 8.0, None),
 25: (3, 4.0, None),
}
for r, (cost, tot, nm) in UPD.items():
    if ws.cell(r, 4).value != cost:
        print('⚠️ 行%d 费用不符：表里 %s，脚本 %s' % (r, ws.cell(r, 4).value, cost)); sys.exit(1)
    typ = ws.cell(r, 5).value
    budget = 2 * cost + (1 if typ == '单位' else -1)
    ws.cell(r, 15, tot); ws.cell(r, 16, budget); ws.cell(r, 17, round(tot - budget, 1))
    if nm: ws.cell(r, 2, nm)
    for j in (15, 16, 17):
        ws.cell(r, j).number_format = '0.0'
    ws.cell(r, 15).number_format = '0.0'
wb.save(P)
print('苍穹 patched')
