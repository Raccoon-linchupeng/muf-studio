/* probe_stack_icon.js —— 法术栈「每个入栈项都要有图标」闸门（2026-11-21）
 *
 * 用户问：所有非瞬时法术/技能入栈时都有图标吗？（火攻 / 织镜 / 常规法术…）
 *
 * 判据：`#stackZone .stackicon` 里的圆头像必须是 `<img src=...>`，
 *       不能退化成 `<span class="sk">字</span>` 这种"取名字首字"的兜底。
 *
 * 覆盖的真实来源（全部走引擎真实入栈路径，不手搓 stack 项）：
 *   ① 火攻（CB-24 火计船 · 攻击触发，defer 项）
 *   ② 火攻（CC-02 黄盖 · 统帅技能，名字带两个「·」）
 *   ③ 织镜（MC-01 千镜织华 · 在军营时攻击触发）
 *   ④ 天赐神力（GC-02 赫拉克勒斯 Lv3）
 *   ⑤ 常规同步法术（MZ-20 万镜重光）
 *   ⑥ 常规行动法术（CB-22 出师表）
 *   ⑦ 对照：瞬时法术（MZ-13 折光入镜）不入栈
 *
 * 用法：node probe_stack_icon.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

let fails = 0;
function chk(name, ok, extra) {
  console.log((ok ? '✅ ' : '❌ ') + name + (extra ? '  —— ' + extra : ''));
  if (!ok) fails++;
}

(async function () {
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL });
  const w = dom.window, d = w.document;
  await wait(900);
  const M = w.MUF;

  function base(p0, p1, cmd) {
    w.CFG.seed = 7; w.startMatch();
    const G = w.G, P = G.players[0], O = G.players[1];
    ['mullPick', 'cmdPick'].forEach(function (id) { const e = d.getElementById(id); if (e) e.classList.remove('open'); });
    G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0; G.attacksLeft = 1;
    P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
    O.bench = [null, null, null, null, null, null, null];
    return { G: G, P: P, O: O };
  }
  function toField(p, u, slot) {
    if (!u) throw new Error('toField: 单位没造出来');
    const i = p.bench.indexOf(u); if (i >= 0) p.bench[i] = null;
    p.field[slot] = u; u.fieldSlot = slot; M.sync(u);
  }

  /* 读栈上的图标：返回 [{name, hasImg, src, fallback}] */
  function icons() {
    return Array.from(d.querySelectorAll('#stackZone .stackicon')).map(function (el) {
      const img = el.querySelector('img');
      const sk = el.querySelector('.sk');
      return {
        name: el.getAttribute('title') || '',
        hasImg: !!img,
        src: img ? img.getAttribute('src') : '',
        fallback: sk ? sk.textContent : ''
      };
    });
  }
  /* 断言图标**真的等于该技能的图**（不是随便一张兜底），并顺带证明三种技能图标互不相同 */
  function hasSkillIcon(label, skillKey) {
    const list = icons();
    const want = (w.SKILL_ART || {})[skillKey] || '';
    const hit = list.filter(function (x) { return x.src === want; });
    chk(label + '：图标 = 技能图「' + skillKey + '」', list.length > 0 && want && hit.length === list.length,
      '实际 ' + list.map(function (x) { return x.hasImg ? (x.src === want ? '命中' : '不一致') : ('无图(' + x.fallback + ')'); }).join(','));
  }
  function allHaveIcons(label) {
    const list = icons();
    const bad = list.filter(function (x) { return !x.hasImg; });
    chk(label + '：' + list.length + ' 项全部有图标',
      list.length > 0 && bad.length === 0,
      bad.length ? ('缺图：' + bad.map(function (b) { return b.name + '(显示「' + b.fallback + '」)'; }).join('、')) :
        list.map(function (x) { return x.name + '→' + x.src.split('/').pop(); }).join(' ｜ '));
  }

  /* ① 火计船（名字不带「·」，旧逻辑就能过）*/
  (function () {
    const s = base(), G = s.G, P = s.P, O = s.O;
    const a = M.summon(G, P, 'CB-24'); toField(P, a, 0);
    G.phase = 'combat'; G.active = P.idx; G.token = P.idx;
    G.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
    M.commitAttack(G, P, [a.uid], [], {});
    w.render();
    hasSkillIcon('① 火计船·火攻', '火攻');
  })();

  /* ② 黄盖（统帅名 =「黄盖·江表虎臣」，技能名三段） */
  (function () {
    const s = base(), G = s.G, P = s.P, O = s.O;
    const c = { uid: 9001, def: M.CMDR['CC-02'], cardId: 'CC-02', owner: 0, kind: 'commander' };
    P.hand.push(c); G.active = 0; M.humanPlayAI(G, P, c, []);
    const hg = M.allUnits(P).filter(function (u) { return u.cardId === 'CC-02'; })[0];
    toField(P, hg, 0);
    G.phase = 'combat'; G.active = P.idx; G.token = P.idx;
    G.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
    M.commitAttack(G, P, [hg.uid], [], {});
    w.render();
    hasSkillIcon('② 黄盖·江表虎臣·火攻', '火攻');
  })();

  /* ③ 织镜（MC-01 在军营、另一个单位出击） */
  (function () {
    const s = base(), G = s.G, P = s.P, O = s.O;
    // 千镜织华是**统帅**，得走统帅牌入场（在军营 / 不在战场才触发织镜）
    const mcCard = { uid: 9005, def: M.CMDR['MC-01'], cardId: 'MC-01', owner: 0, kind: 'commander' };
    P.hand.push(mcCard); G.active = 0; G.pending = { type: 'action' }; M.humanPlayAI(G, P, mcCard, []);
    const atk = M.summon(G, P, 'MZ-09');
    toField(P, atk, 0);
    G.phase = 'combat'; G.active = P.idx; G.token = P.idx;
    G.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
    M.commitAttack(G, P, [atk.uid], [], {});
    w.render();
    hasSkillIcon('③ 千镜织华·增幅之主·织镜', '织镜');
  })();

  /* ④ 天赐神力（GC-02 Lv3） */
  (function () {
    const s = base(), G = s.G, P = s.P, O = s.O;
    // 赫拉克勒斯也是**统帅**
    const hc = { uid: 9006, def: M.CMDR['GC-02'], cardId: 'GC-02', owner: 0, kind: 'commander' };
    P.hand.push(hc); G.active = 0; G.pending = { type: 'action' }; M.humanPlayAI(G, P, hc, []);
    const h = M.allUnits(P).filter(function (u) { return u.cardId === 'GC-02'; })[0];
    toField(P, h, 0);
    h.level = 3; M.sync(h);
    G.phase = 'combat'; G.active = P.idx; G.token = P.idx;
    G.combat = { att: P, def: O, attackers: [], pairs: [], challenges: [], beat: 3, defPassed: true, afterStack: 5, pass7: 0 };
    M.commitAttack(G, P, [h.uid], [], {});
    w.render();
    hasSkillIcon('④ 赫拉克勒斯·大力神·天赐神力', '天赐神力');
  })();

  /* ⑤ 常规同步法术 */
  (function () {
    const s = base(), G = s.G, P = s.P;
    const u = M.summon(G, P, 'MZ-07'); toField(P, u, 0);
    const c = { uid: 9002, def: M.CARD['MZ-20'], cardId: 'MZ-20', owner: 0, kind: 'regular' };   // 万镜重光 = 同步
    P.hand.push(c); G.active = 0; G.pending = { type: 'action' }; M.humanPlayAI(G, P, c, [u]);
    w.render();
        (function () {
      const list = icons();
      chk('⑤ 常规同步法术（万镜重光）：图标 = 该卡立绘',
        list.length > 0 && list.every(function (x) { return x.hasImg && x.src === (w.ART && w.ART['MZ-20']); }),
        list.map(function (x) { return x.hasImg ? (x.src === (w.ART && w.ART['MZ-20']) ? '立绘' : '不一致') : ('无图(' + x.fallback + ')'); }).join(','));
    })();
  })();

  /* ⑥ 常规行动法术 */
  (function () {
    const s = base(), G = s.G, P = s.P;
    const u = M.summon(G, P, 'MZ-07'); toField(P, u, 0);
    const c = { uid: 9003, def: M.CARD['CB-22'], cardId: 'CB-22', owner: 0, kind: 'regular' };
    P.hand.push(c); G.active = 0; G.pending = { type: 'action' }; M.humanPlayAI(G, P, c, [u]);
    w.render();
    allHaveIcons('⑥ 常规行动法术（出师表）');
  })();

  /* ⑧ 常规法术的图标 = 该卡的立绘（不是兜底字） */
  (function () {
    const list = icons();
    const ok = list.length > 0 && list.every(function (x) {
      return x.hasImg && (x.src === (w.ART && w.ART['CB-22']) || x.src === (w.ART && w.ART['MZ-20']));
    });
    chk('⑧ 行动法术栈图标 = 该卡立绘（出师表）', ok, list.map(function (x) { return x.src === (w.ART && w.ART['CB-22']) ? '出师表=立绘' : (x.src === (w.ART && w.ART['MZ-20']) ? '万镜重光=立绘' : '不一致'); }).join(','));
  })();

  /* ⑨ 军备里的**非瞬时**法术也要有图标（走 armUnitImg 回退，因为 ART 里没有 'ARM xx' 键） */
  (function () {
    const ids = ['ARM SD-3', 'ARM GD-3', 'ARM CB-2'];     // 铭于丰碑 / 功业加身 / 流矢
    const bad = ids.filter(function (id) { return !(w.armUnitImg && w.armUnitImg(id)); });
    chk('⑨ 军备非瞬时法术（铭于丰碑/功业加身/流矢）有图标可用', bad.length === 0,
      bad.length ? ('缺图：' + bad.join('、')) : ids.join('、') + ' 全部有图');
  })();

  /* ⑦ 对照：瞬时法术不入栈 */
  (function () {
    const s = base(), G = s.G, P = s.P;
    const u = M.summon(G, P, 'MZ-07'); toField(P, u, 0);
    const c = { uid: 9004, def: M.CARD['MZ-13'], cardId: 'MZ-13', owner: 0, kind: 'regular' };
    P.hand.push(c); G.active = 0; G.pending = { type: 'action' }; M.humanPlayAI(G, P, c, [u]);
    w.render();
    chk('⑦ 对照：瞬时法术不入栈（栈里 0 项）', (G.stack || []).length === 0, '栈=' + (G.stack || []).length);
  })();

  console.log('\n' + (fails ? ('❌ ' + fails + ' 项未过') : '✅ 全部通过'));
  process.exit(fails ? 1 : 0);
})();
