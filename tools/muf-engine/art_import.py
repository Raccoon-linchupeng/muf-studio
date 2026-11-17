# -*- coding: utf-8 -*-
"""art_import.py —— 把即梦出的原图批量处理成卡面（512×682 · 3:4）

做四件事（顺序固定，不要换）：
  1. 切掉水印条：顶部「AI生成」徽标 + 底部「即梦AI」标（默认 4% / 5%，按实际调）
  2. 居中裁成 3:4（可用 --focus 指定裁切锚点，0~1 的相对位置）
  3. 缩放到 512×682（LANCZOS）
  4. 存成 JPEG q88 → mockups/art/<ID>.jpg

用法：
    python art_import.py                          # 处理 mockups/art-src/incoming/ 下全部
    python art_import.py --zoom 1.15              # 人物偏小时，裁得更紧（放大主体）
    python art_import.py --only DM-C4             # 只处理名字含 DM-C4 的
    python art_import.py --dry                    # 只打印将要做什么，不写文件

命名规则（决定游戏里能不能取到图）：
    统帅 Lv1     → DM-C4.png
    统帅 Lv2/Lv3 → DM-C4-lv2.png / DM-C4-lv3.png
    卡牌         → GD-X01.png
"""
import os
import sys
import io
import glob
import argparse

try:
    from PIL import Image
except ImportError:
    print('❌ 需要 Pillow：请用 ./.venv/Scripts/python.exe 运行')
    sys.exit(1)

HERE = os.path.dirname(os.path.abspath(__file__))
DEF_SRC = os.path.join(HERE, 'mockups', 'art-src', 'incoming')
DEF_OUT = os.path.join(HERE, 'mockups', 'art')

EXTS = ('.png', '.jpg', '.jpeg', '.webp')


def crop_wm(im, top_frac, bottom_frac):
    w, h = im.size
    top = int(round(h * top_frac))
    bot = int(round(h * bottom_frac))
    return im.crop((0, top, w, h - bot))


def crop_ratio(im, ratio, focus):
    """裁成指定宽高比；focus=(fx,fy) 是裁切窗口中心相对位置（0~1）。"""
    w, h = im.size
    cur = w / float(h)
    if abs(cur - ratio) < 1e-4:
        return im
    if cur > ratio:                      # 太宽 → 裁左右
        new_w = int(round(h * ratio))
        cx = int(round(w * focus[0]))
        x0 = max(0, min(w - new_w, cx - new_w // 2))
        return im.crop((x0, 0, x0 + new_w, h))
    new_h = int(round(w / ratio))        # 太高 → 裁上下
    cy = int(round(h * focus[1]))
    y0 = max(0, min(h - new_h, cy - new_h // 2))
    return im.crop((0, y0, w, y0 + new_h))


def zoom_in(im, z):
    """以中心为基准裁掉 (1-1/z) 的边，等于把主体放大。"""
    if z <= 1.0:
        return im
    w, h = im.size
    nw, nh = int(w / z), int(h / z)
    x0, y0 = (w - nw) // 2, (h - nh) // 2
    return im.crop((x0, y0, x0 + nw, y0 + nh))


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument('--src', default=DEF_SRC)
    ap.add_argument('--out', default=DEF_OUT)
    ap.add_argument('--wet', type=float, default=0.040, help='顶部水印裁掉比例')
    ap.add_argument('--web', type=float, default=0.050, help='底部水印裁掉比例')
    ap.add_argument('--zoom', type=float, default=1.0, help='裁紧倍数，>1 放大主体')
    ap.add_argument('--focus', default='0.5,0.5', help='裁切锚点 cx,cy（0~1）')
    ap.add_argument('--size', default='512x682')
    ap.add_argument('--only', default='')
    ap.add_argument('--dry', action='store_true')
    a = ap.parse_args()

    focus = tuple(float(x) for x in a.focus.split(','))
    tw, th = (int(x) for x in a.size.lower().split('x'))
    ratio = tw / float(th)

    if not os.path.isdir(a.src):
        print('❌ 找不到源目录：%s' % a.src)
        print('   先建目录并把即梦原图放进去（命名见脚本顶部说明）。')
        return 2

    files = sorted(f for f in glob.glob(os.path.join(a.src, '*'))
                   if f.lower().endswith(EXTS) and a.only in os.path.basename(f))
    if not files:
        print('目录里没有图片：%s' % a.src)
        return 1

    os.makedirs(a.out, exist_ok=True)
    print('源目录：%s' % a.src)
    print('输出到：%s' % a.out)
    print('-' * 64)
    ok = 0
    for f in files:
        name = os.path.splitext(os.path.basename(f))[0]
        dst = os.path.join(a.out, name + '.jpg')
        im = Image.open(f)
        im = im.convert('RGB')
        src_size = im.size
        im = crop_wm(im, a.wet, a.web)
        im = zoom_in(im, a.zoom)
        im = crop_ratio(im, ratio, focus)
        im = im.resize((tw, th), Image.LANCZOS)
        if a.dry:
            print('  %-16s %s → 预览 %dx%d（未写盘）' % (name, src_size, tw, th))
            continue
        im.save(dst, 'JPEG', quality=88, optimize=True, progressive=True)
        kb = os.path.getsize(dst) / 1024.0
        print('  ✅ %-16s %s → %s  %dx%d  %.0fKB' % (name, src_size, name + '.jpg', tw, th, kb))
        ok += 1

    print('-' * 64)
    print('完成 %d 张%s' % (ok, '（dry run）' if a.dry else ''))
    if ok:
        print('下一步：把新 ID 接进 ui/ui_v2.js 的 ART{}，再跑 sync_demo.py → splice_ui_v2.py → inline_art.py')
    return 0


if __name__ == '__main__':
    sys.exit(main())
