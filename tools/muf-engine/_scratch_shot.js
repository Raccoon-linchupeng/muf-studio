/* 临时排查脚本：抓取「军营单位受伤」那一刻的画面，肉眼确认飘字位置 */
const path = require('path');
const { chromium } = require('playwright-core');
const TARGET = process.argv[2] === 'dist'
  ? path.resolve(__dirname, '..', '..', 'dist', 'index.html')
  : path.resolve(__dirname, 'demo', 'index.html');
const URL = 'file:///' + TARGET.replace(/\\/g, '/').replace(/ /g, '%20');

(async () => {
  const browser = await chromium.launch({ channel: 'msedge', headless: true, args: ['--allow-file-access-from-files'] });
  const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
  const page = await ctx.newPage();
  page.on('pageerror', e => console.log('ERR', String(e).slice(0, 160)));
  await page.goto(URL, { waitUntil: 'load' });
  await page.waitForTimeout(1500);

  await page.evaluate(() => document.getElementById('menuStart').click());
  await page.waitForTimeout(700);
  await page.evaluate(() => { const t = document.querySelectorAll('#vsTiles .vs-tile')[0]; if (t) (t.onclick ? t.onclick({ preventDefault() { }, stopPropagation() { } }) : t.click()); });
  await page.waitForTimeout(400);
  await page.evaluate(() => document.getElementById('vsGo').click());
  await page.waitForTimeout(1500);
  await page.evaluate(() => { const k = document.getElementById('opk'); if (k) k.click(); });
  await page.waitForTimeout(1000);
  await page.evaluate(() => { const c = document.querySelector('#pkRow .pk-card'); if (c) c.click(); const ok = document.getElementById('pkOk'); if (ok) ok.click(); });
  await page.waitForTimeout(1200);

  // 塞 3 个单位进军营，便于同时看多个飘字
  await page.evaluate(() => {
    const p0 = G.players[0], M = window.MUF;
    p0.energyCap = 9; p0.energy = 9;
    const units = p0.hand.filter(x => x.def.type === '单位').slice(0, 3);
    if (!units.length) return;
    const el = Array.from(document.querySelectorAll('#hand .hc')).find(e => +e.getAttribute('data-uid') === units[0].uid);
    if (el) el.click();
  });
  await page.waitForTimeout(350);
  await page.evaluate(() => { const f = Array.from(document.querySelectorAll('#myBench .niche')).find(x => !x.querySelector('.cc')); if (f) f.click(); });
  await page.waitForTimeout(900);

  const uid = await page.evaluate(() => { const u = (G.players[0].bench || []).filter(Boolean)[0]; return u ? u.uid : null; });
  if (!uid) { console.log('军营没单位，放弃'); await ctx.close(); await browser.close(); return; }
  await page.evaluate((u) => {
    const p = G.players[0];
    const t = (p.bench || []).filter(Boolean).filter(x => x.uid === u)[0];
    oneEvent({ t: 'hurt', uid: u, n: 5, owner: t.owner, name: t.name });
  }, uid);
  await page.waitForTimeout(200);
  await page.screenshot({ path: path.resolve(__dirname, '..', '..', '过程记录', 'shot-军营伤害飘字-改后.png') });
  console.log('截图已存 过程记录/shot-军营伤害飘字-改后.png');
  await ctx.close();
  await browser.close();
})();
