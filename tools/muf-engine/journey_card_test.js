/* ============================================================================
 * journey_card_test.js —— 征途专属卡「卡面 ↔ 实现」逐卡闸门
 * ----------------------------------------------------------------------------
 * 为什么必须单独一个文件：
 *   `card_test.js` 只 require `data/slice_v1.js` + `core/engine.js`，**不加载**
 *   `data/journey_cards.js` / `core/journey_effects.js` ⇒ 24 张征途卡在那个 173 项的
 *   闸门里**根本不存在**。2026-11-26 审计发现的四张 Lv3 牌全错、MZ-X01 减费条件反了、
 *   GD-X01 取错统帅，一直没有警报，根因就是这个「数据没装载」。
 *
 * 判据口径：断言的是**卡面当前文本所描述的行为**（卡面 = 权威，与规格书 §4.2 同步）。
 * 用法：node journey_card_test.js            跑全部
 *      node journey_card_test.js MZ-X01      只跑某张
 * ==========================================================================*/
require('./data/slice_v1.js');
require('./data/journey_cards.js');          // 注入 24 张征途卡（必须在 engine 之前）
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/ai.js');
var M = globalThis.MUF;
var AI = globalThis.MUF_AI;

/* 与 card_test 同一套豁免：用例本意是"该玩家行动"，调用期间临时切 active。 */
(function () {
  var _hpa = M.humanPlayAI;
  M.humanPlayAI = function (g, p, c, t, slot, opts) {
    var a0 = g.active; g.active = p.idx;
    try { return _hpa(g, p, c, t, slot, opts); } finally { g.active = a0; }
  };
})();

var K = require('./testkit');
function scene(fac, oppFac, cmdId) { return K.scene(fac, oppFac, cmdId, { seed: 7 }); }
var give = K.give, cast = K.cast, spawn = K.spawn, spawnCmd = K.spawnCmd, flush = K.flush;

var CASES = [];
function C(id, name, fn) { CASES.push({ id: id, name: name, fn: fn }); }
function stat(u) { return u ? u.atk + '/' + u.hp + '(上限' + u.maxHp + ')' : '不存在'; }
function live(s, who, u) { return M.allUnits(who).some(function (x) { return x.uid === u.uid && x.hp > 0; }); }

/* 1 对 1 完整走七拍（照抄 card_test 的 duel；GD-X01 的 attack 钩子要靠它触发） */
function duel(s, att, blk) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return false;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, [att.uid], [])) return false;
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }])) return false;
  flush(s);
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  M.pass(g, s.P); M.step(g, null);
  return true;
}

/* 只推进到「回合开始时」的 B1（⛔ 不用 toTurnStart：它会驱动 AI 打整回合，
 *   实测会把统帅打死 / 吃满军备 —— 读数全被污染。这里把能量清零再从 turn_end 跳过自动段）
 * ⚠️ 两个量具坑（2026-11-27 踩过，务必保留）：
 *   ① `scene()` 会把牌库清空 ⇒ 进 doTurnStart 抽牌时**牌库空 → 判负**（g.winner = 1 - idx），
 *      状态机随即冻住，后续 step 一律不动（表现为"第 2 次回合开始没结算"）。⇒ 每轮先补牌库。
 *   ② 每步前把双方能量清零：B1 之后引擎会按回合数发放能量，AI 有能量就会真出牌，
 *      污染 maxHp 读数。 */
function stockDecks(s, n) {
  [s.P, s.O].forEach(function (who) {
    for (var i = 0; i < n; i++) {
      var c = M.makeCard('SD-23', who.idx, 'regular');
      if (c) who.deck.push(c);
    }
  });
}
function turnStartOnce(s) {
  stockDecks(s, 6);
  s.P.energy = 0; s.O.energy = 0;                 // 防「未用能量 → 军备值」污染
  s.g.phase = 'turn_end'; s.g.pending = null;
  var n0 = (s.g.log || []).length;
  var ok = false;
  for (var i = 0; i < 60 && !ok; i++) {
    s.P.energy = 0; s.O.energy = 0;
    M.step(s.g, null);
    ok = (s.g.log || []).slice(n0).some(function (l) { return l.indexOf('【B1】') >= 0; });
  }
  for (var j = 0; j < 3; j++) { s.P.energy = 0; s.O.energy = 0; M.step(s.g, null); }
  return ok;
}

/* ============================================================================
 * ① 四张 Lv3 专属牌 —— 断言的是「实现现状」（2026-11-27 用户裁决：实现是对的，改文档）
 * ==========================================================================*/
C('GC-S1', '神怒：本回合攻>5 的单位获疾步；我方全体 +1/+0（永久）', function () {
  var s = scene('GD', 'SD');
  var big = spawn(s, s.P, 'GD-17');            // 8/5
  var small = spawn(s, s.P, 'GD-01');          // 3/1
  var a0 = small.atk, h0 = small.maxHp;
  cast(s, s.P, 'GC-S1', []); flush(s);
  var okBig = M.hasKw(big, '疾步'), okSmall = M.hasKw(small, '疾步');
  /* ⚠️ 是 **+1/+0**（只加攻），别写成 +1/+1。 */
  var okBuf = (small.atk === a0 + 1 && small.maxHp === h0);
  /* 反证：把 `if (u.atk > 5)` 去掉（改成全体得疾步）→ okSmall 变 true，本支必红。 */
  return [okBig && !okSmall && okBuf,
    '攻>5 得疾步=' + okBig + '；攻3 得疾步=' + okSmall + '（应 false）；3/1 → ' + stat(small) + '（应 4/1）'];
});

C('CC-S1', '焚天：只打敌方**已受伤**的单位，各 2 伤（满血不动）', function () {
  var s = scene('CB', 'GD');
  var hurt = spawn(s, s.O, 'GD-17');           // 8/5
  var full = spawn(s, s.O, 'SD-23');           // 1/4
  M.damage(s.g, hurt, 3, 'spell');             // 8/2（受伤）
  cast(s, s.P, 'CC-S1', []); flush(s);
  /* 反证：把 `u.hp < u.maxHp` 过滤去掉（打全体）→ full 从 1/4 变 1/2，本支必红。 */
  return [!live(s, s.O, hurt) && full.hp === 4,
    '已受伤 8/2 → ' + (live(s, s.O, hurt) ? stat(hurt) + '（应死亡）' : '死亡 ✓') + '；满血 1/4 → ' + stat(full) + '（应 1/4）'];
});

C('MC-S1', '千影：只给**已有增益**的我方单位 +2/+2', function () {
  var s = scene('MZ', 'SD');
  var gain = spawn(s, s.P, 'GD-01');           // 3/1
  M.buff(s.g, gain, 2, 2, 'perm', true);       // 5/3（有增益）
  var plain = spawn(s, s.P, 'SD-23');          // 1/4（无增益）
  cast(s, s.P, 'MC-S1', []); flush(s);
  /* 反证：去掉 hasGain 过滤（全体 +2/+2）→ plain 变 3/6，本支必红。 */
  return [gain.atk === 7 && gain.maxHp === 5 && plain.atk === 1 && plain.maxHp === 4,
    '有增益 5/3 → ' + stat(gain) + '（应 7/5）；无增益 1/4 → ' + stat(plain) + '（应 1/4 不变）'];
});

C('CH-S1', '丰碑：回复**统帅** 7 点生命值（城池不动）', function () {
  var s = scene('SD', 'GD', 'CH-01');
  var cmd = spawnCmd(s, s.P, 'CH-01');         // 5/5
  M.damage(s.g, cmd, 4, 'spell');              // 5/1
  var city0 = s.P.cityHp;
  cast(s, s.P, 'CH-S1', []); flush(s);
  /* 反证：改回"回城池 6 点"→ 统帅仍 5/1、城血 +6，本支必红。 */
  return [cmd.hp === 5 && s.P.cityHp === city0,
    '统帅 5/1 → ' + stat(cmd) + '（应 5/5）；城池 ' + city0 + ' → ' + s.P.cityHp + '（应不变）'];
});

/* ============================================================================
 * ② 六张「实现与卡面不符」的修复
 * ==========================================================================*/
C('MZ-X01', '受光之镜：本牌局每打出 1 张增益法术 → 费用 −1，最低 5', function () {
  var s = scene('MZ', 'SD');
  var mirror = give(s, s.P, 'MZ-X01');
  var c0 = M.costOf(mirror, s.P);
  cast(s, s.P, 'SD-X02', []); flush(s);        // 增益法术 #1
  var c1 = M.costOf(mirror, s.P);
  cast(s, s.P, 'SD-X02', []); flush(s);        // 增益法术 #2
  var c2 = M.costOf(mirror, s.P);
  s.P.buffSpellsPlayed = 20;                   // 下限
  var cLow = M.costOf(mirror, s.P);
  /* 反证：把 costOf 里的 `- buffSpellsPlayed` 去掉 / 或把条件改回「场上已有此牌」→ c1 仍是 12，本支必红。 */
  return [c0 === 12 && c1 === 11 && c2 === 10 && cLow === 5,
    '12 → ' + c1 + ' → ' + c2 + '（应 11 / 10）；打满 20 张后 ' + cLow + '（应 5）'];
});

C('MZ-X03', '照影成杀：普通单位下回合死；**敌方统帅要下下个回合**才死', function () {
  // ① 普通单位 → 1 次回合开始就死
  var s = scene('MZ', 'SD');
  var foe = spawn(s, s.O, 'SD-23');            // 1/4
  cast(s, s.P, 'MZ-X03', [foe]); flush(s);
  var t1 = turnStartOnce(s);
  var dead1 = !live(s, s.O, foe);
  // ② 敌方统帅 → 第 1 次回合开始必须**还活着**，第 2 次才死
  var s2 = scene('MZ', 'SD', 'CH-01');
  var cmd = spawnCmd(s2, s2.O, 'CH-01');       // 5/5
  cast(s2, s2.P, 'MZ-X03', [cmd]); flush(s2);
  var n0 = (s2.g.log || []).length;
  turnStartOnce(s2);
  var aliveAfter1 = live(s2, s2.O, cmd);
  var keptFx = (s2.P.delayedFx || []).some(function (e) { return e.label === '照影成杀'; });
  turnStartOnce(s2);
  var deadAfter2 = !live(s2, s2.O, cmd);
  /* 用 log 判"真的在第 2 次结算了"，不信"单位消失了"——AI 顺手打死也会有同样读数。 */
  var fired = (s2.g.log || []).slice(n0).some(function (l) { return l.indexOf('照影成杀') >= 0 && l.indexOf('99') >= 0; });
  /* 反证：把 `when = tgt.isCommander ? 2 : 1` 改回恒为 1 → aliveAfter1=false、keptFx=false，本支必红。 */
  return [t1 && dead1 && aliveAfter1 && keptFx && deadAfter2 && fired,
    '普通单位 1 回合后死亡=' + dead1 + '；统帅 1 回合后活着=' + aliveAfter1 + '（应 true）+ 待结算还在=' + keptFx
    + '；2 回合后死亡=' + deadAfter2 + '（真结算=' + fired + '）'];
});

C('GD-X01', '斯巴达重装兵：攻击时 +0/+3，并给**最强**统帅 +0/+3', function () {
  var s = scene('GD', 'SD');
  var sparta = spawn(s, s.P, 'GD-X01');        // 8/3
  /* ⚠️ 实测身材（spawnCmd 上场后）：GC-01 5/4、GC-03 6/6 ⇒ **GC-03 才是最强**。
   *   为了让反证有效，必须**先上弱的 GC-01、后上强的 GC-03**：
   *   旧实现 `cmdUnits(p)[0]` 取的是先上场的那个（= 弱的），新实现按攻击力取强的。 */
  var weak = spawnCmd(s, s.P, 'GC-01');        // 5/4（先上，较弱）
  var strong = spawnCmd(s, s.P, 'GC-03');      // 6/6（后上，最强）
  var wHp = weak.maxHp, sHp = strong.maxHp;
  var foe = spawn(s, s.O, 'SD-23');            // 1/4 当格挡者
  duel(s, sparta, foe);
  /* 反证：cmdOf 改回 `cmdUnits(p)[0]` → 加成落到先上场的 GC-01 上（wHp+3、sHp 不变），本支必红。 */
  return [strong.maxHp === sHp + 3 && weak.maxHp === wHp && sparta.maxHp === 6,
    '最强 ' + strong.name + ' 上限 ' + sHp + '→' + strong.maxHp + '（应 +3）；较弱 ' + weak.name + ' ' + wHp + '→' + weak.maxHp + '（应不变）；重装兵 ' + stat(sparta) + '（上限应 6）'];
});

C('GD-X02', '阿瑞斯的战吼：**无目标**，空场也能打出，立即 +1 次进攻权', function () {
  var s = scene('GD', 'SD');                   // 我方空场
  var c = give(s, s.P, 'GD-X02');
  var why = M.whyNot(s.g, s.P, c);
  var a0 = s.g.attacksLeft;
  cast(s, s.P, 'GD-X02', []); flush(s);
  /* 反证：把 journey_effects 里 `['GD-X02', [{side:'ally',n:1}]]` 加回去 → why === 'target'，本支必红。 */
  return [why === null && s.g.attacksLeft === a0 + 1,
    '空场 whyNot=' + why + '（应 null）；进攻权 ' + a0 + '→' + s.g.attacksLeft];
});

C('SD-X02', '奠基之礼：**无限持续**，每回合开始重新找当时的最弱单位', function () {
  var s = scene('SD', 'GD');
  var a = spawn(s, s.P, 'GD-01');              // 3/1 = 4（最弱）
  var b = spawn(s, s.P, 'SD-23');              // 1/4 = 5
  spawn(s, s.P, 'SD-18');                      // 6/5 = 11
  var aHp0 = a.maxHp, bHp0 = b.maxHp;           // ⚠️ 基准必须**在 cast 之前**取
  cast(s, s.P, 'SD-X02', []); flush(s);
  var firstOnA = (a.maxHp === aHp0 + 2);       // 打出时：最弱 = a
  /* 把 a 顶大，最弱换成 b —— 验证"每回合重新找"而不是钉死原目标 */
  M.buff(s.g, a, 8, 8, 'perm', true);          // a → 11/9 = 20
  turnStartOnce(s);
  var swapped = (b.maxHp === bHp0 + 2);
  var logN = function (x) { return (s.g.log || []).filter(function (l) { return l.indexOf('【奠基之礼】我方最弱单位') >= 0; }).length; };
  var n1 = logN();
  turnStartOnce(s); turnStartOnce(s); turnStartOnce(s);
  var n4 = logN();
  /* 反证：把 p.recurWeak 改回 `w.recur = {turns:3}` → 第 4 次回合开始不再结算（n4 === 3），
   *   且"换最弱"也不会发生（旧实现钉死在打出的那个单位上）→ swapped=false。 */
  return [firstOnA && swapped && (n1 >= 1) && (n4 >= 4),
    '打出时给最弱=' + firstOnA + '；顶大后改投最弱=' + swapped + '；回合开始结算次数 ' + n4 + '（应 ≥4，无限持续）'];
});

C('MZ-X02', '镜前的祝祷：**真删**增益条目并转移（hasGain 不再为真）', function () {
  var s = scene('MZ', 'SD');
  var a = spawn(s, s.P, 'GD-01');              // 3/1
  M.buff(s.g, a, 2, 2, 'perm', true);          // 5/3
  var hasBefore = a.perm.some(function (x) { return (x.atk || 0) > 0 || (x.hp || 0) > 0; });
  cast(s, s.P, 'MZ-X02', [a]); flush(s);
  var hasAfter = a.perm.some(function (x) { return (x.atk || 0) > 0 || (x.hp || 0) > 0; });
  var stripped = (a.atk === 3 && a.maxHp === 1);
  var n = spawn(s, s.P, 'SD-23');              // 1/4 → 应 3/6
  var got = (n.atk === 3 && n.maxHp === 6);
  /* 反证：改回 `buff(-atk,-hp,'perm')` 抵消 → 正条目还留着，hasAfter=true，本支必红。 */
  return [hasBefore && !hasAfter && stripped && got,
    '转移前有增益=' + hasBefore + '；转移后还有=' + hasAfter + '（应 false）；被剥者 ' + stat(a) + '（应 3/1）；受转移者 ' + stat(n) + '（应 3/6）'];
});

/* ---------------- 运行 ---------------- */
var only = process.argv[2];
var rows = [], bad = 0;
CASES.forEach(function (c) {
  if (only && c.id !== only) return;
  var res;
  try { res = c.fn(); } catch (e) { res = [false, '抛异常: ' + e.message + '\n' + (e.stack || '').split('\n')[1]]; }
  var pass = res && res[0];
  if (!pass) bad++;
  rows.push({ id: c.id, name: c.name, pass: pass, detail: res ? res[1] : '' });
});
console.log('=== 征途专属卡 卡面 ↔ 实现（' + rows.length + ' 项）===');
rows.forEach(function (r) { console.log((r.pass ? '✅ ' : '❌ ') + r.id + '  ' + r.name + '\n     →  ' + r.detail); });
console.log(bad ? ('\n❌ ' + bad + ' / ' + rows.length + ' 未通过') : ('\n✅ 全部 ' + rows.length + ' 项通过'));
process.exit(bad ? 1 : 0);
