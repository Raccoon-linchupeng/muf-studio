#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""版本号工具：唯一真源是仓库根的 VERSION 文件（build.py / smoke.js 都读它）。

用法：
  python tools/release/version.py              # 打印当前版本 + 口径 + 发布清单
  python tools/release/version.py --bump       # 中小批次（测试与修复）：0.6.2 → 0.6.3
  python tools/release/version.py --minor      # 重大更新：0.6.3 → 0.7.0
  python tools/release/version.py --set 1.0.0  # 正式上线（首个数字 0→1）

⛔ 本脚本**只改 VERSION**，不碰 CHANGELOG。CHANGELOG 章节是编辑行为，由人把
   `## [Unreleased]` 里这一批的条目归入 `## [新版本号] · 日期`；
   `release_check.py` 会卡住"VERSION 在 CHANGELOG 里找不到对应章节"这种不一致。
"""
import io
import os
import re
import sys

ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
VERSION_FILE = os.path.join(ROOT, 'VERSION')
SEMVER = re.compile(r'^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+([0-9A-Za-z.-]+))?$')

RULES = """\
版本号口径（2026-11-23 用户定）：
  中版本号 = **重大更新**（规则改版 / 演出或架构换代 / 新玩法模式 / 新机制）  0.6.2 → 0.7.0
  小版本号 = **一个中小批次的测试与修复**（不论里面修了几条）                0.6.2 → 0.6.3
  大版本号 = 正式上线，首个数字 0→1                                       --set 1.0.0

⛔ 不用 alpha / beta / rc 这类预发布后缀。
⛔ 历史遗留的 `0.1.0-alpha.1` **保留不改写** —— 它带 `tag v0.1.0-alpha.1` 真的上过线（旧包戳里就是它），
   改它等于伪造已发布的版本号。下次升号时它自然被 `0.2.0` 取代。
"""


def read_ver():
    with io.open(VERSION_FILE, encoding='utf-8') as f:
        return f.read().strip()


def parse(v):
    m = SEMVER.match(v)
    if not m:
        raise SystemExit('❌ 不是合法 SemVer：%r（例：0.1.8）' % v)
    return int(m.group(1)), int(m.group(2)), int(m.group(3)), m.group(4)


def bump(cur):
    """中小批次：只涨小版本号；若当前带预发布后缀（历史遗留），一并去掉。"""
    major, minor, patch, _pre = parse(cur)
    return '%d.%d.%d' % (major, minor, patch + 1)


def bump_minor(cur):
    """重大更新：中版本 +1、小版本归零。"""
    major, minor, _patch, _pre = parse(cur)
    return '%d.%d.0' % (major, minor + 1)


def main(argv):
    cur = read_ver()
    if '--set' in argv:
        new = argv[argv.index('--set') + 1]
        parse(new)
    elif '--bump' in argv:
        new = bump(cur)
    elif '--minor' in argv:
        new = bump_minor(cur)
    elif '--level' in argv or '--stage' in argv:
        raise SystemExit('⛔ 已废弃：不用 alpha/beta/rc。中小批次用 `--bump`，'
                         '重大更新用 `--minor`，上线用 `--set 1.0.0`。')
    else:
        print('当前版本 : %s' % cur)
        print()
        print(RULES)
        print('发布清单（顺序不能换）：')
        print('  1) 把 `## [Unreleased]` 里这一批条目归入 `## [%s] · YYYY-MM-DD`' % cur)
        print('  2) python tools/release/version.py --bump        # 中小批次（修复）：小版本 +1')
        print('     或                      --minor           # 重大更新：中版本 +1、小版本归零')
        print('  3) 三步重建：splice_ui_v2.py → sync_demo.py → inline_art.py')
        print('     python tools/muf-engine/sync_demo.py --check   # 必须 14/14')
        print('  4) python tools/release/release_check.py          # 版本/章节/tag/戳 一致性')
        print('  5) python tools/release/build.py && node tools/release/smoke.js')
        print('  6) 提交 → 再 build 一次（dirty 变 false）→ git tag -a v%s' % cur)
        print('  7) 上传 dist → node tools/release/verify_online.js')
        return 0

    with io.open(VERSION_FILE, 'w', encoding='utf-8', newline='\n') as f:
        f.write(new + '\n')
    print('✅ VERSION: %s → %s' % (cur, new))
    print('⚠️ CHANGELOG 记得把这一批归入 `## [%s]`。' % new)
    return 0


if __name__ == '__main__':
    sys.exit(main(sys.argv[1:]))
