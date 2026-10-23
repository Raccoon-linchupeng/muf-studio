# -*- coding: utf-8 -*-
"""词条徽章「贴在立绘上」样张 · 4 种摆法
   背景：关键词行原来是普通流元素，会把 .ha(flex:1) 的立绘挤小 ⇒ 改成悬浮在图上。
"""
import base64, io, json, os, re
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
DEMO = os.path.join(ROOT, 'demo', 'index.html')
D = json.load(open(os.path.join(ROOT, 'data', 'muf_data.json'), encoding='utf-8'))
CARDS = {c['id']: c for c in D['cards']}

CSS_MAIN = '\n'.join(re.findall(r'<style[^>]*>(.*?)</style>', open(DEMO, encoding='utf-8').read(), re.S))

def uri(cid, w=200):
    p = os.path.join(ROOT, 'mockups', 'art', cid + '.jpg')
    if not os.path.isfile(p): return ''
    im = Image.open(p).convert('RGB'); h = int(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=70, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()

def card(cid, kws=None, variant='bl'):
    d = CARDS[cid]
    is_u = d.get('type') == '单位'
    kws = kws if kws is not None else (d.get('keywords_list') or [])
    art = ('<img src="%s" alt="">' % uri(cid)) if uri(cid) else ''
    chips = ''.join('<span class="kwchip">%s</span>' % k for k in kws)
    overlay = ('<div class="kv %s">%s</div>' % (variant, chips)) if kws and variant != 'inline' else ''
    name = d.get('name')
    inline = ('<span class="kwchip sm">%s</span>' % kws[0]) if (kws and variant == 'inline') else ''
    mid = '单位' if is_u else ((d.get('spell_speed') or '') + '法术')
    foot = '<div class="hfoot3"><span class="le">%s</span><span class="ty3">%s</span><span class="ri">%s</span></div>' % (
        ('⚔%s' % d.get('atk')) if is_u else '', mid, ('❤%s' % d.get('hp')) if is_u else '')
    eff = d.get('effect') if not is_u else (d.get('effect') or '')
    return ('<div class="hc show"><div class="hcc %s"><span class="costgem"><b>%s</b></span>'
            '<div class="ha">%s%s</div>'
            '<div class="hnm">%s%s</div><div class="heff">%s</div>%s</div></div>') % (
        d.get('faction_code', 'CB').lower(), d.get('cost'), art, overlay, name, inline, (eff or ''), foot)

VARIANTS = [
    ('bl', '① 立绘左下角（横排）', '最常见：不挡脸、不挡名字，视觉上像"贴纸"'),
    ('tl', '② 立绘左上角（横排）', '离费用宝石近，注意别和宝石打架'),
    ('tr', '③ 立绘右上角（竖排）', '多词条时不占宽度，但会压住画面右侧'),
    ('inline', '④ 贴在卡名右侧（同一行）', '完全不占立绘，但名字会被挤短'),
]

rows = []
for v, title, desc in VARIANTS:
    rows.append(
        '<h3>%s</h3><p>%s</p><div class="row">%s%s%s</div>' % (
            title, desc,
            card('CB-08', ['疾步'], v),
            card('CB-03', ['锁链', '法术'], v),
            card('CB-23', ['锁链', '法术', '疾步'], v),      # 多词条示意
        ))

out = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>词条贴法样张</title>
<style>__CSS__</style>
<style>
body{background:#12161c;margin:0;padding:24px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#d8dee8}
h1{font-size:17px;font-weight:600;margin:0 0 4px}
.sub{font-size:12px;color:#8a94a6;margin:0 0 18px;line-height:1.7}
h3{font-size:13.5px;font-weight:600;margin:22px 0 3px;color:#e8eef7}
p{font-size:11.5px;color:#8a94a6;margin:0 0 10px}
.row{display:flex;gap:14px;align-items:flex-end}
/* 悬浮词条 */
.kv{position:absolute;display:flex;gap:4px;z-index:6;pointer-events:none}
.kv.bl{bottom:6px;left:6px}
.kv.tl{top:6px;left:38px}
.kv.tr{top:6px;right:6px;flex-direction:column;align-items:flex-end}
.kwchip{font-size:9.5px;line-height:1.15;padding:2px 6px;border-radius:999px;
  background:rgba(8,12,18,.74);border:1px solid rgba(226,200,140,.6);color:#f2dca8;
  box-shadow:0 1px 3px rgba(0,0,0,.5);white-space:nowrap}
.kwchip.sm{font-size:9px;padding:1px 5px;margin-left:4px}
.hc .hnm{display:flex;align-items:center;justify-content:center;gap:0}
</style></head><body>
<h1>词条徽章 · 贴在立绘上的四种摆法</h1>
<p class="sub">现状问题：关键词行是普通流元素，把 <code>.ha</code>（flex:1 的立绘区）越挤越小。<br>
改法：徽章 <code>position:absolute</code> 悬浮在立绘上，立绘高度回到 100%。<br>
第三张是「多词条」示意（3 个词条：锁链 / 法术 / 疾步）。</p>
__ROWS__
</body></html>"""
out = out.replace("__CSS__", CSS_MAIN).replace("__ROWS__", "".join(rows))

p = os.path.join(ROOT, 'mockups', 'proto-kwchip.html')
open(p, 'w', encoding='utf-8').write(out)
print('写出', p, round(len(out) / 1024, 1), 'KB')
