/* C1 · 战斗结算按轨道：城池伤害必须在本轨发生
 * 用法：node probe_c1.js
 *
 * 覆盖：
 *   A 第 1 轨未格挡先冲城，第 2 轨亡语再杀它 → 城伤不能回滚
 *   B 第 1 轨亡语杀第 2 轨格挡者 → 第 2 轨按未格挡冲城
 *   C 第 1 轨亡语给第 2 轨格挡者加血 → 无双溢出按该轨开始血量算
 *   D 多轨城伤顺序：第 1 轨城伤必须早于第 3 轨打斗
 *   E 两城同回合破裂：先破的那边输，不按 players 顺序
 */
require('./data/slice_v1.js');
require('./core/engine.js');

var M = globalThis.MUF;
var fails = [];
function bad(m) { fails.push(m); }

function unit(g, p, id, atk, hp, lane) {
  var c = M.makeCard(id, p.idx, 'regular');
  p.hand.push(c);
  g.phase = 'action'; g.pending = { type: 'action' }; g.active = p.idx; p.energy = 99;
  var ok = M.humanPlayAI(g, p, c, []);
  var u = p.bench.filter(Boolean).pop();
  if (!ok || !u) throw new Error('put failed ' + id);
  u.atk = atk; u.baseAtk = atk; u.hp = hp; u.maxHp = hp; u.baseMaxHp = hp;
  p.bench[p.bench.indexOf(u)] = null;
  p.field[lane] = u; u.zone = 'field'; u.slot = lane;
  return u;
}
function fresh(seed) {
  var g = M.newGame({ seed: seed, human: -1, p0: 'SD', p1: 'GD' });
  g.opening = null;
  var P = g.players[0], O = g.players[1];
  [P, O].forEach(function (p) {
    p.bench = [null, null, null, null, null, null, null];
    p.field = [null, null, null, null, null];
    p.hand = [];
  });
  return { g: g, P: P, O: O };
}
function combat(g, P, O, attackers, pairs) {
  g.phase = 'combat'; g.pending = null; g.stack = []; g.active = 0; g.token = 0;
  g.combat = { beat: 7, pass7: 2, att: P, def: O, challenges: [], attackers: attackers,
    pairs: pairs, afterStack: 5, defActed: true };
  M.run(g, null);
}

// A：第 1 轨未格挡 3 点，随后第 2 轨亡语杀它
(function () {
  var s = fresh(101), g = s.g, P = s.P, O = s.O;
  var A1 = unit(g, P, 'SD-10', 3, 2, 0);
  var A2 = unit(g, P, 'SD-10', 5, 5, 1);
  var B2 = unit(g, O, 'SD-15', 1, 1, 1);       // 亡语 3 伤，杀 A1
  var before = O.cityHp;
  combat(g, P, O, [A1, A2], [
    { attackerUid: A1.uid, blockerUid: null },
    { attackerUid: A2.uid, blockerUid: B2.uid }
  ]);
  var dmg = before - O.cityHp;
  if (dmg !== 3) bad('A 第1轨未格挡者被晚轨亡语杀，城伤应为 3，实际 ' + dmg);
  var log = g.log.join('\n');
  if (log.indexOf('第 1 轨（未格挡）') < 0) bad('A 缺第 1 轨城伤日志');
  if (log.indexOf('第 1 轨（未格挡）') > log.indexOf('第 2 轨')) bad('A 第 1 轨城伤排到了第 2 轨之后');
})();

// B：第 1 轨亡语杀第 2 轨格挡者，第 2 轨应未格挡冲城
(function () {
  var s = fresh(102), g = s.g, P = s.P, O = s.O;
  var A1 = unit(g, P, 'SD-15', 1, 1, 0);       // 亡语杀 B2
  var B1 = unit(g, O, 'SD-10', 1, 9, 0);
  var A2 = unit(g, P, 'SD-10', 6, 5, 1);
  var B2 = unit(g, O, 'SD-10', 1, 2, 1);
  var before = O.cityHp;
  combat(g, P, O, [A1, A2], [
    { attackerUid: A1.uid, blockerUid: B1.uid },
    { attackerUid: A2.uid, blockerUid: B2.uid }
  ]);
  var dmg = before - O.cityHp;
  if (dmg !== 6) bad('B 第2轨格挡者被早轨亡语杀，城伤应为 6，实际 ' + dmg);
  if (g.log.join('\n').indexOf('完美格挡') >= 0) bad('B 不应写完美格挡');
})();

// C：第 1 轨亡语给第 2 轨格挡者 +0/+2，6 攻打 7 血 → 无双溢出 0
(function () {
  var s = fresh(103), g = s.g, P = s.P, O = s.O;
  var A1 = unit(g, P, 'SD-10', 5, 5, 0);
  var B1 = unit(g, O, 'GD-10', 1, 1, 0);       // 亡语：攻≥5 的单位 +0/+2
  var A2 = unit(g, P, 'SD-10', 6, 10, 1);      // 活下来
  A2.keywords.add('无双');
  var B2 = unit(g, O, 'SD-10', 5, 5, 1);       // 被加到 7 血
  var before = O.cityHp;
  combat(g, P, O, [A1, A2], [
    { attackerUid: A1.uid, blockerUid: B1.uid },
    { attackerUid: A2.uid, blockerUid: B2.uid }
  ]);
  var dmg = before - O.cityHp;
  if (dmg !== 0) bad('C 无双溢出按新血量应为 0，实际 ' + dmg);
})();

// D：多轨城伤顺序 —— 第 1 轨城伤必须早于第 3 轨
(function () {
  var s = fresh(104), g = s.g, P = s.P, O = s.O;
  var A1 = unit(g, P, 'SD-10', 2, 5, 0);       // 未格挡
  var A2 = unit(g, P, 'SD-10', 3, 5, 1);
  var B2 = unit(g, O, 'SD-10', 1, 9, 1);
  var A3 = unit(g, P, 'SD-10', 4, 5, 2);
  var B3 = unit(g, O, 'SD-10', 1, 9, 2);
  combat(g, P, O, [A1, A2, A3], [
    { attackerUid: A1.uid, blockerUid: null },
    { attackerUid: A2.uid, blockerUid: B2.uid },
    { attackerUid: A3.uid, blockerUid: B3.uid }
  ]);
  var log = g.log.join('\n');
  var i1 = log.indexOf('第 1 轨（未格挡）');
  var i3 = log.indexOf('第 3 轨');
  if (i1 < 0 || i3 < 0 || i1 > i3) bad('D 第 1 轨城伤没有早于第 3 轨');
})();

// E：两城同回合破裂 → 先破者输
(function () {
  function race(order) {
    var s = fresh(105), g = s.g;
    g.phase = 'combat'; g.pending = null; g.stack = [];
    g.combat = { beat: 7, pass7: 2, att: g.players[0], def: g.players[1],
      challenges: [], attackers: [], pairs: [], afterStack: 5, defActed: true };
    order.forEach(function (i) { M.damageCity(g, g.players[i], 999, 'combat'); });
    M.run(g, null);
    return { first: g.cityBreakFirst, winner: g.winner };
  }
  var a = race([0, 1]);   // P1 城先破 → P2 胜
  if (a.first !== 0 || a.winner !== 1) bad('E P1 先破应 P2 胜，实际 first=' + a.first + ' winner=' + a.winner);
  var b = race([1, 0]);   // P2 城先破 → P1 胜
  if (b.first !== 1 || b.winner !== 0) bad('E P2 先破应 P1 胜，实际 first=' + b.first + ' winner=' + b.winner);
})();

console.log('=== C1 战斗结算按轨：5 组断言 ===');
if (fails.length) {
  fails.forEach(function (x) { console.log('  ✗ ' + x); });
  process.exit(1);
}
console.log('✅ 全部通过');
