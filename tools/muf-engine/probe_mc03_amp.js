/* probe_mc03_amp.js —— 镜外无名（MC-03）「此牌受到的增益提高 50% / 100%」清单闸门
 *
 * 判据（卡面 + 术语表 §七 增幅）：**只放大"此牌自己受到的增益数值"**，
 *   · 逐项计算、向下取整；
 *   · ⚠️ **|v| === 1 的项不提高**（「增益中最低为 +1 的项不提高」）
 *     ⇒ +1/+1、+0/+1、+1/+0 这类**完全不会被放大**；+2/+1 只有攻那一项变大。
 *
 * 本闸门逐张打出"能指向镜外无名"的增益牌，比对 攻击/生命 的实际增量。
 * 用法：node probe_mc03_amp.js
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey_mods.js');
require('./core/journey.js');
require('./core/ai.js');
var M = globalThis.MUF;
var ok = [], bad = 0;
function t(name, cond, extra) { if (cond) ok.push(name); else { bad++; ok.push('❌ ' + name + (extra ? '  ← ' + extra : '')); } }

/* 与引擎同口径的期望值（复制 ampVal 的规则，独立实现，避免"同错同对"） */
function expect(v, level) {
  var amp = (level >= 2) ? 1.0 : 0.5;
  if (!v) return 0;
  if (Math.abs(v) === 1) return v;                 // |1| 不放大
  var r = Math.floor(Math.abs(v) * (1 + amp));
  return v < 0 ? -r : r;
}

/* 场景（testkit，2026-11-20 收编）：MZ 带 MC-03 上场；level>=2 时走**真实升级链路**，
 * 让引擎自己把 amp 写成 1.0（不手工赋 u.amp，否则测的是自己写的值）。 */
var K = require('./testkit');
function scene(level) {
  var s = K.scene('MZ', 'SD', 'MC-03', { benchNull: true, seed: 7 });
  var P = s.P, g = s.g;
  var c = K.give(s, P, 'MC-03');
  M.humanPlayAI(g, P, c, []);
  var u = M.allUnits(P).filter(function (x) { return x.cardId === 'MC-03'; })[0];
  if (level >= 2 && u) {
    u.survivedTurns = 9;
    var c2 = K.give(s, P, 'MC-03');
    g.active = 0; g.token = 0;
    M.humanPlayAI(g, P, c2, []);
  }
  return { g: g, P: P, O: s.O, u: u };
}
function give(s, id) { var c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: 0, kind: 'regular' }; s.P.hand.push(c); return c; }
function flush(s) { var n = 0; while (M.liveStack(s.g) && n++ < 30) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); } }
function castAt(s, id, u, idx) {
  var c = give(s, id);
  s.g.active = 0; s.g.token = 0; s.P.energy = 99;
  M.humanPlayAI(s.g, s.P, c, u ? [u] : []);
  if (idx != null && s.g.pendingChoice) M.humanChoice(s.g, idx);
  flush(s);
}

/* ---------------- 逐个用例：base = (atk, hp) 增量，期望按 level 放大 ---------------- */
function one(label, id, base, opts) {
  opts = opts || {};
  [1, 2].forEach(function (lv) {
    var s = scene(lv);
    if (!s.u) { t(label + ' Lv' + lv, false, 'MC-03 未上场'); return; }
    if (opts.meteor) s.P.meteorCount = 3;
    if (opts.fire) s.P.fireCount = 3;
    var a0 = s.u.atk, h0 = s.u.maxHp;
    castAt(s, id, opts.noTarget ? null : s.u, opts.pick);
    var da = s.u.atk - a0, dh = s.u.maxHp - h0;
    var ea = expect(base[0], lv), eh = expect(base[1], lv);
    t(label + ' Lv' + lv + '（' + base[0] + '/' + base[1] + ' → 应 ' + ea + '/' + eh + '）',
      da === ea && dh === eh, '实际 ' + da + '/' + dh);
  });
}
function death(label, srcId, base) {
  [1, 2].forEach(function (lv) {
    var s = scene(lv);
    var src = { uid: (Math.random() * 1e7 | 0), def: M.CARD[srcId], cardId: srcId, owner: 0, kind: 'regular' };
    s.P.hand.push(src); s.g.active = 0; M.humanPlayAI(s.g, s.P, src, []);
    var unit = M.allUnits(s.P).filter(function (x) { return x.cardId === srcId; })[0];
    var a0 = s.u.atk, h0 = s.u.maxHp;
    M.damage(s.g, unit, 999, 'combat');
    var da = s.u.atk - a0, dh = s.u.maxHp - h0;
    var ea = expect(base[0], lv), eh = expect(base[1], lv);
    t(label + ' Lv' + lv + '（' + base[0] + '/' + base[1] + ' → 应 ' + ea + '/' + eh + '）',
      da === ea && dh === eh, '实际 ' + da + '/' + dh);
  });
}

/* ================= 能指向镜外无名的增益牌 ================= */
one('SD-03 铭刻永生（统帅 → +2/+3）', 'SD-03', [2, 3]);
one('SD-22 开口仪式（+0/+2）', 'SD-22', [0, 2]);
one('GD-06 涅墨亚的桂冠（+2/+0）', 'GD-06', [2, 0]);
one('MZ-14 一重映（选 +2/+0）', 'MZ-14', [2, 0], { pick: 1 });
one('MZ-17 二重映（+2/+2）', 'MZ-17', [2, 2]);
one('MZ-21 众镜齐明（+2/+2 + 护盾 + 抽）', 'MZ-21', [2, 2]);
one('SD-14 敕令四境（我方各处统帅 +0/+2，无目标）', 'SD-14', [0, 2], { noTarget: true });
one('CB-21 同时发火（已施放 3 次火攻 → +3/+0）', 'CB-21', [3, 0], { fire: true });
one('CB-22 出师表（已打出 3 次天降陨星 → +0/+3）', 'CB-22', [0, 3], { meteor: true });
death('SD-05 永恒之墙 亡语（最强统帅 +0/+3）', 'SD-05', [0, 3]);
death('SD-25 神礼士兵 亡语（最强统帅 +4/+4）', 'SD-25', [4, 4]);

/* ================= 对照组：+1 类**不该**被放大 ================= */
one('对照 · MZ-13 折光入镜（+1/+1 不放大）', 'MZ-13', [1, 1]);
one('对照 · MZ-20 万镜重光（全体 +1/+1 不放大）', 'MZ-20', [1, 1], { noTarget: true });
one('对照 · MZ-14 选 +0/+2 与 +2/+0 的对称性', 'MZ-14', [0, 2], { pick: 0 });

/* ================= 征途：强化道具（增益型）也要吃放大 ================= */
(function () {
  var J = globalThis.MUF_JOURNEY;
  if (!J) { t('征途模块未加载', false); return; }
  var g = J.newGame({
    seed: 21, human: -1, city: 30, foeCity: 20, p0: 'MZ', p1: 'SD', p0cmd: 'MC-03',
    p0deck: ['MZ-X01', 'MZ-X02', 'MZ-X03', 'MZ-13', 'MZ-17', 'MZ-20', 'MZ-21'],
    p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12']
  });
  var P = g.players[0];
  var u = M.allUnits(P).filter(function (x) { return x.cardId === 'MC-03'; })[0];
  if (!u) { t('征途：MC-03 未上场', false); J.disarm(); return; }
  // 把「愈坚」装到统帅牌上 → 受伤存活时 +0/+2（应被放大）
  // 「愈坚」= 池 A 道具（只能装统帅/单位牌）：受伤存活时 +0/+2
  var card = P.hand.filter(function (c) { return c.cardId === 'MC-03'; })[0]
          || P.deck.filter(function (c) { return c.cardId === 'MC-03'; })[0]
          || (u.srcCard || null);
  if (globalThis.MUF_MODS && card) globalThis.MUF_MODS.equip(card, 'YJ', P);
  u.mods = (card && card.mods ? card.mods.slice() : ['YJ']);   // 兜底：直接挂上
  var h0 = u.maxHp;
  M.damage(g, u, 1, 'combat');                     // 受伤存活 → 触发「愈坚」
  var dh = u.maxHp - h0;
  t('征途 · 愈坚（贴单位牌的增益道具）**不放大**（应 +2）', dh === 2, '实际 +' + dh);
  /* ③ 用户的追问：把**增益型道具贴在非增益法术牌**（伤害法术）上，镜外无名能不能吃？
   *   「余力」= 打出此牌时抽 1；**若无牌可抽，改为赋予我方最强单位 +2/+2** ⇒ 走 F.buff，能吃放大。
   *   「馈赠」= +1/+1 ⇒ 命中"|1| 不放大"规则，数值不变。
   *   ⚠️ 直接调 `MUF_MODS_HOOKS.spellResolved`：真实路径里这张法术会先被征途的"洗回牌库"钩子塞回库，
   *      抽牌永远成功、走不到 +2/+2 分支，所以这里显式构造"牌库空"的场景。 */
  function modBuff(modId) {
    var g2 = J.newGame({
      seed: 41, human: -1, city: 30, foeCity: 20, p0: 'MZ', p1: 'SD', p0cmd: 'MC-03',
      p0deck: ['MZ-X01', 'MZ-X02', 'MZ-X03', 'MZ-13', 'MZ-17', 'MZ-20', 'MZ-21'],
      p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12']
    });
    var u2 = M.allUnits(g2.players[0]).filter(function (x) { return x.cardId === 'MC-03'; })[0];
    var sp = { uid: 999, def: M.CARD['MZ-15'], cardId: 'MZ-15', owner: 0, kind: 'regular' };
    g2.players[0].hand.push(sp);
    globalThis.MUF_MODS.equip(sp, modId, g2.players[0]);
    g2.players[0].deck = [];                                   // 牌库空 ⇒ 余力走"最强单位 +2/+2"
    var a0 = u2.atk, h0 = u2.maxHp;
    globalThis.MUF_MODS_HOOKS.spellResolved(g2, g2.players[0], sp);
    var r = { da: u2.atk - a0, dh: u2.maxHp - h0 };
    J.disarm();
    return r;
  }
  var yl = modBuff('YL');
  t('征途 · 余力（贴**法术牌**的增益道具）**放大**（应 +3/+3）',
    yl.da === expect(2, 1) && yl.dh === expect(2, 1), '实际 ' + yl.da + '/' + yl.dh);
  var kf = modBuff('KF');
  t('征途 · 对照：馈赠（+1/+1）不放大', kf.da === 1 && kf.dh === 1, '实际 ' + kf.da + '/' + kf.dh);

  /* ④ 减益**不吃**增幅（用户 2026-11-19 指出）：
   *   卡面是「受到的**增益**提高 50%/100%」，而旧 `ampVal` 对负数也放大
   *   ⇒ 征途道具「殉道」（上场 −0/−2，走 `F.buff` 负值）在镜外无名身上变成 −3。 */
  function modMinus(modId) {
    var g3 = J.newGame({
      seed: 52, human: -1, city: 30, foeCity: 20, p0: 'MZ', p1: 'SD', p0cmd: 'MC-03',
      p0deck: ['MZ-X01', 'MZ-X02', 'MZ-X03', 'MZ-13', 'MZ-17', 'MZ-20', 'MZ-21'],
      p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12']
    });
    var P3 = g3.players[0];
    var u3 = M.allUnits(P3).filter(function (x) { return x.cardId === 'MC-03'; })[0];
    u3.shield = 0; u3.keywords.delete('法术护盾'); M.fx.sync(u3);
    var card3 = P3.deck.filter(function (c) { return c.cardId === 'MC-03'; })[0]
             || P3.hand.filter(function (c) { return c.cardId === 'MC-03'; })[0];
    if (globalThis.MUF_MODS && card3) globalThis.MUF_MODS.equip(card3, modId, P3);
    u3.mods = (card3 && card3.mods ? card3.mods.slice() : [modId]);
    var h0 = u3.maxHp;
    globalThis.MUF_MODS_HOOKS.unitPlaced(g3, P3, card3 || { mods: u3.mods, cardId: 'MC-03' }, u3);
    var dh = h0 - u3.maxHp;
    J.disarm();
    return dh;
  }
  var mdLost = modMinus('MD');
  t('征途 · 殉道（−0/−2 代价）**不被放大**（应只掉 2）', mdLost === 2, '实际掉 ' + mdLost);

  /* ⑤ 淬炼（贴单位牌的增益道具，回合开始 +2/+0 或 +0/+2）：**不放大**
   *   走真实的 MUF_MODS_HOOKS.turnEnd，随机方向，因此只断言"总量恰好 2、且只落在一项上"。 */
  (function () {
    var g6 = J.newGame({
      seed: 61, human: -1, city: 30, foeCity: 20, p0: 'MZ', p1: 'SD', p0cmd: 'MC-03',
      p0deck: ['MZ-X01', 'MZ-X02', 'MZ-X03', 'MZ-13', 'MZ-17', 'MZ-20', 'MZ-21'],
      p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12']
    });
    var P6 = g6.players[0];
    var u6 = M.allUnits(P6).filter(function (x) { return x.cardId === 'MC-03'; })[0];
    u6.mods = ['CL'];
    var a6 = u6.atk, h6 = u6.maxHp;
    globalThis.MUF_MODS_HOOKS.turnEnd(g6);
    var da = u6.atk - a6, dh = u6.maxHp - h6;
    t('征途 · 淬炼（贴单位牌）**不放大**（应恰好 +2 落在一项上）',
      (da === 2 && dh === 0) || (da === 0 && dh === 2), '实际 ' + da + '/' + dh);
    J.disarm();
  })();

  // ⑥ noAmp 通道本身：营地整备（c.buff 汇总后一次性结算）走的就是它
  (function () {
    var s7 = scene(1);
    var a7 = s7.u.atk, h7 = s7.u.maxHp;
    M.fx.buff(s7.g, s7.u, 2, 2, 'perm', true, { noAmp: true });
    t('营地整备通道（noAmp）：+2/+2 原样落地（应 2/2，不是 3/3）',
      s7.u.atk - a7 === 2 && s7.u.maxHp - h7 === 2, '实际 ' + (s7.u.atk - a7) + '/' + (s7.u.maxHp - h7));
  })();

  // 敌人给的减益走 debuff()，本来就不放大（对照）
  (function () {
    var s4 = scene(1);
    s4.u.shield = 0; s4.u.keywords.delete('法术护盾'); M.fx.sync(s4.u);
    var a0 = s4.u.atk;
    M.fx.debuff(s4.g, s4.u, -3, 0);
    t('对照 · debuff(−3) 不被放大', s4.u.atk === a0 - 3, '实际 ' + (s4.u.atk - a0));
  })();

  J.disarm();
})();

console.log(ok.join('\n'));
console.log(bad ? ('\n❌ ' + bad + ' 项未过') : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
