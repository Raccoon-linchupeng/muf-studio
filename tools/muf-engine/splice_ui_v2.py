# -*- coding: utf-8 -*-
"""构建第 1 步：把 demo/index.html 的界面层换成「引擎接管版」 ui/ui_v2.js

    · 保留：三段 SYNC 块（原样，由 sync_demo.py 维护）
    · 删掉：兼容垫片（REAL）—— v2 直接读 MUF_DATA
    · 替换：最后一段 <script>（原型表现层 + 演示层）→ ui/ui_v2.js

⏩ 2026-10-18 迁入 tools/muf-engine（原在 .workbuddy/tmp/，tmp 一清 UI 源码就没了）。
   ⛔ 构建三步顺序固定：splice_ui_v2.py → sync_demo.py → inline_art.py（必须最后）。
"""
import io
import os
import re

ROOT = os.path.dirname(os.path.abspath(__file__))
DST = os.path.join(ROOT, 'demo', 'index.html')
UI = os.path.join(ROOT, 'ui', 'ui_v2.js')


def read(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def main():
    html = read(DST)
    nl = '\r\n' if '\r\n' in html[:4000] else '\n'
    ui_src = read(UI).replace('\r\n', '\n').replace('\r', '\n')
    if nl == '\r\n':
        ui_src = ui_src.replace('\n', '\r\n')

    blocks = list(re.finditer(r'<script>[\s\S]*?</script>', html))
    kinds = []
    for m in blocks:
        b = m.group(0)
        kinds.append('sync' if '/*=== SYNC ' in b else ('shim' if '兼容垫片' in b else 'ui'))
    print('脚本块分类:', kinds)
    assert kinds.count('sync') >= 3, 'SYNC 段少于 3（数据/引擎/AI 必须都在）'
    assert kinds.count('ui') == 1, '应有 1 段界面脚本'
    assert kinds.count('shim') <= 1

    out = html
    ui_idx = [i for i, k in enumerate(kinds) if k == 'ui'][0]
    shim_idx = [i for i, k in enumerate(kinds) if k == 'shim']

    # ① 先删垫片（自后向前，避免位移）
    for i in reversed(shim_idx):
        m = blocks[i]
        out = out[:m.start()] + out[m.end():]

    # ② 再替换界面脚本（用原文定位）
    old_ui = blocks[ui_idx].group(0)
    assert out.count(old_ui) == 1, '界面脚本块定位失败'
    out = out.replace(old_ui, '<script>' + nl + ui_src + nl + '</script>', 1)

    assert 'REAL' not in out, '⚠️ 还残留 REAL 引用'
    with io.open(DST, 'w', encoding='utf-8', newline='') as f:
        f.write(out)
    print('✅ 已写回 %s（%.1f KB）' % (DST, os.path.getsize(DST) / 1024.0))
    print('写完后的脚本块数:', len(list(re.finditer(r'<script>[\s\S]*?</script>', out))))


if __name__ == '__main__':
    main()
