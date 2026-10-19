# -*- coding: utf-8 -*-
"""MUF 沙河王座卡牌清单 → xlsx（纯文本版，openpyxl 直写）

2026-10-04 重做：**去掉全部公式**，所有格子写死后不再引用任何单元格。
  理由：他要"最干净的纯文本"。
  工作流改为：他改卡面 → 我用 calc_sand_delta.py 重算 → 回填纯文本。
  （不再靠表内公式自动更新，避免出现"公式引用来引用去"的杂乱，
    同时也避免上次那种"改了身材但总VP 停在旧值"的静默错误 —— 因为每次都由脚本统一重算。）

口径：单位预算 2C+1 ｜ 法术预算 2C−1 ｜ 统帅每级预算 1.5×(2C+1) ｜ Δ = 总VP − 预算VP
锚点：统帅表头1/数据2~10；常规卡表头1/数据2~26；费用曲线表头1/数据2~9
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


def xl(css: str) -> str:
    v = css.removeprefix("#").upper()
    assert len(v) == 6, css
    return "FF" + v


HEAD_BG, HEAD_FG = xl("#4472C4"), xl("#FFFFFF")
INPUT_BG, CALC_BG = xl("#D9E2F3"), xl("#F2F2F2")
SUM_BG, BORDER_C = xl("#2F5597"), xl("#BFBFBF")
OK_BG, OK_FG = xl("#C6EFCE"), xl("#006100")
BAD_BG, BAD_FG = xl("#FFC7CE"), xl("#9C0006")
WARN_BG, WARN_FG = xl("#FFEB9C"), xl("#9C6500")
GREY_BG, GREY_FG = xl("#EDEDED"), xl("#808080")

thin = Side(style="thin", color=BORDER_C)
BD = Border(left=thin, right=thin, top=thin, bottom=thin)
F_HEAD = Font(name="Microsoft YaHei", size=10, bold=True, color=HEAD_FG)
F_BODY = Font(name="Microsoft YaHei", size=10)
F_BOLD = Font(name="Microsoft YaHei", size=10, bold=True)
F_GREY = Font(name="Microsoft YaHei", size=10, italic=True, color=GREY_FG)
F_MONO = Font(name="Consolas", size=10, color=xl("#444444"))
CEN = Alignment(horizontal="center", vertical="center", wrap_text=True)
LTOP = Alignment(horizontal="left", vertical="top", wrap_text=True)

wb = Workbook()
wb.properties.title = "MUF-沙河王座卡牌清单-v2"


def header(ws, cols, row=1):
    for i, h in enumerate(cols, 1):
        c = ws.cell(row, i, h)
        c.font, c.fill, c.alignment, c.border = F_HEAD, PatternFill("solid", fgColor=HEAD_BG), CEN, BD
    ws.row_dimensions[row].height = 30


def widths(ws, w):
    for k, v in w.items():
        ws.column_dimensions[k].width = v


# ============================================================
# 统帅（3 位 × 3 级）
# ============================================================
ws1 = wb.active
ws1.title = "统帅"
header(ws1, ["ID", "统帅", "费用", "等级", "身材", "攻击增量", "血量增量", "身材VP",
             "关键词VP", "附加VP", "总VP", "预算", "Δ", "能力", "升级条件（到下一级）"])
CH = [
    ("CH-01", "拉美西斯二世", 5, "Lv1", "5/5", 5, 5, 10.0, 0.0, 3.0, 13.0, 16.5, -3.5,
     "战场上任一单位阵亡时，获得 +0/+1", "生命值 ≥ 10"),
    ("CH-01", "拉美西斯二世", 5, "Lv2", "10/10", 5, 5, 10.0, 1.0, 2.0, 13.0, 16.5, -3.5,
     "新增：回合开始时若无法术护盾，获得 1 层", "生命值 ≥ 20"),
    ("CH-01", "拉美西斯二世", 5, "Lv3", "15/15", 5, 5, 10.0, 0.0, 20.0, 30.0, 16.5, 13.5,
     "新增：存活时城池所受坚固值伤害转移给他", "—"),
    ("CH-02", "图特摩斯三世", 4, "Lv1", "4/4", 4, 4, 8.0, 0.0, 6.0, 14.0, 13.5, 0.5,
     "回合结束时，自己和最强非统帅单位 +1/+1", "完成 1 次击杀"),
    ("CH-02", "图特摩斯三世", 4, "Lv2", "6/6", 2, 2, 4.0, 1.0, 9.0, 14.0, 13.5, 0.5,
     "新增：召唤 4 费 4/4 战车；战车联动的击破已失效", "完成 3 次击杀"),
    ("CH-02", "图特摩斯三世", 4, "Lv3", "8/8", 2, 2, 4.0, 1.0, 6.0, 11.0, 13.5, -2.5,
     "新增：回合开始时，自己和最强非统帅单位 +2/+2", "—"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv1", "3/3", 3, 3, 6.0, 1.0, 7.0, 14.0, 19.5, -5.5,
     "打出时各处统帅 +0/+2；其他统帅阵亡时往卡组复制 1 张", "存活时一名其他统帅阵亡"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv2", "6/6", 3, 3, 6.0, 0.0, 11.8, 17.8, 19.5, -1.7,
     "新增：手牌生成一张自己，各处统帅 +0/+3", "存活时又一名其他统帅阵亡"),
    ("CH-03", "克利奥帕特拉七世", 6, "Lv3", "9/9", 3, 3, 6.0, 0.0, 11.8, 17.8, 19.5, -1.7,
     "新增：原「血>6 得击破」整条已失效，待重做", "—"),
]
for i, row in enumerate(CH):
    r = 2 + i
    for j, v in enumerate(row, 1):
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
widths(ws1, {"A": 8, "B": 18, "C": 6, "D": 6, "E": 8, "F": 9, "G": 9, "H": 8,
             "I": 9, "J": 8, "K": 8, "L": 8, "M": 8, "N": 42, "O": 24})
ws1.freeze_panes = "C2"
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=BAD_BG),
    font=Font(color=BAD_FG, bold=True)))
ws1.conditional_formatting.add("M2:M10", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=OK_BG),
    font=Font(color=OK_FG, bold=True)))

# ============================================================
# 常规卡（24 张入组 + 1 张衍生物）
# ============================================================
ws2 = wb.create_sheet("常规卡")
header(ws2, ["ID", "卡名", "阵营", "费用", "类型", "法术速度", "攻", "血", "关键词",
             "效果行", "效果文本", "典故", "状态", "风险", "总VP", "预算", "Δ"])
FAC = "沙河王座"
# (ID, 卡名, 费, 类, 速度, 攻, 血, 关键词, 效果行, 效果文本, 典故, 状态, 风险, 总VP, 预算, Δ)
C = [
    ("SD-01", "尼罗河的劳工", 1, "单位", "", 1, 1, "", "", "亡语：我方下一个打出的单位获得 +0/+1",
     "阿布辛贝与培-拉美西斯的建造者", "已设计", "", 3.0, 3, 0.0),
    ("SD-02", "青铜门闩", 3, "单位", "", 2, 3, "", "", "打出此牌以及回合结束时，获得 +0/+1",
     "尼罗河的青铜门闩", "已设计", "", 7.0, 7, 0.0),
    ("SD-03", "铭刻永生", 3, "法术", "同步", None, None, "", "",
     "赋予我方一个单位 +0/+3；若目标是统帅改为 +2/+3",
     "他在至少七座神庙刻下同一份战报", "已设计", "", 3.0, 5, -2.0),
    ("SD-04", "往生之渡", 4, "法术", "行动", None, None, "", "",
     "若本回合内曾有我方单位阵亡，对一名敌方单位造成 2 点伤害且赋予一名我方单位 +0/+2",
     "埃及的丧葬渡船", "已设计", "", 6.0, 7, -1.0),
    ("SD-05", "永恒之墙", 5, "单位", "", 2, 5, "", "",
     "亡语：我方最强的 1 名统帅获得 +0/+3",
     "他在 66 年里把名字凿在更早的纪念物上", "已设计", "", 10.0, 11, -1.0),
    ("SD-06", "隘道急行", 2, "法术", "瞬时", None, None, "", "",
     "本回合，我方最强的 1 名单位获得疾步",
     "美吉多战役，他走最窄的阿鲁纳隘道", "已设计", "", 1.2, 3, -1.8),
    ("SD-07", "年鉴抄写员", 3, "单位", "", 2, 2, "", "",
     "打出此牌以及回合结束时，我方最强的非统帅单位获得 +0/+1",
     "《图特摩斯三世年鉴》", "已设计", "", 6.0, 7, -1.0),
    ("SD-08", "尼罗方阵", 4, "单位", "", 4, 3, "", "",
     "打出此牌时，我方每有 1 名生命值大于 5 的单位，赋予此牌 +0/+2",
     "—", "已设计", "", 9.0, 9, 0.0),
    ("SD-09", "尼罗河泛滥", 4, "法术", "同步", None, None, "", "",
     "对敌方所有单位造成 1 点伤害",
     "泛滥既是生命线，也会摧毁一切", "已设计", "", 4.4, 7, -2.6),
    ("SD-10", "米坦尼的战利品", 6, "单位", "", 2, 5, "", "",
     "此牌格挡时：获得 +3/+3",
     "他跨过幼发拉底河击败米坦尼", "已设计", "", 13.0, 13, 0.0),
    ("SD-11", "王室书吏", 2, "单位", "", 1, 2, "", "",
     "亡语：抽 1 张牌",
     "托勒密王室中唯一学会埃及语的人", "已设计", "", 6.0, 5, 1.0),
    ("SD-12", "亚历山大里亚的使节", 2, "单位", "", 2, 2, "", "",
     "此牌在场时，我方生命值不小于 5 的单位获得 +1/+0",
     "—", "已设计", "", 5.5, 5, 0.5),
    ("SD-13", "冥府归返", 2, "法术", "瞬时", None, None, "", "",
     "将我方弃牌区中 1 张统帅牌移回抽牌区",
     "—", "已设计", "", 5.0, 3, 2.0),
    ("SD-14", "敕令四境", 5, "法术", "瞬时", None, None, "", "",
     "我方各处的统帅获得 +0/+2，并抽 1 张牌",
     "托勒密诏书用埃及语与希腊语双语书写", "已设计", "", 7.0, 9, -2.0),
    ("SD-15", "最后的毒蛇", 7, "单位", "", 3, 8, "", "",
     "亡语：对敌方所有生命值不大于 3 的单位造成 3 点伤害",
     "传说她以毒蛇自尽，未被押到罗马游街", "已设计", "", 18.8, 15, 3.8),
    ("SD-16", "沙暴", 3, "法术", "行动", None, None, "", "",
     "对敌方所有生命值不小于 3 的单位造成 1 点伤害",
     "坎新风（khamsin）", "已设计", "", 4.4, 5, -0.6),
    ("SD-17", "唤名之仪", 2, "法术", "同步", None, None, "", "",
     "从抽牌区中抽 1 张统帅牌；若没有统帅牌可抽，则抽 1 张牌",
     "王名圈（cartouche）", "已设计", "", 5.0, 3, 2.0),
    ("SD-18", "索贝克的撕咬", 6, "单位", "", 6, 5, "疾步", "",
     "—", "索贝克，鳄首神", "已设计", "", 13.0, 13, 0.0),
    ("SD-19", "阿布辛贝的曙光", 3, "法术", "瞬时", None, None, "", "",
     "本牌局我方下一张打出的统帅获得 +0/+3",
     "每年只有 2 天阳光照进神龛", "已设计", "", 3.0, 5, -2.0),
    ("SD-20", "围城七月", 2, "法术", "同步", None, None, "", "",
     "对 1 个敌方单位造成 2 点伤害，若该法术造成击杀，则在手牌中复制 1 张该法术",
     "围城七个月、粮尽开城", "已设计", "", 4.0, 3, 1.0),
    ("SD-21", "亚历山大里亚的赠礼", 1, "法术", "瞬时", None, None, "", "",
     "若本回合我方有单位阵亡，则赋予 1 名统帅 1 法术护盾",
     "她把罗马东部领土划给子女", "已设计", "", 1.0, 1, 0.0),
    ("SD-22", "开口仪式", 1, "法术", "瞬时", None, None, "", "",
     "本回合赋予 1 名我方单位 +0/+2",
     "让木乃伊在来世能说话、进食", "已设计", "", 1.2, 1, 0.2),
    ("SD-23", "涅杰斯民兵", 2, "单位", "", 1, 4, "", "",
     "—", "中王国的自由民阶层、民兵来源", "已设计", "", 5.0, 5, 0.0),
    ("SD-24", "太阳船的夜行", 8, "单位", "", 4, 4, "1 法术护盾", "",
     "回合开始时，若我方有 1 名 Lv3 统帅在场，则召唤 1 个神礼士兵",
     "拉神每夜乘太阳船穿越冥界", "已设计", "", 24.3, 17, 7.3),
    ("SD-25", "神礼士兵", 8, "单位", "", 4, 4, "", "",
     "亡语：赋予我方最强的 1 名统帅 +4/+4 和 1 法术护盾",
     "—", "衍生物", "", 17.0, 17, 0.0),
]
for i, row in enumerate(C):
    r = 2 + i
    # 数据元组不含「阵营」，此处补进去（否则整行左移一格）
    full = [row[0], row[1], FAC] + list(row[2:])
    assert len(full) == 17, (row[0], len(full))
    for j, v in enumerate(full, 1):
        if v is not None:
            ws2.cell(r, j, v)
    hold = (row[11] == "衍生物")
    for j in range(1, 18):
        c = ws2.cell(r, j)
        c.border = BD
        c.font = F_GREY if hold else (F_BOLD if j == 2 else F_BODY)
        c.alignment = LTOP if j in (11, 12) else CEN
        if j in (3, 4, 5, 6, 7, 8, 9, 10, 13, 14, 15):
            c.fill = PatternFill("solid", fgColor=GREY_BG if hold else INPUT_BG)
        if j in (16, 17):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
        if j in (15, 16, 17):
            c.number_format = "0.0"
        if j in (4, 7, 8):
            c.number_format = "0"
    ws2.cell(r, 1).font = F_MONO
widths(ws2, {"A": 8, "B": 22, "C": 11, "D": 6, "E": 8, "F": 10, "G": 5, "H": 5,
             "I": 12, "J": 14, "K": 52, "L": 34, "M": 10, "N": 8, "O": 7, "P": 7, "Q": 7})
ws2.freeze_panes = "C2"
ws2.auto_filter.ref = "A1:Q26"

for dv, rng in (
    (DataValidation(type="list", formula1='"沙河王座,苍穹神域,赤壁,镜庭"', allow_blank=True), "C2:C26"),
    (DataValidation(type="list", formula1='"单位,法术"', allow_blank=True), "E2:E26"),
    (DataValidation(type="list", formula1='"瞬时,同步,行动"', allow_blank=True), "F2:F26"),
    (DataValidation(type="list", formula1='"已设计,待填,待回填,待重做,已归档,衍生物"', allow_blank=True), "M2:M26"),
):
    ws2.add_data_validation(dv)
    dv.add(rng)

ws2.conditional_formatting.add("Q2:Q26", CellIsRule(
    operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor=BAD_BG),
    font=Font(color=BAD_FG, bold=True)))
ws2.conditional_formatting.add("Q2:Q26", CellIsRule(
    operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor=OK_BG),
    font=Font(color=OK_FG, bold=True)))
for kw in ("待填", "待重做", "衍生物"):
    ws2.conditional_formatting.add("M2:M26", FormulaRule(
        formula=[f'$M2="{kw}"'], fill=PatternFill("solid", fgColor=WARN_BG),
        font=Font(color=WARN_FG, bold=True)))
ws2.page_setup.orientation = "landscape"
ws2.page_setup.fitToWidth = 1
ws2.sheet_properties.pageSetUpPr.fitToPage = True
ws2.print_title_rows = "1:1"

# ============================================================
# 费用曲线（纯文本；只统计 24 张入组牌，衍生物不计）
# ============================================================
ws3 = wb.create_sheet("费用曲线")
header(ws3, ["费用", "张数", "占比", "该费用的卡"])
CURVE = {
    1: ("SD-01、SD-21、SD-22", 3),
    2: ("SD-06、SD-11、SD-12、SD-13、SD-17、SD-20、SD-23", 7),
    3: ("SD-02、SD-03、SD-07、SD-16、SD-19", 5),
    4: ("SD-04、SD-08、SD-09", 3),
    5: ("SD-05、SD-14", 2),
    6: ("SD-10、SD-18", 2),
    7: ("SD-15", 1),
    8: ("SD-24", 1),
}
N = sum(v[1] for v in CURVE.values())
for i, k in enumerate(sorted(CURVE)):
    r = 2 + i
    names, cnt = CURVE[k]
    ws3.cell(r, 1, k)
    ws3.cell(r, 2, cnt)
    ws3.cell(r, 3, f"{cnt/N*100:.1f}%")
    ws3.cell(r, 4, names)
    for j in range(1, 5):
        c = ws3.cell(r, j)
        c.border, c.font = BD, F_BODY
        c.alignment = CEN if j in (1, 2, 3) else LTOP
        if j in (2, 3):
            c.fill = PatternFill("solid", fgColor=CALC_BG)
    ws3.cell(r, 1).number_format = "0"
    ws3.cell(r, 3).alignment = Alignment(horizontal="center", vertical="center")
R_SUM = 2 + len(CURVE)
for j, v in enumerate(["合计", N, "100.0%", f"牌池 {N} 张（SD-25 为衍生物，不计入）"], 1):
    c = ws3.cell(R_SUM, j, v)
    c.border, c.fill = BD, PatternFill("solid", fgColor=SUM_BG)
    c.font = Font(name="Microsoft YaHei", size=10, bold=True, color=HEAD_FG)
    c.alignment = CEN if j in (1, 2, 3) else LTOP
ws3.cell(R_SUM, 2).number_format = "0"
widths(ws3, {"A": 8, "B": 8, "C": 10, "D": 52})
ws3.cell(R_SUM + 2, 1, f"总费 {sum(k*v[1] for k, v in CURVE.items())} ｜ 平均费用 "
                       f"{sum(k*v[1] for k, v in CURVE.items())/N:.3f}（《基线》§7.2 建议 3.0–3.5）"
                       "　⚠️ 本表按 24 张入组牌统计，衍生物不计。").font = Font(
    name="Microsoft YaHei", size=9, color=xl("#666666"))

# ============================================================
# 口径参考（纯查阅，不被任何单元格引用）
# ============================================================
ws4 = wb.create_sheet("口径参考")
ws4.cell(1, 1, "口径参考（本表仅供查阅，不被任何单元格引用）").font = Font(
    name="Microsoft YaHei", size=11, bold=True)
ws4.merge_cells("A1:C1")
header(ws4, ["项", "值", "说明"], row=3)
REF = [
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
widths(ws4, {"A": 20, "B": 22, "C": 56})
r0 = 4 + len(REF) + 1
ws4.cell(r0, 1, "维护方式").font = F_BOLD
ws4.cell(r0, 2, "改卡面后告诉 AI → 用 muf-sim/calc_sand_delta.py 统一重算 → 回填纯文本。"
                "本工作簿不含任何公式。").font = F_BODY
ws4.merge_cells(start_row=r0, start_column=2, end_row=r0, end_column=3)
ws4.cell(r0, 2).alignment = LTOP
ws4.row_dimensions[r0].height = 30

wb.save("E:/Desktop/M-UNIVERSE'S FIGHT/MUF-沙河王座卡牌清单-v2.xlsx")
print("saved (no formulas)")
