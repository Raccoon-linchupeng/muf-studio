# -*- coding: utf-8 -*-
"""生成卡面改版样张（可视化提案，不改 demo）
   1) 法术卡：隐藏身材 → 速度徽章
   2) 内容总览：列表视图
   3) 军备卡：与常规手牌同构（身材 / 速度 / 军备值图标 / 需选目标）
"""
import base64, io, json, os
from PIL import Image

ROOT = os.path.dirname(os.path.abspath(__file__))
D = json.load(open(os.path.join(ROOT, 'data', 'muf_data.json'), encoding='utf-8'))
CARDS = {c['id']: c for c in D['cards']}

def img_uri(cid, w=180):
    p = os.path.join(ROOT, 'mockups', 'art', cid + '.jpg')
    if not os.path.isfile(p):
        return ''
    im = Image.open(p).convert('RGB')
    h = int(im.height * w / im.width)
    im = im.resize((w, h), Image.LANCZOS)
    buf = io.BytesIO(); im.save(buf, 'JPEG', quality=68, optimize=True)
    return 'data:image/jpeg;base64,' + base64.b64encode(buf.getvalue()).decode()

def esc(s):
    return (str(s or '').replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;'))

def is_unit(c):
    return c.get('type') == '单位'

def card_html(cid, mode='now'):
    c = CARDS[cid]
    u = is_unit(c)
    art = img_uri(cid)
    kws = ''.join('<i class="kw">%s</i>' % k for k in (c.get('keywords_list') or []))
    if u:
        bar = '<span class="atk">⚔%s</span><span class="nm">%s</span><span class="hp">❤%s</span>' % (c.get('atk'), esc(c['name']), c.get('hp'))
    else:
        sp = c.get('spell_speed') or '法术'
        if mode == 'now':
            bar = '<span class="atk">⚔0</span><span class="nm">%s</span><span class="hp">❤0</span>' % esc(c['name'])
        else:
            bar = '<span class="sp">%s</span><span class="nm">%s</span>' % (esc(sp), esc(c['name']))
    return ('<div class="card%s">%s<div class="art" style="background-image:url(%s)"></div>'
            '<div class="bar">%s</div>%s</div>') % (
        ' spell' if not u else '', '<div class="cost">%s</div>' % c.get('cost'),
        art, bar, ('<div class="kws">%s</div>' % kws) if kws else '')

def arm_html(a, mode='now'):
    color = {'CB': '#c0554a', 'SD': '#c8a24a', 'GD': '#4a86c8', 'MZ': '#8f6bc0'}[a['faction_code']]
    glyph = {'CB': '赤', 'SD': '沙', 'GD': '苍', 'MZ': '镜'}[a['faction_code']]
    is_u = a['type'] == '单位'
    import re
    m = re.search(r'(\d+)\s*/\s*(\d+)', a.get('effect') or '')
    atk, hp = (m.group(1), m.group(2)) if (is_u and m) else ('0', '1')
    if mode == 'now':
        bar = '<span class="nm">%s</span>' % esc(a['name'])
        foot = '<div class="ty">%s</div>' % (('单位') if is_u else (a.get('spell_speed') or '') + ' · 军备')
        eff = '<div class="eff">%s</div>' % esc(a.get('effect'))
    else:
        if is_u:
            bar = '<span class="atk">⚔%s</span><span class="nm">%s</span><span class="hp">❤%s</span>' % (atk, esc(a['name']), hp)
            eff = '<div class="eff dim">军备单位 · 不占手牌</div>'
        else:
            bar = '<span class="sp">%s</span><span class="nm">%s</span>' % (esc(a.get('spell_speed') or '法术'), esc(a['name']))
            eff = '<div class="eff dim">%s</div>' % esc(a.get('effect'))
        foot = ''
    need = a['tier'] in (2, 3) and a['faction_code'] == 'CB'
    return ('<div class="card arm">'
            '<div class="cost armc">⟡%s</div><div class="inf">∞</div>%s'
            '<div class="art glyph" style="--fc:%s">%s</div>'
            '<div class="bar">%s</div>%s%s</div>') % (
        a['supply_cost'], ('<div class="need">需选目标</div>' if (mode != 'now' and need) else ''),
        color, glyph, bar, eff, foot)

cards = [c for c in D['cards'] if str(c.get('id', '')).startswith('CB-')]
cards.sort(key=lambda x: x['id'])
arms = [a for a in D['armaments'] if a['faction_code'] == 'CB']
arms.sort(key=lambda a: a['tier'])

rows = []
for c in cards:
    u = is_unit(c)
    stat = ('⚔%s / ❤%s' % (c.get('atk'), c.get('hp'))) if u else ((c.get('spell_speed') or '—') + ' · 法术')
    eff = c.get('effect') if c.get('effect') not in (None, '', '—') else ('—' if u else '')
    rows.append('<tr><td class="c">%s</td><td class="n">%s</td><td class="t">%s</td><td class="s">%s</td><td class="e">%s</td></tr>'
                % (c.get('cost'), esc(c['name']), '单位' if u else '法术', stat, esc(eff)))

HTML = """<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<title>卡面改版样张</title>
<style>
*{box-sizing:border-box}
body{margin:0;background:#12161c;color:#d8dee8;font:13px/1.6 -apple-system,"PingFang SC","Microsoft YaHei",sans-serif}
.wrap{max-width:980px;margin:0 auto;padding:28px 24px 60px}
h1{font-size:19px;font-weight:600;margin:0 0 6px}
h2{font-size:15px;font-weight:600;margin:34px 0 4px;color:#e8eef7}
.sub{color:#8a94a6;font-size:12.5px;margin:0 0 14px}
.tag{display:inline-block;font-size:11px;padding:1px 6px;border-radius:4px;background:#222a35;color:#9fb0c6;margin-left:6px}
.row{display:flex;gap:16px;align-items:flex-start;flex-wrap:wrap}
.card{position:relative;width:134px;height:179px;border-radius:9px;overflow:hidden;background:#1a2029;
  border:1px solid rgba(255,255,255,.08);box-shadow:0 6px 18px rgba(0,0,0,.45);flex:0 0 auto}
.card .art{position:absolute;inset:0 0 26px 0;background-size:cover;background-position:center 22%}
.card .art.glyph{display:flex;align-items:center;justify-content:center;font-size:44px;color:var(--fc);opacity:.5;
  background:radial-gradient(circle at 50% 40%, rgba(255,255,255,.06), transparent 70%)}
.card .bar{position:absolute;left:0;right:0;bottom:0;height:26px;display:flex;align-items:center;gap:4px;
  padding:0 6px;background:linear-gradient(180deg,rgba(10,13,18,.55),rgba(10,13,18,.95));font-size:11.5px}
.card .nm{flex:1;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;font-weight:500}
.atk{color:#f0c674}.hp{color:#e88b7d}
.sp{color:#9cc0e8;font-size:10.5px;padding:1px 4px;border:1px solid rgba(156,192,232,.45);border-radius:3px;white-space:nowrap}
.cost{position:absolute;left:4px;top:4px;min-width:19px;height:19px;border-radius:50%;display:flex;align-items:center;
  justify-content:center;font-size:11px;font-weight:600;background:#0f1319;border:1px solid #6d7f96;color:#cfe0f5}
.cost.armc{background:#241d10;border-color:#b99451;color:#f0c674;border-radius:5px;padding:0 4px}
.inf{position:absolute;right:5px;top:3px;font-size:13px;color:#8fb7e0}
.need{position:absolute;right:4px;top:24px;font-size:9.5px;padding:1px 3px;border-radius:3px;
  background:rgba(180,90,60,.22);color:#f0a98c;border:1px solid rgba(240,169,140,.35)}
.kws{position:absolute;left:5px;bottom:29px;display:flex;gap:3px}
.kw{font-size:9px;font-style:normal;padding:1px 4px;border-radius:3px;background:rgba(20,26,34,.85);color:#a9c0da;border:1px solid rgba(255,255,255,.1)}
.eff{position:absolute;left:0;right:0;bottom:26px;padding:4px 6px;font-size:9.5px;line-height:1.35;color:#c3cddb;
  background:linear-gradient(180deg,rgba(10,13,18,0),rgba(10,13,18,.92) 40%);max-height:44px;overflow:hidden}
.eff.dim{color:#93a1b5}
.ty{position:absolute;left:0;right:0;bottom:0;height:26px;display:flex;align-items:center;justify-content:center;
  font-size:10px;color:#93a1b5;background:rgba(10,13,18,.95)}
.note{color:#8a94a6;font-size:12px;margin-top:10px}
table{border-collapse:collapse;width:100%;font-size:12.5px;background:#161b23;border-radius:8px;overflow:hidden}
th,td{padding:7px 9px;border-bottom:1px solid rgba(255,255,255,.06);vertical-align:top;text-align:left}
th{background:#1d242e;color:#9fb0c6;font-weight:500;font-size:12px;position:sticky;top:0}
td.c{width:44px;color:#f0c674;text-align:center}
td.n{width:110px;color:#e6edf7;font-weight:500;white-space:nowrap}
td.t{width:52px;color:#93a1b5}
td.s{width:96px;color:#b6c6da;white-space:nowrap}
td.e{color:#c3cddb}
tr:hover td{background:#1b222c}
.old td{color:#7b8698}
.pill{font-size:11px;padding:2px 7px;border-radius:999px;background:#1f2836;color:#9fb0c6;margin-right:6px}
</style></head><body><div class="wrap">

<h1>卡面改版样张 · 三处对照</h1>
<p class="sub">这是给你看的提案样张（不改 demo），用真实卡名/数值/立绘。看完定稿我再落到 <code>ui_v2.js</code>。</p>

<h2>① 法术卡：不再显示 ⚔0 / ❤0<span class="tag">右侧是提案</span></h2>
<div class="row">__S1__</div>
<p class="note">单位牌保留身材；法术牌把身材位置换成<b>速度徽章</b>（瞬时 / 同步 / 延时），与手牌区现有规则一致。</p>

<h2>② 内容总览：加「列表视图」<span class="tag">一行一卡，效果全文可见</span></h2>
<p class="sub">卡片视图用来「看画」，列表视图用来「查效果 / 对数值」。可一键切换，默认列表。</p>
<div style="max-height:430px;overflow:auto;border-radius:8px">
<table><thead><tr><th>费</th><th>名称</th><th>类型</th><th>身材 / 速度</th><th>效果</th></tr></thead>
<tbody>__S2__</tbody></table></div>

<h2>③ 军备值选项：做成和常规牌一样<span class="tag">上=现状 / 下=提案</span></h2>
<p class="sub">现状的问题：单位军备看不到身材（身材被塞进了 effect 字段，卡面把 "0/2" 当效果显示），军备值费用与能量费用外观相同。</p>
<div class="row">__S3__</div>
<div class="row" style="margin-top:14px">%s</div>
<p class="note">提案要点：尺寸/结构与手牌卡一致；费用宝石改 <b>⟡</b>（军备值）；右上角 <b>∞</b> 保留；单位显示 ⚔/❤、法术显示速度；需要选目标的档位加红色小标。</p>

</div></body></html>
"""

sec1 = (card_html('CB-03', 'now') + card_html('CB-22', 'now') +
        '<div style="width:1px;background:rgba(255,255,255,.12);height:179px;margin:0 6px"></div>' +
        card_html('CB-03', 'fix') + card_html('CB-22', 'fix') + card_html('CB-01', 'fix'))
sec2 = ''.join(rows)
sec3 = ''.join(arm_html(a, 'now') for a in arms)
sec4 = ''.join(arm_html(a, 'fix') for a in arms)
HTML = (HTML.replace('__S1__', sec1).replace('__S2__', sec2)
            .replace('__S3__', sec3).replace('__S4__', sec4))

out = os.path.join(ROOT, 'mockups', 'proto-cardview.html')
open(out, 'w', encoding='utf-8').write(HTML)
print('写出', out, round(len(HTML) / 1024, 1), 'KB')
