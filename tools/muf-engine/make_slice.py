# -*- coding: utf-8 -*-
"""
MUF 垂直切片 · 卡池切片器
==========================
从全量数据层 data/muf_data.json 切出「切片 1」用到的卡池 → data/slice_v1.json。

切片 3（见 MUF-垂直切片-范围方案-v1.md §五）：
  - 阵营：**4 个全上**（沙河王座 / 苍穹神域 / 赤壁 / 镜庭）
  - 常规卡：全卡池 103 张（含 8 张衍生；衍生不进牌库，由效果召唤/生成）
  - 统帅：**12 位全上**，Lv1–Lv3
  - 军备值选项牌：**12 张全上**（四城 × 3 档）
  - 新机制：锁链 / 火攻 / 连锁 / 夜观天象 / 天降陨星 / 织镜 / 增幅 / 反制 / 复制体

用法：
  python make_slice.py           # 生成 data/slice_v1.json
  python make_slice.py --check   # 生成并打印清单
"""

import os
import sys
import json
import argparse

HERE = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(HERE, "data", "muf_data.json")
OUT = os.path.join(HERE, "data", "slice_v1.json")

# ---------- 切片选择（改这里即可调整切片范围）----------
SLICE = {
    "id": "slice_v3",
    "name": "切片 3 · 四阵营全卡池",
    "purpose": "4 阵营可玩 —— 接入赤壁（锁链 / 火攻 / 连锁）与镜庭（织镜 / 增幅 / 反制 / 复制体）",
    "factions": ["SD", "GD", "CB", "MZ"],
    "cards": "ALL",                 # 全卡池（含衍生；衍生不进牌库，由效果召唤/生成）
    "commanders": "ALL",            # ⭐ 切片 3：12 位全上（各阵营 3 位）
    "commander_max_level": 3,
    "armaments": "ALL",             # 军备值选项牌：四城各 3 张 = 12
    "deck": {
        "commander_copies": 3,
        "regular_cards": 30,
        "note": "切片牌库 = 33 张，与正式规则一致",
    },
    "excluded": [
        "跨阵营构筑（规则 §3.4「最多 2 阵营」）—— 切片仍为单阵营预组",
    ],
}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--check", action="store_true")
    args = ap.parse_args()

    if not os.path.exists(SRC):
        sys.exit(f"[×] 缺数据层：{SRC}（先跑 export_data.py）")
    full = json.load(open(SRC, encoding="utf-8"))

    want_cards = None if SLICE["cards"] == "ALL" else set(SLICE["cards"])
    all_cmds = SLICE["commanders"] == "ALL"
    want_cmds = None if all_cmds else set(SLICE["commanders"])

    cards = [c for c in full["cards"]
             if (want_cards is None and c["faction_code"] in SLICE["factions"]) or (want_cards and c["id"] in want_cards)]
    armaments = [a for a in full.get("armaments", [])
                 if SLICE.get("armaments") == "ALL" and a["faction_code"] in SLICE["factions"]]
    commanders = []
    for cm in full["commanders"]:
        if all_cmds and cm["faction_code"] in SLICE["factions"] or (want_cmds and cm["id"] in want_cmds):
            cm2 = dict(cm)
            cm2["levels"] = [lv for lv in cm["levels"]
                             if lv["level"] <= f"Lv{SLICE['commander_max_level']}"]
            commanders.append(cm2)

    # 完整性自检
    got_c = {c["id"] for c in cards}
    got_m = {c["id"] for c in commanders}
    missing = set()
    if want_cards: missing |= (want_cards - got_c)
    if want_cmds: missing |= (want_cmds - got_m)
    if missing:
        sys.exit(f"[×] 切片引用了不存在的 ID：{sorted(missing)}")

    out = {
        "meta": {
            "slice_id": SLICE["id"],
            "name": SLICE["name"],
            "purpose": SLICE["purpose"],
            "factions": SLICE["factions"],
            "commander_max_level": SLICE["commander_max_level"],
            "counts": {"cards": len(cards), "commanders": len(commanders), "armaments": len(armaments)},
            "source": "data/muf_data.json",
            "generator": "tools/muf-engine/make_slice.py",
            "excluded": SLICE["excluded"],
        },
        "deck_rule": SLICE["deck"],
        "cards": cards,
        "commanders": commanders,
        "armaments": armaments,
    }

    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(out, f, ensure_ascii=False, indent=2)

    # 同步输出一份 JS（浏览器 file:// 下无法 fetch 本地 json，必须内联成脚本）
    js_path = OUT.replace(".json", ".js")
    with open(js_path, "w", encoding="utf-8") as f:
        f.write("/* 自动生成：tools/muf-engine/make_slice.py —— 不要手改 */\n")
        f.write("(function(g){ g.MUF_DATA = ")
        json.dump(out, f, ensure_ascii=False)
        f.write("; })(typeof globalThis!=='undefined'?globalThis:this);\n")

    print(f"[√] 已生成 → {OUT}")
    print(f"    常规卡 {len(cards)} ／ 统帅 {len(commanders)}（各到 Lv{SLICE['commander_max_level']}）／ 军备选项 {len(armaments)}")
    if args.check:
        for fac in SLICE["factions"]:
            ids = [c["id"] for c in cards if c["faction_code"] == fac]
            print(f"    {fac}: {len(ids)} 张 → {ids}")
        for cm in commanders:
            print(f"    {cm['id']} {cm['name']}: {[lv['level'] for lv in cm['levels']]}")
        # 统计切片覆盖的动作形态
        trig = {}
        for c in cards:
            t = c.get("status")
            trig[t] = trig.get(t, 0) + 1


if __name__ == "__main__":
    main()
