/* 卡组工坊 v6（单屏 · 卡组匣）回归探针
 * 覆盖：
 *   ① 新建 → 选主城邦弹层 4 张；选 CB 后主城邦/3 统帅/卡池只含 CB
 *   ② 槽 1 只能主城邦（3）；槽 2 任意（12）；选外邦后槽 3 只剩 6；卡池开 2 城
 *   ③ 左键 +1 / Shift +3 / 右键 −1；第 4 张被拦；满 30 被拦
 *   ④ 自动补满 = 30、合法、可开战；费用桩 8 个 + 卡架
 *   ⑤ 保存后列表 +1；再次编辑是更新而不是新增
 *   ⑥ 29 张草稿可存、列表徽标不合法、开战禁用
 *   ⑦ 换主城邦清空 + 撤销恢复；退出二次确认
 *   ⑧ 全程 0 页面错误
 * 用法：node probe_deckedit.js
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const wait = ms => new Promise(r => setTimeout(r, ms));

(async function main() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push(((e && e.message) || String(e)).slice(0, 220)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: 'http://localhost/', virtualConsole: vc });
  const w = dom.window, d = w.document;
  await wait(900);
  const fails = [];
  const chk = (ok, msg) => { console.log((ok ? '✅ ' : '❌ ') + msg); if (!ok) fails.push(msg); };
  const click = el => { if (!el) return; el.click(); };
  const cards = () => [...d.querySelectorAll('#dfGrid .df-card')];
  const tileCount = () => d.querySelectorAll('#dkList .dk-tile').length;
  const state = () => w.dfDebug();
  const deckN = () => { const s = state(); return s ? Object.values(s.deck).reduce((a, b) => a + b, 0) : -1; };
  const cnt = id => {
    const el = d.querySelector('#dfGrid .df-card[data-id="' + id + '"] .cnt');
    return el ? +((el.textContent.match(/×(\d+)/) || [0, 0])[1]) : 0;
  };

  // ① 新建 → 选主城邦弹层
  click(d.getElementById('menuDecks')); await wait(200);
  click(d.getElementById('dkNew')); await wait(350);
  chk(!!d.querySelector('#editScreen.open'), '「新建卡组」打开单屏工坊');
  chk(!/国都/.test(d.getElementById('editScreen').textContent), '界面无「国都」用词');
  chk(d.querySelectorAll('#dfModalRoot .df-cityopt').length === 4, '新建先弹 4 张主城邦卡');
  chk(d.getElementById('dfSave').disabled === true, '未选主城邦时「保存草稿」禁用');
  chk(d.getElementById('dfPlay').disabled === true, '未选主城邦时「保存并开战」禁用');

  click(d.querySelector('#dfModalRoot [data-city="CB"]')); await wait(250);
  const s0 = state();
  chk(!!s0 && s0.main === 'CB', '选赤壁 → 主城邦 = CB');
  chk(d.querySelectorAll('#dfId .df-cmd').length === 3, '左栏 3 张统帅卡');
  chk(d.getElementById('dfSave').disabled === false, '身份完整后「保存草稿」可用');
  chk(d.querySelectorAll('#dfId .df-cmd .next').length === 3, '统帅卡显示 Lv2 条件');
  chk(d.querySelectorAll('#dfDeck .df-stack').length === 1 && !d.querySelector('#dfDeck .df-wax'), '卡组匣有卡堆，且无重复大印');
  chk(d.querySelectorAll('.df-armline').length === 3 && d.querySelectorAll('.df-armline .fx').length === 3, '本城 3 条军备（横置卡）');
  chk(!!d.querySelector('.df-brand .df-name'), '卡组名并入标题行');
  chk(!!d.querySelector('#dfGrid .df-card .cost b'), '卡面费用为菱形宝石');
  chk(d.getElementById('dfPlay').disabled === true, '0/30 时「保存并开战」仍禁用');
  chk(cards().length > 10, '卡池有牌（' + cards().length + ' 种）');
  chk(cards().every(c => /^CB-/.test(c.getAttribute('data-id'))), '卡池只含主城邦 CB');

  // ② 统帅槽
  click(d.querySelector('#dfId .df-cmd[data-slot="0"]')); await wait(120);
  let opts = [...d.querySelectorAll('#dfModalRoot .df-cmdopt')];
  chk(opts.length === 3 && opts.every(o => /^CC-/.test(o.getAttribute('data-cmd'))), '槽 1 只能选赤壁 3 位');
  click(opts[0]); await wait(120);

  click(d.querySelector('#dfId .df-cmd[data-slot="1"]')); await wait(120);
  opts = [...d.querySelectorAll('#dfModalRoot .df-cmdopt')];
  chk(opts.length === 12, '槽 2 可选 12 位（' + opts.length + '）');
  const ext = opts.find(o => /^GC-/.test(o.getAttribute('data-cmd')));
  chk(!!ext, '槽 2 含外邦统帅');
  click(ext); await wait(200);
  chk(!!state().cmds[1] && /^GC-/.test(state().cmds[1]), '槽 2 落位外邦统帅');
  chk(/苍穹/.test(d.getElementById('dfId').textContent), '左栏出现副城邦 苍穹');
  chk(/苍穹/.test(d.getElementById('dfPoolHead').textContent), '卡池城邦 chip 出现 苍穹');

  click(d.querySelector('#dfId .df-cmd[data-slot="2"]')); await wait(120);
  opts = [...d.querySelectorAll('#dfModalRoot .df-cmdopt')];
  chk(opts.length === 6, '副城邦锁定后槽 3 只剩 6 位（' + opts.length + '）');
  click(opts.filter(o => /^CC-/.test(o.getAttribute('data-cmd')))[0]); await wait(120);
  chk(cards().some(c => /^GD-/.test(c.getAttribute('data-id'))), '卡池已展开赤壁 + 苍穹');
  chk(cards().every(c => /^(CB|GD)-/.test(c.getAttribute('data-id'))), '卡池不含第三城邦');

  // ③ 加/减
  const first = cards()[0], id0 = first.getAttribute('data-id');
  click(first); await wait(40);
  chk(cnt(id0) === 1 && deckN() === 1, '左键 +1');
  first.dispatchEvent(new w.MouseEvent('click', { bubbles: true, shiftKey: true })); await wait(40);
  chk(cnt(id0) === 3, 'Shift+左键 直接 +3（封顶 3）');
  first.dispatchEvent(new w.MouseEvent('click', { bubbles: true })); await wait(40);
  chk(cnt(id0) === 3, '第 4 张被拦');
  first.dispatchEvent(new w.MouseEvent('contextmenu', { bubbles: true, cancelable: true })); await wait(40);
  chk(cnt(id0) === 2, '右键 −1');

  // ④ 自动补满
  click(d.querySelector('#dfDeck [data-act="fill"]')); await wait(250);
  chk(deckN() === 30, '自动补满 = 30（' + deckN() + '）');
  chk(d.getElementById('dfPlay').disabled === false, '补满后「保存并开战」可用');
  chk(/合法/.test(d.getElementById('dfState').textContent), '状态栏显示合法');
  chk(d.querySelectorAll('#dfDeck .df-piles .df-pile').length === 8, '费用桩 8 个（1–8+）');
  chk(d.querySelectorAll('#dfDeck .df-rack .df-mini').length > 5, '卡组卡架有迷你卡');

  // ⑤ 保存（新增）
  const before = tileCount();
  click(d.getElementById('dfSave')); await wait(250);
  chk(tileCount() === before + 1, '保存后列表 +1（' + tileCount() + '）');
  chk(!d.querySelector('#editScreen.open'), '保存后关闭工坊');
  chk(!!d.querySelector('#deckScreen.open'), '保存后回到卡组列表');
  chk(/已保存/.test(d.getElementById('dkMsg').textContent), '提示「已保存」');

  // ⑥ 再次编辑同一套 → 更新而不是新增
  const lastIdx = tileCount() - 1;
  const lastTile = d.querySelectorAll('#dkList .dk-tile')[lastIdx];
  click(lastTile.querySelector('[data-act="edit"]')); await wait(250);
  chk(!!d.querySelector('#editScreen.open'), '列表「编辑」重新打开工坊');
  chk(!!state().editing && state().editing._own != null, '编辑目标是自建卡组（_own）');
  chk(deckN() === 30 && state().main === 'CB', '编辑回填 30 张 + 主城邦');
  const n2 = tileCount();
  click(d.getElementById('dfSave')); await wait(250);
  chk(tileCount() === n2, '编辑保存不新增卡组（' + tileCount() + '）');

  // ⑦ 草稿：删到 29 张 → 可存、不可战、列表标不合法
  click(d.querySelectorAll('#dkList .dk-tile')[tileCount() - 1].querySelector('[data-act="edit"]')); await wait(200);
  click(d.querySelector('#dfDeck .df-mini [data-m]')); await wait(80);
  chk(deckN() === 29, '卡组行 −1 → 29 张');
  chk(d.getElementById('dfPlay').disabled === true, '29 张时「保存并开战」禁用');
  chk(d.getElementById('dfSave').disabled === false, '29 张时仍可「保存草稿」');
  click(d.getElementById('dfSave')); await wait(200);
  const badTile = d.querySelectorAll('#dkList .dk-tile')[tileCount() - 1];
  chk(/不合法/.test(badTile.textContent), '列表徽标显示「不合法」');

  // ⑧ 换主城邦清空 + 撤销
  click(d.querySelectorAll('#dkList .dk-tile')[tileCount() - 1].querySelector('[data-act="edit"]')); await wait(200);
  // 先补回 30，避免 29 张的状态干扰
  const addBtn = d.querySelector('#dfDeck .df-mini [data-p]');
  click(addBtn); await wait(80);
  chk(deckN() === 30, '补回 30 张');
  click(d.querySelector('#dfId .df-city')); await wait(120);
  chk(d.querySelectorAll('#dfModalRoot .df-cityopt').length === 4, '更换主城邦弹层 4 张');
  click(d.querySelector('#dfModalRoot [data-city="GD"]')); await wait(200);
  chk(state().main === 'GD' && deckN() === 0, '换主城邦 → 清空卡组');
  click(d.getElementById('dfUndo')); await wait(150);
  chk(state().main === 'CB' && deckN() === 30, '撤销恢复主城邦与 30 张');

  // ⑨ 退出二次确认
  click(d.getElementById('dfExit')); await wait(120);
  chk(!!d.querySelector('#dfModalRoot .df-confirm'), '有改动时退出弹确认');
  click(d.querySelector('#dfModalRoot [data-close]')); await wait(80);
  chk(!!d.querySelector('#editScreen.open'), '取消后继续编辑');
  click(d.getElementById('dfExit')); await wait(100);
  click(d.querySelector('#dfModalRoot [data-confirm="exit"]')); await wait(150);
  chk(!d.querySelector('#editScreen.open'), '确认后关闭工坊');
  chk(!!d.querySelector('#deckScreen.open'), '关闭后回到列表');
  chk(!!d.querySelector('#titleScreen.open'), '标题屏仍在（编辑器不关标题，避免返回空屏）');
  click(d.getElementById('dkClose')); await wait(120);
  chk(!!d.querySelector('#titleScreen.open') && !d.querySelector('#deckScreen.open'), '关闭卡组列表后回到标题屏');

  chk(errs.length === 0, '页面错误 ' + errs.length + ' 条' + (errs.length ? '：' + errs.slice(0, 3).join(' | ') : ''));
  console.log('\n' + (fails.length ? '❌ 硬失败 ' + fails.length + ' 条' : '✅ 全部通过'));
  process.exit(fails.length ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
