# -*- coding: utf-8 -*-
"""把 dist/index.html 里的 base64 资源**外置**成独立文件，并把引用改写为相对路径。

为什么要有这一步（2026-11-02 实测）：
    发布包 9.2MB 里 **6.1MB 是 base64 图片、2.5MB 是 base64 BGM**。
    base64 自带 33% 膨胀，而 JPEG/MP3 的 base64 几乎压不动 —— gzip 后仍有 6.90MB。
    ⇒ 玩家点开链接要等整包下完才看得到界面（4G 下 5–8 秒黑屏）。
    外置后 index.html ≈ 0.6MB，图片/BGM 变成可缓存、可按需取的独立请求。

命名规则：
    图片 → `assets/<原文件名>`（依据 inline_art.py 写的 demo/_art_index.json 还原）；
    模板内嵌图 → `assets/shell-*.jpg`（首页左右半图 + 战场底图这三张**直接写在 HTML 的
        <style> 里**，磁盘上没有对应源文件，所以按用途命名，而不是按哈希）；
    BGM  → `assets/bgm-<键名>.mp3`（依据 data/bgm_v1.js 的 cb/sd/gd/mz/home）；
    找不到来源的资源 → `assets/_<sha1 前 10>.jpg`（**不静默丢弃**，一定落盘）。

⚠️ 只动 dist/，不改 demo/：demo/index.html 仍是自包含单文件，供 WorkBuddy 预览。
⚠️ 外置后**不能再双击 index.html 听 BGM**（浏览器禁止 file:// 下 fetch 本地文件）；
   图片走 <img>/background-image 不受影响，界面照常。线上（http/https）一切正常。
"""
import os
import io
import re
import json
import base64
import hashlib

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
MUF = os.path.join(ROOT, 'tools', 'muf-engine')
ART_INDEX = os.path.join(MUF, 'demo', '_art_index.json')
BGM_SRC = os.path.join(MUF, 'data', 'bgm_v1.js')

URI_RE = re.compile(r'data:(?:image|audio)/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+')
BGM_RE = re.compile(r'(\w+):\s*"(data:audio/mpeg;base64,[A-Za-z0-9+/=]+)"')


def _sha(s):
    return hashlib.sha1(s.encode('ascii')).hexdigest()


def _art_names():
    """data URI 的 sha1 → 目标文件名（不带 assets/ 前缀）。"""
    out = {}
    if os.path.isfile(ART_INDEX):
        for it in json.load(io.open(ART_INDEX, encoding='utf-8'))['items']:
            rel = it['rel']
            name = rel.split('/', 1)[1] if '/' in rel else rel
            name = name.replace('/', '-')
            out[it['sha']] = name
    return out


def _bgm_names():
    out = {}
    if not os.path.isfile(BGM_SRC):
        return out
    body = io.open(BGM_SRC, encoding='utf-8').read()
    for key, uri in BGM_RE.findall(body):
        sha = _sha(uri)
        # ⭐ 2026-11-29：文件名带内容指纹（bgm-home.<sha8>.mp3）。
        #   起因：用户报「BGM 换过了，首页还是旧的」——磁盘上的 mp3 与 data/bgm_v1.js 指纹一致，
        #   纯粹是 CDN/浏览器按**同名文件**返回了上一次的缓存。
        #   ⇒ 内容变 ⇒ 文件名变 ⇒ URL 变，缓存自然失效；同内容重建仍是同一个名字，不制造垃圾。
        out[sha] = 'bgm-%s.%s.mp3' % (key, sha[:8])
    return out


# 这三张不是 mockups/ 里的文件，是**直接内嵌在 HTML <style> 里**的模板图。
# 按 CSS 选择器锚点认领，给个可读名字；认不到就退回哈希名（绝不猜）。
SHELL_ANCHORS = [
    (r'\.bbg\s*\{[^{}]*?url\(["\']?(data:image/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)', 'shell-battlefield.jpg'),
    (r'\.title-bg\s+\.half\.l\s*\{[^{}]*?url\(["\']?(data:image/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)', 'shell-title-l.jpg'),
    (r'\.title-bg\s+\.half\.r\s*\{[^{}]*?url\(["\']?(data:image/[A-Za-z0-9.+-]+;base64,[A-Za-z0-9+/=]+)', 'shell-title-r.jpg'),
]


def _shell_names(html):
    out = {}
    for pat, name in SHELL_ANCHORS:
        m = re.search(pat, html)
        if m:
            out[_sha(m.group(1))] = name
    return out


def run(out_dir):
    index_path = os.path.join(out_dir, 'index.html')
    if not os.path.isfile(index_path):
        return {'ok': False, 'why': '没有 %s' % index_path}
    html = io.open(index_path, encoding='utf-8', newline='').read()
    before = len(html.encode('utf-8'))

    names = _art_names()
    names.update(_shell_names(html))
    names.update(_bgm_names())

    assets = os.path.join(out_dir, 'assets')
    if not os.path.isdir(assets):
        os.makedirs(assets)
    for old in os.listdir(assets):                      # 清掉上一轮残留，避免孤儿文件越积越多
        try:
            os.remove(os.path.join(assets, old))
        except OSError:
            pass

    used = {}          # 文件名 → sha（撞名且内容不同时加后缀）
    stats = {'img': 0, 'audio': 0, 'bytes': 0, 'unknown': 0, 'reused': 0}

    def repl(m):
        uri = m.group(0)
        sha = _sha(uri)
        name = names.get(sha)
        if name is None:
            ext = 'mp3' if uri.startswith('data:audio') else 'jpg'
            name = '_%s.%s' % (sha[:10], ext)
            stats['unknown'] += 1
        elif name in used and used[name] != sha:
            base, dot, ext = name.rpartition('.')
            name = '%s-%s.%s' % (base, sha[:6], ext)
        if used.get(name) == sha:
            stats['reused'] += 1
        else:
            used[name] = sha
            data = base64.b64decode(uri.split(',', 1)[1])
            with open(os.path.join(assets, name), 'wb') as f:
                f.write(data)
            stats['bytes'] += len(data)
            stats['audio' if uri.startswith('data:audio') else 'img'] += 1
        return 'assets/' + name

    html = URI_RE.sub(repl, html)
    io.open(index_path, 'w', encoding='utf-8', newline='').write(html)
    after = len(html.encode('utf-8'))

    left = len(URI_RE.findall(html))
    return {
        'ok': True,
        'img': stats['img'], 'audio': stats['audio'], 'unknown': stats['unknown'],
        'reused': stats['reused'], 'assetMB': stats['bytes'] / 1048576.0,
        'before': before / 1048576.0, 'after': after / 1048576.0,
        'left': left,
    }


if __name__ == '__main__':
    import sys
    out = os.path.join(ROOT, 'dist')
    if '--out' in sys.argv:
        out = sys.argv[sys.argv.index('--out') + 1]
    r = run(out)
    if not r['ok']:
        print('❌', r['why'])
        sys.exit(2)
    print('✅ 外置完成：图片 %d 张 / BGM %d 条 / 未知 %d 个（共 %.2f MB）'
          % (r['img'], r['audio'], r['unknown'], r['assetMB']))
    print('   index.html：%.2f MB → %.2f MB ｜ 残留内联 %d' % (r['before'], r['after'], r['left']))
