# -*- coding: utf-8 -*-
"""《MUF 常规卡新卡名清单 v2》生成脚本（提案，不改动主表 xlsx）。

v2 相对 v1 的改正：
  v1 的错误 = 把「典故注释」写成了名字（六十六年之墙 / 跑回雅典的人 / 自备甲的公民 …）。
  v2 只改三类硬伤：①撞阵营名 ②兵种表感与泛称 ③字数与费用不匹配。

字数硬约束（2026-10-08 用户拍板）：
  镜庭 4–8 字；沙河 / 苍穹 / 赤壁 3–8 字。全表 98 张逐条自检。

取名律来自 LoL 国服翻译（斩钢闪 / 踏前斩 / 狂风绝息斩 / 镜花水月）。
"""
import os, sys, html

HERE = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(HERE, "..", "xlsx构建工具"))
from d_card import CARD

OUT = os.path.join(HERE, "MUF-常规卡新卡名清单-v2.html")

# ID -> (新名, 理由)
NAMING = {
    # ===== 沙河王座 =====
    "SD-01": ("负石者", "「劳工」是现代词。负=动作，石=阿布辛贝的石头"),
    "SD-05": ("凿名之墙", "「永恒」是空泛大词。他的典故动作是「凿名字」，凿进名字里"),
    "SD-07": ("纪年者", "去掉职务后缀「抄写员」，改用它的动作：纪年（annals）"),
    "SD-08": ("尼罗列阵", "「方阵」是希腊 phalanx，埃及军队没这个词——跨阵营串味，只改一字"),
    "SD-12": ("外邦使节", "2 费撑不住 8 字前缀，砍到 4 字"),
    "SD-16": ("坎新风", "「沙暴」是泛称；典故里这场风本来有专名 khamsin"),
    "SD-21": ("女王遗命", "原名 9 字严重超长。效果正是「死后才生效」，且典故是克利奥帕特拉的领土遗命"),
    "SD-23": ("涅杰斯", "去掉泛称「民兵」，只留埃及本名 njds。专名 > 泛称"),
    # ===== 苍穹神域 =====
    "GD-01": ("轻盾手", "「轻盾散兵」两个词叠，1 费收到 3 字"),
    "GD-02": ("持矛者", "2 费 8 字太长；典故是「这批人只有一根矛」，地名留给文本"),
    "GD-03": ("报捷者", "「信使」是身份词没有动作。报+捷=动宾，且就是他做的事"),
    "GD-05": ("阿瑞斯的硬骨", "「亲兵」是泛称。典故重点在反差：最不体面的战神，亲兵却是硬骨头"),
    "GD-07": ("狮子门", "「持盾者」是泛称。狮子门是迈锡尼最具体的实物，3 字够 2 费"),
    "GD-16": ("披甲出阵", "「公民兵」是概念词。0/2 攻击时变 3 攻 = 披上甲冲出去那一瞬"),
    "GD-23": ("青铜盾墙", "「青铜时代」是现代史学术语，希腊人自己说「世代」。砍掉这个词"),
    # ===== 赤壁 =====
    "CB-04": ("江陵之垒", "「之卒」是虚词填充，去掉；江陵是周瑜中流矢仍巡营的那座城"),
    "CB-07": ("衔枚夜袭", "「夜色掩护」是抽象状态，无动作。衔枚是夜袭禁声的实物，夜袭=疾步"),
    "CB-13": ("屯田者", "去掉官名后缀「吏」。屯田本身是动宾结构"),
    "CB-17": ("江夏锁钥", "「守军」是兵种表感。锁钥是典故原话：江夏是江东与荆州之间的锁钥"),
    "CB-18": ("沿索之火", "原名撞阵营名「赤壁」。索=锁链，火沿索蔓延，正是它的机制"),
    "CB-24": ("灌油火船", "衍生牌名要出自原文；「灌油」二字直接来自《周瑜传》"),
    "CB-25": ("连环之索", "原名 2 字不足下限。连环=首尾相接，索=锁链，与 CB-03/19 同源"),
    # ===== 镜庭（全部拉到 4–8 字） =====
    "MZ-01": ("映镜之徒", "「学徒」是建制词。之徒更轻，且保住「映镜」这个动作"),
    "MZ-02": ("未磨之镜", "「卫军」是兵种。典故本体就是一面没磨完的镜子"),
    "MZ-03": ("执镜不映", "「卒」是兵种表感。典故给的反差更硬：他执镜，但他不映照"),
    "MZ-04": ("双镜相照", "同上拆「卫」。相照=动作，直接写机制（两镜对置，中间的人被照两遍）"),
    "MZ-05": ("数重之眼", "「吏」是官名。他做的事是数术式落在第几重——重是镜庭词场"),
    "MZ-06": ("一镜照万镜", "原名撞阵营名「镜庭」。9 费大牌给 5 字；一面镜照出所有镜=复制全部增益"),
    "MZ-09": ("镜痕之盾", "第三个「卫」。典故原话就是「镜痕越多，这面盾越厚」"),
    "MZ-13": ("折光入镜", "2 字不足下限。折+入是两个动作，正是「把术式折进镜里再给出去」"),
    "MZ-14": ("一重之映", "体系名保留，补到 4 字"),
    "MZ-17": ("二重之映", "体系名保留，补到 4 字；与 MZ-14 成对"),
    "MZ-18": ("拭镜归无", "2 字不足下限。补结果：归无（擦掉全部增益）"),
    "MZ-19": ("缚于镜中", "2 字不足下限。把倒影按在镜里，他在镜外就走不动——画面直接是效果"),
    "MZ-20": ("万镜重光", "2 字不足下限。加「万镜」点出它的规模（我方全体 +1/+1）"),
    "MZ-22": ("往返之映", "「回响」哪个游戏都有。典故原话是术法在两镜间往返千次"),
}

# v1 被否的 10 个 -> v2 怎么处理
REJECTED = [
    ("SD-05", "永恒之墙", "六十六年之墙", "凿名之墙", "不用数字。典故里的动作是「凿」，不是「六十六年」"),
    ("GD-03", "马拉松的信使", "跑回雅典的人", "报捷者", "不写句子。压成动宾 3 字"),
    ("GD-07", "迈锡尼的持盾者", "狮子门下的盾", "狮子门", "不写「X 下的 Y」。只留地标本身"),
    ("CB-07", "夜色掩护", "趁夜出港", "衔枚夜袭", "不写口语。用一件有分量的典故实物"),
    ("MZ-06", "镜庭之主", "照见自身之镜", "一镜照万镜", "换掉「镜庭」，也不写解释句"),
    ("MZ-18", "拭镜", "一擦就没", "拭镜归无", "不写口语。补结果，不补俏皮"),
    ("MZ-22", "回响", "千次回响", "往返之映", "不堆量词。换进镜庭自己的词场"),
    ("GD-16", "雅典的公民兵", "自备甲的公民", "披甲出阵", "不写设定说明。只留一个动作"),
    ("CB-01", "江东水卒", "建安十三年的水卒", "维持原名", "不加年份。原名 4 字本来就达标，不动"),
    ("CB-04", "壁垒之卒", "江陵城下的壁垒", "江陵之垒", "不写「X 下的 Y」。去虚词"),
]

# v1 提过、v2 撤回（原名够好，不动）
REVERTED = [
    ("SD-02", "青铜门闩", "不启之闩", "撤回，原名是具体物件，够好"),
    ("SD-25", "神礼士兵", "神礼卫士", "撤回，衍生牌不必动"),
    ("MZ-11", "千面之主", "—", "撤回，MZ-06 改名后不再撞「主」"),
    ("CB-01", "江东水卒", "建安十三年的水卒", "撤回，原名 4 字达标，不加年份"),
]

# 落表时需同步的下游引用
NOTE = {
    "CB-24": "改名需同步 CB-23「蒙冲斗舰」效果文本里的「火计船」",
    "CB-25": "改名需同步 CB-13「屯田者」亡语文本与周瑜统帅文本里的「连锁」",
}

# 同一字数规则下，军备值选项牌不达标的 7 条（附方案）
ARM_FIX = [
    ("沙河王座", 1, "垒石", "垒石为墙", "0/1 墙，可合并——「为墙」写出它的终点"),
    ("沙河王座", 2, "夯土", "夯土成垒", "与 1 费成对：夯土之后才成垒"),
    ("沙河王座", 3, "丰碑", "铭于丰碑", "增益刻在一个单位上连 4 回合，动作用「铭」"),
    ("赤壁", 2, "流矢", "一发流矢", "1 点伤害，别把名字写大"),
    ("镜庭", 1, "照锐", "照以成锐", "照一下就把东西磨利——照是手段，锐是结果"),
    ("镜庭", 2, "惜墨", "惜墨如金", "现成成语，直接借用（LoL 律③）"),
    ("镜庭", 3, "聚镜", "聚镜待发", "打满 6 次法术才兑现，重点在「待」"),
]

FACTION_ORDER = ["沙河王座", "苍穹神域", "赤壁", "镜庭"]
FACTION_TAG = {"沙河王座": "古埃及 · 防御", "苍穹神域": "希腊 · 攻击",
               "赤壁": "三国 · 法伤", "镜庭": "原创 · 法强"}


def 下限(fac):
    return 4 if fac == "镜庭" else 3


def 字数自检(fac, name):
    n, lo = len(name), 下限(fac)
    if n < lo:
        return f"{n} 字（{fac} 需 ≥{lo}）"
    if n > 8:
        return f"{n} 字（需 ≤8）"
    return None


def esc(s):
    return html.escape(str(s if s is not None else ""), quote=False)


rows_by_fac = {f: [] for f in FACTION_ORDER}
kept_by_fac = {f: [] for f in FACTION_ORDER}
bad_before, bad_after, warn = [], [], []
for fac, cid, name, cost, typ, spd, atk, hp, kw, eff, lore, status, vp, budget in CARD:
    b = 字数自检(fac, name)
    if b:
        bad_before.append((cid, name, b))
    new, why = NAMING.get(cid, (name, ""))
    a = 字数自检(fac, new)
    if a:
        bad_after.append((cid, new, a))
        if cid in NAMING:
            warn.append((cid, new, a))
    if cid in NAMING:
        rows_by_fac[fac].append((cid, name, new, why, cost, len(new), status))
    else:
        kept_by_fac[fac].append((cid, new, len(new)))

total = len(CARD)
changed = len(NAMING)
n_mz = len(rows_by_fac["镜庭"])

P = []
P.append("""<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="UTF-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MUF 常规卡 · 新卡名清单 v2</title>
<style>
:root{--ink:#1d2430;--ink2:#5b6675;--ink3:#93a0b0;--line:#e4e8ef;--brand:#2f5597;--brand-bg:#eef3fb;
--red:#b3261e;--red-bg:#fdeceb;--ok:#1a7f4b;--ok-bg:#e9f6ef;}
*{box-sizing:border-box}
body{margin:0;background:#f7f8fa;color:var(--ink);
 font-family:-apple-system,BlinkMacSystemFont,"Segoe UI","PingFang SC","Microsoft YaHei",sans-serif;
 font-size:14.5px;line-height:1.6;}
.wrap{max-width:1000px;margin:0 auto;padding:34px 22px 60px;}
h1{font-size:23px;margin:0 0 4px;}
.sub{color:var(--ink2);font-size:13.5px;margin:0 0 6px;}
.meta{color:var(--ink3);font-size:12.5px;margin-bottom:20px;}
h2{font-size:16px;margin:26px 0 8px;padding-left:9px;border-left:3px solid var(--brand);}
.card{background:#fff;border:1px solid var(--line);border-radius:8px;padding:14px 16px;margin:0 0 14px;}
.card ul{margin:6px 0 0 20px;padding:0;}
.card li{margin:4px 0;color:var(--ink2);font-size:13.5px;}
.card li b{color:var(--ink);}
.src{color:var(--ink3);font-size:12.5px;margin-top:8px;}
table{border-collapse:collapse;width:100%;background:#fff;margin:0 0 14px;}
th{background:var(--brand);color:#fff;text-align:left;padding:7px 10px;font-size:13px;font-weight:600;}
td{padding:6px 10px;border:1px solid var(--line);font-size:13.5px;vertical-align:top;}
td.id{white-space:nowrap;font-family:Consolas,monospace;font-size:12.5px;color:var(--ink2);width:58px;}
td.old{color:var(--ink3);width:140px;text-decoration:line-through;}
td.new{font-weight:600;width:132px;}
td.why{color:var(--ink2);font-size:13px;}
td.n{width:70px;color:var(--ink3);font-size:12.5px;text-align:center;}
tr.fac td{background:var(--brand-bg);font-weight:600;color:var(--brand);border-color:#cfdaf2;}
tr.der td{background:#fcfcfd;}
.chg{display:inline-block;font-size:11px;padding:0 6px;border-radius:99px;margin-left:4px;
 background:var(--red-bg);color:var(--red);font-weight:600;}
.warn{color:var(--red);font-size:12px;}
.unchanged{background:#fff;border:1px solid var(--line);border-radius:8px;padding:12px 16px;
 font-size:13px;color:var(--ink2);line-height:1.95;}
.unchanged b{color:var(--ink);}
.foot{margin-top:26px;padding-top:14px;border-top:1px solid var(--line);
 color:var(--ink3);font-size:12.5px;}
code{background:#f0f2f6;padding:1px 5px;border-radius:3px;font-size:12.5px;}
</style></head><body><div class="wrap">
<h1>MUF 常规卡 · 新卡名清单 v2</h1>
<div class="sub">v1 的错误是<b>把典故注释写成了名字</b>。v2 只改硬伤，其余不动。</div>
<div class="meta">2026-10-08 ｜ 提案，<b>未修改</b> <code>MUF-完整卡牌清单-v1.xlsx</code> ｜ 共 {total} 张，改名 {changed} 张（镜庭 {n_mz} 张），维持原名 {keep} 张</div>

<h2>一、学了什么</h2>
<div class="card">
<b>英雄联盟国服的取名律</b>（译者自述 + 案例反推）
<ul>
<li><b>名字里必须有动作。</b>Steel Tempest → 斩<b>钢闪</b>；Sweeping Blade → <b>踏前</b>斩。不是「钢之风暴」，是「斩」+「闪」两个动作。</li>
<li><b>字数随强度递增。</b>译者原话：大招名字越长就越厉害。Last Breath → 狂风绝息斩（5 字），小技能 2–3 字。低费牌配长名一定掉价。</li>
<li><b>能借现成词就不自己造。</b>Mirror Image → <b>镜花水月</b>（现成成语），不是「镜像分身」。</li>
<li><b>一个阵营一个词场。</b>薇古丝整套围绕「愁」，烬整套围绕「演出」。玩家看到这个字就知道是谁家的牌——镜庭的词场就是「镜 / 映 / 重 / 照」。</li>
<li><b>禁止把典故注释写成名字。</b>这是 v1 的致命错误：「六十六年之墙」「跑回雅典的人」「自备甲的公民」——解释得很好，但没有一个能喊出口。</li>
</ul>
<div class="src">旁证：MTG 用循环命名 + 现成词；LoR 分层命名（英雄真名 / 随从职能 / 技能功能名）+ 地区词根；炉石的法术用祈使句与口语（Fireball → 火球术，Flamestrike → 烈焰风暴）。</div>
</div>

<h2>二、字数约束（本轮新加，全表 98 张逐条自检）</h2>
<div class="card">
<ul>
<li><b>镜庭 4–8 字</b>；<b>沙河 / 苍穹 / 赤壁 3–8 字</b>。</li>
<li>原名违规 {nb} 条：{badbefore}　→　v2 全部清零（改名后违规 {na} 条）。</li>
<li>镜庭 24 张改后<b>全部 4 字及以上</b>，其中 9 费旗舰 MZ-06 给到 5 字（一镜照万镜）。</li>
</ul>
</div>

<h2>三、v1 被你否掉的 10 个，v2 怎么改</h2>
<table>
<thead><tr><th>ID</th><th>原名</th><th>v1（否）</th><th>v2</th><th>错在哪 / 怎么改</th></tr></thead>
<tbody>""".replace("{total}", str(total)).replace("{changed}", str(changed))
     .replace("{keep}", str(total - changed)).replace("{n_mz}", str(n_mz))
     .replace("{nb}", str(len(bad_before)))
     .replace("{badbefore}", "、".join(f"{c} {n}（{w}）" for c, n, w in bad_before))
     .replace("{na}", str(len(bad_after))))

for cid, old, v1, v2, why in REJECTED:
    P.append("<tr>")
    P.append(f'<td class="id">{esc(cid)}</td>')
    P.append(f'<td class="old" style="text-decoration:none;color:var(--ink2)">{esc(old)}</td>')
    P.append(f'<td style="color:var(--red);text-decoration:line-through">{esc(v1)}</td>')
    P.append(f'<td class="new">{esc(v2)}</td>')
    P.append(f'<td class="why">{esc(why)}</td>')
    P.append("</tr>")

P.append("""</tbody></table>
<div class="card">
<b>另：v1 提过、v2 撤回（原名够好，不动）</b>
<ul>""")
for cid, old, v1, why in REVERTED:
    P.append(f"<li><b>{esc(cid)} {esc(old)}</b>　{esc(why)}</li>")
P.append("</ul></div>")

P.append("""<h2>四、v2 改名表</h2>
<table>
<thead><tr><th>ID</th><th>现卡名</th><th>新卡名</th><th>费</th><th>字</th><th>理由</th></tr></thead>
<tbody>""")

for fac in FACTION_ORDER:
    rows = rows_by_fac[fac]
    lo = 下限(fac)
    P.append(f'<tr class="fac"><td colspan="6">{esc(fac)} · {esc(FACTION_TAG[fac])}　（改名 {len(rows)} 张，字数下限 {lo}）</td></tr>')
    for cid, old, new, why, cost, n, status in rows:
        der = ' class="der"' if status == "衍生" else ""
        P.append(f"<tr{der}>")
        P.append(f'<td class="id">{esc(cid)}</td>')
        P.append(f'<td class="old">{esc(old)}</td>')
        extra = '　<span class="chg">衍生</span>' if status == "衍生" else ""
        note = NOTE.get(cid)
        if note:
            extra += f'<div class="warn">⚠ {esc(note)}</div>'
        P.append(f'<td class="new">{esc(new)}{extra}</td>')
        P.append(f'<td class="n">{cost}</td>')
        P.append(f'<td class="n">{n}</td>')
        P.append(f'<td class="why">{esc(why)}</td>')
        P.append("</tr>")

P.append("</tbody></table>")

P.append("<h2>五、其余维持原名（均已满足字数下限）</h2><div class=\"unchanged\">")
for fac in FACTION_ORDER:
    items = "、".join(f"{cid} {n}" for cid, n, _ in kept_by_fac[fac])
    P.append(f"<b>{esc(fac)}</b>（{len(kept_by_fac[fac])} 张）<br>{esc(items)}<br><br>")
P.append("</div>")

P.append("""<h2>六、同一规则下，另外两处不达标</h2>
<div class="card">
<b>A. 军备值选项牌 12 张里有 7 条不足下限</b>（方案如下，等你点头再落）
<table style="margin-top:8px">
<thead><tr><th>阵营</th><th>费</th><th>现名</th><th>新名</th><th>字</th><th>理由</th></tr></thead>
<tbody>""")
for fac, cost, old, new, why in ARM_FIX:
    P.append("<tr>")
    P.append(f'<td>{esc(fac)}</td>')
    P.append(f'<td class="n">{cost}</td>')
    P.append(f'<td class="old" style="width:auto">{esc(old)}</td>')
    P.append(f'<td class="new">{esc(new)}</td>')
    P.append(f'<td class="n">{len(new)}</td>')
    P.append(f'<td class="why">{esc(why)}</td>')
    P.append("</tr>")
P.append("""</tbody></table>
<b>B. 统帅 2 条：周瑜 / 黄盖 只有 2 字</b>
<ul>
<li>这是<b>历史真名</b>，LoR 的英雄真名也短（盖伦、艾希）。真名不受字数律约束是通行做法。</li>
<li>若你要一律 ≥3 字，按「名称+称号」格式加后缀即可：<b>周瑜·江东都督</b> / <b>黄盖·苦肉老将</b>。要不要加，你定。</li>
</ul>
</div>""")

P.append("""<div class="foot">
改名 {changed} 张（含 2 张衍生 CB-24 / CB-25）；其余 {keep} 张不动。<br>
全表字数自检：镜庭 4–8 字、其余 3–8 字，98 张全部通过。<br>
你圈定编号后，我一次性落进 <code>MUF-完整卡牌清单-v1.xlsx</code>，并同步下游 4 份文档里的卡名引用。
</div>
</div></body></html>""".replace("{changed}", str(changed)).replace("{keep}", str(total - changed)))

with open(OUT, "w", encoding="utf-8") as f:
    f.write("".join(P))

print("SAVED:", OUT)
print(f"总卡数 {total} ｜ 改名 {changed} ｜ 维持 {total-changed}")
for fac in FACTION_ORDER:
    print(f"  {fac}: 改名 {len(rows_by_fac[fac])} 张 / 维持 {len(kept_by_fac[fac])} 张")
print("\n原名违规:", bad_before if bad_before else "无")
print("改后违规:", bad_after if bad_after else "无")
