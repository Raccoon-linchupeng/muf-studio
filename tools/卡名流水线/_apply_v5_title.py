# -*- coding: utf-8 -*-
"""
统帅称号 v5 落表（2026-10-12）
把「名·称号」写进 tools/xlsx构建工具/d_cmd.py 的「名」字段。

口径：
- 只改 ID 之后紧跟的「名」字段（形如  "CH-01", "拉美西斯二世", ），每个 ID 恰好 3 行（Lv1/Lv2/Lv3）。
- 能力文本里对统帅的引用**保持真名不动**（如 CH-03 Lv2「克利奥帕特拉七世」），
  避免规则文本被称号拉长、也保持"文本内引用统帅用真名"的一致口径。
- 行尾保持 CRLF（d_cmd.py 原为纯 CRLF）。

⚠️ 本脚本是**第一步**。其中 3 条称号随后被用户改定，见 `_retitle_v5.py`：
   拉美西斯二世 万王之王 → 不朽的建造者 ／ 图特摩斯三世 埃及的拿破仑 → 帝国的征服者 ／ 周瑜 江东都督 → 江东大都督。
   **重放请按 `_apply_v5_title.py` → `_retitle_v5.py` 的顺序跑。**
"""
import io, os, shutil, datetime

TITLE = [
    ("CH-01", "拉美西斯二世", "万王之王"),
    ("CH-02", "图特摩斯三世", "埃及的拿破仑"),
    ("CH-03", "克利奥帕特拉七世", "埃及艳后"),
    ("GC-01", "阿喀琉斯", "神怒"),
    ("GC-02", "赫拉克勒斯", "大力神"),
    ("GC-03", "珀尔修斯", "金雨之子"),
    ("CC-01", "周瑜", "江东都督"),
    ("CC-02", "黄盖", "江表虎臣"),
    ("CC-03", "诸葛亮", "卧龙"),
    ("MC-01", "千镜织华", "增幅之主"),
    ("MC-02", "映心照法", "万法之瞳"),
    ("MC-03", "镜外无名", "不被映照者"),
]

P = 'tools/xlsx构建工具/d_cmd.py'

# 备份
os.makedirs('.workbuddy/tmp/namepatch_bak', exist_ok=True)
ts = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
bak = '.workbuddy/tmp/namepatch_bak/d_cmd.py.' + ts + '.bak'
shutil.copy2(P, bak)

s = io.open(P, encoding='utf-8', newline='').read()
assert s.count('\r\n') > 0, '预期 CRLF'

jobs = []
for cid, name, title in TITLE:
    old = '"%s", "%s",' % (cid, name)
    new = '"%s", "%s·%s",' % (cid, name, title)
    jobs.append((cid, old, new, s.count(old)))

bad = [(j[0], j[3]) for j in jobs if j[3] != 3]
assert not bad, '命中次数异常（应为 3）：%s' % bad

for cid, old, new, c in jobs:
    s = s.replace(old, new, c)   # 限定次数，防全局替换（坑#4）

io.open(P, 'w', encoding='utf-8', newline='').write(s)

# 回读校验
chk = io.open(P, encoding='utf-8', newline='').read()
for cid, name, title in TITLE:
    full = '%s·%s' % (name, title)
    assert chk.count(full) == 3, '%s 回读异常' % full
assert chk.count('\r\n') == s.count('\r\n'), '行尾被改动'

print('OK · 12 统帅 × 3 级 = 36 处；备份 =', bak)
