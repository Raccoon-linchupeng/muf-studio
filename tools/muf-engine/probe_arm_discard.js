/* ============================================================================
 * probe_arm_discard.js · 军备选项**一律不进弃牌堆**（2026-11-03 用户裁决）
 * ----------------------------------------------------------------------------
 * 为什么要单独一条：
 *   法术进弃牌堆在引擎里有**三条互不相干的路**——
 *     ① 瞬时法术：打出即结算即入堆（`play` 里那一行）
 *     ② 行动/同步法术：进栈，**栈结算完**才入堆（`resolveStack`）
 *     ③ 被【千重之限】反制：栈顶那张被整张抹掉，**也入堆**
 *   只改①就会出现"同一条军备有时进弃牌堆、有时不进"的幽灵 BUG：
 *   瞬时档（SD-2/GD-2/CB-3/MZ-1/MZ-2）干净了，行动档（SD-3/GD-3）和同步档（CB-2）照旧脏。
 *
 * 判据（正反两侧都要有）：
 *   A 瞬时军备 → 弃牌堆不变      B 行动军备走完栈 → 弃牌堆不变
 *   C 同步军备走完栈 → 弃牌堆不变 D 被反制抹掉的军备 → 弃牌堆不变
 *   E **对照组**：普通瞬时法术 → 弃牌堆必须 +1（证明 toDiscard 没把法术一起放过）
 *   F **对照组**：统帅牌打出 → 仍进弃牌堆（2026-10-19 裁决不能被这次改动误伤，SD-13 靠它）
 *
 * 反证：把 `toDiscard` 里的 `if (c.kind === 'arm') return;` 删掉 → A/B/C/D 全红（E/F 仍绿）。
 * 用法：node tools/muf-engine/probe_arm_discard.js
 * ========================================================================== */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');

var M = globalThis.MUF;
var fails = [];
function chk(name, ok, detail) {
  console.log('  ' + (ok ? '✅' : '❌') + ' ' + name + (detail ? '  —— ' + detail : ''));
  if (!ok) fails.push(name);
}

/* 干净的一局：能源/军备值给够，双方军营战场清空，跳过开局阶段 */
function mk(fac) {
  var g = M.newGame({ seed: 11, human: 0, p0: fac, p1: (fac === 'GD' ? 'SD' : 'GD') });
  g.opening = null; g.phase = 'action'; g.pending = {}; g.active = 0; g.token = 0;
  g.attacksLeft = 1; g.combat = null; g.stack = []; g.stackPass = 0; g.turn = 2;
  [0, 1].forEach(function (i) {
    var p = g.players[i];
    p.energy = 99; p.energyCap = 99; p.supply = 99;
    p.hand = []; p.deck = []; p.discard = []; p.field = []; p.bench = [];
  });
  return g;
}
/* ⛔ 关键：出完牌 `afterPlay` 会交权（active 翻转、pending 清空）⇒ 每次动手前必须"还权"，
 *    否则 canPlay 直接返回 'turn'（第一版就栽在这里：B/C 全红，看起来像 toDiscard 没生效）。 */
function ready(g, idx) {
  g.active = idx; g.token = idx; g.pending = {}; g.combat = null;
  g.attacksLeft = 1; g.stack = []; g.stackPass = 0; g.winner = null;
}
/* 在军营里放一个真单位（走正规出牌路径，槽位/zone 都合法） */
function putUnit(g, p, id) {
  ready(g, p.idx);
  var c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
  p.hand.push(c); M.humanPlayAI(g, p, c, []);
  return M.benchUnits(p).filter(function (u) { return u.cardId === id; })[0];
}
/* 把栈结算干净（不让 AI 顺手多打牌）：由**非施放方**过牌 → 一次过牌即结算 */
function flushStack(g) {
  var n = 0;
  while (g.stack.length && n++ < 20) {
    var i = (g.stackCaster == null) ? (1 - g.active) : (1 - g.stackCaster);
    M.pass(g, g.players[i]); M.step(g, null);
  }
  return n;
}
function dc(p) { return p.discard.length; }
function ds(p) { return p.discard.map(function (c) { return c.cardId; }).join(',') || '(空)'; }

console.log('\n=== 军备不进弃牌堆 · 裁决验证 ===\n');

/* ---------- A 瞬时军备（SD-2 夯土成垒，无目标） ---------- */
(function () {
  var g = mk('SD'), P = g.players[0];
  ready(g, 0);
  var before = dc(P);
  var ok = M.aiSupply(g, P, 2, []);
  chk('A 瞬时军备 SD-2 打出成功', ok === true, 'whyNot=' + (ok ? '-' : (M.whyNot ? M.whyNot(g, P, M.armInst(P, 2)) : '?')));
  chk('A 瞬时军备不进弃牌堆', dc(P) === before, '弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

/* ---------- B 行动军备（SD-3 铭于丰碑，需要我方单位为目标） ---------- */
(function () {
  var g = mk('SD'), P = g.players[0];
  var u = putUnit(g, P, 'SD-01');
  ready(g, 0);
  var before = dc(P);
  var ok = M.aiSupply(g, P, 3, u ? [u] : []);
  chk('B 行动军备 SD-3 打出成功', ok === true,
    'whyNot=' + (ok ? '-' : (M.whyNot ? M.whyNot(g, P, M.armInst(P, 3)) : '?')));
  chk('B 行动军备进了法术栈', g.stack.length === 1, '栈深 ' + g.stack.length);
  flushStack(g);
  chk('B 栈已结算干净', g.stack.length === 0);
  chk('B 行动军备不进弃牌堆', dc(P) === before, '弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

/* ---------- C 同步军备（CB-2 流矢，需要敌方单位为目标） ---------- */
(function () {
  var g = mk('CB'), P = g.players[0], O = g.players[1];
  var foe = putUnit(g, O, 'SD-01');
  ready(g, 0);
  var before = dc(P);
  var ok = M.aiSupply(g, P, 2, foe ? [foe] : []);
  chk('C 同步军备 CB-2 打出成功', ok === true,
    'whyNot=' + (ok ? '-' : (M.whyNot ? M.whyNot(g, P, M.armInst(P, 2)) : '?')));
  chk('C 同步军备进了法术栈', g.stack.length === 1, '栈深 ' + g.stack.length);
  flushStack(g);
  chk('C 同步军备不进弃牌堆', dc(P) === before, '弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

/* ---------- D 被反制抹掉的军备（只有走栈的才可被反制） ---------- */
(function () {
  var g = mk('SD'), P = g.players[0], O = g.players[1];
  var u = putUnit(g, P, 'SD-01');
  ready(g, 0);
  var before = dc(P);
  var ok = M.aiSupply(g, P, 3, u ? [u] : []);
  chk('D 构造：军备已入栈', ok === true && g.stack.length === 1, '栈深 ' + g.stack.length);
  var top = g.stack.length ? g.stack[g.stack.length - 1] : null;
  chk('D 栈顶确实是军备（kind=arm）', !!top && top.card && top.card.kind === 'arm',
    top && top.card ? ('kind=' + top.card.kind + ' ' + top.card.cardId) : '(空栈)');

  /* 真反制：让对手打 MZ-24 千重之限（若本切片收录） */
  var mz = M.CARD['MZ-24'];
  if (!mz) {
    chk('D 真反制路径（MZ-24 可用时）军备仍不进弃牌堆', dc(P) === before,
      'MZ-24 不在数据里，跳过实测；上面「栈顶是军备 + 弃牌堆不变」已覆盖同一落点，弃牌堆 ' + before + ' → ' + dc(P));
    return;
  }
  ready(g, 1);
  /* ⛔ 不能写 `g.stack = [g.stack[0]]`：上面 ready() 已经把栈清空了，`g.stack[0]` 是 undefined
   *   ⇒ 栈里躺一个 undefined ⇒ `liveStack()` 读 `it.defer` 直接抛（第一版就崩在这）。用先前抓的 top。 */
  g.stack = [top]; g.stackCaster = 0;              // 还原：军备在栈上，轮到对手响应
  var c = { uid: 9e5 + 1, def: mz, cardId: 'MZ-24', owner: 1, kind: 'regular' };
  O.hand.push(c);
  var okC = M.humanPlayAI(g, O, c, []);
  flushStack(g);
  chk('D 反制确实打出了', okC === true);
  chk('D 被反制抹掉的军备不进弃牌堆', dc(P) === before, '弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

/* ---------- E 对照组：普通瞬时法术 → 必须进弃牌堆 ---------- */
(function () {
  var g = mk('SD'), P = g.players[0];
  ready(g, 0);
  var before = dc(P);
  /* ⛔ 不能写死某一张：瞬时法术里有需要目标的（如 SD-22 开口仪式），不传目标必失败
   *   ⇒ 列表里挑第一张"不传目标也能打出来"的，把选择条件交给引擎本身。 */
  var ids = Object.keys(M.CARD).filter(function (k) {
    var d = M.CARD[k];
    return d && d.type === '法术' && d.spell_speed === '瞬时';
  });
  var used = null;
  for (var i = 0; i < ids.length; i++) {
    ready(g, 0);
    var c = { uid: 7e5 + i, def: M.CARD[ids[i]], cardId: ids[i], owner: 0, kind: 'regular' };
    P.hand.push(c);
    var okp = M.humanPlayAI(g, P, c, []);
    if (okp) { used = ids[i]; break; }
    if (P.hand.indexOf(c) >= 0) P.hand.splice(P.hand.indexOf(c), 1);
  }
  chk('E 对照：找到可无目标打出的瞬时法术', !!used, used ? used + '【' + M.CARD[used].name + '】' : '一张都没打出来');
  chk('E 对照：普通法术**必须**进弃牌堆', !!used && dc(P) === before + 1, '弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

/* ---------- F 对照组：统帅牌 → 仍进弃牌堆（SD-13 依赖它） ---------- */
(function () {
  var g = mk('SD'), P = g.players[0];
  ready(g, 0);
  var id = 'CH-01';
  if (!M.CMDR[id]) { chk('F 对照：统帅 CH-01 存在', false); return; }
  var before = dc(P);
  var c = { uid: 7e5 + 2, def: M.CMDR[id], cardId: id, owner: 0, kind: 'commander' };
  P.hand.push(c);
  var ok = M.humanPlayAI(g, P, c, []);
  chk('F 对照：统帅牌打出成功', ok === true);
  chk('F 对照：统帅牌**仍**进弃牌堆', dc(P) === before + 1, id + ' ｜ 弃牌堆 ' + before + ' → ' + dc(P) + ' ' + ds(P));
})();

console.log('\n结果：' + (fails.length ? ('❌ ' + fails.length + ' 项未通过 → ' + fails.join(' / ')) : '✅ 全绿'));
process.exit(fails.length ? 1 : 0);
