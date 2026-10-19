/* 无头冒烟测试：AI vs AI 跑 N 局，检查不崩、能分出胜负
 * 用法（在 tools/muf-engine 目录下）：
 *   node headless_test.js
 */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');
var M = globalThis.MUF, AI = globalThis.MUF_AI;

var N = parseInt(process.argv[2] || '300', 10);
var res = { p0: 0, p1: 0, draw: 0, crash: 0 };
var errs = [];
var turns = [];
var sampleLog = null;

for (var i = 0; i < N; i++) {
  try {
    var g = M.newGame({ seed: i + 1, human: -1, p0: 'SD', p1: 'GD' });
    M.run(g, AI);
    if (g.winner === 0) res.p0++;
    else if (g.winner === 1) res.p1++;
    else if (g.winner === -1) res.draw++;
    else res.crash++;
    turns.push(g.turn);
    if (i === 0) sampleLog = g.log.slice();
  } catch (e) {
    res.crash++;
    errs.push('局 ' + (i + 1) + ': ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]);
    if (errs.length >= 5) break;
  }
}

turns.sort(function (a, b) { return a - b; });
var mid = turns[Math.floor(turns.length / 2)];

console.log('=== 无头冒烟测试：' + N + ' 局（沙河 P0 vs 苍穹 P1，两侧均为 AI）===');
console.log('沙河胜 ' + res.p0 + ' ｜ 苍穹胜 ' + res.p1 + ' ｜ 平局 ' + res.draw + ' ｜ 崩溃 ' + res.crash);
console.log('对局回合数：中位 ' + mid + '，最小 ' + turns[0] + '，最大 ' + turns[turns.length - 1]);
if (errs.length) { console.log('\n--- 报错 ---'); errs.forEach(function (e) { console.log(e); }); }
else console.log('✅ 0 崩溃');

if (sampleLog) {
  console.log('\n=== 第 1 局日志（前 40 行）===');
  sampleLog.slice(0, 40).forEach(function (l) { console.log(l); });
}

process.exit(res.crash ? 1 : 0);
