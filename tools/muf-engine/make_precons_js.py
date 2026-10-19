# -*- coding: utf-8 -*-
"""把 data/precons_v1.json 包成 data/precons_v1.js（`globalThis.MUF_PRECONS = …`）。

为什么要有这一步：
  · 预组的**唯一权威源**是 JSON（卡组配置的导入/导出也用同一份 schema）；
  · 但 demo 是「双击即玩」的自包含单文件，内联的必须是 JS 语句；
  · 所以照 `make_slice.py` 的老办法：JSON → JS 包装 → `sync_demo.py` 内联。

用法：
    python make_precons_js.py
    python make_precons_js.py --check   # 只校验 js 是否落后于 json（退出码 1）
"""
import io
import json
import os
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'data', 'precons_v1.json')
DST = os.path.join(ROOT, 'data', 'precons_v1.js')
HEAD = ('/* ⚠️ 自动生成，不要手改：源 = data/precons_v1.json（python make_precons_js.py 重新生成）\n'
        '   预组数据：8 套；schema = { name, faction, commanders[3], cards[30] } */\n'
        'globalThis.MUF_PRECONS = ')


def build():
    with io.open(SRC, encoding='utf-8') as f:
        data = json.load(f)
    body = json.dumps(data, ensure_ascii=False, indent=1)
    return HEAD + body + ';\n'


def main():
    check = '--check' in sys.argv
    want = build()
    have = None
    if os.path.exists(DST):
        with io.open(DST, encoding='utf-8', newline='') as f:
            have = f.read()
    if check:
        if have != want:
            print('❌ data/precons_v1.js 与 precons_v1.json 不一致（跑 python make_precons_js.py）')
            return 1
        print('✅ precons_v1.js 与 JSON 一致')
        return 0
    if have == want:
        print('✅ precons_v1.js 已是最新')
        return 0
    with io.open(DST, 'w', encoding='utf-8', newline='') as f:
        f.write(want)
    print('✅ 已生成 data/precons_v1.js（%.1f KB）' % (len(want.encode('utf-8')) / 1024.0))
    return 0


if __name__ == '__main__':
    sys.exit(main())
