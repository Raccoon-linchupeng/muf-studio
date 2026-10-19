# -*- coding: utf-8 -*-
"""赤壁 v2 数值补丁：只写 总VP/预算/Δ 三列的数字，不触碰任何样式/格式。
   依据《MUF-机制定价锚提案-v1》与《赤壁卡牌评估-v1/v2》的推导。
   行号 = 1-based；CB-0n -> 第 n+1 行（表中另有 连锁=15 行、CB-24 火计船=26 行）
"""
import openpyxl
P = 'MUF-赤壁卡牌清单-v2.xlsx'
wb = openpyxl.load_workbook(P)
ws = wb['常规卡']
# row: (费, 总VP)      预算由 费+类 现算，Δ = 总VP − 预算
D = {
 3:  (4, 3.8),   4:  (2, 1.7),   6:  (4, 6.8),   7:  (1, 3.6),
 10: (3, 2.9),  11: (5, 7.5),  12: (2, 1.0),  13: (2, 5.7),
 14: (3, 7.0),  15: (1, 1.5),  16: (5, 2.6),  18: (2, 6.0),
 19: (4, 8.0),  20: (5, 4.1),  21: (6, 10.4), 22: (8, 4.7),
 23: (4, 6.9),  24: (3, 2.6),  25: (7, 27.0), 26: (3, 5.0),
}
for r, (cost, tot) in D.items():
    if ws.cell(r, 4).value != cost:
        print('!! 行%d 费用不符：表里 %s vs 脚本 %s' % (r, ws.cell(r, 4).value, cost)); raise SystemExit(1)
    typ = ws.cell(r, 5).value
    budget = 2 * cost + (1 if typ == '单位' else -1)
    ws.cell(r, 15, tot)
    ws.cell(r, 16, budget)
    ws.cell(r, 17, round(tot - budget, 1))
# 费用曲线：按当前全部 23 张（含 CB-19~23），两张 token（连锁、火计船）不计入
f = wb['费用曲线']
CURVE = {
 1: ('CB-01、CB-06', 2), 2: ('CB-03、CB-07、CB-11、CB-12、CB-16', 5),
 3: ('CB-04、CB-08、CB-09、CB-13、CB-22', 5), 4: ('CB-02、CB-05、CB-17、CB-21', 4),
 5: ('CB-10、CB-14、CB-15、CB-18', 4), 6: ('CB-19', 1), 7: ('CB-23', 1), 8: ('CB-20', 1),
}
N = sum(v[1] for v in CURVE.values()); S = sum(k*v[1] for k, v in CURVE.items())
for r in range(2, 12):
    for c in range(1, 5): f.cell(r, c, None)
for i, k in enumerate(sorted(CURVE)):
    r = 2 + i
    names, cnt = CURVE[k]
    f.cell(r, 1, k); f.cell(r, 2, cnt)
    f.cell(r, 3, '%.1f%%' % (cnt / N * 100)); f.cell(r, 4, names)
f.cell(10, 1, '合计'); f.cell(10, 2, N); f.cell(10, 3, '100.0%')
f.cell(10, 4, '牌池 %d 张（连锁、火计船为召唤物，不计入）' % N)
f.cell(12, 1, '总费 %d ｜ 平均费用 %.3f' % (S, S / N))
wb.save(P)
print('数值补丁完成：%d 行 + 费用曲线' % len(D))
