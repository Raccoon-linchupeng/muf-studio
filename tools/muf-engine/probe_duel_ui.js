/* probe_duel_ui.js —— 决斗「拖到挑战者身上」的界面闸门（2026-11-20）
 *
 * LoR 的 Challenger 是"把敌方单位**拖到这只挑战者身上**"，不是"拖到我方战场任意位置"。
 * 本闸门模拟真实落点：
 *   ① 落到某只【决斗】攻击者所在轨 → 只有**那一只**被指定；
 *   ② 落到空轨 → 不指定，且给一句人话（不是静默失败）；
 *   ③ 落到没有【决斗】的轨 → 不指定；
 *   ④ 目标【无法行动】→ 不指定（它挡不了）。
 *
 * 用法：node probe_duel_ui.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

let fails = 0;
function chk(name, ok, extra) {
  console.log((ok ? '✅ ' : '❌ ') + name + (extra ? '  —— ' + extra : ''));
  if (!ok) fails++;
}

(async function () {
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL });
  const w = dom.window, d = w.document;
  await wait(900);
  Object.defineProperty(w.navigator, 'userAgent', { value: 'duel-ui-probe', configurable: true });
  const M = w.MUF;

  function setup(opt) {
    opt = opt || {};
    opt = opt || {};
    w.CFG.seed = 11; w.startMatch(); 
    const G = w.G, P = G.players[0], O = G.players[1];
    ['mullPick', 'vsScreen', 'jnPick', 'jnInfo', 'choiceBox', 'benchPick'].forEach(function (id) {
      const e = d.getElementById(id); if (e) e.classList.remove('open');
    });
    G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0; G.attacksLeft = 1;
    P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
    O.bench = [null, null, null, null, null, null, null];
    const a1 = M.summon(G, P, 'GD-02');          // 决斗
    const a2 = M.summon(G, P, 'GD-11');          // 决斗
    const plain = M.summon(G, P, 'SD-11');       // 无决斗（对照）
    const foe = M.summon(G, O, 'SD-23');
    const foe2 = M.summon(G, O, 'SD-11');
    function toField(p, u, slot) { const i = p.bench.indexOf(u); if (i >= 0) p.bench[i] = null; p.field[slot] = u; u.fieldSlot = slot; M.sync(u); }
    toField(P, a1, 0); toField(P, a2, 1); toField(P, plain, 2);
    toField(O, foe, 0); toField(O, foe2, 1);
    if (opt.noDumb) { /* 保留 */ } else M.grantKw(G, foe2, '无法行动', 'perm');
    if (opt.foeInBench) {                      // 被挑的单位留在**敌方军营**（不搬到战场）
      O.field[0] = null; foe.fieldSlot = null; foe.zone = 'bench';
      const bi = O.bench.indexOf(null); const slot = bi < 0 ? 0 : bi;
      O.bench[slot] = foe; foe.benchSlot = slot; M.sync(foe);
    }
    G.phase = 'combat';
    G.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
    G.active = 0; G.token = 0; G.pending = { type: 'attack' };
    w.ui.attackers = {}; w.ui.attackers[a1.uid] = 0; w.ui.attackers[a2.uid] = 1; w.ui.attackers[plain.uid] = 2;
    w.ui.challenges = {};
    w.render();
    return { G: G, a1: a1, a2: a2, plain: plain, foe: foe, foe2: foe2 };
  }
  function drop(lane, foeUid) {
    if (foeUid != null) w.ui.dragFoe = foeUid;
    const el = d.querySelector('.lane[data-lane="' + (lane + 1) + '"]');
    if (el) el.dispatchEvent(new w.Event('drop', { bubbles: true, cancelable: true }));
  }

  /* ① 拖到「第二只挑战者」那轨 → 只指定第二只 */
  let s = setup();
  drop(1, s.foe.uid);
  chk('拖到第 2 轨（GD-11）→ 只有 GD-11 被指定',
    JSON.stringify(w.ui.challenges) === JSON.stringify({ [s.a2.uid]: s.foe.uid }),
    JSON.stringify(w.ui.challenges));

  /* ② 拖到空轨 → 不指定，且要给提示 */
  s = setup();
  drop(4, s.foe.uid);
  const toastTxt = d.getElementById('toast') ? d.getElementById('toast').textContent : '';
  chk('拖到空轨 → 不指定', Object.keys(w.ui.challenges).length === 0, JSON.stringify(w.ui.challenges));
  chk('拖到空轨 → 有提示（不是静默失败）', /决斗/.test(toastTxt), toastTxt.slice(0, 40));

  /* ③ 拖到没有【决斗】的轨 → 不指定 */
  s = setup();
  drop(2, s.foe.uid);
  chk('拖到无【决斗】的轨 → 不指定', Object.keys(w.ui.challenges).length === 0, JSON.stringify(w.ui.challenges));

  chk('拖到无【决斗】的轨 → 提示"这一轨的单位没有【决斗】"',
    /没有【决斗】/.test(d.getElementById('toast') ? d.getElementById('toast').textContent : ''),
    (d.getElementById('toast') || {}).textContent || '');

  /* ③b 敌方**军营**里的单位也要能拖（2026-11-20：这条路径曾有闭包 bug，dragstart 直接抛错） */
  s = setup({ foeInBench: true });
  let dragErr = null;
  try {
    const fc = d.querySelector('#foeBench .cc[data-uid="' + s.foe.uid + '"]');
    if (fc) fc.dispatchEvent(new w.Event('dragstart', { bubbles: true }));
    else dragErr = '敌方军营里没找到这张卡的节点';
  } catch (e) { dragErr = e.message; }
  drop(0, null);                             // 不预设 ui.dragFoe —— 必须靠 dragstart 自己写进去
  chk('拖敌方军营里的单位 → 也能指定（dragstart 不抛错）',
    !dragErr && JSON.stringify(w.ui.challenges) === JSON.stringify({ [s.a1.uid]: s.foe.uid }),
    (dragErr ? ('抛错：' + dragErr + ' ｜ ') : '') + JSON.stringify(w.ui.challenges));

  /* ④ 目标【无法行动】→ 不指定 */
  s = setup();
  drop(0, s.foe2.uid);
  chk('目标【无法行动】→ 不指定（它挡不了）', Object.keys(w.ui.challenges).length === 0,
    JSON.stringify(w.ui.challenges));

  /* ⑤ 两只挑战者各挑一个，互不覆盖 */
  s = setup();
  drop(0, s.foe.uid);
  drop(1, s.foe2.uid);                       // 第 2 只目标带无法行动 ⇒ 应被拒
  chk('第二只挑【无法行动】单位被拒，第一只的指定仍在',
    JSON.stringify(w.ui.challenges) === JSON.stringify({ [s.a1.uid]: s.foe.uid }),
    JSON.stringify(w.ui.challenges));

  /* ⑦ 指定后**立刻站到战场上**（草稿预览），且不在敌方军营里再画一份 */
  s = setup({ foeInBench: true, noDumb: true });
  drop(0, s.foe.uid);
  const ghost = d.querySelector('.lane[data-lane="1"] .cc[data-uid="' + s.foe.uid + '"]');
  const all = d.querySelectorAll('.cc[data-uid="' + s.foe.uid + '"]').length;
  chk('指定后被挑战单位立刻出现在该轨（不等确认出击）', !!ghost && all === 1,
    '节点数=' + all + ' 在轨=' + !!ghost + ' 类=' + (ghost ? ghost.className : '-'));
  chk('该单位带「决斗」标记（虚线框 + ⚔ 决斗）', !!ghost && ghost.classList.contains('challenged'),
    ghost ? ghost.className : '-');

  /* ⑧ 点它 = 取消指定，单位回自己那边 */
  if (ghost) ghost.dispatchEvent(new w.Event('click', { bubbles: true }));
  chk('点鬼影卡 → 取消指定', Object.keys(w.ui.challenges).length === 0, JSON.stringify(w.ui.challenges));
  chk('取消后它回到敌方军营（不再站在我方轨上）',
    !!d.querySelector('#foeBench .cc[data-uid="' + s.foe.uid + '"]') &&
    !d.querySelector('.lane[data-lane="1"] .cc[data-uid="' + s.foe.uid + '"]'),
    (d.querySelector('.lane[data-lane="1"] .cc[data-uid="' + s.foe.uid + '"]') ? '仍在轨上' : 'ok'));

  /* ⑨ 拖第二个敌方单位到同一轨 = 换人 */
  s = setup({ noDumb: true });
  drop(0, s.foe.uid);
  drop(0, s.foe2.uid);
  chk('同一挑战者换目标 → 只保留新目标', JSON.stringify(w.ui.challenges) === JSON.stringify({ [s.a1.uid]: s.foe2.uid }),
    JSON.stringify(w.ui.challenges));

  /* ⑩ 把已指定的单位拖到另一只挑战者轨 = 移动（不取消） */
  s = setup({ noDumb: true });
  drop(0, s.foe.uid);
  const g2 = d.querySelector('.lane[data-lane="1"] .cc[data-uid="' + s.foe.uid + '"]');
  if (g2) g2.dispatchEvent(new w.Event('dragstart', { bubbles: true }));
  drop(1, null);
  chk('把已指定的单位拖到另一只挑战者 → 改挂到那只',
    JSON.stringify(w.ui.challenges) === JSON.stringify({ [s.a2.uid]: s.foe.uid }),
    JSON.stringify(w.ui.challenges));

  console.log('\n' + (fails ? ('❌ ' + fails + ' 项未过') : '✅ 全部通过'));
  process.exit(fails ? 1 : 0);
})();
