/* 2026-10-28 规则改版验收 · probe_rules.js
 * 判据：
 *  ① 军备每档每回合 1 次：同档第二次 → whyNot='armused'；换档可用；下回合恢复
 *  ② 第 2 拍 = 防守方完整行动：法术可连打（active 不变、栈可叠）；打单位 → 立刻进拍 3；行动法术可打
 *  ③ 法术打出不交权：打同步后 active 不变、栈 +1；可再打第二张
 *  ④ 栈要双方各过一次牌才结算：一次过牌不结算，第二次才结算
 */
const R = 'E:/Desktop/M-UNIVERSE\'S FIGHT/tools/muf-engine/';
require(R + 'data/slice_v1.js'); require(R + 'core/engine.js'); require(R + 'core/ai.js');
const M = globalThis.MUF, AI = globalThis.MUF_AI, D = globalThis.MUF_DATA;
const fails = []; const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };

function scene(p0, p1) {
  const g = M.newGame({ p0: p0 || 'SD', p1: p1 || 'CB', human: 0, ai1: 'random', build: 'precon', seed: 11 });
  g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action'; g.attacksLeft = 1;
  g.players.forEach(p => { p.energy = 99; p.supply = 3; p.hand = []; p.deck = []; p.discard = []; p.bench = [null, null, null, null, null, null, null]; p.field = []; });
  return g;
}
const mk = (id, p) => ({ uid: Math.floor(Math.random() * 1e9), cardId: id, def: M.CARD[id], owner: p.idx, kind: 'regular' });
const unit = (o) => Object.assign({ hpCur: null, zone: 'bench', slot: 0, level: 1, perm: [], temp: [], aura: [], keywords: new Set() }, o, { hpCur: o.hp });

/* ① 军备每档每回合 1 次 */
{
  const g = scene(), P = g.players[0];
  P.supply = 3;
  const a1 = M.armInst(P, 1);
  const before = M.whyNot(g, P, a1);
  const ok1 = M.aiSupply(g, P, 1, []);
  const again = M.armInst(P, 1);
  const wn2 = M.whyNot(g, P, again);
  const t2 = M.armInst(P, 2), wnT2 = M.whyNot(g, P, t2);
  chk(before === null && ok1 === true && wn2 === 'armused', '同档第二次被拒 = ' + wn2 + '（首用=' + (ok1 ? '成功' : '失败') + '）');
  chk(wnT2 === null || wnT2 === 'supply', '换档仍可用（whyNot=' + wnT2 + '）');
  // 下回合恢复：直接清标记模拟 doTurnStart
  P.armUsedTurn = {};
  chk(M.whyNot(g, P, M.armInst(P, 1)) === null, '下一回合恢复可用');
}

/* ② 第 2 拍 = 完整行动 */
{
  const g = scene(), P = g.players[0], O = g.players[1];
  P.bench[0] = unit({ uid: 601, owner: 0, cardId: 'SD-01', name: '负石者', atk: 1, hp: 2, baseAtk: 1, baseMaxHp: 2 });
  M.humanDeclare(g);
  g.active = 1;                                     // 防守方（CB）
  const sp1 = mk('SD-16', O), sp2 = mk('SD-16', O);
  O.hand.push(sp1, sp2);
  const slow = mk('CB-02', O); O.hand.push(slow);
  chk(M.whyNot(g, O, slow) === null, '拍 2 允许行动法术（whyNot=' + M.whyNot(g, O, slow) + '）');
  chk(M.whyNot(g, O, sp1) === null, '拍 2 允许同步法术');
  const a0 = g.active;
  M.humanPlayAI(g, O, sp1, []);
  const keep1 = (g.active === a0) && g.stack.length === 1;
  M.humanPlayAI(g, O, sp2, []);
  const keep2 = (g.active === a0) && g.stack.length === 2;
  chk(keep1 && keep2, '拍 2 法术连打不交权（栈 ' + g.stack.length + '、active 仍 ' + g.active + '）');
  // 打单位 → 交权并进拍 3
  // 单位要求栈空：先把两张同步结算掉
  for (let i = 0; i < 4 && M.liveStack(g); i++) { M.pass(g, g.players[g.active]); M.step(g, null); }
  const u = mk('SD-02', O); O.hand.push(u);
  M.humanPlayAI(g, O, u, []);
  M.step(g, null);
  chk(!!g.combat && g.combat.beat === 3, '拍 2 打单位 → 立刻进拍 3（实际 beat=' + (g.combat ? g.combat.beat : '无战斗') + '）');
}

/* ③ 行动环节：同步不交权 + 可连打 */
{
  const g = scene(), P = g.players[0];
  const s1 = mk('SD-16', P), s2 = mk('SD-16', P); P.hand.push(s1, s2);
  M.humanPlayAI(g, P, s1, []);
  const a0 = g.active, n1 = g.stack.length;
  M.humanPlayAI(g, P, s2, []);
  chk(a0 === 0 && g.active === 0 && n1 === 1 && g.stack.length === 2,
      '连打两张同步：active 仍 0、栈 1→' + g.stack.length);
  // ④ 两次过牌才结算
  const O = g.players[1];
  M.pass(g, P); M.step(g, null);
  const mid = g.stack.length;
  M.pass(g, O); M.step(g, null);
  chk(mid === 2 && g.stack.length === 0, '一次过牌不结算（栈 ' + mid + '）→ 双方各一次 → 结算（栈 ' + g.stack.length + '）');
}

/* ⑤ 反应链：A 打同步 → A 过牌 → B 可打同步 → B 过牌 → 结算 */
{
  const g = scene(), P = g.players[0], O = g.players[1];
  const a = mk('SD-16', P), b = mk('SD-16', O); P.hand.push(a); O.hand.push(b);
  M.humanPlayAI(g, P, a, []);
  M.pass(g, P); M.step(g, null);                    // A 过牌 → 交窗口
  const canB = M.whyNot(g, O, b) === null;
  M.humanPlayAI(g, O, b, []);                       // B 追加
  const stacked = g.stack.length === 2;
  M.pass(g, O); M.step(g, null);                    // B 过牌（栈仍 2）
  M.pass(g, P); M.step(g, null);                    // A 再过牌 → 结算
  chk(canB && stacked && g.stack.length === 0, '反应链：B 可追加（栈 2）→ 双方过牌 → 结算（栈 ' + g.stack.length + '）');
}

console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
process.exit(fails.length ? 1 : 0);
