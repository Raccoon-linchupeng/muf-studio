# -*- coding: utf-8 -*-
"""按《美术验收标准 v1》§一 的**规定尺寸**测三闸门（纠正之前用 512 宽的错测法）

G1 动态范围：缩到 134×179 → P95 − P5          ≥ 110
G2 可读性  ：缩到  48×64  → 明度 σ              ≥  35
G3 笔触比  ：画面中心 300×300 主体区 → 细粒/块面 ≤ 0.45
"""
import os, sys, glob
from PIL import Image, ImageFilter
from statistics import pstdev

CARD = (134, 179)
TINY = (48, 64)


def L(im):
    return im.convert('L')


def g1(im):
    g = L(im).resize(CARD, Image.LANCZOS)
    h = g.histogram(); tot = sum(h); acc = 0; p5 = p95 = 0
    for v, n in enumerate(h):
        acc += n
        if p5 == 0 and acc >= tot * 0.05: p5 = v
        if acc >= tot * 0.95: p95 = v; break
    return p95 - p5


def g2(im):
    g = L(im).resize(TINY, Image.LANCZOS)
    return pstdev(list(g.getdata()))


def g3(im):
    g = L(im)
    w, h = g.size
    side = 300
    if w < side or h < side:
        s = min(w, h)
        box = ((w - s) // 2, (h - s) // 2, (w - s) // 2 + s, (h - s) // 2 + s)
    else:
        # 取 25%/20% 处的 300×300
        x = int(w * 0.25); y = int(h * 0.20)
        x = min(x, w - side); y = min(y, h - side)
        box = (x, y, x + side, y + side)
    r = g.crop(box)
    a = list(r.getdata())
    f = list(r.filter(ImageFilter.GaussianBlur(1.2)).getdata())
    c = list(r.filter(ImageFilter.GaussianBlur(6.0)).getdata())
    df = pstdev([a[i] - f[i] for i in range(len(a))])
    dc = pstdev([a[i] - c[i] for i in range(len(a))])
    return df / max(1e-6, dc)


def audit(pat, tag, verbose=False):
    fs = sorted(glob.glob(pat))
    rows = []
    for f in fs:
        im = Image.open(f).convert('RGB')
        rows.append((os.path.basename(f), g1(im), g2(im), g3(im)))
    if not rows:
        print(tag, 'EMPTY'); return
    fails = [r for r in rows if r[1] < 110 or r[2] < 35 or r[3] > 0.45]
    print('%-12s n=%2d  G1 min=%3d (avg %3.0f)  G2 min=%4.1f (avg %4.1f)  G3 max=%.3f (avg %.3f)  FAIL=%d'
          % (tag, len(rows), min(r[1] for r in rows), sum(r[1] for r in rows) / len(rows),
             min(r[2] for r in rows), sum(r[2] for r in rows) / len(rows),
             max(r[3] for r in rows), sum(r[3] for r in rows) / len(rows), len(fails)))
    for n, a, b, c in fails:
        print('     FAIL %-12s G1=%3d G2=%4.1f G3=%.3f' % (n, a, b, c))
    return rows


if __name__ == '__main__':
    M = 'tools/muf-engine/mockups'
    audit(M + '/art/CB-*.jpg', '赤壁 CB')
    audit(M + '/art/SD-*.jpg', '沙河 SD')
    audit(M + '/art-trial-20261021/gd-native/GD-*.jpg', '苍穹 GD(新)')
    audit(M + '/art-trial-20261021/gd-fixed/GD-*.jpg', '苍穹 GD(旧)')
