# -*- coding: utf-8 -*-
"""MUF 赤壁 常规卡组 → xlsx（纯文本版，按 LoR 设计范式重做 v2）

设计范式来源：《MUF-LoR设计范式学习-v1》
  ① 柱石先行 → ② 冠军配套（先算升级能否达成） → ③ 再画卡 → ④ 平衡
  ⑤ 每个阵营必须显式写「不能做什么」

【柱石】① 法术即武器 ② 连锁反应 ③ 廉价燃料
【弱项】① 解不掉高血量单位（所有解都是伤害型）② 单位脆弱 ③ 无续航（法术一次性）

口径：单位预算 2C+1 ｜ 法术预算 2C−1 ｜ 统帅每级预算 1.5×(2C+1) ｜ Δ = 总VP − 预算VP
新增锚点：法术速度 瞬时×1.15 / 同步×1.00 / 行动×0.85；锁链 1.5 VP/层；无法被格挡 3.5 VP（本表提案）
锚点：统帅表头1/数据2~10；常规卡表头1/数据2~25；费用曲线表头1/数据2~9
"""
try:
    import openpyxl
except ImportError:
    import subprocess, sys
    subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", "openpyxl>=3.1.0"])
    import openpyxl

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule, FormulaRule


def xl(c):
    v = c.removeprefix("#").upper()
    assert len(v) == 6, c
    return "FF" + v


HEAD_BG, HEAD_FG = xl("#4472C4"), xl("#FFFFFF")
INPUT_BG, CALC_BG = xl("#D9E2F3"), xl("#F2F2F2")
SUM_BG, BDC = xl("#2F5597"), xl("#BFBFBF")
OK_BG, OK_FG = xl("#C6EFCE"), xl("#006100")
BAD_BG, BAD_FG = xl("#FFC7CE"), xl("#9C0006")
WARN_BG, WARN_FG = xl("#FFEB9C"), xl("#9C6500")
GREY_BG, GREY_FG = xl("#EDEDED"), xl("#808080")

thin = Side(style="thin", color=BDC)
BD = Border(left=thin, right=thin, top=thin, bottom=thin)
F_HEAD = Font(name="Microsoft YaHei", size=10, bold=True, color=HEAD_FG)
F_BODY = Font(name="Microsoft YaHei", size=10)
F_BOLD = Font(name="Microsoft YaHei", size=10, bold=True)
F_GREY = Font(name="Microsoft YaHei", size=10, italic=True, color=GREY_FG)
F_MONO = Font(name="Consolas", size=10, color=xl("#444444"))
CEN = Alignment(horizontal="center", vertical="center", wrap_text=True)
LTOP = Alignment(horizontal="left", vertical="top", wrap_text=True)

wb = Workbook()
wb.properties.title = "MUF-赤壁卡牌清单-v1"


def header(ws, cols, row=1):
    for i, h in enumerate(cols, 1):
        c = ws.cell(row, i, h)
        c.font, c.fill, c.alignment, c.border = F_HEAD, PatternFill("solid", fgColor=HEAD_BG), CEN, BD
    ws.row_dimensions[row].height = 30


def widths(ws, w):
    for k, v in w.items():
        ws.column_dimensions[k].width = v


# ============================================================
# 统帅
# ============================================================
ws1 = wb.active
ws1.title = "统帅"
header(ws1, ["ID", "统帅", "费用", "等级", "身材", "攻击增量", "血量增量", "身材VP",
             "关键词VP", "附加VP", "总VP", "预算", "Δ", "能力", "升级条件（到下一级）"])
CH = [
    ("CC-01", "周瑜", 3, "Lv1", "2/3 1护盾", 2, 3, 5.0, 1.0, 6.0,
     "打出此牌以及回合开始时，在手牌中生成一张 1 费同步法术「连锁」。\n"
     "连锁：对 1 名敌军单位施加锁链；若已被施加则解除锁链。\n"
     "锁链：拥有锁链的我方单位下一次受到的单体法术伤害，会令所有其他拥有锁链的我方单位受到等额伤害，此后解除所有锁链。",
     "我方为 4 名敌军单位施加锁链"),
    ("CC-01", "周瑜", 3, "Lv2", "+2/+2 → 4/5", 2, 2, 4.0, 0.0, 3.0,
     "新增：回合开始时，对敌方最弱且未被施加锁链的单位施加锁链；若所有敌方单位都被施加锁链，则获得 1 点军备值",
     "我方为 8 名敌军单位施加锁链"),
    ("CC-01", "周瑜", 3, "Lv3", "+2/+2 → 6/7 2护盾", 2, 2, 4.0, 1.0, 4.0,
     "新增：周瑜存活时，我方所有锁链类型法术牌的消耗 −1", "—"),
    ("CC-02", "黄盖", 5, "Lv1", "5/5", 5, 5, 10.0, 0.0, 5.0,
     "攻击时，施放技能「火攻」。\n火攻：对格挡者造成 1 点伤害；若没有格挡者，则摧毁 1 点敌方城池的坚固值。",
     "「火攻」成功施放 1 次"),
    ("CC-02", "黄盖", 5, "Lv2", "+4/+4 → 9/9", 4, 4, 8.0, 0.0, 7.0,
     "新增：攻击时，施放 2 次技能「火攻」", "「火攻」成功施放 4 次"),
    ("CC-02", "黄盖", 5, "Lv3", "+4/+4 → 13/13", 4, 4, 8.0, 0.0, 3.0,
     "新增：升级时，赋予我方所有单位决斗和 1 击破 ⚠️ 击破已移除，此条待重做", "—"),
    ("CC-03", "诸葛亮", 3, "Lv1", "2/3", 2, 3, 5.0, 0.0, 4.0,
     "打出此牌以及回合开始时，固定从「观星 / 陨星」中选择 1 张加入手牌。\n"
     "观星：1 费行动法术，诸葛亮获得 1 法术护盾。\n"
     "陨星：5 费行动法术，消耗诸葛亮全部护盾层数，对 1 名敌方单位造成 3×层数的伤害。",
     "我方打出 1 次陨星"),
    ("CC-03", "诸葛亮", 3, "Lv2", "+1/+1 → 3/4", 1, 1, 2.0, 0.0, 3.0,
     "新增：诸葛亮在场时，我方各处的陨星法术消耗 −2", "我方打出 3 次陨星"),
    ("CC-03", "诸葛亮", 3, "Lv3", "+1/+1 → 4/5 1护盾", 1, 1, 2.0, 1.0, 4.0,
     "新增：回合开始时，诸葛亮获得 1 法术护盾；陨星可额外指定 1 名目标造成等额伤害", "—"),
]
for i, (cid, nm, cost, lv, body, da, dh, bvp, kvp, add, ab, cond) in enumerate(CH):
    r = 2 + i
    budget = round(1.5 * (2 * cost + 1), 1)
    total = round(bvp + kvp + add, 1)
    for j, v in enumerate([cid, nm, cost, lv, body, da, dh, bvp, kvp, add,
                           total, budget, round(total - budget, 1), ab, cond], 1):
        ws1.cell(r, j, v)
    for j in range(1, 16):
        c = ws1.cell(r, j)
        c.border = BD
        c.font = F_BOLD if j in (2, 13) else F_BODY
        c.alignment = CEN if j in (6, 7, 8, 9, 10, 11, 12, 13) else (
            LTOP if j in (14, 15) else Alignment(horizontal="left", vertical="top", wrap_text=True))
        if j in (6, 7, 9, 10):
            c.fill = PatternFill("solid", fgColor=INPUT_BG)
        if j in (8, 11, 12, 13):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
        if j in (8, 9, 10, 11, 12, 13):
            c.number_format = "0.0"
    ws1.row_dimensions[r].height = 60
widths(ws1, {"A": 8, "B": 12, "C": 6, "D": 6, "E": 14, "F": 9, "G": 9, "H": 8,
             "I": 9, "J": 8, "K": 8, "L": 8, "M": 8, "N": 62, "O": 24})
ws1.freeze_panes = "C2"
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=BAD_BG),
    font=Font(color=BAD_FG, bold=True)))
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=OK_BG),
    font=Font(color=OK_FG, bold=True)))

# ============================================================
# 常规卡（24 个卡位）
# ============================================================
ws2 = wb.create_sheet("常规卡")
header(ws2, ["ID", "卡名", "阵营", "费用", "类型", "法术速度", "攻", "血", "关键词",
             "效果行", "效果文本", "典故", "状态", "风险", "总VP", "预算", "Δ"])
FAC = "赤壁"
# (ID, 名, 费, 类, 速度, 攻, 血, kw, 效果文本, 典故, 总VP)   —— 11 个字段
C = [
    # ---- 周瑜层（5）：锁链供给 + 保护周瑜 ----
    ("CB-01", "江东水卒", 1, "单位", "", 2, 1, "", "—",
     "东吴以水军立国。建安十三年曹操南下，周瑜请兵三万，主力即这批水卒。", 3.0),
    ("CB-02", "军令连坐", 2, "法术", "同步", None, None, "",
     "对 2 名敌方单位施加锁链",
     "连坐是秦汉军法：一人失律，同伍共罚。锁链的伤害传递就是这条军法的形状。", 3.0),
    ("CB-03", "系舟之索", 1, "法术", "瞬时", None, None, "",
     "对 1 名敌方单位施加锁链",
     "曹操把船舰首尾相接是他自己的部署——正是这根索，让一炬能连烧。", 1.7),
    ("CB-04", "壁垒之卒", 3, "单位", "", 2, 4, "", "—",
     "周瑜攻江陵时身中流矢仍起身巡营；护住主帅的从来是这种不起眼的人。", 6.0),
    ("CB-05", "一炬连舟", 4, "法术", "同步", None, None, "",
     "对敌方所有拥有锁链的单位各造成 2 点伤害",
     "船舰首尾相接，一炬可连烧。赤壁的伤害从来不是一点，是一片。", 6.4),
    # ---- 黄盖层（5）：攻击权 + 不被格挡 + 攻城 ----
    ("CB-06", "丹杨兵", 1, "单位", "", 1, 2, "", "—",
     "黄盖初为郡吏，后任丹杨都尉，本部兵马即丹杨兵。", 3.0),
    ("CB-07", "夜色掩护", 2, "法术", "瞬时", None, None, "",
     "本回合，我方一个单位获得疾步和 +1/+0",
     "黄盖诈降书送达后，率十艘蒙冲斗舰趁夜出发，各载薪草膏油。", 2.1),
    ("CB-08", "断后的老卒", 3, "单位", "", 4, 2, "疾步", "—",
     "黄盖随孙坚起兵，历孙坚、孙策、孙权三世；这种人的用法永远是我去。", 8.0),
    ("CB-09", "破阵而入", 3, "法术", "瞬时", None, None, "",
     "本回合，我方一个单位无法被格挡",
     "火船冲阵没有回程。黄盖本人中流矢堕水，被救起时吴军已不认得他。", 3.5),
    ("CB-10", "烧而走之", 5, "法术", "同步", None, None, "",
     "摧毁敌方 2 点城池坚固值",
     "《三国志·周瑜传》记黄盖原话：「今寇众我寡，难与持久。然观操军船舰首尾相接，可烧而走也。」", 10.0),
    # ---- 诸葛亮层（5）：叠盾 + 保护 + 陨星 ----
    ("CB-11", "淡泊明志", 1, "法术", "瞬时", None, None, "",
     "使我方一个单位获得 1 层法术护盾",
     "《诫子书》：「非淡泊无以明志，非宁静无以致远。」", 1.2),
    ("CB-12", "草庐的灯", 2, "法术", "同步", None, None, "",
     "使我方一个单位获得 1 层法术护盾，并抽 1 张牌",
     "隆中躬耕十载，207 年他才出山。", 4.0),
    ("CB-13", "屯田吏", 3, "单位", "", 2, 4, "", "—",
     "陈寿定评：于治戎为长，奇谋为短；理民之干，优于将略。他强在治，不在奇。", 6.0),
    ("CB-14", "开诚布公", 2, "法术", "行动", None, None, "",
     "使我方所有单位各获得 1 层法术护盾",
     "《三国志》评他：开诚心，布公道。", 2.6),
    ("CB-15", "北伐的锋矢", 5, "法术", "行动", None, None, "",
     "对 1 名敌方单位造成 5 点伤害",
     "223 年白帝城托孤，此后五次北伐，234 年病逝五丈原。", 8.5),
    # ---- 通用层（3）----
    ("CB-16", "锦帆贼", 2, "单位", "", 3, 2, "", "—",
     "甘宁少时聚众劫掠，以锦缎系船为帆，人称锦帆贼；后投孙权，成东吴一等猛将。", 5.0),
    ("CB-17", "江夏守军", 4, "单位", "", 4, 5, "", "—",
     "江夏是江东与荆州之间的锁钥，黄祖、刘琦先后据守。", 9.0),
    ("CB-18", "赤壁的火势", 5, "法术", "同步", None, None, "",
     "对敌方所有单位造成 2 点伤害",
     "真正烧起来的是黄盖那十艘火船引燃的连环船。", 8.8),
    # ---- 留给你的 6 个卡位 ----
    ("CB-19", "（待命名）", None, "法术", "", None, None, "",
     "待填：周瑜层 —— 第三个锁链供给源。现有供给为周瑜 Lv1（约 1 次/回合）+ CB-02 + CB-03。", "—", None),
    ("CB-20", "（待命名）", None, "法术", "", None, None, "",
     "待填：周瑜层 —— 第二个伤害触发源。锁链需靠对已锁链单位打单体法术才传递，现有只有 CB-04 一张。", "—", None),
    ("CB-21", "（待命名）", None, "法术", "", None, None, "",
     "待填：黄盖层 —— 他的 Lv3 决斗加击破中击破已移除，整条待重做。方向应是让敌方挡不住他。", "—", None),
    ("CB-22", "（待命名）", None, "法术", "", None, None, "",
     "待填：诸葛亮层 —— 一次性大量叠盾的爆发放大器（陨星伤害 = 层数 × 3）。", "—", None),
    ("CB-23", "（待命名）", None, "单位", "", None, None, "",
     "待填：通用 —— 早期站场。赤壁定位低费单位，1–2 费目前共 4 张。", "—", None),
    ("CB-24", "（待命名）", None, "法术", "", None, None, "",
     "待填：通用 —— 反制。全库缺沉默与破护盾；而赤壁自己最依赖护盾与锁链。", "—", None),
]
assert len(C) == 24
for i, row in enumerate(C):
    r = 2 + i
    assert len(row) == 11, (row[0], len(row))
    cid, nm, cost, typ, spd, atk, hp, kw, text, lore, tot = row
    budget = (2 * cost + (1 if typ == "单位" else -1)) if cost is not None else None
    delta = None if (tot is None or budget is None) else round(tot - budget, 1)
    for j, v in enumerate([cid, nm, FAC, cost, typ, spd, atk, hp, kw, "", text, lore,
                           "已设计" if cost else "待填", "", tot, budget, delta], 1):
        if v is not None:
            ws2.cell(r, j, v)
    todo = (cost is None)
    for j in range(1, 18):
        c = ws2.cell(r, j)
        c.border = BD
        c.font = F_GREY if todo else (F_BOLD if j == 2 else F_BODY)
        c.alignment = LTOP if j in (11, 12) else CEN
        if j in (3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15):
            c.fill = PatternFill("solid", fgColor=GREY_BG if todo else INPUT_BG)
        if j in (16, 17):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
        if j in (15, 16, 17):
            c.number_format = "0.0"
        if j in (4, 7, 8):
            c.number_format = "0"
    ws2.cell(r, 1).font = F_MONO
widths(ws2, {"A": 8, "B": 20, "C": 10, "D": 6, "E": 8, "F": 10, "G": 5, "H": 5,
             "I": 12, "J": 14, "K": 56, "L": 44, "M": 10, "N": 8, "O": 7, "P": 7, "Q": 7})
ws2.freeze_panes = "C2"
ws2.auto_filter.ref = "A1:Q25"
for dv, rng in (
    (DataValidation(type="list", formula1='"沙河王座,苍穹神域,赤壁,镜庭"', allow_blank=True), "C2:C25"),
    (DataValidation(type="list", formula1='"单位,法术"', allow_blank=True), "E2:E25"),
    (DataValidation(type="list", formula1='"瞬时,同步,行动"', allow_blank=True), "F2:F25"),
    (DataValidation(type="list", formula1='"已设计,待填,待回填,待重做,已归档,衍生物"', allow_blank=True), "M2:M25"),
):
    ws2.add_data_validation(dv)
    dv.add(rng)
ws2.conditional_formatting.add("Q2:Q25", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=BAD_BG),
    font=Font(color=BAD_FG, bold=True)))
ws2.conditional_formatting.add("Q2:Q25", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=OK_BG),
    font=Font(color=OK_FG, bold=True)))
for kw in ("待填", "待重做"):
    ws2.conditional_formatting.add("M2:M25", FormulaRule(
        formula=[f'$M2="{kw}"'], fill=PatternFill("solid", fgColor=WARN_BG),
        font=Font(color=WARN_FG, bold=True)))
ws2.page_setup.orientation = "landscape"
ws2.page_setup.fitToWidth = 1
ws2.sheet_properties.pageSetUpPr.fitToPage = True
ws2.print_title_rows = "1:1"

# ============================================================
# 费用曲线
# ============================================================
ws3 = wb.create_sheet("费用曲线")
header(ws3, ["费用", "张数", "占比", "该费用的卡"])
CURVE = {
    1: ("CB-01、CB-03、CB-06、CB-11", 4),
    2: ("CB-02、CB-07、CB-12、CB-14、CB-16", 5),
    3: ("CB-04、CB-08、CB-09、CB-13", 4),
    4: ("CB-05、CB-17", 2),
    5: ("CB-10、CB-15、CB-18", 3),
}
N = sum(v[1] for v in CURVE.values())
for i, k in enumerate(sorted(CURVE)):
    r = 2 + i
    names, cnt = CURVE[k]
    for j, v in enumerate([k, cnt, f"{cnt/N*100:.1f}%", names], 1):
        c = ws3.cell(r, j, v)
        c.border, c.font = BD, F_BODY
        c.alignment = CEN if j in (1, 2, 3) else LTOP
        if j in (2, 3):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
    ws3.cell(r, 1).number_format = "0"
R_SUM = 2 + len(CURVE)
for j, v in enumerate(["合计", N, "100.0%", "已设计的 18 张；CB-19~24 未定费，不计入"], 1):
    c = ws3.cell(R_SUM, j, v)
    c.border, c.fill = BD, PatternFill("solid", fgColor=SUM_BG)
    c.font = Font(name="Microsoft YaHei", size=10, bold=True, color=HEAD_FG)
    c.alignment = CEN if j in (1, 2, 3) else LTOP
ws3.cell(R_SUM, 2).number_format = "0"
widths(ws3, {"A": 8, "B": 8, "C": 10, "D": 46})
ws3.cell(R_SUM + 2, 1, f"总费 {sum(k*v[1] for k, v in CURVE.items())} ｜ 平均费用 "
                       f"{sum(k*v[1] for k, v in CURVE.items())/N:.3f}"
                       "　曲线前重后轻，符合「低费单位 + 法术为主」的柱石。待填 6 张宜压在 1–2 费与 6–7 费两端。").font = Font(
    name="Microsoft YaHei", size=9, color=xl("#666666"))

# ============================================================
# 口径参考
# ============================================================
ws4 = wb.create_sheet("口径参考")
ws4.cell(1, 1, "口径参考（本表仅供查阅，不被任何单元格引用）").font = Font(
    name="Microsoft YaHei", size=11, bold=True)
ws4.merge_cells("A1:C1")
header(ws4, ["项", "值", "说明"], row=3)
REF = [
    ("【柱石】", "① 法术即武器 ② 连锁反应 ③ 廉价燃料", "按 LoR 范式先立柱石再画卡"),
    ("【弱项】", "① 解不掉高血量单位 ② 单位脆弱 ③ 无续航", "LoR 式：每个阵营必须显式写不能做什么"),
    ("本阵营定位", "中费统帅 / 低费单位 / 高费法术", "统帅 3 / 5 / 3"),
    ("三条轴", "周瑜=锁链传递｜黄盖=未格挡攻城｜诸葛亮=护盾爆伤", "配套层分工依据"),
    ("单位预算", "2C + 1", "与 LoR 实测一致（1费 2/1、2费 3/2、3费 3/3、5费 5/5）"),
    ("法术预算", "2C − 1", "2026-10-04 起由 2C 下调（法术亏模）"),
    ("统帅每级预算", "1.5 × (2C + 1)", "Lv1/Lv2/Lv3 每级同额"),
    ("Δ", "总VP − 预算VP", "参考刻度，不是及格线（v4 口径）"),
    ("法术三类系数", "瞬时 ×1.15 / 同步 ×1.00 / 行动 ×0.85", "占位假设"),
    ("锁链", "1.5 VP / 层", "提案；推导见《赤壁卡牌评估-v1》§三"),
    ("无法被格挡", "3.5 VP", "提案（对标 LoR 的 Elusive）"),
    ("单体伤害 / AOE", "1 费 = 1 点；X×[1+0.3(N−1)]", "与 LoR 的 Mystic Shot（2费 2 点）一致"),
    ("城池直伤", "2.5 费 / 点", "v1.2 待重定"),
    ("军备值", "上限 3；只花在该城邦 3 张可无限重用的选项牌上", "MUF 没有 LoR 的法术法力 —— 军备值是兜底不是提速"),
    ("法术三分类", "瞬时 / 同步 / 行动", "《玩法详解》§152–154；无「慢速」"),
    ("军营 / 战场", "7 格（统帅占格）/ 5 格", "《玩法详解》§2.2 / §2.3"),
    ("黄盖 Lv3 空位", "「决斗 + 1 击破」—— 击破已移除，整条待重做", "由 CB-21 卡位承接"),
]
for i, (k, v, note) in enumerate(REF):
    r = 4 + i
    ws4.cell(r, 1, k).font = F_BODY
    ws4.cell(r, 2, v).font = F_BOLD
    ws4.cell(r, 3, note).font = F_BODY
    for j in (1, 2, 3):
        c = ws4.cell(r, j)
        c.border = BD
        c.alignment = LTOP if j == 3 else CEN
    ws4.cell(r, 2).fill = PatternFill("solid", fgColor=INPUT_BG)
widths(ws4, {"A": 20, "B": 46, "C": 52})
r0 = 4 + len(REF) + 1
ws4.cell(r0, 1, "维护方式").font = F_BOLD
ws4.cell(r0, 2, "改卡面后告诉 AI → 用统一口径重算 → 回填纯文本。本工作簿不含任何公式。").font = F_BODY
ws4.merge_cells(start_row=r0, start_column=2, end_row=r0, end_column=3)
ws4.cell(r0, 2).alignment = LTOP
ws4.row_dimensions[r0].height = 30

wb.save("E:/Desktop/M-UNIVERSE'S FIGHT/MUF-赤壁卡牌清单-v2.xlsx")
print("saved (no formulas)")
