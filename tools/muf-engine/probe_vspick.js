/* 卡组选择（VS 舞台）回归探针
 * 判据：
 *   ① 首页「标准对战」→ 打开 VS 屏，且有 8 个卡组方块（2026-11-19：旧名「开始对战」已作废）
 *   ② 点第 N 个方块 → 左侧大卡换成该套（编号/名称/主城邦/统帅）
 *   ③ 点「开始对战」→ 屏关闭，P0 的 3 张统帅牌 == 所选卡组，P1 ≠ P0（现由 menuStart 进入）
 *   ④ 全程 0 页面错误
 * 用法：node probe_vspick.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL, virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(700);

  const click = el => { if (!el) return; if (el.onclick) el.onclick({ preventDefault() { }, stopPropagation() { } }); else el.click(); };
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };

  // ⭐ 2026-11-19：首页 IA 改版，「开始对战」按钮拆成两个主模式大卡（id=menuStart / menuJourney）。
  //    标准对战走 menuStart，仍然打开同一个 VS 屏。
  const startBtn = d.getElementById('menuStart');
  chk(!!startBtn && /标准对战|开始对战/.test(startBtn.textContent || ''),
    '首页有「标准对战」主模式入口（' + (startBtn ? startBtn.textContent.trim().slice(0, 20) : '无') + '）');
  click(startBtn);
  await wait(120);

  const scr = d.getElementById('vsScreen');
  chk(!!scr && scr.classList.contains('open'), '点开后 VS 屏可见');
  // ⛔ 2026-10-18 真机 BUG：VS 屏曾借用 .fscreen（默认 opacity:0 + pointer-events:none）
  //    ⇒ 类名 open 了但人眼看不见、也点不到（jsdom 不算样式所以假绿）。这里按**计算样式**断言。
  const cs = w.getComputedStyle(scr);
  chk(scr.className.indexOf('fscreen') < 0, 'VS 屏没有借用 .fscreen（' + scr.className + '）');
  chk(cs.display === 'flex' && cs.opacity === '1' && cs.pointerEvents !== 'none',
    '打开后可见且可点：display=' + cs.display + ' opacity=' + cs.opacity + ' pointer-events=' + cs.pointerEvents);
  const tiles = [...d.querySelectorAll('#vsTiles .vs-tile')];
  chk(tiles.length >= 8, '卡组方块 = ' + tiles.length + '（应 ≥8：内置 8 + 自建）');

  const decks = (w.MUF_PRECONS && w.MUF_PRECONS.decks) || [];
  const pick = 2;
  // ⛔ 2026-11-06：vs 屏改版后方块**按阵营分组排序**，tiles[pick] ≠ 第 pick 套（实测 data-i 顺序 0,6,1,5,2,4,7,3）
  const tileOfPick = tiles.filter(function (t) { return +t.getAttribute('data-i') === pick; })[0] || tiles[pick];
  click(tileOfPick);
  await wait(80);
  const num = (d.getElementById('vsNum') || {}).textContent;
  const nm = (d.getElementById('vsName') || {}).textContent;
  chk(num === ('0' + (pick + 1)).slice(-2), '左侧编号随选择更新：' + num + '（应 0' + (pick + 1) + '）');
  chk(nm === String(decks[pick].name).split('·').pop().trim(), '左侧名称 = 所选卡组：' + nm);
  // ⛔ 2026-11-06 起统帅头像改成「图标只有背景图、没有文字」（faceCrop 取脸），
  //    旧的 textContent 判据永远为空 ⇒ 假红。改判「有 <i> 且每个都有 background-image」。
  const cmdRow = d.getElementById('vsCmdRow');
  const cmdIcons = cmdRow ? Array.from(cmdRow.querySelectorAll('i')) : [];
  const cmdOK = cmdIcons.length > 0 && cmdIcons.every(function (i) { return (i.style.cssText || '').indexOf('background-image') >= 0; });
  chk(cmdOK && (d.getElementById('vsCurve') || {}).children.length === 9,
    '统帅头像与费用曲线已渲染（头像 ' + cmdIcons.length + ' 个）');

  click(d.getElementById('vsGo'));
  await wait(150);
  const G = w.G;
  chk(!!G, '确认后已开局');
  chk(!scr.classList.contains('open'), 'VS 屏已关闭');
  if (G) {
    const p0 = (G.players[0].commanderIds || []).join('+');
    const p1 = (G.players[1].commanderIds || []).join('+');
    chk(p0 === decks[pick].commanders.join('+'), 'P0 统帅牌 = 所选卡组（' + p0 + '）');
    chk(p1 !== p0, 'P1 是另一套预组（' + p1 + '）');
    chk(G.players[0].deck.length + G.players[0].hand.length === 33, '牌库 + 手牌 = 33 张（' + (G.players[0].deck.length + G.players[0].hand.length) + '）');
  }
  // ⭐ 2026-10-18：军备立绘不得串阵营（曾按档位取图 ⇒ 赤壁也显示沙河的 ARM-SD）
  await wait(250);
  const armImgs = [...d.querySelectorAll('#armdock .armcard img')].map(i => i.getAttribute('src') || '');
  const armPh = d.querySelectorAll('#armdock .armcard .armph').length;
  const armN = d.querySelectorAll('#armdock .armcard').length;
  if (armN) {
    chk(!armImgs.some(s2 => s2.indexOf('ARM-SD') >= 0), '军备立绘不串阵营（' + armN + ' 件，SD 图 ' + armImgs.length + ' 张）');
    chk(armPh === armN || armImgs.length === armN, '军备卡要么有本阵营图、要么有字纹占位（占位 ' + armPh + ' / 图 ' + armImgs.length + '）');
  }
  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));

  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
