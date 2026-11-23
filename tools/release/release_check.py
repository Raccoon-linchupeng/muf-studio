#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""发布一致性闸门：把"版本号 / CHANGELOG / tag / dist / 工作区"五处对齐一次查完。

为什么要有它：2026-10-20 ～ 11-23 之间 `VERSION` 一直停在 `0.1.0-alpha.1`，
而 CHANGELOG 顶部堆了 35 个 `## [Unreleased]` 批次、线上停在 `build:29d91ab` ——
**没有任何一格闸门会因为"忘了切版本号"而变红**。本脚本就是那一格。

用法：
  python tools/release/release_check.py            # 常规检查（工作区脏只警告）
  python tools/release/release_check.py --strict   # 正式发版：工作区必须干净

退出码：0 全过 · 1 有硬失败（不能发布）
"""
from __future__ import annotations

import io
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VERSION_FILE = os.path.join(ROOT, 'VERSION')
CHANGELOG = os.path.join(ROOT, 'CHANGELOG.md')
DIST = os.path.join(ROOT, 'dist', 'index.html')
SEMVER = re.compile(r'^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$')

fails, warns = [], []


def fail(msg):
    fails.append(msg)
    print('  ❌ ' + msg)


def warn(msg):
    warns.append(msg)
    print('  ⚠️  ' + msg)


def ok(msg):
    print('  ✅ ' + msg)


def git(*args):
    p = subprocess.run(['git'] + list(args), cwd=ROOT, capture_output=True, text=True, encoding='utf-8')
    return p.returncode, (p.stdout or '').strip(), (p.stderr or '').strip()


def parse(v):
    m = SEMVER.match(v.strip().lstrip('v'))
    if not m:
        return None
    return (int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4))


def gt(a, b):
    """SemVer 比较：a > b 返回 True。数字段逐段比；同版本时"无后缀" > "有后缀"。"""
    pa, pb = parse(a), parse(b)
    if not pa or not pb:
        return False
    if pa[:3] != pb[:3]:
        return pa[:3] > pb[:3]
    prea, preb = pa[3], pb[3]
    if prea is None and preb is None:
        return False
    if prea is None:
        return True
    if preb is None:
        return False
    ia, ib = prea.split('.'), preb.split('.')
    for x, y in zip(ia, ib):
        if x == y:
            continue
        xn, yn = x.isdigit(), y.isdigit()
        if xn and yn:
            return int(x) > int(y)
        if xn != yn:
            return xn                      # 数字标识 < 字母标识
        return x > y
    return len(ia) > len(ib)


def main(argv):
    strict = '--strict' in argv
    print('=== 发布一致性检查 ===')

    # ① VERSION 合法
    if not os.path.exists(VERSION_FILE):
        fail('根目录没有 VERSION 文件（build.py / smoke.js 都读它）')
        return 1
    ver = io.open(VERSION_FILE, encoding='utf-8').read().strip()
    if parse(ver) is None:
        fail('VERSION 不是合法 SemVer：%r' % ver)
        return 1
    ok('VERSION = %s' % ver)

    # ② CHANGELOG 里有这一版的章节
    changelog = io.open(CHANGELOG, encoding='utf-8').read()
    pat = re.compile(r'^##\s*\[%s\]' % re.escape(ver), re.M)
    if pat.search(changelog):
        ok('CHANGELOG 有 `## [%s]` 章节' % ver)
    else:
        fail('CHANGELOG 里找不到 `## [%s]` —— 改了 VERSION 却没归并章节，玩家看到的版本号在变更记录里不存在' % ver)

    # ③ 必须留一个 Unreleased 给下一批
    if re.search(r'^##\s*\[Unreleased\]', changelog, re.M):
        ok('保留了 `## [Unreleased]` 占位（下一批有地方写）')
    else:
        fail('CHANGELOG 没有 `## [Unreleased]` 占位 —— 下一批会又往正式章节里塞，重演积压')

    # ③.5 已发布记录（RELEASE.json）—— 后面 tag 检查与 dist 检查都要用
    import json as _json
    pub = None
    pub_path = os.path.join(ROOT, 'RELEASE.json')
    if os.path.exists(pub_path):
        try:
            pub = _json.loads(io.open(pub_path, encoding='utf-8').read())
        except Exception:
            pub = None

    # ④ tag：不能重名，且必须比历史 tag 新（tag 判据要用 HEAD，先取）
    _rc, head, _ = git('rev-parse', '--short', 'HEAD')

    # ④.1 tag 重名 / 单调
    rc, tags, _ = git('tag', '-l')
    taglist = [t for t in tags.split('\n') if t.strip()]
    if ('v' + ver) in taglist:
        # 这个号已经发布过。「复查已发布状态」和「想用同一个号再发一份不同内容」必须分开：
        #   · dist 仍是发布记录里那份（sha256 一致）⇒ 只是复查，放行；HEAD 前进多少都不管
        #   · dist 变了 ⇒ 你想拿已经用掉的号再发一次内容 ⇒ 红灯（已发布的号不可复用）
        if not os.path.exists(DIST):
            ok('v%s 已发布（tag 在；当前没有 dist，无内容可比）' % ver)
        elif pub and pub.get('version') == ver and pub.get('dist_sha256') == \
                __import__('hashlib').sha256(io.open(DIST, 'rb').read()).hexdigest():
            ok('v%s 已发布（dist 仍是发布记录里那份；HEAD 前进不影响）' % ver)
        else:
            fail('tag v%s 已存在，且 dist 已不是发布记录里那份 —— 已发布的号不可复用（要改就发新号）' % ver)
    else:
        sem = [t for t in taglist if parse(t)]
        newer = [t for t in sem if gt(ver, t)]
        if sem and len(newer) == len(sem):
            ok('版本号高于所有历史 tag（最大 %s）' % max(sem, key=lambda t: parse(t)[:3]))
        elif sem:
            worse = [t for t in sem if not gt(ver, t)]
            fail('版本号不大于历史 tag：%s —— 版本号必须单调递增' % '、'.join(worse[:3]))

    # ⑤ 工作区 / 构建戳（head 已在 ④ 取过）
    rc2, dirty_out, _ = git('status', '--porcelain')
    dirty = bool(dirty_out)
    if dirty:
        n = len([x for x in dirty_out.split('\n') if x.strip()])
        (fail if strict else warn)('工作区有 %d 个未提交改动 ⇒ 构建戳会标 dirty:true，不是"可发布构建"' % n)
    else:
        ok('工作区干净（构建戳 dirty:false）')

    if os.path.exists(DIST):
        html = io.open(DIST, encoding='utf-8', errors='ignore').read()
        m = re.search(r'window\.MUF_VERSION=(\{[^}]*\})', html)
        if not m:
            fail('dist/index.html 里没有 MUF_VERSION 构建戳（不是 build.py 产物？）')
        else:
            import json
            import hashlib
            stamp = json.loads(m.group(1))
            # ⭐ 2026-11-23：发布之后 HEAD 一定会前进（哪怕只改文档），若仍要求 dist.build == HEAD，
            #   就会每天假红一次。⇒ 以 RELEASE.json（已发布记录）为准：dist 与发布记录一致 = 合法"已发布构建"，
            #   只是提示 HEAD 走到了前面；只有既不是当前提交、也不是已发布构建时才是真过期。
            #   （pub 在 ③.5 已加载）
            cur_sha = hashlib.sha256(io.open(DIST, 'rb').read()).hexdigest()
            is_pub = bool(pub) and stamp.get('version') == pub.get('version') \
                and stamp.get('build') == pub.get('build') \
                and stamp.get('dirty') == pub.get('dirty') \
                and cur_sha == pub.get('dist_sha256')
            if stamp.get('version') == ver and stamp.get('build') == head:
                ok('dist 构建戳对得上：v%s · %s · dirty=%s' % (stamp.get('version'), stamp.get('build'), stamp.get('dirty')))
            elif is_pub:
                rc2, behind, _ = git('rev-list', '--count', str(pub.get('build')) + '..HEAD')
                warn('dist 是**已发布构建** v%s · %s（线上已验证 %s）；HEAD 已前进 %s 个提交但未构建进 dist。'
                     '要发布新内容才 rebuild + 重新上传' % (pub.get('version'), pub.get('build'),
                                                  pub.get('url', ''), behind or '?'))
            elif stamp.get('version') != ver:
                fail('dist 是旧版：戳里 version=%s，VERSION=%s ⇒ 重新 build' % (stamp.get('version'), ver))
            else:
                fail('dist 既不是当前提交（build=%s / HEAD=%s）、也不是 RELEASE.json 记录的已发布构建'
                     ' ⇒ 重新 build' % (stamp.get('build'), head))
    else:
        warn('没有 dist/index.html（还没构建，或已清理）')

    print()
    if fails:
        print('❌ 不能发布：%d 条硬失败' % len(fails))
        for f in fails:
            print('   · ' + f)
        return 1
    print('✅ 一致性通过（警告 %d 条）' % len(warns))
    print()
    print('发布块（贴给用户 / 写进记忆用）：')
    print('  版本 %s · 提交 %s · dirty=%s · dist %s' % (
        ver, head, 'true' if dirty else 'false',
        ('%d 字节' % os.path.getsize(DIST)) if os.path.exists(DIST) else '(无)'))
    import hashlib
    if os.path.exists(DIST):
        h = hashlib.sha256(io.open(DIST, 'rb').read()).hexdigest()
        print('  dist SHA256 %s' % h)
    print('  下一步：上传 dist 后跑 `node tools/release/verify_online.js`')
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
