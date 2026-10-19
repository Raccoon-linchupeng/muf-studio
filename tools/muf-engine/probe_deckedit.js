/* P2 · 卡组编辑器（四步向导）回归探针
 * 判据：
 *   ① 卡组配置 → 新建 → 打开编辑器，第 1 步「下一步」禁用
 *   ② 选主城邦后右栏出现国都与 3 位统帅；可进入第 2 步
 *   ③ 槽 1 只能选主城邦（可选 3）；槽 2 可选 12；选了外邦后槽 3 只剩 6
 *   ④ 统帅详情有 Lv1/Lv2/Lv3 三段
 *   ⑤ 第 3 步卡池只含已开启城邦；自动补满 = 30；第 4 步合法
 *   ⑥ 保存后列表 9 套、提示「已保存」
 *   ⑦ 全程 0 页面错误
 * 用法：node probe_deckedit.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 160)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(800);
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };
  const click = el => { if (!el) return; if (el.onclick) el.onclick({ preventDefault() { }, stopPropagation() { }, target: el }); else el.click(); };

  click(d.getElementById('menuDecks'));
  await wait(80);
  click(d.getElementById('dkNew'));
  await wait(80);
  const scr = d.getElementById('editScreen');
  chk(!!scr && scr.classList.contains('open'), '「新建卡组」打开编辑器');
  chk(d.querySelectorAll('.ed-city').length === 4, '第 1 步有 4 张城邦卡');
  chk(d.getElementById('edNext').disabled === true, '未选城邦时「下一步」禁用');

  click(d.querySelectorAll('.ed-city')[2]);          // 赤壁
  await wait(50);
  const side1 = d.querySelector('#edSide h4');
  chk(!!side1 && side1.textContent === '赤壁', '右栏显示所选国都（' + (side1 && side1.textContent) + '）');
  chk(d.querySelectorAll('#edSide .lv').length === 3, '右栏列出 3 位统帅的 Lv1');
  const arms = [...d.querySelectorAll('#edSide .ed-arm')];
  chk(arms.length === 3, '右栏列出本城 3 项军备（' + arms.length + '）');
  chk(arms.every(a => ((a.querySelector('.eff') || {}).textContent || '').trim().length > 2),
    '军备效果文本直接可见（' + arms.map(a => (a.querySelector('.eff') || {}).textContent.slice(0, 8)).join(' / ') + '）');
  chk(!d.getElementById('edNext').disabled, '选好城邦后可以继续');

  click(d.getElementById('edNext'));
  await wait(50);
  chk(d.querySelectorAll('.ed-slot').length === 3, '第 2 步有 3 个统帅槽');
  chk(/lock1/.test(d.querySelectorAll('.ed-slot')[0].className) && !/filled/.test(d.querySelectorAll('.ed-slot')[0].className),
    '槽 1 空态用 lock1（不是带 --fac 的 filled）');
  click(d.querySelectorAll('.ed-slot')[0]);
  let picks = [...d.querySelectorAll('.ed-pick')];
  chk(picks.filter(x => !x.disabled).length === 3, '槽 1 只能选主城邦（3 位）');
  click(picks.filter(x => !x.disabled)[0]);
  await wait(50);
  chk(d.querySelectorAll('#edSide .lv').length >= 3, '统帅详情含 Lv1/Lv2/Lv3');

  click(d.querySelectorAll('.ed-slot')[1]);
  picks = [...d.querySelectorAll('.ed-pick')];
  chk(picks.filter(x => !x.disabled).length === 12, '槽 2 可选 12 位（副城邦未定）');
  const ext = picks.find(x => !x.disabled && /^GC-/.test(x.getAttribute('data-id')));
  click(ext);
  await wait(50);
  click(d.querySelectorAll('.ed-slot')[2]);
  picks = [...d.querySelectorAll('.ed-pick')];
  chk(picks.filter(x => !x.disabled).length === 6, '选了外邦后槽 3 只剩 6 位');
  click(picks.filter(x => !x.disabled)[0]);

  click(d.getElementById('edNext'));
  await wait(80);
  const head = d.getElementById('edPoolHead');
  chk(!!head && /赤壁/.test(head.textContent) && /苍穹/.test(head.textContent), '第 3 步卡池 = 主城邦 + 副城邦（' + (head && head.textContent.replace(/\s+/g, ' ').slice(0, 30)) + '）');
  chk(d.querySelectorAll('#edPool .ed-pc').length > 0, '卡池有牌（' + d.querySelectorAll('#edPool .ed-pc').length + ' 种）');

  click(d.getElementById('edFill'));
  await wait(80);
  const cnt = d.querySelector('#edSideDeck .ed-counts');
  chk(!!cnt && /常规 30\/30/.test(cnt.textContent), '自动补满到 30 张（' + (cnt && cnt.textContent) + '）');

  // ⭐ 回归：换同阵营统帅不得清空已选卡牌
  click(d.getElementById('edPrev'));
  await wait(50);
  const nBefore = w.ED ? Object.values(w.ED.deck).reduce((a, b) => a + b, 0) : -1;
  click(d.querySelectorAll('.ed-slot')[0]);
  const mains = [...d.querySelectorAll('.ed-pick')].filter(x => !x.disabled);
  click(mains.find(x => x.getAttribute('data-id') !== w.ED.cmds[0].id));
  await wait(50);
  const nAfter = Object.values(w.ED.deck).reduce((a, b) => a + b, 0);
  chk(nBefore === 30 && nAfter === 30, '换同阵营统帅后卡牌保留（' + nBefore + ' → ' + nAfter + '）');

  click(d.getElementById('edNext'));
  await wait(60);
  click(d.getElementById('edNext'));
  await wait(60);
  const nameEl = d.getElementById('edName');
  nameEl.value = '自检·命名保留';
  click(d.getElementById('edPrev'));
  await wait(50);
  click(d.getElementById('edNext'));
  await wait(50);
  chk(d.getElementById('edName').value === '自检·命名保留', '第 4 步命名来回切换不丢（' + d.getElementById('edName').value + '）');

  const errsBox = d.getElementById('edErrs');
  chk(/可以保存/.test(errsBox.textContent), '第 4 步判定合法（' + errsBox.textContent.trim() + '）');
  chk(!d.getElementById('edSavePlay').disabled, '「保存并开战」可用');

  const before = d.querySelectorAll('#dkList .dk-tile').length;
  click(d.getElementById('edSave'));
  await wait(100);
  chk(d.querySelectorAll('#dkList .dk-tile').length === before + 1, '保存后列表 +1 套');
  chk(/已保存/.test(d.getElementById('dkMsg').textContent), '提示「已保存」（' + d.getElementById('dkMsg').textContent + '）');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})();
