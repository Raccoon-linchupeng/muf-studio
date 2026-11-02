import base64, io, os

ART = 'tools/muf-engine/mockups/art/'
OUT = 'tools/muf-engine/mockups/proto-lv-foil.html'

def b64(p):
    return 'data:image/jpeg;base64,' + base64.b64encode(open(p, 'rb').read()).decode()

CARDS = [
    ('MC-01',     'lv1', 'mz', '千镜织华', 'Lv1', '原画，无箔面'),
    ('MC-01-lv2', 'lv2', 'mz', '千镜织华', 'Lv2', '一道高光扫 + 极淡箔纹'),
    ('MC-01-lv3', 'lv3', 'mz', '千镜织华', 'Lv3', '双扫 + 色散 + 描金框'),
    ('CC-01',     'lv1', 'cb', '周瑜',     'Lv1', '原画，无箔面'),
    ('CC-01-lv2', 'lv2', 'cb', '周瑜',     'Lv2', '一道高光扫 + 极淡箔纹'),
    ('CC-01-lv3', 'lv3', 'cb', '周瑜',     'Lv3', '双扫 + 色散 + 描金框'),
]

IMGS = {}
for c in CARDS:
    IMGS[c[0]] = b64(ART + c[0] + '.jpg')

HTML = r'''<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<title>MUF · 统帅卡面「箔面」动效 v2（无粒子）</title>
<style>
  :root{--bg:#0b0c10;--ink:#e8e9ee;--dim:#8b8f9c;--line:#23252e;--cw:200px}
  *{box-sizing:border-box}
  html,body{margin:0;background:var(--bg);color:var(--ink);font:13.5px/1.65 "Segoe UI","Microsoft YaHei",sans-serif}
  .wrap{max-width:1180px;margin:0 auto;padding:24px 22px 60px}
  h1{font-size:18px;margin:0 0 4px}
  .sub{color:var(--dim);font-size:13px;margin:0 0 18px}
  .sub b{color:#c9b98e}
  .bar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:22px}
  .bar button{background:#1c1f28;color:var(--ink);border:1px solid #2c3040;border-radius:7px;
    padding:7px 13px;font-size:13px;cursor:pointer}
  .bar button.on{background:#2e3444;border-color:#5b6b8c;color:#dfe8ff}
  h2{font-size:14px;margin:26px 0 12px;color:#c9b98e;font-weight:600}
  .row{display:flex;gap:18px;flex-wrap:wrap}
  .cell{width:var(--cw)}
  .cell .t{font-size:12.5px;margin-bottom:7px;color:#dcd6c4;height:34px}
  .cell .t small{color:var(--dim);font-weight:400;font-size:11.5px}

  /* ══ 卡 ══ */
  .card{position:relative;width:var(--cw);aspect-ratio:3/4;border-radius:10px;overflow:hidden;
    background:#0a0b0f;isolation:isolate;
    box-shadow:0 10px 26px -14px #000,0 0 0 1px #1c1f27}
  .card .art{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
  .lyr{position:absolute;inset:0;pointer-events:none}

  /* ── ① 箔面（金属微纹 + 本阵营色散，静态纹理，靠 background-position 极慢漂移） ── */
  .foil{
    background-image:
      /* 细密金属斜纹：模拟烫金膜的纹路 */
      repeating-linear-gradient(104deg,rgba(255,255,255,.07) 0 1px,transparent 1px 3px),
      /* 色散窄带：只取本阵营色相，不做全彩虹 */
      repeating-linear-gradient(100deg,
        var(--d1) 0 14px, var(--d2) 14px 28px, var(--d3) 28px 42px, transparent 42px 104px);
    background-size:auto,320% 100%;
    background-position:0 0,0 0;
    mix-blend-mode:screen;
    opacity:0;
    animation:drift 26s linear infinite;
    will-change:background-position;
  }
  @keyframes drift{
    0%{background-position:0 0,-10% 0}
    50%{background-position:0 0,55% 0}
    100%{background-position:0 0,-10% 0}
  }

  /* ── ② 高光扫带（GPU：只动 transform） ── */
  .sweep{overflow:hidden}
  .sweep::before,.sweep::after{
    content:'';position:absolute;top:-25%;bottom:-25%;left:0;width:26%;
    background:linear-gradient(90deg,transparent,var(--hi),transparent);
    transform:translateX(-140%) skewX(-11deg);
    will-change:transform;
    animation:sweep var(--sw) cubic-bezier(.45,0,.25,1) infinite;
  }
  .sweep::after{animation-delay:calc(var(--sw) / 2);opacity:.55;display:none}
  @keyframes sweep{
    0%{transform:translateX(-140%) skewX(-11deg)}
    52%,100%{transform:translateX(340%) skewX(-11deg)}
  }

  /* ── ③ 底部光呼吸（炉石做法：静止主体靠"背后那盏光在脉动"） ── */
  .glow{
    background:radial-gradient(ellipse 66% 40% at 50% 84%,var(--gl) 0%,transparent 70%);
    mix-blend-mode:screen;opacity:0;
    -webkit-mask-image:linear-gradient(180deg,transparent 42%,#000 78%);
    mask-image:linear-gradient(180deg,transparent 42%,#000 78%);
    animation:breathe 7.5s ease-in-out infinite;
    will-change:opacity;
  }
  @keyframes breathe{0%,100%{opacity:.16} 50%{opacity:.40}}

  /* ── ④ 描金框（炉石把"gilded border"当卖点） ── */
  .frame{
    box-shadow:inset 0 0 0 1px var(--edge), inset 0 0 26px -6px var(--gl);
    border-radius:inherit;opacity:0;
    animation:framePulse 5.4s ease-in-out infinite;
    will-change:opacity;
  }
  @keyframes framePulse{0%,100%{opacity:.30} 50%{opacity:.85}}

  /* ══ 分级：Lv1 什么都不加 ══ */
  .lv2 .foil{opacity:.16}
  .lv2 .sweep::before{--sw:9.2s;display:block}
  .lv2 .glow{animation-duration:8.5s}
  .lv2 .frame{display:none}

  .lv3 .foil{opacity:.30}
  .lv3 .sweep::before{--sw:7.0s;display:block}
  .lv3 .sweep::after{--sw:7.0s;display:block}
  .lv3 .glow{animation-duration:5.6s}
  .lv3 .frame{display:block}

  /* ══ 阵营色板：只在自己色相里取窄带，不做全彩虹 ══ */
  .mz{--d1:rgba(159,182,216,.30); --d2:rgba(200,220,245,.34); --d3:rgba(127,147,184,.26);
      --hi:rgba(228,242,255,.26);  --gl:rgba(150,190,238,.62); --edge:rgba(198,222,255,.62)}
  .cb{--d1:rgba(201,138,74,.30);  --d2:rgba(232,192,138,.34); --d3:rgba(163,92,60,.26);
      --hi:rgba(255,220,170,.24);  --gl:rgba(216,128,62,.62);  --edge:rgba(226,158,96,.62)}

  /* ══ 控制 ══ */
  .paused .lyr,.paused .lyr::before,.paused .lyr::after{animation-play-state:paused!important}
  .slow .lyr,.slow .lyr::before,.slow .lyr::after{animation-duration:calc(var(--sw2,9s) * 4)!important}
  .nofoil .foil,.nofoil .sweep{display:none}
  .only3 .card:not(.lv3){opacity:.14;filter:saturate(.4)}

  .note{margin-top:28px;padding:15px 17px;background:#12141a;border:1px solid var(--line);
    border-radius:9px;color:var(--dim);font-size:12.8px;line-height:1.85}
  .note b{color:#dcd6c4} .note code{background:#1b1e26;padding:1px 5px;border-radius:4px;color:#b9c6dc}
  .note .hl{color:#e3c98d}
  .note dt{color:#cfc6b0;font-weight:600;margin-top:9px}
  .note dd{margin:2px 0 0 0}
</style>
</head>
<body>
<div class="wrap">
  <h1>统帅卡面动效 · v2「箔面」（<span style="color:#e3c98d">已去掉粒子</span>）</h1>
  <p class="sub">学的是炉石金卡与实体闪卡的工艺：<b>箔面纹理 + 高光扫过 + 描金框 + 底部那盏光在呼吸</b>，四层，不加任何飘浮物。</p>

  <div class="bar">
    <button id="bPause">⏸ 暂停</button>
    <button id="bSlow">🐢 慢放 ×4</button>
    <button id="bNoFoil">🖼 关掉箔面（看差异）</button>
    <button id="bOnly3">🔍 只看 Lv3</button>
  </div>

  <h2>镜庭 · 千镜织华</h2>
  <div class="row" id="row-mz"></div>

  <h2>赤壁 · 周瑜</h2>
  <div class="row" id="row-cb"></div>

  <div class="note">
    <b>这四层分别是什么，为什么是这四层</b>
    <dl>
      <dt>① 箔面 <code>.foil</code> —— 金属斜纹 + 本阵营色散</dt>
      <dd>炉石金卡在 Photoshop 里画遮罩定义"哪块有金属"；实体闪卡是烫金膜。CSS 的等价物是 <code>repeating-linear-gradient</code> 叠一层细微斜纹，再叠一层很淡的色散带。
      <span class="hl">关键是只取本阵营色相</span>（镜庭银蓝、赤壁赭金），<b>不做全彩虹</b>——全彩虹会跟四城的低饱和调子打架，也违反镜庭"不要大面积紫、不要霓虹"的禁例。这张箔面用 26 秒极慢漂移。</dd>

      <dt>② 高光扫带 <code>.sweep</code> —— 一道窄光斜着掠过</dt>
      <dd>所有闪卡都有这一层（Effect.Labs 的 Foil Shimmer 里叫 specular sweep，宝可梦卡 CSS 里是 shine 层的视差）。只动 <code>transform</code>，走合成层。Lv2 一道 9.2 秒，Lv3 两道错开半周期、7 秒。</dd>

      <dt>③ 底部光呼吸 <code>.glow</code> —— 只在画面下半部</dt>
      <dd>炉石讲"百兽之王"那张时说的就是这招：画里的狮子是静态的，怎么让它活？<b>让背后的火把脉动</b>。这里用 <code>mask-image</code> 把光限制在下半部，只在火/地面反光那一带呼吸，不做满卡泛光。</dd>

      <dt>④ 描金框 <code>.frame</code> —— 内缘一圈缓慢明灭</dt>
      <dd>炉石把 "gilded borders" 直接列成金卡的两大卖点之一。纯 <code>box-shadow: inset</code>，零成本。</dd>
    </dl>
    <br>
    <b>为什么砍掉粒子</b>：炉石原文的准则是动画要「<span class="hl">添加到视觉体验，而不是成为视觉焦点</span>」，还提到某些卡的初版动画比最终版快了 4 倍、被大幅放慢。
    我这版粒子既抢焦点，又和原画里的碎镜/火星抢语义——所以整层删掉，Lv3 的"更高级"改由<b>四层全开 + 双扫 + 更强描金</b>来承担。
  </div>
</div>

<script>
const IMG=__IMGS__;
const META=__META__;

function card(m){
  return `<div>
    <div class="card ${m[2]} ${m[1]}">
      <img class="art" src="${IMG[m[0]]}" alt="">
      <div class="lyr foil"></div>
      <div class="lyr sweep"></div>
      <div class="lyr glow"></div>
      <div class="lyr frame"></div>
    </div>
    <div class="cap"><b style="font-size:13px;display:block">${m[3]} · ${m[4]}</b>
      <span style="font-size:11.5px;color:#8b8f9c;display:block;line-height:1.45;margin-top:2px">${m[5]}</span></div>
  </div>`;
}
document.getElementById('row-mz').innerHTML=META.filter(m=>m[2]==='mz').map(card).join('');
document.getElementById('row-cb').innerHTML=META.filter(m=>m[2]==='cb').map(card).join('');

const body=document.body;
document.getElementById('bPause').onclick=e=>{
  const on=body.classList.toggle('paused');
  e.target.classList.toggle('on',on);
  e.target.textContent=on?'▶ 继续':'⏸ 暂停';
};
document.getElementById('bSlow').onclick=e=>{
  const on=body.classList.toggle('slow'); e.target.classList.toggle('on',on);
};
document.getElementById('bNoFoil').onclick=e=>{
  const on=body.classList.toggle('nofoil'); e.target.classList.toggle('on',on);
};
document.getElementById('bOnly3').onclick=e=>{
  const on=body.classList.toggle('only3'); e.target.classList.toggle('on',on);
};
// 慢放基线（各层周期不同，统一按 4× 放）
document.querySelectorAll('.glow').forEach(el=>el.style.setProperty('--sw2','7.5s'));
document.querySelectorAll('.frame').forEach(el=>el.style.setProperty('--sw2','5.4s'));
document.querySelectorAll('.foil').forEach(el=>el.style.setProperty('--sw2','26s'));
</script>
</body>
</html>
'''

import json
html = HTML.replace('__IMGS__', json.dumps(IMGS, ensure_ascii=False)) \
           .replace('__META__', json.dumps([list(c) for c in CARDS], ensure_ascii=False))
io.open(OUT, 'w', encoding='utf-8').write(html)
print('已生成', OUT, '%.0f KB' % (os.path.getsize(OUT)/1024))
