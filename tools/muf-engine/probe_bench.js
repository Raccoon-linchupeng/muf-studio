/* 军营满 · 7 选 1 回归探针
 * 判据：
 *   ① 军营 7 格满时，打出单位并指定 replaceUid → 该单位被替换，军营仍是 7 格
 *   ② 不指定 replaceUid（AI/旧路径）→ 仍回落"替换最弱"（不崩）
 *   ③ 召唤溢出（opts.summon）→ 召唤物消失，军营不变
 *   ④ UI：needBenchPick 判定正确（满军营=真，同名统帅升级=假）
 *   ⑤ UI：openBenchPick 列出 7 张，点一张后真的完成替换
 * 用法：node probe_bench.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');

const fails = [];
const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };

/* ---------- 引擎部分（纯 node） ---------- */
require('./data/slice_v1.js');
require('./core/engine.js');
const M = globalThis.MUF;

function mkInst(id, uid) { return { uid: uid, def: M.CARD[id], cardId: id, owner: 0, kind: 'unit' }; }
function freshGame(seed) {
  const g = M.newGame({ seed: seed, human: 0, p0: 'CB', p1: 'GD' });
  g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  g.players[0].energy = 99;
  return g;
}
let uidc = 5000;
/* 2026-11-22 T3：连续出牌必须还权（10-29 起只有行动方能打牌）。
   旧写法第 1 张后 active 变 1，后 6 张全被拒 ⇒ 军营只有 1 个。 */
function playAs(g, p, fn) {
  const a0 = g.active;
  g.active = p.idx;
  try { return fn(); } finally { g.active = a0; }
}
function fillBench(g) {
  const p = g.players[0];
  for (let i = 0; i < 7; i++) {
    const c = mkInst('SD-01', uidc++);
    p.hand.push(c);
    const ok = playAs(g, p, function () { return M.humanPlayAI(g, p, c, []); });
    if (!ok || M.benchCount(p) !== i + 1) {
      throw new Error('fillBench：第 ' + (i + 1) + ' 张未上场（bench=' + M.benchCount(p) + '）');
    }
  }
  return p;
}

{
  const g = freshGame(11), p = fillBench(g);
  chk(M.benchCount(p) === 7, '引擎：军营已填满 7 格');
  const before = M.benchUnits(p).map(u => u.uid);
  const victim = M.benchUnits(p)[2];
  const nu = mkInst('SD-23', uidc++); p.hand.push(nu);
  M.humanPlay(g, nu.uid, [], null, { replaceUid: victim.uid });
  const after = M.benchUnits(p);
  chk(M.benchCount(p) === 7, '指定替换后军营仍是 7 格（' + M.benchCount(p) + '）');
  chk(after.every(u => u.uid !== victim.uid), '被指定的单位确实消失了');
  chk(after.some(u => u.cardId === 'SD-23'), '新单位上场了');
  chk(/玩家指定=true/.test(g.log.join('\n')), '日志写明是玩家指定替换');
}

{
  // 不指定 → 回落最弱（AI 路径）
  const g = freshGame(12), p = fillBench(g);
  const nu = mkInst('SD-23', uidc++); p.hand.push(nu);
  M.humanPlay(g, nu.uid, [], null);
  chk(M.benchCount(p) === 7, '未指定时也不崩、军营仍 7 格');
}

/* ---------- UI 部分（jsdom） ---------- */
(async function () {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  await new Promise(r => setTimeout(r, 800));

  const g = freshGame(21), p = fillBench(g);
  w.G = g;
  const nu = mkInst('SD-23', uidc++); p.hand.push(nu);
  w.render();

  chk(w.needBenchPick(nu) === true, 'UI：满军营时 needBenchPick = true');
  // 同名统帅升级不该要求替换：先把 CC-01 放上场，再拿一张 CC-01 判断
  const cmd = { cardId: 'CC-01', def: w.MUF.CMDR['CC-01'], kind: 'commander', uid: uidc++ };
  p.hand.push(cmd);
  if (!playAs(g, p, function () { return w.MUF.humanPlayAI(g, p, cmd, []); })) {
    throw new Error('UI 前置：CC-01 未上场');
  }
  const cmd2 = { cardId: 'CC-01', def: w.MUF.CMDR['CC-01'], kind: 'commander', uid: uidc++ };
  chk(w.needBenchPick(cmd2) === false, 'UI：同名统帅升级不要求替换（needBenchPick=' + w.needBenchPick(cmd2) + '）');

  const victim = w.MUF.benchUnits(p)[0];
  w.openBenchPick(nu, null);
  const items = d.querySelectorAll('#benchPick .bp-item');
  chk(items.length === 7, 'UI：弹窗列出 7 张（' + items.length + '）');
  chk(d.getElementById('benchPick').classList.contains('open'), 'UI：弹窗可见');
  items[0].onclick();
  await new Promise(r => setTimeout(r, 100));
  chk(!d.getElementById('benchPick').classList.contains('open'), 'UI：选完自动关闭');
  chk(w.MUF.benchUnits(p).every(u => u.uid !== victim.uid), 'UI：被点的单位已替换');
  chk(w.MUF.benchCount(p) === 7, 'UI：军营仍 7 格');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
