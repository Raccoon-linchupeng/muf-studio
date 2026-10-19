# -*- coding: utf-8 -*-
"""2026-10-06 第三轮：按他的四点要求落实

① N 的口径修正（他纠正了我）：**军营 7 格**是场上单位的上限（统帅占 1 格 → 实际单位上限 6），
   不是我说的 5。《基线》§5.4 写的「全场 = 5」与《锚提案》附 10 的「满场 5」都是错的，已改。
   锁链线有 CB-02 引擎维持 → **期望 N 取 4**（保守 3 / 上限 6）。

② 调整 9 张卡（GD-21、SD-15、SD-13、SD-17、CB-02、CB-10、CB-18、CB-20、CB-23）

只改 费用 / 总VP / Δ 三列，**不动卡面任何一个字**，保持全表纯文本。
"""
import openpyxl

# 文件 → {ID: (新费用 or None, 新总VP, 依据)}
ADJUST = {
    "MUF-苍穹神域卡牌清单-v1.xlsx": {
        "GD-21": (7, 14.0,
                  "**降 7 费**。旧 −6.5 是我的定价错误：永久累积增益不该按「重复型×0.5」折。"
                  "重算 N(1+T)×0.85，N=3/T=4.5 → 14.0"),
    },
    "MUF-沙河王座卡牌清单-v2.xlsx": {
        "SD-15": (None, 15.7,
                  "**亡语 3 伤 → 2 伤**。AOE(2,N=2)=5.2×0.9(延迟)=4.7；身材 11 + 4.7"),
        "SD-13": (3, 6.0,
                  "**升 3 费**。定向回收统帅牌：5×1.5=7.5×0.8(要再抽到)=6"),
        "SD-17": (3, 6.0,
                  "**升 3 费**。定向抽统帅牌：4×1.5=6"),
    },
    "MUF-赤壁卡牌清单-v2.xlsx": {
        "CB-02": (None, 8.42,
                  "N=4 重算：1.8×4×0.85(铺满) + 1.8×1×1.5×0.85(每回合补 1 个) = 6.12+2.30"),
        "CB-10": (None, 11.4,
                  "N=4：AOE(3,4) = 3×[1+0.3×3]×2 = 11.4｜⚠️ 高方差（N 1~6），Δ 只作参考"),
        "CB-18": (3, 3.86,
                  "**降 3 费**。N=4：压制 1.4×4=5.6 ×0.6(本回合) ×1.15 = 3.86"),
        "CB-20": (5, 8.67,
                  "**降 5 费**。N=4：1.8×4(铺满) + 3(解除我方锁链的反制) = 10.2 ×0.85"),
        "CB-23": (8, 18.9,
                  "**去掉亡语 + 升 8 费**。9(身材) + 2×5.5×0.9(召唤) = 18.9"),
    },
}

for path, items in ADJUST.items():
    wb = openpyxl.load_workbook(path)
    k = wb["常规卡"]
    rows = {}
    for r in range(2, 40):
        cid = k.cell(r, 1).value
        if cid:
            rows[str(cid).strip()] = r

    print("=" * 26, path)
    for cid, (cost, vp, why) in items.items():
        r = rows[cid]
        if cost is not None:
            k.cell(r, 4, cost)
        c = int(str(k.cell(r, 4).value).strip())
        typ = str(k.cell(r, 5).value or "").strip()
        budget = 2 * c + 1 if typ == "单位" else 2 * c - 1
        old = k.cell(r, 17).value
        k.cell(r, 15, vp)
        k.cell(r, 16, budget)
        k.cell(r, 17, round(vp - budget, 2))
        print("  %-7s %-9s %s费  Δ %s → %s" % (cid, k.cell(r, 2).value, c,
                                              old, round(vp - budget, 2)))
        print("           ← %s" % why)

    for _ws in wb.worksheets:
        for _row in _ws.iter_rows():
            for _c in _row:
                _c.number_format = '@'
    wb.save(path)

print("\n" + "=" * 26, "调整后分档（不含衍生物）")
for path in ADJUST:
    k = openpyxl.load_workbook(path)["常规卡"]
    tie = dev = out = 0
    bad = []
    for r in range(2, 40):
        cid = k.cell(r, 1).value
        d = k.cell(r, 17).value
        if not cid or d is None:
            continue
        if str(cid) in ("SD-25", "CB-24"):
            continue
        if abs(d) <= 2:
            tie += 1
        elif abs(d) <= 5:
            dev += 1
            bad.append((str(cid), round(d, 2)))
        else:
            out += 1
            bad.append((str(cid), round(d, 2)))
    print("  %-32s 贴线 %d / 偏离 %d / 离群 %d  非贴线=%s" % (path, tie, dev, out, bad))
