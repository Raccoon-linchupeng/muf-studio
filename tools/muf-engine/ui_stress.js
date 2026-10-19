/* ============================================================================
 * ui_stress.js —— 阶段 3：把旧 v1 的「300 局随机驱动」按新宿主（jsdom）重写
 * ----------------------------------------------------------------------------
 * 用法：  node ui_stress.js [局数=30]
 * 退出码：0 = 全部通过；1 = 有违例；2 = 环境（缺 jsdom）
 *
 * 每局做什么：
 *   ① 换 seed → startMatch()（复用同一个 jsdom，省启动成本）
 *   ② 用「**随机合法动作**」的玩家策略打完整局 —— 覆盖三条等价交互路径：
 *      出牌（点手牌→点军营格）· 拍 3 上阵（**拖**或**点选**）· 拍 5 配对格挡（拖/点）
 *   ③ **每一步**都查 ui_test 闸门 I 的全部不变量：
 *      uid 唯一性 · 位置合法性 · 总量守恒 · 草稿窗口 · 法术栈 DOM · 状态光一致性
 *   ④ 卡死检测：状态签名连续 200 步不变 ⇒ 报「疑似卡死」（旧 v1 的 boardSig 思路）
 *
 * 为什么要有它：闸门 I 只跑 **1 局固定策略**；批量随机局才能撞出**边界状态**
 * （例：拍 3 只剩 1 人时拖拽、拍 5 全员已配对、连续响应窗口……）。
 * ========================================================================== */
'use strict';
const fs = require('fs'), path = require('path');

function loadJsdom() {
  const tries = [];
  (process.env.NODE_PATH || '').split(path.delimiter).filter(Boolean)
    .forEach(p => path.join(p, 'jsdom') && tries.push(path.join(p, 'jsdom')));
  tries.push('jsdom');
  if (process.env.MUF_NODE_WS) tries.push(path.join(process.env.MUF_NODE_WS, 'node_modules', 'jsdom'));
  tries.push('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
  for (const t of tries) { try { return require(t); } catch (e) { /* 下一个 */ } }
  return null;
}
const JSDOM_PKG = loadJsdom();
if (!JSDOM_PKG) {
  console.error('❌ 找不到 jsdom。请用托管 node 运行（见 ui_test.js 顶部的命令）。');
  process.exit(2);
}
const { JSDOM, VirtualConsole } = JSDOM_PKG;

const ROOT = __dirname;
const HTML_PATH = path.join(ROOT, 'demo', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');
const N = Math.max(1, parseInt(process.argv[2], 10) || 30);
const STEP_CAP = 1500, STALL = 200;

// ---------- 可复现的随机（每局一个种子） ----------
function rng(seed) {
  let s = seed >>> 0;
  return function () { s = (s * 1664525 + 1013904223) >>> 0; return s / 4294967296; };
}
const pick = (r, arr) => arr.length ? arr[Math.floor(r() * arr.length) % arr.length] : null;
const chance = (r, p) => r() < p;

// ---------- DOM ----------
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push(String(e && e.message || e)));

let dom = null, w = null, d = null, trace = [];
function makeDom() {
  dom = new JSDOM(html, {
    runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'file://' + HTML_PATH.replace(/\\/g, '/') + '?play=1', virtualConsole: vc,
  });
  w = dom.window; d = w.document;
}

// ---------- 不变量（与 ui_test 闸门 I 同一套，勿单方面改动） ----------
function domVsEngine() {
  const g = w.G; if (!g) return ['window.G 缺失'];
  const a = g.players[g.human], b = g.players[1 - g.human];
  const cnt = s => d.querySelectorAll(s).length;
  const uids = s => [...d.querySelectorAll(s)].map(e => +e.getAttribute('data-uid'));
  const bad = [];
  const pd = g.pending;
  const draftOK = !!(pd && (pd.type === 'attack' || pd.type === 'block'));
  // ① uid 级唯一性
  const seen = {};
  [...d.querySelectorAll('[data-uid]')].forEach(e => {
    if (e.closest && e.closest('#dcard')) return;
    const id = e.getAttribute('data-uid'); seen[id] = (seen[id] || 0) + 1;
  });
  Object.keys(seen).forEach(id => { if (seen[id] > 1) bad.push('uid ' + id + ' 出现 ' + seen[id] + ' 次'); });
  // ② 位置合法性 + 总量守恒
  const myB = uids('#myBench .cc'), foeB = uids('#foeBench .cc');
  const myF = uids('.lane .slotm.mine .cc:not(.ghost)'), foeF = uids('.lane .slotm.foe .cc');
  const myFAll = uids('.lane .slotm.mine .cc');
  const myBS = new Set(w.MUF.benchUnits(a).map(u => u.uid)), myFS = new Set(w.MUF.fieldUnits(a).map(u => u.uid));
  const foeBS = new Set(w.MUF.benchUnits(b).map(u => u.uid)), foeFS = new Set(w.MUF.fieldUnits(b).map(u => u.uid));
  myB.forEach(id => { if (!myBS.has(id)) bad.push('我方军营混入 uid ' + id); });
  foeB.forEach(id => { if (!foeBS.has(id)) bad.push('敌方军营混入 uid ' + id); });
  myF.forEach(id => { if (!myFS.has(id)) bad.push('我方战场(非草稿)混入 uid ' + id); });
  foeF.forEach(id => { if (!foeFS.has(id)) bad.push('敌方战场混入 uid ' + id); });
  if (myB.length + myFAll.length !== myBS.size + myFS.size) bad.push('我方总量 DOM ' + (myB.length + myFAll.length) + ' ≠ ' + (myBS.size + myFS.size));
  if (foeB.length + foeF.length !== foeBS.size + foeFS.size) bad.push('敌方总量 DOM ' + (foeB.length + foeF.length) + ' ≠ ' + (foeBS.size + foeFS.size));
  if (cnt('#hand .hc') !== a.hand.length) bad.push('手牌 DOM ' + cnt('#hand .hc') + ' ≠ ' + a.hand.length);
  // ③ 草稿窗口
  const ghosts = cnt('.lane .cc.ghost');
  if (ghosts > 0 && !draftOK) bad.push('草稿残影 ' + ghosts + ' 张（pending=' + (pd && pd.type) + '）');
  // ④ 法术栈
  const stackN = (g.stack || []).length, stackDom = cnt('#stackZone .stackcard');
  if (stackN !== stackDom) bad.push('法术栈 DOM ' + stackDom + ' ≠ ' + stackN);
  if (stackN > 0 && !(d.getElementById('stackZone') || { classList: [] }).classList.contains('hot')) bad.push('栈非空未高亮');
  // ⑤ 状态光
  [...d.querySelectorAll('.lane')].forEach((ln, idx) => {
    const mine = ln.querySelectorAll('.slotm.mine .cc').length;
    const foe = ln.querySelectorAll('.slotm.foe .cc').length;
    const lm = ln.classList.contains('lead-mine'), lf = ln.classList.contains('lead-foe');
    if (lm && (foe > 0 || mine === 0)) bad.push('第' + (idx + 1) + '轨光错(我方)');
    if (lf && (mine > 0 || foe === 0)) bad.push('第' + (idx + 1) + '轨光错(敌方)');
    if (!lm && !lf && ((mine > 0) !== (foe > 0))) bad.push('第' + (idx + 1) + '轨光缺');
  });
  return bad;
}

// ---------- 随机合法动作 ----------
const DT = () => ({ setData() { }, getData() { return ''; }, effectAllowed: '' });
const EV = () => ({ preventDefault() { }, stopPropagation() { } });
function dragEl(src, dst) {
  if (!src || !src.ondragstart) return false;
  src.ondragstart({ dataTransfer: DT() });
  if (!dst || !dst.ondrop) { if (src.ondragend) src.ondragend(); return false; }
  dst.ondrop(EV()); if (src.ondragend) src.ondragend(); return true;
}
function nicheOf(p, u) {
  const s = w.MUF.benchSlotOf(p, u);
  return s >= 0 ? d.querySelector('#myBench .niche[data-niche="' + (s + 1) + '"]') : null;
}
function laneEl(i) { return d.querySelector('.lane[data-lane="' + (i + 1) + '"]'); }

function stepRandom(r) {
  const g = w.G, pd = g.pending, p = g.players[g.human];
  const T = s => { trace.push(s); if (trace.length > 24) trace.shift(); };
  const op = d.getElementById('opk'); if (op && op.onclick) { op.onclick(EV()); T('opk'); return true; }
  if (pd && pd.type === 'attack') {
    const free = w.MUF.benchUnits(p).filter(u => w.ui.attackers[u.uid] == null);
    if (free.length && chance(r, 0.75)) {
      const u = pick(r, free), lane = Math.floor(r() * 5);
      if (chance(r, 0.6)) {                                     // 路径一：拖
        const src = nicheOf(p, u) && nicheOf(p, u).querySelector('.cc');
        if (dragEl(src, laneEl(lane))) { T('拍3拖 ' + u.name + '→轨' + (lane + 1)); return true; }
      } else {                                                  // 路径二：点选
        const card = nicheOf(p, u) && nicheOf(p, u).querySelector('.cc');
        if (card && card.onclick) { card.onclick(EV()); const l = laneEl(lane); if (l && l.onclick) { l.onclick(); T('拍3点选 ' + u.name + '→轨' + (lane + 1)); return true; } }
      }
    }
  }
  if (pd && pd.type === 'block') {
    const att = g.players[1 - g.human];
    const attackers = w.MUF.fieldUnits(att).filter(u => w.ui.pairs[u.uid] == null);
    const blockers = w.MUF.benchUnits(p);
    if (attackers.length && blockers.length && chance(r, 0.6)) {
      const au = pick(r, attackers), bu = pick(r, blockers);
      const li = w.MUF.fieldSlotOf(att, au);
      const foe = li >= 0 ? d.querySelector('.lane[data-lane="' + (li + 1) + '"] .slotm.foe .cc') : null;
      const src = nicheOf(p, bu) && nicheOf(p, bu).querySelector('.cc');
      if (dragEl(src, foe)) { T('拍5拖 ' + bu.name + ' 挡 ' + au.name); return true; }
    }
  }
  if (pd && pd.type === 'action') {
    const ok = p.hand.filter(c => w.MUF.canPlay(g, p, c) && !w.MUF.needTargets(c.def.id));
    if (ok.length && chance(r, 0.7)) {
      const c = pick(r, ok);
      const el = d.querySelector('#hand .hc[data-uid="' + c.uid + '"]');
      if (el && el.onclick) {
        el.onclick(EV());
        if (c.def.type === '单位') { const n = pick(r, [...d.querySelectorAll('#myBench .niche')]); if (n && n.onclick) { n.onclick(); T('出单位 ' + c.def.id + '→随机格'); return true; } }
        else { T('出' + (c.def.type || '') + ' ' + c.def.id); return true; }
      }
    }
  }
  const ga = d.getElementById('goAtk');
  if (ga && ga.onclick && w.MUF.benchUnits(p).length > 0 && chance(r, 0.85)) { ga.onclick(); T('宣布进攻'); return true; }
  const mb = d.getElementById('mainBtn');
  if (!mb || mb.disabled || !mb.onclick) return false;
  mb.onclick(); T('main(' + (d.getElementById('mainBtnText') || {}).textContent + ')'); return true;
}

// ---------- 主循环 ----------
makeDom();
const results = { games: 0, wins0: 0, wins1: 0, stuck: 0, steps: 0 };
const failures = [];
for (let gi = 0; gi < N; gi++) {
  const seed = (1000 + gi * 7919) >>> 0;
  const r = rng(seed);
  w.CFG.seed = seed; w.startMatch();
  trace = ['-- 局 ' + gi + ' 开始 --'];
  let steps = 0, viol = null, sig = '', same = 0;
  try {
    for (let i = 0; i < STEP_CAP; i++) {
      const g = w.G; if (!g || g.winner !== null) break;
      const v = domVsEngine();
      if (v.length) { viol = '第 ' + steps + ' 步不变量：' + v.join('；'); break; }
      // ⭐ 2026-10-19：二选一弹窗（MZ-14 / CC-03）会盖住整屏 ⇒ 必须先替人类点掉
      if (g.pendingChoice && g.pendingChoice.owner === g.human) {
        const ob = d.querySelector('#cpOpts button');
        if (ob) { ob.click(); steps++; continue; }
      }
      const s2 = JSON.stringify([g.turn, g.pending && g.pending.type, g.players.map(x => [w.MUF.benchCount(x), w.MUF.fieldCount(x), x.cityHp])]);
      same = (s2 === sig) ? same + 1 : 0; sig = s2;
      if (same >= STALL) { viol = '疑似卡死：状态签名 ' + STALL + ' 步不变'; break; }
      if (!stepRandom(r)) { /* 无事可做（等 AI）*/ }
      steps++;
      const v2 = domVsEngine();
      if (v2.length) { viol = '第 ' + steps + ' 步后不变量：' + v2.join('；'); break; }
    }
  } catch (e) { viol = '抛错：' + e.message; }
  const g = w.G;
  results.games++; results.steps += steps;
  if (viol) {
    // ⭐ 失败时dump引擎与DOM的对照（定位用）
    let dump = '';
    try {
      const a2 = g.players[g.human];
      dump = '\n      引擎我方 bench=' + JSON.stringify(w.MUF.benchUnits(a2).map(u => [u.uid, u.benchSlot, u.name]))
        + ' field=' + JSON.stringify(w.MUF.fieldUnits(a2).map(u => [u.uid, w.MUF.fieldSlotOf(a2, u), u.name]))
        + '\n      数组 p.bench=' + JSON.stringify(a2.bench.map((x, i) => x ? [i, x.uid, x.benchSlot, x.name] : null))
        + '\n      DOM   军营=' + JSON.stringify([...d.querySelectorAll('#myBench .cc')].map(e => +e.getAttribute('data-uid')))
        + ' 战场=' + JSON.stringify([...d.querySelectorAll('.lane .slotm.mine .cc')].map(e => +e.getAttribute('data-uid')))
        + ' pending=' + JSON.stringify(g.pending && g.pending.type);
    } catch (e2) { dump = '（dump 失败：' + e2.message + '）'; }
    failures.push('局 ' + gi + '（seed ' + seed + '，' + steps + ' 步）：' + viol + dump
      + '\n      动作轨迹：' + trace.join(' | '));
  }
  else if (!g || g.winner === null) { results.stuck++; failures.push('局 ' + gi + '（seed ' + seed + '）：' + STEP_CAP + ' 步未分出胜负'); }
  else if (g.winner === 0) results.wins0++; else results.wins1++;
  if (errors.length) { failures.push('局 ' + gi + '：页面运行期错误 ' + errors.length + ' 条（首条：' + errors[0] + '）'); errors.length = 0; }
}

// ---------- 报告 ----------
console.log('=== ui_stress（阶段 3 · 批量随机对局驱动） ===');
console.log('  局数        :', results.games);
console.log('  总步数      :', results.steps, '（平均 ' + Math.round(results.steps / Math.max(1, results.games)) + ' 步/局）');
console.log('  胜负分布    : 人类(idx0) ' + results.wins0 + ' ｜ 对手(idx1) ' + results.wins1 + ' ｜ 未分出 ' + results.stuck);
if (failures.length) {
  console.log('\n❌ 失败 ' + failures.length + ' 条：');
  failures.slice(0, 8).forEach(f => console.log('   · ' + f));
  process.exit(1);
}
console.log('\n✅ ' + N + ' 局随机对局全部通过（每步全量不变量 + 无卡死 + 无运行期异常）');
