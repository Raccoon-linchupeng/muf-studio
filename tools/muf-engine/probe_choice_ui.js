/* probe_choice_ui.js —— 二选一弹窗的**界面收尾**闸门（2026-11-19）
 * 用法：node probe_choice_ui.js
 *
 * 为什么单独一个闸门：
 *   `probe_choices.js` 是**引擎级**（直接调 M.humanChoice），验不到"弹窗点完有没有人推进流程"。
 *   2026-11-19 用户报「一重映后对局卡住」——就是因为弹窗裸调 humanChoice 而没走 human() 包装：
 *   模式选择改成「入栈之前」之后，选完会往栈里压一张法术，没人 advance ⇒ 主按钮永久卡在「结算中…」。
 *
 * 判据全部落在**玩家可见层**（jsdom + demo/index.html）：
 *   ① 点牌 → 点目标 → 弹窗真的弹出来（#choiceBox.open）
 *   ② 点选项 → 弹窗关闭、栈能结算、身材真的变了、主按钮回到可点（不是「结算中…」）
 *   ③ GD-04 两步弹窗同样能走完
 */
'use strict';
const path = require('path'), fs = require('fs');
const J = require('./jsdom_loader');
const HTML = fs.readFileSync(path.join(__dirname, 'demo', 'index.html'), 'utf8');
const URL = 'file://' + path.resolve(__dirname, 'demo', 'index.html').replace(/\\/g, '/');
const wait = ms => new Promise(r => setTimeout(r, ms));

let fails = 0;
function chk(name, ok, extra) {
  console.log((ok ? '✅ ' : '❌ ') + name + (extra ? '  —— ' + extra : ''));
  if (!ok) fails++;
}

(async function () {
  const dom = new J.JSDOM(HTML, { runScripts: 'dangerously', pretendToBeVisual: true, url: URL });
  const w = dom.window, d = w.document;
  await wait(800);
  Object.defineProperty(w.navigator, 'userAgent', { value: 'choice-ui-probe', configurable: true });

  const mk = id => ({ uid: (Math.random() * 1e7 | 0), def: w.MUF.CARD[id], cardId: id, owner: 0, kind: 'regular' });
  function settleFor(g, idx) {               // 把行动权交给指定一方（摆牌用）
    g.opening = null; g.phase = 'action'; g.pending = null;
    g.active = idx; g.token = idx;
    g.players.forEach(function (p) { p.energy = 99; });
  }
  function settle(g, p) {                     // 回"我方行动环节"
    g.pending = { type: 'action' }; g.active = 0; g.token = 0; p.energy = 99; w.render();
  }
  async function drainStack(g) {           // 双方过牌把栈结算掉（同步/行动法术都需要）
    for (let k = 0; k < 4 && w.MUF.liveStack(g); k++) {
      const b = d.getElementById('mainBtn');
      if (b && typeof b.onclick === 'function' && /过\s*牌/.test(b.textContent)) b.onclick();
      await wait(700);
    }
  }
  async function idle() { for (let i = 0; i < 60; i++) { await wait(50); if (!w.ui.fxBusy && !w.ui.think && !w.ui.busy) return; } }

  /* ============ ① 一重映：选完模式必须能继续走 ============ */
  w.CFG.seed = 11; w.startMatch(); await wait(200);
  let G = w.G, P = G.players[0];
  P.hand = []; P.bench = [null, null, null, null, null, null, null];
  settleFor(G, 0);
  const u = mk('MZ-07'); P.hand.push(u); w.M.humanPlayAI(G, P, u, []);   // 目标 3/3
  const me = w.MUF.allUnits(P).filter(x => x.cardId === 'MZ-07')[0];
  const card = mk('MZ-14'); P.hand.push(card);
  await idle(); settle(G, P); await wait(60);

  const hc = [...d.querySelectorAll('#hand .hc')].find(e => /一重映/.test(e.textContent || ''));
  if (hc) hc.click(); await wait(60);
  const cc = d.querySelector('.cc[data-uid="' + me.uid + '"]');
  if (cc) cc.click(); await wait(120);

  const box = d.getElementById('choiceBox');
  chk('MZ-14：点完目标后弹窗出现（未入栈）',
    !!box && box.classList.contains('open') && !w.MUF.liveStack(G),
    'box=' + (box && box.className) + ' 栈=' + w.MUF.liveStack(G));

  const ob = d.querySelector('#cpOpts button');
  if (ob) ob.click();
  await wait(200);
  chk('MZ-14：选完关闭弹窗', !d.getElementById('choiceBox').classList.contains('open'));

  // 等栈结算（同步法术要双方过牌）
  await drainStack(G);
  chk('MZ-14：选完后栈能结算（不再卡在「结算中…」）', !w.MUF.liveStack(G),
    '栈=' + w.MUF.liveStack(G));
  chk('MZ-14：buff 真的落到了目标身上', me.hp === 5 && me.atk === 3, me.atk + '/' + me.hp + '（应 3/5）');
  const mb2 = d.getElementById('mainBtn');
  chk('MZ-14：主按钮恢复可操作（不是「结算中…」）',
    !!mb2 && mb2.textContent.indexOf('结算中') < 0 && typeof mb2.onclick === 'function',
    'text=' + (mb2 && mb2.textContent));

  /* ============ ② GD-04：两步弹窗（模式 → 目标） ============ */
  w.CFG.seed = 12; w.startMatch(); await wait(200);
  G = w.G; P = G.players[0];
  P.hand = []; P.bench = [null, null, null, null, null, null, null];
  const foe1 = mk('SD-23'); foe1.owner = 1; G.players[1].hand = []; G.players[1].bench = [null, null, null, null, null, null, null];
  settleFor(G, 1);
  G.players[1].hand.push(foe1); w.M.humanPlayAI(G, G.players[1], foe1, []);
  const f1 = w.MUF.allUnits(G.players[1]).filter(x => x.cardId === 'SD-23')[0];
  const g4 = mk('GD-04'); P.hand.push(g4);
  await idle(); settle(G, P); await wait(60);

  const hc2 = [...d.querySelectorAll('#hand .hc')].find(e => /阿尔忒弥斯/.test(e.textContent || ''));
  if (hc2) hc2.click(); await wait(150);
  const box2 = d.getElementById('choiceBox');
  chk('GD-04：点牌直接弹「选模式」（无预选目标）',
    !!box2 && box2.classList.contains('open') && !w.MUF.liveStack(G),
    'box=' + (box2 && box2.className));

  const b1 = d.querySelector('#cpOpts button');            // 第一项 = 打单位
  if (b1) b1.click(); await wait(150);
  const opts2 = [...d.querySelectorAll('#cpOpts button')];
  chk('GD-04：选「打单位」后进入第二步「选目标」', opts2.length >= 1,
    opts2.length + ' 个候选');
  if (opts2[0]) opts2[0].click();
  await wait(300);
  await drainStack(G);
  chk('GD-04：两步选完能结算，伤害落到单位上', f1.hp <= 1 && !w.MUF.liveStack(G),
    'hp=' + f1.hp + ' 栈=' + w.MUF.liveStack(G));
  chk('GD-04：主按钮恢复可操作', (d.getElementById('mainBtn') || {}).textContent.indexOf('结算中') < 0,
    (d.getElementById('mainBtn') || {}).textContent);

  console.log('\n' + (fails ? ('❌ ' + fails + ' 项未过') : '✅ 全部通过'));
  process.exit(fails ? 1 : 0);
})();
