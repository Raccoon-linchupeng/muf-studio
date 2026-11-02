/* 军备值选项牌 · 逐张验证（数据 ↔ 实现一致性）
 * 用法：node arm_test.js
 * 判据：全绿才算过；任何一项 ❌ 直接退出码 1
 */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');
var M = globalThis.MUF, AI = globalThis.MUF_AI;

function mk(fac, opp) {
  var g = M.newGame({ seed: 3, human: -1, p0: fac, p1: opp || (fac === 'SD' ? 'GD' : 'SD') });
  var P = g.players[0];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  P.energy = 99; P.supply = 3; P.hand = []; P.bench = [];
  g.opening = null;      // 测试自己接管状态，跳过可交互的开局阶段
  return { g: g, P: P };
}
/* ⭐ 2026-11-03 修 `arm_test.js:64` 那个从 10-29 挂到现在的异常（`strong` 为 undefined）：
 *   根因不是规则迁移，而是 2026-10-21 之后 `afterPlay()` 会**交权**：
 *   连摆第二张单位时 `canPlay` 直接返回 'turn'，`put()` 拿不到单位 ⇒ 后续读 `.maxHp` 抛。
 *   `putFoe` 也有同一个坑（对手摆完一张就轮到我们，第二张同样失败）。
 *   ⇒ 摆之前把行动权还给"要出牌的那一方"。 */
function grant(x, idx) {
  x.g.active = idx; x.g.token = idx; x.g.pending = {}; x.g.combat = null;
  x.g.attacksLeft = 1; x.g.winner = null;
}
function put(x, id) {
  grant(x, x.P.idx);
  var c = { uid: Math.random() * 1e6 | 0, def: M.CARD[id], cardId: id, owner: x.P.idx, kind: 'regular' };
  x.P.hand.push(c); M.humanPlayAI(x.g, x.P, c, []);
  return M.allUnits(x.P).filter(function (u) { return u.cardId === id; })[0];
}
/* ⭐ 2026-11-03：同 put() —— 2026-10-21 之后 `afterPlay()` 会交权，
 *   摆完/出完一张再买军备，`canPlay` 直接判 'turn' ⇒ 军备根本没打出去，断言全红。
 *   13 个调用点统一走这里，不必逐个记。 */
function arm(x, tier, targets) { grant(x, x.P.idx); return M.aiSupply(x.g, x.P, tier, targets); }
function flush(x) { var n = 0; while (x.g.stack.length && n++ < 20) M.step(x.g, AI); }
// 确定性结算（不让 AI 顺手打牌污染状态）：让"非施放方"过牌 → 一次过牌即结算
function flushD(x) {
  var n = 0;
  while (x.g.stack.length && n++ < 20) {
    var i = (x.g.stackCaster == null) ? (1 - x.g.active) : (1 - x.g.stackCaster);
    M.pass(x.g, x.g.players[i] || x.g.players[0]); M.step(x.g, null);
  }
}
function putFoe(x, id) {
  grant(x, 1);                                  // ⭐ 同 put()：摆之前先还权，否则第二张报 'turn'
  var o = x.g.players[1];
  var c = { uid: Math.random() * 1e6 | 0, def: M.CARD[id], cardId: id, owner: o.idx, kind: 'regular' };
  o.hand.push(c);
  var e = o.energy; o.energy = 99;
  M.humanPlayAI(x.g, o, c, []);
  o.energy = e;
  return M.allUnits(o).filter(function (u) { return u.cardId === id; })[0];
}
function toTurnEnd(x) { var n = 0; while (x.g.phase !== 'turn_end' && n++ < 600 && x.g.winner === null) M.step(x.g, AI); M.step(x.g, AI); }

var ok = [];
function t(name, cond) { ok.push([name, !!cond]); }

// ── 0) 全部军备的"数据 ↔ 实现"一致性：单位类身材必须与卡面一致
['SD', 'GD', 'CB', 'MZ'].forEach(function (fac) {
  [1, 2, 3].forEach(function (tier) {
    var c = M.armInst({ faction: fac, idx: 0 }, tier);
    if (!c) return;
    if (c.def.type !== '单位') { t(fac + '-' + tier + ' ' + c.def.name + '（法术，跳过身材）', true); return; }
    var m = /(\d+)\s*\/\s*(\d+)/.exec(c.arm.effect || '');
    var want = m ? m[1] + '/' + m[2] : null;
    t(fac + '-' + tier + ' ' + c.def.name + ' 身材 = 卡面 ' + want, want && (c.def.atk + '/' + c.def.hp) === want);
  });
});

// ── 1) 奠基之石：两张合并为 1 张、身材相加
/* ⭐ 2026-11-03 修：同一档位**每回合限用 1 次**（后来的裁决，`p.armUsedTurn[tier]`），
 *   所以"一回合买两次"现在必然被拒 ⇒ 断言永远红。合并规则本身没变：
 *   清掉 `armUsedTurn`（= 进入新回合时引擎做的事）再买第二张即可。 */
var a = mk('SD'); arm(a, 1); a.P.armUsedTurn = {}; arm(a, 1);
var bs = M.allUnits(a.P).filter(function (u) { return u.cardId === 'ARM SD-1'; });
t('奠基之石 ×2（跨回合）→ 合并为 1 张 0/2', bs.length === 1 && bs[0].atk === 0 && bs[0].hp === 2);

// ── 2) 夯土成垒：打出时不加；回合末给我方"最强的非统帅" +0/+2
var b = mk('SD'); put(b, 'SD-23'); var strong = put(b, 'SD-24'); var m2 = strong.maxHp;
arm(b, 2);
t('夯土成垒：打出当刻不加', strong.maxHp === m2);
toTurnEnd(b);
t('夯土成垒：回合末给最强非统帅 +0/+2', strong.maxHp === m2 + 2);

// ── 3) 铭于丰碑：立即 +0/+1，并登记此后 3 个回合
var c = mk('SD'); var v1 = put(c, 'SD-23'); var mv = v1.maxHp;
arm(c, 3, [v1]); flush(c);
t('铭于丰碑：立即 +0/+1', v1.maxHp === mv + 1);
t('铭于丰碑：登记后续 3 个回合', v1.recur && v1.recur.turns === 3);

// ── 4) 英雄礼赞：本回合 +1/+0
var d = mk('GD'); var w1 = put(d, 'GD-03'); var aw = w1.atk;
arm(d, 2, [w1]); flush(d);
t('英雄礼赞：本回合 +1/+0', w1.atk === aw + 1);

// ── 5) 功业加身：下个回合开始时 +2/+1
var e = mk('GD'); var z1 = put(e, 'GD-03');
arm(e, 3, [z1]); flush(e);
t('功业加身：登记下回合 +2/+1', z1.delayed && z1.delayed.atk === 2 && z1.delayed.hp === 1);

// ── 6) 竞技场新秀：1/1，且攻击力 > 0（可以进攻）
var f = mk('GD'); arm(f, 1);
var q = M.allUnits(f.P).filter(function (u) { return u.cardId === 'ARM GD-1'; })[0];
t('竞技场新秀 1/1 且可进攻', q && q.atk === 1 && q.hp === 1 && q.atk > 0);

// ==================== 切片 3 · 赤壁 / 镜庭 军备 ====================
// ── 7) 流矢（同步）：对 1 个敌方单位造成 1 点法术伤害
var g1 = mk('CB'); var f1 = putFoe(g1, 'SD-23'); var hp1 = f1.hp;
arm(g1, 2, [f1]); flushD(g1);
t('流矢：对 1 个敌方单位造成 1 点法术伤害', f1.hp === hp1 - 1);

// ── 8) 连环计（瞬时）：施加锁链 + −1/−0
var g2 = mk('CB'); var f2 = putFoe(g2, 'SD-23'); var at2 = f2.atk;
arm(g2, 3, [f2]); flushD(g2);
t('连环计：施加锁链', f2.chain === true);
t('连环计：−1/−0', f2.atk === at2 - 1);

// ── 9) 照以成锐（瞬时）：把 1 个我方非统帅单位的攻击力提升至 3；已 ≥3 → 无效果
//   ⚠️ 别用 MZ-01 映镜学徒 —— 它自带「首次受到增益 +1/+1」，会把结果顶到 4（测试会假红）
var g3 = mk('MZ'); var w3 = put(g3, 'MZ-02');          // 镜卫军 0/2
var av3 = w3.atk;
arm(g3, 1, [w3]); flushD(g3);
t('照以成锐：攻击力提升至 3', w3.atk === 3 && av3 < 3);
var g3b = mk('MZ'); var w3b = put(g3b, 'MZ-09');       // 镜痕之盾（攻≥3）
var av3b = w3b.atk;
arm(g3b, 1, [w3b]); flushD(g3b);
t('照以成锐：攻击力已不小 3 → 无效果', w3b.atk === av3b);

// ── 10) 惜墨如金（瞬时）：随机使手牌中 1 张法术牌费用 −1
var g4 = mk('MZ');
var sp4 = { uid: 771, def: M.CARD['MZ-13'], cardId: 'MZ-13', owner: g4.P.idx, kind: 'regular' };
g4.P.hand.push(sp4);                                   // 一重映（2 费）
arm(g4, 2); flushD(g4);
t('惜墨如金：手牌中 1 张法术费用 −1', (sp4.costMod || 0) === -1);

// ── 11) 远见之镜（0/1 单位）：本牌局已打出 ≥6 次法术 → +2/+2；否则不触发
var g5 = mk('MZ'); g5.P.spellsPlayedGame = 6;
arm(g5, 3);
var q5 = M.allUnits(g5.P).filter(function (u) { return u.cardId === 'ARM MZ-3'; })[0];
t('远见之镜：本牌局已 6 次法术 → +2/+2', q5 && q5.atk === 2 && q5.hp === 3);
var g6 = mk('MZ'); g6.P.spellsPlayedGame = 5;
arm(g6, 3);
var q6 = M.allUnits(g6.P).filter(function (u) { return u.cardId === 'ARM MZ-3'; })[0];
t('远见之镜：只 5 次法术 → 不触发（保持 0/1）', q6 && q6.atk === 0 && q6.hp === 1);

// ── 6) 军备用后**不进弃牌堆**（2026-11-03 用户裁决；三条入堆路径的逐条验证见 probe_arm_discard.js）
var dz = mk('SD');
arm(dz, 2);                                    // 瞬时法术档：原本这一条会直接入堆
t('军备（瞬时法术档）用后不进弃牌堆', dz.P.discard.length === 0);
var dz2 = mk('SD'); put(dz2, 'SD-23'); arm(dz2, 3, M.benchUnits(dz2.P).slice(0, 1)); flush(dz2);
t('军备（行动法术档走完栈）也不进弃牌堆', dz2.P.discard.length === 0);

// ── 输出
console.log('=== 军备值选项牌验证 ===');
ok.forEach(function (r) { console.log((r[1] ? '✅ ' : '❌ ') + r[0]); });
var bad = ok.filter(function (r) { return !r[1]; }).length;
console.log(bad ? ('❌ ' + bad + ' 项未通过') : '✅ 全部通过');
process.exit(bad ? 1 : 0);
