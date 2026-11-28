/* 反证器（**必须在 bash 里驱动**：本机 Node 无法创建子进程，node 里 spawn node 一律失败）
 *   node verify_fixes.js <序号>   → 把对应 bug 种回 core/engine.js 并打印它的名字
 *   node verify_fixes.js restore  → 还原
 *
 * 配套 bash 流程（verify_fixes.sh）：
 *   for 每组：plant → node card_test.js <用例ID> → 看是否变红 → restore
 * 用例变红 = 测试真的抓得住这个 bug；仍绿 = 测试是瞎的，必须重写。
 */
const fs = require('fs');
const ENG = 'core/engine.js';
const DEMO = 'demo/index.html';
const AIJ = 'core/ai.js';          // ⭐ 2026-10-13 AI 策略分层后，部分反证锚点在 ai.js（用 `file:` 指定）
const cases = [
  { name: 'A · 拍 7 过牌只交机会（旧行为：还需防守方再过一次才结算）', id: 'KW-拍7过牌',
    from: 'cb.afterStack = 7; cb.beat = n ? 6 : 7; cb.pass7 = 1;', to: 'cb.afterStack = 7; cb.beat = n ? 6 : 7; cb.pass7 = 0;', all: false },
  { name: 'B · 打出牌不打断连续过牌', id: 'KW-拍7连打',
    from: '      if (g.combat && g.combat.beat === 7) g.combat.pass7 = 0;', to: '      /* 反证：去掉重置 */', all: true },
  { name: 'C · 卡面法术护盾层数不生效', id: 'KW-法术护盾①',
    from: '    return m ? +m[1] : 1;', to: '    return 0;', all: false },
  { name: 'D · 格挡者不上战场', id: 'KW-格挡者上战场',
    from: "      var bk = findUnit(cb.def, pr.blockerUid); if (!bk || !alive(bk)) return;",
    to: '      var bk = findUnit(cb.def, pr.blockerUid); if (true) return;   /* 反证：格挡者不上战场 */', all: false },
  { name: 'E · 百臂巨人只看自己攻≥20', id: 'GD-14',
    from: '    var hasBig = allUnits(p).some(function (x) { return alive(x) && x.atk >= 20; });',
    to: '    var hasBig = !!u && alive(u) && u.atk >= 20;', all: false },
  { name: 'F · 关键词完全不落地（kwsOf 返回空集）', id: 'KW-卡面关键词落地',
    from: 'function kwsOf(s) { var S = new Set();',
    to: 'function kwsOf(s) { if (1) return new Set(); var S = new Set();', all: false },
  { name: 'G · 删掉 SD-16 的实现（模拟"静默失效"）', id: 'KW-冒烟·全卡打出',
    from: "    'SD-16': function (g, p) {",
    to: "    'SD-16__DISABLED': function (g, p) {", all: false },
  { name: 'H · 无双溢出不转打城池', id: 'KW-无双·溢出',
    from: `        if (over > 0) { city += over; log(g, '  ├ ' + a.name + '【无双】溢出 ' + over + ' 点转打城池'); }`,
    to: '        if (false) { city += over; }', all: false },
  // ⚠️ 别用"去掉 alive(b) 判定"当反证 —— killUnit 会把阵亡单位从 bench/field 移除，findUnit 本就找不到，那是空操作。
  { name: 'I · 格挡失效时整份攻击力不冲城池', id: 'KW-无双·格挡者被移除',
    from: `        city += a.atk;
        log(g, '  ├ ' + a.name + ' 未被格挡 → 对城池造成 ' + a.atk + ' 点');`,
    to: '        city += 0;', all: false },
  // —— 以下两案验证的是「剧本回放」（sim_scenarios.js），不是 card_test ——
  { name: 'J · 战斗伤害也吃法术护盾（本该只挡法术）', runner: 'sim_scenarios.js',
    id: '剧本1',
    from: '      if (shieldBlocks(g, u, opts)) return;\n      trackSpellDmg(g, u, n);\n    }',
    to: '      if (shieldBlocks(g, u, opts)) return;\n      trackSpellDmg(g, u, n);\n    }\n    if (shieldBlocks(g, u, opts)) return;', all: false },
  { name: 'K · 无双溢出误按"整份攻击力"算', runner: 'sim_scenarios.js',
    id: '剧本3',
    from: '        var over = a.atk - bk.hp;', to: '        var over = a.atk;', all: false },
  // —— 以下验证「打击 / 技能的顺序」（2026-10-11 用户定案：都是 从左到右）——
  // ⚠️ 别用"去掉 alive 判定"当反证 —— killUnit 会把阵亡单位从 bench/field 摘掉，findUnit 本就找不到，那是空操作。
  //    要复现旧的"同段同时"，必须**完整换回"先把整段额度收齐、再统一施加"**那版实现。
  { name: 'M · 打击不按左→右（完整退回旧的"同段同时"）', id: 'KW-打击顺序（左→右）',
    from: `    var strike = function (quick, label) {
      var began = false;
      ordered.forEach(function (pr) {
        var a = findUnit(p, pr.attackerUid), bk = blocked[pr.attackerUid];
        if (!a || !bk || !alive(a) || !alive(bk.u)) return;
        var aHits = (!!hasKw(a, '疾步') === !!quick);
        var bHits = (!!hasKw(bk.u, '疾步') === !!quick);
        if (!aHits && !bHits) return;
        if (!began) { log(g, '  ─ ' + label + '（按战场 从左到右）'); began = true; }
        // 同一对位＝互相伤害：两边额度先收好，再一起施加 —— 谁被打死，它那一击仍然生效
        var toB = aHits ? a.atk : 0, toA = bHits ? bk.u.atk : 0;
        if (toB && alive(bk.u)) { log(g, '  ├ ' + a.name + ' 打 ' + bk.u.name + ' ' + toB); damage(g, bk.u, toB, 'combat'); }
        if (toA && alive(a)) { log(g, '  ├ ' + bk.u.name + ' 反击 ' + a.name + ' ' + toA); damage(g, a, toA, 'combat'); }
      });
    };`,
    to: `    var strike = function (quick, label) {
      var hitB = [], hitA = [];
      ordered.forEach(function (pr) {
        var a = findUnit(p, pr.attackerUid), bk = blocked[pr.attackerUid];
        if (!a || !bk || !alive(a) || !alive(bk.u)) return;
        if (!!hasKw(a, '疾步') === !!quick) hitB.push({ t: bk.u, n: a.atk, who: a });
        if (!!hasKw(bk.u, '疾步') === !!quick) hitA.push({ t: a, n: bk.u.atk, who: bk.u });
      });
      if (!hitB.length && !hitA.length) return;
      log(g, '  ─ ' + label + '（反证：同段同时）');
      hitB.forEach(function (h) { if (alive(h.t)) damage(g, h.t, h.n, 'combat'); });
      hitA.forEach(function (h) { if (alive(h.t)) damage(g, h.t, h.n, 'combat'); });
    };`, all: false },
  { name: 'N · 「攻击时」技能倒序入栈（右→左）', id: 'KW-技能入栈顺序（左→右）',
    from: '    us.forEach(function (u) {\n      // CC-02 黄盖（统帅）：攻击时施放技能「火攻」×1（Lv1）/ ×2（Lv2+）',
    to: '    us.slice().reverse().forEach(function (u) {\n      // CC-02 黄盖（统帅）：攻击时施放技能「火攻」×1（Lv1）/ ×2（Lv2+）', all: false },
  // —— 以下验证的是**界面**（ui_test.js）——
  { name: 'L · 我方战场不渲染（位置表被跳过 → 画面上少人）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "    var foe = L.foeField[i], my = L.myField[i], isGhost = !!L.ghost[i];",
    to: '    var foe = L.foeField[i], my = null, isGhost = false;   /* 反证：我方战场不渲染 */', all: false },
  // ⭐ 本次线上崩溃的根因：界面 `$(id)` 要了一个 HTML 里**不存在**的 id（改版时 id 改了名、渲染没跟着改）。
  //    故意挑一个"有 `if(!el) return;` 兜底"的调用点（renderPips 不会抛异常）——
  //    这样只有**新的「未声明 id 记账」机制**能抓到它，`window.__uiError` 那条路抓不到，反证才算真验到点上。
  { name: 'O · 界面引用了 HTML 不存在的 id（主按钮取不到 → 点不动）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "function setMainBtn(cfg) {\n  var b = $('#mainBtn');",
    to: "function setMainBtn(cfg) {\n  var b = $('#mainBtnTYPO');   /* 反证：引用了不存在的 id */\n  if (!b) return;", all: false },
  // ⭐ 2026-10-11 用户报的坑：拍 7 一打同步、对手一过牌 → **栈与战斗一起被结算**，
  //    剩下那一方再也拿不到拍 7 窗口（"这里法术栈结算后，就直接结算攻击与格挡，哪里还可以再行动一次？"）。
  //    种法：把 step 的栈分支改回"在拍 7 顺手结算战斗"。
  { name: 'P · 拍 7 栈上过牌 = 栈＋战斗一次性结算（跳过剩余窗口）', id: 'KW-拍7法术',
    from: '        resolveStack(g);\n        if (g.winner !== null) return;\n        if (g.combat) {',
    to: '        resolveStack(g);\n        if (g.winner !== null) return;\n        if (g.combat && curBeat === 7) { resolveCombat(g, g.combat); if (g.winner === null) finishCombat(g); return; }\n        if (g.combat) {', all: false },
  // ⭐ 用户报的"先打法术再摆人就有 BUG"：把"选出击"重新排到"选目标"之前 → 点单位被记成出击。
  { name: 'Q · 拍 3 拖到轨上不生效（不写入上阵草稿）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "  ui.attackers[uid] = lane;",
    to: '  /* 反证：不写入上阵草稿 */', all: false },
  // ⭐ 剧本3 现在必须**走完拍 7 窗口**才可能吃到伤害（2026-10-11 起）。把它改回"永不自结算"
  //    → 城池伤害 = 0、四条对位全错 → 剧本3 必红。这条验证的是"剧本3 真的压在拍 7 结算路径上"。
  { name: 'R · 拍 7 窗口永不结算战斗（连续两次过牌失效）', runner: 'sim_scenarios.js',
    id: '剧本3',
    from: '        if ((cb.pass7 || 0) >= 2) {',
    to: '        if ((cb.pass7 || 0) >= 99) {', all: false },
  // ⭐ 2026-10-12 用户实测报的：「拉美西斯二世的 Lv2 到 Lv3 达成了升级条件但无法升级」。
  //    病根是三处叠加 → 三个反证各自只验一处（单点失败才看得清）。
  { name: 'S · 统帅等级上限写死 2（Lv2→Lv3 永远升不上去）', id: 'CH-01·Lv3',
    from: '  var CMD_MAX_LV = 3;', to: '  var CMD_MAX_LV = 2;', all: false },
  { name: 'T · 升级条件取错行（偏一级：Lv2 时显示的是"升 Lv4"那格 → 读成「—」）', id: 'CH-01·Lv3',
    from: "    var text = (((lvls[toLevel - 2]) || {}).upgrade_cond) || '';",
    to: "    var text = (((lvls[toLevel - 1]) || {}).upgrade_cond) || '';", all: false },
  { name: 'U · 拉美西斯 Lv3 不转移城池伤害（damageCity 的转移判定失效）', id: 'CH-01·Lv3',
    from: "    var ch = cmdUnit(d, 'CH-01');",
    to: '    var ch = null;', all: false },
  { name: 'V · 升到 Lv3 后单位身上的 level 不同步（场上永远显示 Lv1）', id: 'CH-01·Lv3',
    from: '        liveCmd.level = (liveCmd.level || 1) + 1;',
    to: '        /* 反证：不同步 level */', all: false },
  { name: 'W · 阿喀琉斯 Lv3 回合末不击杀低攻单位', id: 'GC-01·Lv3',
    from: "      if (hasCmdLv(p, 'GC-01', 3)) {",
    to: '      if (false) {', all: false },
  { name: 'X · SD-24 麦斯凯泰特不召唤神礼士兵（Lv3 开放后该触发变可达，不能静默失效）', id: 'SD-24',
    from: "    'SD-24': { turnStart: function (g, u) { var p = g.players[u.owner]; if (anyCmdLv(p, 3)) {",
    to: "    'SD-24': { turnStart: function (g, u) { var p = g.players[u.owner]; if (false) {", all: false },
  // ⭐ 2026-10-12 用户实测「点了几个按钮都没反应」——**这条是最要命的一类**：
  //    demo 原来引 3 个外部脚本；一旦单独打开 / 被单文件预览托管 → 全 404 →
  //    MUF/MUF_AI/MUF_DATA 全 undefined → restart('SD') 抛异常 → 所有 onclick 静默失效
  //    （静态骨架还在，所以"界面看起来没问题"）。而旧 ui_test 自己 require() 读源文件，
  //    **永远测不出来**。这里把"退回外链"种回去，验证新护栏真的会红。
  { name: 'Z · demo 退回外部脚本引用（单文件打开 → 全 404 → 按钮全失效）', file: DEMO, runner: 'ui_test.js', id: '20',
    from: '<script>/*=== SYNC core/engine.js ===*/',
    to: '<script src="../core/engine.js">/*=== SYNC core/engine.js ===*/', all: false },
  // 对位交互（v2.12）：把"棋盘点选格挡"的点击分支关掉 → 用户在棋盘上点不出配对。
  { name: 'Y · 拍 5 拖到来袭者不配对（不写入配对草稿）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "  ui.pairs[attackerUid] = (ui.pairs[attackerUid] === blockerUid) ? undefined : blockerUid;",
    to: '  /* 反证：不写入配对草稿 */', all: false },
  // 拖拽（v2.13）：把"可拖"判定整个关掉 → 单位不再 draggable / 也没有 dragstart → 拖不动。
  { name: 'AA · 单位不可拖（军营卡没有 dragstart）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "          card.ondragstart = function (e) {",
    to: '          card.ondragstart = null; if (0) {   /* 反证：不可拖 */', all: false },
  // 拖拽（v2.13）：来袭者不再是落点 → 把单位拖到来袭者卡上不建立配对。
  { name: 'AB · 来袭者卡不是拖放落点（拖上去不配对）', file: DEMO, runner: 'ui_test.js', id: '',
    from: "        node.ondrop = function (e) { if (e.preventDefault) e.preventDefault(); e.stopPropagation(); onLaneDrop(laneIdx); };\n      })(foe, d1.querySelector('.cc'), i);",
    to: "      })(foe, d1.querySelector('.cc'), i);   /* 反证：来袭者卡不接落点 */", all: false },
  // ⭐ 用户报的 BUG①「一放上去就动不了了」：把「待上场」卡的撤销入口摘掉 → 场景必须红。
  { name: 'AC · v2.13 补丁 「待上场」的卡不可点（没有撤销入口 → 放上去就动不了）', file: DEMO, runner: 'ui_test.js', id: '20',
    obsolete: '该缺陷类别在新宿主不复存在（新宿主没有「待上场」这个概念，上阵/格挡都是草稿态、随时可撤）',
    from: '    d.onclick = function(){ cancelPending(it.u.uid); };',
    to: '    /* 反证：不接撤销入口 */', all: false },
  // ⭐ 用户报的 BUG②「改了下拉框战场不跟着调整」：把 onBlockChange 里那次 render 拿掉 → 看板不再跟着变 → 场景必须红。
  { name: 'AD · v2.13 补丁 改下拉框后不重绘（看板停在上一次画面）', file: DEMO, runner: 'ui_test.js', id: '20',
    obsolete: '该缺陷类别在新宿主不复存在（新宿主没有「AI 档位下拉框」，不存在改下拉框后不重绘的问题）',
    from: '  render();                                   // ⭐ 立刻刷新看板（旧版漏了这一步）',
    to: '  /* 反证：不重绘 */', all: false },
  // ═══ 切片 3（2026-10-12）：四阵营全卡池的新机制，每个都要能被测试抓住 ═══
  // 锁链（赤壁）：扩散后必须**解除所有锁链** → 否则「附 10b：多次伤害只有第 1 次触发」静默失效
  //   （CB-15 连弩齐射 1 点 ×5 会变成每个单位 −5）。
  { name: 'AE · 锁链扩散后不清空（附 10b 退化成"每次伤害都扩散"）', id: '切片3·锁链②',
    from: '      clearAllChains(g);                                  // 「此后解除**所有**锁链」',
    to: '      /* 反证：扩散后不清空锁链 */', all: false },
  // defer（延迟技能）：火攻只在**拍 7、cb.pairs 已定**时求值。去掉 force → 永不求值 → 火攻整条静默失效。
  { name: 'AF · 拍 7 不把 defer 技能求值（火攻永不生效、栈滞留）', id: '切片3·火攻①',
    from: '          combatPrestrike(g, cb);\n          resolveStack(g, true);',
    to: '          combatPrestrike(g, cb);\n          resolveStack(g);', all: false },
  // 增幅（镜庭 MC-03）：「增益中**最低为 +1 的项不提高**」。删掉 → ×2 时 +1 会被放大成 +2。
  //   ⚠️ 必须在 **Lv2（×2）** 上才能验（×1.5 时 floor(1×1.5)=1 与"不放大"同值 → 分辨不出）。
  { name: 'AG · 增幅的「+1 项不提高」例外被删（×2 时 +1 被放大）', id: '切片3·增幅',
    from: '    if (Math.abs(v) === 1) return v;\n', to: '    /* 反证：去掉 +1 例外 */\n', all: false },
  // 统帅的「法术护盾 ×N」写在 **stats 行**里（keywords 字段为空）—— 旧实现恒 shield:0 → 静默抹掉。
  { name: 'AH · 统帅卡面法术护盾恒为 0（12 位统帅的护盾全被抹掉）', id: '切片3·统帅卡面护盾',
    from: '      shield: opt.isCmd ? cmdFaceShield(def, opt.level) : faceShield(def),',
    to: '      shield: 0,', all: false },
  // —— 2026-10-12 对抗性自检抓到的两个真 BUG（先修，再种回去验证用例抓得住）——
  // ① `pass()` 误用 `g.stack.length` 判"响应窗口" → 栈上只剩 defer 技能时，拍 5 的「放弃格挡」
  //    被吞成一次"响应过牌"，防守方点了没反应（AI 会顺手替他把格挡配好）。
  { name: 'AI · pass() 又按 g.stack.length 判响应窗口（拍 5「放弃格挡」被吞）', id: '切片3·拍5放弃格挡',
    from: '    if (liveStack(g)) {\n      g.stackPass++;',
    to: '    if (g.stack.length) {\n      g.stackPass++;', all: false },
  // ② 复制体（MZ-25 / MZ-06）只复制 perm、丢掉「本回合」增益 —— 与卡面「全部增益」/术语表「当前状态」不符。
  { name: 'AJ · 复制体只复制 perm、丢掉「本回合」增益', id: '切片3·复制体含本回合增益',
    from: "    ['perm', 'temp'].forEach(function (k) { (u[k] || []).forEach(function (b) { buff(g, c, b.atk, b.hp, k, true); }); });",
    to: "    (u.perm || []).forEach(function (b) { buff(g, c, b.atk, b.hp, 'perm', true); });", all: false },
  // —— 2026-10-13 用户报的 BUG：**对手打出法术（栈未结算）时，我方竟能按「宣布进攻」** ——
  //    `declareAttack` 漏挡 `liveStack` —— 响应窗口里合法动作只有【同步 / 瞬时】或「过牌」。
  { name: 'AK · 响应窗口里仍能宣布进攻（declareAttack 漏挡 liveStack）', id: '切片3·响应窗口不能宣布进攻',
    from: '    if (g.token !== p.idx || g.attacksLeft <= 0 || g.combat || liveStack(g)) return false;',
    to: '    if (g.token !== p.idx || g.attacksLeft <= 0 || g.combat) return false;', all: false },
  // —— 2026-10-13 用户裁决：**锁链 = 减益效果** ⇒ 法术护盾 与 MZ-10 都要挡 ——
  { name: 'AL · 锁链不走 shieldBlocks（带护盾的敌方照样被挂锁链）', id: '切片3·锁链被法术护盾挡',
    from: '    if (shieldBlocks(g, u)) return false;\n    u.chain = true;', to: '    u.chain = true;', all: false },
  { name: 'AM · applyChain 不查 MZ-10 的 noDebuff（承镜重甲照样被挂锁链）', id: '切片3·锁链被承镜重甲挡',
    from: "    if (u.noDebuff && fromFoe) { log(g, '  └ ' + u.name + '【承镜重甲】不受来自敌方的减益（锁链被免疫）'); return false; }\n",
    to: '', all: false },
  { name: 'AN · CB-10 两段只吃一层护盾（锁链那段不消耗层数）', id: '切片3·CB-10 两段吃两层护盾',
    from: '    if (shieldBlocks(g, u)) return false;\n    u.chain = true;', to: '    u.chain = true;', all: false },
  // —— 2026-10-13 **二次裁决后**：**AOE 也触发锁链扩散**（旧的「多目标不扩散」`opts.area` 已删）——
  //   ⚠️ 注意：`opts.area` 已从 `damage()` 删除，所以"种回 area"**不再是有效反证**（传了也没用）。
  //   有效反证 = 在**各多目标调用点**挂 `{ noChain: true }`（等价于"这张 AOE 不扩散"，与新用例的断言正相反）。
  //   4 条各验一处（单点失败才看得清是哪一个点位漏了扩散）。
  { name: 'AO · SD-16 多目标挂 noChain（= AOE 不扩散）', id: '切片3·多目标 AOE 触发锁链扩散',
    from: "      foeOrder(g, p).forEach(function (e) { damage(g, e, e.zone === 'field' ? 2 : 1, 'spell'); });",
    to: "      foeOrder(g, p).forEach(function (e) { damage(g, e, e.zone === 'field' ? 2 : 1, 'spell', { noChain: true }); });", all: false },
  { name: 'AP · SD-16 退回"两段（额外 1 点）"实现（该吃 2 层护盾）', id: '切片3·SD-16 只吃一层护盾',
    from: "      foeOrder(g, p).forEach(function (e) { damage(g, e, e.zone === 'field' ? 2 : 1, 'spell'); });",
    to: "      foeOrder(g, p).forEach(function (e) { damage(g, e, 1, 'spell'); });\n      foeOrder(g, p).forEach(function (e) { if (alive(e) && e.zone === 'field') damage(g, e, 1, 'spell'); });", all: false },
  { name: 'AQ · GD-09 多目标挂 noChain（= AOE 不扩散）', id: '切片3·多目标 AOE 触发锁链扩散',
    from: "l.forEach(function (e) { damage(g, e, 2, 'spell'); });",
    to: "l.forEach(function (e) { damage(g, e, 2, 'spell', { noChain: true }); });", all: false },
  { name: 'AR · SD-15 亡语多目标挂 noChain（= AOE 不扩散）', id: '切片3·多目标 AOE 触发锁链扩散',
    from: "damage(g, e, 3, 'skill');", to: "damage(g, e, 3, 'skill', { noChain: true });", all: false },
  { name: 'AS · GC-01 Lv2 多目标挂 noChain（= AOE 不扩散）', id: '切片3·多目标 AOE 触发锁链扩散',
    from: "foeOrder(g, p, function (e) { return e.hp >= 5; }).forEach(function (e) { damage(g, e, 2, 'spell'); });",
    to: "foeOrder(g, p, function (e) { return e.hp >= 5; }).forEach(function (e) { damage(g, e, 2, 'spell', { noChain: true }); });", all: false },
  // —— 2026-10-13 新增两处守护（同日一起改出来的）——
  { name: 'AT · damage() 不挡已阵亡单位（扩散打死后又被二次击杀 → 亡语重复）', id: '切片3·多目标 AOE 触发锁链扩散',
    from: "if (!u || n <= 0 || !alive(u)) return;", to: "if (!u || n <= 0) return;", all: false },
  { name: 'AU · 多目标结算顺序改成倒序（不再"军营从左→右"）', id: '切片3·多目标结算顺序',
    from: "return unitRank(p, a) - unitRank(p, b);", to: "return unitRank(p, b) - unitRank(p, a);", all: false },
  // —— 2026-10-13 用户裁决定稿：**被【法术护盾】完全挡下 ⇒ 不触发扩散、链保留**（维持现状） ——
  { name: 'AV · 被完全挡下时仍进锁链分支（= 全挡也扩散、也清链）', id: '切片3·护盾全挡⇒不扩散',
    from: "      if (shieldBlocks(g, u, opts)) return;\n      trackSpellDmg(g, u, n);",
    to: "      if (shieldBlocks(g, u, opts) && !u.chain) return;\n      trackSpellDmg(g, u, n);", all: false },
  // —— 2026-10-13 用户裁决：**织镜的目标排除千镜织华自己** ——
  { name: 'AW · 织镜不排除千镜织华自己（MC-01 自我指数强化：1/2 → 2/4 → 4/8）', id: '切片3·织镜排除自身',
    from: "strongest(p, { filter: function (x) { return x !== mc; } })", to: "strongest(p)", all: false },
  // —— 2026-10-13 AI 策略分层（难度档）：strong 档的三处强化各一条反证（锚点在 core/ai.js）——
  { name: 'AX · strong 不再"白送格挡"（城主会被打穿时也不挡）', id: '切片3·AI strong 差异化', file: AIJ,
    from: "return AI.autoBlock(game, cb, { allowChump: total >= cb.def.cityHp });", to: "return AI.autoBlock(game, cb);", all: false },
  { name: 'AY · strong 的伤害法术不再优先一击必杀（退回只按身材）', id: '切片3·AI strong 差异化', file: AIJ,
    from: "var dmg = AI.DMG[id] || 0;", to: "var dmg = 0;", all: false },
  { name: 'AZ · lethal 改成"乐观版"（照搬无格挡游戏的假设）', id: '切片3·AI lethal 保守预判', file: AIJ,
    from: "var vals = send.map(function (u) { return u.atk; }).sort(function (a, b) { return a - b; });",
    to: "var vals = send.map(function (u) { return u.atk; }).sort(function (a, b) { return b - a; });", all: false },
  // —— 2026-10-13 样例卡组：显式卡组的合法性校验不许被绕过 ——
  { name: 'BE · 信息面板不渲染（对手手牌背面缺失 → 闸门 J 必红）',
    file: DEMO, runner: 'ui_test.js', id: '',
    from: "  renderOppHand(b);",
    to: '  /* 反证：不渲染对手手背 */', all: false },
  { name: 'BD · 位置表失效（军营不让位 → 同一单位在军营与战场各显示一份）',
    file: DEMO, runner: 'ui_test.js', id: '',
    from: "    if (bs >= 0 && L.myBench[bs] === u) delete L.myBench[bs];",
    to: '    /* 反证：军营不让位（同一单位两处都在） */', all: false },
  { name: 'BC · 草稿残影（打完一场后战场仍显示已回营的单位：草稿态没按窗口清）',
    file: DEMO, runner: 'ui_test.js', id: '',
    from: "function draftActive(kind) {\n  var t = G && G.pending ? G.pending.type : null;\n  return t === kind;\n}",
    to: 'function draftActive(kind) { return true;   /* 反证：草稿永远算"在窗口里" */ }', all: false },
  { name: 'BG · 取消进攻返还了 attacksLeft（= 宣布已把拍2送给对手，返还会让对手循环白赚战前回合）',
    id: 'GD-19c',
    from: "      g.combat = null; g.pending = null; g.phase = 'action'; g.active = p.idx; g.passCount = 0;",
    to: "      g.combat = null; g.pending = null; g.phase = 'action'; g.active = p.idx; g.passCount = 0;\n      g.attacksLeft++;   /* 反证：返还攻击机会 */", all: false },
  { name: 'BF · 军营「家格」与数组脱钩不校正（单位凭空消失 / 两单位同格）',
    obsolete: '退役原因：该缺陷由 ui_stress 首跑抓到（30 局 6 红）；修复分两层（引擎 benchNorm 校正家格 + UI 位置表按数组真值取），实测单独回退任一层都不复现（互为冗余防线），同时回退在后续构建下亦不可复现 => 单文件锚点无法构造必红。有效性证据 = ui_stress 前后对照（修复前 30 局 6 红 => 修复后 0 红）。',
    runner: 'ui_stress.js', id: '',
    from: "    var bb = p.bench;\n    for (var j = 0; j < R.BENCH; j++) if (bb[j] && bb[j].benchSlot !== j) bb[j].benchSlot = j;",
    to: '    /* 反证：不校正家格 */', all: false },
  { name: 'BB · 「本回合」加血过期只封顶不扣减（受伤单位白赚临时血）', id: 'SD-22',
    from: "        u.temp = [];\n        if (gain && u.hp > 0) u.hp = Math.max(1, u.hp - gain);\n        sync(u);",
    to: '        u.temp = []; sync(u);   /* 反证：退回旧行为（只封顶不扣减） */', all: false },
  { name: 'BA · 显式卡组不校验张数（29 张也会被当成合法）', id: '切片3·非法卡组必须被拒绝',
    from: "    if (ids.length !== need) return '常规牌张数不对：' + ids.length + ' ≠ ' + need;",
    to: "    if (false) return '常规牌张数不对：' + ids.length + ' ≠ ' + need;", all: false },
  // —— 2026-10-18 CH-03：Lv2 升级用 CARD[] 取统帅（统帅在 CMDR 表）会抛异常 ——
  { name: 'BV · 克利奥帕特拉 Lv2 升级用 CARD 取统帅（抛异常）', id: 'CH-03·Lv2升级',
    from: "      pushHand(g, p, inst(CMDR['CH-03'], p.idx, 'commander'));",
    to: "      pushHand(g, p, inst(CARD['CH-03'], p.idx, 'commander'));", all: false },
  // —— 2026-10-18 GC-02：Lv2/Lv3 的 attack 触发器本轮才补上（旧版只有注释，没有实现）——
  { name: 'BX · 赫拉克勒斯攻击触发器整个不存在（Lv2/Lv3 静默空转）', id: 'GC-02·Lv2',
    from: '    attack: function (g, u) {', to: '    attack__DISABLED: function (g, u) {', all: false },
  { name: 'BY · 天赐神力漏乘 2（每 10 点只造成 1 点）', id: 'GC-02·Lv3',
    from: '        var dmg = Math.floor(u.atk / 10) * 2;', to: '        var dmg = Math.floor(u.atk / 10);', all: false },
  // —— 2026-10-18 规则缺口裁决 2/3/8 ——
  { name: 'CC · 栈非空时又禁掉【瞬时】（回到裁决前）', id: '裁决2·瞬时随时可打',
    from: "      if (c.def.spell_speed === '慢速') return false;",
    to: "      if (c.def.spell_speed !== '快速') return false;", all: false },
  { name: 'CD · 不校验统帅阵营（沙河城池可带苍穹统帅）', id: '裁决3·统帅阵营校验',
    from: '    if (cmdId && CMDR[cmdId] && CMDR[cmdId].faction_code !== p.faction) {',
    to: '    if (false) {', all: false },
  { name: 'CE · 任何统帅牌都去升级"第一个在场统帅"（异名跨升）', id: '裁决8·同名才升级',
    from: "      var liveCmd = cmdUnit(p, c.cardId);\n      if (!liveCmd) return true;",
    to: "      var liveCmd = cmdUnits(p)[0];\n      if (!liveCmd) return true;", all: false },
  { name: 'CF · 退回单统帅槽（场上已有统帅就不能再打别的统帅）', id: '裁决8·同名才升级',
    from: "      var liveCmd = cmdUnit(p, c.cardId);\n      if (!liveCmd) return true;",
    to: "      if (cmdUnits(p).length) return false;\n      var liveCmd = null;\n      if (!liveCmd) return true;", all: false },
  { name: 'CG · 不要求"至少 1 张主城邦统帅"（可全外邦）', id: '裁决3c·无主城邦统帅被拒',
    from: "    if (!main) return '统帅里至少要有 1 张属于主城邦 ' + faction;",
    to: "    if (false) return '';", all: false },
  { name: 'CH · 不限制统帅阵营数（可跨 3 城邦）', id: '裁决3d·三城邦统帅被拒',
    from: "    if (fk.length > maxF) return '统帅阵营数超过 ' + maxF + '：' + fk.join(' / ');",
    to: "    if (false) return '';", all: false },
  { name: 'CI · 常规牌又要求含主城邦（旧口径，误拒跨城邦卡组）', id: '裁决3e·常规牌不必含主城邦',
    from: "    // ⭐ 2026-10-18 用户改判：**常规牌不要求含主城邦**（≤2 阵营即可）。\n    //    只有\"统帅\"才要求至少 1 张主城邦（见 validateCommanders）。\n    return null;",
    to: "    if (fk.indexOf(faction) < 0) return '卡组阵营不含本局阵营 ' + faction;\n    return null;", all: false },
];
const FILES = [ENG, DEMO, AIJ];

/* ⛔⛔ 快照机制（2026-10-13 重写：**不能依赖删除文件**）
 *   本沙箱里 `fs.unlinkSync` 会被 `node-safe-delete-shim` 拦截并抛错 ⇒
 *   旧实现"还原后 unlink 快照"是**静默失败**的（.sh 把 stderr 重定向到 /dev/null 了），
 *   于是磁盘上残留旧快照 → 下一次 restore 用它回滚 → **把之后的新改动一起冲掉**
 *   （实测：刚加进 `core/engine.js` 的 `opt.ai0/ai1` 被吃掉，card_test 105/105 → 104/105）。
 *   ⇒ 改为**哨兵内容**表示"无有效快照"：清理只用 `writeFileSync`，**一步都不删文件**。
 *   ⇒ 且**每次开跑先 `restoreAll()`**（幂等）再取新快照，任何残留旧快照都不会被误用。
 *   （.sh 另有"基线自检 + 跑前跑后 md5 指纹比对"兜底。） */
const SENTINEL = '/* __muf_no_snapshot__ */\n';
function snapPath(f) { return f + '.orig'; }
function hasSnap(f) {
  if (!fs.existsSync(snapPath(f))) return false;
  try {
    var t = fs.readFileSync(snapPath(f), 'utf8');
    return t.length > 64 && t.indexOf('__muf_no_snapshot__') < 0;
  } catch (e) { return false; }
}
function dropSnap(f) { try { fs.writeFileSync(snapPath(f), SENTINEL); } catch (e) { /* ignore */ } }
function restoreAll() {
  var n = 0;
  FILES.forEach(function (f) {
    if (!hasSnap(f)) return;
    fs.writeFileSync(f, fs.readFileSync(snapPath(f), 'utf8'));
    dropSnap(f); n++;
  });
  return n;
}
const arg = process.argv[2];
if (arg === 'count') { console.log(cases.length); process.exit(0); }
if (arg === 'restore') {
  var rn = restoreAll();
  console.log('已还原被改文件：' + rn + ' 个' + (rn === 0 ? '（无残留快照，说明已干净）' : ''));
  process.exit(0);
}
const i = parseInt(arg, 10);
const c = cases[i];
if (!c) { console.log('用法：node verify_fixes.js <0..' + (cases.length - 1) + '|restore>'); process.exit(2); }
// ⏸ 已废弃案：锚点指向已退役的旧宿主，**不种 bug、直接报废**（不污染源码）
if (c.obsolete) { console.log(c.name + ' || OBSOLETE || ' + c.obsolete); process.exit(0); }
const TARGET = c.file || ENG;
var dirty = restoreAll();                                   // ① 幂等：先把任何残留快照还原掉
if (dirty) console.log('（⚠️ 预警）开跑前发现并还原了 ' + dirty + ' 个残留快照 —— 上一次没还原干净；已修正');
dropSnap(TARGET);                                           // ② 再从"已还原的当前内容"取一份新鲜快照
fs.writeFileSync(snapPath(TARGET), fs.readFileSync(TARGET, 'utf8'));
const orig = fs.readFileSync(snapPath(TARGET), 'utf8');
let s = orig;
/* ⚠️ 有的源文件是 CRLF（core/engine.js），而本文件的 from/to 字面量是 LF。
 * 直接 replace 会因换行不一致而「锚点未命中」。这里按源文件实际换行风格归一后再匹配。 */
const NL = s.indexOf('\r\n') >= 0 ? '\r\n' : '\n';
const norm = function (t) { return t.replace(/\r?\n/g, NL); };
const from = norm(c.from), to = norm(c.to);
s = c.all ? s.split(from).join(to) : s.replace(from, to);
if (s === orig) { console.log('MISS'); process.exit(3); }
fs.writeFileSync(TARGET, s);
// 输出格式：NAME || RUNNER || TESTID   （RUNNER 默认 card_test.js）
console.log(c.name + ' || ' + (c.runner || 'card_test.js') + ' || ' + c.id);
