/* ============================================================================
 * ui_test.js —— UI 无头测试 **v2（jsdom 版）**
 * ----------------------------------------------------------------------------
 * 用法：  node ui_test.js            （跑全部闸门）
 *         node ui_test.js 60         （"局数"参数保留；引擎驱动层落地后启用）
 * 退出码：0 = 全绿；1 = 有失败；2 = 环境问题（缺 jsdom）
 *
 * ⭐ 为什么从「手写 DOM 桩」换成 jsdom（2026-10-15）：
 *   旧宿主（双列对位桌面）的界面只用 `getElementById` + `appendChild`，所以手写桩够用。
 *   **新的横版宿主大量使用 `innerHTML = '<div class="cc">…</div>'` 再用
 *   `querySelector('.lane[data-lane="3"] .slotm.mine .cc')` 回查** ——
 *   手写桩的 `innerHTML` 只存字符串、**不解析成子节点**，于是：
 *     ① 所有"由 innerHTML 生成的卡面"在桩里**根本不存在** → 分区不变量、卡面断言全盲；
 *     ② 桩没有 `querySelector` → 界面脚本第一句 `$()` 就抛异常（实测：
 *        `❌ 界面脚本执行失败：document.querySelector is not a function`）。
 *   ⇒ 要"真的能测"，就必须有**真 DOM**。jsdom 已在托管 node 工作区里，不新增下载。
 *   ⚠️ 手写桩时代的两条铁律**继续成立**（它们是真浏览器的行为，与用哪个 DOM 无关）：
 *     · **没声明的 id 就是 null**（不兜底 —— 兜底会吃掉信号）；
 *     · **内联脚本按序执行、且不许有外链**（旧教训：外链 404 → 全站按钮静默失效）。
 *   ⚠️ 本版**不再模拟 `getElementById` 的宽容度**：jsdom 就是按规范行事，正是我们想要的。
 *
 * 📌 尚未迁移的旧断言（原 ui_test.js v1 的 300 局驱动，见
 *    `.workbuddy/tmp/backup_ui_test_pre_horizontal/ui_test.js` 与
 *    `MUF-D2-接口测绘-v1.md` §3）——**等引擎驱动层落地后按新 DOM 重写**：
 *      · 300 局随机驱动（`ui.attackers` / `confirmAttack()` / `confirmTargets()`）
 *      · 分区不变量（各分区 children 数 == 引擎数量）← 现在只能查 DOM 自洽性
 *      · 状态签名判卡死（`boardSig`）· `#dialogArea select[data-a]` 解析
 * ========================================================================== */
'use strict';
const fs = require('fs'), path = require('path');

// ---------- 0. 载入 jsdom（统一走 jsdom_loader.js，错误信息里带修复命令） ----------
let JSDOM_PKG = null;
try {
  JSDOM_PKG = require('./jsdom_loader');
} catch (e) {
  console.error('❌ ' + e.message);
  process.exit(2);
}
const { JSDOM, VirtualConsole } = JSDOM_PKG;

const ROOT = __dirname;
const HTML_PATH = path.join(ROOT, 'demo', 'index.html');
const html = fs.readFileSync(HTML_PATH, 'utf8');

// ---------- 1. 静态闸（读文本即可，不必起 DOM） ----------
let fails = [], warns = [];
function fail(msg) { fails.push(msg); }
function warn(msg) { warns.push(msg); }

// ① 自包含：不许有任何外链脚本
const externals = [...html.matchAll(/<script[^>]*\bsrc\s*=\s*"([^"]+)"/g)].map(m => m[1]);
if (externals.length) {
  fail('demo/index.html 依赖外部脚本：' + externals.join('、')
    + '（单独打开 / 单文件预览会 404 → 按钮全部点不动。修复：python sync_demo.py）');
}

// ② 内联脚本分段：应有「内核若干段 + 界面 1 段」
const inline = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
if (inline.length < 2) fail('内联脚本只有 ' + inline.length + ' 段（应 ≥2：内核 + 界面）');

// ③ 三段 SYNC 标记块必须在（由 sync_demo.py 维护）
['data/slice_v1.js', 'core/engine.js', 'core/ai.js', 'data/precons_v1.js'].forEach(p => {
  if (html.indexOf('/*=== SYNC ' + p + ' ===*/') < 0) fail('缺少 SYNC 标记块：' + p + '（修复：python sync_demo.py）');
});

// ④ 玩家可见文案不得出现「拍 N」（只扫 HTML 正文；跳过 <script>/<style> 与开发开关的属性）
const noScript = html.replace(/<script[\s\S]*?<\/script>/g, '').replace(/<style[\s\S]*?<\/style>/g, '')
  .replace(/data-beat-label="[^"]*"/g, '');
const visibleHit = [...noScript.matchAll(/>([^<>]{0,60}拍\s*[0-9][^<>]{0,60})</g)].map(m => m[1].trim());
if (visibleHit.length) warn('玩家可见文本里出现「拍 N」：' + JSON.stringify(visibleHit.slice(0, 5)));

// ⑤ ⭐ 产物新鲜度前置：demo 的界面块必须与 ui/ui_v2.js 一致。
//    ⚠️ 2026-11-03 真实事故：某次做反证时把 `setAttackLane()` 里的 `ui.attackers[uid] = lane;` 注释掉，
//    反证完**只还原了 ui_v2.js、没还原 demo**，坏 UI 被提交 ⇒ 本闸门空转 4001 步报红，
//    而且看起来像"引擎/规则坏了"。**测过期产物的闸门 = 假绿/假红，结果不可信。**
//    这里做的是**粗比对**（美术统一打码，不查图片名改动）；精确比对在
//    `splice_ui_v2.py --check` / `sync_demo.py --check`（按 `_art_index.json` 的 sha 反查）。
(function uiFreshness() {
  const srcPath = path.join(ROOT, 'ui', 'ui_v2.js');
  if (!fs.existsSync(srcPath)) return;            // 没有源（发布包只带 dist）就跳过
  const mask = t => t.replace(/\r\n?/g, '\n')
    .replace(/data:image\/[a-z]+;base64,[A-Za-z0-9+/=]+/g, '@@ART@@')
    .replace(/art(?:-anchor|-cand)?\/[A-Za-z0-9_.\-/]+?\.jpg/g, '@@ART@@');
  const blocks = [...html.matchAll(/<script>([\s\S]*?)<\/script>/g)].map(m => m[1]);
  const uiBlock = blocks.slice().reverse()
    .find(b => b.indexOf('/*=== SYNC ') < 0 && b.indexOf('兼容垫片') < 0);
  if (!uiBlock) { fail('demo/index.html 里找不到界面脚本块（结构被破坏）'); return; }
  if (mask(uiBlock).trim() !== mask(fs.readFileSync(srcPath, 'utf8')).trim()) {
    fail('demo/index.html 的界面块与 ui/ui_v2.js 不一致 —— 本闸门测的是**过期产物**，结果不可信。'
      + '修复：python tools/muf-engine/splice_ui_v2.py → sync_demo.py → inline_art.py（顺序固定）');
  }
})();

// ---------- 2. 起 DOM，真跑起来 ----------
const errors = [];
const vc = new VirtualConsole();
vc.on('jsdomError', e => errors.push('jsdomError: ' + (e.message || String(e))));
vc.on('error', (...a) => errors.push('console.error: ' + a.join(' ')));

let dom;
try {
  dom = new JSDOM(html, {
    runScripts: 'dangerously',
    pretendToBeVisual: true,
    url: 'file://' + HTML_PATH.replace(/\\/g, '/') + '?play=1',
    virtualConsole: vc,
  });
} catch (e) {
  fail('界面脚本执行失败：' + e.message);
}
const w = dom && dom.window, d = w && w.document;

// 闸门 A · 内核三件套齐（跑完内联脚本后必须都在）
if (d) {
  ['MUF', 'MUF_AI', 'MUF_DATA'].forEach(k => {
    if (!w[k]) fail('内联脚本跑完后 window.' + k + ' 缺失 —— demo 不是自包含的 / 脚本没跑完');
  });
}

// 闸门 B · 骨架 id 齐（清单来自 MUF-横版界面规格-v1.md §1；缺一个就是"界面会崩")
const REQ_IDS = [
  // 顶栏 / 菜单
  /* ⭐ 2026-11-24 菜单精简：coachMenuBtn / resetViewBtn 已按用户裁决删除，从 REQ_IDS 移除 */
  'menuBtn', 'menuPop', 'restartBtn', 'turnPill',
  // 城邦 / 军营 / 战场
  'myGate', 'myHp', 'myTally', 'foeTally', 'myBench', 'foeBench', 'battle', 'stackZone', 'seal',
  // 底部
  'guide', 'armdock', 'hand', 'pips', 'mainBtn', 'mainBtnText', 'deckInfo',
  // 详情 / 演出
  'overlay', 'dcard', 'toast', 'phaseBanner',
  // 三个全屏层
  'titleScreen', 'skipCoachBtn',
  'coachScreen', 'coachTag', 'coachTitle', 'coachBody', 'coachDots', 'coachSkip', 'coachNext',
  'endScreen', 'endWord', 'endSub', 'endStats', 'endAgain', 'endHome', 'endDevTag',
];
const missingIds = d ? REQ_IDS.filter(id => !d.getElementById(id)) : [];
if (missingIds.length) fail('骨架缺 id：' + missingIds.join('、'));

// 闸门 C · 结构：五轨 + 七个龛 ×2
if (d) {
  const lanes = d.querySelectorAll('.lane').length;
  const niches = d.querySelectorAll('.niche').length;
  if (lanes !== 5) fail('战场应是 5 条轨道，实际 ' + lanes);
  if (niches !== 14) fail('两个军营应各有 7 个龛（共 14），实际 ' + niches);
  for (let i = 1; i <= 5; i++) if (!d.querySelector('.lane[data-lane="' + i + '"]')) fail('缺第 ' + i + ' 轨');
  for (let i = 1; i <= 7; i++) if (!d.querySelector('#myBench .niche[data-niche="' + i + '"]')) fail('我方军营缺第 ' + i + ' 龛');
}

// 闸门 D · 数据契约（引擎数据层必须真的可读，且条数对得上）
if (d && w.MUF_DATA) {
  const M = w.MUF_DATA;
  const n = { cards: (M.cards || []).length, commanders: (M.commanders || []).length, armaments: (M.armaments || []).length };
  if (n.cards !== 103) fail('MUF_DATA.cards 应为 103，实际 ' + n.cards);
  if (n.commanders !== 12) fail('MUF_DATA.commanders 应为 12，实际 ' + n.commanders);
  if (n.armaments !== 12) fail('MUF_DATA.armaments 应为 12，实际 ' + n.armaments);
}

// 闸门 E · 渲染自洽：不得渲染出 null / undefined；关键读数不得为空
if (d) {
  ['hand', 'stackZone', 'armdock', 'guide', 'mainBtn', 'deckInfo', 'turnPill', 'myBench', 'battle'].forEach(id => {
    const el = d.getElementById(id);
    if (!el) return;
    const s = el.innerHTML + '|' + el.textContent;
    if (/null|undefined/.test(s)) fail('#' + id + ' 渲染出了 null / undefined');
    if (id !== 'battle' && id !== 'stackZone' && id !== 'myBench' && el.textContent.trim() === '') {
      fail('#' + id + ' 渲染为空（卡面/读数应有内容）');
    }
  });
  // ⭐ 分区不变量（2026-10-15 按新 DOM 重写）：**DOM 必须与引擎状态一一对应**
  //    （旧 v1 判据是"各分区 children 数 == 引擎数量"；新宿主用五轨 + 龛，改为按容器分别数）
  if (w.G) {
    const g = w.G, a = g.players[g.human], b = g.players[1 - g.human];
    const hc = d.querySelectorAll('#hand .hc').length;
    if (hc !== a.hand.length) fail('手牌区渲染 ' + hc + ' 张，引擎手牌 ' + a.hand.length + ' 张');
    if (a.hand.length < 4) fail('开局手牌应 ≥4 张，实际 ' + a.hand.length);
    const ccAll = d.querySelectorAll('.cc').length;
    const bc = x => w.MUF.benchCount(x);          // 军营是定长 7 槽 ⇒ 数量要用 benchCount
    const fc = x => w.MUF.fieldCount(x);          // 战场是定长 5 槽 ⇒ 同理
    const units = bc(a) + fc(a) + bc(b) + fc(b);
    if (ccAll !== units) fail('卡面（.cc）共 ' + ccAll + ' 张，引擎场上单位 ' + units + ' 个');
    const myB = d.querySelectorAll('#myBench .cc').length, foeB = d.querySelectorAll('#foeBench .cc').length;
    if (myB !== bc(a)) fail('我方军营渲染 ' + myB + '，引擎 ' + bc(a));
    if (foeB !== bc(b)) fail('敌方军营渲染 ' + foeB + '，引擎 ' + bc(b));
    const laneCards = d.querySelectorAll('.lane .cc').length;
    const field = fc(a) + fc(b);
    if (laneCards !== field) fail('五轨渲染 ' + laneCards + ' 张，引擎战场 ' + field + ' 张');
  } else {
    fail('window.G 不存在 —— 界面没有被引擎接管（还是演示层？）');
  }
}

// 闸门 F · 冒烟：103 张卡全部走一遍卡牌详情（这是最容易暴露"字段缺失"的地方）
let smoke = 0;
if (d && w.MUF_DATA) {
  const ids = w.MUF_DATA.cards.map(c => c.id);
  for (const id of ids) {
    try { w.openDetail(id); } catch (e) { fail('openDetail(' + id + ') 抛错：' + e.message); break; }
    const card = d.getElementById('dcard');
    if (!card || !card.innerHTML) { fail('openDetail(' + id + ') 后 #dcard 为空'); break; }
    smoke++;
  }
  try { w.closeDetail(); } catch (e) { fail('closeDetail() 抛错：' + e.message); }
  // 军备牌详情（沙河 3 档）
  [1, 2, 3].forEach(t => { try { w.openArmDetail(t); } catch (e) { fail('openArmDetail(' + t + ') 抛错：' + e.message); } });
}

// 闸门 G · 运行期异常
if (errors.length) errors.slice(0, 5).forEach(e => fail('运行期异常：' + e));

// 闸门 H · ⭐ **能打完一局**（本阶段里程碑判据）+ ⭐ **每一步都查「DOM ↔ 引擎」一致性**
//   ⚠️ 为什么必须**每步**查：只查最终态会漏掉"中间某一步画错了、后面又被覆盖回去"的残影；
//      而"战场显示着已经回营的单位"这类 bug 正是**只在特定中间态出现**（用户实测报过）。
//   做法：像玩家一样只点两个东西 —— 开局按钮（#opk）与单主按钮（#mainBtn）。
function domVsEngine() {
  const g = w.G; if (!g) return ['window.G 缺失'];
  const a = g.players[g.human], b = g.players[1 - g.human];
  const cnt = s => d.querySelectorAll(s).length;
  const uids = s => [...d.querySelectorAll(s)].map(e => +e.getAttribute('data-uid'));
  const bad = [];
  const pd = g.pending;
  const draftOK = !!(pd && (pd.type === 'attack' || pd.type === 'block'));

  // ① uid 级唯一性 —— **这条是"两地重复"的唯一有效判据**
  //    （按容器数量守恒抓不到：军营 1==1 ✓、战场排除 ghost 后也 ✓，用户却看到两张卡）
  const seen = {};
  [...d.querySelectorAll('[data-uid]')].forEach(e => {
    if (e.closest && e.closest('#dcard')) return;        // 详情弹窗里的不算
    const id = e.getAttribute('data-uid');
    seen[id] = (seen[id] || 0) + 1;
  });
  Object.keys(seen).forEach(id => {
    if (seen[id] > 1) bad.push('单位 uid ' + id + ' 在屏幕上出现了 ' + seen[id] + ' 次（**只能 1 次**：在战场就不在军营）');
  });

  // ② 与"位置表"无关的独立判据：位置合法性 + 总量守恒
  const myB = uids('#myBench .cc'), foeB = uids('#foeBench .cc');
  const myF = uids('.lane .slotm.mine .cc:not(.ghost)'), foeF = uids('.lane .slotm.foe .cc');
  const myFAll = uids('.lane .slotm.mine .cc');          // ⚠️ 总量守恒要**连草稿一起算**（草稿只是"提前搬位"，没凭空增减）
  const myBS = new Set(w.MUF.benchUnits(a).map(u => u.uid)), myFS = new Set(w.MUF.fieldUnits(a).map(u => u.uid));
  const foeBS = new Set(w.MUF.benchUnits(b).map(u => u.uid)), foeFS = new Set(w.MUF.fieldUnits(b).map(u => u.uid));
  myB.forEach(id => { if (!myBS.has(id)) bad.push('我方军营出现了**不在军营**的单位 uid ' + id); });
  foeB.forEach(id => { if (!foeBS.has(id)) bad.push('敌方军营出现了**不在军营**的单位 uid ' + id); });
  myF.forEach(id => { if (!myFS.has(id)) bad.push('我方战场（非草稿）出现了**不在战场**的单位 uid ' + id); });
  foeF.forEach(id => { if (!foeFS.has(id)) bad.push('敌方战场出现了**不在战场**的单位 uid ' + id); });
  if (myB.length + myFAll.length !== myBS.size + myFS.size) {
    bad.push('我方 军营+战场 DOM ' + (myB.length + myFAll.length) + ' ≠ 引擎 ' + (myBS.size + myFS.size));
  }
  if (foeB.length + foeF.length !== foeBS.size + foeFS.size) {
    bad.push('敌方 军营+战场 DOM ' + (foeB.length + foeF.length) + ' ≠ 引擎 ' + (foeBS.size + foeFS.size));
  }
  if (cnt('#hand .hc') !== a.hand.length) bad.push('手牌 DOM ' + cnt('#hand .hc') + ' ≠ 引擎 ' + a.hand.length);

  // ③ 残影判据：草稿卡**只允许**出现在「拍 3 摆人 / 拍 5 配格挡」这两个窗口。
  const ghosts = cnt('.lane .cc.ghost');
  if (ghosts > 0 && !draftOK) {
    bad.push('战场上有 ' + ghosts + ' 张**草稿残影**，但当前不是摆人/格挡窗口（pending=' + JSON.stringify(pd && pd.type) + '）');
  }

  // ⑤ 状态光一致性（2026-10-16 加）：lead-mine / lead-foe 必须与"这条轨上有哪些单位"对得上
  //    （这类"看的信号"坏了不会有不变量报警 —— 和信息面板同理，必须显式断言）
  [...d.querySelectorAll('.lane')].forEach(function (ln, idx) {
    const mine = ln.querySelectorAll('.slotm.mine .cc').length;
    const foe = ln.querySelectorAll('.slotm.foe .cc').length;
    const lm = ln.classList.contains('lead-mine'), lf = ln.classList.contains('lead-foe');
    if (lm && (foe > 0 || mine === 0)) bad.push('第' + (idx + 1) + '轨状态光错：标了「我方领先」但敌 ' + foe + ' / 我 ' + mine);
    if (lf && (mine > 0 || foe === 0)) bad.push('第' + (idx + 1) + '轨状态光错：标了「敌方领先」但我 ' + mine + ' / 敌 ' + foe);
    if (!lm && !lf && ((mine > 0) !== (foe > 0))) bad.push('第' + (idx + 1) + '轨状态光缺：只有一方（我 ' + mine + ' / 敌 ' + foe + '）却无光');
  });

  // ⑦ 能量护栏（2026-10-17）：普通对局能量绝不允许被写坏（教学期才允许"管够"）
  if (a.energy > 20) bad.push('能量异常：' + a.energy + '（普通对局不该出现教学期的"管够"值）');
  // ⑥ 拍 3 确认按钮动态化（C+，2026-10-16）：「确认出击」⇒ 有候选；「取消进攻」⇒ 无候选（与引擎 attackCandidates 同源）
  if (pd && pd.type === 'attack') {
    const bt = (d.getElementById('mainBtnText') || {}).textContent;
    const nc = w.MUF.attackCandidates(a).length;
    if (bt === '确认出击' && nc === 0) bad.push('拍 3 显示「确认出击」但没有可出击单位（' + nc + '）');
    if (bt === '取消进攻' && nc > 0) bad.push('拍 3 显示「取消进攻」但存在可出击单位（' + nc + '）');
  }

  // ④ 法术栈可见性（2026-10-16 加）：引擎栈里有 N 张，界面就必须画出 N 张，且整体要高亮
  const stackN = (g.stack || []).length;
  const stackDom = cnt('#stackZone .stackicon');   // 方案 C：栈条目图标化（2026-10-21）
  if (stackN !== stackDom) bad.push('法术栈 DOM ' + stackDom + ' ≠ 引擎 ' + stackN + '（看不到栈上有什么法术）');
  if (stackN > 0 && !(d.getElementById('stackZone') || {}).classList.contains('hot')) {
    bad.push('法术栈非空但界面没有高亮（#stackZone 缺 .hot）');
  }
  return bad;
}
// ⭐ 2026-10-24：起手换牌改成面板后，面板只在"牌桌可见"时弹出（标题屏挡着不弹）。
//   而 H 之前靠"启动时的背景局"驱动，标题屏一直开着 ⇒ 面板不出现 ⇒ 0 步卡死。
//   这里先像玩家一样真的开一局（startMatch 内部会关掉标题屏并推进一帧）。
w.startMatch();

let plays = 0, endTurn = -1, endWin = null, ghost = null;
try {
  for (let i = 0; i < 3000; i++) {
    if (!w.G || w.G.winner !== null) break;
    const b4 = domVsEngine();
    if (b4.length) { ghost = '第 ' + plays + ' 步【动作前】：' + b4.join('；'); break; }
    const opBtn = d.getElementById('opk');
    if (opBtn && opBtn.onclick) { opBtn.onclick(); plays++; continue; }
    // ⭐ 2026-10-24：开局检索改为玩家可选 —— 面板里点第一张再确认（真玩家路径）
    const pk = d.getElementById('cmdPick');
    if (pk && pk.classList.contains('open')) {
      const c0 = d.querySelector('#pkRow .pk-card');
      const ok = d.getElementById('pkOk');
      if (c0) c0.click();
      if (ok && !ok.disabled && ok.onclick) { ok.onclick(); plays++; continue; }
    }
    const mb = d.getElementById('mainBtn');
    if (!mb || mb.disabled || !mb.onclick) break;
    mb.onclick(); plays++;
    const af = domVsEngine();
    if (af.length) {
      ghost = '第 ' + plays + ' 步【动作后，pending=' + JSON.stringify(w.G.pending && w.G.pending.type) + '】：' + af.join('；');
      break;
    }
  }
  if (w.G) { endTurn = w.G.turn; endWin = w.G.winner; }
} catch (e) { fail('跑一整局时抛错：' + e.message); }
if (ghost) fail('【DOM 残影】画面与引擎状态不一致 —— ' + ghost);
// ⚠️ H 的判据必须在**闸门 I 重启对局之前**结掉（I 会 startMatch，之后再看 w.G.winner 就串了）
if (w.G && w.G.winner === null) fail('点了 ' + plays + ' 步仍未分出胜负（可能卡死在某个 pending）');
if (w.G && w.G.winner !== null) {
  const es0 = d.getElementById('endScreen');
  if (!es0 || !/open/.test(es0.className)) fail('已分胜负但结算屏没弹出');
  // ⭐ 2026-10-19：确定性草稿清理断言（反证 BC 的判据）
  //   做法：手动塞一个"草稿进攻者"，把 pending 清空，再 render。
  //   正确实现：renderAll 发现不在 attack 窗口 → 清空 ui.attackers → 不出现 ghost
  //   错误实现（draftActive 恒真）：attackers 留着 → layout 把它抬到空轨 → 出现 .ghost
  {
    const a0 = w.G.players[w.G.human];
    const us = w.MUF.benchUnits(a0);
    const used = {};
    w.MUF.fieldUnits(a0).forEach(u => { const sl = w.MUF.fieldSlotOf(a0, u); if (sl >= 0) used[sl] = 1; });
    let lane = -1;
    for (let i = 0; i < 5; i++) if (!used[i]) { lane = i; break; }
    if (us[0] && lane >= 0) {
      w.G.pending = null;
      w.ui.attackers = {};
      w.ui.attackers[us[0].uid] = lane;
      w.render();
      const gLeft = d.querySelectorAll('.ghost').length;
      if (gLeft) fail('非草稿窗口仍残留草稿残影 ' + gLeft + ' 个（草稿态没按窗口清）');
    }
  }
}

// 闸门 I · ⭐⭐ **模拟"真玩家"打完一局**（出牌 · 宣布进攻 · **拖到轨上阵** · **拖到来袭者配对格挡**）
//   每一步都查 DOM ↔ 引擎一致性。
//   ⚠️ 为什么闸门 H 不够：H 只点主按钮 ⇒ 从不走「拖拽 / 选格位」这条路径 ⇒
//      `ui.attackers` / `ui.pairs` 这类**草稿态**永远不被写入 ⇒ 与草稿有关的残影
//      （例：打完一场后草稿没清，战场一直显示已回营的单位）**H 根本踩不到**。
function dtFake() { return { setData() { }, getData() { return ''; }, effectAllowed: '' }; }
function evFake() { return { preventDefault() { }, stopPropagation() { } }; }
function dragEl(src, dst) {
  if (!src || !src.ondragstart) return false;
  src.ondragstart({ dataTransfer: dtFake() });
  if (!dst || !dst.ondrop) { if (src.ondragend) src.ondragend(); return false; }
  dst.ondrop(evFake());
  if (src.ondragend) src.ondragend();
  return true;
}
let iSteps = 0, iViol = null, iActs = { play: 0, attack: 0, laneDrag: 0, pairDrag: 0, main: 0 }, iChances = { block: 0 };
let iActsSummary = null, iChancesSummary = null;
try {
  w.CFG.seed = 99; w.startMatch();                 // 换一局，重跑交互路径
  for (let i = 0; i < 4000; i++) {
    const g = w.G; if (!g || g.winner !== null) break;
    const v0 = domVsEngine();
    if (v0.length) { iViol = '第 ' + iSteps + ' 步【动作前】：' + v0.join('；'); break; }
    const pd = g.pending, p = g.players[g.human];
    // ⭐ 2026-10-19：二选一弹窗（MZ-14 / CC-03）自动替人类点第一个选项（否则会卡死闸门 I）
    if (g.pendingChoice && g.pendingChoice.owner === g.human) {
      const ob = d.querySelector('#cpOpts button');
      if (ob) { ob.click(); iSteps++; continue; }
    }
    if (pd && pd.type === 'block' && w.MUF.benchUnits(p).length) iChances.block++;
    let acted = false;
    const opB = d.getElementById('opk');
    if (opB && opB.onclick) { opB.onclick(); acted = true; }
    if (!acted) {
      const pk = d.getElementById('cmdPick');
      if (pk && pk.classList.contains('open')) {
        const c0 = d.querySelector('#pkRow .pk-card');
        const ok = d.getElementById('pkOk');
        if (c0) c0.click();
        if (ok && !ok.disabled && ok.onclick) { ok.onclick(); acted = true; iSteps++; }
      }
    }
    if (!acted && pd && pd.type === 'attack' && Object.keys(w.ui.attackers || {}).length === 0) {
      const u = w.MUF.benchUnits(p)[0];
      const src = u && d.querySelector('#myBench .niche[data-niche="' + (w.MUF.benchSlotOf(p, u) + 1) + '"] .cc');
      if (dragEl(src, d.querySelector('.lane[data-lane="3"]'))) { iActs.laneDrag++; acted = true; }
    }
    if (!acted && pd && pd.type === 'block' && Object.keys(w.ui.pairs || {}).length === 0) {
      const att = g.players[1 - g.human];
      const li = att.field.findIndex(Boolean);
      const foe = li >= 0 ? d.querySelector('.lane[data-lane="' + (li + 1) + '"] .slotm.foe .cc') : null;
      const me2 = w.MUF.benchUnits(p)[0];
      const src2 = me2 && d.querySelector('#myBench .niche[data-niche="' + (w.MUF.benchSlotOf(p, me2) + 1) + '"] .cc');
      if (dragEl(src2, foe)) { iActs.pairDrag++; acted = true; }
    }
    if (!acted && pd && pd.type === 'action') {
      const ok = p.hand.filter(c => w.MUF.canPlay(g, p, c) && !w.MUF.needTargets(c.def.id) && c.def.type === '单位');
      if (ok.length) {
        const el = d.querySelector('#hand .hc[data-uid="' + ok[0].uid + '"]');
        const n = d.querySelector('#myBench .niche');
        if (el && el.onclick) { el.onclick(evFake()); if (n && n.onclick) n.onclick(); iActs.play++; acted = true; }
      }
    }
    if (!acted) {
      const ga = d.getElementById('goAtk');
      if (ga && ga.onclick && w.MUF.benchUnits(p).length > 0) { ga.onclick(); iActs.attack++; acted = true; }
    }
    if (!acted) {
      const mb = d.getElementById('mainBtn');
      if (!mb || mb.disabled || !mb.onclick) break;
      mb.onclick(); iActs.main++;
    }
    iSteps++;
    const v1 = domVsEngine();
    if (v1.length) {
      iViol = '第 ' + iSteps + ' 步【动作后，pending=' + JSON.stringify(w.G && w.G.pending && w.G.pending.type) + '】：' + v1.join('；');
      break;
    }
  }
} catch (e) { iViol = '抛错：' + e.message; }
// ⭐ 两条"路径是否真的通"的断言（2026-10-15 加）：
//   残影类 bug 靠不变量抓；而"点了没反应 / 拖了没生效"这类**静默失效**不变量看不见
//   （状态一直自洽，只是永远走不到结局）⇒ 必须额外断言「**能走完**」与「**每条路径都真的用过**」。
if (!iViol) {
  const g2 = w.G;
  if (g2 && g2.winner === null) iViol = '交互路径 ' + iSteps + ' 步后仍未分出胜负 —— 某条交互路径可能失效（出牌 / 拖上阵 / 配对 / 确认）';
  else if (iActs.laneDrag === 0) iViol = '整局从未成功执行"拖到轨上阵"（拖拽路径失效？）';
  else if (iActs.pairDrag === 0 && iChances.block > 0) iViol = '整局有 ' + iChances.block + ' 次格挡机会却从未成功"拖到来袭者配对"（拖放落点失效？）';
}
if (iViol) fail('【DOM 残影 · 交互路径】' + iViol);
iActsSummary = iActs; iChancesSummary = iChances;

// 闸门 J · 信息面板（2026-10-15 加）：战报抽屉 / 对手手背 / 弃牌堆 / 牌库读数
//   ⚠️ 这些是"看得见的信息"，坏了不会有任何不变量报警 ⇒ 必须显式断言"真的渲染且不含占位词"
try {
  const opps = d.getElementById('oppRail'), piles = d.querySelector('.piles');
  if (!opps) fail('【信息面板】对手手牌边栏（#oppRail）没有渲染');
  else if (!opps.querySelector('.cnt') || /undefined|null/.test(opps.textContent)) fail('【信息面板】对手手牌边栏张数异常：「' + opps.textContent.trim() + '」');
  const cmdU = (w.G && w.G.players[w.G.human].cmd) ? w.G.players[w.G.human].cmd.unit : null;
  if (cmdU) {
    const cp = d.querySelector('#myBench .cmdprog');
    if (!cp) fail('【信息面板】统帅在场却没有升级进度条（.cmdprog）');
    else if (!/Lv\d/.test(cp.textContent)) fail('【信息面板】统帅进度条内容异常：「' + cp.textContent.trim() + '」');
  }
  if (!piles) fail('【信息面板】弃牌堆读数（.piles）没有渲染');
  else if (!/我方/.test(piles.textContent) || !/敌方/.test(piles.textContent)) fail('【信息面板】弃牌堆读数不完整：「' + piles.textContent.trim() + '」');
  const di2 = d.getElementById('deckInfo');
  if (!di2 || !/敌方/.test(di2.textContent)) fail('【信息面板】牌库读数没含对手：「' + (di2 ? di2.textContent.trim() : '无元素') + '」');
  const hw = d.querySelector('.handwrap .cap');
  if (!hw || !/手 牌/.test(hw.textContent)) fail('【信息面板】手牌区标签缺失或异常：「' + (hw ? hw.textContent.trim() : '无元素') + '」');
  const al = d.querySelector('#battle .arealabel');
  if (!al || !/战 场/.test(al.textContent)) fail('【信息面板】战场区标签缺失：「' + (al ? al.textContent.trim() : '无元素') + '」');

  const vs = d.getElementById('verstamp');
  if (!vs) fail('【信息面板】版本戳 #verstamp 没有渲染');
  // ⭐ 2026-10-24 S1-2：宿主是 demo（未经 build.py 注入），合法内容只有两种：
  //   ① 注入了真版本戳 → 「版本 v0.1.0-alpha.1 · 日期 · sha」
  //   ② 未注入（开发构建）→ 「版本 开发版 · 未注入版本戳」（诚实说明，不再冒充 DEV 发布态）
  //   发布版必须走 ①，由 probe_ux U11 在 dist 上单独把关。
  else if (!/版本 (v\d+\.\d+\.\d+|开发版)/.test(vs.textContent.trim())) fail('【信息面板】版本戳内容异常：「' + vs.textContent.trim() + '」');
  if (typeof w.toggleDrawer !== 'function') fail('【信息面板】战报抽屉入口 toggleDrawer 不存在');
  else {
    w.toggleDrawer(true);
    const db = d.getElementById('logBody');
    if (!db) fail('【信息面板】抽屉打开后没有 logBody');
    else if (/undefined/.test(db.textContent)) fail('【信息面板】战报内容含 undefined');
    w.toggleDrawer(false);
  }
} catch (e) { fail('【信息面板】检查时抛错：' + e.message); }

// 闸门 J · 草稿窗口清空（2026-10-19 加：反证 BC 的**确定性**判据）
//   做法：造一个场内单位 → 手动塞进 ui.attackers → 把 pending 清空 → render()
//   正确实现：syncDrafts 发现不在 attack 窗口 ⇒ 清空 attackers ⇒ 不出现 .ghost
//   错误实现（draftActive 恒真）：attackers 留着 ⇒ layout 把它抬上空轨 ⇒ 出现 .ghost
try {
  {
    w.startMatch(true);                                  // 新开一局（不看开局动画）
    w.G.opening = null;
    const p0 = w.G.players[w.G.human];
    w.G.pending = { type: 'action' };
    w.G.active = w.G.human; w.G.token = 0; p0.energy = 99;
    const inst = { uid: 900001, def: w.MUF.CARD['SD-01'], cardId: 'SD-01', owner: p0.idx, kind: 'unit' };
    p0.hand.push(inst);
    w.MUF.humanPlayAI(w.G, p0, inst, []);
    const bu = w.MUF.benchUnits(p0).slice(-1)[0];
    if (bu) {
      const used = {};
      w.MUF.fieldUnits(p0).forEach(u => { const sl = w.MUF.fieldSlotOf(p0, u); if (sl >= 0) used[sl] = 1; });
      let lane = -1;
      for (let i = 0; i < 5; i++) if (!used[i]) { lane = i; break; }
      if (lane >= 0) {
        w.G.pending = null;
        w.ui.attackers = {};
        w.ui.attackers[bu.uid] = lane;
        w.render();
        const gLeft = d.querySelectorAll('.ghost').length;
        if (gLeft) fail('【草稿清理】非草稿窗口仍残留 ghost ' + gLeft + ' 个（draftActive 没按窗口判断）');
        else console.log('  草稿清理     : ✅ 非草稿窗口 ghost = 0');
      }
    }
  }
} catch (e) { fail('【草稿清理】检查时抛错：' + e.message); }

// ---------- 2.5 演出事件分组契约（fxBuildGroups）----------
try {
  const fxg = w.fxBuildGroups;
  if (typeof fxg !== 'function') fail('【分组】fxBuildGroups 未暴露到 window，无法验证');
  else {
    const fxFail0 = fails.length;
    /* ① 同一 pairSeq 的 strike + hurt 必须聚成**一个** clash 组（组内同时播）。 */
    const a = fxg([
      { t: 'strike', atk: 1, def: 2, n: 3, phase: 'normal', pairSeq: 7 },
      { t: 'strike', atk: 2, def: 1, n: 3, phase: 'normal', pairSeq: 7 },
      { t: 'hurt', uid: 2, by: 1, n: 3, pairSeq: 7 },
      { t: 'hurt', uid: 1, by: 2, n: 3, pairSeq: 7 }
    ]);
    if (!(a.length === 1 && a[0].kind === 'clash' && a[0].hurts.length === 2)) {
      fail('【分组】同编号对撞未聚合：' + JSON.stringify(a.map(g => g.kind + ':' + (g.hurts || []).length)));
    }
    /* ② 无编号伤害（法术/亡语/buff 扣血，pairSeq=0 或 undefined）**不得**并入对撞组。
     *    ⛔ 2026-11-25 P1：旧条件 `pairSeq === seq || !pairSeq` 会把它们收进当前对撞组，
     *    导致法术伤害与不相干的对撞同时播、冲撞指向错的人。 */
    const b = fxg([
      { t: 'strike', atk: 1, def: 2, n: 3, phase: 'normal', pairSeq: 7 },
      { t: 'hurt', uid: 2, by: 1, n: 3, pairSeq: 7 },
      { t: 'hurt', uid: 9, by: 99, n: 2, pairSeq: 0 }
    ]);
    if (!(b.length === 2 && b[0].kind === 'clash' && b[0].hurts.length === 1
      && b[1].kind === 'hits' && b[1].hurts[0].uid === 9)) {
      fail('【分组】无编号伤害被并进对撞组（P1 回归）：'
        + JSON.stringify(b.map(g => g.kind + ':' + (g.hurts || []).map(h => h.uid).join('/'))));
    }
    /* ③ 无 pairSeq 字段的 hurt（buff 扣血走的是 engine.js:175，不带 pairSeq）同样不得并入。 */
    const c = fxg([
      { t: 'strike', atk: 1, def: 2, n: 3, phase: 'normal', pairSeq: 3 },
      { t: 'hurt', uid: 2, by: 1, n: 3, pairSeq: 3 },
      { t: 'hurt', uid: 5, n: 1 }                       // 无 pairSeq、无 by
    ]);
    if (!(c.length === 2 && c[0].kind === 'clash' && c[0].hurts.length === 1 && c[1].kind === 'hits')) {
      fail('【分组】无 pairSeq 字段的伤害被并进对撞组：' + JSON.stringify(c.map(g => g.kind + ':' + (g.hurts || []).length)));
    }
    /* ④ 2026-11-25 不屈回归：引擎事件序 strike → indomitable → hurt。
     *    indomitable 夹在中间不得中断 hurt 收集 —— 否则 clash 组 hurts=0 空转 260ms、
     *    双向对撞被拆成"先后撞"。同时 indomitable 必须挂在本组（同拍播、血条先钳）。 */
    const d = fxg([
      { t: 'strike', atk: 1, def: 2, n: 8, phase: 'normal', pairSeq: 12 },
      { t: 'strike', atk: 2, def: 1, n: 2, phase: 'normal', pairSeq: 12 },
      { t: 'indomitable', uid: 2, real: 1, over: 7, pairSeq: 12 },
      { t: 'hurt', uid: 2, by: 1, n: 8, real: 1, pairSeq: 12 },
      { t: 'hurt', uid: 1, by: 2, n: 2, real: 2, pairSeq: 12 }
    ]);
    if (!(d.length === 1 && d[0].kind === 'clash' && d[0].hurts.length === 2
      && (d[0].indom || []).length === 1)) {
      fail('【分组】indomitable 夹在 strike/hurt 之间打断了收集（11-25 回归）：'
        + JSON.stringify(d.map(g => g.kind + ':h' + (g.hurts || []).length + ':i' + (g.indom || []).length)));
    }
    if (fails.length === fxFail0) console.log('  分组契约     : ✅ 同编号聚合 / 无编号独立 / 不屈不打断（P1+P4）');
  }
} catch (e) { fail('【分组】检查抛错：' + e.message); }

// 闸门 K · 首页设置（2026-11-27）：独立 ⚙ + 音量 0/40 的静音回环
try {
  if (!d) fail('【设置】没有 DOM');
  else {
    const btn = d.getElementById('mufSetBtn');
    const panel = d.getElementById('mufSetPanel');
    if (!btn) fail('【设置】首页缺少 #mufSetBtn');
    if (!panel) fail('【设置】缺少 #mufSetPanel');
    if (btn && panel) {
      btn.click();
      if (!panel.classList.contains('open')) fail('【设置】点 ⚙ 后面板未打开');
      const sl = d.getElementById('mufSetVol');
      const chk = d.getElementById('mufSetMuteChk');
      if (!sl || !chk) fail('【设置】缺少音量滑杆或静音开关');
      else {
        sl.value = '0'; sl.dispatchEvent(new w.Event('input', { bubbles: true }));
        if (!chk.checked) fail('【设置】音量 0 时静音开关未打开');
        sl.value = '40'; sl.dispatchEvent(new w.Event('input', { bubbles: true }));
        if (chk.checked) fail('【设置】音量 40 时静音开关未关闭');
      }
      panel.classList.remove('open');
    }
  }
} catch (e) { fail('【设置】检查抛错：' + e.message); }

// ---------- 3. 报告 ----------
console.log('=== ui_test v2（jsdom） ===');
console.log('  宿主        :', path.relative(ROOT, HTML_PATH));
console.log('  内联脚本段数 :', inline.length, '｜ 外链脚本:', externals.length);
console.log('  .lane/.niche :', d ? d.querySelectorAll('.lane').length : '-', '/', d ? d.querySelectorAll('.niche').length : '-');
console.log('  .cc/.hc/.arm :', d ? d.querySelectorAll('.cc').length : '-', '/', d ? d.querySelectorAll('.hc').length : '-', '/', d ? d.querySelectorAll('.armcard').length : '-');
console.log('  详情冒烟     :', smoke, '张卡');
if (endWin !== null) {
  console.log('  打完一局     :', plays, '步 /', endTurn, '回合 /', (endWin === 0 ? '人类(idx0)胜' : '对手(idx1)胜'));
  if (iActsSummary) console.log('  真玩家路径   :', iSteps, '步', JSON.stringify(iActsSummary), '｜格挡机会', iChancesSummary.block);
} else {
  console.log('  打完一局     : 未完成（' + plays + ' 步）');
}
if (warns.length) { console.log('\n⚠️  警告 ' + warns.length + ' 条：'); warns.forEach(x => console.log('   · ' + x)); }
if (fails.length) {
  console.log('\n❌ 失败 ' + fails.length + ' 条：');
  fails.forEach(x => console.log('   · ' + x));
  process.exit(1);
}
console.log('\n✅ 全绿（静态 ' + (externals.length ? 0 : 4) + ' 项 + DOM 闸门 A–K + 详情冒烟 ' + smoke + ' 张）');
process.exit(0);
