/* 忠实回放用户给的 11 步剧本，逐步打印引擎内部状态，用来 diff「引擎 vs 用户预期」 */
require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
const M = globalThis.MUF;

const g = M.newGame({ seed: 7, human: -1, p0: 'SD', p1: 'GD' });
const P = g.players[0], O = g.players[1];
g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1; g.opening = null; g.pending = null;
[P, O].forEach(p => { p.hand = []; p.bench = []; p.field = []; p.discard = []; p.energy = 99; p.supply = 0; });
// 牌库给几张占位牌 —— 否则「桂冠抽 1 张」会因牌库空而触发判负，污染实验
P.deck = M.CARD['SD-01'] ? [1, 2, 3].map(i => ({ uid: 900 + i, def: M.CARD['SD-01'], cardId: 'SD-01', owner: 0, kind: 'regular' })) : [];
O.deck = M.CARD['GD-01'] ? [1, 2, 3].map(i => ({ uid: 800 + i, def: M.CARD['GD-01'], cardId: 'GD-01', owner: 1, kind: 'regular' })) : [];

let seq = 5000;
function give(p, id) { const c = { uid: seq++, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' }; p.hand.push(c); return c; }
function spawn(p, id) { const c = give(p, id); M.humanPlayAI(g, p, c, []); g.active = p.idx; return p.bench.filter(u => u && u.cardId === id).pop(); }
const nm = u => u ? (u.name + ' ' + u.atk + '/' + u.hp + (u.shield ? ' 盾' + u.shield : '') + ' [' + u.zone + ']' + (u.keywords && u.keywords.has('疾步') ? '【疾步】' : '') + (M.hasKw(u, '法术护盾') ? '【法术护盾】' : '')) : '—';
function dump(tag) {
  console.log('\n===== ' + tag + ' =====');
  console.log(' 我方手牌：' + P.hand.map(c => c.def.name + '(' + c.def.cost + '·' + (c.def.spell_speed || '') + ')').join(' / '));
  console.log(' 我方军营：' + (P.bench.map(nm).join(' / ') || '空'));
  console.log(' 我方战场：' + (P.field.filter(Boolean).map(nm).join(' / ') || '空'));
  console.log(' 法术栈  ：' + (g.stack.map(x => (x.card ? x.card.def.name : '技能·' + x.skillName)).join(' , ') || '空'));
  console.log(' 敌方军营：' + (O.bench.map(nm).join(' / ') || '空'));
  console.log(' 敌方战场：' + (O.field.filter(Boolean).map(nm).join(' / ') || '空'));
  console.log(' 对位    ：' + ((g.combat && g.combat.pairs) || []).map(pr => {
    const a = M.allUnits(P).filter(u => u.uid === pr.attackerUid)[0];
    const b = pr.blockerUid ? M.allUnits(O).filter(u => u.uid === pr.blockerUid)[0] : null;
    return (a ? a.name : '?') + ' ← ' + (b ? b.name : '无人');
  }).join(' ｜ ') || '—');
  console.log(' 城池    ：沙河 ' + P.cityHp + ' / 苍穹 ' + O.cityHp + '　beat=' + (g.combat ? g.combat.beat : '-') + ' active=' + g.active + ' 栈过的牌=' + g.stackPass);
}

// 摆位
const 索贝克 = spawn(P, 'SD-18');   // 6/5 疾步
const 米坦尼 = spawn(P, 'SD-10');   // 2/5
const 持矛者 = spawn(O, 'GD-02');   // 3/2 决斗
const 盾墙 = spawn(O, 'GD-23');     // 3/4 法术护盾×1
const 坎新风 = give(P, 'SD-16');
const 开口仪式 = give(P, 'SD-22');
const 唤名之仪 = give(P, 'SD-17');
const 看不见 = give(O, 'GD-24');
const 桂冠 = give(O, 'GD-06');
g.active = P.idx; g.pending = null;
dump('步骤1 · 起始（宣布进攻前）');

// 步骤1：宣布进攻
M.declareAttack(g, P);
dump('步骤1 · 宣布进攻后');

// 步骤2：防守窗口 —— 敌方打出涅墨亚的桂冠（瞬时）→ 再过牌
M.humanPlayAI(g, O, 桂冠, [盾墙]);
console.log('\n[步骤2] 敌方打出涅墨亚的桂冠 → 盾墙 ' + 盾墙.atk + '/' + 盾墙.hp + '　栈=' + g.stack.length + '　beat=' + g.combat.beat + '　active=' + g.active);
M.pass(g, O);
M.step(g, null);
dump('步骤2 · 敌方过牌后');

// 步骤3：我方摆人确认进攻
g.combat.beat = 3; g.active = P.idx;
M.commitAttack(g, P, [索贝克.uid, 米坦尼.uid], []);
dump('步骤3 · 确认进攻后');

// 步骤4：敌方摆人格挡
M.commitBlock(g, [
  { attackerUid: 索贝克.uid, blockerUid: 持矛者.uid },
  { attackerUid: 米坦尼.uid, blockerUid: 盾墙.uid }
]);
dump('步骤4 · 敌方确认格挡后');

// 步骤5：我方追加法术
console.log('\n[步骤5] 我方打开口仪式（瞬时）→ 目标米坦尼');
M.humanPlayAI(g, P, 开口仪式, [米坦尼]);
console.log('  结果：米坦尼 ' + 米坦尼.atk + '/' + 米坦尼.hp + '　栈=' + g.stack.length + '　beat=' + g.combat.beat + '　active=' + g.active);

// 步骤5→6：我方打完开口仪式 → 「过牌」= 结束我这一段、把机会交给对方（**不结算**）
console.log('\n[步骤5→6] 我方过牌 → 机会交给敌方');
M.pass(g, P); M.step(g, null);
console.log('  combat=' + (g.combat ? '仍在 beat' + g.combat.beat + '（正确：过牌只是交机会，不结算）' : '**已结算 ✗**') + '　active=' + g.active + '（1=敌方）');
if (!g.combat) { console.log('  ✗ 引擎在这里就结算了 —— 与你的剧本不符'); }

// 步骤6：敌方追加碎甲之矛（同步）
if (g.combat) { console.log('\n[步骤6] 敌方追加碎甲之矛（同步）→ 目标米坦尼 2/7'); M.humanPlayAI(g, O, 看不见, [米坦尼]); console.log('  栈=' + g.stack.length + '　active=' + g.active); }
// 步骤7：我方追加坎新风（同步）
if (g.combat) { console.log('[步骤7] 我方追加坎新风（同步）'); M.humanPlayAI(g, P, 坎新风, []); console.log('  栈=' + g.stack.length + ' (' + g.stack.map(x => x.card.def.name).join(',') + ')'); }
// 步骤8：敌方过牌 → 结算
if (g.combat) { console.log('[步骤8] 敌方过牌 → 正式结算'); M.pass(g, O); M.step(g, null); }
dump('步骤9-11 · 结算后');
console.log('  索贝克 ' + 索贝克.atk + '/' + 索贝克.hp + ' zone=' + 索贝克.zone + (索贝克.hp <= 0 ? '（阵亡）' : '（存活）'));
console.log('  米坦尼 ' + 米坦尼.atk + '/' + 米坦尼.hp + (米坦尼.hp <= 0 ? '（阵亡）' : '') + '　盾墙 ' + 盾墙.atk + '/' + 盾墙.hp + ' 护盾=' + (盾墙.shield || 0) + '　持矛者 ' + 持矛者.atk + '/' + 持矛者.hp + (持矛者.hp <= 0 ? '（阵亡）' : ''));
console.log('  城池：沙河 ' + P.cityHp + ' / 苍穹 ' + O.cityHp);
console.log('\n===== 结算日志（尾部 24 行）=====');
g.log.slice(-24).forEach(l => console.log(l));
process.exit(0);

// ── 实验 B：强行按用户剧本的路径驱动（无视 active 限制，直接压栈）
console.log('\n[实验B] 强行按你的步骤6/7/8 驱动（不让我方先过牌）：');
g.combat = null;  // 已被实验A结算，这里重建一个等价的战斗残局来验证「结算结果」是否与你的步骤9-11 一致
// 重建：索贝克(6/5疾步) 被 持矛者(3/2) 格挡；米坦尼(2/7→将被碎甲之矛打到2/5) 被 盾墙(5/4) 格挡
const g2 = M.newGame({ seed: 11, human: -1, p0: 'SD', p1: 'GD' });
const P2 = g2.players[0], O2 = g2.players[1];
g2.phase = 'action'; g2.active = 0; g2.token = 0; g2.attacksLeft = 1; g2.opening = null; g2.pending = null;
[P2, O2].forEach(p => { p.hand = []; p.bench = []; p.field = []; p.discard = []; p.energy = 99; p.supply = 0; });
P2.deck = [{ uid: 901, def: M.CARD['SD-01'], cardId: 'SD-01', owner: 0, kind: 'regular' }, { uid: 902, def: M.CARD['SD-01'], cardId: 'SD-01', owner: 0, kind: 'regular' }];
O2.deck = [{ uid: 801, def: M.CARD['GD-01'], cardId: 'GD-01', owner: 1, kind: 'regular' }, { uid: 802, def: M.CARD['GD-01'], cardId: 'GD-01', owner: 1, kind: 'regular' }];
function sp2(p, id) { const c = { uid: seq++, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' }; p.hand.push(c); M.humanPlayAI(g2, p, c, []); g2.active = p.idx; return p.bench.filter(u => u && u.cardId === id).pop(); }
const A2 = sp2(P2, 'SD-18'), M2 = sp2(P2, 'SD-10'), B2 = sp2(O2, 'GD-02'), S2 = sp2(O2, 'GD-23');
if (M.CARD['GD-06']) { const c = { uid: seq++, def: M.CARD['GD-06'], cardId: 'GD-06', owner: 1, kind: 'regular' }; O2.hand.push(c); M.humanPlayAI(g2, O2, c, [S2]); }
M.declareAttack(g2, P2);
g2.combat.beat = 3; g2.active = P2.idx;
M.commitAttack(g2, P2, [A2.uid, M2.uid], []);
M.commitBlock(g2, [{ attackerUid: A2.uid, blockerUid: B2.uid }, { attackerUid: M2.uid, blockerUid: S2.uid }]);
const cy = (p, id) => { const c = { uid: seq++, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' }; p.hand.push(c); return c; };
const opening2 = cy(P2, 'SD-22'); M.humanPlayAI(g2, P2, opening2, [M2]);                 // 步骤5 我方开口仪式
console.log('  步骤5 后：米坦尼 ' + M2.atk + '/' + M2.hp);
const inv2 = cy(O2, 'GD-24'); M.humanPlayAI(g2, O2, inv2, [M2]);                          // 步骤6 敌方碎甲之矛
const kan2 = cy(P2, 'SD-16'); M.humanPlayAI(g2, P2, kan2, []);                            // 步骤7 我方坎新风
console.log('  步骤6-7 后：栈=' + g2.stack.length + ' (' + g2.stack.map(x => x.card.def.name).join(',') + ')');
M.pass(g2, O2); M.step(g2, null);                                                        // 步骤8 敌方过牌 → 结算
console.log('\n  步骤9-11 结果：');
console.log('   索贝克 ' + A2.atk + '/' + A2.hp + ' zone=' + A2.zone + (A2.hp <= 0 ? '（阵亡）' : '（存活）'));
console.log('   米坦尼 ' + M2.atk + '/' + M2.hp + (M2.hp <= 0 ? '（阵亡）' : '') + '　盾墙 ' + S2.atk + '/' + S2.hp + (S2.hp <= 0 ? '（阵亡）' : '') + ' 护盾=' + (S2.shield || 0) + '　持矛者 ' + B2.atk + '/' + B2.hp + (B2.hp <= 0 ? '（阵亡）' : ''));
console.log('   城池：沙河 ' + P2.cityHp + ' / 苍穹 ' + O2.cityHp + '（苍穹应 −6）');

console.log('\n===== 实验B 结算日志 =====');
g2.log.slice(-18).forEach(l => console.log(l));
