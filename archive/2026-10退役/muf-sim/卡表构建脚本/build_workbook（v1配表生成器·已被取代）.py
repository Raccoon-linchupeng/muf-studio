# -*- coding: utf-8 -*-
"""
MUF 数值配表 v1 —— 双层结构：配表层（数据源）+ 建模层（分析）
生成：MUF-配表-v1.xlsx
"""
import os
from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.formatting.rule import CellIsRule, FormulaRule
from openpyxl.chart import BarChart, LineChart, Reference

# ---------- 样式 ----------
F_TITLE = Font(name="微软雅黑", size=14, bold=True, color="1F4E79")
F_H1 = Font(name="微软雅黑", size=11, bold=True, color="FFFFFF")
F_H2 = Font(name="微软雅黑", size=10, bold=True, color="1F4E79")
F_BODY = Font(name="微软雅黑", size=10)
F_NOTE = Font(name="微软雅黑", size=9, color="808080", italic=True)
F_RED = Font(name="微软雅黑", size=10, bold=True, color="C00000")

FILL_HEAD = PatternFill("solid", fgColor="1F4E79")
FILL_PARAM = PatternFill("solid", fgColor="FFF2CC")   # 参数区（改这里）
FILL_CALC = PatternFill("solid", fgColor="E2EFDA")    # 公式列（勿手改）
FILL_INPUT = PatternFill("solid", fgColor="FCE4D6")   # 手工输入列
FILL_TODO = PatternFill("solid", fgColor="FFC7CE")    # 待裁决
FILL_SEC = PatternFill("solid", fgColor="DDEBF7")     # 小节标题

THIN = Side(style="thin", color="BFBFBF")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

WRAP = Alignment(wrap_text=True, vertical="top")
CENTER = Alignment(horizontal="center", vertical="center")


def head_row(ws, row, headers, widths=None):
    for i, h in enumerate(headers, start=1):
        c = ws.cell(row=row, column=i, value=h)
        c.font = F_H1
        c.fill = FILL_HEAD
        c.alignment = CENTER
        c.border = BORDER
    if widths:
        for i, w in enumerate(widths, start=1):
            ws.column_dimensions[get_column_letter(i)].width = w
    ws.row_dimensions[row].height = 30


def put(ws, row, col, v, font=F_BODY, fill=None, align=None, fmt=None, border=True):
    c = ws.cell(row=row, column=col, value=v)
    c.font = font
    if fill:
        c.fill = fill
    if align:
        c.alignment = align
    if fmt:
        c.number_format = fmt
    if border:
        c.border = BORDER
    return c


def section(ws, row, text, span=8):
    c = ws.cell(row=row, column=1, value=text)
    c.font = F_H2
    c.fill = FILL_SEC
    c.border = BORDER
    for i in range(2, span + 1):
        ws.cell(row=row, column=i).fill = FILL_SEC
        ws.cell(row=row, column=i).border = BORDER


wb = Workbook()

# =====================================================================
# 00 README
# =====================================================================
ws = wb.active
ws.title = "README"
ws.column_dimensions["A"].width = 18
ws.column_dimensions["B"].width = 62
ws.column_dimensions["C"].width = 46

put(ws, 1, 1, "MUF 数值配表 v1 · 使用说明", F_TITLE)
put(ws, 2, 1, "生成时间 2026-10-02 ｜ 数据源：MUF-常规卡组·沙河王座-v1 / 统帅技能定稿-v2 / 数值建模基线-v1 / 费用身材锚点·竞品对标",
    F_NOTE)
ws.merge_cells("A2:C2")

section(ws, 4, "一、配表 ≠ 数据建模（先分清这两件事）", 3)
rows = [
    ("配表 Config", "卡面数值的**唯一真相源**：这张卡几费、几攻几血、带什么关键词。程序读它，模拟器读它。",
     "回答「每张卡是多少」——是输入"),
    ("建模 Modeling", "拿配表的数据去算：Δ 偏差、费用曲线、对抗矩阵、参数敏感性、胜率模拟。",
     "回答「这套数值平衡吗」——是加工"),
    ("本文件", "两者合一：Cards / Leaders 是配表层（填数），Curve / Matchup / Sensitivity 是建模层（算结论）。",
     "建模层全是公式，改配表数字 → 结论自动重算"),
]
r = 5
head_row(ws, r, ["层", "是什么", "回答什么问题"], [18, 62, 46])
for a, b, c in rows:
    r += 1
    put(ws, r, 1, a, F_H2, align=WRAP)
    put(ws, r, 2, b, align=WRAP)
    put(ws, r, 3, c, align=WRAP)
    ws.row_dimensions[r].height = 42

section(ws, 10, "二、Sheet 导航", 3)
r = 11
head_row(ws, r, ["Sheet", "作用", "你要不要动手"], [18, 62, 46])
nav = [
    ("Params", "全部可调参数：w_a / w_h / 曲线 / 关键词单价 / AOE 系数 / 统帅系数。改一个，全表重算。", "⭐ 主要改这里"),
    ("Vanilla", "费用→身材基准表（MUF v2 血偏口径 vs 竞品均衡口径对照）。", "一般不动"),
    ("Keywords", "关键词定价表（疾步/不屈/法术护盾/决斗/击破/横扫）。", "调价时改"),
    ("Cards", "⭐ 核心配表。前 15 行是沙河王座真实卡，公式已铺到第 61 行（60 张完整卡池）。", "⭐ 主要填这里"),
    ("Leaders", "12 统帅 Lv1/Lv2/Lv3 身材与估值，含两套升级预算口径对照。", "补附加估值"),
    ("Curve", "费用曲线统计：张数分布、平均费用、1–2 费张数、硬约束达标判定。", "只读"),
    ("Matchup", "对抗矩阵：8×8 白板互撞，谁白吃、谁同归、谁阵亡 + 净收益。", "只读"),
    ("Sensitivity", "⭐ w_a 从 0.70 扫到 0.90，看哪些卡越线。回答「该把 w_a 定在哪」。", "只读"),
    ("Pending", "9 项待裁决 + 反制位评估框架。每项标注「配表能给什么数据支撑」。", "⭐ 填裁决"),
    ("Formulas", "Excel 公式速查：本表用到的每个公式，带 MUF 真实例子和常见坑。", "学公式看这里"),
]
for a, b, c in nav:
    r += 1
    put(ws, r, 1, a, F_H2)
    put(ws, r, 2, b, align=WRAP)
    put(ws, r, 3, c, align=WRAP)
    ws.row_dimensions[r].height = 30

section(ws, 23, "三、颜色约定（看到颜色就知道该不该动）", 3)
r = 24
head_row(ws, r, ["颜色", "含义", "能不能手改"], [18, 62, 46])
colors = [
    ("浅黄", "参数 / 假设 —— 全表的旋钮", "✅ 改，改完全表重算"),
    ("浅橙", "手工输入 —— 卡面数值、效果估值初值", "✅ 改，这是你的数据"),
    ("浅绿", "公式列 —— 由别的格子算出来", "❌ 别改，会覆盖公式"),
    ("浅红", "待裁决 / 口径冲突 —— 还没定的事", "⭐ 等你拍板"),
]
for a, b, c in colors:
    r += 1
    fill = {"浅黄": FILL_PARAM, "浅橙": FILL_INPUT, "浅绿": FILL_CALC, "浅红": FILL_TODO}[a]
    put(ws, r, 1, a, F_H2, fill=fill)
    put(ws, r, 2, b, align=WRAP)
    put(ws, r, 3, c, align=WRAP)

section(ws, 30, "四、⚠️ 三条必须先知道的口径警告", 3)
warn = [
    "1. Δ 有两列：『Δ_文档』是从 md 原样搬来的口径，『Δ_表算』是本表按 Params 公式算的。两列不一致不是错误——是口径差异，差异列 >2 会标红，请据此校准 Params。",
    "2. 统帅升级预算存在两套并行口径：基线 §6.3 的『k×C 递增（k=1.3）』与 combo 评估用的『每级 3C+1.5』。Leaders 表两列并排，Pending 第 10 项待你裁决统一。",
    "3. 『效果属性估值』列是我按基线锚点给的初值，标浅橙，需要你逐张校准。法术类的估值口径尤其需要统一（详见 Formulas 表末节）。",
]
r = 31
for w in warn:
    put(ws, r, 1, w, F_BODY, fill=FILL_TODO, align=WRAP)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=3)
    ws.row_dimensions[r].height = 40
    r += 1

put(ws, 36, 1, "打开方式：用 Excel 或 WPS 打开（公式会自动重算）。若用 pandas 读取，读到的是公式字符串，需加 data_only=True 并先在 Excel 里保存一次。", F_NOTE)
ws.merge_cells("A36:C36")

# =====================================================================
# 01 Params
# =====================================================================
ws = wb.create_sheet("Params")
ws.column_dimensions["A"].width = 26
ws.column_dimensions["B"].width = 12
ws.column_dimensions["C"].width = 14
ws.column_dimensions["D"].width = 62

put(ws, 1, 1, "参数表 · 全表唯一旋钮区", F_TITLE)
put(ws, 2, 1, "改这一列的数字 → Curve / Matchup / Sensitivity / Cards 的 Δ 全部自动重算。这是「数据建模」的入口。", F_NOTE)
ws.merge_cells("A2:D2")

head_row(ws, 4, ["参数名", "值", "单位", "说明 / 出处"], [26, 12, 14, 62])
params = [
    ("w_h（血量权重）", 1.0, "属性/点", "基准权重，恒为 1.0。见《费用身材锚点》§三 差异一", FILL_PARAM),
    ("w_a（攻击权重）", 0.8, "属性/点", "⭐ MUF 独有：攻击力打八折，因为未格挡只造成固定 1 点，溢出攻击纯浪费。校准区间 0.7–0.9", FILL_PARAM),
    ("曲线斜率 slope", 2, "属性/费", "总属性 = slope × C + intercept，即 2C+1", FILL_PARAM),
    ("曲线截距 intercept", 1, "属性", "行业标准 2C+1（HS / LoR 普通牌一致）", FILL_PARAM),
    ("1 费折合属性", 2, "属性/费", "关键词定价的换算基准：1 费 = 2 点属性", FILL_PARAM),
    ("攻击软上限", 7, "点", "C ≥ 6 时攻击力封顶 7，剩余预算转投血量/关键词（有 MTG 实践背书）", FILL_PARAM),
    ("AOE 折扣系数", 0.3, "—", "AOE 费用 = X × [1 + 0.3 × (N−1)]，X=伤害点数，N=目标数上限", FILL_PARAM),
    ("AOE 全场目标数 N", 5, "个", "全场按 5 个单位计", FILL_PARAM),
    ("单体伤害单价", 1.0, "费/点", "1 费 = 1 点伤害（LoR 基本律）", FILL_PARAM),
    ("城池直伤单价", 2.5, "费/点", "城池伤害无法被格挡、不触发完美格挡、不吃护盾，必须贵。5 费 = 2 点", FILL_PARAM),
    ("统帅 Lv1 亏空", 1.5, "属性", "Lv1 = 白板(C) − 1~2 点 + 关键词/能力 + 升级潜力（对标 LoR 冠军普遍低于曲线）", FILL_PARAM),
    ("统帅升级增益 k", 1.3, "倍", "Lv2/Lv3 = Lv1 + k × C 的价值。LoR 是「白送」，MUF 是「付费但超值」", FILL_PARAM),
    ("越线阈值", 2.0, "属性", "|Δ| > 此值判定为越线，需写理由", FILL_PARAM),
]
r = 5
for name, val, unit, note, fill in params:
    put(ws, r, 1, name, F_H2)
    put(ws, r, 2, val, F_BODY, fill=fill, align=CENTER, fmt="0.00")
    put(ws, r, 3, unit, align=CENTER)
    put(ws, r, 4, note, align=WRAP)
    ws.row_dimensions[r].height = 28
    r += 1

# 参数行号常量
P_WH = "Params!$B$5"
P_WA = "Params!$B$6"
P_SLOPE = "Params!$B$7"
P_INTER = "Params!$B$8"
P_FEE2ATTR = "Params!$B$9"
P_ATKCAP = "Params!$B$10"
P_AOE = "Params!$B$11"
P_AOEN = "Params!$B$12"
P_DMG = "Params!$B$13"
P_CITY = "Params!$B$14"
P_LV1GAP = "Params!$B$15"
P_K = "Params!$B$16"
P_TOL = "Params!$B$17"

section(ws, 19, "敏感性扫描用的 w_a 候选值（Sensitivity 表会拿这 11 个值跑一遍）", 12)
vals = [round(0.70 + 0.02 * i, 2) for i in range(11)]
put(ws, 20, 1, "w_a 候选", F_H2, fill=FILL_SEC, align=CENTER)
for i, v in enumerate(vals):
    put(ws, 20, 2 + i, v, F_BODY, fill=FILL_PARAM, align=CENTER, fmt="0.00")
for i in range(11):
    ws.column_dimensions[get_column_letter(2 + i)].width = 10

put(ws, 22, 1, "⚠️ 说明：w_a 是全表最敏感的旋钮。它每上升 0.1，一张 5 攻的卡估值就涨 0.5 属性（≈0.25 费）。Sensitivity 表会告诉你：w_a 定在哪一档，越线的卡最少。", F_NOTE)
ws.merge_cells("A22:D22")
ws.row_dimensions[22].height = 32
ws.cell(row=22, column=1).alignment = WRAP

# =====================================================================
# 02 Vanilla
# =====================================================================
ws = wb.create_sheet("Vanilla")
ws.column_dimensions["A"].width = 10
for col in "BCDEFGHI":
    ws.column_dimensions[col].width = 14
ws.column_dimensions["I"].width = 26

put(ws, 1, 1, "费用 → 身材基准表", F_TITLE)
put(ws, 2, 1, "来源：《MUF-费用身材锚点·竞品对标》§五 修正后的 MUF Vanilla 表 v2。竞品均衡列来自 HS/LoR 实测。", F_NOTE)
ws.merge_cells("A2:I2")

head_row(ws, 4, ["费用 C", "总属性预算\n=2C+1", "竞品均衡\n攻", "竞品均衡\n血", "MUF默认\n攻", "MUF默认\n血",
                 "MUF加权估值\n=a×w_a+h×w_h", "Δ\n=估值−预算", "判定"], [10, 13, 12, 12, 12, 12, 15, 10, 24])
vanilla = [
    (1, 1, 2, 1, 2),
    (2, 2, 3, 2, 3),
    (3, 3, 4, 2, 5),
    (4, 4, 5, 3, 6),
    (5, 5, 6, 4, 7),
    (6, 6, 7, 5, 8),
    (7, 7, 7, 5, 9),
    (8, 7, 9, 6, 10),
]
r = 5
for C, ea, eh, ma, mh in vanilla:
    put(ws, r, 1, C, align=CENTER)
    put(ws, r, 2, f"=A{r}*{P_SLOPE}+{P_INTER}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.0")
    put(ws, r, 3, ea, align=CENTER)
    put(ws, r, 4, eh, align=CENTER)
    put(ws, r, 5, ma, F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, r, 6, mh, F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, r, 7, f"=E{r}*{P_WA}+F{r}*{P_WH}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, r, 8, f"=G{r}-B{r}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, r, 9, f'=IF(ABS(H{r})>{P_TOL},"越线","贴线")', F_BODY, fill=FILL_CALC, align=CENTER)
    r += 1

r += 1
put(ws, r, 1, "⭐ 这张表本身就是一个建模结论，值得看一眼：", F_H2)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=9)
r += 1
notes = [
    "MUF 默认列（向血偏 1 点）在 w_a=0.8 下，加权估值普遍略低于预算 —— 这不是缺陷，是设计意图：血量在 MUF 里更值钱，所以同预算下买到的「加权价值」本来就应当偏低一点点，换来的是实战里更耐打。",
    "把 w_a 调到 1.0（即取消 MUF 的攻击折扣），MUF 默认列的 Δ 会全部变成负数且绝对值变大 —— 这说明「向血偏」这个决策，只有在 w_a < 1 的前提下才成立。两件事是绑定的。",
    "对照第 5 费行：竞品均衡 5/6 估值 = 0.8×5+6 = 10.0；MUF 4/7 估值 = 0.8×4+7 = 10.2。MUF 版本反而更高 —— 因为省下的 1 点攻击换到血量上是「加价换购」。",
]
for n in notes:
    put(ws, r, 1, n, F_BODY, align=WRAP)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=9)
    ws.row_dimensions[r].height = 38
    r += 1

# =====================================================================
# 03 Keywords
# =====================================================================
ws = wb.create_sheet("Keywords")
for col, w in zip("ABCDE", [16, 12, 14, 58, 16]):
    ws.column_dimensions[col].width = w
put(ws, 1, 1, "关键词定价表", F_TITLE)
put(ws, 2, 1, "来源：《MUF-数值建模基线-v1》§四。以 1 费 ≈ 2 点属性为换算基准。改 B 列单价 → Cards 表的关键词折合属性自动重算。", F_NOTE)
ws.merge_cells("A2:E2")

head_row(ws, 4, ["关键词", "单价(费)", "折合属性\n=费×2", "理由", "风险"], [16, 12, 14, 58, 16])
kw = [
    ("疾步", 1.0, "先手结算 → 把「同归于尽」变成「白赚一个」。实测 3/4 vs 4/3：无疾步双亡，有疾步则己方满血存活", "🔴 可能低估"),
    ("不屈", 1.0, "一次性免死，保住场面数量（MUF 中数量 = 胜利进度）", "🟡"),
    ("法术护盾", 0.5, "可叠加，每层。只挡法术及法术效果，不挡战斗伤害。与不屈共存时护盾先结算", "🟢 歧义已消除"),
    ("决斗", 0.5, "目标选择权，工具性价值；代价是必须硬碰该单位", "🟢"),
    ("击破", 1.2, "MUF 中唯一能把攻击力兑换成城池伤害的通道，价值远高于常规游戏同名异能（v1.1 由 1.5 下调）", "🔴 定价最不确定"),
    ("横扫", 1.0, "连带打击右边相邻单位（参数 m=1 / α=1.0）", "🟡"),
]
r = 5
KW_ROW = {}
for name, price, reason, risk in kw:
    put(ws, r, 1, name, F_H2)
    put(ws, r, 2, price, F_BODY, fill=FILL_PARAM, align=CENTER, fmt="0.00")
    put(ws, r, 3, f"=B{r}*{P_FEE2ATTR}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.0")
    put(ws, r, 4, reason, align=WRAP)
    put(ws, r, 5, risk, align=CENTER)
    ws.row_dimensions[r].height = 34
    KW_ROW[name] = r
    r += 1

R_RUSH = f"Keywords!$B${KW_ROW['疾步']}"
R_ENDURE = f"Keywords!$B${KW_ROW['不屈']}"
R_SHIELD = f"Keywords!$B${KW_ROW['法术护盾']}"
R_DUEL = f"Keywords!$B${KW_ROW['决斗']}"
R_BREAK = f"Keywords!$B${KW_ROW['击破']}"
R_SWEEP = f"Keywords!$B${KW_ROW['横扫']}"

r += 1
put(ws, r, 1, "⭐ 击破是全表最该盯住的定价：它是 MUF 里攻击力唯一的「出口」。定价 1.2 费/层若偏低，高攻大牌会失控；若偏高，质量流就没有兑现通道。Sensitivity 表可以帮你测：把击破改成 1.0 / 1.5，看 Cards 表里带击破的卡 Δ 怎么动。", F_NOTE)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
ws.row_dimensions[r].height = 46
ws.cell(row=r, column=1).alignment = WRAP

# =====================================================================
# 04 Cards —— 核心配表
# =====================================================================
ws = wb.create_sheet("Cards")
widths = [9, 20, 10, 7, 8, 7, 7, 7, 7, 9, 7, 7, 7, 40, 14, 12, 12, 12, 12, 12, 11, 11, 11, 11, 9, 26]
for i, w in enumerate(widths, start=1):
    ws.column_dimensions[get_column_letter(i)].width = w

put(ws, 1, 1, "卡表 · 核心配表（唯一真相源）", F_TITLE)
put(ws, 2, 1, "前 15 行 = 沙河王座真实卡（来自 MUF-常规卡组·沙河王座-v1.md）。公式已铺到第 61 行，直接往下面填另外 3 个阵营的 45 张，Δ 会自动算出来。", F_NOTE)
ws.merge_cells("A2:AA2")

headers = ["ID", "卡名", "阵营", "费用C", "类型", "攻a", "血h",
           "疾步", "不屈", "法术护盾", "决斗", "击破", "横扫",
           "效果描述", "效果属性估值\n⚠️可调",
           "关键词费", "关键词\n折合属性", "身材加权\n=a·w_a+h·w_h", "估值合计", "预算\n=2C+1",
           "Δ_表算\n(属性)", "Δ_换算费", "Δ_文档\n(md口径)", "口径差异", "判定", "风险"]
head_row(ws, 4, headers, widths)

# 真实数据：15 张沙河王座
# (ID, 名, 阵营, C, 类型, a, h, 疾步, 不屈, 护盾, 决斗, 击破, 横扫, 效果, 效果估值, Δ文档, 风险)
cards = [
    ("SD-01", "尼罗河的劳工", "沙河王座", 1, "单位", 1, 1, 0, 0, 0, 0, 0, 0,
     "亡语：我方统帅获得 +0/+1", 2.0, -0.2, "🟡 R2 成长通道过便宜"),
    ("SD-02", "青铜门闩", "沙河王座", 3, "单位", 1, 4, 0, 1, 0, 0, 0, 0,
     "不屈", 0.0, -0.2, ""),
    ("SD-03", "卡纳克的铭文", "沙河王座", 3, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "我方一个单位获得 +0/+5；若目标是统帅，额外 +0/+1", 6.0, 0.0, ""),
    ("SD-04", "赴冥之舟", "沙河王座", 4, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "我方统帅获得 +0/+6；若本回合内曾有我方单位阵亡，改为 +0/+9", 7.5, -0.5, "🟠 R3 +0/+9 太易触发"),
    ("SD-05", "永恒之墙", "沙河王座", 5, "单位", 2, 7, 0, 0, 0, 0, 0, 0,
     "亡语：我方统帅获得 +0/+3", 3.0, -0.3, ""),
    ("SD-06", "阿鲁纳隘道", "沙河王座", 2, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "本回合，我方最强的单位获得疾步和 +1/+0", 2.8, 0.0,
     "🔴 表算 Δ=−2.2 越线偏弱。两种可能：①疾步定价 1.0 低估（基线已标🔴）②效果估值偏低。Sensitivity 表可验证是哪种"),
    ("SD-07", "年鉴抄写员", "沙河王座", 3, "单位", 2, 4, 0, 0, 0, 0, 0, 0,
     "回合结束时，我方最强的非统帅单位获得 +1/+0", 1.6, 0.1, ""),
    ("SD-08", "尼罗方阵", "沙河王座", 4, "单位", 2, 6, 0, 0, 0, 0, 0, 0,
     "回合开始时，此牌获得 +1/+0", 2.4, 0.1, ""),
    ("SD-09", "尼罗河泛滥", "沙河王座", 4, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "对敌方所有单位造成 2 点伤害（AOE：2×[1+0.3×4]=4.4费）", 8.8, -1.0, "🟠 R4 唯一 AOE"),
    ("SD-10", "米坦尼的战利品", "沙河王座", 6, "单位", 4, 7, 0, 0, 0, 0, 1, 0,
     "击破1；此牌攻击时，我方最强的非统帅单位获得 +1/+0 直到回合结束", 2.4, 0.6, ""),
    ("SD-11", "王室书吏", "沙河王座", 1, "单位", 1, 1, 0, 0, 0, 0, 0, 0,
     "亡语：抽 1 张牌", 2.0, 0.3, ""),
    ("SD-12", "使节", "沙河王座", 2, "单位", 2, 2, 0, 0, 0, 0, 0, 0,
     "此牌在场时，我方统帅获得 +0/+1（光环，非永久）", 1.0, 0.2, ""),
    ("SD-13", "尼罗河的赠礼", "沙河王座", 2, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "将我方弃牌区中 1 张统帅牌移回手牌", 4.0, -0.5, "🟠 R1 价值随统帅等级放大"),
    ("SD-14", "双语诏书", "沙河王座", 5, "法术", None, None, 0, 0, 0, 0, 0, 0,
     "我方各处的统帅获得 +0/+4，并抽 1 张牌（价值随统帅数放大：1统帅估值6/2统帅10/3统帅14）", 6.0, -0.1,
     "🔴 表算 Δ=−5.0 严重越线（按1个统帅算）。但 2统帅→−1.0、3统帅→+3.0。多统帅构筑下合理，单核卡组下是废牌。这是「Δ为负≠设计错」的典型例证"),
    ("SD-15", "最后的毒蛇", "沙河王座", 7, "单位", 5, 8, 0, 0, 0, 0, 0, 0,
     "亡语：对敌方最强的单位造成 4 点伤害", 4.8, 0.2, ""),
]

FIRST, LAST = 5, 61  # 公式铺到 61 行（容纳 60 张 + 表头偏移）
for idx in range(FIRST, LAST + 1):
    i = idx - FIRST
    if i < len(cards):
        d = cards[i]
        put(ws, idx, 1, d[0], align=CENTER)
        put(ws, idx, 2, d[1])
        put(ws, idx, 3, d[2], align=CENTER)
        put(ws, idx, 4, d[3], F_BODY, fill=FILL_INPUT, align=CENTER)
        put(ws, idx, 5, d[4], F_BODY, fill=FILL_INPUT, align=CENTER)
        put(ws, idx, 6, d[5] if d[5] is not None else None, F_BODY, fill=FILL_INPUT, align=CENTER)
        put(ws, idx, 7, d[6] if d[6] is not None else None, F_BODY, fill=FILL_INPUT, align=CENTER)
        for k in range(6):                       # 8..13 六个关键词列
            put(ws, idx, 8 + k, d[7 + k], F_BODY, fill=FILL_INPUT, align=CENTER)
        put(ws, idx, 14, d[13], align=WRAP)      # 效果描述
        put(ws, idx, 15, d[14], F_BODY, fill=FILL_INPUT, align=CENTER, fmt="0.0")   # 效果属性估值
        put(ws, idx, 23, d[15], align=CENTER, fmt="0.0")                            # Δ_文档
        put(ws, idx, 26, d[16], align=WRAP)                                         # 风险
    else:
        for c in range(1, 8):
            put(ws, idx, c, None, fill=FILL_INPUT)
        for k in range(6):
            put(ws, idx, 8 + k, 0, fill=FILL_INPUT, align=CENTER)
        for c in [14, 15, 23, 26]:
            put(ws, idx, c, None, fill=FILL_INPUT if c == 15 else None)

    # ---- 公式列 ----
    # 16 关键词费
    put(ws, idx, 16, f"=H{idx}*{R_RUSH}+I{idx}*{R_ENDURE}+J{idx}*{R_SHIELD}+K{idx}*{R_DUEL}+L{idx}*{R_BREAK}+M{idx}*{R_SWEEP}",
        F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 17 关键词折合属性 = 关键词费 × (1费折合属性)
    put(ws, idx, 17, f"=P{idx}*{P_FEE2ATTR}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 18 身材加权
    put(ws, idx, 18, f"=IF(E{idx}=\"法术\",0,N(F{idx})*{P_WA}+N(G{idx})*{P_WH})", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 19 估值合计 = 身材加权 + 关键词折合 + 效果估值
    put(ws, idx, 19, f"=R{idx}+Q{idx}+O{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 20 预算 = 2C+1
    put(ws, idx, 20, f"=N(D{idx})*{P_SLOPE}+{P_INTER}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.0")
    # 21 Δ_表算 = 估值 − 预算
    put(ws, idx, 21, f"=S{idx}-T{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 22 Δ_换算费
    put(ws, idx, 22, f"=U{idx}/{P_FEE2ATTR}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 24 口径差异 = Δ_表算 − Δ_文档
    put(ws, idx, 24, f"=IF(N(W{idx})=0,\"\",U{idx}-W{idx})", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    # 25 判定
    put(ws, idx, 25, f'=IF(N(U{idx})=0,"",IF(ABS(U{idx})>{P_TOL},"越线","贴线"))', F_BODY, fill=FILL_CALC, align=CENTER)
    ws.row_dimensions[idx].height = 30

ws.freeze_panes = "C5"
ws.auto_filter.ref = f"A4:Z{LAST}"

# 条件格式：Δ_表算(U列) 越线标色
ws.conditional_formatting.add(
    f"U{FIRST}:U{LAST}",
    CellIsRule(operator="greaterThan", formula=[f"{P_TOL}"], fill=PatternFill("solid", fgColor="FFC7CE")))
ws.conditional_formatting.add(
    f"U{FIRST}:U{LAST}",
    CellIsRule(operator="lessThan", formula=[f"-{P_TOL}"], fill=PatternFill("solid", fgColor="FFE699")))
# 口径差异(X列) 过大标红
ws.conditional_formatting.add(
    f"X{FIRST}:X{LAST}",
    CellIsRule(operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor="FF9999")))

# =====================================================================
# 05 Leaders
# =====================================================================
ws = wb.create_sheet("Leaders")
widths = [6, 12, 20, 7, 8, 8, 9, 9, 9, 9, 9, 9, 13, 12, 12, 12, 12, 13, 13, 12, 13, 13, 12, 12, 12, 12]
for i, w in enumerate(widths, start=1):
    ws.column_dimensions[get_column_letter(i)].width = w

put(ws, 1, 1, "统帅表 · 12 位", F_TITLE)
put(ws, 2, 1, "来源：MUF-统帅技能定稿-v2。⚠️ 升级预算存在两套并行口径（U/V 列），Pending 第 10 项待裁决。M 列「附加属性估值」需你逐位校准。", F_NOTE)
ws.merge_cells("A2:W2")

headers = ["#", "阵营", "统帅", "费用C", "Lv1攻", "Lv1血", "Lv2+攻", "Lv2+血", "Lv3+攻", "Lv3+血",
           "Lv3攻", "Lv3血", "Lv1附加属性\n⚠️可调", "Lv1估值", "Lv1预算", "Δ_Lv1",
           "Lv2附加\n⚠️可调", "Lv2实得", "Lv3附加\n⚠️可调", "Lv3实得",
           "口径A每级预算\nk×C×2", "口径B每级预算\n3C+1.5", "Δ_Lv2(A)"]
head_row(ws, 4, headers, widths)

# (阵营, 名, C, Lv1a, Lv1h, Lv2+a, Lv2+h, Lv3+a, Lv3+h, Lv1附加, Lv2附加, Lv3附加)
leaders = [
    ("沙河王座", "拉美西斯二世", 5, 5, 5, 5, 5, 5, 5, 5.4, 4.0, 6.0),
    ("沙河王座", "图特摩斯三世", 4, 4, 4, 2, 2, 2, 2, 4.0, 8.2, 6.0),
    ("沙河王座", "克利奥帕特拉七世", 6, 3, 3, 3, 3, 3, 3, 4.0, 4.0, 6.0),
    ("苍穹神域", "阿喀琉斯", 3, 3, 3, 3, 3, 3, 3, 4.4, 4.0, 5.0),
    ("苍穹神域", "赫拉克勒斯", 8, 8, 6, 6, 6, 6, 6, 6.4, 6.4, 8.0),
    ("苍穹神域", "珀尔修斯", 7, 4, 4, 4, 4, 4, 4, 6.6, 8.1, 9.6),
    ("赤壁", "周瑜", 3, 2, 3, 2, 2, 2, 2, 4.0, 3.0, 4.0),
    ("赤壁", "黄盖", 5, 5, 5, 4, 4, 4, 4, 5.4, 6.0, 8.0),
    ("赤壁", "诸葛亮", 3, 2, 3, 1, 1, 1, 1, 4.0, 2.0, 4.0),
    ("镜庭", "千镜织华", 2, 1, 2, 1, 1, 1, 1, 3.0, 2.0, 4.0),
    ("镜庭", "映心照法", 4, 3, 4, 1, 1, 1, 1, 4.0, 4.0, 4.0),
    ("镜庭", "镜外无名", 4, 4, 4, 2, 2, 2, 2, 4.0, 2.0, 3.0),
]
LF, LL = 5, 16
for idx in range(LF, LL + 1):
    i = idx - LF
    d = leaders[i]
    put(ws, idx, 1, i + 1, align=CENTER)
    put(ws, idx, 2, d[0], align=CENTER)
    put(ws, idx, 3, d[1])
    put(ws, idx, 4, d[2], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 5, d[3], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 6, d[4], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 7, d[5], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 8, d[6], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 9, d[7], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 10, d[8], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, idx, 11, f"=E{idx}+G{idx}+I{idx}", F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, idx, 12, f"=F{idx}+H{idx}+J{idx}", F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, idx, 13, d[9], F_BODY, fill=FILL_INPUT, align=CENTER, fmt="0.0")
    put(ws, idx, 14, f"=E{idx}*{P_WA}+F{idx}*{P_WH}+M{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 15, f"=D{idx}*{P_SLOPE}+{P_INTER}-{P_LV1GAP}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 16, f"=N{idx}-O{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 17, d[10], F_BODY, fill=FILL_INPUT, align=CENTER, fmt="0.0")
    put(ws, idx, 18, f"=G{idx}*{P_WA}+H{idx}*{P_WH}+Q{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 19, d[11], F_BODY, fill=FILL_INPUT, align=CENTER, fmt="0.0")
    put(ws, idx, 20, f"=I{idx}*{P_WA}+J{idx}*{P_WH}+S{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 21, f"={P_K}*D{idx}*{P_FEE2ATTR}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 22, f"=3*D{idx}+1.5", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 23, f"=R{idx}-U{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 24, f"=T{idx}-U{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 25, f"=R{idx}-V{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 26, f"=T{idx}-V{idx}", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    ws.row_dimensions[idx].height = 26

# 补 headers 后 4 列
for col, h in [(24, "Δ_Lv3(A)"), (25, "Δ_Lv2(B)"), (26, "Δ_Lv3(B)")]:
    c = ws.cell(row=4, column=col, value=h)
    c.font = F_H1
    c.fill = FILL_HEAD
    c.alignment = CENTER
    c.border = BORDER
ws.column_dimensions["X"].width = 12
ws.column_dimensions["Y"].width = 12
ws.column_dimensions["Z"].width = 12

ws.conditional_formatting.add(f"P{LF}:P{LL}",
    CellIsRule(operator="greaterThan", formula=["2"], fill=PatternFill("solid", fgColor="FFC7CE")))
ws.conditional_formatting.add(f"P{LF}:P{LL}",
    CellIsRule(operator="lessThan", formula=["-2"], fill=PatternFill("solid", fgColor="FFE699")))

ws.freeze_panes = "D5"

r = LL + 2
put(ws, r, 1, "⭐ 怎么用这张表支撑裁决", F_H2)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=8)
r += 1
for t in [
    "P 列 Δ_Lv1：负值 = 起手亏。按 LoR 冠军的规律，Lv1 应当普遍「低于曲线」（亏 1–7 点属性），靠升级潜力补 —— 所以 Δ_Lv1 为负是**正确**的，不是问题。真正要盯的是**亏太多**（< −4）。",
    "U/V 两列是两套预算口径，W–Z 四列是对应的四个 Δ。**两套口径给出的结论不一致时，就是 Pending 第 10 项必须裁决的理由** —— 不是选一个好看的，是选一个能在 12 位统帅上自洽的。",
    "改 M/Q/S 三列（附加属性估值）→ N/R/T 立刻重算。这三列目前是初值，标浅橙，**必须你逐位校准**。校准依据：把统帅的关键词按 Keywords 表折成属性，能力则按「等效法术费用 ×2」估。",
]:
    put(ws, r, 1, t, F_BODY, align=WRAP)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=10)
    ws.row_dimensions[r].height = 42
    r += 1

# =====================================================================
# 06 Curve
# =====================================================================
ws = wb.create_sheet("Curve")
for col, w in zip("ABCDEFG", [10, 10, 12, 12, 12, 14, 40]):
    ws.column_dimensions[col].width = w
put(ws, 1, 1, "费用曲线统计 · 建模层（只读）", F_TITLE)
put(ws, 2, 1, "全部由 Cards 表公式统计。你往 Cards 里填新卡，这里自动更新。", F_NOTE)
ws.merge_cells("A2:G2")

head_row(ws, 4, ["费用C", "张数", "占总张数", "类型=单位", "类型=法术", "该费总属性预算", "说明"], [10, 10, 12, 12, 12, 14, 40])
r = 5
curve_notes = {
    1: "低费：保证前 3 回合有牌打",
    2: "低费：保证前 3 回合有牌打",
    3: "",
    4: "⭐ 高费拐点：MTG 经验 5 费以上需关键词，MUF 因 w_a<1 提前到 4–5",
    5: "⭐ 攻击力开始封顶（软上限 7）",
    6: "",
    7: "沿用 HS 高费 −1 惩罚",
    8: "",
}
for C in range(1, 9):
    put(ws, r, 1, C, align=CENTER)
    put(ws, r, 2, f'=COUNTIF(Cards!$D${FIRST}:$D${LAST},A{r})', F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, r, 3, f'=IF(COUNTA(Cards!$A${FIRST}:$A${LAST})=0,0,B{r}/COUNTA(Cards!$A${FIRST}:$A${LAST}))',
        F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.0%")
    put(ws, r, 4, f'=COUNTIFS(Cards!$D${FIRST}:$D${LAST},A{r},Cards!$E${FIRST}:$E${LAST},"单位")',
        F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, r, 5, f'=COUNTIFS(Cards!$D${FIRST}:$D${LAST},A{r},Cards!$E${FIRST}:$E${LAST},"法术")',
        F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, r, 6, f"=B{r}*(A{r}*{P_SLOPE}+{P_INTER})", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.0")
    put(ws, r, 7, curve_notes.get(C, ""), align=WRAP)
    r += 1

put(ws, r, 1, "合计", F_H2, fill=FILL_SEC)
put(ws, r, 2, f"=SUM(B5:B{r-1})", F_H2, fill=FILL_CALC, align=CENTER)
put(ws, r, 3, f"=SUM(C5:C{r-1})", F_H2, fill=FILL_CALC, align=CENTER, fmt="0.0%")
put(ws, r, 4, f"=SUM(D5:D{r-1})", F_H2, fill=FILL_CALC, align=CENTER)
put(ws, r, 5, f"=SUM(E5:E{r-1})", F_H2, fill=FILL_CALC, align=CENTER)
put(ws, r, 6, f"=SUM(F5:F{r-1})", F_H2, fill=FILL_CALC, align=CENTER, fmt="0.0")
SUM_ROW = r

r += 2
section(ws, r, "硬约束达标判定", 7)
r += 1
head_row(ws, r, ["指标", "当前值", "目标", "判定", "", "", "依据"], [10, 10, 12, 12, 12, 14, 40])
checks = [
    ("平均费用", f'=IFERROR(SUMPRODUCT(Cards!$D${FIRST}:$D${LAST}*(Cards!$A${FIRST}:$A${LAST}<>""))/COUNTA(Cards!$A${FIRST}:$A${LAST}),0)',
     "3.53", f'=IF(ABS(B{r+1}-3.53)<=0.3,"✅ 达标","⚠️ 偏离")', "0.00", "沙河王座 v1 目标平均费用 3.53（实得 3.47）"),
    ("1–2 费张数", f'=COUNTIFS(Cards!$D${FIRST}:$D${LAST},"<=2",Cards!$A${FIRST}:$A${LAST},"<>")',
     "≥3", f'=IF(B{r+2}>=3,"✅ 达标","🔴 未达标：前3回合会空过")', "0", "基线 §1.2 标为必验项：1–2 费至少 3 张，否则前 3 回合空过"),
    ("总卡数", f'=COUNTA(Cards!$A${FIRST}:$A${LAST})',
     "60（v1 完整）", f'=IF(B{r+3}>=60,"✅ 完整",B{r+3}&"/60 张")', "0", "当前只有沙河王座 15 张"),
    ("AOE 张数", f'=COUNTIF(Cards!$N${FIRST}:$N${LAST},"*AOE*")',
     "每阵营≥1", f'=IF(B{r+4}>=1,"✅","🔴 无清场，铺场流无解")', "0", "基线 §5.4：每阵营至少 1 张全场 1 点（2 费）"),
]
rr = r + 1
for name, formula, target, judge, fmt, basis in checks:
    put(ws, rr, 1, name, F_H2)
    put(ws, rr, 2, formula, F_BODY, fill=FILL_CALC, align=CENTER, fmt=fmt)
    put(ws, rr, 3, target, align=CENTER)
    put(ws, rr, 4, judge, F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, rr, 7, basis, align=WRAP)
    ws.row_dimensions[rr].height = 28
    rr += 1

ch = BarChart()
ch.title = "费用曲线分布"
ch.y_axis.title = "张数"
ch.x_axis.title = "费用"
data = Reference(ws, min_col=2, min_row=4, max_row=12)
cats = Reference(ws, min_col=1, min_row=5, max_row=12)
ch.add_data(data, titles_from_data=True)
ch.set_categories(cats)
ch.height, ch.width = 8, 16
ws.add_chart(ch, "I4")

# =====================================================================
# 07 Matchup
# =====================================================================
ws = wb.create_sheet("Matchup")
ws.column_dimensions["A"].width = 10
ws.column_dimensions["B"].width = 10
ws.column_dimensions["C"].width = 10
for col in "DEFGHIJK":
    ws.column_dimensions[col].width = 13

put(ws, 1, 1, "对抗矩阵 · 建模层（只读）", F_TITLE)
put(ws, 2, 1, "白板互撞模型：谁先手、几个回合杀死对方。用 MUF v2 默认身材。⚠️ 只算纯白板，不含关键词与效果 —— 它的用途是检验**身材曲线本身**是否合理。", F_NOTE)
ws.merge_cells("A2:K2")
ws.row_dimensions[2].height = 32
ws.cell(row=2, column=1).alignment = WRAP

# 第 3 行：防守方费用；第 4 行：防守攻；第 5 行：防守血
put(ws, 3, 1, "进攻 ↓ / 防守 →", F_H2, fill=FILL_SEC, align=CENTER)
put(ws, 4, 1, "防守方攻击", F_H2, fill=FILL_SEC, align=CENTER)
put(ws, 5, 1, "防守方血量", F_H2, fill=FILL_SEC, align=CENTER)
vanilla_map = {C: (ea, eh, ma, mh) for C, ea, eh, ma, mh in vanilla}
for j, C in enumerate(range(1, 9)):
    col = 4 + j
    put(ws, 3, col, f"C={C}", F_H2, fill=FILL_SEC, align=CENTER)
    put(ws, 4, col, vanilla_map[C][2], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, 5, col, vanilla_map[C][3], F_BODY, fill=FILL_INPUT, align=CENTER)

# 进攻方 6..13
put(ws, 6, 1, "进攻方\n费用C", F_H1, fill=FILL_HEAD, align=CENTER)
put(ws, 6, 2, "攻", F_H1, fill=FILL_HEAD, align=CENTER)
put(ws, 6, 3, "血", F_H1, fill=FILL_HEAD, align=CENTER)
for j in range(8):
    put(ws, 6, 4 + j, f"vs C={j+1}", F_H1, fill=FILL_HEAD, align=CENTER)
ws.row_dimensions[6].height = 30

for i, C in enumerate(range(1, 9)):
    row = 7 + i
    put(ws, row, 1, C, align=CENTER)
    put(ws, row, 2, vanilla_map[C][2], F_BODY, fill=FILL_INPUT, align=CENTER)
    put(ws, row, 3, vanilla_map[C][3], F_BODY, fill=FILL_INPUT, align=CENTER)
    for j in range(8):
        col = 4 + j
        cl = get_column_letter(col)
        # 我方杀死对方回合数 vs 对方杀死我方回合数
        f = (f'=IF(ROUNDUP({cl}$5/$B{row},0)<ROUNDUP($C{row}/{cl}$4,0),"白吃",'
             f'IF(ROUNDUP({cl}$5/$B{row},0)=ROUNDUP($C{row}/{cl}$4,0),"同归","阵亡"))')
        put(ws, row, col, f, F_BODY, fill=FILL_CALC, align=CENTER)

ws.conditional_formatting.add("D7:K14",
    FormulaRule(formula=['D7="白吃"'], fill=PatternFill("solid", fgColor="C6EFCE")))
ws.conditional_formatting.add("D7:K14",
    FormulaRule(formula=['D7="同归"'], fill=PatternFill("solid", fgColor="FFEB9C")))
ws.conditional_formatting.add("D7:K14",
    FormulaRule(formula=['D7="阵亡"'], fill=PatternFill("solid", fgColor="FFC7CE")))

r = 16
put(ws, r, 1, "净收益矩阵（加权属性：杀死对方获得的 − 自己损失的。正数=划算的交换。防守方攻/血沿用上方第 4–5 行）", F_TITLE)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=11)
r += 1
put(ws, r, 1, "进攻 ↓ / 防守 →", F_H2, fill=FILL_SEC, align=CENTER)
for j, C in enumerate(range(1, 9)):
    put(ws, r, 4 + j, f"C={C}", F_H2, fill=FILL_SEC, align=CENTER)
vh_row = r
r += 1
for i, C in enumerate(range(1, 9)):
    row = r + i
    put(ws, row, 1, C, align=CENTER)
    put(ws, row, 2, vanilla_map[C][2], fill=FILL_INPUT, align=CENTER)
    put(ws, row, 3, vanilla_map[C][3], fill=FILL_INPUT, align=CENTER)
    for j in range(8):
        col = 4 + j
        cl = get_column_letter(col)
        f = (f'=ROUND({cl}$5*{P_WH}+{cl}$4*{P_WA}-'
             f'IF(ROUNDUP({cl}$5/$B{row},0)<ROUNDUP($C{row}/{cl}$4,0),0,'
             f'$B{row}*{P_WA}+$C{row}*{P_WH}),2)')
        put(ws, row, col, f, F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")

ws.conditional_formatting.add(f"D{r}:K{r+7}",
    CellIsRule(operator="greaterThan", formula=["1"], fill=PatternFill("solid", fgColor="C6EFCE")))
ws.conditional_formatting.add(f"D{r}:K{r+7}",
    CellIsRule(operator="lessThan", formula=["-1"], fill=PatternFill("solid", fgColor="FFC7CE")))

r = r + 9
put(ws, r, 1, "⭐ 怎么看这两张表", F_H2)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=11)
r += 1
for t in [
    "第一张（胜负）：对角线附近应该大量出现「同归」——同费白板互撞打成平手，这是曲线健康的标志。如果某一行几乎全是「白吃」，说明该费用段身材超模。",
    "第二张（净收益）：同费对撞（对角线）应当接近 0。若对角线系统性为正，说明高费方占优（正常）；若为负，说明低费方过强。",
    "⚠️ 这个模型不含关键词与效果，所以它检验的是**身材曲线本身**。要检验完整强度，得把结果喂回 muf_sim.py 跑蒙特卡洛 —— Excel 负责单卡体检，模拟器负责整体胜率。",
]:
    put(ws, r, 1, t, F_BODY, align=WRAP)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=11)
    ws.row_dimensions[r].height = 40
    r += 1

# =====================================================================
# 08 Sensitivity
# =====================================================================
ws = wb.create_sheet("Sensitivity")
ws.column_dimensions["A"].width = 9
ws.column_dimensions["B"].width = 20
ws.column_dimensions["C"].width = 7
for col in "DEFGHIJKLMN":
    ws.column_dimensions[col].width = 10
ws.column_dimensions["O"].width = 12
ws.column_dimensions["P"].width = 12
ws.column_dimensions["Q"].width = 30

put(ws, 1, 1, "w_a 敏感性扫描 · 建模层（只读）", F_TITLE)
put(ws, 2, 1, "行 = 卡，列 = w_a 候选值（0.70 → 0.90）。单元格 = 该 w_a 下这张卡的 Δ_表算。这是回答「几项裁决怎么定」的核心工具。", F_NOTE)
ws.merge_cells("A2:Q2")

head_row(ws, 4, ["ID", "卡名", "费用C"] + [f"w_a={v:.2f}" for v in vals] + ["越线次数", "最大|Δ|", "结论"],
          [9, 20, 7] + [10] * 11 + [12, 12, 30])
SF = 5
for idx in range(SF, SF + len(cards)):
    i = idx - SF
    crow = FIRST + i  # Cards 表对应行
    put(ws, idx, 1, f"=Cards!A{crow}", F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, idx, 2, f"=Cards!B{crow}", F_BODY, fill=FILL_CALC)
    put(ws, idx, 3, f"=Cards!D{crow}", F_BODY, fill=FILL_CALC, align=CENTER)
    for k in range(11):
        col = 4 + k
        cl = get_column_letter(col)
        # Δ = (a*w_a_col + h*w_h + 关键词折合 + 效果估值) - (2C+1)
        f = (f'=N(Cards!F{crow})*{cl}$4+N(Cards!G{crow})*{P_WH}'
             f'+Cards!Q{crow}+Cards!O{crow}-(N(Cards!D{crow})*{P_SLOPE}+{P_INTER})')
        put(ws, idx, col, f, F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 15, f"=SUMPRODUCT(--(ABS(D{idx}:N{idx})>{P_TOL}))", F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, idx, 16, f"=MAX(ABS(D{idx}:N{idx}))", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, idx, 17, f'=IF(O{idx}=0,"✅ 全区间贴线",IF(O{idx}>=9,"🔴 几乎全程越线，需重定费用或效果","🟡 部分区间越线"))',
        F_BODY, fill=FILL_CALC, align=WRAP)

# w_a 表头行（第 4 行 D..N）放候选值
for k, v in enumerate(vals):
    c = ws.cell(row=4, column=4 + k)
    c.value = v
    c.font = F_H1
    c.fill = FILL_HEAD
    c.alignment = CENTER
    c.number_format = "0.00"
    c.border = BORDER

SL = SF + len(cards) - 1
r = SL + 2
put(ws, r, 1, "⭐ 汇总：每个 w_a 档位下，全表越线的卡数（越少越好）", F_H2)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=17)
r += 1
put(ws, r, 1, "w_a", F_H2, fill=FILL_SEC, align=CENTER)
put(ws, r, 2, "越线卡数", F_H2, fill=FILL_SEC, align=CENTER)
put(ws, r, 3, "平均|Δ|", F_H2, fill=FILL_SEC, align=CENTER)
put(ws, r, 4, "判定", F_H2, fill=FILL_SEC, align=CENTER)
SUMR = r + 1
for k in range(11):
    cl = get_column_letter(4 + k)
    put(ws, SUMR + k, 1, f"={cl}$4", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, SUMR + k, 2, f"=SUMPRODUCT(--(ABS({cl}${SF}:{cl}${SL})>{P_TOL}))", F_BODY, fill=FILL_CALC, align=CENTER)
    put(ws, SUMR + k, 3, f"=ROUND(AVERAGE(ABS({cl}${SF}:{cl}${SL})),2)", F_BODY, fill=FILL_CALC, align=CENTER, fmt="0.00")
    put(ws, SUMR + k, 4, f'=IF(B{SUMR+k}=MIN($B${SUMR}:$B${SUMR+10}),"⭐ 最优档（越线最少）","")',
        F_BODY, fill=FILL_CALC, align=WRAP)

ws.conditional_formatting.add(f"D{SF}:N{SL}",
    CellIsRule(operator="greaterThan", formula=[f"{P_TOL}"], fill=PatternFill("solid", fgColor="FFC7CE")))
ws.conditional_formatting.add(f"D{SF}:N{SL}",
    CellIsRule(operator="lessThan", formula=[f"-{P_TOL}"], fill=PatternFill("solid", fgColor="FFE699")))

r = SUMR + 12
put(ws, r, 1, "⚠️ 读法：越线≠错误。Δ 为负表示这张卡偏弱，为正表示偏强。你要找的是「越线卡数最少且平均|Δ|最小」的那个 w_a，把它写回 Params!$B$6。", F_NOTE)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=17)

# =====================================================================
# 09 Pending
# =====================================================================
ws = wb.create_sheet("Pending")
for col, w in zip("ABCDEF", [5, 26, 46, 46, 16, 12]):
    ws.column_dimensions[col].width = w
put(ws, 1, 1, "待裁决清单 · 9 项 + 统帅预算口径 + 反制位评估框架", F_TITLE)
put(ws, 2, 1, "来源：《统帅技能定稿-v2》附录 B 的 9 项。我按你说的补了「配表能给什么数据支撑」一栏 —— 有些能用数据裁决，有些不能，不能的我会直说。", F_NOTE)
ws.merge_cells("A2:F2")

head_row(ws, 4, ["#", "位置", "问题", "配表 / 建模能给什么支撑", "能不能用数据裁决", "你的裁决"],
          [5, 26, 46, 46, 16, 12])
pend = [
    ("拉美西斯 Lv2", "原文写「若没有**法力**护盾」，定稿中已统一为「**法术**护盾」——确认这是你要的？",
     "无。这是纯用词问题，任何数值都给不出答案。", "❌ 不能", ""),
    ("图特摩斯 战车", "「一起进攻」= 同一波次？相邻？都在战场？",
     "间接能：Matchup 表可算出「战车 4/4 加入后，图特摩斯一次进攻的城池伤害期望」，帮你判断哪种解释会让伤害失控。", "🟡 间接", ""),
    ("克利奥帕特拉 Lv2", "「在手牌中生成一张」——确认是手牌（非战场）？",
     "能。手牌 vs 战场强度差一倍：战场版立刻多一个 3/3（约 5.4 属性），手牌版要再花 6 费才能打出。Leaders 表 M 列改一下就能看出 Δ 跳到哪。", "✅ 能", ""),
    ("阿喀琉斯 Lv1", "「拥有进攻权」= 我方回合？还是本回合发起了进攻？",
     "能。前者几乎每回合都触发（+3/+0 ≈ 2.4 属性/回合，累积极高），后者只在进攻回合触发。Leaders 表把 M 列从 4.4 改到 2.0 可对比。", "✅ 能", ""),
    ("阿喀琉斯 Lv3", "「击杀所有（我方与敌方）攻 ≤3 的单位」——含我方是有意的两刃吗？",
     "部分能。Matchup 表可统计「攻 ≤3 的白板有哪些」→ C=1,2,3 的 MUF 默认身材攻分别为 1/2/2，都在 ≤3。即此效果会清掉自己所有低费单位，是重大代价。", "🟡 部分", ""),
    ("周瑜 Lv1", "每回合给 1 张连锁，手牌会不会爆？",
     "不能。这是体验问题，需要真人测试（S4 环节，AI 替代度 0%）。配表只能告诉你连锁是 1 费，一回合最多打几张。", "❌ 不能", ""),
    ("诸葛亮 陨星", "法术护盾层数能否无限叠加？",
     "能。Keywords 表护盾 0.5 费/层。若无限叠加，诸葛亮可以用 N 费买 2N 层护盾（因为护盾只挡一个法术效果，层数=抵挡次数）。建议设上限 ≤2，改 Keywords!$B$6 旁边加一列上限即可模拟。", "✅ 能", ""),
    ("千镜织华 Lv2", "① 措辞要不要统一成「在军营中」②「施放 2 次」= 同一目标叠 2 次，还是 2 个目标？",
     "部分能。同一目标叠 2 次 vs 2 个目标，在「最强单位」口径下价值差约 2 倍（+2/+2 集中 vs 分散）。可用 Leaders 表 Q 列改值对比。", "🟡 部分", ""),
    ("黄盖火攻 + 映心照法", "火攻已确认属法术，那么它「摧毁 1 点坚固值」这部分，是否也吃映心照法的「法术伤害 +1」变成 2 点？",
     "能，而且这条最该用配表算。城池直伤定价 2.5 费/点（Params!$B$14）。若吃到 +1，等于每回合白送 2.5 费价值。按 S3 平衡收敛的口径，这会直接把该 combo 推到破坏性区间。", "✅ 能", ""),
    ("⭐ 统帅升级预算口径", "两套并行：基线 §6.3 的「k×C 递增（k=1.3）」vs combo 评估用的「每级 3C+1.5」。7 费珀尔修斯在两个口径下分别是 18.2 与 22.5，差 4.3。",
     "✅ 这就是为它建的。Leaders 表 U/V 两列并排，W–Z 四列是对应 Δ。**判据：选一个能让 12 位统帅的 Δ 分布自洽（不是某一两个特别离群）的口径。**", "✅ 能", ""),
]
r = 5
for i, (pos, q, sup, can, ans) in enumerate(pend, start=1):
    put(ws, r, 1, i, align=CENTER)
    put(ws, r, 2, pos, F_H2, align=WRAP)
    put(ws, r, 3, q, align=WRAP)
    put(ws, r, 4, sup, align=WRAP, fill=FILL_CALC)
    put(ws, r, 5, can, align=CENTER)
    put(ws, r, 6, None, fill=FILL_TODO)
    ws.row_dimensions[r].height = 52
    r += 1

r += 1
section(ws, r, "反制位设计 · 评估框架（设计由你做，我只给校验方法）", 6)
r += 1
put(ws, r, 1, "你说反制位自己设计 —— 对，这是纯设计判断。但设计完必须过三道校验，配表能帮你做前两道：", F_BODY, align=WRAP)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
ws.row_dimensions[r].height = 30
r += 1
head_row(ws, r, ["#", "校验项", "要做什么", "配表怎么验", "不通过会怎样", ""], [5, 26, 46, 46, 16, 12])
checks_ct = [
    ("定价校验", "反制牌按 Keywords / 基线锚点定价，算出它的 Δ_表算",
     "填进 Cards 表（公式已铺好），看 Δ 是否在 ±2 内。反制牌通常应当**略偏弱**（Δ 为负），因为它的价值在「对手有 combo 时才兑现」。",
     "定价过高 → 没人带；过低 → 变成万能牌，压缩其他卡空间"),
    ("覆盖率校验", "每个 combo 型统帅，是否至少有一张反制牌能应对？",
     "在 Pending 或 Cards 表加一列「克制对象」，用 COUNTIFS 统计每个统帅被几张反制牌覆盖。目标：每个 combo 型 ≥1 张。",
     "有 combo 无解 → 该统帅成为唯一解，构筑多样性崩塌"),
    ("体验校验", "反制牌打出后，对手是否有可感知的反馈？",
     "❌ 配表验不了。必须真人测试（S4）。", "反制了但对手没感觉 → 等于没做"),
]
r += 1
for i, (name, do, how, bad) in enumerate(checks_ct, start=1):
    put(ws, r, 1, i, align=CENTER)
    put(ws, r, 2, name, F_H2, align=WRAP)
    put(ws, r, 3, do, align=WRAP)
    put(ws, r, 4, how, align=WRAP, fill=FILL_CALC)
    put(ws, r, 5, bad, align=WRAP)
    ws.row_dimensions[r].height = 52
    r += 1

r += 1
put(ws, r, 1, "已知缺口（来自《combo与反制设计评估-v1》§4）：五个 combo 型统帅目前**没有任何克制手段**。这是 v1 卡池必须在 21 张法术里留出 2–3 个反制位的直接理由。", F_RED, fill=FILL_TODO, align=WRAP)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=6)
ws.row_dimensions[r].height = 40

# =====================================================================
# 10 Formulas
# =====================================================================
ws = wb.create_sheet("Formulas")
for col, w in zip("ABCDE", [20, 46, 34, 34, 26]):
    ws.column_dimensions[col].width = w
put(ws, 1, 1, "Excel 公式速查 · 全部是这张表里真在用的", F_TITLE)
put(ws, 2, 1, "每一条都有「本表用在哪」，你可以直接点过去对照着看。建议照着 C 列的例子自己在空白格敲一遍。", F_NOTE)
ws.merge_cells("A2:E2")

head_row(ws, 4, ["公式", "语法 / 要点", "本表用在哪", "数值策划为什么需要它", "常见坑"], [20, 46, 34, 34, 26])
fml = [
    ("绝对引用 $", "$B$6 锁死行列；$B6 只锁列；B$6 只锁行",
     "Cards 表所有公式都引用 Params!$B$6（w_a）",
     "⭐ 最重要的一条。参数只写一次，全表引用。改一个数字，几十张卡的 Δ 全部重算 —— 这就是「建模」和「填数」的区别",
     "往下拖公式时忘了加 $ → 引用跑偏，结果全错但不报错"),
    ("N()", "N(单元格)：文本→0，数字→原值，避免空单元格算成 0 或报错",
     "Cards!S 列：=IF(E5=\"法术\",0,N(F5)*w_a+N(G5)*w_h)",
     "法术卡没有攻血，格子是空的。不包 N() 会出现 #VALUE! 或把空白当 0",
     "N() 只对数字有效，对 TRUE/FALSE 返回 1/0，别混用"),
    ("IFERROR()", "IFERROR(公式, 出错时返回什么)",
     "Curve 表平均费用：=IFERROR(总费/张数,0)",
     "卡表还没填满时，除以 0 会满屏 #DIV/0!。包一层让它显示 0",
     "❌ 别用 IFERROR 掩盖真错误 —— 它会把公式逻辑错误也吞掉，先用它挡空表，稳定后拆掉"),
    ("COUNTIF / COUNTIFS", "COUNTIF(区域,条件) / COUNTIFS(区域1,条件1,区域2,条件2)",
     "Curve 表 B 列：=COUNTIF(Cards!$D$5:$D$61,A5)",
     "统计每个费用有几张牌、每个阵营有几张、单位/法术各多少 —— 费用曲线就是这么数出来的",
     "COUNTIFS 的条件要写成字符串：\">=2\"、\"单位\"，直接写 >=2 会报错"),
    ("COUNTA()", "COUNTA(区域)：数非空单元格（区别于 COUNT 只数数字）",
     "Curve 表总卡数：=COUNTA(Cards!$A$5:$A$61)",
     "数「填了几张卡」。ID 是文本，用 COUNT 会得到 0",
     "空白但带格式的单元格也算非空，容易多数"),
    ("SUMPRODUCT()", "SUMPRODUCT(--(条件))：把 TRUE/FALSE 转成 1/0 再求和",
     "Sensitivity 表：=SUMPRODUCT(--(ABS(D5:N5)>2))",
     "⭐ 最强的一条。不用辅助列就能做多条件计数/求和，还能处理数组。条件计数全靠它",
     "必须加 --（双负号）转成数字，否则 TRUE/FALSE 不参与运算"),
    ("ROUNDUP()", "ROUNDUP(数,位数)：向上取整",
     "Matchup 表：=ROUNDUP(防守血/我方攻,0) = 几个回合杀死",
     "算「打几下能杀死」—— 3 攻打 7 血需要 3 回合不是 2.33 回合",
     "和 ROUND（四舍五入）别混。回合数只能向上取整"),
    ("ROUND()", "ROUND(数,位数)：四舍五入",
     "Matchup 净收益：=ROUND(...,2)",
     "让 Δ 显示成 0.35 而不是 0.34827391，表格才可读",
     "只是显示/存储精度，**不影响计算链**。要真截断用 TRUNC"),
    ("MAX/ABS", "ABS(数) 取绝对值；MAX(区域) 取最大",
     "Sensitivity 表：=MAX(ABS(D5:N5)) 取全区间最大偏差",
     "判断「这张卡最坏能偏差多少」，比看单个 Δ 更有用",
     "MAX(ABS(range)) 是数组写法，老版本 Excel 要按 Ctrl+Shift+Enter；新版直接回车即可"),
    ("MIN 找最优档", "=IF(B20=MIN($B$20:$B$30),\"⭐ 最优档\",\"\")",
     "Sensitivity 汇总区判定列",
     "自动标出「越线卡数最少」的那个 w_a，不用人肉比 11 个数",
     "MIN 的区域要绝对引用，否则拖公式时比较范围会变"),
    ("IF 嵌套", "=IF(条件1,值1,IF(条件2,值2,值3))",
     "Matchup 表：白吃 / 同归 / 阵亡 三分支",
     "把连续的数值判断转成可读的结论文字",
     "嵌套超过 3 层就用 IFS（2019+）或改用查找表，否则自己都看不懂"),
    ("条件格式", "开始 → 条件格式 → 新建规则 → 使用公式",
     "Cards 表 Δ 列：>2 标红、< −2 标黄",
     "⭐ 肉眼扫一张 60 行的表找越线卡是不现实的。让越线自己跳出来",
     "公式规则里的引用要写**区域左上角**相对引用（如 D7），不是 $D$7"),
    ("冻结窗格", "视图 → 冻结窗格（选 C5 会冻结前 4 行 + AB 列）",
     "Cards 表冻结在 C5，滚到第 60 行还能看到 ID 和卡名",
     "60 张卡的表，不冻结等于没法用",
     "要冻结的左上角是「不冻结区域的第一个格子」，容易选错"),
    ("数据验证（下拉）", "数据 → 数据验证 → 序列：单位,法术",
     "Cards 表 E 列「类型」建议加上",
     "防止把「法术」写成「法术卡」「Spell」，COUNTIFS 会统计不到",
     "⚠️ 这条我没替你加 —— 因为会限制你自由输入。你填完 60 张后再加，之前先别加"),
    ("透视表", "插入 → 数据透视表；行=阵营，列=费用，值=计数",
     "Curve 表的上位替代",
     "⭐ 面试必考。用透视表 30 秒做出「阵营 × 费用」交叉表，比手搓 COUNTIFS 快",
     "源数据必须有表头且无合并单元格；新增数据后要右键「刷新」"),
    ("VLOOKUP", "VLOOKUP(找什么,在哪找,第几列,0精确)",
     "本表没用（我全用直接引用），但你以后会需要",
     "从关键词表按名字取单价。第 4 参数必须写 0，写 1 是模糊匹配会取错行",
     "❌ 只能向右查。要向左查用 INDEX+MATCH 或 XLOOKUP"),
    ("INDEX+MATCH", "INDEX(返回区域, MATCH(找什么,查找区域,0))",
     "本表没用，但这是 VLOOKUP 的通用替代",
     "能向左查、能双向查、插入列不会断。比 VLOOKUP 稳",
     "MATCH 的第 3 参数 0 = 精确匹配，别省"),
    ("TEXTJOIN", "TEXTJOIN(分隔符,是否忽略空,区域)",
     "可用于把关键词列合成一句话显示",
     "批量把 60 张卡的效果拼成一段文本，导出给程序或写进文档",
     "2019+ 才有。WPS 较新版本支持，老版本没有"),
    ("命名区域", "公式 → 定义名称；把 Params!$B$6 命名为 w_a",
     "本表用直接引用（Params!$B$6），但推荐你改成命名区域",
     "⭐ 改成命名区域后，公式变成 =F5*w_a+G5*w_h —— 一眼看懂，面试时展示效果完全不同",
     "命名不能含空格，不能以数字开头。改完记得全表替换"),
]
r = 5
for name, syntax, usage, why, pit in fml:
    put(ws, r, 1, name, F_H2, align=WRAP)
    put(ws, r, 2, syntax, align=WRAP)
    put(ws, r, 3, usage, align=WRAP)
    put(ws, r, 4, why, align=WRAP)
    put(ws, r, 5, pit, align=WRAP)
    ws.row_dimensions[r].height = 46
    r += 1

r += 1
put(ws, r, 1, "⭐ 三条比公式更重要的习惯", F_TITLE)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
r += 1
habits = [
    "1. **参数单独一张表，绝不硬编码进公式。** 你看到 Params 表存在的意义就是这个。写 =F5*0.8 的人，改一次口径要改 60 个格子；写 =F5*Params!$B$6 的人只改 1 个。这是数值策划和 Excel 用户的分水岭。",
    "2. **手工输入列和公式列用颜色分开。** 本表浅橙=可改，浅绿=公式。三个月后你回来看这张表，不看颜色绝对分不清哪个能改。",
    "3. **口径冲突不要偷偷选一个，要并排列出来。** Leaders 表两套升级预算、Cards 表两列 Δ，都是这么处理的。你面试时讲「我发现两套口径不一致，于是建了对照列让数据说话」，比讲「我选了 k=1.3」有力得多。",
]
for h in habits:
    put(ws, r, 1, h, F_BODY, align=WRAP)
    ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
    ws.row_dimensions[r].height = 46
    r += 1

r += 1
put(ws, r, 1, "⚠️ 一个还没统一的口径（法术估值）", F_H2, fill=FILL_TODO)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
r += 1
put(ws, r, 1, "Cards 表 O 列「效果属性估值」目前有两种混用的算法：给身材的 buff 按「属性点 × w」算（如 +0/+5 → 5 属性），给伤害的按「锚点费用 × 2」算（如 4 点伤害 → 8 属性）。这两者在 w_a ≠ 1 时不等价。你在校准 O 列时，建议先统一成一种，并在 Params 表加一个开关参数。这件事不解决，法术卡的 Δ 横向不可比。", F_BODY, align=WRAP)
ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=5)
ws.row_dimensions[r].height = 60

# ---------- 保存 ----------
out_dir = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
path = os.path.join(out_dir, "MUF-配表-v1.xlsx")
wb.save(path)
print("SAVED:", path)
