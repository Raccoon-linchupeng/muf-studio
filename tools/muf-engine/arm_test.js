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
function put(x, id) {
  var c = { uid: Math.random() * 1e6 | 0, def: M.CARD[id], cardId: id, owner: x.P.idx, kind: 'regular' };
  x.P.hand.push(c); M.humanPlayAI(x.g, x.P, c, []);
  return M.allUnits(x.P).filter(function (u) { return u.cardId === id; })[0];
}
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
var a = mk('SD'); M.aiSupply(a.g, a.P, 1); M.aiSupply(a.g, a.P, 1);
var bs = M.allUnits(a.P).filter(function (u) { return u.cardId === 'ARM SD-1'; });
t('奠基之石 ×2 → 合并为 1 张 0/2', bs.length === 1 && bs[0].atk === 0 && bs[0].hp === 2);

// ── 2) 夯土成垒：打出时不加；回合末给我方"最强的非统帅" +0/+2
var b = mk('SD'); put(b, 'SD-23'); var strong = put(b, 'SD-24'); var m2 = strong.maxHp;
M.aiSupply(b.g, b.P, 2);
t('夯土成垒：打出当刻不加', strong.maxHp === m2);
toTurnEnd(b);
t('夯土成垒：回合末给最强非统帅 +0/+2', strong.maxHp === m2 + 2);

// ── 3) 铭于丰碑：立即 +0/+1，并登记此后 3 个回合
var c = mk('SD'); var v1 = put(c, 'SD-23'); var mv = v1.maxHp;
M.aiSupply(c.g, c.P, 3, [v1]); flush(c);
t('铭于丰碑：立即 +0/+1', v1.maxHp === mv + 1);
t('铭于丰碑：登记后续 3 个回合', v1.recur && v1.recur.turns === 3);

// ── 4) 英雄礼赞：本回合 +1/+0
var d = mk('GD'); var w1 = put(d, 'GD-03'); var aw = w1.atk;
M.aiSupply(d.g, d.P, 2, [w1]); flush(d);
t('英雄礼赞：本回合 +1/+0', w1.atk === aw + 1);

// ── 5) 功业加身：下个回合开始时 +2/+1
var e = mk('GD'); var z1 = put(e, 'GD-03');
M.aiSupply(e.g, e.P, 3, [z1]); flush(e);
t('功业加身：登记下回合 +2/+1', z1.delayed && z1.delayed.atk === 2 && z1.delayed.hp === 1);

// ── 6) 竞技场新秀：1/1，且攻击力 > 0（可以进攻）
var f = mk('GD'); M.aiSupply(f.g, f.P, 1);
var q = M.allUnits(f.P).filter(function (u) { return u.cardId === 'ARM GD-1'; })[0];
t('竞技场新秀 1/1 且可进攻', q && q.atk === 1 && q.hp === 1 && q.atk > 0);

// ==================== 切片 3 · 赤壁 / 镜庭 军备 ====================
// ── 7) 流矢（同步）：对 1 个敌方单位造成 1 点法术伤害
var g1 = mk('CB'); var f1 = putFoe(g1, 'SD-23'); var hp1 = f1.hp;
M.aiSupply(g1.g, g1.P, 2, [f1]); flushD(g1);
t('流矢：对 1 个敌方单位造成 1 点法术伤害', f1.hp === hp1 - 1);

// ── 8) 连环计（瞬时）：施加锁链 + −1/−0
var g2 = mk('CB'); var f2 = putFoe(g2, 'SD-23'); var at2 = f2.atk;
M.aiSupply(g2.g, g2.P, 3, [f2]); flushD(g2);
t('连环计：施加锁链', f2.chain === true);
t('连环计：−1/−0', f2.atk === at2 - 1);

// ── 9) 照以成锐（瞬时）：把 1 个我方非统帅单位的攻击力提升至 3；已 ≥3 → 无效果
//   ⚠️ 别用 MZ-01 映镜学徒 —— 它自带「首次受到增益 +1/+1」，会把结果顶到 4（测试会假红）
var g3 = mk('MZ'); var w3 = put(g3, 'MZ-02');          // 镜卫军 0/2
var av3 = w3.atk;
M.aiSupply(g3.g, g3.P, 1, [w3]); flushD(g3);
t('照以成锐：攻击力提升至 3', w3.atk === 3 && av3 < 3);
var g3b = mk('MZ'); var w3b = put(g3b, 'MZ-09');       // 镜痕之盾（攻≥3）
var av3b = w3b.atk;
M.aiSupply(g3b.g, g3b.P, 1, [w3b]); flushD(g3b);
t('照以成锐：攻击力已不小 3 → 无效果', w3b.atk === av3b);

// ── 10) 惜墨如金（瞬时）：随机使手牌中 1 张法术牌费用 −1
var g4 = mk('MZ');
var sp4 = { uid: 771, def: M.CARD['MZ-13'], cardId: 'MZ-13', owner: g4.P.idx, kind: 'regular' };
g4.P.hand.push(sp4);                                   // 一重映（2 费）
M.aiSupply(g4.g, g4.P, 2); flushD(g4);
t('惜墨如金：手牌中 1 张法术费用 −1', (sp4.costMod || 0) === -1);

// ── 11) 远见之镜（0/1 单位）：本牌局已打出 ≥6 次法术 → +2/+2；否则不触发
var g5 = mk('MZ'); g5.P.spellsPlayedGame = 6;
M.aiSupply(g5.g, g5.P, 3);
var q5 = M.allUnits(g5.P).filter(function (u) { return u.cardId === 'ARM MZ-3'; })[0];
t('远见之镜：本牌局已 6 次法术 → +2/+2', q5 && q5.atk === 2 && q5.hp === 3);
var g6 = mk('MZ'); g6.P.spellsPlayedGame = 5;
M.aiSupply(g6.g, g6.P, 3);
var q6 = M.allUnits(g6.P).filter(function (u) { return u.cardId === 'ARM MZ-3'; })[0];
t('远见之镜：只 5 次法术 → 不触发（保持 0/1）', q6 && q6.atk === 0 && q6.hp === 1);

// ── 输出
console.log('=== 军备值选项牌验证 ===');
ok.forEach(function (r) { console.log((r[1] ? '✅ ' : '❌ ') + r[0]); });
var bad = ok.filter(function (r) { return !r[1]; }).length;
console.log(bad ? ('❌ ' + bad + ' 项未通过') : '✅ 全部通过');
process.exit(bad ? 1 : 0);
