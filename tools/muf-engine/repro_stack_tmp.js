/* 复现 ui_stress「法术栈 DOM 0 ≠ 1」：对手同步法术在栈上、回到我方响应窗口 */
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window, d = w.document;
setTimeout(function () {
  w.startMatch(true);
  const g = w.G, M = w.MUF;
  g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action';
  const P = g.players[0], O = g.players[1];
  P.energy = 99; P.hand = [];
  O.energy = 99;
  // 对手打一张同步法术（照引擎入栈格式）
  const c = { uid: 8001, cardId: 'SD-03', def: M.CARD['SD-03'], owner: 1, kind: 'regular' };
  g.stack.push({ caster: O, card: c, targets: [] });
  w.render();
  const n = d.querySelectorAll('#stackZone .stackicon').length;
  console.log('icons=' + n + ' | stackN=' + g.stack.length + ' | zoneHTML head=' + d.getElementById('stackZone').innerHTML.slice(0, 80));
  if (n !== 1) {
    // 渲染异常被 render() 吞了？查 toast
    console.log('toast=' + d.getElementById('toast').textContent.slice(0, 120));
    try { w.renderStack(); } catch (e) { console.log('renderStack throw: ' + e.message); }
    console.log('after manual renderStack: icons=' + d.querySelectorAll('#stackZone .stackicon').length);
  }
  process.exit(0);
}, 800);
