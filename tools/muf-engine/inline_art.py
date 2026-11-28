# -*- coding: utf-8 -*-
"""把 demo/index.html 引用到的美术**内联为 base64 data URI**
   背景：WorkBuddy 预览（127.0.0.1/static-html）只发 index.html **单文件**，
        `art/…` 相对路径（<base href="../mockups/">）指向的 mockups/ 目录预览环境发不了 ⇒ 全部 404。
   做法：扫描 HTML 里的 `art/…` `art-anchor/…` `art-cand/…` 引用 → 读 mockups/<路径> →
        **压缩**（卡面最长边 360px / 城门高 900 / 战场宽 1600，JPEG q~72）→ base64 内联。
   ⚠️ 必须在 splice + sync **之后**跑（splice 会用 ui_v2.js 重建 UI 块，把内联冲掉）。
"""
import base64, io, os, re, sys, json, hashlib

ROOT = os.path.dirname(os.path.abspath(__file__))
DEMO = os.path.join(ROOT, 'demo', 'index.html')
MOCK = os.path.join(ROOT, 'mockups')
from PIL import Image

s = io.open(DEMO, encoding='utf-8', newline='').read()
size_before = len(s.encode('utf-8'))

refs = sorted(set(re.findall(r'(?:art|art-anchor|art-cand)/[A-Za-z0-9_.\-/]+?\.jpg', s)))
print('引用到的图片 %d 张' % len(refs))
total = 0
index = []          # ⭐ 2026-11-02：给发布构建「外置化」用（data URI → 原文件名）
for rel in refs:
    fp = os.path.join(MOCK, rel.replace('/', os.sep))
    if not os.path.isfile(fp):
        print('  ⚠️ 缺文件，跳过：', rel); continue
    im = Image.open(fp).convert('RGB')
    w, h = im.size
    # 压缩策略：卡面/角色图最长边 360；城门(gate-*)高 900；战场宽 1600
    if 'gate-' in rel:
        if h > 900: im = im.resize((int(w * 900 / h), 900))
    elif 'battlefield' in rel:
        if w > 1600: im = im.resize((1600, int(h * 1600 / w)))
    else:
        m = max(w, h)
        if m > 360: im = im.resize((int(w * 360 / m), int(h * 360 / m)))
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=72, optimize=True)
    uri = 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode('ascii')
    n = s.count(rel)
    s = s.replace(rel, uri)
    total += n
    index.append({'rel': rel, 'sha': hashlib.sha1(uri.encode('ascii')).hexdigest(), 'bytes': len(buf.getvalue())})
    print('  %-32s %6.1fKB → %6.1fKB ×%d' % (rel, os.path.getsize(fp) / 1024, len(buf.getvalue()) / 1024, n))

io.open(DEMO, 'w', encoding='utf-8', newline='').write(s)
# ⭐ 2026-11-29 修（幂等性）：HTML 已经是内联状态时 refs 为空、index 为空。
#   旧实现无条件写回 ⇒ 把上一次生成的好索引**清成空文件**，
#   发布构建随即失去"data URI → 原文件名"的依据，209 张图全部按哈希名落盘。
#   ⇒ 只有真的重建了索引才覆盖；否则保留原文件。
if index:
    io.open(os.path.join(ROOT, 'demo', '_art_index.json'), 'w', encoding='utf-8', newline='\n').write(
        json.dumps({'generated': __import__('datetime').date.today().isoformat(), 'items': index},
                   ensure_ascii=False, indent=1))
else:
    print('  ⚠️ 本次没有可内联的相对引用（HTML 已是内联态），保留原 _art_index.json 不清空')
size_after = len(s.encode('utf-8'))
print('替换引用 %d 处 ｜ HTML：%0.1fMB → %0.1fMB' % (total, size_before / 1048576, size_after / 1048576))
left = re.findall(r'(?:art|art-anchor|art-cand)/[A-Za-z0-9_.\-/]+?\.jpg', s)
print('残留相对引用：', len(left), ('（' + '、'.join(sorted(set(left))) + '）') if left else '')
