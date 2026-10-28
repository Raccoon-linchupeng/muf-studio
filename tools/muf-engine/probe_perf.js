/* ============================================================================
 * probe_perf.js —— 演出层「余量」实测探针（2026-10-29）
 * ----------------------------------------------------------------------------
 * 回答一个问题：现行 Web 实现还能往里加多少演出？用两个通道分别量：
 *
 *   A 通道 · jsdom（无需浏览器）：HTML 体积构成 + 冷启动 + render 开销
 *           ⚠️ jsdom 无布局/合成，且 DOM 实现比浏览器慢 ⇒ 只能当结构性下限
 *   B 通道 · 真机 Edge（playwright-core + channel:'msedge'，不下载 chromium）：
 *           真实浏览器的 render 耗时、DOM 重建规模、加载指标、以及
 *           **演出播放期间的真实掉帧率**
 *
 * 跑法：
 *   node tools/muf-engine/probe_perf.js            # 两个通道都跑
 *   node tools/muf-engine/probe_perf.js --jsdom    # 只跑 A
 * ========================================================================== */
'use strict';
const fs = require('fs');
const path = require('path');
const { JSDOM, VirtualConsole } = require('./jsdom_loader');

const HTML = process.env.MUF_HTML || path.join(__dirname, '..', '..', 'dist', 'index.html');
const onlyJsdom = process.argv.includes('--jsdom');
const mb = n => (n / 1048576).toFixed(2) + ' MB';
const out = [];

/* ---------- A-① 体积构成（纯字符串，不启 jsdom） ---------- */
function volume() {
  const html = fs.readFileSync(HTML, 'utf8');
  const total = Buffer.byteLength(html, 'utf8');
  const sum = re => { let m, s = 0, n = 0; const r = new RegExp(re, 'g');
    while ((m = r.exec(html))) { s += m[0].length; n++; } return { bytes: s, count: n }; };
  const audio = sum('data:audio/[A-Za-z0-9+.-]+;base64,[A-Za-z0-9+/=]+');
  const image = sum('data:image/[A-Za-z0-9+.-]+;base64,[A-Za-z0-9+/=]+');
  const scriptRaw = sum('<script>[\\s\\S]*?</script>');
  const style = sum('<style>[\\s\\S]*?</style>');
  // 媒体既在 <script> 里（ART 表 / bgm_v1.js），也在 <style>/<img> 里 ⇒ 先算脚本内嵌了多少
  const mediaRe = /data:(?:audio|image)\/[A-Za-z0-9+.-]+;base64,[A-Za-z0-9+/=]+/g;
  let inScript = 0, mm;
  const sr = /<script>[\s\S]*?<\/script>/g;
  while ((mm = sr.exec(html))) {
    const blk = mm[0]; const r2 = new RegExp(mediaRe.source, 'g'); let m2;
    while ((m2 = r2.exec(blk))) inScript += m2[0].length;
  }
  const code = { bytes: scriptRaw.bytes - inScript, count: scriptRaw.count };
  const shell = total - scriptRaw.bytes - style.bytes;
  return { total, audio, image, code, style, shell, html, inScript };
}
function printVolume(v) {
  out.push('=== ① 单文件体积构成 ===  总计 ' + mb(v.total));
  [['内联美术', v.image], ['内联音频', v.audio], ['代码(脚本去内嵌媒体)', v.code],
   ['样式', v.style], ['HTML 外壳', { bytes: v.shell, count: 0 }]]
    .forEach(([k, x]) => out.push('  ' + k + ' '.repeat(Math.max(1, 17 - k.length)) +
      mb(x.bytes).padStart(9) + '  ' + (x.bytes / v.total * 100).toFixed(1).padStart(5) + '%' +
      (x.count ? '  ×' + x.count : '')));
}

/* ---------- A-②③ jsdom 通道 ---------- */
function jsdomRun(html) {
  const vc = new VirtualConsole(); const errs = [];
  vc.on('jsdomError', e => errs.push(String(e.message || e)));
  const t0 = process.hrtime.bigint();
  const dom = new JSDOM(html, { runScripts: 'dangerously', pretendToBeVisual: true,
    url: 'file://' + HTML.replace(/\\/g, '/') + '?play=1', virtualConsole: vc });
  const bootMs = Number(process.hrtime.bigint() - t0) / 1e6;
  const w = dom.window, d = w.document;
  out.push('\n=== ② 冷启动（jsdom：解析 + 执行内联脚本）===');
  out.push('  ' + bootMs.toFixed(0) + ' ms');
  out.push('  同屏节点总数: ' + d.querySelectorAll('*').length);
  out.push('  全局就绪: MUF=' + !!w.MUF + ' render=' + typeof w.render);
  if (typeof w.render !== 'function') { out.push('  ⚠️ 拿不到 window.render'); return; }
  // 用「节点身份标记」量重建规模：render 前打标，render 后统计没标的 = 新建的
  const churn = () => {
    const mk = Symbol('m');
    d.querySelectorAll('*').forEach(n => { n.__m = mk; });
    w.render();
    let fresh = 0, all = 0;
    d.querySelectorAll('*').forEach(n => { all++; if (n.__m !== mk) fresh++; });
    return { fresh, all };
  };
  churn();
  const t1 = process.hrtime.bigint();
  for (let i = 0; i < 20; i++) w.render();
  const per = Number(process.hrtime.bigint() - t1) / 1e6 / 20;
  const c = churn();
  out.push('\n=== ③ jsdom 下的 render 开销（20 次均值）===');
  out.push('  JS 耗时        : ' + per.toFixed(2) + ' ms   ⚠️ jsdom 的 DOM 比浏览器慢数倍，仅作下限');
  out.push('  每次重建的节点 : ' + c.fresh + ' / ' + c.all + '  (' + (c.fresh / c.all * 100).toFixed(0) + '%)');
  if (errs.length) out.push('  ⚠️ 运行时错误: ' + errs.slice(0, 2).join(' | '));
}

/* ---------- B 真机 Edge 通道 ---------- */
async function browserRun() {
  let chromium;
  try { ({ chromium } = require('playwright-core')); }
  catch (e) { out.push('\n=== 真机通道跳过 ===  找不到 playwright-core'); return; }
  let browser;
  try {
    browser = await chromium.launch({ channel: 'msedge', headless: true,
      args: ['--allow-file-access-from-files', '--force-device-scale-factor=1'] });
  } catch (e) { out.push('\n=== 真机通道跳过 ===  Edge 启动失败: ' + e.message.split('\n')[0]); return; }
  const page = await browser.newPage({ viewport: { width: 1600, height: 900 } });
  const t0 = Date.now();
  await page.goto('file://' + HTML.replace(/\\/g, '/') + '?play=1', { waitUntil: 'load' });
  const loadMs = Date.now() - t0;

  const m = await page.evaluate(async () => {
    const R = {};
    R.dcl = performance.timing.domContentLoadedEventEnd - performance.timing.navigationStart;
    R.load = performance.timing.loadEventEnd - performance.timing.navigationStart;
    R.nodes = document.querySelectorAll('*').length;
    if (typeof window.render !== 'function') { R.err = 'no render'; return R; }
    const churn = () => {
      document.querySelectorAll('*').forEach(n => { n.setAttribute('data-m', 'x'); });
      window.render();
      let fresh = 0, all = 0;
      document.querySelectorAll('*').forEach(n => { all++; if (n.getAttribute('data-m') !== 'x') fresh++; });
      return { fresh, all };
    };
    churn();
    const t1 = performance.now();
    for (let i = 0; i < 50; i++) window.render();
    R.renderMs = (performance.now() - t1) / 50;
    const c = churn();
    R.fresh = c.fresh; R.all = c.all;
    // 演出播放期间的真实帧间隔：连续触发 4 次推进，看是否每次都掉帧
    const frames = []; let running = true;
    const tick = t => { frames.push(t); if (running) requestAnimationFrame(tick); };
    requestAnimationFrame(tick);
    const marks = [];
    for (let k = 0; k < 4; k++) {
      const tA = performance.now();
      try { if (typeof window.advance === 'function') window.advance(null, 0); } catch (e) { }
      marks.push(performance.now() - tA);          // 单次推进的同步耗时
      await new Promise(r => setTimeout(r, 400));
    }
    await new Promise(r => setTimeout(r, 600));
    running = false;
    R.advanceMs = marks;
    const gaps = [];
    for (let i = 1; i < frames.length; i++) gaps.push(frames[i] - frames[i - 1]);
    gaps.sort((a, b) => a - b);
    R.frames = frames.length;
    R.medianGap = gaps[Math.floor(gaps.length / 2)] || 0;
    R.p95Gap = gaps[Math.floor(gaps.length * 0.95)] || 0;
    R.maxGap = gaps[gaps.length - 1] || 0;
    R.janky = gaps.filter(g => g > 33).length;
    R.jankPct = gaps.length ? R.janky / gaps.length * 100 : 0;
    R.topGaps = gaps.slice(-6).map(g => +g.toFixed(1));   // 最长的 6 个间隔
    return R;
  });

  out.push('\n=== ④ 真机 Edge（1600×900 · headless）===');
  out.push('  文件到 load      : ' + loadMs + ' ms');
  out.push('  DOMContentLoaded : ' + m.dcl + ' ms    load: ' + m.load + ' ms');
  out.push('  同屏节点         : ' + m.nodes);
  if (m.err) { out.push('  ⚠️ ' + m.err); await browser.close(); return; }
  out.push('  render 耗时      : ' + m.renderMs.toFixed(2) + ' ms  （50 次均值，含样式计算）');
  out.push('  每次重建节点     : ' + m.fresh + ' / ' + m.all + '  (' + (m.fresh / m.all * 100).toFixed(0) + '%)');
  out.push('  演出播放 1.5s 内 : ' + m.frames + ' 帧 · 中位帧距 ' + m.medianGap.toFixed(1) +
    'ms · p95 ' + m.p95Gap.toFixed(1) + 'ms · 最长 ' + m.maxGap.toFixed(1) + 'ms');
  out.push('  掉帧(>33ms)      : ' + m.janky + ' 帧 / ' + m.jankPct.toFixed(1) + '%');
  out.push('  最长 6 个帧间隔  : ' + (m.topGaps || []).join(' / ') + ' ms');
  out.push('  4 次推进各自耗时 : ' + (m.advanceMs || []).map(x => x.toFixed(1)).join(' / ') + ' ms');
  out.push('  单帧预算占用     : render 吃掉 ' + (m.renderMs / 16.7 * 100).toFixed(1) + '%（16.7ms 基准）');
  await browser.close();
}

(async () => {
  const v = volume();
  printVolume(v);
  jsdomRun(v.html);
  if (!onlyJsdom) await browserRun();
  console.log(out.join('\n'));
})();
