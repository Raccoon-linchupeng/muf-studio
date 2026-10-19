# -*- coding: utf-8 -*-
"""《MUF 卡名 v4 · 具名人物法》生成脚本（提案，不改动主表 xlsx）。

为什么有 v4（用户 2026-10-12 上午的两条指示）：
  ① 「索贝克不是鳄鱼神吗？直接叫做索贝克，或者鳄鱼神索贝克不就好了吗？」
     → 明确要把**专名**用作单位卡名。
  ② 「你可以学习一下 LoR 是怎么起名的，以及炉石等其他有一定世界观文明观游戏的起名。
      这么宏大的城邦与文明，其中也有一些小有名气的人物，也可以把他们的名字做成单位卡名啊，
      当然这种肯定是赋予给费用高、效果强的，这样更有位格一点。当然，不能比统帅的位格更高。」
     → 引入**位格分层**：具名人物的分配 + 位格上限（不得越统帅）。
  ③ 「橄榄与葡萄这种怎么调整都不会变好的，那就直接完全的重做一个全新的卡名呗。」
     → 救不回来的名字直接换掉，不做小修。

v4 = v3 的读法测试（并入 §律）＋ 新增「具名人物法」与「位格三层模型」。
v3 里未受新法影响的条目原样结转（V 组），用户不必重看第二遍。

用法：python gen_name_list_v4.py     （只写 HTML，不动主表）
"""
import os
import html
import re

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.abspath(os.path.join(HERE, "..", ".."))

OUT = os.path.join(ROOT, "过程记录", "MUF-卡名重做-v4-具名人物法-20261012.html")
XLSX = os.path.join(ROOT, "MUF-完整卡牌清单-v1.xlsx")

# ===========================================================================
# 提案表
#   grp: X  = 你的指示 · 立即落实
#        N1 = 具名人物化 · 名字本身不成立（必须改）
#        N2 = 具名人物化 · 名字成立但高位格（可选）
#        V  = v3 结转（未受新法影响）
#   rec = 我推荐的下标；keep = 我建议保留原名
# ===========================================================================
PROP = [
    # ---------------- X 组：你的指示 ----------------
    dict(grp="X", id="SD-18", fac="沙河王座", typ="单位", cost=6, body="6/5 · 疾步",
         cur="索贝克的撕咬",
         why="「撕咬」是**动作**。6 费 6/5 疾步是全表最凶的进攻单位之一，名字却读起来像一张伤害法术。\n"
             "按你的指示：**索贝克是鳄鱼神，它有名字，直接用名字**。",
         opts=["鳄鱼神索贝克", "索贝克", "索贝克的化身"], rec=0,
         note="① 称号＋名，同**炉石传说**「Ragnaros the Firelord」的经典形——一眼看出这是「谁」、且是「什么」；\n"
              "② 裸名，同炉石「Alexstrasza」——顶级角色才配的写法，最省字（3 字）；\n"
              "③ 降位格保险：**神的化身**到场而非本尊亲临。\n"
              "⚠️ ①②都在「神本尊当单位」的口径上；它和 GD-13 普罗米修斯是**同一个问题**，见下方「两问待裁」Q2。"),
    dict(grp="X", id="GD-22", fac="苍穹神域", typ="单位", cost=2, body="0/3",
         cur="橄榄与葡萄",
         why="两样**物产并列**。亡语是给手牌里攻≥8 的单位牌降价（＝供养英雄），但它本身读起来像资源／法术。\n"
             "按你的指示：**这种救不回来的直接换掉，不做小修**。",
         opts=["献食的老农", "厄琉西斯的祭仆", "载酒而来的农人"], rec=0,
         note="全新三个方向，都把它**落成一个人**：\n"
              "① 最稳，直接给出「供养者」的画面；\n"
              "② 最有文明观：**厄琉西斯**是得墨忒耳的农业圣地（厄琉西斯秘仪），地名＋角色正是 LoR 常用形；\n"
              "③ 保留橄榄／葡萄的物产联想，但把人放到主语。\n"
              "2 费属**低费**，按 §2 位格模型不具名（不给人名），所以三案都是「角色」而非「人物」。"),
    # ---------------- N1 组：名字不成立 + 高费 → 必须具名 ----------------
    dict(grp="N1", id="SD-24", fac="沙河王座", typ="单位", cost=8, body="4/4 · 法术护盾 ×1",
         cur="太阳船的夜行",
         why="「夜行」是**事件**（太阳神每夜穿越冥界的航程）。它是沙河除统帅外**最高费的单位（8 费）**，\n"
             "名字却像一张召唤法术。高费＋名字不成立 → 正是「具名化」的靶心。",
         opts=["夜航的太阳船", "麦斯凯泰特", "拉神的夜航者"], rec=0,
         note="① 保住典故画面，把事件改成「船」这件实物（器）；\n"
              "② **专名**：古埃及把太阳船分两艘——昼船 **Mandjet（曼杰特）**、夜船 **Mesektet（麦斯凯泰特）**。\n"
              "   直接给这条夜船一个自己的名字，是 LoR「部属也可以是**物件／地点**」的用法；缺点是中文读者看不出它是船；\n"
              "③ 落成**人**（夜航者）。\n"
              "⚠️ 三个方案的位格都不越界：它们是**拉神的船／船夫**，不是拉神本尊。"),
    dict(grp="N1", id="SD-15", fac="沙河王座", typ="单位", cost=7, body="2/6 · 亡语 AoE 3 伤",
         cur="最后的毒蛇",
         why="名字本身算成立（蛇是兽），但 7 费＋亡语清场是很重的一块，**按位格法它配得上一个具名**；\n"
             "而且它现在的名字没有任何埃及味——换掉能顺带把文明感补回来。",
         opts=["眼镜蛇神瓦吉特", "瓦吉特", "阿波菲斯"], rec=0,
         note="① **瓦吉特（Wadjet）**：下埃及的**眼镜蛇守护女神**，法老王冠上那条乌雷乌斯就是她——\n"
              "   她是「守护者」而非「统治者」，位格**低于**法老（统帅），完全合规；亡语喷毒＝蛇，机制与形象对得上；\n"
              "② 同①的裸名写法（3 字）；\n"
              "③ ⚠️ **阿波菲斯（Apep）**：混沌巨蛇、拉神的宿敌——是**宇宙级威胁**，位格反而可能越过统帅。\n"
              "   （把它列出来是当**反面例**：这一条正好说明「不能比统帅高」该怎么判。）"),
    # ---------------- N2 组：名字成立但高位格 → 可选具名 ----------------
    dict(grp="N2", id="MZ-06", fac="镜庭", typ="单位", cost=9, body="1/1 · 无双",
         cur="镜庭之主",
         why="**镜庭最高费的单位（9 费）**，也是全库唯一「名字里带阵营名」的单位（v1 已否，你保留了）。\n"
             "按位格法，它本该是镜庭最「值得被记住」的那一个——但「镜庭之主」读起来像一张阵营标题卡。",
         opts=["万象归镜", "照见万相", "无主之镜", "（保留原名）"], rec=0,
         note="⚠️ **镜庭是原创文明，没有「现成的小有名气人物」可借**——这是它与另外三家的结构差异。两条路：\n"
              "   ① 继续走**器物／术式**命名（本行三个方案，都在镜庭词场 镜／映／重／照 内）；\n"
              "   ② **自造具名术士**（像 LoR 给原创地区造名一样），但那要另立一套造名方案，是额外工作量。\n"
              "   你先定走哪条，我再按方向重推。机制是「复制任意单位的全部增益与特性」→「万象归镜」最贴。"),
    dict(grp="N2", id="MZ-11", fac="镜庭", typ="单位", cost=5, body="1/8",
         cur="千面之主",
         why="机制是「每有 1 个带增益的单位则 +1/+0」，1/8 是防御身材，「千面」说的是「变成很多张脸」。\n"
             "⚠️ 但如果 MZ-06 保留「镜庭之主」，全镜庭就会**有两个「之主」**，位格被拉平。",
         opts=["千面映者", "千面幻身", "（保留原名）"], rec=0,
         note="镜庭词场里的「映」。「映者」是**术士**（镜庭的单位就是术士），比「之主」低一档位格，正好和 MZ-06 分层。\n"
              "低优先：你若让 MZ-06 改名，这条也可以不动。"),
    # ---------------- V 组：v3 结转 ----------------
    dict(grp="V", id="SD-10", fac="沙河王座", typ="单位", cost=6, body="2/5",
         cur="米坦尼的战利品",
         why="「战利品」是**物**，不是战士。而它的机制恰恰是「格挡时 +3/+3」——越挡越硬的一块盾。",
         opts=["米坦尼的降卒", "米坦尼的贡卒", "负重而归者"], rec=0,
         note="⚠️ 中优先：米坦尼是埃及的**敌国**，敌国没有值得具名的「小人物」可借，所以这一张**不建议具名**，\n"
              "只把「物」改成「人」。若你觉得「一堆战利品堆成的壁垒」能自圆其说，保留原名也说得通。"),
    dict(grp="V", id="CB-08", fac="赤壁", typ="单位", cost=3, body="4/2 · 疾步",
         cur="请为断后",
         why="**一整个句子**（请让我来断后）。上一轮你把它从「断后的老卒」改成它，理由是「要主语+动作」——\n"
             "但句子没有落成实体，现在读起来像一张指令法术。",
         opts=["殿后之卒", "三世老兵", "断后老兵"], rec=0,
         note="3 费属低费 → 按位格法**不具名**（赤壁的小人物名留给 5 费以上的单位）。\n"
              "① 既是兵种、又含动作（殿后）② 走专名 ③ 折中。"),
    dict(grp="V", id="GD-19", fac="苍穹神域", typ="单位", cost=1, body="2/2 · 无法行动",
         cur="阿喀琉斯的盔甲",
         why="**装备名**挂在一张单位牌上，第一眼会被当成装备／法术。",
         opts=["披甲的侍从", "持甲从者", "（保留原名）"], rec=2, keep=True,
         note="⭐ **我建议保留原名** —— 全表唯一「名字在解释机制」的单位：甲不会动 →【无法行动】→ 被阿喀琉斯击杀并吞掉身材。\n"
              "改成人物反而会让【无法行动】莫名其妙。列在这里只是把选择权交给你。"),
    dict(grp="V", id="GD-24", fac="苍穹神域", typ="法术", cost=3, body="同步",
         cur="看不见的盔甲",
         why="**装备名**，而它是一张**纯粹的伤害法术**（打 2 点；目标若带法术护盾则打 3 次 2 点＝专职拆盾）。名字与机制完全脱节。",
         opts=["无形之击", "碎甲之矛", "穿甲之锋"], rec=0,
         note="⭐ 全网最该改的法术。三案都直接给出「这一击是干什么的」。"),
    dict(grp="V", id="GD-20", fac="苍穹神域", typ="法术", cost=3, body="瞬时",
         cur="美杜莎的首级",
         why="**道具名**（一颗首级），而它是「把 1 个敌方非统帅单位攻击力降为 3，并在手牌里生成 1 张同名」的法术——读起来像神器卡。",
         opts=["美杜莎的凝视", "石化的睨视", "蛇发之睨"], rec=0,
         note="「首级」是名词，「凝视」是动作；典故一个字没丢。（属**法术**，不适用位格法。）"),
    dict(grp="V", id="CB-11", fac="赤壁", typ="法术", cost=2, body="同步",
         cur="宁静致远",
         why="**修身格言**（心境／状态）。上一轮用同一句《诫子书》的下半句顶替，但「静／远」是状态、不是动作——\n"
             "这张牌实际是给 1 个我方单位 1 层**法术护盾**。",
         opts=["外物不入", "八阵之护", "止水不惊"], rec=0,
         note="② 是上一轮你自己给的备选（d_final.py 的 CB_0812_ALT 里就有「八阵之护」「静水不惊」），可直接取用。"),
    dict(grp="V", id="CB-14", fac="赤壁", typ="法术", cost=5, body="行动",
         cur="开诚布公",
         why="**态度／性格词**（为人坦率），而它是「使手牌中所有法术牌费用 −1」。名字读起来像性格标签。",
         opts=["锦囊之计", "授以锦囊", "案上献策"], rec=0,
         note="借现成词（律⑥：锦囊妙计）。"),
    dict(grp="V", id="CB-15", fac="赤壁", typ="法术", cost=5, body="行动",
         cur="北伐的锋矢",
         why="**阵型／器物**（锋矢阵），而它是「对 1 个敌方单位造成 1 点伤害，共 5 次」的连击法术。",
         opts=["矢下如雨", "连弩齐射", "五出祁山"], rec=0,
         note="③ 含「五」呼应 5 段伤害，但把机制数字写进名字可能算元信息，所以放最后。"),
    dict(grp="V", id="CB-22", fac="赤壁", typ="法术", cost=3, body="行动",
         cur="出师表",
         why="**文书名**（一篇表）。「上表」本身算一个动作，读法上勉强能过，所以只算轻症。",
         opts=["拜表出师", "临表涕零", "（保留原名）"], rec=2, keep=True,
         note="⚠️ 低优先。全库没有任何卡引用「出师表」，改名零成本；但它同时也是这张牌最漂亮的现成词。"),
    dict(grp="V", id="MZ-23", fac="镜庭", typ="法术", cost=5, body="行动",
         cur="累世之明",
         why="**抽象名词**（累世积累的光／智慧），读起来像状态／资源；而它是「指定 1 个我方场上统帅，在手牌生成 1 张该统帅牌」。",
         opts=["重照其人", "以镜留人", "照留其形"], rec=0,
         note="镜庭词场（镜／映／重／照）三个方案都带「照」。"),
    dict(grp="V", id="ARM-SD-1", fac="沙河王座", typ="军备值 1 档", cost="1 军备值", body="0/1 基石",
         cur="建业基石",
         why="⭐ **跨文明串味**：「建业」是**孙吴都城（今南京）**，出现在古埃及阵营的军备牌上。\n"
             "（2026-10-08 就留在 d_final.py 的「疑点」里，一直没定。）",
         opts=["砌石为基", "垒石为基", "奠基之石"], rec=0,
         note="改完能和另两档**同构** —— 砌石为基／夯土成垒／铭于丰碑（都是「动·宾·成·果」四字）。"),
    dict(grp="V", id="GD-25", fac="苍穹神域", typ="法术（衍生）", cost=1, body="瞬时",
         cur="升格",
         why="**2 字**（沙／苍／赤 需 ≥3）＋ **抽象机制词**直接当卡名（「升格」是规则用语，不是画面）。",
         opts=["跻身神列", "跃入神列", "提格为神"], rec=0,
         note="⚠️ 改名要同步 **GC-02 赫拉克勒斯 Lv1**：在手牌中生成 1 张法术牌「升格」。"),
    dict(grp="V", id="CB-26", fac="赤壁", typ="法术（衍生）", cost=1, body="行动",
         cur="观星",
         why="**2 字**（低于 3 字下限）。类型辨识度本身没问题（天象＝事件），只有字数。",
         opts=["夜观天象", "仰观星象"], rec=0,
         note="⚠️ 改名要同步 **CC-03 诸葛亮 Lv1**：从「观星」或「陨星」中选择 1 张加入手牌。"),
    dict(grp="V", id="CB-27", fac="赤壁", typ="法术（衍生）", cost=5, body="行动",
         cur="陨星",
         why="**2 字**（低于 3 字下限）。同上，只有字数问题。",
         opts=["天降陨星", "星陨如雨"], rec=0,
         note="⚠️ 改名要同步 **CC-03 诸葛亮 Lv1/Lv2/Lv3** 共 3 处 ＋ CB-22「出师表」效果文本。"),
    dict(grp="V", id="SD-26", fac="沙河王座", typ="单位（衍生）", cost=4, body="4/4",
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
    ("SD-08", "尼罗河盾列", "v2 你挑回了 v1"),
    ("SD-11", "王室译吏", "v2 你挑回了 v1"),
    ("GD-05", "阿瑞斯的旗手", "v2 你挑回了 v1；且**旗手≠阿瑞斯**，位格正确（神的东西／人，不是神本身）"),
    ("GD-23", "青铜世代的盾墙", "v2 你挑回了 v1"),
]

# 新法适用后、我**主动按住不动**的（含理由）
HOLD = [
    ("GD-14", "百臂巨人（8 费 5/5）",
     "名字已成立（巨人＝种族）。改成专名「布里阿柔斯」比原名生僻得多，**具名反而降辨识度**——"
     "LoR／炉石 也大量使用族群名（Poro、Iceborn）。**不建议具名**。"),
    ("GD-17", "涅墨亚的狮子（6 费 8/5）",
     "**本身已是具名兽**（Nemean Lion，赫拉克勒斯十二功绩之一），已符合位格法 ✓"),
    ("GD-10", "塔罗斯（5 费 5/3）",
     "**本身已是具名造物**（克里特的青铜巨人），已符合位格法 ✓"),
    ("CB-23", "蒙冲斗舰（7 费 5/3）",
     "器物名成立（古代战舰）。且它是**黄盖 Lv2→Lv3 的构筑核心**（《交互型效果重评》豁免），不宜动。"),
    ("CB-16", "锦帆贼（2 费 2/2 疾步）",
     "⭐ **已经是甘宁的诨号** —— 这条正好证明：**诨号是低费单位也能用的「具名」形**（≈ LoR「Cithria the Bold」），"
     "所以「具名」的阀门不是费用，而是**名字的重量**（全名／神名 vs 诨号）。"),
    ("GD-03", "马拉松的信使（3 费 5/2）",
     "考过：真人**斐迪庇第斯**可以当卡名。但 3 费属低费，且「马拉松的信使」本身就是**诨号**形态，已合格 → 不必具名。"),
    ("衍生牌 7 张", "SD-25 神礼士兵 ／ CB-24 火计船 ／ CB-25 连锁 ／ SD-26 战车 ／ CB-26 观星 ／ CB-27 陨星 ／ GD-25 升格",
     "**LoR 的 token（衍生牌）一律无名**（Silverwing Vanguard 生出来的就是 Vanguard）。"
     "⇒ 立一条新律：**衍生牌恒为 L3（无名层）**，只补字数，不具名。"),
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
            issues.append("%s 提案「%s」撞已有卡名／关键词／统帅名" % (p["id"], o))

_all = [o for p in PROP for o in p["opts"] if not o.startswith("（")]
if len(set(_all)) != len(_all):
    issues.append("本轮提案内部有重名")


def e(s):
    return html.escape(str(s if s is not None else ""), quote=False)


def md(s):
    return re.sub(r"\*\*(.+?)\*\*", r"<b>\1</b>", e(s).replace("\n", "<br>"))


# =========================== 拼 HTML 片段 ===========================
GROUP_TITLE = {
    "X": ("X 组 · 你的指示 · <b>立即落实</b>",
          "「索贝克直接用名字」＋「橄榄与葡萄整个换掉」"),
    "N1": ("N 组-1 · <b>必须具名</b>（名字本身不成立 ＋ 高费）",
           "这两张是先「名字不像单位」、再「高费却没人味」，两个毛病一起犯"),
    "N2": ("N 组-2 · <b>可选具名</b>（名字成立，但按位格法值得升级）",
           "⚠️ 低优先：不动也不影响可读性，改是为了位格层次"),
    "V": ("V 组 · v3 结转（未受新法影响，原样待你点选）",
          "上一轮的 15 条，除 SD-18／GD-22 外全部保留"),
}

rows = []
for gid in ("X", "N1", "N2", "V"):
    t, sub = GROUP_TITLE[gid]
    rows.append('<h2 class="grp">%s</h2><div class="tip" style="margin:-6px 0 10px 11px">%s</div>' % (t, sub))
    rows.append('<table class="card"><thead><tr>'
                '<th>ID</th><th>阵营 / 类型</th><th>现在的名字</th><th>问题</th>'
                '<th>我的提案（点选一个）</th><th>说明 / 落表要同步的</th></tr></thead><tbody>')
    for p in PROP:
        if p["grp"] != gid:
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

touched = set(p["id"] for p in PROP)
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
HOLD_HTML = "".join("<li><code>%s</code> <b>%s</b> —— %s</li>" % (e(i), e(n), md(w)) for i, n, w in HOLD)

if issues:
    ISSUES = "<ul class='bad'>" + "".join("<li>%s</li>" % e(x) for x in issues) + "</ul>"
else:
    ISSUES = ("<p class='ok'>OK —— 本轮 %d 个提案名全部通过「字数 3-8（镜庭 4-8）」"
              "＋「不与任何已有卡名／关键词／统帅名撞名」自检。</p>" % n_opts)

# =========================== 静态章节 ===========================
LAW = """
<div class="box test">
  <b>§1 从三家学到的起名法（新查证，带出处）</b>
  <table>
    <thead><tr><th>游戏</th><th>位格怎么表达</th><th>命名形态</th><th>对我们的用处</th></tr></thead>
    <tbody>
      <tr>
        <td><b>LoR</b><br><span class="dim">英雄 / 部属</span></td>
        <td><b>英雄＝主人公</b>（一副 40 张只放 6 张英雄，能升级、<b>场上只能有 1 个同名</b>）<br>
            部属＝「世界的角色，少量是<b>地点与物件</b>」</td>
        <td>① <code>Lord Eldred, Mageseeker Leader</code>（名，称号）<br>
            ② <code>Cithria The Bold</code>（名 the 称号）<br>
            ③ <code>Crimson Curator</code>（牌名是职务，<b>人名只出现在风味文本</b>）</td>
        <td>⭐ <b>最有参考价值</b>：<br>· 部属可以是物件／地点 → SD-24 太阳船<br>
            · 具名非英雄卡在 LoR 里是<b>少数</b> → 具名要稀缺<br>
            · <b>位格靠「场上唯一」兜</b>，不靠卡组限 1 张</td>
      </tr>
      <tr>
        <td><b>炉石</b><br><span class="dim">传说 / 普通</span></td>
        <td><b>稀有度＝位格</b>：传说卡是有名有姓的角色，一副牌<b>每种只准 1 张</b></td>
        <td><code>Ragnaros the Firelord</code>／<code>Al'Akir the Windlord</code>／<code>Ignis, the Eternal Flame</code><br>
            （普通卡则是职务：<code>Abusive Sergeant</code>、<code>Acolyte of Pain</code>）</td>
        <td>· <b>称号＋名</b>是最直观的「这是个谁」写法 → 鳄鱼神索贝克<br>
            · 传说限 1 张 → 见 §2 的位格兜底</td>
      </tr>
      <tr>
        <td><b>万智牌</b><br><span class="dim">传奇</span></td>
        <td>传奇永久物有<b>同名唯一规则</b>（场上有 1 个同名传奇，就不能再有第 2 个）</td>
        <td><code>Krenko, Mob Boss</code>（名, 称号）</td>
        <td>和 LoR 的冠军唯一性同源 → MUF <b>已经移植了这条</b>（统帅场上唯一）</td>
      </tr>
    </tbody>
  </table>
  <div class="tip" style="margin-top:8px">
  顺带一条反证：<b>LoR 的具名非英雄卡是少数</b>（Crimson 帮的成员都有人名，原话是「这种名字在非英雄卡上并不常见」）。
  所以「给卡牌起人名」不是越多越好 —— 它是<b>位格资源</b>。
  </div>
</div>

<div class="box test">
  <b>§2 提炼出的 7 条律（v2 的旧律 ＋ 本轮新增）</b>
  <ol>
    <li><b>位格律（新）</b> —— 位格＝<b>叙事分量</b>，不是战力。统帅＝你这副牌的<b>主人公</b>；具名单位＝主人公故事里的<b>配角</b>（LoR 的 Tianna Crownguard 就是英雄 Lux／Garen 的姑姑）；无名单位＝背景要素。</li>
    <li><b>读法律（v3）</b> —— 单位名要能填进「我打出 ___ 上场」；法术名要能填进「我施放 ___ 」。</li>
    <li><b>具名稀缺律</b> —— 具名只给「值得被记住」的单位：<b>高费 ＋ 效果强 ＋（或）名字本身不成立</b>。</li>
    <li><b>称号律</b> —— 具名一律可写成「名 ＋ 称号」：<b>索贝克 / 鳄鱼神索贝克</b>。裸名（Alexstrasza 式）留给最顶级；带称号＝需要说明身份。</li>
    <li><b>不越位律（新）</b> —— 具名单位的名气必须<b>低于统帅</b>：不用君主／开国者／至高神。统帅是法老、是半神英雄，所以单位端只能取 <b>次位神（守护神级）／名将／名臣／工匠／英雄／怪物</b>。</li>
    <li><b>词场律（v2 律④）</b> —— 一个阵营一个词场：沙河＝河／石／鳄／太阳；镜庭＝镜／映／重／照。</li>
    <li><b>现成词优先律（v2 律③）</b> —— 能借现成词就不自造（锦囊之计、跻身神列）。</li>
  </ol>
</div>

<div class="box warn">
  <b>§2.5 位格三层模型</b>
  <table>
    <thead><tr><th>层</th><th>是什么</th><th>谁落在这层</th><th>命名形态</th></tr></thead>
    <tbody>
      <tr><td><b>L1 统帅</b></td><td>牌组的主人公</td>
          <td>12 位统帅（拉美西斯二世／阿喀琉斯／周瑜／镜庭四字名…）</td>
          <td>历史真名（豁免字数）／四字名＋称号</td></tr>
      <tr><td><b>L2 具名单位</b></td><td>主人公故事里的配角</td>
          <td><b>高费（≥5 费）＋ 效果强</b>，或名字本身不成立的单位</td>
          <td>专名 ± 称号：索贝克／鳄鱼神索贝克／瓦吉特／布里阿柔斯</td></tr>
      <tr><td><b>L3 无名单位</b></td><td>背景要素</td>
          <td>低费兵种、器物、阵型、群体、<b>全部衍生牌</b></td>
          <td>兵种／器物／地名＋角色：江东水卒／蒙冲斗舰／锦帆贼</td></tr>
    </tbody>
  </table>
  <div class="tip" style="margin-top:8px">
  <b>三条判定口径：</b><br>
  ① 费用不是绝对阀门 —— <b>诨号是低费单位也能用的「具名」形</b>（CB-16「锦帆贼」＝甘宁的诨号，2 费却是具名）。
     真正的阀门是<b>名字的重量</b>：全名／神名＝重，诨号＝轻。<br>
  ② <b>衍生牌恒为 L3</b>（LoR 的 token 一律无名），只补字数，不具名。<br>
  ③ <b>法术牌不参与位格分层</b> —— 法术名用「发生的事」就够了，不必是人物名。
  </div>
</div>

<div class="box warn">
  <b>§2.6 ⚠️ 位格不能只靠名字 —— 名字＋规则才兜得住</b><br>
  你有一条「不能比统帅的位格更高」。可如果具名单位能被复制 <b>3 张</b>（同名上限 3），我场上就能同时站 <b>3 个索贝克</b> —— 名字给的那点位格立刻就没了。<br><br>
  <b>好消息是：MUF 已经有现成的兜法，而且是照抄 LoR 的。</b>
  <table>
    <thead><tr><th>规则</th><th>LoR</th><th>MUF 现状</th></tr></thead>
    <tbody>
      <tr><td>同名上限</td><td>3 张</td><td><b>3 张</b>（一致）</td></tr>
      <tr><td>场上的同名英雄</td><td><b>同时只能有 1 个</b></td><td><b>统帅同（场上唯一）</b></td></tr>
    </tbody>
  </table>
  <div class="tip" style="margin-top:8px">
  所以如果 L2 具名单位要立住位格，最省事的一步是：<b>把「场上唯一」这条从统帅扩展到 L2 具名单位</b>（炉石／万智牌也是靠「限 1 张／传奇规则」锁位格的）。<br>
  ⚠️ 这是<b>规则层改动</b>，不是命名层，我不擅自定 —— 见下方 Q1。
  </div>
</div>
"""

QBOX = """
<div class="box warn">
  <b>§5 两个需要你裁的问题（我不替你决定）</b>

  <p style="margin:14px 0 6px"><b>Q1 · L2 具名单位要不要「场上唯一」？</b></p>
  <ul>
    <li><b>要</b>——比照统帅给「场上同时只能有 1 个同名具名单位」。位格立得住，且引擎已有现成判定（统帅唯一性已实现）。</li>
    <li><b>不要</b>——LoR 的部属本来就不限（一副可放 3 张、场上可多个），代价是「神／名将」会变得廉价。</li>
    <li><b>折中</b>——只对「神名级」（索贝克／瓦吉特）加唯一，名将级不加。</li>
  </ul>

  <p style="margin:14px 0 6px"><b>Q2 · GD-13「盗火的普罗米修斯」的位格越界了吗？</b></p>
  <div class="box" style="margin:8px 0">
    <b>现状：</b>GD-13 是全表<b>唯一一张「已经按具名法的正确做法写出来」的单位</b>（7 费 8/3，名字是人＋动作）。<br>
    <b>问题：</b>普罗米修斯是<b>泰坦（神族）</b>，而苍穹的三位统帅（阿喀琉斯／赫拉克勒斯／珀尔修斯）是<b>半神英雄</b>。按「不能比统帅更高」，这里有一处越界。<br>
    <b>三个处理：</b>
    <ol>
      <li><b>接受</b>——LoR 也允许非英雄卡承载 lore 大人物（Senna、Yone 后来直接升格成英雄）。</li>
      <li><b>去名降位格</b> → 「盗火者」（不点神名，只说这件事）。</li>
      <li><b>留名但明确「他不是这张牌的主角」</b>（靠风味文本／插画处理）。</li>
    </ol>
  </div>
  <div class="tip">
  ⭐ <b>这一问必须先答，因为它同时决定 SD-18 的答案</b>：<br>
  · 若 Q2 选 <b>①接受</b> → 那「神可以当单位」成立 → SD-18 直接取「鳄鱼神索贝克」或「索贝克」（<b>两张口径一致</b>）；<br>
  · 若 Q2 选 <b>②去名</b> → 那 SD-18 也该走「索贝克的化身」这类<b>不点本尊</b>的写法，否则两处自相矛盾。
  </div>
</div>
"""

# =========================== HTML ===========================
HTML = """<!DOCTYPE html>
<html lang="zh-CN"><head><meta charset="utf-8">
<title>MUF 卡名 v4 · 具名人物法（2026-10-12）</title>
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
  td.note{max-width:300px;color:var(--dim);font-size:12.8px}
  .dim{color:var(--dim);font-weight:400;font-size:12.4px}
  .opt{display:flex;align-items:center;gap:6px;padding:3px 0;cursor:pointer}
  .opt input{margin:0;accent-color:var(--blue);cursor:pointer}
  .opt span{font-weight:600}
  .star{background:#dbeafe;color:#1e40af;border-radius:4px;font-size:11px;padding:0 5px;font-weight:600}
  .ok{color:var(--green);margin:6px 0}
  .bad{color:var(--red);margin:6px 0}
  ul,ol{margin:8px 0;padding-left:22px}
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

<h1>MUF 卡名 v4 · 具名人物法</h1>
<div class="sub">2026-10-12 ｜ 起因：你想让<b>单位的卡名像个单位、法术的卡名像个法术</b>（v3），
本轮再加一条你的指示 —— <b>「这么宏大的城邦与文明，其中也有一些小有名气的人物，也可以把他们的名字做成单位卡名，<br>
当然这种肯定是赋予给费用高、效果强的……当然，不能比统帅的位格更高」</b>。<br>
覆盖范围：常规卡 <b>103</b> 张 ＋ 军备值选项 <b>12</b> 张 ＋ 统帅 <b>12</b> 人 ＋ 命名技能 <b>4</b> 条。本表<b>取代 v3</b>（v3 未受影响的条目已结转进 V 组）。</div>

__LAW__

__ROWS__

<div class="box ok">
  <b>§3 我主动按住没动的（新法适用后仍不改，含理由）</b>
  <ul>__HOLD__</ul>
</div>

<div class="box warn">
  <b>§4 我没动的（先给全貌，免得你以为我漏了）</b>
  <ul>__NOTOUCH__</ul>
  <b>字数不达标、但你已知情保留的（沿用 d_final.py 的 PENDING，不在本轮重议）</b>
  <ul>__PENDING__</ul>
</div>

__QBOX__

<div class="box ok">
  <b>§6 全库逐条体检：剩下的 __NPASS__ 张「通过」（名字与牌面类型对得上，我一概没动）</b>
  __PASS__
  <div class="tip">说明：命名技能「火攻／呼唤你的名字／天赐神力／织镜」全是动作或专名；12 位统帅用历史真名（豁免）；<br>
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

HTML = (HTML.replace("__LAW__", LAW)
            .replace("__NOTOUCH__", NOTOUCH)
            .replace("__PENDING__", PENDING)
            .replace("__HOLD__", HOLD_HTML)
            .replace("__ROWS__", ROWS)
            .replace("__QBOX__", QBOX)
            .replace("__NPASS__", str(N_PASS))
            .replace("__PASS__", PASS_HTML)
            .replace("__ISSUES__", ISSUES))

with open(OUT, "w", encoding="utf-8") as f:
    f.write(HTML)

print("写出：", OUT)
print("提案卡数：", len(PROP), "｜ 提案名：", n_opts, "｜ 通过（未动）：", N_PASS)
print("自检：", "全通过 OK" if not issues else issues)
