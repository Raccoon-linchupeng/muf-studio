# -*- coding: utf-8 -*-
"""统帅立绘落地脚本（2026-10-27 v2）

用法：
  python make_cmd_art.py <原图> <CH-xx> [--fy 52] [--dry]

做四件事：
1. 裁水印（上 3.6% / 下 6.2%）→ 居中裁 3:4 → 存 mockups/art/<ID>.jpg（512×682）
2. 生成**校验图** `_check/<ID>-check.png`：10% 网格 + 建议取景窗 + 标注 —— 落地前必须看这张
3. 算卡面锚点：窗口只显示立绘约 55%，可用位移 45%
   fy = clamp((头顶% - 3) / 45 * 100)
   ⚠️ 头顶靠肤色启发式**只作建议**（实测 CH-01 会被沙色骗到 5%，CH-02 准确）
   拿不准就用 --fy 手工指定，值从校验图的网格上读
4. 把 fy 写进 ui/ui_v2.js 的 CMD_FY（重复跑不会重复加）

⚠️ 落地后必须重跑：splice_ui_v2.py → sync_demo.py → inline_art.py
"""
import io, os, re, sys
from PIL import Image, ImageDraw, ImageFont

ROOT = os.path.dirname(os.path.abspath(__file__))
ART = os.path.join(ROOT, 'mockups', 'art')
CHK = os.path.join(ROOT, 'mockups', '_check')
UI = os.path.join(ROOT, 'ui', 'ui_v2.js')
BOX_W, BOX_H = 93, 68


def guess_head(im):
    """肤色启发式：返回疑似『脸顶』的百分比。仅作建议。"""
    W, H = im.size
    xs = list(range(int(W * 0.25), int(W * 0.75), max(1, W // 100)))
    start = None
    for y in range(0, int(H * 0.6)):
        n = 0
        for x in xs:
            r, g, b = im.getpixel((x, y))
            if r > 95 and r >= g > b and 12 <= r - b <= 95 and 4 <= g - b <= 60:
                n += 1
        ok = (n / len(xs)) >= 0.10
        if ok:
            if start is None:
                start = y
            elif y - start >= 12:
                return start / H * 100
        else:
            start = None
    return None


def main():
    if len(sys.argv) < 3:
        print(__doc__); return
    src, cid = sys.argv[1], sys.argv[2]
    dry = '--dry' in sys.argv
    fy_arg = int(sys.argv[sys.argv.index('--fy') + 1]) if '--fy' in sys.argv else None

    im = Image.open(src).convert('RGB')
    W, H = im.size
    top, bot = int(H * 0.036), int(H * 0.062)
    im2 = im.crop((0, top, W, H - bot))
    w2 = min(im2.width, int(im2.height * 3 / 4))
    x0 = (im2.width - w2) // 2
    im3 = im2.crop((x0, 0, x0 + w2, im2.height)).resize((512, 682), Image.LANCZOS)

    scale = max(BOX_W / im3.width, BOX_H / im3.height)
    win_pct = (BOX_H / scale) / im3.height * 100
    room = 100 - win_pct
    head_pct = guess_head(im3)
    fy = fy_arg
    if fy is None:
        fy = max(0, min(100, round(((head_pct if head_pct else 25) - 3) / room * 100)))

    print('原图 %dx%d → 512x682 ｜ 窗口高 %.1f%% ｜ 肤色猜测头顶 %s ｜ 锚点 fy=%d%s'
          % (W, H, win_pct, ('%.1f%%' % head_pct) if head_pct else '未检出', fy,
             '（手工）' if fy_arg is not None else '（自动，需看校验图确认）'))

    # 校验图
    os.makedirs(CHK, exist_ok=True)
    chk = im3.copy(); d = ImageDraw.Draw(chk)
    f = ImageFont.truetype('C:/Windows/Fonts/msyh.ttc', 13)
    for p in range(0, 101, 10):
        y = int(chk.height * p / 100)
        d.line([(0, y), (chk.width, y)], fill=(255, 80, 80), width=1)
        d.text((3, min(chk.height - 14, y + 1)), str(p), fill=(255, 60, 60), font=f)
    lo = fy / 100 * room
    hi = lo + win_pct
    d.rectangle([0, int(chk.height * lo / 100), chk.width - 1, int(chk.height * hi / 100)], outline=(0, 220, 255), width=3)
    d.text((6, int(chk.height * lo / 100) + 4), 'fy=%d%% -> %.0f-%.0f%%' % (fy, lo, hi), fill=(0, 220, 255), font=f)
    out_chk = os.path.join(CHK, cid + '-check.png')
    chk.save(out_chk)
    print('校验图：', os.path.relpath(out_chk, ROOT), '（看这条青框是否完整包住头 + 上半身）')

    if dry:
        print('--dry：未写图/未改 ui_v2'); return

    dst = os.path.join(ART, cid + '.jpg')
    im3.save(dst, 'JPEG', quality=88, optimize=True, progressive=True)
    print('已写入', os.path.relpath(dst, ROOT))

    s = io.open(UI, encoding='utf-8').read()

    # ① 确保 ART 表里有这个键（Lv2/Lv3 变体常常还没有条目 ⇒ cmdArt 会退回 Lv1 的图！）
    # ⚠️ 同一 key 若在 ART 里已存在，**必须就地改**：JS 对象字面量里后写的覆盖先写的，
    #    往前面插一条新 key 不会生效（曾因此让游戏一直显示旧图）。
    pat = re.compile(r"'%s':\s*'art[^']*'" % re.escape(cid))
    if pat.search(s):
        s = pat.sub("'%s': 'art/%s.jpg'" % (cid, cid), s, count=1)
        print('ART 就地改 →', cid)
    else:
        am = re.search(r'var ART = \{\n', s)
        if am:
            s = s[:am.end()] + "  '%s': 'art/%s.jpg',\n" % (cid, cid) + s[am.end():]
            print('ART 新增 →', cid)
        else:
            print('⚠️ 没找到 ART 表，未补条目')

    # ② 写 CMD_FY
    m = re.search(r'var CMD_FY = \{[^}]*\};', s)
    if not m:
        print('⚠️ ui_v2.js 里没找到 CMD_FY，未写入锚点'); return
    body = m.group(0)
    if ("'%s'" % cid) in body:
        body2 = re.sub(r"'%s':\s*\d+" % cid, "'%s': %d" % (cid, fy), body)
    elif body.strip() == 'var CMD_FY = {};':
        body2 = "var CMD_FY = { '%s': %d };" % (cid, fy)
    else:
        body2 = body.replace('};', ", '%s': %d };" % (cid, fy))
    s = s.replace(body, body2, 1)
    io.open(UI, 'w', encoding='utf-8', newline='\n').write(s)
    print('CMD_FY →', re.search(r'var CMD_FY = \{[^}]*\};', s).group(0))
    print('⚠️ 重跑：splice_ui_v2.py → sync_demo.py → inline_art.py')


if __name__ == '__main__':
    main()
