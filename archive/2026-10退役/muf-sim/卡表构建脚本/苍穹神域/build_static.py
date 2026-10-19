# -*- coding: utf-8 -*-
"""MUF 苍穹神域卡牌清单 → xlsx（纯文本版，第 2 版）

2026-10-04 第 2 版：并入他 14:12 存盘后的改动 ——
  · 常规卡 24 张全部有了费用与身材（GD-13~15 / GD-19~24 由待填补齐）
  · 多张身材/关键词变动（GD-03 疾步→决斗、GD-05 6/4→8/3、GD-08 去不屈、GD-16 1/2→0/2 …）
  · 全部 总VP / 预算 / Δ 按统一口径重算为纯文本
  · GD-15 的「无双」未定义 → 总VP 留空
  · GD-21 的「慢速」是笔误 → 改回「行动」
  · 状态：凡已填费用+类型+效果的，一律标「已设计」

口径：单位预算 2C+1 ｜ 法术预算 2C−1 ｜ 统帅每级预算 1.5×(2C+1) ｜ Δ = 总VP − 预算VP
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
wb.properties.title = "MUF-苍穹神域卡牌清单-v1"


def header(ws, cols, row=1):
    for i, h in enumerate(cols, 1):
        c = ws.cell(row, i, h)
        c.font, c.fill, c.alignment, c.border = F_HEAD, PatternFill("solid", fgColor=HEAD_BG), CEN, BD
    ws.row_dimensions[row].height = 30


def widths(ws, w):
    for k, v in w.items():
        ws.column_dimensions[k].width = v


# ============================================================
# 统帅（3 位 × 3 级）—— 内容取自他 14:12 存盘版（与我上版一致）
# ============================================================
ws1 = wb.active
ws1.title = "统帅"
header(ws1, ["ID", "统帅", "费用", "等级", "身材", "攻击增量", "血量增量", "身材VP",
             "关键词VP", "附加VP", "总VP", "预算", "Δ", "能力", "升级条件（到下一级）"])
CH = [
    ("GC-01", "阿喀琉斯", 3, "Lv1", "5/2 疾步", 5, 2, 7.0, 2.0, 1.8,
     "若本回合我方拥有进攻权，本回合获得 +0/+2", "在场时敌方阵亡 2 个单位"),
    ("GC-01", "阿喀琉斯", 3, "Lv2", "+2/+2 → 7/4", 2, 2, 4.0, 0.0, 3.2,
     "新增：升级时，立刻对敌方所有生命值不小于 5 的单位造成 2 点伤害", "在场时敌方阵亡 4 个单位"),
    ("GC-01", "阿喀琉斯", 3, "Lv3", "+2/+2 → 9/6", 2, 2, 4.0, 0.0, 4.0,
     "新增：回合结束时，击杀敌方所有攻击力 ≤3 的单位", "—"),
    ("GC-02", "赫拉克勒斯", 8, "Lv1", "8/6", 8, 6, 14.0, 0.0, 0.0,
     "回合开始时，在手牌中生成 1 张法术「升格」。\n升格（1 费瞬时法术）：将 1 名我方单位的攻击力提升至 8 点。",
     "我方攻击力不小于 8 的单位攻击 4 次"),
    ("GC-02", "赫拉克勒斯", 8, "Lv2", "+6/+6 → 14/12", 6, 6, 12.0, 0.0, 0.0,
     "攻击时，战场上我方每拥有 1 名攻击力不小于 8 的单位，赋予此牌 +2/+0",
     "我方攻击力不小于 8 的单位攻击 8 次"),
    ("GC-02", "赫拉克勒斯", 8, "Lv3", "+6/+6 → 20/18", 6, 6, 12.0, 0.0, 0.0,
     "攻击时，施放技能「天赐神力」。\n天赐神力：赫拉克勒斯每拥有 10 点攻击力，对敌方城邦造成 2 点伤害。",
     "—"),
    ("GC-03", "珀尔修斯", 6, "Lv1", "4/4 决斗", 4, 4, 8.0, 1.0, 8.0,
     "打出此牌以及攻击时，永久获得 +2/+2", "本牌局我方累计击杀 6 个敌方单位"),
    ("GC-03", "珀尔修斯", 6, "Lv2", "+4/+4 → 8/8", 4, 4, 8.0, 0.0, 4.0,
     "新增：在场时，敌方非统帅单位攻击力 −2", "本牌局我方击杀 1 个敌方统帅"),
    ("GC-03", "珀尔修斯", 6, "Lv3", "+4/+4 +2 法术护盾", 4, 4, 8.0, 2.0, 3.0,
     "新增：攻击中击杀敌方统帅时，获得 +4/+0 与不屈", "—"),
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
    ws1.row_dimensions[r].height = 42
widths(ws1, {"A": 8, "B": 15, "C": 6, "D": 6, "E": 15, "F": 9, "G": 9, "H": 8,
             "I": 9, "J": 8, "K": 8, "L": 8, "M": 8, "N": 52, "O": 26})
ws1.freeze_panes = "C2"
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=BAD_BG),
    font=Font(color=BAD_FG, bold=True)))
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=OK_BG),
    font=Font(color=OK_FG, bold=True)))

# ============================================================
# 常规卡（24 张，全部已有费用）
# ============================================================
ws2 = wb.create_sheet("常规卡")
header(ws2, ["ID", "卡名", "阵营", "费用", "类型", "法术速度", "攻", "血", "关键词",
             "效果行", "效果文本", "典故", "状态", "风险", "总VP", "预算", "Δ"])
FAC = "苍穹神域"
# (ID, 卡名, 费, 类, 速度, 攻, 血, 关键词, 效果文本, 典故, 总VP)
C = [
    ("GD-01", "轻盾散兵", 1, "单位", "", 2, 1, "",
     "—", "希腊轻装散兵（peltast），持小圆盾与标枪，负责开战前的骚扰与拉锯。", 3.0),
    ("GD-02", "阿尔戈斯的持矛者", 2, "单位", "", 4, 1, "",
     "—", "阿尔戈斯是赫拉的主城，出重装步兵。4 攻是这批人的全部家当。", 5.0),
    ("GD-03", "马拉松的信使", 3, "单位", "", 4, 2, "决斗",
     "—", "斐迪庇第斯从马拉松跑回雅典报捷，喊完「我们胜利了」就倒下。", 7.0),
    ("GD-04", "阿尔忒弥斯的箭", 2, "法术", "行动", None, None, "",
     "对 1 个非统帅敌方单位造成 3 点伤害",
     "荷马把瘟疫与猝死都写成阿波罗或阿尔忒弥斯的箭。", 6.0),
    ("GD-05", "阿瑞斯的亲兵", 5, "单位", "", 8, 3, "",
     "—", "阿瑞斯在《伊利亚特》里被雅典娜打伤，是战神里最不体面的一个；但他的亲兵确实是硬骨头。", 11.0),
    ("GD-06", "涅墨亚的桂冠", 3, "法术", "瞬时", None, None, "",
     "我方一个单位获得 +2/+0，并抽 1 张牌",
     "涅墨亚运动会与奥林匹亚并列，桂冠是希腊世界最硬的背书。", 5.0),
    ("GD-07", "迈锡尼的持盾者", 2, "单位", "", 2, 1, "",
     "打出此牌时，本回合获得 +3/+0",
     "迈锡尼是阿伽门农的王城，狮子门外站的就是这批人。", 4.8),
    ("GD-08", "温泉关的守兵", 3, "单位", "", 4, 2, "",
     "打出此牌时，本回合获得不屈",
     "三百斯巴达人守到最后一个。「不屈」这个词就是为这段写的。", 7.2),
    ("GD-09", "宙斯的雷霆", 4, "法术", "行动", None, None, "",
     "对至多 2 个敌方单位各造成 2 点伤害",
     "雷霆是宙斯唯一的武器，也是希腊人对「不可抗」的写法。", 5.2),
    ("GD-10", "塔罗斯", 5, "单位", "", 5, 3, "",
     "亡语：此牌阵亡时，赋予我方攻击力不小于 5 的单位 +0/+2",
     "克里特的青铜巨人，每日绕岛巡行三圈；唯一弱点是脚踝的一根血管。", 10.0),
    ("GD-11", "阿尔戈号的水手", 4, "单位", "", 5, 2, "决斗",
     "此牌攻击时，获得疾步",
     "伊阿宋的五十位英雄，去科尔基斯取金羊毛——希腊神话里最著名的一次远征。", 10.0),
    ("GD-12", "雅典娜的埃癸斯", 4, "法术", "瞬时", None, None, "",
     "赋予我方一名攻击力不小于 5 的单位 2 层法术护盾",
     "埃癸斯是雅典娜的护盾，中央镶着美杜莎的首级；珀尔修斯借的正是它。", 2.0),
    ("GD-13", "（待命名）", 7, "单位", "", 8, 3, "",
     "打出此牌时，施放技能「呼唤你的名字」。\n呼唤你的名字：使手牌中 1 张攻击力不小于 8 的单位费用 −7",
     "—", 23.0),
    ("GD-14", "（待命名）", 8, "单位", "", 5, 5, "1 法术护盾",
     "打出此牌以及回合开始时，若我方场上有 1 名攻击力不小于 20 的单位，则立即获得进攻权。",
     "—", 11.0),
    ("GD-15", "（待命名）", 3, "法术", "行动", None, None, "",
     "1 名攻击力不小于 8 的单位获得「无双」",
     "—", None),
    ("GD-16", "雅典的公民兵", 1, "单位", "", 0, 2, "",
     "此牌攻击时，本回合获得 +3/+0",
     "雅典的兵源是自备装备的公民，不是常备军；1 费的位置就是他们。", 3.8),
    ("GD-17", "涅墨亚的狮子", 6, "单位", "", 8, 5, "",
     "—", "赫拉克勒斯第一项试炼的对手，狮皮刀枪不入——他最后是把它勒死的。", 13.0),
    ("GD-18", "卡德摩斯的龙牙兵", 3, "单位", "", 8, 2, "",
     "回合结束时，此牌获得 −2/−0",
     "卡德摩斯把龙牙种进土里，长出的战士立刻互相残杀；高攻、极脆、留不住。", 6.0),
    ("GD-19", "阿喀琉斯的盔甲", 1, "单位", "", 2, 2, "无法行动",
     "回合开始时，若阿喀琉斯在场，击杀该牌并将该单位的身材赋予阿喀琉斯",
     "—", 4.0),
    ("GD-20", "美杜莎的首级", 3, "法术", "瞬时", None, None, "",
     "将 1 名敌方非统帅单位的攻击力降低为 3，并在手牌中生成 1 张美杜莎的首级",
     "—", 6.0),
    ("GD-21", "第十二项试炼", 8, "法术", "行动", None, None, "",
     "赋予我方各处单位：回合开始时，获得 +1/+0",
     "—", 4.5),
    ("GD-22", "橄榄与葡萄", 2, "单位", "", 0, 3, "",
     "亡语：此牌阵亡时，使手牌中所有攻击力不小于 8 的单位牌费用 −1",
     "—", 5.0),
    ("GD-23", "青铜时代的盾墙", 4, "单位", "", 3, 4, "1 法术护盾",
     "此牌在场时，攻击力不小于 8 的单位阵亡时，会在手牌中生成 1 张相同的牌。",
     "—", 8.0),
    ("GD-24", "看不见的盔甲", 3, "法术", "同步", None, None, "",
     "对 1 名单位造成 2 点伤害；若该单位有法术护盾，则造成 3 次 2 点伤害。\n备注：多次伤害会消耗多层法术护盾",
     "—", 4.0),
]
assert len(C) == 24
for i, row in enumerate(C):
    r = 2 + i
    cid, nm, cost, typ, spd, atk, hp, kw, text, lore, tot = row
    budget = 2 * cost + (1 if typ == "单位" else -1)
    delta = None if tot is None else round(tot - budget, 1)
    for j, v in enumerate([cid, nm, FAC, cost, typ, spd, atk, hp, kw, "", text, lore,
                           "已设计", "", tot, budget, delta], 1):
        if v is not None:
            ws2.cell(r, j, v)
    for j in range(1, 18):
        c = ws2.cell(r, j)
        c.border = BD
        c.font = F_BOLD if j == 2 else F_BODY
        c.alignment = LTOP if j in (11, 12) else CEN
        if j in (3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15):
            c.fill = PatternFill("solid", fgColor=INPUT_BG)
        if j in (16, 17):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
        if j in (15, 16, 17):
            c.number_format = "0.0"
        if j in (4, 7, 8):
            c.number_format = "0"
    ws2.cell(r, 1).font = F_MONO
widths(ws2, {"A": 8, "B": 20, "C": 11, "D": 6, "E": 8, "F": 10, "G": 5, "H": 5,
             "I": 12, "J": 14, "K": 54, "L": 40, "M": 10, "N": 8, "O": 7, "P": 7, "Q": 7})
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
# 费用曲线（纯文本）
# ============================================================
ws3 = wb.create_sheet("费用曲线")
header(ws3, ["费用", "张数", "占比", "该费用的卡"])
CURVE = {
    1: ("GD-01、GD-16、GD-19", 3),
    2: ("GD-02、GD-04、GD-07、GD-22", 4),
    3: ("GD-03、GD-06、GD-08、GD-15、GD-18、GD-20、GD-24", 7),
    4: ("GD-09、GD-11、GD-12、GD-23", 4),
    5: ("GD-05、GD-10", 2),
    6: ("GD-17", 1),
    7: ("GD-13", 1),
    8: ("GD-14、GD-21", 2),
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
for j, v in enumerate(["合计", N, "100.0%", "牌池 24 张"], 1):
    c = ws3.cell(R_SUM, j, v)
    c.border, c.fill = BD, PatternFill("solid", fgColor=SUM_BG)
    c.font = Font(name="Microsoft YaHei", size=10, bold=True, color=HEAD_FG)
    c.alignment = CEN if j in (1, 2, 3) else LTOP
ws3.cell(R_SUM, 2).number_format = "0"
widths(ws3, {"A": 8, "B": 8, "C": 10, "D": 52})
ws3.cell(R_SUM + 2, 1, f"总费 {sum(k*v[1] for k, v in CURVE.items())} ｜ 平均费用 "
                       f"{sum(k*v[1] for k, v in CURVE.items())/N:.3f}"
                       "　⚠️ 超出《基线》§7.2 建议的 3.0–3.5 —— 本阵营定位是「高费统帅」，"
                       "但有 3 张 7–8 费，是拉高均值的主因。").font = Font(
    name="Microsoft YaHei", size=9, color=xl("#666666"))

# ============================================================
# 口径参考（纯查阅）
# ============================================================
ws4 = wb.create_sheet("口径参考")
ws4.cell(1, 1, "口径参考（本表仅供查阅，不被任何单元格引用）").font = Font(
    name="Microsoft YaHei", size=11, bold=True)
ws4.merge_cells("A1:C1")
header(ws4, ["项", "值", "说明"], row=3)
REF = [
    ("本阵营定位", "高费统帅 / 低费单位 / 中费法术", "三位统帅 3 / 8 / 6"),
    ("单位预算", "2C + 1", "攻 + 血 = 2C + 1"),
    ("法术预算", "2C − 1", "2026-10-04 起由 2C 下调（法术亏模）"),
    ("统帅每级预算", "1.5 × (2C + 1)", "Lv1/Lv2/Lv3 每级同额"),
    ("Δ", "总VP − 预算VP", "参考刻度，不是及格线（v4 口径）"),
    ("攻/血权重", "w_a = w_h = 1.0", "v1.2 攻击力可直接打城池"),
    ("单体伤害", "1 费 = 1 点", "线性"),
    ("AOE", "X × [1+0.3(N−1)]", "全场按 N=5"),
    ("城池直伤", "2.5 费 / 点", "⚠️ v1.2 待重定"),
    ("疾步 / 不屈 / 横扫", "+1 费", "关键词定价"),
    ("决斗 / 法术护盾", "+0.5 费；+0.5 费/层", "法术护盾只挡法术"),
    ("法术三分类", "瞬时 / 同步 / 行动", "见《玩法详解》§152–154；无「慢速」"),
    ("军营 / 战场", "7 格（统帅占格）/ 5 格", "见《玩法详解》§2.2 / §2.3"),
    ("❗ 尚无定价锚的机制", "无双 / 无法行动 / 费用−N / 攻击力降为N / 手牌生成 / 获得进攻权",
     "模型里一个系数都没有 —— GD-13/14/15/19/20/23 用到了它们，Δ 因此不可靠"),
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
widths(ws4, {"A": 22, "B": 40, "C": 56})
r0 = 4 + len(REF) + 1
ws4.cell(r0, 1, "维护方式").font = F_BOLD
ws4.cell(r0, 2, "改卡面后告诉 AI → 用统一口径重算 → 回填纯文本。本工作簿不含任何公式。").font = F_BODY
ws4.merge_cells(start_row=r0, start_column=2, end_row=r0, end_column=3)
ws4.cell(r0, 2).alignment = LTOP
ws4.row_dimensions[r0].height = 30

wb.save("E:/Desktop/M-UNIVERSE'S FIGHT/MUF-苍穹神域卡牌清单-v1.xlsx")
print("saved (no formulas)")
