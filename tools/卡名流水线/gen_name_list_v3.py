# -*- coding: utf-8 -*-
"""《MUF 卡名·类型辨识度重命名提案 v3》生成脚本（提案，不改动主表 xlsx）。

为什么有 v3：
  v1 = 撞阵营名 / 兵种表感与泛称 / 字数；
  v2 = 按 LoL 取名律重做（36 条）；
  第三轮（v3）= 用户 2026-10-12 给的新判据 —— 「单位的卡名不像个单位，法术的卡名不像个法术」。
     v1/v2 都在改「好不好听 / 合不合律」，没有一轮按「牌面类型」过滤过。
     v2 甚至把律①「名字里必须有动作」推到极端，反而造出了动作名挂在单位上
     （CB-08 请为断后 = 一整句话；SD-18 索贝克的撕咬 = 一记咬）。

v3 判据（读法测试）：
  · 单位牌 → 名字要能填进「我打出 ___ 上场」：得是站得住的东西（人 / 兵 / 兽 / 器 / 阵）。
  · 法术牌 → 名字要能填进「我施放 ___」：得是发生的事（动作 / 事件 / 仪式 / 打击）。

沿用 v2 的硬约束与取名律（见 gen_name_list_v2.py），本脚本不重述。
不重复推的：用户已两轮拍板保留的，以及 v2 被他挑回 v1 的四张（SD-08 / SD-11 / GD-05 / GD-23）。

用法：python gen_name_list_v3.py     （只写 HTML，不动主表）
"""
import os
import sys
import html
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

OUT = os.path.join(ROOT, "过程记录", "MUF-卡名类型辨识度重命名提案-v3-20261012.html")
XLSX = os.path.join(ROOT, "MUF-完整卡牌清单-v1.xlsx")

# ===========================================================================
# 提案表
#   gid: A = 单位名不像单位 ｜ B = 法术名不像法术 ｜ C = 顺手发现（非辨识度问题）
#   rec = 我推荐的那个下标；keep = 我建议保留原名（opts 仍列，供他否定我的判断）
# ===========================================================================
PROP = [
    dict(gid="A", id="SD-18", fac="沙河王座", typ="单位", cost=6, body="6/5 · 疾步",
         cur="索贝克的撕咬",
         why="「撕咬」是**动作**。全表最凶的进攻单位之一（6 费 6/5 疾步），名字读起来却像一张伤害法术／技能。",
         opts=["索贝克的神鳄", "鳄神索贝克", "鳄口索贝克"], rec=0,
         note="保留「索贝克」这个专名，只把动作换成实体。律④：沙河的词场是河 / 石 / 鳄 / 太阳。"),
    dict(gid="A", id="SD-24", fac="沙河王座", typ="单位", cost=8, body="4/4 · 法术护盾 ×1",
         cur="太阳船的夜行",
         why="「夜行」是**事件**（太阳神每夜穿越冥界的航程）。8 费的大单位，名字读起来像一张召唤法术。",
         opts=["夜航的太阳船", "太阳船的夜航者", "拉神的夜航船"], rec=0,
         note="① 保住典故本体（船）② 改成人 ③ 把神名提到前面。"),
    dict(gid="A", id="SD-10", fac="沙河王座", typ="单位", cost=6, body="2/5",
         cur="米坦尼的战利品",
         why="「战利品」是**物**，不是战士。而它的机制恰恰是「格挡时 +3/+3」——越挡越硬的一块盾。",
         opts=["米坦尼的降卒", "米坦尼的贡卒", "负重而归者"], rec=0,
         note="⚠️ 中优先：若你觉得「一堆战利品堆成的壁垒」能自圆其说，保留原名也说得通。"),
    dict(gid="A", id="CB-08", fac="赤壁", typ="单位", cost=3, body="4/2 · 疾步",
         cur="请为断后",
         why="**一整个句子**（请让我来断后）。上一轮你把它从「断后的老卒」改成它，理由是「要主语+动作」——\n"
             "但结果是句子没有落成实体，现在读起来像一张指令法术。",
         opts=["殿后之卒", "三世老兵", "断后老兵"], rec=0,
         note="① 既是兵种、又含动作（殿后），避开上一轮「形容词+兵种」的坑 ② 走专名 ③ 折中。"),
    dict(gid="A", id="GD-22", fac="苍穹神域", typ="单位", cost=2, body="0/3",
         cur="橄榄与葡萄",
         why="两样**物产并列**。亡语是给手牌里攻≥8 的单位牌降价（等于供养英雄），但它本身读起来像资源／法术。",
         opts=["橄榄园的农人", "献食的老农", "献果的农人"], rec=0,
         note="保住「橄榄」这个专名，落成一个具体的人。"),
    dict(gid="A", id="GD-19", fac="苍穹神域", typ="单位", cost=1, body="2/2 · 无法行动",
         cur="阿喀琉斯的盔甲",
         why="**装备名**挂在一张单位牌上，第一眼会被当成装备／法术。",
         opts=["披甲的侍从", "持甲从者", "（保留原名）"], rec=2, keep=True,
         note="⭐ **我建议保留原名** —— 这是全表唯一「名字在解释机制」的单位：甲不会动 →【无法行动】→ 被阿喀琉斯击杀并吞掉身材。\n"
              "改成人物，反而会让【无法行动】变得莫名其妙。列在这里只是把选择权交给你。"),
    dict(gid="B", id="GD-24", fac="苍穹神域", typ="法术", cost=3, body="同步",
         cur="看不见的盔甲",
         why="**装备名**，而它是一张**纯粹的伤害法术**（打 2 点；目标若带法术护盾则打 3 次 2 点 = 专职拆盾）。名字与机制完全脱节。",
         opts=["无形之击", "碎甲之矛", "穿甲之锋"], rec=0,
         note="⭐ 本组最该改的一张。三个方案都直接给出「这一击是干什么的」。"),
    dict(gid="B", id="GD-20", fac="苍穹神域", typ="法术", cost=3, body="瞬时",
         cur="美杜莎的首级",
         why="**道具名**（一颗首级），而它是「把 1 个敌方非统帅单位攻击力降为 3，并在手牌里生成 1 张同名」的法术——读起来像神器卡。",
         opts=["美杜莎的凝视", "石化的睨视", "蛇发之睨"], rec=0,
         note="「首级」是名词，「凝视」是动作；典故一个字没丢。"),
    dict(gid="B", id="CB-11", fac="赤壁", typ="法术", cost=2, body="同步",
         cur="宁静致远",
         why="**修身格言**（心境／状态）。上一轮用同一句《诫子书》的下半句顶替，但「静 / 远」是状态，不是动作——\n"
             "这张牌实际是给 1 个我方单位 1 层**法术护盾**。",
         opts=["外物不入", "八阵之护", "止水不惊"], rec=0,
         note="② 是上一轮你自己给的备选（d_final.py 的 CB_0812_ALT 里就有「八阵之护」「静水不惊」），可以直接取用。"),
    dict(gid="B", id="CB-14", fac="赤壁", typ="法术", cost=5, body="行动",
         cur="开诚布公",
         why="**态度／性格词**（为人坦率），而它是「使手牌中所有法术牌费用 −1」。名字读起来像性格标签。",
         opts=["锦囊之计", "授以锦囊", "案上献策"], rec=0,
         note="借现成词（律③：锦囊妙计）。"),
    dict(gid="B", id="CB-15", fac="赤壁", typ="法术", cost=5, body="行动",
         cur="北伐的锋矢",
         why="**阵型／器物**（锋矢阵），而它是「对 1 个敌方单位造成 1 点伤害，共 5 次」的连击法术。",
         opts=["矢下如雨", "连弩齐射", "五出祁山"], rec=0,
         note="③ 含「五」呼应 5 段伤害，但把机制数字写进名字可能算元信息，所以我把它放最后。"),
    dict(gid="B", id="CB-22", fac="赤壁", typ="法术", cost=3, body="行动",
         cur="出师表",
         why="**文书名**（一篇表）。「上表」本身算一个动作，读法上勉强能过，所以只算轻症。",
         opts=["拜表出师", "临表涕零", "（保留原名）"], rec=2, keep=True,
         note="⚠️ 低优先。全库没有任何卡引用「出师表」，改名零成本；但它同时也是这张牌最漂亮的现成词（律③）。"),
    dict(gid="B", id="MZ-23", fac="镜庭", typ="法术", cost=5, body="行动",
         cur="累世之明",
         why="**抽象名词**（累世积累的光 / 智慧），读起来像状态／资源；而它是「指定 1 个我方场上统帅，在手牌生成 1 张该统帅牌」。",
         opts=["重照其人", "以镜留人", "照留其形"], rec=0,
         note="镜庭词场（镜 / 映 / 重 / 照）三个方案都带「照」。"),
    dict(gid="C", id="ARM-SD-1", fac="沙河王座", typ="军备值 1 档", cost="1 军备值", body="0/1 基石",
         cur="建业基石",
         why="⭐ **跨文明串味**：「建业」是**孙吴都城（今南京）**，出现在古埃及阵营的军备牌上。\n"
             "（这条 2026-10-08 就留在 d_final.py 的「疑点」里，一直没定。）",
         opts=["砌石为基", "垒石为基", "奠基之石"], rec=0,
         note="推荐理由：改完能和另两档**同构** —— 砌石为基 / 夯土成垒 / 铭于丰碑（都是「动·宾·成·果」四字）。"),
    dict(gid="C", id="GD-25", fac="苍穹神域", typ="法术（衍生）", cost=1, body="瞬时",
         cur="升格",
         why="**2 字**（沙/苍/赤 需 ≥3）＋ **抽象机制词**直接当卡名（「升格」是规则用语，不是画面）。",
         opts=["跻身神列", "跃入神列", "提格为神"], rec=0,
         note="⚠️ 改名要同步 **GC-02 赫拉克勒斯 Lv1**：在手牌中生成 1 张法术牌「升格」。"),
    dict(gid="C", id="CB-26", fac="赤壁", typ="法术（衍生）", cost=1, body="行动",
         cur="观星",
         why="**2 字**（低于 3 字下限）。类型辨识度本身没问题（天象＝事件），只有字数。",
         opts=["夜观天象", "仰观星象"], rec=0,
         note="⚠️ 改名要同步 **CC-03 诸葛亮 Lv1**：从「观星」或「陨星」中选择 1 张加入手牌。"),
    dict(gid="C", id="CB-27", fac="赤壁", typ="法术（衍生）", cost=5, body="行动",
         cur="陨星",
         why="**2 字**（低于 3 字下限）。同上，只有字数问题。",
         opts=["天降陨星", "星陨如雨"], rec=0,
         note="⚠️ 改名要同步 **CC-03 诸葛亮 Lv1/Lv2/Lv3** 共 3 处 + CB-22「出师表」效果文本。"),
    dict(gid="C", id="SD-26", fac="沙河王座", typ="单位（衍生）", cost=4, body="4/4",
         cur="战车",
         why="**2 字**（低于 3 字下限）。单位辨识度没问题（是件实物），只有字数。",
         opts=["法老战车", "双马战车"], rec=0,
         note="⚠️ 改名要同步 **CH-02 图特摩斯三世 Lv2**：立即召唤 1 个战车（出现 2 次）。"),
]

# 用户已两轮拍板保留、我明确不动
NO_TOUCH = [
    ("SD-05", "永恒之墙", "v1「六十六年之墙」被否、v2「凿名之墙」未取，你两次选了原名"),
    ("SD-06", "隘道急行", "动作名挂在法术上，读法正确"),
    ("CB-04", "江陵之垒", "「垒」是工事，但它是防御单位，你已保留"),
    ("CB-13", "屯田吏", "官职名＝人物，单位感成立"),
    ("CB-17", "江夏守军", "兵种，成立"),
    ("MZ-06", "镜庭之主", "撞阵营名（v1 已否），你已保留"),
    ("SD-08", "尼罗河盾列", "v2 你挑回了 v1"),
    ("SD-11", "王室译吏", "v2 你挑回了 v1"),
    ("GD-05", "阿瑞斯的旗手", "v2 你挑回了 v1"),
    ("GD-23", "青铜世代的盾墙", "v2 你挑回了 v1"),
]

# 字数不达标、但用户已知情保留（沿用 d_final.PENDING，不在本轮重议）
KNOWN_PENDING = [
    ("SD-12", "亚历山大里亚的使节", "9 字，超 8 上限"),
    ("CB-25", "连锁", "2 字，低于 3 下限（衍生法术）"),
    ("MZ-02", "镜卫军", "3 字，镜庭需 ≥4"),
    ("MZ-03", "执镜卒", "3 字，镜庭需 ≥4"),
    ("MZ-14", "一重映", "3 字，镜庭需 ≥4（体系名）"),
    ("MZ-17", "二重映", "3 字，镜庭需 ≥4（体系名）"),
    ("ARM-CB-2", "流矢（赤壁 2 档）", "2 字，低于下限"),
]


# =========================== 读数据 + 自检 ===========================
def load():
    import openpyxl
    wb = openpyxl.load_workbook(XLSX, data_only=True)
    cards = []
    for r in wb["常规卡"].iter_rows(min_row=2, values_only=True):
        if r[1]:
            cards.append(dict(fac=r[0], id=r[1], name=r[2], cost=r[3], typ=r[4]))
    other = []
    for sh in ("统帅", "军备值选项", "技能与关键词"):
        for r in wb[sh].iter_rows(min_row=2, values_only=True):
            for v in r:
                if isinstance(v, str):
                    other.append(v)
    return cards, other


CARDS, OTHER = load()

EXTRA_RESERVED = [
    "拉美西斯二世", "图特摩斯三世", "克利奥帕特拉七世", "阿喀琉斯", "赫拉克勒斯", "珀尔修斯",
    "周瑜", "黄盖", "诸葛亮", "千镜织华", "映心照法", "镜外无名",
    "火攻", "呼唤你的名字", "天赐神力", "织镜", "疾步", "不屈", "法术护盾", "决斗", "无双",
    "无法行动", "锁链", "基石", "建业基石", "夯土成垒", "铭于丰碑", "竞技场新秀", "英雄礼赞",
    "功业加身", "巡哨舟", "流矢", "连环计", "照以成锐", "惜墨如金", "远见之镜",
]
RESERVED = set(c["name"] for c in CARDS) | set(EXTRA_RESERVED)

issues = []
n_opts = 0
for p in PROP:
    lo = 4 if p["fac"] == "镜庭" else 3
    for o in p["opts"]:
        if o.startswith("（"):
            continue
        n_opts += 1
        n = len(o)
        if n < lo or n > 8:
            issues.append("%s 提案「%s」= %d 字（%s 需 %d-8）" % (p["id"], o, n, p["fac"], lo))
        if o in RESERVED and o != p["cur"]:
            issues.append("%s 提案「%s」撞已有卡名 / 关键词 / 统帅名" % (p["id"], o))

_all = [o for p in PROP for o in p["opts"] if not o.startswith("（")]
if len(set(_all)) != len(_all):
    issues.append("本轮提案内部有重名")


def e(s):
    return html.escape(str(s if s is not None else ""), quote=False)


def md(s):
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", e(s).replace("\n", "<br>"))


# =========================== 拼 HTML 片段 ===========================
GROUP_TITLE = {
    "A": "A 组 · 单位牌的名字<b>不像个单位</b>",
    "B": "B 组 · 法术牌的名字<b>不像个法术</b>",
    "C": "C 组 · 顺手发现（不是类型辨识度问题，但既然在改就一起定）",
}

touched = set(p["id"] for p in PROP)
rows = []
for gid in ("A", "B", "C"):
    rows.append('<h2 class="grp">%s</h2>' % GROUP_TITLE[gid])
    rows.append('<table class="card"><thead><tr>'
                '<th>ID</th><th>阵营 / 类型</th><th>现在的名字</th><th>问题</th>'
                '<th>我的提案（点选一个）</th><th>说明 / 落表要同步的</th></tr></thead><tbody>')
    for p in PROP:
        if p["gid"] != gid:
            continue
        opts_html = []
        for i, o in enumerate(p["opts"]):
            star = ' <span class="star">推荐</span>' if i == p["rec"] else ""
            opts_html.append(
                '<label class="opt"><input type="radio" name="%s" value="%s"%s>'
                '<span>%s</span>%s</label>'
                % (e(p["id"]), e(o), " checked" if i == p["rec"] else "", e(o), star))
        rows.append(
            '<tr><td class="id">%s</td>'
            '<td>%s<br><span class="dim">%s</span></td>'
            '<td class="cur">%s<br><span class="dim">%s 费 · %s</span></td>'
            '<td class="why">%s</td>'
            '<td class="opts">%s</td>'
            '<td class="note">%s</td></tr>'
            % (e(p["id"]), e(p["fac"]), e(p["typ"]), e(p["cur"]), e(p["cost"]), e(p["body"]),
               md(p["why"]), "".join(opts_html), md(p["note"])))
    rows.append("</tbody></table>")
ROWS = "".join(rows)

by_fac = {}
for c in CARDS:
    if c["id"] in touched:
        continue
    by_fac.setdefault(c["fac"], []).append("%s %s" % (c["id"], c["name"]))
PASS_HTML = "".join(
    "<p><b>%s</b>（%d 张）：<span class='dim'>%s</span></p>"
    % (e(f), len(by_fac.get(f, [])), e(" · ".join(by_fac.get(f, []))))
    for f in ("沙河王座", "苍穹神域", "赤壁", "镜庭"))
N_PASS = sum(len(v) for v in by_fac.values())

NOTOUCH = "".join("<li><code>%s</code> <b>%s</b> —— %s</li>" % (e(i), e(n), md(w)) for i, n, w in NO_TOUCH)
PENDING = "".join("<li><code>%s</code> <b>%s</b> —— %s</li>" % (e(i), e(n), md(w)) for i, n, w in KNOWN_PENDING)

if issues:
    ISSUES = "<ul class='bad'>" + "".join("<li>%s</li>" % e(x) for x in issues) + "</ul>"
else:
    ISSUES = ("<p class='ok'>OK —— 本轮 %d 个提案名全部通过「字数 3-8（镜庭 4-8）」"
              "＋「不与任何已有卡名 / 关键词 / 统帅名撞名」自检。</p>" % n_opts)

# =========================== HTML ===========================
HTML = """<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>MUF 卡名 · 类型辨识度重命名提案 v3（2026-10-12）</title>
<style>
  :root{--bg:#f7f8fa;--fg:#1c1f23;--dim:#6b7280;--line:#e3e6ea;--card:#fff;
        --blue:#1565c0;--bluebg:#eaf1fb;--amber:#a16207;--amberbg:#fff7e6;
        --green:#1b7f4b;--greenbg:#eaf7f0;--red:#c62828;}
  *{box-sizing:border-box}
  body{margin:0;background:var(--bg);color:var(--fg);
       font:15px/1.7 -apple-system,"Segoe UI","Microsoft YaHei",sans-serif}
  .wrap{max-width:1240px;margin:0 auto;padding:28px 22px 80px}
  h1{font-size:26px;margin:0 0 6px}
  .sub{color:var(--dim);font-size:13.5px;margin-bottom:22px}
  h2{font-size:19px;margin:34px 0 12px;padding-left:11px;border-left:5px solid var(--blue)}
  h2.grp{margin-top:38px}
  .box{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:16px 18px;margin:14px 0}
  .box.test{border-left:5px solid var(--blue);background:var(--bluebg)}
  .box.warn{border-left:5px solid var(--amber);background:var(--amberbg)}
  .box.ok{border-left:5px solid var(--green);background:var(--greenbg)}
  table{border-collapse:collapse;width:100%;background:var(--card);
        border:1px solid var(--line);border-radius:10px;overflow:hidden;font-size:13.6px}
  th,td{border-bottom:1px solid var(--line);padding:9px 11px;text-align:left;vertical-align:top}
  th{background:#eef1f5;font-weight:600;font-size:12.5px;color:#374151;white-space:nowrap}
  tbody tr:last-child td{border-bottom:none}
  td.id{font-family:Consolas,monospace;font-weight:700;color:var(--blue);white-space:nowrap}
  td.cur{font-weight:600;white-space:nowrap}
  td.why{max-width:300px;color:#374151}
  td.opts{min-width:210px}
  td.note{max-width:280px;color:var(--dim);font-size:12.8px}
  .dim{color:var(--dim);font-weight:400;font-size:12.4px}
  .opt{display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer}
  .opt input{margin:0;accent-color:var(--blue);cursor:pointer}
  .opt span{font-weight:600}
  .star{background:#dbeafe;color:#1e40af;border-radius:4px;font-size:11px;padding:0 5px;font-weight:600}
  .ok{color:var(--green);margin:6px 0}
  .bad{color:var(--red);margin:6px 0}
  ul{margin:8px 0;padding-left:22px}
  li{margin:4px 0}
  code{background:#eef1f5;border-radius:4px;padding:1px 5px;font-size:12.6px}
  #sum{margin-top:16px;font-family:Consolas,monospace;font-size:13px;white-space:pre-wrap;
       background:#1c1f23;color:#e6edf3;border-radius:10px;padding:14px 16px;min-height:80px}
  .btns{margin-top:10px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}
  button{background:var(--blue);color:#fff;border:none;border-radius:8px;padding:9px 16px;
         font-size:14px;font-weight:600;cursor:pointer}
  button.ghost{background:#fff;color:var(--blue);border:1px solid var(--blue)}
  .tip{color:var(--dim);font-size:12.8px}
</style></head><body><div class="wrap">

<h1>MUF 卡名 · 类型辨识度重命名提案 v3</h1>
<div class="sub">2026-10-12 ｜ 起因：你说的「<b>一部分卡牌，单位的卡名不像个单位，法术的卡名不像个法术</b>」<br>
覆盖范围：常规卡 <b>103</b> 张 ＋ 军备值选项 <b>12</b> 张 ＋ 统帅 <b>12</b> 人 ＋ 命名技能 <b>4</b> 条 —— 逐条过读法测试</div>

<div class="box test">
  <b>本轮判据（读法测试）</b><br>
  · <b>单位牌</b> → 名字要能填进「我打出 <u>___</u> 上场」。它得是个<b>站得住的东西</b>：人 / 兵 / 兽 / 器 / 阵型。<br>
  · <b>法术牌</b> → 名字要能填进「我施放 <u>___</u>」。它得是件<b>发生的事</b>：动作 / 事件 / 仪式 / 打击。<br>
  <div class="tip" style="margin-top:8px">为什么前两轮没抓到：v1/v2 都在改「撞不撞阵营名 / 兵种表感 / 字数 / 有没有动作」，
  <b>没有一轮按牌面类型过滤过</b>。v2 甚至把律①「名字里必须有动作」推到极端，反而造出了
  <b>动作名挂在单位上</b>（CB-08「请为断后」＝一整句话；SD-18「索贝克的撕咬」＝一记咬）。</div>
</div>

<div class="box warn">
  <b>我没动的（先给全貌，免得你以为我漏了）</b>
  <ul>__NOTOUCH__</ul>
  <b>字数不达标、但你已知情保留的（沿用 d_final.py 的 PENDING，不在本轮重议）</b>
  <ul>__PENDING__</ul>
</div>

__ROWS__

<div class="box ok">
  <b>全库逐条体检：剩下的 __NPASS__ 张「通过」（名字与牌面类型对得上，我一概没动）</b>
  __PASS__
  <div class="tip">说明：命名技能「火攻 / 呼唤你的名字 / 天赐神力 / 织镜」全是动作或专名；12 位统帅用历史真名（豁免）；<br>
  4 组军备值里除上面点名的「建业基石」「流矢」外，其余 10 档读法都成立。</div>
</div>

<h2>自检</h2>
<div class="box">__ISSUES__</div>

<h2>我的选择</h2>
<div class="btns">
  <button onclick="dump()">生成我的选择</button>
  <button class="ghost" onclick="copyit()">复制</button>
  <span class="tip">每行的圆点可点选（默认已勾我推荐的那个）；「（保留原名）」也可以选。</span>
</div>
<div id="sum">（点左边按钮生成）</div>

<script>
function dump(){
  var lines=[];
  document.querySelectorAll('table.card tbody tr').forEach(function(tr){
    var id=tr.querySelector('td.id').textContent.trim();
    var r=tr.querySelector('input[type=radio]:checked');
    if(!r) return;
    lines.push(id+' = '+r.value);
  });
  document.getElementById('sum').textContent = lines.join('\\n');
}
function copyit(){
  var t=document.getElementById('sum').textContent;
  if(navigator.clipboard && navigator.clipboard.writeText){ navigator.clipboard.writeText(t); }
  else{
    var a=document.createElement('textarea'); a.value=t; document.body.appendChild(a);
    a.select(); document.execCommand('copy'); a.remove();
  }
  document.getElementById('sum').textContent = '（已复制）\\n' + t;
}
dump();
</script>
</div></body></html>
"""

HTML = (HTML.replace("__NOTOUCH__", NOTOUCH)
            .replace("__PENDING__", PENDING)
            .replace("__ROWS__", ROWS)
            .replace("__NPASS__", str(N_PASS))
            .replace("__PASS__", PASS_HTML)
            .replace("__ISSUES__", ISSUES))

with open(OUT, "w", encoding="utf-8") as f:
    f.write(HTML)

print("写出：", OUT)
print("提案卡数：", len(PROP), "｜ 提案名：", n_opts, "｜ 通过（未动）：", N_PASS)
print("自检：", "全通过 OK" if not issues else issues)
