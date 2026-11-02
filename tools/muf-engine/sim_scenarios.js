/* ============================================================================
 * sim_scenarios.js —— 「剧本回放」：3 个端到端战斗剧本，专逼**静默失效**
 * ----------------------------------------------------------------------------
 * 为什么不是又一堆断言：静默失效的特征是"跑得通、数不对、不报错"。
 * 只在**多机制同场**、且**各条路径的正确结果互不相同**时才暴露。
 *   · 剧本 1：战斗伤害 不吃【法术护盾】＋【疾步】先制段击杀不吃反击
 *   · 剧本 2：条件是"任一友方 ≥20"（不是自己）且读**当前**攻击力（GD-14）
 *   · 剧本 3：三条城池伤害路径同场（完美格挡 0 ／ 无双只算溢出 ／ 格挡失效整份）
 *   —— 三者若被实现混同，"总数"必错，且错得"看起来挺合理"。
 * 用法：node sim_scenarios.js        （bash 里跑；退出码非 0 = 有剧本失败）
 * ==========================================================================*/
require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
var M = globalThis.MUF, AI = globalThis.MUF_AI;

// ---------------- 受控场景 ----------------
function scene(fac, oppFac) {
  var g = M.newGame({ seed: 7, human: -1, p0: fac, p1: oppFac });
  var P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  [P, O].forEach(function (p) { p.energy = 0; p.hand = []; p.bench = []; p.field = []; p.deck = []; p.discard = []; });
  P.energy = 99; P.supply = 0;
  // ⚠️ 牌库给几张占位牌：否则任何「抽 1 张」的亡语/效果撞上空牌库 → 直接判负，污染实验
  P.deck = [1, 2, 3, 4, 5].map(function (i) { return { uid: 7000 + i, def: M.CARD['GD-01'], cardId: 'GD-01', owner: 0, kind: 'regular' }; });
  O.deck = [1, 2, 3, 4, 5].map(function (i) { return { uid: 6000 + i, def: M.CARD['SD-01'], cardId: 'SD-01', owner: 1, kind: 'regular' }; });
  g.opening = null; g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  return { g: g, P: P, O: O };
}
function give(s, who, id) { var c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: who.idx, kind: c_kind(id) }; who.hand.push(c); return c; }
function c_kind(id) { var d = M.CARD[id]; return d && d.type === '法术' ? 'spell' : 'unit'; }
function asPlayer(who, fn) { var e = who.energy; who.energy = 99; try { return fn(); } finally { who.energy = e; } }
/* ⭐ 2026-11-03 修（剧本1/3 从 10-29 起一直"抛异常 Cannot read properties of undefined (reading 'uid')"）：
 *   根因不是规则迁移 —— 是 `afterPlay()` 会**交权**（2026-10-21 起），
 *   而这里只在摆完**之后**把 active 改回来，所以「给对手摆单位」那次 `humanPlayAI` 必被 `canPlay` 判 `'turn'`
 *   ⇒ 返回 false ⇒ `bench.filter(...).pop()` 是 undefined ⇒ 读 `.uid` 直接抛。
 *   同组第一次 spawn（贴着自己那边）能过，所以剧本2 一直是绿的，把真问题藏了两个月。 */
function spawn(s, who, id) {
  s.g.active = who.idx; s.g.token = who.idx; s.g.pending = {}; s.g.combat = null;   // ⭐ 摆之前先还权
  var c = give(s, who, id);
  asPlayer(who, function () { M.humanPlayAI(s.g, who, c, []); });
  s.g.active = who.idx;
  return who.bench.filter(function (u) { return u && u.cardId === id; }).pop();
}
// 确定性结算法术栈：让**对手过牌**（一次过牌即结算）—— 不用 AI，避免 AI 顺手打牌污染状态
// ⚠️ 「技能」入栈时**不会**设 g.stackCaster（只有"打出的牌"才设）→ 退化到"当前非行动方"过牌
function settleStack(s) {
  var n = 0;
  while (s.g.stack.length && n++ < 30) {
    var i = (s.g.stackCaster == null) ? (1 - s.g.active) : (1 - s.g.stackCaster);
    var by = s.g.players[i] || s.g.players[0];
    M.pass(s.g, by); M.step(s.g, null);
  }
}
function flush(s) { settleStack(s); }
// ⭐ 拍 7 = **连续两次过牌**才结算战斗（2026-10-11 修；栈上那次过牌也计入一次）。
//    所以「打一张同步 → 对手过牌」之后战斗**还在**（只是栈结算了），必须再过完这一轮窗口才收尾。
function settleFight(s) {
  var n = 0;
  while (s.g.combat && n++ < 8) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); }
}
function nm(u) { return u ? (u.name + ' ' + u.atk + '/' + u.hp + (u.shield ? ' 盾' + u.shield : '') + ' [' + u.zone + ']' + (u.hp <= 0 ? '（阵亡）' : '')) : '—'; }
function find(who, uid) { return M.allUnits(who).filter(function (u) { return u.uid === uid; })[0]; }

// 走完整七拍到「拍 7」，不结算（多对多）
function toBeat7(s, pairs) {
  var g = s.g;
  g.phase = 'action'; g.active = s.P.idx; g.token = s.P.idx; g.attacksLeft = 1;
  g.pending = null; g.combat = null; g.stack = []; g.stackPass = 0; g.winner = null;
  if (!M.declareAttack(g, s.P)) return null;
  g.combat.beat = 3; g.active = s.P.idx;
  if (!M.commitAttack(g, s.P, pairs.map(function (p) { return p.attackerUid; }), [])) return null;
  flush(s);
  var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
  if (!M.commitBlock(g, pairs)) return null;
  flush(s);
  n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
  return g;
}

var results = [];
function C(name, fn) { results.push({ name: name, fn: fn }); }

// ===========================================================================
// 剧本 1 —— 战斗伤害不吃【法术护盾】＋【疾步】先制段击杀不吃反击
// ===========================================================================
C('剧本1 · 战斗伤害不吃法术护盾 ＋ 疾步先制段击杀不吃反击', function () {
  var s = scene('GD', 'SD');                       // 苍穹进攻 → 沙河防守
  var heavy = spawn(s, s.P, 'GD-01');              // 轻盾手 3/1（普通段打）
  var swift = spawn(s, s.P, 'GD-11');               // 阿尔戈号的水手 5/2 + 攻击时获得【疾步】
  var shield = spawn(s, s.O, 'SD-24');             // 麦斯凯泰特 4/4 【法术护盾 ×1】
  var fodder = spawn(s, s.O, 'SD-01');             // 负石者 1/2
  var g = toBeat7(s, [
    { attackerUid: heavy.uid, blockerUid: shield.uid },
    { attackerUid: swift.uid, blockerUid: fodder.uid }
  ]);
  if (!g) return [false, '驱动失败'];
  var city0 = s.O.cityHp, sh0 = shield.shield;
  M.pass(g, s.P); M.step(g, null);                 // 拍 7 进攻方过牌 → 交机会
  M.pass(g, s.O); M.step(g, null);                 // 防守方过牌 → 结算

  var shieldKept = (shield.shield === sh0) && (shield.shield === 1);   // ⭐ 核心：战斗伤害不吃盾
  var shieldHp = (shield.hp === 1);                                    // 4 − 3
  var heavyDead = (heavy.hp <= 0);                                     // 吃了 4 攻反击
  var fodderDead = (fodder.hp <= 0);                                   // 疾步先制段 5 ≥ 2
  var swiftUnhurt = (swift.hp === 2);                                  // ⭐ 格挡者先制段被打死 → 不吃反击
  var noCity = (s.O.cityHp === city0);
  var pass = shieldKept && shieldHp && heavyDead && fodderDead && swiftUnhurt && noCity;
  return [pass,
    '护盾层数 ' + sh0 + '→' + shield.shield + (shieldKept ? '（战斗伤害没消耗它 ✓）' : '（被战斗伤害吃掉了 ✗）')
    + '｜太阳船 ' + nm(shield) + '（应 4/1 盾1）'
    + '｜轻盾手 ' + (heavyDead ? '阵亡 ✓' : '存活 ✗')
    + '｜负石者 ' + (fodderDead ? '阵亡 ✓' : '存活 ✗')
    + '｜水手 HP ' + swift.hp + (swiftUnhurt ? '（不吃反击 ✓）' : '（吃了反击 ✗）')
    + '｜城池 ' + city0 + '→' + s.O.cityHp + (noCity ? '（未格挡者=0 ✓）' : ' ✗')];
});

// ===========================================================================
// 剧本 2 —— GD-14 条件是「任一友方 ≥20」且读**当前**攻击力
// ===========================================================================
C('剧本2 · 百臂巨人：任一友方 ≥20（非自己）＋ 读当前攻击力', function () {
  var s = scene('GD');
  var lion = spawn(s, s.P, 'GD-17');               // 涅墨亚的狮子 8/5
  s.g.attacksLeft = 0;

  var d1 = spawn(s, s.P, 'GD-14');                 // 条件不满足（8 < 20）
  var afterNoCond = s.g.attacksLeft;               // 应为 0

  M.buff(s.g, lion, 12, 0, 'perm', true);          // 狮子 8 → 20（受控变量：现在场上有 ≥20 单位）
  s.g.attacksLeft = 0;
  var d2 = spawn(s, s.P, 'GD-14');                 // 条件满足
  var afterCond = s.g.attacksLeft;                 // 应为 1

  var selfIsSmall = !!(d1 && d1.atk === 5);        // 百臂巨人自己 5/5 —— 证明不是看"自己"
  var pass = selfIsSmall && afterNoCond === 0 && afterCond === 1;
  return [pass,
    '百臂巨人自身 ' + (d1 ? d1.atk + '/' + d1.hp : '—') + (selfIsSmall ? '（5/5，不可能是"自己 ≥20" ✓）' : ' ✗')
    + '｜狮子 8 攻时打出 → 进攻权 ' + afterNoCond + (afterNoCond === 0 ? ' ✓' : ' ✗')
    + '｜狮子 20 攻时打出 → 进攻权 ' + afterCond + (afterCond === 1 ? ' ✓' : ' ✗')];
});

// ===========================================================================
// 剧本 3 —— 三条城池伤害路径同场不串味
//   A 完美格挡 0 ｜ B 无双只算溢出 ｜ C 格挡失效整份 ｜ D 结算中打死格挡者≠失效
// ===========================================================================
C('剧本3 · 完美格挡0 ／ 无双溢出 ／ 格挡失效整份 —— 同场不串味', function () {
  var s = scene('GD', 'SD');
  var A = spawn(s, s.P, 'GD-03');    // 马拉松的信使 5/2
  var B = spawn(s, s.P, 'GD-17');    // 涅墨亚的狮子 8/5
  var Cc = spawn(s, s.P, 'GD-05');   // 阿瑞斯的旗手 8/3
  var D = spawn(s, s.P, 'GD-18');    // 卡德摩斯的龙牙兵 8/2
  var bA = spawn(s, s.O, 'SD-15');   // 眼镜蛇神瓦吉特 2/6 —— 活下来 → 完美格挡
  var bB = spawn(s, s.O, 'SD-01');   // 负石者 1/2 —— 无双溢出 8−2=6
  // ⚠️ 别用 SD-11「王室译吏」当这里的格挡者：它带**亡语：抽 1 张牌**，会干扰实验（也就是本次踩到的坑）。
  //    用 SD-01（负石者）—— 亡语是"下一个打出的单位 +0/+1"，此后没有单位被打出 → 完全惰性。
  var bC = spawn(s, s.O, 'SD-01');   // 负石者 1/2 —— 拍 7 被法术打死 → 格挡失效
  var bD = spawn(s, s.O, 'SD-08');   // 尼罗河盾列 4/3 —— 结算中被打死 → **不算**失效
  // 先给 B 赋【无双】（行动法术，须在宣布进攻前打）
  // ⭐ 注意：「行动」法术**也会进入法术栈**（= LoR 的 Slow 同样进咒语链、可被响应），
  //    所以打完必须先过牌把它结算掉，否则它会在战斗结算时以 LIFO 插进来（本次踩到的第一个坑）。
  var crown = give(s, s.P, 'GD-15');
  /* ⛔ 这里必须还权：上面刚给**对手**摆了 4 个格挡者，`spawn` 结束时行动权在对手手里，
   *   不还权 `humanPlayAI` 被 `canPlay` 判 'turn' → 静默返回 false → 无双根本没赋上
   *   → 城池只吃到 C 的 8（应 14）。更糟的是它**不报错**，所以这次要连"打没打出去"一起断言。 */
  s.g.active = s.P.idx; s.g.token = s.P.idx; s.g.pending = {}; s.g.combat = null;
  var crownOk = asPlayer(s.P, function () { return M.humanPlayAI(s.g, s.P, crown, [B]); });
  settleStack(s);                                    // 过牌结算「尼刻的加冕」
  var bHasOver = M.hasKw(B, '无双');

  var g = toBeat7(s, [
    { attackerUid: A.uid, blockerUid: bA.uid },
    { attackerUid: B.uid, blockerUid: bB.uid },
    { attackerUid: Cc.uid, blockerUid: bC.uid },
    { attackerUid: D.uid, blockerUid: bD.uid }
  ]);
  if (!g) return [false, '驱动失败'];
  var city0 = s.O.cityHp;

  // 拍 7：用【同步】法术（宙斯的雷霆）打死 C 的格挡者 → 制造"格挡失效"
  var bolt = give(s, s.P, 'GD-09');
  var played = asPlayer(s.P, function () { return M.humanPlayAI(g, s.P, bolt, [bC]); });
  var inStack = g.stack.length;
  // ⭐ 拍 7 的三层模型：栈的过牌（A）只结算**栈**；战斗（B）要「连续两次过牌」才结算。
  //    所以这里"对手一次过牌"= 结算栈（打死 bC）＋ 结束他这一段（pass7 = 1），
  //    **战斗仍在拍 7** —— 必须再走完窗口（settleFight），否则城池一颗子弹都吃不到（旧剧本就是死在这）。
  M.pass(g, s.O); M.step(g, null);                 // 对手过牌（响应）→ 结算栈，打死 bC
  settleFight(s);                                  // 拍 7：过完这一轮窗口 → 才结算战斗

  var dmg = city0 - s.O.cityHp;
  var pA = (bA.hp > 0) && (A.hp <= 0);             // A 死、格挡者活
  var pB = (bB.hp <= 0) && (B.hp === 4);           // 溢出 6；B 吃 1 反击
  var pC = (bC.hp <= 0) && (Cc.hp === 3);          // 格挡失效，C 不吃反击
  var pD = (bD.hp <= 0) && (D.hp <= 0);            // 双方同归于尽，城池 0
  var pass = crownOk === true && bHasOver && played === true && inStack === 1 &&
             dmg === 14 && pA && pB && pC && pD;
  return [pass,
    '加冕打出=' + crownOk + '｜【无双】已赋 ' + bHasOver + '｜拍7 入栈 ' + inStack + ' 张｜法术打出=' + played
    + '｜城池 ' + city0 + '→' + s.O.cityHp + ' = −' + dmg + '（应 −14）'
    + '\n     ├ A 完美格挡：' + nm(bA) + ' / 信使 ' + (A.hp <= 0 ? '阵亡' : nm(A)) + (pA ? ' ✓' : ' ✗')
    + '\n     ├ B 无双溢出：' + nm(bB) + ' / 狮子 ' + nm(B) + '（应吃反击剩 8/4）' + (pB ? ' ✓' : ' ✗')
    + '\n     ├ C 格挡失效：' + nm(bC) + ' / 旗手 ' + nm(Cc) + '（应 8/3 不吃反击）' + (pC ? ' ✓' : ' ✗')
    + '\n     └ D 结算中打死：' + nm(bD) + ' / 龙牙兵 ' + nm(D) + '（不算失效 → 城池 0）' + (pD ? ' ✓' : ' ✗')];
});

// ---------------- 运行 ----------------
// 可选：node sim_scenarios.js 剧本3   → 只跑名字含该串的剧本（反证器 verify_fixes.js 靠这个精确命中）
var only = process.argv[2];
var list = only ? results.filter(function (r) { return r.name.indexOf(only) >= 0; }) : results;
if (only && !list.length) { console.log('❌ 未找到剧本：' + only + '（可选：' + results.map(function (r) { return r.name.split(' ')[0]; }).join('、') + '）'); process.exit(2); }
var bad = 0;
console.log('=== 剧本回放（' + list.length + ' 个' + (only ? '，筛选：' + only : '') + '）===');
list.forEach(function (r) {
  var res;
  try { res = r.fn(); } catch (e) { res = [false, '抛异常: ' + e.message]; }
  var ok = res && res[0]; if (!ok) bad++;
  console.log((ok ? '✅ ' : '❌ ') + r.name + '\n   ' + (res ? res[1] : '') + '\n');
});
console.log(bad ? ('❌ ' + bad + ' / ' + list.length + ' 个剧本失败') : ('✅ 全部 ' + list.length + ' 个剧本通过'));
process.exit(bad ? 1 : 0);
