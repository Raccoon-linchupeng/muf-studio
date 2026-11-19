/* 光环闸门 v1（2026-11-19）
 * 用法：node probe_auras.js
 *
 * 目的：`card_test` 只验「打出那一瞬生效没有」，本闸门专验**光环的动态语义**：
 *   ① 后来者会不会吃到（持续判定 vs 打出时快照）
 *   ② 源头离场 / 降级后会不会回退（光环不是一次性赋 buff）
 *   ③ 条件变化（血量跨阈值、护盾被打光）会不会立即改判
 *   ④ 作用范围（是否误伤统帅 / 是否漏掉军营）
 *
 * 覆盖清单（两个模式）：
 *   标准 · SD-12 亚历山大里亚的使节（属性光环，hp≥5 +1/+0）
 *   标准 · GC-03 珀尔修斯 Lv2（属性光环，敌方非统帅 −2）
 *   标准 · MZ-12 万镜之壁（费用光环，我方增益型法术 −1）
 *   标准 · CC-01 周瑜 Lv3（费用光环，我方锁链类法术 −1）
 *   标准 · CC-03 诸葛亮 Lv2（费用光环，天降陨星 −2）
 *   标准 · MZ-10 承镜重甲（免疫静态：不受敌方减益，含锁链）
 *   标准 · MC-02 映心照法 Lv1（持续检查：有护盾 → 我方法术伤害 +1）
 *   标准 · CH-01 拉美西斯 Lv3（转移静态：城池伤害转给此牌）
 *   标准 · GD-23 青铜世代的盾墙（在场观察者：每回合首次攻≥8 阵亡 → 生成 1 张）
 *   征途 · DM-02 镇石 —— 见 `probe_keystone.js`（层数光环单独覆盖）
 *   征途 · CB-X01 乌林纵火者（数值光环：火攻 +1）
 *   征途 · MZ-X01 受光之镜（累积费用修正，下限 5）
 *
 * 判据：全绿才算过；❌ 退出码 1。
 * ⚠️ 反证要求：任选一个光环实现注掉（如 applyAuras 的 SD-12 段），本闸门必须变红。
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_mods.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI;
var ok = [], bad = 0;
function t(name, cond, extra) {
  if (cond) ok.push(name);
  else { bad++; ok.push('❌ ' + name + (extra ? '  ← ' + extra : '')); }
}

/* ---------------- 场景工具（照抄 card_test 的口径） ---------------- */
function scene(fac, oppFac, cmdId) {
  var opt = { seed: 7, human: -1, p0: fac, p1: oppFac || (fac === 'SD' ? 'GD' : 'SD') };
  if (cmdId) opt.p0cmd = cmdId;
  var g = M.newGame(opt);
  var P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  [P, O].forEach(function (p) { p.energy = 0; p.hand = []; p.bench = []; p.deck = []; p.discard = []; });
  P.energy = 99; P.supply = 0;
  g.opening = null;
  P.gRef = g; O.gRef = g;
  return { g: g, P: P, O: O };
}
function give(s, who, id) { var c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: who.idx, kind: 'regular' }; who.hand.push(c); return c; }
function asPlayer(who, fn) {
  var e = who.energy; who.energy = 99;
  var g = who.gRef, a0 = g ? g.active : who.idx;
  if (g) g.active = who.idx;
  try { return fn(); } finally { if (g) g.active = a0; who.energy = e; }
}
function spawn(s, who, id) { var c = give(s, who, id); asPlayer(who, function () { M.humanPlayAI(s.g, who, c, []); }); return M.allUnits(who).filter(function (u) { return u.cardId === id; }).pop(); }
function spawnCmd(s, who, id) { var c = { uid: (Math.random() * 1e7 | 0), def: M.CMDR[id], cardId: id, owner: who.idx, kind: 'commander' }; who.hand.push(c); asPlayer(who, function () { M.humanPlayAI(s.g, who, c, []); }); return M.allUnits(who).filter(function (u) { return u.cardId === id; }).pop(); }
function cast(s, who, id, targets) { var c = give(s, who, id); return asPlayer(who, function () { return M.humanPlayAI(s.g, who, c, targets || []); }); }
function flush(s) { var n = 0; while (M.liveStack(s.g) && n++ < 30) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); } }
function find(who, id) { return M.allUnits(who).filter(function (u) { return u.cardId === id; })[0]; }
function die(s, u) { M.damage(s.g, u, 999, 'combat'); }
function cost(s, id) { return M.costOf(M.makeCard(id, 0), s.P); }

/* ================= ① SD-12 属性光环 ================= */
(function () {
  var s = scene('SD');
  var big = spawn(s, s.P, 'SD-18');                     // 6/5
  t('SD-12：无光环时 6/5 的攻为 6', big.atk === 6, 'atk=' + big.atk);
  spawn(s, s.P, 'SD-12');
  t('SD-12：光环开启 → 6/5 变 7 攻', big.atk === 7, 'atk=' + big.atk);
  var small = spawn(s, s.P, 'SD-23');                   // 1/4，<5 血
  t('SD-12：hp<5 的单位不吃（1/4 保持 1 攻）', small.atk === 1, 'atk=' + small.atk);
  var late = spawn(s, s.P, 'SD-05');                    // 2/5，**后进场**
  t('SD-12：后进场的 hp≥5 单位也吃（2/5 → 3 攻）', late.atk === 3, 'atk=' + late.atk);
  // 阈值变化：满血 5 仍然吃；掉到 3 血就不该吃
  t('SD-12：满血 5（≥5）仍然吃 → 攻 7', big.atk === 7, 'hp=' + big.hp + ' atk=' + big.atk);
  M.damage(s.g, big, 2, 'combat'); M.applyAuras(s.g);
  t('SD-12：hp 掉到 3（跨阈值）→ 光环消失，攻回 6', big.atk === 6, 'hp=' + big.hp + ' atk=' + big.atk);
  die(s, find(s.P, 'SD-12'));
  t('SD-12：源头阵亡 → 全场回退（2/5 回到 2 攻）', late.atk === 2, 'atk=' + late.atk);
})();

/* ================= ② GC-03 Lv2 属性光环（敌方减攻） ================= */
(function () {
  var s = scene('GD', 'CB');
  var per = spawnCmd(s, s.P, 'GC-03');
  per.level = 2; M.applyAuras(s.g);
  var foeU = spawn(s, s.O, 'CB-01');                    // 2/1 非统帅
  var foeC = spawnCmd(s, s.O, 'CC-01');                 // 2/3 统帅
  t('GC-03 Lv2：敌方**非统帅** −2（2/1 → 0 攻）', foeU.atk === 0, 'atk=' + foeU.atk);
  t('GC-03 Lv2：敌方**统帅**不受影响（保持 2 攻）', foeC.atk === 2, 'atk=' + foeC.atk);
  die(s, per);
  t('GC-03 Lv2：源头阵亡 → 敌方攻击力恢复（2 攻）', foeU.atk === 2, 'atk=' + foeU.atk);
})();

/* ================= ③ MZ-12 费用光环 ================= */
(function () {
  var s = scene('MZ', 'SD');
  t('MZ-12：无万镜之壁时，二重映 3 费', cost(s, 'MZ-17') === 3, 'cost=' + cost(s, 'MZ-17'));
  var wall = spawn(s, s.P, 'MZ-12');
  t('MZ-12：在场 → 增益型法术 −1（3 费 → 2）', cost(s, 'MZ-17') === 2, 'cost=' + cost(s, 'MZ-17'));
  t('MZ-12：非增益型法术不受影响（破镜之刺 2 费）', cost(s, 'MZ-15') === 2, 'cost=' + cost(s, 'MZ-15'));
  die(s, wall);
  t('MZ-12：离场 → 费用恢复 3', cost(s, 'MZ-17') === 3, 'cost=' + cost(s, 'MZ-17'));
})();

/* ================= ④ CC-01 Lv3 / CC-03 Lv2 费用光环 ================= */
(function () {
  var s = scene('CB', 'SD');
  var zy = spawnCmd(s, s.P, 'CC-01');
  zy.level = 2;
  t('CC-01 Lv2：锁链法术还**不该**减费（系舟之索 2 费）', cost(s, 'CB-03') === 2, 'cost=' + cost(s, 'CB-03'));
  zy.level = 3;
  t('CC-01 Lv3：锁链类法术 −1（系舟之索 2 → 1）', cost(s, 'CB-03') === 1, 'cost=' + cost(s, 'CB-03'));
  t('CC-01 Lv3：连锁（衍生）也 −1（1 → 0）', cost(s, 'CB-25') === 0, 'cost=' + cost(s, 'CB-25'));
  t('CC-01 Lv3：非锁链法术不减（一炬连舟 4 费）', cost(s, 'CB-05') === 4, 'cost=' + cost(s, 'CB-05'));
  die(s, zy);
  t('CC-01 Lv3：阵亡 → 减费撤销（系舟之索回 2）', cost(s, 'CB-03') === 2, 'cost=' + cost(s, 'CB-03'));

  var s2 = scene('CB', 'SD');
  var zg = spawnCmd(s2, s2.P, 'CC-03');
  zg.level = 1;
  t('CC-03 Lv1：天降陨星原价 5', cost(s2, 'CB-27') === 5, 'cost=' + cost(s2, 'CB-27'));
  zg.level = 2;
  t('CC-03 Lv2：天降陨星 −2（5 → 3）', cost(s2, 'CB-27') === 3, 'cost=' + cost(s2, 'CB-27'));
  t('CC-03 Lv2：其他法术不受影响（连弩齐射 5 费）', cost(s2, 'CB-15') === 5, 'cost=' + cost(s2, 'CB-15'));
})();

/* ================= ⑤ MZ-10 免疫静态 ================= */
(function () {
  var s = scene('MZ', 'SD');
  var heavy = spawn(s, s.P, 'MZ-10');                   // 3/5
  var normal = spawn(s, s.P, 'MZ-07');                  // 3/3（有攻，便于看减益）
  M.fx.debuff(s.g, heavy, -2, 0);
  M.fx.debuff(s.g, normal, -2, 0);
  t('MZ-10：敌方减益被免疫（3/5 不变）', heavy.atk === 3, 'atk=' + heavy.atk);
  t('MZ-10 对照：普通单位照常吃减益（3/3 → 1 攻）', normal.atk === 1, 'atk=' + normal.atk);
  var ch1 = M.fx.applyChain(s.g, heavy, s.O.idx);
  t('MZ-10：锁链也被免疫（不算减益挂上）', ch1 === false && heavy.chain !== true, 'chain=' + heavy.chain);
  var n2 = spawn(s, s.P, 'MZ-07');
  var ch2 = M.fx.applyChain(s.g, n2, s.O.idx);
  t('MZ-10 对照：普通单位会被挂锁链', ch2 === true && n2.chain === true);
})();

/* ================= ⑥ MC-02 持续检查 ================= */
(function () {
  var s = scene('MZ', 'SD', 'MC-02');
  var mc = spawnCmd(s, s.P, 'MC-02');                   // 3/4 · 法术护盾 ×1
  var foe = spawn(s, s.O, 'SD-23');                     // 1/4（4 血）
  cast(s, s.P, 'MZ-15', [foe]); flush(s);               // 2 伤法术 + 光环 1 = 3
  t('MC-02：有护盾 → 我方法术伤害 +1（4 血挨 3 点，剩 1）', foe.hp === 1, 'hp=' + foe.hp);
  // 打光护盾
  mc.shield = 0; mc.keywords.delete('法术护盾'); M.sync(mc);
  var foe2 = spawn(s, s.O, 'SD-23');
  cast(s, s.P, 'MZ-15', [foe2]); flush(s);
  t('MC-02：护盾归零 → +1 立刻失效（1/4 只挨 2 点，剩 2）', foe2.hp === 2, 'hp=' + foe2.hp);
})();

/* ================= ⑦ CH-01 Lv3 城池伤害转移 ================= */
(function () {
  var s = scene('SD', 'GD');
  var ra = spawnCmd(s, s.P, 'CH-01');
  ra.level = 3;
  var city0 = s.P.cityHp;
  M.fx.damageCity(s.g, s.P, 3, 'spell');
  t('CH-01 Lv3：城池伤害转给此牌（城血不变）', s.P.cityHp === city0, 'city=' + s.P.cityHp);
  t('CH-01 Lv3：此牌自己吃到 3 点', ra.hp <= ra.maxHp - 3, 'hp=' + ra.hp + '/' + ra.maxHp);
  die(s, ra);
  var city1 = s.P.cityHp;
  M.fx.damageCity(s.g, s.P, 3, 'spell');
  t('CH-01 Lv3 对照：此牌阵亡后城池照常掉血', s.P.cityHp === city1 - 3, 'city=' + s.P.cityHp);
})();

/* ================= ⑧ GD-23 在场观察者 ================= */
(function () {
  var s = scene('GD', 'SD');
  spawn(s, s.P, 'GD-23');
  var a = spawn(s, s.P, 'GD-17');  // 8/5
  var b = spawn(s, s.P, 'GD-17');
  var h0 = s.P.hand.length;
  die(s, a);
  t('GD-23：本回合首次我方攻≥8 阵亡 → 手牌 +1', s.P.hand.length === h0 + 1, 'hand=' + s.P.hand.length + ' 原 ' + h0);
  die(s, b);
  t('GD-23：同回合第二次不再生成（每回合首次）', s.P.hand.length === h0 + 1, 'hand=' + s.P.hand.length);
})();

/* ================= ⑨ CB-X01 火攻光环（征途） ================= */
(function () {
  function fireOnce(withAmp) {
    var s = scene('CB', 'SD');
    if (withAmp) spawn(s, s.P, 'CB-X01');
    var boat = spawn(s, s.P, 'CB-24');                  // 0/2，攻击时火攻
    var blocker = spawn(s, s.O, 'SD-23');               // 1/4
    var g = s.g;
    g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1; g.pending = null; g.combat = null; g.stack = []; g.winner = null;
    M.declareAttack(g, s.P); g.combat.beat = 3; g.active = 0;
    M.commitAttack(g, s.P, [boat.uid], []);
    var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
    M.commitBlock(g, [{ attackerUid: boat.uid, blockerUid: blocker.uid }]);
    flush(s);
    n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
    M.pass(g, s.P); M.step(g, null);
    return blocker.maxHp - blocker.hp;                  // 实际吃到的伤害
  }
  var base = fireOnce(false), amp = fireOnce(true);
  t('CB-X01 对照：无光环时火攻打 1 点', base === 1, '实际 ' + base);
  t('CB-X01：在场时火攻 +1（打 2 点）', amp === 2, '实际 ' + amp);
})();

/* ================= ⑩ MZ-X01 累积费用修正（征途） ================= */
(function () {
  var s = scene('MZ', 'SD');
  var c = M.makeCard('MZ-X01', 0);
  t('MZ-X01：原价 12', M.costOf(c, s.P) === 12, 'cost=' + M.costOf(c, s.P));
  c.costMod = -3;
  t('MZ-X01：每打出 1 张增益法术 −1（12 → 9）', M.costOf(c, s.P) === 9, 'cost=' + M.costOf(c, s.P));
  c.costMod = -20;
  t('MZ-X01：费用下限 5（不会被减到 0）', M.costOf(c, s.P) === 5, 'cost=' + M.costOf(c, s.P));
})();

/* ================= ⑪ 补：光环作用面（统帅 / 军备） ================= */
(function () {
  var s = scene('SD', 'GD');
  var cmd = spawnCmd(s, s.P, 'CH-01');                  // 拉美西斯 5/5
  var a0 = cmd.atk;
  spawn(s, s.P, 'SD-12');
  t('SD-12：光环也给**统帅**（「我方所有单位」含统帅）', cmd.atk === a0 + 1, 'atk=' + cmd.atk + ' 原 ' + a0);
})();

/* ================= ⑫ 补：征途强化道具的静态费用（非光环，但同属"持续规则"） ================= */
(function () {
  var s = scene('MZ', 'SD');
  var c = M.makeCard('MZ-17', 0);
  var c0 = M.costOf(c, s.P);
  globalThis.MUF_MODS.equip(c, 'SJ', s.P);                           // 速记：此牌费用 −1
  t('强化·速记：装牌即 −1（' + c0 + ' → ' + (c0 - 1) + '）', M.costOf(c, s.P) === c0 - 1, 'cost=' + M.costOf(c, s.P));

  var d = M.makeCard('MZ-17', 0);
  globalThis.MUF_MODS.equip(d, 'BS', s.P);                           // 背水：城血少于一半 → −2
  s.P.cityHp = s.P.maxCityHp;                           // 满血 → 不触发
  var full = M.costOf(d, s.P);
  s.P.cityHp = Math.floor(s.P.maxCityHp / 2) - 1;       // 少于一半 → 触发
  var low = M.costOf(d, s.P);
  t('强化·背水：满血不减 / 半血以下 −2', full === d.def.cost && low === d.def.cost - 2, 'full=' + full + ' low=' + low);
})();

/* ================= ⑬ 补：协议（征途 · 持续触发器，命中/格挡时结算） ================= */
(function () {
  function duel(s, att, blk) {
    var g = s.g;
    g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
    g.pending = null; g.combat = null; g.stack = []; g.winner = null;
    M.declareAttack(g, s.P); g.combat.beat = 3; g.active = 0;
    M.commitAttack(g, s.P, [att.uid], []);
    var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
    if (!M.commitBlock(g, [{ attackerUid: att.uid, blockerUid: blk.uid }])) return false;
    flush(s);
    n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
    M.pass(g, s.P); M.step(g, null);
    return true;
  }
  // 协议·歼灭：攻击时 → 获得无双
  var s1 = scene('CB', 'SD');
  var a = spawn(s1, s1.P, 'CB-04');                     // 2/4，无关键词
  var b = spawn(s1, s1.O, 'SD-23');                     // 1/4
  M.addProtocol(s1.g, a, '歼灭');
  duel(s1, a, b);
  t('协议·歼灭：攻击时获得【无双】', M.fx.hasKw(a, '无双') === true, '无双=' + M.fx.hasKw(a, '无双'));

  // 协议·坚守：格挡时 → 获得不屈
  var s2 = scene('GD', 'CB');
  var atk2 = spawn(s2, s2.P, 'GD-01');                  // 3/1
  var blk2 = spawn(s2, s2.O, 'CB-04');                  // 2/4
  M.addProtocol(s2.g, blk2, '坚守');
  // 让"我方"去打"敌方"的坚守单位：把 active 切到 P（默认就是 P）
  duel(s2, atk2, blk2);
  t('协议·坚守：格挡时获得【不屈】', M.fx.hasKw(blk2, '不屈') === true, '不屈=' + M.fx.hasKw(blk2, '不屈'));
})();

/* ================= ⑭ 补：MC-02 × 技能伤害（用户 2026-11-19 裁决：技能 = 专属单位的法术） ================= */
(function () {
  function boatHit(o) {
    var s = scene('CB', 'SD');
    if (o.mc02) spawnCmd(s, s.P, 'MC-02');              // 我方带映心照法（有盾 → 法术伤害 +1）
    var boat = spawn(s, s.P, 'CB-24');                  // 0/2，攻击时施放火攻
    var blk = o.block ? spawn(s, s.O, 'MZ-07') : null;  // ⚠️ 格挡者必须**宣战前**就位（格挡阶段不能再打牌）
    var g = s.g;
    g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
    g.pending = null; g.combat = null; g.stack = []; g.winner = null;
    M.declareAttack(g, s.P); g.combat.beat = 3; g.active = 0;
    M.commitAttack(g, s.P, [boat.uid], []);
    var n = 0; while (g.combat && g.combat.beat !== 5 && n++ < 20) M.step(g, null);
    M.commitBlock(g, o.block ? [{ attackerUid: boat.uid, blockerUid: blk.uid }] : []);
    flush(s);
    n = 0; while (g.combat && g.combat.beat !== 7 && n++ < 20) M.step(g, null);
    M.pass(g, s.P); M.step(g, null);
    return o.block ? (blk.maxHp - blk.hp) : (s.O.maxCityHp - s.O.cityHp);
  }
  var u0 = boatHit({ mc02: false, block: true }), u1 = boatHit({ mc02: true, block: true });
  t('MC-02 对照：无光环时火攻（技能）打单位 1 点', u0 === 1, '实际 ' + u0);
  t('MC-02：技能伤害算法术伤害 → 火攻打单位 +1（2 点）', u1 === 2, '实际 ' + u1);
  var c0 = boatHit({ mc02: false, block: false }), c1 = boatHit({ mc02: true, block: false });
  t('MC-02 对照：无光环时火攻打城池 1 点', c0 === 1, '实际 ' + c0);
  t('MC-02：技能打**城池**也 +1（同一张牌不能两套算法）', c1 === 2, '实际 ' + c1);
})();

/* ================= ⑮ 补：亡语伤害 = 阵亡单位的最后一次法术（用户 2026-11-19 裁决） ================= */
(function () {
  // SD-15 眼镜蛇神（亡语：对敌方所有 hp≤3 的单位造成 3 点）
  //   靶子：t1 hp3（唯一符合"≤3"，会死）＋ t2/t3 撑高血量（存活，用来读扩散数值）
  function wy(mc02, chained) {
    var s = scene('SD', 'GD');
    if (mc02) spawnCmd(s, s.P, 'MC-02');
    var t1 = spawn(s, s.O, 'GD-22');                    // 0/3
    var t2 = spawn(s, s.O, 'GD-17');                    // 8/5
    var t3 = spawn(s, s.O, 'GD-10');                    // 5/3
    [t2, t3].forEach(function (u) { M.fx.buff(s.g, u, 0, 8, 'perm'); });
    if (chained) [t1, t2, t3].forEach(function (u) { M.fx.applyChain(s.g, u, 0); });
    var snake = spawn(s, s.P, 'SD-15');
    var h2 = t2.hp, h3 = t3.hp;
    M.damage(s.g, snake, 999, 'combat');                // 击杀 → 亡语
    return { lost2: h2 - t2.hp, lost3: h3 - t3.hp, chainCleared: !t2.chain };
  }
  var a = wy(false, true), b = wy(true, true);
  t('亡语：触发锁链扩散（无光环时各受 3 点）', a.lost2 === 3 && a.lost3 === 3 && a.chainCleared,
    'lost=' + a.lost2 + '/' + a.lost3);
  t('亡语伤害算法术伤害 → 吃 MC-02 的 +1（扩散 3 → 4）', b.lost2 === 4 && b.lost3 === 4,
    'lost=' + b.lost2 + '/' + b.lost3);
})();

/* ---------------- 输出 ---------------- */
console.log(ok.join('\n'));
console.log(bad ? ('\n❌ ' + bad + ' 项未过') : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
