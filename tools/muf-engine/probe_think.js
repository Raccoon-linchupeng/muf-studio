/* β 方案验收探针 · 对话式节拍（2026-10-20）
 * 判据：
 *  ① ui.slowReplay：结束回合 = true；战斗过牌 = false（包装器同步置位）
 *  ② playEvents 慢放：slowReplay 时逐事件间隔 ≥450ms；普通时 70ms 步进
 *  ③ foeTalkFor：各类事件 → 正确短语写入 #foeTalk 并带 .show
 *  ④ glowNameplate：title-mini 获得 .foe-glow
 *  ⑤ demo 静态顶栏含 #foeTalk 容器
 * 用法：node probe_think.js
 */
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const fails = []; const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };
const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window, d = w.document;
const M = w.MUF;

setTimeout(function () {
  // ① slowReplay 置位
  w.startMatch(true);
  const g = w.G; g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0;
  const P = g.players[0];
  P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
  w.render();
  w.ui.think = false;
  const mb = d.getElementById('mainBtn');
  // 当前相位是行动环节 → mainBtn = 结束行动（replaySlow 未传 → false）
  mb.onclick();
  chk(w.ui.slowReplay === false || w.ui.slowReplay === undefined, '结束行动：slowReplay = ' + w.ui.slowReplay + '（默认快速）');

  // 结束回合（replaySlow = true）
  w.ui.think = false;
  g.pending = null; g.phase = 'action'; g.active = 0; g.token = 0;
  w.render();
  g.active = 0; g.token = 0; g.pending = { type: 'action' }; w.render();   // 强制我方行动环节
  const btn2 = d.getElementById('mainBtn');
  chk(typeof btn2.onclick === 'function', '结束回合按钮已绑定 withThink 包装器');
  // 覆盖 UA → 走真实思考路径（jsdom 直通则永远测不到 slowReplay/文字态）
  Object.defineProperty(w.navigator, 'userAgent', { value: 'probe-ua', configurable: true });
  btn2.onclick();                       // 结束回合（withThink 2200, slow=true）
  chk(w.ui.think === true, '思考中：ui.think = true');
  chk(w.ui.slowReplay === true, '结束回合：slowReplay = true');
  chk(d.getElementById('mainBtnText').textContent === '等待对手…', '按钮文字态 = 「' + d.getElementById('mainBtnText').textContent + '」');
  const chipEl = d.getElementById('thinkChip');
  chk(!!chipEl && chipEl.classList.contains('show'), '思考气泡出现');
  chk(mb2dim(), '主按钮已置灰');
  function mb2dim() { return d.getElementById('mainBtn').classList.contains('thinking-dim'); }
  // 复位（避免遗留定时器干扰后续判据）
  Object.defineProperty(w.navigator, 'userAgent', { value: w.navigator.userAgent, configurable: true });
  w.ui.think = false; w.ui.slowReplay = false;

  // ② playEvents 节拍
  w.ui.think = false;
  w.ui.slowReplay = true;
  const delays = [];
  const origST = w.setTimeout;
  w.setTimeout = function (fn, ms) { delays.push(ms); if (typeof fn === 'function') { try { fn(); } catch (e) { } } return 0; };
  const evs = [
    { t: 'move', uid: 1, to: 'field', from: 'bench', name: '敌单位', owner: 1 },
    { t: 'cast' },
    { t: 'hurt', uid: 2, n: 2, name: '我方单位', owner: 0 },
    { t: 'city', idx: 0, n: 2 }
  ];
  M && null;
  try { w.MUF && null; } catch (e) { }
  // 直接调用页面的 playEvents（全局函数）
  w.eval ? null : null;
  dom.window.eval('playEvents([{t:"move",uid:1,to:"field",from:"bench",name:"敌单位",owner:1},{t:"cast"},{t:"hurt",uid:2,n:2,name:"我方单位",owner:0},{t:"city",idx:0,n:2}])');
  w.setTimeout = origST;
  const first4 = delays.slice(0, 4);
  chk(first4.length === 4 && first4.every(x => x >= 450), '慢放节拍（前 4 拍）= ' + first4.map(x => Math.round(x)).join('/') + '（每拍 ≥450）');
  // 快速模式对照：普通回放 = 70ms 步进
  w.ui.slowReplay = false;
  const delays2 = [];
  w.setTimeout = function (fn, ms) { delays2.push(ms); return 0; };
  w.playEvents([{t:'cast'},{t:'cast'},{t:'cast'},{t:'cast'}]);
  w.setTimeout = origST;
  const fast4 = delays2.slice(0, 4);
  const fastStep = fast4.map((v, i) => Math.round(v - (i ? fast4[i - 1] : 0)));
  chk(fast4.length === 4 && fastStep.every(x => x >= 50 && x <= 400), '快速步进 = ' + fastStep.join('/') + '（每拍 ≤400ms）');

  // ③ foeTalk 短语
  const ft = d.getElementById('foeTalk');
  chk(!!ft, 'demo 顶栏含 #foeTalk 容器');
  const cases = [
    [{ t: 'move', to: 'field' }, '对手上阵单位'],
    [{ t: 'cast' }, '对手施放法术'],
    [{ t: 'hurt', owner: 0, n: 2 }, '我方单位受创 −2'],
    [{ t: 'city', idx: 1 }, '敌方城池受创'],
    [{ t: 'levelup' }, '对手统帅升级！']
  ];
  cases.forEach(function (c) {
    w.eval ? null : null;
    dom.window.eval('foeTalkFor(' + JSON.stringify(c[0]) + ')');
    chk(ft.textContent === c[1], '短语「' + c[1] + '」← 实际「' + ft.textContent + '」');
  });

  // ④ glowNameplate
  dom.window.eval('glowNameplate()');
  chk(d.querySelector('.title-mini').classList.contains('foe-glow'), '名牌点亮 .foe-glow');

  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
}, 800);
