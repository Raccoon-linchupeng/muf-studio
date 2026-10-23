# -*- coding: utf-8 -*-
"""用 demo 的真实样式表渲染新卡面结构（自检样张，不依赖浏览器）
   目的：确认「关键词居中 / 底部三段 / 军备身材 / 统帅去称号」在真 CSS 下不炸
"""
import base64, io, json, os, re
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
DEMO = os.path.join(ROOT, 'demo', 'index.html')
D = json.load(open(os.path.join(ROOT, 'data', 'muf_data.json'), encoding='utf-8'))
_src = open(os.path.join(ROOT, 'ui', 'ui_v2.js'), encoding='utf-8').read()
KWICON_PY = dict(re.findall(r"'([^']+)':\s*'(<svg.*?</svg>)'", _src))
# 额外样式（ensureStyles 运行时注入，不在 demo 的 <style> 里）——必须一起带上，否则自检页失真
_i = _src.find('function ensureStyles')
_blk = _src[_i:_i+40000]
_m = re.search(r"st\.textContent = \[(.*?)\]\.join\(", _blk, re.S)
_rules = re.findall(r"'((?:[^'\\]|\\.)*)'", _m.group(1)) if _m else []
EXTRA_CSS = '\n'.join(x.replace("\\'", "'") for x in _rules)
CARDS = {c['id']: c for c in D['cards']}
CMD = {c['id']: c for c in D['commanders']}

html = open(DEMO, encoding='utf-8').read()
styles = re.findall(r'<style[^>]*>(.*?)</style>', html, re.S)
CSS = '\n'.join(styles)
print('抽取 style 块', len(styles), '段，共', len(CSS), '字符')

def uri(cid, w=200):
    p = os.path.join(ROOT, 'mockups', 'art', cid + '.jpg')
    if not os.path.isfile(p): return ''
    im = Image.open(p).convert('RGB'); h = int(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=70, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()

def short(n):
    s = str(n or ''); i = s.find('·'); return s[:i] if i > 0 else s
def title(n):
    s = str(n or ''); i = s.find('·'); return s[i+1:] if i > 0 else ''

def hand(cid, cmdr=False):
    d = CMD[cid] if cmdr else CARDS[cid]
    is_u = cmdr or d.get('type') == '单位'
    kws = d.get('keywords_list') or []
    art = ('<img src="%s" alt="">' % uri(cid)) if uri(cid) else ('<div class="spellglyph">✦</div>')
    sp = d.get('spell_speed') or ''
    kw = ('<div class="kwrow">' + ''.join('<i title="%s">%s</i>' % (k, KWICON_PY.get(k, '')) for k in kws) + '</div>') if kws else ''
    eff = d.get('effect') if (not is_u) else (d.get('effect') or '')
    if cmdr:
        st = d['levels'][0]['stats']; a, h = st.split('·')[0].split('/')[:2]
        eff = d['levels'][0]['ability'] + '（Lv1）'
    else:
        a, h = d.get('atk'), d.get('hp')
    mid = '单位' if is_u else (sp + '法术')
    foot = '<div class="hfoot3"><span class="le">%s</span><span class="ty3">%s</span><span class="ri">%s</span></div>' % (
        ('⚔%s' % a) if is_u else '', mid, ('❤%s' % h) if is_u else '')
    return ('<div class="hc show"><div class="hcc %s"><span class="costgem"><b>%s</b></span>'
            '<div class="ha">%s%s</div><div class="hnm">%s</div><div class="heff">%s</div>%s</div></div>') % (
        d.get('faction_code', 'CB').lower(), d.get('cost'), art, kw,
        short(d.get('name')), (eff or ''), foot)

def board(cid):
    """棋盘卡（军营/战场 .cc）：特性也走立绘底部居中"""
    d = CARDS[cid]
    is_u = d.get('type') == '单位'
    kws = d.get('keywords_list') or []
    art = ('<img src="%s" alt="" style="width:100%%;height:100%%;object-fit:cover">' % uri(cid)) if uri(cid) else ''
    kw = ('<div class="kwrow">' + ''.join('<i title="%s">%s</i>' % (k, KWICON_PY.get(k, '')) for k in kws) + '</div>') if kws else ''
    return ('<div class="cc %s"><div class="ca">%s%s</div>'
            '<div class="cbar"><span class="stp atk">⚔%s</span><span class="nm">%s</span><span class="stp hp">❤%s</span></div></div>') % (
        d.get('faction_code', 'CB').lower(), art, kw, d.get('atk'), d.get('name'), d.get('hp'))

def arm(a):
    is_u = a['type'] == '单位'
    m = re.search(r'(\d+)\s*/\s*(\d+)', a.get('effect') or '')
    atk, hp = (m.group(1), m.group(2)) if (is_u and m) else ('0', '1')
    eff = '' if is_u else (a.get('effect') or '')
    mid = '单位' if is_u else ((a.get('spell_speed') or '') + '法术')
    foot = '<div class="hfoot3"><span class="le">%s</span><span class="ty3">%s</span><span class="ri">%s</span></div>' % (
        ('⚔%s' % atk) if is_u else '', mid, ('❤%s' % hp) if is_u else '')
    return ('<button class="armcard"><div class="hcc cb"><span class="supgem"><b>⟡%s</b></span>'
            '<span class="armtag" title="不占手牌、用后不进弃牌库、每回合可再用">∞</span>'
            '<div class="ha" style="display:grid;place-items:center;font-size:40px;color:#c0554a;opacity:.55">赤</div>'
            '<div class="hnm">%s</div>%s%s</div></button>') % (
        a['supply_cost'], a['name'], ('<div class="heff">%s</div>' % eff) if eff else '', foot)

arms = [a for a in D['armaments'] if a['faction_code'] == 'CB']
arms.sort(key=lambda a: a['tier'])

out = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8"><title>卡面自检（真 CSS）</title>
<style>__CSS__</style>
<style>__EXTRA__</style>
<style>
body{background:#12161c;margin:0;padding:26px;font-family:-apple-system,"PingFang SC","Microsoft YaHei",sans-serif;color:#d8dee8}
h3{font-size:14px;font-weight:600;margin:26px 0 10px;color:#e8eef7}
p{font-size:12px;color:#8a94a6;margin:0 0 12px}
.row{display:flex;gap:14px;align-items:flex-end}
.armdock-demo{display:flex;gap:10px;width:300px}
.armdock-demo .armcard{flex:1;cursor:default}
.boardrow{display:flex;gap:12px;align-items:flex-start}
.boardrow .cc{width:134px!important;height:179px!important}
</style></head><body>
<h3>手牌区（新结构）</h3>
<p>殿后之卒：关键词「疾步」在名称正上方居中 · 底部 ⚔4 / 单位 / ❤2　｜　出师表：法术不显示身材，中间是「瞬时法术」　｜　周瑜：卡面只显示本名</p>
<div class="row">__ROW__</div>

<h3>军备值区（加宽后的宽度示意 300px）</h3>
<p>巡哨舟：单位 → ⚔0 / 单位 / ❤2（不再是「0/2」文本）　｜　流矢 / 连环计：法术 → 中间是同步/瞬时</p>
<div class="armdock-demo">__ARM__</div>

<h3>军营 / 战场单位（.cc）</h3>
<p>特性也从右上角改到立绘底部居中，徽章缩小一号（13px）</p>
<div class="boardrow">__BOARD__</div>
</body></html>"""
out = (out.replace('__CSS__', CSS).replace('__EXTRA__', EXTRA_CSS)
          .replace('__ROW__', hand('CB-08') + hand('CB-22') + hand('CC-01', True))
          .replace('__ARM__', ''.join(arm(a) for a in arms))
          .replace('__BOARD__', board('CB-08') + board('CB-17') + board('CB-23')))

p = os.path.join(ROOT, 'mockups', 'proto-cardface-real.html')
open(p, 'w', encoding='utf-8').write(out)
print('写出', p, round(len(out) / 1024, 1), 'KB')
