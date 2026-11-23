/* S2 · 多统帅 UI 回归探针
 * 判据：
 *   ① 场上两位不同名统帅 → 军营里各有**自己的**升级进度条（不得 undefined、不得共用一条）
 *   ② 场上已有同名统帅时，手牌那张显示「升级 · LvN」角标 + 金色描边
 *   ③ 详情弹窗对这张牌显示「升级：LvN → LvN+1 + 条件进度」，而不是普通卡面
 *   ④ 全程 0 页面错误
 * 用法：node probe_cmd_ui.js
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
  const M = w.MUF;
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };
  /* 2026-11-22 T3：连续出牌必须还权；否则第 1 位统帅后 active=1，第 2 位被拒。 */
  const playAs = (g, p, fn) => {
    const a0 = g.active;
    g.active = p.idx;
    try { return fn(); } finally { g.active = a0; }
  };

  // 造一个"两统帅 + 手里还有一张同名"的局面（直接改引擎态，不走 UI）
  const G = M.newGame({ seed: 31, human: 0, p0: 'CB', p1: 'GD', p0cmds: ['CC-01', 'CH-01', 'CH-01'] });
  G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0; G.attacksLeft = 1;
  const P = G.players[0];
  P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
  w.G = G;
  let n = 800;
  const mk = id => ({ uid: n++, def: M.CMDR[id], cardId: id, owner: 0, kind: 'commander' });
  const a = mk('CC-01'), b = mk('CH-01');
  P.hand.push(a, b);
  if (!playAs(G, P, () => M.humanPlayAI(G, P, a, []))) throw new Error('前置：CC-01 未上场');
  if (!playAs(G, P, () => M.humanPlayAI(G, P, b, []))) throw new Error('前置：CH-01 未上场');
  const extra = mk('CH-01');                 // 手里再留一张同名 → 应该是"升级"
  P.hand.push(extra);
  w.render();
  await wait(60);

  // ① 两条进度条，各自内容不同、且没有 undefined
  const bars = [...d.querySelectorAll('#myBench .cmdprog')].map(x => x.textContent.replace(/\s+/g, ' ').trim());
  chk(bars.length === 2, '两位统帅各有一条升级进度条（' + bars.length + '）');
  chk(bars.join('').indexOf('undefined') < 0, '进度条没有 undefined（' + bars.join(' / ') + '）');
  chk(bars[0] !== bars[1], '两条进度条内容不同（说明按单位取，不是共用一条）');

  // ② 手牌升级角标
  const upCards = [...d.querySelectorAll('#hand .hc.up')];
  chk(upCards.length === 1, '只有那一张同名牌被标成"升级"（' + upCards.length + ' 张）');
  const upBar = d.querySelector('#hand .upbar');
  chk(!!upBar && /Lv2/.test(upBar.textContent), '角标写着目标等级（' + (upBar && upBar.textContent) + '）');
  const upHcc = upCards[0] && upCards[0].querySelector('.hcc');
  chk(!!upHcc && w.getComputedStyle(upHcc).borderColor === 'rgb(224, 179, 76)', '升级牌有金色描边');

  // ③ 详情横幅
  w.openDetail('CH-01');
  await wait(50);
  const dup = d.querySelector('#dcard .dup');
  chk(!!dup && /Lv1\s*→\s*Lv2/.test(dup.textContent.replace(/\s+/g, ' ')), '详情有"升级 Lv1 → Lv2"横幅（' + (dup ? dup.textContent.replace(/\s+/g, ' ').slice(0, 40) : '无') + '）');
  chk(!!dup && /\/\s*\d+/.test(dup.textContent), '横幅带条件进度');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
