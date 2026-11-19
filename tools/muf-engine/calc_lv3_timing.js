/* 测：四位统帅的等级达成回合数
 * 用法：node calc_lv3_timing.js [局数]
 *
 * 统计三件事（都取中位数）：
 *   ① 升级条件"达成"的回合（牌在场上、条件满足那一刻）
 *   ② 实际升到 Lv2 / Lv3 的回合（还要算上"抽到统帅牌 + 够费用"的等待）
 *   ③ Lv3 之后，再抽到那张牌（= 专属牌第一次能拍的回合）
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./data/journey_commanders.js');
require('./data/journey_heroes.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey.js');
require('./core/journey_mods.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY, H = globalThis.MUF_JOURNEY_HEROES;
var N = parseInt(process.argv[2] || '20', 10);

function med(a) { if (!a.length) return null; a.sort(function (x, y) { return x - y; }); return a[Math.floor(a.length / 2)]; }

/* 合理的 10 选 7 构筑：3 单位 + 4 法术（与规格书配比一致），且包含关键牌 */
var BUILD = {
  'GC-01': ['GD-X01','GD-11','GD-19','GD-04','GD-09','GD-12','GD-X02'],
  'CC-02': ['CB-17','CB-X01','CB-23','CB-21','CB-11','CB-15','CB-02'],
  'MC-03': ['MZ-01','MZ-10','MZ-14','MZ-15','MZ-19','MZ-21','MZ-24'],
  'CH-01': ['SD-07','SD-18','SD-X01','SD-X02','SD-X03','SD-16','SD-09']   // 含两张加血
};

var RES = {};

H.forEach(function (hero) {
  var t2 = [], t3 = [], after3 = [];
  for (var s = 1; s <= N; s++) {
    var g = J.newGame({
      seed: s * 31, human: -1, p0: hero.fac, p1: 'MZ',
      p0cmd: hero.id, p1cmd: 'DM-C3', p0deck: BUILD[hero.id] || hero.deck.slice(0, 7),
      p1deck: ['DM-01', 'DM-02', 'DM-03', 'MZ-19', 'MZ-20', 'DM-04', 'DM-05'],
      city: 999, foeCity: 999          // 不让城池先归零，专心看升级
    });
    var p0 = g.players[0];
    var got2 = null, got3 = null, firstAfter3 = null;
    var n = 0;
    while (g.winner === null && n++ < 3000 && g.turn <= 20) {
      M.step(g, AI);
      var c = M.cmdUnits(p0)[0];
      if (c) {
        var lv = c.level || 1;
        if (lv >= 2 && !got2) got2 = g.turn;
        if (lv >= 3 && !got3) got3 = g.turn;
        // Lv3 之后，第一次"手牌里出现统帅牌"（= 专属牌可拍）
        if (lv >= 3 && !firstAfter3) {
          if (p0.hand.some(function (x) { return x.cardId === hero.id; })) firstAfter3 = g.turn;
        }
      }
    }
    if (got2) t2.push(got2);
    if (got3) t3.push(got3);
    if (firstAfter3) after3.push(firstAfter3);
  }
  RES[hero.name] = {
    cost: (globalThis.MUF_DATA.commanders.filter(function (c) { return c.id === hero.id; })[0] || {}).cost,
    lv2: med(t2), lv3: med(t3), special: med(after3),
    reached3: t3.length, total: N
  };
});

console.log('=== 等级达成回合（中位数，' + N + ' 局，城血 999 不干扰）===');
console.log('统帅'.padEnd(12) + '费  到Lv2  到Lv3  专属牌首拍  出Lv3率');
Object.keys(RES).forEach(function (k) {
  var r = RES[k];
  console.log(
    k.padEnd(12) +
    String(r.cost || '-').padEnd(4) +
    String(r.lv2 || '未达成').padEnd(7) +
    String(r.lv3 || '未达成').padEnd(7) +
    String(r.special || '—').padEnd(11) +
    r.reached3 + '/' + r.total
  );
});
