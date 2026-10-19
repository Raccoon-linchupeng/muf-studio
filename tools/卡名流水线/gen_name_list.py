# -*- coding: utf-8 -*-
"""生成《MUF-常规卡新卡名清单》HTML（提案，不改动主表 xlsx）。
改名表在 NAMING 里维护：ID -> (新名, 一句话理由)。跑一次即出 HTML。
"""
import os, sys, html

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "xlsx构建工具"))
from d_card import CARD

OUT = os.path.join(HERE, "MUF-常规卡新卡名清单-v1.html")

# ID -> (新名, 理由)
NAMING = {
    # 沙河王座
    "SD-01": ("负石者", "去掉身份词，换成动作（为阿布辛贝负石）"),
    "SD-02": ("不启之闩", "从一件物件变成一种状态，贴它的耐久定位"),
    "SD-05": ("六十六年之墙", "用典故里的具体数字替代空泛的「永恒」"),
    "SD-07": ("年鉴执笔者", "去掉泛化的职务后缀"),
    "SD-08": ("尼罗河盾列", "「方阵」是希腊 phalanx，属外来词"),
    "SD-11": ("王室译吏", "呼应设定「唯一学会埃及语的托勒密」"),
    "SD-12": ("外邦使节", "去掉过长的地名前缀"),
    "SD-16": ("坎新风", "典故里本来就叫 khamsin，专名比「沙暴」具体"),
    "SD-23": ("涅杰斯的自由民", "「民兵」是泛称；设定是中王国自由民阶层"),
    "SD-25": ("神礼卫士", "衍生牌，功能名可以短，但「卫士」更像牌名"),
    # 苍穹神域
    "GD-01": ("轻盾手", "收成兵种名的最短形式"),
    "GD-03": ("跑回雅典的人", "把职务换成典故里最有画面的一刻"),
    "GD-05": ("阿瑞斯的旗手", "保留专名，换掉泛称后缀"),
    "GD-07": ("狮子门下的盾", "用典故里的具体地标（狮子门）替代通用「持盾者」"),
    "GD-16": ("自备甲的公民", "设定重点是「自备装备」，写进名字"),
    "GD-23": ("青铜世代的盾墙", "赫西俄德用的是「世代」，不是现代史学的「时代」"),
    # 赤壁
    "CB-01": ("建安十三年的水卒", "把时间锚进名字，立刻有史感"),
    "CB-04": ("江陵城下的壁垒", "用具体战场（周瑜攻江陵）替代通用「壁垒」"),
    "CB-07": ("趁夜出港", "从战术名词换成动作"),
    "CB-13": ("理民之吏", "呼应陈寿定评「理民之干，优于将略」"),
    "CB-17": ("江夏的锁钥", "用典故里的比喻替代「守军」"),
    "CB-18": ("连环船的火", "原名与阵营名「赤壁」撞车；改名后指向火势的真来源"),
    "CB-24": ("灌油火船", "「灌油」直接来自《周瑜传》原文"),
    # 镜庭
    "MZ-01": ("初磨镜的人", "去掉学徒建制感，给出动作"),
    "MZ-02": ("半磨之镜", "用它的独有设定：一面没磨完的镜子"),
    "MZ-03": ("不映照的人", "直接写定位——他不映照，只站着"),
    "MZ-04": ("对置之镜", "把机制画面（两镜对置）放进名字"),
    "MZ-05": ("只看不施的人", "同 MZ-03，写它「只看不施术」"),
    "MZ-06": ("照见自身之镜", "原名与阵营名「镜庭」撞车"),
    "MZ-18": ("一擦就没", "单字动词太空；用典故口语，也和「磨镜去尘」拉开距离"),
    "MZ-22": ("千次回响", "「回响」太泛，补上典故的「往返千次」"),
}

NOTE = {"CB-24": "改名需同步 CB-23「蒙冲斗舰」效果文本里的「火计船」"}

FACTION_ORDER = ["沙河王座", "苍穹神域", "赤壁", "镜庭"]
FACTION_TAG = {"沙河王座": "古埃及 · 防御", "苍穹神域": "希腊 · 攻击",
               "赤壁": "三国 · 法伤", "镜庭": "原创 · 法强"}

rows_by_fac = {f: [] for f in FACTION_ORDER}
for fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status, vp, budget in CARD:
    new, why = NAMING.get(cid, (name, ""))
    rows_by_fac[fac].append((cid, name, new, why, status, typ))

total = len(CARD)
changed = len([c for c in NAMING if True])

def esc(s):
    return html.escape(str(s if s is not None else ""), quote=False)

parts = []
parts.append("""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MUF 常规卡 · 新卡名清单 v1（提案）</title>
<style>
:root{--ink:#1d2430;--ink2:#5b6675;--ink3:#93a0b0;--line:#e4e8ef;--brand:#2f5597;--brand-bg:#eef3fb;}
*{box-sizing:border-box}
body{margin:0;background:#f7f8fa;color:var(--ink);
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
 font-size:14.5px;line-height:1.6;}
.wrap{max-width:980px;margin:0 auto;padding:36px 22px 60px;}
h1{font-size:23px;margin:0 0 4px;}
.meta{color:var(--ink3);font-size:12.5px;margin-bottom:18px;}
.rules{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 16px;margin:0 0 18px;
 font-size:13.5px;color:var(--ink2);}
.rules b{color:var(--ink);}
.rules ul{margin:6px 0 0 20px;padding:0;}
.rules li{margin:3px 0;}
table{border-collapse:collapse;width:100%;background:#fff;margin:0 0 16px;}
th{background:var(--brand);color:#fff;text-align:left;padding:7px 10px;font-size:13px;font-weight:600;}
td{padding:6px 10px;border:1px solid var(--line);font-size:13.5px;vertical-align:top;}
td.id{white-space:nowrap;font-family:Consolas,monospace;font-size:12.5px;color:var(--ink2);width:62px;}
td.old{color:var(--ink3);width:150px;}
td.old.changed{text-decoration:line-through;}
td.new{font-weight:600;width:150px;}
td.new.same{font-weight:400;color:var(--ink3);}
td.why{color:var(--ink2);font-size:13px;}
tr.fac td{background:var(--brand-bg);font-weight:600;color:var(--brand);border-color:#cfdaf2;}
tr.der td{background:#fcfcfd;}
.chg{display:inline-block;font-size:11px;padding:0 6px;border-radius:99px;margin-left:4px;
 background:#fdeceb;color:#b3261e;font-weight:600;}
.foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--line);
 color:var(--ink3);font-size:12.5px;}
</style></head><body><div class="wrap">
<h1>MUF 常规卡 · 新卡名清单 v1</h1>
<div class="meta">2026-10-08 ｜ 提案，<b>未修改</b> <code>MUF-完整卡牌清单-v1.xlsx</code> ｜ 共 {total} 张（含 3 张衍生），改名 {changed} 张</div>
<div class="rules">
<b>三条规则</b>
<ul>
<li>名字里放一个<b>动作</b>或一处<b>反差</b>，不写纯身份（负石者 / 不映照的人）。</li>
<li>能用<b>专有名物</b>就不写泛称（坎新风 → 不用「沙暴」；狮子门下的盾 → 不用「持盾者」）。</li>
<li><b>不与阵营名重叠</b>：赤壁的火势、镜庭之主 都撞了阵营名。</li>
</ul>
</div>
<table>
<thead><tr><th>ID</th><th>现卡名</th><th>新卡名</th><th>理由（仅改名行）</th></tr></thead>
<tbody>""".replace("{total}", str(total)).replace("{changed}", str(changed)))

for fac in FACTION_ORDER:
    rows = rows_by_fac[fac]
    n_chg = sum(1 for r in rows if r[1] != r[2])
    parts.append(
        f'<tr class="fac"><td colspan="4">{esc(fac)} · {esc(FACTION_TAG[fac])}'
        f'　（{len(rows)} 张，改名 {n_chg} 张）</td></tr>')
    for cid, old, new, why, status, typ in rows:
        is_chg = old != new
        der = ' class="der"' if status == "衍生" else ""
        parts.append(f"<tr{der}>")
        parts.append(f'<td class="id">{esc(cid)}</td>')
        parts.append(f'<td class="old{" changed" if is_chg else ""}">{esc(old)}</td>')
        if is_chg:
            extra = f'<span class="chg">改</span>'
            note = NOTE.get(cid)
            if note:
                extra += f'<div style="color:#b3261e;font-size:12px;margin-top:2px">⚠ {esc(note)}</div>'
            parts.append(f'<td class="new">{esc(new)}{extra}</td>')
            parts.append(f'<td class="why">{esc(why)}</td>')
        else:
            parts.append('<td class="new same">不变</td>')
            parts.append('<td class="why"></td>')
        parts.append("</tr>")

parts.append("""</tbody></table>
<div class="foot">
改名 31 张，其余 67 张维持原名（表中标「不变」）。<br>
衍生牌 3 张：SD-25 神礼士兵（改名）、CB-24 火计船（改名，需同步 CB-23 文本）、CB-25 连锁（不变）。<br>
确认后告诉我编号，我一次性落表并同步下游文档。
</div>
</div></body></html>""")

with open(OUT, "w", encoding="utf-8") as f:
    f.write("".join(parts))
print("SAVED:", OUT)
print("总卡数:", total, "｜改名数:", len(NAMING))
for fac in FACTION_ORDER:
    rows = rows_by_fac[fac]
    print(f"  {fac}: {len(rows)} 张，改名 {sum(1 for r in rows if r[1] != r[2])} 张")
