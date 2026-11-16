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
require('./core/run.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY;
var N = parseInt(process.argv[2] || '2', 10);

var heroes = globalThis.MUF_JOURNEY_HEROES.map(function (h) { return h.id; });
var stat = { runs: 0, clear: 0, dead: 0, crash: 0, levels: 0, turns: 0 };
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
          if (kind === 'camp') {                     // 营地：回血 + 整备一张牌
            J.campHeal(run);
            if (run.deck.length) J.campUpgrade(run, run.deck[guard % run.deck.length]);
            J.advanceNode(run);
            continue;
          }
          var g = J.startLevel(run);
          g.human = -1;                              // 双方都交给 AI
          var steps = 0;
          while (g.winner === null && steps++ < 1200) M.step(g, AI);
          if (g.winner === null) { fails.push(hid + ' R' + rank + ' 第' + run.level + '关未分胜负'); break; }
          stat.turns += g.turn;
          J.finishLevel(run, g);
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

console.log('=== run 层测试：' + stat.runs + ' 次完整 run（4 统帅 × RANK 0–7）===');
console.log('通关 ' + stat.clear + ' ｜ 阵亡 ' + stat.dead + ' ｜ 崩溃 ' + stat.crash);
console.log('平均打到第 ' + (stat.levels / stat.runs).toFixed(1) + ' 关；平均每关 ' + (stat.turns / stat.levels).toFixed(1) + ' 回合');
if (fails.length) {
  console.log('\n--- 失败 ' + fails.length + ' 条 ---');
  fails.slice(0, 10).forEach(function (x) { console.log('  ✗ ' + x); });
} else console.log('✅ 无异常');
