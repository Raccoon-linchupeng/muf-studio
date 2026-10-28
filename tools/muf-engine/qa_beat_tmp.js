const R = 'E:/Desktop/M-UNIVERSE\'S FIGHT/tools/muf-engine/';
require(R + 'data/slice_v1.js'); require(R + 'core/engine.js');
const M = globalThis.MUF;
const g = M.newGame({ p0: 'CB', p1: 'SD', human: 0, ai1: 'random', build: 'precon', seed: 9 });
g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action'; g.attacksLeft = 1;
g.players.forEach(p => { p.energy = 99; p.hand = []; p.deck = []; p.discard = []; p.bench = [null, null, null, null, null, null, null]; p.field = []; });
const P = g.players[0], O = g.players[1];
const mk = (id, p) => { const c = { uid: Math.floor(Math.random() * 1e9), cardId: id, def: M.CARD[id], owner: p.idx, kind: 'regular' }; p.hand.push(c); return c; };
const unit = (o) => Object.assign({ hpCur: null, zone: 'bench', slot: 0, level: 1, perm: [], temp: [], aura: [], keywords: new Set() }, o, { hpCur: o.hp });

// 进攻方军营预置一个可出击单位
P.bench[0] = unit({ uid: 500, owner: 0, cardId: 'SD-05', name: '攻方 2/5', atk: 2, hp: 5, baseAtk: 2, baseMaxHp: 5 });

// 拍 1
const okD = M.humanDeclare(g);
console.log('拍 1 宣布：' + okD + ' beat=' + g.combat.beat);
// 拍 2：防守方打一张同步（不交权）→ 再过牌（交权，栈留着）
const d1 = mk('SD-16', O);
M.humanPlayAI(g, O, d1, []);
console.log('拍 2 防守方打同步：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length);
M.pass(g, O); M.step(g, null);
console.log('拍 2 防守方过牌：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length + '（active 回进攻方 = 拍 2 反应窗口）');
// 拍 2 进攻方不追加 → 过牌（栈非空 → 走 liveStack 分支：stackPass=2 → 结算 → beat 回 afterStack=2 → 防守方窗口重开）
M.pass(g, P); M.step(g, null);
console.log('拍 2 进攻方过牌（栈结算后）：beat=' + g.combat.beat + ' stack=' + g.stack.length + ' active=' + g.active + ' defPassed=' + g.combat.defPassed);
// 防守方栈空过牌 → 拍 3
M.pass(g, O); M.step(g, null);
console.log('拍 2 防守方再过牌：beat=' + g.combat.beat + '（应 3）');
// 拍 3：进攻方打一张同步（不交权）→ 摆人 + 确认出击（带栈）
g.pending = { type: 'attack' }; g.active = 0;
const a1 = mk('SD-16', P);
M.humanPlayAI(g, P, a1, []);
console.log('拍 3 打同步：stack=' + g.stack.length + ' active=' + g.active);
M.humanCommitAttack(g, [500], [], {});
console.log('确认出击后：beat=' + g.combat.beat + ' stack=' + g.stack.length + ' afterStack=' + g.combat.afterStack);
// 拍 5：防守方打一张同步 + 无格挡确认
const d2 = mk('SD-16', O);
M.humanPlayAI(g, O, d2, []);
const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
M.humanCommitBlock(g, atkList);
console.log('确认防守后：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length);
// 拍 7：进攻方过牌① → 防守方过牌② → 栈结算 → **看 beat 回到哪**
const city0 = O.cityHp;
M.pass(g, P); M.step(g, null);
console.log('拍 7 过牌①：beat=' + g.combat.beat + ' stack=' + g.stack.length + ' combat=' + !!g.combat);
M.pass(g, O); M.step(g, null);
console.log('拍 7 过牌②：beat=' + g.combat.beat + ' combat=' + !!g.combat + ' active=' + g.active + ' phase=' + g.phase + ' pending=' + (g.pending && g.pending.type) + ' 城池 ' + city0 + '→' + O.cityHp);
console.log('—— 若 beat=3 且重新出现摆人/确认出击窗口 = 拍 3 回跳 bug 实锤');
