# -*- coding: utf-8 -*-
"""MUF 沙河王座卡牌清单 → xlsx（openpyxl 直写）

锚点（写公式前已定）：
  统帅      : 第1行表头，第2~10行数据（9 位·9 行），无合计
  常规卡    : 第1行表头，第2~26行数据（25 行），无合计
  费用曲线  : 第1行表头，第2~8行数据（费 1~7），第9行合计
  口径与系数: 第3行表头，第4~11行系数；B 列为被引用的值

口径（与《MUF-数值建模基线 v1.2》一致）：
  单位预算 = 2C + 1 ｜ 法术预算 = 2C ｜ 统帅每级预算 = 1.5 × (2C + 1)
  Δ = 总VP − 预算VP。总 VP 由管理后台计算后回填，本表不重复实现计价模型（避免两处口径分叉）。
"""
try:
    import openpyxl
except ImportError:
    import subprocess, sys
    subprocess.check_call([sys.executable, "-m", "pip", "install", "--quiet", "openpyxl>=3.1.0"])
    import openpyxl

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule, FormulaRule


def xl_color(css_hex: str) -> str:
    value = css_hex.removeprefix("#").upper()
    if len(value) != 6:
        raise ValueError(f"Expected #RRGGBB, got: {css_hex}")
    return "FF" + value


XL_HEAD_BG = xl_color("#4472C4")
XL_HEAD_FG = xl_color("#FFFFFF")
XL_INPUT_BG = xl_color("#D9E2F3")
XL_CALC_BG = xl_color("#F2F2F2")
XL_SUM_BG = xl_color("#2F5597")
XL_BORDER = xl_color("#BFBFBF")
XL_OK_BG = xl_color("#C6EFCE"); XL_OK_FG = xl_color("#006100")
XL_BAD_BG = xl_color("#FFC7CE"); XL_BAD_FG = xl_color("#9C0006")
XL_WARN_BG = xl_color("#FFEB9C"); XL_WARN_FG = xl_color("#9C6500")

thin = Side(style="thin", color=XL_BORDER)
BORDER = Border(left=thin, right=thin, top=thin, bottom=thin)
HEAD_FONT = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
BODY_FONT = Font(name="Microsoft YaHei", size=10)
BOLD_FONT = Font(name="Microsoft YaHei", size=10, bold=True)
WRAP = Alignment(vertical="top", wrap_text=True)
CENTER = Alignment(horizontal="center", vertical="center", wrap_text=True)
LEFT_TOP = Alignment(horizontal="left", vertical="top", wrap_text=True)

wb = Workbook()
wb.properties.title = "MUF-沙河王座卡牌清单-v2"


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


# ============================================================
# Sheet 1 · 统帅（3 位 × 3 级 = 9 行）
# ============================================================
ws1 = wb.active
ws1.title = "统帅"
H1 = ["ID", "统帅", "费用", "等级", "身材", "攻击增量", "血量增量", "身材VP",
      "关键词VP", "附加VP", "总VP", "预算", "Δ", "能力", "升级条件（到下一级）"]
style_header(ws1, H1)

CHAMPS = [
    ("CH-01", "拉美西斯二世", 5, "Lv1", "5/5",   5, 5, 0.0, 3.0,
     "战场上任一单位阵亡时，获得 +0/+1", "生命值 ≥ 10"),
    ("CH-01", "拉美西斯二世", 5, "Lv2", "10/10", 5, 5, 1.0, 2.0,
     "新增：回合开始时若无法术护盾，获得 1 层", "生命值 ≥ 20"),
    ("CH-01", "拉美西斯二世", 5, "Lv3", "15/15", 5, 5, 0.0, 20.0,
     "新增：存活时城池所受坚固值伤害转移给他", "—"),
    ("CH-02", "图特摩斯三世", 4, "Lv1", "4/4", 4, 4, 0.0, 6.0,
     "回合结束时，自己和最强非统帅单位 +1/+1", "完成 1 次击杀"),
    ("CH-02", "图特摩斯三世", 4, "Lv2", "6/6", 2, 2, 1.0, 9.0,
     "新增：召唤 4 费 4/4 战车；战车联动的击破已失效", "完成 3 次击杀"),
    ("CH-02", "图特摩斯三世", 4, "Lv3", "8/8", 2, 2, 1.0, 6.0,
     "新增：回合开始时，自己和最强非统帅单位 +2/+2", "—"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv1", "3/3", 3, 3, 1.0, 7.0,
     "打出时各处统帅 +0/+2；其他统帅阵亡时往卡组复制 1 张", "存活时一名其他统帅阵亡"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv2", "6/6", 3, 3, 0.0, 11.8,
     "新增：手牌生成一张自己，各处统帅 +0/+3", "存活时又一名其他统帅阵亡"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv3", "9/9", 3, 3, 0.0, 11.8,
     "新增：原「血>6 得击破」整条已失效，待重做", "—"),
]
R1_START, R1_END = 2, 10
for i, (cid, nm, cost, lv, body, da, dh, kvp, add, ab, cond) in enumerate(CHAMPS):
    r = R1_START + i
    ws1.cell(r, 1, cid).font = BODY_FONT
    ws1.cell(r, 2, nm).font = BOLD_FONT
    ws1.cell(r, 3, cost).font = BODY_FONT
    ws1.cell(r, 4, lv).font = BODY_FONT
    ws1.cell(r, 5, body).font = BODY_FONT
    ws1.cell(r, 6, da).font = BODY_FONT
    ws1.cell(r, 7, dh).font = BODY_FONT
    ws1.cell(r, 8, f'=IF(COUNT($F{r},$G{r})=0,"",ROUND($F{r}*\'口径与系数\'!$B$9+$G{r}*\'口径与系数\'!$B$10,1))').font = BODY_FONT
    ws1.cell(r, 9, kvp).font = BODY_FONT
    ws1.cell(r, 10, add).font = BODY_FONT
    ws1.cell(r, 11, f'=IF(COUNT($H{r},$I{r},$J{r})=0,"",ROUND(SUM($H{r}:$J{r}),1))').font = BODY_FONT
    ws1.cell(r, 12, f'=IF($C{r}="","",ROUND(\'口径与系数\'!$B$8*(\'口径与系数\'!$B$4*$C{r}+\'口径与系数\'!$B$5),1))').font = BODY_FONT
    ws1.cell(r, 13, f'=IF(OR($K{r}="",$L{r}=""),"",ROUND($K{r}-$L{r},1))').font = BOLD_FONT
    ws1.cell(r, 14, ab).font = BODY_FONT
    ws1.cell(r, 15, cond).font = BODY_FONT
    for col in range(1, 16):
        c = ws1.cell(r, col)
        c.border = BORDER
        if col in (6, 7, 8, 9, 10, 11, 12, 13):
            c.alignment = CENTER
        elif col in (14, 15):
            c.alignment = LEFT_TOP
        else:
            c.alignment = Alignment(horizontal="left", vertical="top", wrap_text=True)
        if col in (6, 7, 9, 10):
            c.fill = PatternFill("solid", fgColor=XL_INPUT_BG)
        if col in (8, 11, 12, 13):
            c.fill = PatternFill("solid", fgColor=XL_CALC_BG)
    for col in (8, 9, 10, 11, 12, 13):
        ws1.cell(r, col).number_format = "0.0"

set_widths(ws1, {"A": 8, "B": 18, "C": 6, "D": 6, "E": 8, "F": 9, "G": 9, "H": 8,
                 "I": 9, "J": 8, "K": 8, "L": 8, "M": 8, "N": 40, "O": 22})
ws1.freeze_panes = "C2"
# Δ 色标：> +2 超模（红）；< −2 欠模（绿）
ws1.conditional_formatting.add(
    f"M{R1_START}:M{R1_END}",
    CellIsRule(operator="greaterThan", formula=["2"],
               fill=PatternFill("solid", fgColor=XL_BAD_BG), font=Font(color=XL_BAD_FG, bold=True)))
ws1.conditional_formatting.add(
    f"M{R1_START}:M{R1_END}",
    CellIsRule(operator="lessThan", formula=["-2"],
               fill=PatternFill("solid", fgColor=XL_OK_BG), font=Font(color=XL_OK_FG, bold=True)))


# ============================================================
# Sheet 2 · 常规卡（25 行）
# ============================================================
ws2 = wb.create_sheet("常规卡")
H2 = ["ID", "卡名", "阵营", "费用", "类型", "法术速度", "攻", "血", "关键词",
      "效果行", "效果文本", "典故", "状态", "风险", "总VP", "预算", "Δ"]
style_header(ws2, H2)

# (ID, 卡名, 费用, 类型, 法术速度, 攻, 血, 关键词, 效果行, 效果文本, 典故, 状态, 风险, 总VP)
CARDS = [
    ("SD-01", "尼罗河的劳工", 1, "单位", "", 1, 1, "", "",
     "亡语：我方下一个打出的单位获得 +0/+1", "阿布辛贝与培-拉美西斯的建造者", "已设计", "", None),
    ("SD-02", "青铜门闩", 3, "单位", "", 2, 3, "", "",
     "打出此牌以及回合结束时，获得 +0/+1", "尼罗河的青铜门闩", "已设计", "", None),
    ("SD-03", "铭刻永生", 4, "法术", "同步", None, None, "", "",
     "赋予我方一个单位 +0/+3；若目标是统帅改为 +2/+3", "他在至少七座神庙刻下同一份战报", "已设计", "", None),
    ("SD-04", "往生之渡", 4, "法术", "行动", None, None, "", "",
     "若本回合内曾有我方单位阵亡，对一名敌方单位造成 2 点伤害且赋予一名我方单位 +0/+2",
     "埃及的丧葬渡船", "已设计", "", None),
    ("SD-05", "永恒之墙", 5, "单位", "", 2, 5, "", "",
     "亡语：我方最强的 1 名统帅获得 +0/+3", "他在 66 年里把名字凿在更早的纪念物上", "已设计", "", None),
    ("SD-06", "隘道急行", 2, "法术", "瞬时", None, None, "", "",
     "本回合，我方最强的 1 名单位获得疾步", "美吉多战役，他走最窄的阿鲁纳隘道", "已设计", "", None),
    ("SD-07", "年鉴抄写员", 3, "单位", "", 2, 2, "", "",
     "打出此牌以及回合结束时，我方最强的非统帅单位获得 +0/+1", "《图特摩斯三世年鉴》", "已设计", "", None),
    ("SD-08", "尼罗方阵", 4, "单位", "", 4, 3, "", "",
     "打出此牌时，我方每有 1 名生命值大于 5 的单位，赋予此牌 +0/+2", "—", "已设计", "", None),
    ("SD-09", "尼罗河泛滥", 4, "法术", "同步", None, None, "", "",
     "对敌方所有单位造成 1 点伤害", "泛滥既是生命线，也会摧毁一切", "已设计", "", None),
    ("SD-10", "米坦尼的战利品", 6, "单位", "", 2, 5, "", "",
     "此牌格挡时：获得 +3/+3", "他跨过幼发拉底河击败米坦尼", "待回填", "", None),
    ("SD-11", "王室书吏", 2, "单位", "", 1, 2, "", "",
     "亡语：抽 1 张牌", "托勒密王室中唯一学会埃及语的人", "已设计", "", None),
    ("SD-12", "亚历山大里亚的使节", 2, "单位", "", 2, 2, "", "",
     "此牌在场时，我方生命值不小于 5 的单位获得 +1/+0", "—", "已设计", "", None),
    ("SD-13", "冥府归返", 2, "法术", "瞬时", None, None, "", "",
     "将我方弃牌区中 1 张统帅牌移回抽牌区", "—", "已设计", "", None),
    ("SD-14", "敕令四境", 5, "法术", "", None, None, "", "",
     "我方各处的统帅获得 +0/+2，并抽 1 张牌", "托勒密诏书用埃及语与希腊语双语书写", "待回填", "", None),
    ("SD-15", "最后的毒蛇", 7, "单位", "", 5, 8, "", "",
     "亡语：对敌方所有生命值不大于 3 的单位造成 3 点伤害", "传说她以毒蛇自尽，未被押到罗马游街",
     "已设计", "", None),
    ("SD-16", "沙暴", 3, "法术", "慢速", None, None, "", "",
     "对敌方所有单位造成 1 点伤害", "坎新风（khamsin）", "已设计", "", None),
    ("SD-17", "唤名之仪", 2, "法术", "同步", None, None, "", "",
     "从抽牌区中抽 1 张统帅牌；若没有统帅牌可抽，则抽 1 张牌", "王名圈（cartouche）", "已设计", "", None),
    ("SD-18", "索贝克的撕咬", 6, "单位", "", 6, 5, "疾步", "",
     "—", "索贝克，鳄首神", "已设计", "", 13.0),
    ("SD-19", "阿布辛贝的曙光", 4, "法术", "瞬时", None, None, "", "",
     "", "每年只有 2 天阳光照进神龛", "待填", "", None),
    ("SD-20", "围城七月", 2, "法术", "同步", None, None, "", "",
     "对 1 个敌方单位造成 2 点伤害，若该法术造成击杀，则在手牌中复制 1 张该法术",
     "围城七个月、粮尽开城", "待填", "", None),
    ("SD-21", "亚历山大里亚的赠礼", 1, "法术", "瞬时", None, None, "", "",
     "若本回合我方有单位阵亡，则赋予 1 名统帅 1 法术护盾", "她把罗马东部领土划给子女", "待填", "", None),
    ("SD-22", "开口仪式", 3, "", "", None, None, "", "",
     "", "让木乃伊在来世能说话、进食", "待填", "", None),
    ("SD-23", "涅杰斯民兵", 2, "单位", "", 1, 4, "", "",
     "—", "中王国的自由民阶层、民兵来源", "待填", "", None),
    ("SD-24", "太阳船的夜行", 8, "单位", "", 4, 6, "1 法术护盾", "",
     "回合开始时，若我方有 1 名 Lv3 统帅在场，则召唤 1 个神礼士兵", "拉神每夜乘太阳船穿越冥界",
     "待填", "", None),
    ("SD-25", "神礼士兵", 8, "单位", "", 8, 8, "", "",
     "亡语：赋予我方最强的 1 名统帅 +4/+4 和 1 法术护盾", "", "", "", None),
]
R2_START, R2_END = 2, 26
for i, row in enumerate(CARDS):
    r = R2_START + i
    cid, nm, cost, typ, spd, atk, hp, kw, effline, text, lore, st, risk, tot = row
    vals = [cid, nm, "沙河王座", cost, typ, spd, atk, hp, kw, effline, text, lore, st, risk, tot]
    for j, v in enumerate(vals, start=1):
        c = ws2.cell(r, j, v)
        c.font = BOLD_FONT if j == 2 else BODY_FONT
        c.border = BORDER
        c.alignment = LEFT_TOP if j in (11, 12) else Alignment(horizontal="center", vertical="top")
        if j in (3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15):
            c.fill = PatternFill("solid", fgColor=XL_INPUT_BG)
    # 预算：引用「口径与系数」的系数，不写死
    ws2.cell(r, 16, f'=IF($D{r}="","",IF($E{r}="法术",\'口径与系数\'!$B$6*$D{r}+\'口径与系数\'!$B$7,'
                    f'\'口径与系数\'!$B$4*$D{r}+\'口径与系数\'!$B$5))').font = BODY_FONT
    ws2.cell(r, 17, f'=IF(OR($O{r}="",$P{r}=""),"",ROUND($O{r}-$P{r},1))').font = BOLD_FONT
    for j in (16, 17):
        c = ws2.cell(r, j)
        c.border = BORDER
        c.alignment = CENTER
        c.fill = PatternFill("solid", fgColor=XL_CALC_BG)
        c.number_format = "0.0"
    ws2.cell(r, 15).number_format = "0.0"
    for j in (7, 8, 4):
        ws2.cell(r, j).number_format = "0"
    ws2.cell(r, 1).font = Font(name="Consolas", size=10, color=xl_color("#444444"))

set_widths(ws2, {"A": 8, "B": 20, "C": 11, "D": 6, "E": 8, "F": 10, "G": 5, "H": 5,
                 "I": 12, "J": 14, "K": 46, "L": 32, "M": 9, "N": 8, "O": 7, "P": 7, "Q": 7})
ws2.freeze_panes = "C2"
ws2.auto_filter.ref = f"A1:Q{R2_END}"

# 数据验证
dv_fac = DataValidation(type="list", formula1='"沙河王座,苍穹神域,赤壁,镜庭"', allow_blank=True)
dv_typ = DataValidation(type="list", formula1='"单位,法术"', allow_blank=True)
dv_spd = DataValidation(type="list", formula1='"瞬时,同步,行动,慢速"', allow_blank=True)
dv_st = DataValidation(type="list", formula1='"已设计,待填,待回填,已归档"', allow_blank=True)
for dv, rng in ((dv_fac, f"C{R2_START}:C{R2_END}"), (dv_typ, f"E{R2_START}:E{R2_END}"),
                (dv_spd, f"F{R2_START}:F{R2_END}"), (dv_st, f"M{R2_START}:M{R2_END}")):
    ws2.add_data_validation(dv)
    dv.add(rng)

# Δ 色标
ws2.conditional_formatting.add(
    f"Q{R2_START}:Q{R2_END}",
    CellIsRule(operator="greaterThan", formula=["2"],
               fill=PatternFill("solid", fgColor=XL_BAD_BG), font=Font(color=XL_BAD_FG, bold=True)))
ws2.conditional_formatting.add(
    f"Q{R2_START}:Q{R2_END}",
    CellIsRule(operator="lessThan", formula=["-2"],
               fill=PatternFill("solid", fgColor=XL_OK_BG), font=Font(color=XL_OK_FG, bold=True)))
# 状态列：待填 / 待回填 → 黄
for kw in ("待填", "待回填"):
    ws2.conditional_formatting.add(
        f"M{R2_START}:M{R2_END}",
        FormulaRule(formula=[f'$M{R2_START}="{kw}"'],
                    fill=PatternFill("solid", fgColor=XL_WARN_BG), font=Font(color=XL_WARN_FG, bold=True)))
# 打印：横向、按宽缩放到一页
ws2.page_setup.orientation = "landscape"
ws2.page_setup.fitToWidth = 1
ws2.sheet_properties.pageSetUpPr.fitToPage = True
ws2.print_title_rows = "1:1"


# ============================================================
# Sheet 3 · 费用曲线（锚点：表头 1 行；数据 2~(1+MAXC) 行；合计紧随其后）
# MAXC 由卡表实际最高费用推导，不写死，避免加卡后漏档
# ============================================================
MAXC = max(c[2] for c in CARDS)
R3_START = 2
R3_END = 1 + MAXC
R3_SUM = R3_END + 1

ws3 = wb.create_sheet("费用曲线")
style_header(ws3, ["费用", "张数", "占比"])
for cost in range(1, MAXC + 1):
    r = R3_START + cost - 1
    ws3.cell(r, 1, cost).font = BODY_FONT
    ws3.cell(r, 2, f'=COUNTIF(常规卡!$D${R2_START}:$D${R2_END},$A{r})').font = BODY_FONT
    ws3.cell(r, 3, f'=IF(OR($B{r}="",$B${R3_SUM}="",$B${R3_SUM}=0),"",$B{r}/$B${R3_SUM})').font = BODY_FONT
    for j in (1, 2, 3):
        c = ws3.cell(r, j)
        c.border = BORDER
        c.alignment = CENTER
        if j in (2, 3):
            c.fill = PatternFill("solid", fgColor=XL_CALC_BG)
        if j == 3:
            c.number_format = "0.0%"
    ws3.cell(r, 1).number_format = "0"
# 合计行
ws3.cell(R3_SUM, 1, "合计").font = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
ws3.cell(R3_SUM, 2, f"=SUM(B{R3_START}:B{R3_END})").font = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
ws3.cell(R3_SUM, 3, f"=SUM(C{R3_START}:C{R3_END})").font = Font(name="Microsoft YaHei", size=10, bold=True, color=XL_HEAD_FG)
for j in (1, 2, 3):
    c = ws3.cell(R3_SUM, j)
    c.border = BORDER
    c.alignment = CENTER
    c.fill = PatternFill("solid", fgColor=XL_SUM_BG)
ws3.cell(R3_SUM, 2).number_format = "0"
ws3.cell(R3_SUM, 3).number_format = "0.0%"
set_widths(ws3, {"A": 10, "B": 10, "C": 12})
ws3.freeze_panes = "A2"
ws3.cell(R3_SUM + 2, 1, "张数由 COUNTIF 自动统计「常规卡」的费用列，改费用这张表会自己更新；最高档由卡表最高费用自动生成。").font = Font(
    name="Microsoft YaHei", size=9, color=xl_color("#666666"))


# ============================================================
# Sheet 4 · 口径与系数（只放被公式引用的值，避免与后台口径分叉）
# ============================================================
ws4 = wb.create_sheet("口径与系数")
ws4.cell(1, 1, "口径与系数").font = Font(name="Microsoft YaHei", size=12, bold=True)
ws4.merge_cells("A1:C1")
style_header(ws4, ["项", "值", "说明"], row=3)
COEF = [
    ("单位预算系数 a", 2, "单位预算 = a × 费用 + b"),
    ("单位预算常数 b", 1, ""),
    ("法术预算系数 a", 2, "法术预算 = a × 费用 + b（法术另一条线）"),
    ("法术预算常数 b", 0, ""),
    ("统帅每级倍数", 1.5, "每级预算 = 倍数 × (单位预算)"),
    ("攻击权重 w_a", 1, "1 点攻击力值多少 VP（v1.2 攻击可直接打城池）"),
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
    ("Δ 是什么", "Δ = 总VP − 预算VP。参考刻度，不是及格线（v4 口径）。"),
    ("Δ 的颜色", "> +2 超模（红底，建议下调）｜< −2 欠模（绿底，建议上调）｜其余贴线。"),
    ("总VP 从哪来", "由 `muf-sim/MUF-卡牌管理后台.html` 计价后回填。本表不重复实现计价模型，"
                    "避免同一张卡出现两套数字（口径分叉）。"),
    ("其余单价去哪查", "关键词 / 效果单价 / AOE 衰减 / 召唤系数等，见管理后台「规则与参数」页。"),
    ("效果行列", "给管理后台批量导入用的迷你语法（如 aoe:1:5、buff:0:3）。留空即不导入该条效果。"),
    ("待重算说明", "SD-01 ~ SD-17 卡面已重做，总VP 留空待算；SD-18 未变，已填 13.0。"),
]
ws4.cell(14, 1, "说明").font = Font(name="Microsoft YaHei", size=11, bold=True)
for i, (k, v) in enumerate(notes):
    r = 15 + i
    ws4.cell(r, 1, k).font = BOLD_FONT
    ws4.cell(r, 2, v).font = BODY_FONT
    ws4.merge_cells(start_row=r, start_column=2, end_row=r, end_column=3)
    ws4.cell(r, 2).alignment = LEFT_TOP
    ws4.cell(r, 1).alignment = LEFT_TOP
    ws4.row_dimensions[r].height = 32
set_widths(ws4, {"A": 20, "B": 16, "C": 62})

wb.save("E:/Desktop/M-UNIVERSE'S FIGHT/MUF-沙河王座卡牌清单-v2.xlsx")
print("saved")
