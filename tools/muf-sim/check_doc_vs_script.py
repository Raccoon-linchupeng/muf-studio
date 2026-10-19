# -*- coding: utf-8 -*-
"""对拍：文档「二、常规卡」表的 Δ 与 calc_sand_delta.py 的输出是否逐项一致。

2026-10-04 更新（本版）：
  · 脚本改为同时输出 2C / 2C−1 / 2C−2 三档 → 只取「提案 A（2C−1）」那一节
  · 文档表格列序为
      ID | 卡名 | 费 | 类 | 法术速度 | 身材 | 关键词 | 效果 | 典故 | 状态 | 总VP | 预算 | Δ
    Δ 列索引 = 12；脚本侧 Δ 列索引 = 6
"""
import io, os, re, subprocess, sys

HERE = os.path.dirname(os.path.abspath(__file__))          # tools/muf-sim
ROOT = os.path.dirname(os.path.dirname(HERE))              # 项目根（2026-10-08 重构后可任意位置执行）
PY = r"C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/python/versions/3.13.12/python.exe"
DOC = os.path.join(ROOT, "archive", "2026-10退役", "MUF-常规卡组·沙河王座-v2.md")
DOC_START = "## 二、常规卡"
DOC_END = "## 三、费用曲线"
DOC_DELTA_IDX = 12          # 文档表 Δ 列
SCRIPT_DELTA_IDX = 6        # calc_sand_delta.py 输出表 Δ 列
SCRIPT_HEADER = "提案 A"     # 只取 2C−1 那一节

def cells(line):
    return [c.strip().strip("*").strip() for c in line.strip().strip("|").split("|")]

def num(s):
    m = re.search(r"[+\-\u2212]?\d+(?:\.\d+)?", s.replace("\u2212", "-"))
    return float(m.group(0))

doc = io.open(DOC, encoding="utf-8").read()
sec = doc[doc.index(DOC_START):]
sec = sec[:sec.index(DOC_END)]
docd = {}
for line in sec.split("\n"):
    if not line.startswith("| SD-") and "**SD-1" not in line:
        continue
    c = cells(line)
    if len(c) <= DOC_DELTA_IDX:
        continue
    m = re.match(r"SD-\d+", c[0])
    if not m:
        continue
    if not re.search(r"\d", c[DOC_DELTA_IDX]):      # 待填行：Δ 是 —
        continue
    docd[m.group(0)] = (c[1], num(c[DOC_DELTA_IDX]))

out = subprocess.run([PY, os.path.join(HERE, "calc_sand_delta.py")],
                     capture_output=True, text=True, encoding="utf-8").stdout
# 只保留 SCRIPT_HEADER 那一档，遇到下一档标题即停
lines = out.split("\n")
start = next((i for i, l in enumerate(lines) if SCRIPT_HEADER in l), None)
if start is None:
    print("❌ 脚本输出里找不到「%s」小节" % SCRIPT_HEADER)
    sys.exit(1)
end = next((i for i in range(start + 1, len(lines)) if lines[i].startswith("=== ")), len(lines))
out = "\n".join(lines[start:end])

bad = 0
seen = 0
for line in out.split("\n"):
    if not line.startswith("| SD-"):
        continue
    c = cells(line)
    cid, name, delta = c[0], c[1], num(c[SCRIPT_DELTA_IDX])
    seen += 1
    if cid not in docd:
        print("  文档缺:", cid); bad += 1; continue
    dn, dv = docd[cid]
    if dn != name:
        print("  名不符:", cid, name, "vs 文档", dn); bad += 1
    if abs(dv - delta) > 0.05:
        print("  Δ 不符:", cid, "%+.1f" % delta, "vs 文档", "%+.1f" % dv); bad += 1

print("脚本 %d 张 / 文档 %d 张" % (seen, len(docd)))
print("✅ 全部一致" if bad == 0 and seen == len(docd) else "❌ %d 处不一致" % bad)

