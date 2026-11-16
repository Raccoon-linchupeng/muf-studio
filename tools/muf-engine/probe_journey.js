/* ============================================================================
 * probe_journey.js · 征途模式端到端闸门（2026-11-16）
 * ----------------------------------------------------------------------------
 * 判据原则（同 probe_ux）：落在**玩家能看到/能点到**的层 ——
 *   按钮是否可见可点、HUD 文本、手牌张数、牌库数字、结算面板是否真的弹出来。
 *   只断言"引擎里有这个方法"= 假绿，不算数。
 *
 * 覆盖：首页入口 → 开局不变量 → 打穿一关 → 结算面板 → 再来一次 → 回首页 → 标准局不被污染
 * 不覆盖（还没做，别当已绿）：补给抽 5 选 2、配牌 10 选 7、战前情报、敌方强化可见
 *
 * 运行：node probe_journey.js
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('./jsdom_loader');

const HTML = (() => {
  const i = process.argv.indexOf('--target');
  return i > 0 ? path.resolve(process.argv[i + 1]) : path.join(__dirname, 'demo', 'index.html');
})();
const html = fs.readFileSync(HTML, 'utf8');
const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'file:///' });
const w = dom.window, d = w.document;

const out = [];
function chk(id, name, ok, detail) {
  out.push({ id, name, ok: !!ok, detail: detail || '' });
  console.log(`  ${ok ? '✅' : '❌'} ${id} ${name}${detail ? '  —— ' + detail : ''}`);
}
function vis(el) {
  if (!el) return false;
  const s = w.getComputedStyle(el);
  return s.display !== 'none' && s.visibility !== 'hidden' && s.opacity !== '0';
}
const handCount = () => d.querySelectorAll('#hand .hc').length;
const deckNum = () => {
  const t = (d.getElementById('deckInfo') || {}).textContent || '';
  const m = /我方 牌库 (\d+)/.exec(t);
  return m ? +m[1] : -1;
};
const hudText = () => (d.getElementById('jnHud') || {}).textContent || '';

/* 像玩家一样点：开局键 → 主按钮，直到分胜负 */
function drive(maxSteps) {
  let steps = 0;
  for (let i = 0; i < (maxSteps || 3000); i++) {
    if (!w.G || w.G.winner !== null) break;
    const ob = d.getElementById('opk');
    if (ob && ob.onclick) { ob.onclick(); steps++; continue; }
    const pk = d.getElementById('cmdPick');
    if (pk && pk.classList.contains('open')) {
      const c0 = d.querySelector('#pkRow .pk-card'); if (c0) c0.click();
      const ok = d.getElementById('pkOk');
      if (ok && !ok.disabled && ok.onclick) { ok.onclick(); steps++; continue; }
    }
    const mb = d.getElementById('mainBtn');
    if (!mb || mb.disabled || !mb.onclick) break;
    mb.onclick(); steps++;
  }
  return steps;
}

/* ---------- J1 首页入口 ---------- */
const mj = d.getElementById('menuJourney');
chk('J1', '首页「征途模式」按钮存在且可见', !!mj && vis(mj) && /征途/.test(mj.textContent || ''),
  mj ? '文案=' + mj.textContent.trim() : '按钮缺失');

/* ---------- J2 选将 / 配牌 10 选 7 ---------- */
if (mj && mj.onclick) mj.onclick();
const pk = d.getElementById('jnPick');
chk('J1a', '点击后打开选将 / 配牌面板', !!(pk && /open/.test(pk.className)), pk ? pk.className : '未创建');
const heroes = d.querySelectorAll('#jnPick .jnpick-hero');
chk('J1b', '列出 4 位统帅', heroes.length === 4, heroes.length + ' 位');
chk('J1c', '还没选够 7 张时「出发」不可点', (() => {
  const g = d.getElementById('jnPickGo'); return !!(g && g.disabled);
})(), (d.getElementById('jnPickGo') || {}).textContent || '无出发键');

heroes[0].click();
const cards0 = d.querySelectorAll('#jnPick .jnpick-card');
chk('J1d', '选中统帅后列出他配的 10 张', cards0.length === 10, cards0.length + ' 张');

const rankBtns = d.querySelectorAll('#jnPick .jnpick-rank');
chk('J1g', 'RANK 0–7 都可选', rankBtns.length === 8, rankBtns.length + ' 个选项');
if (rankBtns[6]) rankBtns[6].click();            // 选 RANK 6：7 关 + 关底 Boss

for (let i = 0; i < 7; i++) {                     // 面板每次点选都会重渲染 ⇒ 每步重新取节点
  const cs = d.querySelectorAll('#jnPick .jnpick-card');
  if (cs[i]) cs[i].click();
}
const goBtn = d.getElementById('jnPickGo');
chk('J1e', '选满 7 张后「出发」可点', !!(goBtn && !goBtn.disabled), (goBtn || {}).textContent || '无');
const pickedDeck = (w.JRP && w.JRP.picks) ? w.JRP.picks.slice() : [];
if (goBtn && !goBtn.disabled) goBtn.click();

/* ---------- J2 进局 ---------- */
chk('J2', '出发后进入征途局（mode=journey）', !!w.G && w.G.mode === 'journey',
  w.G ? 'mode=' + w.G.mode : '没有开局');
chk('J1h', 'RANK 6 生效：一共 7 关', !!(w.JRN && w.JRN.run && w.JRN.run.rank === 6
  && w.JRN.run.totalLevels === 7),
  w.JRN && w.JRN.run ? ('rank=' + w.JRN.run.rank + ' 共 ' + w.JRN.run.totalLevels + ' 关') : '');
chk('J1i', 'HUD 显示 RANK 6', /RANK 6/.test(hudText()), hudText().trim());
chk('J1f', '牌库就是玩家选的那 7 张', (() => {
  if (!w.JRN || !w.JRN.run) return false;
  const dk = w.JRN.run.deck.slice();
  if (dk.length !== 7 || pickedDeck.length !== 7) return false;
  return pickedDeck.every(id => dk.indexOf(id) >= 0);
})(), (w.JRN && w.JRN.run ? 'run.deck=' + w.JRN.run.deck.join(',') : ''));

/* ---------- J3 开局不变量（玩家可见层） ---------- */
const info1 = d.getElementById('jnInfo');
chk('J2b', '第 1 关开打前也给战前情报', !!(info1 && /open/.test(info1.className)),
  info1 ? info1.className : '未创建');
if (info1 && /open/.test(info1.className)) {
  const g1 = d.getElementById('jnInfoGo');
  if (g1) g1.click();
}
chk('J3', 'HUD 显示关卡与城血', /第 1 \//.test(hudText()) && /城血/.test(hudText()), hudText().trim());
chk('J4', '起手 5 张', handCount() === 5, '手牌 ' + handCount() + ' 张');
const dn = deckNum();
chk('J5', '牌库 + 手牌 = 8（恒循环）', dn >= 0 && dn + handCount() === 8, '牌库 ' + dn + ' + 手牌 ' + handCount());
const benchCards = d.querySelectorAll('#myBench .cc').length;   // ⚠️ 棋盘卡是 .cc，手牌才是 .hc
chk('J6', '军营里开局站着 1 张统帅', benchCards === 1, '军营卡面 ' + benchCards + ' 张');

/* ---------- J6b 军备值不该出现（2026-11-16 用户报的 BUG） ---------- */
const dock = d.getElementById('armdock');
chk('J6b', '征途里没有军备柱（军备值不启用）', !vis(dock) && (dock ? dock.innerHTML === '' : true),
  dock ? 'display=' + w.getComputedStyle(dock).display + ' 内容 ' + dock.innerHTML.length + ' 字节' : '无节点');

/* ---------- J7 打穿一关 ---------- */
let steps = 0;
try { steps = drive(3000); } catch (e) { chk('J7', '驱动整局不抛错', false, e.message); }
chk('J7', '驱动整局不抛错', true, steps + ' 步');
chk('J8', '分出了胜负', !!w.G && w.G.winner !== null, w.G ? 'winner=' + w.G.winner : '无 G');

/* ---------- J9 结算面板 ---------- */
const je = d.getElementById('jnEnd');
const jeOpen = !!(je && /open/.test(je.className));
chk('J9', '征途结算面板弹出（不是标准结算屏）', jeOpen, je ? je.className : '面板未创建');
const es = d.getElementById('endScreen');
chk('J10', '标准结算屏没有被误用', !(es && /open/.test(es.className)), es ? es.className : '');
const word = (d.getElementById('jnWord') || {}).textContent || '';
chk('J11', '结论文案合法（过关/通关/城破）', /过 关|通 关|城 破/.test(word), word.trim());
chk('J12', '结算面板有可点的按钮', (d.querySelectorAll('#jnBtns button').length >= 1),
  '按钮 ' + d.querySelectorAll('#jnBtns button').length + ' 个');

/* ---------- J13 再来一次（阵亡分支） ---------- */
const again = Array.prototype.filter.call(d.querySelectorAll('#jnBtns button'), b => /再走一次/.test(b.textContent))[0];
if (again) {
  again.click();
  const i2b = d.getElementById('jnInfo');                 // 每关开打前都有情报面板，要走过去
  if (i2b && /open/.test(i2b.className)) { const g2b = d.getElementById('jnInfoGo'); if (g2b) g2b.click(); }
  chk('J13', '「再走一次」回到第 1 关', /第 1 \//.test(hudText()) && !!w.G && w.G.winner === null, hudText().trim());
} else {
  chk('J13', '「再走一次」回到第 1 关', false, '没找到按钮（可能是过关分支，见 J14）');
}

/* ---------- J14 过关 → 补给（抽 5 选 2）→ 下一关 ---------- */
/* 用敌城清零构造过关分支：只测 UI 分支，不改引擎规则 */
try {
  if (w.G && w.G.winner === null) w.G.players[1].cityHp = 0;
  drive(400);
  const supBtn = Array.prototype.filter.call(d.querySelectorAll('#jnBtns button'), b => /补给/.test(b.textContent))[0];
  chk('J14', '过关后给出「补给」入口', !!supBtn, supBtn ? supBtn.textContent : '没有补给按钮（可能未进入过关分支）');
  if (supBtn) {
    supBtn.click();
    const sp = d.getElementById('jnSup');
    chk('J15', '补给面板打开', !!(sp && /open/.test(sp.className)), sp ? sp.className : '未创建');
    const mods = d.querySelectorAll('#jnSup .jnmod');
    chk('J16', '抽出 5 件道具', mods.length === 5, '道具 ' + mods.length + ' 件');
    chk('J17', '确认键默认不可点（未选满 2）', (() => {
      const ok = d.getElementById('jnSupOk'); return !!(ok && ok.disabled);
    })(), (d.getElementById('jnSupOk') || {}).textContent || '无确认键');

    // 选第 1 件 → 出现可选宿主
    mods[0].click();
    const tg1 = d.querySelectorAll('#jnSup .jntgt');
    chk('J18', '选中道具后列出 8 张宿主牌', tg1.length === 8, '宿主 ' + tg1.length + ' 张');
    const pickOne = () => {
      const t = Array.prototype.filter.call(d.querySelectorAll('#jnSup .jntgt'), x => !x.disabled)[0];
      if (t) { t.click(); return true; } return false;
    };
    const p1 = pickOne();
    chk('J19', '第一件可以嵌入', p1, '已选 ' + (d.getElementById('jnSupOk') || {}).textContent);

    // 选第 2 件
    const mods2 = d.querySelectorAll('#jnSup .jnmod');
    for (let i = 1; i < mods2.length; i++) {
      mods2[i].click();
      if (pickOne()) break;
    }
    const okBtn = d.getElementById('jnSupOk');
    chk('J20', '选满 2 件后确认键可点', !!(okBtn && !okBtn.disabled), (okBtn || {}).textContent || '无');
    if (okBtn && !okBtn.disabled) okBtn.click();

    const reveal = (d.getElementById('jnSupFoot') || {}).textContent || '';
    chk('J21', '确认后才揭示对手拿走了什么', /对手拿走了/.test(reveal), reveal.trim().slice(0, 60));
    const go = d.getElementById('jnSupGo');
    chk('J22', '补给面板给出「进入第 2 关」', !!go, go ? go.textContent : '无');
    if (go) {
      go.click();
      /* ---- 战前情报（只给现状，不给预测） ---- */
      const info = d.getElementById('jnInfo');
      chk('J22b', '开打前弹出战前情报', !!(info && /open/.test(info.className)),
        info ? info.className : '未创建');
      const infoCards = d.querySelectorAll('#jnInfoCards > div');
      chk('J22c', '列全敌方这一关的牌', infoCards.length >= 7, '列出 ' + infoCards.length + ' 张');
      const infoTxt = (d.getElementById('jnInfoBox') || {}).textContent || '';
      chk('J22d', '写清对面是谁', /对面是/.test(infoTxt), infoTxt.trim().slice(0, 46));
      const infoGo = d.getElementById('jnInfoGo');
      chk('J22e', '情报面板有「开战」键', !!infoGo, infoGo ? infoGo.textContent : '无');
      if (infoGo) infoGo.click();

      chk('J23', '进入第 2 关且局面重置', /第 2 \//.test(hudText()) && !!w.G && w.G.winner === null,
        hudText().trim());
      chk('J24', '第 2 关开局牌数仍为 8', deckNum() + handCount() === 8,
        '牌库 ' + deckNum() + ' + 手牌 ' + handCount());
      chk('J25', '强化已带到第 2 关（run.mods 非空）',
        !!(w.JRN && w.JRN.run && Object.keys(w.JRN.run.mods).length > 0),
        w.JRN && w.JRN.run ? Object.keys(w.JRN.run.mods).join(',') : '');

      /* ---- 强化角标 & 牌库循环的可见性 ---- */
      chk('J25b', 'HUD 显示「牌库 / 手牌」（循环可见）', /牌库 \d+ · 手牌 \d+/.test(hudText()),
        hudText().trim());
      const badgeHtml = (typeof w.jrModBadge === 'function') ? w.jrModBadge(['MD']) : '';
      chk('J25c', '角标渲染可用（六边形 + 首字）',
        /modbadge/.test(badgeHtml) && /殉/.test(badgeHtml), badgeHtml.slice(0, 80));
      // 带强化的牌若恰好抽在手上，卡面必须有角标；不在手上就只记录（牌库里的牌没有 DOM）
      const modIds = Object.keys((w.JRN && w.JRN.run && w.JRN.run.mods) || {});
      const inHand = modIds.filter(id => d.querySelector('#hand .hc[data-detail="' + id + '"]'));
      const badgeEls = d.querySelectorAll('#hand .hc .modbadge');
      if (inHand.length) {
        chk('J25d', '手上的强化牌带角标', badgeEls.length > 0, '角标 ' + badgeEls.length + ' 个');
      } else {
        console.log('  ·  J25d 跳过：本关手牌没抽到带强化的牌（' + modIds.join(',') + ' 在牌库里）');
      }
    }
  }
} catch (e) {
  chk('J14', '过关 → 补给 → 下一关', false, '抛错：' + e.message);
}

/* ---------- J16 回首页后标准局不被污染 ---------- */
try {
  const home = Array.prototype.filter.call(d.querySelectorAll('#jnBtns button'), b => /回首页/.test(b.textContent))[0];
  if (home) home.click();
  const hooksLeft = Object.keys(w.MUF.hooks || {});
  chk('J26', '回首页后征途钩子已摘除', hooksLeft.length === 0, hooksLeft.join(',') || '空');
  chk('J27', '回首页后 MUF_ROLE 已移除', !w.MUF_ROLE, String(w.MUF_ROLE));
  w.startMatch();
  chk('J28', '随后开标准局：mode 不是 journey', !!w.G && w.G.mode !== 'journey', w.G ? 'mode=' + w.G.mode : '无 G');
  chk('J29', '标准局手牌回到 4 张（不是征途的 5）', handCount() === 4, '手牌 ' + handCount() + ' 张');
  chk('J30', '标准局牌库不是 8（33 张制）', deckNum() > 8, '牌库 ' + deckNum());
  // 对照组：军备柱必须回来 —— 否则就是"一刀切隐藏"，把标准模式也砍了
  chk('J31', '标准局军备柱恢复（对照组）', vis(d.getElementById('armdock')),
    'display=' + w.getComputedStyle(d.getElementById('armdock')).display);
} catch (e) {
  chk('J26', '回首页后标准局不被污染', false, '抛错：' + e.message);
}

const bad = out.filter(o => !o.ok);
console.log('\n' + '='.repeat(56));
console.log(bad.length ? `❌ ${bad.length} / ${out.length} 条不达标：` + bad.map(b => b.id).join(' ')
  : `✅ 全部通过（${out.length} 条）`);
process.exit(bad.length ? 1 : 0);
