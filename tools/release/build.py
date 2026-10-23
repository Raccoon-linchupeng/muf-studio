# -*- coding: utf-8 -*-
"""构建发布物到 dist/（唯一发布入口）

做三件事：
  1. 读根目录 VERSION + git 短哈希 + 日期，生成 window.MUF_VERSION 注入 demo 副本；
  2. 复制 demo/index.html → dist/index.html（demo 本身已是自包含单文件）；
  3. 写 robots.txt（禁止索引）、_headers（Cloudflare noindex）、SHA256SUMS.txt。

用法：
    python tools/release/build.py
    python tools/release/build.py --out D:/tmp/muf-dist    # 可选输出目录

⚠️ 不改 demo/index.html（开发构建保持原样）；发布构建只落在 dist/（已 gitignore）。
"""
import os
import io
import sys
import json
import datetime
import hashlib
import subprocess

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DEMO = os.path.join(ROOT, 'tools', 'muf-engine', 'demo', 'index.html')
VERSION_FILE = os.path.join(ROOT, 'VERSION')


def read(p):
    with io.open(p, encoding='utf-8', newline='') as f:
        return f.read()


def git(*args):
    try:
        return subprocess.check_output(['git'] + list(args), cwd=ROOT,
                                       stderr=subprocess.DEVNULL).decode('utf-8').strip()
    except Exception:
        return ''


def main():
    out_dir = os.path.join(ROOT, 'dist')
    if '--out' in sys.argv:
        out_dir = os.path.abspath(sys.argv[sys.argv.index('--out') + 1])

    version = read(VERSION_FILE).strip() or '0.0.0-dev'
    build = git('rev-parse', '--short', 'HEAD') or 'nogit'
    dirty = bool(git('status', '--porcelain'))
    date = datetime.date.today().isoformat()

    html = read(DEMO)
    # ⭐ 2026-10-19：按 demo 内 DEV-ONLY 注释的契约，打包时剥离 <base href>（art 已内联为 data:URI，base 是隐患）
    if '<base href=' in html:
        lines = [ln for ln in html.split('\n') if '<base href=' not in ln and 'DEV-ONLY' not in ln]
        html = '\n'.join(lines)
    # 只拦"已注入的版本戳"；UI 源码里本来就有 `window.MUF_VERSION` 的读取语句
    if 'window.MUF_VERSION={' in html:
        print('❌ demo 里已存在注入的版本戳（可能是上一次发布构建误写进了 demo）')
        return 2

    nl = '\r\n' if '\r\n' in html[:4000] else '\n'
    meta = {'version': version, 'build': build, 'date': date, 'dirty': dirty}
    stamp = ('<script>window.MUF_VERSION=' +
             json.dumps(meta, ensure_ascii=False, separators=(',', ':')) +
             ';</script>')
    if '</body>' not in html:
        print('❌ demo 缺少 </body>，无法注入版本戳')
        return 2
    html = html.replace('</body>', stamp + nl + '</body>', 1)

    if not os.path.isdir(out_dir):
        os.makedirs(out_dir)
    index = os.path.join(out_dir, 'index.html')
    with io.open(index, 'w', encoding='utf-8', newline='') as f:
        f.write(html)

    with io.open(os.path.join(out_dir, 'robots.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('User-agent: *\nDisallow: /\n')
    with io.open(os.path.join(out_dir, '_headers'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('/*\n  X-Robots-Tag: noindex, nofollow\n')

    data = open(index, 'rb').read()
    sha = hashlib.sha256(data).hexdigest()
    with io.open(os.path.join(out_dir, 'SHA256SUMS.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('%s *index.html\n' % sha)

    print('✅ 发布构建完成')
    print('   版本   : v%s%s' % (version, ' (dirty)' if dirty else ''))
    print('   构建   : %s · %s' % (build, date))
    print('   输出   : %s' % index)
    print('   体积   : %.2f MB' % (len(data) / 1048576.0))
    print('   SHA256 : %s' % sha)
    return 0


if __name__ == '__main__':
    sys.exit(main())
