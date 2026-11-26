/* CB-17 江夏守军 · 效果自查探针
 * 判据：
 *   ① 我方另一赤壁单位阵亡 → CB-17 应 +1/+1
 *   ② 非赤壁单位阵亡 → 不应加
 *   ③ 敌方赤壁单位阵亡 → 不应加
 *   ④ 连续两个同伴阵亡 → +2/+2
 * 用法：node probe_cb17.js
 */
'use strict';
require('./data/slice_v1.js');
require('./core/engine.js');
const M = globalThis.MUF;
const fails = [];
const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };

let uidc = 9000;
function fresh() {
  const g = M.newGame({ seed: 7, human: 0, p0: 'CB', p1: 'CB' });
  g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  g.players[0].energy = 99; g.players[1].energy = 99;
  return g;
}
function play(g, id, owner) {
  const d = M.CARD[id];
  const c = { uid: uidc++, def: d, cardId: id, owner: owner, kind: 'unit' };
  g.players[owner].hand.push(c);
  g.active = owner; g.token = owner;
  M.humanPlayAI(g, g.players[owner], c, []);
  const p = g.players[owner];
  return p.bench.concat(p.field).filter(u => u && u.cardId === id).pop();
}
function kill(g, u) { u.hp = 1; M.damage(g, u, 99, 'combat'); }

(function () {
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const a0 = me.atk, h0 = me.maxHp;
  kill(g, play(g, 'CB-01', 0));
  chk(me.atk === a0 + 1 && me.maxHp === h0 + 1,
      `① 同伴（CB-01）阵亡 → 应 +1/+1（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
})();

(function () {
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const a0 = me.atk, h0 = me.maxHp;
  kill(g, play(g, 'SD-01', 0));
  chk(me.atk === a0 && me.maxHp === h0,
      `② 沙河单位阵亡 → 应不变（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
})();

(function () {
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const a0 = me.atk, h0 = me.maxHp;
  kill(g, play(g, 'CB-01', 1));
  chk(me.atk === a0 && me.maxHp === h0,
      `③ 敌方赤壁单位阵亡 → 应不变（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
})();

(function () {
  /* ⑥ 军备值单位（ARM CB-1 巡哨舟，赤壁）阵亡 → 应计入 */
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const a0 = me.atk, h0 = me.maxHp;
  g.human = 0; g.players[0].supply = 3;
  g.active = 0; g.token = 0; g.pending = {};   // ⭐ 2026-11-19：只有行动方能买军备，不还权会 canPlay='turn'
  const ok = M.humanSupply(g, 1, []);
  const p = g.players[0];
  const armUnit = p.bench.concat(p.field).filter(u => u && u.cardId === 'ARM CB-1').pop();
  chk(!!armUnit, `⑥a 军备 1 档（巡哨舟）应能打出（humanSupply=${ok}，找到=${!!armUnit}）`);
  if (armUnit) {
    kill(g, armUnit);
    chk(me.atk === a0 + 1 && me.maxHp === h0 + 1,
        `⑥ 军备单位阵亡 → 应计入 +1/+1（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
  }
})();

(function () {
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const p = g.players[0];
  const i = p.bench.indexOf(me); if (i >= 0) p.bench[i] = null;   // 搬到战场
  p.field[0] = me;
  const a0 = me.atk, h0 = me.maxHp;
  const victim = play(g, 'CB-01', 0);
  const j = p.bench.indexOf(victim); if (j >= 0) p.bench[j] = null; // 阵亡者也在战场
  p.field[1] = victim;
  kill(g, victim);
  chk(me.atk === a0 + 1 && me.maxHp === h0 + 1,
      `⑤ 战场 CB-17 + 战场同伴阵亡 → 应 +1/+1（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
})();

(function () {
  const g = fresh();
  const me = play(g, 'CB-17', 0);
  const a0 = me.atk, h0 = me.maxHp;
  kill(g, play(g, 'CB-01', 0));
  kill(g, play(g, 'CB-06', 0));
  chk(me.atk === a0 + 2 && me.maxHp === h0 + 2,
      `④ 两个同伴阵亡 → 应 +2/+2（实际 ${a0}/${h0} → ${me.atk}/${me.maxHp}）`);
  /* ⭐ 2026-11-26 新增：战报里的序号。旧实现写 `(++u.warDead || 1)`，
   *   `undefined++` 得到 NaN 且永久 NaN ⇒ 第二次阵亡仍显示"第 1 个"（数值对、文案错）。
   *   判据落在玩家读到的战报文本上。 */
  const seq = (g.log || []).filter(l => l.indexOf('江夏守军') >= 0);
  const hasSecond = seq.some(l => l.indexOf('第 2 个') >= 0);
  chk(hasSecond, `④b 战报序号应递增（第二次显示「第 2 个」）实际：${seq.join(' | ') || '无'}`);
})();

console.log(fails.length ? `\n❌ ${fails.length} 项未通过` : '\n✅ 全部通过');
process.exit(fails.length ? 1 : 0);
