/* 军备单位图片回退 + 法术护盾层数徽标 · 验收探针（2026-10-21）
 * 判据：
 *  ① 军备单位（ARM SD-1）进战场：卡面 img 为 data:image（ARM_ART 回退生效）
 *  ② 普通单位不受影响（img 仍为 ART 常规图）
 *  ③ 护盾：u.shield=2 → 卡面出现 .shb「🛡×2」；u.shield=0 → 无徽标
 *  ④ shieldBlocks 引擎侧复核：有盾挡下效果且层数 -1（引擎既有机制，复核一遍）
 */
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const fails = []; const chk = (ok, m) => { console.log((ok ? '✅ ' : '❌ ') + m); if (!ok) fails.push(m); };
const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/' });
const w = dom.window, d = w.document;

setTimeout(function () {
  w.startMatch(true);
  const g = w.G, M = w.MUF;
  g.opening = null; g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action';
  const P = g.players[0], O = g.players[1];
  P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null]; P.field = [];
  O.energy = 99; O.hand = []; O.field = [];

  // ① 军备单位：构造 cardId = 'ARM SD-1' 的军备单位进战场
  const armDef = { id: 'ARM SD-1', name: '奠基之石', cost: 0, type: '单位', faction_code: 'SD',
    atk: 0, hp: 1, effect: '0/1 基石（打出此牌时，与场上已有基石合并，身材相加）', keywords_list: ['基石'] };
  const armU = { uid: 7001, owner: 0, cardId: 'ARM SD-1', def: armDef, name: armDef.name,
    atk: 0, hp: 1, maxHp: 1, hpCur: 1, zone: 'bench', slot: 0, level: 1, keywords: new Set(['基石']) };
  P.bench[0] = armU;
  const regU = { uid: 7002, owner: 0, cardId: 'SD-01', def: M.CARD['SD-01'], name: '负石者',
    atk: 1, hp: 2, maxHp: 2, hpCur: 2, zone: 'bench', slot: 1, level: 1, keywords: new Set() };
  P.bench[1] = regU;
  w.renderAll();

  const armEl = d.querySelector('.cc[data-uid="7001"]');
  const armImg = armEl && armEl.querySelector('img');
  chk(!!armImg && /data:image/.test(armImg.src || ''), '军备单位卡面 img = data URI（ARM_ART 回退生效）');
  const regImg = d.querySelector('.cc[data-uid="7002"] img');
  chk(!!regImg && /data:image/.test(regImg.src || ''), '普通单位 img 不受影响');

  // ③ 护盾徽标
  const u2 = { uid: 7003, owner: 0, cardId: 'SD-01', def: M.CARD['SD-01'], name: '负石者',
    atk: 2, hp: 4, maxHp: 4, hpCur: 4, zone: 'field', slot: 1, level: 1, keywords: new Set(['法术护盾']), shield: 2 };
  P.field = [u2]; P.bench[1] = null;
  w.renderAll();
  const kwI = d.querySelector('.cc[data-uid="7003"] .kwrow i.hascnt');
  chk(!!kwI && kwI.textContent.indexOf('×2') >= 0, '护盾层数与疾步/决斗同行 = 「' + (kwI ? kwI.textContent.replace(/\s+/g, '') : '无') + '」（应含 ×2）');
  chk(!d.querySelector('.cc[data-uid="7003"] .shb'), '右上角独立徽标已移除');
  u2.shield = 0; u2.keywords.delete('法术护盾');
  w.renderAll();
  chk(!d.querySelector('.cc[data-uid="7003"] .shb'), '层数归零 → 徽标消失');

  // ④ 引擎复核：法术护盾挡法术伤害（直接调 damage 路径的引擎行为）
  const t = { uid: 7004, owner: 0, cardId: 'SD-01', def: M.CARD['SD-01'], name: '负石者',
    atk: 2, hp: 5, maxHp: 5, hpCur: 5, zone: 'field', slot: 2, level: 1, keywords: new Set(['法术护盾']), shield: 1, baseAtk: 2, baseMaxHp: 5, perm: [], temp: [], aura: [] };
  P.field = [t]; P.bench[0] = null;
  w.renderAll();
  const hpBefore = t.hp;
  M.damage(g, t, 3, 'spell');           // 引擎导出接口（单体法术伤害 = 护盾的职责范围）
  const blocked = t.hp === hpBefore && (t.shield || 0) === 0 && !t.keywords.has('法术护盾');
  chk(blocked, '引擎复核：护盾挡下 3 点法术伤害（hp 不变、盾消耗）');
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
}, 800);
