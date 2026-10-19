# -*- coding: utf-8 -*-
"""生成《MUF 卡名定稿清单》HTML：原名 → 定稿 全量对照 + CB-08~12 的 v3 新名与备选 + 待拍板项。"""
import os, sys, html

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "xlsx构建工具"))
from d_card import CARD
from d_arm import ARM
from d_cmd import CMD
from d_final import CB_0812_ALT, CB_0812_WHY, PENDING, PENDING_ARM, DOUBT

from openpyxl import load_workbook

OUT = os.path.join(HERE, "MUF-卡名定稿清单-20261008.html")
PICK = os.path.join(HERE, "MUF-卡名选名表-20261008.xlsx")

# 原名取自选名表（权威），用于 diff
wb = load_workbook(PICK, data_only=True)
ws = wb["常规卡"]
ORIG = {}
for r in range(2, ws.max_row + 1):
    cid = ws.cell(r, 2).value
    if cid:
        ORIG[cid] = ws.cell(r, 5).value
ws3 = wb["军备值选项"]
ORIG_ARM = {}
for r in range(2, ws3.max_row + 1):
    if ws3.cell(r, 4).value:
        ORIG_ARM[(ws3.cell(r, 1).value, ws3.cell(r, 3).value)] = ws3.cell(r, 4).value


def 下限(fac):
    return 4 if fac == "镜庭" else 3


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=False)


FACTION_ORDER = ["沙河王座", "苍穹神域", "赤壁", "镜庭"]

rows_by_fac = {f: [] for f in FACTION_ORDER}
n_chg = 0
for fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status, vp, budget in CARD:
    old = ORIG.get(cid, name)
    chg = old != name
    if chg:
        n_chg += 1
    rows_by_fac[fac].append((cid, old, name, cost, chg, status, 下限(fac)))

arm_rows = []
n_arm_chg = 0
for r in ARM:
    fac, tier, old = r[0], r[1], ORIG_ARM.get((r[0], r[1]), r[5])
    chg = old != r[5]
    if chg:
        n_arm_chg += 1
    arm_rows.append((fac, tier, old, r[5], chg, r[6]))

P = []
P.append("""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MUF 卡名定稿清单</title>
<style>
:root{--ink:#1d2430;--ink2:#5b6675;--ink3:#93a0b0;--line:#e4e8ef;--brand:#2f5597;--brand-bg:#eef3fb;
--red:#b3261e;--red-bg:#fdeceb;--amber:#8a5a00;--amber-bg:#fff8e1;--ok:#1a7f4b;--ok-bg:#e9f6ef;}
*{box-sizing:border-box}
body{margin:0;background:#f7f8fa;color:var(--ink);
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
 font-size:14px;line-height:1.6;}
.wrap{max-width:1120px;margin:0 auto;padding:32px 20px 60px;}
h1{font-size:22px;margin:0 0 4px;}
.sub{color:var(--ink2);font-size:13.5px;margin:0 0 4px;}
.meta{color:var(--ink3);font-size:12.5px;margin-bottom:18px;}
h2{font-size:16px;margin:26px 0 8px;padding-left:9px;border-left:3px solid var(--brand);}
.card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin:0 0 14px;
 font-size:13.5px;color:var(--ink2);}
.card b{color:var(--ink);}
.card ul{margin:6px 0 0 20px;padding:0;}
.card li{margin:3px 0;}
table{border-collapse:collapse;width:100%;background:#fff;margin:0 0 14px;}
th{background:var(--brand);color:#fff;text-align:left;padding:6px 9px;font-size:12.5px;font-weight:600;}
td{padding:5px 9px;border:1px solid var(--line);font-size:13px;vertical-align:middle;}
td.id{white-space:nowrap;font-family:Consolas,monospace;font-size:12px;color:var(--ink2);width:58px;}
td.old{width:170px;color:var(--ink3);text-decoration:line-through;}
td.new{width:170px;font-weight:600;}
td.n{width:48px;text-align:center;color:var(--ink3);font-size:12px;}
tr.chg td{background:var(--ok-bg);}
tr.fac td{background:var(--brand-bg);font-weight:600;color:var(--brand);border-color:#cfdaf2;}
tr.der td{background:#fcfcfd;}
.tag{display:inline-block;font-size:11px;padding:0 6px;border-radius:99px;margin-left:4px;font-weight:600;}
.tag.der{background:#eef0f4;color:var(--ink2);}
.tag.alt{background:var(--amber-bg);color:var(--amber);font-weight:400;}
.warn{color:var(--red);font-size:12.5px;}
.foot{margin-top:24px;padding-top:12px;border-top:1px solid var(--line);color:var(--ink3);font-size:12.5px;}
code{background:#f0f2f6;padding:1px 5px;border-radius:3px;font-size:12px;}
</style></head><body><div class="wrap">
<h1>MUF 卡名定稿清单</h1>
<div class="sub">已落进 <code>MUF-完整卡牌清单-v1.xlsx</code>（329 公式 · 0 错误），并同步 9 份当前有效文档。</div>
<div class="meta">2026-10-08 ｜ 常规卡改名 {n_chg} 张 ｜ 军备值改名 {n_arm} 张 ｜ 统帅不动</div>

<h2>一、CB-08 ~ CB-12：重做的 5 个（v3）</h2>
<table>
<thead><tr><th>ID</th><th>费</th><th>原名</th><th>定稿</th><th>字</th><th>为什么改</th><th>备选（说换就换）</th></tr></thead>
<tbody>""".replace("{n_chg}", str(n_chg)).replace("{n_arm}", str(n_arm_chg)))

for cid, old, new, cost, chg, status, lo in [r for f in FACTION_ORDER for r in rows_by_fac[f]]:
    if cid in CB_0812_WHY:
        P.append('<tr class="chg">')
        P.append(f'<td class="id">{esc(cid)}</td>')
        P.append(f'<td class="n">{cost}</td>')
        P.append(f'<td class="old">{esc(old)}</td>')
        P.append(f'<td class="new">{esc(new)}</td>')
        P.append(f'<td class="n">{len(new)}</td>')
        P.append(f'<td style="font-size:12.5px;color:var(--ink2)">{esc(CB_0812_WHY[cid])}</td>')
        P.append(f'<td style="color:var(--ink3);font-size:12.5px">' + "　/　".join(CB_0812_ALT[cid]) + "</td>")
        P.append("</tr>")

P.append("""</tbody></table>
<div class="card">
<b>这 5 张改的是同一件事</b>：原名都是「形容词 + 兵种」或「原文截取」，<b>没有动作</b>。
改后每张都有一个动词：请为（断后）、穿过（敌阵）、锁而后（焚）、致（远）、对（策）。
CB-11 换的是同一典故的下半句——「淡泊明志」与「获得法术护盾」完全脱节，「宁静致远」的「静/远」才是「外物不入」的画面。
</div>

<h2>二、全量定稿（98 张常规卡，绿底=改名）</h2>
<table>
<thead><tr><th>ID</th><th>费</th><th>原名</th><th>定稿</th><th>字</th></tr></thead>
<tbody>""")

for fac in FACTION_ORDER:
    rows = rows_by_fac[fac]
    k = sum(1 for r in rows if r[4])
    P.append(f'<tr class="fac"><td colspan="5">{esc(fac)}　（{len(rows)} 张，改名 {k} 张）</td></tr>')
    for cid, old, new, cost, chg, status, lo in rows:
        cls = ' class="chg"' if chg else (' class="der"' if status == "衍生" else "")
        P.append(f"<tr{cls}>")
        P.append(f'<td class="id">{esc(cid)}</td>')
        P.append(f'<td class="n">{cost}</td>')
        if chg:
            P.append(f'<td class="old">{esc(old)}</td>')
            extra = '<span class="tag der">衍生</span>' if status == "衍生" else ""
            P.append(f'<td class="new">{esc(new)}{extra}</td>')
        else:
            P.append(f'<td class="old" style="text-decoration:none;color:var(--ink3)">—</td>')
            P.append(f'<td class="new" style="font-weight:400;color:var(--ink2)">{esc(new)}</td>')
        bad = "warn" if (len(new) < lo or len(new) > 8) else ""
        P.append(f'<td class="n {bad}">{len(new)}</td>')
        P.append("</tr>")

P.append("""</tbody></table>
<h2>三、军备值选项牌（12 张）</h2>
<table>
<thead><tr><th>阵营</th><th>档</th><th>原名</th><th>定稿</th><th>字</th><th>卡面</th></tr></thead>
<tbody>""")
for fac, tier, old, new, chg, eff in arm_rows:
    cls = ' class="chg"' if chg else ""
    P.append(f"<tr{cls}>")
    P.append(f'<td>{esc(fac)}</td>')
    P.append(f'<td class="n">{tier}</td>')
    P.append(f'<td class="old" style="width:auto">{esc(old) if chg else "—"}</td>')
    P.append(f'<td class="new" style="width:auto">{esc(new)}</td>')
    P.append(f'<td class="n">{len(new)}</td>')
    P.append(f'<td style="font-size:12.5px;color:var(--ink2)">{esc(eff)}</td>')
    P.append("</tr>")

P.append("""</tbody></table>
<h2>四、还没收口的 8 条（你主动保留了原名，但违反你自己定的字数下限）</h2>
<table>
<thead><tr><th>ID</th><th>现名</th><th>字</th><th>下限</th><th>当时提过、你没采纳的</th></tr></thead>
<tbody>""")
for cid, name, n, why in PENDING:
    fac = cid.split("-")[0]
    facn = {"SD": "沙河王座", "GD": "苍穹神域", "CB": "赤壁", "MZ": "镜庭"}[fac]
    P.append(f'<tr><td class="id">{esc(cid)}</td><td class="new">{esc(name)}</td>'
             f'<td class="n warn">{n}</td><td class="n">{下限(facn)}</td>'
             f'<td style="color:var(--ink3);font-size:12.5px">{esc(why)}</td></tr>')
for fac, tier, name, n, why in PENDING_ARM:
    P.append(f'<tr><td class="id">{esc(fac)} {tier}档</td><td class="new">{esc(name)}</td>'
             f'<td class="n warn">{n}</td><td class="n">{下限(fac)}</td>'
             f'<td style="color:var(--ink3);font-size:12.5px">{esc(why)}</td></tr>')

P.append("""</tbody></table>
<div class="card"><b>一处疑点（已按你填的落表）</b><ul>""")
for where, name, why in DOUBT:
    P.append(f"<li><b>{esc(where)}「{esc(name)}」</b>　{esc(why)}</li>")
P.append("""</ul></div>
<div class="foot">
主表 <code>E:\\Desktop\\M-UNIVERSE'S FIGHT\\MUF-完整卡牌清单-v1.xlsx</code> 已重算（329 公式 · 0 错误）。<br>
下游同步 9 份当前有效文档共 60 处：<b>交互型效果重评 · 城邦选项牌与军备值 · 常规卡组沙河 v2 · 机制定价锚 · 沙河分析 · 沙河评估 v7 · 苍穹评估 v2 · 赤壁评估 v4 · 镜庭评估 v1</b>。<br>
未动：archive/（历史快照）、2026-09工作记录/、muf-sim/（卡表构建脚本是旧快照，改了会造成假对齐）、过程文件（提案记录须保留原名）。
</div>
</div></body></html>""")

with open(OUT, "w", encoding="utf-8") as f:
    f.write("".join(P))
print("SAVED:", OUT)
print(f"常规卡改名 {n_chg} ｜ 军备值改名 {n_arm_chg}")
