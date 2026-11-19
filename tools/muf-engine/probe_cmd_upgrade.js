/* 统帅升级机制审计探针（2026-10-27）
 * 判据（规则层 + 卡面层各一条）：
 *   ① 首次上场 = Lv1，占 1 格，牌**不进**弃牌堆（2026-11-03 裁决：牌跟单位留场，阵亡才入堆）
 *   ② 条件未满足时，同名牌不可打出（whyNot = 'upgrade'）
 *   ③ 满足条件 → 升 Lv2：**不新增格位**、攻血 +5/+5、牌**不进**弃牌堆（升级消耗的牌没变成单位，没有「阵亡」这一步）
 *   ④ 再满足 → Lv3；满级后第 4 张 whyNot = 'cmdmax'
 *   ⑤ 异名统帅 = 新单位（格位 +1）
 *   ⑥ 卡面：升级后该单位的立绘键必须换成 lv2/lv3（cmdArt 不等于 lv1）
 * 用法：node probe_cmd_upgrade.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL, virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(700);
  const M = w.MUF;
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };

  const G = M.newGame({ seed: 41, human: 0, p0: 'SD', p1: 'GD', p0cmds: ['CH-01', 'CH-02'] });
  G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0; G.attacksLeft = 1;
  const P = G.players[0];
  P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
  w.G = G;
  let n = 900;
  const mk = id => ({ uid: n++, def: M.CMDR[id], cardId: id, owner: 0, kind: 'commander' });
  /* ⭐ 2026-11-19 修：2026-10-21 起 afterPlay() 会交权、2026-10-29 又限「只有行动方能打牌」
   *   ⇒ 连续打第二张统帅牌时 canPlay 直接返回 'turn'，本闸门 11 条红里有一半是这么来的（量具坏，不是规则坏）。 */
  const asP = fn => { const a0 = G.active, t0 = G.token; G.active = 0; G.token = 0; try { return fn(); } finally { G.active = a0; G.token = t0; } };

  // ① 首次上场
  const c1 = mk('CH-01'); P.hand.push(c1);
  asP(() => M.humanPlayAI(G, P, c1, []));
  const cmd = M.cmdUnit(P, 'CH-01');
  chk(!!cmd && cmd.level === 1, '① 首次上场 = Lv1（' + (cmd ? cmd.atk + '/' + cmd.hp + ' Lv' + cmd.level : '无') + '）');
  chk(M.benchCount(P) === 1, '① 占 1 格（bench=' + M.benchCount(P) + '）');
  chk(!P.discard.some(c => c.cardId === 'CH-01'), '① 打出的统帅牌**不进**弃牌堆（牌跟着单位留场）');

  // ② 条件未满足 → 不可打出
  const c2 = mk('CH-01'); P.hand.push(c2);
  chk(M.whyNot(G, P, c2) === 'upgrade', '② 条件未满足时 whyNot = upgrade（实际 ' + M.whyNot(G, P, c2) + '）');

  // ③ 满足条件 → Lv2（不新增格位）
  M.buff(G, cmd, 0, 5, 'perm');   // 用正规增益把上限与当前血一起抬到 10（直接赋 hp 会超上限，升级时被夹住）
  const before = { atk: cmd.atk, hp: cmd.hp, bench: M.benchCount(P) };
  asP(() => M.humanPlayAI(G, P, c2, []));
  chk(cmd.level === 2, '③ 升到 Lv2');
  chk(M.benchCount(P) === before.bench, '③ 升级不新增格位（bench ' + before.bench + ' → ' + M.benchCount(P) + '）');
  chk(cmd.atk === before.atk + 5 && cmd.hp === before.hp + 5, '③ 攻血 +5/+5（' + before.atk + '/' + before.hp + ' → ' + cmd.atk + '/' + cmd.hp + '）');
  chk(P.discard.filter(c => c.cardId === 'CH-01').length === 0, '③ 升级消耗的同名牌也**不进**弃牌堆');

  // ⑥ 卡面：升级后立绘键换级
  const artLv1 = w.cmdArt('CH-01', 1), artLv2 = w.cmdArt('CH-01', 2), artLv3 = w.cmdArt('CH-01', 3);
  chk(!!artLv1 && !!artLv2 && !!artLv3, '⑥ 三级立绘都存在于 ART 表');
  chk(artLv1 !== artLv2 && artLv2 !== artLv3, '⑥ 三级立绘不是同一张（Lv2/Lv3 有独立图）');
  w.render(); await wait(80);
  const el = d.querySelector('.cc[data-uid="' + cmd.uid + '"]');
  const img = el && el.querySelector('.ca img');
  chk(!!el && !!img, '⑥ 升级后场上卡仍在 DOM 且有图');
  chk(!!img && img.getAttribute('src') === artLv2, '⑥ 升到 Lv2 后卡面用的是 Lv2 立绘');

  // ④ 再满足 → Lv3；第 4 张 → cmdmax
  const c3 = mk('CH-01'); P.hand.push(c3);
  M.buff(G, cmd, 0, 10, 'perm');  // 抬到 20/20 满足 Lv3 条件
  asP(() => M.humanPlayAI(G, P, c3, []));
  chk(cmd.level === 3, '④ 升到 Lv3');
  w.render(); await wait(80);
  const img3 = d.querySelector('.cc[data-uid="' + cmd.uid + '"] .ca img');
  chk(!!img3 && img3.getAttribute('src') === artLv3, '⑥ 升到 Lv3 后卡面用的是 Lv3 立绘');
  const c4 = mk('CH-01'); P.hand.push(c4);
  chk(M.whyNot(G, P, c4) === 'cmdmax', '④ 满级后第 4 张 whyNot = cmdmax（实际 ' + M.whyNot(G, P, c4) + '）');

  // ⑤ 异名 = 新单位
  const b2 = mk('CH-02'); P.hand.push(b2);
  const b0 = M.benchCount(P);
  asP(() => M.humanPlayAI(G, P, b2, []));
  chk(M.benchCount(P) === b0 + 1, '⑤ 异名统帅作为新单位上场（bench ' + b0 + ' → ' + M.benchCount(P) + '）');
  chk(!!M.cmdUnit(P, 'CH-02') && M.cmdUnit(P, 'CH-02').level === 1, '⑤ 新统帅从 Lv1 开始');

  chk(errs.length === 0, '全程 0 页面错误' + (errs.length ? '（' + errs[0] + '）' : ''));
  console.log('');
  if (fails.length) { console.log('❌ 失败 ' + fails.length + ' 条'); process.exit(1); }
  console.log('✅ 全部通过（' + (18 - fails.length) + ' 项）');
})().catch(e => { console.error('崩溃:', e && e.message); process.exit(1); });
