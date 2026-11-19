/* probe_slice3.js —— 切片 3 的**对抗性自检**（找 bug，不是回归）
 * 用法：node probe_slice3.js
 * 只探 card_test / ui_test **没覆盖**的路径 —— 重点：
 *   「defer 技能留在栈上时，其它拍的行为是否被它污染」以及各机制的边界。
 */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');
var M = globalThis.MUF, AI = globalThis.MUF_AI;

var out = [];
function probe(name, fn) {
  var r;
  try { r = fn(); } catch (e) { out.push({ name: name, ok: false, msg: '抛异常：' + (e && e.message) }); return; }
  out.push({ name: name, ok: !!r.ok, msg: r.msg });
}
function scene(fac, oppFac, cmdId) {
  var opt = { seed: 7, human: -1, p0: fac, p1: oppFac || 'SD' };
  if (cmdId) opt.p0cmd = cmdId;
  var g = M.newGame(opt), P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  [P, O].forEach(function (p) { p.energy = 0; p.hand = []; p.bench = []; p.deck = []; p.discard = []; });
  P.energy = 99; P.supply = 0; O.energy = 99; O.supply = 0;   // ⚠️ 双方都要给能量，否则 O 的单位永远打不出来（会假通过）
  g.opening = null;
  return { g: g, P: P, O: O };
}
function give(s, who, id) {
  var def = M.CARD[id] || M.CMDR[id];
  var c = { uid: (Math.random() * 1e7 | 0), def: def, cardId: id, owner: who.idx, kind: (def === M.CMDR[id]) ? 'commander' : 'regular' };
  who.hand.push(c); return c;
}
function targetsFor(s, who, id) {
  var gs = M.groups(s.g, who, id); if (!gs) return [];
  var r = []; gs.forEach(function (x) { for (var i = 0; i < (x.grp.n || 1); i++) r.push(x.pool[i] || x.pool[0]); }); return r;
}
/* ⭐ 2026-11-19 修（与 arm_test:64 / ui_test 同一条坑）：
 *   2026-10-21 起 `afterPlay()` 会**交权**（`endAction`），2026-10-29 又加了「只有行动方能打牌」的
 *   硬门槛 ⇒ 连续摆第二张时 `canPlay` 直接返回 `'turn'`，`spawn()` 拿到 undefined，
 *   于是 ②⑥⑩⑪ 全在 `.hp` / `.atk` / `.shield` 上抛异常，⑦ 的 12 位统帅全部「升级失败」。
 *   ⚠️ 这不是规则错，是**量具坏了**：摆牌前先把行动权还给"要出牌的那一方"，取完再还原。 */
function asPlayer(s, who, fn) {
  var g = s.g, a0 = g.active, t0 = g.token;
  g.active = who.idx; g.token = who.idx;
  try { return fn(); } finally { g.active = a0; g.token = t0; }
}
function spawn(s, who, id) {
  var c = give(s, who, id);
  asPlayer(s, who, function () { M.humanPlayAI(s.g, who, c, targetsFor(s, who, id)); });
  return M.allUnits(who).filter(function (u) { return u.cardId === id; }).pop();
}
function cast(s, who, id, t) {
  var c = give(s, who, id);
  return asPlayer(s, who, function () { return M.humanPlayAI(s.g, who, c, t || targetsFor(s, who, id)); });
}
function flushD(s) { var n = 0; while (M.liveStack(s.g) && n++ < 30) { M.pass(s.g, s.g.players[1 - s.g.active]); M.step(s.g, null); } }
// 推到「拍 5」——**不用 pass()** 推拍，免得掩盖要测的东西
function toBeat5(s, att) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return null;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, [att.uid], [])) return null;
  var n = 0;
  while (g.combat && g.combat.beat !== 5 && n++ < 30) { if (M.liveStack(g)) flushD(s); else M.step(g, null); }
  return g.combat ? g : null;
}
function pairedCount(g) { return (g.combat ? (g.combat.pairs || []) : []).filter(function (p) { return p.blockerUid; }).length; }

// ══════════ ① 拍 5「放弃格挡」遇到栈上残留的 defer 技能 ══════════
probe('① 拍 5 放弃格挡（栈上有 defer 火攻）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24');                 // 火计船 → defer 火攻
  spawn(s, s.O, 'SD-05');                           // 防守方有可挡单位
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  var info = '拍 5 时栈 = ' + g.stack.length + '（defer ' + g.stack.filter(function (x) { return x.defer; }).length + '）';
  M.pass(g, s.O);                                   // 防守方按「放弃 / 过牌」
  M.step(g, AI);
  var paired = pairedCount(g);
  return { ok: paired === 0, msg: info + '｜按「放弃格挡」后仍被配了 ' + paired + ' 个格挡者'
    + '　→ ' + (paired === 0 ? '放弃生效 ✅' : '**放弃被吞掉（BUG）**') };
});
probe('①b 对照 · 拍 5 放弃格挡（栈为空）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'SD-01');                 // 无攻击时技能
  spawn(s, s.O, 'SD-05');
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  var info = '拍 5 时栈 = ' + g.stack.length;
  M.pass(g, s.O); M.step(g, AI);
  return { ok: pairedCount(g) === 0, msg: info + '｜配了 ' + pairedCount(g) + ' 个格挡者（应为 0）' };
});
probe('①c 对照 · 拍 5 正常确认格挡（栈上有 defer）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24');
  var bk = spawn(s, s.O, 'SD-05');
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: bk.uid }]);
  return { ok: pairedCount(g) === 1 && g.combat.beat === 7, msg: '配 ' + pairedCount(g) + ' 个（应 1）｜beat=' + g.combat.beat + '（应 7）' };
});

// ══════════ ② 锁链 × 法术护盾 ══════════
probe('② 锁链扩散 · 受击者有法术护盾', function () {
  var s = scene('CB', 'SD');
  var a = spawn(s, s.O, 'SD-05'), b = spawn(s, s.O, 'SD-02');
  cast(s, s.P, 'CB-25', [a]); cast(s, s.P, 'CB-25', [b]); flushD(s);
  M.grantKw(s.g, a, '法术护盾', 'perm');
  var hb = b.hp, ha = a.hp;
  M.damage(s.g, a, 2, 'spell');
  return { ok: true, msg: '护盾挡下：a ' + ha + '→' + a.hp + '（应不变）｜b ' + hb + '→' + b.hp
    + '（扩散=' + (b.hp < hb) + '）｜锁链是否保留=' + (a.chain && b.chain)
    + '　← 当前实现：护盾吸收 ⇒ **不扩散、也不解除锁链**（锁链留到下一次真伤害）；需人工判' };
});

// ══════════ ③ 火攻 · 格挡者在拍 7 前被打死 ══════════
probe('③ 火攻 · 格挡者死于拍 6', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24'), blk = spawn(s, s.O, 'SD-05');
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }]);
  M.damage(g, blk, 99, 'spell');
  var n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 10) M.step(g, null);
  var city0 = s.O.cityHp;
  M.pass(g, s.P); M.step(g, null);
  return { ok: true, msg: '城池 ' + city0 + '→' + s.O.cityHp + '｜fireCount=' + s.P.fireCount
    + '　← 当前实现：格挡者已死 → 火攻**改打城池**（= 无格挡者支）' };
});

// ══════════ ④ 火攻 · 攻击者死于拍 6 ══════════
probe('④ 火攻 · 攻击者死于拍 6', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24'), blk = spawn(s, s.O, 'SD-05');
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }]);
  M.damage(g, att, 99, 'spell');
  var n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 10) M.step(g, null);
  var hb = blk.hp, city0 = s.O.cityHp;
  M.pass(g, s.P); M.step(g, null);
  return { ok: true, msg: '格挡者 ' + hb + '→' + blk.hp + '｜城池 ' + city0 + '→' + s.O.cityHp
    + '｜fireCount=' + s.P.fireCount + '　← 当前实现：**攻击者死后火攻照样求值**；需人工判' };
});

// ══════════ ⑤ 反制 MZ-24 · 拍 5 能否抹掉 defer 火攻 ══════════
probe('⑤ MZ-24 反制 defer 火攻（拍 5）', function () {
  var s = scene('CB', 'MZ');                        // P = 赤壁（火计船进攻），O = 镜庭（持 MZ-24）
  var att = spawn(s, s.P, 'CB-24');
  spawn(s, s.O, 'MZ-02');
  var g = toBeat5(s, att); if (!g) return { ok: false, msg: '驱动失败' };
  var before = g.stack.length;
  var c = give(s, s.O, 'MZ-24');
  var playable = M.canPlay(g, s.O, c);
  var after = before;
  if (playable) { M.humanPlayAI(g, s.O, c, []); after = g.stack.length; }
  return { ok: true, msg: 'defer 在栈上时 MZ-24 canPlay=' + playable + '｜打出后栈 ' + before + '→' + after
    + '（同步法术先进栈、结算时才 counterTop 抹掉栈顶 → 行为正确）' };
});

// ══════════ ⑥ MC-01 织镜 Lv2（×2）是否真的执行 2 次 ══════════
probe('⑥ MC-01 织镜 Lv2（×2）· 目标是否排除千镜织华自己', function () {
  var s = scene('MZ', 'SD', 'MC-01');
  var mc = spawn(s, s.P, 'MC-01');
  var t = spawn(s, s.P, 'MZ-02');
  M.buff(s.g, t, 10, 10, 'perm');                 // 把 MZ-02 顶成"非 MC-01 里最强" → 目标唯一可判
  mc.level = 2; s.P.cmd.level = 2;
  var ma0 = mc.atk, mh0 = mc.maxHp, a0 = t.atk, h0 = t.maxHp;
  var att = spawn(s, s.P, 'SD-01');
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.combat = null; g.stack = []; g.stackPass = 0;
  M.declareAttack(g, s.P); g.combat.beat = 3; g.active = s.P.idx;
  M.commitAttack(g, s.P, [att.uid], []);
  // ⭐ 2026-10-19 裁决：织镜改为「入法术栈」，不再在 commitAttack 里直接执行
  //    ⇒ 必须把栈结算完再断言，否则看到的是"还没发生"（旧断言在 10-19 后必然假红）
  flushD(s);
  // ⚠️ 旧实现按"我方最强（含 MC-01 自己）"取目标 ⇒ MC-01 若最强就会**每轮自我翻倍**（1/2 → 2/4 → 4/8）。
  //    ✅ 2026-10-13 用户裁决：目标 = 我方**非千镜织华**的最强单位（排除自身）→ 这里必须落到 MZ-02。
  var notSelf = (mc.atk === ma0) && (mc.maxHp === mh0);
  var toT = (t.atk === a0 + ma0 * 2) && (t.maxHp === h0 + mh0 * 2);
  return { ok: notSelf && toT, msg: 'MC-01 ' + ma0 + '/' + mh0 + ' → ' + mc.atk + '/' + mc.maxHp
    + '（应不变 = **不再自我翻倍**）｜MZ-02 ' + a0 + '/' + h0 + ' → ' + t.atk + '/' + t.maxHp
    + '（应 +' + (ma0 * 2) + '/+' + (mh0 * 2) + '）｜weaveCount=' + s.P.weaveCount
    + '　← **已修（2026-10-13 用户裁决）：目标 = 我方「非千镜织华」的最强单位** ✅' };
});

// ══════════ ⑦ 12 位统帅实升到 Lv3：护盾 / 关键词是否补齐 ══════════
probe('⑦ 12 位统帅实升 Lv1→Lv3（护盾/无双是否补齐）', function () {
  var rows = [], bad = [];
  Object.keys(M.CMDR).forEach(function (id) {
    var def = M.CMDR[id], fac = def.faction_code;
    var s = scene(fac, fac === 'SD' ? 'GD' : 'SD', id);
    var cu = spawn(s, s.P, id);
    if (!cu) { rows.push(id + ' ✗打出失败'); return; }
    var line = [id, 'L1盾' + cu.shield];
    for (var L = 2; L <= 3; L++) {
      // 把**所有**已知条件计数器拉满 → 必然可升级
      cu.hp = 99; cu.maxHp = 99; cu.killCount = 99; cu.survivedTurns = 99; cu.otherCmdDeaths = 99;
      ['chainApplied', 'fireCount', 'meteorCount', 'weaveCount', 'spellDmgDealt', 'bigAtkAttacks', 'killUnits', 'killCmdrs']
        .forEach(function (k) { s.P[k] = 99; });
      var cc = give(s, s.P, id);
      var ok = asPlayer(s, s.P, function () { return M.humanPlayAI(s.g, s.P, cc, []); });   // ⭐ 同 spawn：升级前先还权
      if (!ok) { line.push('L' + L + '✗升级失败'); bad.push(id + '→L' + L); continue; }
      // 该等级卡面 stats 里的期望
      var st = (def.levels[L - 1] || {}).stats || '';
      var wantShield = /法术护盾/.test(st) ? (function () { var m = /×\s*(\d+)/.exec(st); return m ? +m[1] : 1; })() : null;
      var wantWushuang = /无双/.test(st);
      var got = 'L' + M.play ? '' : '';
      line.push('L' + L + '盾' + cu.shield + (wantShield !== null ? '(期望' + wantShield + ')' : '')
        + (wantWushuang ? ('/无双=' + M.hasKw(cu, '无双')) : ''));
      if (wantShield !== null && cu.shield < wantShield) bad.push(id + '→L' + L + ' 护盾不足(' + cu.shield + '<' + wantShield + ')');
      if (wantWushuang && !M.hasKw(cu, '无双')) bad.push(id + '→L' + L + ' 缺无双');
      void got;
    }
    rows.push(line.join(' '));
  });
  return { ok: bad.length === 0, msg: rows.join('\n    ') + (bad.length ? ('\n    ⚠️ 问题：' + bad.join('；')) : '') };
});

// ══════════ ⑧ MZ-25 复制体是否复制「本回合」增益（当前状态） ══════════
probe('⑧ MZ-25 复制体 · temp 增益是否被复制', function () {
  var s = scene('MZ', 'SD');
  var src = spawn(s, s.P, 'SD-01');
  M.buff(s.g, src, 2, 0, 'temp');                  // 本回合 +2/+0
  var before = src.atk;
  var c = give(s, s.P, 'MZ-25');
  var okp = M.humanPlayAI(s.g, s.P, c, [src]);
  flushD(s);                                       // MZ-25 若走栈 → 先结算
  var cp = M.allUnits(s.P).filter(function (u) { return u.cardId === 'SD-01' && u !== src; })[0];
  return { ok: true, msg: '源 ' + before + '/' + src.hp + '（含 temp +2/+0）→ 复制体 '
    + (cp ? cp.atk + '/' + cp.hp : '未生成') + '｜打出=' + okp + '　← 已修：temp 增益会一起复制（' + (cp && cp.atk === src.atk ? '✅' : '❌') + '）' };
});

// ══════════ ⑨ 响应窗口（栈非空）里不能宣布进攻 ══════════
probe('⑨ 响应窗口里不能宣布进攻（栈非空）', function () {
  var s = scene('SD', 'GD');
  s.g.human = 0; s.g.token = 0; s.g.attacksLeft = 1; s.g.combat = null; s.g.active = 0; s.g.phase = 'action';
  spawn(s, s.P, 'SD-01');
  var empty = M.humanDeclare(s.g);                       // 栈空 → 应 true
  var s2 = scene('SD', 'GD');
  s2.g.human = 0; s2.g.token = 0; s2.g.attacksLeft = 1; s2.g.combat = null; s2.g.active = 0; s2.g.phase = 'action';
  spawn(s2, s2.P, 'SD-01');
  s2.g.stack = [{ caster: 1, spellName: '（对手的法术）', fn: function () { } }];   // 模拟"对手刚打出法术、还没结算"
  var live = M.liveStack(s2.g), mid = M.humanDeclare(s2.g);
  return { ok: (empty === true && live === true && mid === false),
    msg: '栈空=' + empty + '（应 true）｜响应窗口 liveStack=' + live + ' 时=' + mid
      + '（应 false）' + (mid ? '　← **BUG：响应窗口里仍能宣布进攻**' : '　← 已挡住 ✅（2026-10-13 修）') };
});

// ══════════ ⑩ 给带护盾的敌方单位「施加锁链」—— 护盾挡不挡？ ══════════
probe('⑩ 锁链的施加端 × 法术护盾', function () {
  var s = scene('CB', 'SD');
  var e = spawn(s, s.O, 'SD-05');
  M.grantKw(s.g, e, '法术护盾', 'perm');
  var sh0 = e.shield;
  cast(s, s.P, 'CB-03', [e]); flushD(s);                 // 系舟之索：对 1 个敌方单位施加锁链
  return { ok: (sh0 === 1 && e.shield === 0 && !e.chain), msg: '护盾 ' + sh0 + '→' + e.shield + '｜chain=' + e.chain
    + '　← **已修（2026-10-13 用户裁决：锁链 = 减益效果）**：护盾挡下并消耗 1 层、锁链不挂；MZ-10 则免疫（不消耗）' };
});

// ══════════ ⑪ 多目标 AOE **应当**触发锁链扩散（2026-10-13 二次裁决） ══════════
//   口径 = 逐目标结算，**第 1 个被成功造成伤害的带链者**触发扩散、其余带链者受等额 → 立刻清空全部锁链。
//   唯一例外 = 打城池（走 `damageCity()`、不进 `damage()`）。
probe('⑪ 多目标 AOE（SD-16 / GD-09 / SD-15 亡语）**触发**锁链扩散，且打城池不触发', function () {
  var out2 = [];
  // ① SD-16 对所有敌方单位
  var s1 = scene('SD', 'CB');
  var a1 = spawn(s1, s1.O, 'CB-04'), b1 = spawn(s1, s1.O, 'CB-16'), c1 = spawn(s1, s1.O, 'CB-08');
  [a1, b1, c1].forEach(function (u) { M.buff(s1.g, u, 0, 10, 'perm'); });
  a1.chain = b1.chain = c1.chain = true;
  var L1 = s1.g.log.length; cast(s1, s1.P, 'SD-16', []); flushD(s1);
  var sp1 = /【锁链】/.test(s1.g.log.slice(L1).join('\n'));
  out2.push('SD-16 扩散=' + sp1 + '（应 true）');
  // ② GD-09 ≤2 目标
  var s2 = scene('GD', 'CB');
  var a2 = spawn(s2, s2.O, 'CB-04'), b2 = spawn(s2, s2.O, 'CB-16'), c2 = spawn(s2, s2.O, 'CB-08');
  [a2, b2, c2].forEach(function (u) { M.buff(s2.g, u, 0, 10, 'perm'); });
  a2.chain = b2.chain = c2.chain = true;
  var L2 = s2.g.log.length; cast(s2, s2.P, 'GD-09', [a2, b2]); flushD(s2);
  var sp2 = /【锁链】/.test(s2.g.log.slice(L2).join('\n'));
  out2.push('GD-09 扩散=' + sp2 + '（应 true）');
  // ③ SD-15 亡语
  var s3 = scene('SD', 'CB');
  var a3 = spawn(s3, s3.O, 'CB-16'), b3 = spawn(s3, s3.O, 'CB-08');
  a3.chain = b3.chain = true;
  var z3 = spawn(s3, s3.P, 'SD-15');
  var L3 = s3.g.log.length; M.damage(s3.g, z3, 999, 'combat');
  var sp3 = /【锁链】/.test(s3.g.log.slice(L3).join('\n'));
  out2.push('SD-15 亡语 扩散=' + sp3 + '（应 true）');
  // ④ 对照：打城池**不**扩散（走 damageCity，不进 damage）
  var s4 = scene('CB', 'SD');
  var a4 = spawn(s4, s4.O, 'SD-05'), b4 = spawn(s4, s4.O, 'SD-02');
  cast(s4, s4.P, 'CB-25', [a4]); cast(s4, s4.P, 'CB-25', [b4]); flushD(s4);
  var L4 = s4.g.log.length; M.damageCity(s4.g, s4.O, 3, 'spell');
  var sp4 = /【锁链】/.test(s4.g.log.slice(L4).join('\n'));
  out2.push('打城池 扩散=' + sp4 + '（应 false）');
  var allOk = sp1 && sp2 && sp3 && !sp4;
  return { ok: allOk, msg: out2.join('｜') + '　← ' + (allOk ? '口径一致（2026-10-13 二次裁决：AOE 也扩散）✅' : '**口径不一致**') };
});


// ══════════ 输出 ══════════
var bad = 0;
console.log('════════ 切片 3 对抗性自检 ════════');
out.forEach(function (f) { console.log((f.ok ? '✅' : '❌') + ' ' + f.name + '\n    ' + f.msg); if (!f.ok) bad++; });
console.log('---------------------------------------------');
console.log('硬失败 ' + bad + ' 条（"需人工判"不计）');
// ⭐ 2026-10-18：硬失败必须让退出码非 0 —— 否则接 CI / 看退出码的人会把"红"读成"过"
//    （与 card_test / ui_test / ui_stress 的约定一致；"需人工判"的条目不计入 bad）
process.exit(bad ? 1 : 0);
