/* ============================================================================
 * core/journey_mods.js —— 征途模式：12 个强化道具
 * ----------------------------------------------------------------------------
 * 规则（规格书 §5）：
 *   · 池 A（4 个）只能装在统帅 / 常规单位牌上；池 B（8 个）只能装在法术牌上
 *   · 每张牌最多 4 个道具；同一道具可重复装
 *   · 装备后立即生效，作用于这张牌的**所有形态**（手牌 / 牌库 / 场上）
 *   · 同名道具可叠加（除标注"不可叠"的）
 *
 * 实现：道具挂在牌实例的 c.mods 上；单位打出时由 journey.js 拷到 u.mods。
 *       效果全部通过 engine 的钩子 / TRIG 触发，不改引擎逻辑。
 * ============================================================================ */
(function (g) {
  var M = g.MUF, F = M && M.fx;
  if (!M || !F) { console.warn('[mods] 引擎未就绪'); return; }

  /* ---------------- 数据 ---------------- */
  var MODS = [
    /* ---- 池 A：统帅 + 单位 ---- */
    { id: 'MD', name: '殉道', pool: 'A', type: '代价', vp: 2.0, stack: true,
      text: '打出此牌以及此牌阵亡时，对敌方城邦造成 1 点伤害',
      cost: '此牌 −0/−2（装备即生效，生命值最低为 1）' },
    { id: 'YJ', name: '愈坚', pool: 'A', type: '触发', vp: 2.5, stack: true,
      text: '受到伤害并存活时，此牌获得 +0/+2', cost: '无' },
    { id: 'CL', name: '淬炼', pool: 'A', type: '触发', vp: 2.5, stack: true,
      text: '回合开始时，此牌获得 +2/+0 或 +0/+2（随机）', cost: '无' },
    { id: 'SG', name: '首功', pool: 'A', type: '属性', vp: 2.0, stack: false,
      text: '赋予此牌【决斗】；此牌击杀单位时，我方获得 2 点能量', cost: '无' },

    /* ---- 池 B：法术 ---- */
    { id: 'SJ', name: '速记', pool: 'B', type: '规则', vp: 1.6, stack: true,
      text: '此牌费用 −1', cost: '无' },
    { id: 'ZL', name: '战利', pool: 'B', type: '触发', vp: 1.5, stack: true,
      text: '若此牌击杀了单位，我方召唤 1 个「火计船」', cost: '无',
      req: '只能给伤害型法术牌' },
    { id: 'YL', name: '余力', pool: 'B', type: '触发', vp: 2.0, stack: true,
      text: '打出此牌时抽 1 张牌；若无牌可抽，改为赋予我方最强单位 +2/+2', cost: '无' },
    { id: 'NS', name: '浓缩', pool: 'B', type: '代价', vp: 1.5, stack: true,
      text: '此牌的法术伤害 +1', cost: '此牌费用 +1',
      req: '只能给伤害型法术牌' },
    { id: 'TS', name: '铁索', pool: 'B', type: '触发', vp: 2.0, stack: true,
      text: '打出此牌时，赋予两名最弱敌方单位【锁链】', cost: '无' },
    { id: 'BS', name: '背水', pool: 'B', type: '规则', vp: 1.6, stack: true,
      text: '我方城邦血量少于一半时，此牌费用 −2', cost: '无' },
    { id: 'KF', name: '馈赠', pool: 'B', type: '触发', vp: 1.5, stack: true,
      text: '打出此牌时，赋予我方最强单位 +1/+1', cost: '无' },
    { id: 'BJ', name: '波及', pool: 'B', type: '触发', vp: 1.5, stack: true,
      text: '打出此牌时，对敌方最弱单位造成 2 点伤害', cost: '无' }
  ];
  var BY_ID = {};
  MODS.forEach(function (m) { BY_ID[m.id] = m; });

  var MAX_PER_CARD = 4;

  /* ---------------- 装载 ---------------- */
  function modsOf(card) { return (card && card.mods) || []; }
  function hasMod(card, id) { return modsOf(card).indexOf(id) >= 0; }
  function countMod(card, id) { return modsOf(card).filter(function (x) { return x === id; }).length; }

  J_equip = function (card, modId, p) {
    var m = BY_ID[modId];
    if (!m || !card) return false;
    if (modsOf(card).length >= MAX_PER_CARD) { if (p) F.log({ log: [] }, ''); return false; }   // 每张牌 4 个上限
    if (!m.stack && hasMod(card, modId)) return false;          // 不可叠
    // 需求：池 A 只能给单位/统帅，池 B 只能给法术
    var isSpell = (card.def && card.def.type === '法术') || card.kind === 'arm';
    if (m.pool === 'A' && isSpell) return false;   // 池 A 只能装单位/统帅
    if (m.pool === 'B' && !isSpell) return false;  // 池 B 只能装法术

    card.mods = card.mods || [];
    card.mods.push(modId);
    applyInstant(card, m, p);
    return true;
  };

  // 装备瞬间生效的部分（数值/费用）
  function applyInstant(card, m, p) {
    // 殉道的 −0/−2 不在这里改（牌没有血量），改为上场时扣，见 unitPlaced / commanderSummoned
    if (m.id === 'SJ') card.costMod = (card.costMod || 0) - 1;   // 费用 −1
    if (m.id === 'NS') card.costMod = (card.costMod || 0) + 1;   // 费用 +1
  }

  /* ---------------- 效果：钩子 ---------------- */
  var H = {};

  // 单位牌打出：拷 mods → 应用数值 / 给关键词
  var prevPlaced = (M.hooks && M.hooks.onUnitCardPlaced) || null;

  H.unitPlaced = function (game, p, c, u) {
    if (c.mods && c.mods.length) {
      u.mods = c.mods.slice();
      c.mods.forEach(function (id) {
        if (id === 'MD') {
          // 殉道：−0/−2，生命值最低为 1
          var cut = Math.min(2, Math.max(0, u.hp - 1));
          if (cut > 0) { F.buff(game, u, 0, -cut, 'perm', true); F.log(game, '  └ 【殉道】' + u.name + ' 上场 −0/−' + cut + '（' + u.hp + ' 血）'); }
        }
        if (id === 'SG' && !F.hasKw(u, '决斗')) F.grantKw(game, u, '决斗', 'perm');
      });
      if (c.mods.indexOf('MD') >= 0) {
        F.log(game, '  └ 【殉道】打出：对敌方城邦 1 点');
        F.damageCity(game, game.players[1 - p.idx], 1, 'skill');
      }
    }
  };

  // 统帅召唤：同样的应用（道具可以装在统帅上）
  var prevSummoned = (M.hooks && M.hooks.onCommanderSummoned) || null;
  H.commanderSummoned = function (game, p, c, u) {
    if (c.mods && c.mods.length) {
      u.mods = (u.mods || []).concat(c.mods);
      c.mods.forEach(function (id) {
        if (id === 'MD') {
          var cut2 = Math.min(2, Math.max(0, u.hp - 1));
          if (cut2 > 0) { F.buff(game, u, 0, -cut2, 'perm', true); F.log(game, '  └ 【殉道】' + u.name + ' 上场 −0/−' + cut2 + '（' + u.hp + ' 血）'); }
        }
        if (id === 'SG' && !F.hasKw(u, '决斗')) F.grantKw(game, u, '决斗', 'perm');
      });
    }
  };

  // 受伤并存活
  H.onUnitHurt = function (game, u, n) {
    if (!u || !(u.hp > 0)) return;
    var job = countMod(u, 'YJ');
    if (job > 0) { F.buff(game, u, 0, 2 * job, 'perm', false, { noAmp: true }); F.log(game, '  └ 【愈坚】' + u.name + ' 受伤存活 → +0/+' + (2 * job)); }
  };

  // 阵亡（殉道：对城 1 伤）
  H.onUnitLeft = function (game, p, u, cause, card) {
    var n = countMod(u, 'MD');
    if (n > 0) {
      F.damageCity(game, game.players[1 - p.idx], n, 'skill');
      F.log(game, '  └ 【殉道】阵亡：对敌方城邦 ' + n + ' 点');
    }
    if (card) p.deck.push(card);
    return true;
  };

  // 击杀（首功：击杀得 2 能量；战利：法术击杀召唤火计船）
  H.onUnitKill = function (game, dead, killerIdx) {
    if (killerIdx == null) return;
    var p = game.players[killerIdx];
    if (!p) return;
    // 首功：击杀者身上有 SG
    F.aliveUnits(p).forEach(function (x) {
      var n = countMod(x, 'SG');
      if (n > 0) {
        p.energy += 2 * n;
        F.log(game, '  └ 【首功】击杀 → 获得 ' + (2 * n) + ' 点能量（现 ' + p.energy + '）');
      }
    });
    // 战利：本回合打出的伤害法术带 ZL
    if (game._lastDmgSpell && hasMod(game._lastDmgSpell, 'ZL')) {
      F.summon(game, p, 'CB-24');
      F.log(game, '  └ 【战利】法术击杀 → 召唤火计船');
    }
  };

  // 回合结束：淬炼（随机 +2/+0 或 +0/+2）
  var prevTurnEnd = (M.hooks && M.hooks.onTurnEnd) || null;
  H.turnEnd = function (game) {
    game.players.forEach(function (p) {
      p.supply = 0;
      F.aliveUnits(p).forEach(function (u) {
        var n = countMod(u, 'CL');
        for (var i = 0; i < n; i++) {
          if (game.rng() < 0.5) F.buff(game, u, 2, 0, 'perm', false, { noAmp: true });
          else F.buff(game, u, 0, 2, 'perm', false, { noAmp: true });
        }
        if (n) F.log(game, '  └ 【淬炼】' + u.name + ' 回合成长（×' + n + '）');
      });
    });
  };

  // 法术结算后：余力 / 铁索 / 馈赠 / 波及
  H.spellResolved = function (game, p, c) {
    var mods = modsOf(c);
    if (mods.length) {
      mods.forEach(function (id) {
        if (id === 'YL') {
          if (p.deck.length) { F.draw(p, game, true); F.log(game, '  └ 【余力】抽 1 张'); }
          else {
            var s = F.strongest(p);
            if (s) { F.buff(game, s, 2, 2, 'perm'); F.log(game, '  └ 【余力】牌库已空 → 最强单位 +2/+2'); }
          }
        }
        if (id === 'TS') {
          var cand = F.foeUnits(game, p).slice().sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp); }).slice(0, 2);
          cand.forEach(function (x) { F.applyChain(game, x, p.idx); });
          if (cand.length) F.log(game, '  └ 【铁索】给 ' + cand.map(function (x) { return x.name; }).join('、') + ' 上锁链');
        }
        if (id === 'KF') {
          var s2 = F.strongest(p);
          if (s2) { F.buff(game, s2, 1, 1, 'perm'); F.log(game, '  └ 【馈赠】' + s2.name + ' +1/+1'); }
        }
        if (id === 'BJ') {
          var w = F.foeUnits(game, p).slice().sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp); })[0];
          if (w) { F.damage(game, w, 2, 'spell'); F.log(game, '  └ 【波及】对 ' + w.name + ' 造成 2 点伤害'); }
        }
      });
    }
    game._lastDmgSpell = c;                          // 供"战利"识别
    // ⚠️ 这里**不要** push 回库 —— journey.onSpellResolved 已经做过了，
    //    两处都 push 会让这张牌在牌库里出现两次（实测：埃癸斯被洗回两遍，牌数 8→9）
  };

  /* ---------------- 动态费用（背水 / 浓缩） ---------------- */
  M.registerCostHook && M.registerCostHook(function (c, p) {
    var red = 0;
    if (hasMod(c, 'BS') && p.cityHp * 2 < p.maxCityHp) red += 2;
    return red;
  });

  /* ---------------- 补给：抽 5 选 2 ---------------- */
  J_drawSupply = function (game, n) {
    var pool = MODS.slice();
    var out = [];
    n = n || 5;
    for (var i = 0; i < n; i++) out.push(pool[Math.floor(game.rng() * pool.length)]);
    return out;
  };

  g.MUF_MODS = {
    list: MODS, byId: BY_ID,
    equip: J_equip, has: hasMod, count: countMod,
    drawSupply: J_drawSupply,
    MAX_PER_CARD: MAX_PER_CARD
  };
  // ⚠️ 这里的 unitPlaced / commanderSummoned / turnEnd 由 journey.js 在**它自己的钩子里**调用，
  //    不走 registerHooks —— 否则会覆盖 journey 的循环牌库逻辑（牌会被 push 两次）。
  g.MUF_MODS_HOOKS = H;
  // ⭐ 2026-11-16：同样改成开局才挂（demo 单文件会把本文件一起内联进主产物）。
  //   标准模式没有 u.mods，这两个钩子即便挂着也是空转 —— 但"空转"仍是多一次函数调用，
  //   而且与 journey.js 的 arm/disarm 必须同生命周期，否则从征途退回主页再开标准局会残留。
  H.arm = function () {
    if (H.onUnitHurt) M.registerHooks({ onUnitHurt: H.onUnitHurt });
    if (H.onUnitKill) M.registerHooks({ onUnitKill: H.onUnitKill });
  };
  H.disarm = function () {
    if (M.hooks) { delete M.hooks.onUnitHurt; delete M.hooks.onUnitKill; }
  };

  console.log('[mods] 已注册 12 个强化道具');
})(globalThis);
