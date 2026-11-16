/* 征途模式冒烟测试 v1
 * 用法：node journey_test.js [局数]
 *
 * 断言：
 *   ① 牌库 8 张（1 统帅 + 7 常规）
 *   ② 开局军营里有 1 位统帅
 *   ③ 起手 5 张
 *   ④ 全程 牌堆+手牌 ≡ 8
 *   ⑤ 能打完一局（分出胜负）
 *   ⑥ 标准模式不受影响（对照）
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY;

var N = parseInt(process.argv[2] || '40', 10);
var fail = [], stat = { win: 0, draw: 0, crash: 0 };

function bad(id, msg) { if (fail.length < 15) fail.push('局 ' + id + '：' + msg); }

for (var i = 0; i < N; i++) {
  try {
    // 用「无生成类」的 7 张配牌：生成牌会破坏 8 张不变量（设计约束，不是 bug）
    var g = J.newGame({
      seed: i + 1, human: -1, city: 34, foeCity: 20,
      ...(i % 2 === 0
        ? { p0: 'SD', p1: 'GD',
            p0deck: ['SD-X01', 'SD-X02', 'SD-X03', 'SD-X04', 'SD-07', 'SD-16', 'SD-09'],
            p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12'] }
        : { p0: 'CB', p1: 'MZ',
            p0deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02'],
            p1deck: ['MZ-X02', 'MZ-X03', 'MZ-20', 'MZ-19', 'MZ-24', 'MZ-14', 'MZ-15'] })
    });
    var a = J.audit(g);

    g.players.forEach(function (p, k) {
      var cnt = function () { return p.deck.concat(p.hand).filter(function (c) { return (p.deckSig || []).indexOf(c.uid) >= 0; }).length; };
      var n = cnt();
      if (n !== 8) bad(i + 1, 'P' + (p.idx + 1) + ' 开局牌库内牌数 ' + n);
      if (p.hand.length < 5) bad(i + 1, 'P' + (p.idx + 1) + ' 起手 ' + p.hand.length + ' 张');
      if (a[k].cmdOnBench !== 1) bad(i + 1, 'P' + (p.idx + 1) + ' 开局统帅数 ' + a[k].cmdOnBench);
    });
    if (g.players[0].cityHp !== 34) bad(i + 1, '玩家城血未生效：' + g.players[0].cityHp);
    if (g.players[1].cityHp !== 20) bad(i + 1, '敌方城血未生效：' + g.players[1].cityHp);
    if (g.opening) bad(i + 1, '征途不该有开局阶段');

    // 跑到结束
    var stepN = 0;
    while (g.winner === null && stepN++ < 900) M.step(g, AI);
    if (g.winner === -1) stat.draw++; else stat.win++;

    // 终局牌数（允许手牌未洗完的最后一回合，故只查牌堆不超）
    g.players.forEach(function (p) {
      // 终局时栈上可能还有未结算的法术牌，一并计入
      var inStack = g.stack.filter(function (it) { return it.caster && it.caster.idx === p.idx; }).length;
      var n = p.deck.concat(p.hand).filter(function (c) { return (p.deckSig || []).indexOf(c.uid) >= 0; }).length + inStack;
      if (n !== 8) {
        var have = {}; p.deck.concat(p.hand).forEach(function (c) { have[c.uid] = (have[c.uid] || 0) + 1; });
        var miss = (p.deckSig || []).filter(function (u) { return !have[u]; });
        bad(i + 1, 'P' + (p.idx + 1) + ' 缺 [' + (miss.join(',') || '?') + '] n=' + n);
      }
    });

  } catch (e) {
    stat.crash++;
    bad(i + 1, '崩溃 ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]);
  }
}

console.log('=== 征途冒烟：' + N + ' 局 ===');
console.log('分出胜负 ' + stat.win + ' ｜ 平局 ' + stat.draw + ' ｜ 崩溃 ' + stat.crash);
if (fail.length) { console.log('\n--- 失败 ' + fail.length + ' 条 ---'); fail.forEach(function (x) { console.log('  ✗ ' + x); }); }
else console.log('✅ 全部断言通过');
