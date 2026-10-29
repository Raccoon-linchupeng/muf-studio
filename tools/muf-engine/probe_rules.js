/* 2026-10-28/29 规则改版验收 · probe_rules.js
 * 判据：军备限次 / 拍2完整行动 / 法术不交权 / 两次过牌结算 / 反应链 /
 *       strongest 五级排序 / 单位技能阵亡失效
 */
const R = 'E:/Desktop/M-UNIVERSE\'S FIGHT/tools/muf-engine/';
require(R + 'data/slice_v1.js'); require(R + 'core/engine.js'); require(R + 'core/ai.js');
const M = globalThis.MUF, AI = globalThis.MUF_AI;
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
  const ok1 = M.humanSupply(g, 1, []);
  g.active = 0;                          // 军备单位打出会交权 → 测试切回（模拟同回合继续）
  const wn2 = M.whyNot(g, P, M.armInst(P, 1));
  const wnT2 = M.whyNot(g, P, M.armInst(P, 2));
  chk(ok1 === true && wn2 === 'armused', '同档第二次被拒（' + wn2 + '，首用成功）');
  chk(wnT2 === null, '换档仍可用（' + wnT2 + '）');
  P.armUsedTurn = {};                                    // 模拟 doTurnStart 清零
  chk(M.whyNot(g, P, M.armInst(P, 1)) === null, '下一回合恢复可用');
}

/* ② 第 2 拍 = 完整行动段（防守方） */
{
  const g = scene(), P = g.players[0], O = g.players[1];
  P.bench[0] = unit({ uid: 601, owner: 0, cardId: 'SD-01', name: '负石者', atk: 1, hp: 2, baseAtk: 1, baseMaxHp: 2 });
  M.humanDeclare(g);
  g.active = 1;
  const sp1 = mk('SD-16', O); O.hand.push(sp1);
  const sp2 = mk('SD-16', O); O.hand.push(sp2);
  const slow = mk('CB-02', O); O.hand.push(slow);
  chk(M.whyNot(g, O, slow) === null, '拍 2 允许慢速法术');
  M.humanPlayAI(g, O, sp1, []);
  const keep = g.active === 1 && g.stack.length === 1;
  M.humanPlayAI(g, O, sp2, []);
  const keep2 = g.active === 1 && g.stack.length === 2;
  chk(keep && keep2, '拍 2 快速法术连打不交权（active 仍 1、栈叠到 ' + g.stack.length + '）');
  // 单位要求栈空：先结算再打单位 → 交权进拍 3
  for (let i = 0; i < 4 && M.liveStack(g); i++) { M.pass(g, g.players[g.active]); M.step(g, null); }
  const u = mk('SD-02', O); O.hand.push(u);
  M.humanPlayAI(g, O, u, []);
  M.step(g, null);
  chk(!!g.combat && g.combat.beat === 3, '拍 2 打单位 → 立刻进拍 3（beat=' + (g.combat ? g.combat.beat : '无') + '）');
}

/* ③ 行动环节：快速不交权 + 可连打 + 两次过牌结算 */
{
  const g = scene(), P = g.players[0];
  const s1 = mk('SD-16', P); P.hand.push(s1);
  const s2 = mk('SD-16', P); P.hand.push(s2);
  M.humanPlayAI(g, P, s1, []);
  const a0 = g.active, n1 = g.stack.length;
  M.humanPlayAI(g, P, s2, []);
  chk(a0 === 0 && g.active === 0 && n1 === 1 && g.stack.length === 2, '连打两张快速：active 不变、栈 1→2');
  const O = g.players[1];
  M.pass(g, P); M.step(g, null);
  const mid = g.stack.length;
  M.pass(g, O); M.step(g, null);
  chk(mid === 2 && g.stack.length === 0, '一次过牌不结算（栈 ' + mid + '）→ 双方各一次 → 结算');
}

/* ④ 反应链 */
{
  const g = scene(), P = g.players[0], O = g.players[1];
  const a = mk('SD-16', P); P.hand.push(a);
  const b = mk('SD-16', O); O.hand.push(b);
  M.humanPlayAI(g, P, a, []);
  M.pass(g, P); M.step(g, null);                        // A 过牌 → B 窗口
  const canB = M.whyNot(g, O, b) === null;
  M.humanPlayAI(g, O, b, []);                           // B 追加（栈 2）
  M.pass(g, O); M.step(g, null);                        // B 过牌 → 回到 A
  M.pass(g, P); M.step(g, null);                        // A 过牌 → 结算
  chk(canB && g.stack.length === 0, '反应链：B 可追加 → 双方过牌 → 结算');
}

/* ⑤ strongest 五级排序：攻 → 血 → 费高 → 统帅 → 位置 */
{
  const g = scene('SD'), P = g.players[0];
  const uA = unit({ uid: 301, owner: 0, cardId: 'SD-24', name: '麦斯凯泰特 8费4/4', atk: 4, hp: 4, baseAtk: 4, baseMaxHp: 4, slot: 0 });
  const uB = unit({ uid: 302, owner: 0, cardId: 'SD-25', name: '神礼士兵 8费4/4', atk: 4, hp: 4, baseAtk: 4, baseMaxHp: 4, slot: 1 });
  const uC = unit({ uid: 303, owner: 0, cardId: 'SD-26', name: '法老战车 4费4/4', atk: 4, hp: 4, baseAtk: 4, baseMaxHp: 4, slot: 2 });
  P.bench[0] = uA; P.bench[1] = uB; P.bench[2] = uC;
  chk(M.strongest(P).uid === uA.uid, '并列 4/4 → 费用高的胜出（8费 > 4费）');
  uB.isCommander = true;
  chk(M.strongest(P).uid === uB.uid, '费用并列（8/8）→ 统帅优先');
  uB.isCommander = false;
  chk(M.strongest(P).uid === uA.uid, '再并列 → 位置从左到右（slot 0）');
}

/* ⑥ 单位来源技能：结算前原单位阵亡 → 失效（火攻实例） */
{
  const g = scene('CB'), P = g.players[0], O = g.players[1];
  const c23 = mk('CB-23', P); P.hand.push(c23);
  M.humanPlayAI(g, P, c23, []);                          // 蒙冲斗舰：打出召唤 2 个火计船（CB-24）
  const ship = M.benchUnits(P).find(u => u.cardId === 'CB-24');
  const blk = unit({ uid: 401, owner: 1, cardId: 'SD-23', name: '格挡者', atk: 1, hp: 4, baseAtk: 1, baseMaxHp: 4 });
  O.bench[0] = blk;
  M.humanDeclare(g);
  M.pass(g, O); M.step(g, null); M.step(g, null);        // 拍 2 过 → 拍 3
  g.pending = { type: 'attack' }; g.active = 0;
  M.humanCommitAttack(g, [ship.uid], [], {});            // 拍 4：火攻 defer 入栈
  const atkList = g.combat.attackers.map(a => ({ attackerUid: a.uid, blockerUid: a.uid === ship.uid ? blk.uid : null }));
  M.humanCommitBlock(g, atkList);                        // 拍 6：格挡 → 拍 7
  M.damage(g, ship, 99, 'combat');                       // 结算前把船打死
  const city0 = O.cityHp, blkHp = blk.hp;
  M.pass(g, P); M.step(g, null);
  M.pass(g, O); M.step(g, null);                         // 双方过牌 → 结算
  chk(g.stack.length === 0 && O.cityHp === city0 && blk.hp === blkHp,
      '船阵亡 → 火攻失效（城池 ' + city0 + '→' + O.cityHp + '、格挡者 ' + blkHp + '→' + blk.hp + '）');
}

console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
process.exit(fails.length ? 1 : 0);
