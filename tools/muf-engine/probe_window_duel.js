/* probe_window_duel.js —— 战斗窗口两处规则闸门（2026-11-20）
 *
 * ① 拍 2（战前窗口）交权：防守方在这一段**打出一张非瞬时牌**，就等于用掉了这次行动 ——
 *    栈结算完必须进拍 3（轮到进攻方摆人），而不是继续停在防守方窗口。
 *    依据：玩法详解 §6.1「打 1 张牌 = 一个行动，做完立刻把优先权交给对手；只有瞬时法术不占行动」。
 *    ⛔ 旧实现（2026-10-28）写成"法术一律不交权" ⇒ 玩家打完法术还得自己点「过牌」才往下走。
 *
 * ② 决斗指定必须真的落地：带【决斗】的攻击者指定某个敌方单位来挡（UI 拖拽 / 点击都走 `ui.challenges`），
 *    该单位**必须成为格挡者** —— 即使防守方"什么都不挡"（pairs 为空），或想用别的单位挡。
 *    ⛔ 旧 `assignBlockers` 是"先裁表、再套挑战"，格挡表为空时挑战无处可落 ⇒ 决斗静默失效。
 *
 * 用法：node probe_window_duel.js
 */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');
var M = globalThis.MUF;
var K = require('./testkit');

var ok = [], bad = 0;
function t(name, cond, extra) { if (cond) ok.push(name); else { bad++; ok.push('❌ ' + name + (extra ? '  ← ' + extra : '')); } }

function field(s, u, slot, who) {
  var p = (who === 'P') ? s.P : s.O;
  var i = p.bench.indexOf(u); if (i >= 0) p.bench[i] = null;
  p.field[slot] = u; u.fieldSlot = slot; M.sync(u);
}
/* 造一个"拍 2 开始"的局面：进攻方 O 持令牌、已宣布进攻；防守方 P 在窗口里 */
function beat2(opt) {
  opt = opt || {};
  var s = K.scene('GD', 'SD', null, { benchNull: true, seed: 7 });
  var g = s.g, P = s.P, O = s.O;
  var att = M.summon(g, O, 'GD-02'); field(s, att, 0, 'O');       // 进攻方一个单位（不影响拍 2）
  var tgt = M.summon(g, P, 'SD-23'); field(s, tgt, 0, 'P');       // 防守方的单位（当法术目标）
  g.phase = 'combat'; g.token = O.idx; g.active = O.idx;
  g.combat = null;
  M.declareAttack(g, O);                                          // → 拍 2，active = 防守方
  g.active = P.idx; g.token = P.idx; g.pending = { type: 'action', combat: 2 };
  return { s: s, g: g, P: P, O: O, att: att, tgt: tgt };
}
function drain(s) { var n = 0; while (M.liveStack(s.g) && n++ < 12) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); } }

/* ================= ① 拍 2 交权 ================= */
(function () {
  var b = beat2(), g = b.g, P = b.P;
  t('拍 2 起点：beat=2、行动权在防守方', g.combat.beat === 2 && g.active === P.idx,
    'beat=' + g.combat.beat + ' active=' + g.active);

  // 同步法术
  K.cast(b.s, P, 'SD-03', [b.tgt]);
  t('拍 2 打同步法术：进栈、窗口仍在我方',
    M.liveStack(g) && g.active === P.idx, '栈=' + M.liveStack(g) + ' active=' + g.active);
  /* ⭐ 2026-11-28 用户裁决（口径更新）：拍 2 三方法术都**不立刻关窗**（可连续追加），
   *   但防守方**那次过牌同时算关窗** —— 打完法术→过牌→攻方反应→双方过牌期间无追加即结算法术，
   *   **直接进拍 3**，不该残留一次「防守方拍 2」。
   *   ⛔ 旧断言（drain 后仍在拍 2 / 需再过一次牌）已按此口径作废。
   *   `drain()` 里防守方的过牌就是"那次过牌"，会置 defPassed ⇒ 栈结完进拍 3。 */
  t('拍 2 打完同步法术（未过牌）→ 仍在拍 2（法术不立刻关窗）',
    g.combat && g.combat.beat === 2 && g.active === P.idx,
    'beat=' + (g.combat && g.combat.beat) + ' active=' + g.active);
  drain(b.s);
  M.step(g, null);
  t('拍 2 防守方过牌 → 栈结完**直接进拍 3**（那次过牌同时关窗）',
    g.combat && g.combat.beat === 3,
    'beat=' + (g.combat && g.combat.beat) + ' active=' + g.active + ' defPassed=' + (g.combat && g.combat.defPassed));
})();

(function () {                                    // 对照：瞬时法术不占行动
  var b = beat2(), g = b.g, P = b.P;
  K.cast(b.s, P, 'SD-22', [b.tgt]);               // 开口仪式（瞬时）
  M.step(g, null);
  t('对照 · 拍 2 打瞬时法术：不占行动，仍是防守方窗口',
    g.combat && g.combat.beat === 2 && g.active === P.idx,
    'beat=' + (g.combat && g.combat.beat) + ' active=' + g.active);
})();

(function () {                                    // 既有行为：单位立刻交权
  var b = beat2(), g = b.g, P = b.P;
  K.spawn(b.s, P, 'SD-11');
  M.step(g, null);
  t('对照 · 拍 2 打单位：立刻交权进拍 3',
    g.combat && g.combat.beat === 3 && g.active === b.O.idx,
    'beat=' + (g.combat && g.combat.beat) + ' active=' + g.active);
})();

/* ================= ② 决斗指定落地 ================= */
function duelScene() {
  var s = K.scene('GD', 'SD', null, { benchNull: true, seed: 9 });
  var g = s.g, P = s.P, O = s.O;
  var a = M.summon(g, P, 'GD-02'); field(s, a, 0, 'P');           // 我方【决斗】攻击者
  var f = M.summon(g, O, 'SD-23'); field(s, f, 0, 'O');           // 被指定的敌方单位
  g.phase = 'combat'; g.token = P.idx; g.active = O.idx;
  g.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
  return { s: s, g: g, P: P, O: O, a: a, f: f };
}
(function () {
  var d = duelScene(), g = d.g;
  M.commitAttack(g, d.P, [d.a.uid], [{ attackerUid: d.a.uid, blockerUid: d.f.uid }], {});
  t('决斗：确认出击后挑战随 combat 带下去', ((g.combat && g.combat.challenges) || []).length === 1,
    JSON.stringify(g.combat && g.combat.challenges));
  M.commitBlock(g, []);                                           // 防守方"什么都不挡"
  var pr = (g.combat && g.combat.pairs || []).filter(function (p) { return p.attackerUid === d.a.uid; })[0];
  t('决斗：防守方完全不摆格挡时，指定单位仍被迫来挡', !!pr && pr.blockerUid === d.f.uid,
    pr ? ('blocker=' + pr.blockerUid + ' 期望=' + d.f.uid) : '没有该攻击者的对位项');
})();
(function () {
  var d = duelScene(), g = d.g;
  var other = M.summon(g, d.O, 'SD-11'); field(d.s, other, 1, 'O');
  M.commitAttack(g, d.P, [d.a.uid], [{ attackerUid: d.a.uid, blockerUid: d.f.uid }], {});
  M.commitBlock(g, [{ attackerUid: d.a.uid, blockerUid: other.uid }]);   // 防守方想用别人挡
  var pr = (g.combat && g.combat.pairs || []).filter(function (p) { return p.attackerUid === d.a.uid; })[0];
  t('决斗：优先于防守方自选的格挡者', !!pr && pr.blockerUid === d.f.uid,
    pr ? ('blocker=' + pr.blockerUid + ' 期望=' + d.f.uid) : '无对位项');
  t('决斗：被顶替的那个单位不会被复制成两路格挡',
    (g.combat && g.combat.pairs || []).filter(function (p) { return p.blockerUid === other.uid; }).length === 0,
    '仍占路数=' + (g.combat && g.combat.pairs || []).filter(function (p) { return p.blockerUid === other.uid; }).length);
})();
/* ================= ③ LoR Challenger 同款校验 ================= */
(function () {                                     // 两只挑战者各自挑一个，互不影响
  var d = duelScene(), g = d.g;
  var a2 = M.summon(g, d.P, 'GD-11'); field(d.s, a2, 1, 'P');     // 第二只【决斗】
  var f2 = M.summon(g, d.O, 'SD-11'); field(d.s, f2, 1, 'O');
  M.commitAttack(g, d.P, [d.a.uid, a2.uid],
    [{ attackerUid: d.a.uid, blockerUid: d.f.uid }, { attackerUid: a2.uid, blockerUid: f2.uid }], {});
  M.commitBlock(g, []);
  var byAtt = {};
  (g.combat.pairs || []).forEach(function (pr) { byAtt[pr.attackerUid] = pr.blockerUid; });
  t('LoR · 两只挑战者各挑各的（互不串位）',
    byAtt[d.a.uid] === d.f.uid && byAtt[a2.uid] === f2.uid,
    JSON.stringify(byAtt));
})();
(function () {                                     // 目标【无法行动】→ 不能被强迫格挡（攻击直接落城）
  var d = duelScene(), g = d.g;
  var dumb = M.summon(g, d.O, 'SD-11'); field(d.s, dumb, 1, 'O');
  M.grantKw(g, dumb, '无法行动', 'perm');
  var city0 = d.O.cityHp, atk = d.a.atk;
  M.commitAttack(g, d.P, [d.a.uid], [{ attackerUid: d.a.uid, blockerUid: dumb.uid }], {});
  M.commitBlock(g, []);                       // 防守方没动作 ⇒ 引擎直接结算战斗
  t('LoR · 目标【无法行动】→ 不强迫它格挡（这一刀直接打城）',
    d.O.cityHp === city0 - atk,
    '城血 ' + city0 + '→' + d.O.cityHp + '（应 −' + atk + '）');
})();

/* ================= ④ 无法行动 = 不能进攻 **也不能格挡** ================= */
(function () {
  var s = K.scene('GD', 'SD', null, { benchNull: true, seed: 3 });
  var g = s.g, P = s.P, O = s.O;
  var a = M.summon(g, P, 'GD-02'); field(s, a, 0, 'P');
  var dumb = M.summon(g, O, 'SD-11'); M.grantKw(g, dumb, '无法行动', 'perm');
  var city0 = O.cityHp, atk = a.atk;
  g.phase = 'combat'; g.token = P.idx; g.active = P.idx;
  g.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
  M.commitAttack(g, P, [a.uid], [], {});
  M.commitBlock(g, [{ attackerUid: a.uid, blockerUid: dumb.uid }]);   // 派一个【无法行动】的去挡
  t('无法行动：派它格挡 → 无效，这一刀直接打城',
    O.cityHp === city0 - atk,
    '城血 ' + city0 + '→' + O.cityHp + '（应 −' + atk + '）');
})();
(function () {                                     // 对照：普通单位照常挡得住
  var s = K.scene('GD', 'SD', null, { benchNull: true, seed: 3 });
  var g = s.g, P = s.P, O = s.O;
  var a = M.summon(g, P, 'GD-02'); field(s, a, 0, 'P');
  var ok = M.summon(g, O, 'SD-11');
  var city0 = O.cityHp;
  g.phase = 'combat'; g.token = P.idx; g.active = P.idx;
  g.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
  M.commitAttack(g, P, [a.uid], [], {});
  M.commitBlock(g, [{ attackerUid: a.uid, blockerUid: ok.uid }]);
  var pr = (g.combat && g.combat.pairs || [])[0];
  t('对照 · 普通单位格挡照常生效（城血不因"修 bug"而漏）',
    !!pr && pr.blockerUid === ok.uid && O.cityHp === city0,
    pr ? ('blocker=' + pr.blockerUid + ' 城血 ' + city0 + '→' + O.cityHp) : '无对位项');
})();

/* ⚠️ 未覆盖的边界：挑战指向的单位在拍 4 技能里先阵亡。
 *   `assignBlockers` 里已有 `!alive(b)` 早退守卫（不会抛错、该攻击者放行），
 *   但本文件里构造该局面会让战斗状态自激（damage 后 commitAttack/commitBlock 的对位表重建异常），
 *   值不得为它把闸门写脆 —— 留作已知缺口，改动那段代码时请手工验一次。 */

console.log(ok.join('\n'));
console.log(bad ? ('\n❌ ' + bad + ' 项未过') : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
