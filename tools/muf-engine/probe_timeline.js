/* 2026-10-28 规则改版 · 回合时序全量验证 · probe_timeline.js
 * 方法：AI vs AI 完整对局 → 从战报提取时序标记 → 逐回合校验顺序：
 *   B1→B2→B3 →（行动环节：可含 拍1→拍3→(拍4)→拍5→拍6→(拍7) 的进攻链）→ E1→E2/E3→E5 → 下一回合 B1
 * 另查：旧口径「一次过牌即结算」字样不得再出现。
 */
const R = 'E:/Desktop/M-UNIVERSE\'S FIGHT/tools/muf-engine/';
require(R + 'data/slice_v1.js'); require(R + 'core/engine.js'); require(R + 'core/ai.js');
const M = globalThis.MUF, AI = globalThis.MUF_AI;
const fails = []; const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };

const MARKS = [
  ['【B1】', 10], ['【B2】', 11], ['【B3】', 12],
  ['宣布进攻」（拍 1）', 20], ['摆人上战场（拍 3）', 21], ['确认出击（拍 4）', 22],
  ['【拍 5】', 23], ['确认防守（拍 6）', 24], ['【拍 7】', 25],
  ['【E1】', 30], ['【E2/E3】', 31], ['【E5】', 32],
];
function rank(line) {
  for (const [txt, r] of MARKS) if (line.indexOf(txt) >= 0) return r;
  return 0;
}
function tags(line) { return MARKS.filter(([t]) => line.indexOf(t) >= 0).map(([, r]) => r); }

const GAMES = 3;
let checked = 0;
for (let gi = 1; gi <= GAMES; gi++) {
  const g = M.newGame({ p0: ['SD', 'CB', 'GD'][gi - 1], p1: ['CB', 'GD', 'MZ'][gi - 1], human: -1, ai1: 'random', build: 'precon', seed: 100 + gi });
  let guard = 0;
  while (g.winner === null && guard++ < 20000) M.run(g, AI);
  chk(g.winner !== null, '对局 ' + gi + ' 正常分出胜负（回合 ' + g.turn + '）');
  // 时序标记序列校验
  let last = 0, bad = null;
  const seen = [];
  (g.log || []).forEach((ln, idx) => {
    const line = String(ln);
    if (line.indexOf('一次过牌即结算') >= 0 && !bad) bad = '旧口径文案残留 @log#' + idx + '：' + line.slice(0, 60);
    const ts = tags(line);
    if (!ts.length) return;
    if (line.indexOf('【B1】') >= 0) last = 0;          // 新回合：基线归零（允许循环回到 B1）
    ts.forEach(r => { if (r < last && !bad) bad = '时序倒挂 @log#' + idx + '：' + line.slice(0, 60); last = Math.max(last, r); });
    seen.push(line.slice(0, 52));
  });
  chk(!bad, '对局 ' + gi + ' 时序校验' + (bad ? '：' + bad : '（B/E 全序 + 七拍全序 + 无旧口径文案）'));
  if (gi === 1) {
    console.log('  —— 第 1、2 回合的实际时序样本 ——');
    seen.slice(0, 16).forEach(l => console.log('  · ' + l));
  }
  checked++;
}
chk(checked === GAMES, '共验证 ' + checked + ' 局');
console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
process.exit(fails.length ? 1 : 0);
