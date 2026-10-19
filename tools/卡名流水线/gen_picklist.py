# -*- coding: utf-8 -*-
"""生成《MUF-卡名选名表》——用户逐行勾选后发回，我再落主表。

产出：
  1) MUF-卡名选名表-20261008.xlsx   —— 可勾选（「选定」列下拉：原名 / v1 / v2）
  2) MUF-卡名三选一总表-20261008.html —— 只读对照，便于通读
"""
import os, sys, html, datetime

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "xlsx构建工具"))
sys.path.insert(0, HERE)

from d_card import CARD
from d_cmd import CMD
from d_arm import ARM
from d_names import V1, V2, ARM_V2, CMD_NOTE, SYNC_NOTE, REJECTED_V1

from openpyxl import Workbook
from openpyxl.styles import Font, PatternFill, Alignment, Border, Side
from openpyxl.worksheet.datavalidation import DataValidation
from openpyxl.formatting.rule import FormulaRule
from openpyxl.utils import get_column_letter

XLSX = os.path.join(HERE, "MUF-卡名选名表-20261008.xlsx")
HTMLOUT = os.path.join(HERE, "MUF-卡名三选一总表-20261008.html")

FACTION_ORDER = ["沙河王座", "苍穹神域", "赤壁", "镜庭"]


def 下限(fac):
    return 4 if fac == "镜庭" else 3


def 字数自检(fac, name):
    n, lo = len(name), 下限(fac)
    if n < lo:
        return f"不足{lo}字"
    if n > 8:
        return "超8字"
    return ""


# ============ 组装数据 ============
# 常规卡：(阵营, ID, 费, 类型, 原名, v1, v2, 有提案?, 备注)
card_rows = []
for fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status, vp, budget in CARD:
    v1 = V1.get(cid, "")
    v2 = V2.get(cid, "")
    note = []
    if status == "衍生":
        note.append("衍生")
    if cid in SYNC_NOTE:
        note.append(SYNC_NOTE[cid])
    if cid in REJECTED_V1:
        note.append("v1 已被否")
    card_rows.append((fac, cid, cost, typ, name, v1, v2, bool(v1 or v2), "；".join(note)))

# 军备值选项牌：(阵营, 费, 原名, v2, 效果)
arm_rows = []
for r in ARM:
    fac, cost, name, eff = r[0], r[1], r[5], r[6]
    arm_rows.append((fac, cost, name, ARM_V2.get((fac, cost), ""), eff))

# 统帅：唯一 12 人
cmd_rows, seen = [], set()
for r in CMD:
    fac, cid, name = r[0], r[1], r[2]
    if cid in seen:
        continue
    seen.add(cid)
    cmd_rows.append((fac, cid, name, CMD_NOTE.get(cid, "")))

# ============ XLSX ============
HDR_FILL = PatternFill("solid", fgColor="2F5597")
HDR_FONT = Font(color="FFFFFF", bold=True, size=11)
FAC_FILL = PatternFill("solid", fgColor="EEF3FB")
PICK_FILL = PatternFill("solid", fgColor="FFF8E1")   # 待选行
YELLOW = PatternFill("solid", fgColor="FFF2B2")      # 未勾选
RED = PatternFill("solid", fgColor="FDECEB")
THIN = Side(style="thin", color="D8DEE8")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)

wb = Workbook()

# --- Sheet 1 填写说明 ---
ws0 = wb.active
ws0.title = "填写说明"
ws0.column_dimensions["A"].width = 16
ws0.column_dimensions["B"].width = 96
info = [
    ("用途", "逐行选定卡名。你填完发我，我一次性落进 MUF-完整卡牌清单-v1.xlsx 并同步下游文档。"),
    ("怎么填", "①「选定」列点下拉，选 原名 / v1 / v2　②三个都不满意就在「自填」列直接写名字（写了「自填」就以它为准）。"),
    ("默认", "黄色底 = 我给了提案、等你选的行；其余行已默认「原名」，你不动就是维持原名。"),
    ("字数自检", "「字数」列会自动算你选中的那个名字有几个字；低于下限（镜庭 4 字 / 其余 3 字）或超过 8 字会标红。"),
    ("字数下限", "镜庭 4–8 字；沙河王座 / 苍穹神域 / 赤壁 3–8 字。"),
    ("v1 / v2 是什么", "v1 = 第一版（31 条，被你否掉 10 条）；v2 = 按 LoL 取名律重做的第二版（36 条）。同一张卡两版都给了就都能选。"),
    ("取名律", "①名字里必须有动作 ②字数随强度递增 ③能借现成词就不自造 ④一个阵营一个词场（镜庭=镜/映/重/照）⑤禁止把典故注释写成名字。"),
    ("⚠ 断链提醒", "CB-24 与 CB-25 若改名，必须同步 CB-23 蒙冲斗舰、CB-13 屯田者、周瑜统帅三处效果文本（已在备注列标出）。"),
    ("统帅页", "周瑜 / 黄盖 只有 2 字，是历史真名，我没擅自改。要不要加称号在「自填」列写。"),
]
ws0["A1"] = "MUF 卡名选名表"
ws0["A1"].font = Font(bold=True, size=14)
ws0["A2"] = f"2026-10-08 ｜ 常规卡 {len(card_rows)} 张 + 军备值选项 {len(arm_rows)} 张 + 统帅 {len(cmd_rows)} 人 ｜ 本表不改主表"
ws0["A2"].font = Font(size=10, color="5B6675")
r = 4
for k, v in info:
    ws0.cell(r, 1, k).font = Font(bold=True, size=10)
    ws0.cell(r, 1).fill = FAC_FILL
    ws0.cell(r, 1).alignment = Alignment(vertical="center")
    c = ws0.cell(r, 2, v)
    c.alignment = Alignment(wrap_text=True, vertical="center")
    c.font = Font(size=10)
    r += 1
for i in range(4, r):
    ws0.row_dimensions[i].height = 30


def build_pick_sheet(ws, rows, has_cost, has_type, n_cols):
    """rows: tuple 列表；返回表头列字母映射"""
    heads = ["阵营", "ID", "费", "类型", "原名", "v1 提案", "v2 提案", "选定", "自填（优先）", "字数", "备注"]
    widths = [10, 9, 5, 6, 20, 20, 20, 9, 20, 6, 40]
    if not has_type:
        heads = [h for h in heads if h != "类型"]
        widths = [10, 9, 5, 20, 20, 20, 9, 20, 6, 40]
    ws.append(heads)
    for i, w in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(i)].width = w
        c = ws.cell(1, i)
        c.fill = HDR_FILL
        c.font = HDR_FONT
        c.alignment = Alignment(horizontal="center", vertical="center")
    ws.row_dimensions[1].height = 22
    ws.freeze_panes = "C2"
    col = {h: i for i, h in enumerate(heads, start=1)}
    return col


# --- Sheet 2 常规卡 ---
ws = wb.create_sheet("常规卡")
col = build_pick_sheet(ws, card_rows, True, True, 11)
L_FAC = get_column_letter(col["阵营"])
L_ID = get_column_letter(col["ID"])
L_OLD = get_column_letter(col["原名"])
L_V1 = get_column_letter(col["v1 提案"])
L_V2 = get_column_letter(col["v2 提案"])
L_PICK = get_column_letter(col["选定"])
L_FREE = get_column_letter(col["自填（优先）"])
L_LEN = get_column_letter(col["字数"])
L_NOTE = get_column_letter(col["备注"])

dv = DataValidation(type="list", formula1='"原名,v1,v2"', allow_blank=True,
                    showDropDown=False, errorTitle="只能选这三个",
                    error="请在 原名 / v1 / v2 中选择。都不满意就填到「自填」列。")
dv.prompt = "原名 / v1 / v2"
dv.promptTitle = "选一个"
ws.add_data_validation(dv)

row = 2
for fac, cid, cost, typ, old, v1, v2, has_prop, note in card_rows:
    ws.cell(row, col["阵营"], fac)
    ws.cell(row, col["ID"], cid)
    ws.cell(row, col["费"], cost)
    ws.cell(row, col["类型"], typ)
    ws.cell(row, col["原名"], old)
    ws.cell(row, col["v1 提案"], v1)
    ws.cell(row, col["v2 提案"], v2)
    ws.cell(row, col["选定"], "" if has_prop else "原名")
    ws.cell(row, col["自填（优先）"], "")
    ws.cell(row, col["字数"],
            f'=IF(${L_FREE}{row}<>"",LEN(${L_FREE}{row}),'
            f'IF(${L_PICK}{row}="v1",IF(${L_V1}{row}="",LEN(${L_OLD}{row}),LEN(${L_V1}{row})),'
            f'IF(${L_PICK}{row}="v2",IF(${L_V2}{row}="",LEN(${L_OLD}{row}),LEN(${L_V2}{row})),'
            f'LEN(${L_OLD}{row}))))')
    ws.cell(row, col["备注"], note)
    for c in range(1, col["备注"] + 1):
        ws.cell(row, c).border = BORDER
        ws.cell(row, c).font = Font(size=10)
    if has_prop:
        for c in range(1, col["备注"] + 1):
            ws.cell(row, c).fill = PICK_FILL
        ws.cell(row, col["选定"]).fill = YELLOW
    ws.cell(row, col["字数"]).alignment = Alignment(horizontal="center")
    row += 1

last = row - 1
dv.add(f"{L_PICK}2:{L_PICK}{last}")
ws.auto_filter.ref = f"A1:{L_NOTE}{last}"

rng = f"{L_LEN}2:{L_LEN}{last}"
ws.conditional_formatting.add(rng, FormulaRule(
    formula=[f'AND(${L_FAC}2="镜庭",${L_LEN}2<4)'], fill=RED, stopIfTrue=False))
ws.conditional_formatting.add(rng, FormulaRule(
    formula=[f'AND(${L_FAC}2<>"镜庭",${L_LEN}2<3)'], fill=RED, stopIfTrue=False))
ws.conditional_formatting.add(rng, FormulaRule(
    formula=[f'${L_LEN}2>8'], fill=RED, stopIfTrue=False))
ws.conditional_formatting.add(f"{L_PICK}2:{L_PICK}{last}", FormulaRule(
    formula=[f'ISBLANK(${L_PICK}2)'], fill=YELLOW, stopIfTrue=False))

# --- Sheet 3 军备值选项 ---
ws3 = wb.create_sheet("军备值选项")
col3 = build_pick_sheet(ws3, arm_rows, True, False, 10)
L3_FAC = get_column_letter(col3["阵营"])
L3_OLD = get_column_letter(col3["原名"])
L3_V2 = get_column_letter(col3["v2 提案"])
L3_PICK = get_column_letter(col3["选定"])
L3_FREE = get_column_letter(col3["自填（优先）"])
L3_LEN = get_column_letter(col3["字数"])
dv3 = DataValidation(type="list", formula1='"原名,v2"', allow_blank=True, showDropDown=False)
ws3.add_data_validation(dv3)
row = 2
for fac, cost, old, v2, eff in arm_rows:
    ws3.cell(row, col3["阵营"], fac)
    ws3.cell(row, col3["ID"], "")
    ws3.cell(row, col3["费"], cost)
    ws3.cell(row, col3["原名"], old)
    ws3.cell(row, col3["v2 提案"], v2)
    ws3.cell(row, col3["选定"], "" if v2 else "原名")
    ws3.cell(row, col3["字数"],
             f'=IF(${L3_FREE}{row}<>"",LEN(${L3_FREE}{row}),'
             f'IF(${L3_PICK}{row}="v2",IF(${L3_V2}{row}="",LEN(${L3_OLD}{row}),LEN(${L3_V2}{row})),LEN(${L3_OLD}{row})))')
    ws3.cell(row, col3["备注"], eff)
    for c in range(1, col3["备注"] + 1):
        ws3.cell(row, c).border = BORDER
        ws3.cell(row, c).font = Font(size=10)
    if v2:
        for c in range(1, col3["备注"] + 1):
            ws3.cell(row, c).fill = PICK_FILL
        ws3.cell(row, col3["选定"]).fill = YELLOW
    row += 1
last3 = row - 1
dv3.add(f"{L3_PICK}2:{L3_PICK}{last3}")
ws3.auto_filter.ref = f"A1:{get_column_letter(col3['备注'])}{last3}"
rng3 = f"{L3_LEN}2:{L3_LEN}{last3}"
ws3.conditional_formatting.add(rng3, FormulaRule(
    formula=[f'AND(${L3_FAC}2="镜庭",${L3_LEN}2<4)'], fill=RED, stopIfTrue=False))
ws3.conditional_formatting.add(rng3, FormulaRule(
    formula=[f'AND(${L3_FAC}2<>"镜庭",${L3_LEN}2<3)'], fill=RED, stopIfTrue=False))
ws3.conditional_formatting.add(rng3, FormulaRule(
    formula=[f'${L3_LEN}2>8'], fill=RED, stopIfTrue=False))

# --- Sheet 4 统帅 ---
ws4 = wb.create_sheet("统帅")
ws4.append(["阵营", "ID", "原名", "字数", "现状", "自填（若要改名/加称号）", "备注"])
for i, w in enumerate([10, 9, 20, 6, 12, 26, 46], start=1):
    ws4.column_dimensions[get_column_letter(i)].width = w
    c = ws4.cell(1, i)
    c.fill = HDR_FILL
    c.font = HDR_FONT
    c.alignment = Alignment(horizontal="center", vertical="center")
ws4.freeze_panes = "A2"
row = 2
for fac, cid, name, note in cmd_rows:
    ws4.cell(row, 1, fac)
    ws4.cell(row, 2, cid)
    ws4.cell(row, 3, name)
    ws4.cell(row, 4, f"=LEN(C{row})")
    ws4.cell(row, 5, "待定" if note else "合规")
    ws4.cell(row, 6, "")
    ws4.cell(row, 7, note)
    for c in range(1, 8):
        ws4.cell(row, c).border = BORDER
        ws4.cell(row, c).font = Font(size=10)
    if note:
        for c in range(1, 8):
            ws4.cell(row, c).fill = PICK_FILL
        ws4.cell(row, 6).fill = YELLOW
    row += 1
ws4.auto_filter.ref = f"A1:G{row-1}"

wb.save(XLSX)
print("SAVED:", XLSX)

# ============ HTML 只读对照 ============
def esc(s):
    return html.escape(str(s if s is not None else ""), quote=False)


P = []
P.append("""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MUF 卡名三选一总表</title>
<style>
:root{--ink:#1d2430;--ink2:#5b6675;--ink3:#93a0b0;--line:#e4e8ef;--brand:#2f5597;--brand-bg:#eef3fb;
--red:#b3261e;--red-bg:#fdeceb;--amber:#8a5a00;--amber-bg:#fff8e1;}
*{box-sizing:border-box}
body{margin:0;background:#f7f8fa;color:var(--ink);
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
 font-size:14px;line-height:1.6;}
.wrap{max-width:1180px;margin:0 auto;padding:32px 20px 60px;}
h1{font-size:22px;margin:0 0 4px;}
.meta{color:var(--ink3);font-size:12.5px;margin-bottom:16px;}
h2{font-size:16px;margin:24px 0 8px;padding-left:9px;border-left:3px solid var(--brand);}
.card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin:0 0 14px;
 font-size:13.5px;color:var(--ink2);}
.card b{color:var(--ink);}
.card ul{margin:6px 0 0 20px;padding:0;}
.card li{margin:3px 0;}
table{border-collapse:collapse;width:100%;background:#fff;margin:0 0 14px;}
th{background:var(--brand);color:#fff;text-align:left;padding:6px 9px;font-size:12.5px;font-weight:600;}
td{padding:5px 9px;border:1px solid var(--line);font-size:13px;vertical-align:middle;}
td.id{white-space:nowrap;font-family:Consolas,monospace;font-size:12px;color:var(--ink2);width:56px;}
td.nm{width:150px;}
td.old{color:var(--ink2);}
td.v1{width:150px;color:var(--ink3);text-decoration:line-through;}
td.v2{width:150px;font-weight:600;}
td.pick{width:74px;text-align:center;font-size:12px;color:var(--ink3);}
td.tip{color:var(--ink2);font-size:12.5px;}
tr.pickrow td{background:var(--amber-bg);}
tr.fac td{background:var(--brand-bg);font-weight:600;color:var(--brand);border-color:#cfdaf2;}
.bad{color:var(--red);font-size:11px;}
.foot{margin-top:24px;padding-top:12px;border-top:1px solid var(--line);color:var(--ink3);font-size:12.5px;}
code{background:#f0f2f6;padding:1px 5px;border-radius:3px;font-size:12px;}
</style></head><body><div class="wrap">
<h1>MUF 卡名三选一总表</h1>
<div class="meta">2026-10-08 ｜ 原名 + v1 + v2 全量对照 ｜ 勾选请到 <code>MUF-卡名选名表-20261008.xlsx</code></div>
<div class="card">
<b>怎么用</b>
<ul>
<li>本页只读，用来通读。真正勾选在 xlsx：「选定」列下拉选 原名 / v1 / v2；三个都不满意就填「自填」列。</li>
<li><b>字数下限</b>：镜庭 4–8 字；沙河 / 苍穹 / 赤壁 3–8 字。违反的名字在表里标红。</li>
<li><b>v1 被你否掉的 10 个</b>已划线保留在表里，供对照——如果你觉得其中某个其实还行，照样可以选。</li>
<li>黄底行 = 有提案等你选；其余行默认维持原名。</li>
</ul>
</div>
<h2>常规卡（98 张）</h2>
<table>
<thead><tr><th>ID</th><th>费</th><th>原名</th><th>v1（被否的已划线）</th><th>v2</th><th>状态</th><th>备注</th></tr></thead>
<tbody>""")

for fac in FACTION_ORDER:
    sub = [r for r in card_rows if r[0] == fac]
    n_pick = sum(1 for r in sub if r[7])
    P.append(f'<tr class="fac"><td colspan="7">{esc(fac)}　（{len(sub)} 张，待选 {n_pick} 张）</td></tr>')
    for f2, cid, cost, typ, old, v1, v2, has_prop, note in sub:
        cls = ' class="pickrow"' if has_prop else ""
        P.append(f"<tr{cls}>")
        P.append(f'<td class="id">{esc(cid)}</td>')
        P.append(f'<td class="pick">{cost}</td>')
        P.append(f'<td class="nm old">{esc(old)}</td>')
        P.append(f'<td class="v1">{esc(v1)}</td>')
        P.append(f'<td class="v2">{esc(v2)}</td>')
        P.append(f'<td class="pick">{"待选" if has_prop else "原名"}</td>')
        P.append(f'<td class="tip">{esc(note)}</td>')
        P.append("</tr>")

P.append("""</tbody></table>
<h2>军备值选项牌（12 张）</h2>
<table>
<thead><tr><th>阵营</th><th>费</th><th>原名</th><th>v2</th><th>状态</th><th>卡面效果</th></tr></thead>
<tbody>""")
for fac, cost, old, v2, eff in arm_rows:
    cls = ' class="pickrow"' if v2 else ""
    P.append(f"<tr{cls}>")
    P.append(f'<td>{esc(fac)}</td>')
    P.append(f'<td class="pick">{cost}</td>')
    P.append(f'<td class="nm old">{esc(old)}</td>')
    P.append(f'<td class="v2">{esc(v2)}</td>')
    P.append(f'<td class="pick">{"待选" if v2 else "原名"}</td>')
    P.append(f'<td class="tip">{esc(eff)}</td>')
    P.append("</tr>")

P.append("""</tbody></table>
<h2>统帅（12 人）</h2>
<table>
<thead><tr><th>ID</th><th>阵营</th><th>原名</th><th>字</th><th>状态</th><th>备注</th></tr></thead>
<tbody>""")
for fac, cid, name, note in cmd_rows:
    cls = ' class="pickrow"' if note else ""
    P.append(f"<tr{cls}>")
    P.append(f'<td class="id">{esc(cid)}</td>')
    P.append(f'<td>{esc(fac)}</td>')
    P.append(f'<td class="nm">{esc(name)}</td>')
    P.append(f'<td class="pick">{len(name)}</td>')
    P.append(f'<td class="pick">{"待定" if note else "合规"}</td>')
    P.append(f'<td class="tip">{esc(note)}</td>')
    P.append("</tr>")

P.append("""</tbody></table>
<div class="foot">
常规卡 98 + 军备值选项 12 + 统帅 12。勾选完把 xlsx 发我，我一次性落进主表并同步下游文档（含 CB-23 / CB-13 / 周瑜三处断链）。
</div>
</div></body></html>""")

with open(HTMLOUT, "w", encoding="utf-8") as f:
    f.write("".join(P))
print("SAVED:", HTMLOUT)

n_pick = sum(1 for r in card_rows if r[7])
print(f"常规卡 {len(card_rows)} 张（待选 {n_pick}）｜军备值 {len(arm_rows)}（待选 {sum(1 for r in arm_rows if r[3])}）｜统帅 {len(cmd_rows)}（待定 {sum(1 for r in cmd_rows if r[3])}）")
