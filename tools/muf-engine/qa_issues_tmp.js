/* 三问题排查 · qa_issues_tmp.js（只查不修） */
const R = 'E:/Desktop/M-UNIVERSE\'S FIGHT/tools/muf-engine/';
require(R + 'data/slice_v1.js'); require(R + 'core/engine.js'); require(R + 'core/ai.js');
const M = globalThis.MUF, AI = globalThis.MUF_AI;
const mk = (id, p) => ({ uid: Math.floor(Math.random() * 1e9), cardId: id, def: M.CARD[id], owner: p.idx, kind: 'regular' });
const unit = (o) => Object.assign({ hpCur: null, zone: 'bench', slot: 0, level: 1, perm: [], temp: [], aura: [], keywords: new Set() }, o, { hpCur: o.hp });
function scene(p0, p1) {
  const g = M.newGame({ p0: p0 || 'CB', p1: p1 || 'SD', human: 0, ai1: 'random', build: 'precon', seed: 5 });
  g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action'; g.attacksLeft = 1;
  g.players.forEach(p => { p.energy = 99; p.supply = 3; p.hand = []; p.deck = []; p.discard = []; p.bench = [null, null, null, null, null, null, null]; p.field = []; });
  return g;
}
const W = (s) => { let r = s.whyNot ? null : null; return r; };

console.log('═══ A · 军备打出时机矩阵（CB 视角：T1 巡哨舟=单位 / T2 流矢=同步 / T3 连环计=瞬发）═══');
function armWn(g, p, tier, tgt) {
  const a = M.armInst(p, tier);
  return M.whyNot(g, p, a, tgt) === null ? '可打' : M.whyNot(g, p, a);
}
{
  const g = scene(), P = g.players[0], O = g.players[1];
  O.bench[0] = unit({ uid: 901, owner: 1, cardId: 'SD-05', name: '靶子', atk: 1, hp: 9, baseAtk: 1, baseMaxHp: 9 });
  P.bench[0] = unit({ uid: 902, owner: 0, cardId: 'SD-05', name: '自单位', atk: 1, hp: 9, baseAtk: 1, baseMaxHp: 9 });
  function row(tag, armTier) {
    const a = M.armInst(P, armTier);
    const w1 = M.whyNot(g, P, a) === null ? '✅' : M.whyNot(g, P, a);
    console.log('  ' + tag + ' → ' + w1);
  }
  console.log('— 行动环节·栈空 —');
  row('军备单位 T1', 1); row('军备同步 T2(需目标)', 2); row('军备瞬发 T3(需目标)', 3);
  // 栈非空
  const s1 = mk('SD-16', P); P.hand.push(s1); M.humanPlayAI(g, P, s1, []);
  console.log('— 行动环节·栈非空（我已打 1 张同步，stack=' + g.stack.length + '）—');
  row('军备单位 T1', 1); row('军备同步 T2', 2); row('军备瞬发 T3', 3);
  // 对手反应窗口（我过牌 → active=O，栈非空，轮到 O 反应）
  M.pass(g, P); M.step(g, null);
  console.log('— 对手反应窗口（active=' + g.active + '，栈=' + g.stack.length + '）—');
  row('军备单位 T1', 1); row('军备同步 T2', 2); row('军备瞬发 T3', 3);
  // 结算清栈 → 对手行动段（栈空、active=O）
  let n = 0; while (M.liveStack(g) && n++ < 6) { M.pass(g, g.players[g.active]); M.step(g, null); }
  console.log('— 对手行动段·栈空（active=' + g.active + '）—— 我（非行动方）能打吗 —');
  row('军备单位 T1', 1); row('军备同步 T2', 2);
  // 拍 2：对手(O=SD?) 不对——这里 P 是攻方视角需要重来；单独构造拍2
  const g2 = scene(), P2 = g2.players[0], O2 = g2.players[1];
  O2.bench[0] = unit({ uid: 911, owner: 1, cardId: 'SD-05', name: '靶子', atk: 1, hp: 9, baseAtk: 1, baseMaxHp: 9 });
  P2.bench[0] = unit({ uid: 912, owner: 0, cardId: 'SD-05', name: '自单位', atk: 1, hp: 9, baseAtk: 1, baseMaxHp: 9 });
  M.humanDeclare(g2);
  g2.active = 1;                                       // 防守方（SD）窗口
  const D = g2.players[1];
  console.log('— 拍 2（防守方）—');
  console.log('  军备单位 T1 → ' + armWn(g2, D, 1));
  console.log('  军备同步 T2 → ' + armWn(g2, D, 2));
  // 拍 3 进攻方
  M.pass(g2, D); M.step(g2, null); g2.pending = { type: 'attack' }; g2.active = 0;
  console.log('— 拍 3（进攻方）—');
  console.log('  军备单位 T1 → ' + armWn(g2, P2, 1));
  console.log('  军备同步 T2 → ' + armWn(g2, P2, 2));
}

console.log('\n═══ B · 七拍法术栈结算走查（拍2/3/5/7 都有法术 + 火攻 defer）═══');
{
  const g = scene(), P = g.players[0], O = g.players[1];
  const sp = (id, p) => { const c = mk(id, p); p.hand.push(c); return c; };
  O.bench[0] = unit({ uid: 921, owner: 1, cardId: 'SD-05', name: '靶A', atk: 1, hp: 9, baseAtk: 1, baseMaxHp: 9 });
  // 拍 2：防守方打一张同步（不交权）→ 过牌（交权进拍3）
  M.humanDeclare(g);
  g.active = 1;
  const d1 = sp('SD-16', O);
  M.humanPlayAI(g, O, d1, []);
  console.log('拍2 防守方打同步后：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length + ' stackPass=' + g.stackPass);
  M.pass(g, O); M.step(g, null);
  console.log('拍2 防守方过牌后：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length + ' stackPass=' + g.stackPass);
  // 拍 3：进攻方打两张同步 + 摆人 + 确认出击（带栈）
  g.pending = { type: 'attack' }; g.active = 0;
  const a1 = sp('SD-16', P), a2 = sp('SD-16', P);
  M.humanPlayAI(g, P, a1, []);
  const shipReady = false;
  M.humanPlayAI(g, P, a2, []);
  console.log('拍3 进攻方连打两张同步：stack=' + g.stack.length + '（应为 3）active=' + g.active);
  const ship = unit({ uid: 930, owner: 0, cardId: 'CB-24', name: '火计船', atk: 0, hp: 2, baseAtk: 0, baseMaxHp: 2, zone: 'bench' });
  P.bench[2] = ship;
  M.humanCommitAttack(g, [ship.uid], [], {});
  console.log('确认出击（带栈）后：beat=' + g.combat.beat + ' stack=' + g.stack.length + '（火攻 defer 已入栈? ' + g.stack.filter(x => x.defer).length + ' 条 defer）');
  // 拍 5：防守方摆格挡 + 打一张同步
  const b1 = sp('SD-16', O);
  M.humanPlayAI(g, O, b1, []);
  console.log('拍5 防守方打同步：stack=' + g.stack.length);
  const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: a.uid === ship.uid ? 921 : null }));
  M.humanCommitBlock(g, atkList);
  console.log('确认防守后：beat=' + g.combat.beat + ' active=' + g.active + ' stack=' + g.stack.length + ' pass7=' + g.combat.pass7);
  // 拍 7：进攻方过牌 → 防守方过牌 → 结算
  M.pass(g, P); M.step(g, null);
  console.log('拍7 进攻方过牌：stack=' + g.stack.length + ' pass7=' + (g.combat ? g.combat.pass7 : '-') + ' combat=' + !!g.combat);
  M.pass(g, O); M.step(g, null);
  console.log('拍7 防守方过牌：combat=' + !!g.combat + ' stack=' + g.stack.length + ' active=' + g.active + ' phase=' + g.phase);
  console.log('  城池：P=' + P.cityHp + ' O=' + O.cityHp + '｜靶A hp=' + O.bench[0].hp);
  console.log('  战报尾段：' + (g.log || []).slice(-10).map(x => String(x).trim()).join(' / ').slice(0, 320));
}

console.log('\n═══ C · 决斗逐场景 ═══');
{
  // 场景1：决斗单位攻击 + 指定军营里的敌方单位 + 防守方无视 → 应强制配对并结算
  const g = scene('GD', 'SD'), P = g.players[0], O = g.players[1];
  const du = unit({ uid: 940, owner: 0, cardId: 'GD-02', name: '持矛者 3/3 决斗', atk: 3, hp: 3, baseAtk: 3, baseMaxHp: 3, zone: 'bench' });
  P.bench[0] = du;
  const target = unit({ uid: 941, owner: 1, cardId: 'SD-01', name: '被决斗者(军营) 1/2', atk: 1, hp: 2, baseAtk: 1, baseMaxHp: 2 });
  O.bench[0] = target;
  M.humanDeclare(g);
  M.pass(g, O); M.step(g, null); M.step(g, null);
  g.pending = { type: 'attack' }; g.active = 0;
  M.humanCommitAttack(g, [du.uid], [{ attackerUid: du.uid, blockerUid: target.uid }], {});
  console.log('场景1 指定后 pairs=' + JSON.stringify(g.combat.pairs) + ' challenges=' + JSON.stringify(g.combat.challenges));
  // 防守方：完全不摆这个被决斗者（拍5 放弃格挡）
  const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
  M.humanCommitBlock(g, atkList);
  console.log('  拍6 后 pairs=' + JSON.stringify(g.combat.pairs));
  const city0 = O.cityHp, tHp = target.hp;
  M.humanPass(g, P); M.step(g, null);
  console.log('  结算后：被决斗者 hp=' + target.hp + '（原 ' + tHp + '）城池 ' + city0 + '→' + O.cityHp + ' combat=' + !!g.combat);
}
{
  // 场景2：防守方把被决斗者挡去别的攻击者 → 应被拆散
  const g = scene('GD', 'SD'), P = g.players[0], O = g.players[1];
  const du = unit({ uid: 950, owner: 0, cardId: 'GD-02', name: '决斗者', atk: 3, hp: 3, baseAtk: 3, baseMaxHp: 3 });
  const other = unit({ uid: 951, owner: 0, cardId: 'SD-05', name: '普通攻方 2/9', atk: 2, hp: 9, baseAtk: 2, baseMaxHp: 9 });
  P.bench[0] = du; P.bench[1] = other;
  const target = unit({ uid: 952, owner: 1, cardId: 'SD-01', name: '被决斗者 1/2', atk: 1, hp: 2, baseAtk: 1, baseMaxHp: 2 });
  O.bench[0] = target;
  M.humanDeclare(g);
  M.pass(g, O); M.step(g, null); M.step(g, null);
  g.pending = { type: 'attack' }; g.active = 0;
  M.humanCommitAttack(g, [du.uid, other.uid], [{ attackerUid: du.uid, blockerUid: target.uid }], {});
  const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: a.uid === other.uid ? target.uid : null }));
  M.humanCommitBlock(g, atkList);   // 防守方让被决斗者去挡"普通攻方"
  console.log('场景2 防守方乱挡后 pairs=' + JSON.stringify(g.combat.pairs));
  M.humanPass(g, P); M.step(g, null);
  M.pass(g, O); M.step(g, null);
  console.log('  结算后：被决斗者 hp=' + target.hp + ' 决斗者 hp=' + du.hp + ' 普通攻方 hp=' + other.hp + ' 城池 ' + O.cityHp);
}
{
  // 场景3：防守方直接过牌（拍5 无动作）→ 挑战是否仍生效
  const g = scene('GD', 'SD'), P = g.players[0], O = g.players[1];
  const du = unit({ uid: 960, owner: 0, cardId: 'GD-02', name: '决斗者', atk: 3, hp: 3, baseAtk: 3, baseMaxHp: 3 });
  P.bench[0] = du;
  const target = unit({ uid: 961, owner: 1, cardId: 'SD-01', name: '被决斗者 1/2', atk: 1, hp: 2, baseAtk: 1, baseMaxHp: 2 });
  O.bench[0] = target;
  M.humanDeclare(g);
  M.pass(g, O); M.step(g, null); M.step(g, null);
  g.pending = { type: 'attack' }; g.active = 0;
  M.humanCommitAttack(g, [du.uid], [{ attackerUid: du.uid, blockerUid: target.uid }], {});
  console.log('场景3 拍6 前是否需要防守方动作：combat.beat=' + g.combat.beat);
  const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: null }));
  M.humanCommitBlock(g, atkList);
  console.log('  拍6 后 combat=' + !!g.combat + '（防守方无动作 → 应直接结算跳过拍7）');
  M.humanPass(g, P); M.step(g, null);
  console.log('  结算后：被决斗者 hp=' + target.hp + '（若挑战生效应被打 3 → 阵亡）城池 ' + O.cityHp);
}
