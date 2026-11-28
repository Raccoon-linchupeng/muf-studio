# -*- coding: utf-8 -*-
"""生成 MUF-完整卡牌清单.xlsx
= 四阵营统帅(36) + 常规卡(98) + 城邦军备值选项(12) + 费用曲线 + 口径参考
数据来源：同目录 d_cmd.py（统帅 36 格）/ d_card.py（常规卡 98 张）/ d_arm.py（军备值 12 档）
         —— 这三个 Python 模块才是唯一数据源。
         （四份分阵营 xlsx 与之重复且已过期，2026-10-08 退役 → archive/2026-10退役/）
"""
import os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import CellIsRule

from d_cmd import CMD          # 统帅
from d_card import CARD        # 常规卡
from d_arm import ARM          # 军备值选项

# 输出路径。可用环境变量 MUF_OUT 覆盖（用户开着 xlsx 预览时，直接写原文件会 WinError 5；
# 此时先构建到临时路径，再用 shutil.copyfile 回写原文件）。
OUT = os.environ.get("MUF_OUT") or r"E:\Desktop\M-UNIVERSE'S FIGHT\MUF-完整卡牌清单-v1.xlsx"

FACTIONS = ["沙河王座", "苍穹神域", "赤壁", "镜庭"]

# ---------------- 颜色 ----------------
def xl_color(css_hex: str) -> str:
    v = css_hex.lstrip("#").upper()
    assert len(v) == 6, css_hex
    return "FF" + v

XL_HDR_BG   = xl_color("#2F5597")
XL_HDR_FG   = xl_color("#FFFFFF")
XL_SUBHDR   = xl_color("#D9E2F3")
XL_TOTAL    = xl_color("#4472C4")
XL_BORDER   = xl_color("#BFBFBF")
XL_OVER     = xl_color("#FFC7CE")   # 超模
XL_UNDER    = xl_color("#FFEB9C")   # 明显亏模
XL_OK       = xl_color("#E2EFDA")   # 汇总浅绿

thin = Side(style="thin", color=XL_BORDER)
box  = Border(left=thin, right=thin, top=thin, bottom=thin)
hdr_font  = Font(bold=True, color=XL_HDR_FG, size=10, name="微软雅黑")
sub_font  = Font(bold=True, color="FF1F3864", size=10, name="微软雅黑")
body_font = Font(size=10, name="微软雅黑")
hdr_fill  = PatternFill("solid", fgColor=XL_HDR_BG)
sub_fill  = PatternFill("solid", fgColor=XL_SUBHDR)
tot_fill  = PatternFill("solid", fgColor=XL_TOTAL)
ok_fill   = PatternFill("solid", fgColor=XL_OK)
hdr_align = Alignment(horizontal="center", vertical="center", wrap_text=True)
wraps     = Alignment(vertical="center", wrap_text=True)
center    = Alignment(horizontal="center", vertical="center", wrap_text=True)
NF = "0.##"

def style_header(ws, row, ncols, fill=None, font=None):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=row, column=c)
        cell.font = font or hdr_font
        cell.fill = fill or hdr_fill
        cell.alignment = hdr_align
        cell.border = box

def set_widths(ws, widths):
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w

def paint(ws, r, ncols, nums=()):
    for c in range(1, ncols + 1):
        cell = ws.cell(row=r, column=c)
        cell.border = box
        cell.font = body_font
        cell.alignment = center if c in nums else wraps
    for c in nums:
        ws.cell(row=r, column=c).number_format = NF

wb = Workbook()

# =========================================================
# Sheet: 统帅（36 行）
# =========================================================
ws_cmd = wb.active
ws_cmd.title = "统帅"
CMD_HDR = ["阵营","ID","统帅","费用","等级","身材","攻击增量","血量增量",
           "身材VP","关键词VP","附加VP","总VP","预算","Δ","能力","升级条件（到下一级）"]
for i, h in enumerate(CMD_HDR, 1):
    ws_cmd.cell(row=1, column=i, value=h)
style_header(ws_cmd, 1, len(CMD_HDR))
CMD_NUM = (4,7,8,9,10,11,12,13,14)
for i, row in enumerate(CMD):
    r = 2 + i
    fac, cid, name, cost, lvl, body, da, dh, bvp, kwvp, avp, budget, abil, up = row
    vals = [fac, cid, name, cost, lvl, body, da, dh, bvp, kwvp, avp,
            f"=I{r}+J{r}+K{r}", budget, f'=IF(OR(L{r}="",M{r}=""),"",L{r}-M{r})', abil, up]
    for c, v in enumerate(vals, 1):
        ws_cmd.cell(row=r, column=c, value=v)
    paint(ws_cmd, r, len(CMD_HDR), CMD_NUM)
CMD_END = 1 + len(CMD)
ws_cmd.freeze_panes = "C2"
ws_cmd.auto_filter.ref = f"A1:P{CMD_END}"
set_widths(ws_cmd, [10, 8, 17, 6, 7, 16, 9, 9, 8, 9, 8, 8, 8, 8, 62, 30])
ws_cmd.conditional_formatting.add(
    f"N2:N{CMD_END}", CellIsRule(operator="greaterThanOrEqual", formula=["2"],
                                 fill=PatternFill("solid", fgColor=XL_OVER)))
ws_cmd.conditional_formatting.add(
    f"N2:N{CMD_END}", CellIsRule(operator="lessThanOrEqual", formula=["-2.5"],
                                 fill=PatternFill("solid", fgColor=XL_UNDER)))

# =========================================================
# Sheet: 常规卡（98 行）
# =========================================================
ws_card = wb.create_sheet("常规卡")
CARD_HDR = ["阵营","ID","卡名","费用","类型","法术速度","攻","血","关键词",
            "效果文本","典故/出处","状态","总VP","预算","Δ"]
for i, h in enumerate(CARD_HDR, 1):
    ws_card.cell(row=1, column=i, value=h)
style_header(ws_card, 1, len(CARD_HDR))
CARD_NUM = (4,7,8,13,14,15)
for i, row in enumerate(CARD):
    r = 2 + i
    fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status, vp, budget = row
    vals = [fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status,
            vp, budget, f'=IF(OR(M{r}="",N{r}=""),"",M{r}-N{r})']
    for c, v in enumerate(vals, 1):
        ws_card.cell(row=r, column=c, value=v)
    paint(ws_card, r, len(CARD_HDR), CARD_NUM)
CARD_END = 1 + len(CARD)
ws_card.freeze_panes = "D2"
ws_card.auto_filter.ref = f"A1:O{CARD_END}"
set_widths(ws_card, [10, 8, 18, 6, 7, 9, 5, 5, 11, 56, 40, 8, 8, 8, 8])
ws_card.conditional_formatting.add(
    f"O2:O{CARD_END}", CellIsRule(operator="greaterThanOrEqual", formula=["2"],
                                  fill=PatternFill("solid", fgColor=XL_OVER)))
ws_card.conditional_formatting.add(
    f"O2:O{CARD_END}", CellIsRule(operator="lessThanOrEqual", formula=["-2.5"],
                                  fill=PatternFill("solid", fgColor=XL_UNDER)))
dv_status = DataValidation(type="list", formula1='"已设计,衍生"', allow_blank=True)
ws_card.add_data_validation(dv_status)
dv_status.add(f"L2:L{CARD_END}")

# =========================================================
# Sheet: 军备值选项（12 行）
# =========================================================
ws_arm = wb.create_sheet("军备值选项")
ARM_HDR = ["阵营","档位","军备值","类型","法术速度","名称","内容",
           "实给VP","预算","Δ","亏幅","钩子/设计意图","备注"]
for i, h in enumerate(ARM_HDR, 1):
    ws_arm.cell(row=1, column=i, value=h)
style_header(ws_arm, 1, len(ARM_HDR))
ARM_NUM = (2,3,8,9,10)
for i, row in enumerate(ARM):
    r = 2 + i
    fac, tier, cost, typ, spd, name, content, vp, budget, loss, hook, note = row
    vals = [fac, tier, cost, typ, spd, name, content, vp, budget,
            f'=IF(OR(NOT(ISNUMBER(H{r})),NOT(ISNUMBER(I{r}))),"",H{r}-I{r})', loss, hook, note]
    for c, v in enumerate(vals, 1):
        ws_arm.cell(row=r, column=c, value=v)
    paint(ws_arm, r, len(ARM_HDR), ARM_NUM)
    fill = sub_fill if tier == 1 else None
    if fill:
        for c in range(1, len(ARM_HDR) + 1):
            ws_arm.cell(row=r, column=c).fill = fill
ARM_END = 1 + len(ARM)
ws_arm.freeze_panes = "C2"
ws_arm.auto_filter.ref = f"A1:M{ARM_END}"
set_widths(ws_arm, [10, 6, 8, 7, 9, 12, 52, 8, 7, 7, 12, 40, 22])
ws_arm.conditional_formatting.add(
    f"J2:J{ARM_END}", CellIsRule(operator="greaterThan", formula=["0"],
                                 fill=PatternFill("solid", fgColor=XL_OVER)))

# =========================================================
# Sheet: 技能与关键词（第三层：定义集中于此，卡面只引用）
# =========================================================
from d_skill import HEAD as SK_HEAD, rows as sk_rows
SKILL_ROWS = sk_rows()
XL_SKILL  = xl_color("#FFF2CC")   # 命名技能
XL_KWD    = xl_color("#E2EFDA")   # 通用关键词
XL_FACT   = xl_color("#DDEBF7")   # 阵营关键词
XL_MARK   = xl_color("#F2F2F2")   # 分类标记
SK_FILL = {"命名技能": XL_SKILL, "通用关键词": XL_KWD, "阵营关键词": XL_FACT, "分类标记": XL_MARK}

ws_sk = wb.create_sheet("技能与关键词")
for i, h in enumerate(SK_HEAD, 1):
    ws_sk.cell(row=1, column=i, value=h)
style_header(ws_sk, 1, len(SK_HEAD))
for i, row in enumerate(SKILL_ROWS):
    r = 2 + i
    for c, v in enumerate(row, 1):
        ws_sk.cell(row=r, column=c, value=v)
    paint(ws_sk, r, len(SK_HEAD))
    f = SK_FILL.get(row[0])
    if f:
        for c in (1, 2, 4, 6, 7):
            ws_sk.cell(row=r, column=c).fill = PatternFill("solid", fgColor=f)
SK_END = 1 + len(SKILL_ROWS)
ws_sk.freeze_panes = "C2"
ws_sk.auto_filter.ref = f"A1:H{SK_END}"
set_widths(ws_sk, [10, 14, 62, 10, 40, 26, 16, 46])
_note_r = SK_END + 2
ws_sk.cell(row=_note_r, column=1,
    value="注：本表只为「看表的人」提供可读定义，不是权威口径。"
          "通用关键词以《01-规则与内核/MUF-玩法详解》§8 为准；其余以《01-规则与内核/MUF-术语表-v1.md》为准。"
          "两处冲突时以那两处为准，并回头修本表的 d_skill.py。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_sk.cell(row=_note_r + 1, column=1,
    value="注：「锁链法术」是关键词列里的分类标记（= 此牌会施加或操作锁链），不是可结算词条 —— 锁链本体定义见术语表 §五。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_sk.cell(row=_note_r + 2, column=1,
    value="注：卡面只写引用名（如「施放技能『火攻』」「关键词：无双」），定义一律收在本表与术语表，避免两处维护。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_sk.cell(row=_note_r + 3, column=1,
    value="注：H 列「出现位置」由 d_skill.py 自动派生，只统计「关键词」列 / 统帅身材列后缀的直接携带者，不含由效果文本临时赋予的情况（如 GD-08 温泉关的守兵「本回合获得不屈」）。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_sk.cell(row=_note_r + 4, column=1,
    value="注：「关键词」（锁链 / 基石；基石 2026-11-29 起归通用）2026-10-08 补登记 —— 此前这两词只有「出处」没有「条目」，查得到引用却查不到定义。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")

# =========================================================
# Sheet: 费用曲线
# =========================================================
ws_curve = wb.create_sheet("费用曲线")
# —— 表 A：张数矩阵 ——
ws_curve["A1"] = "费用"
for j, f in enumerate(FACTIONS):
    ws_curve.cell(row=1, column=2 + j, value=f)
ws_curve.cell(row=1, column=6, value="合计")
style_header(ws_curve, 1, 6)
CARD_RNG = f"常规卡!$A$2:$A${CARD_END}"
CARD_COST = f"常规卡!$D$2:$D${CARD_END}"
CARD_STATUS = f"常规卡!$L$2:$L${CARD_END}"
for k in range(9):                       # 费用 1..9
    r = 2 + k
    ws_curve.cell(row=r, column=1, value=k + 1)
    for j, f in enumerate(FACTIONS):
        col = get_column_letter(2 + j)
        ws_curve.cell(row=r, column=2 + j,
            value=(f"=SUMPRODUCT(({CARD_RNG}=\"{f}\")*({CARD_COST}=$A{r})"
                   f"*({CARD_STATUS}<>\"衍生\"))"))
    ws_curve.cell(row=r, column=6, value=f"=SUM(B{r}:E{r})")
    paint(ws_curve, r, 6, (1,2,3,4,5,6))
TOT_R = 11
ws_curve.cell(row=TOT_R, column=1, value="合计")
for j in range(2, 7):
    cl = get_column_letter(j)
    ws_curve.cell(row=TOT_R, column=j, value=f"=SUM({cl}2:{cl}10)")
paint(ws_curve, TOT_R, 6, (1,2,3,4,5,6))
for c in range(1, 7):
    ws_curve.cell(row=TOT_R, column=c).fill = tot_fill
    ws_curve.cell(row=TOT_R, column=c).font = Font(bold=True, color=XL_HDR_FG, size=10, name="微软雅黑")

# 平均费用 / 总费
ws_curve.cell(row=13, column=1, value="总费").font = sub_font
ws_curve.cell(row=14, column=1, value="平均费用").font = sub_font
for j, f in enumerate(FACTIONS):
    col = get_column_letter(2 + j)
    ws_curve.cell(row=13, column=2 + j,
                  value=f"=SUMPRODUCT($A$2:$A$10,{col}2:{col}10)").number_format = NF
    ws_curve.cell(row=14, column=2 + j,
                  value=f'=IFERROR({col}13/{col}11,"")').number_format = NF
    for rr in (13, 14):
        ws_curve.cell(row=rr, column=2 + j).border = box
        ws_curve.cell(row=rr, column=2 + j).alignment = center

# —— 表 B：占比矩阵 ——
ws_curve.cell(row=17, column=1, value="占比")
for j in range(2, 6):
    ws_curve.cell(row=17, column=j, value=f"={get_column_letter(j)}11/SUM($B$11:$E$11)")
style_header(ws_curve, 17, 5, fill=sub_fill, font=sub_font)
for k in range(9):
    r = 18 + k
    ws_curve.cell(row=r, column=1, value=k + 1)
    for j in range(2, 6):
        cl = get_column_letter(j)
        ws_curve.cell(row=r, column=j, value=f'=IFERROR({cl}{2+k}/{cl}$11,"")')
        ws_curve.cell(row=r, column=j).number_format = "0.0%"
    paint(ws_curve, r, 5, (1,2,3,4,5))
ws_curve.cell(row=27, column=1, value="合计")
for j in range(2, 6):
    cl = get_column_letter(j)
    ws_curve.cell(row=27, column=j, value=f"=SUM({cl}18:{cl}26)")
    ws_curve.cell(row=27, column=j).number_format = "0.0%"
paint(ws_curve, 27, 5, (1,2,3,4,5))
ws_curve.cell(row=29, column=1,
    value="注：张数/占比均排除衍生牌（共 8 张：SD-25 神礼士兵、SD-26 战车、GD-25 升格、CB-24 火计船、CB-25 连锁、CB-26 观星、CB-27 陨星、MZ-25 镜花水月）。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_curve.cell(row=30, column=1,
    value="基线 §7.2 建议平均费用 3.0–3.5；四阵营实测均略高于该区间。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
ws_curve.cell(row=31, column=1,
    value="本表按「常规卡」卡面实际费用重算（公式驱动）；与各源表费用曲线如有出入，以本表为准——源表存在个别分档错位（如 CB-02=5 费却列 4 费档、CB-20=5 费却列 8 费档、GD-21=7 费却列 8 费档、SD-13/SD-17=3 费却列 2 费档）。").font = Font(size=9, italic=True, color="FF595959", name="微软雅黑")
set_widths(ws_curve, [12, 13, 13, 13, 13, 10])

# =========================================================
# Sheet: 总览
# =========================================================
ws_ov = wb.create_sheet("总览", 0)       # 置于最前
OV_HDR = ["阵营","定位","统帅数","常规卡数","单位数","法术数","1–3 费张数",
          "总费","平均费用","军备选项数","军备实给VP合计","命名技能数"]
POS = {"沙河王座":"防御 · 垒壁丰碑","苍穹神域":"攻击 · 希腊英雄疾战",
       "赤壁":"法伤 · 水战连环","镜庭":"法强 · 镜照增幅"}
for i, h in enumerate(OV_HDR, 1):
    ws_ov.cell(row=1, column=i, value=h)
style_header(ws_ov, 1, len(OV_HDR))
for i, f in enumerate(FACTIONS):
    r = 2 + i
    ws_ov.cell(row=r, column=1, value=f)
    ws_ov.cell(row=r, column=2, value=POS[f])
    ws_ov.cell(row=r, column=3, value=f'=COUNTIFS(统帅!$A$2:$A${CMD_END},$A{r},统帅!$E$2:$E${CMD_END},"Lv1")')
    ws_ov.cell(row=r, column=4, value=f'=SUMPRODUCT(({CARD_RNG}=$A{r})*({CARD_STATUS}<>"衍生"))')
    ws_ov.cell(row=r, column=5, value=f'=SUMPRODUCT(({CARD_RNG}=$A{r})*(常规卡!$E$2:$E${CARD_END}="单位")*({CARD_STATUS}<>"衍生"))')
    ws_ov.cell(row=r, column=6, value=f'=SUMPRODUCT(({CARD_RNG}=$A{r})*(常规卡!$E$2:$E${CARD_END}="法术")*({CARD_STATUS}<>"衍生"))')
    ws_ov.cell(row=r, column=7, value=f'=SUMPRODUCT(({CARD_RNG}=$A{r})*({CARD_COST}<=3)*({CARD_COST}>=1)*({CARD_STATUS}<>"衍生"))')
    ws_ov.cell(row=r, column=8, value=f'=SUMPRODUCT(({CARD_RNG}=$A{r})*({CARD_COST})*({CARD_STATUS}<>"衍生"))')
    ws_ov.cell(row=r, column=9, value=f'=IFERROR(H{r}/D{r},"")')
    ws_ov.cell(row=r, column=10, value=f'=COUNTIF(军备值选项!$A$2:$A${ARM_END},$A{r})')
    ws_ov.cell(row=r, column=11, value=f'=SUMIF(军备值选项!$A$2:$A${ARM_END},$A{r},军备值选项!$H$2:$H${ARM_END})')
    ws_ov.cell(row=r, column=12, value=f'=COUNTIFS(技能与关键词!$A$2:$A${SK_END},"命名技能",技能与关键词!$D$2:$D${SK_END},$A{r})')
    paint(ws_ov, r, len(OV_HDR), (3,4,5,6,7,8,9,10,11,12))
    ws_ov.cell(row=r, column=9).number_format = NF
    ws_ov.cell(row=r, column=11).number_format = NF
TOT = 2 + len(FACTIONS)
ws_ov.cell(row=TOT, column=1, value="合计")
ws_ov.cell(row=TOT, column=2, value="四阵营")
for c in (3,4,5,6,7,8,10,11,12):
    cl = get_column_letter(c)
    ws_ov.cell(row=TOT, column=c, value=f"=SUM({cl}2:{cl}{TOT-1})")
ws_ov.cell(row=TOT, column=9, value=f'=IFERROR(H{TOT}/D{TOT},"")').number_format = NF
paint(ws_ov, TOT, len(OV_HDR), (3,4,5,6,7,8,9,10,11))
for c in range(1, len(OV_HDR) + 1):
    ws_ov.cell(row=TOT, column=c).fill = tot_fill
    ws_ov.cell(row=TOT, column=c).font = Font(bold=True, color=XL_HDR_FG, size=10, name="微软雅黑")
set_widths(ws_ov, [11, 20, 8, 11, 8, 8, 11, 8, 10, 11, 13, 11])
ws_ov.freeze_panes = "A2"

# =========================================================
# Sheet: 口径参考
# =========================================================
ws_ref = wb.create_sheet("口径参考")
REF = [
 ("【预算模型】","","",""),
 ("单位预算","2C + 1","攻 + 血 = 2C + 1，C 为费用","基线"),
 ("法术预算","2C − 1","2026-10-04 起由 2C 下调（法术亏模）","基线"),
 ("统帅每级预算","1.5 × (2C + 1)","Lv1/Lv2/Lv3 每级同额","基线"),
 ("攻 / 血权重","w_a = w_h = 1.0","v1.2 起，攻击力可直接打城池","v1.2"),
 ("Δ 定义","总VP − 预算VP","参考刻度，不是及格线（v4 口径）","v4 口径"),
 ("亏模基准","同费用正常卡 × 0.7","即亏 30%；甜点区 20%~46%","基线"),
 ("【效果定价】","","",""),
 ("单体法术伤害","2 VP / 点","单目标 5 伤 = 10 VP","锚提案 / 赤壁口径"),
 ("AOE 伤害","X × [1 + 0.3(N−1)]","全场按 N=5","基线"),
 ("城池直伤","4 VP / 点 = 2 费 / 点","2026-10-08 定稿（AI 锚定）= 单体法术伤害的 2.0 倍；城池按 HP 计算","✅ 已定稿"),
 ("疾步 / 不屈","+2 VP","关键词修正量；原「横扫」已并入「无双」","基线 §4 / 术语表 §十一"),
 ("决斗","+1 VP","关键词定价","基线 §4"),
 ("法术护盾 · 卡面自带","1 VP / 层","只挡法术及法术效果","基线 §4"),
 ("法术护盾 · 作为效果主动赋予","3 VP","2026-10-06《交互型效果重评》锁定","✅ 用户拍板"),
 ("锁链 · 边际赋能（N=4）","1.8 VP / 层","把乘法当加法的旧价（1.5）已作废","锚提案 附录10"),
 ("无双（trample）","4 VP","🅒 格挡后溢出伤害作用于敌方城池","机制定价锚提案"),
 ("无法行动","−2 VP","🅒 首次引入负价","机制定价锚提案"),
 ("无法进攻","−1 VP","🅒 只限制主动出击、仍可格挡（= 无法行动的一半）；2026-11-21 从「无法行动」拆出","玩法详解 §8 / GD-19 裁决"),
 ("法术三类系数","瞬时 ×1.15 / 同步 ×1.00 / 行动 ×0.85","占位假设","SD-21 口径"),
 ("【机制定义】","","",""),
 ("法术护盾","只挡法术及法术效果","可叠加；每次消耗 1 层；与不屈共存时护盾先结算","附录10"),
 ("锁链","法术伤害扩散标记","被施加锁链的单位受单体法术伤害时，所有其他被施加锁链的单位受等额伤害，此后解除全部锁链。赤壁一律对敌方施加","附录10 / 术语表 §五"),
 ("无双","溢出伤害转城池","格挡后溢出的伤害作用于敌方城池","2026-10-05"),
 ("【军备值】","","",""),
 ("军备值上限","3","未用完的能量在回合结束时 1:1 转入军备值；满 3 后不再累积（不能转回能量）","玩法详解 §6.2"),
 ("溢出能量转换","1:1","每回合未用完的费用 1:1 转为军备值","2026-10-05 定案"),
 ("选项档位","1 / 2 / 3 军备值","每城邦 3 张，可无限次使用，不占手牌","机制概述"),
 ("⭐ 铁律","军备选项严格弱于同能量同类型正常卡","差距只存在于「四家之间」，不在「军备 vs 正常卡」","三条红线"),
 ("【四家强度】","","",""),
 ("选择 ③","接受军备强度差为阵营身份","进攻城邦 ≈ 防御城邦 ×2.6，靠卡组层补偿（D1，未做）","2026-10-07 拍板"),
 ("【图例 / 维护】","","",""),
 ("条件格式 · 红底","超模","Δ ≥ 2（统帅/常规卡）或 Δ > 0（军备值选项）","—"),
 ("条件格式 · 黄底","明显亏模","Δ ≤ −2.5（统帅/常规卡）","—"),
 ("维护方式","改卡面后回填本表","Δ 为公式自动重算；数据源见各 Sheet","—"),
]
for i, (a, b, c, d) in enumerate(REF):
    r = 1 + i
    ws_ref.cell(row=r, column=1, value=a)
    ws_ref.cell(row=r, column=2, value=b)
    ws_ref.cell(row=r, column=3, value=c)
    ws_ref.cell(row=r, column=4, value=d)
for i, (a, b, c, d) in enumerate(REF):
    r = 1 + i
    for cc in range(1, 5):
        cell = ws_ref.cell(row=r, column=cc)
        cell.border = box
        cell.alignment = wraps
        cell.font = body_font
    if a.startswith("【"):
        for cc in range(1, 5):
            ws_ref.cell(row=r, column=cc).fill = sub_fill
            ws_ref.cell(row=r, column=cc).font = sub_font
set_widths(ws_ref, [26, 30, 62, 20])
ws_ref.freeze_panes = "A2"

wb.active = 0
wb.save(OUT)
print("SAVED:", OUT)
print("sheets:", wb.sheetnames)
print("统帅行:", len(CMD), "｜常规卡行:", len(CARD), "｜军备选项行:", len(ARM))
