# -*- coding: utf-8 -*-
"""把 d_final.py 的定稿卡名写回 d_card.py / d_arm.py（只改名字字段，不动其他）。"""
import io, os, re, sys

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, HERE)
from d_final import FINAL_CARD, CB_0812, FINAL_ARM

ALL_CARD = dict(FINAL_CARD)
ALL_CARD.update(CB_0812)

# ---- 常规卡：元组第 3 字段为卡名 ----
p = os.path.join(HERE, "..", "xlsx构建工具", "d_card.py")
s = io.open(p, encoding="utf-8").read()
hit = 0
for cid, new in ALL_CARD.items():
    pat = re.compile(r'^(\s*\(\s*"[^"]+"\s*,\s*"%s"\s*,\s*")([^"]*)(")' % re.escape(cid), re.M)
    s2, n = pat.subn(lambda m: m.group(1) + new + m.group(3), s)
    if n:
        hit += n
        s = s2
    else:
        print("!! 未命中:", cid)
io.open(p, "w", encoding="utf-8").write(s)
print("d_card.py 改写命中:", hit, "/", len(ALL_CARD))

# ---- 军备值：元组第 6 字段为名称 ----
p2 = os.path.join(HERE, "..", "xlsx构建工具", "d_arm.py")
s = io.open(p2, encoding="utf-8").read()
hit2 = 0
for (fac, tier), new in FINAL_ARM.items():
    pat = re.compile(r'^(\s*\(\s*"%s"\s*,\s*%d\s*,\s*\d+\s*,\s*"[^"]*"\s*,\s*"[^"]*"\s*,\s*")([^"]*)(")' % (fac, tier), re.M)
    s2, n = pat.subn(lambda m: m.group(1) + new + m.group(3), s)
    if n:
        hit2 += n
        s = s2
    else:
        print("!! 未命中:", fac, tier)
io.open(p2, "w", encoding="utf-8").write(s)
print("d_arm.py 改写命中:", hit2, "/", len(FINAL_ARM))
