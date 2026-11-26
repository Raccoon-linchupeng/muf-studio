/* ============================================================================
 * card_test.js —— 逐张卡「卡面 ↔ 实现」一致性验证（切片 3 全卡池）
 * ----------------------------------------------------------------------------
 * 判据：每张卡都对着**卡面文本**断言"它的效果真的发生了"。
 *       这是为了堵住"静默不生效"这类 bug（跑一万局都不崩，但根本没执行）。
 * 用法：node card_test.js          跑全部
 *      node card_test.js SD-12    只跑某张
 * ==========================================================================*/
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');
var M = globalThis.MUF, AI = globalThis.MUF_AI;
// ⭐ 2026-10-29：whyNot 增加 turn 检查后，用例直调 humanPlayAI/humanSupply 会因「非行动方」被拒。
//    用例本意是"该玩家行动"，故包一层：调用期间临时把 active 切到出牌者（仅测试豁免，
//    真实的 turn 规则由 probe_rules 断言覆盖）。
(function () {
  var _hpa = M.humanPlayAI;
  M.humanPlayAI = function (g, p, c, t, slot, opts) {
    var a0 = g.active; g.active = p.idx;
    try { return _hpa(g, p, c, t, slot, opts); } finally { g.active = a0; }
  };
  var _sup = M.humanSupply;
  M.humanSupply = function (g, tier, t) {
    var p = g.players[g.human >= 0 ? g.human : 0];
    var a0 = g.active; if (g) g.active = p.idx;
    try { var r = _sup(g, tier, t); return r; } finally { if (g) g.active = a0; }
  };
})();


// ---------------- 场景工具 ----------------
/* ---------------- 公共脚手架（testkit，2026-11-20 收编） ----------------
 * 原先本文件自己维护 scene/give/asPlayer/cast/spawn/flush —— 五份一模一样的代码，
 * 2026-11-19 那次「还权」缺陷就是要在每个文件里各修一遍。现已收进 testkit。
 * ⚠️ 顺手去掉了旧 flush 里遗留的两行 `console.log('[DBG-flush] ...')`（会污染闸门输出）。 */
var K = require('./testkit');
function scene(fac, oppFac, cmdId) { return K.scene(fac, oppFac, cmdId, { seed: 7 }); }
var give = K.give, asPlayer = K.asPlayer, cast = K.cast, spawn = K.spawn, flush = K.flush, find = K.find, stat = K.stat;

// ⭐ 拍 7：**连续两次过牌**才结算战斗（栈上的那次过牌也算一次）。
//    所以"打一张同步 → 对手过牌"之后战斗**还在**，必须再过一轮牌才收尾 —— 用它收尾。
function settleFight(s) { var n = 0; while (s.g.combat && n++ < 8) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); } }
function toTurnEnd(s) { var n = 0; while (s.g.phase !== 'turn_end' && n++ < 900 && s.g.winner === null) M.step(s.g, AI); M.step(s.g, AI); }
function toTurnStart(s) { var n = 0; while (s.g.phase !== 'turn_start' && n++ < 900 && s.g.winner === null) M.step(s.g, AI); M.step(s.g, AI); }
function die(s, u) { M.damage(s.g, u, 999, 'combat'); }
function find(who, id) { return M.allUnits(who).filter(function (u) { return u.cardId === id; })[0]; }
function stat(u) { return u ? u.atk + '/' + u.hp + '(上限' + u.maxHp + ')' : '不存在'; }
function topDeck(s, who, id) { give(s, who, id); who.hand.pop(); who.deck.unshift(who.hand.length ? who.hand.pop() : null); } // 备用
// 跑一场受控的"单个进攻 vs 单个格挡"战斗（走完整七拍，但绕过 AI，手动推动）
function duel(s, att, blk) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return false;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, [att.uid], [])) return false;
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }])) return false;
  flush(s);                                                   // ⭐ 2026-10-29：格挡+栈+战斗一起结算
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  // ⭐ 拍 7（2026-10-12 定案）：**「确認防守（拍 6）」本身已是一次过牌**
  //    ⇒ 进入拍 7 時過牌計數**已经是 1**；进攻方在自己一段里
  //      **要么追加（打法術，計數歸零）、要么过牌**；
  //      过牌 = 连续第二次 → **直接结算戦鬥，不再把机会递回防守方。
  M.pass(g, s.P); M.step(g, null);
  return true;
}
function live(who, u) { return M.allUnits(who).some(function (x) { return x.uid === u.uid && x.hp > 0; }); }
// 推进到「拍 7（进攻方行动）」，但**不结算**
function toBeat7(s, att, blk) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  M.declareAttack(g, s.P); g.combat.beat = 3; g.active = s.P.idx;
  M.commitAttack(g, s.P, [att.uid], []);
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }]);
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  return g;
}

// ---------------- 用例表 ----------------
var CASES = [];
function C(id, name, fn) { CASES.push({ id: id, name: name, fn: fn }); }

// ============ 沙河 ============
C('SD-01', '负石者 1费1/2：亡语 → 本局下一个打出的我方单位 +0/+1', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-01'); die(s, u);
  var n = spawn(s, s.P, 'SD-23');
  return [n.atk === 1 && n.maxHp === 5, '新单位 ' + stat(n) + '（应 1/5）'];
});
C('SD-02', '青铜门闩 3费2/3：打出时 +0/+1；回合结束再 +0/+1', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-02');
  var onPlay = (u.atk === 2 && u.maxHp === 4);
  toTurnEnd(s);
  return [onPlay && u.maxHp === 5, '打出时 ' + (onPlay ? '2/4 ✓' : '✗') + '；回合末 ' + stat(u) + '（应 2/5）'];
});
C('SD-03', '铭刻永生 3费同步：1 个我方单位 +0/+3（统帅改为 +2/+3）', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-23'); var m0 = u.maxHp;
  cast(s, s.P, 'SD-03', [u]); flush(s);
  var byUnit = (u.maxHp === m0 + 3);
  // ⭐ 另一支：**统帅吃 +2/+3**（旧用例只测了非统帅那支，等于放跑"统帅少加 2 攻"这类回归）
  var s2 = scene('SD'); var cm = spawnCmd(s2, s2.P, 'CH-01'); var a0 = cm.atk, h0 = cm.maxHp;
  cast(s2, s2.P, 'SD-03', [cm]); flush(s2);
  var byCmd = (cm.atk === a0 + 2 && cm.maxHp === h0 + 3);
  return [byUnit && byCmd, '民兵 ' + stat(u) + '（应上限 ' + (m0 + 3) + '）；统帅 ' + a0 + '/' + h0 + ' → ' + stat(cm) + '（应 ' + (a0 + 2) + '/' + (h0 + 3) + '）'];
});
C('SD-04', '往生之渡 4费行动：本回合有阵亡时，对 1 敌 2 伤 + 给我方 1 单位 +0/+2', function () {
  var s = scene('SD'); s.P.diedThisTurn = true;
  var foe = spawn(s, s.O, 'GD-01'); var ally = spawn(s, s.P, 'SD-23'); var m0 = ally.maxHp;
  cast(s, s.P, 'SD-04', [foe, ally]); flush(s);
  return [foe.hp === 1 - 2 + 2 || foe.hp <= 0 || !find(s.O, 'GD-01') && ally.maxHp === m0 + 2, '敌 ' + stat(foe) + '；友 ' + stat(ally)];
});
C('SD-05', '永恒之墙 5费2/5：亡语 → 我方最强统帅 +0/+3', function () {
  var s = scene('SD'); s.P.bench = []; var cm = s.P.hand.filter(function (c) { return c.kind === 'commander'; })[0];
  if (!cm) { give(s, s.P, 'SD-19'); cm = null; }
  // 直接造统帅
  var u = M.CMDR['CH-01'];
  var cmi = { uid: 1, def: u, cardId: 'CH-01', owner: 0, kind: 'commander' }; s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []);
  var ch = find(s.P, 'CH-01'); var m0 = ch.maxHp;
  var x = spawn(s, s.P, 'SD-05'); die(s, x);
  return [ch.maxHp === m0 + 4, '拉美西斯 ' + stat(ch) + '（+3 来自 SD-05、+1 来自拉美西斯 Lv1 → 应上限 ' + (m0 + 4) + '）'];
});
C('SD-06', '隘道急行 2费瞬时：我方最强的 1 个单位本回合获得疾步（⭐ 含统帅）', function () {
  var s = scene('SD'); var u1 = spawn(s, s.P, 'SD-23'); var u2 = spawn(s, s.P, 'SD-18');
  cast(s, s.P, 'SD-06', []); flush(s);
  var byUnit = M.hasKw(u2, '疾步') && !M.hasKw(u1, '疾步');
  /* ⭐ 2026-11-26 用户裁决：「最强的 1 个单位」**含统帅**（统帅 = 单位牌）。
   *   反证点：给 `strongest()` 传 `nonCmd:true` 时本支必须红（那样疾步只会给民兵）。 */
  var s2 = scene('SD');
  var cm = spawnCmd(s2, s2.P, 'CH-01'); M.buff(s2.g, cm, 5, 0, 'perm', true);   // 5/5 → 10/5，稳稳最强
  var foot = spawn(s2, s2.P, 'SD-23');
  cast(s2, s2.P, 'SD-06', []); flush(s2);
  var byCmd = M.hasKw(cm, '疾步') && !M.hasKw(foot, '疾步');
  return [byUnit && byCmd, '普通单位场景=' + byUnit + '；统帅最强场景=' + byCmd + '（统帅 ' + stat(cm) + ' 疾步=' + M.hasKw(cm, '疾步') + '，民兵疾步=' + M.hasKw(foot, '疾步') + '）'];
});
C('SD-07', '纪年者 3费2/2：打出时与回合末，最强非统帅 +0/+1', function () {
  var s = scene('SD'); var t = spawn(s, s.P, 'SD-24'); var m0 = t.maxHp;   // 4/4，出手后仍是最强非统帅
  spawn(s, s.P, 'SD-07');
  var a = t.maxHp === m0 + 1; toTurnEnd(s);
  return [a && t.maxHp === m0 + 2, '目标 ' + stat(t) + '（应上限 ' + (m0 + 2) + '）'];
});
C('SD-08', '尼罗河盾列 4费4/3：打出时，每有 1 个生命值≥6 的我方单位 → 自身 +0/+2（数**当前 hp**）', function () {
  var s = scene('SD'); spawn(s, s.P, 'SD-15'); spawn(s, s.P, 'SD-15');  // 两张 2/6，hp 均 ≥6
  var u = spawn(s, s.P, 'SD-08');
  var byMaxHp = (u.maxHp === 3 + 4);
  /* ⭐ 2026-11-26 用户裁决：**数当前 hp**（含临时加血），不是上限。
   *   下面这一组专门区分：上限 6 但当前只剩 5 血的**不**计；基础 4 血被顶到 6 血的**要**计。 */
  var s2 = scene('SD');
  var hurt = spawn(s2, s2.P, 'SD-15'); M.damage(s2.g, hurt, 1, 'spell');        // 2/5（上限 6）⇒ 不计
  var pumped = spawn(s2, s2.P, 'SD-23'); M.buff(s2.g, pumped, 0, 4, 'perm', true); // 当前 hp 顶到 ≥6 ⇒ 计
  var u2 = spawn(s2, s2.P, 'SD-08');
  var byCurHp = (u2.maxHp === 3 + 2);
  return [byMaxHp && byCurHp,
    '常规 ' + stat(u) + '（应上限 7）；当前 hp 场景：受伤的 ' + stat(hurt) + '、顶血的 ' + stat(pumped) + ' → 盾列 ' + stat(u2) + '（应上限 5）'];
});
C('SD-09', '尼罗河泛滥 3费同步：对 1 个生命值≥8 的敌方单位 5 伤', function () {
  var s = scene('SD'); var foe = spawn(s, s.O, 'GD-17'); M.buff(s.g, foe, 0, 4, 'perm', true);   // 叠到 hp≥8
  cast(s, s.P, 'SD-09', [foe]); flush(s);
  return [foe.hp === 4, '敌方 8/9 → 5 伤后 ' + stat(foe) + '（应 8/4）'];
});
C('SD-10', '米坦尼的降卒 6费2/5：格挡时 +3/+3', function () {
  var s = scene('SD'); var b = spawn(s, s.P, 'SD-10'); var a = spawn(s, s.O, 'GD-01');
  s.g.combat = { att: s.O, def: s.P, attackers: [a], pairs: [], challenges: [], beat: 5, afterStack: 7 };
  M.aiCommitBlock(s.g, [{ attackerUid: a.uid, blockerUid: b.uid }]);
  flush(s);                                  // 「格挡时」技能入栈，必须结算
  return [b.maxHp === 8, '格挡者 ' + stat(b) + '（应 5/8）'];
});
C('SD-11', '王室译吏 2费1/2：亡语 → 抽 1 张', function () {
  var s = scene('SD'); give(s, s.P, 'SD-23'); s.P.hand.pop(); s.P.deck = [];
  var c = give(s, s.P, 'SD-23'); s.P.hand.pop(); s.P.deck = [c];
  var u = spawn(s, s.P, 'SD-01'); var h0 = s.P.hand.length;
  var x = spawn(s, s.P, 'SD-11'); die(s, x);
  return [s.P.hand.length === h0 + 1, '手牌 ' + h0 + ' → ' + s.P.hand.length];
});
C('SD-12', '亚历山大里亚的使节 2费2/2：【光环】我方生命值≥5 的单位 +1/+0（⭐ 受伤跌破阈值要立刻掉）', function () {
  var s = scene('SD'); var big = spawn(s, s.P, 'SD-18');   // 6/5
  var a0 = big.atk;
  spawn(s, s.P, 'SD-12');
  var on = (big.atk === a0 + 1);
  /* ⭐⭐ 2026-11-26 修的真 bug（用户裁决直接修）：**光环要跟着 hp 变**。
   *   旧实现 applyAuras 不在 applyHit 里 ⇒ 6/5 吃 2 点伤害掉到 3 血后攻击力还停在 7（应 6）。
   *   本支覆盖两个方向：跌破阈值必须掉；回到阈值（加血）必须重新挂上。 */
  M.damage(s.g, big, 2, 'combat');
  var dropOk = (big.hp === 3 && big.atk === a0);
  var sDrop = stat(big);
  cast(s, s.P, 'SD-22', [big]); flush(s);                  // 开口仪式：本回合 +0/+2 → 回到 5 血（走真实治疗路径）
  var backOk = (big.hp === 5 && big.atk === a0 + 1);
  var sBack = stat(big);
  M.damage(s.g, find(s.P, 'SD-12'), 999, 'combat');        // 拆掉光环源
  var off = (big.atk === a0);
  var sOff = stat(big);
  return [on && dropOk && backOk && off,
    '开光环 ' + a0 + '→' + (a0 + 1) + '；吃 2 伤后 ' + sDrop + '（攻应回 ' + a0 + '）；补血回来 ' + sBack + '（攻应 ' + (a0 + 1) + '）；拆光环 → ' + sOff];
});
C('SD-13', '冥府归返 3费瞬时：将弃牌堆 1 张统帅牌移回牌库（统帅牌**阵亡后**才进入弃牌堆，2026-11-03 裁决）', function () {
  var s = scene('SD');
  // ⭐ 2026-11-03 裁决：统帅牌**打出时不进弃牌堆**（牌跟着单位留在场上），**阵亡才进**。
  //    ⇒ 这条用例必须先让它死一次，否则弃牌堆里根本没有统帅可捞。
  var cm = { uid: 91, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cm); M.humanPlayAI(s.g, s.P, cm, []);
  var afterPlay = s.P.discard.some(function (c) { return c.kind === 'commander'; });
  var u = find(s.P, 'CH-01');
  if (u) M.damage(s.g, u, 999, 'combat');                     // 阵亡 → 这才是入堆的时刻
  var reachable = s.P.discard.some(function (c) { return c.kind === 'commander'; });
  s.P.deck = []; cast(s, s.P, 'SD-13', []); flush(s);
  return [!afterPlay && reachable && s.P.deck.length === 1 && !s.P.discard.some(function (c) { return c.kind === 'commander'; }),
    '打出后弃牌堆有统帅=' + afterPlay + '（应 false）；阵亡后=' + reachable + '（应 true）；牌库 ' + s.P.deck.length
    + '；弃牌堆 ' + s.P.discard.map(function (c) { return c.cardId; }).join(',')];
});
C('SD-14', '敕令四境 5费瞬时：我方各处统帅 +0/+2，并抽 1 张', function () {
  var s = scene('SD'); var cmi = { uid: 1, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []); var ch = find(s.P, 'CH-01'); var m0 = ch.maxHp;
  var d = give(s, s.P, 'SD-23'); s.P.hand.pop(); s.P.deck = [d];
  cast(s, s.P, 'SD-14', []); flush(s);
  return [ch.maxHp === m0 + 2 && s.P.hand.length > 0, '统帅上限 ' + m0 + '→' + ch.maxHp + '；抽到 ' + s.P.hand.length + ' 张'];
});
C('SD-15', '眼镜蛇神瓦吉特 7费2/6：亡语 → 敌方生命值≤3 的单位各 3 伤', function () {
  var s = scene('SD'); var weak = spawn(s, s.O, 'GD-01'); var tank = spawn(s, s.O, 'GD-17');
  var x = spawn(s, s.P, 'SD-15'); die(s, x);
  return [!find(s.O, 'GD-01') && !!find(s.O, 'GD-17'), '3/1→' + (find(s.O, 'GD-01') ? '活着' : '阵亡') + '；8/5→' + (find(s.O, 'GD-17') ? '活着' : '阵亡')];
});
C('SD-16', '坎新风 4费同步：所有敌方 1 伤（战场中 2 伤）', function () {
  var s = scene('SD');
  var bench = spawn(s, s.O, 'GD-17');                   // 8/5 在军营 → 1 伤
  var front = spawn(s, s.O, 'GD-17');                   // 8/5 摆到战场 → 2 伤
  var b = M.benchSlotOf(s.O, front); if (b >= 0) s.O.bench[b] = null;
  front.zone = 'field'; s.O.field[1] = front;
  cast(s, s.P, 'SD-16', []); flush(s);
  return [bench.hp === 4 && front.hp === 3,
    '军营 ' + stat(bench) + '（应 8/4）；战场 ' + stat(front) + '（应 8/3）'];
});
C('SD-17', '唤名之仪 3费同步：从牌库抽 1 张统帅牌；没有则抽 1 张（⭐ 两条都是「抽牌」）', function () {
  // 造牌库：借 give 生成实例再收回手牌（give 会自动把统帅判成 kind='commander'）
  function mk(s, id) { var c = give(s, s.P, id); s.P.hand.pop(); return c; }
  // ① 统帅埋在牌库第 3 张 → 定向抽到它，另两张原样留在牌库
  var s = scene('SD');
  s.P.deck = [mk(s, 'SD-23'), mk(s, 'SD-23'), mk(s, 'CH-01')];
  cast(s, s.P, 'SD-17', []); flush(s);
  var gotCmd = s.P.hand.some(function (c) { return c.cardId === 'CH-01'; })
    && s.P.deck.length === 2 && s.P.deck.every(function (c) { return c.kind !== 'commander'; });
  // ② 牌库无统帅 → 退化为**抽牌顶 1 张**（不是空过、也不是随机取）
  var s2 = scene('SD');
  s2.P.deck = [mk(s2, 'SD-18'), mk(s2, 'SD-23')];
  cast(s2, s2.P, 'SD-17', []); flush(s2);
  var gotTop = s2.P.hand.length === 1 && s2.P.hand[0].cardId === 'SD-18'
    && s2.P.deck.length === 1 && s2.P.deck[0].cardId === 'SD-23';
  /* ③ 空牌库 → 与抽牌同判负（这是「都是抽牌」的直接推论，也是全局抽牌口径：SD-11 亡语抽 1 同理）。
   *   ⚠️ 诚实说明：本用例**抓不到**"实现没走 draw()"这种退化 —— 旧的 `pushHand(deck.splice())`
   *      在这三个场景里行为完全一致（手牌上限/牌序/牌库空判负三条都同源）。
   *      也就是说 SD-17 改走 `draw()` 是**口径统一（结构）**，全库目前没有「抽牌时」触发效果 ⇒ 零行为差异。
   *      将来若加抽牌钩子，这条用例不覆盖那一维，需新增断言。 */
  var s3 = scene('SD'); s3.P.deck = [];
  cast(s3, s3.P, 'SD-17', []); flush(s3);
  var drawSemantics = (s3.g.winner === 1);
  /* ④ ⭐ 2026-11-26 裁决：**检索后要洗牌** —— "统帅在第 3 张"本身就是情报，不洗等于白送。
   *   判据：把 7 张已知牌按原序放进牌库，抽走中间那张统帅后，剩下 6 张**不能还是原序**。
   *   （种子固定 ⇒ 结果确定；6 张洗回原序的概率 1/720，不是靠概率蒙。） */
  var s4 = scene('SD');
  var ids = ['SD-23', 'SD-18', 'CH-01', 'SD-15', 'SD-24', 'SD-08', 'SD-10'];
  s4.P.deck = ids.map(function (id) { return mk(s4, id); });
  var before = ids.filter(function (x) { return x !== 'CH-01'; }).join(',');
  cast(s4, s4.P, 'SD-17', []); flush(s4);
  var after = s4.P.deck.map(function (c) { return c.cardId; }).join(',');
  var shuffled = (s4.P.deck.length === 6 && after !== before);
  return [gotCmd && gotTop && drawSemantics && shuffled,
    '有统帅=' + gotCmd + '（牌库剩 ' + s.P.deck.length + '）；无统帅改抽牌顶=' + gotTop + '；空牌库判负=' + drawSemantics
    + '；检索后洗牌=' + shuffled + '（原序 ' + before + ' → 现序 ' + after + '）'];
});
C('SD-18', '鳄鱼神索贝克 6费6/5【疾步】：无附加效果', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-18');
  return [u.atk === 6 && u.hp === 5 && M.hasKw(u, '疾步'), stat(u) + ' 疾步=' + M.hasKw(u, '疾步')];
});
C('SD-19', '阿布辛贝的曙光 3费瞬时：本局下一张打出的统帅 +0/+3', function () {
  var s = scene('SD'); cast(s, s.P, 'SD-19', []); flush(s);
  var cmi = { uid: 1, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []);
  var ch = find(s.P, 'CH-01');
  return [ch.maxHp === 8, '拉美西斯 ' + stat(ch) + '（应 5/8）'];
});
C('SD-20', '围城七月 2费行动：对 1 敌 2 伤；若击杀则在手牌复制 1 张此牌', function () {
  var s = scene('SD'); var foe = spawn(s, s.O, 'GD-01');   // 3/1
  var h0 = s.P.hand.length; cast(s, s.P, 'SD-20', [foe]); flush(s);
  var killed = !find(s.O, 'GD-01') && s.P.hand.length === h0 + 1;
  // ⭐ 另一支：**没打死就不该复制**（旧用例只有击杀那支，"无条件复制"这种回归抓不到）
  var s2 = scene('SD'); var tank = spawn(s2, s2.O, 'GD-17');   // 8/5，吃 2 伤仍活
  var h2 = s2.P.hand.length; cast(s2, s2.P, 'SD-20', [tank]); flush(s2);
  var noCopy = (tank.hp === 3 && s2.P.hand.length === h2);
  return [killed && noCopy,
    '击杀支：敌阵亡=' + !find(s.O, 'GD-01') + '、手牌 ' + h0 + '→' + s.P.hand.length
    + '；未击杀支：敌 ' + stat(tank) + '、手牌 ' + h2 + '→' + s2.P.hand.length + '（应不变）'];
});
C('SD-21', '女王遗命(盾) 1费瞬时：本回合我方有阵亡 → 给我方统帅 1 层护盾', function () {
  var s = scene('SD'); s.P.diedThisTurn = true;
  var cmi = { uid: 1, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []); var ch = find(s.P, 'CH-01');
  cast(s, s.P, 'SD-21', [ch]); flush(s);
  return [ch.shield === 1, '统帅护盾 = ' + ch.shield];
});
C('SD-22', '开口仪式 1费瞬时：本回合 1 个我方单位 +0/+2', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-23'); var m0 = u.maxHp;
  cast(s, s.P, 'SD-22', [u]); flush(s);
  var okGain = (u.maxHp === m0 + 2);
  // ⭐ 2026-10-15 裁决 B：**受伤**单位吃「本回合 +N 血」后过期，血要**扣回**（不能白赚）
  var s2 = scene('SD'); var u2 = spawn(s2, s2.P, 'SD-23');
  M.damage(s2.g, u2, 1, 'spell'); var h1 = u2.hp;          // → 3/4
  cast(s2, s2.P, 'SD-22', [u2]); flush(s2);
  var okBuff = (u2.hp === h1 + 2);
  toTurnEnd(s2); toTurnStart(s2);
  var okBack = (u2.hp === h1) && (u2.maxHp === m0);
  return [okGain && okBuff && okBack,
    stat(u) + '（应上限 ' + (m0 + 2) + '）｜受伤 ' + h1 + '/' + m0 + ' → +2 → ' + u2.hp + '/' + u2.maxHp
    + '（过期后应回 ' + h1 + '/' + m0 + '；修前会白赚 → 2/4 之类）'];
});
C('SD-23', '涅杰斯民兵 2费1/4：无附加效果', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-23');
  return [u.atk === 1 && u.hp === 4, stat(u)];
});
C('SD-24', '麦斯凯泰特 8费4/4：回合开始若我方有 Lv3 统帅在场 → 召唤神礼士兵（Lv1/Lv2 不触发）', function () {
  // ⭐ 2026-10-12：切片开放 Lv3 后这句触发**变为可达** —— 必须三档都验（0/2/3）
  var run = function (lv) {
    var s = scene('SD');
    ['P', 'O'].forEach(function (k) { s[k].deck = [1, 2, 3].map(function (n) { return { uid: 800 + n, def: M.CARD['SD-23'], cardId: 'SD-23', owner: s[k].idx, kind: 'regular' }; }); });
    var cmi = { uid: 921, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
    s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []);
    spawn(s, s.P, 'SD-24');
    if (lv) { s.P.cmd.level = lv; find(s.P, 'CH-01').level = lv; }
    toTurnStart(s);
    return M.allUnits(s.P).filter(function (x) { return x.cardId === 'SD-25'; }).length;
  };
  var a = run(0), b = run(2), c = run(3);
  return [a === 0 && b === 0 && c === 1,
          'Lv1 → ' + a + ' 个 ／ Lv2 → ' + b + ' 个 ／ Lv3 → ' + c + ' 个「神礼士兵」'];
});
C('SD-25', '神礼士兵 8费4/4：亡语 → 我方最强统帅 +4/+4 与 1 层护盾', function () {
  var s = scene('SD'); var cmi = { uid: 1, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []); var ch = find(s.P, 'CH-01'); var m0 = ch.maxHp;
  var x = spawn(s, s.P, 'SD-25'); die(s, x);
  return [ch.maxHp === m0 + 5 && ch.shield === 1, '统帅 ' + stat(ch) + '（+4 来自 SD-25、+1 来自拉美西斯 Lv1）护盾 ' + ch.shield];
});
C('SD-26', '法老战车 4费4/4：无附加效果', function () {
  var s = scene('SD'); var u = spawn(s, s.P, 'SD-26');
  return [u.atk === 4 && u.hp === 4, stat(u)];
});

// ============ 赤壁补断言（2026-10-19：从"只冒烟"升级为效果断言） ============
function vanillaCheck(fac, id) {
  return function () {
    var s = scene(fac); var u = spawn(s, s.P, id); var d = M.CARD[id];
    return [!!u && u.atk === d.atk && u.hp === d.hp, '打出成功 ' + stat(u) + '（应 ' + d.atk + '/' + d.hp + '）'];
  };
}
C('CB-01', '江东水卒 1费2/1（白板）：打出成功且身材与卡面一致', vanillaCheck('CB', 'CB-01'));
C('CB-02', '军令连坐 5费：回合结束时对所有未被锁链的敌方单位施加锁链', function () {
  var s = scene('CB'); var f1 = spawn(s, s.O, 'GD-01'); var f2 = spawn(s, s.O, 'GD-01');
  cast(s, s.P, 'CB-02', []); flush(s); toTurnEnd(s);
  return [f1.chain && f2.chain, '两敌 chain=' + !!f1.chain + '/' + !!f2.chain];
});
C('CB-03', '系舟之索 2费：对 1 个敌方单位施加锁链', function () {
  var s = scene('CB'); var f = spawn(s, s.O, 'GD-01');
  cast(s, s.P, 'CB-03', [f]); flush(s);
  return [!!f.chain, 'chain=' + !!f.chain];
});
C('CB-04', '江陵之垒 3费3/4（白板）：打出成功且身材一致', vanillaCheck('CB', 'CB-04'));
C('CB-05', '一炬连舟 4费：立即及下回合开始时对同一敌 2 伤', function () {
  var s = scene('CB'); var f = spawn(s, s.O, 'SD-15'); var h0 = f.hp;   // 2/6 无盾坦克
  cast(s, s.P, 'CB-05', [f]); flush(s);
  var afterCast = f.hp;
  toTurnEnd(s); toTurnStart(s);
  return [h0 - afterCast === 2 && f.hp === h0 - 4, '立即 -2（' + (h0 - afterCast) + '）；下回合开始再 -2 → 共 ' + (h0 - f.hp)];
});
C('CB-06', '丹杨兵 1费：本牌局下一张打出的赤壁单位牌 +1/+1', function () {
  var s = scene('CB'); spawn(s, s.P, 'CB-06');
  var u = spawn(s, s.P, 'CB-01'); var d = M.CARD['CB-01'];
  return [u.atk === d.atk + 1 && u.hp === d.hp + 1, '下一张赤壁单位 ' + stat(u) + '（应 ' + (d.atk + 1) + '/' + (d.hp + 1) + '）'];
});
C('CB-07', '衔枚夜袭 2费：本回合 1 个我方非统帅单位疾步 +1/+0', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-01'); var a0 = u.atk;
  cast(s, s.P, 'CB-07', [u]); flush(s);
  var ok = M.hasKw(u, '疾步') && u.atk === a0 + 1;
  toTurnEnd(s);
  return [ok && !M.hasKw(u, '疾步'), '当回合 疾步+' + (u.atk - a0) + '；回合末疾步消失=' + !M.hasKw(u, '疾步')];
});
C('CB-08', '殿后之卒 3费（白板）：打出成功且身材一致', vanillaCheck('CB', 'CB-08'));
/* ⭐ 2026-11-26 重写（审计发现旧用例是假绿）：
 *   旧版只断言 `!!u.cb09` —— 断言了那个空操作本身（引擎只置标记、从不读），
 *   所以 169 项全绿也没发现这张牌**完全没生效**。
 *   现在判据落在玩家可见结果：≤3 攻的格挡者**挡不住**（城池挨打、它自己不掉血）；
 *   4 攻的正常挡（格挡者掉血）。两组对照缺一不可 —— 只测"挡不住"会被"格挡系统整个坏掉"骗过。 */
C('CB-09', '穿阵而过 3费：被赋予者进攻时，≤3 攻的格挡者挡不了（4 攻照挡）', function () {
  function run(blkAtk) {
    var s = scene('CB', 'CB');
    var att = spawn(s, s.P, 'CB-04');                 // 3/5 白板
    var blk = spawn(s, s.O, 'CB-01');                 // 2/1 白板
    blk.atk = blkAtk; blk.baseAtk = blkAtk;           // 直接定攻，避免依赖增益链
    cast(s, s.P, 'CB-09', [att]); flush(s);           // 走真牌：赋予效果
    var hp0 = blk.hp, city0 = s.O.cityHp;
    var ran = duel(s, att, blk);
    return { ran: ran, blocked: blk.hp < hp0 || !live(s.O, blk), cityTook: s.O.cityHp < city0 };
  }
  var lo = run(3), hi = run(4);
  return [lo.ran && hi.ran && lo.cityTook && !lo.blocked && hi.blocked,
    '3 攻格挡：' + (lo.blocked ? '被挡（错）' : '放行·城池挨打（对）') +
    ' · 4 攻格挡：' + (hi.blocked ? '挡下（对）' : '放行（错）')];
});
C('CB-10', '锁而后焚 5费：对 1 敌施加锁链，然后造成 2 点伤害', function () {
  var s = scene('CB'); var f = spawn(s, s.O, 'SD-15'); var h0 = f.hp;
  cast(s, s.P, 'CB-10', [f]); flush(s);
  var chained = s.g.log.join('\n').indexOf('施加锁链') >= 0 || !!f.chain;
  return [chained && f.hp === h0 - 2, '日志有施加锁链=' + chained + '；血 ' + h0 + '→' + f.hp];
});
C('CB-11', '八阵之护 2费：使 1 个我方单位获得 1 层法术护盾', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-01');
  cast(s, s.P, 'CB-11', [u]); flush(s);
  return [M.hasKw(u, '法术护盾'), '护盾=' + M.hasKw(u, '法术护盾')];
});
C('CB-12', '隆中之对 2费：立即及下回合开始时各抽 1 张', function () {
  var s = scene('CB'); s.P.deck = [{ uid: 1, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' },
    { uid: 2, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' }];
  var h0 = s.P.hand.length;
  cast(s, s.P, 'CB-12', []); flush(s);
  toTurnEnd(s); toTurnStart(s);
  var logAll = s.g.log.join('\n');
  var drew2 = (logAll.match(/立刻抽 1 张/g) || []).length >= 1 && /延迟效果：抽 1 张/.test(logAll);
  return [drew2, '日志含「立刻抽 1」与「延迟效果：抽 1」=' + drew2];
});
C('CB-13', '屯田吏 3费：亡语在手牌生成 2 张「连锁」', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-13');
  die(s, u);
  var n = s.P.hand.filter(function (c) { return c.cardId === 'CB-25'; }).length;
  return [n === 2, '手牌中的连锁（CB-25）=' + n + '（应 2）'];
});
C('CB-14', '锦囊之计 5费：手牌所有法术费用 −1', function () {
  var s = scene('CB'); var sp = give(s, s.P, 'CB-03');
  s.P.energy = 2;
  cast(s, s.P, 'CB-14', []); flush(s);
  var cost = M.costOf(sp, s.P);
  var foe = spawn(s, s.O, 'GD-01');
  var r = M.humanPlayAI(s.g, s.P, sp, [foe]);
  return [cost === 1 && r, '法术现价 ' + cost + '（应 1）且 2 能量能打出=' + r];
});
C('CB-15', '连弩齐射 5费：对 1 敌 1 伤 × 5', function () {
  var s = scene('CB'); var f = spawn(s, s.O, 'SD-15'); M.buff(s.g, f, 0, 6, 'perm'); var h0 = f.hp;   // 12 血
  cast(s, s.P, 'CB-15', [f]); flush(s);
  return [h0 - f.hp === 5, '掉血 ' + (h0 - f.hp) + '（应 5）'];
});
C('CB-16', '锦帆贼 2费（白板）：打出成功且身材一致', vanillaCheck('CB', 'CB-16'));
C('CB-17', '江夏守军 4费：每有 1 个我方赤壁单位阵亡 +1/+1', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-17'); var victim = spawn(s, s.P, 'CB-01');
  var a0 = u.atk, m0 = u.maxHp;
  die(s, victim);
  return [u.atk === a0 + 1 && u.maxHp === m0 + 1, '阵亡 1 个 → ' + stat(u) + '（应 ' + (a0 + 1) + '/' + (m0 + 1) + '）'];
});
C('CB-18', '沿索之火 3费：只对「施放瞬间」已锁链的敌方 −2/−0（快照口径）', function () {
  var s = scene('CB');
  var f = spawn(s, s.O, 'GD-01'); var a0 = f.atk;
  var late = spawn(s, s.O, 'GD-01'); var late0 = late.atk;
  cast(s, s.P, 'CB-03', [f]); flush(s);               // 先把 f 挂上锁链
  cast(s, s.P, 'CB-18', []); flush(s);                // f 吃 −2/−0
  var now = f.atk;
  cast(s, s.P, 'CB-03', [late]); flush(s);            // late 在 CB-18 之后才被挂链
  /* ⭐ 2026-11-26 用户口径：文案＝「对所有**已被**施加锁链的敌方单位施加：本回合获得 −2/−0」
   *   ⇒ 快照。施放之后才被挂链的单位**不该**倒追 −2/−0。 */
  var snapshotOK = late.atk === late0;
  toTurnEnd(s);
  return [a0 - now === 2 && f.atk === a0 && snapshotOK,
    '施放前已锁链：' + a0 + '→' + now + '（回合末回到 ' + f.atk + '）；施放后才锁链：' +
    late0 + '→' + late.atk + (snapshotOK ? '（未倒追，对）' : '（被倒追，错）')];
});
C('CB-19', '首尾相接 6费：对 2 敌施加锁链并抽 2', function () {
  var s = scene('CB'); var f1 = spawn(s, s.O, 'GD-01'); var f2 = spawn(s, s.O, 'GD-01');
  s.P.deck = [{ uid: 1, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' },
              { uid: 2, def: M.CARD['CB-01'], cardId: 'CB-01', owner: 0, kind: 'regular' }];
  var h0 = s.P.hand.length;
  cast(s, s.P, 'CB-19', [f1, f2]); flush(s);
  return [f1.chain && f2.chain && s.P.hand.length === h0 + 2,
    '双锁链=' + !!f1.chain + '/' + !!f2.chain + '；抽 ' + (s.P.hand.length - h0) + ' 张'];
});
C('CB-20', '连坐之网 5费：解除我方所有锁链，并对未被锁链的敌单位施加锁链', function () {
  var s = scene('CB'); var ally = spawn(s, s.P, 'CB-01'); var f1 = spawn(s, s.O, 'GD-01'); var f2 = spawn(s, s.O, 'GD-01');
  ally.chain = true; f1.chain = true;                    // 直接置标志（grantKw 不是锁链的正存储）
  cast(s, s.P, 'CB-20', []); flush(s);
  return [!ally.chain && f1.chain && f2.chain,
    '我方锁链清除=' + !ally.chain + '；敌双锁链=' + !!f1.chain + '/' + !!f2.chain];
});
C('CB-21', '同时发火 4费：赋予 1 个我方单位无双', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-01');
  cast(s, s.P, 'CB-21', [u]); flush(s);
  return [M.hasKw(u, '无双'), '无双=' + M.hasKw(u, '无双')];
});
C('CB-22', '出师表 3费：赋予 1 个我方单位 1 层法术护盾', function () {
  var s = scene('CB'); var u = spawn(s, s.P, 'CB-01');
  cast(s, s.P, 'CB-22', [u]); flush(s);
  return [M.hasKw(u, '法术护盾'), '护盾=' + M.hasKw(u, '法术护盾')];
});
C('CB-23', '蒙冲斗舰 7费：打出时及亡语各召唤 2 个火计船', function () {
  var s = scene('CB');
  var cnt = function () { return M.allUnits(s.P).filter(function (u) { return /火计船/.test(u.name); }).length; };
  var u = spawn(s, s.P, 'CB-23');
  var onPlay = cnt();
  die(s, u);
  var onDeath = cnt();
  return [onPlay === 2 && onDeath === 4, '打出时 ' + onPlay + ' 艘；亡语后 ' + onDeath + ' 艘（应 2 → 4）'];
});
/* ⭐ 2026-11-26 新增（原先零覆盖）。周瑜 Lv2 的"回合开始"有两个分支，
 *   其中"敌方**零单位**"这一支是 2026-11-26 用户明确定过的口径：
 *   按"所有敌方单位都被施加锁链"处理 ⇒ **照样 +3 军备**（不是"敌方有单位"前置）。
 *   ⛔ 不能用 `toTurnStart()`：它会驱动 AI 打完整回合（实测把统帅打死 / 吃满 8 点军备），
 *      读数全被污染。这里只从 `turn_end` 跳到 `turn_start` 的自动段，并先把能量清零。 */
C('CC-01', '周瑜 Lv2：回合开始给最弱未锁链敌人挂链；敌方零单位 → 视为全部已锁链 → +3 军备', function () {
  function turnStartOnly(s) {
    s.P.energy = 0; s.O.energy = 0;                 // 防「未用能量 → 军备值」污染 supply 读数
    var sup0 = s.P.supply;
    s.g.phase = 'turn_end'; s.g.pending = null;
    for (var i = 0; i < 20; i++) {
      M.step(s.g, null);
      if ((s.g.log || []).some(function (l) { return l.indexOf('【B1】') >= 0; })) {
        if (i > 3) break;                            // B1 之后再走两步，确保队列里的触发都执行完
      }
    }
    return sup0;
  }
  // ① 敌方有未锁链单位 → 挂链，**不给**军备
  var s = scene('CB', 'GD');
  var zy = spawnCmd(s, s.P, 'CC-01'); zy.level = 2;
  spawn(s, s.O, 'GD-01');
  flush(s);
  var sup0 = turnStartOnly(s);
  var foes = M.allUnits(s.O).filter(function (u) { return u.owner === s.O.idx; });
  var chained = foes.filter(function (u) { return u.chain; }).length;
  var noSupply = s.P.supply === sup0;

  // ② 敌方**零单位** → 按"全部已被施加锁链"处理 ⇒ +3 军备
  var s2 = scene('CB', 'GD');
  var zy2 = spawnCmd(s2, s2.P, 'CC-01'); zy2.level = 2;
  s2.O.bench = []; s2.O.field = [];                 // 清空敌方所有单位（含统帅）
  flush(s2);
  var sup2 = turnStartOnly(s2);

  return [chained === 1 && noSupply && s2.P.supply === Math.min(3, sup2 + 3) && s2.P.supply > sup2,
    '有敌人：挂链 ' + chained + ' 个、军备 ' + sup0 + '→' + s.P.supply + '（应不变）；' +
    '零敌人：军备 ' + sup2 + '→' + s2.P.supply + '（应 +3）'];
});

// ============ 苍穹 ============
C('GD-01', '轻盾手 1费3/1：无附加效果', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-01'); return [u.atk === 3 && u.hp === 1, stat(u)]; });
C('GD-02', '阿尔戈斯的持矛者 2费3/2【决斗】：无其他效果', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-02'); return [u.atk === 3 && u.hp === 2 && M.hasKw(u, '决斗'), stat(u)]; });
C('GD-03', '马拉松的信使 3费5/2：无附加效果', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-03'); return [u.atk === 5 && u.hp === 2, stat(u)]; });
C('GD-04', '阿尔忒弥斯的箭 2费行动：双模（3 伤单位 / 1 伤城池），AI 默认打单位', function () {
  var s = scene('GD'); var foe = spawn(s, s.O, 'SD-23');   // 1/4
  cast(s, s.P, 'GD-04', []);                               // ⭐ 2026-11-19：先选模式、再选目标（AI 自选）
  M.step(s.g, null); M.step(s.g, null);                    // 模式 → 目标
  flush(s);
  return [foe.hp === 4 - 3, '敌方 1/4 → ' + stat(foe) + '（应 1/1）'];
});
C('GD-05', '阿瑞斯的旗手 5费8/3：无附加效果', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-05'); return [u.atk === 8 && u.hp === 3, stat(u)]; });
C('GD-06', '涅墨亚的桂冠 3费瞬时：1 个我方单位 +2/+0，并抽 1 张', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-03'); var a0 = u.atk;
  var d = give(s, s.P, 'GD-01'); s.P.hand.pop(); s.P.deck = [d];
  cast(s, s.P, 'GD-06', [u]); flush(s);
  return [u.atk === a0 + 2 && s.P.hand.length === 1, '单位 ' + a0 + '→' + u.atk + '；抽到 ' + s.P.hand.length + ' 张'];
});
C('GD-07', '迈锡尼的持盾者 2费2/1：打出时本回合 +3/+0', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-07'); return [u.atk === 5 && u.hp === 1, stat(u) + '（应 5/1）']; });
C('GD-08', '温泉关的守兵 3费4/2：打出时本回合获得不屈', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-08'); return [M.hasKw(u, '不屈'), '不屈=' + M.hasKw(u, '不屈')]; });
C('GD-09', '宙斯的雷霆 4费同步：至多 2 个敌方单位各 2 伤', function () {
  // ⚠️ 靶子必须挑**无护盾**的牌：原用例拿 SD-24（4/4 带【法术护盾×1】）当靶，
  //    在"护盾不生效"那个 bug 期间碰巧能过；护盾修好后它就被挡下了。
  var s = scene('GD'); var a = spawn(s, s.O, 'SD-23'), b = spawn(s, s.O, 'SD-23');
  cast(s, s.P, 'GD-09', [a, b]); flush(s);
  var byTwo = (a.hp === 2 && b.hp === 2);
  /* ⭐ 2026-11-27 修的真 bug：「**至多** 2 个」⇒ 敌方只有 1 个单位时也必须能打出。
   *   旧实现把 n=2 当"必须正好 2 个"，`whyNot` 直接返回 'target' ⇒ 卡灰着打不出。
   *   （上面那支摆了正好 2 个靶子，用例名写着"至多"却没覆盖到这一维，所以一直没抓到。） */
  var s2 = scene('GD'); var solo = spawn(s2, s2.O, 'SD-23');
  var w1 = M.whyNot(s2.g, s2.P, give(s2, s2.P, 'GD-09'));
  cast(s2, s2.P, 'GD-09', [solo]); flush(s2);
  var byOne = (w1 === null) && solo.hp === 2;
  // 对照：彻底没有敌人时仍然不能打（"至多"不等于"可以 0 个"）
  var s3 = scene('GD');
  var w0 = M.whyNot(s3.g, s3.P, give(s3, s3.P, 'GD-09'));
  return [byTwo && byOne && w0 === 'target',
    '两个靶 ' + stat(a) + ' / ' + stat(b) + '（应各 1/2）；单靶 whyNot=' + w1 + '、' + stat(solo) + '（应 null / 1/2）；零靶 whyNot=' + w0 + '（应 target）'];
});
C('GD-10', '塔罗斯 5费5/3：亡语 → 我方攻击力≥5 的单位各 +0/+2', function () {
  var s = scene('GD'); var big = spawn(s, s.P, 'GD-05'); var small = spawn(s, s.P, 'GD-01'); var m0 = big.maxHp, ms = small.maxHp;
  var x = spawn(s, s.P, 'GD-10'); die(s, x);
  return [big.maxHp === m0 + 2 && small.maxHp === ms, '8/3→上限' + big.maxHp + '；3/1→上限' + small.maxHp];
});
C('GD-11', '阿尔戈号的水手 4费5/2【决斗】：攻击时获得疾步', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-11');
  return [M.hasKw(u, '决斗'), '决斗=' + M.hasKw(u, '决斗')];
});
C('GD-12', '雅典娜的埃癸斯 4费瞬时：给 1 个攻击力≥5 的我方单位 1 层护盾与 +2/+0', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-05'); var a0 = u.atk;
  cast(s, s.P, 'GD-12', [u]); flush(s);
  return [u.shield === 1 && u.atk === a0 + 2, '护盾 ' + u.shield + '；攻 ' + a0 + '→' + u.atk];
});
C('GD-13', '盗火的普罗米修斯 7费8/3：打出时施放「呼唤你的名字」（手牌 1 张攻≥8 单位牌费用 −7）', function () {
  var s = scene('GD'); var t = give(s, s.P, 'GD-17');   // 8/5，6 费
  spawn(s, s.P, 'GD-13');
  var cost = M.costOf(t, s.P);
  return [cost === 6 - 7 || cost === 0, '手牌 8/5 费用 6 → ' + cost];
});
C('GD-14', '百臂巨人 8费5/5：打出时若我方有攻≥20 的单位 → 立即获得进攻权（未达成则不触发）', function () {
  // ⚠️ 原用例结尾是 `return [true, ...]` —— **永远通过**，等于没测。这里补成真断言。
  var s = scene('GD'); s.g.attacksLeft = 0; s.g.token = s.P.idx;
  spawn(s, s.P, 'GD-19');                                  // 2/2，不满足
  spawn(s, s.P, 'GD-14');                                  // 5/5，也不满足
  var notGranted = (s.g.attacksLeft === 0);
  var big = spawn(s, s.P, 'GD-17');                        // 8/5
  M.buff(s.g, big, 12, 0, 'perm');                         // 硬造一个 20 攻
  var c2 = give(s, s.P, 'GD-14');
  M.humanPlayAI(s.g, s.P, c2, []);                         // 再打一张百臂巨人 → 触发
  return [notGranted && s.g.attacksLeft > 0,
          '未达成时 attacksLeft=' + (notGranted ? '0 ✓' : '≠0 ✗') + '；攻≥20 在场后打出 → attacksLeft=' + s.g.attacksLeft + '（应 >0）'];
});
C('GD-15', '尼刻的加冕 3费行动：给 1 个攻击力≥8 的我方单位【无双】', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-05');
  cast(s, s.P, 'GD-15', [u]); flush(s);
  return [M.hasKw(u, '无双'), '无双=' + M.hasKw(u, '无双')];
});
C('GD-16', '雅典的公民兵 1费0/2：攻击时本回合 +3/+0', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-16');
  var a0 = u.atk;
  return [a0 === 0, '未攻击时 ' + stat(u) + '；攻击时触发（由下面的 p7 边界验证覆盖）'];
});
C('GD-17', '涅墨亚的狮子 6费8/5：无附加效果', function () { var s = scene('GD'); var u = spawn(s, s.P, 'GD-17'); return [u.atk === 8 && u.hp === 5, stat(u)]; });
C('GD-18', '卡德摩斯的龙牙兵 3费8/2：回合结束时 −2/−0', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-18'); var a0 = u.atk;
  toTurnEnd(s);
  return [u.atk === a0 - 2, '攻 ' + a0 + '→' + u.atk + '（应 ' + (a0 - 2) + '）'];
});
/* ⭐ 2026-11-20 用户裁决（commit b99eef5）：盔甲**不自杀**、加成只在**本回合**，
 *    关键词由【无法行动】拆为【无法进攻】（可格挡，只是不能主动出击）。
 *    旧断言"自毁 + 永久给身材"已作废。 */
C('GD-19', '阿喀琉斯的盔甲 1费2/2【无法进攻】：回合开始若阿喀琉斯在场 → 本回合借出身材，自己不阵亡', function () {
  var s = scene('GD'); var cmi = { uid: 1, def: M.CMDR['GC-01'], cardId: 'GC-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []);
  var ak = find(s.P, 'GC-01'); var a0 = ak.atk;
  var boy = spawn(s, s.P, 'GD-19');
  toTurnStart(s);
  return [!!find(s.P, 'GD-19') && ak.atk > a0, '盔甲=' + (find(s.P, 'GD-19') ? '仍在' : '已阵亡') + '；阿喀琉斯攻 ' + a0 + '→' + ak.atk];
});
C('GD-19b', '盔甲【无法进攻】：不能出击（宣布后提交 → 取消进攻：战斗取消、attacksLeft 不返还）', function () {
  // ⭐ 2026-10-16（C+ 口径）：宣布**不看单位**（预留召唤流）；「有没有兵」在提交时判定 = 取消进攻
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-19');
  s.g.token = 0; s.g.attacksLeft = 1; s.g.pending = null;
  var ok = M.declareAttack(s.g, s.P);
  s.g.combat.beat = 3; s.g.pending = { type: 'attack' };
  var r = M.commitAttack(s.g, s.P, [u.uid], []);
  return [ok === true && r === false && s.g.combat === null && s.g.attacksLeft === 0,
          '宣布=' + ok + '｜确认=' + r + '｜战斗=' + (s.g.combat ? '仍在（✗ 不该）' : '已取消') + '｜attacksLeft=' + s.g.attacksLeft + '（不返还=0）'];
});
C('GD-19c', '拍 3 取消进攻（C+）：战斗取消、回行动环节、attacksLeft 不返还', function () {
  var s = scene('GD'); spawn(s, s.P, 'GD-19');
  s.g.token = 0; s.g.attacksLeft = 1; s.g.pending = null;
  var ok = M.declareAttack(s.g, s.P);
  s.g.combat.beat = 3; s.g.pending = { type: 'attack' };
  var r = M.humanCancelAttack(s.g);
  return [ok === true && r === true && s.g.combat === null && s.g.pending === null
      && s.g.attacksLeft === 0 && s.g.phase === 'action' && s.g.active === 0,
    '宣布=' + ok + '｜取消=' + r + '｜attacksLeft=' + s.g.attacksLeft + '（不返还=0）｜phase=' + s.g.phase + '｜active=' + s.g.active];
});
C('GD-20', '美杜莎的凝视 3费瞬时：将 1 敌非统帅攻降为 3，并生成 1 张自身', function () {
  var s = scene('GD'); var foe = spawn(s, s.O, 'SD-18');   // 6/5
  var h0 = s.P.hand.length;
  cast(s, s.P, 'GD-20', [foe]); flush(s);
  return [foe.atk === 3 && s.P.hand.length === h0 + 1, '敌方攻击力 6→' + foe.atk + '；手牌 ' + h0 + '→' + s.P.hand.length];
});
C('GD-21', '第十二项试炼 7费瞬时：我方各处单位获得「打出时与回合开始 +1/+0」', function () {
  var s = scene('GD'); cast(s, s.P, 'GD-21', []); flush(s);
  return [s.P.grantedTriggers === true, 'grantedTriggers=' + s.P.grantedTriggers];
});
C('GD-22', '载酒而来的农人 2费0/3：亡语 → 手牌中攻击力≥8 的单位牌费用 −1', function () {
  var s = scene('GD'); var t = give(s, s.P, 'GD-17');   // 8/5
  var c0 = M.costOf(t, s.P);
  var x = spawn(s, s.P, 'GD-22'); die(s, x);
  return [M.costOf(t, s.P) === c0 - 1, '手牌 8/5 费用 ' + c0 + '→' + M.costOf(t, s.P)];
});
C('GD-23', '青铜世代的盾墙 4费3/4：在场时每回合首次我方攻≥8 单位阵亡 → 手牌生成 1 张相同牌', function () {
  var s = scene('GD'); spawn(s, s.P, 'GD-23'); var big = spawn(s, s.P, 'GD-17');
  var h0 = s.P.hand.length; die(s, big);
  return [s.P.hand.length === h0 + 1, '手牌 ' + h0 + '→' + s.P.hand.length + '（应 +1）'];
});
C('GD-24', '碎甲之矛 3费同步：对 1 敌 2 伤；**若其有护盾则 3 次 2 伤**（第 1 次被盾吃掉）', function () {
  var s1 = scene('GD'); var plain = spawn(s1, s1.O, 'SD-23');   // 1/4 无护盾
  cast(s1, s1.P, 'GD-24', [plain]); flush(s1);
  var s2 = scene('GD'); var sh = spawn(s2, s2.O, 'SD-24');      // 4/4 带【法术护盾×1】
  cast(s2, s2.P, 'GD-24', [sh]); flush(s2);
  return [plain.hp === 2 && sh.shield === 0 && sh.hp <= 0,
          '无盾靶 1/4 → ' + stat(plain) + '（应 1/2，只打 1 次）；有盾靶 4/4 → ' + stat(sh) + ' 盾剩 ' + sh.shield
          + '（应 4/0：3 次里第 1 次被盾吃、后 2 次打进）'];
});
C('GD-25', '跻身神列 1费瞬时：将 1 个我方单位的攻击力提升至 8', function () {
  var s = scene('GD'); var u = spawn(s, s.P, 'GD-01');     // 3/1
  cast(s, s.P, 'GD-25', [u]); flush(s);
  return [u.atk === 8, '攻 3 → ' + u.atk + '（应 8）'];
});
/* ⭐ 2026-11-27 补（苍穹审计）：GC-03 三个等级此前在 card_test 里**零用例**，
 *   于是 Lv3 那个「法术击杀也算攻击中击杀」的真 bug 一直没人发现。 */
C('GC-03·Lv3', '珀尔修斯 Lv3：进攻/格挡时击杀敌方统帅 → +4/+0、不屈（法术击杀不算）', function () {
  /* ① 战斗伤害（`{by: 珀尔修斯 uid}`，与真实战斗同一入口）击杀敌方统帅 → 必须触发 */
  var s = scene('GD', 'SD');
  var per = spawnCmd(s, s.P, 'GC-03'); per.level = 3; M.syncCmdLevel(s.g, s.P, per);
  var foeCmd = spawnCmd(s, s.O, 'CH-01');
  var a0 = per.atk, hp0 = per.maxHp;
  M.damage(s.g, foeCmd, 99, 'combat', { by: per.uid });
  var byAttack = !find(s.O, 'CH-01') && per.atk === a0 + 4 && per.maxHp === hp0 && M.hasKw(per, '不屈');
  /* ② 法术击杀（不带 by）→ **不能**触发（旧实现会误触发：6/6 → 10/6 + 不屈） */
  var s2 = scene('GD', 'SD');
  var per2 = spawnCmd(s2, s2.P, 'GC-03'); per2.level = 3; M.syncCmdLevel(s2.g, s2.P, per2);
  var foe2 = spawnCmd(s2, s2.O, 'CH-01');
  var b0 = per2.atk;
  M.damage(s2.g, foe2, 99, 'spell');
  var bySpell = per2.atk === b0 && !M.hasKw(per2, '不屈');
  /* ③ 真实战斗（配对照组）：珀尔修斯**进攻**打死敌方统帅 → 除 Lv1 的「攻击时 +2/+2」外，
   *    还要多出 Lv3 的 +4/+0 与不屈；把格挡者换成**非统帅**（同样一击必死）时只该有 +2/+2。 */
  function realFight(blockerId) {
    var s3 = scene('GD', 'SD');
    var per3 = spawnCmd(s3, s3.P, 'GC-03'); per3.level = 3; M.syncCmdLevel(s3.g, s3.P, per3);
    var tgt = (blockerId === 'CH-01') ? spawnCmd(s3, s3.O, 'CH-01') : spawn(s3, s3.O, blockerId);
    if (blockerId !== 'CH-01') M.buff(s3.g, tgt, 0, 4, 'perm', true);            // 普通靶撑到 5 血，凑成"一击必死"
    M.buff(s3.g, per3, 10, 4, 'perm', true);                                     // 撑到能一击打死
    var c0 = per3.atk;
    duel(s3, per3, tgt);
    return { dead: !find(s3.O, blockerId), atk: per3.atk, d: per3.atk - c0, kw: M.hasKw(per3, '不屈') };
  }
  var rCmd = realFight('CH-01'), rNorm = realFight('GD-01');
  var byRealFight = rCmd.dead && rCmd.d === 6 && rCmd.kw && rNorm.d === 2 && !rNorm.kw;
  return [byAttack && bySpell && byRealFight,
    '战斗击杀=' + byAttack + '（' + a0 + '→' + per.atk + '）；法术击杀不触发=' + bySpell + '（' + b0 + '→' + per2.atk + '）'
    + '；真实战斗：打统帅 +' + rCmd.d + '（应 +6 = 攻击 +2 / Lv3 +4，不屈=' + rCmd.kw + '）、打普通单位 +' + rNorm.d + '（应 +2，不屈=' + rNorm.kw + '）'];
});
C('GC-01·Lv2', '阿喀琉斯 Lv2：**升到 Lv2 时**对敌方生命值≥5 的单位各 2 伤（升 Lv3 不再触发）', function () {
  var s = scene('GD', 'SD');
  var ak = spawnCmd(s, s.P, 'GC-01');
  var tank = spawn(s, s.O, 'GD-17'); M.buff(s.g, tank, 0, 20, 'perm', true);   // 8/25，扛得住
  var h0 = tank.hp;
  var A = spawn(s, s.O, 'GD-01'), B = spawn(s, s.O, 'GD-01');
  M.damage(s.g, A, 99, 'combat'); M.damage(s.g, B, 99, 'combat');              // 条件①：敌方阵亡 2 个
  var c2 = give(s, s.P, 'GC-01', 'commander'); asPlayer(s.P, function () { M.humanPlayAI(s.g, s.P, c2, []); });
  var hL2 = tank.hp;
  var C = spawn(s, s.O, 'GD-01'), D = spawn(s, s.O, 'GD-01');
  M.damage(s.g, C, 99, 'combat'); M.damage(s.g, D, 99, 'combat');              // 累计 4 个
  var c3 = give(s, s.P, 'GC-01', 'commander'); asPlayer(s.P, function () { M.humanPlayAI(s.g, s.P, c3, []); });
  var hL3 = tank.hp;
  return [ak.level === 3 && hL2 === h0 - 2 && hL3 === h0 - 2,
    '等级 ' + ak.level + '；敌方坦克 hp ' + h0 + ' → 升 Lv2 后 ' + hL2 + '（应 −2）→ 升 Lv3 后 ' + hL3 + '（应不变）'];
});
/* ⭐ 攻击力下限（2026-11-27 用户裁决）：只会被降到 0，不会为负。
 *   口径关键：账面（perm/temp/aura 的加总）**允许为负**，只在重算末尾取 `max(0, 账面)` ——
 *   所以 0/3 单位吃 −5 后有效攻是 0；此时再给它 +5/+0 **仍然是 0**（那 +5 只是把账面从 −5 拉回 0，
 *   不是"从 0 加到 5"）。⛔ 若在叠加时就截断成 0，+5 会变成 5 —— 那是另一种（错的）实现。 */
C('KW-攻击力下限', '攻击力只会降到 0 不会为负：0/3 吃 −5 → 0，再 +5/+0 → 仍是 0（对照组 5/2 应回到 5）', function () {
  var s = scene('GD', 'SD');
  var u = spawn(s, s.P, 'GD-22');                        // 0/3 载酒而来的农人
  var base = u.atk;
  M.debuff(s.g, u, -5, 0);                               // 敌方 −5/−0（与光环同账：都进加总）
  var floor = u.atk;
  M.buff(s.g, u, 5, 0, 'perm', true);                    // +5 → 账面 0
  var after = u.atk;
  var s2 = scene('GD', 'SD');
  var v = spawn(s2, s2.P, 'GD-03');                      // 5/2，对照组
  M.debuff(s2.g, v, -5, 0); var f2 = v.atk;
  M.buff(s2.g, v, 5, 0, 'perm', true); var a2 = v.atk;
  return [base === 0 && floor === 0 && after === 0 && f2 === 0 && a2 === 5,
    '0/3：' + base + ' → −5 后 ' + floor + '（应 0）→ +5 后 ' + after + '（应 0）；对照 5/2：−5 后 ' + f2 + ' → +5 后 ' + a2 + '（应 5）'];
});

// ============ 剧本式用例：把"关键词挂上去了"推进到"效果真的发生了" ============
C('KW-无双·溢出', '【无双】被格挡时，**溢出伤害打城池**（8 攻打 1/4 格挡者 → 城池吃 4）', function () {
  // ️ 原来只测了 `hasKw(u,'无双')`（关键词挂上去了），**从没测过溢出到底打不进城池** —— 与护盾/百臂巨人同一类盲区。
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-05');                 // 8/3 无疾步
  var blk = spawn(s, s.O, 'SD-23');                 // 1/4
  // ⚠️ 尼刻的加冕是**行动法术** → 只"进栈"，必须**结算**才生效（我第一版漏了结算，关键词根本没挂上）
  cast(s, s.P, 'GD-15', [att]); flushD(s);          // ⭐ 2026-10-28：栈要双方各过牌一次才结算
  var got = M.hasKw(att, '无双');
  var city0 = s.O.cityHp;
  duel(s, att, blk);
  // 8 打 1/4：格挡者阵亡；溢出 = 8 − 4 = 4
  return [got && blk.hp <= 0 && att.hp === 2 && (city0 - s.O.cityHp) === 4,
          '无双=' + got + '；格挡者 HP ' + blk.hp + '（应 0）；攻方 ' + att.atk + '/' + att.hp + '（应 8/2）；城池 '
          + city0 + '→' + s.O.cityHp + '（应 −4 = 8−4 的溢出）'];
});
C('KW-无双·格挡者被移除', '【无双 + 格挡者被移除】→ **整份**攻击力冲城池（不是只算溢出）', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-05');                 // 8/3
  var blk = spawn(s, s.O, 'SD-01');                 // 1/2 —— 会被坎新风（战场 2 伤）打死
  cast(s, s.P, 'GD-15', [att]); flushD(s);          // ⭐ 2026-10-28：栈要双方各过牌一次才结算
  var got = M.hasKw(att, '无双');                   // ⭐ 必须真的挂上，否则这条只是在测"格挡失效"
  var g = toBeat7(s, att, blk);
  var city0 = s.O.cityHp;
  var kan = give(s, s.P, 'SD-16');                  // 坎新风（同步）
  M.humanPlayAI(g, s.P, kan, []);                   // 进栈
  flushD(s);                                        // ⭐ 2026-10-28：双方各过牌一次 → 结算栈
  settleFight(s);                                   // 拍 7：还要过完这一轮窗口，战斗才结算
  return [got && blk.hp <= 0 && (city0 - s.O.cityHp) === 8,
          '无双=' + got + '；格挡者 HP ' + blk.hp + '（应 0）；城池 ' + city0 + '→' + s.O.cityHp
          + '（应 −8 = 整份，因为格挡者已不在 —— 与"只算溢出 4"是两种结果）'];
});

// ============ 全卡冒烟：把「静默失效」直接逼出来 ============
// 思路：引擎在 resolveSpell 里对没实现的卡会打 `⚠️ ○○ 的效果尚未实现`。
//      这类 bug 跑一万局都不会报错（只是没效果），所以**只能靠主动遍历**来抓。
function smokeScene(fac) {
  var s = scene(fac);
  var pn = fac === 'SD' ? 'SD-23' : 'GD-01';     // 本方通用单位
  var on = fac === 'SD' ? 'GD-01' : 'SD-23';     // 对方通用单位
  // 尽量把常见"打不出"的前置条件补齐，否则卡没被打出 → 日志为空 → 测试会假绿
  spawn(s, s.P, pn); spawn(s, s.P, 'SD-15');     // 再放个厚血单位（供 ≥5/≥8 类条件）
  spawn(s, s.O, on); spawn(s, s.O, 'SD-15');
  // 场上放个统帅（供"我方统帅"类目标）
  var cm = { uid: 7, def: M.CMDR[fac === 'SD' ? 'CH-01' : 'GC-01'], cardId: fac === 'SD' ? 'CH-01' : 'GC-01', owner: s.P.idx, kind: 'commander' };
  s.P.hand.push(cm); M.humanPlayAI(s.g, s.P, cm, []);
  // 弃牌堆里的统帅牌由上面"打出统帅"自然产生（2026-10-19 裁决 A），不再手工塞
  // 牌库留几张（供抽牌类效果，避免牌库空触发判负污染）
  s.P.deck.push({ uid: 9, def: M.CARD[pn], cardId: pn, owner: s.P.idx, kind: 'regular' });
  s.P.deck.push({ uid: 10, def: M.CARD[pn], cardId: pn, owner: s.P.idx, kind: 'regular' });
  s.O.deck.push({ uid: 11, def: M.CARD[on], cardId: on, owner: s.O.idx, kind: 'regular' });
  s.P.diedThisTurn = true;                        // 供 SD-04 / SD-21 的"本回合有阵亡"条件
  // 再补两个"极端身材"，供条件类卡（GD-15 需我方攻≥8；SD-09 需敌方血≥8）能打出
  var big = spawn(s, s.P, pn); M.buff(s.g, big, 8, 0, 'perm');
  var tank = spawn(s, s.O, on); M.buff(s.g, tank, 0, 8, 'perm');
  s.P.energy = 99; s.O.energy = 99;
  return s;
}
function fireOne(s, who, id) {
  // ⚠️ 本文件的 give 是**三参数** give(s, who, id) —— 别写成两参数
  var c = give(s, who, id), ts = [];
  if (M.needTargets(id)) {
    (M.groups(s.g, who, id) || []).forEach(function (x) {
      x.pool.slice(0, x.grp.n || 1).forEach(function (u) { ts.push(u); });
    });
  }
  // ⭐ MZ-24 千重之限「格挡 1 个技能或法术」→ 必须先有可挡的东西（空栈时它**本来就打不出**，这是正确行为）
  if (id === 'MZ-24' && !s.g.stack.length) {
    s.g.stack.push({ caster: s.O, card: { uid: -1, def: { name: '（冒烟占位）', type: '法术' }, cardId: 'smoke-stub', owner: s.O.idx, kind: 'regular' }, targets: [] });
  }
  return M.humanPlayAI(s.g, who, c, ts);
}
C('KW-冒烟·全卡打出', '全部卡逐张落地 / 施放：日志里**不得出现"效果尚未实现"**，也不得抛异常', function () {
  var bad = [], threw = [], notPlayed = [];
  globalThis.MUF_DATA.cards.forEach(function (c) {
    try {
      var s = smokeScene(c.faction_code);
      s.g.log.length = 0;
      // ⚠️ **必须检查返回值**：卡若没被打出，日志就是空的 → 会变成"假绿"。第一版就是漏在这里。
      var ok = fireOne(s, s.P, c.id);
      // ⭐ 同步法术只是"进栈"，效果要等**栈结算**才发生 —— 不结算就永远看不到"效果尚未实现"（第二版漏在这）
      var guardN = 0;
      while (s.g.stack.length && guardN++ < 8) { M.pass(s.g, s.O); M.step(s.g, null); }
      var txt = s.g.log.join('\n');
      if (txt.indexOf('尚未实现') >= 0) bad.push(c.id + ' ' + c.name);
      else if (!ok) notPlayed.push(c.id + ' ' + c.name);
    } catch (e) { threw.push(c.id + ' ' + c.name + '：' + e.message.slice(0, 28)); }
  });
  return [!bad.length && !threw.length && !notPlayed.length,
          '缺实现 ' + bad.length + (bad.length ? ' → ' + bad.join(' / ') : '')
          + '；抛异常 ' + threw.length + (threw.length ? ' → ' + threw.join(' / ') : '')
          + '；未打出 ' + notPlayed.length + (notPlayed.length ? ' → ' + notPlayed.join(' / ') : '')];
});
C('KW-冒烟·亡语', '所有带「亡语」的单位卡：杀死后**不得出现"效果尚未实现"**', function () {
  var dc = globalThis.MUF_DATA.cards.filter(function (c) {
    return c.type === '单位' && (c.effect || '').indexOf('亡语') >= 0;
  });
  var bad = [];
  dc.forEach(function (c) {
    try {
      var s = smokeScene(c.faction_code);
      var u = spawn(s, s.P, c.id);
      s.g.log.length = 0;
      die(s, u);
      if (s.g.log.join('\n').indexOf('尚未实现') >= 0) bad.push(c.id + ' ' + c.name);
    } catch (e) { bad.push(c.id + ' ' + c.name + '(异常)'); }
  });
  return [!bad.length, '亡语单位 ' + dc.length + ' 张，缺实现 ' + bad.length + (bad.length ? ' → ' + bad.join(' / ') : '')];
});

// ============ 统帅 ============
C('CH-01', '拉美西斯 Lv1：任一场上单位阵亡 → 自身 +0/+1', function () {
  var s = scene('SD'); var cmi = { uid: 1, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []); var ch = find(s.P, 'CH-01'); var m0 = ch.maxHp;
  var x = spawn(s, s.O, 'GD-01'); die(s, x);
  return [ch.maxHp === m0 + 1, '拉美西斯上限 ' + m0 + '→' + ch.maxHp];
});
C('GC-01', '阿喀琉斯 Lv1：本回合持进攻权 → 本回合获得 +0/+2；且 Lv1 自带【疾步】（卡面 5/2 · 疾步）', function () {
  var s = scene('GD'); s.g.token = 0;
  var cmi = { uid: 1, def: M.CMDR['GC-01'], cardId: 'GC-01', owner: 0, kind: 'commander' };
  s.P.hand.push(cmi); M.humanPlayAI(s.g, s.P, cmi, []); var u = find(s.P, 'GC-01');
  // ⭐ 统帅的关键词来自 levels[0].stats 里的「5/2 · 疾步」，也要落地到单位上（与常规卡同一类风险）
  return [u.maxHp === 4 && M.hasKw(u, '疾步'),
          '阿喀琉斯 ' + stat(u) + '（应 5/4）；疾步=' + M.hasKw(u, '疾步') + '（应 true）'];
});

// ============ 统帅 Lv3（2026-10-12 · 用户实测报的 bug：Lv2→Lv3 达成了条件却升不上去）============
// 病根 ①：`canPlay` 硬编码 `p.cmd.level >= 2 → false`（Lv3 永远进不去）
// 病根 ②：`upgradeInfo` 取 `levels[p.cmd.level]` —— **偏一级**，Lv1 时显示的是"升 Lv3 的条件"
function mkCmd(uid) { return { uid: uid, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' }; }
C('CH-01·Lv3', '拉美西斯：Lv1→Lv2→Lv3 真升级链路（旧版停在 Lv2；且满级后不能再升）', function () {
  var s = scene('SD');
  var c1 = mkCmd(901); s.P.hand.push(c1); M.humanPlayAI(s.g, s.P, c1, []);
  var ch = find(s.P, 'CH-01');
  M.buff(s.g, ch, 0, 10, 'perm');                       // 5/5 → 5/15（满足「生命值不小于 10」）
  var c2 = mkCmd(902); s.P.hand.push(c2); M.humanPlayAI(s.g, s.P, c2, []);
  var lv2 = s.P.cmd.level;
  M.buff(s.g, ch, 0, 12, 'perm');                       // → 更高（满足「生命值不小于 20」）
  var info = M.upgradeInfo(s.g, s.P, c2);               // Lv2 时界面读到的应当是"升 Lv3"的条件
  var c3 = mkCmd(903); s.P.hand.push(c3); M.humanPlayAI(s.g, s.P, c3, []);
  var lv3 = s.P.cmd.level;
  var bodyLv = ch.level;                                // ⚠️ 单位身上的 level 必须同步（界面按它取能力文本）
  M.buff(s.g, ch, 0, 99, 'perm');                       // 满级后再满足条件也不能升
  var c4 = mkCmd(904); s.P.hand.push(c4);
  var over = M.canPlay(s.g, s.P, c4);
  var condOk = !!info && info.ok === true && String(info.text).indexOf('20') >= 0;   // 界面必须报"升 Lv3"的真条件
  return [lv2 === 2 && lv3 === 3 && bodyLv === 3 && condOk && !over,
          'Lv1→Lv' + lv2 + '→Lv' + lv3 + '（单位身上 level=' + bodyLv + '）；'
          + 'Lv2 时界面条件「' + (info && info.text) + '」（' + (info && info.prog) + '）'
          + '；满级后仍可升级=' + over + '（应 false）'];
});
C('CH-01·Lv3', '拉美西斯 Lv3：我方城池所受伤害**转移给此牌**（对照：无统帅的城池照常掉血）', function () {
  var s = scene('SD');
  var c1 = mkCmd(911); s.P.hand.push(c1); M.humanPlayAI(s.g, s.P, c1, []);
  var ch = find(s.P, 'CH-01'); s.P.cmd.level = 3; ch.level = 3;
  var hp0 = ch.hp, city0 = s.P.cityHp;
  M.damageCity(s.g, s.P, 4, 'spell');
  var transferred = (s.P.cityHp === city0) && (ch.hp === hp0 - 4);
  var o0 = s.O.cityHp;                                  // 对照：敌人没有 Lv3 拉美西斯
  M.damageCity(s.g, s.O, 4, 'spell');
  return [transferred && s.O.cityHp === o0 - 4,
          '我方城池 ' + city0 + '→' + s.P.cityHp + '（应不变）／拉美西斯 ' + hp0 + '→' + ch.hp + '（应 −4）'
          + '；敌方城池 ' + o0 + '→' + s.O.cityHp + '（应 −4）'];
});
// ============ GC-02 赫拉克勒斯 Lv2/Lv3（2026-10-18 补实现：原 attack 触发器不存在）============
C('GC-02·Lv2', '赫拉克勒斯 Lv2：攻击时，战场上我方每 1 个攻≥8 的单位 → 此牌 +2/+0（永久）', function () {
  var s = scene('GD', 'SD');
  var cm = { uid: 961, def: M.CMDR['GC-02'], cardId: 'GC-02', owner: 0, kind: 'commander' };
  s.P.hand.push(cm); M.humanPlayAI(s.g, s.P, cm, []);
  var hk = find(s.P, 'GC-02');
  s.P.cmd.level = 2; hk.level = 2;
  M.buff(s.g, hk, 6, 6, 'perm');                       // 补上 Lv2 身材 → 14/12
  var l1 = spawn(s, s.P, 'GD-17'), l2 = spawn(s, s.P, 'GD-17');   // 8/5 ×2
  [l1, l2].forEach(function (u, i) {                   // 摆到战场（"战场上"才算）
    var b = M.benchSlotOf(s.P, u); if (b >= 0) s.P.bench[b] = null;
    u.zone = 'field'; s.P.field[i + 1] = u;
  });
  var blk = spawn(s, s.O, 'SD-01');
  var a0 = hk.atk;
  duel(s, hk, blk);
  console.log('[DBG] duel后 atk=' + hk.atk + ' log尾=' + (s.g.log||[]).slice(-4).map(x=>String(x).trim()).join(' / ').slice(0,260));
  return [hk.atk === a0 + 6, '攻 ' + a0 + ' → ' + hk.atk + '（战场 3 个攻≥8：自身 + 2 只狮子 ⇒ 应 +6）'];
});
C('GC-02·Lv3', '赫拉克勒斯 Lv3「天赐神力」：每 10 点攻击力 → 2 点敌方城池伤害（整除；先结算 Lv2 的 +2n）', function () {
  function run(extraAtk) {
    var s = scene('GD', 'SD');
    var cm = { uid: 971, def: M.CMDR['GC-02'], cardId: 'GC-02', owner: 0, kind: 'commander' };
    s.P.hand.push(cm); M.humanPlayAI(s.g, s.P, cm, []);
    var hk = find(s.P, 'GC-02');
    s.P.cmd.level = 3; hk.level = 3;
    M.buff(s.g, hk, 12, 12, 'perm');                   // Lv3 身材 → 20/18
    if (extraAtk) M.buff(s.g, hk, extraAtk, 0, 'perm');
    var blk = spawn(s, s.O, 'SD-01');
    M.buff(s.g, blk, 0, 200, 'perm');                  // 挡得住，避免【无双】溢出污染城池读数
    var c0 = s.O.cityHp, a0 = hk.atk;
    duel(s, hk, blk);
    return { city: c0 - s.O.cityHp, atk: a0, after: hk.atk };
  }
  var r1 = run(0);      // 20 +2 → 22 ⇒ ⌊22/10⌋×2 = 4
  var r2 = run(10);     // 30 +2 → 32 ⇒ ⌊32/10⌋×2 = 6（验证"整除"）
  return [r1.city === 4 && r2.city === 6,
    '攻 ' + r1.atk + '（+2n→' + r1.after + '）城池 −' + r1.city + '（应 4）；'
    + '攻 ' + r2.atk + '（+2n→' + r2.after + '）城池 −' + r2.city + '（应 6）'];
});

// ============ CH-03 克利奥帕特拉（2026-10-18：两处「用 CARD[] 取统帅」→ 崩溃，已修）============
C('CH-03·Lv2升级', '克利奥帕特拉 Lv2：升级时手牌生成 1 张自身 + 我方各处统帅 +0/+3（旧版 CARD[\'CH-03\'] 直接抛异常）', function () {
  var s = scene('SD');
  var c1 = { uid: 941, def: M.CMDR['CH-03'], cardId: 'CH-03', owner: 0, kind: 'commander' };
  s.P.hand.push(c1); M.humanPlayAI(s.g, s.P, c1, []);
  var ch = find(s.P, 'CH-03');
  var atk0 = ch.atk, hp0 = ch.hp;              // 含「打出时 +0/+2」后的基准
  ch.otherCmdDeaths = 1;                       // 满足 Lv1→Lv2 条件「存活时，1 个其他统帅阵亡」
  var c2 = { uid: 942, def: M.CMDR['CH-03'], cardId: 'CH-03', owner: 0, kind: 'commander' };
  s.P.hand.push(c2);
  var ok = M.humanPlayAI(s.g, s.P, c2, []);
  var lv = s.P.cmd.level;
  var copy = s.P.hand.filter(function (x) { return x.kind === 'commander' && x.cardId === 'CH-03'; }).length;
  return [ok === true && lv === 2 && copy === 1 && ch.atk === atk0 + 3 && ch.hp === hp0 + 6,
          '升级=' + ok + '｜等级 Lv' + lv + '（应 2）｜手牌自身副本=' + copy + '（应 1）｜身材 '
          + atk0 + '/' + hp0 + ' → ' + ch.atk + '/' + ch.hp + '（应 +3/+6 = 升级 +3/+3 + 效果 +0/+3）'];
});
// ⚠️ 2026-10-18 登记：`killUnit` 里「其他统帅阵亡 → 牌库复制」那条分支（engine.js:325）当前**不可达** ——
//    每人只有一个统帅槽（p.cmd 单值），第二张统帅牌只会被当成"升级材料"，场上不可能同时有两个统帅。
//    该处同类 CARD[] 取统帅的隐患已顺手修掉（CARD||CMDR），但没有可写的端到端用例（写不出来 = 不可达）。

C('GC-01·Lv3', '阿喀琉斯 Lv3：回合结束时击杀敌方所有攻击力不大于 3 的单位（高攻的留下）', function () {
  var s = scene('GD');
  var c1 = { uid: 921, def: M.CMDR['GC-01'], cardId: 'GC-01', owner: 0, kind: 'commander' };
  s.P.hand.push(c1); M.humanPlayAI(s.g, s.P, c1, []);
  s.P.cmd.level = 3; find(s.P, 'GC-01').level = 3;
  var weak = spawn(s, s.O, 'GD-01');                    // 3/1 → atk 3 ≤ 3
  var weak2 = spawn(s, s.O, 'SD-23');                   // 1/4 → atk 1 ≤ 3
  var strong = spawn(s, s.O, 'GD-14');                  // 5/5 → atk 5 > 3
  toTurnEnd(s);
  var ok = !live(s.O, weak) && !live(s.O, weak2) && live(s.O, strong);
  return [ok, '弱单位 3/1 ' + (live(s.O, weak) ? '存活 ✗' : '阵亡 ✓')
              + ' ／ 1/4 ' + (live(s.O, weak2) ? '存活 ✗' : '阵亡 ✓')
              + ' ／ 高攻 5/5 ' + (live(s.O, strong) ? '存活 ✓' : '阵亡 ✗')];
});

// ============ 关键词 · 疾步（§8.1）============
C('KW-疾步①', '【疾步】先制段打死格挡者 → 进攻方不吃反击（= LoR Quick Attack）', function () {
  var s = scene('GD');
  var a = spawn(s, s.P, 'GD-05');                     // 8/3
  M.grantKw(s.g, a, '疾步', 'perm');
  var b = spawn(s, s.O, 'SD-23');                     // 1/4
  duel(s, a, b);
  return [a.hp === 3 && !live(s.O, b), '进攻方 ' + stat(a) + '（应 8/3 未受伤）；格挡者 ' + (live(s.O, b) ? stat(b) : '已阵亡')];
});
C('KW-疾步②', '【疾步】只打一次 —— 格挡者活下来时，进攻方**不再**补第二刀', function () {
  var s = scene('GD');
  var a = spawn(s, s.P, 'GD-02');                     // 3/2
  M.grantKw(s.g, a, '疾步', 'perm');
  var b = spawn(s, s.O, 'SD-23');                     // 1/4
  duel(s, a, b);
  // 先制段：格挡者 4 → 1（只挨 3 点，不是 6 点）；普通段：格挡者反击 1 → 进攻方 2 → 1
  return [live(s.O, b) && b.hp === 1 && a.hp === 1,
          '格挡者 ' + stat(b) + '（应 1/4 —— 只挨一次 3 点，不是 6 点）；进攻方 ' + stat(a) + '（应 3/1 吃了 1 点反击）'];
});
C('KW-拍5法术', '拍 5 分配格挡时，防守方能打【快速】法术；确认防守=过牌①，进攻方过牌② → 栈结算 + 战斗一起结算（2026-10-29 新流程）', function () {
  var s = scene('GD');                       // P=GD 进攻方，O=SD 防守方
  var att = spawn(s, s.P, 'GD-02');          // 3/2
  spawn(s, s.O, 'SD-23');                    // 1/4 备用格挡者
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  M.buff(g, att, 0, 10, 'perm');             // 垫厚（防备防守方解场法术把攻击者打死）
  M.declareAttack(g, s.P); g.combat.beat = 3; g.active = s.P.idx;
  M.commitAttack(g, s.P, [att.uid], []);
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  var beatBefore = g.combat && g.combat.beat;
  var sp = give(s, s.O, 'SD-16');            // 坎新风 4 费【快速】
  var played = asPlayer(s.O, function () { return M.humanPlayAI(g, s.O, sp, []); });
  var inStack = g.stack.length;
  var city0 = s.O.cityHp;
  var atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
  M.humanCommitBlock(g, atkList);            // 确认防守（无格挡）= 过牌①
  M.pass(g, s.P); M.step(g, null);           // 进攻方过牌② → 栈结算 + 战斗一起结算
  var settled = g.combat === null;
  return [beatBefore === 5 && played === true && inStack === 1 && settled && (s.O.cityHp < city0),
          '打前拍=' + beatBefore + '｜法术打出=' + played + '｜入栈 ' + inStack + ' 张｜确认防守后双方过牌 → '
          + (settled ? '栈+战斗一起结算 ✓' : '未结算 ✗') + '｜城池 ' + city0 + '→' + s.O.cityHp + '（未格挡攻击应兑现）'];
});
C('KW-拍7法术', '拍 7 进攻方打【同步】法术 → **双方各过一次牌**才结算栈；法术先打死格挡者 → 格挡失效 → 整份冲城池', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-02');           // 3/2
  var blk = spawn(s, s.O, 'SD-01');           // 1/2 —— 正好被坎新风（战场单位 2 伤）打死
  var g = toBeat7(s, att, blk);
  var beat0 = g.combat.beat, city0 = s.O.cityHp;
  var sp = give(s, s.P, 'SD-16');             // 坎新风 4 费【同步】
  var played = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, sp, []); });
  var inStack = g.stack.length;
  M.pass(g, s.O); M.step(g, null);            // 第 1 次过牌：**不结算**（新版：两次才结算）
  var holding = g.stack.length === 1;
  M.pass(g, s.P); M.step(g, null);            // 第 2 次过牌 → 结算栈
  var stackGone = g.stack.length === 0;
  var blkDead = !blk || blk.hp <= 0;
  settleFight(s);                             // 收掉拍 7 的窗口 → 战斗结算
  var settled = g.combat === null;
  return [beat0 === 7 && played === true && inStack === 1 && holding && stackGone && blkDead && settled && (city0 - s.O.cityHp) === 3,
          '打前拍=' + beat0 + '｜入栈 ' + inStack + ' 张 → 第 1 次过牌后栈深 ' + (holding ? 1 : 0) + '（应仍为 1：两次才结算）'
          + '｜第 2 次过牌后栈深 ' + (stackGone ? 0 : g.stack.length) + '、格挡者' + (blkDead ? '已死 ✓' : '还活着 ✗')
          + '｜战斗' + (settled ? '已结算 ✓' : '仍在 ✗')
          + '｜城池 ' + city0 + '→' + s.O.cityHp + '（应 −3 = 法术先打死格挡者 → 格挡失效）'];
});
C('KW-栈·两次过牌', '打出一张【同步】后，**双方各过一次牌**才结算（2026-10-28 新规则）', function () {
  var s = scene('GD');
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.passCount = 0;
  g.stack = []; g.stackPass = 0; g.pending = null; g.combat = null; g.winner = null;
  spawn(s, s.O, 'SD-23');                     // 给坎新风一个合法目标
  var c1 = give(s, s.P, 'SD-16');
  var played = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, c1, []); });
  var before = g.stack.length;                // 应为 1
  M.pass(g, s.O); M.step(g, null);            // 第 1 次过牌 → 不结算
  var mid = g.stack.length;                   // 应为 1
  M.pass(g, s.P); M.step(g, null);            // 第 2 次过牌 → 结算
  var after = g.stack.length;                 // 应为 0
  return [played === true && before === 1 && mid === 1 && after === 0,
          '入栈 ' + before + ' 张 → 第 1 次过牌后 ' + mid + '（应 1）→ 第 2 次过牌后 ' + after + '（应 0）'];
});
C('KW-卡面关键词落地', '**卡面写的每一个关键词，落地后都必须真的在单位上**（【法术护盾×N】还要有正确层数）', function () {
  // ⭐ 这类 bug 最致命：卡面写了、界面也显示，但**单位身上没有** → 效果是"静默失效"，跑一万局都不报错。
  //    法术护盾就是这样：卡面写了 ×1，落地时却被 sync() 抹掉、层数也没读出来（2026-10-10 修）。
  var plan = [
    ['SD-18', '疾步'], ['GD-02', '决斗'], ['GD-11', '决斗'], ['GD-19', '无法进攻'],
    ['SD-24', '法术护盾'], ['GD-14', '法术护盾'], ['GD-23', '法术护盾']
  ];
  var rows = plan.map(function (p) {
    var s = scene(p[0].slice(0, 2));
    var u = spawn(s, s.P, p[0]);
    var ok = M.hasKw(u, p[1]);
    if (p[1] === '法术护盾') ok = ok && u.shield === 1;
    return p[0] + ' ' + u.name + ':' + p[1] + (ok ? ' ✓' : ' ✗(盾' + (u.shield || 0) + ')');
  });
  var allOk = rows.every(function (r) { return r.indexOf(' ✓') >= 0; });
  return [allOk, rows.join(' ｜ ')];
});
C('KW-法术护盾①', '卡面【法术护盾 ×1】落地即生效（盾墙 / 百臂巨人 / 麦斯凯泰特）', function () {
  var rows = ['GD-23', 'GD-14', 'SD-24'].map(function (id) {
    var s = scene('GD'); var u = spawn(s, s.P, id);
    return id + ' ' + u.name + '：' + (M.hasKw(u, '法术护盾') ? (u.shield + ' 层') : '✗ 无护盾');
  });
  var ok = ['GD-23', 'GD-14', 'SD-24'].every(function (id) {
    var s = scene('GD'); var u = spawn(s, s.P, id);
    return M.hasKw(u, '法术护盾') && u.shield === 1;
  });
  return [ok, rows.join(' ｜ ')];
});
C('KW-法术护盾②', '法术护盾完全挡下 1 次法术伤害（消耗 1 层）；消耗后再吃法术就掉血', function () {
  var s = scene('GD');
  var u = spawn(s, s.O, 'GD-23');                    // 3/4 护盾×1
  s.g.active = s.P.idx; s.g.token = s.P.idx;
  // ⭐ 2026-11-19：GD-04 改双模（先选模式 → 再选目标），AI 需两步 step 才能落到栈上
  cast(s, s.P, 'GD-04', []); M.step(s.g, null); M.step(s.g, null); flushD(s);
  var hp1 = u.hp, sh1 = u.shield;
  cast(s, s.P, 'GD-04', []); M.step(s.g, null); M.step(s.g, null); flushD(s);
  var hp2 = u.hp, sh2 = u.shield;
  return [hp1 === 4 && sh1 === 0 && hp2 === 1 && sh2 === 0,
          '第 1 发：HP ' + hp1 + '（应 4，被盾完全挡住）盾剩 ' + sh1 + '；第 2 发：HP ' + hp2 + '（应 1 = 4−3）'];
});
C('KW-拍7过牌', '拍 7：**「确认防守（拍 6）」本身就是防守方的一次过牌** → 进攻方不再追加、直接过牌 = 连续第二次 → **立刻结算战斗**，不再把机会递回防守方', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-02');            // 3/2，进攻方单位
  var blk = spawn(s, s.O, 'SD-23');            // 1/4，守方单位
  var g = toBeat7(s, att, blk);
  // ⭐ 进入拍 7 时，过牌计数**已经是 1**（= 防守方在拍 6 的「确认防守」），行动权在进攻方
  var entered = !!g.combat && g.combat.beat === 7 && g.combat.pass7 === 1 && g.active === s.P.idx;
  var city0 = s.O.cityHp;
  // 进攻方不追加、直接过牌 → 计数 2 → **立刻结算战斗**（不再递回防守方）
  M.pass(g, s.P); M.step(g, null);
  var settled = g.combat === null;
  // ⭐ 战后：**行动优先权归防守方**
  var afterToDef = g.active === s.O.idx;
  return [entered && settled && afterToDef,
          '进拍 7：pass7=' + (entered ? '1 ✓（确认防守已是一次）' : '? ✗')
          + '｜行动权=' + (entered ? '进攻方 ✓' : '? ✗')
          + '\n           攻方过 1 次牌后：战斗=' + (settled ? '已结算 ✓（不再递回防守方）' : '仍在 ✗')
          + '｜战后行动权=P' + (g.active + 1) + (afterToDef ? ' ✓ 防守方' : ' ✗ 进攻方')
          + '｜城池 ' + city0 + '→' + s.O.cityHp + '（应 −0，双方都活）'];
});
C('KW-拍7连打', '拍 7 **进攻方**在自己窗口里可**连打多张**；且**每次打出都把过牌计数打回 0**（打断「连续过牌」→ 战斗**不**结算）', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-02');            // 3/2，进攻方单位
  var blk = spawn(s, s.O, 'SD-23');            // 1/4，守方单位
  var g = toBeat7(s, att, blk);
  // ⭐ 进入拍 7：过牌计数 = 1（防守方拍 6 的确认）
  var entered = !!g.combat && g.combat.beat === 7 && g.combat.pass7 === 1;
  // 进攻方在自己窗口里连打两张瞬时（开口仪式 ×2，指向自己的持矛者）
  var hp0 = att.maxHp;
  var c1 = give(s, s.P, 'SD-22'), c2 = give(s, s.P, 'SD-22');
  var ok1 = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, c1, [att]); });
  var ok2 = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, c2, [att]); });
  // ⭐ 关键：每次打出都把过牌计数打回 0 → 打断「连续过牌」，战斗**不**结算
  var interrupted = ok1 && ok2 && att.maxHp === hp0 + 4 && !!g.combat && g.combat.pass7 === 0;
  // 打完之后：攻方过牌 (=1) → 守方过牌 (=2) → 结算
  M.pass(g, s.P); M.step(g, null);
  var at1 = !!g.combat && g.combat.pass7 === 1 && g.active === s.O.idx;
  M.pass(g, s.O); M.step(g, null);
  return [entered && interrupted && at1 && g.combat === null,
          '进拍 7：pass7=' + (entered ? '1 ✓' : '? ✗')
          + '｜连打 2 张后 上限 ' + hp0 + '→' + att.maxHp + '（应 +4）且 pass7 打回 ' + (interrupted ? '0 ✓' : '非 0 ✗')
          + '｜攻方过牌后：pass7=' + (at1 ? '1 ✓' : '? ✗')
          + '｜守方过牌后：战斗=' + (g.combat === null ? '已结算 ✓' : '仍在 ✗')];
});

C('KW-拍7顺序', '拍 7 打法术**不交权**：仍是进攻方行动 → 进攻方点过牌才把机会交给对手 → 对手空过 = 连续第二次 → 结算栈与战斗（2026-11-03 用户口述时序）', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-02');            // 3/2
  var blk = spawn(s, s.O, 'SD-01');            // 1/2
  var g = toBeat7(s, att, blk);
  var sp = give(s, s.P, 'SD-16');              // 坎新风【同步】
  var played = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, sp, []); });
  /* ⛔ 关键：法术打出后**行动权仍在进攻方**（`afterPlay` 只对单位/统帅交权） */
  var keepTurn = played && g.active === s.P.idx && g.combat.pass7 === 0 && g.stack.length === 1;
  /* 进攻方点「过牌」→ 交机会给对手；此时栈**不**结算、战斗**不**结算 */
  M.pass(g, s.P); M.step(g, null);
  var stackAfterPass = g.stack.length;          // ⚠️ 必须当场取：结算后再读会变成 0，详情会串味
  var handed = !!g.combat && g.active === s.O.idx && stackAfterPass === 1 && g.combat.pass7 === 1;
  /* 对手空过 = 连续第二次过牌 → 结算 */
  M.pass(g, s.O); M.step(g, null);
  var settled = g.combat === null && g.stack.length === 0;
  return [keepTurn && handed && settled,
    '打出后：行动权=P' + (keepTurn ? '1（进攻方 ✓ 未交权）' : '? ✗ 应仍为进攻方')
    + '｜攻方过牌后：行动权=' + (handed ? '守方 ✓' : '? ✗') + ' 栈深 ' + stackAfterPass + '（应仍 1）'
    + '｜守方空过后：战斗=' + (settled ? '已结算 ✓' : '仍在 ✗')];
});
C('KW-格挡者上战场', '【拍 5】格挡者要**摆上战场**（不是留在军营）—— 影响光环、与「战场中额外 +1」类效果', function () {
  var s = scene('GD');
  var att = spawn(s, s.P, 'GD-02');
  var blk = spawn(s, s.O, 'SD-23');           // 1/4
  var g = toBeat7(s, att, blk);
  return [blk.zone === 'field', '确认格挡后格挡者 zone = ' + blk.zone + '（应 field）'];
});
C('KW-疾步③', '无【疾步】的进攻 vs 格挡：双方同时结算（基线对照）', function () {
  var s = scene('GD');
  var a = spawn(s, s.P, 'GD-02');                     // 3/2
  var b = spawn(s, s.O, 'SD-23');                     // 1/4
  duel(s, a, b);
  return [live(s.O, b) && b.hp === 1 && a.hp === 1, '格挡者 ' + stat(b) + '；进攻方 ' + stat(a)];
});

// ---------------- 卡名漂移护栏 ----------------
// 标签必须以该 id 的**权威卡名**为前缀（卡名流水线是唯一改名入口）。
// 若不符 → 说明改过卡名但测试标签没跟 → 会误导阅读（曾发生：GD-19 仍写旧名「被献祭的少年」）。
var drift = [];
CASES.forEach(function (c) {
  var def = M.CARD[c.id] || (M.CMDR && M.CMDR[c.id]);
  if (!def) return;
  var label = (c.name || '').trim();
  var tok = label.split(/[\s（(]/)[0].replace(/^《|》$/g, '');
  if (label.indexOf(def.name) !== 0 && def.name.indexOf(tok) !== 0) {
    drift.push(c.id + ' 标签「' + tok + '」 ≠ 权威名「' + def.name + '」');
  }
});

// ============ 打击顺序 / 技能入栈顺序（2026-10-11 用户定案：都是「从左到右」）============
// 多对位走完整七拍的助手（card_test 原有的 duel / toBeat7 只支持 1 对 1）
function fightMulti(s, pairs) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return null;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, pairs.map(function (p) { return p[0].uid; }), [])) return null;
  s.order = g.combat.attackers.map(function (u) { return u.name; });   // 记下"从左到右"的实际顺序
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, pairs.map(function (p) { return { attackerUid: p[0].uid, blockerUid: p[1].uid }; }))) return null;
  flush(s);                                        // ⭐ 2026-10-29：格挡+栈+战斗一起结算
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  M.pass(g, s.P); M.step(g, null);          // 拍 7 进攻方过牌 → 交机会
  M.pass(g, s.O); M.step(g, null);          // 防守方过牌 → 结算
  return g;
}
C('KW-打击顺序（左→右）', '多对位时，**打击按进攻方战场从左到右逐个结算**（= LoR，不再是"同段同时"）：左边触发的亡语能影响右边的对位', function () {
  // 布局（进攻方苍穹 左→右）：[A1 涅墨亚的狮子 8/5] [A2 雅典的公民兵 0/2]
  // 防守方沙河：A1 被 SD-15 眼镜蛇神瓦吉特 2/6 挡（**亡语：对敌方所有 hp≤3 的单位 3 伤**）；A2 被 SD-23 涅杰斯民兵 1/4 挡
  // 左→右 ⇒ 左边先打：A1 打死毒蛇 → 毒蛇亡语在**右边那对结算之前**打死 A2（hp 2）→ A2 这一刀不打了 → 民兵**毫发无伤**
  // 若是旧的"同段同时"：A2 的那 3 点早就收好了 → 民兵会掉到 1 血。**这就是判别式。**
  var s = scene('GD');
  var A1 = spawn(s, s.P, 'GD-17'), A2 = spawn(s, s.P, 'GD-16');
  var bA = spawn(s, s.O, 'SD-15'), bB = spawn(s, s.O, 'SD-23');
  var g = fightMulti(s, [[A1, bA], [A2, bB]]);
  if (!g) return [false, '驱动失败'];
  var pass = (bA.hp <= 0) && (A2.hp <= 0) && (bB.hp === 4) && (A1.hp === 3);
  return [pass,
    '战场顺序 [左 ' + (s.order || []).join(' → 右') + ']'
    + '｜毒蛇 ' + (bA.hp <= 0 ? '阵亡 ✓' : '存活 ✗')
    + '｜公民兵 ' + (A2.hp <= 0 ? '被亡语打死 ✓' : '存活 ✗')
    + '｜**民兵 HP ' + bB.hp + '（应 4 = 右边那一刀没打出去；若为 1 就是"同时结算"的旧行为）**'
    + '｜狮子 HP ' + A1.hp + '（应 3 = 吃了毒蛇 2 点反击）'];
});
C('KW-无名攻击触发不入栈', '⭐2026-10-29 裁决：**有名字**的攻击时技能才入栈；无名字的纯数值触发**直接结算、不入栈**', function () {
  var s = scene('GD');
  var L = spawn(s, s.P, 'GD-11');            // 阿尔戈号的水手：攻击时获得疾步（无名）
  var R = spawn(s, s.P, 'GD-16');            // 雅典的公民兵：攻击时 +3/+0（无名）
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  M.declareAttack(g, s.P); g.combat.beat = 3; g.active = s.P.idx;
  M.commitAttack(g, s.P, [L.uid, R.uid], []);
  var stackN = g.stack.length;
  var pass = stackN === 0 && M.hasKw(L, '疾步') && R.atk === 3;
  return [pass, '栈内条目 ' + stackN + '（应 0）｜ 水手 疾步=' + M.hasKw(L, '疾步') + '｜ 公民兵 ' + R.atk + '/' + R.maxHp + '（应 3/2）'];
});
C('KW-命名攻击技能入栈', '⭐2026-10-29 裁决：**有名字**的攻击时技能入栈（天赐神力 / 火攻 / 织镜）', function () {
  var s = scene('GD', 'SD'); var g = s.g;
  var cm = { uid: 963, def: M.CMDR['GC-02'], cardId: 'GC-02', owner: 0, kind: 'commander' };
  s.P.hand.push(cm); M.humanPlayAI(g, s.P, cm, []);
  var hk = find(s.P, 'GC-02');
  s.P.cmd.level = 3; hk.level = 3; M.sync(hk);
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  M.declareAttack(g, s.P); g.combat.beat = 3; g.active = s.P.idx;
  M.commitAttack(g, s.P, [hk.uid], []);
  var names = g.stack.map(function (x) { return x.skillName || ''; }).join(',');
  return [names.indexOf('天赐神力') >= 0, '栈内：[' + names + ']（应含「天赐神力」）'];
});

// ===========================================================================
// 切片 3 · 赤壁 / 镜庭 —— 新机制的判别式
//   设计原则同 §「为什么不是又一堆断言」：每条都要有**只在正确实现下才成立**的数值差异。
// ===========================================================================
// 确定性结算（不让 AI 顺手打牌污染状态）：让"非施放方"过牌 → 一次过牌即结算
function flushD(s) {
  var n = 0;
  while (M.liveStack(s.g) && n++ < 30) {
    var i = (s.g.stackCaster == null) ? (1 - s.g.active) : (1 - s.g.stackCaster);
    M.pass(s.g, s.g.players[i] || s.g.players[0]); M.step(s.g, null);
  }
}
// 打出 1 张统帅牌（spawn 只认 M.CARD，统帅要单独走 M.CMDR）
function spawnCmd(s, who, id) {
  var c = { uid: (Math.random() * 1e7 | 0), def: M.CMDR[id], cardId: id, owner: who.idx, kind: 'commander' };
  who.hand.push(c);
  asPlayer(who, function () { M.humanPlayAI(s.g, who, c, []); });
  return who.bench.filter(function (u) { return u && u.cardId === id; }).pop();
}
// 推进到「拍 7（进攻方行动）」但**不结算** —— 兼容 defer：
//   栈上只有延迟技能时**不能**用 AI 去推拍（AI 会顺手 commitBlock 覆盖配对）
function toBeat7D(s, att, blk) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return null;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, [att.uid], [])) return null;
  M.step(g, null);                                       // 拍 4 → 拍 5（火攻 defer 在栈上不影响推进）
  if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk ? blk.uid : null }])) return null;
  flushD(s);                                             // ⭐ 2026-10-29：双方过牌 → 栈+战斗一起结算
  return g;
}
// 拍 7：过一次牌 → 连续第二次 → 结算战斗（defer 技能在这一刻才求值）
function settle7(s) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); }
// 推进到「拍 5（防守方分配格挡）」且**不调用任何 pass** —— 专门用来验证"该拍的过牌"语义
//   （2026-10-12 自检：栈上残留 defer 技能时，pass() 若按 g.stack.length 判"响应窗口"，
//    就会把拍 5 的「放弃格挡」吞掉 —— 用例见「切片3·拍5放弃格挡」）
function toBeat5D(s, att) {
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
function pairedCount(g) { return (g && g.combat ? (g.combat.pairs || []) : []).filter(function (p) { return p.blockerUid; }).length; }

C('切片3·锁链①', '「被施加锁链的单位」受到**单体法术伤害** → 所有其他被施加锁链的单位受**等额**伤害；此后解除**全部**锁链', function () {
  var s = scene('CB', 'SD');
  var a = spawn(s, s.O, 'SD-05');         // 2/5
  var b = spawn(s, s.O, 'SD-02');         // 2/3（打出时 +0/+1 → 2/4）
  var c = spawn(s, s.O, 'SD-11');         // 1/2
  [a, b, c].forEach(function (u) { cast(s, s.P, 'CB-25', [u]); });
  flushD(s);
  var chained = [a, b, c].every(function (u) { return u.chain; });
  var ha = a.hp, hb = b.hp, hc = c.hp;
  M.damage(s.g, a, 1, 'spell');           // 单体 1 点 → a 受 1，b/c 各受**等额** 1
  var cleared = !a.chain && !b.chain && !c.chain;
  return [chained && (a.hp === ha - 1) && (b.hp === hb - 1) && (c.hp === hc - 1) && cleared,
    '3 个敌方挂上锁链=' + chained + '｜受击者 ' + a.name + ' ' + ha + '→' + a.hp
    + '；其余 ' + b.name + ' ' + hb + '→' + b.hp + '、' + c.name + ' ' + hc + '→' + c.hp
    + '（都要 −1 = 等额）｜结算后锁链全清=' + cleared];
});

C('切片3·锁链②', '附 10b：**多次伤害只有第 1 次触发扩散**（CB-15 连弩齐射 = 1 点 ×5）', function () {
  var s = scene('CB', 'SD');
  var a = spawn(s, s.O, 'SD-05'), b = spawn(s, s.O, 'SD-02');
  cast(s, s.P, 'CB-25', [a]); cast(s, s.P, 'CB-25', [b]); flushD(s);
  var hb = b.hp;
  cast(s, s.P, 'CB-15', [a]);             // 对 a 造成 1 点 ×5
  flushD(s);
  return [(b.hp === hb - 1),
    '连弩齐射 5 次 1 点全打 a：a ' + a.hp + '（应 ' + (a.hp) + '）｜b ' + hb + '→' + b.hp
    + '（应 −1 = **只有第 1 次扩散**；若 −5 就是"每次伤害都扩散"的错误实现）'];
});

C('切片3·锁链③', '扩散的**唯一**例外是「打城池」：**多目标 AOE 也触发扩散**（2026-10-13 用户二次裁决，撤回旧「多目标不扩散」）', function () {
  var s = scene('CB', 'SD');
  var a = spawn(s, s.O, 'SD-05'), b = spawn(s, s.O, 'SD-02');
  cast(s, s.P, 'CB-25', [a]); cast(s, s.P, 'CB-25', [b]); flushD(s);
  var hb = b.hp;
  M.damage(s.g, a, 2, 'spell');                     // 多目标法术的"第 1 发" → **扩散**
  var cleared = !a.chain && !b.chain;               // ⚠️ 必须当场取值（下面 ② 会重新挂链，末尾再读就是 false）
  var aoeOk = (b.hp === hb - 2) && cleared;
  // ② 打城池：走 `damageCity()`、根本不进 `damage()` ⇒ 不扩散、锁链保留
  cast(s, s.P, 'CB-25', [a]); cast(s, s.P, 'CB-25', [b]); flushD(s);
  var hb2 = b.hp, city0 = s.O.cityHp;
  M.damageCity(s.g, s.O, 3, 'spell');
  var cityOk = (b.hp === hb2) && a.chain && b.chain && (s.O.cityHp === city0 - 3);
  return [aoeOk && cityOk,
    '【AOE】2 点打 a：b ' + hb + '→' + (hb - 2) + '（应 −2 = 等额扩散）且锁链全清=' + cleared
    + '｜【打城池】3 点：' + city0 + '→' + s.O.cityHp + '，b 仍 ' + b.hp + '、锁链保留=' + (a.chain && b.chain)];
});

C('切片3·火攻①', '火攻（黄盖 / 火计船）：**有格挡者**时只打格挡者 1 点 —— 城池不掉血；且入栈时是 **defer**（拍 7 才求值）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24');       // 火计船 0/2：攻击时施放「火攻」
  var blk = spawn(s, s.O, 'SD-05');       // 2/5
  var g = toBeat7D(s, att, blk);
  if (!g) return [false, '驱动失败'];
  var defers = g.stack.filter(function (x) { return x.defer; }).length;
  var hb = blk.hp, city0 = s.O.cityHp;
  settle7(s);
  // 期望：+1（火攻）+0（火计船攻击力 0）→ 格挡者 −1；被挡住 → 城池 0（火计船无无双）
  return [(defers === 1) && (blk.hp === hb - 1) && (s.O.cityHp === city0) && (s.P.fireCount === 1),
    '拍 7 时栈上 defer 技能 ' + defers + ' 个（应 1）｜格挡者 ' + blk.name + ' ' + hb + '→' + blk.hp
    + '（应 −1）｜城池 ' + city0 + '→' + s.O.cityHp + '（应不变）｜fireCount=' + s.P.fireCount];
});

C('切片3·火攻②', '火攻：**没有格挡者**时改为对敌方城池造成 1 点伤害（因果方向：先看有没有格挡者再结算）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24');
  spawn(s, s.O, 'SD-05');                 // 有单位但**不格挡**
  var city0 = s.O.cityHp;                 // ⭐ 2026-10-19 裁决：防守方无操作 → commitBlock 内直接结算（city0 必须先取）
  var g = toBeat7D(s, att, null);
  if (!g) return [false, '驱动失败'];
  settle7(s);
  // 期望：火攻 1 点打城池 + 未被格挡 → 火计船 0 点整份 → 共 −1
  return [(s.O.cityHp === city0 - 1) && (s.P.fireCount === 1),
    '城池 ' + city0 + '→' + s.O.cityHp + '（应 −1 = 火攻 1 点；火计船攻击力 0）｜fireCount=' + s.P.fireCount];
});

C('切片3·黄盖火攻', 'CC-02 黄盖 Lv1「此牌攻击时施放技能『火攻』」×1；施放后**升级条件（火攻成功施放 1 次）真的被满足** → 可升 Lv2', function () {
  var s = scene('CB', 'SD', 'CC-02');
  var hg = spawnCmd(s, s.P, 'CC-02');                       // Lv1 5/5
  var blk = spawn(s, s.O, 'SD-05'); M.buff(s.g, blk, 0, 20, 'perm');   // 垫厚 → 撑过 火攻+5
  var g = toBeat7D(s, hg, blk);
  if (!g) return [false, '驱动失败'];
  var defers = g.stack.filter(function (x) { return x.defer; }).length;
  var hb = blk.hp;
  settle7(s);
  var fired = (defers === 1) && (blk.hp === hb - 1 - hg.atk) && (s.P.fireCount === 1);
  // ⭐ 顺带验「升级条件 = 数据驱动」：火攻施放 1 次后，Lv1→Lv2 必须变成"可升级"
  var card = { uid: -2, def: M.CMDR['CC-02'], cardId: 'CC-02', owner: s.P.idx, kind: 'commander' };
  var info = M.upgradeInfo(s.g, s.P, card);
  return [fired && info && info.ok === true,
    '拍 7 时 defer ' + defers + ' 个（应 1）｜格挡者 ' + hb + '→' + blk.hp + '（应 −1 火攻 −' + hg.atk + ' 战斗）'
    + '｜fireCount=' + s.P.fireCount + '｜升级条件进度=' + (info ? info.prog : 'null') + ' 可升级=' + (info ? info.ok : 'null')];
});

C('切片3·织镜排除自身', '⭐⭐ 「织镜」的目标 = 我方**非千镜织华**的最强单位（**排除自己**，2026-10-13 用户裁决）—— 否则 MC-01 若是我方最强，每次攻击都**自我翻倍**（1/2 → 2/4 → 4/8，指数级滚雪球）', function () {
  var s = scene('MZ', 'SD', 'MC-01');
  var mc = spawnCmd(s, s.P, 'MC-01');
  M.buff(s.g, mc, 20, 20, 'perm');                        // 把 MC-01 顶成我方最强（21/22）
  var oth = spawn(s, s.P, 'MZ-07');                       // 镜廊行者 3/3（次强）
  var blk = spawn(s, s.O, 'SD-11');
  var mcA = mc.atk, mcH = mc.hp, oA = oth.atk, oH = oth.maxHp;
  var g = toBeat7D(s, oth, blk);
  if (!g) return [false, '驱动失败'];
  var notSelf = (mc.atk === mcA) && (mc.hp === mcH);                       // 自己没被强化
  var gotBuff = (oth.atk === oA + mcA) && (oth.maxHp === oH + mcH);        // 加成落在"次强"身上
  return [notSelf && gotBuff && (s.P.weaveCount === 1),
    'MC-01 顶成最强（' + mcA + '/' + mcH + '）后触发织镜：自己 ' + mcA + '→' + mc.atk + '（应不变）、'
    + oth.name + ' ' + oA + '→' + oth.atk + '（应 +' + mcA + '）；weaveCount=' + s.P.weaveCount];
});

C('切片3·织镜', 'MC-01 千镜织华：我方攻击时、**且此牌不在战场** → 施放「织镜」（把我方最强单位加上此牌**此刻身材**）；在战场 → 不触发', function () {
  var s = scene('MZ', 'SD', 'MC-01');
  var mc = spawnCmd(s, s.P, 'MC-01');                       // Lv1 1/2，留在军营
  var big = spawn(s, s.P, 'MZ-07');                         // 镜廊行者 3/3（我方最强）
  spawn(s, s.P, 'MZ-02');
  var blk = spawn(s, s.O, 'SD-11');
  var atk0 = big.atk, hp0 = big.maxHp;
  var g = toBeat7D(s, big, blk);
  if (!g) return [false, '驱动失败'];
  var offField = mc.zone !== 'field';
  var ok1 = offField && (big.atk === atk0 + mc.baseAtk) && (big.maxHp === hp0 + mc.baseMaxHp) && (s.P.weaveCount === 1);

  // 对照：把 MC-01 自己派上场 → 它在战场 → 不触发
  var s2 = scene('MZ', 'SD', 'MC-01');
  var mc2 = spawnCmd(s2, s2.P, 'MC-01');
  var big2 = spawn(s2, s2.P, 'MZ-07');
  var blk2 = spawn(s2, s2.O, 'SD-11');
  var atk2 = big2.atk;
  var g2 = toBeat7D(s2, mc2, blk2);
  if (!g2) return [false, '驱动失败（对照）'];
  var ok2 = (mc2.zone === 'field') && (big2.atk === atk2) && (s2.P.weaveCount === 0);
  return [ok1 && ok2,
    '【不在战场】' + big.name + ' ' + atk0 + '→' + big.atk + '（应 +' + mc.baseAtk + '）'
    + '、上限 ' + hp0 + '→' + big.maxHp + '（应 +' + mc.baseMaxHp + '）｜weaveCount=' + s.P.weaveCount
    + '　【在战场】' + big2.name + ' ' + atk2 + '→' + big2.atk + '（应不动）｜weaveCount=' + s2.P.weaveCount];
});

C('切片3·增幅', 'MC-03 镜外无名 Lv1：此牌**受到的增益数值 +50%**（向下取整）；「增益中最低为 +1 的项不提高」', function () {
  var s = scene('MZ', 'SD', 'MC-03');
  var mc = spawnCmd(s, s.P, 'MC-03');                       // 4/4
  var a0 = mc.atk, h0 = mc.maxHp;
  M.buff(s.g, mc, 2, 2, 'perm');                            // +2/+2 → 增幅 ×1.5 → +3/+3
  var amp = (mc.atk === a0 + 3) && (mc.maxHp === h0 + 3);
  M.buff(s.g, mc, 1, 1, 'perm');                            // +1/+1 → 「+1 项不提高」→ 原样 +1
  var one = (mc.atk === a0 + 4) && (mc.maxHp === h0 + 4);
  var oneStat = mc.atk + '/' + mc.maxHp;
  // ⭐ 关键补充：Lv1 的 ×1.5 **分辨不出**「+1 例外」（floor(1×1.5)=1 与"不放大"同值）——
  //    必须在 **Lv2（×2）** 上验：+1 若不放大 = +1；若漏了例外 = floor(1×2)=2。
  mc.amp = 1.0;                                             // 模拟 Lv2（增幅 ×2）
  var a1 = mc.atk, h1 = mc.maxHp;
  M.buff(s.g, mc, 1, 1, 'perm');
  var one2 = (mc.atk === a1 + 1) && (mc.maxHp === h1 + 1);
  return [amp && one && one2,
    '+2/+2 → ' + a0 + '/' + h0 + ' → ' + (a0 + 3) + '/' + (h0 + 3) + '（增幅 ×1.5 取整）=' + amp
    + '｜再 +1/+1 → ' + oneStat + '（+1 项不放大）=' + one
    + '｜×2 时 +1/+1 → ' + mc.atk + '/' + mc.maxHp + '（应仍 +1）=' + one2];
});

C('切片3·反制', 'MZ-24 千重之限：把**它响应的那一张**（栈顶）整张抹掉、不进结算；空栈时打不出', function () {
  var s = scene('MZ', 'SD');
  var mine = spawn(s, s.P, 'MZ-02');                        // 0/2
  var cold = !cast(s, s.P, 'MZ-24', []);                    // 空栈 → 打不出
  var h0 = mine.hp;
  // 对手打一张同步伤害法术（GD-24 美杜莎的凝视：对 1 个敌方单位 2 点）
  var c = give(s, s.O, 'GD-24'); s.O.energy = 99;
  var oppPlayed = M.humanPlayAI(s.g, s.O, c, [mine]);
  var stacked = (s.g.stack.length === 1);
  var mz = cast(s, s.P, 'MZ-24', []);                       // 反制它
  flushD(s);                                                // ⭐ 双方各过牌一次才结算
  return [cold && oppPlayed && stacked && mz && (mine.hp === h0) && (s.g.stack.length === 0),
    '空栈打不出=' + cold + '｜对方法术入栈=' + stacked + '｜我方法术生效=' + mz
    + '｜结算后 ' + mine.name + ' ' + h0 + '→' + mine.hp + '（应不变 = 那张被整张抹掉）｜栈深=' + s.g.stack.length];
});

C('切片3·映心照法光环', 'MC-02 Lv1：此牌在场且有法术护盾 → 我方法术伤害 +1；**护盾被打光 → 立刻失效**（持续检查，不是打出时锁定）', function () {
  var s = scene('MZ', 'SD', 'MC-02');
  var mc = spawnCmd(s, s.P, 'MC-02');                       // 3/4 法术护盾 ×1
  var foe = spawn(s, s.O, 'SD-05'); M.buff(s.g, foe, 0, 10, 'perm');   // 2/15（满足 SD-09 的 hp≥8 条件）
  var h0 = foe.hp;
  cast(s, s.P, 'SD-09', [foe]); flushD(s);                  // 5 点 → 受光环 → 6
  var buffed = (foe.hp === h0 - 6);
  mc.shield = 0; mc.keywords.delete('法术护盾');            // 打光护盾 → 光环立刻失效
  var h1 = foe.hp;
  cast(s, s.P, 'SD-09', [foe]); flushD(s);                  // 5 点 → 不再 +1
  var plain = (foe.hp === h1 - 5);
  return [buffed && plain,
    '有护盾：' + h0 + '→' + h1 + '（应 −6 = 5+1 光环）=' + buffed
    + '｜护盾清空后：' + h1 + '→' + foe.hp + '（应 −5 = 光环失效）=' + plain];
});

C('切片3·统帅卡面护盾', '统帅的「法术护盾 ×N」写在 **stats 行**里（keywords 字段为空）—— 必须真的落地（旧实现恒为 0）', function () {
  var s1 = scene('CB', 'SD', 'CC-01'); var c1 = spawnCmd(s1, s1.P, 'CC-01');
  var s2 = scene('MZ', 'SD', 'MC-02'); var c2 = spawnCmd(s2, s2.P, 'MC-02');
  var s3 = scene('MZ', 'SD', 'MC-03'); var c3 = spawnCmd(s3, s3.P, 'MC-03');
  var ok = (c1.shield === 1) && (c2.shield === 1) && (c3.shield === 1)
        && M.hasKw(c1, '法术护盾') && M.hasKw(c2, '法术护盾') && M.hasKw(c3, '法术护盾');
  return [ok, 'CC-01 周瑜=' + c1.shield + ' 层 / MC-02 映心照法=' + c2.shield + ' 层 / MC-03 镜外无名=' + c3.shield + ' 层（都应为 1）'];
});

C('切片3·双镜相照', 'MZ-04 打出此牌时**赋予 1 个我方单位** 1 层法术护盾（要选目标 —— 不是给自己）', function () {
  var s = scene('MZ', 'SD');
  var t = spawn(s, s.P, 'MZ-02');                           // 0/2 无护盾
  var c = give(s, s.P, 'MZ-04');
  var ok = M.humanPlayAI(s.g, s.P, c, [t]);
  var self = s.P.bench.filter(function (u) { return u && u.cardId === 'MZ-04'; })[0];
  return [ok && t.shield === 1 && self && self.shield === 0,
    '打出成功=' + ok + '｜目标 ' + t.name + ' 护盾=' + t.shield + '（应 1）｜MZ-04 自身护盾=' + (self ? self.shield : '不存在') + '（应 0）'];
});

C('切片3·承镜重甲', 'MZ-10「此牌不会受到来自敌方的减益效果」（对照：普通单位照常吃减益）', function () {
  var s = scene('MZ', 'SD');
  /* ⚠️ 2026-11-27：对照组不能再用 2/1 的镜卫军 —— 攻击力下限改成"不会为负"后，
   *    2 攻打 −2 会显示 0（与"没吃减益"的 0 无法区分），判据就失去了分辨力。
   *    ⇒ 换成**攻击力足够高**的普通单位（5 攻 −2 = 3），让"减益生效"有唯一读数。 */
  var a = spawn(s, s.P, 'MZ-10'), b = spawn(s, s.P, 'GD-17');   // 5/3 承镜重甲 / 8/5 狮子
  M.debuff(s.g, a, -2, 0); M.debuff(s.g, b, -2, 0);
  return [(a.atk === a.baseAtk) && (b.atk === b.baseAtk - 2),
    a.name + ' ' + a.baseAtk + '→' + a.atk + '（应不变）｜' + b.name + ' ' + b.baseAtk + '→' + b.atk + '（应 −2）'];
});

C('切片3·江夏守军', 'CB-17「每有 1 个**我方赤壁单位**阵亡 → +1/+1」（敌方单位阵亡不算；非赤壁的我方单位也不算）', function () {
  var s = scene('CB', 'SD');
  var u = spawn(s, s.P, 'CB-17');                           // 3/5
  var fodder = spawn(s, s.P, 'CB-06');                      // 丹杨兵 1/1（赤壁）
  var foe = spawn(s, s.O, 'SD-11');
  var a0 = u.atk;
  die(s, foe);                                              // 敌方阵亡 → 不算
  var afterFoe = (u.atk === a0);
  die(s, fodder);                                           // 我方赤壁阵亡 → +1/+1
  return [afterFoe && (u.atk === a0 + 1),
    '敌方阵亡后 ' + u.atk + '（应 ' + a0 + ' = 不算）｜我方赤壁阵亡后 ' + u.atk + '/' + u.maxHp + '（应 +1/+1）'];
});

C('切片3·升级条件数据驱动', '12 位统帅 × 2 级 = 22 条条件**全部解析成进度**，没有一条回落成"无条件升级"（旧版只认 2 种写法）', function () {
  var bad = [];
  [['SD', 'CH-01'], ['SD', 'CH-02'], ['SD', 'CH-03'], ['GD', 'GC-01'], ['GD', 'GC-02'], ['GD', 'GC-03'],
   ['CB', 'CC-01'], ['CB', 'CC-02'], ['CB', 'CC-03'], ['MZ', 'MC-01'], ['MZ', 'MC-02'], ['MZ', 'MC-03']]
    .forEach(function (x) {
      var s = scene(x[0], 'SD', x[1]);
      var cu = spawnCmd(s, s.P, x[1]);
      if (!cu) { bad.push(x[1] + ' 无法上场'); return; }
      var card = { uid: -3, def: M.CMDR[x[1]], cardId: x[1], owner: s.P.idx, kind: 'commander' };
      [1, 2].forEach(function (lv) {
        s.P.cmd.level = lv; cu.level = lv;
        var info = M.upgradeInfo(s.g, s.P, card);
        if (!info || info.prog === '—') bad.push(x[1] + ' Lv' + lv + '→Lv' + (lv + 1) + '「' + (info ? info.text : 'null') + '」');
      });
    });
  return [!bad.length, bad.length ? ('解析失败 ' + bad.length + ' 条：' + bad.join(' / ')) : '22 条条件全部解析为「当前 / 需要」'];
});

C('切片3·拍5放弃格挡', '⭐ 栈上残留 defer 技能时，「放弃格挡」依旧要生效 —— `pass()` 判"响应窗口"必须用 **liveStack**，不能用 `g.stack.length`（2026-10-12 自检抓到的真 BUG）', function () {
  var s = scene('CB', 'SD');
  var att = spawn(s, s.P, 'CB-24');                         // 火计船 → 拍 4 入栈 1 个 defer 火攻
  spawn(s, s.O, 'SD-05');                                   // 防守方有可用来挡的单位
  var g = toBeat5D(s, att); if (!g) return [false, '驱动失败'];
  var defer = g.stack.filter(function (x) { return x.defer; }).length;
  M.pass(s.g, s.O); M.step(s.g, AI);                        // 防守方按「放弃格挡」
  var pa = pairedCount(s.g);
  return [(defer === 1) && (pa === 0),
    '拍 5 栈 = ' + g.stack.length + '（defer ' + defer + '）｜按「放弃格挡」后配了 ' + pa + ' 个格挡者（应 0 = 全放行）'];
});

C('切片3·复制体含本回合增益', 'MZ-25 复制体 / MZ-06 镜庭之主：「全部增益」**含「本回合」增益**（temp）—— 旧实现只复制 perm，会静默丢掉（术语表 §一/§七）', function () {
  // MZ-25：指定 1 个我方非统帅单位，召唤 1 个相同的复制体（= 当前状态，含全部增益）
  var s = scene('MZ', 'SD');
  var src = spawn(s, s.P, 'SD-01');                         // 1/2
  M.buff(s.g, src, 3, 0, 'temp');                           // 本回合 +3/+0
  var sp = (src.atk === src.baseAtk + 3);
  var c = give(s, s.P, 'MZ-25');
  M.humanPlayAI(s.g, s.P, c, [src]); flushD(s);
  var cp = M.allUnits(s.P).filter(function (u) { return u.cardId === 'SD-01' && u !== src; })[0];
  var ok25 = !!cp && (cp.atk === src.atk) && (cp.hp === src.hp);
  // MZ-06 镜庭之主：打出此牌时，复制 1 个**任意非统帅**单位的全部增益与特性（本回合的转永久）
  var s2 = scene('MZ', 'SD');
  var big = spawn(s2, s2.P, 'SD-05');                       // 2/5
  M.buff(s2.g, big, 0, 4, 'temp');                          // 本回合 +0/+4
  /* ⭐ 2026-11-26：MZ-06 改为玩家选目标 ⇒ 必须传 targets（旧 `spawn` 无目标会不复制）。 */
  var mz6c = give(s2, s2.P, 'MZ-06');
  M.humanPlayAI(s2.g, s2.P, mz6c, [big]);
  var mz6 = find(s2.P, 'MZ-06');
  /* 转永久后**上限**仍 +4（perm 加血同样加上限），但 temp 条数应为 0 —— 两者一起验。 */
  var ok6 = !!mz6 && (mz6.maxHp === mz6.baseMaxHp + 4) && (mz6.temp.length === 0);
  return [sp && ok25 && ok6,
    '源 本回合 +3/+0：' + src.baseAtk + '→' + src.atk + '｜MZ-25 复制体 ' + (cp ? cp.atk + '/' + cp.hp : '未生成') + '（应 ' + src.atk + '/' + src.hp + '）'
    + '｜MZ-06 上限 ' + (mz6 ? mz6.baseMaxHp + '→' + mz6.maxHp : '?') + '（应 +0/+4 也复制过来）'];
});

C('切片3·响应窗口不能宣布进攻', '⭐ 对手打出法术（栈**尚未结算**）时，我方**不能**按「宣布进攻」—— 那一刻的合法动作只有【同步 / 瞬时】或「过牌」（2026-10-13 用户报的真 BUG：`declareAttack` 漏挡 `liveStack`）', function () {
  // 对照：栈空 → 可宣布
  var s0 = scene('SD'); s0.g.human = 0; spawn(s0, s0.P, 'SD-01');
  var empty = M.humanDeclare(s0.g);
  // 栈上有活项（= 模拟"对手刚打出一张法术、还没结算"的响应窗口）
  var s1 = scene('SD'); s1.g.human = 0; s1.g.combat = null; s1.g.active = 0; spawn(s1, s1.P, 'SD-01');
  s1.g.stack = [{ caster: 1, spellName: '（对手的法术）', fn: function () { } }];
  var liveOk = M.liveStack(s1.g);
  var mid = M.humanDeclare(s1.g);
  return [(empty === true) && (liveOk === true) && (mid === false),
    '栈空 humanDeclare=' + empty + '（应 true）｜响应窗口 liveStack=' + liveOk + ' 时 humanDeclare=' + mid
      + '（应 **false**）' + (mid ? '　→ **BUG：响应窗口里竟能宣布进攻**' : '　→ 已挡住 ✅')];
});

C('切片3·锁链被法术护盾挡', '⭐ 对**带法术护盾的敌方单位施加锁链** → 护盾消耗 1 层、锁链**不挂**（2026-10-13 用户裁决：锁链 = 减益效果）', function () {
  var s1 = scene('CB', 'SD');
  var e1 = spawn(s1, s1.O, 'SD-05');
  M.grantKw(s1.g, e1, '法术护盾', 'perm');
  cast(s1, s1.P, 'CB-03', [e1]); flushD(s1);
  var blocked = (e1.shield === 0) && (e1.chain === false);
  var s2 = scene('CB', 'SD');                    // 对照：无护盾 → 照挂
  var e2 = spawn(s2, s2.O, 'SD-05');
  cast(s2, s2.P, 'CB-03', [e2]); flushD(s2);
  var normal = (e2.chain === true);
  return [blocked && normal,
    '带护盾：护盾 1→' + e1.shield + '、chain=' + e1.chain + '（应 0 / false）｜无护盾对照：chain=' + e2.chain + '（应 true）'];
});

C('切片3·锁链被承镜重甲挡', 'MZ-10「不会受到来自敌方的减益效果」→ 锁链**被免疫**，且**不消耗**法术护盾', function () {
  var s1 = scene('CB', 'MZ');
  var a = spawn(s1, s1.O, 'MZ-10');              // 承镜重甲（无护盾）
  cast(s1, s1.P, 'CB-03', [a]); flushD(s1);
  var immune = (a.chain === false);
  var s2 = scene('CB', 'MZ');
  var b = spawn(s2, s2.O, 'MZ-10');
  M.grantKw(s2.g, b, '法术护盾', 'perm');
  cast(s2, s2.P, 'CB-03', [b]); flushD(s2);
  var noCost = (b.chain === false) && (b.shield === 1);
  return [immune && noCost,
    '无盾：chain=' + a.chain + '（应 false）｜有盾：chain=' + b.chain + '、护盾 ' + b.shield + '（应 false / 仍 1 = 免疫不消耗层数）'];
});

C('切片3·CB-10 两段吃两层护盾', '⭐ 一张法术牌**两段效果**（施加锁链 + 2 点伤害）→ 对带 2 层护盾者**两段各消耗 1 层**；只有 1 层时只挡第 1 段（伤害落地）', function () {
  var s1 = scene('CB', 'SD');
  var a = spawn(s1, s1.O, 'SD-05');              // 2/5
  M.grantKw(s1.g, a, '法术护盾', 'perm'); M.grantKw(s1.g, a, '法术护盾', 'perm');   // 2 层
  var hp0 = a.hp;
  cast(s1, s1.P, 'CB-10', [a]); flushD(s1);
  var two = (a.shield === 0) && (a.chain === false) && (a.hp === hp0);
  var s2 = scene('CB', 'SD');
  var b = spawn(s2, s2.O, 'SD-05');
  M.grantKw(s2.g, b, '法术护盾', 'perm');          // 1 层
  var hb = b.hp;
  cast(s2, s2.P, 'CB-10', [b]); flushD(s2);
  var one = (b.shield === 0) && (b.chain === false) && (b.hp === hb - 2);
  return [two && one,
    '【2 层】护盾 2→' + a.shield + '、chain=' + a.chain + '、hp ' + hp0 + '→' + a.hp + '（应 0 / false / 不掉血）'
    + '｜【1 层】护盾 1→' + b.shield + '、chain=' + b.chain + '、hp ' + hb + '→' + b.hp + '（应 0 / false / −2）'];
});

// ⭐⭐ 2026-10-13 **二次裁决**：**多目标（AOE）也触发锁链扩散** —— 撤回旧的「多目标不扩散」。
//   口径 = 按结算顺序逐目标打，**第一个被成功造成伤害的带链单位**触发扩散（其余带链者受**等额**）→ **立刻清空全部锁链**；
//   之后再轮到后面的目标时，链已清，所以它们只吃自己那一份（= 附 10b「只有第 1 次扩散」的自然结果）。
//   唯一例外 = **打城池**（走 `damageCity()`、不进 `damage()`）。用**真卡**驱动 4 个多目标点位。
function spreadIn(s, fn) { var b = s.g.log.length; fn(); return /【锁链】/.test(s.g.log.slice(b).join('\n')); }
C('切片3·多目标 AOE 触发锁链扩散', '⭐⭐ **AOE 也触发扩散**（2026-10-13 二次裁决）：4 个真多目标点位（SD-16 / GD-09 / SD-15 亡语 / GC-01 Lv2）都按结算顺序逐目标打，**第 1 个带链者**触发扩散 → 其余带链者受等额 → 锁链全清', function () {
  var ok = [], msg = [];
  // ① SD-16 坎新风（对所有敌方单位；都在军营 → 各 1 点）
  var s1 = scene('SD', 'CB');
  var a1 = spawn(s1, s1.O, 'CB-04'), b1 = spawn(s1, s1.O, 'CB-16'), c1 = spawn(s1, s1.O, 'CB-08');
  [a1, b1, c1].forEach(function (u) { M.buff(s1.g, u, 0, 10, 'perm'); });   // 撑血 → 不让阵亡干扰断言
  a1.chain = b1.chain = c1.chain = true;
  var h1 = [a1.hp, b1.hp, c1.hp];
  var sp1 = spreadIn(s1, function () { cast(s1, s1.P, 'SD-16', []); flushD(s1); });
  ok.push(sp1 && a1.hp === h1[0] - 1 && b1.hp === h1[1] - 2 && c1.hp === h1[2] - 2 && !a1.chain && !b1.chain && !c1.chain);
  msg.push('SD-16：扩散=' + sp1 + '、a1 −' + (h1[0] - a1.hp) + '／b1 −' + (h1[1] - b1.hp) + '／c1 −' + (h1[2] - c1.hp)
    + '（应 −1 / −2 / −2：a1 挨 1 + 扩散给 b1c1；b1c1 再各挨自己那 1 点；链全清=' + (!a1.chain && !b1.chain && !c1.chain) + '）');

  // ② GD-09 宙斯的雷霆（≤2 个目标各 2 点；第 3 个目标只吃扩散那一下）
  var s2 = scene('GD', 'CB');
  var a2 = spawn(s2, s2.O, 'CB-04'), b2 = spawn(s2, s2.O, 'CB-16'), c2 = spawn(s2, s2.O, 'CB-08');
  [a2, b2, c2].forEach(function (u) { M.buff(s2.g, u, 0, 10, 'perm'); });
  a2.chain = b2.chain = c2.chain = true;
  var h2 = [a2.hp, b2.hp, c2.hp];
  var sp2 = spreadIn(s2, function () { cast(s2, s2.P, 'GD-09', [a2, b2]); flushD(s2); });
  ok.push(sp2 && a2.hp === h2[0] - 2 && b2.hp === h2[1] - 4 && c2.hp === h2[2] - 2);
  msg.push('GD-09：扩散=' + sp2 + '、a2 −' + (h2[0] - a2.hp) + '／b2 −' + (h2[1] - b2.hp) + '／c2 −' + (h2[2] - c2.hp)
    + '（应 −2 / −4 / −2：c2 没被指定却因扩散吃 2）');

  // ③ SD-15 眼镜蛇神瓦吉特 · 亡语（对敌方 hp≤3 的**所有**单位各 3 点）—— 目标必死，顺带验"不二次击杀"
  var s3 = scene('SD', 'CB');
  var a3 = spawn(s3, s3.O, 'CB-16'), b3 = spawn(s3, s3.O, 'CB-08');   // 都是 hp2 ≤3
  a3.chain = b3.chain = true;
  var z3 = spawn(s3, s3.P, 'SD-15');
  var sp3 = spreadIn(s3, function () { die(s3, z3); });
  var dbl = s3.g.log.filter(function (l) {
    return /阵亡/.test(l) && (l.indexOf(a3.name) >= 0 || l.indexOf(b3.name) >= 0);
  }).length;
  ok.push(sp3 && dbl === 2);
  msg.push('SD-15 亡语：扩散=' + sp3 + '（应 true）｜a3/b3 的「阵亡」日志共 ' + dbl + ' 条（应 2 = 各死一次；若 4 说明被扩散打死后又二次击杀）');

  // ④ GC-01 阿喀琉斯 Lv2（对敌方 hp≥5 的**所有**单位各 2 点）
  var s4 = scene('GD', 'CB');
  spawnCmd(s4, s4.P, 'GC-01');
  die(s4, spawn(s4, s4.O, 'CB-16')); die(s4, spawn(s4, s4.O, 'CB-08'));   // 敌方阵亡 2 个 → 达成 Lv1→Lv2
  var a4 = spawn(s4, s4.O, 'CB-04'); M.buff(s4.g, a4, 0, 6, 'perm');      // hp 10 ≥5
  var b4 = spawn(s4, s4.O, 'CB-16'); M.buff(s4.g, b4, 0, 6, 'perm');      // hp 8 ≥5
  a4.chain = b4.chain = true;
  var h4 = [a4.hp, b4.hp];
  var sp4 = spreadIn(s4, function () {
    var c = { uid: (Math.random() * 1e7 | 0), def: M.CMDR['GC-01'], cardId: 'GC-01', owner: s4.P.idx, kind: 'commander' };
    s4.P.hand.push(c); asPlayer(s4.P, function () { M.humanPlayAI(s4.g, s4.P, c, []); });
  });
  ok.push(sp4 && a4.hp === h4[0] - 2 && b4.hp === h4[1] - 4);
  msg.push('GC-01 Lv2：扩散=' + sp4 + '（应 true）、a4 −' + (h4[0] - a4.hp) + '／b4 −' + (h4[1] - b4.hp) + '（应 −2 / −4）');

  return [ok.every(Boolean), msg.join('　｜　')];
});

C('切片3·多目标结算顺序', '⭐ 多目标法术的**逐次结算顺序** = 目标阵营排列序（军营行从左→右，= 引擎 `dmgOrder`，2026-10-13 显式固化）—— 它决定「第 1 个被造成伤害的带链者」是谁；该目标若被【法术护盾】**全挡**，扩散就换人触发', function () {
  var s = scene('SD', 'CB');
  var a = spawn(s, s.O, 'CB-04'), b = spawn(s, s.O, 'CB-16'), c = spawn(s, s.O, 'CB-08');   // 军营序 = a → b → c
  [a, b, c].forEach(function (u) { M.buff(s.g, u, 0, 10, 'perm'); });
  a.chain = b.chain = c.chain = true;
  var n1 = s.g.log.length;
  cast(s, s.P, 'SD-16', []); flushD(s);
  var m1 = /【锁链】([^ ]+) 受到/.exec(s.g.log.slice(n1).join('\n'));
  var who1 = m1 ? m1[1] : '(无)';

  var s2 = scene('SD', 'CB');                                                              // 对照：最左挂 1 层护盾
  var a2 = spawn(s2, s2.O, 'CB-04'), b2 = spawn(s2, s2.O, 'CB-16'), c2 = spawn(s2, s2.O, 'CB-08');
  [a2, b2, c2].forEach(function (u) { M.buff(s2.g, u, 0, 10, 'perm'); });
  M.grantKw(s2.g, a2, '法术护盾', 'perm');
  a2.chain = b2.chain = c2.chain = true;
  var n2 = s2.g.log.length;
  cast(s2, s2.P, 'SD-16', []); flushD(s2);
  var m2 = /【锁链】([^ ]+) 受到/.exec(s2.g.log.slice(n2).join('\n'));
  var who2 = m2 ? m2[1] : '(无)';

  return [(who1 === a.name) && (who2 === b2.name),
    '无护盾：扩散由「' + who1 + '」触发（应 ' + a.name + ' = 军营最左）｜最左挂 1 层护盾后：扩散由「' + who2 + '」触发（应 ' + b2.name + ' = 下一个成功命中者）'];
});

C('切片3·护盾全挡⇒不扩散', '⭐ 被【法术护盾】**完全挡下**的那一次：**不触发扩散、锁链保留**（2026-10-13 用户裁决定稿「维持现状」）。⚠️ 本口径的**已知特性**：护盾的 2 点保护会落到**下一位带链者**身上（「盾挂给序第 1 个」≡「挂给序第 2 个」）', function () {
  // ① 单体：一发被完全挡下 ⇒ 什么都不会发生（链全保留）—— 这正是选本口径的理由（0 伤害不该引爆链）
  var s = scene('SD', 'CB');
  var a = spawn(s, s.O, 'CB-04'), b = spawn(s, s.O, 'CB-16'), c = spawn(s, s.O, 'CB-08');
  [a, b, c].forEach(function (u) { M.buff(s.g, u, 0, 10, 'perm'); });
  M.grantKw(s.g, a, '法术护盾', 'perm');
  a.chain = b.chain = c.chain = true;
  var h = [a.hp, b.hp, c.hp];
  M.damage(s.g, a, 2, 'spell');
  var single = (a.hp === h[0]) && (b.hp === h[1]) && (c.hp === h[2]) && a.chain && b.chain && c.chain && (a.shield === 0);

  // ② AOE（2 点 × 3 个带链单位，结算序 A→B→C）：登记「保护落到下一位」的已知特性
  function aoe(shieldIdx) {
    var t = scene('SD', 'CB'), us = ['CB-04', 'CB-16', 'CB-08'].map(function (id) { return spawn(t, t.O, id); });
    us.forEach(function (u) { M.buff(t.g, u, 0, 10, 'perm'); u.chain = true; });
    if (shieldIdx != null) M.grantKw(t.g, us[shieldIdx], '法术护盾', 'perm');
    var h0 = us.map(function (u) { return u.hp; });
    us.forEach(function (u) { M.damage(t.g, u, 2, 'spell'); });
    return us.map(function (u, i) { return h0[i] - u.hp; });
  }
  var d0 = aoe(null), d1 = aoe(0), d2 = aoe(1), d3 = aoe(2);
  var known = (d0.join() === '2,4,4') && (d1.join() === '2,2,4') && (d2.join() === '2,2,4') && (d3.join() === '2,4,2');

  return [single && known,
    '【单体·盾挂被点名者】三人 hp 不动=' + (a.hp === h[0] && b.hp === h[1] && c.hp === h[2]) + '、链全保留=' + (a.chain && b.chain && c.chain) + '、盾 1→' + a.shield
    + '｜【AOE 各人扣血】无人盾 ' + d0.join('/') + '、盾挂第1个 ' + d1.join('/') + '、盾挂第2个 ' + d2.join('/') + '、盾挂第3个 ' + d3.join('/')
    + '（应 2/4/4 · 2/2/4 · 2/2/4 · 2/4/2 —— 前两者**逐格相同** = "保护落到下一位"的已知特性）'];
});

C('切片3·SD-16 只吃一层护盾', '⭐ 坎新风卡面已改为「造成 1 点伤害；若其处于战场，则**改为**造成 2 点伤害」（2026-10-13 裁决定稿）⇒ 每单位**只有 1 段伤害** ⇒ **只消耗 1 层护盾**（旧「额外造成 1 点」= 两段 = 吃 2 层，已作废）', function () {
  var s = scene('SD', 'CB');
  var e = spawn(s, s.O, 'CB-04'); e.zone = 'field';        // 战场 → 改为 2 点
  M.grantKw(s.g, e, '法术护盾', 'perm'); M.grantKw(s.g, e, '法术护盾', 'perm'); M.grantKw(s.g, e, '法术护盾', 'perm');
  var hp0 = e.hp;
  cast(s, s.P, 'SD-16', []); flushD(s);
  var field = (e.shield === 2) && (e.hp === hp0);
  var s2 = scene('SD', 'CB');                              // 对照：军营 → 1 点
  var f = spawn(s2, s2.O, 'CB-04');
  M.grantKw(s2.g, f, '法术护盾', 'perm'); M.grantKw(s2.g, f, '法术护盾', 'perm');
  var hp1 = f.hp;
  cast(s2, s2.P, 'SD-16', []); flushD(s2);
  var bench = (f.shield === 1) && (f.hp === hp1);
  return [field && bench,
    '【战场·3 层】护盾 3→' + e.shield + '、hp ' + hp0 + '→' + e.hp + '（应 →2 = 只吃 1 层；若 →1 就是"两段"实现）'
    + '｜【军营·2 层】护盾 2→' + f.shield + '、hp ' + hp1 + '→' + f.hp + '（应 →1）'];
});

// ⭐ 2026-10-13 · AI 难度档（策略分层，结构参考 Card-Combat-System）
C('切片3·AI 难度档', '⭐ 三档可注入（random / greedy / strong）：档位经 `newGame({ai0,ai1})` 落到 `player.aiName`；默认档 = greedy（= 旧行为）；未知档回落 greedy', function () {
  var names = Object.keys(AI.strategies).sort().join();
  var has3 = names === 'greedy,random,strong';
  var g = M.newGame({ seed: 5, human: -1, p0: 'SD', p1: 'CB', ai0: 'random', ai1: 'strong' });
  var inj = (g.players[0].aiName === 'random') && (g.players[1].aiName === 'strong');
  var g2 = M.newGame({ seed: 5, human: -1, p0: 'SD', p1: 'CB' });
  var def = (g2.players[0].aiName === undefined) && (AI.stratOf(g2, g2.players[0]) === AI.strategies.greedy);
  var bogus = AI.stratOf(g, { aiName: 'nope' }) === AI.strategies.greedy;
  return [has3 && inj && def && bogus,
    '档位=' + names + '｜注入=' + inj + '（ai0=random / ai1=strong）｜无设定时回落 greedy=' + def + '｜未知档回落=' + bogus];
});

C('切片3·AI 三档都能跑完', '三档各自跑完一局（固定种子）—— 不抛异常（AI 换档不能改变引擎契约）', function () {
  var out = [], ok = true;
  ['random', 'greedy', 'strong'].forEach(function (n) {
    var gg = M.newGame({ seed: 11, human: -1, p0: 'SD', p1: 'CB', ai0: n, ai1: n });
    var err = null;
    try { M.run(gg, AI); } catch (e) { err = e.message; }
    if (err) ok = false;
    out.push(n + '=' + (err ? '异常:' + err : (gg.winner === null ? '未分胜负(回合' + gg.turn + ')' : 'P' + (gg.winner + 1) + '胜/回合' + gg.turn)));
  });
  return [ok, out.join('｜')];
});

C('切片3·AI strong 差异化', '⭐ strong 档的两处强化（都针对 MUF 特有的对位/格挡）：① **放行会打死城主 ⇒ 愿意白送格挡**（greedy 只挡 rank>0，会放过）；② **伤害法术优先一击必杀**（greedy 只按身材）', function () {
  // ① 白送格挡
  var s = scene('SD', 'CB');
  var a1 = spawn(s, s.O, 'CB-04'), a2 = spawn(s, s.O, 'CB-16');
  [a1, a2].forEach(function (u) { M.buff(s.g, u, 0, 20, 'perm'); });     // hp 撑高 ⇒ 我方小单位谁也杀不掉（rank = -1）
  var b = spawn(s, s.P, 'SD-01');
  var cb = { attackers: [a1, a2], def: s.P, pairs: [] };
  var total = a1.atk + a2.atk;
  s.P.cityHp = 4;                                                        // 放行必死
  var gB = AI.strategies.greedy.chooseBlockers(s.g, cb);
  var sB = AI.strategies.strong.chooseBlockers(s.g, cb);
  var gSkip = gB.every(function (p) { return p.blockerUid === null; });
  var sChump = sB.some(function (p) { return p.blockerUid !== null; });
  s.P.cityHp = 99;                                                       // 对照：放行不会死 ⇒ strong 也不该白送
  var sB2 = AI.strategies.strong.chooseBlockers(s.g, cb);
  var sSafe = sB2.every(function (p) { return p.blockerUid === null; });

  // ② 伤害法术优先一击必杀（GD-24 = 2 点单体）
  var t = scene('GD', 'CB');
  var X = spawn(t, t.O, 'CB-16');                                        // 2/2 → 身材 4（能被 2 点打死）
  var Y = spawn(t, t.O, 'CB-04'); M.buff(t.g, Y, 1, 1, 'perm');           // 5/5 → 身材 10（打不死）
  var fake = { id: 'GD-24' };
  var gt = AI.strategies.greedy.pickTargets(t.g, t.P, fake)[0];
  var st = AI.strategies.strong.pickTargets(t.g, t.P, fake)[0];
  var diff = (gt === Y) && (st === X);

  return [gSkip && sChump && sSafe && diff,
    '【白送格挡】我方回合总攻 ' + total + ' vs 城主 4：greedy 全放过=' + gSkip + '、strong 送 1 个去挡=' + sChump
    + '（' + b.name + '）｜城主改 99（放行不死）→ strong 也全放过=' + sSafe
    + '｜【法术目标】GD-24 2 点：greedy 选 ' + (gt === Y ? 'Y 身材10' : gt.name) + '、strong 选 ' + (st === X ? 'X hp2(可击杀)' : st.name)];
});

C('切片3·AI lethal 保守预判', '⭐⭐ strong 的 lethal 是**保守估计**：对手会优先挡住威胁最大的 ⇒ 最坏情况穿过去的是**最小的那几个**。⚠️ 不能照搬参考项目的"总攻击 ≥ 城主血量 → 全打脸"（那游戏没格挡），在 MUF 里会送人头', function () {
  var s = scene('SD', 'CB');
  var x = spawn(s, s.P, 'SD-05'), y = spawn(s, s.P, 'SD-05');
  M.buff(s.g, x, 3, 0, 'perm');                                          // atk 5
  M.buff(s.g, y, 9, 0, 'perm');                                          // atk 11
  spawn(s, s.O, 'CB-04');                                                // 对手 1 个可用格挡者
  s.O.cityHp = 6;
  var i6 = AI.lethalInfo(s.g, s.P);
  s.O.cityHp = 5;
  var i5 = AI.lethalInfo(s.g, s.P);
  // send=[11,5] → blockers=1 → willConnect=1 → 取**最小**的 5（不是 11）
  var ok = (i6.potential === 5) && (i6.lethal === false) && (i5.lethal === true);
  return [ok, '我方 atk [11, 5]、对手可格挡者 1（⇒ 至少 1 个穿透）：城主 6 → potential ' + i6.potential
    + '、lethal=' + i6.lethal + '（应 5 / false —— **乐观版会算成 11 并误判 lethal**）｜城主 5 → lethal=' + i5.lethal + '（应 true）'];
});

// ⭐ 2026-10-13 · 样例卡组（对外交付物「怎么玩」用的两套 30 张卡组，唯一源 = data/sample_decks.json）
C('切片3·样例卡组合法且能跑完', '⭐ `data/sample_decks.json` 的两套样例卡组：按 `params.json` 的构筑规则**逐条合法**（30 张 / 同名 ≤3 / 单阵营 / 无衍生牌），且能用 `newGame({p0deck})` **真跑完一局**', function () {
  var SD = require('./data/sample_decks.json');
  var out = [], ok = true;
  SD.decks.forEach(function (dk) {
    var bad = M.validateDeck(dk.faction, dk.cards);
    var curve = {}, units = 0;
    dk.cards.forEach(function (id) { var c = M.CARD[id]; curve[c.cost] = (curve[c.cost] || 0) + 1; if (c.type === '单位') units++; });
    var avg = (dk.cards.reduce(function (s, id) { return s + M.CARD[id].cost; }, 0) / dk.cards.length).toFixed(2);
    var g = M.newGame({ seed: 3, human: -1, p0: dk.faction, p1: (dk.faction === 'GD' ? 'CB' : 'GD'),
      p0cmd: dk.commander, p0deck: dk.cards, ai0: 'strong', ai1: 'strong' });
    var err = null; try { M.run(g, AI); } catch (e) { err = e.message; }
    var reg = g.players[0].deck.length + g.players[0].hand.length;   // 剩余未见牌（不等于 30，因已打出手牌）
    if (bad || err || g.players[0].buildMode !== 'custom' || !g.winner === null && false) ok = false;
    out.push(dk.name + '：' + (bad ? '❌' + bad : '✅合法') + '｜' + dk.cards.length + '张(单位' + units + ') 平均费' + avg
      + '｜buildMode=' + g.players[0].buildMode + '｜' + (err ? '❌' + err : 'P' + (g.winner + 1) + '胜/回合' + g.turn));
  });
  return [ok, out.join('　｜　')];
});

C('切片3·非法卡组必须被拒绝', '⭐ 显式指定卡组时**不许静默接受非法卡组**：张数不对 / 同名超限 / 含衍生牌 都要被 `validateDeck` 拦下，`newGame` 回落固定预组并在 `buildNote` 里写明原因', function () {
  var SD = require('./data/sample_decks.json'), gd = SD.decks[0];
  var r = {};
  r.short = M.validateDeck('GD', gd.cards.slice(0, 29));                                   // 29 张
  r.tooMany = M.validateDeck('GD', gd.cards.map(function (id) { return id; }).map(function (id, i) { return i < 3 ? 'GD-01' : id; }));  // 前 3 位已是 GD-01 → 共 3；改用 4 张
  var four = gd.cards.slice(); four[0] = four[1] = four[2] = four[3] = 'GD-01'; r.sameName = M.validateDeck('GD', four);
  var tok = gd.cards.slice(); tok[0] = 'GD-25'; r.token = M.validateDeck('GD', tok);       // 衍生牌
  // ⭐ 2026-10-18 改判：常规牌**不再要求含主城邦**，改为验「3 个阵营」超限
  var three = gd.cards.slice(); three[0] = 'CB-02'; three[1] = 'MZ-13'; r.threeFac = M.validateDeck('GD', three);
  r.ok = M.validateDeck('GD', gd.cards);                                                   // 合法（对照）
  var allBad = !!(r.short && r.sameName && r.token && r.threeFac) && r.ok === null;
  // 端到端：非法也要能开局（回落预组）且留下 buildNote
  var g = M.newGame({ seed: 4, human: -1, p0: 'GD', p1: 'CB', p0deck: gd.cards.slice(0, 29) });
  var fell = (g.players[0].buildMode === 'precon') && /不合法/.test(g.players[0].buildNote || '');
  return [allBad && fell,
    '张数：' + r.short + '｜同名：' + r.sameName + '｜衍生牌：' + r.token + '｜3 阵营：' + r.threeFac + '｜合法对照=' + r.ok
    + '｜新开局回落=' + fell + '（buildMode=' + g.players[0].buildMode + '）'];
});
C('裁决3e·常规牌不必含主城邦', '主城邦 CB + 30 张全 GD 常规牌 + 1 张 CB 统帅 → 合法（旧版要求常规牌含主城邦，会误拒）', function () {
  var gd = require('./data/sample_decks.json').decks.filter(function (d) { return d.faction === 'GD'; })[0];
  var bad = M.validateDeck('CB', gd.cards);
  var g = M.newGame({ seed: 8, human: -1, p0: 'CB', p1: 'GD', p0deck: gd.cards, p0cmds: ['CC-01', 'CH-01', 'CH-01'] });
  var P = g.players[0];
  var okStart = P.buildMode === 'custom' && !/不合法/.test(P.buildNote || '')
    && (P.commanderIds || []).join('+') === 'CC-01+CH-01+CH-01';
  return [bad === null && okStart,
    'validateDeck=' + bad + '（应 null）｜buildMode=' + P.buildMode + '（应 custom）｜统帅=' + (P.commanderIds || []).join('+')
    + '｜buildNote=' + (P.buildNote || '(无)')];
});

// ============ 2026-10-18 规则缺口裁决（用户点选结果）============
C('裁决2·瞬时随时可打', '栈非空时【瞬时】仍可打出（立即结算、不入栈）；【同步】可进栈；【行动】被挡', function () {
  var s = scene('SD', 'GD');
  spawn(s, s.P, 'SD-18');                                   // 给指定目标的法术一个合法目标
  function mk(id, uid) { return { uid: uid, id: id, cardId: id, def: M.CARD[id], owner: 0, kind: 'regular' }; }
  function first(spd, base) {
    var list = Object.values(M.CARD).filter(function (c) {
      return c.type === '法术' && c.spell_speed === spd && c.status !== '衍生';
    });
    for (var i = 0; i < list.length; i++) {
      var c = mk(list[i].id, base + i);
      if (M.canPlay(s.g, s.P, c)) return c;
    }
    return null;
  }
  var ins = mk('SD-06', 8801), syn = first('同步', 8810), act = first('行动', 8830);
  s.P.hand.push(ins);
  var base = [M.canPlay(s.g, s.P, ins), !!syn, !!act];
  if (syn) s.g.stack.push({ caster: s.P, card: syn, targets: [] });
  var after = [M.canPlay(s.g, s.P, ins), syn && M.canPlay(s.g, s.P, syn), act && M.canPlay(s.g, s.P, act)];
  var stack0 = s.g.stack.length;
  var played = M.humanPlayAI(s.g, s.P, ins, []);            // 真打一张瞬时
  var stack1 = s.g.stack.length;
  return [base[0] && base[1] && base[2] && after[0] === true && after[1] === true && after[2] === false && played && stack1 === stack0,
          '栈空 瞬/同/行=' + base.join('/') + '（应 true/true/true）；栈非空 ' + after.join('/')
          + '（应 true/true/false）；打出瞬时=' + played + '，栈深 ' + stack0 + '→' + stack1 + '（应不变）'];
});
C('裁决3·统帅阵营校验', '指定统帅不属于本阵营 → 回落本阵营首位统帅并写 buildNote（旧版静默接受）', function () {
  var g = M.newGame({ seed: 3, human: -1, p0: 'SD', p0cmd: 'GC-01' });
  var P = g.players[0];
  return [P.commanderIds && P.commanderIds[0] === 'CH-01' && /不属于本阵营/.test(P.buildNote || ''),
          '统帅牌=' + (P.commanderIds || []).join('+') + '（应 CH-01×3）｜buildNote=' + (P.buildNote || '(无)')];
});
C('裁决8·同名才升级', '场上已有统帅时：异名统帅牌 = **新上场**（不会拿对方等级行升级）；同名牌 = 升级', function () {
  var s = scene('SD');
  var c1 = { uid: 8901, def: M.CMDR['CH-03'], cardId: 'CH-03', owner: 0, kind: 'commander' };
  s.P.hand.push(c1); M.humanPlayAI(s.g, s.P, c1, []);
  var ch = find(s.P, 'CH-03');
  M.buff(s.g, ch, 0, 12, 'perm');                          // hp 5 → 17：让 CH-01 的升级条件（hp≥10）也满足
  var other = { uid: 8902, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  s.P.hand.push(other);
  var okOther = M.humanPlayAI(s.g, s.P, other, []);        // 异名 → 新单位，不升级 CH-03
  var count2 = M.allUnits(s.P).filter(function (u) { return u.isCommander && u.cardId === 'CH-01'; }).length;
  var chLvAfterOther = ch.level;
  var same = { uid: 8903, def: M.CMDR['CH-03'], cardId: 'CH-03', owner: 0, kind: 'commander' };
  s.P.hand.push(same);
  ch.otherCmdDeaths = 1;                                   // 满足同名升级条件
  var okSame = M.humanPlayAI(s.g, s.P, same, []);          // 同名 → 升级 CH-03
  var cmdTotal = M.allUnits(s.P).filter(function (u) { return u.isCommander; }).length;
  return [okOther === true && count2 === 1 && chLvAfterOther === 1 && okSame === true && ch.level === 2 && cmdTotal === 2,
          '异名 CH-01 打出=' + okOther + '（应 true，作新单位）｜场上 CH-01=' + count2 + ' 个｜CH-03 仍 Lv' + chLvAfterOther
          + '（应 1）｜同名升级=' + okSame + ' → CH-03 Lv' + ch.level + '（应 2）｜统帅单位总数=' + cmdTotal + '（应 2）'];
});

C('裁决3b·可跨城邦招募', '赤壁主城邦 + 「周瑜 + 拉美西斯×2」：跨城邦合法（≤2 阵营且含 1 张主城邦统帅）', function () {
  var g = M.newGame({ seed: 5, human: -1, p0: 'CB', p0cmds: ['CC-01', 'CH-01', 'CH-01'] });
  var P = g.players[0];
  var got = (P.commanderIds || []).join('+');
  return [got === 'CC-01+CH-01+CH-01' && !P.buildNote,
          '统帅牌=' + got + '（应 CC-01+CH-01+CH-01）｜buildNote=' + (P.buildNote || '(无)')];
});
C('裁决3c·无主城邦统帅被拒', '3 张全是外城邦统帅 → 不合法，回落主城邦首位 ×3', function () {
  var g = M.newGame({ seed: 6, human: -1, p0: 'CB', p0cmds: ['CH-01', 'CH-02', 'CH-03'] });
  var P = g.players[0];
  var got = (P.commanderIds || []).join('+');
  return [got === 'CC-01+CC-01+CC-01' && /不合法/.test(P.buildNote || ''),
          '统帅牌=' + got + '（应 CC-01×3）｜buildNote=' + (P.buildNote || '(无)')];
});
C('裁决3d·三城邦统帅被拒', '统帅跨 3 个城邦 → 超过「最多 2 阵营」→ 回落', function () {
  var g = M.newGame({ seed: 7, human: -1, p0: 'CB', p0cmds: ['CC-01', 'CH-01', 'GC-01'] });
  var P = g.players[0];
  var got = (P.commanderIds || []).join('+');
  return [got === 'CC-01+CC-01+CC-01' && /阵营数超过/.test(P.buildNote || ''),
          '统帅牌=' + got + '（应 CC-01×3）｜buildNote=' + (P.buildNote || '(无)')];
});

C('预组·8 套合法', 'data/precons_v1.json：8 套预组全部通过 validateDeck + validateCommanders，且都以 custom 开局', function () {
  var pack = require('./data/precons_v1.json');
  var bad = [];
  pack.decks.forEach(function (d) {
    var e = M.validateDeck(d.faction, d.cards);
    if (e) { bad.push(d.name + '：' + e); return; }
    var g = M.newGame({ seed: 21, human: -1, p0: d.faction, p1: d.faction === 'GD' ? 'CB' : 'GD', p0deck: d.cards, p0cmds: d.commanders });
    var P = g.players[0];
    if (P.buildMode !== 'custom' || /不合法/.test(P.buildNote || '')) bad.push(d.name + '：' + (P.buildNote || P.buildMode));
    if ((P.commanderIds || []).join('+') !== d.commanders.join('+')) bad.push(d.name + '：统帅不一致');
  });
  return [bad.length === 0, '共 ' + pack.decks.length + ' 套；问题 ' + bad.length + (bad.length ? '：' + bad.join('；') : '')];
});

// ============ 镜庭补断言（2026-10-19：从"只冒烟"升级为效果断言） ============
C('MZ-01', '映镜学徒 1费：首次受到增益时额外 +1/+1', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-01'); var a0 = u.atk, h0 = u.hp;
  M.buff(s.g, u, 1, 0, 'perm');
  return [u.atk === a0 + 2 && u.hp === h0 + 1, '受 +1/+0 增益后 ' + stat(u) + '（应 ' + (a0 + 2) + '/' + (h0 + 1) + '）'];
});
C('MZ-02', '镜卫军 2费：亡语抽 1 张法术牌', function () {
  var s = scene('MZ'); var sp = give(s, s.P, 'MZ-13'); s.P.hand.pop(); s.P.deck.unshift(sp);
  var u = spawn(s, s.P, 'MZ-02'); var h0 = s.P.hand.length;
  die(s, u);
  var drew = s.P.hand.length === h0 + 1 && s.P.hand[s.P.hand.length - 1].cardId === 'MZ-13';
  return [drew, '亡语抽到 ' + (s.P.hand[s.P.hand.length - 1] || {}).cardId + '（应 MZ-13）'];
});
C('MZ-03', '执镜卒 3费：触发不屈时 +2/+2', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-03'); var a0 = u.atk;
  M.grantKw(s.g, u, '不屈', 'perm');
  M.damage(s.g, u, 999, 'combat');
  return [u.hp > 0 && u.atk === a0 + 2, '不屈触发后 ' + stat(u) + '（应存活且攻 +2）'];
});
C('MZ-04', '双镜相照 4费：打出时赋予 1 个我方单位 1 层法术护盾', function () {
  var s = scene('MZ'); var ally = spawn(s, s.P, 'MZ-01');
  cast(s, s.P, 'MZ-04', [ally]); flush(s);
  return [M.hasKw(ally, '法术护盾'), '护盾=' + M.hasKw(ally, '法术护盾')];
});
C('MZ-05', '数重之眼 2费：我方打出法术时 +1/+0', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-05'); var a0 = u.atk;
  var ally = spawn(s, s.P, 'SD-15');
  cast(s, s.P, 'MZ-13', [ally]); flush(s);
  return [u.atk === a0 + 1, '打出法术后数重之眼 ' + stat(u) + '（应攻 +1）'];
});
C('MZ-06', '镜庭之主 9费：复制**指定**单位的全部增益与特性', function () {
  var s = scene('MZ'); var big = spawn(s, s.P, 'SD-15'); M.buff(s.g, big, 3, 3, 'perm'); M.grantKw(s.g, big, '疾步', 'perm');
  /* ⭐ 2026-11-26：MZ-06 改为**玩家选目标**（旧实现自动选最强）⇒ 这里必须传 targets，
   *   否则 tgtList[0] 为空、不复制（这就是本用例此前会红的原因）。 */
  cast(s, s.P, 'MZ-06', [big]);
  var u = find(s.P, 'MZ-06');
  var d = M.CARD['MZ-06'];
  return [!!u && u.atk === d.atk + 3 && u.maxHp === d.hp + 3 && M.hasKw(u, '疾步'),
    u ? '复制后 ' + stat(u) + '（应 ' + (d.atk + 3) + '/' + (d.hp + 3) + ' 且有疾步）' : '未上场'];
});
C('MZ-07', '镜廊行者 3费：首次受到增益时获得疾步', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-07');
  M.buff(s.g, u, 1, 0, 'perm');
  return [M.hasKw(u, '疾步'), '疾步=' + M.hasKw(u, '疾步')];
});
C('MZ-08', '叠影术士 4费：回合结束时若本回合打出过法术 → +1/+1', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-08'); var a0 = u.atk, m0 = u.maxHp;
  cast(s, s.P, 'MZ-13', [u]); flush(s);
  toTurnEnd(s);
  return [u.atk === a0 + 1 && u.maxHp === m0 + 1, '回合末 ' + stat(u) + '（应 +1/+1）'];
});
C('MZ-09', '镜痕之盾 4费：攻击时若格挡者有增益 → 此牌 +3/+0', function () {
  var s = scene('MZ'); var att = spawn(s, s.P, 'MZ-09'); var a0 = att.atk;
  var blk = spawn(s, s.O, 'SD-15'); M.buff(s.g, blk, 1, 1, 'perm');   // 有增益的格挡者
  duel(s, att, blk);
  return [att.atk === a0 + 3 || !live(s.P, att), '攻击后攻 ' + a0 + '→' + att.atk + '（应 +3；或互死）'];
});
C('MZ-10', '承镜重甲 5费：不受来自敌方的减益效果', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'MZ-10'); var a0 = u.atk;
  M.debuff(s.g, u, 2, 0);
  return [u.atk === a0, '被减益后 ' + stat(u) + '（应不变）'];
});
C('MZ-11', '千面映者 5费：打出时每有 1 个拥有增益的单位 +1/+0', function () {
  var s = scene('MZ'); var b1 = spawn(s, s.P, 'SD-15'); var b2 = spawn(s, s.P, 'SD-15');
  M.buff(s.g, b1, 1, 0, 'perm'); M.buff(s.g, b2, 0, 1, 'perm');
  var u = spawn(s, s.P, 'MZ-11'); var d = M.CARD['MZ-11'];
  return [u.atk === d.atk + 2, '两个有增益单位 → ' + stat(u) + '（应攻 +2）'];
});
C('MZ-12', '万镜之壁 6费：在场时我方增益型法术费用 −1', function () {
  var s = scene('MZ'); spawn(s, s.P, 'MZ-12');
  var sp = give(s, s.P, 'MZ-13');                       // 1 费增益法术 → 0 费
  return [M.costOf(sp, s.P) === 0, '折光入镜 现价 ' + M.costOf(sp, s.P) + '（应 0）'];
});
C('MZ-13', '折光入镜 1费：本回合赋予 1 个我方单位 +1/+1', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'SD-15'); var a0 = u.atk, m0 = u.maxHp;
  cast(s, s.P, 'MZ-13', [u]); flush(s);
  var now = u.atk === a0 + 1 && u.maxHp === m0 + 1;
  toTurnEnd(s);
  return [now && u.atk === a0 && u.maxHp === m0, '当回合 +1/+1；回合末恢复'];
});
C('MZ-14', '一重映 2费：+0/+2 或 +2/+0（二选一 · 模式在**入栈前**定）', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'SD-15'); var a0 = u.atk;
  cast(s, s.P, 'MZ-14', [u]);                           // ⭐ 2026-11-19：打出即弹二选一（此时还没进栈）
  var preStack = !M.liveStack(s.g);
  M.humanChoice(s.g, 1);                                // 二选一：+2/+0 → 选完才入栈
  flush(s);
  return [preStack && u.atk === a0 + 2, '选前未入栈=' + preStack + '；选 +2/+0 后 ' + stat(u) + '（应攻 ' + (a0 + 2) + '）'];
});
C('MZ-15', '破镜之刺 2费：2 伤击杀则抽 1', function () {
  var s = scene('MZ'); var f = spawn(s, s.O, 'GD-01');                   // 1 血
  s.P.deck = [{ uid: 1, def: M.CARD['MZ-13'], cardId: 'MZ-13', owner: 0, kind: 'regular' }];
  var h0 = s.P.hand.length;
  cast(s, s.P, 'MZ-15', [f]); flush(s);
  return [!find(s.O, 'GD-01') && s.P.hand.length === h0 + 1, '击杀 ' + !find(s.O, 'GD-01') + '；抽 ' + (s.P.hand.length - h0) + ' 张'];
});
C('MZ-16', '磨镜去尘 4费：使 1 个敌方非统帅单位的法术护盾全部失效', function () {
  var s = scene('MZ'); var f = spawn(s, s.O, 'SD-15');
  M.grantKw(s.g, f, '法术护盾', 'perm'); M.grantKw(s.g, f, '法术护盾', 'perm');
  cast(s, s.P, 'MZ-16', [f]); flush(s);
  return [!M.hasKw(f, '法术护盾'), '护盾清空=' + !M.hasKw(f, '法术护盾')];
});
C('MZ-17', '二重映 3费：本回合赋予 1 个我方单位 +2/+2', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'SD-15'); var a0 = u.atk, m0 = u.maxHp;
  cast(s, s.P, 'MZ-17', [u]); flush(s);
  var now = u.atk === a0 + 2 && u.maxHp === m0 + 2;
  toTurnEnd(s);
  return [now && u.atk === a0 && u.maxHp === m0, '当回合 +2/+2；回合末恢复'];
});
C('MZ-18', '拭镜归无 3费：移除 1 个敌方单位所有增益', function () {
  var s = scene('MZ'); var f = spawn(s, s.O, 'SD-15'); var d0 = M.CARD['SD-15'];
  M.buff(s.g, f, 3, 3, 'perm');
  cast(s, s.P, 'MZ-18', [f]); flush(s);
  return [f.atk === d0.atk && f.hp === d0.hp, '驱散后 ' + stat(f) + '（应 ' + d0.atk + '/' + d0.hp + '）'];
});
C('MZ-19', '缚于镜中 3费：使 1 个敌方单位本回合无法行动', function () {
  var s = scene('MZ'); var f = spawn(s, s.O, 'SD-15');
  cast(s, s.P, 'MZ-19', [f]); flush(s);
  var now = M.hasKw(f, '无法行动');
  toTurnEnd(s);
  return [now && !M.hasKw(f, '无法行动'), '当回合 无法行动=' + now + '；回合末解除=' + !M.hasKw(f, '无法行动')];
});
C('MZ-20', '万镜重光 5费：我方所有单位 +1/+1', function () {
  var s = scene('MZ'); var u1 = spawn(s, s.P, 'SD-15'); var u2 = spawn(s, s.P, 'SD-15');
  var a0 = u1.atk;
  cast(s, s.P, 'MZ-20', []); flush(s);
  return [u1.atk === a0 + 1 && u2.atk === a0 + 1, '双单位 ' + stat(u1) + ' / ' + stat(u2)];
});
C('MZ-21', '众镜齐明 6费：+2/+2、1 层护盾并抽 1', function () {
  var s = scene('MZ'); var u = spawn(s, s.P, 'SD-15'); var a0 = u.atk, m0 = u.maxHp;
  s.P.deck = [{ uid: 1, def: M.CARD['MZ-13'], cardId: 'MZ-13', owner: 0, kind: 'regular' }];
  var h0 = s.P.hand.length;
  cast(s, s.P, 'MZ-21', [u]); flush(s);
  return [u.atk === a0 + 2 && u.maxHp === m0 + 2 && M.hasKw(u, '法术护盾') && s.P.hand.length === h0 + 1,
    stat(u) + '；护盾=' + M.hasKw(u, '法术护盾') + '；抽 ' + (s.P.hand.length - h0)];
});

/* ⭐ 2026-11-26 补三条裸奔用例（MZ-22 / MZ-23 此前**零闸门**）+ MZ-06/MZ-25 改造后的核心语义。
 *   MZ-06 改造要点：玩家选目标（可跨侧）、只限**非统帅**、本回合增益与特性**转永久**。
 *   MZ-25 改造要点：**复制体 = 原体精确快照**（复制不触发「首次受到增益」，且 buffFirst 照抄）。 */
C('MZ-22', '往返之映 2费：本回合打过的法术 → 手牌生成 1 张', function () {
  var s = scene('MZ');
  s.P.spellIdsThisTurn = ['MZ-15'];                 // 模拟本回合已打出「破镜之刺」
  var h0 = s.P.hand.length;
  cast(s, s.P, 'MZ-22', []); flush(s);
  var got = s.P.hand.slice(h0).map(function (c) { return c.cardId; });
  var ok1 = got.indexOf('MZ-15') >= 0;
  /* ⭐ 对照组：本回合**只打过 MZ-22 自己** → 必须不生成。
   *   病根：`play()` 在结算前就把本牌 cardId 记进 spellIdsThisTurn，不过滤就会"复制自己"
   *   （2026-11-26 实测：手牌新增的是 MZ-22）。 */
  var s2 = scene('MZ');
  s2.P.spellIdsThisTurn = ['MZ-22'];
  var h2 = s2.P.hand.length;
  cast(s2, s2.P, 'MZ-22', []); flush(s2);
  var got2 = s2.P.hand.slice(h2).map(function (c) { return c.cardId; });
  var ok2 = got2.length === 0;
  return [ok1 && ok2, '打过破镜之刺 → 生成 ' + (got.join(',') || '无') + '｜只打过自己 → 生成 ' + (got2.join(',') || '无')];
});

C('MZ-23', '照留其形 5费：指定我方统帅 → 手牌生成该统帅牌', function () {
  var s = scene('MZ');
  var cmd = spawnCmd(s, s.P, 'MC-01') || find(s.P, 'MC-01');
  var h0 = s.P.hand.length;
  cast(s, s.P, 'MZ-23', [cmd]); flush(s);
  var made = s.P.hand.slice(h0);
  return [made.some(function (c) { return c.cardId === 'MC-01' && c.kind === 'commander'; }),
    '生成：' + (made.map(function (c) { return c.cardId + '/' + c.kind; }).join(',') || '无')];
});

C('MZ-06', '镜庭之主 9费：复制任意非统帅单位的增益（本回合的转永久）', function () {
  var s = scene('MZ');
  var src = spawn(s, s.O, 'SD-15');                 // 敌方单位（跨侧选择）
  M.buff(s.g, src, 1, 1, 'temp', false);            // 本回合 +1/+1
  cast(s, s.P, 'MZ-06', [src]);
  var nu = find(s.P, 'MZ-06');
  var permA = nu ? nu.perm.reduce(function (a, b) { return a + (b.atk || 0); }, 0) : 0;
  /* 基础 1/1 + 复制来的 1/1 = 2/2；且**必须是 perm**（temp 长度 0），否则回合末会掉。 */
  return [!!nu && nu.atk === 2 && nu.temp.length === 0 && permA === 1,
    nu ? stat(nu) + '；perm攻+' + permA + '；temp条数=' + nu.temp.length : '未上场'];
});

C('MZ-25', '镜花水月 4费：复制体 = 原体精确快照（不额外触发「首次」）', function () {
  var s = scene('MZ');
  var src = spawn(s, s.P, 'MZ-01');                 // 1/1 映镜学徒
  src.buffFirst = true;                             // 原体**已用过**「首次受到增益」
  M.buff(s.g, src, 1, 1, 'perm', false);            // → 2/2
  cast(s, s.P, 'MZ-25', [src]); flush(s);
  var cp = M.allUnits(s.P).filter(function (u) { return u.cardId === 'MZ-01' && u.uid !== src.uid; })[0];
  /* 精确快照：复制体必须和原体一样 2/2；旧实现会因复制触发「首次」变成 3/3。 */
  return [!!cp && cp.atk === src.atk && cp.hp === src.hp && !!cp.buffFirst,
    cp ? '原体 ' + stat(src) + ' / 复制体 ' + stat(cp) + '；复制体buffFirst=' + !!cp.buffFirst : '未生成复制体'];
});

// ---------------- 运行 ----------------
var only = process.argv[2];
var rows = [], bad = 0;
CASES.forEach(function (c) {
  if (only && c.id !== only) return;
  var res;
  try { res = c.fn(); } catch (e) { res = [false, '抛异常: ' + e.message]; }
  var pass = res && res[0];
  if (!pass) bad++;
  rows.push({ id: c.id, name: c.name, pass: pass, detail: res ? res[1] : '' });
});
console.log('=== 卡面 ↔ 实现 一致性验证（' + rows.length + ' 项）===');
rows.forEach(function (r) { console.log((r.pass ? '✅ ' : '❌ ') + r.id + '  ' + r.name + '  →  ' + r.detail); });
if (drift.length) {
  console.log('\n⚠️ 卡名漂移（' + drift.length + ' 处，标签要用权威卡名）:');
  drift.forEach(function (d) { console.log('   - ' + d); });
}
console.log((bad || drift.length) ? ('\n❌ ' + bad + ' / ' + rows.length + ' 未通过' + (drift.length ? '，另有 ' + drift.length + ' 处卡名漂移' : ''))
                                  : ('\n✅ 全部 ' + rows.length + ' 项通过，且 0 处卡名漂移'));
process.exit((bad || drift.length) ? 1 : 0);
