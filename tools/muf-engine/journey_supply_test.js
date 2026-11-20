/* 补给流程测试：抽5 → 选2 → 敌方拿1~3 → 强化跨关生效
 * 用法：node journey_supply_test.js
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
require('./core/run.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY, MODS = globalThis.MUF_MODS;
var fails = [];

function bad(m) { if (fails.length < 10) fails.push(m); }

/* ---- 1) 补给抽牌 ---- */
var run = J.newRun({ hero: 'CC-02', rank: 2, seed: 42 });
var sup = J.beginSupply(run);
console.log('抽到 5 件:', sup.drawn.map(function (id) { return MODS.byId[id].name; }).join('、'));
console.log('玩家可取', sup.take, '｜敌方取', sup.foeTake, '（RANK', run.rank, '）');
if (sup.drawn.length !== 5) bad('抽牌数不是 5');
if (sup.foeTake !== 1) bad('RANK2 应让敌方拿 1 个，实际 ' + sup.foeTake);

/* ---- 2) 玩家选 2 件，装到第 1、3 张常规牌 ---- */
// 按池配对：池 A → 单位牌；池 B → 法术牌（否则 equip 会正确拒绝）
function firstOf(pool, exclude) {
  for (var i = 0; i < sup.drawn.length; i++) {
    var id = sup.drawn[i];
    if (MODS.byId[id].pool === pool && exclude.indexOf(id) < 0) return id;
  }
  return null;
}
var pickA = firstOf('A', []) || sup.drawn[0];
var pickB = firstOf('B', [pickA]) || sup.drawn[1];
var picks = [
  { modId: pickA, cardId: 'CB-X01' },   // 单位
  { modId: pickB, cardId: 'CB-21' }     // 法术
];
var res = J.resolveSupply(run, { kind: 'mods', picks: picks });
console.log('敌方拿走:', res.foeTook.map(function (id) { return MODS.byId[id].name; }).join('、'));
console.log('敌方撒点:', JSON.stringify(run.foePoolMods));
if (res.foeTook.length !== 1) bad('敌方拿走数不对：' + res.foeTook.length);
if (Object.keys(run.mods).length !== 2) bad('玩家强化记录数不对');

/* ---- 3) 开第 2 关，检查强化是否装上 ---- */
run.level = 2;
var g = J.startLevel(run);
g.human = -1;
var p0 = g.players[0];
var all0 = p0.deck.concat(p0.hand);
var c1 = all0.filter(function(c){ return c.cardId==='CB-X01'; })[0];
var c3 = all0.filter(function(c){ return c.cardId==='CB-21'; })[0];
console.log('第 2 关 乌林纵火者 道具:', c1 && c1.mods);
console.log('第 2 关 同时发火 道具:', c3 && c3.mods);
if (!c1 || !c1.mods || !c1.mods.length) bad('乌林纵火者的强化没装上');
if (!c3 || !c3.mods || !c3.mods.length) bad('同时发火的强化没装上');

/* ---- 4) 敌方强化是否跟随 cardId 出现 ---- */
var p1 = g.players[1];
var foeModded = p1.deck.filter(function (c) { return c.mods && c.mods.length; });
console.log('第 2 关敌方带强化的牌:', foeModded.map(function (c) { return c.def.name + '(' + c.mods.length + ')'; }).join('、') || '（本关没抽到）');

/* ---- 5) 跑完整局，确认不崩 ---- */
var n = 0;
while (g.winner === null && n++ < 1200) M.step(g, AI);
console.log('对局结束 winner=' + g.winner + ' turn=' + g.turn);

/* ---- 6) 全套 run：每关补给一次，跑到底 ---- */
var run2 = J.newRun({ hero: 'GC-01', rank: 5, seed: 7 });
var guard = 0;
while (!run2.done && !run2.dead && guard++ < 14) {
  var gg = J.startLevel(run2);
  gg.human = -1;
  var k = 0;
  while (gg.winner === null && k++ < 1200) M.step(gg, AI);
  var r = J.finishLevel(run2, gg);
  if (r.win && !run2.done) {
    var sp = J.beginSupply(run2);
    if (sp) {
      var a = null, b = null;
      sp.drawn.forEach(function (id) {
        if (!a && MODS.byId[id].pool === 'A') a = id;
        else if (!b && MODS.byId[id].pool === 'B') b = id;
      });
      J.resolveSupply(run2, { kind: 'mods', picks: [
        { modId: a || sp.drawn[0], cardId: 'GD-X01' },
        { modId: b || sp.drawn[1], cardId: 'GD-11' }
      ] });
    }
  }
}
console.log('完整 run:', JSON.stringify(J.runSummary(run2)));
console.log('玩家强化累计:', Object.keys(run2.mods).length, '张牌被装');
console.log('敌方强化累计:', Object.keys(run2.foePoolMods).length, '张池子牌被装');

console.log('\n' + (fails.length ? '✗ ' + fails.join('\n✗ ') : '✅ 全部断言通过'));
