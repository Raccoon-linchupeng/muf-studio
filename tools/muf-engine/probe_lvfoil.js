/* 统帅卡面「箔面」动效探针（2026-11-02）
 * ---------------------------------------------------------------------------
 * 判据（每一条都在**真实浏览器**里读 computedStyle，不看 class 名就算过）：
 *   ① Lv1 统帅卡：**一个 .cf 层都不许有**（承诺卡面与升级前完全一致，Δ明度 = 0）
 *   ② Lv2：有 .cf[data-lv=2]，动画 cfBreathe 在跑，opacity > 0，且 ::after 关着（单扫光）
 *   ③ Lv3：有 .cf[data-lv=3]，cfBreathe 在跑，mix-blend-mode = screen，有 inset 描金框，::after 打开（双扫光）
 *   ④ 层真的铺满卡面（inset 全 0 且尺寸等于容器）——防止"有元素但没定位"这种假绿
 *   ⑤ **四阵营真的细分了**：不只颜色不同，扫光周期 / 倾角 / 宽度也必须不同
 *        （断言 computed animation-duration 与 --cf-sk / --cf-wd 互不相等，
 *          防止「只换色」冒充细分 —— 变量写了但 calc 没生效是典型假绿）
 *   ⑥ 非常规/无等级单位：没有 .cf
 *   ⑦ prefers-reduced-motion: reduce → .cf 不显示
 *   ⑧ ⭐ 反证：故意造一个"坏 .cf"（去掉 class），同一套检测函数必须判它不合格
 *        —— 这条保证 ①–④ 不是永真断言。
 *
 * 用法：node probe_lvfoil.js
 *   ⚠️ 需要 NODE_PATH 指向 workspace node_modules（playwright-core），见 tools/muf-engine/README。
 * ------------------------------------------------------------------------- */
'use strict';
const path = require('path');
const { chromium } = require('playwright-core');

const DEMO = path.resolve(__dirname, 'demo', 'index.html');
const URL_BASE = 'file:///' + DEMO.replace(/\\/g, '/').replace(/'/g, '%27').replace(/ /g, '%20');

const fails = [];
const chk = (ok, msg, detail) => {
  console.log(`  ${ok ? '✅' : '❌'} ${msg}${detail ? '  —— ' + detail : ''}`);
  if (!ok) fails.push(msg);
};

/* 在页面里判定一个 .cf 是否"真的在工作" —— 检测逻辑只写一次，正例反例共用 */
const FOIL_CHECK = () => {
  window.__foilOK = function (el, wantLv) {
    if (!el) return { ok: false, why: '元素不存在' };
    const cs = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const host = el.parentElement ? el.parentElement.getBoundingClientRect() : { width: 0, height: 0 };
    const pcs = getComputedStyle(el, '::after');
    const out = {
      lv: el.dataset.lv,
      opacity: +cs.opacity,
      anim: cs.animationName,
      blend: cs.mixBlendMode,
      disp: cs.display,
      afterDisp: pcs.display,
      boxShadow: cs.boxShadow,
      w: Math.round(r.width), h: Math.round(r.height),
      hostW: Math.round(host.width), hostH: Math.round(host.height),
    };
    const bad = [];
    if (String(out.lv) !== String(wantLv)) bad.push('data-lv=' + out.lv);
    if (!/cfBreathe/.test(out.anim)) bad.push('无 cfBreathe');
    if (!(out.opacity > 0)) bad.push('opacity=0');
    if (out.blend !== 'screen') bad.push('blend=' + out.blend);
    if (!(out.w >= out.hostW - 2 && out.h >= out.hostH - 2)) bad.push(`未铺满 ${out.w}x${out.h} vs ${out.hostW}x${out.hostH}`);
    if (!/inset/.test(out.boxShadow) && wantLv === 3) bad.push('Lv3 无描金框');
    if (wantLv === 2 && out.afterDisp !== 'none') bad.push('Lv2 不该有第二道扫光');
    if (wantLv === 3 && out.afterDisp === 'none') bad.push('Lv3 应有第二道扫光');
    return { ok: bad.length === 0, why: bad.join(' / '), raw: out };
  };
  return true;
};

(async function main() {
  const browser = await chromium.launch({ channel: 'msedge' });
  const pageErrs = [];
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => pageErrs.push(String(e).slice(0, 200)));
  await page.goto(URL_BASE, { waitUntil: 'load' });
  await page.waitForTimeout(1300);

  await page.evaluate(FOIL_CHECK);

  /* ── 造场景：把统帅推到 Lv3，全程走正规引擎接口 ── */
  const setup = await page.evaluate(() => {
    const M = window.MUF;
    const G = M.newGame({ seed: 41, human: 0, p0: 'MZ', p1: 'CB', p0cmds: ['MC-01', 'MC-02'] });
    G.opening = null; G.phase = 'action'; G.active = 0; G.token = 0; G.attacksLeft = 1;
    const P = G.players[0];
    P.energy = 99; P.hand = []; P.bench = [null, null, null, null, null, null, null];
    window.G = G;
    let n = 900;
    const mk = id => ({ uid: n++, def: M.CMDR[id], cardId: id, owner: 0, kind: 'commander' });

    const c1 = mk('MC-01'); P.hand.push(c1);
    M.humanPlayAI(G, P, c1, []);
    const u = M.cmdUnit(P, 'MC-01');
    return { lv1: u ? u.level : null };
  });
  await page.waitForTimeout(150);
  await page.evaluate(() => window.render());

  /* ── ① Lv1：不许有任何 .cf ── */
  const lv1 = await page.evaluate(() => {
    const host = document.querySelector('#myBench');
    const imgs = host ? host.querySelectorAll('img[data-lv]') : [];
    const foils = host ? host.querySelectorAll('.cf') : [];
    return {
      imgs: imgs.length,
      lv: imgs.length ? imgs[0].dataset.lv : null,
      foils: foils.length,
    };
  });
  chk(setup.lv1 === 1, '① 初始就是 Lv1', 'level=' + setup.lv1);
  chk(lv1.imgs > 0, '① 军营里确实有卡面 <img>', 'count=' + lv1.imgs);
  chk(lv1.foils === 0, '① Lv1 卡面**没有**任何 .cf 层（Δ明度须为 0）', 'foils=' + lv1.foils);

  /* ── 推到 Lv2 / Lv3 ──
   * 本探针只测**卡面渲染**：直接改 u.level 再 render。
   * 升级条件是否满足是规则层的事，归 probe_cmd_upgrade.js 管，不在这里混测。          */
  const up2 = await page.evaluate(() => {
    const M = window.MUF, G = window.G, P = G.players[0];
    const u = M.cmdUnit(P, 'MC-01');
    u.level = 2;
    window.render();
    return u.level;
  });
  await page.waitForTimeout(200);
  const lv2 = await page.evaluate(() => window.__foilOK(document.querySelector('#myBench .cf'), 2));
  chk(up2 === 2, '② 升到 Lv2', 'level=' + up2);
  chk(lv2.ok, '② Lv2 箔面层真的在工作（动画/铺满/单扫光）', lv2.why || '');

  const up3 = await page.evaluate(() => {
    const M = window.MUF, G = window.G, P = G.players[0];
    const u = M.cmdUnit(P, 'MC-01');
    u.level = 3;
    window.render();
    return u.level;
  });
  await page.waitForTimeout(200);
  const lv3 = await page.evaluate(() => window.__foilOK(document.querySelector('#myBench .cf'), 3));
  chk(up3 === 3, '③ 升到 Lv3', 'level=' + up3);
  chk(lv3.ok, '③ Lv3 箔面层四效果全开（含描金框 + 双扫光）', lv3.why || '');
  chk(/inset/.test((lv3.raw && lv3.raw.boxShadow) || ''),
    '③ Lv3 有 inset 描金框', ((lv3.raw && lv3.raw.boxShadow) || '').slice(0, 48));

  /* ── ⑤ 四阵营真的细分了（不只换色） ── */
  const fac = await page.evaluate(() => {
    const out = {};
    ['sd', 'gd', 'cb', 'mz'].forEach((f) => {
      const d = document.createElement('div');
      d.style.cssText = 'position:relative;width:120px;height:160px;overflow:hidden';
      d.innerHTML = window.imgTag({ id: 'MC-01', cardId: 'MC-01', faction: f, level: 3, img: 'x.jpg' });
      document.body.appendChild(d);
      const el = d.querySelector('.cf');
      const cs = getComputedStyle(el);
      const pb = getComputedStyle(el, '::before');
      out[f] = {
        gl: cs.getPropertyValue('--cf-gl').trim(),
        base: cs.getPropertyValue('--cf-base').trim(),
        sk: cs.getPropertyValue('--cf-sk').trim(),
        wd: cs.getPropertyValue('--cf-wd').trim(),
        sweepDur: pb.animationDuration,
        breatheDur: cs.animationDuration,
        foil: (cs.backgroundImage || '').slice(0, 44),
      };
    });
    return out;
  });
  const uniqOf = (k) => new Set(['sd', 'gd', 'cb', 'mz'].map(f => fac[f][k])).size;

  chk(uniqOf('gl') === 4, '⑤ 四阵营四套光色', 'distinct=' + uniqOf('gl'));
  chk(uniqOf('base') === 4, '⑤ 四阵营四档扫光周期',
    'distinct=' + uniqOf('base') + '　赤壁 ' + fac.cb.base + ' / 镜庭 ' + fac.mz.base);
  chk(uniqOf('sk') === 4, '⑤ 四阵营四个扫光倾角',
    'distinct=' + uniqOf('sk') + '　镜庭 ' + fac.mz.sk + '（最平） / 赤壁 ' + fac.cb.sk + '（最陡）');
  chk(uniqOf('wd') === 4, '⑤ 四阵营四个扫光宽度',
    'distinct=' + uniqOf('wd') + '　镜庭 ' + fac.mz.wd + '（最窄） / 赤壁 ' + fac.cb.wd + '（最宽）');
  // ⭐ 最关键：算出来的 animation-duration 必须真的不同 —— 变量写了但 calc 没生效就是假绿
  chk(fac.cb.sweepDur !== fac.mz.sweepDur,
    '⑤ 扫光的【实际时长】真的不同（不是只写了变量）',
    '赤壁 ' + fac.cb.sweepDur + ' vs 镜庭 ' + fac.mz.sweepDur);
  chk(fac.cb.breatheDur !== fac.mz.breatheDur,
    '⑤ 光呼吸的【实际时长】也真的不同',
    '赤壁 ' + fac.cb.breatheDur + ' vs 镜庭 ' + fac.mz.breatheDur);
  chk(fac.gd.foil !== fac.mz.foil, '⑤ 箔纹材质不同（密度 / 光位）', '');

  /* ── ⑥ 无等级单位没有箔面 ── */
  const plain = await page.evaluate(() => {
    const h = window.imgTag({ id: 'MZ-01', cardId: 'MZ-01', faction: 'mz', level: 1, img: 'x.jpg' });
    return { hasCf: /class="cf/.test(h), html: h.slice(0, 90) };
  });
  chk(!plain.hasCf, '⑥ 常规单位（无等级）不挂箔面', plain.hasCf ? plain.html : '');

  /* ── ⑧ 反证：故意造坏一个 .cf，同一套检测必须判它不合格 ── */
  const control = await page.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:relative;width:120px;height:160px;overflow:hidden';
    d.innerHTML = window.imgTag({ id: 'MC-01', cardId: 'MC-01', faction: 'mz', level: 3, img: 'x.jpg' });
    document.body.appendChild(d);
    const el = d.querySelector('.cf');
    el.className = 'BROKEN';          // 把 class 摘掉 —— 样式全部失效
    return window.__foilOK(el, 3);
  });
  chk(!control.ok, '⑧ 反证：class 被摘掉的坏层被检测判为不合格', control.why);

  chk(pageErrs.length === 0, '页面无 JS 异常', pageErrs.slice(0, 2).join(' | '));
  await ctx.close();

  /* ── ⑦ prefers-reduced-motion ── */
  const ctx2 = await browser.newContext({ viewport: { width: 1440, height: 900 }, reducedMotion: 'reduce' });
  const p2 = await ctx2.newPage();
  await p2.goto(URL_BASE, { waitUntil: 'load' });
  await p2.waitForTimeout(1200);
  const rm = await p2.evaluate(() => {
    const d = document.createElement('div');
    d.style.cssText = 'position:relative;width:120px;height:160px;overflow:hidden';
    d.innerHTML = window.imgTag({ id: 'MC-01', cardId: 'MC-01', faction: 'mz', level: 3, img: 'x.jpg' });
    document.body.appendChild(d);
    return getComputedStyle(d.querySelector('.cf')).display;
  });
  chk(rm === 'none', '⑦ 系统开了"减弱动态"→ 箔面不显示', 'display=' + rm);
  await ctx2.close();

  await browser.close();

  console.log('');
  if (fails.length) {
    console.log(`❌ 失败 ${fails.length} 条：`);
    fails.forEach(f => console.log('   · ' + f));
    process.exit(1);
  }
  console.log('✅ 全部通过');
})();
