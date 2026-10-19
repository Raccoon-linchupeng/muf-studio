# -*- coding: utf-8 -*-
"""用 xlsx 权威值重新生成 md 镜像的「二、常规卡」表 + 三、费用曲线"""
import openpyxl, io, re
wb = openpyxl.load_workbook('MUF-沙河王座卡牌清单-v2.xlsx', data_only=True)
ws = wb['常规卡']
def g(r, c): 
    v = ws.cell(r, c).value
    return '' if v is None else str(v)
def d1(x):
    return ('%.1f' % float(x)).replace('-', chr(0x2212))
def s1(x):
    return ('%+.1f' % float(x)).replace('-', chr(0x2212))
rows = []
for r in range(2, 27):
    ID, nm = g(r,1), g(r,2)
    cost, typ, spd = g(r,4), g(r,5), g(r,6)
    atk, hp, kw = g(r,7), g(r,8), g(r,9)
    text, lore, st = g(r,11), g(r,12), g(r,13)
    tot, bud, d = g(r,15), g(r,16), g(r,17)
    body = chr(0x2014) if typ == '法术' else atk + '/' + hp
    flag = ''
    if d:
        ad = abs(float(d))
        flag = ' 🔴' if ad > 5 else (' 🟠' if ad > 2 else '')
    rows.append('| %s | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s | %s | **%s**%s |' % (
        ID, nm, cost, typ, spd, body, kw or chr(0x2014), text or chr(0x2014),
        lore or chr(0x2014), st, d1(tot), d1(bud), s1(d), flag))
tbl = ('| ID | 卡名 | 费 | 类 | 法术速度 | 身材 | 关键词 | 效果 | 典故 | 状态 | 总VP | 预算 | **Δ** |\n'
       '|---|---|---|---|---|---|---|---|---|---|---|---|---|\n' + '\n'.join(rows))
p = 'MUF-常规卡组·沙河王座-v2.md'
s = io.open(p, encoding='utf-8').read()
i = s.index('## 二、常规卡'); j = s.index('## 三、费用曲线')
s = s[:i] + '## 二、常规卡（24 张 · SD-25 为衍生物不计入）\n\n' + tbl + '\n\n' + s[j:]
# 分布/平均行
f = wb['费用曲线']
s = re.sub(r'\*\*分布\*\*（按 `2C−1`）：[^\n]*',
           '**分布**（按 `2C−1`）：贴线 **23** ／ 🟠 偏离 2（SD-04 −3.4、SD-13 +2.8）／ 🔴 离群 **0**', s)
s = re.sub(r'\*\*平均\*\*：单位[^\n]*',
           '**平均**：单位 **+0.17** ｜ 法术 **−0.17** ｜ 全池 **+0.01**', s)
s = s.replace('> ℹ️ SD-16 已于 2026-10-04 改回 3 费并改效果（原与 SD-09 同费同效果的问题已消除）。见评估 v6。',
              '> ℹ️ 2026-10-04 你改了 3 张：**SD-09**（→3费「对血≥8 单位 5 伤」）、**SD-16**（→4费同步「所有敌方 1 点，战场额外 1 点」）、**SD-20**（→行动）。'
              '全部 Δ 已按《MUF-机制定价锚提案-v1》重算。见评估 v7。')
io.open(p, 'w', encoding='utf-8').write(s)
print('md synced')
