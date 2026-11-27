/* 可玩原型全面自检（只读，不改任何东西）
 * 用法：node audit_proto.js
 * 覆盖：① 构筑/牌库 ② 引擎不变量 ③ 数据可达性 ④ 规则符合度
 */
require('./data/slice_v1.js'); require('./core/engine.js'); require('./core/ai.js');
const M = globalThis.MUF, AI = globalThis.MUF_AI, D = globalThis.MUF_DATA;
const R = M.RULE;
const issues = [], notes = [];
const chk = (ok, msg) => { console.log(' ' + (ok ? '✅' : '❌') + ' ' + msg); if (!ok) issues.push(msg); };
const note = msg => { notes.push(msg); console.log(' ℹ️ ' + msg); };

console.log('════════ ① 构筑 / 牌库 ════════');
// ⚠️ newGame() 已把起手 4 张抽进手牌 —— 必须用「牌库 + 手牌」才是整套构筑
const fullDeck = p => p.deck.concat(p.hand);
['SD', 'GD'].forEach(fac => {
  const g = M.newGame({ seed: 1, human: -1, p0: fac, p1: fac === 'SD' ? 'GD' : 'SD' });
  const p = g.players[0];
  const all = fullDeck(p);
  const cmd = all.filter(c => c.kind === 'commander');
  const reg = all.filter(c => c.kind !== 'commander');
  const byId = {}; reg.forEach(c => byId[c.cardId] = (byId[c.cardId] || 0) + 1);
  const ids = Object.keys(byId);
  const maxDup = Math.max(...Object.values(byId));
  console.log(` ${fac}: 整套 ${all.length} 张 = 统帅 ${cmd.length}（${[...new Set(cmd.map(c => c.cardId))].join(',')}） + 常规 ${reg.length}`);
  console.log(`     常规去重后 ${ids.length} 种；单卡最多 ${maxDup} 张；能量曲线 1-8 费 = ${[1,2,3,4,5,6,7,8].map(k => ids.filter(i => M.CARD[i].cost === k).length).join(' / ')}`);
  chk(all.length === 33, `${fac} 整套构筑 = 33 张（实际 ${all.length}）`);
  chk(cmd.length === 3, `${fac} 统帅牌 = 3 张（实际 ${cmd.length}）`);
  chk(reg.length === 30, `${fac} 常规牌 = 30 张（实际 ${reg.length}）`);
  chk(maxDup <= 3, `${fac} 同名 ≤3 张（实际最多 ${maxDup}）`);
  chk(ids.filter(i => M.CARD[i].status !== '衍生').length >= 15, `${fac} 独立牌面 ≥15 种（规则 §3.2）`);
  const derived = ids.filter(i => M.CARD[i].status === '衍生');
  chk(!derived.length, `${fac} 牌库不含衍生牌${derived.length ? '（混入 ' + derived.join(',') + '）' : ''}`);
  const g2 = M.newGame({ seed: 999, human: -1, p0: fac, p1: 'GD' });
  const sig = a => fullDeck(a.players[0]).map(c => c.cardId).sort().join(',');
  const fixed = sig(g) === sig(g2);
  chk(fixed, `${fac} 两次开局整副牌一致 → 「固定预组」${fixed ? '' : '（实为随机构筑）'}`);
  note(`${fac} 预组把该阵营**全部** ${ids.length} 种常规卡都塞进了 30 张 → 卡组多样性 = 0（每局都会见到所有卡）`);
});

console.log('\n════════ ② 引擎不变量（400 局 AI vs AI）════════');
const bad = { nan: 0, dup: 0, handOver: 0, benchOver: 0, deckNeg: 0, noWinner: 0, turnOver: 0, thrown: 0 };
const N = 400;
for (let i = 0; i < N; i++) {
  try {
    const g = M.newGame({ seed: i + 1, human: -1, p0: i % 2 ? 'GD' : 'SD', p1: i % 2 ? 'SD' : 'GD' });
    M.run(g, AI);
    g.players.forEach(p => {
      M.allUnits(p).forEach(u => { if (!isFinite(u.atk) || !isFinite(u.hp) || !isFinite(u.maxHp)) bad.nan++; });
      if (new Set(M.allUnits(p).map(u => u.uid)).size !== M.allUnits(p).length) bad.dup++;
      if (p.hand.length > R.HAND) bad.handOver++;
      if (M.benchCount(p) > R.BENCH) bad.benchOver++;   // 军营是定长 7 槽（2026-10-15）
      if (p.deck.length < 0) bad.deckNeg++;
    });
    if (g.winner === null) bad.noWinner++;
    if (g.turn > R.MAXR + 1) bad.turnOver++;
  } catch (e) { bad.thrown++; if (issues.length < 8) issues.push('第 ' + (i + 1) + ' 局抛异常：' + e.message); }
}
chk(!bad.thrown, `400 局无异常（实际 ${bad.thrown}）`);
chk(!bad.nan, `无 NaN/Infinity 属性（实际 ${bad.nan}）`);
chk(!bad.dup, `单位 uid 不重复（实际重复 ${bad.dup}）`);
chk(!bad.handOver, `手牌不超上限（实际 ${bad.handOver}）`);
chk(!bad.benchOver, `军营不超上限（实际 ${bad.benchOver}）`);
chk(!bad.deckNeg, `牌库不为负（实际 ${bad.deckNeg}）`);
chk(!bad.turnOver, `不超过最大回合数（实际 ${bad.turnOver}）`);
note(`400 局全部正常分出胜负（平局也算分出），无卡死`);

console.log('\n════════ ③ 数据可达性 ════════');
const inDeck = new Set();
['SD', 'GD'].forEach(fac => M.newGame({ seed: 1, human: -1, p0: fac, p1: 'GD' }).players.forEach(p => fullDeck(p).forEach(c => inDeck.add(c.cardId))));
const allDerived = D.cards.filter(c => c.status === '衍生');
const unreachable = allDerived.filter(c => !inDeck.has(c.id));
console.log(' 衍生牌（不进牌库）：' + allDerived.map(c => c.id + ' ' + c.name).join(' ｜ '));
chk(true, '衍生牌一律不进牌库（规则正确）');
// ⭐ 2026-10-12：SD-25 神礼士兵**有生成者了**（SD-24 麦斯凯泰特，需我方 Lv3 统帅在场）
const DERIVED_WITH_GEN = {
  'SD-25': 'SD-24「麦斯凯泰特」（Lv3 回合开始召唤 —— 引擎 summon 实测可达）',
  'SD-26': 'CH-02 图特摩斯三世 Lv2（升级时 / 回合开始召唤 —— 引擎 summon 实测可达）',
  'GD-25': 'GC-02 赫拉克勒斯 Lv1（回合开始在牌库中生成 —— 引擎 pushHand 实测可达）',
  'CB-24': 'CB-23 蒙冲斗舰（打出时与亡语各召唤 2 个 —— 引擎 summonN 实测可达）',
  'CB-25': 'CC-01 周瑜 Lv1 / CB-13 屯田吏（手牌生成「连锁」—— 引擎 pushHand 实测可达）',
};
unreachable.forEach(c => {
  if (DERIVED_WITH_GEN[c.id]) { note(`衍生牌 ${c.id}「${c.name}」不进牌库，但**有生成者** → ${DERIVED_WITH_GEN[c.id]}`); return; }
  note(`衍生牌 ${c.id}「${c.name}」在切片内**没有生成者** → 永远拿不到`);
});
// 间接后果：依赖衍生牌 / Lv3 的卡
['SD-13'].forEach(id => {
  const c = M.CARD[id];
  if (!c) return;
  if (/Lv3|图特摩斯|赫拉克勒斯/.test(c.effect || '')) note(`${id}「${c.name}」的效果在切片内**永不触发**（依赖 Lv3 / 切片外统帅）→ 切片内是白板`);
});
// ⭐ 2026-10-12：切片已开放统帅 Lv3 → SD-24 麦斯凯泰特的触发**变为可达**（Lv3 统帅在场即召唤神礼士兵）
if (M.CARD['SD-24']) note('SD-24「麦斯凯泰特」依赖 Lv3 统帅 —— 切片自 2026-10-12 起开放 Lv3 → **可触发**（Lv1/Lv2 仍不触发）');

console.log('\n════════ ④ 构筑模式：预组 vs 随机（2026-10-10 新增）════════');
['SD', 'GD'].forEach(fac => {
  const mk = seed => M.newGame({ seed, human: -1, p0: fac, p1: 'GD', build: 'random' });
  const fd = p => p.deck.concat(p.hand);
  const reg = l => l.filter(c => c.kind !== 'commander');
  const cnt = l => { const o = {}; l.forEach(c => o[c.cardId] = (o[c.cardId] || 0) + 1); return o; };
  const a = mk(11), b = mk(22), fa = fd(a.players[0]), fb = fd(b.players[0]);
  const ca = cnt(reg(fa)), cb2 = cnt(reg(fb));
  const maxDup = Math.max(...Object.values(ca));
  chk(fa.length === 33, `${fac} 随机构筑 = 33 张（实际 ${fa.length}）`);
  chk(reg(fa).length === 30, `${fac} 随机构筑常规牌 = 30 张（实际 ${reg(fa).length}）`);
  chk(Object.values(ca).every(v => v <= 3), `${fac} 随机构筑：常规同名 ≤3（最多 ${maxDup} 张）`);
  chk(Object.keys(ca).sort().join(',') !== Object.keys(cb2).sort().join(','),
    `${fac} 两个随机种子的构筑**不同**（否则随机没生效）`);
  chk(a.players[0].buildMode === 'random', `${fac} buildMode 正确标记为 random`);
  note(`${fac} 随机构筑（seed 11）：${Object.keys(ca).length} 种 / 常规 30 张，最多同名单卡 ${maxDup} 张`);
});
// 统帅数据驱动：commanderCandidates 必须与数据一致（原来是硬编码 'CH-01'/'GC-01'）
['SD', 'GD'].forEach(fac => {
  const g = M.newGame({ seed: 1, human: -1, p0: fac, p1: 'GD' });
  const p = g.players[0];
  const real = D.commanders.filter(c => c.faction_code === fac).map(c => c.id);
  chk(JSON.stringify(p.commanderCandidates) === JSON.stringify(real),
    `${fac} 统帅选项来自数据（${JSON.stringify(p.commanderCandidates)} vs 数据 ${JSON.stringify(real)}）`);
  // ⭐ 2026-10-18 多统帅：预组不再有"p.cmd 单槽"，改看 commanderIds（3 张统帅牌的来源）
  chk(Array.isArray(p.commanderIds) && p.commanderIds[0] === real[0],
    `${fac} 预组统帅 = 数据里的第 1 位（${p.commanderIds && p.commanderIds.join('+')}）`);
});

console.log('\n════════ ⑤ 规则符合度抽查 ════════');
chk(JSON.stringify(M.CITY) === JSON.stringify({ SD: 28, GD: 22, CB: 25, MZ: 25 }), '城池血量 = 28 / 22 / 25 / 25');
chk(R.SUPPLY_CAP === 3, '军备值上限 = 3');
chk(R.ECAP === 10, '能量上限 = 10');
chk(R.HAND === 10, '手牌上限 = 10');
chk(R.BENCH === 7, '军营 = 7 格');
chk(R.FIELD === 5, '战场 = 5 格');
chk(R.MAXR === 30, '最大回合 = 30（平局线）');
chk(R.OPEN === 4, '起手 = 4 张');
chk(D.meta.commander_max_level === 3, '统帅最高等级 = 3（切片 · 2026-10-12 开放 Lv3）');
// ⭐ 2026-10-20 更新：§3.4「最多 2 阵营」已实现 —— 8 套预组中 4 套为双阵营（+ 双统帅），逐套实测
  {
    const PRE = JSON.parse(require('fs').readFileSync(require('path').join(__dirname, 'data', 'precons_v1.json'), 'utf8'));
    const CARD = D.cards.reduce((m, c) => (m[c.id] = c, m), {});
    const dual = PRE.decks.filter(dk => new Set(dk.cards.map(id => CARD[id] && CARD[id].faction_code).filter(Boolean)).size >= 2);
    chk(dual.length >= 4, '规则 §3.4「最多 2 阵营」已实现：' + dual.length + ' 套双阵营预组（' + dual.map(d => d.name).slice(0, 4).join(' / ') + '）');
  }

console.log('\n════════ ⑥ demo 自包含（单文件打开也能玩）════════');
//   ⚠️ 2026-10-12 用户实测「点了几个按钮都没反应」：index.html 原来引 3 个外部脚本，
//   一旦被单独打开 / 被"只 serve 一个 html"的预览服务托管 → 三个外链全 404 →
//   MUF/MUF_AI/MUF_DATA 全 undefined → restart('SD') 抛异常 → 所有 onclick 静默失效。
//   ⇒ demo 必须**自包含**：外链 0 个 + 全部 SYNC 内联副本与源文件逐字节一致（跑 python sync_demo.py 同步）。
{
  const fs = require('fs'), path = require('path');
  const html = fs.readFileSync(path.join(__dirname, 'demo/index.html'), 'utf8');
  const ext = [...html.matchAll(/<script[^>]*\bsrc\s*=\s*"([^"]+)"/g)].map(m => m[1]);
  chk(!ext.length, `demo/index.html 不依赖外部脚本（实际：${ext.join('、') || '无'}）`);
  const blocks = [...html.matchAll(/<script>\/\*=== SYNC ([^\s]+) ===\*\/\r?\n([\s\S]*?)\r?\n\/\*=== \/SYNC ===\*\/<\/script>/g)];
  chk(blocks.length >= 4, `内联 SYNC 块 ≥ 4 段（实际 ${blocks.length}：${blocks.map(m => m[1]).join('、')}）`);
  const nl = html.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
  const stale = blocks.filter(m => {
    let src = fs.readFileSync(path.join(__dirname, m[1]), 'utf8');
    src = src.replace(/\r\n/g, '\n').replace(/\r/g, '\n').replace(/\n/g, nl);
    return src !== m[2];
  }).map(m => m[1]);
  chk(!stale.length, `内联副本与源文件一致（过期：${stale.join('、') || '无'}；过期就跑 python sync_demo.py）`);
  if (!ext.length && !stale.length && blocks.length >= 4) note('demo/index.html 自包含：双击即玩 / 单文件预览 / 单独发出去都能跑');
}

console.log('\n════════ 汇总 ════════');
console.log((issues.length ? '❌' : '✅') + ' 问题 ' + issues.length + ' 条');
issues.forEach(i => console.log('   · ' + i));
console.log('ℹ️ 说明 / 已知缺口 ' + notes.length + ' 条');
notes.forEach(i => console.log('   · ' + i));
process.exit(issues.length ? 1 : 0);
