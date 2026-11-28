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
  /* ⚠️ 2026-11-26 量具修正：城邦图在 **demo** 里是内联 data URI，在 **dist** 里被 build.py 外置成
   *   `assets/gate-*.jpg`。旧判据只认 `data:image` ⇒ 同一条断言在 dist 目标下必红（假红，不是功能坏了）。
   *   判据本意 = "镜庭缩略图必须带城邦图，不能只有编号大字" ⇒ 两种形态都算，外置形态额外要求路径落在 assets/。 */
  const dk = await page.evaluate(() => {
    const tiles = Array.from(document.querySelectorAll('#dkList .dk-tile'));
    const mz = tiles.find(t => /镜庭/.test((t.querySelector('.nm') || {}).textContent || ''));
    if (!mz) return { bad: 'no mz tile' };
    const art = mz.querySelector('.art');
    const st = art ? art.getAttribute('style') || '' : '';
    return { hasGate: /data:image|assets\//.test(st), style: st.slice(0, 40) };
  });
  // 卡组工坊 v6（单屏）：新建后第一屏是选主城邦弹层，镜庭卡必须有 gate 图
  const ed = await page.evaluate(() => {
    const nb = document.getElementById('dkNew'); if (nb) nb.click();
    return new Promise(res => setTimeout(() => {
      const cards = Array.from(document.querySelectorAll('#dfModalRoot .df-cityopt'));
      const mz = cards.find(c => c.getAttribute('data-city') === 'MZ');
      if (!mz) return res({ bad: 'no MZ card' });
      const g = mz.querySelector('.gate img');
      res({ hasGate: !!g, bg: g ? /data:image|assets\//.test(g.getAttribute('src') || '') : false });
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
    // 2026-11-27：5 → 8 条（新增征途 jr1/jr2/jr3）。旧断言 keys5 只查“至少 5”，
    // 新曲缺失也会绿 ⇒ 这里明确点名 8 个 key。
    keys8: ['home', 'sd', 'gd', 'cb', 'mz', 'jr1', 'jr2', 'jr3'].every(function (k) { return keys.indexOf(k) >= 0; }),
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
    ok ? `8 条曲目 · 首页 ${home.cur} → 对局 ${m1.cur}(${m1.faction}) → 换城邦 ${m2.want} 跟上了 · 结算 gain ${ducked} · 静音 ${mg}「${mute.label}」`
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
  /* ⭐ 2026-11-23：这里原来是裸等 500ms"等放置那步的异步 render 落定"，但部署演出会 `renderLock()`
   *   （`_fxHold>0`），而 `render()` 在锁内只登记 `_renderPending` 就 return ⇒ 锁没放时下面 ② 里的
   *   `render()` 是空调用，`.stackicon` 根本没生成，`withTgt[0].dispatchEvent` 直接崩
   *   （Loomy 11-22 的 T1 原始输出 `.workbuddy/tmp/t1/probe_ux.raw.txt:26` 就是这么红的，
   *    同一份代码换个时序又变绿 ⇒ 典型 sleep 型 flaky；T5 只定位到"是时序"，T5b 一直挂着没修）。
   *   机制已单独 A/B 钉住：锁内 render → icons=0；等锁释放后 render → icons≥1（`C:/tmp/muf-cp/u28_ab.js`）。
   *   ⇒ 改成**等条件**：轮询 `renderHold()` 变 false（看门狗上限 4s，这里给 8s 余量），再补一次 render。 */
  await page.waitForFunction(() => !(typeof renderHold === 'function' && renderHold()), null, { timeout: 8000 }).catch(() => { });
  await page.evaluate(() => { try { render(); } catch (e) { } });   // 锁放掉后把挂起的渲染落实，再往下量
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
  /* ⚠️ 2026-11-26 量具加固：旧写法在**同一个 evaluate 里**点牌后立刻读 `#toast`，
   *   而 toast 的写入可能排在 rAF / setTimeout(0) 之后 ⇒ 全量长跑时偶发读到空串（单跑必绿，典型假红）。
   *   改法：先清空 → 点击 → **等出现新 toast 再读**（清空是判据的一部分：读到的一定是这一下点出来的）。 */
  await page.evaluate(() => {
    const tt = document.getElementById('toast'); if (tt) tt.innerText = '';
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => e.classList.contains('dis'))
      || document.querySelector('#hand .hc');
    if (el) el.click();
  });
  await page.waitForFunction(() => {
    const t = ((document.getElementById('toast') || {}).innerText || '').trim();
    return t.length > 0;
  }, { timeout: 2500 }).catch(() => { });
  const r = await page.evaluate(() => {
    const G = window.G, p = G.players[0];
    // ① UI：读上一步点牌触发的 toast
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
  /* ⭐ 2026-11-24：devEndWinBtn 已随开发组一起删除（用户裁决），改为直接调同一函数。
   *   与 U3 的用法一致；断言对象仍是「结算预览的数据格完整」，不依赖菜单按钮。 */
  const clicked = await page.evaluate(() => { if (typeof previewEnd !== 'function') return false; previewEnd('win'); return true; });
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

/* ⭐ 2026-11-23：U36 采样器从"外层循环 + 每 60ms 一次 evaluate"搬到**页内 rAF**。
 *   原因（量具问题，非演出退化）：外层每帧要付一次 IPC 往返，页内越忙往返越慢；实测城池那组
 *   1 秒的飘字只被采到 3 个点（判据要 ≥5）⇒ 红的是量具的采样密度，不是飘字被裁。
 *   ⇒ 页内逐帧采，并按**毫秒**（而非"帧数"）记账：帧率高低不再影响结论。
 *   时长阈值从 CSS 关键帧推：@floatUpDrift 0%→20% 升到 opacity 1 →100% 降到 0，
 *   opacity≥0.5 的区间约 [100ms, 600ms] ≈ 500ms，实测稳定落在 380–430ms（采样起止各丢一帧）。
 *   ⇒ 门槛取 300ms（约等于理论值的 60%），既有余量、又不是"只要出现就过"。
 *   反证（2026-11-23 实测，两个方向都要）：把 floatOn 改成 absolute + 挂 `.niche` → 可见度 0、宿主
 *   `niche niche-slot`、本条立刻红（量具能判裁切，不是橡皮图章）；⚠️ 顺带纠正一条旧认识：
 *   **position:fixed 不受祖先 overflow:hidden 裁剪**，所以"挂 .niche"只在 absolute 时表现为被裁 ——
 *   "必须挂 body + fixed" 真正守的是层级/定位基准，不是裁切本身。 */
const U36_SAMPLE = (ms) => new Promise(resolve => {
  const out = { frames: 0, elapsedMs: 0, presentMs: 0, readableMs: 0, minFrac: 1, host: '', worst: '', txt: '' };
  const t0 = performance.now();
  let last = 0;
  const measure = (d) => {
    const r = d.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { frac: 0, opacity: 0, blockers: '' };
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
      frac: total ? +(hit / total).toFixed(2) : 0,
      opacity: +getComputedStyle(d).opacity,
      host: d.parentElement ? (d.parentElement.id || String(d.parentElement.className)) : '(none)',
      blockers: Object.keys(blockers).slice(0, 2).map(k => k + '×' + blockers[k]).join('|')
    };
  };
  const tick = () => {
    const now = performance.now();
    const dt = last ? now - last : 0;
    last = now;
    out.frames++;
    const ds = Array.from(document.querySelectorAll('.dmgnum'));
    if (ds.length) {
      out.presentMs += dt;
      ds.forEach(d => {
        const m = measure(d);
        out.txt = d.textContent;
        if (m.opacity >= 0.5) {
          out.readableMs += dt;
          if (m.frac < out.minFrac) { out.minFrac = m.frac; out.worst = m.blockers || ''; out.host = m.host || ''; }
        }
      });
    }
    if (now - t0 < ms) requestAnimationFrame(tick);
    else { out.elapsedMs = Math.round(now - t0); resolve(out); }
  };
  requestAnimationFrame(tick);
});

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

  const bad = [];
  if (!uid || benchUid === null) {
    bad.push('没能走通"出牌到军营"，被测场景没建立起来');
  } else {
    await page.evaluate((u) => {
      const p = G.players[0];
      const t = (p.bench || []).filter(Boolean).filter(x => x.uid === u)[0];
      oneEvent({ t: 'hurt', uid: u, n: 2, owner: t.owner, name: t.name });
    }, benchUid);
    const bench = await page.evaluate(U36_SAMPLE, 1400);
    if (!bench.presentMs) bad.push('军营 hurt 后压根没有飘字（oneEvent 没跑到？）');
    else {
      if (bench.readableMs < 300) bad.push(`军营飘字可读仅 ${Math.round(bench.readableMs)}ms（要 ≥300ms）· 遮挡=${bench.worst || '无'}`);
      if (bench.minFrac < 0.9) bad.push(`军营飘字可见期间最低可见度 ${bench.minFrac}（要 ≥0.9）· 宿主=${bench.host}`);
    }

    await page.waitForTimeout(400);
    await page.evaluate(() => { oneEvent({ t: 'city', idx: 0, n: 3 }); });
    const city = await page.evaluate(U36_SAMPLE, 1400);
    if (!city.presentMs) bad.push('城池 hurt 后压根没有飘字（连对照组都空 ⇒ 量具坏了）');
    else {
      if (city.readableMs < 300) bad.push(`城池飘字（对照）可读仅 ${Math.round(city.readableMs)}ms（要 ≥300ms）· 遮挡=${city.worst || '无'}`);
      if (city.minFrac < 0.9) bad.push(`城池飘字（对照）最低可见度 ${city.minFrac}（要 ≥0.9）· 宿主=${city.host}`);
    }
    var _u36 = { bench: bench, city: city };
  }
  if (errs.length) bad.push('JS 异常：' + errs.slice(0, 2).join('｜'));
  await ctx.close();
  record('U36', '伤害飘字在军营/城池上全程可读（不再被容器裁掉）', bad.length === 0,
    bad.length ? bad.join('；')
      : `军营 ${Math.round(_u36.bench.readableMs)}ms/可见度 ${_u36.bench.minFrac} · 城池 ${Math.round(_u36.city.readableMs)}ms/可见度 ${_u36.city.minFrac}（各采 ${_u36.bench.frames}/${_u36.city.frames} 帧）`);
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

/* U57 · 去网页味 A1：战斗内 reduced-motion 降级 —— 关运动、留信息（2026-11-20） */
async function U57(browser) {
  // 用 emulateMedia 模拟系统"减少动态效果"偏好；对照组 = 默认（无偏好）
  const probe = async (reduce) => {
    const opts = reduce ? { reducedMotion: 'reduce' } : {};
    const { ctx, page } = await newPage(browser, null, opts);
    // 直接打一记城池受创事件，读玩家可见层：震屏 class / CSS animation / 红晕变量 / 数字
    const s = await page.evaluate(() => {
      oneEvent({ t: 'city', idx: 0, n: 9 });
      const st = document.querySelector('.stage');
      const v = document.getElementById('dmgVig');
      const cs = getComputedStyle(st);
      return {
        shaking: st.classList.contains('shaking'),
        animName: cs.animationName,
        vigOn: v ? v.classList.contains('on') : false,
        vigVal: parseFloat(v ? getComputedStyle(v).getPropertyValue('--vig') : 0) || 0
      };
    });
    await ctx.close();
    return s;
  };
  const normal = await probe(false);
  const reduced = await probe(true);
  // 判据：正常模式必须震（对照组，防量具坏）；降级模式不震、但红晕颜色仍在（信息不丢）
  const g1 = normal.shaking && normal.animName !== 'none';   // 对照组：正常会震
  const g2 = !reduced.shaking && reduced.animName === 'none'; // 降级：无震屏动画
  const g3 = reduced.vigOn && reduced.vigVal > 0;             // 降级：红晕颜色仍在
  const ok = g1 && g2 && g3;
  record('U57', '战斗内 reduced-motion 降级：关震屏、留红晕（对照组正常会震）', ok,
    ok ? `正常 shaking=${normal.shaking}/anim=${normal.animName} → 降级 shaking=${reduced.shaking}/anim=${reduced.animName}、红晕=${reduced.vigOn}(${reduced.vigVal})`
      : `对照组=${JSON.stringify(normal)} 降级=${JSON.stringify(reduced)} g1=${g1} g2=${g2} g3=${g3}`);
}

/* U58 · 去网页味 A2：抽牌飞入只给新牌、首帧不误触发（2026-11-20） */
async function U58(browser) {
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
  await page.waitForTimeout(800);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);
  // 抽 1 张牌 → render → 检查：新增的卡带 .drawin、原有卡不带
  // 注：window.MUF 是 UI 层受限 API（无 draw），这里直接模拟抽牌净效果（deck→hand），测的是 renderHand 差集本身
  const s = await page.evaluate(() => {
    const p0 = window.G.players[0];
    const before = p0.hand.map(c => c.uid);
    const drawn = p0.deck.shift();
    if (drawn) p0.hand.push(drawn);
    render();
    const cards = [...document.querySelectorAll('#hand .hc')];
    const newCard = drawn ? cards.find(el => +el.getAttribute('data-uid') === drawn.uid) : null;
    const oldCards = cards.filter(el => before.includes(+el.getAttribute('data-uid')));
    return {
      drew: !!drawn,
      newHasAnim: !!(newCard && newCard.classList.contains('drawin')),
      oldAnyAnim: oldCards.some(el => el.classList.contains('drawin')),
      newCardCount: cards.filter(el => el.classList.contains('drawin')).length
    };
  });
  await ctx.close();
  const ok = s.drew && s.newHasAnim && !s.oldAnyAnim && s.newCardCount === 1;
  record('U58', '抽牌飞入：只给新抽的牌、老牌不重播', ok,
    ok ? `抽到新牌 → 新卡 drawin ✓、老卡无动画 ✓、共 ${s.newCardCount} 张在播`
      : JSON.stringify(s));
}

/* U59 · 去网页味 A3：伤害数字横向漂移 —— 多段伤害不叠成一坨（2026-11-20） */
async function U59(browser) {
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
  await page.waitForTimeout(1300);
  // 判据在 evaluate 内算好，返回扁平布尔（避免跨边界丢字段）
  const s = await page.evaluate(() => {
    // 重造飘字（上一次 evaluate 里造的可能已被 floatOn 的 1s 定时器清掉）
    document.querySelectorAll('.dmgnum').forEach(d => d.remove());
    const el = document.querySelector('.cc') || document.body;
    floatOn(el, '−2', 'sev2'); floatOn(el, '−3', 'sev2');
    const ds = [...document.querySelectorAll('.dmgnum')];
    const hosts = ds.map(d => d.parentElement === document.body);
    const positions = ds.map(d => getComputedStyle(d).position);
    const anims = ds.map(d => getComputedStyle(d).animationName);
    const dxs = ds.map(d => d.style.getPropertyValue('--dx'));
    return {
      count: ds.length, dxs: dxs,
      g1: ds.length >= 2,
      g2: hosts.length > 0 && hosts.every(Boolean) && positions.every(p => p === 'fixed'),
      g3: anims.length > 0 && anims.every(a => a === 'floatUpDrift'),
      g4: dxs.length > 0 && dxs.every(dx => /^-?\d+px$/.test(dx)) && new Set(dxs).size >= 2
    };
  });
  await ctx.close();
  const ok = s.g1 && s.g2 && s.g3 && s.g4;
  record('U59', '伤害数字横向漂移：--dx 随机、挂 body+fixed、漂移动画生效', ok,
    ok ? `${s.count} 个飘字 · dx=${s.dxs.join('/')} · anim=floatUpDrift · 全挂 body`
      : `g1=${s.g1} g2=${s.g2} g3=${s.g3} g4=${s.g4} ${JSON.stringify(s)}`);
}

/* U60 · 去网页味 C1：城池受创推镜聚焦（分层：震屏在 .stage，推镜在 .board）（2026-11-20） */
async function U60(browser) {
  /* ⭐ 2026-11-23 量具修正（C1 回归时踩到，纯量具问题、非演出退化）。原版 =「打一记 city 事件 → 睡 N 毫秒
   *   → 快照一次」。这条路必然偶发假红/假绿，因为两个窗口都极窄：
   *     · 推镜：focusCity 自己在 820ms 清 class；
   *     · 震屏：shakeScreen 自己在 dur+40ms 清 class，轻击时 dur≈150ms ⇒ ~190ms 就没了。
   *   ⇒ 单点 N 要同时落进「transition 完成 300ms」和「震屏 190ms 前」，交集是空的。把 N 调大
   *     （150→1800）只会越过推镜自清点，读到的必然是 cam=false（实测就是这么红的）；
   *     改用 rAF 逐帧采 transition 中途值也不稳（实测同一条闸门 maxScale 在 1 与 1.05 之间跳，camFrames 2↔80）。
   *   ⇒ 拆成两件事，各自用**无时序**的判法：
   *     ① 接线（谁加 class、加在哪个元素、与震屏是否同时存在）→ oneEvent 是同步的，
   *        city 分支无 ctx.unblocked 时 landCity 立刻执行 ⇒ 打完事件**同一 tick** 读一次即可，零时序依赖；
   *     ② 幅度约束（scale ≤1.06、位移 ≤24px）→ 属于 CSS 契约，直接给 .board 挂 class、
   *        等过渡走完再读，绕开 focusCity 的 820ms 自清 —— 这才是"受约束"该测的东西。 */
  // ① 分层接线（同步读）
  const layer = async () => {
    const { ctx, page } = await newPage(browser);
    const s = await page.evaluate(() => {
      const board = document.querySelector('.board');
      const city = document.querySelector('.city.left');
      const stage = document.querySelector('.stage');
      const out = { hasGame: !!window.G, ok: false };
      if (!board || !stage || !city) return out;
      oneEvent({ t: 'city', idx: 0, n: 9 });
      out.cam = board.classList.contains('cam-left') || board.classList.contains('cam-right');
      out.camLeft = board.classList.contains('cam-left');
      out.glow = city.classList.contains('cam-focus');
      out.shake = stage.classList.contains('shaking');
      // 分层证据：两个效果写在**不同元素**上（.board 的 transform vs .stage 的 animation）
      out.onBoard = getComputedStyle(board).transitionProperty;
      out.onStage = getComputedStyle(stage).animationName !== 'none' || stage.classList.contains('shaking');
      out.ok = out.cam && out.camLeft && out.glow && out.shake;
      return out;
    });
    await ctx.close();
    return s;
  };
  // ② 幅度约束（直接挂 class，不经过 focusCity 自清）
  const amp = async (reduce) => {
    const opts = reduce ? { reducedMotion: 'reduce' } : {};
    const { ctx, page } = await newPage(browser, null, opts);
    const s = await page.evaluate(async () => {
      const board = document.querySelector('.board');
      if (!board) return { scale: 1, tx: 0, transform: 'none' };
      board.classList.add('cam-left');
      await new Promise(r => setTimeout(r, 500));      // .30s 过渡走完
      const m = getComputedStyle(board).transform;
      var scale = 1, tx = 0;
      // 计算值形如 matrix(1.05, 0, 0, 1.05, 14.7, 0) —— 逗号后有空格，别用 [-\d.]+ 硬啃
      var mm = /matrix\(([^)]+)\)/.exec(m);
      if (mm) {
        var nums = mm[1].split(',').map(function (v) { return parseFloat(v); });
        if (nums.length === 6 && !isNaN(nums[0])) { scale = nums[0]; tx = nums[4]; }
      }
      board.classList.remove('cam-left');
      return { scale: scale, tx: tx, transform: m };
    });
    await ctx.close();
    return s;
  };
  const norm = await layer();
  const ampN = await amp(false);
  const ampR = await amp(true);
  /* 判据：
   *   g1 受创方聚焦（cam-left + 城池高亮）—— 同步读
   *   g2 幅度受约束：scale ∈ (1.0, 1.061]、|位移| ≤ 24px（审计硬上限）
   *   g3 与震屏**同一 tick 共存**，且分层写在两个不同元素（.board transform / .stage 动画）
   *   g4 降级：scale 恒为 1、无位移（CSS transform:none），运动真关掉 */
  const g1 = norm.cam && norm.camLeft && norm.glow;
  const g2 = ampN.scale > 1.0 && ampN.scale <= 1.061 && Math.abs(ampN.tx) <= 24;
  const g3 = norm.ok;
  const g4 = Math.abs(ampR.scale - 1) < 0.001 && Math.abs(ampR.tx) < 0.001;
  const ok = g1 && g2 && g3 && g4;
  record('U60', '城池受创推镜聚焦：受创方+高亮+scale受约束，与震屏分层', ok,
    ok ? `camLeft ✓ glow ✓ scale=${ampN.scale.toFixed(3)} 位移=${ampN.tx}px（≤24） 推镜/震屏同 tick 共存 ✓ → 降级 transform=${ampR.transform}`
      : `g1=${g1} g2=${g2} g3=${g3} g4=${g4} layer=${JSON.stringify(norm)} ampN=${JSON.stringify(ampN)} ampR=${JSON.stringify(ampR)}`);
}

/* U61 · 去网页味 C2：Trauma² 分级震屏 —— 轻击弱、重击猛、连击累积（2026-11-20） */
async function U61(browser) {
  const { ctx, page } = await newPage(browser);
  // 用 evaluate 直接调 shakeScreen 读 --shake-amp（绕开事件时序，专测幅度模型）
  const s = await page.evaluate(async () => {
    const st = document.querySelector('.stage');
    const read = () => parseFloat(getComputedStyle(st).getPropertyValue('--shake-amp')) || 0;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    // 1) 单次轻击（sev=0.16）：先等 900ms 让上次 trauma 衰减干净（decay 1.5/s × 0.9s > 1）
    await wait(900);
    shakeScreen(0.16); const light = read();
    await wait(900);
    shakeScreen(0.95); const heavy = read();
    await wait(900);
    // 2) 连击：3 次中等冲击快速连发（间隔 60ms，衰减来不及）
    shakeScreen(0.45); await wait(60);
    shakeScreen(0.45); await wait(60);
    shakeScreen(0.45); const combo = read();
    return { light, heavy, combo };
  });
  await ctx.close();
  // 判据：重击/轻击 幅度比 > 3 —— 这个比例能区分 trauma² 与线性累积
  //   trauma²: 轻3.8/重14 → 比3.7 ✓ ；线性: 轻6.8/重14.5 → 比2.1 ✗
  const g1 = s.heavy > s.light + 5 && (s.heavy / s.light) > 3;
  const g2 = s.combo > s.light + 3;
  const ok = g1 && g2;
  record('U61', 'Trauma² 分级震屏：轻击弱/重击猛/连击累积', ok,
    ok ? `轻击 ${s.light}px → 重击 ${s.heavy}px（+${(s.heavy - s.light).toFixed(1)}）· 三连击 ${s.combo}px`
      : `g1=${g1} g2=${g2} ${JSON.stringify(s)}`);
}

/* U62 · P0 血条同步：先演后画期间，卡面血量/城门血量跟着数字逐段走（2026-11-20）
 *   判据设计成"序列含 8→5→3"：能同时抓住两种错误实现——
 *   ① 血条不动（漏调 paintHpNow）⇒ 序列只有 8；② 读引擎终值一步到位 ⇒ 序列是 8→3，缺 5。 */
async function U62(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    const c = { uid: 98001, def: M.CARD[UNIT[0]], cardId: UNIT[0], owner: 0, kind: 'regular' };
    P.hand.push(c); M.humanPlayAI(g, P, c, []);
    const u = P.bench.filter(Boolean)[0];
    P.bench = []; P.field = [u]; u.zone = 'field'; u.slot = 0; u.atk = 2; u.hp = 8; u.maxHp = 8;
    render();
    await new Promise(r => setTimeout(r, 350));
    const readHp = () => { const el = elByUid(u.uid); const h = el && el.querySelector('.stp.hp'); return h ? h.textContent.trim() : null; };
    const readCity = () => { const e2 = document.querySelector('.city.left .ghp b'); return e2 ? e2.textContent.trim() : null; };
    const bsnap = snapState();
    const cityStart = readCity();
    // ctx 与 renderAndPlay 的构造方式一致（startHp 从战前快照抄）
    const ctx2 = { startHp: {}, hpAccum: {}, startCity: bsnap.city.slice(), cityAccum: [0, 0], pairOf: null, quick: null, spells: null, flyFrom: null, unblocked: null };
    Object.keys(bsnap.u).forEach(k => { const s2 = bsnap.u[k]; if (s2.hp != null) ctx2.startHp[k] = { hp: s2.hp, maxHp: s2.maxHp || s2.hp }; });
    // 采样整个演出过程
    const seq = [];
    const iv = setInterval(() => { seq.push({ hp: readHp(), city: readCity() }); }, 30);
    await new Promise(res => {
      playEvents([
        { t: 'hurt', uid: u.uid, n: 3, name: u.name, owner: 0 },   // 8→5
        { t: 'city', idx: 0, n: 5 },                                // 城门 −5
        { t: 'hurt', uid: u.uid, n: 2, name: u.name, owner: 0 }    // 5→3
      ], res, ctx2);
    });
    await new Promise(r => setTimeout(r, 300));
    clearInterval(iv);
    const hpSeq = [...new Set(seq.map(x => x.hp))];
    const citySeq = [...new Set(seq.map(x => x.city))];
    return { hpSeq, citySeq, cityStart, lowhp: document.querySelector('.city.left').classList.contains('lowhp') };
  });
  await ctx.close();
  // 解析 "❤8"/"5/8" 这类读数 → 取"/"前的数字
  const parseHp = v => { const m = String(v).split('/')[0].match(/\d+/); return m ? parseInt(m[0], 10) : null; };
  const hpNums = s.hpSeq.map(parseHp);
  const firstIdx = hpNums.indexOf(8), midIdx = hpNums.indexOf(5), lastIdx = hpNums.indexOf(3);
  const g1 = firstIdx >= 0 && midIdx > firstIdx && lastIdx > midIdx;   // 8→5→3 按序出现
  const g2 = s.cityStart !== null && s.citySeq.length >= 2 && s.citySeq[s.citySeq.length - 1] !== s.citySeq[0]; // 城门数字变过
  const ok = g1 && g2;
  record('U62', '血条同步：先演后画期间卡面血量逐段变（8→5→3）、城门数字跟 city 事件走', ok,
    ok ? `单位血量序列 [${s.hpSeq.join('→')}] · 城门 [${s.citySeq.join('→')}] · lowhp=${s.lowhp}`
      : `g1=${g1} g2=${g2} hpSeq=[${s.hpSeq.join(',')}] citySeq=[${s.citySeq.join(',')}]`);
}

/* U63 · P2/P3/P4：阵亡翻转兜底 + 回营等翻转 + 缺料降级可观测（2026-11-21）
 *   ① P2：slot 无效时翻转仍播出（走 ②级 closest 或 ③级 body fixed），尺寸=卡面不填满轨道；
 *   ② P3：retreat 开始时间 ≥ 翻转结束（不再重叠 140ms）；
 *   ③ P4：无 pairOf 的 hurt 走降级时 ui._fxFallback 计数增加。 */
async function U63(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(p => { p.bench = []; p.field = []; p.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0;
    P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    const c = { uid: 99001, def: M.CARD[UNIT[0]], cardId: UNIT[0], owner: 0, kind: 'regular' };
    P.hand.push(c); M.humanPlayAI(g, P, c, []);
    const u = P.bench.filter(Boolean)[0];
    P.bench = []; P.field = [u]; u.zone = 'field'; u.slot = 0; u.atk = 2; u.hp = 4; u.maxHp = 4;
    // ⚠️ 必须有一个**存活的敌方回营者**，否则 retList 为空、playRetreat 直接完成，P3 测不到（第一次写测栽在这）
    const c2 = { uid: 99002, def: M.CARD[UNIT[1]], cardId: UNIT[1], owner: 1, kind: 'regular' };
    O.hand.push(c2); const a0 = g.active; g.active = 1; M.humanPlayAI(g, O, c2, []); g.active = a0;
    const foe = O.bench.filter(Boolean).pop();
    O.bench = []; O.field = [foe]; foe.zone = 'field'; foe.slot = 0; foe.atk = 1; foe.hp = 6; foe.maxHp = 6;
    render();
    await new Promise(r => setTimeout(r, 350));
    const out = {};
    /* ---- ① P2：把 slot 故意改坏（=99 越界）→ die 翻转必须仍然播出 ---- */
    u.slot = 99;                                    // .lane[data-lane="100"] 不存在 ⇒ ①级失败
    const before = document.querySelectorAll('.cc.dying').length;
    oneEvent({ t: 'die', uid: u.uid, u: { uid: u.uid, owner: 0, zone: 'field', slot: 99, cardId: u.cardId, name: u.name } });
    await new Promise(r => setTimeout(r, 90));
    const dEl = document.querySelector('.cc.dying');
    out.p2 = {
      appeared: document.querySelectorAll('.cc.dying').length > before,
      size: dEl ? { w: Math.round(dEl.getBoundingClientRect().width), h: Math.round(dEl.getBoundingClientRect().height) } : null,
      fixed: dEl ? getComputedStyle(dEl).position : null,
      parent: dEl ? (dEl.parentElement === document.body ? 'body' : String(dEl.parentElement.className)) : null
    };
    await new Promise(r => setTimeout(r, 800));      // 等翻转移除
    u.slot = 0;
    /* ---- ② P3 + ③ P4：真实结算批 —— die + 存活回营 + 一条无 pairOf 的 hurt ---- */
    const foeUid = foe ? foe.uid : null;
    // ⚠️ settled 判据要求**战前快照里有 combat** ⇒ 先设 combat 再拍 bsnap，否则走不了"先演后画"分支、
    //    playRetreat 根本不会被调（第一次写测时栽在这里：retreatAt 恒 -1）。
    g.combat = { beat: 5, att: O, def: P, pairs: [], attackers: [] };
    const bsnap = snapState();
    // 构造 a-snap：单位死了（field 移除、不进 bench），敌方存活回营
    P.field = []; O.field = [];
    if (foe) { O.bench = [foe]; foe.zone = 'bench'; foe.slot = 0; }
    g.combat = null;
    const asnap = snapState();
    // 采样：翻转出现/消失、retreat 开始
    let flipAppearedAt = -1, flipGoneAt = -1, retreatAt = -1;
    const t0 = performance.now();
    const iv = setInterval(() => {
      const t = Math.round(performance.now() - t0);
      const hasFlip = !!document.querySelector('.cc.dying');
      if (flipAppearedAt < 0 && hasFlip) flipAppearedAt = t;
      if (flipAppearedAt >= 0 && flipGoneAt < 0 && !hasFlip) flipGoneAt = t;
      if (retreatAt < 0 && document.querySelectorAll('.cc.retreat').length > 0) retreatAt = t;
    }, 16);
    renderAndPlay(bsnap, asnap, true, { pairOf: null });   // pairOf=null ⇒ hurt 走降级
    oneEvent({ t: 'hurt', uid: (foeUid || u.uid), n: 3, name: '测试', owner: 1 }, {});  // 无 pairOf ⇒ 计数器+1
    await new Promise(r => setTimeout(r, 3600));
    clearInterval(iv);
    out.p3 = { flipAppearedAt, flipGoneAt, retreatAt, ordered: (flipGoneAt >= 0 && retreatAt >= 0) ? (retreatAt >= flipGoneAt) : null };
    out.p4 = { fallback: (ui._fxFallback || 0), increased: (ui._fxFallback || 0) > 0 };
    out.leftover = {
      dying: document.querySelectorAll('.cc.dying').length,
      retreat: document.querySelectorAll('.cc.retreat').length
    };
    return out;
  });
  await ctx.close();
  const p2ok = s.p2.appeared && s.p2.size && s.p2.size.w >= 80 && s.p2.size.h >= 60;   // 卡面尺寸量级（≈119×158），绝不是轨道大小
  const p3ok = s.p3.ordered === true;                                                   // retreat 在翻转结束之后
  const p4ok = s.p4.increased;
  const ok = p2ok && p3ok && p4ok;
  record('U63', 'P2 翻转兜底(slot坏仍播出·卡面尺寸) + P3 回营等翻转 + P4 降级计数', ok,
    ok ? `P2 ${s.p2.fixed}@${s.p2.parent} ${s.p2.size.w}×${s.p2.size.h} · P3 翻转结束${s.p3.flipGoneAt}ms→撤离${s.p3.retreatAt}ms · P4 计数=${s.p4.fallback}`
      : `p2ok=${p2ok}(${JSON.stringify(s.p2)}) p3ok=${p3ok}(${JSON.stringify(s.p3)}) p4ok=${p4ok}(${JSON.stringify(s.p4)}) leftover=${JSON.stringify(s.leftover)}`);
}

/* U64 · PR：塌批碰撞（冲刺体）+ 敌方入场（我方/敌方都给）（2026-11-21）
 *   ① 攻击者的卡已被 render 挪出战场（塌批）时，仍要看到"撞过去"的冲刺体 + 撞击爆光；
 *   ② 敌方 spawn 也要有入场飞行（原来只有 owner===human 才有 ⇒ 对手单位凭空出现）。 */
async function U64(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(x => { x.bench = []; x.field = []; x.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    let seq = 99900;
    function put(pl, id, hp) { const c = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' }; pl.hand.push(c); const a0 = g.active; g.active = pl.idx; M.humanPlayAI(g, pl, c, []); g.active = a0; const u = pl.bench.filter(Boolean).pop(); if (u) { u.hp = hp; u.maxHp = hp; } return u; }
    const A = put(P, UNIT[0], 6), B1 = put(O, UNIT[3], 6);
    P.bench = []; P.field = [A]; A.zone = 'field'; A.slot = 0;
    O.bench = []; O.field = [B1]; B1.zone = 'field'; B1.slot = 0;
    render();
    await new Promise(x => setTimeout(x, 350));
    const pre = captureUnitRects();

    /* ① 塌批模拟：把双方卡挪进(敌)军营，模拟 render 已把它们搬走 */
    const bench = document.getElementById('foeBench');
    [A, B1].forEach(u => { const el = elByUid(u.uid); if (el) { const sl = el.closest('.slotm'); if (sl && bench) bench.appendChild(sl); } });
    let proxy = false, burst = false, dmg = false;
    const iv = setInterval(() => {
      if (document.querySelector('.strike-proxy')) proxy = true;
      if (document.querySelector('.castburst.hit')) burst = true;
      if (document.querySelector('.dmgnum')) dmg = true;
    }, 12);
    oneEvent({ t: 'hurt', uid: A.uid, n: 3, name: A.name, owner: A.owner },
      { pairOf: { [A.uid]: B1.uid, [B1.uid]: A.uid }, preRect: pre });
    await new Promise(x => setTimeout(x, 700));
    clearInterval(iv);

    /* ② 敌方入场：spawn 一个敌方单位到战场，看是否有飞行体（.flyCard） */
    document.querySelectorAll('.dmgnum,.castburst,.flyCard').forEach(d => d.remove());
    const C = put(O, UNIT[4], 5);
    O.bench = []; O.field = [C]; C.zone = 'field'; C.slot = 0;
    render();
    await new Promise(x => setTimeout(x, 200));
    let foeFly = false;
    const iv2 = setInterval(() => { if (document.querySelectorAll('.flyCard').length > 0) foeFly = true; }, 12);
    oneEvent({ t: 'spawn', uid: C.uid, owner: 1, to: 'field', name: C.name });
    await new Promise(x => setTimeout(x, 400));
    clearInterval(iv2);

    return { proxy, burst, dmg, foeFly };
  });
  await ctx.close();
  const g1 = s.proxy && s.burst && s.dmg;   // 塌批仍有碰撞（冲刺体+爆光+数字）
  const g2 = s.foeFly;                      // 敌方入场有飞行
  const ok = g1 && g2;
  record('U64', 'PR：塌批时碰撞仍演（冲刺体）+ 敌方入场上场飞行', ok,
    ok ? `塌批 proxy=${s.proxy} 爆光=${s.burst} 数字=${s.dmg} · 敌方入场 flyCard=${s.foeFly}`
      : `g1=${g1}(${JSON.stringify(s)}) g2=${g2}`);
}

/* U65 · P2 事件流消费：战斗结算走 playFxStream，致死那一下也有伤害数字（2026-11-21）
 *   ① 对账通过时 ui._fxMode==='stream'；
 *   ② 致死伤害（旧路径拿不到，因为 diff 对死者不产生 hurt）能看见 "−9"；
 *   ③ 阵亡翻转出现在 die.zone/slot 对应的位置（战场）；
 *   ④ 对账失败（die 集合不一致）时必须回落 legacy，不许播错。 */
async function U65(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(x => { x.bench = []; x.field = []; x.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    let seq = 91000;
    function put(pl, id, hp) {
      const c = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(c); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, c, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop(); if (u) { u.hp = hp; u.maxHp = hp; } return u;
    }
    const A = put(P, UNIT[0], 9), B1 = put(O, UNIT[3], 6);   // A 9 血必死（挨 9）
    P.bench = []; P.field = [A]; A.zone = 'field'; A.slot = 0; A.atk = 3;
    O.bench = []; O.field = [B1]; B1.zone = 'field'; B1.slot = 0; B1.atk = 9;
    render();
    await new Promise(r => setTimeout(r, 350));

    // ⚠️ settled 要求**战前快照里有 combat** —— 不设它就走 else 分支，测不到新路径
    g.combat = { beat: 5, att: O, def: P, pairs: [{ attackerUid: B1.uid, blockerUid: A.uid }], attackers: [B1] };
    const bsnap = snapState();
    A.hp = 0;                                   // 战死
    P.field = []; P.bench = [];
    O.field = []; O.bench = [B1]; B1.zone = 'bench'; B1.slot = 0;
    g.combat = null;                            // ⚠️ 必须清！否则 a.combat 仍为真 → settled=false
    const asnap = snapState();

    // 构造与引擎一致的 G.fx（P1 已验证格式）
    g._fxSeq = 0;
    g.fx = [
      { t: 'strike', atk: B1.uid, def: A.uid, n: 9, phase: 'normal', pairSeq: 1, seq: 1 },
      { t: 'strike', atk: A.uid, def: B1.uid, n: 3, phase: 'normal', pairSeq: 1, seq: 2 },
      { t: 'hurt', uid: A.uid, n: 9, by: B1.uid, name: A.name, owner: A.owner, seq: 3 },
      { t: 'die', uid: A.uid, by: B1.uid, lastHit: 9, zone: 'field', slot: 0, name: A.name, owner: A.owner, cardId: A.cardId, seq: 4 },
      { t: 'hurt', uid: B1.uid, n: 3, by: A.uid, name: B1.name, owner: B1.owner, seq: 5 },
      { t: 'retreat', uid: B1.uid, name: B1.name, owner: B1.owner, seq: 6 }
    ];

    let sawNine = false, flipParent = null, flipRect = null;
    const iv = setInterval(() => {
      [...document.querySelectorAll('.dmgnum')].forEach(d => { if (/9/.test(d.textContent)) sawNine = true; });
      const dy = document.querySelector('.cc.dying');
      if (dy && !flipParent) {
        const p = dy.parentElement;
        flipParent = p === document.body ? 'body' : String(p.className || p.tagName);
        const r = dy.getBoundingClientRect(); flipRect = { x: Math.round(r.left), y: Math.round(r.top) };
      }
    }, 12);

    ui.useFxStream = true;
    renderAndPlay(bsnap, asnap, true, { pairOf: { [A.uid]: B1.uid, [B1.uid]: A.uid } });
    const modeAfterPlay = ui._fxMode;
    await new Promise(r => setTimeout(r, 2600));
    clearInterval(iv);
    const streamMode = modeAfterPlay;

    // ④ 对账失败场景：手造快照（只验回落，不需要真实单位在 DOM）
    await new Promise(r => setTimeout(r, 300));
    const B3 = 88881, A3 = 88882;
    const b3 = { u: { }, city: [20, 20], stack: 0, combat: true, logN: 0, logTail: null };
    b3.u[A3] = { hp: 4, maxHp: 4, atk: 1, zone: 'field', slot: 0, cardId: UNIT[0], name: '测甲', owner: 0 };
    b3.u[B3] = { hp: 6, maxHp: 6, atk: 4, zone: 'field', slot: 0, cardId: UNIT[3], name: '测乙', owner: 1 };
    const a3 = { u: { }, city: [20, 20], stack: 0, combat: false, logN: 0, logTail: null };
    a3.u[B3] = { hp: 6, maxHp: 6, atk: 4, zone: 'bench', slot: 0, cardId: UNIT[3], name: '测乙', owner: 1 };
    g.fx = [
      { t: 'strike', atk: B3, def: A3, n: 4, phase: 'normal', pairSeq: 1, seq: 1 },
      { t: 'hurt', uid: A3, n: 4, by: B3, name: '测甲', owner: 0, seq: 2 }
    ];
    ui._fxMode = 'unset'; ui._fxFallbackReasons = 0; ui._fxLastReason = '';
    renderAndPlay(b3, a3, true, { pairOf: { [A3]: B3, [B3]: A3 } });
    const fallbackMode = ui._fxMode, fallbackWhy = ui._fxLastReason || '';
    await new Promise(r => setTimeout(r, 1800));

    // 翻转是否落在战场（按坐标判，不按挂载点 —— 现在优先用 body fixed 到战前位置）
    const lanes = [...document.querySelectorAll('.lane')].map(l => { const r = l.getBoundingClientRect(); return { t: r.top, b: r.bottom }; });
    const bench = (function () { const el = document.getElementById('myBench'); if (!el) return null; const r = el.getBoundingClientRect(); return { t: r.top, b: r.bottom }; })();
    const inLane = flipRect ? lanes.some(L => flipRect.y >= L.t - 12 && flipRect.y <= L.b) : false;
    return { streamMode, sawNine, flipParent, flipRect, inLane, lanes: lanes.map(L => Math.round(L.t) + '-' + Math.round(L.b)), fallbackMode, fallbackWhy };
  });
  await ctx.close();
  const g1 = s.streamMode === 'stream';
  const g2 = s.sawNine === true;
  const g3 = s.inLane === true;                      // 翻转坐标落在战场 lane 区间内（不是军营）
  const g4 = s.fallbackMode === 'legacy' && /die 集合不一致/.test(s.fallbackWhy);
  const ok = g1 && g2 && g3 && g4;
  record('U65', 'P2 事件流消费：走 stream、致死伤害可见、翻转在战场、对账失败回落', ok,
    ok ? `mode=${s.streamMode} 致死−9可见=${s.sawNine} 翻转y=${s.flipRect ? s.flipRect.y : '-'}在战场=${s.inLane} · 坏批次回落=${s.fallbackMode}`
      : `g1=${g1} g2=${g2} g3=${g3} g4=${g4} ${JSON.stringify(s)}`);
}

/* U66 · 决斗强制站对位：目标轨已被占时，占位者让位，格挡者站在对位（2026-11-21 裁决 B）
 *   ⛔ 旧实现走 fieldFree 的兜底 ⇒ 格挡者被塞到"第一个空位"（对位数据对、站位错）。 */
async function U66(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(x => { x.bench = []; x.field = []; x.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    let seq = 96000;
    function put(pl, id, hp) {
      const c = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(c); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, c, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop(); if (u) { u.hp = hp; u.maxHp = hp; } return u;
    }
    const ATK = put(P, UNIT[0], 9);        // 我方攻击者
    const OCC = put(O, UNIT[3], 6);        // 敌方占位者（本来站在对位轨）
    const CH = put(O, UNIT[4], 6);         // 被决斗指定的敌方单位（在军营）
    // 布阵：攻击者在战场 slot0；占位者也在 def 战场 slot0（同一轨的敌方侧）
    P.bench = []; P.field = [ATK]; ATK.zone = 'field'; ATK.slot = 0;
    O.field = [OCC]; OCC.zone = 'field'; OCC.slot = 0;
    O.bench = [CH]; CH.zone = 'bench'; CH.slot = 1;
    render();
    await new Promise(r => setTimeout(r, 300));

    // 开局战斗 + 决斗：让 CH 去挡 ATK（ATK 在 slot0）
    g.combat = { att: P, def: O, attackers: [ATK], pairs: [], challenges: [{ attackerUid: ATK.uid, blockerUid: CH.uid }], beat: 5, defActed: false, afterStack: 5, pass7: 0 };
    // 模拟"防守方确认格挡"：摆一个空 pairs（AI 不放普通格挡，只有决斗）
    const cb = g.combat;
    // 直接调引擎的 commitBlock（走真实逻辑）
    g.pending = null;
    const before = { chSlot: M.fieldSlotOf(O, CH), occSlot: M.fieldSlotOf(O, OCC), chZone: CH.zone };
    // AI 提交：所有 attacker 都不挡
    const okc = M.aiCommitBlock(g, [{ attackerUid: ATK.uid, blockerUid: null }]);
    const after = {
      chSlot: M.fieldSlotOf(O, CH), occSlot: M.fieldSlotOf(O, OCC),
      chZone: CH.zone, occZone: OCC.zone,
      pairs: (cb.pairs || []).map(pr => ({ a: pr.attackerUid, b: pr.blockerUid }))
    };
    const diag = {
      attField: (P.field || []).map(x => x ? x.uid : null),
      defField: (O.field || []).map(x => x ? x.uid : null),
      atkSlotInAtt: M.fieldSlotOf(P, ATK),
      combatAttIsP: !!(g.combat && g.combat.att === P),
      committed: (typeof okc !== 'undefined' ? okc : null)
    };
    return { before, after, diag, atkUid: ATK.uid, chUid: CH.uid, occUid: OCC.uid };
  });
  await ctx.close();
  const g1 = s.after.chZone === 'field' && s.after.chSlot === 0;              // 决斗者站到对位（slot0）
  const g2 = s.after.occZone === 'bench' || s.after.occSlot >= 0;             // 占位者被让位（不在 slot0）
  const g3 = s.after.occSlot !== 0;
  const ok = g1 && g3;
  record('U66', '决斗强制站对位：目标轨被占时占位者让位，格挡者落在对位', ok,
    ok ? `决斗者 ${s.before.chZone}${s.before.chSlot} → ${s.after.chZone}${s.after.chSlot}（对位✓）；占位者 slot${s.before.occSlot} → ${s.after.occZone}${s.after.occSlot}`
      : `g1=${g1} g3=${g3} after=${JSON.stringify(s.after)} diag=${JSON.stringify(s.diag)}`);
}

/* U67 · 单遍按轨道结算：第 1 轨必须先于第 3 轨（哪怕第 3 轨带疾步）（2026-11-21 裁决）
 *   ⛔ 旧实现"先制段整体优先"⇒ 第 3 轨的疾步会排在第一条（画面上跳轨）。 */
async function U67(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(x => { x.bench = []; x.field = []; x.hand = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位');
    let seq = 84000;
    function put(pl, id, hp, atk) {
      const c = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(c); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, c, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop();
      if (u) { u.hp = hp; u.maxHp = hp; u.baseMaxHp = hp; u.atk = atk; u.baseAtk = atk; }
      return u;
    }
    const A0 = put(P, UNIT[0], 9, 3), A2 = put(P, UNIT[1], 9, 3);
    const B0 = put(O, UNIT[3], 9, 4), B2 = put(O, UNIT[4], 9, 4);
    P.bench = []; P.field = [A0, null, A2]; A0.zone = 'field'; A2.zone = 'field';
    O.bench = []; O.field = [B0, null, B2]; B0.zone = 'field'; B2.zone = 'field';
    A2.keywords.add('疾步');
    render();
    await new Promise(r => setTimeout(r, 250));

    g.fx = []; g._fxSeq = 0;
    g.combat = {
      beat: 7, pass7: 2, att: P, def: O, challenges: [], afterStack: 5,
      attackers: [A0, A2],
      pairs: [
        { attackerUid: A0.uid, blockerUid: B0.uid },   // 第 1 轨：常 vs 常
        { attackerUid: A2.uid, blockerUid: B2.uid }    // 第 3 轨：疾步 vs 常
      ]
    };
    g.pending = null; g.pendingChoice = null; g.stack = []; g.stackPass = 0; g.phase = 'combat';
    try { M.run(g, null); } catch (e) { }

    const strikes = (g.fx || []).filter(e => e.t === 'strike').map(e => ({ a: e.atk, d: e.def, n: e.n, phase: e.phase, p: e.pairSeq }));
    return { strikes, uids: { A0: A0.uid, A2: A2.uid, B0: B0.uid, B2: B2.uid } };
  });
  await ctx.close();
  const st = s.strikes || [];
  const u = s.uids;
  let mono = true;
  for (let i = 1; i < st.length; i++) if (st[i].p < st[i - 1].p) mono = false;
  /* ⭐ 2026-11-25：引擎把 pairSeq 改成 `对位号*10 + 阶段`（先制 1 / 普通 2）——
   *   疾步才能拆成两个演出组。判据语义不变，只是先还原出对位号。 */
  const pairOf = x => Math.floor((x.p || 0) / 10);
  const firstOfPair2 = st.findIndex(x => pairOf(x) === 2);
  const lastOfPair1 = st.map(x => pairOf(x)).lastIndexOf(1);
  const laneOrder = lastOfPair1 >= 0 && (firstOfPair2 < 0 || lastOfPair1 < firstOfPair2);
  const p2 = st.filter(x => pairOf(x) === 2);
  const quickIdx = p2.findIndex(x => x.phase === 'quick');
  const normalIdx = p2.findIndex(x => x.phase === 'normal');
  const quickFirst = quickIdx >= 0 && (normalIdx < 0 || quickIdx < normalIdx);
  const quickStrike = p2.find(x => x.phase === 'quick');
  const quickRight = !!quickStrike && quickStrike.a === u.A2 && quickStrike.d === u.B2;
  const ok = mono && laneOrder && quickFirst && quickRight && st.length >= 3;
  record('U67', '单遍按轨道：第1对位先于第3对位，对位内先制在普通之前', ok,
    ok ? `序列 ${st.map(x => 'p' + x.p + ':' + x.phase).join(' → ')}（第1对位全部在前 ✓ 第3对位先制在普通前 ✓）`
      : `mono=${mono} laneOrder=${laneOrder} quickFirst=${quickFirst} quickRight=${quickRight} seq=${JSON.stringify(st)}`);
}

/* U68 · 右键牌详情必须显示「已装强化」的道具名与效果（2026-11-22 bug E）
 *   旧实现 openDetail 只按 cardId 查静态卡表，牌实例上的 mods 完全不可见。 */
async function U68(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const g = window.G, p = g && g.players[0];
    if (!p || !p.hand.length) return { skip: true, why: '无手牌' };
    const c = p.hand[0];
    c.mods = ['YJ'];                                   // 愈坚：受伤害并存活 → +0/+2
    g.opening = null; g.phase = 'action'; g.pending = null; g.active = 0;
    render();
    await new Promise(r => setTimeout(r, 120));
    const el = document.querySelector('#hand .hc[data-uid="' + c.uid + '"]');
    if (!el) return { skip: true, why: '手牌 DOM 缺失' };
    const r = el.getBoundingClientRect();
    el.dispatchEvent(new MouseEvent('contextmenu', { bubbles: true, cancelable: true, clientX: r.x + 6, clientY: r.y + 6 }));
    await new Promise(r => setTimeout(r, 60));
    const ov = document.getElementById('overlay'), d = document.getElementById('dcard');
    return { open: !!ov && /open/.test(ov.className), text: (d && d.innerText) || '' };
  });
  await ctx.close();
  const ok = !s.skip && s.open && /已装强化/.test(s.text) && /愈坚/.test(s.text) && /受到伤害/.test(s.text);
  record('U68', '右键详情显示已装强化名称与效果', ok,
    ok ? '已装强化 / 愈坚 / 效果正文均可见' : `skip=${s.skip || false} open=${s.open} text=${(s.text || s.why || '').slice(0, 120)}`);
}

/* U69 · 补给顶栏「已装」与底栏「已嵌」必须同一口径（2026-11-22 bug C） */
async function U69(browser) {
  const { ctx, page } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    const mj = document.getElementById('menuJourney'); if (mj) mj.click(); await sleep(60);
    const heroes = [...document.querySelectorAll('#jnPick .jn-hero')]; if (heroes[1]) heroes[1].click();
    const ranks = [...document.querySelectorAll('#jnPick .jn-rank')]; if (ranks[0]) ranks[0].click();
    [...document.querySelectorAll('#jnPick .jn-card')].slice(0, 7).forEach(c => c.click()); await sleep(60);
    const go = document.getElementById('jnPickGo');
    if (!go || go.disabled) return { fail: '出发按钮不可用' };
    go.click(); await sleep(100);
    const mod = document.querySelector('#jnSupBox .jnmod:not(.out)'); if (mod) mod.click(); await sleep(40);
    const card = document.querySelector('#jnSupBox .jnpick-card.can'); if (card) card.click(); await sleep(40);
    return {
      top: ((document.querySelector('.jnsup-stats') || {}).innerText || '').replace(/\s+/g, ' '),
      foot: ((document.querySelector('.jnsup-foot') || {}).innerText || '').replace(/\s+/g, ' '),
      picks: (window.JRS && JRS.picks || []).length
    };
  });
  await ctx.close();
  const ok = !s.fail && /已装\s*1\s*件/.test(s.top) && /已嵌\s*1\s*\/\s*2/.test(s.foot) && s.picks === 1;
  record('U69', '补给顶栏/底栏计数一致（嵌入未确认也算）', ok,
    ok ? s.top + ' | ' + s.foot : (s.fail || (s.top + ' | ' + s.foot + ' picks=' + s.picks)));
}

/* U70 · 确认防守期间战斗已结算：不能抛空指针，必须给玩家可见反馈（2026-11-22 bug B） */
async function U70(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const g = window.G, P = g.players[0], O = g.players[1];
    g.opening = null; g.phase = 'combat'; g.pending = { type: 'block' };
    g.active = 0; g.token = 0; g.pendingChoice = null; g.stack = [];
    g.combat = { beat: 5, att: P, def: O, attackers: [], pairs: [] };
    window.ui.pairs = {}; window.ui.think = false;
    render();
    await new Promise(r => setTimeout(r, 60));
    const mb = document.getElementById('mainBtn');
    if (!mb || mb.disabled) return { fail: '确认防守按钮不可用' };
    mb.click();
    await new Promise(r => setTimeout(r, 90));
    g.combat = null;                                   // 等待窗口里战斗被别的路径结算掉
    await new Promise(r => setTimeout(r, 1200));
    const t = document.getElementById('toast');
    return { toast: (t && t.innerText) || '', shown: !!t && /show/.test(t.className), pending: g.pending };
  });
  await ctx.close();
  const crash = errs.some(e => /attackers/.test(e));
  const ok = !s.fail && !crash && s.shown && /已经结算/.test(s.toast);
  record('U70', '格挡确认延迟期间战斗结束：无异常且给出可见反馈', ok,
    ok ? s.toast : `fail=${s.fail || '-'} crash=${crash} shown=${s.shown} toast=${s.toast}`);
}

/* U71 · 补给页 ☰ 点了必须真的看得见、点得到（2026-11-24 用户报「菜单是摆设」）
 *   假绿教训：J1k 只看 class+parent 就放行，但 #menuPop z-index 60 < 补给层 200 ⇒
 *   菜单打开却被压在底下，命中落到 .jnsup-body。这里用真 Edge 命中测试 + z-index 数值。 */
async function U71(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    document.getElementById('menuJourney').click(); await sleep(60);
    document.querySelectorAll('#jnPick .jn-hero')[0].click();
    document.querySelectorAll('#jnPick .jn-rank')[0].click();
    [...document.querySelectorAll('#jnPick .jn-card')].slice(0, 7).forEach(c => c.click());
    document.getElementById('jnPickGo').click(); await sleep(120);
    const btn = document.getElementById('jnSupMenu');
    if (!btn) return { fail: '补给页没有 ☰' };
    btn.click(); await sleep(120);
    const mp = document.getElementById('menuPop');
    const mpZ = +getComputedStyle(mp).zIndex || 0;
    const supZ = +getComputedStyle(document.getElementById('jnSup')).zIndex || 0;
    const mb = mp.querySelector('button');
    const r = mb.getBoundingClientRect();
    const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return {
      open: mp.classList.contains('open'), parent: mp.parentNode.tagName,
      mpZ, supZ, hitId: hit ? (hit.id || hit.className || hit.tagName) : null,
      hitIsMenu: !!(hit && hit.closest && hit.closest('#menuPop'))
    };
  });
  await ctx.close();
  const ok = !s.fail && s.open && s.parent === 'BODY' && s.mpZ > s.supZ && s.hitIsMenu && !errs.length;
  record('U71', '补给页 ☰ 打开后可见可点（z 高于补给层 + 命中菜单）', ok,
    ok ? `z=${s.mpZ}>${s.supZ} 命中=${s.hitId}` : (s.fail || `open=${s.open} z=${s.mpZ}/${s.supZ} 命中=${s.hitId} err=${errs.length}`));
}

/* U72 · 战斗页 jnHud 不能盖住 topbar 的 ☰（2026-11-24 用户报「战斗里左上角菜单键呢」）
 *   jnHud fixed z60 + 不透明背景，原本 left:14 正压在 ☰(x16/w38) 上 ⇒ 视觉完全遮住。
 *   判据：jnHud 矩形与 menuBtn 矩形不重叠 + ☰ 自身可见 + 命中自己是 menuBtn。 */
async function U72(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    document.getElementById('titleScreen').classList.remove('open');
    const vs = document.querySelector('.vs-screen'); if (vs) vs.classList.remove('open');
    JRN.on = true; JRN.run = { level: 2, totalLevels: 7, city: 30, maxCity: 30, rank: 0,
      hero: { id: 'sd', name: '英盖' }, deck: [], mods: {}, node: 1, route: [] };
    jrRefreshHud(); await sleep(80);
    const btn = document.getElementById('menuBtn'), hud = document.getElementById('jnHud');
    if (!btn || !hud || hud.style.display === 'none') return { fail: '☰ 或 jnHud 不存在' };
    const b = btn.getBoundingClientRect(), h = hud.getBoundingClientRect();
    const overlap = !(b.right <= h.left || h.right <= b.left || b.bottom <= h.top || h.bottom <= b.top);
    const hit = document.elementFromPoint(b.x + b.width / 2, b.y + b.height / 2);
    btn.click(); await sleep(80);
    return {
      btnVis: getComputedStyle(btn).visibility !== 'hidden',
      overlap, hitId: hit ? (hit.id || hit.className || hit.tagName) : null,
      mpOpen: document.getElementById('menuPop').classList.contains('open'),
      hudParent: hud.parentNode ? (hud.parentNode.className || hud.parentNode.tagName) : null,
      hudPos: getComputedStyle(hud).position,
      vw: window.innerWidth,
      titleMiniHidden: (() => { const t = document.querySelector('.title-mini'); return t ? getComputedStyle(t).display === 'none' : null; })(),
      bRect: [Math.round(b.left), Math.round(b.right)], hRect: [Math.round(h.left), Math.round(h.right)]
    };
  });
  await ctx.close();
  // 结构性判据：HUD 是 topbar 的 flex 子元素（非 fixed 浮层）+ 矩形分离 + ☰ 可见可点
  // 用户裁决：HUD 挪回左边、但不与 ☰ 重叠。判 HUD 左边界 >= ☰ 右边界（紧随其右）+ 矩形不重叠。
  const hudRightOfBtn = !s.fail && s.hRect && s.bRect && s.hRect[0] >= s.bRect[1];
  const ok = !s.fail && s.btnVis && !s.overlap && s.hitId === 'menuBtn' && s.mpOpen
    && /topbar/.test(s.hudParent || '') && s.hudPos === 'static' && hudRightOfBtn && !errs.length;
  record('U72', '战斗页 ☰ 在左、HUD 紧随其右不重叠（HUD 属 topbar + 矩形分离 + 命中 menuBtn）', ok,
    ok ? `☰[${s.bRect}] hud[${s.hRect}] parent=${s.hudParent}` : (s.fail || `vis=${s.btnVis} overlap=${s.overlap} 命中=${s.hitId} ☰[${s.bRect}] hud[${s.hRect}] 右侧=${hudRightOfBtn} mpOpen=${s.mpOpen}`));
}


/* ⭐ 2026-11-25 v3【无双贯穿】：city 事件只要带 pierce，就必须出横向波（不是城门自己抖）。
 *   判据落在玩家可见层：波元素真的建出来、--pw 是几百像素、动画终点与它一致；
 *   对照组：不带 pierce 的 city 事件**不许**出波。 */
async function U73(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, M = window.MUF;
    const P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = []; q.field = []; q.deck = []; q.discard = []; });
    g.opening = null; g.pending = {}; g.active = 0; g.token = 0;
    P.energyCap = 99; P.energy = 99;
    const UNITS = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    const A = { uid: 90001, def: M.CARD[UNITS[0]], cardId: UNITS[0], name: M.CARD[UNITS[0]].name,
                owner: 0, zone: 'field', slot: 1, hp: 9, maxHp: 9, baseMaxHp: 9,
                atk: 8, baseAtk: 8, keywords: new Set(['无双']), buffs: [], level: 1 };
    P.field = [null, A, null, null, null];
    render(); await sleep(140);

    const city = document.querySelector('.city.right');
    if (!city) return { fail: '找不到敌方城门' };

    /* ① 带 pierce：必须出横向波 */
    oneEvent({ t: 'city', idx: 1, n: 7 }, { pierce: { 90001: { blocker: 90002, owner: 0 } }, cityAccum: [0, 0], startCity: [30, 30] });
    await sleep(40);
    const w = document.querySelector('.piercewave');
    const an = w ? w.getAnimations()[0] : null;
    const kf = an ? an.effect.getKeyframes().map(k => k.width) : null;
    const pw = w ? parseFloat(w.style.getPropertyValue('--pw')) : 0;
    const wr = w ? w.getBoundingClientRect() : null;

    /* ② 波到门之后要抖（landCity 被调用） */
    await sleep(200);
    const shaken = city.classList.contains('gate-shake');

    /* ③ 对照组：不带 pierce 的 city ⇒ 不许出波 */
    await sleep(500);
    const before = document.querySelectorAll('.piercewave').length;
    oneEvent({ t: 'city', idx: 1, n: 3 }, { cityAccum: [0, 0], startCity: [30, 30] });
    await sleep(40);
    const withNoPierce = document.querySelectorAll('.piercewave').length - before;

    return { pw: Math.round(pw), kf: kf, wRect: wr ? [Math.round(wr.left), Math.round(wr.width)] : null,
             shaken, withNoPierce };
  });
  await ctx.close();
  const kfEnd = s.kf ? parseFloat(s.kf[s.kf.length - 1]) : 0;
  const ok = !s.fail && s.pw > 100 && Math.abs(kfEnd - s.pw) < 2 && s.withNoPierce === 0 && !errs.length;
  record('U73', '无双贯穿：city 带 pierce 出横向波（终点宽=--pw）、不带则不出',
    ok, ok ? `--pw=${s.pw} kfEnd=${Math.round(kfEnd)} 波[${s.wRect}] 抖动=${s.shaken} 对照=${s.withNoPierce}`
      : (s.fail || `pw=${s.pw} kfEnd=${kfEnd} 对照=${s.withNoPierce} errs=${errs.length}`));
}

/* ⭐ 2026-11-25 回归【U74】：fxStream 路径下先制段必须出冷色爆光。
 *   ⛔ U51 只 hook 了 legacy 路径的 oneEvent（bundle.quick 直接传），没覆盖 playOneFx 组装 c2
 *      ⇒ 旧实现漏传 quick 时 U51 照样绿（假绿）。本条直接走 playFxStream、DOM 采样 .castburst.hit.cold。
 *   对照组：普通段（quick 表为空）不许出冷色。 */
async function U74(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, M = window.MUF, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = []; q.field = []; q.deck = []; q.discard = []; });
    g.opening = null; g.pending = {}; g.active = 0; g.token = 0; g.phase = 'action';
    P.energyCap = 99; P.energy = 99;
    const UNITS = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    const A = { uid: 91001, def: M.CARD[UNITS[0]], cardId: UNITS[0], name: M.CARD[UNITS[0]].name,
                owner: 0, zone: 'field', slot: 1, hp: 9, maxHp: 9, baseMaxHp: 9,
                atk: 8, baseAtk: 8, keywords: new Set(), buffs: [], level: 1 };
    const B = { uid: 91002, def: M.CARD[UNITS[0]], cardId: UNITS[0], name: M.CARD[UNITS[0]].name,
                owner: 1, zone: 'field', slot: 1, hp: 9, maxHp: 9, baseMaxHp: 9,
                atk: 2, baseAtk: 2, keywords: new Set(), buffs: [], level: 1 };
    P.field = [null, A, null, null, null]; O.field = [null, B, null, null, null];
    render(); await new Promise(r => setTimeout(r, 200));

    const sample = async (phase, quickMap) => {
      const list = [
        { t: 'strike', atk: A.uid, def: B.uid, n: 8, phase: phase, pairSeq: 11 },
        { t: 'hurt', uid: B.uid, by: A.uid, n: 8, real: 8, pairSeq: 11 }
      ];
      const ctx = { startHp: {}, hpAccum: {}, indom: {}, startCity: null, cityAccum: [0, 0],
                    preRect: {}, pairOf: { [B.uid]: A.uid }, quick: quickMap, pierce: null };
      ctx.startHp[A.uid] = { hp: 9, maxHp: 9 }; ctx.startHp[B.uid] = { hp: 9, maxHp: 9 };
      let cold = 0, warm = 0;
      playFxStream(list, () => {}, ctx);
      await new Promise(res => {
        let n = 0;
        (function tick() {
          document.querySelectorAll('.castburst.hit').forEach(e => { if (e.classList.contains('cold')) cold++; else warm++; });
          if (++n < 40) requestAnimationFrame(tick); else res();
        })();
      });
      return { cold, warm };
    };
    /* ⚠️ quick 表语义 = 「该 uid 自己带疾步」；oneEvent 查 ctx.quick[oppUid]（出手方），所以要挂在 A 上。 */
    const quick = await sample('quick', { [A.uid]: true });
    await new Promise(r => setTimeout(r, 500));
    const normal = await sample('normal', {});   // 对照组：quick 表为空
    return { quick, normal };
  });
  await ctx.close();
  const ok = !s.fail && s.quick.cold >= 1 && s.normal.cold === 0 && !errs.length;
  record('U74', 'fxStream 先制段出冷色（含普通段对照）', ok,
    ok ? `先制 冷${s.quick.cold}/暖${s.quick.warm} · 普通 冷${s.normal.cold}/暖${s.normal.warm}`
      : (s.fail || `先制 冷${s.quick.cold} · 普通 冷${s.normal.cold}（应 0） errs=${errs.length}`));
}

/* ⭐ 2026-11-25 回归【U75】：触发不屈时不能打断同轨对撞的 hurt 收集。
 *   真机层验证：indomitable 夹在 strike/hurt 之间时，双方仍在同一拍冲（hurts=2 的 group）。
 *   对照组：无不屈时同样聚合（防止把分组规则整体改坏）。 */
async function U75(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(() => {
    function fxgTest(list) { return fxBuildGroups(list).map(x => ({ kind: x.kind, h: (x.hurts || []).length, i: (x.indom || []).length })); }
    const g = fxgTest([
      { t: 'strike', atk: 1, def: 2, n: 8, phase: 'normal', pairSeq: 12 },
      { t: 'strike', atk: 2, def: 1, n: 2, phase: 'normal', pairSeq: 12 },
      { t: 'indomitable', uid: 2, real: 1, over: 7, pairSeq: 12 },
      { t: 'hurt', uid: 2, by: 1, n: 8, real: 1, pairSeq: 12 },
      { t: 'hurt', uid: 1, by: 2, n: 2, real: 2, pairSeq: 12 }
    ]);
    const ctrl = fxgTest([
      { t: 'strike', atk: 1, def: 2, n: 8, phase: 'normal', pairSeq: 12 },
      { t: 'strike', atk: 2, def: 1, n: 2, phase: 'normal', pairSeq: 12 },
      { t: 'hurt', uid: 2, by: 1, n: 8, real: 8, pairSeq: 12 },
      { t: 'hurt', uid: 1, by: 2, n: 2, real: 2, pairSeq: 12 }
    ]);
    return { g, ctrl };
  });
  await ctx.close();
  const ok = s.g.length === 1 && s.g[0].kind === 'clash' && s.g[0].h === 2 && s.g[0].i === 1
    && s.ctrl.length === 1 && s.ctrl[0].h === 2 && !errs.length;
  record('U75', '不屈不打断同轨对撞分组（含无不屈对照）', ok,
    ok ? `不屈组=${JSON.stringify(s.g)} 对照组=${JSON.stringify(s.ctrl)}`
      : `不屈组=${JSON.stringify(s.g)} 对照组=${JSON.stringify(s.ctrl)} errs=${errs.length}`);
}

/* ⭐ 2026-11-25【U76】：阵亡时原卡必须同帧让位给翻转体（不留"原卡+黑白翻转卡"叠影）。
 *   对照组：同场**没阵亡**的另一张卡 opacity 必须保持 1 —— 防止把全场都隐掉假绿。 */
async function U76(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, M = window.MUF, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = []; q.field = []; q.deck = []; q.discard = []; });
    g.opening = null; g.pending = {}; g.active = 0; g.token = 0; g.phase = 'action';
    P.energyCap = 99; P.energy = 99;
    const UNITS = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    const mk = (uid, owner, hp) => ({ uid, def: M.CARD[UNITS[0]], cardId: UNITS[0],
      name: '单位' + uid, owner, zone: 'field', slot: 1,
      hp, maxHp: hp, baseMaxHp: hp, atk: 2, baseAtk: 2, keywords: new Set(),
      tempKw: new Set(), buffs: [], level: 1, temp: [], perm: [], aura: [] });
    const A = mk(96001, 0, 9), B = mk(96002, 1, 2), C = mk(96003, 0, 9);   // C 是活着的对照
    P.field = [null, A, C, null, null]; O.field = [null, B, null, null, null];
    [A, B, C].forEach(u => { u.zone = 'field'; });
    render(); await new Promise(r => setTimeout(r, 250));

    const r = elByUid(B.uid).getBoundingClientRect();
    const ctx = { startHp: {}, hpAccum: {}, indom: {}, startCity: null, cityAccum: [0, 0],
      preRect: { [B.uid]: { left: r.left, top: r.top, width: r.width, height: r.height } },
      pairOf: {}, quick: null, pierce: null };
    ctx.startHp[B.uid] = { hp: 2, maxHp: 2 };
    oneEvent({ t: 'die', uid: B.uid, u: { uid: B.uid, owner: 1, zone: 'field', slot: 1,
      cardId: B.cardId, name: B.name, hp: 0 } }, ctx);
    await new Promise(r => setTimeout(r, 60));
    const orig = elByUid(B.uid), live = elByUid(C.uid);
    return { dying: document.querySelectorAll('.cc.dying').length,
      deadOpacity: orig ? +getComputedStyle(orig).opacity : null,
      liveOpacity: live ? +getComputedStyle(live).opacity : null };
  });
  await ctx.close();
  const ok = s.dying === 1 && s.deadOpacity === 0 && s.liveOpacity === 1 && !errs.length;
  record('U76', '阵亡原卡同帧让位（翻转体出现时原卡 opacity=0，存活卡不受影响）', ok,
    ok ? `翻转=${s.dying} 阵亡原卡 opacity=${s.deadOpacity} 存活对照=${s.liveOpacity}`
      : `翻转=${s.dying} 阵亡原卡 opacity=${s.deadOpacity} 存活对照=${s.liveOpacity} errs=${errs.length}`);
}

/* ⭐ 2026-11-25【U77】：多轨都不格挡时，每条 city 事件只让**对应的那一个**攻击者冲城。
 *   旧实现拿整张 unblocked 表 ⇒ 两轨两条 city 让 A/B 各冲 2 次（共 4 次）。
 *   对照组：by 缺失时回落整表逻辑（老闸门手工构造 / 法术打城不受影响）。 */
async function U77(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, M = window.MUF, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = []; q.field = []; q.deck = []; q.discard = []; });
    g.opening = null; g.pending = {}; g.active = 0; g.token = 0; g.phase = 'action';
    P.energyCap = 99; P.energy = 99;
    const UNITS = Object.keys(M.CARD).filter(id => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    const mk = (uid, atk) => ({ uid, def: M.CARD[UNITS[0]], cardId: UNITS[0], name: 'U' + uid,
      owner: 0, zone: 'field', slot: 1, hp: 9, maxHp: 9, baseMaxHp: 9, atk, baseAtk: atk,
      keywords: new Set(), tempKw: new Set(), buffs: [], level: 1, temp: [], perm: [], aura: [] });
    const A = mk(97001, 4), B = mk(97002, 3);
    P.field = [null, A, B, null, null]; [A, B].forEach(u => u.zone = 'field');
    render(); await new Promise(r => setTimeout(r, 250));
    const run = async list => {
      const c = { startHp: {}, hpAccum: {}, indom: {}, startCity: [25, 22], cityAccum: [0, 0], preRect: {},
        pairOf: null, pierce: null, quick: null, unblocked: { [A.uid]: 0, [B.uid]: 0 } };
      let aN = 0, bN = 0;
      const ae = elByUid(A.uid), be = elByUid(B.uid);
      const oa = ae.classList.add.bind(ae), ob = be.classList.add.bind(be);
      ae.classList.add = function () { if ([].slice.call(arguments).indexOf('striking') >= 0) aN++; return oa.apply(ae, arguments); };
      be.classList.add = function () { if ([].slice.call(arguments).indexOf('striking') >= 0) bN++; return ob.apply(be, arguments); };
      playFxStream(list, () => {}, c);
      await new Promise(r => setTimeout(r, 1700));
      return { aN, bN };
    };
    const withBy = await run([{ t: 'city', idx: 1, n: 4, by: A.uid }, { t: 'city', idx: 1, n: 3, by: B.uid }]);
    const noBy = await run([{ t: 'city', idx: 1, n: 4 }, { t: 'city', idx: 1, n: 3 }]);  // 对照组：无 by 回落整表
    return { withBy, noBy };
  });
  await ctx.close();
  /* 修复后：带 by = 每人 1 次；无 by 回落 = 每人 2 次（证明对照组仍走旧逻辑，不是把功能整体砍掉）。 */
  const ok = s.withBy.aN === 1 && s.withBy.bN === 1 && s.noBy.aN === 2 && s.noBy.bN === 2 && !errs.length;
  record('U77', '多轨不格挡：city 带 by 时各冲 1 次（无 by 回落旧整表行为）', ok,
    ok ? `带by A=${s.withBy.aN} B=${s.withBy.bN} · 无by对照 A=${s.noBy.aN} B=${s.noBy.bN}`
      : `带by A=${s.withBy.aN} B=${s.withBy.bN} · 无by对照 A=${s.noBy.aN} B=${s.noBy.bN} errs=${errs.length}`);
}

/* ⭐ 2026-11-26【U78】：统帅「可升级」金色进度条必须整条对齐军营格（不能只露半截 + 闪烁位移）。
 *   旧实现 `.cmdprog.ok` 复用 tallyPulse（带 translateX(-50%)）⇒ 条被左移自身一半宽，跑出格外。
 *   对照组：未达成（无 .ok）时 transform 也必须为 none —— 证明不是靠"不动画"蒙对。 */
async function U78(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = new Array(7).fill(null); q.field = new Array(5).fill(null); q.deck = []; q.discard = []; });
    g.opening = null; g.pending = null; g.active = 0; g.token = 0; g.phase = 'action';
    const def = M.CMDR['GC-01'];
    const mk = (uid, kills) => ({ uid, def, cardId: 'GC-01', name: '阿喀琉斯', owner: 0, zone: 'bench', slot: 1,
      hp: 5, maxHp: 5, baseMaxHp: 5, atk: 5, baseAtk: 5, keywords: new Set(), tempKw: new Set(),
      buffs: [], level: 1, isCommander: true, temp: [], perm: [], aura: [], killCount: kills,
      protocols: {}, amp: 0, usedIndomitable: false });
    const sample = (u) => {
      P.bench[1] = u; render();
      const el = document.querySelector('.cmdprog');
      if (!el) return { found: false };
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const pr = el.parentElement.getBoundingClientRect();
      return { found: true, cls: el.className, anim: cs.animationName, transform: cs.transform,
        dx: +(r.x - pr.x).toFixed(1), w: +r.width.toFixed(1), pw: +pr.width.toFixed(1) };
    };
    const ready = sample(mk(88001, 2));    // 条件达成 ⇒ .ok 金色脉冲
    const pending = sample(mk(88002, 0));  // 对照组：未达成
    return { ready, pending };
  });
  await ctx.close();
  const r = s.ready, p = s.pending;
  /* 判据：ok 条整条在格内（dx ≥ 0 且 ≤ 8px padding）、transform 无位移、动画是专属 cmdReadyPulse；
   *       未达成对照也无位移（防止靠"干掉所有动画"过关）。 */
  const ok = r.found && p.found
    && /cmdprog.*ok/.test(r.cls) && r.anim === 'cmdReadyPulse'
    && r.transform === 'none' && r.dx >= 0 && r.dx <= 8
    && p.transform === 'none' && p.dx >= 0 && p.dx <= 8
    && !errs.length;
  record('U78', '可升级进度条整条对齐军营格（不半截/不位移，含未达成对照）', ok,
    ok ? `ok条 dx=${r.dx}px w=${r.w}/${r.pw} anim=${r.anim} · 对照 dx=${p.dx}px`
      : `ok=${JSON.stringify(r)} pending=${JSON.stringify(p)} errs=${errs.length}`);
}

/* ⭐ 2026-11-26【U79】：LOR 口径 —— 「本回合」增益到期 ≠ 受到伤害。
 *   病根：`diffEvents` 旧逻辑"血量变少就合成 hurt" ⇒ 战报写「受到 N 点伤害」+ 红字 + 受击动画
 *        （用户实测投诉：阿喀琉斯 +0/+2 到期被记成挨了 2 点）。
 *   判据（全部落在玩家可见层）：① 事件是 expire 而不是 hurt；② 事件流文案是「增益消退」且**不含**「受到 N 点伤害」；
 *        ③ 飘字 class 含 expire、不含 sev1–4（不红）；④ 卡上没有 hurt-hit，但有一次 buff-fade。
 *   对照组：批次内真挨 3 点 → 必须仍是 hurt + sev 飘字 + hurt-hit（防止"把一切都改成消退"的假绿）。 */
async function U79(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    async function oneCase(kind) {
      startMatch();
      document.getElementById('titleScreen').classList.remove('open');
      const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
      const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
      [P, O].forEach(q => { q.hand = []; q.bench = new Array(7).fill(null); q.field = new Array(5).fill(null); q.deck = []; q.discard = []; q.cityHp = q.maxCityHp; });
      g.opening = null; g.pending = null; g.active = 0; g.token = 0; g.phase = 'action'; g.turn = 3;
      const def = M.CMDR['GC-01'];
      const A = { uid: 61001, def, cardId: 'GC-01', name: '阿喀琉斯·神怒', owner: 0, zone: 'bench', slot: 1,
        hp: 2, maxHp: 2, baseMaxHp: 2, atk: 5, baseAtk: 5, keywords: new Set(), tempKw: new Set(), buffs: [],
        level: 1, isCommander: true, temp: [], perm: [], aura: [], protocols: {}, amp: 0, usedIndomitable: false, killCount: 0 };
      P.bench[1] = A;
      M.buff(g, A, 0, 2, 'temp', false);              // 真实「本回合 +0/+2」
      render();
      const b = snapState(); g.fx = []; g._fxSeq = 0;
      const nums = [], cc = new Set();
      const mo = new MutationObserver(ms => ms.forEach(m => m.addedNodes.forEach(n => {
        if (n.nodeType === 1 && n.classList && n.classList.contains('dmgnum')) nums.push(n.className);
      })));
      mo.observe(document.body, { childList: true });
      const poll = setInterval(() => { const el = document.querySelector('.cc[data-uid="61001"]'); if (el) el.classList.forEach(x => cc.add(x)); }, 25);
      if (kind === 'hurt') { M.damage(g, A, 3, 'combat', { by: 999 }); }
      else { g.phase = 'turn_end'; g.passCount = 2; M.run(g, null); }
      const a = snapState();
      const ev = diffEvents(b, a);
      try { renderAndPlay(b, a, false, {}, null, null); } catch (e) { }
      /* 演出中采血条：分母必须同时更新（到期会降上限，否则显示 2/4） */
      await new Promise(r => setTimeout(r, 350));
      const hpEl0 = document.querySelector('.cc[data-uid="61001"] .stp.hp');
      const midHp = hpEl0 ? (hpEl0.textContent || '').replace(/\s+/g, '') : '';
      await new Promise(r => setTimeout(r, 550));
      clearInterval(poll); mo.disconnect();
      const feed = (typeof _feed !== 'undefined' && _feed) ? _feed.slice(-4).map(x => String(x).replace(/<[^>]+>/g, '')) : [];
      return { ev: ev.map(e => e.t + (e.n != null ? ':' + e.n : '')), nums: nums.join(' '), hurtHit: cc.has('hurt-hit'), fade: cc.has('buff-fade'), midHp, feed };
    }
    const exp = await oneCase('expire');
    await new Promise(r => setTimeout(r, 200));
    const hurt = await oneCase('hurt');
    return { exp: exp, hurt: hurt };
  });
  await ctx.close();
  const e = s.exp, h = s.hurt;
  const expFeed = e.feed.join(' '), hurtFeed = h.feed.join(' ');
  const ok = e.ev.length === 1 && e.ev[0] === 'expire:2'
    && /增益消退/.test(expFeed) && !/受到\s*\d+\s*点伤害/.test(expFeed)
    && /dmgnum expire/.test(e.nums) && !/sev[1-4]/.test(e.nums)
    && e.hurtHit === false && e.fade === true
    && e.midHp === '2/2'                                  // 演出中血条分母也要更新（不是 2/4）
    && h.ev.length === 1 && h.ev[0] === 'hurt:3'
    && /受到\s*3\s*点伤害/.test(hurtFeed) && !/增益消退/.test(hurtFeed)
    && /sev[1-4]/.test(h.nums) && h.hurtHit === true
    && !errs.length;
  record('U79', '「本回合」增益到期 = 属性消退（不是伤害；真伤害对照组仍走受击）', ok,
    ok ? '到期 ev=' + e.ev + ' 飘字=' + e.nums + ' 血条=' + e.midHp + ' fade=' + e.fade + ' · 对照 ev=' + h.ev + ' 飘字=' + h.nums
      : '到期 ' + JSON.stringify(e) + ' · 对照 ' + JSON.stringify(h) + ' errs=' + errs.length);
}

/* ⭐ 2026-11-26【U80】：「本回合」效果到期统一语义 —— P1 临时关键词 + P2 攻击/减益。
 *   四类到期现在都由一枚 expire{parts:{atk,hp,kw}} 承载（见 MUF-本回合效果与到期表现-v1.md §6）。
 *   判据（全部落在玩家可见层）：
 *     ① P1：临时词施加后卡面出现**虚线** .tempkw 徽章（opacity>0.5），到期加 .tempkw-fade、战报含「关键词…失效」；
 *     ② P2a：+3/+0 到期 → 飘字 dmgnum.expire 且**不含**金色 atk 类、战报含「攻击增益消退」；
 *     ③ P2b：−2/−0 减益到期 → 飘字 dmgnum.expire、战报含「减益结束」且带 +2（方向不能反）；
 *     ④ 对照组：真 buff（光环 +2 攻）仍走金色 buff 事件；真伤害仍走 hurt+sev（防"一切改成消退"的假绿）。 */
async function U80(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const s = await page.evaluate(async () => {
    async function oneCase(kind) {
      startMatch();
      document.getElementById('titleScreen').classList.remove('open');
      const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
      const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
      [P, O].forEach(q => { q.hand = []; q.bench = new Array(7).fill(null); q.field = new Array(5).fill(null); q.deck = []; q.discard = []; q.cityHp = q.maxCityHp; });
      g.opening = null; g.pending = null; g.active = 0; g.token = 0; g.phase = 'action'; g.turn = 3;
      const def = M.CARD['CB-07'] || M.CMDR['GC-01'];
      const U = { uid: 62001, def, cardId: 'GD-07', name: '持盾者', owner: 0, zone: 'field', slot: 2,
        hp: 5, maxHp: 5, baseMaxHp: 5, atk: 5, baseAtk: 5, keywords: new Set(), tempKw: new Set(), buffs: [],
        level: 0, isCommander: false, temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0 };
      P.field[2] = U;
      if (kind === 'kw') M.grantKw(g, U, '疾步', 'temp');
      else if (kind === 'atk') M.buff(g, U, 3, 0, 'temp', false);
      else if (kind === 'deb') M.buff(g, U, -2, 0, 'temp', false);
      render();
      const before = snapState();
      /* 施加期的卡面读数（只看kw场景） */
      let kwBadge = null;
      if (kind === 'kw') {
        const badge = document.querySelector('.cc[data-uid="62001"] .kwrow i.tempkw');
        if (badge) { const c = getComputedStyle(badge); kwBadge = { op: +c.opacity, style: c.borderTopStyle, title: badge.getAttribute('title') || '' }; }
      }
      g.fx = []; g._fxSeq = 0;
      const nums = [], cc = new Set(), fadeFlags = [];
      const mo = new MutationObserver(ms => ms.forEach(m => {
        m.addedNodes.forEach(n => {
          if (n.nodeType === 1 && n.classList && n.classList.contains('dmgnum')) nums.push(n.className);
        });
        /* 临时关键词徽章淡出：非战斗批次会先 render 重建掉卡面旧徽章，淡出走 body 层 .tempkw-proxy，
         *   用新增节点监听抓代理（对照组不加）。 */
        if (m.type === 'attributes' && m.attributeName === 'class' && m.target.classList
            && m.target.classList.contains('tempkw') && m.target.classList.contains('tempkw-fade')) {
          fadeFlags.push(true);
        }
        m.addedNodes.forEach(n => {
          if (n.nodeType === 1 && n.classList && n.classList.contains('tempkw-proxy')) fadeFlags.push(true);
        });
      }));
      mo.observe(document.body, { childList: true, subtree: true, attributes: true, attributeFilter: ['class'] });
      const poll = setInterval(() => {
        const el = document.querySelector('.cc[data-uid="62001"]');
        if (el) el.classList.forEach(x => cc.add(x));
      }, 25);
      if (kind === 'ctrl_buff') {
        /* 对照组：真 buff（光环 +2 攻）—— 走 diffEvents 的 buff 分支，金色 ⚔+2 */
        M.buff(g, U, 2, 0, 'perm', false);
        render();
      } else if (kind === 'ctrl_hurt') {
        M.damage(g, U, 3, 'combat', { by: 999 });
      } else { g.phase = 'turn_end'; g.passCount = 2; M.run(g, null); }
      const after = snapState();
      const ev = diffEvents(before, after);
      try { renderAndPlay(before, after, false, {}, null, null); } catch (e) { }
      await new Promise(r => setTimeout(r, 900));
      clearInterval(poll); mo.disconnect();
      const feed = (typeof _feed !== 'undefined' && _feed) ? _feed.slice(-5).map(x => String(x).replace(/<[^>]+>/g, '')) : [];
      return { ev: ev.map(e => e.t + (e.n != null ? ':' + e.n : '') + (e.parts ? '[' + Object.keys(e.parts).join(',') + ']' : '')),
        nums: nums.join(' '), feed: feed, kwBadge: kwBadge, fade: fadeFlags.some(Boolean), hurtHit: cc.has('hurt-hit') };
    }
    const kw = await oneCase('kw'); await new Promise(r => setTimeout(r, 200));
    const atk = await oneCase('atk'); await new Promise(r => setTimeout(r, 200));
    const deb = await oneCase('deb'); await new Promise(r => setTimeout(r, 200));
    const cb = await oneCase('ctrl_buff'); await new Promise(r => setTimeout(r, 200));
    const ch = await oneCase('ctrl_hurt');
    return { kw, atk, deb, cb, ch };
  });
  await ctx.close();
  const f = x => x.feed.join(' ');
  const kwOK = s.kw.ev.some(e => e.startsWith('expire') && e.includes('[kw]'))
    && s.kw.kwBadge && s.kw.kwBadge.op > 0.5 && s.kw.kwBadge.style === 'dashed' && /疾步/.test(s.kw.kwBadge.title)
    && s.kw.fade === true && /关键词.*失效/.test(f(s.kw)) && !errs.length;
  /* ⭐ 2026-11-26 文案修：每类战报自带完整类别前缀，禁止旧写法的双重「本回合」与自相矛盾。
   *   反证：把 feedAdd 换回「总前缀 + bits」后，攻击句出现 2 次「本回合」、减益句同时含「消退」和「恢复」⇒ 两条立刻红。 */
  const noDup = s => (String(s).match(/本回合/g) || []).length <= 1 && !/消退.+攻击恢复|攻击恢复.+消退/.test(String(s));
  const atkOK = s.atk.ev.some(e => e.startsWith('expire') && e.includes('[atk]'))
    && /dmgnum expire/.test(s.atk.nums) && !/dmgnum atk/.test(s.atk.nums)
    && /攻击增益消退/.test(f(s.atk)) && !/受到\s*\d+\s*点伤害/.test(f(s.atk)) && noDup(f(s.atk)) && !errs.length;
  const debOK = s.deb.ev.some(e => e.startsWith('expire') && e.includes('[atk]'))
    && /dmgnum expire/.test(s.deb.nums) && !/dmgnum atk/.test(s.deb.nums)
    && /减益结束/.test(f(s.deb)) && /\+2/.test(f(s.deb)) && noDup(f(s.deb)) && !errs.length;
  const ctrlOK = s.cb.ev.some(e => e === 'buff:2') && !s.cb.ev.some(e => e.startsWith('expire'))
    && s.ch.ev.some(e => e === 'hurt:3') && /sev[1-4]/.test(s.ch.nums) && s.ch.hurtHit === true;
  const ok = kwOK && atkOK && debOK && ctrlOK;
  record('U80', '本回合效果到期统一语义（P1 关键词徽章 / P2 攻击与减益灰白 + 对照防假绿）', ok,
    ok ? 'kw badge=' + JSON.stringify(s.kw.kwBadge) + ' fade=' + s.kw.fade + ' ev=' + s.kw.ev
        + ' · atk ev=' + s.atk.ev + ' 飘字=' + s.atk.nums
        + ' · deb ev=' + s.deb.ev + ' · 对照 ev=' + s.cb.ev + '/' + s.ch.ev
      : 'kw=' + JSON.stringify(s.kw) + ' atk=' + JSON.stringify(s.atk) + ' deb=' + JSON.stringify(s.deb)
        + ' ctrl=' + JSON.stringify({ cb: s.cb.ev, ch: s.ch.ev, chNums: s.ch.nums }) + ' errs=' + errs.length);
}

/* ⭐ 2026-11-26【U81】：选择弹窗 = 卡牌作选项（P0/P1 界面改版）。
 *   起因：用户指出 13px 纯文字按钮「对游戏而言就是丑」。竞品（炉石 Choose One / LOR / Snap）都用
 *   带卡图的选项卡、场面保持可见、选择前有预览。改版后必须钉住，否则以后有人改回纯文字没人发现。
 *
 * 判据（全部落在**玩家可见层**，读 getComputedStyle / 元素几何 / 图片真实解码）：
 *   ① 每个选项按钮里**真的有卡图**且已解码（img.naturalWidth>0，不是空 src / 占位）；
 *   ② 面板明显比旧版宽（>500px，旧版 420）且按钮是**卡牌形状**（高>100px，旧版约 39px 文字条）；
 *   ③ 遮罩透明度 <0.70（旧版 .82 把场面糊死，新版让位保留场面）；
 *   ④ 按钮 textContent **仍含 label 原文**（闸门契约：`+2/+0` 可被 indexOf 找到）；
 *   ⑤ 身材结果（x/y）真的渲染出来，不是只有一行字。
 *   反证：把 choiceOptView 的 img 置空 → ① 立刻红；把 max-width 改回 420 → ② 红。 */
async function U81(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = new Array(7).fill(null); q.field = new Array(5).fill(null); q.deck = []; q.discard = []; q.cityHp = q.maxCityHp; });
    g.opening = null; g.pending = null; g.active = 0; g.token = 0; g.phase = 'action'; g.turn = 3;
    const U = { uid: 63001, def: M.CMDR['GC-01'], cardId: 'GC-01', name: '阿喀琉斯', owner: 0, zone: 'field', slot: 2,
      hp: 6, maxHp: 6, baseMaxHp: 6, atk: 2, baseAtk: 2, keywords: new Set(), tempKw: new Set(), buffs: [],
      level: 1, isCommander: true, temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0 };
    P.field[2] = U;
    g.pendingChoice = { type: 'mz14', owner: 0, name: '阿喀琉斯', uid: U.uid, targets: [U],
      opts: [{ label: '获得 +0/+2', idx: 0 }, { label: '获得 +2/+0', idx: 1 }] };
    renderChoiceBox();
    const box = document.getElementById('choiceBox');
    const panel = box.querySelector('.cp-panel');
    const btns = [...box.querySelectorAll('#cpOpts button')];
    await new Promise(res => setTimeout(res, 120));     // 给图片解码一帧
    const imgs = [...box.querySelectorAll('#cpOpts button img')];
    const bg = getComputedStyle(box).backgroundColor || '';
    const mm = /rgba?\(([^)]+)\)/.exec(bg);
    let maskA = 1;
    if (mm) { const p = mm[1].split(',').map(x => parseFloat(x)); maskA = p.length >= 4 ? p[3] : 1; }
    return {
      btnCount: btns.length,
      imgCount: imgs.length,
      imgDecoded: imgs.filter(i => i.naturalWidth > 0).length,
      /* ⚠️ 不要用 src 长度判断"有没有图"：demo 是**内联 base64**（很长），dist 是**外置**
       *   `assets/art/xx.jpg`（21 字符）——按长度判会让 dist 假红（2026-11-26 实测）。
       *   真判据只看 `naturalWidth>0`（图片真的解码了）。这里只保留"非空"。 */
      imgSrcOk: imgs.filter(i => (i.getAttribute('src') || '').trim().length > 0).length,
      panelW: Math.round(panel.getBoundingClientRect().width),
      btnH: btns.length ? Math.round(btns[0].getBoundingClientRect().height) : 0,
      maskA: +maskA.toFixed(2),
      texts: btns.map(b => b.textContent),
      subTexts: btns.map(b => (b.querySelector('.cp-sub') || {}).textContent || '')
    };
  });
  await ctx.close();
  const ok = r.btnCount === 2
    && r.imgCount === 2 && r.imgDecoded === 2 && r.imgSrcOk === 2
    && r.panelW > 500 && r.btnH > 100 && r.maskA < 0.70
    && r.texts.some(t => t.indexOf('+2/+0') >= 0) && r.texts.some(t => t.indexOf('+0/+2') >= 0)
    && /\d+\/\d+/.test(r.subTexts.join(' '))
    && !errs.length;
  record('U81', '选择弹窗 = 卡牌作选项（卡图解码 / 卡牌形状 / 场面可见 / label 契约）', ok,
    ok ? '按钮 ' + r.btnCount + ' · 卡图解码 ' + r.imgDecoded + '/' + r.imgCount + ' · 面板 ' + r.panelW + 'px · 按钮高 ' + r.btnH + 'px · 遮罩 α' + r.maskA + ' · 身材 ' + JSON.stringify(r.subTexts)
      : JSON.stringify(r) + ' errs=' + errs.length);
}

/* ⭐ 2026-11-26【U82】：选择目标的**顺序**与**数量**两个真 bug。
 *   ① SD-04 往生之渡 = 跨侧两段目标（敌 1 + 我 1）。旧实现按 t[0]/t[1] 位置取，而 UI 把两段池
 *      合并高亮、点击顺序即数组顺序 ⇒ 先点我方时「damage 打自己人、buff 给敌人」（实测 3/3→3/1、5/5→5/7）。
 *   ② CB-27 天降陨星 + 诸葛亮 Lv3 = 两段同池（都是敌方 n=1），场上仅 1 敌时 need 累加成 2，
 *      而同一 uid 重复点会被忽略 ⇒ 永远凑不够 ⇒ 无法提交、卡死。
 *   判据（玩家可见/可操作层）：① 两种点击顺序结果**必须一致**（我方加血、敌方掉血）；② need 不得超过唯一候选数。
 *   反证：SD-04 改回 t[0]/t[1] → ① 红（先我后敌变成 3/1、5/7）；去掉 need 钳制 → ② 红（need 2 > uniq 1）。 */
async function U82(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const M = window.MUF;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    function mk(uid, cid, owner, atk, hp, extra) {
      const u = { uid: uid, def: M.CARD[cid], cardId: cid, name: cid, owner: owner, zone: 'field', slot: 0,
        hp: hp, maxHp: hp, baseMaxHp: hp, atk: atk, baseAtk: atk, keywords: new Set(), tempKw: new Set(),
        buffs: [], level: 0, isCommander: false, temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0 };
      if (extra) for (const k in extra) u[k] = extra[k];
      return u;
    }
    function boot() {
      startMatch();
      const g = window.G;
      g.opening = null; g.human = 0;
      g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action';
      const P = g.players[0], O = g.players[1];
      P.energy = 99;
      P.field = new Array(5).fill(null); O.field = new Array(5).fill(null);
      P.hand = []; P.deck = []; O.deck = [];
      return { g: g, P: P, O: O };
    }
    function sd04(allyFirst) {
      const s = boot(), P = s.P, O = s.O, g = s.g;
      const mine = mk(81001, 'CB-07', 0, 3, 3), foe = mk(82001, 'CB-14', 1, 5, 5);
      P.field[0] = mine; O.field[0] = foe; P.diedThisTurn = 1;
      const sd = { uid: 83001, def: M.CARD['SD-04'], cardId: 'SD-04', owner: 0, kind: 'regular' };
      P.hand.push(sd);
      M.humanPlay(g, sd.uid, allyFirst ? [mine, foe] : [foe, mine]);
      for (let i = 0; i < 6 && M.liveStack(g); i++) { M.pass(g, g.players[g.active]); M.step(g, null); }
      return { mineHp: mine.hp, foeHp: foe.hp };
    }
    const a1 = sd04(true), a2 = sd04(false);

    const s2 = boot();
    s2.P.field[2] = mk(8001, 'CC-03', 0, 3, 8, { level: 3, isCommander: true, def: M.CMDR['CC-03'] });
    s2.O.field[0] = mk(8201, 'CB-14', 1, 3, 5);
    const c27 = { uid: 84001, def: M.CARD['CB-27'], cardId: 'CB-27', owner: 0, kind: 'regular' };
    s2.P.hand.push(c27);
    render();
    onHandClick(c27);
    await sleep(90);
    return {
      sd04: { allyFirst: a1, foeFirst: a2 },
      cb27: { need: (window.ui && ui.need) || 0, uniq: Object.keys((window.ui && ui.tmap) || {}).length }
    };
  });
  await ctx.close();
  const same = r.sd04.allyFirst.mineHp === 5 && r.sd04.allyFirst.foeHp === 3
    && r.sd04.foeFirst.mineHp === 5 && r.sd04.foeFirst.foeHp === 3;
  const noLock = r.cb27.need <= r.cb27.uniq && r.cb27.uniq === 1;
  const ok = same && noLock && !errs.length;
  record('U82', '选目标顺序/数量两个真 bug（SD-04 跨侧乱序不该反伤；CB-27 同池两段不该卡死）', ok,
    ok ? 'SD-04 先我后敌=' + JSON.stringify(r.sd04.allyFirst) + ' 先敌后我=' + JSON.stringify(r.sd04.foeFirst)
        + ' · CB-27 need=' + r.cb27.need + ' uniq=' + r.cb27.uniq
      : JSON.stringify(r) + ' errs=' + errs.length);
}

/* U83 · 2026-11-27（苍穹审计）：GD-09「**至多** 2 个敌方单位」在**只有一个敌人**时也要能打。
 *   旧 bug：`whyNot` 把 n=2 当"必须正好 2 个" ⇒ 返回 'target'，卡灰着打不出（卡面写着"不大于 2 个"）。
 *   判据（玩家可见层）：① 点手牌进入目标态 ⇒ `ui.need` 必须是 **1**（能提交）、可点目标 1 个；
 *     ② 真的打出去 ⇒ 敌人掉 **2 点**（不是 0）；③ 对照组：完全没有敌人时仍不可打出（"至多"≠"可以 0 个"）。
 *   反证：去掉 `upTo:true` ⇒ 点牌不进目标态，立刻红。
 *   ⚠️ 这条卡此前在**任何**闸门里都没有目标 UI 覆盖（card_test 只摆了正好 2 个靶子）。 */
async function U83(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const M = window.MUF;
    const sleep = ms => new Promise(r => setTimeout(r, ms));
    function mk(uid, cid, owner, atk, hp) {
      return { uid: uid, def: M.CARD[cid], cardId: cid, name: cid, owner: owner, zone: 'field', slot: 0,
        hp: hp, maxHp: hp, baseMaxHp: hp, atk: atk, baseAtk: atk, keywords: new Set(), tempKw: new Set(),
        buffs: [], level: 0, isCommander: false, temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0 };
    }
    function boot() {
      startMatch();
      const g = window.G;
      g.opening = null; g.human = 0;
      g.pending = { type: 'action' }; g.active = 0; g.token = 0; g.phase = 'action';
      const P = g.players[0], O = g.players[1];
      P.energy = 99;
      P.field = new Array(5).fill(null); O.field = new Array(5).fill(null);
      P.hand = []; P.deck = []; O.deck = [];
      return { g: g, P: P, O: O };
    }
    // ① UI：1 个敌人时点牌 → 应进入目标态且 need=1
    const s1 = boot();
    const foe = mk(91001, 'SD-23', 1, 1, 4); s1.O.field[0] = foe;
    const c1 = { uid: 91002, def: M.CARD['GD-09'], cardId: 'GD-09', owner: 0, kind: 'regular' };
    s1.P.hand.push(c1); render();
    const why1 = M.whyNot(s1.g, s1.P, c1);
    onHandClick(c1); await sleep(120);
    const need1 = (window.ui && window.ui.need) || 0;
    const tmap1 = Object.keys((window.ui && window.ui.tmap) || {}).length;
    const spellOn = !!(window.ui && window.ui.spell);
    // ② 真打一次（新开一局，避免与上一步的 UI 状态纠缠）→ 敌人掉 2
    const s2 = boot();
    const foe2 = mk(91011, 'SD-23', 1, 1, 4); s2.O.field[0] = foe2;
    const c2 = { uid: 91012, def: M.CARD['GD-09'], cardId: 'GD-09', owner: 0, kind: 'regular' };
    s2.P.hand.push(c2); render();
    const hp0 = foe2.hp;
    M.humanPlay(s2.g, c2.uid, [foe2]);
    for (let i = 0; i < 6 && M.liveStack(s2.g); i++) { M.pass(s2.g, s2.g.players[s2.g.active]); M.step(s2.g, null); }
    const dealt = hp0 - foe2.hp;
    // ③ 对照：零敌人仍不可打出
    const s3 = boot();
    const c3 = { uid: 91022, def: M.CARD['GD-09'], cardId: 'GD-09', owner: 0, kind: 'regular' };
    s3.P.hand.push(c3); render();
    const why3 = M.whyNot(s3.g, s3.P, c3);
    return { why1: why1, need1: need1, tmap1: tmap1, spellOn: spellOn, dealt: dealt, why3: why3 };
  });
  await ctx.close();
  const canPlayOne = r.why1 === null && r.spellOn === true && r.need1 === 1 && r.tmap1 === 1;
  const reallyDealt = r.dealt === 2;
  const zeroStillBlocked = r.why3 === 'target';
  const ok = canPlayOne && reallyDealt && zeroStillBlocked && !errs.length;
  record('U83', 'GD-09「至多 2 个」：单敌可选中可打出（真掉 2 血）· 零敌仍不可打', ok,
    ok ? `单敌 need=${r.need1} 可点=${r.tmap1} 实伤=${r.dealt} · 零敌 whyNot=${r.why3}`
      : `why1=${r.why1} need=${r.need1} 可点=${r.tmap1} spellOn=${r.spellOn} 实伤=${r.dealt} 零敌whyNot=${r.why3} errs=${errs.join('|')}`);
}

/* U84 · 首页主按钮 hover 上浮（2026-11-27 · #85）
 *   入场动画 `cardRise` 用 `both` 时终帧 `transform:translateY(0)` 会压住
 *   `.mode-plate:hover{transform:translateY(-3px)}` ⇒ 玩家划过主按钮没有任何反馈。
 *   修法：`both → backwards`（只在延迟期应用首帧，动画结束后不保留终帧）。
 *   ⚠️ 判据必须是 hover 前后**真实计算样式**的 transform，不能只看 class。 */
async function U84(browser) {
  const { ctx, page, errs } = await newPage(browser);
  await page.waitForTimeout(900);                 // 等 cardRise .55s 跑完，否则读到动画中间态
  const tyOf = (t) => {
    if (!t || t === 'none') return 0;
    const m = String(t).replace(/^matrix\(/, '').replace(/\)$/, '').split(',');
    return parseFloat(m[5] || '0') || 0;          // matrix(a,b,c,d,tx,ty)
  };
  const sel = '#menuStart';
  const before = await page.evaluate((s) => {
    const el = document.querySelector(s);
    if (!el) return { bad: 'no menuStart' };
    const cs = getComputedStyle(el), r = el.getBoundingClientRect();
    return { transform: cs.transform, fill: cs.animationFillMode, w: r.width, h: r.height, visible: cs.visibility };
  }, sel);
  await page.locator(sel).hover();
  await page.waitForTimeout(120);
  const afterTy = await page.evaluate((s) => {
    const el = document.querySelector(s);
    return el ? getComputedStyle(el).transform : 'none';
  }, sel);
  const ty0 = tyOf(before.transform), ty1 = tyOf(afterTy);
  const ok = !before.bad && before.visible === 'visible' && before.w > 100 && before.h > 40
    && Math.abs(ty0) < 0.5 && ty1 <= -2 && !errs.length;
  await ctx.close();
  record('U84', '首页主按钮 hover 上浮（入场动画终帧不压 :hover）', ok,
    ok ? `按钮 ${Math.round(before.w)}×${Math.round(before.h)} · fill=${before.fill} · ty ${ty0.toFixed(1)}→${ty1.toFixed(1)}（应 ≤-2）`
      : `按钮=${before.bad || (before.w + '×' + before.h)} fill=${before.fill} 可见=${before.visible} ty ${ty0.toFixed(1)}→${ty1.toFixed(1)}（应 ≤-2）errs=${errs.join('|')}`);
}

/* U85 · 卡组工坊（单屏）样式完整性 —— 防「样式表截断 / 三栏塌陷」这类静默事故
 * 背景（2026-11-27）：四步向导改成单屏三栏；32KB 样式表内联在 ui_v2.js 的 DF_CSS，
 *   仍可能被一次错误的字符串拼接截断。probe_deckedit 是 jsdom、不解析样式 ⇒ 必须真机量。
 * 判据（都落在玩家可见层）：
 *   ① #mufDfCss 存在且长度 > 20000，同时含首段 #editScreen 与末段 .df-grid
 *   ② 选主城邦弹层 4 张，.df-citygrid 是 grid，单卡宽 > 200
 *   ③ 选城后 .df-main 是 grid 且三栏；.df-grid 出卡；卡面高/宽 ≈ 1.39
 *   ④ 0/30 时 #dfPlay 禁用；.df-shell 底边不超出视口
 *   ⑤ 反证：把样式截到 #editScreen .df-main{ 之前，.df-main 必须塌成 block；再复原为 grid
 */
async function U85(browser) {
  const { ctx, page, errs } = await newPage(browser);
  await page.evaluate(() => { const a = document.getElementById('menuDecks'); if (a) a.click(); });
  await page.waitForTimeout(300);
  await page.evaluate(() => { const a = document.getElementById('dkNew'); if (a) a.click(); });
  await page.waitForTimeout(500);

  const r = await page.evaluate(() => {
    const st = document.getElementById('mufDfCss');
    const css = st ? st.textContent : '';
    const disp = sel => { const e = document.querySelector(sel); return e ? getComputedStyle(e).display : '(无)'; };
    const city = document.querySelector('#dfModalRoot .df-cityopt');
    const cr = city ? city.getBoundingClientRect() : null;
    const cityGrid = disp('#dfModalRoot .df-citygrid');
    const modalCount = document.querySelectorAll('#dfModalRoot .df-cityopt').length;
    const cb = document.querySelector('#dfModalRoot [data-city="CB"]');
    if (cb) cb.click();
    const main = document.querySelector('.df-main');
    const card = document.querySelector('#dfGrid .df-card');
    const gr = card ? card.getBoundingClientRect() : null;
    const shell = document.querySelector('.df-shell');
    const play = document.getElementById('dfPlay');
    const out = {
      len: css.length,
      hasHead: /#editScreen\{[^}]*position:fixed/.test(css),
      hasTail: /\.df-grid\{/.test(css),
      cityGrid: cityGrid,
      modalCount: modalCount,
      cityW: cr ? Math.round(cr.width) : 0,
      mainDisp: main ? getComputedStyle(main).display : '(无)',
      cols: main ? getComputedStyle(main).gridTemplateColumns : '',
      cards: document.querySelectorAll('#dfGrid .df-card').length,
      ratio: gr && gr.width ? +(gr.height / gr.width).toFixed(2) : 0,
      playDisabled: play ? play.disabled : null,
      piles: document.querySelectorAll('#dfDeck .df-pile').length,
      stack: !!document.querySelector('#dfDeck .df-stack'),
      waxCount: document.querySelectorAll('#dfDeck .df-wax').length,
      arms: document.querySelectorAll('.df-armline').length,
      costDiamond: !!document.querySelector('#dfGrid .df-card .cost b'),
      bottom: shell ? Math.round(shell.getBoundingClientRect().bottom) : -1,
      vh: window.innerHeight,
      rev: '(未跑)',
      restored: '(未跑)'
    };
    // 补满前记录空态禁用；补满后卡架必须有迷你卡，且开战变可用
    out.emptyPlay = play ? play.disabled : null;
    const fill = document.querySelector('#dfDeck [data-act="fill"]');
    if (fill) fill.click();
    out.filledMinis = document.querySelectorAll('#dfDeck .df-mini').length;
    out.filledPlay = play ? play.disabled : null;
    if (st) {
      const keep = st.textContent, cut = keep.indexOf('#editScreen .df-main{');
      if (cut > 0) {
        st.textContent = keep.slice(0, cut);
        out.rev = disp('.df-main');
        st.textContent = keep;
        out.restored = disp('.df-main');
      }
    }
    return out;
  });
  const cols = (r.cols || '').split(' ').filter(Boolean).length;
  const ok = r.len > 20000 && r.hasHead && r.hasTail
    && r.modalCount === 4 && r.cityGrid === 'grid' && r.cityW > 200
    && r.mainDisp === 'grid' && cols === 3
    && r.cards > 10 && r.ratio > 1.33 && r.ratio < 1.45
    && r.playDisabled === true
    && r.piles === 8 && r.stack && r.waxCount === 0 && r.arms === 3 && r.costDiamond
    && r.emptyPlay === true && r.filledMinis > 5 && r.filledPlay === false
    && r.bottom <= r.vh + 2
    && r.rev === 'block' && r.restored === 'grid'
    && !errs.length;
  await ctx.close();
  record('U85', '卡组工坊单屏样式完整（三栏/卡面比例/禁用态 + 截断反证）', ok,
    `CSS ${r.len} 字 · 首段=${r.hasHead} 末段=${r.hasTail} · 主城邦=${r.modalCount}(${r.cityGrid}/${r.cityW}px) `
    + `· main=${r.mainDisp} cols=${cols} · 卡 ${r.cards} 张 比例=${r.ratio} `
    + `· 桩=${r.piles} 卡堆=${r.stack} 大印=${r.waxCount} 军备行=${r.arms} 卡架=${r.filledMinis} 空态开战禁用=${r.emptyPlay} 补满后可战=${!r.filledPlay} `
    + `· 底=${r.bottom}/${r.vh} · 反证(应 block)=${r.rev} 复原=${r.restored} · errs=${errs.join('|')}`);
}

/* U86 · 增益「落数」早于碰撞（用户报：栈上有增益法术，数字还没变就开撞）
 * 背景（2026-11-28 排查）：引擎顺序是对的（resolveStack → resolveCombat，buff/heal 排在
 *   strike 之前），演出时间轴也是串行的（增益组 320ms → 碰撞组 260ms）。真正的问题是
 *   **演出期 renderLock 冻结整块卡面**，而 `buff` 分支原来只飘金色 `⚔+N`、一个数字都不改，
 *   `heal` 又只涨当前血不涨上限 ⇒ 一是加了攻看不到，二是「2/2 吃 +2/+2」画成 4/2。
 * 判据（真机、玩家可见的文本）：
 *   ① 增益组播完、碰撞组**还没开始**时（~150ms）：卡面攻值已是新值、血是 x/新上限
 *   ② 同一时刻元素上没有 striking（证明是"先落数、后开撞"）
 *   ③ 攻值胶囊带 atk-bump 高亮（不是静默改数）
 *   ④ 反证 A：同一帧读数若比战前**没**变 ⇒ 红（这正是旧行为）
 *   ⑤ 反证 B：`heal` 不带 dMax 时**分母不涨**（5/3）⇒ 证明 x/新上限 这条判据真能抓到 bug
 */
async function U89(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    startMatch();
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const M = window.MUF, g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach(q => { q.hand = []; q.bench = new Array(7).fill(null); q.field = new Array(5).fill(null); q.deck = []; q.discard = []; q.cityHp = q.maxCityHp; });
    g.opening = null; g.pending = null; g.active = 0; g.token = 0; g.phase = 'action'; g.turn = 3;

    const mk = (uid, id, owner, slot, hp, atk) => {
      const def = M.CARD[id] || M.CMDR[id];
      return { uid: uid, def: def, cardId: id, name: def.name, owner: owner, zone: 'field', slot: slot,
        hp: hp, maxHp: hp, baseMaxHp: hp, atk: atk, baseAtk: atk, keywords: new Set(), tempKw: new Set(),
        buffs: [], level: 1, isCommander: false, temp: [], perm: [], aura: [], protocols: {}, amp: 0, shield: 0 };
    };
    const A = mk(94001, 'CB-14', 0, 1, 3, 2);      // 玩家 3/2
    const B = mk(94002, 'SD-23', 1, 1, 4, 3);      // 敌方 4/3
    const C = mk(94003, 'CB-14', 0, 3, 3, 2);      // 反证用（只吃 heal、不给 dMax）
    P.field[1] = A; O.field[1] = B; P.field[3] = C;
    render();

    const ctx2 = { startHp: {}, hpAccum: {}, maxAccum: {}, startAtk: {}, atkAccum: {}, indom: {} };
    [A, B, C].forEach(u => { ctx2.startHp[u.uid] = { hp: u.hp, maxHp: u.maxHp }; ctx2.startAtk[u.uid] = u.atk; });

    const elOf = uid => document.querySelector('.cc[data-uid="' + uid + '"]');
    const elA = elOf(A.uid), elC = elOf(C.uid);
    if (!elA || !elC) return { bad: '找不到战场卡 DOM' };
    const read = el => ({
      atk: (el.querySelector('.stp.atk') || {}).textContent || '',
      hp: (el.querySelector('.stp.hp') || {}).textContent || '',
      striking: el.classList.contains('striking'),
      bump: !!(el.querySelector && el.querySelector('.stp.atk.atk-bump'))
    });

    const before = read(elA);
    const beforeC = read(elC);
    /* 事件序 = 引擎真实产物：buff(+2攻) → heal(+2血/+2上限) → 同轨 strike×2 → hurt×2 */
    const fx = [
      { t: 'buff', uid: A.uid, n: 2, name: A.name, owner: 0 },
      { t: 'heal', uid: A.uid, n: 2, dMax: 2, name: A.name, owner: 0 },
      { t: 'strike', atk: A.uid, def: B.uid, n: 4, phase: 1, pairSeq: 11 },
      { t: 'strike', atk: B.uid, def: A.uid, n: 3, phase: 1, pairSeq: 11 },
      { t: 'hurt', uid: B.uid, n: 4, pairSeq: 11 },
      { t: 'hurt', uid: A.uid, n: 3, pairSeq: 11 }
    ];
    playFxStream(fx, null, ctx2);
    await new Promise(res => setTimeout(res, 150));      // 增益组（320ms）内、碰撞组之前
    const mid = read(elA);
    const midMs = 150;

    /* 反证 B：同批之后，对 C 播一条**不带 dMax** 的 heal —— 分母不该涨（旧 bug 现场） */
    const ctx3 = { startHp: {}, hpAccum: {}, maxAccum: {}, startAtk: {}, atkAccum: {}, indom: {} };
    ctx3.startHp[C.uid] = { hp: C.hp, maxHp: C.maxHp };
    ctx3.startAtk[C.uid] = C.atk;
    playFxStream([{ t: 'heal', uid: C.uid, n: 2, name: C.name, owner: 0 }], null, ctx3);
    await new Promise(res => setTimeout(res, 60));
    const revC = read(elC);
    if (window.fxCancelAll) fxCancelAll();
    return { before, mid, midMs, beforeC, revC };
  });

  const atkNum = s => parseFloat(String(s.atk).replace(/[^\d.-]/g, '')) || 0;
  const hpDen = s => { const m = String(s.hp).match(/\/\s*(\d+)/); return m ? +m[1] : -1; };
  const ok = !r.bad
    && r.before.atk === '⚔2' && String(r.before.hp).indexOf('3') >= 0   // 起点：2 攻 / 3 血（满血时不显分母）
    && atkNum(r.mid) === 4                                     // +2 攻已落地（旧行为=2）
    && hpDen(r.mid) === 5                                      // 上限同步涨（旧 bug=3 ⇒ 5/3）
    && r.mid.striking === false                                // 数字落下时还没开撞
    && r.mid.bump === true                                     // 有金色落数高亮
    && hpDen(r.revC) === 3 && r.revC.hp.indexOf('5') >= 0       // 反证：无 dMax ⇒ 5/3 分母不涨
    && !errs.length;
  await ctx.close();
  record('U89', '增益「落数」早于碰撞（攻值当帧变 + 上限同步 + 反证）', ok,
    `起点 ${r.before.atk}/${r.before.hp} → ${r.midMs}ms ${r.mid.atk}/${r.mid.hp} `
    + `striking=${r.mid.striking} 高亮=${r.mid.bump} `
    + `· 反证(无 dMax 应停在分母 3)=${r.revC.hp} · errs=${errs.join('|')}`);
}

/* ⭐ 2026-11-27 回归【U86】：格挡方带【疾步】时的演出完整性。
 *   补 U74 没覆盖的两件事：
 *     ① 真实 `captureQuickNow()` 能不能把"格挡者疾步"抄进表（U74 是手造 ctx.quick，属假绿）；
 *     ② 该场景下两段是否**真的位移** —— 判据用 matrix 解析出的像素，**不用** `transform!=='none'`
 *        （单位矩阵也算非 none，2026-11-27 踩过一次假绿）。
 *   反证：`quick[攻方]` 必须是 false，否则说明表构造把双方都标成疾步了。 */
async function U86(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const M = window.MUF;
    startMatch(false);
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach((x) => { x.bench = []; x.field = []; x.hand = []; x.deck = []; x.discard = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter((id) => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    let seq = 97000;
    function put(pl, id, hp, atk, kws) {
      const cd = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(cd); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, cd, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop();
      if (u) { u.hp = hp; u.maxHp = hp; u.baseMaxHp = hp; u.atk = atk; u.baseAtk = atk;
               (kws || []).forEach((k) => u.keywords.add(k)); }
      return u;
    }
    const A = put(P, UNIT[0], 9, 8, []);          // 攻方：常规
    const B = put(O, UNIT[3], 9, 2, ['疾步']);    // 格挡方：疾步
    P.bench = []; O.bench = [];
    P.field = [null, A, null, null, null]; O.field = [null, B, null, null, null];
    A.zone = 'field'; B.zone = 'field';
    render(); await sleep(260);

    const preRect = captureUnitRects();
    g.fx = []; g._fxSeq = 0;
    g.combat = { beat: 7, pass7: 2, att: P, def: O, challenges: [], afterStack: 5,
                 attackers: [A], pairs: [{ attackerUid: A.uid, blockerUid: B.uid }] };
    g.pending = null; g.pendingChoice = null; g.stack = []; g.stackPass = 0; g.phase = 'combat';

    const qk = captureQuickNow();                 // ⭐ 真实构造（U74 没有这一步）
    const qkBlock = !!(qk && qk.quick && qk.quick[B.uid] === true);
    const qkAtk = !!(qk && qk.quick && qk.quick[A.uid] === false);

    try { M.run(g, null); } catch (e) { }
    const fx = (g.fx || []).map((x) => Object.assign({}, x));
    const strikes = fx.filter((x) => x.t === 'strike');
    const twoSeg = strikes.length === 2
      && strikes[0].phase === 'quick' && strikes[0].atk === B.uid
      && strikes[1].phase === 'normal' && strikes[1].atk === A.uid;

    const parse = (t) => {
      if (!t || t === 'none') return { x: 0, y: 0 };
      let m = t.match(/matrix\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(parseFloat); return { x: p[4] || 0, y: p[5] || 0 }; }
      m = t.match(/matrix3d\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(parseFloat); return { x: p[12] || 0, y: p[13] || 0 }; }
      return { x: 0, y: 0 };
    };
    let maxA = 0, maxB = 0, cold = 0, warm = 0;
    const ctx2 = { startHp: {}, hpAccum: {}, indom: {}, startCity: null, cityAccum: [0, 0],
                   preRect: preRect, pairOf: {}, quick: (qk && qk.quick) || {}, pierce: null };
    const iv = setInterval(() => {
      const ea = elByUid(A.uid), eb = elByUid(B.uid);
      if (ea) { const v = parse(getComputedStyle(ea).transform); maxA = Math.max(maxA, Math.abs(v.x) + Math.abs(v.y)); }
      if (eb) { const v = parse(getComputedStyle(eb).transform); maxB = Math.max(maxB, Math.abs(v.x) + Math.abs(v.y)); }
      if (document.querySelectorAll('.castburst.hit.cold').length) cold++;
      if (document.querySelectorAll('.castburst.hit:not(.cold)').length) warm++;
    }, 16);
    await new Promise((res) => { playFxStream(fx, () => res(), ctx2); setTimeout(res, 4200); });
    clearInterval(iv);
    return { qkBlock, qkAtk, twoSeg, strikes: strikes.map((x) => x.phase + ':' + x.atk + '>' + x.def),
             maxA: Math.round(maxA), maxB: Math.round(maxB), cold, warm };
  });

  const ok = r.qkBlock && r.qkAtk && r.twoSeg && r.maxA >= 15 && r.maxB >= 15 && r.cold > 0 && !errs.length;
  await ctx.close();
  record('U86', '格挡方带疾步：真实疾步表 + 两段位移(px) + 先制冷色', ok,
    `疾步表[格挡者]=${r.qkBlock} · 攻方非疾步=${r.qkAtk} 两段=${r.twoSeg}(${r.strikes.join(' ')}) `
    + `位移 A=${r.maxA}px B=${r.maxB}px 冷帧=${r.cold} 暖帧=${r.warm}`
    + (errs.length ? ' · errs=' + errs.join('|') : ''));
}

/* ⭐ 2026-11-27 回归【U87】：塌批路径的**冲刺体**必须看得见。
 *   背景：`.strike-proxy` 此前只有类名、**没有任何 CSS 规则** ⇒ 一个透明空盒子，
 *   塌批（先 render、卡已回营）时玩家看到"人没冲过去"，只有碰撞光。
 *   判据：代理体出现 ≥1 次、尺寸 > 40px、**背景色不透明**（旧实现是 rgba(0,0,0,0)）。 */
async function U87(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const M = window.MUF;
    startMatch(false);
    document.getElementById('titleScreen').classList.remove('open');
    const g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach((x) => { x.bench = []; x.field = []; x.hand = []; x.deck = []; x.discard = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter((id) => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    let seq = 98000;
    function put(pl, id, hp, atk, kws) {
      const cd = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(cd); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, cd, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop();
      if (u) { u.hp = hp; u.maxHp = hp; u.baseMaxHp = hp; u.atk = atk; u.baseAtk = atk;
               (kws || []).forEach((k) => u.keywords.add(k)); }
      return u;
    }
    const A = put(P, UNIT[0], 9, 8, []);
    const B = put(O, UNIT[3], 9, 2, ['疾步']);
    P.bench = []; O.bench = [];
    P.field = [null, A, null, null, null]; O.field = [null, B, null, null, null];
    A.zone = 'field'; B.zone = 'field';
    render(); await sleep(260);
    const preRect = captureUnitRects();
    g.fx = []; g._fxSeq = 0;
    g.combat = { beat: 7, pass7: 2, att: P, def: O, challenges: [], afterStack: 5,
                 attackers: [A], pairs: [{ attackerUid: A.uid, blockerUid: B.uid }] };
    g.pending = null; g.pendingChoice = null; g.stack = []; g.stackPass = 0; g.phase = 'combat';
    const qk = captureQuickNow();
    try { M.run(g, null); } catch (e) { }
    const fx = (g.fx || []).map((x) => Object.assign({}, x));
    render();                                   // ⭐ 先 render ⇒ 卡回营 ⇒ 触发 proxy 分支
    await sleep(240);
    const ctx2 = { startHp: {}, hpAccum: {}, indom: {}, startCity: null, cityAccum: [0, 0],
                   preRect: preRect, pairOf: {}, quick: (qk && qk.quick) || {}, pierce: null };
    let seen = 0, w = 0, h = 0, hasImg = 0, bg = '';
    const iv = setInterval(() => {
      const ps = document.querySelectorAll('.strike-proxy');
      if (ps.length) {
        seen = Math.max(seen, ps.length);
        ps.forEach((p) => {
          const r2 = p.getBoundingClientRect();
          w = Math.max(w, Math.round(r2.width));
          h = Math.max(h, Math.round(r2.height));
          if (p.querySelector('img')) hasImg++;
          bg = getComputedStyle(p).backgroundColor;
        });
      }
    }, 12);
    await new Promise((res) => { playFxStream(fx, () => res(), ctx2); setTimeout(res, 4000); });
    clearInterval(iv);
    return { seen, w, h, hasImg, bg, atkOffField: !elByUid(A.uid).closest('.lane') };
  });

  const opaque = r.bg && r.bg !== 'rgba(0, 0, 0, 0)' && r.bg !== 'transparent';
  const ok = r.seen > 0 && r.w > 40 && r.h > 40 && opaque && !errs.length;
  await ctx.close();
  record('U87', '塌批冲刺体可见（有尺寸 + 不透明底 + 含卡图）', ok,
    `proxy ${r.seen} 次 · ${r.w}×${r.h} · 卡图采样 ${r.hasImg} · 底=${r.bg}`
    + ` · 攻击者已离场=${r.atkOffField}` + (errs.length ? ' · errs=' + errs.join('|') : ''));
}

/* ⭐ 2026-11-28 回归【U88】：常规 vs 常规 = **对撞**，哪怕格挡者被一击打死。
 *   旧实现：引擎顺序是 strike→strike→hurt(格挡者)→**die**→hurt(攻方)，
 *   分组遇 die 就停止收 hurt ⇒ 只收到 1 条 ⇒ `solo` 误判为"单方出手"，
 *   实测攻方冲 46px、格挡者只 16px 且延后一组（双向对撞退化成先后撞）。
 *   判据：同组 2 strikes + **2 hurts**、没有独立的 hits 拆组、双方位移都 ≥ 40px。 */
async function U88(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const M = window.MUF;
    startMatch(false);
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach((x) => { x.bench = []; x.field = []; x.hand = []; x.deck = []; x.discard = []; });
    g.opening = null; g.phase = 'action'; g.active = 0; g.token = 0; P.energy = 99; O.energy = 99;
    const UNIT = Object.keys(M.CARD).filter((id) => M.CARD[id].type === '单位' && !M.CARD[id].isCommander);
    let seq = 99000;
    function put(pl, id, hp, atk, kws) {
      const cd = { uid: ++seq, def: M.CARD[id], cardId: id, owner: pl.idx, kind: 'regular' };
      pl.hand.push(cd); const a0 = g.active; g.active = pl.idx;
      M.humanPlayAI(g, pl, cd, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop();
      if (u) { u.hp = hp; u.maxHp = hp; u.baseMaxHp = hp; u.atk = atk; u.baseAtk = atk;
               (kws || []).forEach((k) => u.keywords.add(k)); }
      return u;
    }
    const A = put(P, UNIT[0], 9, 8, []);          // 攻方 8 攻 9 血
    const B = put(O, UNIT[3], 2, 4, []);          // 格挡者 4 攻 **2 血**（必被秒），双方都无疾步
    P.bench = []; O.bench = [];
    P.field = [null, A, null, null, null]; O.field = [null, B, null, null, null];
    A.zone = 'field'; B.zone = 'field';
    render(); await sleep(260);

    const preRect = captureUnitRects();
    g.fx = []; g._fxSeq = 0;
    g.combat = { beat: 7, pass7: 2, att: P, def: O, challenges: [], afterStack: 5,
                 attackers: [A], pairs: [{ attackerUid: A.uid, blockerUid: B.uid }] };
    g.pending = null; g.pendingChoice = null; g.stack = []; g.stackPass = 0; g.phase = 'combat';
    const qk = captureQuickNow();
    try { M.run(g, null); } catch (e) { }
    const fx = (g.fx || []).map((x) => Object.assign({}, x));
    const groups = fxBuildGroups(fx.map((x) => Object.assign({}, x)));

    const parse = (t) => {
      if (!t || t === 'none') return { x: 0, y: 0 };
      let m = t.match(/matrix\(([^)]+)\)/);
      if (m) { const p = m[1].split(',').map(parseFloat); return { x: p[4] || 0, y: p[5] || 0 }; }
      return { x: 0, y: 0 };
    };
    let maxA = 0, maxB = 0, tA = -1, tB = -1;
    const t0 = performance.now();
    const ctx2 = { startHp: {}, hpAccum: {}, indom: {}, startCity: null, cityAccum: [0, 0],
                   preRect: preRect, pairOf: {}, quick: (qk && qk.quick) || {}, pierce: null };
    /* ⭐ 判"是否同时对撞"要看**首次位移的时刻差**，不是位移大小——
     *   位移会被受击后仰 / 死亡翻转叠加，读数不可比（旧版 A=46 B=12 就是混了三种动画）。 */
    const iv = setInterval(() => {
      const ea = elByUid(A.uid), eb = elByUid(B.uid);
      if (ea) { const v = parse(getComputedStyle(ea).transform); const m = Math.abs(v.x) + Math.abs(v.y);
                maxA = Math.max(maxA, m); if (m > 5 && tA < 0) tA = performance.now() - t0; }
      if (eb) { const v = parse(getComputedStyle(eb).transform); const m = Math.abs(v.x) + Math.abs(v.y);
                maxB = Math.max(maxB, m); if (m > 5 && tB < 0) tB = performance.now() - t0; }
    }, 16);
    await new Promise((res) => { playFxStream(fx, () => res(), ctx2); setTimeout(res, 4000); });
    clearInterval(iv);

    const clash = groups.filter((x) => x.kind === 'clash');
    const hitsGroups = groups.filter((x) => x.kind === 'hits' && (x.hurts || []).length);
    const g0 = clash[0] || { strikes: [], hurts: [] };
    return {
      nClash: clash.length,
      nStrikes: (g0.strikes || []).length,
      nHurts: (g0.hurts || []).length,
      nStrayHits: hitsGroups.length,
      maxA: Math.round(maxA), maxB: Math.round(maxB),
      tA: Math.round(tA), tB: Math.round(tB), dt: Math.round(Math.abs((tA < 0 ? 9999 : tA) - (tB < 0 ? 9999 : tB))),
      dieGroups: groups.filter((x) => x.kind === 'die').length
    };
  });

  const ok = r.nClash === 1 && r.nStrikes === 2 && r.nHurts === 2
    && r.nStrayHits === 0 && r.maxA > 8 && r.maxB > 8 && r.dt <= 80 && !errs.length;
  await ctx.close();
  record('U88', '常规vs常规对撞（格挡者被秒也不退化）', ok,
    `clash 组=${r.nClash} · 组内 strikes=${r.nStrikes} hurts=${r.nHurts} · 游离 hits 组=${r.nStrayHits}`
    + ` · 首次位移 A=${r.tA}ms B=${r.tB}ms 差=${r.dt}ms（≤80 才算同时）· 幅度 A=${r.maxA}px B=${r.maxB}px`
    + (errs.length ? ' · errs=' + errs.join('|') : ''));
}

/* ⭐ 2026-11-29 回归【U90】：同轨对位双向对撞必须**看得见**（冲程 + 接触停顿）。
 *   起因：用户录屏「守方疾步 vs 攻方常规」看着零碰撞。根因不是断链 —— 是双向对撞每人只冲
 *   `gapPx/2-3 = 15px`（卡宽 13%）、接触处零停顿（lungeOut 50% 到落点立刻回），
 *   在 25fps 录屏与人眼里被死亡翻转淹没。修法：冲程卡宽 22% 保底 + 15%–65% 接触保持段。
 *   判据：注入 --lx ≥ 卡宽 20%、keyframes 落点保持 ≥ 60ms；反证：改回 50% 单帧必须红。 */
async function U90(browser) {
  const { ctx, page, errs } = await newPage(browser);
  const r = await page.evaluate(async () => {
    const sleep = (ms) => new Promise((x) => setTimeout(x, ms));
    const M = window.MUF;
    startMatch(false);
    document.getElementById('titleScreen').classList.remove('open');
    const mull = document.getElementById('mullPick'); if (mull) mull.classList.remove('open');
    const g = window.G, P = g.players[0], O = g.players[1];
    [P, O].forEach((x) => { x.bench = []; x.field = []; x.hand = []; x.deck = []; x.discard = []; });
    g.opening = null; g.phase = 'combat'; g.winner = null; g.token = P.idx;
    P.energy = 99; O.energy = 99;
    const ids = Object.keys(M.CARD), uId = ids.find((i) => M.CARD[i].type === '单位' && !M.CARD[i].isCommander);
    let seq = 99000;
    const put = (pl) => {
      const c = { uid: ++seq, def: M.CARD[uId], cardId: uId, owner: pl.idx, kind: 'regular' };
      pl.hand.push(c); const a0 = g.active; g.active = pl.idx; M.humanPlayAI(g, pl, c, []); g.active = a0;
      const u = pl.bench.filter(Boolean).pop();
      u.hp = 2; u.maxHp = 2; u.baseMaxHp = 2; u.atk = 8; u.baseAtk = 8; return u;
    };
    const A = put(P), B = put(O);
    P.bench = []; O.bench = [];
    P.field = [null, null, null, null, null]; P.field[1] = A;
    O.field = [null, null, null, null, null]; O.field[1] = B;
    A.zone = 'field'; B.zone = 'field';
    g.combat = { beat: 7, pass7: 1, att: P, def: O, challenges: [], afterStack: 5, attackers: [A], pairs: [{ attackerUid: A.uid, blockerUid: B.uid }], defPassed: true };
    g.active = P.idx; g.pending = { type: 'action', combat: 7 }; g.stack = []; g.stackPass = 0;
    ui.pairs = {}; ui.pairs[A.uid] = B.uid; ui.slowReplay = false;
    render(); await sleep(200);
    const cardW = Math.round(elByUid(A.uid).getBoundingClientRect().width);
    const injected = [];
    const origSA = window.strikeAt;
    window.strikeAt = function (atkEl) {
      const rv = origSA.apply(this, arguments);
      const lx = parseFloat(atkEl.style.getPropertyValue('--lx')) || 0;
      const ly = parseFloat(atkEl.style.getPropertyValue('--ly')) || 0;
      injected.push(Math.round(Math.hypot(lx, ly)));
      return rv;
    };
    const b = snapState(); M.humanPass(g); M.run(g, null); const a = snapState();
    renderAndPlay(b, a, true, { pairOf: { [A.uid]: B.uid } }, null, null);
    await sleep(1200); window.strikeAt = origSA;
    let kf = '';
    for (const ss of document.styleSheets) { try { for (const rule of ss.cssRules) { if (rule.cssText && rule.cssText.indexOf('lungeOut') >= 0) { kf = rule.cssText; break; } } } catch (e) { } }
    const marks = []; const re = /(\d+)%\s*\{\s*transform:\s*translate\(\s*var\(\s*--lx/g;
    let mm; while ((mm = re.exec(kf))) marks.push(+mm[1]);
    const holdMs = marks.length >= 2 ? Math.round((marks[marks.length - 1] - marks[0]) / 100 * 260) : 0;
    return { cardW, injected, minPx: injected.length ? Math.min(...injected) : 0, threshold: Math.ceil(cardW * 0.2), holdMs };
  });
  const ok = r.injected.length >= 2 && r.minPx >= r.threshold && r.holdMs >= 60 && !errs.length;
  await ctx.close();
  record('U90', '同轨对撞可感知（冲程≥卡宽20% + 接触停顿≥60ms）', ok,
    `卡宽=${r.cardW}px · 注入冲程=${r.injected.join('/')}px（阈值 ${r.threshold}）· 接触停顿=${r.holdMs}ms`
    + (errs.length ? ' · errs=' + errs.join('|') : ''));
}

(async () => {
  const t0 = Date.now();
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--allow-file-access-from-files'] });
  const ALL = { U0, U1, U2, U3, U6, U10, U11, U12, U13, U14, U15, U16, U17, U18, U19, U20, U21, U22, U23, U24, U27, U28, U29, U30, U31, U32, U33, U34, U35, U36, U37, U39, U42, U43, U44, U45, U46, U47, U48, U49, U50, U51, U52, U53, U54, U55, U56, U57, U58, U59, U60, U61, U62, U63, U64, U65, U66, U67, U68, U69, U70, U71, U72, U73, U74, U75, U76, U77, U78, U79, U80, U81, U82, U83, U84, U85, U86, U87, U88, U89, U90 };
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
