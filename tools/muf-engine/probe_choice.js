/* 二选一（pendingChoice）UI 回归探针 —— 修复「卡死」
 * 判据：
 *   ① MZ-14 一重映：打出 → 弹窗出现（2 个选项）→ 点「+2/+0」→ 生效且弹窗关闭（不再卡死）
 *   ② CC-03 Lv1 诸葛亮：打出 → 弹窗 → 点「天降陨星」→ 手牌多 1 张 CB-27
 *   ③ 全程 0 页面错误
 * 用法：node probe_choice.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(800);
  const M = w.MUF;
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };
  // ⚠️ 必须派发**真实 click 事件**（冒泡到 document 的捕获监听器）——
  //    手工调 el.onclick 会绕过「选目标确认」的 document 捕获监听（反例：probe_choice 早期版本假失败）
  const click = el => { if (!el) return; el.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true })); };

  w.startMatch(true);
  const g = w.G; g.opening = null;
  g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.attacksLeft = 1;
  const P = g.players[0];
  P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
  w.render();

  // ① MZ-14
  const ally = { uid: 8001, def: M.CARD['SD-15'], cardId: 'SD-15', owner: 0, kind: 'unit' };
  P.hand.push(ally); M.humanPlayAI(g, P, ally, []);
  const bu = M.benchUnits(P)[0];                      // ⭐ 场上单位才有 uid/atk（手牌实例没有）
  g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.attacksLeft = 1;   // ⭐ 抢回行动环节
  const mz = { uid: 8002, def: M.CARD['MZ-14'], cardId: 'MZ-14', owner: 0, kind: 'regular' };
  P.hand.push(mz); w.render();
  w.onHandClick(mz);
  await wait(400);
  click(d.querySelector('#myBench .cc[data-uid="' + bu.uid + '"]'));
  await wait(400);
  // ⭐ 2026-10-28：法术入栈后要双方各过一次牌才结算 → 二选一弹窗在结算时出现
  for (let i = 0; i < 4 && M.liveStack(g); i++) { M.pass(g, g.players[g.active]); M.step(g, null); }
  w.render();
  const box = d.getElementById('choiceBox');
  chk(!!box && box.classList.contains('open'), '一重映打出后弹窗出现（修复前：无弹窗 = 卡死）');
  const opts = [...d.querySelectorAll('#cpOpts button')];
  chk(opts.length === 2, '两个选项（' + opts.map(o => o.textContent).join(' / ') + '）');
  const a0 = bu.atk;
  click(opts.find(o => o.textContent.indexOf('+2/+0') >= 0));
  await wait(400);
  chk(bu.atk === a0 + 2, '选「+2/+0」已生效（' + a0 + '→' + bu.atk + '）');
  chk(!box.classList.contains('open'), '弹窗已关闭（不卡死）');
  chk(!g.pendingChoice, 'pendingChoice 已清空');

  // ② CC-03 Lv1（csPick）
  g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.attacksLeft = 1; P.energy = 99;   // ⭐ 抢回行动环节
  const cm = { uid: 8003, def: M.CMDR['CC-03'], cardId: 'CC-03', owner: 0, kind: 'commander' };
  P.hand.push(cm); w.render();
  w.onHandClick(cm);
  await wait(400);
  w.placeUnitAt(2);                                   // 统帅走「选格位」→ 上场后才触发二选一
  await wait(400);
  const box2 = d.getElementById('choiceBox');
  chk(!!box2 && box2.classList.contains('open'), '诸葛亮 Lv1 弹窗出现');
  const h0 = P.hand.length;
  const opt2 = [...d.querySelectorAll('#cpOpts button')].find(o => o.textContent.indexOf('天降陨星') >= 0);
  click(opt2);
  await wait(400);
  chk(P.hand.some(c => c.cardId === 'CB-27'), '手牌加入「天降陨星」（CB-27）');
  chk(P.hand.length === h0 + 1, '手牌 ' + h0 + '→' + P.hand.length);
  chk(!box2.classList.contains('open'), '弹窗已关闭');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
