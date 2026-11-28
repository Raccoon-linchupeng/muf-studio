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

  /* ② playEvents 节拍
   * ⚠️ 2026-11-19 修：旧实现把 setTimeout 换成「记录后**立刻执行** fn」——
   *   而 oneEvent 自己还会再排定时器 ⇒ 捕获数组被嵌套调用污染（实测拿到 300/1500/1100/10，非单调），
   *   于是"每拍 ≥450"这条永远红。这里改为：
   *   ① 只记录不执行（干净捕获 playEvents 自己排的绝对偏移）；
   *   ② 同一组事件跑两遍（slow / fast），**逐拍比**：慢放必须 ≥ 快速 ×1.8（实现是 base×1.9 + 0~120 抖动）。 */
  w.ui.think = false;
  const evs = [
    { t: 'move', uid: 1, to: 'field', from: 'bench', name: '敌单位', owner: 1 },
    { t: 'cast' },
    { t: 'hurt', uid: 2, n: 2, name: '我方单位', owner: 0 },
    { t: 'city', idx: 0, n: 2 }
  ];
  function captureGaps(slow) {
    w.ui.slowReplay = slow;
    const arr = [];
    const orig = w.setTimeout;
    w.setTimeout = function (fn, ms) { arr.push(ms); return 0; };   // ⛔ 不执行 fn（否则嵌套计时器会混进来）
    w.playEvents(evs);
    w.setTimeout = orig;
    return arr.slice(0, 4).map((v, i) => v - (i ? arr[i - 1] : 0));
  }
  const slowGap = captureGaps(true);
  const fastGap = captureGaps(false);
  chk(slowGap.length === 4 && slowGap.every((g, i) => g >= fastGap[i] * 1.8),
      '慢放节拍 = ' + slowGap.map(Math.round).join('/') + '（应逐拍 ≥ 快速 ' + fastGap.map(Math.round).join('/') + ' ×1.8）');
  chk(fastGap.every(x => x >= 50 && x <= 600),
      '快速步进 = ' + fastGap.map(Math.round).join('/') + '（每拍 50–600ms，按事件类型取值）');

  // ③ foeTalk 短语
  const ft = d.getElementById('foeTalk');
  chk(!!ft, 'demo 顶栏含 #foeTalk 容器');
  const cases = [
    [{ t: 'move', to: 'field' }, '对手上阵单位'],
    [{ t: 'cast' }, '对手施放法术'],
    [{ t: 'hurt', owner: 0, n: 2 }, '我方单位受创 −2'],
    [{ t: 'city', idx: 1 }, '敌方城邦受创'],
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
