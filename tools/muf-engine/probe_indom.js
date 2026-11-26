'use strict';
/* ⭐ 2026-11-25 新增闸门：不屈（indomitable）与「本回合 +0/+N = 护甲」
 *
 *  覆盖两批改动：
 *   ① 不屈：判在扣血之前 / 发 indomitable 事件 / hurt 带 real / 重新获得可再用
 *   ② 时限加血：到期扣「余量」而不是「加血总量」
 *
 *  ⛔ 反证：`node probe_indom.js --legacy` 会把两处实现还原成旧版再跑，
 *     预期两组核心断言全部失败（跑绿说明闸门本身是坏的）。
 *
 *  运行：node tools/muf-engine/probe_indom.js [--legacy]
 */
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('./jsdom_loader');

const LEGACY = process.argv.indexOf('--legacy') >= 0;
let HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');

if (LEGACY) {
  const before = HTML;
  let n = 0;
  /* ① 还原「护甲余量」：不记 hpLeft */
  HTML = HTML.replace(/^ *if \(dur === 'temp' && b\.hp > 0\) b\.hpLeft = b\.hp;\r?\n/m, function () { n++; return ''; });
  /* ② 还原到期口径：扣加血总量 */
  HTML = HTML.replace('if (b.hpLeft > 0) gain += b.hpLeft;', function () { n++; return 'if (b.hp > 0) gain += b.hp;'; });
  /* ③ 还原不屈：不推 indomitable（旧版只有 hurt） */
  HTML = HTML.replace(/ *pushFx\(g, \{ t: 'indomitable'[\s\S]*?\}\);\r?\n/, function () { n++; return ''; });
  if (n !== 3) { console.error('⚠️ --legacy 只替换了 ' + n + '/3 处，反证无效'); process.exit(2); }
}

const dom = new JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://muf.local/index.html' });
const w = dom.window, M = w.MUF, g = w.G;

let PASS = 0, FAIL = 0;
function t(name, ok, detail) {
  if (ok) { PASS++; console.log('  \u2705 ' + name); }
  else { FAIL++; console.log('  \u274c ' + name + (detail ? '   \u2190 ' + detail : '')); }
}
function head(s) { console.log('\n' + s); }

const UNITS = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
let seq = 70000;
function mk(owner, atk, hp, kws) {
  seq += 10;
  return { uid: seq + owner, def: M.CARD[UNITS[0]], cardId: UNITS[0], name: owner ? '守方' : '攻方',
    owner, zone: 'field', slot: 1, hp, maxHp: hp, baseMaxHp: hp, atk, baseAtk: atk,
    keywords: new Set(kws || []), tempKw: new Set(), buffs: [], level: 1,
    temp: [], perm: [], aura: [], protocols: {}, amp: 0,
    shield: (kws || []).indexOf('法术护盾') >= 0 ? 1 : 0,
    usedIndomitable: false, killCount: 0 };
}
function reset() {
  g.players.forEach(function (p) {
    p.hand = []; p.bench = new Array(7).fill(null); p.field = new Array(5).fill(null);
    p.deck = []; p.discard = []; p.cityHp = p.maxCityHp;
    p.energyCap = 99; p.energy = 99;
  });
  g.opening = null; g.pending = null; g.pendingChoice = null; g.winner = null;
  g.active = 0; g.token = 0; g.stack = []; g.stackPass = 0; g.combat = null;
  g.turn = 3; g.log = []; g.fx = []; g._fxSeq = 0; g._deathQ = null; g._chainSpread = false;
}
function spellHit(atk, hp, kws, n) {
  reset();
  const A = mk(0, 4, 6, []), B = mk(1, 2, hp, kws);
  g.players[0].field = [null, A, null, null, null];
  g.players[1].field = [null, B, null, null, null];
  w.render();
  M.fx.damage(g, B, n, 'spell');
  return { B: B, fx: g.fx || [] };
}
function fight(aKws, bKws, aAtk, bAtk, bHp, aHp) {
  reset();
  const A = mk(0, aAtk, aHp, aKws), B = mk(1, bAtk, bHp, bKws);
  g.players[0].field = [null, A, null, null, null];
  g.players[1].field = [null, B, null, null, null];
  w.render();
  const city0 = g.players[1].cityHp;
  g.combat = { beat: 7, pass7: 2, att: g.players[0], def: g.players[1], challenges: [], afterStack: 5,
    attackers: [A], pairs: [{ attackerUid: A.uid, blockerUid: B.uid }] };
  g.phase = 'combat';
  let err = null;
  try { M.run(g, null); } catch (e) { err = e.message; }
  return { A: A, B: B, city: city0 - g.players[1].cityHp, fx: g.fx || [], err: err };
}
/* 护甲：给 5/4 或 5/2 上 temp +0/+2，挨 n 点，走真实 doTurnEnd */
function soak(hp, dmg) {
  reset();
  const U = mk(0, 5, hp, []);
  g.players[0].field = [null, U, null, null, null];
  w.render();
  M.fx.buff(g, U, 0, 2, 'temp');
  if (dmg > 0) M.fx.damage(g, U, dmg, 'combat');
  g.phase = 'turn_end';
  try { M.run(g, null); } catch (e) { }
  return U.hp + '/' + U.maxHp;
}

/* ==================== ① 不屈 ==================== */
head('不屈 · 事件流');
const r1 = spellHit(4, 2, ['不屈'], 8);
const idxI = r1.fx.findIndex(function (e) { return e.t === 'indomitable' || e.t === 'noop_indom'; });
const idxH = r1.fx.findIndex(function (e) { return e.t === 'hurt'; });
t('触发不屈时发出 indomitable 事件', idxI >= 0, 'fx=' + r1.fx.map(function (e) { return e.t; }).join(','));
t('indomitable 排在 hurt 之前（界面才能先钳血条）', idxI >= 0 && idxI < idxH, 'indom=' + idxI + ' hurt=' + idxH);
const h1 = r1.fx.filter(function (e) { return e.t === 'hurt'; })[0] || {};
t('hurt.n 仍是名义伤害 8（飘字看这个）', h1.n === 8, 'n=' + h1.n);
t('hurt.real 是实际扣血 1（血条看这个）', h1.real === 1, 'real=' + h1.real);
t('2 血不屈 → 留 1 血', r1.B.hp === 1, 'hp=' + r1.B.hp);
t('不屈触发后词条被移除（一次性）', M.fx.hasKw(r1.B, '不屈') === false);

head('不屈 · 边界');
const r2 = spellHit(4, 1, ['不屈'], 8);
const h2 = r2.fx.filter(function (e) { return e.t === 'hurt'; })[0] || {};
t('1 血不屈吃 8 点：real = 0（实际一滴没掉）', h2.real === 0, 'real=' + h2.real);
t('1 血不屈仍然活着', r2.B.hp === 1, 'hp=' + r2.B.hp);

const r3 = spellHit(4, 2, ['不屈'], 8);
M.fx.grantKw(g, r3.B, '不屈', 'perm');
t('重新赋予后仍带不屈词条', M.fx.hasKw(r3.B, '不屈') === true);
t('重新赋予后 usedIndomitable 复位', r3.B.usedIndomitable === false, 'used=' + r3.B.usedIndomitable);
M.fx.damage(g, r3.B, 8, 'spell');
t('重新获得的不屈能再救一次（旧版这里是假词条）', r3.B.hp === 1, 'hp=' + r3.B.hp);

head('不屈 · 不改既有判定');
const r4 = fight(['无双'], ['不屈'], 8, 2, 2, 9);
t('无双 + 不屈：溢出照旧 6 点打城', r4.city === 6, 'city=' + r4.city);
const r5 = fight(['疾步'], ['不屈'], 8, 3, 2, 9);
t('疾步 + 不屈：先制被救活 → 普通段照常还手 3', r5.A.hp === 6, 'A.hp=' + r5.A.hp);
t('疾步 + 不屈：守方留 1 血', r5.B.hp === 1, 'B.hp=' + r5.B.hp);
const r6 = fight([], ['不屈'], 8, 2, 2, 9);
t('普通对撞 + 不屈：两笔伤害都落地（攻方挨 2）', r6.A.hp === 7, 'A.hp=' + r6.A.hp);

/* ==================== ② 时限加血 = 护甲 ==================== */
head('时限加血 · 到期扣「余量」');
t('A 全程没受伤：5/4 +0/+2 → 5/4', soak(4, 0) === '4/4', '得到 ' + soak(4, 0));
t('B 挨 2 点：护甲吃完 → 仍是 5/4', soak(4, 2) === '4/4', '得到 ' + soak(4, 2));
t('C 挨 1 点：护甲余 1 → 扣 1 后回 5/4', soak(4, 1) === '4/4', '得到 ' + soak(4, 1));
t('D 挨 5 点：护甲 2 全用掉，本体吃 3 → 5/1', soak(4, 5) === '1/4', '得到 ' + soak(4, 5));
t('E 残血 5/2 +0/+2 挨 1 点 → 回到 5/2', soak(2, 1) === '2/2', '得到 ' + soak(2, 1));

head('时限加血 · 叠加与混合');
(function () {
  reset();
  const U = mk(0, 5, 4, []);
  g.players[0].field = [null, U, null, null, null];
  w.render();
  M.fx.buff(g, U, 0, 2, 'temp');
  M.fx.buff(g, U, 0, 2, 'temp');
  M.fx.damage(g, U, 3, 'combat');
  g.phase = 'turn_end';
  try { M.run(g, null); } catch (e) { }
  t('两层 +0/+2（护甲 4）挨 3 点 → 回 5/4', U.hp + '/' + U.maxHp === '4/4', '得到 ' + U.hp + '/' + U.maxHp);
})();
(function () {
  reset();
  const U = mk(0, 5, 4, []);
  g.players[0].field = [null, U, null, null, null];
  w.render();
  M.fx.buff(g, U, 0, 2, 'perm');
  M.fx.buff(g, U, 0, 2, 'temp');
  M.fx.damage(g, U, 2, 'combat');
  g.phase = 'turn_end';
  try { M.run(g, null); } catch (e) { }
  t('永久 +2 与临时 +2 混合：只退临时那份 → 5/6', U.hp + '/' + U.maxHp === '6/6', '得到 ' + U.hp + '/' + U.maxHp);
})();

/* ==================== 汇总 ==================== */
console.log('\n' + (FAIL ? '\u274c' : '\u2705') + ' 不屈/护甲闸门：' + PASS + ' 通过 / ' + FAIL + ' 失败' +
  (LEGACY ? '（反证模式 —— 应当大量失败）' : ''));
dom.window.close();
process.exit(LEGACY ? (FAIL >= 5 ? 0 : 3) : (FAIL ? 1 : 0));
