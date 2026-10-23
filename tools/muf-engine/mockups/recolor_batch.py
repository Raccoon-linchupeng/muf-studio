# -*- coding: utf-8 -*-
"""苍穹 GD · 回归原生调子（v2）

根因（2026-10-23 查出）：
  上一版管线里我给所有图套了「定影到中位 61」——这个靶值是从**沙河**那轮来的。
  沙河原图偏暗（暮色）需要提亮；苍穹原图中位 79–135、mean 93–144，**本来就是通透的高空天光**。
  强行定影到 61 ⇒ 把一批亮图压暗了 30–60 级，这才是「太暗」的真因。
  教训：**定影靶值不能跨阵营复用**，管线只该做去水印/收画幅/降细粒/轻校正。

本脚本出两版：
  gd-native  —— 完全不碰色阶，只裁切 + 降细粒 + 轻饱和（真实基线）
  gd-unify   —— 同上 + 温和大 gamma 收敛（把阵营内的明度差收窄，不改变整体调子）
"""
import os, math
from PIL import Image, ImageFilter, ImageEnhance

ROOT = os.path.dirname(os.path.abspath(__file__))
SRC = os.path.join(ROOT, 'art')
TARGET = 108          # 统一版的收敛靶（≈ 原生均值，不是从沙河借来的）
G_LO, G_HI = 0.82, 1.25


def crop34(im):
    w, h = im.size
    im = im.crop((0, 0, w, int(h * 0.95)))
    w, h = im.size
    if w / h > 0.75:
        nw = int(h * 0.75); l = (w - nw) // 2
        return im.crop((l, 0, l + nw, h))
    nh = int(w / 0.75); t = int((h - nh) * 0.46)
    return im.crop((0, t, w, t + nh))


def median_l(im):
    h = im.convert('L').histogram(); tot = sum(h); acc = 0
    for v, n in enumerate(h):
        acc += n
        if acc >= tot * 0.5:
            return v
    return 128


def marks(im):
    g = im.convert('L'); h = g.histogram(); tot = sum(h)
    acc = 0; out = {}; mi = 0; ms = [0.05, 0.5, 0.95]
    for v, n in enumerate(h):
        acc += n
        while mi < 3 and acc >= tot * ms[mi]:
            out[ms[mi]] = v; mi += 1
    return out, sum(v * n for v, n in enumerate(h)) / tot


def run(name, unify, sat):
    d = os.path.join(ROOT, 'art-trial-20261021', name)
    os.makedirs(d, exist_ok=True)
    acc = {0.05: [], 0.5: [], 0.95: []}; means = []; gammas = []
    for i in range(1, 26):
        fp = os.path.join(SRC, 'GD (%d).png' % i)
        if not os.path.isfile(fp):
            continue
        im = crop34(Image.open(fp).convert('RGB'))
        im = Image.blend(im, im.filter(ImageFilter.GaussianBlur(1.4)), 0.60)
        if unify:
            m = median_l(im)
            g = math.log(TARGET / 255.0) / math.log(max(1, m) / 255.0)
            g = max(G_LO, min(G_HI, g))
            gammas.append(g)
            lab = im.convert('LAB'); L, A, B = lab.split()
            L = L.point(lambda v, _g=g: max(0, min(255, int(255 * ((v / 255.0) ** _g)))))
            im = Image.merge('LAB', (L, A, B)).convert('RGB')
        im = ImageEnhance.Color(im).enhance(sat)
        w, h = im.size
        im = im.resize((512, int(round(512 * h / w))), Image.LANCZOS)
        im.save(os.path.join(d, 'GD-%02d.jpg' % i), 'JPEG', quality=88, optimize=True)
        mk, mean = marks(im)
        for k in acc:
            acc[k].append(mk[k])
        means.append(mean)
    n = len(means)
    print('%-10s n=%d  mean=%.1f  P5=%.0f  P50=%.0f  P95=%.0f%s'
          % (name, n, sum(means) / n, sum(acc[0.05]) / n, sum(acc[0.5]) / n, sum(acc[0.95]) / n,
             ('  gamma %.2f–%.2f' % (min(gammas), max(gammas))) if gammas else ''))


if __name__ == '__main__':
    run('gd-native', False, 1.02)
    run('gd-unify', True, 1.02)
