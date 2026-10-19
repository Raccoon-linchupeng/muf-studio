# -*- coding: utf-8 -*-
"""
过时登记项 → 标记为「已失效」（2026-10-12）

原则（项目「废弃口径 = 标记不重写」）：
  ① 唯一出处 = 《术语表》§十一「退役机制登记」（本脚本向其追加「文档状态类」子表）；
  ② 逐行 ⛔ + 删除线保留原文，**不删**；
  ③ archive/ 、其他-零价值留档/ 、07-史料与索引/M-UNIVERSE'S FIGHT.md 一律不改。

用法： python _mark_stale.py            # 干跑
       python _mark_stale.py --apply    # 落盘
"""
import io, os, sys, shutil, datetime

APPLY = '--apply' in sys.argv
ONLY = [a.split('=', 1)[1] for a in sys.argv if a.startswith('--only=')]
BAK = '.workbuddy/tmp/stalemark_bak'
TS = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')

# ============================================================
#  ops: ('SET', anchor, newline)     整行替换（anchor 必须唯一命中 1 行）
#       ('INS', anchor, text)        在该行之后插入 text
#       ('BLK', old_exact, new_exact) 精确多行替换
# ============================================================

STAMP = '⛔ **已失效（2026-10-12）**'
HEAD = '⛔ **已失效（2026-10-12 标记）**'

JOBS = []

# ---------- ① 交接单 `07-史料与索引/下一个对话从这里开始.md` ----------
J = []
# §3 第一优先：整节失效
J.append(('SET', '### 第一优先：等他拍板赤壁的剩余项',
          '### ~~第一优先：等他拍板赤壁的剩余项（见《03-卡牌/MUF-赤壁卡牌评估-v4.md》§五 / §七）~~'))
J.append(('INS', '### ~~第一优先：等他拍板赤壁的剩余项',
          '>\n'
          '> ' + HEAD + '。两条原因：\n'
          '> ① **数值项**：用户 2026-10-08 已裁决「**接受超模、数值冻结**」→ 离群／偏离一律**挂账**，不再"待拍板"；\n'
          '> ② **黄盖 Lv3「所有单位」范围**：主表 `CC-02` Lv3 已写死为「赋予**我方**所有单位决斗和 +2/+2」。\n'
          '> 下表原文保留，一律按失效阅读。'))
J.append(('SET', '4 张离群：CB-14',
          '| ~~**数值**~~ | ' + STAMP + '：数值冻结中，一律**挂账**、不再"待拍板"。原文：4 张离群：'
          'CB-14 −6.4 ／ CB-18 −6.1 ／ CB-20 −8.9 ／ CB-23 +13.8；4 张偏离：'
          'CB-02 −2.4 ／ CB-09 −2.1 ／ CB-12 +2.7 ／ CB-22 −2.4 |'))
J.append(('SET', '**待他定「所有单位」的范围**',
          '| ~~**黄盖 Lv3**~~ | ' + STAMP + '：原「待他定『所有单位』的范围」——'
          '**主表 `CC-02` Lv3 已写死为「赋予我方所有单位决斗和 +2/+2」**，无需再定。'
          '数值部分（Δ **+6.5** 🔴 超 Lv3 上限）按数值冻结**挂账** |'))
# §3 第二优先
J.append(('SET', '两个缺口待他定',
          '- **镜庭已启动** → 见《03-卡牌/MUF-镜庭卡牌评估-v1.md》+'
          '《archive/2026-10退役/MUF-镜庭卡牌清单-v1.xlsx》。⚠️ **两个缺口**：'
          '① ~~映心照法 Lv2 的「20 点法术伤害」主阵营自给不到~~ → ✅ **2026-10-12 用户裁决：不改**'
          '（原话「因为这张牌就是**鼓励拼双阵营**的」→ 门槛保留 20 点，作为跨阵营构筑的激励）；'
          '② 镜外无名的「镜照不出他」设定还没做成机制（**仍待定**）'))
J.append(('SET', '`COPIES = 2`** 与「同名至多 3 张」不符',
          '- ~~**`tools/muf-sim/muf_sim.py` 的 `COPIES = 2`** 与「同名至多 3 张」不符，需新增构筑采样层。'
          '⚠️ **会作废实验 #005 基线，必须先问他~~ → ' + STAMP + '：`muf-sim` 已**降级为历史证据**，'
          '现行引擎 = `tools/muf-engine/`（数据由 `export_data.py` 从主表导出）；且数值已冻结，无需再问'))
# §9 数据层：已有 ✅ 横幅，补一行显式失效
J.append(('INS', '已**降级为历史证据**。以下为原记录，保留存档。',
          '> ' + HEAD + '：以下 3 条一律按失效阅读。'))
# §9 内容层
J.append(('SET', '- 赤壁 4 张离群（CB-14',
          '- ~~赤壁 4 张离群（CB-14 −6.4 / CB-18 −6.1 / CB-20 −8.9 / CB-23 +13.8）+ 4 张偏离未定~~ '
          '→ ' + STAMP + '：数值冻结 → **挂账**'))
J.append(('SET', '- 黄盖 Lv3「所有单位」的范围未定',
          '- ~~黄盖 Lv3「所有单位」的范围未定~~ → ' + STAMP + '：主表已写死为「我方所有单位」'))
# §9 下一步：整块失效
J.append(('SET', '### 下一步（2026-10-08 给出的建议顺序）',
          '### ~~下一步（2026-10-08 给出的建议顺序）~~'))
J.append(('INS', '### ~~下一步（2026-10-08 给出的建议顺序）~~',
          '>\n> ' + HEAD + '。**第 0–4 步已全部完成**；现行顺序见本页 §3 顶部「⏳ 下一步顺序」行。'))
J.append(('BLK',
          '第 0 步  恢复数据可信（主表 → 引擎导出脚本 + 单一 params.json）\n'
          '  → 第 1 步  规则关门（时序 / 叠栈 / 军备时点 / 先手）\n'
          '  → 第 2 步  内容关门（~~四城固有能力~~ 已取消 10-08 + 3 处文本冲突 + 关键词总表）\n'
          '  → 第 3 步  ⭐ 效果原语审计（95 张卡 + 36 条统帅技能 + 12 条军备 → 原语 × 时机 × 参数）\n'
          '  → 第 4 步  引擎 v1.0\n'
          '  → 第 5 步  重跑基线\n'
          '  → 第 6 步  Demo',
          '（原文保留，一律按失效阅读）第 0 步 恢复数据可信 → 第 1 步 规则关门 → 第 2 步 内容关门\n'
          '  → 第 3 步 效果原语审计 → 第 4 步 引擎 v1.0 → 第 5 步 重跑基线 → 第 6 步 Demo\n'
          '  ✅ 已完成：第 0–4 步（数据层 / 规则关门 / 内容关门 / 效果原语表 / 垂直切片可玩）\n'
          '  ⏳ 未完成：第 5 步重跑基线（数值冻结中 → 顺延）· 第 6 步 Demo 完善'))
JOBS.append(('07-史料与索引/下一个对话从这里开始.md', J))

# ---------- ② 引擎 README §七：切片 2 已完成 ----------
JOBS.append(('tools/muf-engine/README.md', [
  ('SET', '**下一步：切片 2**',
   '3. ~~**下一步：切片 2** —— 接入剩余动作算子 + 军备值选项牌，让 2 阵营全卡池可玩；再补响应窗口与手动选目标。~~\n'
   '   ⛔ **已失效（2026-10-12 标记）**：**切片 2 已完成** —— `data/slice_v1.json` 的 meta 即'
   '「切片 2 · 沙河 vs 苍穹（全卡池）」，51 卡 / 2 统帅 Lv1–Lv2 / 军备 6。\n'
   '   现行下一步见 `07-史料与索引/下一个对话从这里开始.md` §3 = **切片 3（赤壁 + 镜庭）**。'),
]))

# ---------- ③ 完成度评估 gap 5 / gap 8 ----------
JOBS.append(('02-数值与评估/MUF-设计完成度评估-v1.md', [
  ('SET', '**统帅加成未重做**',
   '| 5 | ~~**统帅加成未重做**~~ | ⛔ **已失效（2026-10-12）**：**2026-10-08 定案永久取消、不再回归**'
   '（见《术语表》§十一）。原文：2026-10-05 删除、待回归；12 位统帅的强度全部悬空 |'),
  ('SET', '**配置未版本化**',
   '| 8 | ~~**配置未版本化**~~ | ⛔ **已失效（2026-10-12）**：**`tools/muf-engine/params.json` 已建立**'
   '（2026-10-09，单一参数文件）。原文：现在有 v1.2 / v4 / 2026-10-05 三套口径散在文档里，引擎需要一个**单一参数文件** |'),
]))

# ---------- ④ 数值建模基线 §12.2：统帅策略「待定」已定稿 ----------
JOBS.append(('02-数值与评估/MUF-数值建模基线-v1.md', [
  ('SET', '**苍穹神域、赤壁的统帅策略待定**，等你定。我的建议：',
   '~~**苍穹神域、赤壁的统帅策略待定**，等你定。我的建议：~~ → ⛔ **已失效（2026-10-12）**：'
   '12 位统帅已全部定稿（见 `04-统帅/`），且**统帅加成已永久取消**（2026-10-08）。原文保留：'),
]))

# ---------- ⑤ params.json：unresolved 四项已全部闭合 ----------
F_P = 'tools/muf-engine/params.json'
P_OLD = '''  "unresolved": [
    "回合完整时序（《玩法详解》§5.2 仅 6 步且整节标【推断】）",
    "优先权 / 法术叠栈（三档法术速度如何成栈、瞬时是否进栈）",
    "首回合先手方 / 攻击令牌初始归属",
    "军备值选项牌的使用时点（占不占行动环节）"
  ]'''
P_NEW = '''  "unresolved": [],

  "_unresolved_retired_20261012": [
    "\\u26d4 以下 4 项 2026-10-09 / 10-11 已全部闭合，原文保留（标记不重写）：",
    "\\u2460 回合完整时序 —— \\u2705 已定稿：《玩法详解》\\u00a75.2（四段分步 + 回合末顺序）+ \\u00a77.1（进攻七拍）",
    "\\u2461 优先权 / 法术叠栈 —— \\u2705 已定案：法术栈 LIFO；技能 = 单位牌携带的法术，同栈、可响应；同批技能左\\u2192右入栈、右\\u2192左结算",
    "\\u2462 首回合先手方 / 令牌归属 —— \\u2705 已定案：开局掷骰定先手；先手方同时持优先权与攻击令牌；令牌回合结束无条件移交",
    "\\u2463 军备选项牌使用时点 —— \\u2705 已定案：与常规卡完全一致（3 张不占手牌上限、可反复使用的手牌）"
  ]'''

# ---------- ⑥ 术语表 §十一：追加「文档状态类」登记 ----------
T_BLOCK = '''### 十一·附 · 文档状态类「已失效」登记（2026-10-12）

> **用途**：以下**不是机制退役**，而是**文档级过时**（登记项已闭合 / 计划已完成 / 缺口已裁决）。
> 与上表同为「已失效」的唯一出处；原文一律 ⛔ + 删除线保留，按失效阅读。

| # | 过时内容 | 失效日期 | 失效依据 | 已标注处 |
|---|---|---|---|---|
| 1 | 交接单 §3「第一优先：等他拍板赤壁的剩余项」（含赤壁 4 张离群 + 4 张偏离） | 2026-10-12 | 用户 2026-10-08 裁决「接受超模、**数值冻结**」→ 离群／偏离一律**挂账** | `07-史料与索引/下一个对话从这里开始.md` §3 / §9 内容层 |
| 2 | 交接单 §3 / §9「黄盖 Lv3『所有单位』范围未定」 | 2026-10-12 | 主表 `CC-02` Lv3 已写死为「赋予**我方**所有单位决斗和 +2/+2」 | 同上 |
| 3 | 交接单 §3 / §9「`muf-sim` 的 `COPIES = 2` 需新增构筑采样层、作废实验 #005」 | 2026-10-12 | `tools/muf-sim/` 已**降级为历史证据**；现行引擎 = `tools/muf-engine/`（`export_data.py` 导主表） | 同上 |
| 4 | 交接单 §9 数据层 3 条（muf_sim 跑旧配表 / 引擎头注释第 27 行 / 引擎无主表导出层） | 2026-10-12 | 2026-10-10 已解决（数据层由 `export_data.py` 导出，103 卡） | 同上 §9 数据层（已有 ✅ 横幅，另补 ⛔ 行） |
| 5 | 交接单 §9「下一步（2026-10-08 建议顺序）」第 0–6 步 | 2026-10-12 | 第 0–4 步全部完成（数据层 / 规则关门 / 内容关门 / 效果原语表 / 垂直切片可玩）；现行顺序见 §3 | 同上 §9 |
| 6 | 引擎 README §七 第 3 条「下一步：切片 2」 | 2026-10-12 | **切片 2 已完成**（`data/slice_v1.json` meta = 切片 2 · 沙河 vs 苍穹，51 卡 / 2 统帅 / 军备 6） | `tools/muf-engine/README.md` §七 |
| 7 | 完成度评估 gap #5「统帅加成未重做」 | 2026-10-12 | 2026-10-08 定案**永久取消、不再回归** | `02-数值与评估/MUF-设计完成度评估-v1.md` |
| 8 | 完成度评估 gap #8「配置未版本化」 | 2026-10-12 | `tools/muf-engine/params.json` 已建立（2026-10-09，单一参数文件） | 同上 |
| 9 | `params.json` 的 `unresolved` 四项（回合时序 / 法术叠栈 / 先手令牌 / 军备时点） | 2026-10-12 | 四项 2026-10-09 · 10-11 已全部闭合；`unresolved` 清空，原文移入 `_unresolved_retired_20261012` | `tools/muf-engine/params.json` |
| 10 | 交接单 §3「两个缺口待他定 ① 映心照法 Lv2 的 20 点法术伤害」 | 2026-10-12 | 用户裁决**不改** —— 该牌就是**鼓励拼双阵营**的（门槛保留 20 点作为跨阵营激励） | `07-史料与索引/下一个对话从这里开始.md` §3 |
| 11 | 数值建模基线 §12.2「苍穹神域、赤壁的统帅策略待定，等你定」 | 2026-10-12 | 12 位统帅已全部定稿（`04-统帅/`）；统帅加成永久取消 | `02-数值与评估/MUF-数值建模基线-v1.md` §12.2 |

---

'''

TERM = '01-规则与内核/MUF-术语表-v1.md'
T_ANCHOR = '3. **`archive/` 与 `其他-零价值留档/` 一律不改**（历史快照，连同 `2026-09快照/`、`2026-10退役/`）。'


# ============================================================
def nl_of(s):
    return '\r\n' if '\r\n' in s[:4000] else '\n'


def process_line_ops(path, jobs, problems):
    raw = io.open(path, encoding='utf-8', newline='').read()
    nl = nl_of(raw)
    lines = raw.split(nl)
    cnt = 0
    for op in jobs:
        kind, anchor = op[0], op[1]
        if kind == 'BLK':
            raw = nl.join(lines)          # ⚠️ 必须先落回 raw，否则 BLK 会吃掉前面所有 SET/INS
            old = op[1].replace('\n', nl)
            new = op[2].replace('\n', nl)
            c = raw.count(old)
            if c != 1:
                problems.append('%s ｜ BLK `%s…` 命中 %d（期望 1）' % (path, old[:34].replace(nl, '\\n'), c))
                continue
            raw = raw.replace(old, new, 1); cnt += 1
            lines = raw.split(nl)
            continue
        idxs = [i for i, l in enumerate(lines) if anchor in l]
        if len(idxs) != 1:
            problems.append('%s ｜ %s `%s…` 命中 %d 行（期望 1）' % (path, kind, anchor[:34], len(idxs)))
            continue
        i = idxs[0]
        if kind == 'SET':
            lines[i] = op[2].replace('\n', nl)
        else:  # INS
            lines.insert(i + 1, op[2].replace('\n', nl))
        cnt += 1
    if not cnt:
        return 0
    return cnt, nl.join(lines)


def main():
    os.makedirs(BAK, exist_ok=True)
    total, files, problems = 0, 0, []

    for path, jobs in JOBS:
        if ONLY and not any(o in path for o in ONLY):
            continue
        r = process_line_ops(path, jobs, problems)
        if not r:
            continue
        cnt, out = r
        files += 1; total += cnt
        print('%-50s %2d 处' % (path, cnt))
        if APPLY:
            shutil.copy2(path, os.path.join(BAK, os.path.basename(path) + '.' + TS + '.bak'))
            io.open(path, 'w', encoding='utf-8', newline='').write(out)

    # params.json（CRLF 归一）
    s = io.open(F_P, encoding='utf-8', newline='').read()
    nl = nl_of(s)
    if ONLY and not any(o in F_P for o in ONLY):
        pass
    elif s.count(P_OLD.replace('\n', nl)) == 1:
        files += 1; total += 1
        print('%-50s %2d 处' % (F_P, 1))
        if APPLY:
            shutil.copy2(F_P, os.path.join(BAK, os.path.basename(F_P) + '.' + TS + '.bak'))
            io.open(F_P, 'w', encoding='utf-8', newline='').write(
                s.replace(P_OLD.replace('\n', nl), P_NEW.replace('\n', nl), 1))
    else:
        problems.append('%s ｜ unresolved 块命中 %d（换行=%s）' % (F_P, s.count(P_OLD.replace('\n', nl)), repr(nl)))

    # 术语表 §十一 登记
    t = io.open(TERM, encoding='utf-8', newline='').read()
    tnl = nl_of(t)
    anc = T_ANCHOR
    if ONLY and not any(o in TERM for o in ONLY):
        pass
    elif t.count(anc) == 1 and '十一·附 · 文档状态类' not in t:
        files += 1; total += 1
        print('%-50s %2d 处' % (TERM, 1))
        if APPLY:
            shutil.copy2(TERM, os.path.join(BAK, os.path.basename(TERM) + '.' + TS + '.bak'))
            io.open(TERM, 'w', encoding='utf-8', newline='').write(
                t.replace(anc, anc + tnl + tnl + T_BLOCK.replace('\n', tnl), 1))
    elif '十一·附 · 文档状态类' in t:
        print('%-50s 跳过（已登记）' % TERM)
    else:
        problems.append('%s ｜ 锚点命中 %d' % (TERM, t.count(anc)))

    print('-' * 68)
    print(('已落盘' if APPLY else '干跑') + '：文件 %d ／ 标记 %d 处' % (files, total))
    print(('⚠️ 异常：' + ' ; '.join(problems)) if problems else '无异常')


main()
