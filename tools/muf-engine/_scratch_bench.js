/* 临时排查脚本：军营单位受伤飘字是否真的可见（改前基准 + 对照组） */
const path = require('path');
const { chromium } = require('playwright-core');
const DEMO = path.resolve(__dirname, 'demo', 'index.html');
const URL = 'file:///' + DEMO.replace(/\\/g, '/').replace(/'/g, '%27').replace(/ /g, '%20');

/* 判据 = 玩家真的看得见这个数字：
 *   ① 自身矩形里 5×5 采样，有多少点的**最顶层绘制元素**是这个飘字
 *      （命中测试顺序 = 绘制顺序 ⇒ 同时覆盖"被 overflow 裁掉"与"被别的东西压住"）
 *   ② 取样帧 opacity ≥ 0.5（否则只是淡入淡出的某一帧，不算被读到）
 *   ⚠️ .dmgnum 原生 pointer-events:none ⇒ 取样期间临时置 auto，取完立刻还原（不影响绘制）
 */
const MEASURE = () => {
  return Array.from(document.querySelectorAll('.dmgnum')).map(d => {
    const r = d.getBoundingClientRect();
    if (r.width < 1 || r.height < 1) return { txt: d.textContent, frac: 0, opacity: 0, note: 'zero-size' };
    const keep = d.style.pointerEvents;
    d.style.pointerEvents = 'auto';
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
          const k = t ? t.tagName + '.' + String(t.className).slice(0, 22) : '(被裁/出屏)';
          blockers[k] = (blockers[k] || 0) + 1;
        }
      }
    }
    d.style.pointerEvents = keep;
    return {
      txt: d.textContent, cls: d.className,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      host: d.parentElement ? (d.parentElement.id || String(d.parentElement.className)) : '(none)',
      frac: total ? +(hit / total).toFixed(2) : 0,
      opacity: +getComputedStyle(d).opacity,
      blockers: Object.keys(blockers).slice(0, 2).map(k => k + '×' + blockers[k]).join(' | ')
    };
  });
};

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('PAGEERR', String(e).slice(0, 200)));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(1400);

  // 真实路径开局：开始 → VS → 确认 → 保留起手 → 选统帅
  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(600);
  await page.waitForTimeout(500);
  await page.evaluate(() => { const b = document.getElementById('vsGo'); if (b) b.click(); });
  await page.waitForTimeout(1400);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  // 真实路径出牌到军营：点手牌 → 点军营格
  const played = await page.evaluate(() => {
    const G2 = window.G, p0 = G2.players[0], M = window.MUF;
    p0.energyCap = 9; p0.energy = 9; render();
    const c = p0.hand.find(x => x.def.type === '单位' && M.whyNot(G2, p0, x) === null);
    if (!c) return { ok: false, why: (p0.hand || []).map(x => (x.def || {}).name + ':' + M.whyNot(G2, p0, x)) };
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === c.uid);
    if (!el) return { ok: false, why: 'hand dom not found' };
    el.click();
    return { ok: true, name: c.def.name };
  });
  await page.waitForTimeout(400);
  await page.evaluate(() => { const n = document.querySelector('#myBench .niche'); if (n) n.click(); });
  await page.waitForTimeout(700);
  console.log('出牌：', JSON.stringify(played));

  const benchInfo = await page.evaluate(() => {
    const u = (G.players[0].bench || []).filter(Boolean)[0];
    return { n: (G.players[0].bench || []).filter(Boolean).length, uid: u ? u.uid : null, name: u ? u.name : null };
  });
  console.log('军营：', JSON.stringify(benchInfo));
  if (!benchInfo.uid) { await ctx.close(); await browser.close(); return; }

  const sample = async (label) => {
    const curve = [];
    let peak = 0;
    for (let i = 0; i < 17; i++) {
      const s = await page.evaluate(MEASURE);
      peak = Math.max(peak, s.length);
      s.forEach(m => curve.push({ t: i * 60, frac: m.frac, op: +m.opacity.toFixed(2), y: m.rect.y, blk: m.blockers }));
      await page.waitForTimeout(60);
    }
    console.log(`  [${label}] 节点峰值=${peak}`);
    curve.forEach(c => console.log(`     t=${c.t}ms y=${c.y} frac=${c.frac} opacity=${c.op} blockedBy=${c.blk || '-'}`));
    return curve;
  };

  await page.evaluate((uid) => {
    const p = G.players[0];
    const u = (p.bench || []).filter(Boolean).filter(x => x.uid === uid)[0];
    oneEvent({ t: 'hurt', uid: uid, n: 2, owner: u.owner, name: u.name });
  }, benchInfo.uid);
  console.log('几何参照:', JSON.stringify(await page.evaluate(() => {
    const n = document.querySelector('#myBench .niche');
    const r = n.getBoundingClientRect();
    const cs = getComputedStyle(n);
    return { nicheTop: Math.round(r.top), nicheBottom: Math.round(r.bottom), overflow: cs.overflow, pos: cs.position };
  })));
  const b1 = await sample('军营 hurt');

  await page.waitForTimeout(300);
  await page.evaluate(() => { oneEvent({ t: 'city', idx: 0, n: 3 }); });
  const b2 = await sample('城池 hurt（对照）');

  const avgWorstTail = (c) => { const t = c.filter(x => x.op >= 0.5); return t.length ? t.reduce((a, b) => Math.min(a, b.frac), 1) : -1; };
  console.log('\n=== 改前基准 ===');
  console.log('军营：opacity≥0.5 期间的最低可见度 =', avgWorstTail(b1));
  console.log('城池：opacity≥0.5 期间的最低可见度 =', avgWorstTail(b2));

  await ctx.close();
  await browser.close();
})();
