/* ============================================================================
 * dbg_board.js —— 无浏览器时，把「中保真桌面」用文字 dump 出来自检板式
 * ----------------------------------------------------------------------------
 * 为什么需要它：本机**无头浏览器被完全禁用**（msedge --headless 一律 0 字节），
 * 而 ui_test 只断言"分区数量对得上"，看不出**板式长什么样**（顺序、空态、对位、法术栈）。
 * 这个脚本用同一个 DOM 桩把 demo 真跑起来，然后把各个分区打成文字。
 *
 * 用法：node dbg_board.js
 *       node dbg_board.js SD|GD     （换我方阵营，默认 SD）
 * ==========================================================================*/
const fs = require('fs'), path = require('path'), vm = require('vm');

// ⭐ 与 ui_test.js 一致：只认 HTML 里**真实声明过**的 id（未声明 → null），否则引用错 id 看不出问题。
const HTML_PATH = path.join(__dirname, 'demo/index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
const HTML_IDS = new Set([...html.matchAll(/\bid\s*=\s*"([^"]+)"/g)].map(m => m[1]));
const MISSING_IDS = new Set();

// ---------- 与 ui_test.js 保持一致的最小 DOM 桩 ----------
function mkEl(tag) {
  const el = {
    tagName: tag, style: {}, className: '',
    children: [], attrs: {}, value: '', disabled: false, onclick: null, open: false,
    appendChild(c) { this.children.push(c); return c; },
    setAttribute(k, v) { this.attrs[k] = v; },
    getAttribute(k) { return this.attrs[k] === undefined ? null : this.attrs[k]; },
    querySelectorAll() { return []; },
    addEventListener() { },
  };
  Object.defineProperty(el, 'innerHTML', {
    get() { return this._html || ''; },
    set(v) { this._html = v; this.children.length = 0; },
    enumerable: true, configurable: true,
  });
  Object.defineProperty(el, 'textContent', {
    get() { return this._text !== undefined ? this._text : this.children.map(c => c.textContent || '').join(''); },
    set(v) { this._text = v; this.children.length = 0; this._html = ''; },
    enumerable: true, configurable: true,
  });
  return el;
}
const EL = {};
global.document = {
  getElementById(id) {
    if (!HTML_IDS.has(id)) { MISSING_IDS.add(id); return null; }
    if (!EL[id]) EL[id] = mkEl('div');
    return EL[id];
  },
  createElement(t) { return mkEl(t); },
  querySelectorAll() { return []; },
};
global.window = global;
global.alert = function () { };
global.location = { href: '' };

require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
const scripts = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
vm.runInThisContext(scripts[scripts.length - 1], { filename: 'demo-ui.js' });
const M = global.M;

const strip = s => String(s == null ? '' : s).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
function txt(id) {
  const e = EL[id]; if (!e) return '(无此节点)';
  if (e.children.length) return e.children.map(c => strip(c.innerHTML || c.textContent) || '(' + c.className + ')').join('  ｜  ');
  return strip(e.innerHTML || e.textContent) || '(空)';
}
const lab = id => ((EL[id] && EL[id].textContent) || '(无)');

function show(title) {
  global.render();   // ⚠️ 必须先 render：引擎自己推进后 DOM 是滞后的，直接读会打印上一帧的板
  console.log('\n===== ' + title + ' =====');
  console.log(' 敌方手牌 [' + lab('oppHandN') + '] ' + txt('oppHandZone'));
  console.log(' 敌方军营 [' + lab('oppBench') + '] ' + txt('oppBenchZone'));
  console.log(' 敌方战场 [' + lab('oppField') + '] ' + txt('oppFieldZone'));
  console.log(' ── 法术栈 [' + lab('stackTag') + '] ' + txt('stackZone'));
  console.log(' 我方战场 [' + lab('myFieldN') + '] ' + txt('myFieldZone'));
  console.log(' 我方军营 [' + lab('myBenchN') + '] ' + txt('myBenchZone'));
  console.log(' 我方手牌 [' + lab('myHandN') + '] ' + txt('myHand').slice(0, 420));
  console.log(' banner ▸ ' + strip(EL['banner'] && EL['banner'].innerHTML).slice(0, 200));
  if (MISSING_IDS.size) { console.log(' ❌ 空引用（HTML 无此 id）：' + [...MISSING_IDS].join('、')); MISSING_IDS.clear(); }
}
function put(g, p, id) {                       // 直接把一张卡"打"进场面（绕过费用，只为造板式）
  const c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'unit' };
  p.hand.push(c); M.humanPlayAI(g, p, c, []);
  return p.bench.filter(u => u && u.cardId === id).pop();
}

const side = (process.argv[2] === 'GD') ? 'GD' : 'SD';
global.restart(side);
global.confirmOpening('keep'); global.confirmOpening();
const g = global.g, me = g.players[g.human], op = g.players[1 - g.human];
show('开局后（第 1 回合 · 行动环节）');

me.energy = 99; op.energy = 99;
const mine = side === 'SD' ? ['SD-18', 'SD-23', 'SD-10'] : ['GD-05', 'GD-11', 'GD-16'];
const foes = side === 'SD' ? ['GD-23', 'GD-01', 'GD-03'] : ['SD-23', 'SD-01', 'SD-07'];
const atk = mine.map(id => put(g, me, id)).filter(Boolean);
foes.forEach(id => put(g, op, id));
show('双方都摆好之后（都在军营里）');

g.token = g.human; g.attacksLeft = 1; g.active = g.human; g.phase = 'action';
g.pending = { type: 'action' };
global.startAttack();
global.ui.attackers = {};
atk.slice(0, 2).forEach(u => { global.ui.attackers[u.uid] = true; });
show('拍 3 · 已宣布进攻（军营里可选，战场还空）');
global.confirmAttack();
show('确认进攻后 → 引擎推进（看「法术栈」与战斗日志）');
