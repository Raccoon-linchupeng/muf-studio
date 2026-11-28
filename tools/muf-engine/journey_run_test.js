/* run 层测试：完整 run 流程（多关 + 城血继承 + 补给 + RANK）
 * 用法：node journey_run_test.js [每个组合的局数]
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./data/journey_heroes.js');
require('./data/journey_commanders.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey.js');
require('./core/journey_mods.js');
require('./core/run.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY, MODS = globalThis.MUF_MODS;
var N = parseInt(process.argv[2] || '2', 10);

var heroes = globalThis.MUF_JOURNEY_HEROES.map(function (h) { return h.id; });
var stat = { runs: 0, clear: 0, dead: 0, crash: 0, levels: 0, turns: 0, supplies: 0 };
var fails = [];

heroes.forEach(function (hid) {
  for (var rank = 0; rank <= 7; rank++) {
    for (var k = 0; k < N; k++) {
      try {
        var run = J.newRun({ hero: hid, rank: rank, seed: 1000 + rank * 37 + k * 7 });
        stat.runs++;
        var guard = 0;
        while (!run.done && !run.dead && guard++ < 40) {
          var kind = J.nodeKind(run);
          // ⭐ 2026-11-22：营地节点已于 11-20 废弃，原 camp 分支永远不执行 ⇒ 该闸门对现行补给零覆盖。
          //   改成每关胜利后走真实的 beginSupply → resolveSupply（抽5选2 + 敌方拿）。
          if (kind && kind !== 'battle' && kind !== 'boss') {
            fails.push(hid + ' R' + rank + ' 出现废弃节点 ' + kind);
            break;
          }
          var g = J.startLevel(run);
          g.human = -1;                              // 双方都交给 AI
          var steps = 0;
          while (g.winner === null && steps++ < 1200) M.step(g, AI);
          if (g.winner === null) { fails.push(hid + ' R' + rank + ' 第' + run.level + '关未分胜负'); break; }
          stat.turns += g.turn;
          var res0 = J.finishLevel(run, g);
          if (res0.win && !run.done) {
            var sp = J.beginSupply(run);
            if (!sp || sp.drawn.length !== 5) fails.push(hid + ' R' + rank + ' 补给没抽到 5 件');
            else {
              var a = null, b = null;
              sp.drawn.forEach(function (id) {
                if (!a && MODS.byId[id].pool === 'A') a = id;
                else if (!b && MODS.byId[id].pool === 'B') b = id;
              });
              J.resolveSupply(run, { kind: 'mods', picks: [
                { modId: a || sp.drawn[0], cardId: run.deck[0] || run.hero.id },
                { modId: b || sp.drawn[1], cardId: run.deck[1] || run.hero.id }
              ] });
              stat.supplies++;
            }
          }
          if (!run.done) J.advanceNode(run);
        }
        if (run.done) stat.clear++;
        else if (run.dead) stat.dead++;
        stat.levels += run.history.length;

        // 断言：城血不超上限、关卡不越界
        if (run.city > run.maxCity) fails.push(hid + ' R' + rank + ' 城血超上限 ' + run.city + '/' + run.maxCity);
        if (run.history.length > run.totalLevels) fails.push(hid + ' R' + rank + ' 关卡数越界');

      } catch (e) {
        stat.crash++;
        fails.push(hid + ' R' + rank + ' 崩溃：' + e.message + ' @ ' + (e.stack || '').split('\n')[1]);
      }
    }
  }
});

/* ⭐ 2026-11-29 用户裁决：**统帅等级不跨关继承**。
 *   旧断言测的是「Lv3 阵亡过关后清零」——那条规则现在已经变成「恒为 1」，
 *   真正要钉住的是：上一关打到 Lv3 并活到底，**下一关开局仍是 Lv1、牌库无专属牌**。 */
(function () {
  var r = J.newRun({ hero: 'CH-01', rank: 0, seed: 991 });
  var g = J.startLevel(r);
  var u = M.allUnits(g.players[0]).filter(function (x) { return x.isCommander; })[0];
  if (!u) { fails.push('等级复核：开局没有统帅'); return; }
  u.level = 3;                                    // 本测试只验跨关行为，直接置 Lv3（不走过场）
  g.winner = 0;
  J.finishLevel(r, g);
  if (r.cmdLevel !== 1) fails.push('等级跨关继承未清除：过关后 cmdLevel 应为 1，实际 ' + r.cmdLevel);
  var g2 = J.startLevel(r);
  var p2 = g2.players[0];
  var u2 = M.allUnits(p2).filter(function (x) { return x.isCommander; })[0];
  if (!u2) fails.push('下一关开局没有召唤统帅');
  else if ((u2.level || 1) !== 1) fails.push('下一关开局统帅应为 Lv1，实际 ' + u2.level);
  var ids = p2.deck.concat(p2.hand).map(function (c) { return c.cardId; });
  if (ids.indexOf('CH-S1') >= 0) fails.push('下一关牌库仍出现专属牌 CH-S1（等级不应跨关）');
  if (ids.indexOf('CH-01') < 0) fails.push('下一关牌库应有 Lv1 统帅牌 CH-01');
})();

console.log('=== run 层测试：' + stat.runs + ' 次完整 run（4 统帅 × RANK 0–7）===');
console.log('通关 ' + stat.clear + ' ｜ 阵亡 ' + stat.dead + ' ｜ 崩溃 ' + stat.crash);
console.log('平均打到第 ' + (stat.levels / stat.runs).toFixed(1) + ' 关；平均每关 ' + (stat.turns / stat.levels).toFixed(1) + ' 回合');
console.log('补给流程执行 ' + stat.supplies + ' 次');
if (!stat.supplies) fails.push('补给分支从未执行（闸门零覆盖）');
if (fails.length) {
  console.log('\n--- 失败 ' + fails.length + ' 条 ---');
  fails.slice(0, 10).forEach(function (x) { console.log('  ✗ ' + x); });
} else console.log('✅ 无异常');
if (fails.length) process.exit(1);
