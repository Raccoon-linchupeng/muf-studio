# -*- coding: utf-8 -*-
"""MUF 苍穹神域卡牌清单 → xlsx（openpyxl 直写）

锚点（写公式前已定）：
  统帅      : 第1行表头，第2~10行数据（3 位×3 级 = 9 行）
  常规卡    : 第1行表头，第2~25行数据（24 行）
  费用曲线  : 第1行表头，第2~(1+MAXC)行数据，合计紧随其后
  口径与系数: 第3行表头，第4~10行系数（B4 单位a / B5 单位b / B6 法术a / B7 法术b / B8 倍数 / B9 wa / B10 wh）

口径（与沙河同）：
  单位预算 = 2C + 1 ｜ 法术预算 = 2C − 1 ｜ 统帅每级预算 = 1.5 × (2C + 1)
  Δ = 总VP − 预算VP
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


def xl_color(css_hex: str) -> str:
    v = css_hex.removeprefix("#").upper()
    if len(v) != 6:
        raise ValueError(f"Expected #RRGGBB, got: {css_hex}")
    return "FF" + v


XL_HEAD_BG = xl_color("#4472C4"); XL_HEAD_FG = xl_color("#FFFFFF")
XL_INPUT_BG = xl_color("#D9E2F3"); XL_CALC_BG = xl_color("#F2F2F2")
XL_SUM_BG = xl_color("#2F5597"); XL_BORDER = xl_color("#BFBFBF")
XL_OK_BG = xl_color("#C6EFCE"); XL_OK_FG = xl_color("#006100")
XL_BAD_BG = xl_color("#FFC7CE"); XL_BAD_FG = xl_color("#9C0006")
XL_WARN_BG = xl_color("#FFEB9C"); XL_WARN_FG = xl_color("#9C6500")
XL_HOLD_BG = xl_color("#EDEDED")

thin = Side(style="thin", color=XL_BORDER)
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
HEAD_FONT = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
BODY_FONT = Font(name="Microsoft YaHei", size=10)
BOLD_FONT = Font(name="Microsoft YaHei", size=10, bold=True)
HOLD_FONT = Font(name="Microsoft YaHei", size=10, italic=True, color=xl_color("#808080"))
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT_TOP = Alignment(horizontal="left", vertical="top", wrap_text=True)


def style_header(ws, headers, row=1):
    for i, h in enumerate(headers, start=1):
        c = ws.cell(row=row, column=i, value=h)
        c.font = HEAD_FONT
        c.fill = PatternFill("solid", fgColor=XL_HEAD_BG)
        c.alignment = CENTER
        c.border = BORDER
    ws.row_dimensions[row].height = 30


def set_widths(ws, widths):
    for col, w in widths.items():
        ws.column_dimensions[col].width = w


wb = Workbook()
wb.properties.title = "MUF-苍穹神域卡牌清单-v1"

# ============================================================
# Sheet 1 · 统帅（3 位 × 3 级 = 9 行）
# ============================================================
ws1 = wb.active
ws1.title = "统帅"
H1 = ["ID", "统帅", "费用", "等级", "身材", "攻击增量", "血量增量", "身材VP",
      "关键词VP", "附加VP", "总VP", "预算", "Δ", "能力", "升级条件（到下一级）"]
style_header(ws1, H1)

CHAMPS = [
    ("GC-01", "阿喀琉斯", 3, "Lv1", "3/3 疾步", 3, 3, 2.0, 1.8,
     "若本回合我方拥有进攻权，本回合获得 +3/+0", "在场时敌方阵亡 2 个单位"),
    ("GC-01", "阿喀琉斯", 3, "Lv2", "+3/+3 → 6/6", 3, 3, 0.0, 3.2,
     "新增：升级时，立刻对全体敌方造成 1 点伤害", "在场时敌方阵亡 4 个单位"),
    ("GC-01", "阿喀琉斯", 3, "Lv3", "+3/+3 → 9/9", 3, 3, 0.0, 4.0,
     "新增：回合结束时，击杀所有（我方与敌方）攻击力 ≤3 的单位", "—"),
    ("GC-02", "赫拉克勒斯", 8, "Lv1", "8/6", 8, 6, 0.0, 0.0,
     "⚠️ 攻≥5 的我方单位获得 1 击破（击破已移除 → 空位）", "累计造成 5 点击破伤害（空位）"),
    ("GC-02", "赫拉克勒斯", 8, "Lv2", "+6/+6 → 14/12", 6, 6, 0.0, 0.0,
     "⚠️ 我方每造成 1 点击破伤害，他 +1/+1（空位）", "累计造成 10 点击破伤害（空位）"),
    ("GC-02", "赫拉克勒斯", 8, "Lv3", "+6/+6 → 20/18", 6, 6, 0.0, 0.0,
     "⚠️ 击破伤害 +50%、每点击破回 1 坚固值（空位）", "—"),
    ("GC-03", "珀尔修斯", 7, "Lv1", "4/4 决斗", 4, 4, 1.0, 8.0,
     "打出此牌以及攻击时，永久获得 +2/+2", "从游戏开始，我方累计击杀 6 个敌方单位"),
    ("GC-03", "珀尔修斯", 7, "Lv2", "+4/+4 → 8/8", 4, 4, 0.0, 4.0,
     "新增：在场时，敌方非统帅单位攻击力 −3", "从游戏开始，我方击杀 1 个敌方统帅"),
    ("GC-03", "珀尔修斯", 7, "Lv3", "+4/+4 +2护盾", 4, 4, 2.0, 3.0,
     "新增：攻击中击杀敌方统帅时 +4/+0 与不屈（原「击破层数」一条已失效）", "—"),
]
R1_START, R1_END = 2, 10
for i, (cid, nm, cost, lv, body, da, dh, kvp, add, ab, cond) in enumerate(CHAMPS):
    r = R1_START + i
    for j, v in enumerate([cid, nm, cost, lv, body, da, dh, None, kvp, add, None, None, None, ab, cond], start=1):
        if v is not None:
            ws1.cell(r, j, v)
    ws1.cell(r, 8, f'=IF(COUNT($F{r},$G{r})=0,"",ROUND($F{r}*\'口径与系数\'!$B$9+$G{r}*\'口径与系数\'!$B$10,1))')
    ws1.cell(r, 11, f'=IF(COUNT($H{r},$I{r},$J{r})=0,"",ROUND(SUM($H{r}:$J{r}),1))')
    ws1.cell(r, 12, f'=IF($C{r}="","",ROUND(\'口径与系数\'!$B$8*(\'口径与系数\'!$B$4*$C{r}+\'口径与系数\'!$B$5),1))')
    ws1.cell(r, 13, f'=IF(OR($K{r}="",$L{r}=""),"",ROUND($K{r}-$L{r},1))')
    hold = (cid == "GC-02")
    for col in range(1, 16):
        c = ws1.cell(r, col)
        c.border = BORDER
        c.font = HOLD_FONT if hold else (BOLD_FONT if col in (2, 13) else BODY_FONT)
        c.alignment = CENTER if col in (6, 7, 8, 9, 10, 11, 12, 13) else (
            LEFT_TOP if col in (14, 15) else Alignment(horizontal="left", vertical="top", wrap_text=True))
        if col in (6, 7, 9, 10):
            c.fill = PatternFill("solid", fgColor=XL_HOLD_BG if hold else XL_INPUT_BG)
        if col in (8, 11, 12, 13):
            c.fill = PatternFill("solid", fgColor=XL_HOLD_BG if hold else XL_CALC_BG)
        if col in (8, 9, 10, 11, 12, 13):
            c.number_format = "0.0"

set_widths(ws1, {"A": 8, "B": 14, "C": 6, "D": 6, "E": 13, "F": 9, "G": 9, "H": 8,
                 "I": 9, "J": 8, "K": 8, "L": 8, "M": 8, "N": 46, "O": 26})
ws1.freeze_panes = "C2"
ws1.conditional_formatting.add(f"M{R1_START}:M{R1_END}", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=XL_BAD_BG),
    font=Font(color=XL_BAD_FG, bold=True)))
ws1.conditional_formatting.add(f"M{R1_START}:M{R1_END}", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=XL_OK_BG),
    font=Font(color=XL_OK_FG, bold=True)))

# ============================================================
# Sheet 2 · 常规卡（24 行）
# ============================================================
ws2 = wb.create_sheet("常规卡")
H2 = ["ID", "卡名", "阵营", "费用", "类型", "法术速度", "攻", "血", "关键词",
      "效果行", "效果文本", "典故", "状态", "风险", "总VP", "预算", "Δ"]
style_header(ws2, H2)

FAC = "苍穹神域"
CARDS = [
    ("GD-01", "轻盾散兵", 1, "单位", "", 2, 1, "", "", "—",
     "希腊轻装散兵（peltast），持小圆盾与标枪，负责开战前的骚扰与拉锯。", "已设计", "", 3.0),
    ("GD-02", "阿尔戈斯的持矛者", 2, "单位", "", 4, 1, "", "", "—",
     "阿尔戈斯是赫拉的主城，出重装步兵。4 攻是这批人的全部家当。", "已设计", "", 5.0),
    ("GD-03", "马拉松的信使", 3, "单位", "", 4, 2, "疾步", "", "—",
     "斐迪庇第斯从马拉松跑回雅典报捷，喊完「我们胜利了」就倒下。", "已设计", "", 8.0),
    ("GD-04", "阿尔忒弥斯的箭", 2, "法术", "", None, None, "", "",
     "对 1 个敌方单位造成 2 点伤害",
     "荷马把瘟疫与猝死都写成阿波罗或阿尔忒弥斯的箭。", "已设计", "", 4.0),
    ("GD-05", "阿瑞斯的亲兵", 5, "单位", "", 6, 4, "", "", "—",
     "阿瑞斯在《伊利亚特》里被雅典娜打伤，是战神里最不体面的一个；但他的亲兵确实是硬骨头。",
     "已设计", "", 10.0),
    ("GD-06", "涅墨亚的桂冠", 3, "法术", "", None, None, "", "",
     "我方一个单位永久获得 +1/+1，并抽 1 张牌",
     "涅墨亚运动会与奥林匹亚并列，桂冠是希腊世界最硬的背书。", "已设计", "", 5.0),
    ("GD-07", "迈锡尼的持盾者", 2, "单位", "", 3, 2, "", "", "—",
     "迈锡尼是阿伽门农的王城，狮子门外站的就是这批人。", "已设计", "", 5.0),
    ("GD-08", "温泉关的守兵", 3, "单位", "", 3, 3, "不屈", "", "—",
     "三百斯巴达人守到最后一个。「不屈」这个词就是为这段写的。", "已设计", "", 8.0),
    ("GD-09", "宙斯的雷霆", 4, "法术", "", None, None, "", "",
     "对 1 个敌方单位造成 3 点伤害",
     "雷霆是宙斯唯一的武器，也是希腊人对「不可抗」的写法。", "已设计", "", 6.0),
    ("GD-10", "塔罗斯", 5, "单位", "", 5, 5, "", "", "—",
     "克里特的青铜巨人，每日绕岛巡行三圈；唯一弱点是脚踝的一根血管。", "已设计", "", 10.0),
    ("GD-11", "阿尔戈号的水手", 4, "单位", "", 5, 3, "疾步", "", "—",
     "伊阿宋的五十位英雄，去科尔基斯取金羊毛——希腊神话里最著名的一次远征。", "已设计", "", 10.0),
    ("GD-12", "雅典娜的埃癸斯", 4, "法术", "", None, None, "", "",
     "使我方一个单位获得 2 层法术护盾，并抽 1 张牌",
     "埃癸斯是雅典娜的护盾，中央镶着美杜莎的首级；珀尔修斯借的正是它。", "已设计", "", 5.0),
    ("GD-13", "", None, "", "", None, None, "", "",
     "⚠️ 卡位挂起：赫拉克勒斯八处技能全部依赖击破，驱动源不存在", "—", "待重做", "", None),
    ("GD-14", "", None, "", "", None, None, "", "",
     "⚠️ 卡位挂起：同上", "—", "待重做", "", None),
    ("GD-15", "", None, "", "", None, None, "", "",
     "⚠️ 卡位挂起：同上", "—", "待重做", "", None),
    ("GD-16", "雅典的公民兵", 1, "单位", "", 1, 2, "", "", "—",
     "雅典的兵源是自备装备的公民，不是常备军；1 费的位置就是他们。", "已设计", "", 3.0),
    ("GD-17", "涅墨亚的狮子", 6, "单位", "", 7, 5, "", "", "—",
     "赫拉克勒斯第一项试炼的对手，狮皮刀枪不入——他最后是把它勒死的。", "已设计", "", 12.0),
    ("GD-18", "卡德摩斯的龙牙兵", 3, "单位", "", 5, 1, "", "", "—",
     "卡德摩斯把龙牙种进土里，长出的战士立刻互相残杀；高攻、极脆、留不住。", "已设计", "", 6.0),
    ("GD-19", "阿喀琉斯的盔甲", None, "单位", "", None, None, "", "",
     "待填：需一张能「喂给阿喀琉斯」的成长载体（他的 Lv1 靠反复攻击滚 +2/+2）", "—", "待填", "", None),
    ("GD-20", "美杜莎的首级", None, "法术", "", None, None, "", "",
     "待填：珀尔修斯割下的首级可反复使用，需一张「一次性但能复用」的解场", "—", "待填", "", None),
    ("GD-21", "第十二项试炼", None, "法术", "", None, None, "", "",
     "待填：十二项苦役里只有少数靠蛮力，多数靠方法", "—", "待填", "", None),
    ("GD-22", "橄榄与葡萄", None, "单位", "", None, None, "", "",
     "待填：早期站场（1–2 费）——苍穹要撑到 7–8 费才让另两位统帅落地", "—", "待填", "", None),
    ("GD-23", "青铜时代的盾墙", None, "单位", "", None, None, "", "",
     "待填：高攻单位的生存手段——苍穹是高攻低血，阿喀琉斯 Lv3 又只留攻 >3 的", "—", "待填", "", None),
    ("GD-24", "看不见的盔甲", None, "法术", "", None, None, "", "",
     "待填：反制缺口——全库没有沉默 / 摧毁法术护盾的手段", "—", "待填", "", None),
]
R2_START, R2_END = 2, 25
assert len(CARDS) == 24, len(CARDS)
for i, row in enumerate(CARDS):
    r = R2_START + i
    cid, nm, cost, typ, spd, atk, hp, kw, effline, text, lore, st, risk, tot = row
    for j, v in enumerate([cid, nm, FAC, cost, typ, spd, atk, hp, kw, effline, text, lore, st, risk, tot], start=1):
        ws2.cell(r, j, v)
    ws2.cell(r, 16, f'=IF($D{r}="","",IF($E{r}="法术",\'口径与系数\'!$B$6*$D{r}+\'口径与系数\'!$B$7,'
                    f'\'口径与系数\'!$B$4*$D{r}+\'口径与系数\'!$B$5))')
    ws2.cell(r, 17, f'=IF(OR($O{r}="",$P{r}=""),"",ROUND($O{r}-$P{r},1))')
    hold = (st == "待重做")
    for col in range(1, 18):
        c = ws2.cell(r, col)
        c.border = BORDER
        c.font = HOLD_FONT if (hold or st == "待填") else (BOLD_FONT if col == 2 else BODY_FONT)
        c.alignment = LEFT_TOP if col in (11, 12) else Alignment(horizontal="center", vertical="top")
        if col in (3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15):
            c.fill = PatternFill("solid", fgColor=XL_HOLD_BG if hold else XL_INPUT_BG)
        if col in (16, 17):
            c.fill = PatternFill("solid", fgColor=XL_CALC_BG)
            c.number_format = "0.0"
        if col in (4, 7, 8, 15):
            c.number_format = "0.0"
    ws2.cell(r, 1).font = Font(name="Consolas", size=10, color=xl_color("#444444"))

set_widths(ws2, {"A": 8, "B": 22, "C": 11, "D": 6, "E": 8, "F": 10, "G": 5, "H": 5,
                 "I": 12, "J": 14, "K": 52, "L": 42, "M": 9, "N": 8, "O": 7, "P": 7, "Q": 7})
ws2.freeze_panes = "C2"
ws2.auto_filter.ref = f"A1:Q{R2_END}"

dv_fac = DataValidation(type="list", formula1='"沙河王座,苍穹神域,赤壁,镜庭"', allow_blank=True)
dv_typ = DataValidation(type="list", formula1='"单位,法术"', allow_blank=True)
dv_spd = DataValidation(type="list", formula1='"瞬时,同步,行动,慢速"', allow_blank=True)
dv_st = DataValidation(type="list", formula1='"已设计,待填,待回填,待重做,已归档"', allow_blank=True)
for dv, rng in ((dv_fac, f"C{R2_START}:C{R2_END}"), (dv_typ, f"E{R2_START}:E{R2_END}"),
                (dv_spd, f"F{R2_START}:F{R2_END}"), (dv_st, f"M{R2_START}:M{R2_END}")):
    ws2.add_data_validation(dv)
    dv.add(rng)

ws2.conditional_formatting.add(f"Q{R2_START}:Q{R2_END}", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=XL_BAD_BG),
    font=Font(color=XL_BAD_FG, bold=True)))
ws2.conditional_formatting.add(f"Q{R2_START}:Q{R2_END}", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=XL_OK_BG),
    font=Font(color=XL_OK_FG, bold=True)))
for kw in ("待填", "待重做"):
    ws2.conditional_formatting.add(f"M{R2_START}:M{R2_END}", FormulaRule(
        formula=[f'$M{R2_START}="{kw}"'],
        fill=PatternFill("solid", fgColor=XL_WARN_BG), font=Font(color=XL_WARN_FG, bold=True)))

ws2.page_setup.orientation = "landscape"
ws2.page_setup.fitToWidth = 1
ws2.sheet_properties.pageSetUpPr.fitToPage = True
ws2.print_title_rows = "1:1"

# ============================================================
# Sheet 3 · 费用曲线（锚点：表头 1 行；数据 2~(1+MAXC)；合计紧随）
# ============================================================
MAXC = max(c[2] for c in CARDS if c[2])
R3_START = 2
R3_END = 1 + MAXC
R3_SUM = R3_END + 1
ws3 = wb.create_sheet("费用曲线")
style_header(ws3, ["费用", "张数", "占比"])
for cost in range(1, MAXC + 1):
    r = R3_START + cost - 1
    ws3.cell(r, 1, cost)
    ws3.cell(r, 2, f'=COUNTIF(常规卡!$D${R2_START}:$D${R2_END},$A{r})')
    ws3.cell(r, 3, f'=IF(OR($B{r}="",$B${R3_SUM}="",$B${R3_SUM}=0),"",$B{r}/$B${R3_SUM})')
    for j in (1, 2, 3):
        c = ws3.cell(r, j)
        c.border = BORDER
        c.alignment = CENTER
        c.font = BODY_FONT
        if j in (2, 3):
            c.fill = PatternFill("solid", fgColor=XL_CALC_BG)
    ws3.cell(r, 3).number_format = "0.0%"
    ws3.cell(r, 1).number_format = "0"
ws3.cell(R3_SUM, 1, "合计")
ws3.cell(R3_SUM, 2, f"=SUM(B{R3_START}:B{R3_END})")
ws3.cell(R3_SUM, 3, f"=SUM(C{R3_START}:C{R3_END})")
for j in (1, 2, 3):
    c = ws3.cell(R3_SUM, j)
    c.border = BORDER
    c.alignment = CENTER
    c.fill = PatternFill("solid", fgColor=XL_SUM_BG)
    c.font = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
ws3.cell(R3_SUM, 2).number_format = "0"
ws3.cell(R3_SUM, 3).number_format = "0.0%"
set_widths(ws3, {"A": 10, "B": 10, "C": 12})
ws3.freeze_panes = "A2"
ws3.cell(R3_SUM + 2, 1, "张数由 COUNTIF 统计「常规卡」费用列；无费用的待填 / 待重做行不计入。").font = Font(
    name="Microsoft YaHei", size=9, color=xl_color("#666666"))

# ============================================================
# Sheet 4 · 口径与系数
# ============================================================
ws4 = wb.create_sheet("口径与系数")
ws4.cell(1, 1, "口径与系数").font = Font(name="Microsoft YaHei", size=12, bold=True)
ws4.merge_cells("A1:C1")
style_header(ws4, ["项", "值", "说明"], row=3)
COEF = [
    ("单位预算系数 a", 2, "单位预算 = a × 费用 + b"),
    ("单位预算常数 b", 1, ""),
    ("法术预算系数 a", 2, "法术预算 = a × 费用 + b"),
    ("法术预算常数 b", -1, "2026-10-04 起由 0 改为 −1（法术亏模）。改这一格全表重算"),
    ("统帅每级倍数", 1.5, "每级预算 = 倍数 × (单位预算)"),
    ("攻击权重 w_a", 1, "1 点攻击力值多少 VP"),
    ("血量权重 w_h", 1, "1 点血量值多少 VP"),
]
for i, (k, v, note) in enumerate(COEF):
    r = 4 + i
    ws4.cell(r, 1, k).font = BODY_FONT
    ws4.cell(r, 2, v).font = BOLD_FONT
    ws4.cell(r, 3, note).font = BODY_FONT
    for j in (1, 2, 3):
        c = ws4.cell(r, j)
        c.border = BORDER
        c.alignment = LEFT_TOP if j == 3 else CENTER
    ws4.cell(r, 2).fill = PatternFill("solid", fgColor=XL_INPUT_BG)
    ws4.cell(r, 2).number_format = "0.0"
ws4.cell(12, 1, "改 B4:B10 的值，「统帅」与「常规卡」的预算、Δ 会自动重算。").font = Font(
    name="Microsoft YaHei", size=9, color=xl_color("#666666"))

notes = [
    ("本阵营定位", "高费统帅 / 低费单位 / 中费法术。三位统帅费用 3 / 7 / 8（跨度 5 费）。"),
    ("Δ 是什么", "Δ = 总VP − 预算VP。参考刻度，不是及格线（v4 口径）。"),
    ("Δ 的颜色", "> +2 超模（红底，建议下调）｜< −2 欠模（绿底，建议上调）｜其余贴线。"),
    ("总VP 从哪来", "按统一口径算出后回填。本表不重复实现计价模型，避免口径分叉。"),
    ("法术速度列", "❗ 瞬时 / 同步 / 行动 / 慢速 四分类目前只有名字、没有定义，故本表全部留空。"
                   "定义确定后需重估所有法术并回填此列。"),
    ("GD-13 ~ GD-15", "挂起：赫拉克勒斯八处技能全部依赖已移除的「击破」，驱动源不存在。"
                      "等他重做后再填。"),
    ("统帅「附加VP」", "主观项，默认未校准。Δ 为负只说明这项还没定，不代表这个统帅弱。"),
]
ws4.cell(14, 1, "说明").font = Font(name="Microsoft YaHei", size=11, bold=True)
for i, (k, v) in enumerate(notes):
    r = 15 + i
    ws4.cell(r, 1, k).font = BOLD_FONT
    ws4.cell(r, 2, v).font = BODY_FONT
    ws4.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
    ws4.cell(r, 2).alignment = LEFT_TOP
    ws4.cell(r, 1).alignment = LEFT_TOP
    ws4.row_dimensions[r].height = 30
set_widths(ws4, {"A": 20, "B": 16, "C": 66})

wb.save("E:/Desktop/M-UNIVERSE'S FIGHT/MUF-苍穹神域卡牌清单-v1.xlsx")
print("saved")
