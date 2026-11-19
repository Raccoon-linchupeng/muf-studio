/* 选择类闸门 v1（2026-11-19）
 * 用法：node probe_choices.js
 *
 * 覆盖「玩家必须在选项间做决定」的牌与流程：
 *   ① MZ-14 一重映（+0/+2 **或** +2/+0）—— 人类弹窗 / AI 自选
 *   ② CC-03 诸葛亮 Lv1（夜观天象 **或** 天降陨星）—— 打出触发
 *   ③ 多个待决选择**排队**（不能被后来的覆盖）
 *   ④ 军营满 → 指定替换（七选一），不指定则落最弱
 *
 * ⚠️ 不在本闸门：GD-04 阿尔忒弥斯的箭（卡面「或」= 双模，但引擎实现为"自动打第一个单位"，
 *    且无单位时不可打出 ⇒ 城池分支不可达）。这条是**待裁决的设计缺口**，见 CHANGELOG。
 *
 * 判据：全绿才算过；❌ 退出码 1。
 */
require('./data/slice_v1.js');
require('./core/engine.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI;
var ok = [], bad = 0;
function t(name, cond, extra) {
  if (cond) ok.push(name);
  else { bad++; ok.push('❌ ' + name + (extra ? '  ← ' + extra : '')); }
}

/* ---------------- 场景 ---------------- */
function scene(fac, oppFac, human) {
  var g = M.newGame({ seed: 9, human: (human == null ? -1 : human), p0: fac, p1: oppFac || (fac === 'SD' ? 'GD' : 'SD') });
  var P = g.players[0], O = g.players[1];
  g.phase = 'action'; g.active = 0; g.token = 0; g.attacksLeft = 1;
  [P, O].forEach(function (p) { p.energy = 0; p.hand = []; p.bench = []; p.discard = []; });
  P.energy = 99;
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
function spawn(s, who, id) { var c = give(s, who, id); asPlayer(who, function () { M.humanPlayAI(s.g, who, c, []); }); return find(who, id); }
function cast(s, who, id, targets) { var c = give(s, who, id); return asPlayer(who, function () { return M.humanPlayAI(s.g, who, c, targets || []); }); }
function flush(s) { var n = 0; while (M.liveStack(s.g) && n++ < 30) { M.pass(s.g, s.g.players[s.g.active]); M.step(s.g, null); } }
function find(who, id) { return M.allUnits(who).filter(function (u) { return u.cardId === id; })[0]; }
function stat(u) { return u ? u.atk + '/' + u.hp : '不存在'; }

/* ================= ① MZ-14 人类二选一（模式在**入栈前**选定） ================= */
(function () {
  var s = scene('MZ', 'SD', 0);
  var u = spawn(s, s.P, 'MZ-07');                    // 3/3
  s.P.energy = 99;
  cast(s, s.P, 'MZ-14', [u]);                        // 同步法术：先选模式，选完才入栈
  t('MZ-14：打出后立刻产生待决选择（此时还**没进栈**）',
    s.g.pendingChoice && s.g.pendingChoice.type === 'mz14' && !M.liveStack(s.g),
    'pc=' + (s.g.pendingChoice && s.g.pendingChoice.type) + ' 栈=' + M.liveStack(s.g));
  M.step(s.g, null);
  t('MZ-14：人类玩家被阻塞在 choice 待决上', s.g.pending && s.g.pending.type === 'choice',
    s.g.pending && s.g.pending.type);
  var before = u.hp;
  M.humanChoice(s.g, 0);                             // 选 +0/+2
  t('MZ-14：选完之后才进入法术栈', M.liveStack(s.g) === true, '栈=' + M.liveStack(s.g));
  flush(s);
  t('MZ-14：选「+0/+2」→ 生命值 +2', u.hp === before + 2 && u.atk === 3, stat(u));
  t('MZ-14：选择后 pendingChoice 清空', !s.g.pendingChoice);
})();

(function () {
  var s = scene('MZ', 'SD', 0);
  var u = spawn(s, s.P, 'MZ-07');
  s.P.energy = 99;
  cast(s, s.P, 'MZ-14', [u]);
  var beforeAtk = u.atk;
  M.humanChoice(s.g, 1);                             // 选 +2/+0
  flush(s);
  t('MZ-14：选「+2/+0」→ 攻击力 +2', u.atk === beforeAtk + 2 && u.hp === 3, stat(u));
})();

(function () {
  var s = scene('MZ', 'SD', -1);                     // AI 局
  var u = spawn(s, s.P, 'MZ-07');
  s.P.energy = 99;
  cast(s, s.P, 'MZ-14', [u]);
  M.step(s.g, null);                                 // AI 自选（+2/+0）后入栈
  flush(s);
  t('MZ-14：AI 自动选（默认 +2/+0），不留待决', u.atk === 5 && !s.g.pendingChoice, stat(u));
})();

/* ================= ② CC-03 诸葛亮二选一 ================= */
(function () {
  function pick(idx) {
    var s = scene('CB', 'SD', 0);
    var z = { uid: 9001, def: M.CMDR['CC-03'], cardId: 'CC-03', owner: 0, kind: 'commander' };
    s.P.hand.push(z); s.P.energy = 99; s.g.active = 0;
    M.humanPlayAI(s.g, s.P, z, []);
    var pc0 = s.g.pendingChoice && s.g.pendingChoice.type;
    M.humanChoice(s.g, idx);
    var got = s.P.hand.filter(function (c) { return c.cardId === (idx === 1 ? 'CB-27' : 'CB-26'); }).length;
    return { type: pc0, got: got, other: s.P.hand.filter(function (c) { return c.cardId === (idx === 1 ? 'CB-26' : 'CB-27'); }).length };
  }
  var a = pick(0), b = pick(1);
  t('CC-03：打出触发二选一（type=csPick）', a.type === 'csPick' && b.type === 'csPick', a.type + '/' + b.type);
  t('CC-03：选「夜观天象」→ 手牌得到 CB-26', a.got === 1 && a.other === 0);
  t('CC-03：选「天降陨星」→ 手牌得到 CB-27', b.got === 1 && b.other === 0);
})();

/* ================= ③ 多个待决选择排队（不能被覆盖） ================= */
(function () {
  var s = scene('MZ', 'SD', 0);
  var u1 = spawn(s, s.P, 'MZ-07');                   // 3/3
  var u2 = spawn(s, s.P, 'MZ-03');                   // 0/2
  s.P.energy = 99;
  cast(s, s.P, 'MZ-14', [u1]);
  cast(s, s.P, 'MZ-14', [u2]);                       // 第二个选择排队，不能覆盖第一个
  var first = s.g.pendingChoice && s.g.pendingChoice.type;
  M.humanChoice(s.g, 0);                             // 第一个（u1）选 +0/+2 → 入栈
  M.step(s.g, null);
  var second = s.g.pendingChoice && s.g.pendingChoice.type;
  M.humanChoice(s.g, 1);                             // 第二个（u2）选 +2/+0 → 入栈
  var queued = (s.g.choiceQueue || []).length;
  t('选择排队：两次一重映都能各自选（不被覆盖）', first === 'mz14' && second === 'mz14' && !s.g.pendingChoice,
    'first=' + first + ' second=' + second + ' 队列余=' + queued);
  flush(s);
  // 栈是 LIFO：u2 先结算拿 +2/+0，u1 拿 +0/+2
  t('选择排队：两个目标各自吃到自己选的那一项',
    u1.atk === 3 && u1.hp === 5 && u2.atk === 2 && u2.hp === 2,
    stat(u1) + ' / ' + stat(u2));
})();

/* ================= ④ GD-04 阿尔忒弥斯的箭（双模：先选模式 → 再选目标） ================= */
(function () {
  var s = scene('GD', 'SD', 0);
  var a = spawn(s, s.O, 'SD-23');                    // 1/4
  var b = spawn(s, s.O, 'SD-11');                    // 1/2
  s.P.energy = 99;
  cast(s, s.P, 'GD-04', []);
  t('GD-04：打出即弹「选模式」，此时未入栈',
    s.g.pendingChoice && s.g.pendingChoice.type === 'gd04' && !M.liveStack(s.g),
    'pc=' + (s.g.pendingChoice && s.g.pendingChoice.type) + ' 栈=' + M.liveStack(s.g));
  M.humanChoice(s.g, 0);                             // 选「打单位」→ 应进入第二步选目标
  var pc2 = s.g.pendingChoice;
  t('GD-04：选「打单位」后进入第二步「选目标」（列出 2 个候选）',
    pc2 && pc2.type === 'gd04Target' && (pc2.opts || []).length === 2,
    pc2 && (pc2.type + ' / ' + ((pc2.opts || []).length)));
  M.humanChoice(s.g, 1);                             // 打第 2 个（SD-11）
  t('GD-04：选完模式+目标才入栈', M.liveStack(s.g) === true, '栈=' + M.liveStack(s.g));
  flush(s);
  t('GD-04：3 点伤害落在**选中的**那个单位上（第 1 个毫发无伤）',
    b.hp === 0 && a.hp === 4, stat(a) + ' / ' + stat(b));
})();

(function () {
  var s = scene('GD', 'SD', 0);
  spawn(s, s.O, 'SD-23');                            // 敌方有单位，但玩家选择打城池
  s.P.energy = 99;
  cast(s, s.P, 'GD-04', []);
  var city0 = s.O.cityHp;
  M.humanChoice(s.g, 1);                             // 选「打城池」
  flush(s);
  t('GD-04：选「城池」→ 城池 −1、单位不受影响', s.O.cityHp === city0 - 1 && find(s.O, 'SD-23').hp === 4,
    '城 ' + city0 + '→' + s.O.cityHp);
})();

(function () {
  var s = scene('GD', 'SD', 0);                      // 敌方**只有统帅**（无合法单位目标）
  s.P.energy = 99;
  var ok = M.canPlay(s.g, s.P, { def: M.CARD['GD-04'], cardId: 'GD-04', owner: 0, kind: 'regular', uid: 7 });
  t('GD-04：敌方无单位时**可以打出**（城池分支不再死代码）', ok === true, 'canPlay=' + ok);
  var city0 = s.O.cityHp;
  cast(s, s.P, 'GD-04', []);
  t('GD-04：无单位时不弹窗，直接走城池', !s.g.pendingChoice);
  flush(s);
  t('GD-04：无单位时城池 −1', s.O.cityHp === city0 - 1, '城 ' + city0 + '→' + s.O.cityHp);
})();

(function () {
  var s = scene('GD', 'SD', -1);                     // AI 局
  var a = spawn(s, s.O, 'SD-23');                    // 第一个候选
  spawn(s, s.O, 'SD-11');
  s.P.energy = 99;
  cast(s, s.P, 'GD-04', []);
  M.step(s.g, null);                                 // AI 选模式
  M.step(s.g, null);                                 // AI 选目标
  flush(s);
  t('GD-04：AI 默认打第一个单位（不留待决）', a.hp === 1 && !s.g.pendingChoice, stat(a));
})();

/* ================= ④ 军营满 → 指定替换 ================= */
(function () {
  var s = scene('SD', 'GD', 0);                        // humanPlay 读 g.players[g.human] ⇒ 必须指定人类
  var ids = ['SD-01', 'SD-11', 'SD-23', 'SD-02', 'SD-07', 'SD-05', 'SD-10'];
  var units = ids.map(function (id) { return spawn(s, s.P, id); });
  var target = units[3];                              // 原 2/3 的青铜门闩
  var c = give(s, s.P, 'SD-26');                      // 4/4 法老战车
  s.P.energy = 99; s.g.active = 0;
  M.humanPlay(s.g, c, [], null, { replaceUid: target.uid });
  var stillThere = M.allUnits(s.P).some(function (u) { return u.uid === target.uid; });
  t('军营满：指定 replaceUid → 被替换的正是它', stillThere === false && !!find(s.P, 'SD-26'),
    '原单位还在=' + stillThere);

  // 不指定 → 落最弱（1/2 的负石者）
  var s2 = scene('SD', 'GD');
  ids.forEach(function (id) { spawn(s2, s2.P, id); });
  var c2 = give(s2, s2.P, 'SD-26');
  s2.P.energy = 99; s2.g.active = 0;
  M.humanPlayAI(s2.g, s2.P, c2, []);
  var weakestGone = !find(s2.P, 'SD-01');
  t('军营满：不指定 → 替换最弱的那个（负石者 1/2 走）', weakestGone && !!find(s2.P, 'SD-26'),
    '负石者还在=' + !weakestGone);
})();

/* ---------------- 输出 ---------------- */
console.log(ok.join('\n'));
console.log(bad ? ('\n❌ ' + bad + ' 项未过') : '\n✅ 全部通过');
process.exit(bad ? 1 : 0);
