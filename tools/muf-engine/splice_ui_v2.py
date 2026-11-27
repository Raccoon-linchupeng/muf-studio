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
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
DST = os.path.join(ROOT, 'demo', 'index.html')
UI = os.path.join(ROOT, 'ui', 'ui_v2.js')

# ⚠️ 2026-11-03：`--check` 是补上的**防呆**，起因是一次真实事故——
#    上次做反证时把 `setAttackLane()` 里的 `ui.attackers[uid] = lane;` 注释掉（换成「反证：不写入上阵草稿」），
#    反证做完**只还原了 ui_v2.js、没还原 demo**，于是那个坏版本被提交了。
#    后果：UI 里"拖到轨上阵"永不写入草稿 ⇒ `ui_test` 的交互路径空转 4000 步报红，
#    而当时 `sync_demo.py --check` 只校验 5 个 SYNC 段、**根本不看界面块** ⇒ 全绿放过。
#    ⛔ 教训：构建产物里的**每一段生成副本**都必须有漂移校验，只要有一段没校验，脏值就能一路进提交。


def read(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def _norm(s):
    return s.replace('\r\n', '\n').replace('\r', '\n')


def ui_block(html):
    """界面块正文（跳过 SYNC 段与兼容垫片）。找不到返回 None。"""
    for m in reversed(list(re.finditer(r'<script>([\s\S]*?)</script>', html))):
        body = m.group(1)
        if '/*=== SYNC ' in body or '兼容垫片' in body:
            continue
        return body
    return None


# 构建第 3 步 inline_art.py 会把 172 张立绘压成 base64 塞进界面块（blob 会从 333KB 涨到 6MB）。
# ⇒ 直接比正文永远不等。这里按 `demo/_art_index.json` 的 sha 反查，把 data URI **换回**原相对路径再比。
DATA_URI = re.compile(r'data:image/[a-z]+;base64,[A-Za-z0-9+/=]+')
ART_INDEX = os.path.join(ROOT, 'demo', '_art_index.json')


def _deinline(block):
    import hashlib
    import json
    sha2rel = {}
    try:
        with io.open(ART_INDEX, encoding='utf-8') as f:
            for it in json.load(f).get('items', []):
                sha2rel[it['sha']] = it['rel']
    except Exception:
        sha2rel = {}          # 没有索引就退化为"一律占位"：仍能查代码漂移，但查不出图片名改动

    def rep(m):
        u = m.group(0)
        return sha2rel.get(hashlib.sha1(u.encode('ascii')).hexdigest(), '@@ART@@')
    return DATA_URI.sub(rep, block)


def ui_drift(html):
    """返回 (是否一致, 反内联后字节, 源字节)。splice 写入时正文前后各有一个换行，比对时先剥掉。"""
    body = ui_block(html)
    if body is None:
        return (False, -1, -1)
    src = _norm(read(UI))
    b = _deinline(_norm(body))
    if b.startswith('\n'):
        b = b[1:]
    if b.endswith('\n'):
        b = b[:-1]
    return (b == src, len(b), len(src))


def main():
    html = read(DST)

    # ⭐ --check：只校验「demo 里的界面块 == ui/ui_v2.js」，不写文件（接进测试链，防脏值进提交）
    if '--check' in sys.argv:
        ok, have, want = ui_drift(html)
        if ok:
            print('  ✅ %-22s 已同步（%d 字节）' % ('ui/ui_v2.js', have))
            print('\n✅ demo/index.html 的界面块与 ui/ui_v2.js 一致')
            return 0
        if have < 0:
            print('  ❌ ui/ui_v2.js          **找不到界面脚本块**（demo 结构被破坏？）→ 跑 python splice_ui_v2.py')
        else:
            print('  ❌ %-22s **与源文件不一致**（内联 %d 字节 ≠ 源 %d 字节）→ 跑 python splice_ui_v2.py'
                  % ('ui/ui_v2.js', have, want))
        return 1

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

    # ⚠️ 不要在 out 上查 `REAL`：BGM 的 base64 里可能随机出现大写 "REAL"（2026-11-27 实测），
    #    会把正常构建误判成“垫片残留”。要查的是**界面源码**本身。
    assert 'REAL' not in ui_src, '⚠️ UI 源码里还残留 REAL 引用'
    with io.open(DST, 'w', encoding='utf-8', newline='') as f:
        f.write(out)
    print('✅ 已写回 %s（%.1f KB）' % (DST, os.path.getsize(DST) / 1024.0))
    print('写完后的脚本块数:', len(list(re.finditer(r'<script>[\s\S]*?</script>', out))))


if __name__ == '__main__':
    sys.exit(main())
