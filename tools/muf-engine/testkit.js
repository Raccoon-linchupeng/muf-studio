/* ============================================================================
 * testkit.js —— 闸门公共脚手架（2026-11-20 · P0 架构债清理）
 * ----------------------------------------------------------------------------
 * 为什么存在：
 *   2026-11-19 发现「`afterPlay()` 交权 + 只有行动方能打牌」这一个缺陷，
 *   同时哑掉了 `probe_slice3`(5) / `probe_cmd_upgrade`(9) / `probe_cb17`(1) —— 15 条红。
 *   根因不是规则，而是**每个闸门都各写了一份 scene / spawn / flush / 还权**，
 *   所以同一个修法要在 4 个文件里各做一遍。这里把它们收成唯一一份。
 *
 * 铁律（写新闸门时照抄）：
 *   ① 凡"代替玩家出牌"的入口（`spawn` / `cast` / `spawnCmd`）**内部自动还权**；
 *   ② 场景默认清空手牌/军营/牌库，并把 `opening` 置空（跳过可交互开局）；
 *   ③ 只用 `M.liveStack()` 判栈，不用 `g.stack.length`。
 *
 * 用法：
 *   const K = require('./testkit');
 *   const s = K.scene('SD', 'GD');          // → { g, P, O }
 *   K.spawn(s, s.P, 'SD-11');
 *   K.cast(s, s.P, 'SD-03', [unit]);
 *   K.flush(s);
 */
'use strict';

function M() { return globalThis.MUF; }

/* ---------------- 场景 ---------------- */
/* scene(fac, oppFac, cmdId, opt)
 *   opt.bothEnergy  双方都给 99 能量（测敌方出牌时必须有，否则会"假通过"）
 *   opt.human       指定人类下标（默认 -1 = 纯 AI 局）
 *   opt.benchNull   军营预置 7 个 null（模拟真实棋盘；默认 [] 便于 count 断言）
 *   opt.seed        随机种子（默认 7）
 */
function scene(fac, oppFac, cmdId, opt) {
  opt = opt || {};
  var m = M();
  var o = {
    seed: opt.seed == null ? 7 : opt.seed,
    human: opt.human == null ? -1 : opt.human,
    p0: fac, p1: oppFac || (fac === 'SD' ? 'GD' : 'SD')
  };
  if (cmdId) o.p0cmd = cmdId;                       // 指定我方统帅（默认取该阵营第 1 位）
  var g = m.newGame(o);
  var P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  g.opening = null;                                 // 跳过可交互开局阶段，测试自己接管状态
  [P, O].forEach(function (p) {
    p.energy = 0; p.supply = 0;
    p.hand = []; p.deck = []; p.discard = [];
    p.bench = opt.benchNull ? [null, null, null, null, null, null, null] : [];
  });
  P.energy = 99;
  if (opt.bothEnergy) O.energy = 99;
  P.gRef = g; O.gRef = g;                           // 还权时要知道是哪一局
  return { g: g, P: P, O: O };
}

/* ---------------- 卡实例 ---------------- */
/* 自动识别统帅：`CMDR` 里有、`CARD` 里没有 ⇒ kind='commander'
 * （旧版各闸门各写一遍，`probe_slice3` 忘了判就会拿 undefined 的 def 去 costOf） */
function inst(who, id, kind) {
  var m = M();
  var isCmd = (kind === 'commander') || (m.CMDR[id] && !m.CARD[id]);
  var def = isCmd ? m.CMDR[id] : m.CARD[id];
  return { uid: (Math.random() * 1e7 | 0), def: def, cardId: id, owner: who.idx, kind: isCmd ? 'commander' : (kind || 'regular') };
}
function give(s, who, id, kind) { var c = inst(who, id, kind); who.hand.push(c); return c; }

/* ⭐ 还权：2026-10-21 起 afterPlay() 会交权、10-29 起只有行动方能打牌。
 *   连续摆第二张时 canPlay 会返回 'turn' —— 这是量具坑，不是规则错。 */
function asPlayer(who, fn) {
  var e = who.energy;
  who.energy = 99;
  var g = who.gRef, a0 = g ? g.active : who.idx;
  if (g) g.active = who.idx;
  try { return fn(); } finally { if (g) g.active = a0; who.energy = e; }
}

function cast(s, who, id, targets) {
  var c = give(s, who, id);
  return asPlayer(who, function () { return M().humanPlayAI(s.g, who, c, targets || []); });
}
function spawn(s, who, id) {
  var c = give(s, who, id);
  asPlayer(who, function () { M().humanPlayAI(s.g, who, c, []); });
  return find(who, id);
}
function spawnCmd(s, who, id) {
  var c = give(s, who, id, 'commander');
  asPlayer(who, function () { M().humanPlayAI(s.g, who, c, []); });
  return find(who, id);
}

/* ---------------- 结算 ---------------- */
function flush(s) {                                 // 双方过牌把栈排空（同步/行动法术都要）
  var n = 0;
  while (M().liveStack(s.g) && n++ < 30) { M().pass(s.g, s.g.players[s.g.active]); M().step(s.g, null); }
  return n;
}

/* ---------------- 查询 ---------------- */
/* 返回**最后**一个同名单位 —— 与 card_test / probe_auras / probe_slice3 的老口径一致
 * （它们的 spawn 都是 `.pop()`）。同名多张时，"刚打出的那张"才是调用方想要的。 */
function find(who, id) {
  var a = M().allUnits(who).filter(function (u) { return u.cardId === id; });
  return a[a.length - 1];
}
function stat(u) { return u ? u.atk + '/' + u.hp : '不存在'; }

module.exports = {
  scene: scene,
  inst: inst, give: give,
  asPlayer: asPlayer,
  cast: cast, spawn: spawn, spawnCmd: spawnCmd,
  flush: flush,
  find: find, stat: stat
};
