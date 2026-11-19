/* ============================================================================
 * probe_ux.js · 「玩家可感知性」闸门（新增，2026-10-24）
 * ----------------------------------------------------------------------------
 * 为什么要单独一条闸门：
 *   既有 card_test / ui_test / arm_test / probe_* 测的都是**引擎与结构**
 *   （卡效果算得对、uid 唯一、位置合法、状态守恒）。而"高亮够不够亮、
 *   点错有没有回声、文案说过头、按钮可见却点不动"这类**可感知性**缺陷，
 *   在状态全对的前提下可以 100% 存活 —— 2026-10-24 的黑盒试玩就撞上 14 条。
 *
 * 判据铁律（别退化成 jsdom 那种"只看 class"的假绿）：
 *   一律落在**玩家能看到的层**：getComputedStyle 的 visibility/opacity/
 *   pointer-events、elementFromPoint 命中、innerText 可见文本、实际点击结果。
 *
 * 运行：
 *   node tools/muf-engine/probe_ux.js            # 跑全部
 *   node tools/muf-engine/probe_ux.js --only U10 # 只跑一条
 *   需要本机 Edge（playwright-core + channel:'msedge'，不下载 chromium）
 *
 * 断言按批次累加：S1-1 先立 U1/U2/U3/U10，后续批次往里加，别删旧的。
 * ========================================================================== */
const path = require('path');
const { chromium } = require('playwright-core');

const DEMO = path.resolve(__dirname, 'demo', 'index.html');
const targetArg = (() => {
  const i = process.argv.indexOf('--target');
  return i > 0 ? path.resolve(process.argv[i + 1]) : DEMO;
})();
const URL_BASE = 'file:///' + targetArg.replace(/\\/g, '/').replace(/'/g, '%27').replace(/ /g, '%20');

const only = (() => {
  const i = process.argv.indexOf('--only');
  return i > 0 ? process.argv[i + 1] : null;
})();

/* ---------------------------------------------------------------- 工具 */
const results = [];
function record(id, name, ok, detail) {
  results.push({ id, name, ok, detail: detail || '' });
  console.log(`  ${ok ? '✅' : '❌'} ${id} ${name}${detail ? '  —— ' + detail : ''}`);
}

async function newPage(browser, url, opts) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 }, ...(opts || {}) });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 200)));
  await page.goto(url || URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  return { ctx, page, errs };
}

// 当前"看得见"的所有 button（自身与所有祖先都要可见 —— 别只看自己）
const VISIBLE_BTNS = () => {
  const chainVisible = (el) => {
    let p = el;
    while (p && p !== document.body) {
      const c = getComputedStyle(p);
      if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false;
      p = p.parentElement;
    }
    return true;
  };
  const out = [];
  document.querySelectorAll('button').forEach(b => {
    const r = b.getBoundingClientRect();
    if (r.width < 2 || r.height < 2) return;
    if (!chainVisible(b)) return;
    out.push({ id: b.id || '', text: (b.innerText || '').trim().slice(0, 20), rect: { x: r.x, y: r.y, w: r.width, h: r.height } });
  });
  return out;
};

// 可见文本：只统计"链上可见"的元素里的直接文本节点（隐藏界面里的文案不算）
const VISIBLE_TEXT = () => {
  const chainVisible = (el) => {
    let p = el;
    while (p && p !== document.body) {
      const c = getComputedStyle(p);
      if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false;
      p = p.parentElement;
    }
    return true;
  };
  let t = '';
  document.querySelectorAll('body *').forEach(e => {
    if (/^(SCRIPT|STYLE|NOSCRIPT)$/.test(e.tagName)) return;
    if (!e.childNodes.length) return;
    if (!chainVisible(e)) return;
    Array.from(e.childNodes).forEach(n => { if (n.nodeType === 3) t += n.textContent; });
  });
  return t;
};


/* ---------------------------------------------------------------- 断言 */
// U0 · 启动与首次交互全程零 JS 异常
//   ⭐ 这条是血泪教训：S1-1 改标记时把 <hr> 挪进了 wrapper，导致
//   insertBefore(btn, hr) 抛 NotFoundError，后半段 init 直接中断——
//   而"开发痕迹不见了"反而被 U10 判成通过（因为它压根没渲染）。
//   ⇒ 任何"看不见了"的通过，都必须同时证明"还在正常跑"。
async function U0(browser) {
  const { ctx, page, errs } = await newPage(browser);
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.trim() === '新手教程'); if (b) b.click(); });
  await page.waitForTimeout(1600);
  await page.evaluate(() => { const b = document.getElementById('opk'); if (b) b.click(); });
  await page.waitForTimeout(800);
  const gReady = await page.evaluate(() => !!(window.G && window.G.turn));
  await ctx.close();
  record('U0', '启动 + 进对局全程零 JS 异常，且引擎已接管', errs.length === 0 && gReady,
    (errs.length ? '异常：' + errs.slice(0, 2).join('｜') : '') + (gReady ? '' : ' ｜ window.G 未就绪'));
}

// U1 · 首页每个可见按钮都有真实响应（换屏 / toast / 明确禁用）
async function U1(browser) {
  const { ctx, page } = await newPage(browser);
  const buttons = await page.evaluate(() => {
    const chainVisible = (el) => {
      let p = el;
      while (p && p !== document.body) {
        const c = getComputedStyle(p);
        if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false;
        p = p.parentElement;
      }
      return true;
    };
    return Array.from(document.querySelectorAll('#titleScreen button'))
      .filter(b => { const r = b.getBoundingClientRect(); return r.width > 2 && chainVisible(b); })
      .map(b => ({ id: b.id, text: (b.innerText || '').trim() }));
  });
  const bad = [];
  for (const b of buttons) {
    const before = await page.evaluate(() => Array.from(document.querySelectorAll('.fscreen.open,.vs-screen.open,#deckScreen.open')).map(e => e.id).join(','));
    const clicked = await page.evaluate((id) => { const el = document.getElementById(id); if (!el) return false; el.click(); return true; }, b.id);
    await page.waitForTimeout(700);
    const after = await page.evaluate(() => ({
      screens: Array.from(document.querySelectorAll('.fscreen.open,.vs-screen.open,#deckScreen.open')).map(e => e.id).join(','),
      toast: (document.getElementById('toast') || {}).className || '',
      toastTxt: ((document.getElementById('toast') || {}).innerText) || ''
    }));
    const responded = before !== after.screens || (/show/.test(after.toast) && after.toastTxt.trim()) || !clicked;
    if (!responded) bad.push(`「${b.text || b.id}」点了没反应`);
    await page.goto(URL_BASE, { waitUntil: 'load' }); await page.waitForTimeout(700);
  }
  await ctx.close();
  record('U1', '首页每个可见按钮都有真实响应', bad.length === 0, bad.join('；') || `${buttons.length} 个按钮全部有响应（含 toast/换屏）`);
}

// U2 · 看得见就点得到：
//   a) 当前界面里可见的按钮，中心点必须命中自己（否则 = 死按钮）
//   b) 浮层打开时，浮层外的按钮不应该还能点到（否则 = 漏出来的幽灵按钮）
//   ⚠️ 反例说明：牌桌按钮被"不透明标题屏"整块盖住 → 玩家看不见 → 不算缺陷（所以必须按 activeRoot 分层判）
async function U2(browser) {
  const { ctx, page } = await newPage(browser);
  const res = await page.evaluate(() => {
    const chainVisible = (el) => {
      let p = el;
      while (p && p !== document.body) {
        const c = getComputedStyle(p);
        if (c.display === 'none' || c.visibility === 'hidden' || +c.opacity < 0.1) return false;
        p = p.parentElement;
      }
      return true;
    };
    const order = ['#endScreen.open', '#dexScreen.open', '#deckScreen.open', '#coachScreen.open', '.vs-screen.open', '#titleScreen.open'];
    let active = null;
    for (const s of order) { const e = document.querySelector(s); if (e) { active = e; break; } }
    if (!active) active = document.querySelector('.stage') || document.body;
    const dead = [], leaked = [];
    document.querySelectorAll('button').forEach(b => {
      const r = b.getBoundingClientRect();
      if (r.width < 2 || !chainVisible(b)) return;
      const top = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
      const hit = top && (top === b || b.contains(top));
      const inActive = active === b || active.contains(b);
      const label = (b.id || (b.innerText || '').trim().slice(0, 12));
      if (inActive && !hit) dead.push(label + ' ← 被 ' + (top ? top.tagName + '.' + String(top.className).slice(0, 20) : 'null') + ' 压住');
      if (!inActive && hit) leaked.push(label);
    });
    return { dead, leaked, active: active.id || active.className };
  });
  await ctx.close();
  const ok = res.dead.length === 0 && res.leaked.length === 0;
  record('U2', '看得见的按钮都点得到，浮层外的按钮点不到', ok,
    (res.dead.length ? '死按钮：' + res.dead.join('；') + ' ' : '') +
    (res.leaked.length ? '泄漏：' + res.leaked.join('；') : '') ||
    ('当前界面 ' + res.active + ' 全部可命中'));
}

// U3 · 关闭的浮层不占 Tab 序列（visibility/display 必须真的关掉）
async function U3(browser) {
  const { ctx, page } = await newPage(browser);
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.trim() === '新手教程'); b.click(); });
  await page.waitForTimeout(1500);
  const seq = [];
  for (let i = 0; i < 16; i++) {
    await page.keyboard.press('Tab');
    seq.push(await page.evaluate(() => {
      // ⚠️ 必须看**祖先链**的可见性：.fscreen 的 opacity:0 在于祖先，元素自身 opacity 仍是 1
      const a = document.activeElement;
      if (!a || a === document.body) return { tag: 'body', ok: true, label: 'body' };
      let hiddenBy = '';
      let p = a;
      while (p && p !== document.body) {
        const c = getComputedStyle(p);
        if (c.display === 'none') { hiddenBy = 'display:none'; break; }
        if (c.visibility === 'hidden') { hiddenBy = 'visibility:hidden'; break; }
        if (+c.opacity < 0.1) { hiddenBy = 'opacity:0'; break; }
        p = p.parentElement;
      }
      const r = a.getBoundingClientRect();
      if (!r.width || !r.height) hiddenBy = hiddenBy || 'zero-size';
      return { tag: a.tagName, id: a.id, label: (a.id || (a.innerText || '').trim().slice(0, 10)), ok: !hiddenBy, why: hiddenBy };
    }));
  }
  const bad = seq.filter(s => !s.ok);
  await ctx.close();
  record('U3', '关闭的界面不进 Tab 序列（读屏/键盘不会被幽灵按钮劫持）', bad.length === 0,
    bad.length ? bad.map(b => `${b.id || b.tag}（${b.why}）`).join('｜') : `${seq.length} 次 Tab 全部落在可见控件上`);
}

// U10 · 发布路径不得出现开发字样（可见文本层）
async function U10(browser) {
  const PAT = /开发预览|玩家不可见|\.xlsx|MUF-完整卡牌清单/;
  const bad = [];
  // ① 标题页 + 菜单
  {
    const { ctx, page } = await newPage(browser);
    const t = await page.evaluate(VISIBLE_TEXT);
    if (PAT.test(t)) bad.push('标题页可见文本命中');
    // 打开菜单（对局内才有意义，先开一局）
    await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.trim() === '新手教程'); b.click(); });
    await page.waitForTimeout(1500);
    // ⭐ 2026-10-28 三教程：新手教程现在打开「选择层」→ 点第一张卡（初阵）进入教学局
    if (await page.$('#tutSelect.open')) {
      await page.evaluate(() => document.querySelector('.ts-card[data-pack="basics"]').click());
      await page.waitForTimeout(1500);
    }
    if (await page.$('#menuBtn')) {
      const vis = await page.evaluate(() => { const b = document.getElementById('menuBtn'); const r = b.getBoundingClientRect(); return getComputedStyle(b).visibility !== 'hidden' && r.width > 0; });
      if (vis) { await page.click('#menuBtn'); await page.waitForTimeout(400); }
    }
    const t2 = await page.evaluate(VISIBLE_TEXT);
    if (PAT.test(t2)) bad.push('对局菜单可见文本命中');
    // ③ 卡牌详情脚注
    await page.evaluate(() => { const b = document.getElementById('opk'); if (b) b.click(); });
    await page.waitForTimeout(600);
    const p2 = await page.evaluate(() => {
      const z = Array.from(document.querySelectorAll('.hand > *'))[0];
      if (!z) return null;
      const r = z.getBoundingClientRect();
      return { x: Math.round(r.x + r.width / 2), y: Math.round(r.y + r.height / 2) };
    });
    if (p2) {
      await page.mouse.click(p2.x, p2.y, { button: 'right' });
      await page.waitForTimeout(700);
      const t3 = await page.evaluate(VISIBLE_TEXT);
      if (PAT.test(t3)) bad.push('卡牌详情页可见文本命中');
    }
    await ctx.close();
  }
  record('U10', '发布路径无开发字样（开发预览/玩家不可见/xlsx）', bad.length === 0, bad.join('；'));
}

// U35 · 晋升演出：升级必须"看得见、听得出、知道多了什么"
//   ① 卡面挂 .promote（满级再加 .promote3）
//   ② 出现「新能力：…」提示条，且**真的可见**（宽高>0、不被祖先 overflow 裁掉、在视口内）
//   ③ 升级有专属音（振荡器数增加）——原来复用回合音，听不出是升级
//   ④ 动画结束后 .promote/.promote3 必须摘掉（不能留在卡上）
//   反证：删掉提示条创建 + SFX.play → ①②③ 红
async function U35(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.addInitScript(() => {
    window.__osc = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    const o = AC.prototype.createOscillator;
    AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); };
  });
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1400);
  const uid = await page.evaluate(() => {
    const D0 = window.MUF_PRECONS.decks;
    startMatch(false, { mine: D0.filter(d => d.faction === 'SD')[0], foe: D0.filter(d => d.faction === 'GD')[0] });
    const P = G.players[0];
    G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0;
    P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
    const card = { uid: 9001, def: M.CMDR['CH-01'], cardId: 'CH-01', owner: 0, kind: 'commander' };
    P.hand.push(card); M.humanPlayAI(G, P, card, []); render();
    try { closeMullPick(); closeCmdPick(); } catch (e) { }
    const u = M.benchUnits(P).find(x => x.isCommander);
    return u ? u.uid : null;
  });
  await page.waitForTimeout(450);
  const osc0 = await page.evaluate(() => window.__osc);
  // Lv2
  await page.evaluate((u) => {
    const c = M.benchUnits(G.players[0]).find(x => x.isCommander); if (c) c.level = 2;
    render(); oneEvent({ t: 'levelup', uid: u, lv: 2, name: '拉美西斯二世', owner: 0 });
  }, uid);
  await page.waitForTimeout(170);
  const lv2 = await page.evaluate((u) => {
    const el = document.querySelector('.cc[data-uid="' + u + '"]');
    const n = document.querySelector('.lvupnote');
    const r = n ? n.getBoundingClientRect() : null;
    // 祖先链上有没有 overflow:hidden 把提示条裁掉
    let clipped = false, p2 = n && n.parentElement;
    while (p2 && p2 !== document.body) {
      const cs = getComputedStyle(p2);
      if (cs.overflow === 'hidden' || cs.overflowY === 'hidden') { clipped = true; break; }
      p2 = p2.parentElement;
    }
    return {
      hasPromote: !!el && el.classList.contains('promote'),
      noteOk: !!n && n.textContent.indexOf('新能力：') === 0,
      noteText: n ? n.textContent.slice(0, 6) : null,
      noteW: r ? Math.round(r.width) : 0,
      noteInView: r ? (r.left >= 0 && r.top >= 0 && r.right <= innerWidth && r.bottom <= innerHeight) : false,
      clipped,
      osc: window.__osc
    };
  }, uid);
  // Lv3
  await page.evaluate((u) => {
    const c = M.benchUnits(G.players[0]).find(x => x.isCommander); if (c) c.level = 3;
    render(); oneEvent({ t: 'levelup', uid: u, lv: 3, name: '拉美西斯二世', owner: 0 });
  }, uid);
  await page.waitForTimeout(170);
  const lv3 = await page.evaluate((u) => {
    const el = document.querySelector('.cc[data-uid="' + u + '"]');
    return { has3: !!el && el.classList.contains('promote3'), noteMax: !!document.querySelector('.lvupnote.max') };
  }, uid);
  await page.waitForTimeout(1400);
  const cleaned = await page.evaluate((u) => {
    const el = document.querySelector('.cc[data-uid="' + u + '"]');
    return { promote: !!el && el.classList.contains('promote'), promote3: !!el && el.classList.contains('promote3') };
  }, uid);
  await ctx.close();
  const chk = {
    promote: lv2.hasPromote === true,
    note: lv2.noteOk === true && lv2.noteW > 40 && lv2.noteInView === true,
    notClipped: lv2.clipped === false,
    sound: lv2.osc > osc0,
    lv3: lv3.has3 === true && lv3.noteMax === true,
    cleaned: cleaned.promote === false && cleaned.promote3 === false,
    noErr: errs.length === 0
  };
  const ok = Object.keys(chk).every(k => chk[k]);
  record('U35', '晋升演出（金光 + 新能力提示 + 专属音 + 满级加强，且不残留在卡上）', ok,
    ok ? `Lv2 挂 promote · 提示「${lv2.noteText}…」可见(${lv2.noteW}px，未裁切) · 音效 +${lv2.osc - osc0} 振荡器 · Lv3 有 promote3 · 动画后已摘除`
      : `失败项=${JSON.stringify(chk)} lv2=${JSON.stringify(lv2)} lv3=${JSON.stringify(lv3)} cleaned=${JSON.stringify(cleaned)} errs=${errs.join('|')}`);
}

// U34 · 城邦图（2026-10-26 修：GATE 漏了 MZ ⇒ 镜庭对局显示上一张城门）
//   ① 四个城邦分别开局，`.city.left img` 的 src 必须各不相同且等于 GATE[faction]
//   ② 卡组列表缩略图：镜庭卡组必须带城门背景（原来只有编号大字）
//   ③ 卡组编辑器第 1 步（选城邦）：镜庭卡必须有 gate 层（原来整层不渲染）
//   反证：把 GATE.MZ 删掉 → ①③ 红
async function U34(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1400);
  const facs = ['SD', 'GD', 'CB', 'MZ'];
  const srcs = {};
  for (const f of facs) {
    await page.evaluate((ff) => {
      const D0 = window.MUF_PRECONS.decks;
      const d = D0.filter(x => x.faction === ff)[0];
      startMatch(false, { mine: d, foe: D0.filter(x => x.faction !== ff)[0] });
    }, f);
    await page.waitForTimeout(650);
    const got = await page.evaluate((ff) => {
      const li = document.querySelector('.city.left img');
      return {
        src: li ? (li.getAttribute('src') || '') : null,
        gateEq: !!(li && GATE[ff] && li.getAttribute('src') === GATE[ff]),
        hidden: li ? li.style.visibility === 'hidden' : null
      };
    }, f);
    srcs[f] = got;
  }
  const distinct = new Set(facs.map(f => srcs[f].src)).size === 4;
  const allEq = facs.every(f => srcs[f].gateEq === true);
  const noneHidden = facs.every(f => srcs[f].hidden === false);
  // 卡组列表缩略图（镜庭）
  await page.evaluate(() => {
    document.getElementById('menuBtn').click();
    document.getElementById('menuDecks').click();
  });
  await page.waitForTimeout(600);
  const dk = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('#dkList .dk-tile'));
    const mz = tiles.find(t => /镜庭/.test((t.querySelector('.nm') || {}).textContent || ''));
    if (!mz) return { bad: 'no mz tile' };
    const art = mz.querySelector('.art');
    const st = art ? art.getAttribute('style') || '' : '';
    return { hasGate: /data:image/.test(st), style: st.slice(0, 30) };
  });
  // 卡组编辑器第 1 步：镜庭卡必须有 gate 层
  const ed = await page.evaluate(() => {
    const nb = document.getElementById('dkNew'); if (nb) nb.click();
    return new Promise(res => setTimeout(() => {
      const cards = Array.from(document.querySelectorAll('.ed-city'));
      const mz = cards.find(c => c.getAttribute('data-f') === 'MZ');
      if (!mz) return res({ bad: 'no MZ card' });
      const g = mz.querySelector('.gate');
      res({ hasGate: !!g, bg: g ? /data:image/.test(g.getAttribute('style') || '') : false });
    }, 400));
  });
  await ctx.close();
  const ok = distinct && allEq && noneHidden
    && !dk.bad && dk.hasGate === true
    && !ed.bad && ed.hasGate === true && ed.bg === true
    && errs.length === 0;
  record('U34', '城邦图四城邦齐（镜庭不再沿用上一张 · 编辑器/缩略图也齐）', ok,
    ok ? `4 城邦 src 互不相同且与 GATE 一致 · 缩略图 ✓ · 编辑器 gate 层 ✓`
      : `srcs=${JSON.stringify(srcs)} dk=${JSON.stringify(dk)} ed=${JSON.stringify(ed)} errs=${errs.join('|')}`);
}

// U33 · BGM：每个城邦一条（2026-10-26 用户裁决）
//   ① MUF_BGM 必须有 5 条（cb 赤壁 / sd 沙河 / gd 苍穹 / mz 镜庭 / home 首页）且都是内嵌音频
//   ② 首页放 home；开一局按【我方主城邦】选曲，并**真的解码成功**
//   ③ 换一个不同城邦的卡组 → 曲目必须跟着换（这是"每城邦一条"的核心）
//   ④ 结算时下压（gain < 0.05），静音后 gain < 0.01 且 muted=true
//   反证：删掉 startMatch 里的 BGM.play → ③ 红
async function U33(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1400);
  const keys = await page.evaluate(() => Object.keys(window.MUF_BGM || {}));
  const home = await page.evaluate(() => ({ cur: BGM.current(), playing: BGM.isPlaying() }));
  // 开一局（默认预组）
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(450);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(2400);
  const m1 = await page.evaluate(() => ({
    cur: BGM.current(), playing: BGM.isPlaying(),
    faction: String(G.players[0].faction || '').toLowerCase(),
    decoded: BGM.decoded(BGM.current()), gain: +BGM.gain().toFixed(3)
  }));
  // 换一个不同城邦的卡组
  const m2 = await page.evaluate(() => {
    const D = (window.MUF_PRECONS && window.MUF_PRECONS.decks) || [];
    const other = D.filter(d => String(d.faction).toLowerCase() !== String(G.players[0].faction).toLowerCase())[0];
    if (!other) return { bad: 'no other deck' };
    startMatch(false, { mine: other, foe: D[0] });
    return { want: String(other.faction).toLowerCase(), got: BGM.current() };
  });
  await page.waitForTimeout(1600);
  const m3 = await page.evaluate(() => ({
    cur: BGM.current(), faction: String(G.players[0].faction || '').toLowerCase(),
    decoded: BGM.decoded(BGM.current())
  }));
  // 结算下压 + 静音
  await page.evaluate(() => { previewEnd('win'); });
  await page.waitForTimeout(900);
  const ducked = await page.evaluate(() => +BGM.gain().toFixed(3));
  const mute = await page.evaluate(() => {
    const sl = document.getElementById('volSlider');
    if (!sl) return { muted: false, bad: 'no slider' };
    sl.value = 0;
    sl.dispatchEvent(new Event('input', { bubbles: true }));
    return { muted: BGM.muted(), pct: sl.value };
  });
  await page.waitForTimeout(600);
  const mg = await page.evaluate(() => +BGM.gain().toFixed(3));
  await ctx.close();
  const chk = {
    keys5: keys.length >= 5 && keys.indexOf('home') >= 0,
    home: home.cur === 'home' && home.playing === true,
    m1: m1.cur === m1.faction && m1.decoded === true && m1.gain > 0.012,
    m2: m2.want === m2.got,
    m3: m3.cur === m2.want && m3.faction === m2.want && m3.decoded === true,
    duck: ducked < 0.05,
    mute: mute.muted === true && mg < 0.01,
    noErr: errs.length === 0
  };
  const ok = Object.keys(chk).every(function (k) { return chk[k]; });
  record('U33', 'BGM 每城邦一条（选曲跟城邦走 · 结算下压 · 静音生效）', ok,
    ok ? `5 条曲目 · 首页 ${home.cur} → 对局 ${m1.cur}(${m1.faction}) → 换城邦 ${m2.want} 跟上了 · 结算 gain ${ducked} · 静音 ${mg}「${mute.label}」`
      : `失败项=${JSON.stringify(chk)} keys=${keys} home=${JSON.stringify(home)} m1=${JSON.stringify(m1)} m2=${JSON.stringify(m2)} m3=${JSON.stringify(m3)} duck=${ducked} mute=${JSON.stringify(mute)} mg=${mg} errs=${errs.join('|')}`);
}

// U32 · ③-D 出牌飞行：手牌飞出 → 落点，且**不污染位置表**
//   ① 出单位时确实出现 .flyCard，且在 ~300ms 内自行消失（不留残影）
//   ② 飞行体是纯装饰：**没有 data-uid**、`pointer-events:none`
//   ③ 落点卡片的 rect 前后不变，且该 uid 在 DOM 里**只有一张**（副本不能变成第二张卡）
//   反证：去掉 captureFly 调用 → 压根没有 .flyCard ⇒ 红
async function U32(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  // 进入选格位：点一张单位牌
  const uid = await page.evaluate(() => {
    const G = window.G, p0 = G.players[0], M = window.MUF;
    p0.energyCap = 9; p0.energy = 9; render();
    const c = p0.hand.find(x => x.def.type === '单位' && M.whyNot(G, p0, x) === null);
    if (!c) return null;
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
    if (el) el.click();
    return c.uid;
  });
  await page.waitForTimeout(350);
  // 点空位 → 触发出牌 + 飞行
  await page.evaluate(() => {
    const free = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc'));
    if (free) free.click();
  });
  let seen = null;
  try {
    await page.waitForSelector('.flyCard', { timeout: 1600 });
    seen = await page.evaluate(() => {
      const n = document.querySelector('.flyCard');
      const r = n.getBoundingClientRect();
      return {
        hasUid: n.hasAttribute('data-uid'),
        pe: getComputedStyle(n).pointerEvents,
        w: Math.round(r.width), h: Math.round(r.height),
        bg: (n.style.backgroundImage || '').slice(0, 10)
      };
    });
  } catch (e) { seen = null; }
  const gone = await page.waitForFunction(() => !document.querySelector('.flyCard'), null, { timeout: 2000 }).then(() => true).catch(() => false);
  const post = await page.evaluate(() => {
    // ⚠️ 手牌那张的 uid 在上场后会被引擎换成新实例，所以不能用它找落点；
    //    这里判的是**更强的不变量**：整屏 .cc 的 uid 不许重复，且飞行体里不能夹带 .cc
    const uids = Array.from(document.querySelectorAll('.cc')).map(e => e.getAttribute('data-uid')).filter(Boolean);
    return { ccCount: uids.length, dup: uids.length - new Set(uids).size, ccInFly: document.querySelectorAll('.flyCard .cc').length };
  });
  await ctx.close();
  const ok = !!seen && seen.hasUid === false && seen.pe === 'none' && seen.w > 20 && seen.h > 20
    && gone && post.dup === 0 && post.ccInFly === 0 && post.ccCount >= 1 && errs.length === 0;
  record('U32', '出牌飞行（手牌→落点，纯装饰副本，不留残影、不重复占位）', ok,
    ok ? `飞出 ${seen.w}×${seen.h} · 无 data-uid · pointer-events:none · 300ms 后清除 · 全屏 .cc uid 无重复`
      : `seen=${JSON.stringify(seen)} gone=${gone} post=${JSON.stringify(post)} errs=${errs.join('|')}`);
}

// U31 · ③-C 打击感：城池震屏 + 红晕，**血量越低越强**
//   判据：同一事件在"高血 / 低血"两种状态下的**实际 CSS 变量**
//   ① amp 与 vig 在低血时更大（严格递增）② 震屏类挂上后会自动移除
//   ③ 血量 ≤30% 时城池面板常驻搏动 ④ 阵亡会生成碎光环
//   反证：把 severity 写死成常数 → ①② 不再递增 ⇒ 红
async function U31(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  const probe = async (hpRatio) => await page.evaluate((ratio) => {
    const G = window.G, p0 = G.players[0];
    p0.cityHp = Math.max(1, Math.round(p0.maxCityHp * ratio));
    render();
    oneEvent({ t: 'city', idx: 0, n: 2 });
    const st = document.querySelector('.stage');
    const v = document.getElementById('dmgVig');
    return {
      amp: parseFloat(getComputedStyle(st).getPropertyValue('--shake-amp')) || 0,
      vig: parseFloat(v ? getComputedStyle(v).getPropertyValue('--vig') : 0) || 0,
      shaking: st.classList.contains('shaking'),
      lowhp: document.querySelector('.city.left').classList.contains('lowhp')
    };
  }, hpRatio);
  const hi = await probe(0.95);          // 近乎满血
  await page.waitForTimeout(700);
  const lo = await probe(0.12);          // 濒死
  await page.waitForTimeout(700);
  const cleaned = await page.evaluate(() => ({
    shaking: document.querySelector('.stage').classList.contains('shaking'),
    vig: document.getElementById('dmgVig').classList.contains('on')
  }));
  // 阵亡碎光：先真放一个单位进场，再让它"死"
  const ring = await page.evaluate(() => {
    const G = window.G, p0 = G.players[0], M = window.MUF;
    p0.energy = 9; render();
    const c = p0.hand.find(x => x.def.type === '单位' && M.whyNot(G, p0, x) === null);
    if (c) {
      const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
      if (el) el.click();
      const free = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc'));
      if (free) free.click();
    }
    const u = M.benchUnits(p0)[0];
    if (!u) return -1;
    const card = document.querySelector('.cc[data-uid="' + u.uid + '"]');
    if (!card) return -2;
    oneEvent({ t: 'die', u: { uid: u.uid } });
    return document.querySelectorAll('.deathRing').length;
  });
  await page.waitForTimeout(200);
  await page.waitForTimeout(600);
  const ringGone = await page.evaluate(() => document.querySelectorAll('.deathRing').length);
  await ctx.close();
  const ok = hi.amp > 0 && lo.amp > hi.amp + 3
    && lo.vig > hi.vig + 0.15
    && hi.shaking && lo.shaking && !cleaned.shaking && !cleaned.vig
    && !hi.lowhp && lo.lowhp
    && ring >= 1 && ringGone === 0;
  record('U31', '城池受损震屏：血量越低越强（幅度/红晕/低血脉搏/碎光）', ok,
    ok ? `高血 amp ${hi.amp} vig ${hi.vig} → 濒死 amp ${lo.amp} vig ${lo.vig} · 低血脉搏 ✓ · 碎光 ${ring} 个（600ms 后 ${ringGone}）`
      : `hi=${JSON.stringify(hi)} lo=${JSON.stringify(lo)} cleaned=${JSON.stringify(cleaned)} ring=${ring}/${ringGone}`);
}

// U30 · ③-B 事件时间轴：按类型给时长（原来一律 70ms/条）
//   判据 = **真实墙钟间隔**：把 oneEvent 包一层记 performance.now()，再喂三条已知事件
//   [city, hurt, die] ⇒ 间隔应 ≈ 480 / 170 / 420（±90ms），总长 ≈ 1.07s
//   反证：EV_MS 改回一律 70 → 间隔 ≈70 ⇒ 红
async function U30(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  await page.evaluate(() => {
    window.__t = [];
    const orig = window.oneEvent;
    window.oneEvent = function (e) { window.__t.push({ t: e && e.t, at: performance.now() }); return orig.apply(this, arguments); };
    playEvents([{ t: 'city', idx: 1, n: 2 }, { t: 'hurt', uid: 1, n: 1, name: 'x', owner: 0 }, { t: 'die', u: { uid: 1 } }]);
  });
  await page.waitForTimeout(1500);
  const r = await page.evaluate(() => {
    const t = window.__t;
    const gaps = [];
    for (let i = 1; i < t.length; i++) gaps.push(Math.round(t[i].at - t[i - 1].at));
    return { n: t.length, order: t.map(x => x.t), gaps };
  });
  await page.evaluate(() => { window.oneEvent = window.oneEvent.__orig || window.oneEvent; });
  await ctx.close();
  const near = (v, target, tol) => Math.abs(v - target) <= tol;
  const ok = r.n === 3 && r.order.join(',') === 'city,hurt,die'
    && r.gaps.length === 2 && near(r.gaps[0], 170, 90) && near(r.gaps[1], 420, 90);
  record('U30', '事件时间轴按类型给时长（城池 480 / 受击 170 / 阵亡 420）', ok,
    ok ? `实测间隔 ${r.gaps.join(' / ')}ms（期望 170 / 420）· 顺序 ${r.order.join('→')}`
      : `n=${r.n} order=${r.order} gaps=${r.gaps.join('/')}`);
}

// U29 · 音效（③-A）：真的建了音频节点，且静音真的不建
//   判据不是"调没调 SFX.play"，而是**AudioContext.prototype.createOscillator/createBufferSource 的调用次数**
//   （包装原型计数器 ⇒ 只要代码没真的合成声音就抓不到增量）
//   ① 点按钮 → 振荡器 +≥1  ② 城池受损/受击/阵亡 → 振荡器/噪声有增量  ③ 静音后增量必须为 0  ④ 取消静音后恢复
//   反证：删掉 oneEvent 里的配音 → ② 增量 0 ⇒ 红
async function U29(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.addInitScript(() => {
    window.__osc = 0; window.__buf = 0;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const o = AC.prototype.createOscillator, s = AC.prototype.createBufferSource;
    AC.prototype.createOscillator = function () { window.__osc++; return o.apply(this, arguments); };
    AC.prototype.createBufferSource = function () { window.__buf++; return s.apply(this, arguments); };
  });
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  const a0 = await page.evaluate(() => window.__osc);
  await page.click('#menuBtn'); await page.waitForTimeout(200);
  await page.click('#menuBtn'); await page.waitForTimeout(200);
  const a1 = await page.evaluate(() => ({ osc: window.__osc, buf: window.__buf }));
  const clickOk = a1.osc >= a0 + 1;
  await page.evaluate(() => { oneEvent({ t: 'city', idx: 1, n: 3 }); oneEvent({ t: 'hurt', uid: 1, n: 2, name: 'x', owner: 0 }); oneEvent({ t: 'die', u: { uid: 1 } }); });
  await page.waitForTimeout(350);
  const a2 = await page.evaluate(() => ({ osc: window.__osc, buf: window.__buf }));
  const evOk = (a2.osc - a1.osc) >= 3 && (a2.buf - a1.buf) >= 1;
  await page.evaluate(() => { SFX.setMuted(true); });
  const m0 = await page.evaluate(() => window.__osc);
  await page.evaluate(() => { oneEvent({ t: 'city', idx: 0, n: 5 }); oneEvent({ t: 'hurt', uid: 1, n: 1, name: 'x', owner: 0 }); });
  await page.waitForTimeout(300);
  const m1 = await page.evaluate(() => window.__osc);
  const muteOk = (m1 - m0) === 0;
  await page.evaluate(() => { SFX.setMuted(false); oneEvent({ t: 'city', idx: 0, n: 4 }); });
  await page.waitForTimeout(250);
  const r1 = await page.evaluate(() => window.__osc);
  const unmuteOk = (r1 - m1) >= 1;
  const label = await page.evaluate(() => {
    const sl = document.getElementById('volSlider');
    return sl ? ('滑杆 ' + sl.value) : null;
  });
  await ctx.close();
  const ok = clickOk && evOk && muteOk && unmuteOk && !!label;
  record('U29', '音效：真的合成（点按钮/城池/受击都有声，静音真的静音）', ok,
    ok ? `按钮 +${a1.osc - a0} 振荡器 · 事件 +${a2.osc - a1.osc}/+${a2.buf - a1.buf} 噪声 · 静音增量 ${m1 - m0} · 恢复 +${r1 - m1} · 菜单「${label}」`
      : `click=${clickOk}(${a1.osc - a0}) ev=${evOk}(${a2.osc - a1.osc}/${a2.buf - a1.buf}) mute=${muteOk}(${m1 - m0}) unmute=${unmuteOk}(${r1 - m1}) label=${label}`);
}

// U28 · 法术栈「指向谁」可视化（2026-10-26 方案 B）：悬停栈项 → 目标描金边 + 靶心角标
//   ① 栈项带 data-tgt，悬停后目标元素拿到 .spell-target（金边 rgb(224,179,76)）+ ::after 靶心
//   ② 移开后必须清干净（不然高亮会粘在场上）
//   ③ **不许改变目标元素的位置/尺寸**（位置表铁律：一个单位整屏只有一个位置）
//   ④ 没有 targets 的项（技能类）不报错、不高亮
async function U28(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  // ① 先放一个单位（这一步会触发一次异步 render，必须等它落定再继续）
  const uid = await page.evaluate(() => {
    const G = window.G, p0 = G.players[0], M = window.MUF;
    p0.energyCap = 9; p0.energy = 9; render();
    const c = p0.hand.find(x => x.def.type === '单位' && M.whyNot(G, p0, x) === null);
    if (!c) return null;
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
    if (el) el.click();
    const free = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc'));
    if (free) free.click();
    return c.uid;
  });
  await page.waitForTimeout(500);                       // ⚠️ 等放置那一步的异步 render 结束，否则它会把高亮清掉
  // ② 造两条栈项（1 条有目标 + 1 条无目标技能），悬停并量所有值（同步完成，避免中间插入 render）
  const r = await page.evaluate((unitUid) => {
    const G = window.G, p0 = G.players[0], M = window.MUF;
    const unit = M.benchUnits(p0).filter(u => u.uid === unitUid)[0] || M.benchUnits(p0)[0];
    if (!unit) return { bad: 'no unit' };
    const spellId = Object.keys(M.CARD).find(k => M.CARD[k].type === '法术' && M.CARD[k].cost != null);
    G.stack = [
      { caster: p0, card: { cardId: spellId, def: M.CARD[spellId] }, targets: [unit] },
      { caster: p0, skillName: '某某·攻击时', fn: function () { } }
    ];
    render();
    const icons = Array.from(document.querySelectorAll('.stackicon'));
    const withTgt = icons.filter(i => i.hasAttribute('data-tgt'));
    const el = document.querySelector('.cc[data-uid="' + unit.uid + '"]');
    if (!el) return { bad: 'no card el' };
    const r0 = el.getBoundingClientRect();
    withTgt[0].dispatchEvent(new MouseEvent('mouseenter'));
    const marked = document.querySelectorAll('.cc.spell-target').length;
    const cs = getComputedStyle(el);
    const r1 = el.getBoundingClientRect();
    const reticle = getComputedStyle(el, '::after').content !== 'none';
    return {
      icons: icons.length, withTgt: withTgt.length, marked,
      hasCls: el.classList.contains('spell-target'),
      outline: cs.outlineColor + ' ' + cs.outlineWidth, reticle,
      sameRect: Math.round(r0.x) === Math.round(r1.x) && Math.round(r0.width) === Math.round(r1.width) && Math.round(r0.height) === Math.round(r1.height)
    };
  }, uid);
  // ③ 移开 → 清零；悬停无目标项 → 不误高亮
  const after = await page.evaluate(() => {
    const ic = document.querySelector('.stackicon[data-tgt]');
    ic.dispatchEvent(new MouseEvent('mouseleave'));
    const a1 = document.querySelectorAll('.cc.spell-target').length;
    const noTgt = Array.from(document.querySelectorAll('.stackicon')).find(i => !i.hasAttribute('data-tgt'));
    if (noTgt) noTgt.dispatchEvent(new MouseEvent('mouseenter'));
    return { after: a1, afterSkill: document.querySelectorAll('.cc.spell-target').length };
  });
  r.after = after.after; r.afterSkill = after.afterSkill;
  await ctx.close();
  const ok = !r.bad && r.icons === 2 && r.withTgt === 1 && r.marked === 1 && r.hasCls === true
    && /224, 179, 76/.test(r.outline) && r.reticle === true && r.sameRect === true
    && r.after === 0 && r.afterSkill === 0 && errs.length === 0;
  record('U28', '法术栈悬停 → 目标描金边 + 靶心（且不挪位、移开即清）', ok,
    ok ? `2 项中 1 项带目标 · 描边 ${r.outline} · 靶心 ✓ · 位置未变 · 移开清零 · 无目标项不误高亮`
      : `r=${JSON.stringify(r)} errs=${errs.join('|')}`);
}

// U27 · 军营单列但"够大 + 名字可读"，且战场顶部给法术栈留够位置（2026-10-26 用户改判：2 列太丑，回单列）
//   1440：7 格单列 / 格 ≥95×70 / 卡名宽 ≥50px / 战场 ≥520 / 战场顶部留白 ≥50（法术栈用地）
//   1024：仍是单列
async function U27(browser) {
  async function probe(w, h) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h } });
    const page = await ctx.newPage();
    await page.goto(URL_BASE, { waitUntil: 'load' });
    await page.waitForTimeout(1100);
    await page.evaluate(() => document.getElementById('menuStart').click());
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
      if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('vsGo').click());
    await page.waitForTimeout(1400);
    await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
    await page.waitForTimeout(1000);
    await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
    await page.waitForTimeout(1200);
    await page.evaluate(() => {
      const G = window.G, p0 = G.players[0];
      p0.energyCap = 9; p0.energy = 9; render();
      const c = p0.hand.find(x => x.def.type === '单位' && window.MUF.whyNot(G, p0, x) === null);
      if (!c) return;
      const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
      if (!el) return;
      el.click();
      const free = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc'));
      if (free) free.click();
    });
    await page.waitForTimeout(400);
    const r = await page.evaluate(() => {
      const ns = Array.from(document.querySelectorAll('#myBench .niche'));
      const xs = Array.from(new Set(ns.map(n => Math.round(n.getBoundingClientRect().x))));
      const nb = ns[0].getBoundingClientRect();
      const nm = document.querySelector('#myBench .niche .cbar .nm');
      const battle = document.querySelector('.battle');
      const br = battle.getBoundingClientRect();
      const cs = getComputedStyle(battle);
      const ln = document.querySelector('.lane').getBoundingClientRect();
      return {
        n: ns.length, cols: xs.length,
        w: Math.round(nb.width), h: Math.round(nb.height),
        nameW: nm ? Math.round(nm.getBoundingClientRect().width) : 0,
        nameTxt: nm ? nm.textContent : '',
        battleW: Math.round(br.width), laneH: Math.round(ln.height),
        stackPad: Math.round(parseFloat(cs.paddingTop))
      };
    });
    await ctx.close();
    return r;
  }
  const big = await probe(1440, 900);
  const small = await probe(1024, 640);
  const ok = big.n === 7 && big.cols === 1 && big.w >= 100 && big.h >= 72
    && big.nameW >= 50 && big.battleW >= 520 && big.stackPad >= 50
    && small.cols === 1;
  record('U27', '军营单列 · 格 ≥95×70 + 卡名可读 + 战场顶部留白 ≥50', ok,
    ok ? `1440：7 格单列 ${big.w}×${big.h} · 名宽 ${big.nameW}px「${big.nameTxt}」· 战场 ${big.battleW} · 顶部留白 ${big.stackPad}px｜1024：单列`
      : `1440=${JSON.stringify(big)} 1024=${JSON.stringify(small)}`);
}

// U24 · 卡面效果文字：截断率不能超标（2026-10-26 用户选「变体一」11px/3 行）
//   基线：115 张里被截 ≤ 20 张、被截卡平均隐藏 ≤ 30% 的文本
//   （改之前是 61 张 / 40%；反证：把 clamp 改回 2 行 → 61 张 ⇒ 红）
async function U24(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1300);
  await page.evaluate(() => document.getElementById('menuDex').click());
  await page.waitForTimeout(400);
  await page.evaluate(() => { const t = Array.from(document.querySelectorAll('#dexTabs button')).find(x => /卡池/.test(x.textContent)); if (t) t.click(); });
  await page.waitForTimeout(700);
  const r = await page.evaluate(() => {
    const rows = Array.from(document.querySelectorAll('#dexGrid .dex-card')).map(c => {
      const e = c.querySelector('.heff'); if (!e) return null;
      return { need: e.scrollHeight, have: e.clientHeight, clip: e.scrollHeight > e.clientHeight + 1 };
    }).filter(Boolean);
    const clipped = rows.filter(x => x.clip);
    return {
      total: rows.length, clipped: clipped.length,
      hide: clipped.length ? clipped.reduce((a, x) => a + (x.need - x.have) / x.need, 0) / clipped.length * 100 : 0
    };
  });
  await ctx.close();
  const ok = r.total >= 100 && r.clipped <= 20 && r.hide <= 30;
  record('U24', '卡面效果文字截断率（被截 ≤20 张 / 平均 ≤30%）', ok,
    ok ? `${r.clipped}/${r.total} 被截 · 平均隐藏 ${r.hide.toFixed(0)}%`
      : `${r.clipped}/${r.total} 被截 · 平均隐藏 ${r.hide.toFixed(0)}%（超基线）`);
}

// U22 · 窄屏兜底（S3-14）：<1000 宽 / <600 高 必须拦一层，且可"仍然打开"越过
async function U22(browser) {
  // ① 手机竖屏
  const c1 = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const p1 = await c1.newPage();
  await p1.goto(URL_BASE, { waitUntil: 'load' });
  await p1.waitForTimeout(1200);
  const a = await p1.evaluate(() => {
    const g = document.getElementById('narrowGate');
    return {
      narrow: document.body.classList.contains('is-narrow'),
      disp: g ? getComputedStyle(g).display : 'missing',
      txt: g ? g.innerText : ''
    };
  });
  await p1.evaluate(() => { const b = document.getElementById('ngGo'); if (b) b.click(); });
  await p1.waitForTimeout(250);
  const b2 = await p1.evaluate(() => {
    const g = document.getElementById('narrowGate');
    return { narrow: document.body.classList.contains('is-narrow'), disp: g ? getComputedStyle(g).display : 'missing' };
  });
  await c1.close();
  // ② 1024×640 不该触发
  const c2 = await browser.newContext({ viewport: { width: 1024, height: 640 } });
  const p2 = await c2.newPage();
  await p2.goto(URL_BASE, { waitUntil: 'load' });
  await p2.waitForTimeout(1100);
  const c = await p2.evaluate(() => {
    const g = document.getElementById('narrowGate');
    return { narrow: document.body.classList.contains('is-narrow'), disp: g ? getComputedStyle(g).display : 'missing' };
  });
  await c2.close();
  const ok = a.narrow && a.disp === 'grid' && /1024/.test(a.txt)
    && !b2.narrow && b2.disp === 'none'
    && !c.narrow && c.disp === 'none';
  record('U22', '窄屏兜底（<1000 宽拦截 / 可越过 / 1024 不误伤）', ok,
    ok ? `390×844 → 拦截并可越过；1024×640 → 不触发` :
      `390=${JSON.stringify(a)} 越过后=${JSON.stringify(b2)} 1024=${JSON.stringify(c)}`);
}

// U23 · 首屏骨架（S3-15）：骨架必须"早"（紧跟 <body>）+ 首帧后必须撤掉 + FCP 护栏
async function U23(browser) {
  const fs = require('fs');
  let gap = -1;
  try {
    const raw = fs.readFileSync(targetArg, 'utf8');
    const iBody = raw.indexOf('<body');
    const iVeil = raw.indexOf('bootVeil');
    gap = (iBody >= 0 && iVeil > iBody) ? (iVeil - iBody) : -1;
  } catch (e) { gap = -1; }
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1300);
  const m = await page.evaluate(() => ({
    veil: !!document.getElementById('bootVeil'),
    fcp: Math.round((performance.getEntriesByType('paint').find(e => e.name === 'first-contentful-paint') || {}).startTime || 0),
    title: !!document.getElementById('menuStart')
  }));
  await ctx.close();
  // 结构：骨架必须在 <body> 之后 2KB 内（= 早于那 4MB 数据脚本）；运行时：已撤掉；FCP < 900ms 作回归护栏
  const ok = gap >= 0 && gap < 2048 && !m.veil && m.title && m.fcp > 0 && m.fcp < 900;
  record('U23', '首屏骨架（早于数据脚本 + 首帧后撤掉 + FCP < 900ms）', ok,
    ok ? `骨架距 <body> ${gap} 字节 · 已撤掉 · FCP ${m.fcp}ms` :
      `gap=${gap} veil=${m.veil} title=${m.title} fcp=${m.fcp}`);
}

// U20 · 内容总览必须从首页可达（S3-12）
//   断言：首页 6 颗按钮（2026-11-19 IA 改版：2 主模式 + 4 次级，旧版 5 颗；含「卡牌图鉴」）
//         → 点开 #dexScreen → 5 个页签（含征途专属）+ 规则条数 > 0 + 全卡池非空
async function U20(browser) {
  const { ctx, page } = await newPage(browser);
  const home = await page.evaluate(() => {
    const bs = Array.from(document.querySelectorAll('#titleScreen .title-btns button')).filter(b => b.offsetHeight > 0);
    return { n: bs.length, hasDex: !!document.getElementById('menuDex'), labels: bs.map(b => b.innerText.trim()) };
  });
  const dex = await page.evaluate(async () => {
    const b = document.getElementById('menuDex');
    if (!b) return { open: false, why: '首页没有 #menuDex' };
    b.click();
    await new Promise(r => setTimeout(r, 300));
    const scr = document.getElementById('dexScreen');
    const tabs = Array.from(document.querySelectorAll('#dexTabs button'));
    const out = { open: !!scr && scr.classList.contains('open'), tabs: tabs.map(t => t.textContent.trim()), pool: 0, rules: 0 };
    out.rules = (document.getElementById('dexCount') || {}).textContent || '';
    // 点「全卡池」看有没有卡
    const pool = tabs.find(t => /卡池/.test(t.textContent));
    if (pool) {
      pool.click();
      await new Promise(r => setTimeout(r, 400));
      out.pool = document.querySelectorAll('#dexGrid .dex-card').length;      // 真实类名 = .dex-card
      out.poolCount = (document.getElementById('dexCount') || {}).textContent || '';
    }
    return out;
  });
  await ctx.close();
  const ok = home.n === 6 && home.hasDex && dex.open && dex.tabs.length === 5
    && /\d+/.test(dex.rules) && dex.pool > 60 && /\d+ 张/.test(dex.poolCount || '');
  record('U20', '内容总览从首页可达（6 按钮 + 4 页签 + 卡池非空）', ok,
    ok ? `按钮 ${home.n} 颗（含卡牌图鉴）· 页签 ${dex.tabs.join('/')} · ${dex.rules} · ${dex.poolCount}`
      : `按钮=${JSON.stringify(home.labels)} dex=${JSON.stringify(dex)}`);
}

// U21 · R4：玩家可见层不得出现「拍 N」（编号只许在 ☰ 开发视图）
//   扫三处可见文本：首页 / 图鉴四页签 / 对局中
async function U21(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const scan = () => page.evaluate(() => document.body.innerText || '');
  const hits = [];
  const chk = (where, txt) => {
    const m = txt.match(/拍\s*[0-9０-９]/g) || [];
    const w = txt.match(/拍位/g) || [];
    if (m.length) hits.push(where + ':' + m.join(','));
    if (w.length) hits.push(where + ':拍位');
  };
  chk('首页', await scan());
  // 图鉴四个页签
  await page.evaluate(() => { const b = document.getElementById('menuDex'); if (b) b.click(); });
  await page.waitForTimeout(400);
  const tabN = await page.evaluate(() => document.querySelectorAll('#dexTabs button').length);
  for (let i = 0; i < tabN; i++) {
    await page.evaluate((k) => { const t = document.querySelectorAll('#dexTabs button')[k]; if (t) t.click(); }, i);
    await page.waitForTimeout(250);
    chk('图鉴' + (i + 1), await scan());
  }
  await page.evaluate(() => { const b = document.getElementById('dexClose'); if (b) b.click(); });
  // 对局中
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) { if (t.onclick) t.onclick({}); else t.click(); } });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  chk('对局', await scan());
  await ctx.close();
  record('U21', 'R4：玩家可见层无「拍 N」', hits.length === 0, hits.length ? hits.join(' ｜ ') : '首页 / 图鉴 4 页 / 对局 均 0 命中');
}

// U19 · 选格位：合法落点必须"亮到不用找"，点错必须给回声（S2-08）
//   ① 点一张可出单位 → body.placing + 军营 7 格高亮（背景 alpha ≥ .3）+ 轨道压暗
//   ② 点中央轨道（非法）→ toast 带「不能放」+ 轨道抖动
//   反证：把 .niche.dropok 的背景改回 16% 且去掉 !important → alpha 不达标 ⇒ 红
async function U19(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1100);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  const sel = await page.evaluate(() => {
    const G = window.G, p0 = G.players[0];
    p0.energyCap = 9; p0.energy = 9; render();
    // ⚠️ 必须挑**单位/统帅**卡：法术牌点下去进的是"选目标"，不会进"选格位"（U19 曾在 dist 上误判）
    const inst = p0.hand.find(c => (c.def.type === '单位' || c.kind === 'commander') && window.MUF.whyNot(G, p0, c) === null);
    if (!inst) return { ok: false, why: '手牌里没有可出的单位' };
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === inst.uid);
    if (!el) return { ok: false, why: '找不到该单位卡面' };
    el.click();
    const n = document.querySelector('.niche.dropok');
    // ⚠️ 不能拿"普通格"做对比基准：选格位时自己的 7 格全都带 .dropok，取不到非高亮样本。
    //    直接判"高亮色是不是金色且够亮"（金 224,179,76 / 旧的被 ensureStyles 压成 8,10,14）。
    const rgb = (el) => {
      const m = /rgba?\(([^)]+)\)/.exec(el ? getComputedStyle(el).backgroundColor : '');
      if (!m) return { r: 0, g: 0, b: 0, a: 0 };
      const q = m[1].split(',').map(parseFloat);
      return { r: q[0], g: q[1], b: q[2], a: q.length > 3 ? q[3] : 1 };
    };
    const A = rgb(n);
    return {
      ok: true,
      placing: document.body.classList.contains('placing'),
      niches: document.querySelectorAll('.niche.dropok').length,
      alpha: A.a,
      gold: A.r,
      laneOp: parseFloat(getComputedStyle(document.querySelector('.lane')).opacity)
    };
  });
  const deny = await page.evaluate(() => {
    const lane = document.querySelectorAll('.lane')[2];
    lane.click();
    const t = document.getElementById('toast');
    return { txt: (t.innerText || '').trim(), shake: lane.classList.contains('shake') };
  });
  await page.waitForTimeout(450);
  const place = await page.evaluate(() => {
    const n = document.querySelector('.niche.dropok');
    if (n) n.click();
    const G = window.G;
    return { benched: window.MUF.benchUnits(G.players[0]).length, placing: document.body.classList.contains('placing') };
  });
  await ctx.close();
  const ok = sel.ok && sel.placing && sel.niches === 7 && sel.alpha >= 0.3 && sel.gold >= 180 && sel.laneOp < 1
    && /不能放/.test(deny.txt) && deny.shake
    && place.benched >= 1 && !place.placing;
  record('U19', '选格位：落点亮到不用找 + 点错有回声 + 放对即退出', ok,
    ok ? `7 格高亮 α=${sel.alpha} R=${sel.gold}（金色）· 轨道压暗到 ${sel.laneOp} · 点错「${deny.txt.slice(0, 12)}…」+ 抖动 · 放好后军营 ${place.benched} 个`
      : `sel=${JSON.stringify(sel)} deny=${JSON.stringify(deny)} place=${JSON.stringify(place)}`);
}

// U6 · 非法操作只说一句人话（S2-07）
//   ① UI：点一张打不出的牌，toast **不含「 / 」**、长度短、带明确原因词
//   ② 引擎：whyNot 能返回**多种不同原因**（cost / stack / phase），不是永远同一句
//   反证：把 UI 文案换回旧的「费用不足 / 阶段不符 / 目标不足」→ ① 红。
async function U6(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1100);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  const r = await page.evaluate(() => {
    const G = window.G, p = G.players[0];
    // ① UI：点第一张打不出的牌
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => e.classList.contains('dis'))
      || document.querySelector('#hand .hc');
    if (el) el.click();
    const toastTxt = ((document.getElementById('toast') || {}).innerText || '').trim();
    // ② 引擎：三种原因码
    const unit = p.hand.find(c => c.def.type === '单位');
    const codes = { cost: null, stack: null, phase: null };
    const savedE = p.energy, savedStack = G.stack.length, savedCombat = G.combat;
    p.energy = 0;
    codes.cost = window.MUF.whyNot(G, p, p.hand[0]);
    p.energy = 99;                       // ⚠️ 必须先排除"费用不足"（它短路在最前面），否则测不到 stack/phase
    if (unit) {
      G.stack.push({ fake: 1 });
      codes.stack = window.MUF.whyNot(G, p, unit);
      G.stack.length = savedStack;
      G.combat = { beat: 5, att: 1, def: 0, attackers: [], blockers: {} };
      codes.phase = window.MUF.whyNot(G, p, unit);
      G.combat = savedCombat;
    }
    p.energy = savedE;
    return { toastTxt, codes, hasUnit: !!unit };
  });
  await ctx.close();
  const t = r.toastTxt;
  const oneSentence = !/\s*\/\s*/.test(t) && t.length > 0 && t.length <= 18;
  const named = /费用不足|军备值不足|缺目标|阶段不符|正在结算|已满级|条件未满足|无可反制|时机不符|弃牌堆为空|不可打出/.test(t);
  const multi = r.codes.cost === 'cost' && r.codes.stack === 'stack' && r.codes.phase === 'phase';
  const ok = oneSentence && named && multi;
  record('U6', '非法操作只说一句人话（且原因分门别类）', ok,
    ok ? `toast「${t}」· 原因码 cost/stack/phase 全对` :
      `toast「${t}」· 单句=${oneSentence} 有因=${named} 多因=${JSON.stringify(r.codes)}`);
}

// U18 · 费用必须"看得见"（S2-06）
//   ① 资源区有可见的「费用」二字 ② pips 圆点数 = 上限、亮灯数 = 当前值
//   ③ 悬停提示是动态真值（不是写死的「3 / 6」）
//   反证：把 renderPips 改回 new Array(cap).map(...)（稀疏数组）→ 点数恒 0 ⇒ 红
async function U18(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => {
    const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
    if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1100);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  const st = await page.evaluate(() => {
    const G = window.G;
    if (!G) return { bad: 'no G' };
    const me = G.players[0];
    me.energyCap = 6; me.energy = 4; render();          // 造 4/6
    const box = document.getElementById('manaBox');
    return {
      dots: document.querySelectorAll('#pips i').length,
      lit: document.querySelectorAll('#pips i.on').length,
      capText: !!box && /费用/.test(box.innerText),
      title: box ? box.title : '',
      gem: (document.querySelector('.managem b') || {}).textContent
    };
  });
  await ctx.close();
  const ok = st.dots === 6 && st.lit === 4 && st.capText && /4 \/ 6/.test(st.title) && st.gem === '4/6';
  record('U18', '费用可见（标签 + pips 点亮 + 悬停真值）', ok,
    ok ? `6 点 / 亮 4 · 字面「费用」· title「${st.title}」` :
      `dots=${st.dots} lit=${st.lit} 标签=${st.capText} gem=${st.gem} title=${st.title}`);
}

// U16 · 文案卫生：首页小字不许"同一件事说两遍"，也不许错别字（S1-4）
//   判据：把 .ntech 按 · 切开，任意两段的最长公共子串 ≥4 字 ⇒ 判为重复
//   （历史 bug：「胜负由引擎实时判定 · … · 胜负实时判定」——「实时判定」四字重复）
async function U16(browser) {
  const { ctx, page } = await newPage(browser);
  const r = await page.evaluate(() => {
    const el = document.querySelector('#titleScreen .ntech');
    const txt = el ? el.innerText.trim() : '';
    const segs = txt.split('·').map(s => s.trim()).filter(Boolean);
    function lcs(a, b) {
      let best = 0;
      for (let i = 0; i < a.length; i++) {
        for (let j = 0; j < b.length; j++) {
          let k = 0;
          while (a[i + k] && a[i + k] === b[j + k]) k++;
          if (k > best) best = k;
        }
      }
      return best;
    }
    let dup = '';
    for (let i = 0; i < segs.length; i++) {
      for (let j = i + 1; j < segs.length; j++) {
        const n = lcs(segs[i], segs[j]);
        if (n >= 4 && !dup) dup = `「${segs[i]}」与「${segs[j]}」重复 ${n} 字`;
      }
    }
    return { txt, segs, dup, pai: /拍位/.test(document.body.innerText) };
  });
  await ctx.close();
  const bad = [];
  if (r.dup) bad.push(r.dup);
  if (r.pai) bad.push('仍有错别字「拍位」');
  record('U16', '首页文案卫生（无重复句 / 无「拍位」错字）', bad.length === 0,
    bad.join('；') || `${r.segs.length} 段文案无重复：${r.segs.join(' · ')}`);
}

// U17 · 结算预览必须与真实结算同构（数据格不许空着）——S1-5
async function U17(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  await page.goto(URL_BASE + '?dev=1', { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  await page.evaluate(() => { const b = Array.from(document.querySelectorAll('button')).find(x => x.innerText.trim() === '新手教程'); if (b) b.click(); });
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const b = document.getElementById('coachSkip'); if (b) b.click(); });
  await page.waitForTimeout(1200);
  await page.evaluate(() => { const b = document.getElementById('menuBtn'); if (b) b.click(); });
  await page.waitForTimeout(300);
  const clicked = await page.evaluate(() => { const b = document.getElementById('devEndWinBtn'); if (!b) return false; b.click(); return true; });
  await page.waitForTimeout(500);
  const st = await page.evaluate(() => {
    const cells = Array.from(document.querySelectorAll('#endStats .st'));
    return {
      open: document.getElementById('endScreen').classList.contains('open'),
      n: cells.length,
      empties: cells.filter(c => !((c.querySelector('b') || {}).textContent || '').trim()).length,
      sub: (document.getElementById('endSub') || {}).textContent || '',
      txt: (document.getElementById('endStats') || {}).innerText || ''
    };
  });
  await ctx.close();
  // ⭐ S3-13：不许再有「引擎判定 —」这种恒为占位的格子
  const noPlaceholder = !/引擎判定/.test(st.txt) && !/—/.test(st.txt);
  const ok = clicked && st.open && st.n >= 4 && st.empties === 0 && !!st.sub.trim() && noPlaceholder;
  record('U17', '结算预览有完整数据格（不再是一张空屏）', ok,
    ok ? `${st.n} 格数据全部非空 · 副标题「${st.sub.slice(0, 16)}」`
      : `clicked=${clicked} open=${st.open} cells=${st.n} empty=${st.empties} 占位=${!noPlaceholder} sub="${st.sub}"`);
}


//   做法：先正常进到 tutor（08 决斗破阵，多候选），再把 pending.options 现场改成 1 个 / 0 个并重渲染，
//        断言面板仍在、卡数对、按钮可用。反证：把 openCmdPick 改成只在 >1 时调用 → 本条红。
async function U15(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  let ready = false;
  for (let attempt = 0; attempt < 4 && !ready; attempt++) {
    await page.goto(URL_BASE, { waitUntil: 'load' });
    await page.waitForTimeout(1100);
    await page.evaluate(() => document.getElementById('menuStart').click());
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const t = document.querySelector('#vsTiles .vs-tile[data-i="7"]');   // 分组后必须按 data-i 取
      if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('vsGo').click());
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const x = document.getElementById('opk'); if (x) x.click(); });
    await page.waitForTimeout(1300);
    ready = await page.evaluate(() => { const b = document.getElementById('cmdPick'); return !!(b && b.classList.contains('open')); });
  }
  let one = null, zero = null;
  if (ready) {
    one = await page.evaluate(() => {
      const G = window.G, box = document.getElementById('cmdPick');
      if (!G || !G.pending || !box) return { open: false, cards: -1, on: -1, btn: '(面板缺失)', enabled: false };
      G.pending.options = [G.pending.options[0]];
      render();
      const ok = document.getElementById('pkOk');
      const b2 = document.getElementById('cmdPick');
      return {
        open: !!(b2 && b2.classList.contains('open')),
        cards: document.querySelectorAll('#pkRow .pk-card').length,
        on: document.querySelectorAll('#pkRow .pk-card.on').length,
        btn: ok.textContent.trim(), enabled: !ok.disabled
      };
    });
    zero = await page.evaluate(() => {
      const G = window.G;
      const b0 = document.getElementById('cmdPick');
      if (!G || !G.pending || !b0) return { open: false, empty: false, btn: '(面板缺失)', enabled: false };
      G.pending.options = [];
      render();
      const ok = document.getElementById('pkOk');
      const b2 = document.getElementById('cmdPick');
      return {
        open: !!(b2 && b2.classList.contains('open')),
        empty: !!document.querySelector('#pkRow .pk-empty'),
        btn: ok.textContent.trim(), enabled: !ok.disabled
      };
    });
  }
  await ctx.close();
  const ok = !!(one && zero && one.open && one.cards === 1 && one.on === 1 && one.enabled
    && zero.open && zero.empty && zero.enabled && /抽 1 张/.test(zero.btn));
  record('U15', '检索面板在 1/0 个候选时也出现（唯一候选默认选中、零候选给空态）', ok,
    ok ? `1 个 → ${one.cards} 张卡（已默认选中）+ 「${one.btn}」；0 个 → 空态 + 「${zero.btn}」`
      : `ready=${ready} one=${JSON.stringify(one)} zero=${JSON.stringify(zero)}`);
}


//   断言：面板打开 + 4 张卡 + 两颗按钮都可点 + 主按钮被接管（不再出现重复的「保留起手」）
//   再各跑一次：点「全部重抽」/「保留起手」→ 战报各出现对应日志、手牌回到 4 张。
// U14 · 起手换牌也必须是"看得清 4 张牌"的面板（机制仍是全有或全无）
async function U14(browser) {
  async function run(which) {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(URL_BASE, { waitUntil: 'load' });
    await page.waitForTimeout(1100);
    await page.evaluate(() => document.getElementById('menuStart').click());
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const t = document.querySelectorAll('#vsTiles .vs-tile')[0];
      if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('vsGo').click());
    await page.waitForTimeout(1500);
    const st = await page.evaluate(() => {
      const box = document.getElementById('mullPick');
      const cards = document.querySelectorAll('#mkRow .pk-card');
      const k = document.getElementById('opk'), r = document.getElementById('opr');
      const mb = document.getElementById('mainBtn');
      const vis = el => { if (!el) return false; const rc = el.getBoundingClientRect(); return rc.width > 0 && getComputedStyle(el).visibility !== 'hidden'; };
      // 主按钮上不能再出现「保留起手」（重复入口）
      const mbTxt = (document.getElementById('mainBtnText') || {}).textContent || '';
      return {
        open: !!(box && box.classList.contains('open')),
        cards: cards.length,
        keep: !!(vis(k) && !k.disabled), redraw: !!(vis(r) && !r.disabled),
        dupMain: /保留起手/.test(mbTxt), mainTxt: mbTxt
      };
    });
    const clicked = await page.evaluate((w) => {
      const el = document.getElementById(w === 'redraw' ? 'opr' : 'opk');
      if (!el) return false;
      el.click(); return true;
    }, which);
    if (!clicked) { await ctx.close(); return { ...st, hand: -1, log: '(没有 #opk/#opr：面板未建立)' }; }
    await page.waitForTimeout(1500);
    const after = await page.evaluate(() => {
      const G = window.G;
      return { hand: G.players[G.human].hand.length, log: G.log.filter(l => /重抽|保留起手/.test(l)).join(' ｜ ') };
    });
    await ctx.close();
    return { ...st, ...after };
  }
  const a = await run('redraw');
  const b = await run('keep');
  // ⚠️ 不能再断言 hand===4：换牌结算后引擎会立刻跑「检索统帅」，手牌会变成 5。
  //    精确判据用战报：「手牌 4，牌库 29」只可能来自换牌那一步。
  const ok = a.open && a.cards === 4 && a.keep && a.redraw && !a.dupMain
    && a.hand >= 4 && /全部重抽（4 张洗回/.test(a.log) && /手牌 4，牌库 29/.test(a.log)
    && b.open && b.cards === 4 && b.hand >= 4 && /保留起手（不换牌）/.test(b.log);
  record('U14', '起手换牌面板（4 张可见 + 两颗按钮 + 主按钮不重复）', ok,
    ok ? `面板 ${a.cards} 张 · 重抽/保留各一局，战报均记「手牌 4，牌库 29」· 主按钮「${a.mainTxt}」`
      : `open=${a.open} cards=${a.cards} keep=${a.keep} redraw=${a.redraw} dupMain=${a.dupMain} hand=${a.hand}/${b.hand} log=${a.log}`);
}


//   做法（单局内自证，避免两局牌序不同导致误判）：
//     用跨阵营预组（08 决斗破阵 = 3 个不同统帅）开一局，选**最后一个**候选，然后断言
//       ① 选中的那位确实进了手牌
//       ② 第一个候选**没有**进手牌（若引擎仍取第一张，这条必红）
//   反证：把引擎改回 deck.findIndex(commander) → 面板不出现 ⇒ 本条红。
async function U13(browser) {
  async function attempt() {
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    await page.goto(URL_BASE, { waitUntil: 'load' });
    await page.waitForTimeout(1100);
    await page.evaluate(() => document.getElementById('menuStart').click());
    await page.waitForTimeout(600);
    await page.evaluate(() => {
      const t = document.querySelector('#vsTiles .vs-tile[data-i="7"]');   // 08 决斗破阵（3 个不同统帅）
      // ⚠️ 2026-11-02 起 vs-tile 按阵营分组，DOM 顺序 ≠ 卡组编号 —— 必须按 data-i 取，别用位置
      if (t) { if (t.onclick) t.onclick({ preventDefault() { }, stopPropagation() { } }); else t.click(); }
    });
    await page.waitForTimeout(400);
    await page.evaluate(() => document.getElementById('vsGo').click());
    await page.waitForTimeout(1500);
    await page.evaluate(() => { const b = document.getElementById('opk'); if (b) b.click(); });   // 保留起手
    // 轮询等面板（或等确认已自动跳过）
    let st = null;
    for (let i = 0; i < 12; i++) {
      await page.waitForTimeout(250);
      st = await page.evaluate(() => {
        const box = document.getElementById('cmdPick');
        const G = window.G;
        return {
          open: !!(box && box.classList.contains('open')),
          created: !!box,
          cards: Array.from(document.querySelectorAll('#pkRow .pk-card')).map(z => z.getAttribute('data-name')),
          stage: G && G.pending ? G.pending.stage : null,
          nopt: (G && G.pending && G.pending.options) ? G.pending.options.length : 0
        };
      });
      if (st.open || st.stage !== 'tutor') break;
    }
    let res = { ...st, hand: null, picked: '', first: (st.cards || [])[0] || '' };
    if (st.open && st.cards.length >= 2) {
      const k = st.cards.length - 1;
      res.picked = st.cards[k];
      await page.evaluate((i) => {
        const c = document.querySelectorAll('#pkRow .pk-card')[i];
        if (c) c.click();
        document.getElementById('pkOk').click();
      }, k);
      await page.waitForTimeout(1100);
      res.hand = await page.evaluate(() => {
        const G = window.G;
        return G ? G.players[G.human].hand.filter(c => c.kind === 'commander').map(c => c.def.name) : null;
      });
    }
    await ctx.close();
    return res;
  }
  // 起手可能抽走 2 位统帅 ⇒ 候选只剩 1 档（走自动路径）。这不是缺陷，换一局再验。
  let res = null;
  for (let i = 0; i < 4; i++) {
    const r = await attempt();
    if (r.open && r.cards && r.cards.length >= 2) { res = r; break; }
    res = res || r;
  }
  const hand = (res && res.hand) || [];
  const ok = !!(res && res.open && res.cards.length >= 2 && res.picked
    && hand.indexOf(res.picked) >= 0 && hand.indexOf(res.first) < 0);
  record('U13', '开局检索是玩家的选择（选最后一位 → 手牌是它、不是第一位）', ok,
    ok ? `候选 ${res.cards.length} 档 → 选「${res.picked}」，手牌 ${JSON.stringify(hand)}（第一位「${res.first}」未入手）`
      : `面板=${res && res.open} 候选=${JSON.stringify((res && res.cards) || [])} 选中=${res && res.picked} 手牌=${JSON.stringify(hand)}`);
}



async function U12(browser) {
  const { ctx, page } = await newPage(browser);
  const r = await page.evaluate(() => {
    const b = document.getElementById('menuShop');
    if (!b) return { ok: false, why: '没有 #menuShop' };
    const badge = b.querySelector('.soon');
    const cs = getComputedStyle(b);
    const bcs = badge ? getComputedStyle(badge) : null;
    const br = badge ? badge.getBoundingClientRect() : null;
    const badgeVisible = !!(badge && br.width > 0 && bcs.visibility !== 'hidden' && +bcs.opacity > 0.1);
    // 与可用按钮"看起来不一样"：虚线 / filter / 降透明度，三者有其二即算可辨
    // ⚠️ 不能只认 opacity：`.title-btns button` 的入场动画终帧持有 opacity:1，会吃掉 opacity 弱化
    const cues = [];
    if (cs.borderTopStyle === 'dashed') cues.push('虚线');
    if (cs.filter && cs.filter !== 'none') cues.push('filter');
    if (+cs.opacity < 0.7) cues.push('opacity');
    const distinct = cues.length >= 2;
    return {
      ok: badgeVisible && distinct,
      txt: badge ? (badge.textContent || '').trim() : '',
      op: cs.opacity,
      cues: cues.join('+'),
      why: !badgeVisible ? '角标不可见' : (!distinct ? '按钮没有视觉弱化（可辨线索只有 ' + (cues.join('+') || '无') + '）' : '')
    };
  });
  if (r.ok) {
    await page.evaluate(() => document.getElementById('menuShop').click());
    await page.waitForTimeout(400);
    const t = await page.evaluate(() => {
      const el = document.getElementById('toast');
      return { cls: el.className, txt: (el.innerText || '').trim() };
    });
    r.ok = /show/.test(t.cls) && /未开放|即将|不可用/.test(t.txt);
    if (!r.ok) r.why = '点击没有给出解释：' + t.txt.slice(0, 20);
    else r.why = `角标「${r.txt}」· 可辨线索 ${r.cues} · toast「${t.txt.slice(0, 22)}…」`;
  }
  await ctx.close();
  record('U12', '未开放入口自带状态（角标 + 弱化 + 点击有解释）', r.ok, r.why);
}


async function U11(browser) {
  const { ctx, page } = await newPage(browser);
  const r = await page.evaluate(() => {
    const btn = document.getElementById('menuBtn');
    if (btn) btn.click();                      // 顺带验证"打开菜单会重新渲染"
    const el = document.getElementById('verstamp');
    return {
      txt: el ? (el.textContent || '').trim() : '(缺失)',
      hasMeta: !!window.MUF_VERSION,
      meta: window.MUF_VERSION || null
    };
  });
  await ctx.close();
  let ok, detail;
  if (r.hasMeta) {
    ok = /^版本 v\d+\.\d+\.\d+/.test(r.txt) && !/DEV|未注入/.test(r.txt);
    detail = '发布版 → ' + r.txt;
  } else {
    ok = /开发版/.test(r.txt) && !/DEV · 未发布/.test(r.txt);
    detail = '开发版 → ' + r.txt;
  }
  record('U11', '版本戳说真话（真版本号 / 老实说不注入）', ok, detail);
}


/* ==========================================================================
 * U36 · 伤害/增益飘字必须真的被看见（2026-10-29）
 * --------------------------------------------------------------------------
 * 背景：原 floatOn 把 .dmgnum 挂进**目标单位的宿主容器**（军营 = .niche、城池 = .city，
 *       两者都是 overflow:hidden），而 .dmgnum 自身又是 top:-14px + @floatUp 上浮 30px
 *       ⇒ 上浮全程被容器逐步裁掉。
 *
 * 判据不落 DOM，落玩家层。同一个飘字要**同时**满足两条才算"可读"：
 *   ① 不透明度 ≥ 0.5（否则那只是淡入淡出的某一帧，不是被读到的数字）
 *   ② 自身矩形里 5×5 采样点，至少 60% 的点**最顶层绘制元素**是这个飘字
 *      命中测试顺序 = 绘制顺序 ⇒ 这一条同时覆盖「被 overflow 裁掉」和「被别的东西压住」
 *
 * 断言两条：
 *   · 可读帧数 ≥ 5（×60ms = 300ms；动画总长 1000ms）
 *   · 可见期间的最低可见度 ≥ 0.9（能看到的时候必须是完整的数字，不是半截）
 *
 * 对照组：同一套判据作用于城池飘字。若对照也不达标 ⇒ 是量具坏了，不是修好了。
 * ⚠️ 反证记录：改前实测军营/城池**均只有 2 帧可读、最低可见度 0.4**；
 *    若哪天两个都变成「一个飘字都没有」而本条反而绿，先看 oneEvent 有没有真的跑到。
 * ========================================================================== */
const U36_MEASURE = () => {
  return Array.from(document.querySelectorAll('.dmgnum')).map(d => {
    const r = d.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { txt: d.textContent, frac: 0, opacity: 0 };
    const keep = d.style.pointerEvents;
    d.style.pointerEvents = 'auto';            // ⚠️ 仅取样期间临时开，取完立刻还原（不影响绘制）
    let hit = 0, total = 0; const blockers = {};
    for (let i = 1; i <= 5; i++) {
      for (let j = 1; j <= 5; j++) {
        const x = r.left + r.width * i / 6, y = r.top + r.height * j / 6;
        total++;
        if (x < 0 || y < 0 || x > innerWidth || y > innerHeight) continue;
        const stack = document.elementsFromPoint(x, y);
        if (stack.length && stack[0] === d) hit++;
        else {
          const t = stack[0];
          const k = t ? t.tagName + '.' + String(t.className).slice(0, 20) : '(被裁/出屏)';
          blockers[k] = (blockers[k] || 0) + 1;
        }
      }
    }
    d.style.pointerEvents = keep;
    return {
      txt: d.textContent, host: d.parentElement ? (d.parentElement.id || String(d.parentElement.className)) : '(none)',
      frac: total ? +(hit / total).toFixed(2) : 0,
      opacity: +getComputedStyle(d).opacity,
      blockers: Object.keys(blockers).slice(0, 2).map(k => k + '×' + blockers[k]).join('|')
    };
  });
};

async function U36(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);

  // 真实路径进对局
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  // 真实路径出一张单位到军营
  const uid = await page.evaluate(() => {
    const G2 = window.G, p0 = G2.players[0], M = window.MUF;
    p0.energyCap = 9; p0.energy = 9; render();
    const c = p0.hand.find(x => x.def.type === '单位' && M.whyNot(G2, p0, x) === null);
    if (!c) return null;
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
    if (el) el.click();
    return c.uid;
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const free = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc')); if (free) free.click(); });
  await page.waitForTimeout(900);
  const benchUid = await page.evaluate(() => { const u = (G.players[0].bench || []).filter(Boolean)[0]; return u ? u.uid : null; });

  const sample = async () => {
    const rows = [];
    for (let i = 0; i < 16; i++) {
      const s = await page.evaluate(U36_MEASURE);
      s.forEach(m => rows.push({ frac: m.frac, op: m.opacity, host: m.host, blk: m.blockers }));
      await page.waitForTimeout(60);
    }
    const good = rows.filter(r => r.op >= 0.5);
    return {
      seen: rows.length,
      readableFrames: good.filter(r => r.frac >= 0.6).length,
      minFrac: good.length ? Math.min.apply(null, good.map(r => r.frac)) : -1,
      host: rows.length ? rows[0].host : '(无飘字)',
      worst: (good.filter(r => r.frac < 0.6)[0] || {}).blk || ''
    };
  };

  const bad = [];
  if (!uid || benchUid === null) {
    bad.push('没能走通"出牌到军营"，被测场景没建立起来');
  } else {
    await page.evaluate((u) => {
      const p = G.players[0];
      const t = (p.bench || []).filter(Boolean).filter(x => x.uid === u)[0];
      oneEvent({ t: 'hurt', uid: u, n: 2, owner: t.owner, name: t.name });
    }, benchUid);
    const bench = await sample();
    if (!bench.seen) bad.push('军营 hurt 后压根没有飘字（oneEvent 没跑到？）');
    else {
      if (bench.readableFrames < 5) bad.push(`军营飘字可读仅 ${bench.readableFrames} 帧（要 ≥5）· 遮挡=${bench.worst || '无'}`);
      if (bench.minFrac < 0.9) bad.push(`军营飘字可见期间最低可见度 ${bench.minFrac}（要 ≥0.9）· 宿主=${bench.host}`);
    }

    await page.waitForTimeout(400);
    await page.evaluate(() => { oneEvent({ t: 'city', idx: 0, n: 3 }); });
    const city = await sample();
    if (!city.seen) bad.push('城池 hurt 后压根没有飘字（连对照组都空 ⇒ 量具坏了）');
    else {
      if (city.readableFrames < 5) bad.push(`城池飘字（对照）可读仅 ${city.readableFrames} 帧（要 ≥5）· 遮挡=${city.worst || '无'}`);
      if (city.minFrac < 0.9) bad.push(`城池飘字（对照）最低可见度 ${city.minFrac}（要 ≥0.9）· 宿主=${city.host}`);
    }
  }
  if (errs.length) bad.push('JS 异常：' + errs.slice(0, 2).join('｜'));
  await ctx.close();
  record('U36', '伤害飘字在军营/城池上全程可读（不再被容器裁掉）', bad.length === 0,
    bad.length ? bad.join('；') : '军营与城池飘字在 1s 动画全程 100% 可见（宿主已迁至 body 层）');
}


/* ==========================================================================
 * U37 · 结算批「先演后画」：伤害演在战场上的卡，之后才 render + 收兵
 * --------------------------------------------------------------------------
 * 背景：原来 advance() 是「跑 → render() 画终态 → playEvents() 倒回去讲」。
 *       而引擎 resolveCombat 第 ⑤ 步已经把幸存单位搬回军营 ⇒ render 画出来时它们就在军营，
 *       于是伤害/阵亡只能打在【军营的卡】上 —— 整个战斗看起来发生在军营里。
 * 判据（落在玩家可见层）：
 *   ① 结算批里 hurt 事件的目标元素必须落在 #battle（战场），不是 #myBench
 *   ② 顺序必须是：hurt … → render → move（收兵）
 * 反证：renderAndPlay(b, a, false)（= 旧的先画后演）→ hurt 落到军营、且 render 在 hurt 之前 → 本条红。
 * ========================================================================== */
async function U37(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id) {
      const c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A1 = put(P, UNIT[0]), A2 = put(P, UNIT[1]);
    if (!A1 || !A2) return { bad: '没造出单位' };
    A1.atk = 3; A1.hp = 4; A1.maxHp = 4;
    A2.atk = 3; A2.hp = 4; A2.maxHp = 4;
    O.energy = 0;
    // 摆上战场并 render —— 模拟拍 3/4 之后的画面
    P.bench = []; P.field = [A1, A2]; A1.zone = 'field'; A2.zone = 'field';
    g.combat = { beat: 7, att: P, def: O, pairs: [], attackers: [A1, A2] };
    render();
    const b = snapState();
    // 埋点
    const trace = [];
    const oRender = window.render, oOne = window.oneEvent;
    window.render = function () {
      // ⭐ 记录 render 那一刻战场上是否已有卡挂上 .retreat ⇒ 证明"撤退是在战场上演的、演完才画"
      trace.push({ k: 'render', retreat: document.querySelectorAll('.cc.retreat').length });
      return oRender.apply(this, arguments);
    };
    window.oneEvent = function (e) {
      let where = '—';
      const el = (e && e.uid != null) ? elByUid(e.uid) : null;
      if (el) where = el.closest('#myBench') ? '军营' : el.closest('#battle') ? '战场' : '其它';
      else if (e && e.t === 'city') where = '城池';
      trace.push({ k: e.t, where: where });
      return oOne.apply(this, arguments);
    };
    // 引擎侧完成结算
    A1.hp = 2;
    P.field = []; P.bench = [A1, A2]; A1.zone = 'bench'; A2.zone = 'bench';
    O.cityHp -= 3;
    g.combat = null;
    const a = snapState();
    renderAndPlay(b, a, true);
    await new Promise(r => setTimeout(r, 2600));
    window.render = oRender; window.oneEvent = oOne;
    return { trace: trace };
  });

  await ctx.close();
  const tr = res.trace || [];
  const hurts = tr.filter(x => x.k === 'hurt');
  const iRender = tr.findIndex(x => x.k === 'render');
  const iFirstHurt = tr.findIndex(x => x.k === 'hurt');
  const hurtOnField = hurts.length > 0 && hurts.every(x => x.where === '战场');
  const orderOK = iFirstHurt >= 0 && iRender > iFirstHurt;
  const renderStep = tr[iRender] || {};
  const retreatBeforeRender = (renderStep.retreat || 0) > 0;      // 撤退在 render 之前就挂在战场卡上
  const ok = !res.bad && hurtOnField && orderOK && retreatBeforeRender && errs.length === 0;
  record('U37', '结算批先演后画：伤害打在战场卡上，撤退演完才 render', ok,
    ok ? `hurt ${hurts.length} 条全部落在战场；render 在第 ${iRender + 1} 步（hurt 之后），此刻已有 ${renderStep.retreat} 张卡挂 .retreat`
      : (res.bad || `hurt 落点=${hurts.map(h => h.where).join(',') || '(无)'} ; 首次hurt=${iFirstHurt} render=${iRender} ; render时retreat=${renderStep.retreat || 0} ; errs=${errs.length}`));
}

/* ==========================================================================
 * U39 · 回营合并成一拍（不是 N 条各播），阵亡的不留"尸体站着"
 * --------------------------------------------------------------------------
 * 背景：原来每存活单位各一条 move 事件、各 260ms（实测 3 个单位 780ms = 结算时长 38.6%），
 *       而那时 render 已经画完、单位早站在军营里 ⇒ move 只能让军营格子闪一下，零信息。
 * 判据：
 *   ① 回营不再产生 oneEvent 的 `move` 事件（合并成一拍，走 playRetreat）
 *   ② render 那一刻，只有**存活**的卡挂上了 `.cc.retreat`（数量 = 存活数）
 *   ③ 阵亡的卡在同一拍里被隐去（opacity 0），不会"已经死了还站着"
 * 反证：把 playRetreat 换回 playEvents(回营事件) → ①③ 红。
 * ========================================================================== */
async function U39(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id) {
      const c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A1 = put(P, UNIT[0]), A2 = put(P, UNIT[1]);
    if (!A1 || !A2) return { bad: '没造出单位' };
    A1.atk = 3; A1.hp = 4; A1.maxHp = 4;
    A2.atk = 3; A2.hp = 4; A2.maxHp = 4;
    O.energy = 0;
    P.bench = []; P.field = [A1, A2]; A1.zone = 'field'; A2.zone = 'field';
    g.combat = { beat: 7, att: P, def: O, pairs: [], attackers: [A1, A2] };
    render();
    const b = snapState();

    const seen = { moves: 0, renders: 0, retreatAtRender: -1, deadOpacity: null, deadUid: A2.uid };
    const oRender = window.render, oOne = window.oneEvent;
    window.render = function () {
      seen.renders++;
      seen.retreatAtRender = document.querySelectorAll('.cc.retreat').length;
      const de = elByUid(A2.uid);
      seen.deadOpacity = de ? (de.style.opacity || '1') : '(已不在DOM)';
      return oRender.apply(this, arguments);
    };
    window.oneEvent = function (e) { if (e && e.t === 'move') seen.moves++; return oOne.apply(this, arguments); };

    // 结算：A1 受伤活下来回军营；A2 阵亡（从战场消失）
    A1.hp = 2;
    P.field = []; P.bench = [A1]; A1.zone = 'bench'; A2.zone = 'field';
    O.cityHp -= 3; g.combat = null;
    const a = snapState();
    renderAndPlay(b, a, true);
    await new Promise(r => setTimeout(r, 2800));
    window.render = oRender; window.oneEvent = oOne;
    return { seen: seen };
  });

  await ctx.close();
  const s = res.seen || {};
  const ok = !res.bad && s.moves === 0 && s.retreatAtRender === 1 && s.deadOpacity === '0'
    && s.renders === 1 && errs.length === 0;
  record('U39', '回营合并成一拍（不再是 N 条 move），阵亡的不留尸体站着', ok,
    ok ? `oneEvent 的 move 事件 = 0 条；render 时 1 张卡挂 .retreat（= 存活数）；阵亡卡 opacity=0`
      : (res.bad || `move=${s.moves}（应 0）retreatAtRender=${s.retreatAtRender}（应 1）deadOpacity=${s.deadOpacity}（应 0）renders=${s.renders}（应 1）errs=${errs.length}`));
}

/* ==========================================================================
 * U45 · 「确认防守」必须有一次思考延迟（全回合的情绪峰值不能零延迟冲过去）
 * --------------------------------------------------------------------------
 * 背景：withThink 只覆盖 5 个主动作（宣布进攻/确认出击/结束行动/结束回合/过牌），
 *       **恰恰漏掉「确认防守」**——一次 6 单位大交换就在这一下之后，却没有任何呼吸。
 *       而"结束回合"这种平淡动作反而有 2.2s 延迟。延迟给错了地方。
 * 判据（玩家可见层）：点下去之后 ① `ui.think` 置位（输入被挡）② `#thinkChip` 带 .show
 *       ③ 200ms 后仍在等待中（说明不是一个瞬时动作）。
 * 反证：去掉 withThink 包裹 → 三项全不成立 → 本条红。
 * ========================================================================== */
async function U45(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id) {
      const c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A1 = put(P, UNIT[0]), B1 = put(O, UNIT[1]);
    if (!A1 || !B1) return { bad: '没造出单位' };
    O.energy = 0;
    P.bench = []; P.field = [A1]; A1.zone = 'field';
    O.bench = O.bench.filter(function (u) { return u && u.uid !== B1.uid; });
    O.field = [B1]; B1.zone = 'field';
    g.combat = { beat: 5, att: P, def: O, pairs: [{ attackerUid: A1.uid, blockerUid: null }], attackers: [A1] };
    g.pending = { type: 'block' };
    render();
    await new Promise(r => setTimeout(r, 300));
    const mb = document.getElementById('mainBtn');
    const label = (mb.innerText || '').trim();
    if (label.indexOf('确认防守') < 0) return { bad: '主按钮不是「确认防守」，当前=' + label };
    window.ui.think = false;
    if (mb.onclick) mb.onclick();
    const chipEl = document.getElementById('thinkChip');
    const now = { think: !!window.ui.think, chip: !!(chipEl && chipEl.classList.contains('show')) };
    await new Promise(r => setTimeout(r, 220));
    const later = { think: !!window.ui.think };
    return { label: label, now: now, later: later };
  });

  await ctx.close();
  const ok = !res.bad && res.now && res.now.think && res.now.chip && res.later && res.later.think && errs.length === 0;
  record('U45', '「确认防守」有思考延迟（情绪峰值不再零延迟冲过去）', ok,
    ok ? '点下后 ui.think 置位 + thinkChip 显示，220ms 后仍在等待中'
      : (res.bad || `now=${JSON.stringify(res.now)} later=${JSON.stringify(res.later)} errs=${errs.length}`));
}

/* ==========================================================================
 * U44 · 伤害分档：不同伤害量必须"看得出轻重"
 * --------------------------------------------------------------------------
 * 背景：原来 2 点与 8 点的飘字**完全一样**（都是 24px 同色）⇒ 玩家读不出这一下有多重，
 *       这是"打牌没手感"的直接原因之一。
 * 判据（落在玩家可见层，用 getComputedStyle 而非看 class）：
 *   ① −8 的字号必须明显大于 −2（至少差 8px）
 *   ② 两者颜色不同
 * 反证：把 sevClass 恒返回 'sev2' → 字号相同 → 本条红。
 * ========================================================================== */
async function U44(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0];
    [P].forEach(p => { p.bench = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id) {
      const c = { uid: (Math.random() * 1e7 | 0), def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const U1 = put(P, UNIT[0]), U2 = put(P, UNIT[1]);
    if (!U1 || !U2) return { bad: '没造出单位' };
    render();
    await new Promise(r => setTimeout(r, 400));
    oneEvent({ t: 'hurt', uid: U1.uid, n: 2, owner: 0, name: U1.name });
    oneEvent({ t: 'hurt', uid: U2.uid, n: 8, owner: 0, name: U2.name });
    await new Promise(r => setTimeout(r, 60));
    const nodes = Array.from(document.querySelectorAll('.dmgnum'));
    function pick(txt) {
      const el = nodes.find(x => (x.textContent || '').indexOf(txt) >= 0);
      if (!el) return null;
      const cs = getComputedStyle(el);
      return { size: parseFloat(cs.fontSize), color: cs.color, vis: +cs.opacity };
    }
    return { small: pick('−2'), big: pick('−8') };
  });

  await ctx.close();
  const a = res.small, b = res.big;
  const ok = !res.bad && !!a && !!b && (b.size - a.size >= 8) && (a.color !== b.color) && errs.length === 0;
  record('U44', '伤害分档：不同伤害量的飘字看得出轻重', ok,
    ok ? `−2 → ${a.size}px ${a.color} ｜ −8 → ${b.size}px ${b.color}`
      : (res.bad || `small=${JSON.stringify(a)} big=${JSON.stringify(b)} errs=${errs.length}`));
}

/* ==========================================================================
 * U46 · 上阵不再是"格子闪一下"：军营 → 战场走飞行落位，且落点不会永久隐藏
 * --------------------------------------------------------------------------
 * 背景：「确认出击」那批原来是 N 条 move × 260ms ≈ 1040ms（4 个单位）的**空信息**——
 *       卡是瞬移的（只给军营格子加个 arrive-slot 闪一下），玩家看不出"谁出去了、走的是哪一轨"。
 * 判据（全部读 DOM / getComputedStyle，不看 class）：
 *   ① 播放期间必须真的出现 .flyCard（装饰飞行体）
 *   ② 飞行期间落点卡必须隐形（否则同一张卡会同时出现两份：落点一份 + 飞行体一份），落地后必须恢复
 *   ③ 全部播完后，战场上不允许有任何卡停在 opacity:0（那等于丢卡）
 *   ④ 飞行体里不许有 .cc（铁律：不许出现第二份 data-uid）
 *   ⑤ 节奏：最后一个上阵事件必须明显早于旧的 260ms×N
 * 反证：把 oneEvent 里 flyCardTo 那一段删掉（回落成 arrive-slot）→ ①红；
 *       把 reveal() 的两处兜底删掉 → ③红。
 * ========================================================================== */
async function U46(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 90000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const us = [put(P, UNIT[0], 1), put(P, UNIT[1], 2), put(P, UNIT[2], 3)];
    if (us.some(u => !u)) return { bad: '没造出单位' };
    // 先画一次：军营里必须真有卡（飞行起点要在 render 之前抓得到矩形）
    render();
    await new Promise(r => setTimeout(r, 280));
    const N = us.length;
    const withArt = us.filter(u => { const el = elByUid(u.uid); return el && el.querySelector('.ca img'); }).length;

    const b = snapState();
    const t0 = performance.now();
    const moveAt = [];
    const oOne = window.oneEvent;
    window.oneEvent = function (e) {
      if (e && e.t === 'move' && e.from === 'bench' && e.to === 'field') moveAt.push(Math.round(performance.now() - t0));
      return oOne.apply(this, arguments);
    };
    // 模拟「确认出击」：军营 → 战场（引擎侧一次搬完，演出层负责把它讲清楚）
    P.bench = []; P.field = us.slice();
    us.forEach(u => { u.zone = 'field'; });
    g.combat = { beat: 7, att: P, def: O, pairs: [], attackers: [] };
    const a = snapState();

    let maxFly = 0, hiddenWhileFly = 0, lastFlyAt = 0;
    const iv = setInterval(() => {
      const fly = document.querySelectorAll('.flyCard').length;
      let hid = 0;
      document.querySelectorAll('#battle .cc[data-uid]').forEach(el => { if (getComputedStyle(el).opacity === '0') hid++; });
      if (fly > maxFly) maxFly = fly;
      if (fly > 0 && hid > 0) hiddenWhileFly++;
      if (fly > 0) lastFlyAt = Math.round(performance.now() - t0);
    }, 25);

    renderAndPlay(b, a, true);
    await new Promise(r => setTimeout(r, 1500));
    clearInterval(iv);
    window.oneEvent = oOne;

    const stuck = [];
    document.querySelectorAll('#battle .cc[data-uid]').forEach(el => {
      if (getComputedStyle(el).opacity === '0') stuck.push(el.getAttribute('data-uid'));
    });
    return {
      N: N, withArt: withArt, maxFly: maxFly, hiddenWhileFly: hiddenWhileFly, lastFlyAt: lastFlyAt,
      stuck: stuck, lastMoveAt: moveAt.length ? moveAt[moveAt.length - 1] : -1, moveCount: moveAt.length,
      flyHasCc: document.querySelectorAll('.flyCard .cc').length
    };
  });

  await ctx.close();
  const r = res || {};
  const oldLast = 260 * (r.N || 4);
  const c1 = (r.maxFly || 0) > 0;                                    // 飞行体真的出现了
  const c2 = (r.hiddenWhileFly || 0) > 0;                            // 飞行期间落点是隐形的
  const c3 = (r.stuck || []).length === 0;                           // 没有卡停在 opacity:0
  const c4 = (r.flyHasCc || 0) === 0;                                // 飞行体里没有第二份 .cc
  const c5 = r.lastMoveAt > 0 && r.lastMoveAt < oldLast * 0.75;      // 节奏真的压下来了
  const ok = !r.bad && r.withArt === r.N && c1 && c2 && c3 && c4 && c5 && errs.length === 0;
  record('U46', '上阵走飞行落位（不再是格子闪一下），落点不残留隐形卡', ok,
    ok ? `${r.N} 个单位上阵：同时最多 ${r.maxFly} 个飞行体，落点隐形命中 ${r.hiddenWhileFly} 次；最后一个上阵事件 ${r.lastMoveAt}ms（旧 ${oldLast}ms）`
      : (r.bad || `有美术=${r.withArt}/${r.N} maxFly=${r.maxFly} 隐形命中=${r.hiddenWhileFly} 残留隐形=${(r.stuck || []).length} flyHasCc=${r.flyHasCc} lastMove=${r.lastMoveAt}ms(旧${oldLast}) errs=${errs.length}`));
}

/* ==========================================================================
 * U47 · 对撞：伤害不再"凭空出现" —— 对手先撞过来，撞上之后才掉数字
 * --------------------------------------------------------------------------
 * 背景：一场对位战斗里，两张卡**各自站着不动**，然后血量数字凭空浮起 ⇒ 看不出谁打了谁。
 *       `diffEvents` 的 hurt 只带「谁受伤」，不带「谁打的」；但引擎在 `M.run` **之前**
 *       就有 `G.combat.pairs`（attackerUid / blockerUid）⇒ 抄一份即可，一行规则不用改。
 * 判据（全部是玩家可见的"卡真的动了 / 数字什么时候出现"）：
 *   ① `capturePairsNow()` 必须给出**双向**表（互砍两个方向都要能查到对面）
 *   ② 两张卡都必须真的**位移过**（≥8px）—— 只动一张 = 单向演出，说明配对断了
 *   ③ 接触爆光 `.castburst.hit` 至少出现一次
 *   ④ **数字必须在"撞上之后"才出现**（firstNumAt - firstMoveAt ≥ 30ms）
 * 反证：把 oneEvent 里的 strikeAt 换成直接 land() → ②③④同时红。
 * ========================================================================== */
async function U47(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;              // 敌方也要有费用，否则造不出它的单位
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 91000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1), B2 = put(O, UNIT[1], 2);
    if (!A || !B2) return { bad: '没造出单位' };
    // 同一轨对位：我方卡在左、敌方卡在右（.slotm.mine / .slotm.foe）
    P.bench = []; O.bench = [];
    P.field = [A]; O.field = [B2];
    A.zone = 'field'; B2.zone = 'field';
    A.hp = 5; A.maxHp = 5; B2.hp = 5; B2.maxHp = 5;
    g.combat = { beat: 5, att: P, def: O, pairs: [{ attackerUid: B2.uid, blockerUid: A.uid }], attackers: [B2] };
    render();
    await new Promise(r => setTimeout(r, 300));
    if (!elByUid(A.uid) || !elByUid(B2.uid)) return { bad: '战场没画出两张卡' };

    // ① 配对表必须是双向的
    const pm = capturePairsNow();
    const bidir = !!pm && pm[A.uid] === B2.uid && pm[B2.uid] === A.uid;

    const b = snapState();
    A.hp = 2; B2.hp = 1;                    // 引擎侧结算：双方各掉血
    g.combat = null;
    const a = snapState();
    const pairOf = { [A.uid]: B2.uid, [B2.uid]: A.uid };

    function disp(el) {
      if (!el) return 0;
      const t = getComputedStyle(el).transform;
      let m = t && t.match(/matrix\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[4], p[5]); }
      m = t && t.match(/matrix3d\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[12], p[13]); }
      return 0;
    }
    let maxA = 0, maxB = 0, impacts = 0, firstMoveAt = -1, firstNumAt = -1;
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const da = disp(elByUid(A.uid)), db = disp(elByUid(B2.uid));
      if (da > maxA) maxA = da;
      if (db > maxB) maxB = db;
      if (firstMoveAt < 0 && Math.max(da, db) >= 8) firstMoveAt = Math.round(performance.now() - t0);
      if (firstNumAt < 0 && document.querySelectorAll('.dmgnum').length) firstNumAt = Math.round(performance.now() - t0);
      const k = document.querySelectorAll('.castburst.hit').length;
      if (k > impacts) impacts = k;
      if (performance.now() - t0 < 560) requestAnimationFrame(loop); else stop = true;
    })();

    renderAndPlay(b, a, true, pairOf);
    await new Promise(r => setTimeout(r, 900));
    stop = true;
    return {
      bidir: bidir, maxA: Math.round(maxA), maxB: Math.round(maxB), impacts: impacts,
      firstMoveAt: firstMoveAt, firstNumAt: firstNumAt
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = r.bidir === true;
  const c2 = (r.maxA || 0) >= 8 && (r.maxB || 0) >= 8;
  const c3 = (r.impacts || 0) >= 1;
  const c4 = r.firstMoveAt >= 0 && r.firstNumAt >= 0 && (r.firstNumAt - r.firstMoveAt) >= 30;
  const ok = !r.bad && c1 && c2 && c3 && c4 && errs.length === 0;
  record('U47', '对撞：对手先撞过来，撞上之后才掉数字（配对双向）', ok,
    ok ? `双向配对 ✓ ｜ 位移 我方 ${r.maxA}px / 敌方 ${r.maxB}px ｜ 爆光 ${r.impacts} 次 ｜ 撞上 ${r.firstMoveAt}ms → 数字 ${r.firstNumAt}ms（领先 ${r.firstNumAt - r.firstMoveAt}ms）`
      : (r.bad || `双向=${r.bidir} 位移A=${r.maxA} 位移B=${r.maxB} 爆光=${r.impacts} 撞上=${r.firstMoveAt}ms 数字=${r.firstNumAt}ms errs=${errs.length}`));
}

/* ==========================================================================
 * U48 · 受击：挨打的那张卡自己也得有反应（后仰 + 卡面闪血光），且"没对手"时也有
 * --------------------------------------------------------------------------
 * 背景：S4a 做完是"对手撞过来 + 掉数字"，**挨打那张卡自己一动不动** —— 挨打方是纯被动的，
 *       读起来像"数字贴上去"而不是"挨了一记"。
 * 判据（全部是玩家可见的位移/亮度，不看 class）：
 *   ① 有对位时：受伤卡必须**位移过**（≥3px）——改前它位移恒为 0
 *   ② 受伤卡的 `filter` 必须**不是 none**（卡面闪了一下血光）
 *   ③ 顺序：受伤卡的位移**不早于**出手方的前冲（后仰是"撞上"的结果，不是自己先抖）
 *   ④ 播完不留 `hurt-hit` 类（不会长期霸占 `.cc` 的 animation）
 *   ⑤ **没有对手**时（法术伤害 / 城池）也必须有位移 —— 否则法术打死单位一样毫无反馈
 * 反证：把 land() 里的 hurtFx 调用删掉 → ①②⑤全红。
 * ========================================================================== */
async function U48(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 92000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1), B2 = put(O, UNIT[1], 2);
    if (!A || !B2) return { bad: '没造出单位' };
    P.bench = []; O.bench = [];
    P.field = [A]; O.field = [B2];
    A.zone = 'field'; B2.zone = 'field';
    A.hp = 6; A.maxHp = 6; B2.hp = 5; B2.maxHp = 5;
    g.combat = { beat: 5, att: P, def: O, pairs: [{ attackerUid: B2.uid, blockerUid: A.uid }], attackers: [B2] };
    render();
    await new Promise(r => setTimeout(r, 300));
    if (!elByUid(A.uid) || !elByUid(B2.uid)) return { bad: '战场没画出两张卡' };

    function disp(el) {
      if (!el) return 0;
      const t = getComputedStyle(el).transform;
      let m = t && t.match(/matrix\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[4], p[5]); }
      m = t && t.match(/matrix3d\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[12], p[13]); }
      return 0;
    }
    function filtered(el) {
      if (!el) return false;
      const f = getComputedStyle(el).filter;
      return !!f && f !== 'none';
    }

    /* ---- 场景 A：有对位，但**只让 A 掉血** ----
     * ⚠️ 反证时发现的坑：如果双方都掉血，A 在第二个 hurt 里会作为"出手方"被撞出去 26px
     *    ⇒ 用 A 的位移当"后仰"判据会假绿（删掉 hurtFx 也照样 ≥3px）。
     *    所以这里只让 A 掉血：A 的位移就只能是"挨打后仰"，B 的位移只能是"前冲"。 */
    const b = snapState();
    A.hp = 3;
    g.combat = null;
    const a = snapState();
    const pairOf = { [A.uid]: B2.uid, [B2.uid]: A.uid };

    let atkMoveAt = -1, hurtMoveAt = -1, maxHurt = 0, flashed = false, lingering = 0;
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const ea = elByUid(A.uid), eb = elByUid(B2.uid);
      const dA = disp(ea), dB = disp(eb);
      // 第一次 hurt 打在 A 身上 ⇒ 出手方是 B
      if (atkMoveAt < 0 && dB >= 8) atkMoveAt = Math.round(performance.now() - t0);
      if (hurtMoveAt < 0 && dA >= 3) hurtMoveAt = Math.round(performance.now() - t0);
      if (dA > maxHurt) maxHurt = dA;
      if (filtered(ea)) flashed = true;                 // 只看受伤那张（B 只是出手方，不该闪）
      if (performance.now() - t0 < 620) requestAnimationFrame(loop); else stop = true;
    })();
    renderAndPlay(b, a, true, pairOf);
    await new Promise(r => setTimeout(r, 950));
    stop = true;
    lingering = document.querySelectorAll('.cc.hurt-hit').length;

    /* ---- 场景 B：没有对手（法术/技能伤害）也必须有位移 ---- */
    const C = put(P, UNIT[2], 3);
    P.field.push(C); C.zone = 'field';
    render();
    await new Promise(r => setTimeout(r, 260));
    const ec = elByUid(C.uid);
    let maxSpell = 0;
    if (ec) {
      oneEvent({ t: 'hurt', uid: C.uid, n: 5, name: C.name, owner: C.owner });
      const t1 = performance.now();
      await new Promise(res => {
        (function loop2() {
          maxSpell = Math.max(maxSpell, disp(elByUid(C.uid)));
          if (performance.now() - t1 < 320) requestAnimationFrame(loop2); else res();
        })();
      });
    }
    return {
      atkMoveAt: atkMoveAt, hurtMoveAt: hurtMoveAt, maxHurt: Math.round(maxHurt),
      flashed: flashed, lingering: lingering, maxSpell: Math.round(maxSpell),
      hasC: !!ec
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = (r.maxHurt || 0) >= 3;
  const c2 = r.flashed === true;
  const c3 = r.atkMoveAt >= 0 && r.hurtMoveAt >= 0 && r.hurtMoveAt >= r.atkMoveAt;
  const c4 = (r.lingering || 0) === 0;
  const c5 = r.hasC === true && (r.maxSpell || 0) >= 3;
  const ok = !r.bad && c1 && c2 && c3 && c4 && c5 && errs.length === 0;
  record('U48', '受击：挨打方后仰 + 卡面闪血光（无对手时也有反馈）', ok,
    ok ? `受伤卡位移 ${r.maxHurt}px（出手方 ${r.atkMoveAt}ms → 受击方 ${r.hurtMoveAt}ms）｜ 闪光 ✓ ｜ 播完无残留类 ｜ 法术伤害也位移 ${r.maxSpell}px`
      : (r.bad || `位移=${r.maxHurt} 闪光=${r.flashed} 出手=${r.atkMoveAt}ms 受击=${r.hurtMoveAt}ms 残留=${r.lingering} 法术位移=${r.maxSpell}(有卡=${r.hasC}) errs=${errs.length}`));
}

/* ==========================================================================
 * U49 · 未被格挡者冲城：扑向城门 → 撞门上爆开 → 城门才掉血
 * --------------------------------------------------------------------------
 * 背景：没被格挡的攻击者打城池时，原来只有**城池自己在抖 + 一个数字** ⇒ 看不出是谁冲过去的。
 * 判据（玩家可见的位移 / 爆光落点 / 数字时机）：
 *   ① 抄到的"未被格挡者"必须是这张卡、且归属正确
 *   ② 它会**扑出去**（位移 ≥40px —— 明显大于对撞的 26px，说明是真冲城而不是原地抖）
 *   ③ 爆光必须落在**城门身上**（爆光中心要落在城墙矩形向外扩 60px 的范围内），不是两张卡中间
 *   ④ 城池伤害数字必须在**撞上之后**才出现
 * 反证：把 city 分支里的 chargeCity 换成直接 landCity() → ②③红、④退化成"无延迟" → 红
 * ========================================================================== */
async function U49(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 94000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1);
    if (!A) return { bad: '没造出单位' };
    P.bench = []; P.field = [A]; A.zone = 'field';
    O.bench = []; O.field = [];
    A.hp = 6; A.maxHp = 6; A.atk = 4;
    // 没被格挡：pairs 为空，attackers 只有 A ⇒ 它冲的是敌方城池（idx 1 = .city.right）
    g.combat = { beat: 5, att: P, def: O, pairs: [], attackers: [A] };
    render();
    await new Promise(r => setTimeout(r, 300));
    if (!elByUid(A.uid)) return { bad: '战场没画出这张卡' };
    const cityEl = document.querySelector('.city.right');
    if (!cityEl) return { bad: '找不到敌方城池' };

    const cbi = captureCombatNow();
    const unOk = !!cbi && !!cbi.unblocked && cbi.unblocked[A.uid] === 0 && !cbi.pairOf;

    const b = snapState();
    O.cityHp -= 4;
    g.combat = null;
    const a = snapState();

    function disp(el) {
      if (!el) return 0;
      const t = getComputedStyle(el).transform;
      let m = t && t.match(/matrix\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[4], p[5]); }
      m = t && t.match(/matrix3d\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(Number); return Math.hypot(p[12], p[13]); }
      return 0;
    }

    let maxMove = 0, moveAt = -1, burstAt = -1, numAt = -1, burstPt = null;
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const d = disp(elByUid(A.uid));
      if (d > maxMove) maxMove = d;
      if (moveAt < 0 && d >= 8) moveAt = Math.round(performance.now() - t0);
      const hb = document.querySelector('.castburst.hit');
      if (hb) {
        if (burstAt < 0) {
          burstAt = Math.round(performance.now() - t0);
          const r = hb.getBoundingClientRect();
          burstPt = [Math.round(r.left + r.width / 2), Math.round(r.top + r.height / 2)];
        }
      }
      if (numAt < 0 && document.querySelector('.dmgnum.city')) numAt = Math.round(performance.now() - t0);
      if (performance.now() - t0 < 700) requestAnimationFrame(loop); else stop = true;
    })();
    renderAndPlay(b, a, true, null, { [A.uid]: 0 });
    await new Promise(r => setTimeout(r, 1000));
    stop = true;

    const er = cityEl.getBoundingClientRect();
    const onCity = !!burstPt && burstPt[0] > er.left - 60 && burstPt[0] < er.right + 60 &&
      burstPt[1] > er.top - 60 && burstPt[1] < er.bottom + 60;
    return {
      unOk: unOk, maxMove: Math.round(maxMove), moveAt: moveAt, burstAt: burstAt,
      numAt: numAt, onCity: onCity, burstPt: burstPt,
      cityRect: [Math.round(er.left), Math.round(er.top), Math.round(er.width), Math.round(er.height)]
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = r.unOk === true;
  const c2 = (r.maxMove || 0) >= 40;
  const c3 = r.onCity === true;
  const c4 = r.moveAt >= 0 && r.numAt >= 0 && r.numAt >= r.moveAt;
  const ok = !r.bad && c1 && c2 && c3 && c4 && errs.length === 0;
  record('U49', '未被格挡者冲城：扑向城门 → 撞门上爆开 → 城门才掉血', ok,
    ok ? `未格挡者抄对了 ✓ ｜ 冲出 ${r.maxMove}px（${r.moveAt}ms）｜ 爆光落在城门 ✓（${r.burstPt}）｜ 城门数字 ${r.numAt}ms`
      : (r.bad || `未格挡者=${r.unOk} 位移=${r.maxMove}(${r.moveAt}ms) 爆光=${r.burstAt}ms 落点在城门=${r.onCity} 数字=${r.numAt}ms errs=${errs.length}`));
}

/* ==========================================================================
 * U50 · 法术演出：报出法术名 + 光点飞向每个目标
 * --------------------------------------------------------------------------
 * 背景：原来一条 `cast` 事件只做三件事 —— 战场中央一团金光、战报写「法术结算」、响一张卡牌音。
 *       **看不出是谁放的、打的是谁、打了几下**；一次打三个目标的 AOE 和一次加血长得一模一样。
 * 判据（玩家可见）：
 *   ① 光点真的出现，数量 = 画面上还存在的目标数
 *   ② 光点在**往目标飞**（离最近目标的距离明显变小）
 *   ③ 法术名可见（`.spellname` 文本里带这张法术的名字），战报也记了名字
 *   ④ 播完不留光点残影
 *   ⑤ 拿不到法术信息时必须**退回老行为**（中央金光还在），不能什么都不发生
 * 反证：spells 传 null → ①②③全红、⑤仍绿（兜底完好）。
 * ========================================================================== */
async function U50(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 96000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1), B2 = put(O, UNIT[1], 2);
    if (!A || !B2) return { bad: '没造出单位' };
    P.bench = []; O.bench = [];
    P.field = [A]; O.field = [B2];
    A.zone = 'field'; B2.zone = 'field';
    A.hp = 5; A.maxHp = 5; B2.hp = 5; B2.maxHp = 5;
    render();
    await new Promise(r => setTimeout(r, 300));
    const eA = elByUid(A.uid), eB = elByUid(B2.uid);
    if (!eA || !eB) return { bad: '战场没画出两张卡' };
    const tgtPts = [eA, eB].map(el => {
      const r = el.getBoundingClientRect();
      return [r.left + r.width / 2, r.top + r.height / 2];
    });

    // 造一条"正在结算的法术"：栈里一条，目标是被这两张卡打
    const SPELL = { card: { name: '测试·火攻', id: '_probe_spell' }, targets: [A.uid, B2.uid] };
    g.stack = [SPELL];
    const stkCap = captureStackNow();
    const b = snapState();
    g.stack = [];                                  // 结算掉了
    A.hp = 3; B2.hp = 3;                           // 两个目标各挨 2 点
    const a = snapState();

    let maxOrb = 0, firstMin = -1, lastMin = 1e9, nameTxt = '', feedHas = false, castburst = 0;
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const orbs = Array.from(document.querySelectorAll('.spellorb'));
      if (orbs.length > maxOrb) maxOrb = orbs.length;
      if (orbs.length) {
        let mn = 1e9;
        orbs.forEach(o => {
          const r = o.getBoundingClientRect();
          const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
          tgtPts.forEach(tp => { mn = Math.min(mn, Math.hypot(tp[0] - cx, tp[1] - cy)); });
        });
        if (firstMin < 0) firstMin = mn;
        if (mn < lastMin) lastMin = mn;
      }
      const sn = document.querySelector('.spellname');
      if (sn && !nameTxt) nameTxt = sn.textContent || '';
      if (document.querySelector('.logfeed')) {
        const lf = document.querySelector('.logfeed').textContent || '';
        if (lf.indexOf('测试·火攻') >= 0) feedHas = true;
      }
      if (document.querySelectorAll('.castburst.go').length > castburst) castburst = document.querySelectorAll('.castburst.go').length;
      if (performance.now() - t0 < 900) requestAnimationFrame(loop); else stop = true;
    })();
    renderAndPlay(b, a, true, null, null, stkCap);
    await new Promise(r => setTimeout(r, 1400));
    stop = true;

    const leftover = document.querySelectorAll('.spellorb').length;

    /* 场景 C：**真卡的形状**必须取到真名（真法术入栈时 card 是手牌实例，名字在 card.def.name） */
    const SPELL_ID = Object.keys(M.CARD).filter(id => M.CARD[id].type === '法术')[0];
    let realName = '', realCap = '';
    if (SPELL_ID) {
      g.stack = [{ caster: P, card: { uid: 123, def: M.CARD[SPELL_ID], cardId: SPELL_ID }, targets: [A.uid] }];
      const c2 = captureStackNow();
      realCap = c2 && c2[0] ? c2[0].name : '';
      realName = M.CARD[SPELL_ID].name;
      g.stack = [];
    }

    /* 场景 B：拿不到法术信息时必须退回"中央金光" */
    g.stack = [];
    const b2 = snapState();
    let cast2 = 0;
    oneEvent({ t: 'cast' }, {});                    // ctx 里没有 spells
    await new Promise(r => setTimeout(r, 90));
    cast2 = document.querySelectorAll('.castburst.go').length;
    return {
      cap: stkCap ? stkCap.length : 0, capIds: stkCap && stkCap[0] ? stkCap[0].ids.length : 0,
      maxOrb: maxOrb, firstMin: Math.round(firstMin), lastMin: Math.round(lastMin),
      nameTxt: nameTxt, feedHas: feedHas, castburst: castburst, cast2: cast2,
      leftover: leftover, realName: realName, realCap: realCap
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = (r.maxOrb || 0) >= 2;
  const c2 = r.firstMin > 0 && r.lastMin < r.firstMin - 20;
  const c3 = (r.nameTxt || '').indexOf('测试·火攻') >= 0 && r.feedHas === true;
  const c4 = (r.leftover || 0) === 0;
  const c5 = (r.cast2 || 0) >= 1;
  // ⑥ 真卡形状（card 是手牌实例）必须取到真名，不能退化成「法术」
  const c6 = !!r.realName && r.realCap === r.realName;
  const ok = !r.bad && c1 && c2 && c3 && c4 && c5 && c6 && errs.length === 0;
  record('U50', '法术演出：报出法术名 + 光点飞向每个目标（抄不到时退回中央金光）', ok,
    ok ? `抄到 ${r.cap} 条法术（${r.capIds} 个目标）｜ 光点最多 ${r.maxOrb} 个，离目标 ${r.firstMin}px → ${r.lastMin}px ｜ 名字「${r.nameTxt}」+ 战报 ✓ ｜ 无残留 ｜ 兜底金光 ✓ ｜ 真卡名「${r.realCap}」✓`
      : (r.bad || `抄到=${r.cap} 目标=${r.capIds} 光点=${r.maxOrb} 距离 ${r.firstMin}→${r.lastMin} 名字=${r.nameTxt} 战报=${r.feedHas} 残留=${r.leftover} 兜底=${r.cast2} 真卡名=${r.realCap}(应为 ${r.realName}) errs=${errs.length}`));
}

/* ==========================================================================
 * U51 · 先制段（疾步）：回放顺序 = 引擎的打击顺序，先制的先打，且用冷色标出来
 * --------------------------------------------------------------------------
 * 背景：引擎把打击分两段（先制段 / 普通段），但 `diffEvents` 的 hurt 是**按 uid 排**的
 *       ⇒ 回放里"谁先动手"是假的：带【疾步】的单位可能在画面上后打。
 * 判据：
 *   ① 抄到的 quick 表正确（疾步那个是 true，其余 false）
 *   ② **第一条被播出的 hurt 必须来自先制段**（这里故意让先制单位排在后一轨、uid 更大 ⇒
 *      不重排的话第一条必然是普通段那一对，判据会红）
 *   ③ 先制那一下的爆光是**冷色**（`.castburst.hit.cold`），普通那一下不是
 * 反证：`orderHurts` 直接 return ev（不重排）→ ②红。
 * ========================================================================== */
async function U51(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 98000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    // 先造"普通段"的一对（uid 更小），再造"先制段"的一对（uid 更大、在更右的轨）
    const D = put(O, UNIT[1], 2), C = put(P, UNIT[0], 1);
    const B2 = put(O, UNIT[3], 4), A = put(P, UNIT[2], 3);
    if (!A || !B2 || !C || !D) return { bad: '没造出四个单位' };
    P.bench = []; O.bench = [];
    P.field = [C, A]; O.field = [D, B2];            // 轨 1：C vs D（普通）；轨 2：A vs B2（先制）
    [C, A, D, B2].forEach(u => { u.zone = 'field'; });
    [C, A, D, B2].forEach(u => { u.hp = 6; u.maxHp = 6; u.atk = 2; });
    // 给 A 挂【疾步】
    try { A.keywords.add('疾步'); } catch (e) { A.tempKw = new Set(['疾步']); }
    g.combat = {
      beat: 5, att: P, def: O,
      pairs: [{ attackerUid: C.uid, blockerUid: D.uid }, { attackerUid: A.uid, blockerUid: B2.uid }],
      attackers: [C, A]
    };
    render();
    await new Promise(r => setTimeout(r, 300));

    const cbi = captureCombatNow();
    const qk = captureQuickNow();
    const quickA = !!(qk && qk.quick[A.uid]);
    const quickC = !!(qk && qk.quick[C.uid]);

    const b = snapState();
    // 四个都掉血 ⇒ 四条 hurt
    [C, A, D, B2].forEach(u => { u.hp = 4; });
    g.combat = null;
    const a = snapState();

    const hurtOrder = [];
    let cold = 0, warm = 0;
    const oOne = window.oneEvent;
    window.oneEvent = function (e) {
      if (e && e.t === 'hurt') hurtOrder.push(e.uid);
      return oOne.apply(this, arguments);
    };
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      cold = Math.max(cold, document.querySelectorAll('.castburst.hit.cold').length);
      warm = Math.max(warm, document.querySelectorAll('.castburst.hit:not(.cold)').length);
      if (performance.now() - t0 < 900) requestAnimationFrame(loop); else stop = true;
    })();

    const bundle = cbi ? { pairOf: cbi.pairOf, unblocked: cbi.unblocked } : {};
    if (qk) { bundle.quick = qk.quick; bundle.pairAtk = qk.pairAtk; }
    renderAndPlay(b, a, true, bundle, null, null);
    await new Promise(r => setTimeout(r, 1100));
    stop = true;
    window.oneEvent = oOne;

    return {
      quickA: quickA, quickC: quickC, hurtOrder: hurtOrder,
      uidB: B2.uid, uidC: C.uid, cold: cold, warm: warm
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = r.quickA === true && r.quickC === false;
  const c2 = (r.hurtOrder || [])[0] === r.uidB;      // 先制单位的格挡者最先挨打
  const c3 = (r.cold || 0) >= 1 && (r.warm || 0) >= 1;
  const ok = !r.bad && c1 && c2 && c3 && errs.length === 0;
  record('U51', '先制段（疾步）先打，且用冷色标出来', ok,
    ok ? `疾步表 ✓（A 带疾步=${r.quickA} / C 带疾步=${r.quickC}）｜ 首条 hurt = 先制那一对的格挡者 ｜ 爆光 冷 ${r.cold} / 暖 ${r.warm}`
      : (r.bad || `疾步A=${r.quickA} 疾步C=${r.quickC} 首条hurt=${(r.hurtOrder || [])[0]}(应为 ${r.uidB}) 冷=${r.cold} 暖=${r.warm} errs=${errs.length}`));
}

/* ==========================================================================
 * U52 · 瞬时法术不再零演出：**从施放者城邦浮出**名字与图标，再飞向目标
 * --------------------------------------------------------------------------
 * 背景：瞬时法术（占 52 张法术里的 21 张；含 5 张军备法术）**不入栈** ⇒ `diffEvents` 不产生 cast
 *       ⇒ 至今零演出。修法是读引擎自己写的日志（「P1 打出法术【X】（瞬发）」/「P1 打出军备选项【X】（瞬发）」）。
 * 判据（全部玩家可见）：
 *   ① 名字浮字出现，且是**那张真牌的真名**（带「法术 · 」前缀）
 *   ② 卡面图标 `.spellIcon` 出现过（说明取图路径通了 —— 常规牌走 ART、军备牌走 ARM_ART）
 *   ③ 光点在飞向目标（离目标距离明显变小）
 *   ④ **光点起点在施放者城邦附近**，不是战场正中 —— 这是"来源浮出"的核心
 * 反证：①关掉日志识别 → ①②③红；②`castSourceOf` 永远返回战场中央 → ④红。
 * ========================================================================== */
async function U52(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    // ⚠️ 真实点击路径要求 pending 是引擎在行动环节会设的那个形状（不然 onHandClick 直接早退）
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 99000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1), B2 = put(O, UNIT[1], 2);
    if (!A || !B2) return { bad: '没造出单位' };
    P.bench = []; O.bench = [];
    P.field = [A]; O.field = [B2];
    A.zone = 'field'; B2.zone = 'field';
    A.hp = 5; A.maxHp = 5; A.atk = 2;
    B2.hp = 5; B2.maxHp = 5;
    render();
    await new Promise(r => setTimeout(r, 300));

    // 真实瞬时法术：折光入镜（MZ-13，费 1，给我方 1 个单位 +1/+1 ⇒ hp 与 atk 都会变）
    const SID = 'MZ-13';
    if (!M.CARD[SID]) return { bad: '数据里没有 MZ-13' };
    const inst = { uid: 880001, def: M.CARD[SID], cardId: SID, owner: 0, kind: 'regular' };
    P.hand.push(inst);

    const cityEl = document.querySelector('.city.left');
    const cr0 = cityEl.getBoundingClientRect();
    const cityPt = [cr0.right - cr0.width * 0.12, cr0.top + cr0.height * 0.46];

    let nameTxt = '', iconSeen = 0, maxOrb = 0, firstOrb = null, firstD = -1, lastD = 1e9, feedHas = false;
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const sn = document.querySelector('.spellname');
      if (sn && !nameTxt) nameTxt = sn.textContent || '';
      const ic = document.querySelectorAll('.spellIcon').length;
      if (ic > iconSeen) iconSeen = ic;
      const orbs = Array.from(document.querySelectorAll('.spellorb'));
      if (orbs.length) {
        if (orbs.length > maxOrb) maxOrb = orbs.length;
        const r = orbs[0].getBoundingClientRect();
        const c = [r.left + r.width / 2, r.top + r.height / 2];
        if (!firstOrb) firstOrb = c;
        const tgtEl = elByUid(A.uid);
        if (tgtEl) {
          const tr = tgtEl.getBoundingClientRect();
          const d = Math.hypot(tr.left + tr.width / 2 - c[0], tr.top + tr.height / 2 - c[1]);
          if (firstD < 0) firstD = d;
          if (d < lastD) lastD = d;
        }
      }
      if (document.querySelector('.logfeed')) {
        const lf = document.querySelector('.logfeed').textContent || '';
        if (lf.indexOf(M.CARD[SID].name) >= 0) feedHas = true;
      }
      if (performance.now() - t0 < 1600) requestAnimationFrame(loop); else stop = true;
    })();

    // 诊断：记录 castFx 拿到的 ids（只在探针里，不改产物行为）
    const oCast = window.castFx;
    window.__castSp = [];
    window.castFx = function (sp) { window.__castSp.push({ name: sp.name, kind: sp.kind, ids: (sp.ids || []).slice(), srcUid: sp.srcUid, casterIdx: sp.casterIdx }); return oCast.apply(this, arguments); };

    /* ⛔ 走**真实点击路径**：手牌入口 → 目标上点一下 → 出牌。
     *   这才是玩家做的事；直接调 M.humanPlay 会绕过 `ui._castTgt` 那一环，测了等于没测。 */
    let played = false, tgtCount = 0;
    try {
      // ⛔ 必须在**点击前最后一步**设：上面 put() 走的是引擎出牌路径，会把 pending 重算掉
      g.pending = { type: 'action', combat: 2 };
      render();
      onHandClick(inst);                                  // 真实入口：进入选目标
      const tEls = Array.from(document.querySelectorAll('.cc.targetable'));
      tgtCount = tEls.length;
      const tEl = tEls.find(el => el.getAttribute('data-tu') === String(A.uid)) || tEls[0];
      if (tEl) { tEl.click(); played = true; } else { played = 'no-targetable'; }
    } catch (e) { played = 'ERR:' + e.message; }
    await new Promise(r => setTimeout(r, 2200));
    stop = true;

    const orbFromCity = !!firstOrb && Math.hypot(firstOrb[0] - cityPt[0], firstOrb[1] - cityPt[1]);
    return {
      played: played, nameTxt: nameTxt, iconSeen: iconSeen, maxOrb: maxOrb,
      firstD: Math.round(firstD), lastD: Math.round(lastD),
      orbFromCity: firstOrb ? Math.round(orbFromCity) : -1,
      casts: window.__castSp, tgtCount: tgtCount,
      feedHas: feedHas, realName: M.CARD[SID].name,
      hpAfter: A.hp, atkAfter: A.atk
    };
  });

  await ctx.close();
  const r = res || {};
  const c1 = (r.nameTxt || '').indexOf(r.realName || '@@') >= 0;
  const c2 = (r.iconSeen || 0) >= 1;
  const c3 = r.firstD > 0 && r.lastD < r.firstD - 20;
  const c4 = r.orbFromCity >= 0 && r.orbFromCity <= 150;      // 起点在施放者城邦附近（不是战场中央）
  const ok = !r.bad && c1 && c2 && c3 && c4 && errs.length === 0;
  record('U52', '瞬时法术从施放者城邦浮出名字与图标，再飞向目标', ok,
    ok ? `真牌「${r.nameTxt}」｜ 图标 ✓ ｜ 光点 ${r.maxOrb} 个，离目标 ${r.firstD}px → ${r.lastD}px ｜ 起点距城邦 ${r.orbFromCity}px ｜ 战报 ✓`
      : (r.bad || `出牌=${r.played} 可选目标=${r.tgtCount} 名字=${r.nameTxt}(应含 ${r.realName}) 图标=${r.iconSeen} 光点=${r.maxOrb} 距离 ${r.firstD}→${r.lastD} 起点距城邦=${r.orbFromCity} 战报=${r.feedHas} errs=${errs.length}`));
}

/* ==========================================================================
 * U53 · 两个"最后的小洞"：攻击力变化要飘字；手牌打出单位不能出现两份
 * --------------------------------------------------------------------------
 * 背景：
 *   ① `diffEvents` 只比 hp、**从不比 atk** ⇒ "+2 攻"在画面上等于没发生（力量 buff 完全不可见）。
 *   ② 手牌打出单位时 `render()` 已经把卡画到战场上了，而飞行体又从手牌飞过来 ⇒ **同一张卡两份**
 *      （S3e 只修了"上阵"那条，手牌这条漏着）。
 * 判据：
 *   ①同一批里血量与攻击都变 ⇒ 出现**金色** `⚔+2`，且与红色伤害数字**纵向错开 ≥18px**（不叠）
 *   ②手牌打出单位：飞行体存在期间，落点卡必须是**隐形**的（否则就是两份）；飞完必须恢复
 * 反证：①去掉 atk 差分 → 金色数字不出现；去掉 dy 错位 → 两个数字 top 相同。
 *       ②`flyCardTo` 不传 hideDest → 飞行期间落点 opacity 仍为 1。
 * ========================================================================== */
async function U53(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const res = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    function put(p, id, idx) {
      const c = { uid: 95000 + idx, def: M.CARD[id], cardId: id, owner: p.idx, kind: 'regular' };
      p.hand.push(c); const a0 = g.active; g.active = p.idx;
      M.humanPlayAI(g, p, c, []); g.active = a0;
      return p.bench.filter(Boolean).pop();
    }
    const A = put(P, UNIT[0], 1), B2 = put(O, UNIT[1], 2);
    if (!A || !B2) return { bad: '没造出单位' };
    P.bench = []; O.bench = [];
    P.field = [A]; O.field = [B2];
    A.zone = 'field'; B2.zone = 'field';
    A.hp = 6; A.maxHp = 6; A.atk = 2;
    B2.hp = 6; B2.maxHp = 6;
    render();
    await new Promise(r => setTimeout(r, 300));

    /* ---- 场景 A：同一批里血量和攻击都变 ---- */
    const b = snapState();
    A.hp = 4; A.atk = 4;                         // −2 血 / +2 攻
    const a = snapState();
    let goldTxt = '', goldTop = null, redTop = null, goldColor = '';
    const t0 = performance.now();
    let stop = false;
    (function loop() {
      if (stop) return;
      const nums = Array.from(document.querySelectorAll('.dmgnum'));
      nums.forEach(n => {
        const cs = getComputedStyle(n);
        if (n.classList.contains('atk')) {
          if (!goldTxt) { goldTxt = n.textContent || ''; goldTop = Math.round(n.getBoundingClientRect().top); goldColor = cs.color; }
        } else if (redTop == null) {
          redTop = Math.round(n.getBoundingClientRect().top);
        }
      });
      if (performance.now() - t0 < 600) requestAnimationFrame(loop); else stop = true;
    })();
    renderAndPlay(b, a, true, null, null, null);
    await new Promise(r => setTimeout(r, 800));
    stop = true;

    /* ---- 场景 B：手牌打出单位，落点不能两份 ---- */
    const UNIT_ID = UNIT[3] || UNIT[0];
    const inst = { uid: 880003, def: M.CARD[UNIT_ID], cardId: UNIT_ID, owner: 0, kind: 'regular' };
    P.hand.push(inst);
    P.energy = 99;
    const benchBefore = {};
    M.benchUnits(P).forEach(u => { benchBefore[u.uid] = 1; });

    let flySeen = 0, hiddenSeen = 0, newUid = null, restored = -1;
    const t1 = performance.now();
    let stop2 = false;
    (function loop2() {
      if (stop2) return;
      const fly = document.querySelectorAll('.flyCard').length;
      if (fly) flySeen = Math.max(flySeen, fly);
      const now = M.benchUnits(P);
      const nu = now.find(u => !benchBefore[u.uid]);
      if (nu) {
        newUid = nu.uid;
        const el = elByUid(nu.uid);
        if (el && fly) {
          const op = getComputedStyle(el).opacity;
          if (op === '0') hiddenSeen++;
        }
        if (el && fly === 0) restored = +getComputedStyle(el).opacity;
      }
      if (performance.now() - t1 < 1400) requestAnimationFrame(loop2); else stop2 = true;
    })();

    let placed = false;
    try {
      g.pending = { type: 'action', combat: 2 };
      render();
      onHandClick(inst);                                   // 单位牌 → 进入"选格位"
      const niches = Array.from(document.querySelectorAll('#myBench .niche'));
      const empty = niches.find(n => !n.querySelector('.cc'));
      if (empty) { empty.click(); placed = true; }
    } catch (e) { placed = 'ERR:' + e.message; }
    await new Promise(r => setTimeout(r, 1600));
    stop2 = true;

    return {
      goldTxt: goldTxt, goldColor: goldColor, goldTop: goldTop, redTop: redTop,
      placed: placed, flySeen: flySeen, hiddenSeen: hiddenSeen, restored: restored, newUid: newUid
    };
  });

  await ctx.close();
  const r = res || {};
  const cA1 = (r.goldTxt || '').indexOf('+2') >= 0;
  const cA2 = r.goldTop != null && r.redTop != null && Math.abs(r.goldTop - r.redTop) >= 18;
  const cB1 = (r.flySeen || 0) >= 1;
  const cB2 = (r.hiddenSeen || 0) >= 1;                       // 飞行期间落点是隐形的 ⇒ 没有两份
  const cB3 = r.restored === 1;                               // 飞完恢复显示
  const ok = !r.bad && cA1 && cA2 && cB1 && cB2 && cB3 && errs.length === 0;
  record('U53', '攻击力变化有金色飘字（不与伤害数字叠）+ 手牌打出单位不再两份', ok,
    ok ? `金色「${r.goldTxt}」${r.goldColor}，与红字错开 ${Math.abs(r.goldTop - r.redTop)}px ｜ 手牌打出：飞行体 ${r.flySeen} 个、落点隐形命中 ${r.hiddenSeen} 次、飞完 opacity=${r.restored}`
      : (r.bad || `金色=${r.goldTxt}(${r.goldColor}) 错开=${(r.goldTop != null && r.redTop != null) ? Math.abs(r.goldTop - r.redTop) : '?'}px ｜ 出牌=${r.placed} 飞行体=${r.flySeen} 隐形命中=${r.hiddenSeen} 恢复=${r.restored} errs=${errs.length}`));
}

/* ==========================================================================
 * U42 · 新一批演出能作废上一批没播完的（generation token）
 *   背景：playEvents 用一串 setTimeout 排队，原来的定时器无法取消 ⇒ 连续两批演出会
 *         **叠在一起播**（老事件打到新画面上）。演出变长（先演后画）后这个概率明显上升。
 *   判据：第一批只播到"被打断前该播的那些"，之后**一条都不许再播**；第二批必须全部播完。
 *   ⚠️ 实现是**两层保护**：`fxCancelAll()`（clearTimeout 直接掐）+ `gen` 校验（定时器回调里再判一次）。
 *      实测**去掉任一层本条都仍是绿的**（另一层兜住了），所以——
 *   ⛔ 反证必须**两层同时去掉**才会红。改这块时别只删一层就以为验证过了。
 * ========================================================================== */
async function U42(browser) {
  const { ctx, page, errs } = await newPage(browser);
  await page.evaluate(() => {
    window.__fx = [];
    const orig = window.oneEvent;
    window.oneEvent = function (e) { window.__fx.push(e && e.__mk); return orig.apply(this, arguments); };
  });
  await page.evaluate(() => {
    const mk = (tag, n) => Array.from({ length: n }, function (_, i) {
      return { t: 'hurt', uid: 900000 + i, n: 1, owner: 0, name: 'probe', __mk: tag + (i + 1) };
    });
    playEvents(mk('A', 5));                                   // 每条约 170ms，5 条约 850ms
    setTimeout(function () { playEvents(mk('B', 5)); }, 260);  // 260ms 后打断
  });
  await page.waitForTimeout(1600);
  const log = await page.evaluate(() => window.__fx.slice());
  await ctx.close();
  const a = log.filter(x => x && x[0] === 'A').length;
  const b = log.filter(x => x && x[0] === 'B').length;
  const ok = (a <= 2) && (b === 5) && errs.length === 0;   // 260ms 时 A 最多播到 2 条；B 必须全播
  record('U42', '新一批演出作废上一批未播完的（generation token）', ok,
    ok ? `A 只播了 ${a} 条即被打断，B 全部 ${b} 条播完`
        : `A=${a}（应 ≤2）B=${b}（应 5）errs=${errs.length}`);
}

/* ==========================================================================
 * U43 · 事件数超过上限时不截断
 *   背景：原 playEvents 写死 `ev.slice(0, 24)` ⇒ 超出的**静默丢弃**。
 *        「完整形态」（栈 2 层 + 3 对位 + 冲城 + 收兵）事件数会超过 24，
 *        原来会表现为"后面的演出莫名其妙不播"，且没有任何报错。
 *   判据：灌 28 条事件，必须 28 条全播。
 *   反证：把 MAX_FX 改回 24 → 只播 24 条 → 本条红。
 * ========================================================================== */
async function U43(browser) {
  const { ctx, page, errs } = await newPage(browser);
  await page.evaluate(() => {
    window.__fx2 = [];
    const orig = window.oneEvent;
    window.oneEvent = function (e) { if (e && e.__mk) window.__fx2.push(e.__mk); return orig.apply(this, arguments); };
  });
  await page.evaluate(() => {
    const list = Array.from({ length: 28 }, function (_, i) {
      return { t: 'spawn', uid: 910000 + i, to: 'bench', owner: 0, name: 'probe', __mk: i + 1 };  // spawn 90ms/条
    });
    playEvents(list);
  });
  await page.waitForTimeout(3200);
  const n = await page.evaluate(() => window.__fx2.length);
  await ctx.close();
  const ok = (n === 28) && errs.length === 0;
  record('U43', '事件数 >24 仍全部播完（不静默截断）', ok,
    ok ? `28 条全部播完` : `只播了 ${n} 条（应 28）errs=${errs.length}`);
}


/* ==========================================================================
 * U55 · 演出期锁渲染：DOM 重建不再把正在播的节点一起销毁
 * --------------------------------------------------------------------------
 * 背景：`renderAll()` 每次把 lanes / bench / hand / stack 整段 innerHTML 重画。
 *      演出播到一半只要有一次 render（AI 推进、HUD 刷新、任何事件回调），
 *      动画节点就被替换 ⇒ 动画当场消失。历史做法一律是"先演后画"绕过去。
 * 判据（三条，缺一不可）：
 *   ① 锁定期间：连调两次 render()，卡牌节点必须**还是同一个对象**且仍挂在文档上，
 *      并且它身上那层"正在播"的 class 还在（节点被换掉，class 一定丢）；
 *   ② 解锁之后：必须**补画一次**（登记过的重绘不能丢）⇒ 节点变成新的；
 *   ③ 对照组：**不加锁**时 render() 必须把节点换掉 —— 否则说明这一条根本测不到东西（假绿）。
 * 反证：去掉 render() 里的 renderHold() 早退 ⇒ ① 立刻红（节点当场被换）。
 * ========================================================================== */
async function U55(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  const r = await page.evaluate(() => {
    const M = window.MUF, g = window.G, P = g.players[0];
    const uid = Object.keys(M.CARD).find(i => M.CARD[i].type === '单位');
    if (!uid) return { bad: '没有单位牌' };
    g.opening = null; g.phase = 'action'; g.active = 0;
    P.bench = [{ uid: 96001, def: M.CARD[uid], cardId: uid, owner: 0, kind: 'regular', atk: 2, hp: 4, maxHp: 4, zone: 'bench', slot: 0 }];
    window.render();
    const el = document.querySelector('#myBench .cc');
    if (!el) return { bad: '军营没画出卡' };
    el.classList.add('hit');                       // 借一个"正在播"的 class 当证据

    renderLock();
    window.render(); window.render();              // 锁定期间连调两次
    const sameNode = (document.querySelector('#myBench .cc') === el);
    const stillMounted = el.isConnected;
    const classKept = el.classList.contains('hit');

    renderUnlock();                                // 解锁必须补画一次
    const after = document.querySelector('#myBench .cc');
    const flushed = !!after && after !== el;

    const el2 = after;
    window.render();                               // 对照组：无锁 ⇒ 应当被替换
    const idleReplaced = document.querySelector('#myBench .cc') !== el2;

    return { sameNode, stillMounted, classKept, flushed, idleReplaced };
  });
  await ctx.close();

  const ok = r.sameNode && r.stillMounted && r.classKept && r.flushed && r.idleReplaced && errs.length === 0;
  record('U55', '演出期锁渲染：重绘不再销毁正在播的节点（解锁后补画，对照组会被替换）', ok,
    ok ? '锁定期同一节点 + class 保留 ｜ 解锁后已补画 ｜ 对照组无锁被替换'
      : JSON.stringify(r) + ' errs=' + errs.length);
}

/* U54 · 出战卡组界面（2026-11-02 乙方案：牌匾 / 立绘单露 / 性格条 / 阵营分组 / 切卡翻牌）
   三条判据，每条退回去都会被打红：
     ① 性格条是**算出来的**：≥3 个 chip 且覆盖「节奏(抢攻/中速/后期)+构型+统帅」三档；
        切一套卡组后 chip 文本必须跟着变 —— 硬编码 return 固定数组就红
     ② 按阵营分组：`.vs-group` 恰好 4 组（SD/GD/CB/MZ），标题非空、各组 tile 数合计 = 8
     ③ 切卡组真翻牌：点另一张后 `.flip` 挂上且 animationName=vsFlip，700ms 后自动摘掉
   反证：删掉 vsSelect 里的 `if (moved) vsFlipCard();` → ③ 红；deckTraits 改固定数组 → ① 红。 */
async function U54(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(700);

  const probe = () => page.evaluate(() => {
    const txt = el => (el ? (el.textContent || '').trim() : '');
    const groups = Array.from(document.querySelectorAll('#vsTiles .vs-group')).map(x => {
      const h = x.querySelector('.gh');
      return {
        k: x.getAttribute('data-g') || '', h: txt(h),
        n: x.querySelectorAll('.vs-tile').length,
        col: h ? getComputedStyle(h).color : ''
      };
    });
    const mine = document.getElementById('vsMine');
    return {
      chips: Array.from(document.querySelectorAll('#vsChips span')).map(s => txt(s)),
      groups,
      tiles: document.querySelectorAll('#vsTiles .vs-tile').length,
      num: txt(document.getElementById('vsNum')),
      cnt: txt(document.getElementById('vsCnt')),
      sub: txt(document.getElementById('vsSub')),
      cls: mine.classList.contains('flip'),
      anim: mine ? getComputedStyle(mine).animationName : ''
    };
  });

  const A = await probe();
  // 切到 04 镜庭那套（按 data-i 取：分组后 DOM 顺序 ≠ 卡组编号）
  const B0 = await page.evaluate(() => {
    const t = document.querySelector('#vsTiles .vs-tile[data-i="3"]');
    if (!t) return null;
    t.click();
    const m = document.getElementById('vsMine');
    return {
      cls: m.classList.contains('flip'),
      anim: getComputedStyle(m).animationName
    };
  });
  await page.waitForTimeout(700);
  const B = await probe();
  await ctx.close();

  const j1 = A.chips.length >= 3
    && /^(抢攻|中速|后期)$/.test(A.chips[0])
    && /(单位流|混编|法术流)/.test(A.chips.join(' '))
    && /(单统帅|双统帅|三统帅)/.test(A.chips.join(' '))
    && B.chips.join('|') !== A.chips.join('|');          // ⭐ 变了才证明是算的
  const keys = A.groups.map(g => g.k).sort().join(',');
  const sum = A.groups.reduce((s, g) => s + g.n, 0);
  const j2 = keys === 'CB,GD,MZ,SD'
    && A.groups.every(g => g.h.length > 0 && g.n > 0 && /^rgb/.test(g.col))
    && sum === A.tiles && A.tiles === 8;
  const j3 = !!B0 && B0.cls === true && B0.anim === 'vsFlip'
    && B.num !== A.num && B.cls === false;               // 700ms 后必须自己摘掉
  const ok = j1 && j2 && j3 && errs.length === 0;
  record('U54', '出战卡组：性格条随卡组变 · 四阵营分组齐 · 切卡组翻牌', ok,
    ok ? `chips ${A.chips.join('/')} → ${B.chips.join('/')} ｜ 分组 ${A.groups.map(g => g.h + g.n).join(' ')} ｜ ${A.num}→${B.num} 翻转 ${B0.anim}`
      : `j1=${j1} j2=${j2} j3=${j3} A=${JSON.stringify(A)} B=${JSON.stringify(B)} B0=${JSON.stringify(B0)} errs=${errs.join('|')}`);
}

/* ==========================================================================
 * U56 · 教学局「对手思考」节拍：交回合后必须**等一拍**，但也不许卡死
 * --------------------------------------------------------------------------
 * 背景（用户 2026-11-02）：「为三个新手教程的对方人机添加一点延迟」。
 *   原来 advance() 里写着 `&& !TUT.on` ⇒ 教学局一律瞬发：点「结束回合」的同一帧
 *   对手就 pass 完了，看不出场上有第二个玩家。
 *
 * 为什么必须用真浏览器测：这条改动在 jsdom 里被**刻意短路**（probe_tutorial
 *   按固定 wait(400) 的节奏点击，真等 700ms 会全线假红）⇒ 所有 jsdom 闸门对
 *   这段代码等于零覆盖。可感知性只能在这里验。
 *
 * 判据（三条，全部落在玩家真能看见 / 真能摸到的东西上）：
 *   ① 点下按钮的**同一瞬间**：文字变「等待对手…」且 pointer-events=none
 *      —— 既看得见"在等"，又确实点不动（不是假等待）
 *   ② 400ms 时：回合数**还没变**、按钮**还在等** —— 延迟真的存在，不是渲染慢
 *   ③ 2.2s 内：回合数必须往前走、按钮文字恢复 —— 是节拍不是卡死
 *
 * 反证（两条都实测过）：
 *   · 删掉 human() 里的 `if (!aiDelayMs && TUT.on) aiDelayMs = ...` ⇒ ② 红
 *     （400ms 时回合已经翻过去，实测 turn 1→2 就在同一帧）
 *   · 把 700 改成 6000 ⇒ ③ 红（2.2s 后按钮还挂着「等待对手…」）
 * ========================================================================== */
async function U56(browser) {
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  const errs = [];
  page.on('pageerror', e => errs.push(String(e).slice(0, 120)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1200);

  // 进教程一：首页「教学」→ 卡片「初阵」
  await page.evaluate(() => document.getElementById('menuTut').click());
  await page.waitForTimeout(500);
  const entered = await page.evaluate(() => {
    const c = document.querySelector('#tsCards .ts-card[data-pack="basics"]');
    if (!c) return false;
    c.click(); return true;
  });
  if (!entered) {
    await ctx.close();
    return record('U56', '教学局「对手思考」节拍', false, '教程选择屏里没有 basics 卡片');
  }
  await page.waitForTimeout(1400);

  // 教程一前两步：先摆统帅，再出一个单位（否则教学锁会拦住「结束回合」）
  const clickHand = (id) => page.evaluate((cid) => {
    const c = Array.from(document.querySelectorAll('#hand .hc')).find(e => e.getAttribute('data-detail') === cid);
    if (!c) return false;
    c.click(); return true;
  }, id);
  const clickEmptyNiche = () => page.evaluate(() => {
    const ns = Array.from(document.querySelectorAll('#myBench .niche')).filter(n => !n.querySelector('.cc'));
    if (!ns.length) return false;
    ns[0].click(); return true;
  });

  const played = await clickHand('CH-01');
  await page.waitForTimeout(350);
  await clickEmptyNiche();
  await page.waitForTimeout(600);
  await clickHand('SD-01');
  await page.waitForTimeout(350);
  await clickEmptyNiche();
  await page.waitForTimeout(700);

  // 等到主按钮真的写着「结束回合」（后面几步可能还在换文案）
  let ready = false;
  for (let i = 0; i < 12 && !ready; i++) {
    ready = await page.evaluate(() => {
      const mt = document.getElementById('mainBtnText'), mb = document.getElementById('mainBtn');
      return !!mt && !!mb && !mb.disabled && (mt.textContent || '').indexOf('结束回合') >= 0;
    });
    if (!ready) await page.waitForTimeout(250);
  }
  if (!ready) {
    const why = await page.evaluate((played) => {
      const mb = document.getElementById('mainBtn'), mt = document.getElementById('mainBtnText');
      const g = window.G, tg = document.getElementById('tutTag');
      return {
        txt: mt ? (mt.textContent || '').trim() : '(无按钮)',
        dis: mb ? mb.disabled : null,
        step: tg ? (tg.textContent || '').trim() : '',
        turn: g ? g.turn : -1, active: g ? g.active : -1, pend: g && g.pending ? g.pending.type : null,
        bench: g ? g.players[0].bench.length : -1,
        hand: g ? g.players[0].hand.map(c => c.cardId).join(',') : '',
        played: played
      };
    }, played);
    await ctx.close();
    return record('U56', '教学局「对手思考」节拍', false, '等不到可点的「结束回合」：' + JSON.stringify(why));
  }

  // ① 点下瞬间：文字 + pointer-events（同一次 evaluate 里取，避免被 JS 时钟漂移污染）
  const s0 = await page.evaluate(() => {
    const mb = document.getElementById('mainBtn'), mt = document.getElementById('mainBtnText'), g = window.G;
    const before = { turn: g.turn, active: g.active };
    mb.click();
    return {
      before, turn: g.turn, active: g.active,
      txt: (mt.textContent || '').trim(),
      pe: getComputedStyle(mb).pointerEvents,
      op: +getComputedStyle(mb).opacity
    };
  });
  // ② 400ms：对手还不能动
  await page.waitForTimeout(400);
  const s1 = await page.evaluate(() => {
    const mb = document.getElementById('mainBtn'), mt = document.getElementById('mainBtnText'), g = window.G;
    return {
      turn: g.turn, active: g.active, txt: (mt.textContent || '').trim(),
      dim: mb.classList.contains('thinking-dim')
    };
  });
  // ③ 2.2s 内：必须自己走完
  await page.waitForTimeout(1800);
  const s2 = await page.evaluate(() => {
    const mb = document.getElementById('mainBtn'), mt = document.getElementById('mainBtnText'), g = window.G;
    return {
      turn: g.turn, active: g.active, txt: (mt.textContent || '').trim(),
      dim: mb.classList.contains('thinking-dim')
    };
  });
  await ctx.close();

  const j1 = /等待对手/.test(s0.txt) && s0.pe === 'none' && s0.op < 0.6;
  const j2 = s1.turn === s0.turn && /等待对手/.test(s1.txt);
  const j3 = s2.turn > s0.turn && !/等待对手/.test(s2.txt) && s2.dim === false;
  const ok = j1 && j2 && j3 && errs.length === 0;
  record('U56', '教学局「对手思考」节拍（交回合后等一拍 · 400ms 内对手不动 · 2.2s 内自己走完）', ok,
    ok ? `点下 →「${s0.txt}」pe=${s0.pe} ｜ 400ms 回合仍 ${s1.turn} ｜ 2.2s 回合 ${s0.turn}→${s2.turn} 按钮「${s2.txt}」`
      : `j1=${j1} j2=${j2} j3=${j3} s0=${JSON.stringify(s0)} s1=${JSON.stringify(s1)} s2=${JSON.stringify(s2)} errs=${errs.join('|')}`);
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--allow-file-access-from-files'] });
  const ALL = { U0, U1, U2, U3, U6, U10, U11, U12, U13, U14, U15, U16, U17, U18, U19, U20, U21, U22, U23, U24, U27, U28, U29, U30, U31, U32, U33, U34, U35, U36, U37, U39, U42, U43, U44, U45, U46, U47, U48, U49, U50, U51, U52, U53, U54, U55, U56 };
  console.log('\n=== probe_ux · 可感知性闸门 ===');
  console.log('目标：' + URL_BASE + '\n');
  for (const [id, fn] of Object.entries(ALL)) {
    if (only && only !== id) continue;
    try { await fn(browser); }
    catch (e) { record(id, '(执行异常)', false, String(e).slice(0, 160)); }
  }
  await browser.close();
  const fail = results.filter(r => !r.ok);
  console.log(`\n结果：${results.length - fail.length}/${results.length} 通过 · 耗时 ${((Date.now() - t0) / 1000).toFixed(1)}s`);
  if (fail.length) { console.log('❌ 未通过：' + fail.map(f => f.id).join(' ')); process.exit(1); }
  console.log('✅ 全绿');
})();
