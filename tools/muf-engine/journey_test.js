/* 征途模式冒烟测试 v1
 * 用法：node journey_test.js [局数]
 *
 * 断言：
 *   ① 牌库 8 张（1 统帅 + 7 常规）
 *   ② 开局军营里有 1 位统帅
 *   ③ 起手 5 张
 *   ④ 全程 牌堆+手牌 ≡ 8
 *   ⑤ 能打完一局（分出胜负）
 *   ⑥ 标准模式不受影响（对照）
 */
require('./data/slice_v1.js');
require('./data/journey_cards.js');
require('./core/engine.js');
require('./core/journey_effects.js');
require('./core/journey_commander_fx.js');
require('./core/journey.js');
require('./core/ai.js');

var M = globalThis.MUF, AI = globalThis.MUF_AI, J = globalThis.MUF_JOURNEY;

var N = parseInt(process.argv[2] || '40', 10);
var fail = [], stat = { win: 0, draw: 0, crash: 0 };

function bad(id, msg) { if (fail.length < 15) fail.push('局 ' + id + '：' + msg); }

/* ⭐ 2026-11-19 口径断言：CH-01 拉美西斯的 Lv2→Lv3 门槛**两个模式不同**
 *   标准 = 主表的 20；征途 = 用户 2026-11-16 裁决的 15（`交接文档 §5.4`「不要动」）。
 *   ⛔ 以前靠手改 slice 数据实现 ⇒ 标准模式也被拖成 15；现由 HOOKS.upgradeCond 模式级注入。
 *   这条钉住三件事：征途 15 / 标准 20 / disarm 回 20。 */
(function () {
  // 征途侧（此时 arm 已由 newGame 完成）
  var gJ = J.newGame({
    seed: 3, human: -1, city: 30, foeCity: 20, p0: 'SD', p1: 'GD',
    p0deck: ['SD-X01', 'SD-X02', 'SD-X03', 'SD-X04', 'SD-07', 'SD-16', 'SD-09'],
    p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12']
  });
  var uJ = M.allUnits(gJ.players[0]).filter(function (u) { return u.cardId === 'CH-01'; })[0];
  if (uJ) uJ.level = 2;
  var infoJ = uJ ? M.upgradeInfo(gJ, gJ.players[0], { cardId: 'CH-01' }) : null;
  if (!infoJ || String(infoJ.text).indexOf('15') < 0) bad(0, '征途口径：CH-01 Lv2→Lv3 应为「15」，实际 ' + (infoJ && infoJ.text));
  J.disarm();
  // 标准侧
  var gS = M.newGame({ seed: 3, human: -1, p0: 'SD', p1: 'GD' });
  var PS = gS.players[0];
  gS.opening = null; gS.phase = 'action'; gS.active = 0; gS.token = 0;
  PS.energy = 99; PS.hand = []; PS.bench = [null, null, null, null, null, null, null];
  var cS = { uid: 9901, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
  PS.hand.push(cS); M.humanPlayAI(gS, PS, cS, []);
  var uS = M.allUnits(PS).filter(function (u) { return u.cardId === 'CH-01'; })[0];
  if (uS) uS.level = 2;
  var infoS = uS ? M.upgradeInfo(gS, PS, { cardId: 'CH-01' }) : null;
  if (!infoS || String(infoS.text).indexOf('20') < 0) bad(0, '标准口径：CH-01 Lv2→Lv3 应为「20」，实际 ' + (infoS && infoS.text));
})();


for (var i = 0; i < N; i++) {
  try {
    // 用「无生成类」的 7 张配牌：生成牌会破坏 8 张不变量（设计约束，不是 bug）
    var g = J.newGame({
      seed: i + 1, human: -1, city: 34, foeCity: 20,
      ...(i % 2 === 0
        ? { p0: 'SD', p1: 'GD',
            p0deck: ['SD-X01', 'SD-X02', 'SD-X03', 'SD-X04', 'SD-07', 'SD-16', 'SD-09'],
            p1deck: ['GD-X01', 'GD-X02', 'GD-X03', 'GD-11', 'GD-04', 'GD-09', 'GD-12'] }
        : { p0: 'CB', p1: 'MZ',
            p0deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02'],
            p1deck: ['MZ-X02', 'MZ-X03', 'MZ-20', 'MZ-19', 'MZ-24', 'MZ-14', 'MZ-15'] })
    });
    var a = J.audit(g);

    g.players.forEach(function (p, k) {
      var cnt = function () { return p.deck.concat(p.hand).filter(function (c) { return (p.deckSig || []).indexOf(c.uid) >= 0; }).length; };
      var n = cnt();
      if (n !== 8) bad(i + 1, 'P' + (p.idx + 1) + ' 开局牌库内牌数 ' + n);
      if (p.hand.length < 5) bad(i + 1, 'P' + (p.idx + 1) + ' 起手 ' + p.hand.length + ' 张');
      if (a[k].cmdOnBench !== 1) bad(i + 1, 'P' + (p.idx + 1) + ' 开局统帅数 ' + a[k].cmdOnBench);
    });
    if (g.players[0].cityHp !== 34) bad(i + 1, '玩家城血未生效：' + g.players[0].cityHp);
    if (g.players[1].cityHp !== 20) bad(i + 1, '敌方城血未生效：' + g.players[1].cityHp);
    if (g.opening) bad(i + 1, '征途不该有开局阶段');

    // 跑到结束
    var stepN = 0;
    while (g.winner === null && stepN++ < 900) M.step(g, AI);
    if (g.winner === -1) stat.draw++; else stat.win++;

    // 终局牌数（允许手牌未洗完的最后一回合，故只查牌堆不超）
    g.players.forEach(function (p) {
      // 终局时栈上可能还有未结算的法术牌，一并计入
      var inStack = g.stack.filter(function (it) { return it.caster && it.caster.idx === p.idx; }).length;
      var n = p.deck.concat(p.hand).filter(function (c) { return (p.deckSig || []).indexOf(c.uid) >= 0; }).length + inStack;
      if (n !== 8) {
        var have = {}; p.deck.concat(p.hand).forEach(function (c) { have[c.uid] = (have[c.uid] || 0) + 1; });
        var miss = (p.deckSig || []).filter(function (u) { return !have[u]; });
        bad(i + 1, 'P' + (p.idx + 1) + ' 缺 [' + (miss.join(',') || '?') + '] n=' + n);
      }
    });

  } catch (e) {
    stat.crash++;
    bad(i + 1, '崩溃 ' + e.message + ' @ ' + (e.stack || '').split('\n')[1]);
  }
}

/* ⭐ 2026-11-22 新增：模式策略 / 每回合抽 5 / Lv3 统帅阵亡回滚 */
(function () {
  if (M.modePolicy.drawCount !== 5 || M.modePolicy.clampCityHp !== true)
    bad(0, '征途模式策略未注册：' + JSON.stringify(M.modePolicy));

  var gd = J.newGame({
    seed: 91, human: -1, city: 30, foeCity: 20, p0: 'CB', p1: 'MZ',
    p0deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02'],
    p1deck: ['MZ-X02', 'MZ-X03', 'MZ-20', 'MZ-19', 'MZ-24', 'MZ-14', 'MZ-15']
  });
  var st = 0;
  while (gd.winner === null && st++ < 240) M.step(gd, AI);
  var drawLogs = gd.log.filter(function (x) { return typeof x === 'string' && /【B2】双方各抽/.test(x); });
  if (!drawLogs.length) bad(0, '没有任何回合抽牌日志');
  if (drawLogs.some(function (x) { return /各抽 1 张/.test(x); })) bad(0, '仍有每回合抽 1 张：' + drawLogs[0]);
  if (!drawLogs.some(function (x) { return /各抽 5 张/.test(x); })) bad(0, '没有每回合抽 5 张的日志');

  /* ⭐ 2026-11-29 用户裁决：**统帅等级不跨关继承**。
   *   旧断言测的是「开局 heroLv:3 就换专属牌」——那条路已删除（见 journey.js ⑤.5 注释）。
   *   新口径：开局恒为 Lv1 统帅牌；**关内升到 Lv3 那一刻**牌库里的统帅牌才换成专属牌；
   *   统帅阵亡后专属牌再变回 Lv1 统帅牌（restoreCommanderCard 不变）。
   *   ⚠️ 用 CH-01 拉美西斯：升级条件是「生命值不小于 N」，可以直接 buff 撑血通过，
   *      不依赖"火攻次数 / 击杀数"这类需要真打的计数器。 */
  var g3 = J.newGame({
    seed: 92, human: 0, city: 30, foeCity: 20, p0cmd: 'CH-01', p0: 'SD', p1: 'MZ',
    p0deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02'],
    p1deck: ['MZ-X02', 'MZ-X03', 'MZ-20', 'MZ-19', 'MZ-24', 'MZ-14', 'MZ-15']
  });
  var p3 = g3.players[0];
  var ids0 = p3.deck.concat(p3.hand).map(function (c) { return c.cardId; });
  if (ids0.indexOf('CH-S1') >= 0) bad(0, '开局就出现专属牌 ⇒ 等级仍在跨关继承：' + ids0.join(','));
  if (ids0.indexOf('CH-01') < 0) bad(0, '开局牌库应有 Lv1 统帅牌 CH-01：' + ids0.join(','));

  var cmd3 = M.allUnits(p3).filter(function (u) { return u.isCommander; })[0];
  function grabCmd() {                        // 把牌库里那张 CH-01 挪到手上
    var card = p3.deck.concat(p3.hand).filter(function (c) { return c.cardId === 'CH-01'; })[0];
    if (!card) return null;
    var i = p3.deck.indexOf(card); if (i >= 0) p3.deck.splice(i, 1);
    var j = p3.hand.indexOf(card); if (j >= 0) p3.hand.splice(j, 1);
    p3.hand.push(card);
    g3.active = p3.idx; p3.energy = 99; g3.passCount = 0;
    return card;
  }
  M.fx.buff(g3, cmd3, 0, 5, 'perm', true);    // 5/5 → 5/10，满足 Lv1→Lv2
  var c1 = grabCmd();
  if (!c1 || !M.humanPlayAI(g3, p3, c1, [])) bad(0, 'Lv1→Lv2 升级失败');
  if ((cmd3.level || 1) !== 2) bad(0, 'Lv1→Lv2 后等级应为 2，实际 ' + cmd3.level);
  M.fx.buff(g3, cmd3, 0, 5, 'perm', true);    // 10 → 15（征途口径，标准是 20）
  var c2 = grabCmd();
  if (!c2 || !M.humanPlayAI(g3, p3, c2, [])) bad(0, 'Lv2→Lv3 升级失败');
  if ((cmd3.level || 1) !== 3) bad(0, 'Lv2→Lv3 后等级应为 3，实际 ' + cmd3.level);

  var ids1 = p3.deck.concat(p3.hand).map(function (c) { return c.cardId; });
  if (ids1.indexOf('CH-S1') < 0) bad(0, '升到 Lv3 后牌库没有换成专属牌 CH-S1：' + ids1.join(','));
  if (ids1.indexOf('CH-01') >= 0) bad(0, '升到 Lv3 后牌库仍留着 Lv1 统帅牌 CH-01');

  M.damage(g3, cmd3, 999, 'spell');           // 阵亡 → 专属牌变回 Lv1 统帅牌
  var ids2 = p3.deck.concat(p3.hand).map(function (c) { return c.cardId; });
  if (ids2.indexOf('CH-01') < 0) bad(0, 'Lv3 统帅阵亡后没有变回 Lv1 统帅牌：' + ids2.join(','));
  if (ids2.indexOf('CH-S1') >= 0) bad(0, 'Lv3 统帅阵亡后专属牌仍在牌库');
  var back = p3.hand.concat(p3.deck).filter(function (c) { return c.cardId === 'CH-01'; })[0];
  if (back) {
    var bi = p3.deck.indexOf(back); if (bi >= 0) { p3.deck.splice(bi, 1); p3.hand.push(back); }
    g3.active = 0; p3.energy = 99;
    var ok = M.humanPlayAI(g3, p3, back, []);
    var re = M.allUnits(p3).filter(function (u) { return u.isCommander; })[0];
    if (!ok || !re || re.level !== 1) bad(0, '回滚后的统帅牌不能重召 Lv1（ok=' + ok + '）');
  }

  var gCity = J.newGame({
    seed: 93, human: -1, city: 30, foeCity: 20, p0: 'CB', p1: 'MZ',
    p0deck: ['CB-X01', 'CB-X02', 'CB-X03', 'CB-X04', 'CB-17', 'CB-21', 'CB-02'],
    p1deck: ['MZ-X02', 'MZ-X03', 'MZ-20', 'MZ-19', 'MZ-24', 'MZ-14', 'MZ-15']
  });
  M.damageCity(gCity, gCity.players[0], 999, 'combat');
  if (gCity.players[0].cityHp !== 0) bad(0, '城池伤害后城血不是 0：' + gCity.players[0].cityHp);

  J.disarm();
  if (M.modePolicy.drawCount !== 1 || M.modePolicy.clampCityHp !== false)
    bad(0, 'disarm 后模式策略未复位：' + JSON.stringify(M.modePolicy));
})();

console.log('=== 征途冒烟：' + N + ' 局 ===');
console.log('分出胜负 ' + stat.win + ' ｜ 平局 ' + stat.draw + ' ｜ 崩溃 ' + stat.crash);
if (fail.length) { console.log('\n--- 失败 ' + fail.length + ' 条 ---'); fail.forEach(function (x) { console.log('  ✗ ' + x); }); }
else console.log('✅ 全部断言通过');
if (fail.length) process.exit(1);
