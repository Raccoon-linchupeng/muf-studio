/* ============================================================================
 * probe_journey.js · 征途模式端到端闸门（2026-11-17 重写：加地图 / 营地 / 存档）
 * ----------------------------------------------------------------------------
 * 判据原则（同 probe_ux）：落在**玩家能看到/能点到**的层 ——
 *   按钮可见可点、文本、手牌张数、牌库数字、面板真的弹出来。
 *   只断言"引擎里有这个方法"= 假绿。
 *
 * 覆盖：选将配牌 → 地图（一条路）→ 战前情报 → 对局 → 结算 → 补给 → 回地图 → 第 2 层 → 存档 → 标准局不被污染
 * 运行：node probe_journey.js [--target <html>]
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM } = require('./jsdom_loader');

const HTML = (() => {
  const i = process.argv.indexOf('--target');
  return i > 0 ? path.resolve(process.argv[i + 1]) : path.join(__dirname, 'demo', 'index.html');
})();
// ⚠️ 必须给一个**真实 origin**：file:// 是 opaque origin，jsdom 里 localStorage 会抛 SecurityError，
//    存档断言会全部假红（看起来像功能没做）。线上是 https，本地预览是 http，都正常。
const dom = new JSDOM(fs.readFileSync(HTML, 'utf8'), { runScripts: 'dangerously', pretendToBeVisual: true, url: 'https://muf.local/index.html' });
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
  const m = /我方 牌库 (\d+)/.exec((d.getElementById('deckInfo') || {}).textContent || '');
  return m ? +m[1] : -1;
};
const hudText = () => (d.getElementById('jnHud') || {}).textContent || '';

/* ⭐ 2026-11-29：`JR_MEM` 内存优先（修「选 RANK 7 开局变 RANK 0」）之后，闸门必须能模拟「刷新页面」——
 *   否则同一页里前面用例 `jrGrantRank` 写进内存的进度会**粘住**，后面「直接写 localStorage 造旧档」
 *   的用例读到的是内存旧值，看起来像功能坏了，其实是量具没跟上改判。
 *   真实玩家刷新 = 内存清空、下次读 localStorage；这里的等价操作就是把这俩缓存置 null。 */
const jrFresh = () => { w.JR_MEM.unlock = null; w.JR_MEM.bypass = null; };
const openCls = (id) => {
  const e = d.getElementById(id);
  return !!(e && /open/.test(e.className));
};
const btnByText = (sel, re) =>
  Array.prototype.filter.call(d.querySelectorAll(sel), b => re.test(b.textContent))[0];

function drive(maxSteps) {
  let steps = 0;
  for (let i = 0; i < (maxSteps || 3000); i++) {
    if (!w.G || w.G.winner !== null) break;
    const ob = d.getElementById('opk');
    if (ob && ob.onclick) { ob.onclick(); steps++; continue; }
    const mb = d.getElementById('mainBtn');
    if (!mb || mb.disabled || !mb.onclick) break;
    mb.onclick(); steps++;
  }
  return steps;
}
function passIntel() {
  if (!openCls('jnInfo')) return false;
  const g = d.getElementById('jnInfoGo');
  if (g) g.click();
  return true;
}

/* ---------- 1. 首页入口 ---------- */
const mj = d.getElementById('menuJourney');
chk('J1', '首页「征途」入口可见', !!mj && vis(mj) && /征\s*途/.test(mj.textContent || ''),
  mj ? mj.textContent.trim().replace(/\s+/g, ' ').slice(0, 40) : '按钮缺失');
if (mj && mj.onclick) mj.onclick();

/* ---------- 2. 选将 / 配牌 ---------- */
chk('J1a', '选将面板打开', openCls('jnPick'), (d.getElementById('jnPick') || {}).className || '未创建');
chk('J1b', '列出 4 位统帅', d.querySelectorAll('#jnPick .jn-hero').length === 4,
  d.querySelectorAll('#jnPick .jn-hero').length + ' 位');
chk('J1c', '未选满 7 张时「出发」不可点', !!(d.getElementById('jnPickGo') || {}).disabled,
  (d.getElementById('jnPickGo') || {}).textContent || '无');
d.querySelectorAll('#jnPick .jn-hero')[0].click();
chk('J1d', '选中统帅后列出 10 张配牌', d.querySelectorAll('#jnPick .jn-card').length === 10,
  d.querySelectorAll('#jnPick .jn-card').length + ' 张');
chk('J1g', 'RANK 0–7 都可选', d.querySelectorAll('#jnPick .jn-rank').length === 8,
  d.querySelectorAll('#jnPick .jn-rank').length + ' 档');

/* ---- 1b. RANK 解锁（2026-11-28 用户裁决：默认逐档解锁 + 可提前解锁） ----
 * 判据落在玩家可见层：`.lock` 类 + 「未解锁」文字 + 点击后被锁档位**不改变选择**。
 * ⚠️ 本段跑完必须把 unlock 设回 7，否则后面的 RANK 6 流程会被自己锁住（闸门自伤）。 */
jrFresh();                                   // 模拟刷新：内存清空后才读 localStorage
w.localStorage.removeItem('muf_jr_unlock');
w.jrRenderPick();
const rankBtns = () => [...d.querySelectorAll('#jnPick .jn-rank')];
const lockedIdx = () => rankBtns().filter(b => b.classList.contains('lock')).map(b => +b.getAttribute('data-r'));
chk('J1g1', '全新存档只开 RANK 0（1–7 锁）', lockedIdx().join(',') === '1,2,3,4,5,6,7',
  '锁定档位=' + (lockedIdx().join(',') || '无'));
chk('J1g2', '锁着的档位写着「未解锁」', /未解锁/.test(rankBtns()[3].textContent || ''),
  rankBtns()[3].textContent.trim());
rankBtns()[3].click();
chk('J1g3', '点锁着的档位不改选择（仍是 RANK 0）', w.JRP.rank === 0, '当前 RANK=' + w.JRP.rank);
d.getElementById('jnBypass').click();
chk('J1g4', '打开「提前解锁」后 8 档全可选', lockedIdx().length === 0,
  '仍锁=' + (lockedIdx().join(',') || '无') + ' · 开关文字=' + d.getElementById('jnBypass').textContent);
d.getElementById('jnBypass').click();
chk('J1g5', '关闭后回到逐档解锁', lockedIdx().length === 7, '仍锁 ' + lockedIdx().length + ' 档');
w.jrGrantRank(3);
chk('J1g6', '通关 RANK 3 解锁到 4（跳档也把中间算已通关）', w.jrUnlockMax() === 4,
  'unlock=' + w.jrUnlockMax());

/* ⭐ J1g7（2026-11-28 补，用户实测漏项）：旧版本 8 档全开时，玩家只要点过一次高档，
 *   存档里就有 `rank=7` 的进行中 run。原迁移策略把它当"已解锁 7 档" ⇒ 关掉提前解锁也能选 RANK 7。
 *   新规则：迁移一律从 0 开始（进行中的 run 只证明"点过"，不证明"打通过"）。 */
{
  const _bakRun = w.localStorage.getItem('muf_journey_run_v1');
  jrFresh();                                   // 同上：旧档场景必须先清内存
  w.localStorage.removeItem('muf_jr_unlock');
  try { w.MUF_RUN.save(w.MUF_RUN.newRun({ hero: 'GC-01', rank: 7 })); } catch (e) { }
  w.jrRenderPick();
  chk('J1g7', '旧档（进行中 run=RANK 7）不被当成已解锁，仍锁 7 档',
    w.jrUnlockMax() === 0 && lockedIdx().length === 7,
    'unlock=' + w.jrUnlockMax() + ' 锁=' + lockedIdx().length);
  if (_bakRun) w.localStorage.setItem('muf_journey_run_v1', _bakRun);
  else w.localStorage.removeItem('muf_journey_run_v1');
}

jrFresh();                                          // 复原前清内存，否则读到的是 J1g6 的 4
w.localStorage.setItem('muf_jr_unlock', '7');       // 复原：后面的流程要打 RANK 6
w.localStorage.setItem('muf_jr_bypass', '0');
w.jrRenderPick();
d.querySelectorAll('#jnPick .jn-rank')[6].click();
for (let i = 0; i < 7; i++) {
  const cs = d.querySelectorAll('#jnPick .jn-card');
  if (cs[i]) cs[i].click();
}
chk('J1e', '选满 7 张后「出发」可点', !!(d.getElementById('jnPickGo') && !d.getElementById('jnPickGo').disabled),
  (d.getElementById('jnPickGo') || {}).textContent || '');
const pickedDeck = (w.JRP && w.JRP.picks) ? w.JRP.picks.slice() : [];
d.getElementById('jnPickGo').click();

/* ---------- 2.5 开局补给（2026-11-20 新流程：出发 / 再走一次 后都先「五选二」） ----------
 * 两个入口共用：① 出发  ② 结算屏的「再走一次」→ startJourney 也会 needOpening。
 * 新流程：拿一件 → 嵌到一张牌 → 再拿一件 → 「确认补给」→「继续」→ 才进地图。 */
function openingSupply(label) {
  if (!openCls('jnSup')) return false;
  /* ⭐ 2026-11-24 新增（用户报「补给牌缺图、少牌」）：开局补给早于 J.arm()，
   * X 系列卡此时只在 MUF_JOURNEY_CARDS 里 ⇒ 旧 jrSupCardDef 查不到就跳过（8 张只显 4~5 张）；
   * 图片旧代码硬编码 art/{cid}.jpg ⇒ dist 无 art/ 目录、发布版全空白。 */
  const hosts = [...d.querySelectorAll('#jnSupBox .jnpick-card')];
  /* ⭐ 2026-11-24 补给交互契约：☰ 真按钮 / 右键详情 / data-detail */
  const menuBtn = d.getElementById('jnSupMenu');
  chk(label + 'j', '补给页 ☰ 是真按钮（非装饰 div）', !!menuBtn && menuBtn.tagName === 'BUTTON',
    menuBtn ? menuBtn.tagName : '无');
  if (menuBtn) {
    menuBtn.dispatchEvent(new w.MouseEvent('click', { bubbles: true, cancelable: true }));
    const mp = d.getElementById('menuPop');
    chk(label + 'k', '☰ 点击后菜单挂到 body 且打开', !!mp && mp.parentNode === d.body && mp.classList.contains('open'),
      mp ? (mp.parentNode && mp.parentNode.tagName) + '/' + mp.className : '无');
    if (mp) mp.classList.remove('open');
  }
  const dcard = hosts.find(function (x) { return x.hasAttribute('data-detail'); });
  chk(label + 'l', '宿主卡带 data-detail（右键详情入口）', !!dcard, dcard ? dcard.getAttribute('data-detail') : '无');
  if (dcard) {
    dcard.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true }));
    chk(label + 'm', '右键宿主卡 → 详情浮层打开', d.getElementById('overlay').classList.contains('open'),
      d.getElementById('overlay').className);
    if (w.closeDetail) w.closeDetail();
  }
  /* ⭐ 2026-11-24（用户报「征途专属新牌无法查看详情」）：X 系列在补给期还没 arm 进 M.CARD，
   *   旧 defOf(静态def) 返回 null ⇒ openDetail 里 u.id 抛 TypeError ⇒ 详情打不开。
   *   必须专门挑一张 X 牌验证 —— 只测第一张普通牌会假绿。 */
  const xIds = (w.MUF_JOURNEY_CARDS || []).map(c => c.id);
  const xhost = hosts.find(x => xIds.indexOf(x.getAttribute('data-detail')) >= 0);
  if (xhost) {
    let threw = false;
    try { xhost.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); }
    catch (e) { threw = true; }
    const dc = d.getElementById('dcard');
    const title = dc ? (dc.querySelector('.dtitle h2') || {}).textContent || '' : '';
    chk(label + 'n', '右键征途专属宿主卡 → 详情打开且正文非空（不抛错）',
      !threw && d.getElementById('overlay').classList.contains('open') && title.length > 0,
      xhost.getAttribute('data-detail') + ' → ' + title);
    if (w.closeDetail) w.closeDetail();
  } else {
    chk(label + 'n', '右键征途专属宿主卡 → 详情打开且正文非空（不抛错）', false, '本轮没有 X 牌宿主');
  }
  chk(label + 'a', '开局宿主牌齐全（卡组 7 + 统帅 1 = 8 张）', hosts.length === 8,
    hosts.length + ' 张: ' + hosts.map(x => x.dataset.cid).join(','));
  const badArt = hosts.filter(x => {
    const img = x.querySelector('.jnpk-art img');
    const want = (w.ART && w.ART[x.dataset.cid]) || '';
    return !img || !img.getAttribute('src') || (want && img.getAttribute('src') !== want);
  });
  chk(label + 'b', '宿主牌图走 ART 映射（非硬编码 art/ 路径）', hosts.length > 0 && badArt.length === 0,
    badArt.length ? ('不对: ' + badArt.map(x => x.dataset.cid).join(',')) : '全部命中 ART');
  for (let n = 0; n < 8 && (w.JRS.picks || []).length < 2; n++) {
    const mod = [...d.querySelectorAll('#jnSupBox .jnmod:not(.out)')][0];
    if (!mod) break;
    mod.click();
    const card = d.querySelector('#jnSupBox .jnpick-card.can');
    if (!card) { const again = [...d.querySelectorAll('#jnSupBox .jnmod')].find(x => x.classList.contains('on')); if (again) again.click(); break; }
    card.click();
  }
  /* ⭐ 2026-11-24（用户报「道具的角标呢？」）：装上后道具只在 JRS.picks 待确认，
   *   旧角标只读 run.mods ⇒ 确认前角标为 0。必须在确认前就能看到角标。 */
  const badges = [...d.querySelectorAll('#jnSupBox .jnpk-badge')];
  const picksN = (w.JRS.picks || []).length;
  const badgeSum = badges.reduce((s, b) => s + (parseInt(b.textContent, 10) || 0), 0);
  const badgeVis = badges.length > 0 && w.getComputedStyle(badges[0]).display !== 'none';
  // 角标按"牌"算（一张牌可嵌多个⇒数字>1），所以判"角标数字之和 = 已嵌件数"，不是角标个数。
  chk(label + 'o', '装好的道具在确认前就显示角标', badgeVis && badgeSum === picksN && picksN > 0,
    '角标 ' + badges.length + ' 个/合计 ' + badgeSum + ' / 已嵌 ' + picksN);
  const okGo = d.getElementById('jnSupOk');
  chk(label, !!okGo && !okGo.disabled && (w.JRS.picks || []).length === 2,
    '已拿 ' + ((w.JRS.picks || []).length) + ' 件');
  if (okGo && !okGo.disabled) okGo.click();          // 确认补给 → 揭示
  const goNext = d.getElementById('jnSupGo');        // 继续 → 进地图
  if (goNext) goNext.click();
  return true;
}
openingSupply('J1i');

/* ---------- 3. 地图 ---------- */
chk('J2', '出发后进入地图', openCls('jnMap'), (d.getElementById('jnMap') || {}).className || '未创建');
const run0 = w.JRN && w.JRN.run;
chk('J1h', 'RANK 6 生效：共 7 场战斗', !!(run0 && run0.rank === 6 && run0.totalLevels === 7),
  run0 ? ('rank=' + run0.rank + ' 战斗=' + run0.totalLevels) : '');
chk('J1f', '牌库就是玩家选的那 7 张', (() => {
  if (!run0) return false;
  const dk = run0.deck.slice();
  return dk.length === 7 && pickedDeck.length === 7 && pickedDeck.every(id => dk.indexOf(id) >= 0);
})(), run0 ? 'run.deck=' + run0.deck.join(',') : '');
/* ⭐ 2026-11-21：营地节点已于 11-20 废弃（`run.js buildRoute` 注释为证），改为"每关后二选一补给"。
 *   断言随之改为"路线 = 全 battle + 末位 boss，且不含 camp"——防止死代码复活。 */
chk('J2a', '路线已废弃营地：全 battle + 末位 boss（11-20 新设计）', !!run0
  && d.querySelectorAll('#jnRoute .jn-node').length === run0.route.length
  && run0.route.indexOf('camp') < 0
  && run0.route[run0.route.length - 1] === 'boss',
  run0 ? (run0.route.length + ' 个节点：' + run0.route.join('/')) : '');
chk('J2b', '只有当前节点能进', d.querySelectorAll('#jnRoute .jn-node.cur').length === 1
  && !!d.getElementById('jnNodeGo'), '当前 ' + d.querySelectorAll('.jn-node.cur').length + ' 个');
chk('J2c', '后续节点锁住（无进入按钮）', d.querySelectorAll('#jnRoute .jn-node.next .jn-go').length === 0,
  '未到节点按钮 ' + d.querySelectorAll('#jnRoute .jn-node.next .jn-go').length + ' 个');

d.getElementById('jnNodeGo').click();
chk('J2d', '第 1 层弹出战前情报', openCls('jnInfo'), (d.getElementById('jnInfo') || {}).className || '未创建');
chk('J2e', '情报列全敌方这一场的牌', d.querySelectorAll('#jnInfoCards > .jn-card').length >= 7,
  d.querySelectorAll('#jnInfoCards > .jn-card').length + ' 张');
chk('J2f', '情报写清对面是谁', /对面是/.test((d.getElementById('jnInfo') || {}).textContent || ''),
  ((d.getElementById('jnInfoSub') || {}).textContent || '').trim().slice(0, 40));
passIntel();

/* ---------- 4. 对局不变量 ---------- */
chk('J3', '进入征途战斗局', !!w.G && w.G.mode === 'journey', w.G ? 'mode=' + w.G.mode : '无 G');
chk('J3b', 'HUD 显示层数 / 战斗 / RANK', /1 \/ \d+ 层/.test(hudText()) && /RANK 6/.test(hudText()),
  hudText().trim());
// ⭐ 2026-11-17：敌方统帅必须是这一关指定的那位 —— 曾经因为 foeBuild 查不到阵营，
//    DM-C2/DM-C3 被引擎静默换成 CH-01（拉美西斯），卡面和名字全错但没有任何闸门报警。
chk('J3c', '敌方统帅就是这一关指定的那位', (() => {
  const foeU = w.G && w.G.players[1].bench.filter(Boolean)[0];
  const want = w.JRN && w.JRN.run && w.MUF_RUN.foeBuild(w.JRN.run).cmd;
  return !!(foeU && want && foeU.cardId === want);
})(), (() => {
  const foeU = w.G && w.G.players[1].bench.filter(Boolean)[0];
  const want = w.JRN && w.JRN.run && w.MUF_RUN.foeBuild(w.JRN.run).cmd;
  return '指定=' + want + ' 实际=' + (foeU ? foeU.cardId : '无');
})());

chk('J4', '起手 5 张', handCount() === 5, '手牌 ' + handCount() + ' 张');
chk('J5', '牌库 + 手牌 = 8', deckNum() + handCount() === 8, '牌库 ' + deckNum() + ' + 手牌 ' + handCount());
chk('J6', '军营里站着 1 张统帅', d.querySelectorAll('#myBench .cc').length === 1,
  d.querySelectorAll('#myBench .cc').length + ' 张');
chk('J6b', '征途里没有军备柱', !vis(d.getElementById('armdock')), '');
chk('J6c', 'HUD 显示牌库 / 手牌', /牌库 \d+ · 手牌 \d+/.test(hudText()), hudText().trim());

/* ---------- 5. 打穿第 1 场 ---------- */
let steps = 0;
try { steps = drive(3000); } catch (e) { chk('J7', '驱动整局不抛错', false, e.message); }
chk('J7', '驱动整局不抛错', true, steps + ' 步');
chk('J8', '分出了胜负', !!w.G && w.G.winner !== null, w.G ? 'winner=' + w.G.winner : '无 G');
chk('J9', '征途结算面板弹出', openCls('jnEnd'), (d.getElementById('jnEnd') || {}).className || '未创建');
chk('J10', '标准结算屏没有被误用', !openCls('endScreen'), (d.getElementById('endScreen') || {}).className || '');
chk('J11', '结论文案合法', /过 关|通 关|城 破/.test((d.getElementById('jnWord') || {}).textContent || ''),
  ((d.getElementById('jnWord') || {}).textContent || '').trim());
chk('J12', '结算面板有可点按钮', d.querySelectorAll('#jnBtns button').length >= 1,
  d.querySelectorAll('#jnBtns button').length + ' 个');

/* ---------- 6. 阵亡分支：再来一次 ---------- */
const againBtn = btnByText('#jnBtns button', /再走一次/);
if (againBtn) {
  againBtn.click();
  openingSupply('J13a');                              // 再走一次 = 新的一局，也要先五选二
  chk('J13', '「再走一次」回到地图', openCls('jnMap'), (d.getElementById('jnMap') || {}).className || '');
  const nodeGo13 = d.getElementById('jnNodeGo');
  if (nodeGo13) { nodeGo13.click(); passIntel(); }
} else {
  chk('J13', '「再走一次」回到地图', false, '没找到按钮（可能是过关分支）');
}

/* ---------- 7. 过关 → 补给 → 回地图 ---------- */
try {
  if (w.G && w.G.winner === null) w.G.players[1].cityHp = 0;
  drive(400);
  const supBtn = btnByText('#jnBtns button', /补给/);
  chk('J14', '过关后给出「补给」入口', !!supBtn, supBtn ? supBtn.textContent : '没有补给按钮');
  if (supBtn) {
    supBtn.click();
    chk('J15', '补给面板打开', openCls('jnSup'), (d.getElementById('jnSup') || {}).className || '');
    // ⭐ 新流程：关后先「取强化 / 修城墙」二选一，选"取强化"才进入下面那套五选二
    const takeMods = d.querySelector('#jnSup .jnsup-opt[data-kind="mods"]');
    chk('J15b', '关后补给先给二选一（取强化 / 修城墙）', !!takeMods,
      takeMods ? takeMods.textContent.trim() : '没找到二选一');
    if (takeMods) takeMods.click();
    chk('J16', '抽出 5 件道具', d.querySelectorAll('#jnSup .jnmod').length === 5,
      d.querySelectorAll('#jnSup .jnmod').length + ' 件');
    chk('J17', '未选满 2 件时确认键禁用', !!(d.getElementById('jnSupOk') || {}).disabled,
      (d.getElementById('jnSupOk') || {}).textContent || '无');
    d.querySelectorAll('#jnSup .jnmod')[0].click();
    chk('J18', '选中道具后列出 8 张宿主牌', d.querySelectorAll('#jnSup .jnpick-card').length === 8,
      d.querySelectorAll('#jnSup .jnpick-card').length + ' 张');
    const pickOne = () => {
      const t = d.querySelector('#jnSup .jnpick-card.can');
      if (t) { t.click(); return true; } return false;
    };
    chk('J19', '第一件可以嵌入', pickOne());
    const mods2 = d.querySelectorAll('#jnSup .jnmod');
    for (let i = 1; i < mods2.length; i++) { mods2[i].click(); if (pickOne()) break; }
    const okBtn = d.getElementById('jnSupOk');
    chk('J20', '选满 2 件后确认可点', !!(okBtn && !okBtn.disabled), (okBtn || {}).textContent || '');
    if (okBtn && !okBtn.disabled) okBtn.click();
    // ⚠️ click() 触发 jrRenderSupply() → box.innerHTML 整块重建 ⇒ 必须**重新查询**节点，
    //    不能用点击前抓的旧引用（那是被删除的空壳，textContent 恒空）。项目铁律：innerHTML 替换后重新查 DOM。
    const supFoot = d.querySelector('#jnSup .jnsup-foot');
    chk('J21', '确认后才揭示对手拿了什么',
      /它们拿走了/.test((supFoot || {}).textContent || ''),
      ((supFoot || {}).textContent || '').trim().slice(0, 40));

    const go = d.getElementById('jnSupGo');
    chk('J22', '补给面板给出「继续」', !!go, go ? go.textContent : '无');
    if (go) {
      go.click();
      chk('J23', '继续后回到地图，且推进到第 2 层',
        openCls('jnMap') && /第 2 \/ \d+ 层/.test((d.getElementById('jnMapSub') || {}).textContent || ''),
        ((d.getElementById('jnMapSub') || {}).textContent || '').trim());

      /* ---------- 8. 存档 ---------- */
      chk('J24', '离开节点后自动存档', !!(w.MUF_RUN && w.MUF_RUN.hasSave()), '');
      const loaded = (w.MUF_RUN && w.MUF_RUN.load()) || null;
      chk('J25', '读档回到第 2 层', !!(loaded && loaded.node === 1 && loaded.deck.length === 7),
        loaded ? ('node=' + loaded.node + ' 城血=' + loaded.city) : '读不到档');
      chk('J26', '存档保住了强化', !!(loaded && Object.keys(loaded.mods || {}).length > 0),
        loaded ? Object.keys(loaded.mods || {}).join(',') : '');

      /* ---------- 9. 第 2 层继续能打 ---------- */
      d.getElementById('jnNodeGo').click();
      chk('J27', '第 2 层有战前情报', openCls('jnInfo'), '');
      passIntel();
      chk('J28', '第 2 层进入战斗且牌数仍为 8', !!w.G && w.G.mode === 'journey'
        && deckNum() + handCount() === 8, '牌库 ' + deckNum() + ' + 手牌 ' + handCount());
      chk('J29', '强化带到了第 2 场', !!(w.JRN && w.JRN.run && Object.keys(w.JRN.run.mods).length > 0),
        w.JRN && w.JRN.run ? Object.keys(w.JRN.run.mods).join(',') : '');
      /* ⭐ 2026-11-19：征途节奏系数 —— 单人对 AI，假延迟压到 45%（标准模式保持 1） */
      chk('J43', '征途节奏系数 = 0.45（假延迟压缩生效）', Math.abs((w.ui.pace || 1) - 0.45) < 1e-6,
        'pace=' + w.ui.pace);
      chk('J30', '角标渲染可用', (() => {
        const h = (typeof w.jrModBadge === 'function') ? w.jrModBadge(['MD']) : '';
        return /modbadge/.test(h) && /殉/.test(h);
      })(), '');
    }
  }
} catch (e) {
  chk('J14', '过关 → 补给 → 地图', false, '抛错：' + e.message);
}

/* ---------- 11. 营地已废弃守卫（2026-11-21）----------
 * 11-20 设计变更：营地节点废弃 → 每关后二选一补给（取强化 / 修城墙）。
 * 旧断言 J35–J40 测的是死代码。现在反过来钉住"营地不再出现在新 route 里"，
 * 防止有人误以为营地还活着、把它接回去 ⇒ 那就该让这组断言变红。 */
try {
  const rr = w.JRN && w.JRN.run;
  chk('J35', '新 run 的路线里没有营地节点', !!rr && rr.route.indexOf('camp') < 0,
    rr ? 'route=' + rr.route.join('/') : '无 run');
  chk('J36', '每关后走二选一补给（不是营地整备）',
    !!(w.JRS && typeof w.jrRenderChoice === 'function')
      || !!d.querySelector('#jnSup .jnsup-opt'),
    'jrRenderChoice=' + (typeof w.jrRenderChoice));
  chk('J37', '旧营地面板不再由新流程打开', !openCls('jnCamp'), openCls('jnCamp') ? 'jnCamp 仍开着' : '未打开（符合预期）');
} catch (e) {
  chk('J35', '营地废弃守卫执行失败', false, '抛错：' + e.message);
}

/* ---------- 10. 标准模式不被污染 ---------- */
try {
  // 真实 UI 流程：离开征途先 jrLeave()（内部调 disarm），再开标准局
  try { w.MUF_JOURNEY.disarm(); } catch (e) { }
  w.startMatch();
  chk('J31', '随后开标准局：mode 不是 journey', !!w.G && w.G.mode !== 'journey',
    w.G ? 'mode=' + w.G.mode : '无 G');
  chk('J32', '标准局手牌 4 张（不是征途的 5）', handCount() === 4, '手牌 ' + handCount() + ' 张');
  chk('J33', '标准局牌库不是 8', deckNum() > 8, '牌库 ' + deckNum());
  chk('J44', '回到标准局：节奏系数复位为 1', (w.ui.pace || 1) === 1, 'pace=' + w.ui.pace);
  chk('J34', '标准局军备柱恢复（对照组）', vis(d.getElementById('armdock')),
    'display=' + w.getComputedStyle(d.getElementById('armdock')).display);
  // ⭐ 2026-11-19：disarm 必须撤回注入的征途卡——旧版只清钩子，图鉴从 115 涨到 143。
  var stdCardIds = Object.keys(w.MUF.CARD || {});
  var leaked = stdCardIds.filter(id => /-X0\d$/.test(id) || /^DM-/.test(id));
  chk('J41', '标准局卡池不含征途专属卡（disarm 已撤回）', leaked.length === 0,
    '泄漏 ' + leaked.length + (leaked.length ? '：' + leaked.slice(0, 4).join(',') : ''));
  chk('J42', '标准局常规卡池回到 103 张', stdCardIds.length === 103, '卡池 ' + stdCardIds.length);
} catch (e) {
  chk('J31', '标准模式不被污染', false, '抛错：' + e.message);
}

const bad = out.filter(o => !o.ok);
console.log('\n' + '='.repeat(56));
console.log(bad.length ? `❌ ${bad.length} / ${out.length} 条不达标：` + bad.map(b => b.id).join(' ')
  : `✅ 全部通过（${out.length} 条）`);
process.exit(bad.length ? 1 : 0);
