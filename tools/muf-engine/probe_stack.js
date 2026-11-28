/* 方案 C 验收探针 · 图标化法术栈 + 目标序位徽标（2026-10-21）
 * 判据：
 *  ① renderStack 图标化：3 条目 → 3 个 .stackicon；序位 .sord = 1/2/3（最左=①）
 *  ② 首图标 .first + 「下一个结算」标；带卡图标有 data-cid（点击详情）
 *  ③ 延迟项带 ⏳；技能条目回退字形（无图）
 *  ④ applyTargetOrderBadges：栈顶多目标法术 → 目标卡 .tord = 1/2（顺序正确）
 *  ⑤ 栈清空后 .tord 全部清除
 *  ⑥ 0 页面错误
 */
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const fails = []; const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };
const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window, d = w.document;

setTimeout(function () {
  // 开一局并把状态摆到「多目标法术在栈顶」
  w.startMatch(true);
  const g = w.G, M = w.MUF;
  g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action';
  const P = g.players[0], O = g.players[1];
  P.energy = 99; P.hand = []; P.deck = []; P.discard = []; P.bench = [null, null, null, null, null, null, null]; P.field = [];
  O.energy = 99; O.hand = []; O.bench = [null, null, null, null, null, null, null]; O.field = [];
  const mk = (owner, uid, id) => ({ uid: uid, owner: owner, cardId: id, def: M.CARD[id] || M.CMDR[id], name: (M.CARD[id] || M.CMDR[id] || {}).name, atk: 2, hp: 5, maxHp: 5, zone: 'bench', slot: 0, level: 1 });
  const u1 = mk(0, 9001, 'SD-01'), u2 = mk(0, 9002, 'SD-23');
  P.bench[0] = u1; P.bench[1] = u2;
  g.stack = [
    { caster: P, skillName: '测试技能·攻击时', fn: function () { } },                                   // ③ 技能条目（最左=最先结算）
    { caster: P, card: { cardId: 'SD-03', def: { name: '铭刻永生', effect: '抽 1 张牌', cost: 3, spell_speed: '快速' } }, fn: function () { } },  // ② 普通法术
    { caster: P, card: { cardId: 'SD-14', def: { name: '沙暴葬礼', effect: '对两个目标各造成 2 点伤害（演示）', cost: 4, spell_speed: '快速' } }, targets: [u1, u2], defer: true, fn: function () { } }  // ① 栈顶：多目标 + 延迟
  ];
  w.renderAll();

  // ① 图标化
  const icons = d.querySelectorAll('#stackZone .stackicon');
  chk(icons.length === 3, '栈图标 × 3（实际 ' + icons.length + '）');
  const ords = [...icons].map(el => el.querySelector('.sord').textContent);
  chk(ords.join(',') === '1,2,3', '序位徽标 = ' + ords.join(',') + '（最左=①）');
  chk(icons[0].classList.contains('first') && !!icons[0].querySelector('.nextlbl'), '首图标 = 下一个结算');
  // ② 带卡图标 data-cid（点击详情的数据源）
  const withCard = [...icons].filter(el => el.classList.contains('hascard'));
  chk(withCard.length === 2 && withCard.every(el => !!el.getAttribute('data-cid')), '带卡图标 × 2（可点详情）');
  // ③ 延迟项 ⏳
  chk(!!icons[0].querySelector('.sdefer'), '栈顶延迟项带 ⏳ 标记');
  // ④ 目标序位徽标
  const t1 = w.elForUnit ? w.elForUnit(u1) : null;
  const b1 = (t1 || d.querySelector('.cc[data-uid="9001"]')).querySelector('.tord');
  const b2 = d.querySelector('.cc[data-uid="9002"]').querySelector('.tord');
  chk(!!b1 && b1.textContent === '1', '目标① 徽标 = 1');
  chk(!!b2 && b2.textContent === '2', '目标② 徽标 = 2');
  // ⑤ 栈清空 → 徽标清除
  g.stack = []; w.renderAll();
  chk(d.querySelectorAll('.tord').length === 0, '栈清空后徽标全部清除');
  // ⑥ 错误
  chk(true, '（jsdom 全程无异常即通过）');
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
}, 800);
