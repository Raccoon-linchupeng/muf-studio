/* 选目标 UI 回归探针（2026-10-19 修「只能点军营第一个单位」）
 * 判据：
 *   ① 场上有 3 个敌方单位时，系舟之索（n=1）的**全部 3 个**都可点（修复前只有第 1 个）
 *   ② 点第 2 个敌单位 → 锁链挂到**它**身上（不再固定挂第一个）
 *   ③ 首尾相接（n=2）需要点 2 个目标才结算；两敌都挂锁链、抽 2 张
 *   ④ 全程 0 页面错误
 * 用法：node probe_targets.js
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
  const click = el => { if (!el) return; if (el.onclick) el.onclick({ preventDefault() { }, stopPropagation() { }, target: el }); else el.click(); };

  // 开一局，直接到行动阶段
  w.startMatch(true);
  const g = w.G; g.opening = null;
  g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.attacksLeft = 1;
  const P = g.players[0], O = g.players[1];
  P.energy = 99; P.supply = 3; O.energy = 99;
  P.hand = []; P.bench = [null, null, null, null, null, null, null]; P.field = [null, null, null, null, null];
  O.bench = [null, null, null, null, null, null, null]; O.field = [null, null, null, null, null];
  w.render();

  // 对手上 3 个单位
  let uid = 7000;
  const foes = [];
  for (let i = 0; i < 3; i++) {
    const c = { uid: uid++, def: M.CARD['GD-01'], cardId: 'GD-01', owner: 1, kind: 'unit' };
    O.hand.push(c); g.active = 1; g.pending = { type: 'action' };
    M.humanPlayAI(g, O, c, []); foes.push(M.benchUnits(O)[i]);
  }
  g.active = 0; g.pending = { type: 'action' };
  w.render();
  chk(M.benchUnits(O).length === 3, '敌方场上 3 个单位');

  // ① 系舟之索（n=1）：3 个敌单位全部可点
  const cb03 = { uid: uid++, def: M.CARD['CB-03'], cardId: 'CB-03', owner: 0, kind: 'regular' };
  P.hand.push(cb03); w.render();
  w.onHandClick(cb03);
  const t1 = [...d.querySelectorAll('.cc.targetable')];
  chk(t1.length === 3, '系舟之索 可点目标 = 3（修复前只有 1）');
  // ② 点第 2 个敌单位 → 锁链挂到它
  const target2 = foes[1];
  const el2 = t1.find(el => el.getAttribute('data-uid') === String(target2.uid));
  click(el2);
  await wait(80);
  chk(!!target2.chain, '锁链挂到了被点的第 2 个敌单位（而非第 1 个）');
  chk(!foes[0].chain, '第 1 个敌单位未被误伤');
  chk(P.hand.every(c => c.cardId !== 'CB-03'), '系舟之索已离手');

  // ③ 首尾相接（n=2）：要点两个目标
  P.energy = 99;
  const cb19 = { uid: uid++, def: M.CARD['CB-19'], cardId: 'CB-19', owner: 0, kind: 'regular' };
  P.hand.push(cb19);
  P.deck = [{ uid: uid++, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' },
            { uid: uid++, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' }];
  w.render();
  w.onHandClick(cb19);
  let t2 = [...d.querySelectorAll('.cc.targetable')];
  chk(t2.length === 3, '首尾相接 可点目标 = 3');
  click(t2.find(el => el.getAttribute('data-uid') === String(foes[0].uid)));
  await wait(60);
  chk(P.hand.some(c => c.cardId === 'CB-19'), '第 1 次点击后尚未结算（攒目标中）');
  chk([...d.querySelectorAll('.cc.targetable')].length === 2, '剩余可点目标 = 2');
  t2 = [...d.querySelectorAll('.cc.targetable')];
  const still = t2.filter(el => el.getAttribute('data-uid') !== String(foes[0].uid));
  click(still.find(el => el.getAttribute('data-uid') === String(foes[2].uid)) || still[0]);
  await wait(80);
  chk(!!foes[2].chain && !!foes[0].chain, '选满 2 个后两敌都上锁链');
  chk(P.hand.length >= 2, '抽 2 张牌到手（手牌 ' + P.hand.length + '）');

  /* ④ ⭐ 2026-11-26：MZ-06 镜庭之主 = **跨侧单段、任选 1 个**（side:'any'）——
   *   我方非统帅 + 敌方非统帅都应可点，**双方统帅都不行**（用户裁决：怕强度崩坏）。
   *   这是穷举矩阵里"新的一格"，UI 依赖 markTargets 的"合并池 + 全部可点"天然支持。
   *   ⚠️ 夹具直接往 field 塞单位对象（不走 placeUnitAt —— 那条路径要求先进"选格位"态）。 */
  const mkU = (uid2, cid, owner, atk, hp, isCmd) => ({
    uid: uid2, def: isCmd ? M.CMDR[cid] : M.CARD[cid], cardId: cid, name: cid, owner: owner,
    zone: 'field', slot: 0, hp: hp, maxHp: hp, baseMaxHp: hp, atk: atk, baseAtk: atk,
    keywords: new Set(), tempKw: new Set(), buffs: [], level: isCmd ? 1 : 0, isCommander: !!isCmd,
    temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0
  });
  P.field = new Array(5).fill(null);
  const myUnit = mkU(uid++, 'SD-01', 0, 1, 2, false);   P.field[1] = myUnit;
  const myCmd = mkU(uid++, 'CC-03', 0, 3, 8, true);      P.field[3] = myCmd;
  P.energy = 99;
  const mz6 = { uid: uid++, def: M.CARD['MZ-06'], cardId: 'MZ-06', owner: 0, kind: 'regular' };
  P.hand.push(mz6); w.render();
  w.onHandClick(mz6);
  await wait(90);
  const t6 = [...d.querySelectorAll('.cc.targetable')].map(el => el.getAttribute('data-uid'));
  const idsIn = u => t6.indexOf(String(u.uid)) >= 0;
  chk(idsIn(myUnit), 'MZ-06：**我方**非统帅可点（跨侧任选）');
  chk(foes.some(f => idsIn(f)), 'MZ-06：**敌方**非统帅可点');
  chk(!idsIn(myCmd), 'MZ-06：**我方统帅不可点**（用户裁决排除）');
  chk(t6.length === 1 + foes.length, 'MZ-06：可点目标数 = 我方 1 + 敌方 ' + foes.length + '（实际 ' + t6.length + '）');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
