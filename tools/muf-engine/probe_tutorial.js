/* 教学 v4 回归探针：三场景（正常通关 / 提前进攻 / 打不死） */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('C:/Users/林.DESKTOP-M8I1KVG/.workbuddy/binaries/node/workspace/node_modules/jsdom');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/') + '?play=1';
const wait = ms => new Promise(r => setTimeout(r, ms));

function boot() {
  const errs = [];
  const vc = new J.VirtualConsole();
  vc.on('jsdomError', e => errs.push((e && e.message || String(e)).slice(0, 140)));
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL, virtualConsole: vc });
  const w = dom.window, d = w.document;
  const click = el => { if (!el) return false; if (el.onclick) { el.onclick({ preventDefault() { }, stopPropagation() { } }); return true; } el.dispatchEvent(new w.Event('click', { bubbles: true })); return true; };
  const drag = (src, dst) => { const dt = { setData() { }, getData() { return ''; }, effectAllowed: '' }; src.ondragstart({ dataTransfer: dt }); dst.ondrop({ preventDefault() { }, stopPropagation() { }, dataTransfer: dt }); if (src.ondragend) src.ondragend(); };
  return { w, d, errs, click, drag };
}

const tag = w => (w.TUT_GOALS[w.TUT.i] || {}).tag || '(完成)';
async function waitGoal(env, name, ms) {
  const { w } = env;
  const t0 = Date.now();
  while (Date.now() - t0 < (ms || 6000)) { if (tag(w) === name) return true; await wait(150); }
  return false;
}
const log = (w, m) => console.log('    [' + tag(w) + '] ' + m);

async function playCard(env, cardId) {
  const { w, d, click } = env;
  const hand = [...d.querySelectorAll('#hand .hc')].find(e => (e.getAttribute('data-detail') || '') === cardId);
  if (!hand) return false;
  click(hand);
  await wait(120);
  const niche = d.querySelector('#myBench .niche');
  if (niche) click(niche);
  await wait(250);
  return true;
}
async function endTurn(env) {
  const { d, click } = env;
  const mb = d.getElementById('mainBtn');
  if (mb && !mb.disabled) { click(mb); await wait(400); }
}
async function blockOnce(env) {
  const { w, d, click, drag } = env;
  for (let i = 0; i < 20; i++) {
    const pd = w.G.pending;
    if (pd && pd.type === 'block') {
      const atk = d.querySelector('.lane .slotm.foe .cc');
      const mine = d.querySelector('#myBench .cc');
      if (atk && mine) drag(mine, atk);
      await wait(150);
      const mb = d.getElementById('mainBtn');
      if (mb && !mb.disabled) click(mb);
      await wait(400);
      return true;
    }
    await wait(150);
  }
  return false;
}
async function waitGoAtk(env, ms) {
  // 像真玩家一样：没有宣布按钮就按教练条提示结束回合；出现即返回
  const { d, click } = env;
  const t0 = Date.now();
  let ends = 0;
  while (Date.now() - t0 < (ms || 20000)) {
    const g = d.getElementById('goAtk');
    if (g && g.style.display !== 'none') return g;
    const mb = d.getElementById('mainBtn');
    const txt = (d.getElementById('mainBtnText') || {}).textContent || '';
    if (mb && !mb.disabled && txt.indexOf('结束回合') >= 0) { click(mb); ends++; await wait(500); continue; }
    await wait(250);
  }
  console.log('      (waitGoAtk 超时，结束回合 ' + ends + ' 次)');
  return null;
}
async function declareAndAttack(env, onlyFirst) {
  const { w, d, click, drag } = env;
  const ga = await waitGoAtk(env, 12000);
  if (!ga) return false;
  click(ga);
  await wait(300);
  for (let i = 0; i < 20 && !(w.G.pending && w.G.pending.type === 'attack'); i++) await wait(150);
  const mine = [...d.querySelectorAll('#myBench .cc')].filter(e => !e.closest('.field'));
  const lanes = [...d.querySelectorAll('.lane')];
  const use = onlyFirst ? mine.slice(0, 1) : mine;
  for (let k = 0; k < use.length && k < lanes.length; k++) { drag(use[k], lanes[k]); await wait(80); }
  await wait(120);
  const mb = d.getElementById('mainBtn');
  if (mb && !mb.disabled) click(mb);
  await wait(300);
  for (let i = 0; i < 25; i++) {                       // 拍 7：进攻方过牌结算
    const m2 = d.getElementById('mainBtn');
    if (!w.G.combat) break;
    if (m2 && !m2.disabled) click(m2);
    await wait(250);
  }
  return true;
}

(async () => {
  // ───────── 场景 A：正常通关 ─────────
  console.log('\n== 场景 A：正常通关 ==');
  let env = boot(); let { w, d } = env;
  await wait(700);
  w.startTutorial(); await wait(700);
  console.log('  启动：敌城 =', w.G.players[1].cityHp, '（应 25，不是 6）｜ 手牌 =', w.G.players[0].hand.map(c => c.def.id).join(','));
  await playCard(env, 'CH-01'); await waitGoal(env, '出单位'); log(w, '出统帅后 = ' + tag(w));
  await playCard(env, 'SD-01'); await waitGoal(env, '结束回合'); log(w, '出单位后 = ' + tag(w));
  await endTurn(env); log(w, '交回合后 = ' + tag(w) + ' ｜ combat=' + (w.G.combat ? w.G.combat.beat : '无'));
  const blocked = await blockOnce(env);
  log(w, '格挡 = ' + blocked + ' ｜ 敌城 =', '') ;
  console.log('    格挡后：步=', tag(w), '｜ 我城 =', w.G.players[0].cityHp, '（28 无伤最好）｜ 敌城 =', w.G.players[1].cityHp);
  // 宣布进攻
  for (let i = 0; i < 12 && tag(w) === '分配格挡者'; i++) await wait(200);
  console.log('    进入宣布进攻：步=', tag(w), '｜ goAtk =', !!d.getElementById('goAtk'));
  const okA = await declareAndAttack(env, false);
  await wait(800);
  console.log('  结果：步=', tag(w), '｜ 敌城 =', w.G.players[1].cityHp, '｜ 胜负 =', w.G.winner, '｜ 页面错误 =', env.errs.length);
  console.log('  ' + (okA && w.G.winner === 0 ? '✅ A 通过（我方胜）' : '❌ A 未通过'));

  // ───────── 场景 B：第一回合就宣布进攻（不结束回合）─────────
  console.log('\n== 场景 B：提前进攻（敌城 25 血时先打）==');
  env = boot(); ({ w, d } = env);
  await wait(700);
  w.startTutorial(); await wait(700);
  await playCard(env, 'CH-01'); await waitGoal(env, '出单位');
  await playCard(env, 'SD-01'); await waitGoal(env, '结束回合');
  const hpBefore = w.G.players[1].cityHp;
  const okB1 = await declareAndAttack(env, false);              // 教学锁下应被拦（goAtk 不出现）
  await wait(400);
  const lockOK = !okB1 && w.G.players[1].cityHp === hpBefore && w.G.winner === null;
  console.log('  提前进攻尝试：被锁拦 =', !okB1, '｜ 敌城 =', w.G.players[1].cityHp, '（应仍 ' + hpBefore + '）｜ 胜负 =', w.G.winner);
  // 继续走正常链：结束回合 → 格挡 → 宣布
  await endTurn(env); await wait(600);
  await blockOnce(env); await wait(800);
  const okB2 = await declareAndAttack(env, false);
  await wait(700);
  console.log('  继续链：步=', tag(w), '｜ 敌城 =', w.G.players[1].cityHp, '｜ 胜负 =', w.G.winner);
  console.log('  ' + (lockOK && w.G.winner === 0 ? '✅ B 通过（教学锁拦住越界操作，正常链仍可通关）' : '❌ B 未通过'));

  // ───────── 场景 C：打不死 → 后续仍可宣布进攻 ─────────
  console.log('\n== 场景 C：只打 5 伤（敌城剩 1），再补刀 ==');
  env = boot(); ({ w, d } = env);
  await wait(700);
  w.startTutorial(); await wait(700);
  await playCard(env, 'CH-01'); await waitGoal(env, '出单位');
  await playCard(env, 'SD-01'); await waitGoal(env, '结束回合');
  await endTurn(env); await wait(500);
  await blockOnce(env); await wait(800);
  for (let i = 0; i < 15 && tag(w) !== '宣布进攻'; i++) await wait(200);
  console.log('  进入宣布进攻：步=', tag(w), '｜ 敌城 =', w.G.players[1].cityHp, '（应 6）');
  await declareAndAttack(env, true);                    // 只派 1 个（拉美西斯 5 伤）
  await wait(800);
  console.log('  首轮 5 伤后：敌城 =', w.G.players[1].cityHp, '（应 1）｜ 胜负 =', w.G.winner, '｜ 步=', tag(w));
  const okC = await declareAndAttack(env, false);   // 会自己结束回合等到下一次进攻机会
  await wait(900);
  console.log('  补刀后：敌城 =', w.G.players[1].cityHp, '｜ 胜负 =', w.G.winner, '｜ 页面错误 =', env.errs.length);
  console.log('  ' + (w.G.players[1].cityHp <= 5 && w.G.winner === 0 ? '✅ C 通过（打不死不会断，补刀可胜）' : '❌ C 未通过'));
  process.exit(0);
})();
