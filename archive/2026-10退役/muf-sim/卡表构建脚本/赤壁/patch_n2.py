# -*- coding: utf-8 -*-
"""赤壁 v2 数值补丁 #2 —— 按「锁链 = ×N 乘数」修正口径重算。
   只写 总VP/预算/Δ 三列数字，不触碰任何样式。
   新规则：锁链法术造成伤害时按 AOE(X, N) 计价，N 取典型锁链单位数 = 3（保守），N=5 为上限。
   纯施加锁链的牌按「边际赋能」计价：每层锁链的边际 = X×0.3×2 = 0.6X（X 取主力伤害 3 点 → 1.8 VP/层）
"""
import openpyxl
P = 'MUF-赤壁卡牌清单-v2.xlsx'
wb = openpyxl.load_workbook(P)
ws = wb['常规卡']
# row: (费, 总VP, 备注)
D = {
 2:(1,3.0), 3:(4,4.6), 4:(2,2.1), 5:(3,6.0), 6:(4,6.8), 7:(1,3.6), 8:(2,2.1), 9:(3,8.0), 10:(3,2.9),
 11:(5,9.6), 12:(2,1.0), 13:(2,5.7), 14:(3,7.0), 15:(1,1.8), 16:(5,2.6), 17:(5,8.5), 18:(2,6.0),
 19:(4,8.0), 20:(5,2.9), 21:(6,11.0), 22:(8,6.1), 23:(4,8.1), 24:(3,2.6), 25:(7,28.8), 26:(3,5.5),
}
for r,(cost,tot) in D.items():
    if ws.cell(r,4).value != cost:
        print('!! 行%d 费用不符：%s vs %s'%(r,ws.cell(r,4).value,cost)); raise SystemExit(1)
    budget = 2*cost + (1 if ws.cell(r,5).value=='单位' else -1)
    ws.cell(r,15,tot); ws.cell(r,16,budget); ws.cell(r,17,round(tot-budget,1))
wb.save(P)
vals=[(ws.cell(r,1).value, ws.cell(r,15).value, ws.cell(r,17).value)
      for r in range(2,27)]
print('%-8s%8s%8s'%('ID','总VP','Δ'))
for i,t,d in vals:
    if i is None: continue
    print('%-8s%8s%8s'%(i,t,d))
