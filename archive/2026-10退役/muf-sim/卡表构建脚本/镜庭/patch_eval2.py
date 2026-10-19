# -*- coding: utf-8 -*-
"""镜庭清单 v1 · 2026-10-06 第二轮评估回填（**按 ID 定位行**）

这一轮改了什么（都是他指出的定价错误）：
  ① **「交互型 / 高方差」效果我原来给了地板价，严重低估** —— 破盾、一次性抵消技能/法术、
     "赋予 1 层法术护盾"、定向生成统帅牌。它们的价值取决于"挡下/抵消的是什么"，
     挡下一张 7 费击杀就值 14 VP，而模型原按字面（消掉 N 层 = 2 VP）算，是错的。
  ② 他确认的平衡改动：MZ-02→2费、MZ-03→3费、MZ-10→5费 3/5、MZ-S04→4费、MZ-S11→5费、MZ-S12 保持 4费
  ③ 刷新 预算 / 费用曲线 / 口径参考（他每次改费用后，预算列都会过期）

新价（🅒，附依据）：
  破盾（使护盾全部失效）        2 → **7**  它不只是"消掉 N 层"，而是"让一张高费法术/技能真正落地"
  一次性抵消 1 个技能或法术      2 → **7**  对标 LoR 的 Deny（4 费阻止一个技能/法术）
  "赋予 1 层法术护盾" 作为效果   1 → **3**  面值仍按你的定稿 1 VP/层，作为效果按期望挡下的价值折中
  定向生成 1 张场上统帅牌        5 → **9**  统帅 = 1.5 个常规单位(5×1.5=7.5) + 场上只有 3 张的稀缺溢价
  免疫敌方减益                   4 不变   它是被动保险，只有对手真打减益时才兑现，期望低于主动牌
  复制全部增益与特性             6 不变   ⚠️ 方差极大（0 ~ 24），Δ 单值无意义，见评估 §六
"""
import openpyxl

P = "MUF-镜庭卡牌清单-v1.xlsx"
wb = openpyxl.load_workbook(P)
k = wb["常规卡"]

# ID → (总VP, 备注)
VP = {
    "MZ-01": (4.0,  "1/1(2) + 首次受增益+1/+1(2)"),
    "MZ-02": (6.0,  "0/2(2) + 亡语定向抽1张法术(4)｜**升 2 费**"),
    "MZ-03": (8.0,  "0/2(2) + 不屈(2) + 触发不屈+2/+2(4)｜**升 3 费**"),
    "MZ-04": (7.0,  "2/2(4) + 赋予1层法术护盾(3，期望价)"),
    "MZ-05": (6.0,  "0/4(4) + 施法时+1/+0(重复型2)"),
    "MZ-06": (12.0, "1/1(2) + 无双(4) + 复制增益与特性(6，典型)｜⚠️ 方差 0~24"),
    "MZ-07": (8.0,  "3/3(6) + 首次受增益得疾步(2)"),
    "MZ-08": (9.0,  "2/4(6) + 施法回合结束+1/+1(重复型3)"),
    "MZ-09": (11.0, "5/2(7) + 决斗(1) + 条件+3/+0(3，上界)"),
    "MZ-10": (12.0, "3/5(8) + 免疫敌方减益(4)｜**改 5 费 3/5**"),
    "MZ-11": (12.0, "1/8(9) + 按带增益单位数+1/+0(3)"),
    "MZ-12": (14.0, "3/6(9) + 1护盾(1) + 增益型法术−1费(4)"),
    "MZ-S01": (1.4,  "瞬时1.15 × 本回合+1/+1(2×0.6)"),
    "MZ-S02": (2.5,  "+0/+2 或 +2/+0(2) + 二选一(0.5)"),
    "MZ-S03": (4.7,  "行动0.85 × [2伤(4) + 条件抽1张(1.5)]"),
    "MZ-S04": (5.95, "行动0.85 × 破盾(7，期望挡下的法术价值)｜**升 4 费**"),
    "MZ-S05": (2.8,  "瞬时1.15 × 本回合+2/+2(4×0.6)"),
    "MZ-S06": (3.4,  "行动0.85 × 驱散全部增益(4)"),
    "MZ-S07": (1.3,  "行动0.85 × 无法进攻或格挡(1.5)"),
    "MZ-S08": (6.0,  "同步 × 全场+1/+1(3单位×2)"),
    "MZ-S09": (9.2,  "瞬时1.15 × [+2/+2(4) + 1护盾(1) + 抽1张(3)]"),
    "MZ-S10": (4.6,  "瞬时1.15 × 生成1张已打出过的法术(4)"),
    "MZ-S11": (7.65, "行动0.85 × 定向生成1张统帅牌(9)｜**降 5 费**"),
    "MZ-S12": (7.0,  "同步 × 一次性抵消技能/法术(7，对标 LoR 的 Deny 4费)"),
}

# 他确认的平衡改动（费用 / 身材）
COST = {"MZ-02": 2, "MZ-03": 3, "MZ-10": 5, "MZ-S04": 4, "MZ-S11": 5}
STAT = {"MZ-10": (3, 5)}

rows = {}
for r in range(2, 40):
    cid = k.cell(r, 1).value
    if cid:
        rows[str(cid).strip()] = r

missing = [i for i in VP if i not in rows]
assert not missing, "清单里找不到：%s" % missing

for cid, cost in COST.items():
    k.cell(rows[cid], 4, cost)
for cid, (a, h) in STAT.items():
    k.cell(rows[cid], 7, a)
    k.cell(rows[cid], 8, h)

for cid, (vp, note) in VP.items():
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
low = len(buckets.get(1, [])) + len(buckets.get(2, []))
c.cell(row + 2, 1, "总费 {} ｜ 平均费用 {:.3f}".format(tot, tot / n))
c.cell(row + 3, 1, "单位 12 ／ 法术 12（法术占 50%）｜ 1–2 费 {} 张 ｜ "
                   "反制类 3 张（S04 破盾 / S06 驱散 / S07 封锁）".format(low))
c.cell(row + 4, 1, "硬约束：镜庭无低费 AOE ✅（映心照法不会因 AOE 失控）")

# ---- 口径参考：补上"交互型 / 高方差"这一类 ----
kd = wb["口径参考"]
kd.cell(19, 1, "⚠️ 交互型/高方差")
kd.cell(19, 2, "破盾 7｜抵消技能或法术 7｜赋予1层护盾 3｜定向生成统帅牌 9｜复制增益与特性 6(方差0~24)")
kd.cell(19, 3, "这些的 Δ 只作参考 —— 它们的价值取决于对手打了什么，不要用 Δ 去建议降费")
kd.cell(20, 1, "增益型法术")
kd.cell(20, 2, "S01 折光 / S02 一重映 / S05 二重映 / S08 重光 / S09 众镜齐明（共 5 张）")
kd.cell(20, 3, "定义见《统帅技能定稿 v2》：为我方单位加攻/加血/加特性的法术。MZ-12 的减费只作用于这 5 张")

for _ws in wb.worksheets:
    for _row in _ws.iter_rows():
        for _c in _row:
            _c.number_format = '@'
wb.save(P)

k2 = openpyxl.load_workbook(P)["常规卡"]
print("=== 第二轮回填 ===")
tie = dev = out = 0
for cid in VP:
    r = rows[cid]
    d = k2.cell(r, 17).value
    f = "贴线" if abs(d) <= 2 else ("偏离" if abs(d) <= 5 else "离群")
    if f == "贴线": tie += 1
    elif f == "偏离": dev += 1
    else: out += 1
    print(" %-8s %-6s %s费 总VP=%-6s 预算=%-3s Δ=%-6s %s  ← %s"
          % (cid, k2.cell(r, 2).value, k2.cell(r, 4).value,
             k2.cell(r, 15).value, k2.cell(r, 16).value, d, f, VP[cid][1]))
print("贴线 %d / 偏离 %d / 离群 %d" % (tie, dev, out))
