# -*- coding: utf-8 -*-
"""
统帅称号 v5 · 二次定稿（2026-10-12）
用户裁决：用 C 集，但其中 3 条改用 A 集（04-统帅/ 既有称号）。
  CH-01 万王之王      → 不朽的建造者
  CH-02 埃及的拿破仑  → 帝国的征服者
  CC-01 江东都督      → 江东大都督
只改 d_cmd.py 的「名」字段；行尾守 CRLF；每处断言命中 3 次。
"""
import io, os, shutil, datetime

JOBS = [
    ("拉美西斯二世", "万王之王", "不朽的建造者"),
    ("图特摩斯三世", "埃及的拿破仑", "帝国的征服者"),
    ("周瑜", "江东都督", "江东大都督"),
]
P = 'tools/xlsx构建工具/d_cmd.py'

os.makedirs('.workbuddy/tmp/namepatch_bak', exist_ok=True)
ts = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
bak = '.workbuddy/tmp/namepatch_bak/d_cmd.py.' + ts + '.retitle.bak'
shutil.copy2(P, bak)

s = io.open(P, encoding='utf-8', newline='').read()
n_before = s.count('\r\n')

for name, old_t, new_t in JOBS:
    old = '"%s·%s"' % (name, old_t)
    new = '"%s·%s"' % (name, new_t)
    c = s.count(old)
    assert c == 3, '命中异常 %s（%d，应 3）' % (old, c)
    s = s.replace(old, new, c)

io.open(P, 'w', encoding='utf-8', newline='').write(s)

chk = io.open(P, encoding='utf-8', newline='').read()
assert chk.count('\r\n') == n_before, '行尾被改动'
for name, old_t, new_t in JOBS:
    assert chk.count('"%s·%s"' % (name, new_t)) == 3
    assert chk.count('"%s·%s"' % (name, old_t)) == 0
print('OK · 3 条改定；备份 =', bak)
