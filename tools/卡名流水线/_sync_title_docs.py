# -*- coding: utf-8 -*-
"""
统帅称号 v5 · 文档同步（2026-10-12）
口径：只改「统帅被当作一张牌来点名」的地方——标题 + 名册表；
      不改「统帅作为示例/论据被引用」的正文与分析表。

用法： python _sync_title_docs.py          # 干跑（只报告）
       python _sync_title_docs.py --apply  # 落盘
"""
import io, os, sys, shutil, datetime

APPLY = '--apply' in sys.argv

T = {  # 名 -> 称号
    "拉美西斯二世": "不朽的建造者",
    "图特摩斯三世": "帝国的征服者",
    "克利奥帕特拉七世": "埃及艳后",
    "阿喀琉斯": "神怒",
    "赫拉克勒斯": "大力神",
    "珀尔修斯": "金雨之子",
    "周瑜": "江东大都督",
    "黄盖": "江表虎臣",
    "诸葛亮": "卧龙",
    "千镜织华": "增幅之主",
    "映心照法": "万法之瞳",
    "镜外无名": "不被映照者",
}

JOBS = []  # (文件, [(old, new, 期望次数), ...])

# ── 1. 04-统帅 两份：原标题里 5 条称号是旧 A 集残留，改成定稿
HEAD_OLD = {
    "克利奥帕特拉七世": "尼罗河的末代女王",
    "阿喀琉斯": "特洛伊的荣光",
    "赫拉克勒斯": "十二试炼的完成者",
    "珀尔修斯": "弑魔者",
    "黄盖": "三世老将",
}
for f in ['04-统帅/MUF-统帅技能定稿-v2.md', '04-统帅/MUF-统帅技能填写表-v3.md']:
    JOBS.append((f, [('%s — %s' % (n, o), '%s — %s' % (n, T[n]), 1)
                     for n, o in HEAD_OLD.items()]))

# ── 2. 04-统帅/曲线设计：统帅名册 12 行，加称号
COST = {"拉美西斯二世": 5, "图特摩斯三世": 4, "克利奥帕特拉七世": 6, "阿喀琉斯": 3,
        "赫拉克勒斯": 8, "珀尔修斯": 8, "周瑜": 3, "黄盖": 5, "诸葛亮": 3,
        "千镜织华": 2, "映心照法": 4, "镜外无名": 4}
JOBS.append(('04-统帅/MUF-统帅曲线设计与构筑多样性-v1.md',
             [('| %d | %s | %d |' % (i, n, COST[n]),
               '| %d | %s·%s | %d |' % (i, n, T[n], COST[n]), 1)
              for i, n in enumerate(T.keys(), 1)]))

# ── 3. 06-世界观：标题改用定稿称号，旧小传题降为斜体副题保留
VIGN = {
    "拉美西斯二世": "工期之王", "图特摩斯三世": "年鉴之主", "克利奥帕特拉七世": "双语之后",
    "珀尔修斯": "借来的人", "赫拉克勒斯": "十二之末", "阿喀琉斯": "短命不朽者",
    "周瑜": "等风的人", "黄盖": "最后才被认出的人", "诸葛亮": "明知不可为",
}
JOBS.append(('06-世界观/MUF-城邦与统帅世界观-v3.md',
             [('#### %s · %s' % (n, o), '#### %s · %s\n\n*%s*' % (n, T[n], o), 1)
              for n, o in VIGN.items()]))

# ── 4. 作品集（网页版 + PDF 生成源）：统帅名册 4 行
ROSTERS = [
    ("图特摩斯三世 · 拉美西斯二世 · 克利奥帕特拉七世",
     "图特摩斯三世·帝国的征服者 · 拉美西斯二世·不朽的建造者 · 克利奥帕特拉七世·埃及艳后"),
    ("阿喀琉斯 · 赫拉克勒斯 · 珀尔修斯",
     "阿喀琉斯·神怒 · 赫拉克勒斯·大力神 · 珀尔修斯·金雨之子"),
    ("周瑜 · 黄盖 · 诸葛亮",
     "周瑜·江东大都督 · 黄盖·江表虎臣 · 诸葛亮·卧龙"),
    ("千镜织华 · 映心照法 · 镜外无名",
     "千镜织华·增幅之主 · 映心照法·万法之瞳 · 镜外无名·不被映照者"),
]
for f in ['00-作品集总纲/作品集-网页版.html', '00-作品集总纲/build_portfolio_pdf.py']:
    JOBS.append((f, [(o, n, 1) for o, n in ROSTERS]))

# ── 5. 元文档：把"未落地"的登记改成"已落地"
JOBS.append(('02-数值与评估/MUF-设计完成度评估-v1.md', [
    ('| 7 | **镜庭三位统帅缺称号** | 世界观里已有（增幅之主 / 万法之瞳 / 不被映照者），主表未回填 |',
     '| 7 | ~~**统帅称号未回填主表**~~ | ✅ **2026-10-12 定稿并回填（12/12）**：口径＝「名称·称号」；'
     '定稿 = 拉美西斯二世·不朽的建造者 ／ 图特摩斯三世·帝国的征服者 ／ 克利奥帕特拉七世·埃及艳后 ／ '
     '阿喀琉斯·神怒 ／ 赫拉克勒斯·大力神 ／ 珀尔修斯·金雨之子 ／ 周瑜·江东大都督 ／ 黄盖·江表虎臣 ／ '
     '诸葛亮·卧龙 ／ 千镜织华·增幅之主 ／ 映心照法·万法之瞳 ／ 镜外无名·不被映照者 |', 1),
    ('今日重写完成（万乘之地 · 应召 · 定鼎）；缺统帅称号回填',
     '今日重写完成（万乘之地 · 应召 · 定鼎）；统帅称号已回填（2026-10-12，12/12）', 1),
]))
JOBS.append(('02-数值与评估/MUF-数据来源清单.md', [
    ('| **所有统帅 = 名称 + 称号；镜庭 = 四字名称 + 称号** |',
     '| **所有统帅 = 名称 + 称号；镜庭 = 四字名称 + 称号** ✅ **2026-10-12 已落地（12/12 回填主表）** |', 1),
]))

# ── 执行
bak_dir = '.workbuddy/tmp/titlesync_bak'
ts = datetime.datetime.now().strftime('%Y%m%d_%H%M%S')
os.makedirs(bak_dir, exist_ok=True)

total, files = 0, 0
problems = []
for f, subs in JOBS:
    if not os.path.exists(f):
        problems.append('缺文件 ' + f); continue
    s = io.open(f, encoding='utf-8', newline='').read()
    new = s
    cnt = 0
    for old, rep, want in subs:
        c = new.count(old)
        if c != want:
            problems.append('%s ｜ %s ｜ 命中 %d（期望 %d）' % (f, old[:40], c, want))
            continue
        new = new.replace(old, rep, c)
        cnt += c
    if cnt == 0:
        continue
    files += 1; total += cnt
    print('%-58s %2d 处' % (f, cnt))
    if APPLY:
        shutil.copy2(f, os.path.join(bak_dir, os.path.basename(f) + '.' + ts + '.bak'))
        io.open(f, 'w', encoding='utf-8', newline='').write(new)

print('-' * 70)
print(('已落盘' if APPLY else '干跑') + '：命中文件 %d ／ 替换 %d 处' % (files, total))
if problems:
    print('⚠️ 异常 %d 条：' % len(problems))
    for p in problems: print('   ', p)
else:
    print('无异常')
