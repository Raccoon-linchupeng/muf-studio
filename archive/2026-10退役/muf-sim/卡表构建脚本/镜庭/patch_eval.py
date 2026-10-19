# -*- coding: utf-8 -*-
"""镜庭清单 v1 · 2026-10-06 评估回填（**按 ID 定位行**，不按行号 —— 他可能随时调整行序）

修的是什么错：他改了「费用」和「效果文本」，但「总VP / 预算 / Δ」三列还是改之前的值，
导致一批卡的「预算」与「费用」对不上（例：MZ-S12 已改成 4 费，预算却还写着 8 费的 15）。
本脚本只动这三列 + 费用曲线 + 口径参考，**不动任何卡面内容**。

口径：单位 2C+1 ｜ 法术 2C−1 ｜ 1 属性 = 1 VP ｜ 速度 瞬时×1.15 / 同步×1.00 / 行动×0.85
     「本回合」×0.6 ｜ 重复型 ×1.5 ｜ 疾步/不屈 +2、法术护盾 +1/层、决斗 +1、无双 +4
     抽1张 3 ｜ 定向抽1张 4 ｜ 生成/复制1张 4 ｜ 减费 1.2/点 ｜ 驱散全部增益 4
     破盾 2 ｜ 无法行动 2（本表只"无法进攻或格挡"取 1.5）｜ 免疫敌方减益 4
     一次性抵消 1 个技能/法术 2 ｜ 复制全部增益与特性 6（上界）
"""
import openpyxl

P = "MUF-镜庭卡牌清单-v1.xlsx"
wb = openpyxl.load_workbook(P)
k = wb["常规卡"]

# ID → 总VP（预算由「费用 + 类型」现场算，避免再错）
VP = {
    "MZ-01": 4.0,   "MZ-02": 6.0,   "MZ-03": 8.0,   "MZ-04": 5.0,
    "MZ-05": 6.0,   "MZ-06": 12.0,  "MZ-07": 8.0,   "MZ-08": 9.0,
    "MZ-09": 11.0,  "MZ-10": 13.0,  "MZ-11": 12.0,  "MZ-12": 14.0,
    "MZ-S01": 1.4,  "MZ-S02": 2.5,  "MZ-S03": 4.7,  "MZ-S04": 1.7,
    "MZ-S05": 2.8,  "MZ-S06": 3.4,  "MZ-S07": 1.3,  "MZ-S08": 6.0,
    "MZ-S09": 9.2,  "MZ-S10": 4.6,  "MZ-S11": 4.3,  "MZ-S12": 2.0,
}

rows = {}
for r in range(2, 40):
    cid = k.cell(r, 1).value
    if cid:
        rows[str(cid).strip()] = r

missing = [i for i in VP if i not in rows]
assert not missing, "清单里找不到这些 ID：%s" % missing

for cid, vp in VP.items():
    r = rows[cid]
    cost = int(str(k.cell(r, 4).value).strip())
    typ = str(k.cell(r, 5).value or "").strip()
    budget = 2 * cost + 1 if typ == "单位" else 2 * cost - 1
    k.cell(r, 15, vp)
    k.cell(r, 16, budget)
    k.cell(r, 17, round(vp - budget, 2))

# ---- 费用曲线 ----
c = wb["费用曲线"]
buckets = {}
for cid, r in rows.items():
    cost = int(str(k.cell(r, 4).value).strip())
    buckets.setdefault(cost, []).append(cid)

row = 2
for cost in range(1, 10):
    ids = sorted(buckets.get(cost, []))
    c.cell(row, 1, cost)
    c.cell(row, 2, len(ids))
    c.cell(row, 3, "%.1f%%" % (len(ids) / 24 * 100))
    c.cell(row, 4, "、".join(ids) if ids else "—")
    row += 1
n = sum(len(v) for v in buckets.values())
tot = sum(cost * len(v) for cost, v in buckets.items())
c.cell(row, 1, "合计")
c.cell(row, 2, n)
c.cell(row, 3, "100.0%")
c.cell(row, 4, "牌池 %d 张" % n)
c.cell(row + 2, 1, "总费 %d ｜ 平均费用 %.3f  ⚠️ 超《基线》§7.2 建议区间上沿 3.5" % (tot, tot / n))
low = len(buckets.get(1, [])) + len(buckets.get(2, []))
c.cell(row + 3, 1, "单位 12 ／ 法术 12（法术占 50%）｜ 1–2 费 {} 张 ｜ "
                   "反制类 3 张（S04 破盾 / S06 驱散 / S07 封锁）".format(low))
c.cell(row + 4, 1, "硬约束：镜庭无低费 AOE ✅（映心照法不会因 AOE 失控）")
c.cell(row + 5, 1, "⚠️ 曲线尾部断裂：7 / 8 费 0 张，却有 1 张 9 费（MZ-06）—— 见评估 §五")

kd = wb["口径参考"]
kd.cell(7, 2, "12 张全部带效果（他 2026-10-06 编辑后已无填充位）")
kd.cell(8, 1, "机制轴（12 张）")
kd.cell(8, 2, "受体 / 映照·复制 / 放大(减费) / 法术联动 / 条件触发 / 免疫减益 / 亡语续航")
kd.cell(19, 1, "新增锚点（🅒）")
kd.cell(19, 2, "免疫敌方减益 4｜一次性抵消技能/法术 2｜复制全部增益与特性 6（上界）｜定向抽1张 4")
kd.cell(19, 3, "见《MUF-镜庭卡牌评估-v1》§四·附")

for _ws in wb.worksheets:
    for _row in _ws.iter_rows():
        for _c in _row:
            _c.number_format = '@'

wb.save(P)

k2 = openpyxl.load_workbook(P)["常规卡"]
print("=== 回填结果（按 ID 定位）===")
for cid in VP:
    r = rows[cid]
    d = k2.cell(r, 17).value
    flag = "" if abs(d) <= 2 else ("  ⚠️偏离" if abs(d) <= 5 else "  🔴离群")
    print(" r%-3d %-8s %-6s %s费  总VP=%-5s 预算=%-4s Δ=%-5s%s"
          % (r, cid, k2.cell(r, 2).value, k2.cell(r, 4).value,
             k2.cell(r, 15).value, k2.cell(r, 16).value, d, flag))
bad = [c2 for c2 in VP if abs(k2.cell(rows[c2], 17).value) > 2]
print("非贴线：", bad)
