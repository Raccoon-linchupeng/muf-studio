/* S3/P1 · 卡组配置回归探针
 * 判据：
 *   ① 首页有「卡组配置」按钮，点开是列表：内置 8 套
 *   ② 导入一份合法 JSON → 列表 +1、徽标「合法」
 *   ③ 导入一份非法 JSON（少 1 张）→ 明确报错、列表不增加
 *   ④ 导出选中 → 文本框里是**可解析**的 JSON，且 30+3 张对得上
 *   ⑤ 用自建卡组开战 → P0 的统帅牌 = 该卡组
 *   ⑥ 全程 0 页面错误
 * 用法：node probe_deckcfg.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(700);
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };
  const click = el => { if (!el) return; if (el.onclick) el.onclick({ preventDefault() { }, stopPropagation() { }, target: el }); else el.click(); };

  click(d.getElementById('menuDecks'));
  await wait(150);
  const scr = d.getElementById('deckScreen');
  chk(!!scr && scr.classList.contains('open'), '点「卡组配置」打开列表屏');
  const cs = w.getComputedStyle(scr);
  chk(cs.display === 'flex' && cs.opacity === '1', '列表屏可见（display=' + cs.display + '）');
  const rows0 = d.querySelectorAll('#dkList .dk-tile').length;
  chk(rows0 === 8, '内置卡组 ' + rows0 + ' 套（应 8）');
  chk(d.querySelectorAll('#dkList .dk-chip.ok').length === 8, '内置 8 套全部标「合法」');

  // ② 导入合法卡组（拿第 1 套改名）
  const base = JSON.parse(JSON.stringify(w.MUF_PRECONS.decks[0]));
  base.name = '测试导入 · 单城邦';
  d.getElementById('dkJson').value = JSON.stringify(base);
  click(d.getElementById('dkImport'));
  await wait(120);
  const rows1 = d.querySelectorAll('#dkList .dk-tile').length;
  chk(rows1 === 9, '导入后列表 ' + rows1 + ' 套（应 9）');
  const msg1 = d.getElementById('dkMsg').textContent;
  chk(/已导入/.test(msg1), '导入提示：' + msg1);
  chk(/自建 1/.test(d.getElementById('dkCount').textContent), '计数显示自建 1 套');

  // ③ 非法导入：少一张
  const bad = JSON.parse(JSON.stringify(base));
  bad.name = '测试导入 · 少一张';
  bad.cards = bad.cards.slice(0, 29);
  d.getElementById('dkJson').value = JSON.stringify(bad);
  click(d.getElementById('dkImport'));
  await wait(100);
  const rows2 = d.querySelectorAll('#dkList .dk-tile').length;
  const msg2 = d.getElementById('dkMsg').textContent;
  chk(rows2 === 9, '非法卡组没有进列表（' + rows2 + '）');
  chk(/不合法/.test(msg2) && /30/.test(msg2), '报错说明原因：' + msg2);

  // ④ 导出选中（刚导入的那套）：先点选它，再用工具栏「导出」
  const lastTile = [...d.querySelectorAll('#dkList .dk-tile')].pop();
  click(lastTile);
  await wait(50);
  click(d.getElementById('dkExportSel'));
  await wait(80);
  let out = null, parseErr = '';
  try { out = JSON.parse(d.getElementById('dkJson').value); } catch (e) { parseErr = e.message; }
  chk(!!out && !parseErr, '导出的文本框是可解析 JSON' + (parseErr ? '（' + parseErr + '）' : ''));
  chk(!!out && out.cards.length === 30 && out.commanders.length === 3, '导出内容 = 30 常规 + 3 统帅');

  // ⑤ 用自建卡组开战
  const playBtns = [...d.querySelectorAll('#dkList .dk-tile button[data-act="play"]')];
  click(playBtns[playBtns.length - 1]);
  await wait(200);
  chk(!scr.classList.contains('open'), '开战后列表屏关闭');
  const G = w.G;
  chk(!!G && (G.players[0].commanderIds || []).join('+') === base.commanders.join('+'),
    'P0 统帅牌 = 自建卡组（' + (G && (G.players[0].commanderIds || []).join('+')) + '）');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
