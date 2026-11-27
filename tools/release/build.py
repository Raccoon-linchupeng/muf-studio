# -*- coding: utf-8 -*-
"""构建发布物到 dist/（唯一发布入口）

做三件事：
  1. 读根目录 VERSION + git 短哈希 + 日期，生成 window.MUF_VERSION 注入 demo 副本
     （⭐ 2026-10-24：注入点从 `</body>` 前改为 `</head>` 前 —— UI 脚本是**立即执行**的
        renderVersionStamp()，注入晚于它就永远读到 undefined，发布版会一直显示「DEV · 未发布」）；
  2. 复制 demo/index.html → dist/index.html（demo 本身已是自包含单文件）；
  3. ⭐ 2026-11-02 新增：把 base64 图片与 BGM **外置**到 dist/assets/（见 externalize.py）——
     demo 保持单文件供预览，发布包不再背着 6.1MB 图片 + 2.5MB BGM 的内联；
  4. 写 robots.txt（禁止索引）、_headers（Cloudflare noindex + assets 缓存）、SHA256SUMS.txt。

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


def safe_inject(html, stamp, nl):
    """把 stamp 插到「安全位置」，返回 (新 html, 位置说明)；找不到安全点返回 (None, None)。

    安全 = 注入点之前的 `<script` 与 `</script>` 数量相等（说明不在任何脚本内部）。
    优先 head 结束标签（必须在 UI 脚本执行前）；
    退化到 body 结束标签时取**最后一个**（字符串里的假标签通常出现在前面）。
    """
    if not html:
        return None, None
    candidates = []
    i = html.find('</head>')
    if i >= 0:
        candidates.append((i, 'head 结束标签之前（保证 UI 脚本执行前已就绪）'))
    j = html.rfind('</body>')
    if j >= 0:
        candidates.append((j, 'body 结束标签之前（无安全 head 点，退化兜底）'))
    for idx, why in candidates:
        head = html[:idx]
        if head.count('<script') == head.count('</script>'):
            return html[:idx] + stamp + nl + html[idx:], why
    return None, None


def main():
    out_dir = os.path.join(ROOT, 'dist')
    if '--out' in sys.argv:
        out_dir = os.path.abspath(sys.argv[sys.argv.index('--out') + 1])

    version = read(VERSION_FILE).strip() or '0.0.0-dev'
    build = git('rev-parse', '--short', 'HEAD') or 'nogit'
    # ⚠️ 2026-10-30 修：`dirty` 原来把 **dist/ 自己**也算进去 —— 而构建产物本来就是没提交的，
    #    于是每次发布都写 `dirty:true`，等于这个标志永远没信息。这里只统计 dist/ 之外的改动。
    _por = git('status', '--porcelain') or ''
    dirty = False
    for _ln in _por.splitlines():
        _p = _ln[3:].strip().strip('"')
        if _p.startswith('dist/'):
            continue
        dirty = True
        break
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
    # ⭐ 注入点必须在任何脚本之前：ui_v2.js 末尾是立即执行的 renderVersionStamp()，
    #   若注入在 body 结束标签之前（旧行为），它读到的是 undefined ⇒ 发布版永远显示「DEV · 未发布」。
    # ⚠️ 同时必须防"假标签"：HTML 里若出现字符串形式的结束标签（注释、JS 字面量都算），
    #   朴素 replace 会把 <script> 塞进另一段脚本内部，整包直接 SyntaxError。
    #   所以每个候选点都要求"它之前的 <script> 已全部闭合"，且 </body> 取**最后**一个。
    html, where = safe_inject(html, stamp, nl)
    if html is None:
        print('❌ 找不到安全的版本戳注入点（候选点都落在未闭合的 <script> 内部）')
        return 2

    if not os.path.isdir(out_dir):
        os.makedirs(out_dir)
    index = os.path.join(out_dir, 'index.html')
    with io.open(index, 'w', encoding='utf-8', newline='') as f:
        f.write(html)

    # ⭐ 2026-11-02：外置 base64 资源（必须在写完 index.html 之后、算 SHA 之前）
    sys.path.insert(0, HERE)
    import externalize
    ext = externalize.run(out_dir)

    with io.open(os.path.join(out_dir, 'robots.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('User-agent: *\nDisallow: /\n')
    with io.open(os.path.join(out_dir, '_headers'), 'w', encoding='utf-8', newline='\n') as f:
        # ⭐ 2026-11-27：HTML 改为短缓存 + 后台校验（原 max-age=0, must-revalidate
        #   让每次打开都要跨境回源，实测 TTFB 0–2.8s、偶发空响应）。
        #   300s 内本地秒开；过期后 stale-while-revalidate 先给旧版再后台更新。
        f.write('/*\n  X-Robots-Tag: noindex, nofollow\n'
                '  Cache-Control: public, max-age=300, stale-while-revalidate=3600\n\n'
                '/assets/*\n  Cache-Control: public, max-age=604800\n')

    # ⛔ 2026-11-27：**不要**在 dist 里生成 _worker.js。
    #   后端跑在独立 Pages 项目 `muf-api`（`muf-api.pages.dev`），由
    #   `tools/muf-engine/server/deploy.py --deploy` 单独部署。
    #   若把 _worker.js 放进 dist，用户拖 dist 覆盖 muf-demo 时整个游戏站会被改成 Worker 模式
    #   （实测首页 500），必须隔离。
    _wk_leftover = os.path.join(out_dir, '_worker.js')
    if os.path.exists(_wk_leftover):
        os.remove(_wk_leftover)
        print('   已移除 dist/_worker.js（后端不在本站）')

    data = open(index, 'rb').read()
    sha = hashlib.sha256(data).hexdigest()
    with io.open(os.path.join(out_dir, 'SHA256SUMS.txt'), 'w', encoding='utf-8', newline='\n') as f:
        f.write('%s *index.html\n' % sha)

    print('✅ 发布构建完成')
    print('   版本   : v%s%s' % (version, ' (dirty)' if dirty else ''))
    print('   构建   : %s · %s' % (build, date))
    print('   注入点 : %s' % where)
    print('   输出   : %s' % index)
    if ext.get('ok'):
        print('   外置   : 图片 %d 张 · BGM %d 条 · 资源共 %.2f MB（assets/）'
              % (ext['img'], ext['audio'], ext['assetMB']))
        print('   首包   : %.2f MB → %.2f MB（残留内联 %d）'
              % (ext['before'], ext['after'], ext['left']))
        if ext['unknown']:
            print('   ⚠️ 有 %d 个资源没匹配到原文件名，已按哈希名落盘' % ext['unknown'])
    else:
        print('   ⚠️ 外置跳过：%s' % ext.get('why'))
    print('   体积   : %.2f MB（index.html）' % (len(data) / 1048576.0))
    print('   SHA256 : %s' % sha)
    return 0


if __name__ == '__main__':
    sys.exit(main())
