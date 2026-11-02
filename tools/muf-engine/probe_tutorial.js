/* 教学 v4 回归探针：三场景（正常通关 / 提前进攻 / 打不死） */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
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

// ⭐ 2026-10-28：剧情血量改为 15（敌城不再被第 6 步一击打穿）⇒ 收官需**循环进攻直到胜利**。
//    同时断言：教学局**不弹结算屏**（endScreen 被 B4 完成幕顶替）、B4 完成幕最终打开。
async function attackUntilWin(env, maxRounds) {
  const { w, d } = env;
  for (let i = 0; i < (maxRounds || 12); i++) {
    if (w.G.winner !== null) break;
    if (tag(w) !== '自由收官') { await endTurn(env); await wait(400); continue; }
    await declareAndAttack(env, false);
    await wait(700);
    // ⭐ 诊断：心跳被吞错 catch 包裹 ⇒ 直接调 tutPoll 抓真实异常
    let pollErr = null;
    try { w.tutPoll(); } catch (e) { pollErr = (e && e.message || String(e)); }
    const ov = d.getElementById('tutDoneScreen');
    console.log('    [loop', i, '] 步 =', tag(w), '｜ 胜负 =', w.G.winner,
      '｜ TUT.on =', w.TUT.on, '｜ TUT.i =', w.TUT.i,
      '｜ _poking =', w.TUT._poking, '｜ pending =', !!w.G.pending,
      '｜ done(G) =', w.TUT_GOALS[6].done(w.G),
      '｜ B4 =', ov ? ov.classList.contains('open') : '无元素',
      pollErr ? '｜ ❌ tutPoll 抛错 = ' + pollErr : '');
  }
  return w.G.winner;
}
function assertSettlement(env) {
  const { w, d } = env;
  const endOpen = d.getElementById('endScreen').classList.contains('open');
  const doneEl = d.getElementById('tutDoneScreen');
  const doneOpen = !!(doneEl && doneEl.classList.contains('open'));
  return { endOpen, doneOpen, ok: !endOpen && doneOpen };
}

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
  console.log('  首击后：步=', tag(w), '｜ 敌城 =', w.G.players[1].cityHp, '｜ 胜负 =', w.G.winner, '｜ 页面错误 =', env.errs.length);
  const sawStep7 = tag(w) === '自由收官';
  const winA = await attackUntilWin(env, 12);
  await wait(600);
  const stA = assertSettlement(env);
  console.log('  终局：胜负 =', winA, '｜ endScreen 打开 =', stA.endOpen, '（应 false）｜ B4 完成幕 =', stA.doneOpen, '（应 true）');
  console.log('  ' + (okA && sawStep7 && winA === 0 && stA.ok ? '✅ A 通过（第 7 步可见 → 循环进攻 → 我方胜 → B4 顶替结算）' : '❌ A 未通过'));

  // ───────── 场景 D：升华教程（升级教学全流程 · 2026-10-28）─────────
  console.log('\n== 场景 D：升华（统帅升级）==');
  env = boot(); ({ w, d } = env);
  await wait(700);
  w.startTutorial('ascend'); await wait(700);
  console.log('  启动：pack =', w.TUT.pack.id, '｜ 手牌 =', w.G.players[0].hand.map(c => c.def.id).join(','));
  const stepTag = () => (w.TUT.goals[w.TUT.i] || {}).tag || '(完)';
  await playCard(env, 'CH-01'); await wait(600);
  const cmd = w.M.cmdUnit(w.G.players[0], 'CH-01');
  const dbgHand = w.G.players[0].hand.map(c => c.def.id).join(',');
  const dbgWhy = (() => { const c = w.G.players[0].hand.find(x => x.def.id === 'CH-01');
    try { return c ? w.M.whyNot(w.G, w.G.players[0], c) : '无牌'; } catch (e) { return 'ERR ' + e.message; } })();
  console.log('  出统帅后：手牌 =', dbgHand, '｜ bench =', w.M.benchUnits(w.G.players[0]).length,
    '｜ whyNot =', dbgWhy, '｜ energy =', w.G.players[0].energy, '｜ 步 =', stepTag());
  if (!cmd) { console.log('  ❌ 统帅未上场（调试中止）'); process.exit(1); }
  console.log('  出统帅：Lv =', cmd.level, '｜ HP =', cmd.hp, '｜ 步 =', stepTag());
  for (let i = 0; i < 20 && stepTag() !== '完成升级'; i++) { await wait(200); }
  console.log('  条件注入后：HP =', cmd.hp, '（应 10）');
  await playCard(env, 'CH-01'); await wait(800);
  console.log('  升级后：Lv =', cmd.level, '（应 2）｜ 攻血 =', cmd.atk + '/' + cmd.hp);
  const ascCard = await (async () => { for (let i = 0; i < 15; i++) { await wait(200); const ov = d.getElementById('tutAscCard'); if (ov && ov.classList.contains('open')) return true; } return false; })();
  console.log('  三要素小卡弹出 =', ascCard);
  const go1 = d.getElementById('taGo'); if (go1) go1.click(); await wait(400);
  for (let i = 0; i < 20 && stepTag() !== '升至 Lv3'; i++) { await wait(200); }
  console.log('  二次注入后：HP =', cmd.hp, '（≥20 即达标，多余增益无妨）');
  await playCard(env, 'CH-01'); await wait(800);
  console.log('  Lv3 后：Lv =', cmd.level, '（应 3）');
  await (async () => { for (let i = 0; i < 15; i++) { await wait(200); const ov = d.getElementById('tutAscCard'); if (ov && ov.classList.contains('open')) break; } })();
  const go2 = d.getElementById('taGo'); if (go2) go2.click();
  for (let i = 0; i < 20 && w.G.winner === null; i++) await wait(200);
  await wait(700);
  const doneEl = d.getElementById('tutDoneScreen');
  const stD = { winner: w.G.winner, b4: !!(doneEl && doneEl.classList.contains('open')),
    endOpen: d.getElementById('endScreen').classList.contains('open'),
    title: doneEl && doneEl.querySelector('#tdTitle') ? doneEl.querySelector('#tdTitle').textContent : null };
  console.log('  终局：', JSON.stringify(stD));
  const passD = cmd.level === 3 && stD.b4 && !stD.endOpen && env.errs.length === 0;   // 升华局不打到胜负：完成幕即终局
  console.log('  ' + (passD ? '✅ D 通过（升华全流程：注入 → Lv2 → 三要素 → Lv3 → 完成幕顶替结算）' : '❌ D 未通过'));

  // ───────── 场景 E：武库教程（军备与法术 · 2026-10-28）─────────
  console.log('\n== 场景 E：武库（军备与法术）==');
  env = boot(); ({ w, d } = env);
  await wait(700);
  w.startTutorial('armory'); await wait(700);
  const stepTagE = () => (w.TUT.goals[w.TUT.i] || {}).tag || '(完)';
  console.log('  启动：pack =', w.TUT.pack.id, '｜ 手牌 =', w.G.players[0].hand.map(c => c.def.id).join(','), '｜ 军备值 =', w.G.players[0].supply);
  // 步 1：出单位
  await playCard(env, 'SD-11'); await wait(600);
  console.log('  出单位：bench =', w.M.benchUnits(w.G.players[0]).length, '（应 1）｜ 步 =', stepTagE());
  // 步 2：结束回合 → 能量转军备值
  await endTurn(env); await wait(2000);
  console.log('  交回合后：回合 =', w.G.turn, '｜ 行动方 =', w.G.active, '｜ 能量 =', w.G.players[0].energy,
    '｜ 军备值 =', w.G.players[0].supply, '｜ 步 =', stepTagE());
  // 步 3/4：军备坞买 t1（单位）→ t2（法术）
  /* ⭐ 2026-11-02：武库从 5 步扩到 8 步，这里跟着扩。
     新增断言三件事：① 两档都买得成且军备值 3→2→0 ② 观察步能自动过
     ③ 换回合后 armUsedTurn 清零 + 军备值回补。 */
  const buyArm = async (tier) => {
    for (let i = 0; i < 60; i++) {
      if (w.G.active === w.G.human && w.G.pending && w.G.pending.type === 'action') break;
      await wait(200);
    }
    const btns = [...d.querySelectorAll('#armdock .armcard')];
    const b = btns.find(x => x.getAttribute('data-arm') === String(tier));
    if (!b) { console.log('    ⚠️ 找不到档位', tier); return false; }
    if (b.disabled) { console.log('    ⚠️ 档位', tier, 'disabled（军备值不足或非我方行动）'); return false; }
    b.click(); await wait(1000); return true;
  };
  const bought1 = await buyArm(1);
  const sup1 = w.G.players[0].supply;
  console.log('  军备Ⅰ·单位：', bought1, '｜ 军备值 =', sup1, '（应 2）｜ 已用 =', JSON.stringify(w.G.players[0].armUsedTurn), '｜ 步 =', stepTagE());
  const bought2 = await buyArm(2);
  const sup2 = w.G.players[0].supply;
  console.log('  军备Ⅱ·法术：', bought2, '｜ 军备值 =', sup2, '（应 0）｜ 步 =', stepTagE());
  // 步 5：观察步（2.6s 自动推进）
  let autoPassed = false;
  for (let i = 0; i < 40; i++) { if (stepTagE() === '新回合·已用清零') { autoPassed = true; break; } await wait(200); }
  console.log('  观察步自动过 =', autoPassed, '｜ 步 =', stepTagE());
  // 步 6：结束回合 → 新回合（已用清零 + 军备值回补）
  for (let i = 0; i < 40; i++) {
    if (w.G.turn >= 3) break;
    const mb = d.getElementById('mainBtn');
    const txt = (d.getElementById('mainBtnText') || {}).textContent || '';
    if (mb && !mb.disabled && txt.indexOf('结束回合') >= 0) mb.click();
    await wait(300);
  }
  await wait(700);
  const usedCleared = !w.G.players[0].armUsedTurn || Object.keys(w.G.players[0].armUsedTurn).length === 0;
  const supBack = w.G.players[0].supply;
  console.log('  新回合：turn =', w.G.turn, '（应 3）｜ 已用清零 =', usedCleared, '｜ 军备值回补 =', supBack, '｜ 步 =', stepTagE());
  // 步 7：出法术 SD-22 → 点我方单位
  for (let i = 0; i < 40; i++) { if (stepTagE() === '出法术') break; await wait(200); }
  // 法术步用引擎级出牌（humanPlay + 目标）—— 目标选择 UI 与普通对局同款（已被既有闸门覆盖）
  const sp = w.G.players[0].hand.find(x => x.def.id === 'SD-22');
  if (sp) { const tgt = w.M.benchUnits(w.G.players[0])[0]; w.M.humanPlay(w.G, sp, tgt ? [tgt] : [], null, {}); w.render(); }
  await wait(900);
  const spellPlayed = w.G.players[0].discard.some(c => c.cardId === 'SD-22');
  console.log('  法术结算 =', spellPlayed, '｜ 页面错误 =', env.errs.length);
  // 步 8：收官 → B4
  for (let i = 0; i < 20 && w.G.winner === null; i++) { if (stepTagE() === '收官') break; await wait(200); }
  await wait(1800);
  const doneElE = d.getElementById('tutDoneScreen');
  const stE = { b4: !!(doneElE && doneElE.classList.contains('open')),
    endOpen: d.getElementById('endScreen').classList.contains('open'),
    title: doneElE ? doneElE.querySelector('#tdTitle').textContent : null };
  console.log('  终局：', JSON.stringify(stE));
  const full = { turn: w.G.turn, active: w.G.active, phase: w.G.phase,
    pE: w.G.players[0].energy, pEC: w.G.players[0].energyCap, pSup: w.G.players[0].supply,
    oSup: w.G.players[1].supply, pass: w.G.passCount, pend: JSON.stringify(w.G.pending),
    disc: w.G.players[0].discard.map(function (c) { return c.cardId; }).join(','), bench: w.M.benchUnits(w.G.players[0]).length,
    winner: w.G.winner, tutOn: w.TUT.on, tutI: w.TUT.i,
    pCity: w.G.players[0].cityHp, oCity: w.G.players[1].cityHp,
    logTail: (w.G.log || []).slice(-14) };
  console.log('  全量状态：', JSON.stringify(full));
  /* ⭐ 2026-11-03 裁决：军备选项一律不进弃牌堆。这条顺便当**端到端**证据 ——
   *   本场景买了军备Ⅰ（单位档）＋军备Ⅱ（瞬时法术档）＋打过一张法术，
   *   所以弃牌堆里只该有那张**普通法术**，绝不能出现 `ARM ` 前缀的条目。
   *   （三条入堆路径的单测在 probe_arm_discard.js；这里验的是"真走 UI 也不会漏"。） */
  const armInDisc = (full.disc || '').split(',').filter(Boolean).some(x => x.indexOf('ARM ') === 0);
  const passE = bought1 && bought2 && sup1 === 2 && sup2 === 0 && autoPassed && usedCleared && supBack > 0
    && spellPlayed && !armInDisc && stE.b4 && !stE.endOpen && env.errs.length === 0;
  console.log('  ' + (passE
    ? '✅ E 通过（武库 8 步：单位 → 能量转军备 → 军备Ⅰ单位 → 军备Ⅱ法术 → 见底 → 新回合清零 → 法术 → 完成幕）｜弃牌堆 ' + (full.disc || '(空)') + '（军备不入堆）'
    : '❌ E 未通过' + (armInDisc ? '（弃牌堆里出现了军备：' + full.disc + '）' : '')));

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
  const winB = await attackUntilWin(env, 12);
  await wait(600);
  const stB = assertSettlement(env);
  console.log('  终局：胜负 =', winB, '｜ B4 =', stB.doneOpen, '｜ endScreen =', stB.endOpen);
  console.log('  ' + (lockOK && winB === 0 && stB.ok ? '✅ B 通过（教学锁拦住越界操作，正常链仍可通关）' : '❌ B 未通过'));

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
  const winC = await attackUntilWin(env, 12);
  await wait(600);
  const stC = assertSettlement(env);
  console.log('  终局：胜负 =', winC, '｜ B4 =', stC.doneOpen, '｜ endScreen =', stC.endOpen, '｜ 页面错误 =', env.errs.length);
  console.log('  ' + (w.G.players[1].cityHp <= 5 && w.G.winner === 0 ? '✅ C 通过（打不死不会断，补刀可胜）' : '❌ C 未通过'));
  process.exit(0);
})();
