/* 基石闸门 v1（2026-11-19）
 * 用法：node probe_keystone.js
 *
 * 覆盖：关键词「基石」在**两个模式**里的统一实现 ——
 *   ① 军备选项牌（标准模式 · 奠基之石）：合并 / 跨区 / 层数
 *   ② 常规单位牌（注入测试卡）：合并 / 身材相加 / 阵亡时多张牌一起入弃牌堆
 *   ③ 征途 DM-02 镇石：合并 / 层数 = 减攻层数 / **真光环**（后来者吃、阵亡恢复）
 *   ④ 对照组：没有「基石」的单位**不合并**
 *
 * 判据：全绿才算过；任何 ❌ 退出码 1。
 * ⚠️ 反证要求：把 keystoneMerge 的 `hasKw(u,'基石')` 改成 `false`，本闸门必须变红。
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./data/journey_commanders.js');
require('./data/journey_heroes.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY;
var ok = [], bad = 0;
function t(name, cond, extra) {
  if (cond) ok.push(name);
  else { bad++; ok.push('❌ ' + name + (extra ? '  ← ' + extra : '')); }
}

/* ---------- 通用：造一局、还权、买军备 ---------- */
function mk(fac, opp) {
  var g = M.newGame({ seed: 5, human: -1, p0: fac, p1: opp || (fac === 'SD' ? 'GD' : 'SD') });
  var P = g.players[0];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  P.energy = 99; P.supply = 3; P.hand = []; P.bench = [];
  g.opening = null;
  return { g: g, P: P, O: g.players[1] };
}
function grant(x, i) { x.g.active = i; x.g.token = i; x.g.pending = {}; x.g.combat = null; x.g.attacksLeft = 1; x.g.winner = null; }
function arm(x, t2) { grant(x, 0); return M.aiSupply(x.g, x.P, t2); }
function stones(x, id) { return M.allUnits(x.P).filter(function (u) { return u.cardId === (id || 'ARM SD-1'); }); }
function playCard(x, who, id) {
  var p = who === 'O' ? x.O : x.P;
  grant(x, p.idx);
  var c = M.makeCard(id, p.idx, 'regular');
  if (!c) return null;
  p.hand.push(c);
  var e = p.energy; p.energy = 99;
  M.play(x.g, p, c, [], {});
  p.energy = e;
  var arr = M.allUnits(p).filter(function (u) { return u.cardId === id; });
  return arr[arr.length - 1];
}

/* ================= ① 军备 · 奠基之石 ================= */
(function () {
  var a = mk('SD', 'GD');
  arm(a, 1); a.P.armUsedTurn = {};
  var s1 = stones(a)[0];
  t('军备基石：第 1 张落下、层数 1', !!s1 && s1.stoneLayers === 1, s1 && ('layers=' + s1.stoneLayers));

  arm(a, 1);
  var st = stones(a);
  t('军备基石：×2 → 只留 1 个、身材 0/2', st.length === 1 && st[0].atk === 0 && st[0].hp === 2,
    st.length + ' 个 / ' + (st[0] && st[0].atk + '/' + st[0].hp));
  t('军备基石：层数累加为 2', st[0] && st[0].stoneLayers === 2, st[0] && ('layers=' + st[0].stoneLayers));
})();

/* 跨区：已有基石在战场时，新买的合并到战场那一个 */
(function () {
  var a = mk('SD', 'GD');
  arm(a, 1); a.P.armUsedTurn = {};
  var s1 = stones(a)[0];
  var bi = a.P.bench.indexOf(s1); a.P.bench[bi] = null; a.P.field[0] = s1;
  arm(a, 1);
  var st = stones(a);
  t('军备基石：跨区合并（战场 0/1 + 军营新买）', st.length === 1 && st[0].atk === 0 && st[0].hp === 2 &&
    a.P.field.indexOf(st[0]) >= 0, st.length + ' 个 / ' + (st[0] && st[0].atk + '/' + st[0].hp));
})();

/* 增益保留 */
(function () {
  var a = mk('SD', 'GD');
  arm(a, 1); a.P.armUsedTurn = {};
  var s1 = stones(a)[0];
  M.fx.buff(a.g, s1, 0, 2, 'perm');
  arm(a, 1);
  var st = stones(a)[0];
  t('军备基石：目标身上的永久增益保留（0/3 + 0/1 → 0/4）', st && st.atk === 0 && st.hp === 4,
    st && (st.atk + '/' + st.hp));
})();

/* ================= ② 常规牌（注入测试卡） ================= */
(function () {
  // 注入一张带「基石」的常规单位牌：1 费 1/3（只在本闸门里用）
  M.CARD['KS-T1'] = { id: 'KS-T1', name: '测试基石', faction: '沙河王座', faction_code: 'SD', cost: 1, type: '单位', atk: 1, hp: 3, keywords: '基石', effect: '1/3 基石', flavor: '', status: '测试' };
  M.CARD['KS-T2'] = { id: 'KS-T2', name: '普通单位', faction: '沙河王座', faction_code: 'SD', cost: 1, type: '单位', atk: 1, hp: 3, keywords: '', effect: '', flavor: '', status: '测试' };

  var a = mk('SD', 'GD');
  var u1 = playCard(a, 'P', 'KS-T1');
  t('常规基石：第 1 张在场、层数 1', !!u1 && u1.stoneLayers === 1);
  var u2 = playCard(a, 'P', 'KS-T1');
  var ks = M.allUnits(a.P).filter(function (u) { return u.cardId === 'KS-T1'; });
  t('常规基石：×2 → 合并为 1 个、身材 2/6', ks.length === 1 && ks[0].atk === 2 && ks[0].hp === 6,
    ks.length + ' 个 / ' + (ks[0] && ks[0].atk + '/' + ks[0].hp));
  t('常规基石：层数 2', ks[0] && ks[0].stoneLayers === 2);

  // 阵亡时两张牌都要进弃牌堆
  var before = a.P.discard.length;
  M.fx.damage(a.g, ks[0], 99, 'spell');
  t('常规基石：合并体阵亡 → 弃牌堆 +2（两张牌都入堆）', a.P.discard.length === before + 2,
    'before=' + before + ' after=' + a.P.discard.length);

  // 对照组
  var b = mk('SD', 'GD');
  playCard(b, 'P', 'KS-T2'); playCard(b, 'P', 'KS-T2');
  var plain = M.allUnits(b.P).filter(function (u) { return u.cardId === 'KS-T2'; });
  t('对照组：无「基石」的单位不合并（2 个）', plain.length === 2, plain.length + ' 个');
})();

/* ================= ③ 征途 · DM-02 镇石 ================= */
(function () {
  var g = J.newGame({
    seed: 11, human: -1, city: 30, foeCity: 20, p0: 'SD', p1: 'CB',
    p0deck: ['SD-X01', 'SD-X02', 'SD-X03', 'SD-X04', 'SD-07', 'SD-16', 'SD-09'],
    p1deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02']
  });
  var p = g.players[0], foe = g.players[1];
  function enemyAtk(id) { var u = M.aliveUnits(foe).filter(function (x) { return x.cardId === id; })[0]; return u ? u.atk : null; }
  function play(id) {
    g.active = p.idx; g.token = p.idx; g.combat = null; g.pending = {};   // 还权（不然 canPlay='turn'）
    var c = M.makeCard(id, p.idx, 'regular'); p.hand.push(c);
    var e = p.energy; p.energy = 99; M.play(g, p, c, [], {}); p.energy = e;
  }
  var baseline = enemyAtk('CC-01');
  play('DM-02');
  var s1 = M.aliveUnits(p).filter(function (u) { return u.cardId === 'DM-02'; })[0];
  t('镇石：第 1 张落地、层数 1', !!s1 && s1.stoneLayers === 1);
  t('镇石：敌方统帅 −1（光环）', enemyAtk('CC-01') === baseline - 1, 'atk=' + enemyAtk('CC-01'));

  play('DM-02');
  var ss = M.aliveUnits(p).filter(function (u) { return u.cardId === 'DM-02'; });
  t('镇石：×2 → 合并为 1 个 4/4', ss.length === 1 && ss[0].atk === 4 && ss[0].hp === 4,
    ss.length + ' 个 / ' + (ss[0] && ss[0].atk + '/' + ss[0].hp));
  t('镇石：层数 2', ss[0] && ss[0].stoneLayers === 2);
  t('镇石：敌方统帅 −2（两层叠加）', enemyAtk('CC-01') === baseline - 2, 'atk=' + enemyAtk('CC-01'));

  // 后进场的敌方单位也要吃
  g.active = foe.idx;
  var late = M.makeCard('CB-04', foe.idx); foe.hand.push(late);
  var e2 = foe.energy; foe.energy = 99; M.play(g, foe, late, [], {}); foe.energy = e2;
  var lateU = M.aliveUnits(foe).filter(function (u) { return u.cardId === 'CB-04'; })[0];
  t('镇石：后进场的敌方单位也吃 −2（真光环，非快照）', lateU && lateU.atk === 0,
    lateU && ('atk=' + lateU.atk + '（原 2）'));

  // 阵亡恢复
  M.fx.damage(g, ss[0], 99, 'spell');
  t('镇石：阵亡后敌方攻击力恢复', enemyAtk('CC-01') === baseline &&
    M.aliveUnits(foe).filter(function (u) { return u.cardId === 'CB-04'; })[0].atk === 2,
    '周瑜=' + enemyAtk('CC-01') + ' / 江陵=' + (M.aliveUnits(foe).filter(function (u) { return u.cardId === 'CB-04'; })[0] || {}).atk);
})();

/* ================= 输出 ================= */
console.log(ok.join('\n'));
console.log(bad ? ('\n❌ ' + bad + ' 项未过') : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
