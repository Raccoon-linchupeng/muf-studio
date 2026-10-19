# -*- coding: utf-8 -*-
"""一次性迁移：把设计文档里引用的旧镜庭法术 ID（MZ-S01…MZ-S12）顺延为统一序列（MZ-13…MZ-24）。
映射：MZ-Snn -> MZ-(nn+12)。幂等：替换后不再出现 MZ-S，重复执行无副作用。
只改「活」文档；历史日志（.workbuddy/memory/*.md）保持原样（append-only，不改写历史）。
"""
import re, pathlib

ROOT = pathlib.Path(r"E:\Desktop\M-UNIVERSE'S FIGHT")
FILES = [
    "MUF-城邦选项牌与军备值-v1.md",
    "MUF-交互型效果重评-v1.md",
    "MUF-镜庭卡牌评估-v1.md",
    "README.md",
]
PAT = re.compile(r"MZ-S(\d{2})")

def repl(m):
    return f"MZ-{int(m.group(1)) + 12:02d}"

total = 0
for name in FILES:
    p = ROOT / name
    if not p.exists():
        print(f"  [skip] 不存在: {name}")
        continue
    text = p.read_text(encoding="utf-8")
    new, n = PAT.subn(repl, text)
    if n:
        p.write_text(new, encoding="utf-8")
    # 统计映射分布
    used = sorted(set(PAT.findall(text)))
    print(f"  {name}: 替换 {n} 处" + (f"（旧 ID: {', '.join('MZ-S'+u for u in used)}）" if used else "（无）"))
    total += n
print("合计替换:", total, "处")
