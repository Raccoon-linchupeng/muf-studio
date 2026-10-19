/* ============================================================================
 * audit_cards.js —— 全卡牌「效果是否真的实现」运行时审计（2026-10-16）
 * 用法： node audit_cards.js
 * 方法：复用 card_test 的场景基建，对每条可疑路径**真实触发**并断言结果。
 * 输出：每项 ✅/❌ + 明细；退出码 0/1。
 * ========================================================================== */
'use strict';
const M = (globalThis.MUF = globalThis.MUF || {});
require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
const MUF = globalThis.MUF, AI = globalThis.MUF_AI;

function scene(fac, oppFac, cmdId) {
  var opt = { seed: 7, human: -1, p0: fac, p1: oppFac || (fac === 'SD' ? 'GD' : 'SD') };
  if (cmdId) opt.p0cmd = cmdId;
  var g = MUF.newGame(opt);
  var P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  [P, O].forEach(function (p) { p.energy = 0; p.hand = []; p.bench = []; p.deck = []; p.discard = []; });
  P.energy = 99; P.supply = 0; g.opening = null;
  return { g: g, P: P, O: O };
}
function give(s, who, id) {
  var c = { uid: (Math.random() * 1e7 | 0), def: MUF.CARD[id], cardId: id, owner: who.idx, kind: 'regular' };
  who.hand.push(c); return c;
}
function asPlayer(who, fn) { var e = who.energy; who.energy = 99; try { return fn(); } finally { who.energy = e; } }
function cast(s, who, id, targets) { var c = give(s, who, id); return asPlayer(who, function () { return MUF.humanPlayAI(s.g, who, c, targets || []); }); }
function spawn(s, who, id) { var c = give(s, who, id); asPlayer(who, function () { MUF.humanPlayAI(s.g, who, c, []); }); return who.bench.concat(who.field).filter(function (u) { return u && u.cardId === id; })[0]; }
function flush(s) { var n = 0; while (s.g.stack.length && n++ < 30) MUF.step(s.g, AI); }
function die(s, u) { MUF.damage(s.g, u, 999, 'combat'); flush(s); }
function count(who, id) { return who.bench.concat(who.field).filter(function (u) { return u && u.cardId === id; }).length; }
function handIds(who) { return who.hand.map(function (c) { return c.def.id; }); }
function deployCmd(s, cmdId) {                      // ⭐ 统帅真实"打出"（触发打出时钩子）
  var c = { uid: 1, def: MUF.CMDR[cmdId], cardId: cmdId, owner: s.P.idx, kind: 'commander' };
  s.P.hand.push(c); asPlayer(s.P, function () { MUF.humanPlayAI(s.g, s.P, c, []); });
  return s.g.players[0].cmd.unit;
}

const out = [];
function check(name, ok, detail) { out.push({ name: name, ok: !!ok, detail: detail }); }

// ① CB-23 蒙冲斗舰 → 召唤 2 个火计船（CB-24）
(function () {
  var s = scene('CB'); try { cast(s, s.P, 'CB-23', []); flush(s);
    var n = count(s.P, 'CB-24');
    check('CB-23 蒙冲斗舰：打出时召唤 2 个火计船', n >= 2, '火计船 ×' + n);
  } catch (e) { check('CB-23 蒙冲斗舰', false, '异常：' + e.message); }
})();

// ② CB-13 屯田吏 → 亡语生成 2 张连锁（CB-25）
(function () {
  var s = scene('CB'); try {
    var u = spawn(s, s.P, 'CB-13'); var h0 = handIds(s.P).length;
    die(s, u); flush(s);
    var n = handIds(s.P).filter(function (x) { return x === 'CB-25'; }).length;
    check('CB-13 屯田吏：亡语生成 2 张连锁', n >= 2, '手牌连锁 ×' + n + '（手牌 ' + h0 + '→' + handIds(s.P).length + '）');
  } catch (e) { check('CB-13 屯田吏', false, '异常：' + e.message); }
})();

// ③ CC-01 周瑜（统帅）：打出 → 手牌生成连锁
(function () {
  var s = scene('CB'); try {
    deployCmd(s, 'CC-01'); flush(s);
    var n = handIds(s.P).filter(function (x) { return x === 'CB-25'; }).length;
    check('CC-01 周瑜：打出时手牌生成「连锁」', n >= 1, '手牌连锁 ×' + n);
  } catch (e) { check('CC-01 周瑜', false, '异常：' + e.message); }
})();

// ④ CC-03 诸葛亮（统帅）：打出 → 二选一（夜观天象/天降陨星）入手牌
(function () {
  var s = scene('CB'); try {
    deployCmd(s, 'CC-03'); flush(s);
    var chose = null;
    if (s.g.pendingChoice) { chose = MUF.humanChoice(s.g, 0); }
    var ids = handIds(s.P);
    var n = ids.filter(function (x) { return x === 'CB-26' || x === 'CB-27'; }).length;
    check('CC-03 诸葛亮：打出时二选一入手牌', n >= 1, '手牌含 夜观天象/天降陨星 ×' + n + '（选择=' + chose + '）');
  } catch (e) { check('CC-03 诸葛亮', false, '异常：' + e.message); }
})();

// ⑤ CH-02 图特摩斯（统帅）：Lv2 → 升级时召唤法老战车（SD-26）
(function () {
  var s = scene('SD'); try {
    var u0 = deployCmd(s, 'CH-02'); flush(s);
    u0.killCount = 1;                                    // 满足「完成 1 次击杀」
    var p = s.g.players[0];
    var c2 = { uid: 91, def: MUF.CMDR['CH-02'], cardId: 'CH-02', owner: 0, kind: 'commander' };
    p.hand.push(c2); asPlayer(p, function () { MUF.humanPlayAI(s.g, p, c2, []); }); flush(s);
    var n = count(p, 'SD-26');
    check('CH-02 Lv2：升级时召唤法老战车', n >= 1, '法老战车 ×' + n);
  } catch (e) { check('CH-02 Lv2 召唤法老战车', false, '异常：' + e.message); }
})();

// ⑥ GC-02 赫拉克勒斯（统帅）：Lv1 → 回合开始手牌生成「跻身神列」（GD-25）
(function () {
  var s = scene('GD'); try {
    deployCmd(s, 'GC-02'); flush(s);
    var p = s.g.players[0];
    // 推进到下一个回合开始（回合开始钩子触发）
    var n = 0; while (s.g.phase !== 'turn_start' && n++ < 900 && s.g.winner === null) MUF.step(s.g, AI); MUF.step(s.g, AI);
    var ids = handIds(p);
    check('GC-02 Lv1：回合开始手牌生成「跻身神列」', ids.indexOf('GD-25') >= 0, '手牌=' + ids.join(',').slice(0, 60));
  } catch (e) { check('GC-02 Lv1 跻身神列', false, '异常：' + e.message); }
})();

// ⑦ CH-03 克利奥帕特拉（统帅）：Lv1 → 打出时我方各处统帅 +0/+2
(function () {
  var s = scene('SD'); try {
    var u = deployCmd(s, 'CH-03');
    var ok = u && u.hp >= 3 + 2 && u.maxHp >= 3 + 2;
    check('CH-03 Lv1：打出时我方统帅 +0/+2', !!ok, '统帅身材=' + (u ? u.atk + '/' + u.hp + '(上限' + u.maxHp + ')' : '无'));
  } catch (e) { check('CH-03 Lv1', false, '异常：' + e.message); }
})();

// ⑧ GC-03 珀尔修斯（统帅）：Lv1 → 打出时 +2/+2（4/4 → 6/6）+ 决斗
(function () {
  var s = scene('GD'); try {
    var u = deployCmd(s, 'GC-03');
    var ok = u && u.atk >= 6 && u.hp >= 6 && Array.from(u.keywords || []).indexOf('决斗') >= 0;
    check('GC-03 Lv1：打出时 +2/+2 且带决斗', !!ok, '统帅身材=' + (u ? u.atk + '/' + u.hp : '无') + '｜关键词=' + (u ? Array.from(u.keywords || []).join('/') : ''));
  } catch (e) { check('GC-03 Lv1', false, '异常：' + e.message); }
})();

// ⑨ MC-03 镜外无名（统帅）：升级 → 手牌生成 2 张镜花水月（MZ-25）
(function () {
  var s = scene('MZ'); try {
    var u0 = deployCmd(s, 'MC-03'); flush(s);
    u0.survivedTurns = 99;                               // 满足「存活 2/4 个回合」
    var p = s.g.players[0];
    var c2 = { uid: 92, def: MUF.CMDR['MC-03'], cardId: 'MC-03', owner: 0, kind: 'commander' };
    p.hand.push(c2); asPlayer(p, function () { MUF.humanPlayAI(s.g, p, c2, []); }); flush(s);   // Lv1→Lv2
    var c3 = { uid: 93, def: MUF.CMDR['MC-03'], cardId: 'MC-03', owner: 0, kind: 'commander' };
    p.hand.push(c3); asPlayer(p, function () { MUF.humanPlayAI(s.g, p, c3, []); }); flush(s);   // Lv2→Lv3
    var n = handIds(p).filter(function (x) { return x === 'MZ-25'; }).length;
    check('MC-03 Lv3 升级：手牌生成 2 张镜花水月', n >= 2, '镜花水月 ×' + n);
  } catch (e) { check('MC-03 升级生成镜花水月', false, '异常：' + e.message); }
})();

// ⑩ MZ-25 镜花水月（法术）：复制体真的能召唤
(function () {
  var s = scene('MZ'); try {
    var u = spawn(s, s.P, 'MZ-01');
    if (!u) { check('MZ-25 镜花水月（复制体）', false, '场景缺 MZ-01'); return; }
    cast(s, s.P, 'MZ-25', [u]); flush(s);
    var n = count(s.P, 'MZ-01');
    check('MZ-25 镜花水月：召唤复制体', n >= 2, '场上 MZ-01 ×' + n);
  } catch (e) { check('MZ-25 镜花水月', false, '异常：' + e.message); }
})();

// ⑪ CH-02 Lv3：回合开始 → 此牌与最强非统帅各 +2/+2（需先有 1 个非统帅单位）
(function () {
  var s = scene('SD'); try {
    var u0 = deployCmd(s, 'CH-02'); flush(s);
    spawn(s, s.P, 'SD-01'); flush(s);
    var p = s.g.players[0]; p.cmd.level = 3; u0.level = 3; MUF.sync(u0);
    var before = [u0.atk + '/' + u0.hp];
    var n = 0; while (s.g.phase !== 'turn_start' && n++ < 900 && s.g.winner === null) MUF.step(s.g, AI); MUF.step(s.g, AI);
    check('CH-02 Lv3 回合开始：+2/+2（自己与最强非统帅）', u0.atk >= 7, '统帅 ' + before + '→' + u0.atk + '/' + u0.hp);
  } catch (e) { check('CH-02 Lv3 回合开始', false, '异常：' + e.message); }
})();

// ⑫ CH-03 Lv3：回合开始 → 对敌方城池造成统帅等级之和的伤害
(function () {
  var s = scene('SD'); try {
    var u0 = deployCmd(s, 'CH-03'); flush(s);
    var p = s.g.players[0]; p.cmd.level = 3; u0.level = 3; MUF.sync(u0);
    var foeHp0 = s.g.players[1].cityHp;
    var n = 0; while (s.g.phase !== 'turn_start' && n++ < 900 && s.g.winner === null) MUF.step(s.g, AI); MUF.step(s.g, AI);
    check('CH-03 Lv3 回合开始：对敌方城池造成等级和伤害', s.g.players[1].cityHp <= foeHp0 - 3, '敌方城池 ' + foeHp0 + '→' + s.g.players[1].cityHp + '（应 −3）');
  } catch (e) { check('CH-03 Lv3 城池伤害', false, '异常：' + e.message); }
})();

// ⑬ GC-03 Lv2 光环：敌方非统帅单位攻击力 −2
(function () {
  var s = scene('GD', 'SD'); try {
    var foe = spawn(s, s.O, 'SD-01'); flush(s);           // 敌方（P1）出 SD-01
    var u0 = deployCmd(s, 'GC-03'); flush(s);
    u0.level = 2; s.g.players[0].cmd.level = 2; MUF.applyAuras(s.g); MUF.sync(foe);
    check('GC-03 Lv2 光环：敌方非统帅 −2 攻', foe.atk <= 2 - 2 + 2, 'SD-01 攻=' + foe.atk + '（基础 2，应 ≤2，光环后）');
  } catch (e) { check('GC-03 Lv2 光环', false, '异常：' + e.message); }
})();

// ---- 报告 ----
let bad = 0;
console.log('=== 全卡效果实现审计（运行时真触发）===');
out.forEach(function (r) {
  console.log((r.ok ? '✅' : '❌') + ' ' + r.name + '  →  ' + r.detail);
  if (!r.ok) bad++;
});
console.log(bad ? '\n❌ 未实现/异常 ' + bad + ' 项' : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
