#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""把 demo 依赖的 3 个外部脚本**内联**进 demo/index.html，使它成为**自包含单文件**。

为什么必须这么做（2026-10-12 用户实测）：
    原 index.html 用 `<script src="../core/engine.js">` 引外部文件。一旦它被
    **单独打开 / 被"只 serve 一个 html"的预览服务托管**，三个外链全部 404 →
    `globalThis.MUF / MUF_AI / MUF_DATA` 全是 undefined → 末尾 `restart('SD')` 立刻抛异常
    → 所有 `onclick` 静默失效。**静态骨架还在，所以表现是"界面结构没问题、按钮点了没反应"**。
    作品集的定位是「双击即玩」，因此 demo 必须自包含。

用法：
    python sync_demo.py            # 源文件 → 写进 index.html（幂等；自动补标记块）
    python sync_demo.py --check    # 只校验：内联块与源文件不一致 → 退出码 1（防漂移，接到测试链里）

唯一权威源仍是 data/slice_v1.js · core/engine.js · core/ai.js；
index.html 里那三段是**生成副本**，禁止手改（改了会被本脚本覆盖）。
"""
import io
import os
import re
import sys

# ⭐ 界面块的漂移校验复用 splice_ui_v2 里的实现（两处口径必须一致，别再各写一份）
from splice_ui_v2 import ui_drift

ROOT = os.path.dirname(os.path.abspath(__file__))
HTML = os.path.join(ROOT, 'demo', 'index.html')
PARTS = [
    'data/slice_v1.js',
    'core/engine.js',
    # ⭐ 2026-11-16 征途段。**顺序与 node 侧的加载顺序不同，故意的**：
    #   node 测试把 journey_cards 放在 engine 之前（数据在加载期就进 CARD 表）；
    #   demo 单文件必须放在 engine **之后** —— 征途数据靠 MUF_JOURNEY.arm() 开局注入，
    #   加载期注入会让标准模式的图鉴/卡组编辑凭空多出 24 张征途卡。
    #   ⚠️ 改这段顺序前先读 core/journey.js 的 injectData 注释。
    'data/journey_cards.js',
    'data/journey_commanders.js',
    'data/journey_heroes.js',
    'core/journey_effects.js',
    'core/journey_commander_fx.js',
    'core/journey.js',
    'core/journey_mods.js',
    'core/run.js',
    'core/ai.js',
    'data/precons_v1.js',
    'data/bgm_v1.js',
]

# 标记块：<script>/*=== SYNC <相对路径> ===*/ …内容… /*=== /SYNC ===*/</script>
# ⚠️ 换行必须写 `\r?\n`：index.html 是 CRLF，而正则里的字面 `\n` 匹配不到 `\r\n`
#    （2026-10-12 踩到：锚点全不命中 → 脚本报「缺少标记块」）
PAT = re.compile(r'<script>/\*=== SYNC ([^\s]+) ===\*/\r?\n(.*?)\r?\n/\*=== /SYNC ===\*/</script>', re.S)


def nl_of(s):
    return '\r\n' if '\r\n' in s[:4000] else '\n'


def read(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def src_text(name, nl):
    """源文件正文，换行风格统一到 html 的那一种（避免混合换行）。"""
    t = read(os.path.join(ROOT, name))
    return t.replace('\r\n', '\n').replace('\r', '\n').replace('\n', nl)


def block(name, body, nl):
    return '<script>/*=== SYNC ' + name + ' ===*/' + nl + body + nl + '/*=== /SYNC ===*/</script>'


def main():
    check = '--check' in sys.argv
    html = read(HTML)
    nl = nl_of(html)

    # ① 老式外链 → 补上标记块（只在首次运行时命中）
    added = []
    for p in PARTS:
        tag = '<script src="../' + p + '"></script>'
        if tag in html:
            html = html.replace(tag, block(p, src_text(p, nl), nl), 1)
            added.append(p)

    # ② 收集所有标记块
    found = {m.group(1): m.group(2) for m in PAT.finditer(html)}
    missing = [p for p in PARTS if p not in found]
    if missing:
        # 自动补块：必须按 PARTS 顺序落位，**不能一股脑插到最后一个 <script> 前**。
        #   ⚠️ 2026-11-16 踩到：原来统一插到界面脚本之前，结果 journey_cards 落到 engine 之后，
        #      而 node 侧的加载顺序要求它在 engine 之前 —— 直接用会让征途卡进不了 CARD 表。
        #   demo 侧的正确顺序见 PARTS 上方注释（征途数据在 engine 之后，靠 arm() 注入）。
        for p in missing:
            anchor = None
            for q in PARTS[PARTS.index(p) + 1:]:
                m = re.search(r'<script>/\*=== SYNC ' + re.escape(q) + r' ===\*/', html)
                if m:
                    anchor = m.start()
                    break
            if anchor is None:                       # 末尾段（bgm）→ 落在界面脚本之前
                anchor = html.rfind('<script>')
            if anchor < 0:
                print('❌ 找不到插入点，无法补块：' + p)
                return 2
            html = html[:anchor] + block(p, src_text(p, nl), nl) + nl + html[anchor:]
        found = {m.group(1): m.group(2) for m in PAT.finditer(html)}
        added.extend(missing)
        print('  ➕ 自动补标记块：' + '、'.join(missing))

    # ③ 逐个同步 / 校验
    stale, changed = [], []
    new_html = html
    for p in PARTS:
        want = src_text(p, nl)
        have = found[p]
        if have == want:
            print('  ✅ %-22s 已同步（%d 字节）' % (p, len(have)))
            continue
        stale.append(p)
        if check:
            print('  ❌ %-22s **与源文件不一致**（内联 %d 字节 ≠ 源 %d 字节）→ 请跑 python sync_demo.py'
                  % (p, len(have), len(want)))
        else:
            new_html = new_html.replace(block(p, have, nl), block(p, want, nl), 1)
            changed.append(p)
            print('  ✏️  %-22s 已更新（%d → %d 字节）' % (p, len(have), len(want)))

    if check:
        # ⭐ 2026-11-03：**界面块也要校验**（第 6 段）。原来这里只看 5 个 SYNC 段，
        #   于是"反证时改坏的 demo 界面块"能一路混进提交（见 splice_ui_v2.py 顶部事故记录）。
        ui_ok, ui_have, ui_want = ui_drift(html)
        if ui_ok:
            print('  ✅ %-22s 已同步（%d 字节）' % ('ui/ui_v2.js', ui_have))
        else:
            stale.append('ui/ui_v2.js')
            print('  ❌ %-22s **与源文件不一致**（内联 %d 字节 ≠ 源 %d 字节）→ 请跑 python splice_ui_v2.py'
                  % ('ui/ui_v2.js', ui_have, ui_want))
        if stale:
            print('\n❌ demo/index.html 的内联脚本已过期 %d 段：%s'
                  % (len(stale), '、'.join(stale)))
            print('   修复：core/ data/ → python sync_demo.py ｜ ui/ → python splice_ui_v2.py')
            return 1
        print('\n✅ demo/index.html 自包含且与源文件一致（%d/%d 段）' % (len(PARTS) + 1, len(PARTS) + 1))
        return 0

    if added or changed:
        with io.open(HTML, 'w', encoding='utf-8', newline='') as f:
            f.write(new_html)
        tag = []
        if added:
            tag.append('补标记块 ' + '、'.join(added))
        if changed:
            tag.append('更新 ' + '、'.join(changed))
        print('\n✅ 已写入 demo/index.html（' + '；'.join(tag) + '）')
    else:
        print('\n✅ demo/index.html 已是最新，无需改动')
    return 0


if __name__ == '__main__':
    sys.exit(main())
