# -*- coding: utf-8 -*-
"""苍穹 GD 批次审读：三闸门测量 + 3:4 裁切预览墙（卡面真实取景）"""
import os, sys, math, glob
from PIL import Image, ImageFilter, ImageDraw, ImageFont
from statistics import pstdev

ROOT = os.path.dirname(os.path.abspath(__file__))
FIX = os.path.join(ROOT, 'art-trial-20261021', 'gd-fixed')
MID = os.path.join(ROOT, 'art-trial-20261021', 'gd-mid')
CB  = os.path.join(ROOT, 'art', )
SD  = os.path.join(ROOT, 'art-trial-20261021', 'sd-fixed')


def stats(im):
    g = im.convert('L')
    hist = g.histogram()
    tot = sum(hist)
    # P5 / P95 / 中位
    acc = 0; p5 = p95 = med = 0
    for v, n in enumerate(hist):
        acc += n
        if p5 == 0 and acc >= tot * 0.05: p5 = v
        if med == 0 and acc >= tot * 0.50: med = v
        if acc >= tot * 0.95: p95 = v; break
    mean = sum(v * n for v, n in enumerate(hist)) / tot
    dr = p95 - p5
    # 48px 下采样 σ
    small = g.resize((max(1, g.width // 48), max(1, g.height // 48)), Image.LANCZOS)
    sd48 = pstdev(list(small.getdata()))
    # 笔触比 = σ(原-G(1.2)) / σ(原-G(6.0))
    f = g.filter(ImageFilter.GaussianBlur(1.2))
    c = g.filter(ImageFilter.GaussianBlur(6.0))
    import operator
    def sub(a, b): return Image.eval(Image.blend(a, b, 0.5), lambda x: x)  # placeholder
    la = list(g.getdata()); lf = list(f.getdata()); lc = list(c.getdata())
    df = [la[i] - lf[i] for i in range(len(la))]
    dc = [la[i] - lc[i] for i in range(len(la))]
    try:
        ratio = pstdev(df) / max(0.001, pstdev(dc))
    except Exception:
        ratio = 0
    sat = im.convert('HSV').split()[1]
    sath = sat.histogram(); satmean = sum(v * n for v, n in enumerate(sath)) / tot
    return dict(mean=round(mean, 1), med=med, dr=dr, sd48=round(sd48, 1),
                ratio=round(ratio, 3), sat=round(satmean, 1),
                w=im.width, h=im.height, ar=round(im.width / im.height, 3))


def crop34(im):
    """中心裁 3:4（卡面取景）"""
    w, h = im.size
    target = 0.75
    if w / h > target:            # 太宽 → 砍左右
        nw = int(h * target)
        return im.crop(((w - nw) // 2, 0, (w - nw) // 2 + nw, h))
    nh = int(w / target)          # 太高 → 砍上下
    top = int((h - nh) * 0.42)    # 略偏上，保头
    return im.crop((0, top, w, top + nh))


def wall(folder, out, cols=5, cell=(220, 293), tag=''):
    files = sorted(glob.glob(os.path.join(folder, 'GD-*.jpg')))
    rows = math.ceil(len(files) / cols)
    W = cols * (cell[0] + 8) + 8
    H = rows * (cell[1] + 22) + 8
    canvas = Image.new('RGB', (W, H), (18, 18, 20))
    d = ImageDraw.Draw(canvas)
    try:
        font = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 12)
    except Exception:
        font = ImageFont.load_default()
    recs = []
    for i, fp in enumerate(files):
        im = Image.open(fp).convert('RGB')
        st = stats(im)
        c = crop34(im).resize(cell, Image.LANCZOS)
        x = 8 + (i % cols) * (cell[0] + 8)
        y = 8 + (i // cols) * (cell[1] + 22)
        canvas.paste(c, (x, y))
        name = os.path.basename(fp).replace('.jpg', '')
        d.text((x + 2, y + cell[1] + 3), '%s %.0f/%.0f d%d r%.2f' % (name, st['mean'], st['med'], st['dr'], st['ratio']), fill=(200, 200, 200), font=font)
        recs.append((name, st))
    canvas.save(out, quality=90)
    print('WALL ->', out, canvas.size)
    return recs


def summarize(tag, files):
    if not files: print(tag, 'EMPTY'); return
    ms = [f[1]['mean'] for f in files]; md = [f[1]['med'] for f in files]
    print('%-12s n=%d  mean=%.1f  med=%.1f  DR_min=%d  sd48_min=%.1f  ratio_max=%.3f  sat=%.1f'
          % (tag, len(files), sum(ms) / len(ms), sum(md) / len(md),
             min(f[1]['dr'] for f in files), min(f[1]['sd48'] for f in files),
             max(f[1]['ratio'] for f in files), sum(f[1]['sat'] for f in files) / len(files)))
    fails = [f for f in files if f[1]['dr'] < 110 or f[1]['sd48'] < 35 or f[1]['ratio'] > 0.45]
    for n, s in fails:
        print('   FAIL', n, s)
    ars = {}
    for n, s in files: ars[s['ar']] = ars.get(s['ar'], 0) + 1
    print('   AR', ars)


if __name__ == '__main__':
    f1 = wall(FIX, os.path.join(ROOT, 'gd-crop34-fixed.jpg'))
    summarize('GD fixed', f1)
    f2 = wall(MID, os.path.join(ROOT, 'gd-crop34-mid.jpg'))
    summarize('GD mid', f2)
