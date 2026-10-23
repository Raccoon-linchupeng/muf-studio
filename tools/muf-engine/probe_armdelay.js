/* 军备→人机思考延迟 · 回归探针（2026-10-21 第二版）
 * 用户报：「我打出军备，是人机先思考，然后我的军备才打出来」。
 * 正确顺序必须是：玩家动作先上屏（0 延迟）→ 思考气泡 → 延时后 AI 才行动。
 * 判据：
 *   ① 交权型动作 + aiDelayMs：render() 立即发生（玩家动作上屏），且此时 M.run(AI) 还没被调用
 *   ② 延迟到点后 M.run(AI) 确实发生
 *   ③ 顺序正确：render 时间 < 首次 M.run 时间
 *   ④ 不交权（active 仍是玩家）→ 同步走完，不进延迟分支
 * 用法：node probe_armdelay.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  // ⚠️ userAgent 不能带 jsdom，否则宿主会把动画/延迟当测试模式处理
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
  const w = dom.window;
  Object.defineProperty(w.navigator, 'userAgent', {
    configurable: true,
    get: () => 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) MUFProbe/2.0'
  });
  await wait(800);

  const fails = [];
  const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };

  w.startMatch(true);
  await wait(120);
  const G = w.G;
  chk(!!G, '开局成功');
  if (!G) process.exit(1);

  let t0 = Date.now(), renderAt = -1, runAt = -1, runCalls = 0;
  const origRender = w.render, origRun = w.M.run;
  w.render = function () { if (renderAt < 0) renderAt = Date.now() - t0; return origRender.apply(w, arguments); };
  w.M.run = function () { runCalls++; if (runAt < 0) runAt = Date.now() - t0; return origRun.apply(w.M, arguments); };

  /* ①–③ 交权型 */
  w.ui.busy = false; w.ui.think = false;
  w.human(function () { G.active = 1 - G.human; return true; }, 900);
  await wait(160);
  chk(renderAt >= 0 && renderAt < 160, '① 玩家动作立即上屏（render @ ' + renderAt + 'ms）');
  chk(runCalls === 0, '② 此时 AI 还没动（M.run 调用 ' + runCalls + ' 次）');
  await wait(1700);
  chk(runCalls >= 1, '③ 延迟后 AI 行动（M.run 调用 ' + runCalls + ' 次，首次 @ ' + runAt + 'ms）');
  chk(renderAt >= 0 && runAt > renderAt, '④ 顺序正确：render(' + renderAt + 'ms) 早于 M.run(' + runAt + 'ms)');

  /* ⑤ 不交权：同步走完 */
  runCalls = 0; runAt = -1; renderAt = -1; t0 = Date.now();
  G.active = G.human;
  w.ui.busy = false; w.ui.think = false;
  w.human(function () { return true; }, 900);
  await wait(80);
  chk(runCalls >= 1, '⑤ 不交权时同步跑完 AI（M.run ' + runCalls + ' 次，' + (runAt >= 0 ? runAt + 'ms' : '未发生') + '）');

  console.log(fails.length ? `\n❌ ${fails.length} 项未通过` : '\n✅ 全部通过');
  process.exit(fails.length ? 1 : 0);
})();
