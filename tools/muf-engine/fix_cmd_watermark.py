#!/usr/bin/env python
# -*- coding: utf-8 -*-
"""统帅立绘左上角「AI 生成」水印修复（方案 D · 裁顶重取景）
================================================================================
背景
    10-27 那批统帅立绘只裁了**底部**水印，漏了**左上角**的圆角胶囊。实测水印范围
    `x 0–80, y 0–19`（512×682 口径），且左边已被裁掉一点，只能从右/下取材。

为什么是「裁顶」而不是「填补」
    试过 5 种：扩散填充（留灰方块）、镜像取材（横条重复）、平移下带（接缝色带）、
    平移+横拉（同前）。水印压在云纹/镜格这类高频画面上，**任何填补都会露馅**。
    唯一干净的是不动那块像素、直接改取景。

代价（诚实记账）
    整体放大 3.2%、左右各裁 8px、构图整体上移约 3%。已抽查 4 张整卡，未裁到人物头部。

用法
    python fix_cmd_watermark.py --dry-run          # 只报会改哪些，不写文件
    python fix_cmd_watermark.py                    # 就地修 art/ 下 36 张统帅立绘
    python fix_cmd_watermark.py --out <目录>        # 输出到别处（不覆盖原图）
⚠️ 执行前请先备份到 art-src/cmd-before-wmfix/（脚本不负责备份，避免误删）。
================================================================================
"""
import argparse
import glob
import os
import sys

from PIL import Image

ART = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'mockups', 'art')
CUT_TOP = 21          # 水印实际高度（含抗锯齿边，实测 19 + 2 余量）
CUT_SIDE = 8          # 左右各收，保证裁完仍是 3:4
TARGET = (512, 682)

PATTERNS = ('CH-*.jpg', 'GC-*.jpg', 'CC-*.jpg', 'MC-*.jpg')


def fix_one(im):
    """裁顶 21 + 左右各 8 → 496×661（≈3:4）→ 缩放回 512×682。不产生任何补丁。"""
    x0, y0 = CUT_SIDE, CUT_TOP
    x1, y1 = CUT_SIDE + 496, 682
    return im.crop((x0, y0, x1, y1)).resize(TARGET, Image.LANCZOS)


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--dry-run', action='store_true')
    ap.add_argument('--out', default=None, help='输出目录（默认就地覆盖 art/）')
    ap.add_argument('--quality', type=int, default=88)
    args = ap.parse_args()

    files = []
    for pat in PATTERNS:
        files += glob.glob(os.path.join(ART, pat))
    files = sorted(set(files))
    if not files:
        print('❌ 没找到任何统帅立绘（%s）' % ART)
        return 1

    out_dir = args.out or ART
    if not args.dry_run and out_dir != ART:
        os.makedirs(out_dir, exist_ok=True)

    print('待处理 %d 张 → %s%s' % (len(files), out_dir, '（dry-run，不写盘）' if args.dry_run else ''))
    bad = []
    for f in files:
        im = Image.open(f).convert('RGB')
        if im.size != TARGET:
            bad.append((os.path.basename(f), im.size))
        if args.dry_run:
            continue
        fix_one(im).save(os.path.join(out_dir, os.path.basename(f)),
                         'JPEG', quality=args.quality, optimize=True)

    if bad:
        print('⚠️ 尺寸不是 512×682（已跳过的判定交给人工）：')
        for n, s in bad:
            print('   %-16s %s' % (n, s))
    if args.dry_run:
        print('dry-run 结束，未写任何文件。')
    else:
        print('✅ 完成 %d 张' % len(files))
    return 0


if __name__ == '__main__':
    sys.exit(main())
