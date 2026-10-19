import io, re, openpyxl

t = io.open('README.md', encoding='utf-8').read()
blocks = re.findall(r'(?:^\|.*\n)+', t, re.M)
bad = []
for i in range(len(blocks)):
    rows = []
    for x in blocks[i].strip().split('\n'):
        if x.strip():
            rows.append(x)
    counts = set()
    for r in rows:
        counts.add(r.count('|'))
    if len(counts) > 1:
        bad.append((i, sorted(counts)))
print('README 列数不一致的表:', bad if bad else '无')

P = 'MUF-赤壁卡牌清单-v2.xlsx'
wb = openpyxl.load_workbook(P)
ws = wb['常规卡']
n = 0
for w in wb:
    for row in w.iter_rows():
        for c in row:
            if isinstance(c.value, str) and c.value.startswith('='):
                n = n + 1
print('xlsx 表:', wb.sheetnames)
print('公式格:', n)
print('冻结:', ws.freeze_panes)
print('筛选:', ws.auto_filter.ref)
print('校验:', len(ws.data_validations.dataValidation))
print('条件格式:', len(ws.conditional_formatting._cf_rules))

d = openpyxl.load_workbook(P, data_only=True)
c = d['常规卡']
vals = []
for r in range(2, 27):
    i = c.cell(r, 1).value
    if i is None:
        continue
    vals.append((i, c.cell(r, 15).value, c.cell(r, 16).value, c.cell(r, 17).value))
print('%-9s %7s %6s %6s' % ('ID', '总VP', '预算', 'Δ'))
for i, t, b, x in vals:
    print('%-9s %7s %6s %6s' % (i, t, b, x))
out = []
for i, t, b, x in vals:
    if x is not None:
        out.append(x)
over = 0
under = 0
for x in out:
    if x > 2:
        over = over + 1
    if x < -2:
        under = under + 1
print('平均Δ: %+.2f | 超模>2: %d 张 | 亏模<-2: %d 张' % (sum(out) / len(out), over, under))
