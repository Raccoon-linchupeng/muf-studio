<!DOCTYPE html>
<html lang="zh-CN">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>MUF 数值模型 · 可视化原型</title>
<style>
:root{
  --paper:#F5F3EE; --paper-2:#EDE8DE; --paper-3:#E4DED2;
  --ink:#26251F; --ink-2:#66625A; --ink-3:#98928A;
  --line:#D8D2C6; --line-2:#BFB8A9;
  --vermilion:#9A3F33; --indigo:#2E4A66;
  --ok:#4A7A52; --mid:#8A7343; --low:#9A6A5E;
  --sans:-apple-system,BlinkMacSystemFont,"PingFang SC","Microsoft YaHei",sans-serif;
  --serif:"Iowan Old Style","Songti SC","STSong",Georgia,serif;
  --mono:ui-monospace,"Cascadia Code",Consolas,"SF Mono",monospace;
}
*{box-sizing:border-box}
html,body{margin:0;padding:0}
body{background:var(--paper);color:var(--ink);font-family:var(--sans);font-size:13.5px;line-height:1.7;-webkit-font-smoothing:antialiased}
.wrap{max-width:1240px;margin:0 auto;padding:0 40px 80px}
a{color:var(--indigo)}
h1,h2,h3{font-weight:400;margin:0}
.mono{font-family:var(--mono);font-variant-numeric:tabular-nums}
.rule{border:0;border-top:1px solid var(--line);margin:0}

/* header */
header{padding:38px 0 26px;border-top:3px solid var(--vermilion);position:relative}
.kicker{font-family:var(--mono);font-size:11px;letter-spacing:.16em;color:var(--vermilion);text-transform:uppercase}
h1{font-family:var(--serif);font-size:clamp(30px,4vw,46px);line-height:1.2;letter-spacing:.01em;margin:14px 0 10px}
.lede{font-size:14px;color:var(--ink-2);max-width:660px;margin:0}
.badges{display:flex;flex-wrap:wrap;gap:8px;margin-top:22px}
.badge{font-size:11.5px;font-family:var(--mono);padding:4px 11px;border:1px solid var(--line-2);border-radius:2px;color:var(--ink-2);background:transparent}
.badge.solid{background:var(--vermilion);border-color:var(--vermilion);color:#F7F3EC}
.badge.b{color:var(--indigo);border-color:#9FB0C0}

/* section shell */
section{padding:34px 0;border-top:1px solid var(--line)}
.sec-head{display:flex;align-items:baseline;justify-content:space-between;gap:20px;flex-wrap:wrap;margin-bottom:20px}
.sec-head h2{font-family:var(--serif);font-size:21px}
.sec-head .note{font-size:12px;color:var(--ink-3)}
.eyebrow{font-family:var(--mono);font-size:10.5px;letter-spacing:.14em;color:var(--ink-3);text-transform:uppercase;margin-right:12px}

/* metrics strip */
.metrics{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));border-top:1px solid var(--line);border-bottom:1px solid var(--line)}
.metric{padding:16px 18px;border-right:1px solid var(--line);min-width:0}
.metric:last-child{border-right:0}
.metric .lab{font-size:11.5px;color:var(--ink-3)}
.metric .val{font-family:var(--mono);font-size:26px;line-height:1.25;margin-top:4px;font-variant-numeric:tabular-nums}
.metric .sub{font-size:11px;color:var(--ink-3)}
.coverage{margin-top:16px;font-size:12px;color:var(--ink-2)}
.bar{height:5px;background:var(--paper-3);margin-top:7px;position:relative}
.bar i{display:block;height:100%;background:var(--indigo);width:0}

/* ruler */
.ruler-box{background:transparent;border:1px solid var(--line);padding:8px 4px 0}
#ruler{width:100%;height:auto;display:block}
.legend{display:flex;gap:18px;flex-wrap:wrap;font-size:11.5px;color:var(--ink-2);margin-top:10px}
.legend span{display:flex;align-items:center;gap:6px}
.sw{width:10px;height:10px;display:inline-block}

/* split */
.split{display:grid;grid-template-columns:minmax(280px,360px) minmax(0,1fr);gap:34px;align-items:start}
.toolbar{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}
input[type=search],select,button{font-family:inherit;font-size:12.5px;color:var(--ink);background:transparent;border:1px solid var(--line-2);padding:6px 10px;border-radius:2px}
input[type=search]{flex:1 1 150px;min-width:0}
button{cursor:pointer}
button:hover{background:var(--paper-2)}
button.on{background:var(--ink);color:var(--paper);border-color:var(--ink)}
.list{height:520px;overflow-y:auto;border-top:1px solid var(--line)}
.row{display:grid;grid-template-columns:1fr auto;gap:10px;padding:9px 8px;border-bottom:1px solid var(--line);cursor:pointer;align-items:baseline}
.row:hover{background:var(--paper-2)}
.row.sel{background:var(--paper-3);box-shadow:inset 3px 0 0 var(--vermilion)}
.row .nm{font-size:12.5px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.row .id{font-family:var(--mono);font-size:10.5px;color:var(--ink-3);display:block}
.row .d{font-family:var(--mono);font-size:13px;font-variant-numeric:tabular-nums}
.d-ok{color:var(--ok)} .d-mid{color:var(--mid)} .d-low{color:var(--vermilion)}
.empty{padding:30px 8px;color:var(--ink-3);font-size:12.5px}

/* receipt */
.receipt{border:1px solid var(--line);background:#FBF9F4;padding:26px 30px}
.rc-top{display:flex;justify-content:space-between;gap:20px;flex-wrap:wrap;align-items:baseline;border-bottom:1px dashed var(--line-2);padding-bottom:14px}
.rc-top h3{font-family:var(--serif);font-size:24px}
.rc-meta{font-family:var(--mono);font-size:11px;color:var(--ink-3)}
.rc-table{width:100%;border-collapse:collapse;margin:18px 0}
.rc-table td{padding:8px 0;border-bottom:1px solid var(--line);font-size:12.5px;vertical-align:top}
.rc-table td:last-child{text-align:right;white-space:nowrap;font-family:var(--mono);font-variant-numeric:tabular-nums}
.rc-table .lbl{color:var(--ink-2);padding-right:16px}
.rc-table .calc{color:var(--ink-3);font-family:var(--mono);font-size:11px;display:block}
.rc-total{border-top:1px solid var(--ink);margin-top:10px;padding-top:12px}
.rc-total td{font-size:14px;border:0}
.rc-final td{font-size:17px;border-top:1px solid var(--ink);padding-top:12px}
.stamp{display:inline-block;font-family:var(--mono);font-size:11px;padding:3px 9px;border:1px solid var(--ok);color:var(--ok);border-radius:2px}
.stamp.bad{border-color:var(--vermilion);color:var(--vermilion)}
.callout{background:var(--paper-2);border-left:3px solid var(--mid);padding:12px 15px;font-size:12px;color:var(--ink-2);margin-top:16px}
.callout.plain{border-left-color:var(--line-2)}
.ctx-tags{display:flex;gap:6px;flex-wrap:wrap;margin-top:14px}
.ctx{font-family:var(--mono);font-size:10.5px;padding:2px 8px;border:1px solid var(--line-2);color:var(--ink-2);border-radius:2px}

/* lab */
.lab{display:grid;grid-template-columns:minmax(300px,1fr) minmax(280px,1fr);gap:40px}
.knob{display:grid;grid-template-columns:1fr 120px 64px;gap:12px;align-items:center;padding:9px 0;border-bottom:1px solid var(--line)}
.knob label{font-size:12.5px}
.knob label small{display:block;color:var(--ink-3);font-size:10.5px;font-family:var(--mono)}
.knob input[type=range]{width:100%;accent-color:var(--indigo)}
.knob input[type=number]{width:100%;font-family:var(--mono);font-size:12px;padding:4px 6px;border:1px solid var(--line-2);background:transparent;color:var(--ink)}
.lab-out{border-left:1px solid var(--line);padding-left:30px}
.lab-out .big{font-family:var(--mono);font-size:30px;line-height:1.2;margin:6px 0 2px}
.lab-out .cap{font-size:11.5px;color:var(--ink-3)}
.changed{margin-top:18px;font-size:12px}
.changed div{display:flex;justify-content:space-between;gap:12px;padding:5px 0;border-bottom:1px solid var(--line)}
.changed .mono{color:var(--vermilion)}

/* commander */
.modes{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:14px}
.cmd-grid{width:100%;border-collapse:collapse;font-size:12px}
.cmd-grid th{text-align:left;font-weight:400;color:var(--ink-3);font-size:11px;border-bottom:1px solid var(--ink);padding:7px 8px}
.cmd-grid td{padding:6px 8px;border-bottom:1px solid var(--line)}
.cmd-grid td.n{font-family:var(--mono);text-align:right;font-variant-numeric:tabular-nums}
.cmd-grid tr.grp td{border-top:1px solid var(--line-2);padding-top:10px}
.mode-note{font-size:12px;color:var(--ink-2);margin-top:14px;background:var(--paper-2);padding:12px 15px}

/* footer */
footer{border-top:1px solid var(--line);padding-top:22px;font-size:11.5px;color:var(--ink-3);line-height:1.9}
footer b{color:var(--ink-2);font-weight:400}
footer ul{padding-left:18px;margin:8px 0}

@media(max-width:900px){
  .wrap{padding:0 20px 60px}
  .split,.lab{grid-template-columns:1fr}
  .lab-out{border-left:0;padding-left:0;border-top:1px solid var(--line);padding-top:20px}
  .list{height:320px}
  .metrics{grid-template-columns:repeat(2,minmax(0,1fr))}
}
</style>
</head>
<body>
<div class="wrap">
<div id="errbox" style="display:none;background:#F7E9E6;border-left:3px solid #9A3F33;padding:12px 16px;margin:20px 0;font-family:var(--mono);font-size:12px;color:#7A2A21"></div>
<div id="selftest" style="display:none;background:var(--paper-2);border-left:3px solid var(--indigo);padding:14px 18px;margin:20px 0;font-family:var(--mono);font-size:12px;line-height:1.9"></div>

<header>
  <div class="kicker">MUF / pricing model / prototype 0.1</div>
  <h1>把报价单，变成账本</h1>
  <p class="lede">同一个数字，写在文档里只能读；写进模型里可以改系数、看它怎么变。这里展示的是后者——<strong>只读</strong>，不改主表，不改任何一张卡。</p>
  <div class="badges">
    <span class="badge solid" id="bDecision">口径加载中</span>
    <span class="badge">只读 · 不写回主表</span>
    <span class="badge b" id="bSource">数据源加载中</span>
    <span class="badge">离线单文件 · 无外部依赖</span>
  </div>
</header>

<section>
  <div class="sec-head">
    <h2><span class="eyebrow">01</span>全库 Δ 标尺</h2>
    <div class="note">每一条竖线是一张卡。虚线是 ±2 / ±5 分档；超出 ±15 的点被压在边缘。</div>
  </div>
  <div class="ruler-box"><svg id="ruler" viewBox="0 0 1000 200" role="img" aria-label="151 行 Δ 分布标尺"></svg></div>
  <div class="legend">
    <span><i class="sw" style="background:#4A7A52"></i>贴线 |Δ|≤2</span>
    <span><i class="sw" style="background:#8A7343"></i>偏离 2–5</span>
    <span><i class="sw" style="background:#9A3F33"></i>离群 &gt;5</span>
    <span><i class="sw" style="background:#BFB8A9"></i>仅终值 · 尚未展开小票</span>
  </div>
</section>

<section>
  <div class="sec-head">
    <h2><span class="eyebrow">02</span>账本覆盖率</h2>
    <div class="note">没有小票的卡，只能显示终值，不能参与系数重算。这正是下一阶段要补的账。</div>
  </div>
  <div class="metrics" id="metrics"></div>
  <div class="coverage" id="coverage"></div>
</section>

<section>
  <div class="sec-head">
    <h2><span class="eyebrow">03</span>逐张卡的小票</h2>
    <div class="note">点左边任意一张卡，看它值多少分是怎么凑出来的。</div>
  </div>
  <div class="split">
    <div>
      <div class="toolbar">
        <input type="search" id="q" placeholder="搜卡名 / ID / 效果">
        <select id="grp"><option value="all">全部</option><option value="regular">常规卡</option><option value="commander">统帅</option><option value="arm">军备</option></select>
        <select id="sort"><option value="abs">按 |Δ| 排序</option><option value="id">按 ID 排序</option></select>
      </div>
      <div class="list" id="list"></div>
    </div>
    <div class="receipt" id="receipt"></div>
  </div>
</section>

<section>
  <div class="sec-head">
    <h2><span class="eyebrow">04</span>系数实验室</h2>
    <div class="note">拖一下，看全表怎么变。<strong>只在此页演示，不写回任何文件。</strong></div>
  </div>
  <div class="lab">
    <div id="knobs"></div>
    <div class="lab-out">
      <div class="cap">Δ 合计（已展开的卡）</div>
      <div class="big" id="sumDelta">—</div>
      <div class="cap" id="sumSub">—</div>
      <div class="changed" id="changed"></div>
      <div style="margin-top:18px"><button id="reset">还原全部系数</button></div>
    </div>
  </div>
</section>

<section>
  <div class="sec-head">
    <h2><span class="eyebrow">05</span>统帅三级 · 口径对照</h2>
    <div class="note">已裁决为甲。乙 / 丙 仅作只读对照，用来看清「为什么差 15 VP」。</div>
  </div>
  <div class="modes" id="modes"></div>
  <div id="cmdTable"></div>
  <div class="mode-note" id="modeNote"></div>
</section>

<footer>
  <b>口径脚注</b>
  <ul id="footnotes"></ul>
  <div>数据源：MUF-完整卡牌清单-v1.xlsx（只读） · 系数：tools/muf-pricing/pricing.json · 生成：tools/muf-pricing/build_web.py · 数值冻结期间不调价、不跑胜率模拟。</div>
</footer>

</div>

<script>
/*__DATA_START__*/
/*__MUF_DATA__*/
/*__DATA_END__*/

window.addEventListener('error', function(e){
  var b = document.getElementById('errbox');
  if (b){ b.style.display = 'block'; b.textContent = '脚本错误：' + e.message + ' @ ' + e.lineno + ':' + e.colno; }
});

/* ---------- 基础 ---------- */
var $ = function(s){ return document.querySelector(s); };
var esc = function(s){ return String(s == null ? '' : s).replace(/[&<>"]/g, function(c){
  return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]; }); };
var fmt = function(n){ var v = Math.round(Number(n) * 100) / 100; return (v > 0 ? '+' : '') + String(v); };
var roundTo = function(v, p){ var m = Math.pow(10, p == null ? 2 : p); return Math.round(v * m + 1e-9) / m; };
var cls = function(d){ var a = Math.abs(d); return a <= 2 ? 'd-ok' : (a <= 5 ? 'd-mid' : 'd-low'); };
var color = function(d){ var a = Math.abs(d); return a <= 2 ? '#4A7A52' : (a <= 5 ? '#8A7343' : '#9A3F33'); };

var BASE = DATA.coefficients;
var WORK = JSON.parse(JSON.stringify(BASE));
function coef(path, C){
  var node = C || WORK, parts = path.split('.');
  for (var i = 0; i < parts.length; i++){
    if (node == null || !(parts[i] in node)) throw new Error('未知系数 ' + path);
    node = node[parts[i]];
  }
  return (node && typeof node === 'object' && 'value' in node) ? Number(node.value) : Number(node);
}
function setCoef(path, val){
  var node = WORK, parts = path.split('.');
  for (var i = 0; i < parts.length - 1; i++) node = node[parts[i]];
  var k = parts[parts.length - 1];
  if (node[k] && typeof node[k] === 'object' && 'value' in node[k]) node[k].value = val;
  else node[k] = val;
}

/* ---------- 重算 ---------- */
function calc(c){
  if (!c.parts) return null;
  var raw = 0, lines = [];
  for (var i = 0; i < c.parts.length; i++){
    var p = c.parts[i], v, expr = '';
    if (p.op === 'manual'){ v = Number(p.raw); expr = '人工给值'; }
    else if (p.op === 'aoe'){
      var dcy = coef('aoe_decay'), per = coef('aoe_damage_vp');
      v = Number(p.qty) * (1 + dcy * (Number(p.N) - 1)) * per;
      expr = p.qty + ' × [1 + ' + dcy + '×(' + p.N + '−1)] × ' + per;
    } else if (p.op === 'damage_single' || p.op === 'damage_city' || p.op === 'flat'){
      var cf = p.op === 'flat' ? coef(p.coef || 'stat_point') :
               (p.op === 'damage_city' ? coef('damage_city') : coef('damage_single'));
      v = Number(p.qty) * cf;
      expr = p.qty + ' × ' + cf;
    } else { v = Number(p.raw || 0); expr = '—'; }
    if (p.factor){
      var f = typeof p.factor === 'string' ? coef(p.factor) : Number(p.factor);
      v *= f; expr += ' × ' + f;
    }
    raw += v;
    lines.push({ label: p.label, expr: expr, v: v, factor: p.factor });
  }
  var speed = 1;
  if (c.speed_coef) speed = coef(c.speed_coef);
  var total = roundTo(raw * speed, c.round_to);
  return { lines: lines, raw: raw, speed: speed, vp: total,
           budget: Number(c.budget), delta: roundTo(total - Number(c.budget), 2) };
}

function viewCards(){
  return DATA.cards.map(function(c){
    var r = calc(c);
    return { c: c, vp: r ? r.vp : c.vp, delta: r ? r.delta : c.delta,
             expanded: !!r, r: r };
  });
}

/* ---------- 标尺 ---------- */
var X0 = 66, X1 = 968, DOM = 15;
function X(d){ var v = Math.max(-DOM, Math.min(DOM, d)); return X0 + (v + DOM) / (DOM * 2) * (X1 - X0); }
function drawRuler(rows){
  var groups = [['regular','常规卡',44],['commander','统帅',100],['arm','军备',156]];
  var s = '';
  /* 刻度 */
  for (var t = -15; t <= 15; t += 5){
    var x = X(t);
    s += '<line x1="'+x+'" y1="22" x2="'+x+'" y2="176" stroke="'+(t===0?'#BFB8A9':'#E4DED2')+'" stroke-width="1"/>';
    s += '<text x="'+x+'" y="194" text-anchor="middle" font-family="ui-monospace,monospace" font-size="11" fill="#98928A">'+(t>0?'+':'')+t+'</text>';
  }
  [2,5,-2,-5].forEach(function(t){
    s += '<line x1="'+X(t)+'" y1="22" x2="'+X(t)+'" y2="176" stroke="#BFB8A9" stroke-width="1" stroke-dasharray="3 4"/>';
  });
  groups.forEach(function(g){
    var key = g[0], y = g[2];
    s += '<text x="8" y="'+(y+4)+'" font-size="11.5" fill="#66625A">'+g[1]+'</text>';
    s += '<line x1="66" y1="'+(y+16)+'" x2="968" y2="'+(y+16)+'" stroke="#E4DED2" stroke-width="1"/>';
    rows.filter(function(r){ return r.c.group === key; }).forEach(function(r){
      var col = r.expanded ? color(r.delta) : '#BFB8A9';
      var x = X(r.delta), op = r.expanded ? 0.85 : 0.42;
      var h = Math.abs(r.delta) > 5 ? 20 : 13;
      s += '<line x1="'+x.toFixed(1)+'" y1="'+(y+16-h)+'" x2="'+x.toFixed(1)+'" y2="'+(y+16)+'" stroke="'+col+'" stroke-width="'+(r.expanded?2:1.4)+'" opacity="'+op+'"><title>'+
           esc(r.c.id+' '+r.c.name+'  Δ '+fmt(r.delta)+(r.expanded?'':'  [仅终值]'))+'</title></line>';
      if (Math.abs(r.delta) > DOM){
        s += '<text x="'+(x + (r.delta>0?-4:4))+'" y="'+(y+8)+'" text-anchor="'+(r.delta>0?'end':'start')+'" font-family="ui-monospace,monospace" font-size="10" fill="#9A3F33">'+(r.delta>0?'▸':'◂')+'</text>';
      }
    });
  });
  $('#ruler').innerHTML = s;
}

/* ---------- 指标 ---------- */
function drawMetrics(rows){
  function stat(key){
    var a = rows.filter(function(r){ return r.c.group === key; }).map(function(r){ return r.delta; });
    var mean = a.reduce(function(x,y){return x+y;},0)/(a.length||1);
    return { n:a.length, mean:mean, out:a.filter(function(d){return Math.abs(d)>5;}).length };
  }
  var reg = stat('regular'), cmd = stat('commander'), arm = stat('arm');
  var out = rows.filter(function(r){ return Math.abs(r.delta)>5; }).length;
  var expanded = rows.filter(function(r){ return r.expanded; }).length;
  var m = [
    ['卡 / 等级行', rows.length, '常规 '+reg.n+' · 统帅 '+cmd.n+' · 军备 '+arm.n],
    ['已展开账本', expanded, '可参与系数重算'],
    ['常规卡 Δ 均值', fmt(reg.mean), '离群 '+reg.out+' 张'],
    ['统帅 Δ 均值', fmt(cmd.mean), '甲口径 · 离群 '+cmd.out+' 行'],
    ['全库离群', out, '|Δ| > 5 · 已挂账'],
  ];
  $('#metrics').innerHTML = m.map(function(x){
    return '<div class="metric"><div class="lab">'+x[0]+'</div><div class="val">'+x[1]+'</div><div class="sub">'+x[2]+'</div></div>';
  }).join('');
  var pct = (expanded / rows.length * 100);
  $('#coverage').innerHTML = '账本完成度 <span class="mono">'+expanded+' / '+rows.length+'（'+pct.toFixed(1)+'%）</span>　—　灰色刻度是「只有总价、没有小票」的卡，改系数时它们不会动。'
    + '<div class="bar"><i style="width:'+pct.toFixed(1)+'%"></i></div>';
}

/* ---------- 列表 + 小票 ---------- */
var selected = null;
function filtered(){
  var q = $('#q').value.trim().toLowerCase(), g = $('#grp').value, sort = $('#sort').value;
  var rows = viewCards().filter(function(r){
    var c = r.c;
    if (g !== 'all' && c.group !== g) return false;
    if (!q) return true;
    return (c.id+' '+c.name+' '+(c.effect||'')).toLowerCase().indexOf(q) >= 0;
  });
  rows.sort(function(a,b){
    return sort === 'id' ? String(a.c.id).localeCompare(String(b.c.id)) : Math.abs(b.delta) - Math.abs(a.delta);
  });
  return rows;
}
function drawList(){
  var rows = filtered();
  if (!rows.length){ $('#list').innerHTML = '<div class="empty">没有匹配的卡。</div>'; return; }
  $('#list').innerHTML = rows.slice(0, 400).map(function(r){
    var c = r.c, key = c.id + '|' + (c.level || '');
    return '<div class="row'+(selected === key ? ' sel' : '')+'" data-key="'+esc(key)+'">'+
      '<div><span class="nm">'+esc(c.name)+'</span><span class="id">'+esc(c.id)+(c.level?' · '+esc(c.level):'')+' · '+esc(c.faction)+(r.expanded?'':' · 仅终值')+'</span></div>'+
      '<div class="d '+cls(r.delta)+'">'+fmt(r.delta)+'</div></div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('.row'), function(el){
    el.addEventListener('click', function(){ selected = el.getAttribute('data-key'); drawList(); drawReceipt(); });
  });
}
function drawReceipt(){
  var rows = filtered(), key = selected;
  var hit = null;
  rows.forEach(function(r){ if ((r.c.id + '|' + (r.c.level || '')) === key) hit = r; });
  if (!hit && rows.length){ hit = rows[0]; selected = hit.c.id + '|' + (hit.c.level || ''); }
  if (!hit){ $('#receipt').innerHTML = '<div class="empty">没有可显示的卡。</div>'; return; }
  var c = hit.c, r = hit.r, h = '';
  h += '<div class="rc-top"><h3>'+esc(c.name)+'</h3><div class="rc-meta">'+esc(c.id)+(c.level?' · '+esc(c.level):'')+' · '+esc(c.type)+' · '+esc(c.cost)+' 费'+(c.speed?' · '+esc(c.speed):'')+'</div></div>';
  h += '<div style="font-size:12px;color:var(--ink-2);margin-top:12px">'+esc(c.effect || '—')+'</div>';
  if (!r){
    h += '<div class="callout">这张卡目前<strong>只有终值 '+c.vp+' 分</strong>，没有逐项小票。它不是算错了，是账还没补——P1 阶段要做的就是把这 '+ (DATA.meta.total - DATA.meta.expanded) +' 张补齐。改系数时它不会变，因为它没有可重算的分项。</div>';
    h += '<table class="rc-table"><tr><td class="lbl">主表总VP（终值）</td><td>'+c.vp+'</td></tr>'+
         '<tr><td class="lbl">预算</td><td>'+c.budget+'</td></tr></table>';
  } else {
    h += '<table class="rc-table">';
    r.lines.forEach(function(l){
      h += '<tr><td class="lbl">'+esc(l.label)+'<span class="calc">'+esc(l.expr)+'</span></td><td>'+(Math.round(l.v*1000)/1000)+'</td></tr>';
    });
    if (r.speed !== 1){
      h += '<tr><td class="lbl">法术速度系数<span class="calc">'+esc(c.speed_coef)+' = '+r.speed+'</span></td><td>× '+r.speed+'</td></tr>';
    }
    h += '<tr class="rc-total"><td class="lbl">算出来的总VP</td><td>'+r.vp+'</td></tr>';
    h += '<tr><td class="lbl">本级预算'+(c.group==='commander'?'<span class="calc">甲口径 · 1.5×(2C+1)，每级独立</span>':'<span class="calc">单位 2C+1 / 法术 2C−1</span>')+'</td><td>'+r.budget+'</td></tr>';
    h += '<tr class="rc-final"><td class="lbl"><strong>Δ（实值 − 该值）</strong></td><td class="'+cls(r.delta)+'"><strong>'+fmt(r.delta)+'</strong></td></tr>';
    h += '</table>';
    var ok = Math.abs(r.vp - c.vp) < 1e-6;
    h += '<span class="stamp'+(ok?'':' bad')+'">'+(ok?'✓ 与主表对账一致':'✗ 与主表 '+c.vp+' 不一致')+'</span>';
    if (c.source) h += '<div class="callout plain">分项来源：'+esc(c.source)+'</div>';
  }
  if (c.context){
    var tags = Object.keys(c.context).map(function(k){
      var v = c.context[k];
      if (v === true) return k;
      if (typeof v === 'object') return k;
      return k + ' = ' + v;
    });
    h += '<div class="ctx-tags">'+tags.map(function(t){ return '<span class="ctx">'+esc(t)+'</span>'; }).join('')+'</div>';
  }
  $('#receipt').innerHTML = h;
}

/* ---------- 系数实验室 ---------- */
var KNOBS = [
  ['damage_single','单体伤害','VP / 点',0.5,4,0.1],
  ['damage_city','城池直伤','VP / 点',1,8,0.5],
  ['aoe_decay','AOE 每多打一人的加成','系数',0,0.8,0.05],
  ['shield_granted','主动赋予护盾','VP / 层',0,6,0.5],
  ['stat_point','每点身材','VP / 点',0.5,2,0.1],
  ['speed.action','行动法术','系数',0.6,1.2,0.05],
  ['speed.instant','瞬时法术','系数',0.9,1.4,0.05],
];
function drawKnobs(){
  $('#knobs').innerHTML = KNOBS.map(function(k){
    var v = coef(k[0]);
    return '<div class="knob"><label>'+k[1]+'<small>'+k[0]+' · '+k[2]+'</small></label>'+
      '<input type="range" data-p="'+k[0]+'" min="'+k[3]+'" max="'+k[4]+'" step="'+k[5]+'" value="'+v+'">'+
      '<input type="number" data-p="'+k[0]+'" min="'+k[3]+'" max="'+k[4]+'" step="'+k[5]+'" value="'+v+'"></div>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('#knobs input'), function(el){
    el.addEventListener('input', function(){
      var p = el.getAttribute('data-p'), v = Number(el.value);
      setCoef(p, v);
      Array.prototype.forEach.call(document.querySelectorAll('#knobs input[data-p="'+p+'"]'), function(o){ if (o !== el) o.value = v; });
      refresh();
    });
  });
}
function drawLab(rows){
  var ex = rows.filter(function(r){ return r.expanded; });
  var sum = ex.reduce(function(a,r){ return a + r.delta; }, 0);
  var base = DATA.cards.filter(function(c){ return c.parts; }).reduce(function(a,c){ return a + (c.vp - c.budget); }, 0);
  $('#sumDelta').textContent = fmt(sum);
  $('#sumSub').textContent = '基线 '+fmt(base)+' · 变化 '+fmt(sum - base)+'　｜　参与重算 '+ex.length+' / '+rows.length+' 行';
  var diffs = ex.map(function(r){
    return { id:r.c.id, name:r.c.name, delta:r.delta, orig:r.c.vp - r.c.budget, diff:r.delta - (r.c.vp - r.c.budget) };
  }).filter(function(d){ return Math.abs(d.diff) > 1e-6; })
    .sort(function(a,b){ return Math.abs(b.diff) - Math.abs(a.diff); }).slice(0,6);
  $('#changed').innerHTML = diffs.length
    ? '<div style="color:var(--ink-3);margin-bottom:6px">变动最大的 '+diffs.length+' 张</div>' + diffs.map(function(d){
        return '<div><span>'+esc(d.id)+' '+esc(d.name)+'</span><span class="mono">'+fmt(d.orig)+' → '+fmt(d.delta)+'　('+fmt(d.diff)+')</span></div>';
      }).join('')
    : '<div style="color:var(--ink-3)">当前系数与基线一致，没有卡变动。拖动左侧滑块试试。</div>';
}

/* ---------- 统帅三口径 ---------- */
var MODE = 'A';
var MODES = {
  A: { name:'甲 · 每级独立预算', note:'已裁决口径。每一级各算各的：本级增量价值对照本级全额预算 1.5×(2C+1)，三级互不累计。主表现行即是这一口径，本裁决只是把它写清楚，不改任何数值。' },
  B: { name:'乙 · 累计价值 ÷ 单份预算', note:'把 Lv1→该级 的价值累计起来，只对照一份预算。数值会系统性偏高，是「升级到底能有多超值」的上界视角。只读对照，不写入主表。' },
  C: { name:'丙 · 累计价值 ÷ 三级累计预算', note:'累计价值对照三份预算之和。数值会系统性偏低，是「把三级当一整张卡买」的下界视角。只读对照，不写入主表。' },
};
function cmdRows(rows){
  var by = {};
  rows.forEach(function(r){
    if (r.c.group !== 'commander') return;
    var id = r.c.id;
    (by[id] = by[id] || []).push(r);
  });
  Object.keys(by).forEach(function(k){
    by[k].sort(function(a,b){ return String(a.c.level).localeCompare(String(b.c.level)); });
    var acc = 0;
    by[k].forEach(function(r, i){
      acc += r.vp;
      var bud = Number(r.c.budget);
      r.mode = {
        A: r.vp - bud,
        B: acc - bud,
        C: acc - bud * (i + 1)
      };
    });
  });
  return by;
}
function drawCmd(rows){
  var by = cmdRows(rows);
  $('#modes').innerHTML = Object.keys(MODES).map(function(k){
    var all = [];
    Object.keys(by).forEach(function(id){ by[id].forEach(function(r){ all.push(r.mode[k]); }); });
    var mean = all.reduce(function(a,b){return a+b;},0)/(all.length||1);
    return '<button class="'+(MODE===k?'on':'')+'" data-m="'+k+'">'+MODES[k].name+'　<span class="mono">均值 '+fmt(mean)+'</span></button>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('#modes button'), function(b){
    b.addEventListener('click', function(){ MODE = b.getAttribute('data-m'); drawCmd(viewCards()); });
  });
  var h = '<table class="cmd-grid"><thead><tr><th>统帅</th><th>费</th><th>级</th><th style="text-align:right">价值</th><th style="text-align:right">预算</th><th style="text-align:right">Δ（'+MODES[MODE].name.split(' · ')[0]+'）</th></tr></thead><tbody>';
  Object.keys(by).forEach(function(id){
    by[id].forEach(function(r, i){
      h += '<tr'+(i===0?' class="grp"':'')+'><td>'+(i===0?esc(r.c.name):'')+'</td>'+
        '<td class="n">'+(i===0?r.c.cost:'')+'</td><td>'+esc(r.c.level)+'</td>'+
        '<td class="n">'+r.vp+'</td><td class="n">'+r.c.budget+'</td>'+
        '<td class="n '+cls(r.mode[MODE])+'">'+fmt(r.mode[MODE])+'</td></tr>';
    });
  });
  h += '</tbody></table>';
  $('#cmdTable').innerHTML = h;
  $('#modeNote').textContent = MODES[MODE].note;
}

/* ---------- 刷新 ---------- */
function refresh(){
  var rows = viewCards();
  drawRuler(rows); drawMetrics(rows); drawList(); drawReceipt(); drawLab(rows); drawCmd(rows);
}
function selfTest(){
  var box = $('#selftest'); box.style.display = 'block';
  var out = [];
  function sum(rows){ return rows.filter(function(r){ return r.expanded; }).reduce(function(a,r){ return a + r.delta; }, 0); }
  var base = viewCards(), s0 = sum(base);
  out.push(['已展开小票全部与主表对账 diff=0', DATA.cards.filter(function(c){ return c.parts; })
    .every(function(c){ return Math.abs(calc(c).vp - c.vp) < 1e-6; })]);
  setCoef('speed.action', 1.0);
  out.push(['改 speed.action 0.85→1.00 后 Δ 合计变化', Math.abs(sum(viewCards()) - s0) > 0.01]);
  WORK = JSON.parse(JSON.stringify(BASE));
  out.push(['还原系数后回到基线', Math.abs(sum(viewCards()) - s0) < 1e-6]);
  var by = cmdRows(viewCards());
  var means = ['A','B','C'].map(function(k){
    var a = [];
    Object.keys(by).forEach(function(id){ by[id].forEach(function(r){ a.push(r.mode[k]); }); });
    return a.reduce(function(x,y){ return x + y; }, 0) / (a.length || 1);
  });
  out.push(['甲乙丙三口径均值互不相同（' + means.map(fmt).join(' / ') + '）',
            Math.abs(means[0]-means[1]) > 1 && Math.abs(means[1]-means[2]) > 1]);
  out.push(['未展开卡数 = 151 − 42', base.filter(function(r){ return !r.expanded; }).length === DATA.meta.total - DATA.meta.expanded]);
  var pass = out.filter(function(x){ return x[1]; }).length;
  box.innerHTML = '<strong>自检 ' + pass + ' / ' + out.length + ' 通过</strong>' + out.map(function(x){
    return '<div style="color:' + (x[1] ? '#4A7A52' : '#9A3F33') + '">' + (x[1] ? 'PASS' : 'FAIL') + '　' + x[0] + '</div>';
  }).join('');
}
function init(){
  $('#bDecision').textContent = '统帅口径：' + DATA.meta.decision;
  $('#bSource').textContent = '主表快照 ' + DATA.meta.generated_from_mtime;
  $('#footnotes').innerHTML = DATA.open_decisions.map(function(x){ return '<li>'+esc(x)+'</li>'; }).join('') +
    '<li>统帅口径定义：'+esc(DATA.meta.decision_note)+'</li>';
  $('#reset').addEventListener('click', function(){
    WORK = JSON.parse(JSON.stringify(BASE)); drawKnobs(); refresh();
  });
  ['q','grp','sort'].forEach(function(id){
    $('#'+id).addEventListener('input', function(){ selected = null; drawList(); drawReceipt(); });
  });
  drawKnobs();
  var seed = DATA.cards.filter(function(c){ return c.parts && Math.abs(c.vp - c.budget) > 5; })[0];
  if (seed) selected = seed.id + '|' + (seed.level || '');
  refresh();
  if (location.search.indexOf('selftest') >= 0) selfTest();
}
init();
</script>
</body>
</html>
