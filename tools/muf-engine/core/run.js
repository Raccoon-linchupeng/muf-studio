/* ============================================================================
 * core/run.js —— 征途模式：一次完整的 run（6 关 + 补给 + RANK）
 * ----------------------------------------------------------------------------
 * 职责：只管"局与局之间"——关卡推进、城血继承、敌方构筑、补给。
 * 单局规则在 journey.js；战斗在 engine.js。三层不互相越界。
 *
 * 加载顺序：slice_v1 → journey_cards → journey_heroes → engine
 *          → journey_effects → journey → run → ai
 * ============================================================================ */
(function (g) {
  var M = g.MUF, J = g.MUF_JOURNEY, HEROES = g.MUF_JOURNEY_HEROES;
  if (!M || !J || !HEROES) { console.warn('[run] 依赖未就绪'); return; }

  /* ---------------- 数值表（规格书 §8/§9） ---------------- */
  var R = {
    FOE_CITY: [20, 25, 30, 35, 40, 45, 50],           // 第 1..7 关
    HERO_CITY: { 'GC-01': 26, 'MC-03': 28, 'CC-02': 30, 'CH-01': 34 },
    LEVELS_BY_RANK: [4, 4, 5, 5, 6, 6, 7, 7],          // RANK 0..7 → 关卡数
    HEAL_AT: [3, 6],                                    // （已由营地节点取代，保留常量做兼容）
    HEAL: 8,                                            // 营地回血量
    RAGE_FROM_RANK: 5,                                  // RANK≥5 起，第 5 回合开始狂暴
    RAGE_TURN: 5
  };

  /* ---------------- 敌方（暗黑万械宫） ---------------- */
  var FOE_CMD = ['DM-C1', 'DM-C2', 'DM-C3'];           // 三位「无终恨意」
  var FOE_BOSS = 'DM-C4';                              // 关底：机械造物主
  // ⭐ 2026-11-20 用户定：1-3 关三统帅各一关，4-6 关再来一轮，第 7 关才是机械造物主
  var FOE_SEQ = ['DM-C1', 'DM-C2', 'DM-C3', 'DM-C1', 'DM-C2', 'DM-C3', 'DM-C4'];
  // 8 单位 + 12 法术（规格书 §7.3/§7.4 全部 20 张）
  var FOE_UNITS = ['SD-10', 'SD-15', 'CB-13', 'CB-17', 'MZ-02', 'DM-01', 'DM-02', 'DM-03'];
  var FOE_SPELLS = ['GD-15', 'GD-24', 'CB-05', 'CB-15', 'CB-18', 'MZ-19', 'MZ-20', 'SD-09', 'SD-20', 'DM-04', 'DM-05', 'DM-06'];
  var FOE_POOL = FOE_UNITS.concat(FOE_SPELLS);

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      var t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }
  function pickN(arr, n, rng) {
    var a = arr.slice();
    for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; }
    return a.slice(0, Math.min(n, a.length));
  }

  /* ---------------- 路线（一条路，无分支） ----------------
     节点类型：battle / camp / boss。营地插在第 2、4 场战斗之后（不插在 Boss 之后）。
     长度可变：RANK 0-1 是 4 场战斗，RANK 6-7 是 7 场，营地额外加节点。 */
  function buildRoute(totalLevels) {
    // 2026-11-20：营地节点废弃 —— 改为"每关后二选一补给"（取强化 / 修城墙）
    var route = [];
    for (var i = 1; i <= totalLevels; i++) route.push(i === totalLevels ? 'boss' : 'battle');
    return route;
  }

  /* ---------------- 建 run ---------------- */
  J.newRun = function (opt) {
    opt = opt || {};
    var hero = HEROES.filter(function (h) { return h.id === (opt.hero || 'GC-01'); })[0] || HEROES[0];
    var rank = Math.max(0, Math.min(7, opt.rank || 0));
    var seed = opt.seed || Math.floor(Math.random() * 1e9);
    var cityMax = R.HERO_CITY[hero.id] || 30;
    var run = {
      seed: seed, rank: rank,
      hero: hero,
      deck: opt.deck || pickN(hero.deck, 7, mulberry32(seed)),   // 10 选 7（暂随机，UI 阶段改为玩家选）
      city: cityMax, maxCity: cityMax,
      level: 1,             // 第几场战斗（1-based，敌城梯度按它查）
      node: 0,              // 当前走到路线上的第几个节点
      route: buildRoute(R.LEVELS_BY_RANK[rank]),
      cmdLevel: 1,          // 统帅等级跨关保留（专属牌存在的前提）
      needOpening: true,    // 开局五选二（只玩家拿，敌方不拿）
      totalLevels: R.LEVELS_BY_RANK[rank],
      buffs: {},            // 营地整备：{cardId: {a,h}} 永久 +攻击/+生命
      mods: {},          // 玩家：{cardId: [modId, ...]} —— 按卡 ID 记（牌序抽牌后会变）
      foePoolMods: {},   // 敌方：{cardId: [modId, ...]} —— 撒在 20 张池子上
      supplyLog: [],
      history: [], done: false, dead: false,
      log: []
    };
    run.log.push('【征途】' + hero.name + '｜RANK ' + rank + '｜' + run.totalLevels + ' 场战斗｜'
      + run.route.length + ' 个节点｜城血 ' + cityMax);
    return run;
  };

  /* ---------------- 敌方构筑（每关随机） ---------------- */
  J.foeBuild = function (run) {
    var rng = mulberry32(run.seed + run.level * 9973 + run.rank * 31);
    var isBoss = (run.level === 7);                    // 只有第 7 关是机械造物主
    var cmdId = FOE_SEQ[Math.min(run.level - 1, FOE_SEQ.length - 1)];
    var deck = pickN(FOE_POOL, 7, rng);
    // ⚠️ 2026-11-17 修：征途统帅要到 arm() 才注入 D.commanders，而 foeBuild 跑在 arm 之前
    //    ⇒ 这里查不到 def、阵营回落 'SD'，引擎随后按"不属于本阵营"把 DM-C2/DM-C3 静默换成
    //    沙河首位统帅（实测变成 CH-01 拉美西斯）。所以两处都查。
    var def = (g.MUF_DATA.commanders || []).filter(function (c) { return c.id === cmdId; })[0]
           || (g.MUF_JOURNEY_COMMANDERS || []).filter(function (c) { return c.id === cmdId; })[0];
    return {
      cmd: cmdId, deck: deck, isBoss: isBoss,
      faction: def ? def.faction_code : 'SD',
      name: (def ? def.name : cmdId) + (isBoss ? '（关底）' : '')
    };
  };

  /* ---------------- 开一关 ---------------- */
  J.startLevel = function (run) {
    var foe = J.foeBuild(run);
    var game = J.newGame({
      seed: run.seed + run.level * 101,
      human: 0,
      p0: run.hero.fac, p0cmd: run.hero.id, p0deck: run.deck,
      p1: foe.faction, p1cmd: foe.cmd, p1deck: foe.deck,
      city: run.city,
      foeCity: R.FOE_CITY[Math.min(run.level - 1, R.FOE_CITY.length - 1)],
      level: run.level, rank: run.rank,
      heroLv: run.cmdLevel
    });
    /* ---------------- RANK 加成（2026-11-20 新方案） ---------------- */
    var p1 = game.players[1];
    // RANK 1+：**第 4 关起**，敌方开局能量 +1（2 → 3）。前 3 关是"起承转合"，不加压。
    if (run.rank >= 1 && run.level >= 4) {
      p1.energyBonus = (p1.energyBonus || 0) + 1;
      game.log.push('【RANK ' + run.rank + '】第 ' + run.level + ' 关起，敌方开局能量 +1');
    }
    // RANK 7：敌方统帅 Lv1 身材 +1/+1
    if (run.rank >= 7) {
      var f7 = g.MUF.cmdUnits(p1)[0];
      if (f7) {
        g.MUF.fx.buff(game, f7, 1, 1, 'perm', true);
        game.log.push('【RANK 7】敌方统帅 ' + f7.name + ' Lv1 身材 +1/+1');
      }
    }

    // 应用强化：玩家按牌序、敌方按 cardId
    if (g.MUF_MODS) {
      game.players[0].deck.concat(game.players[0].hand).forEach(function (c) {
        var list = run.mods[c.cardId];
        if (list) list.forEach(function (id) { g.MUF_MODS.equip(c, id, game.players[0]); });
      });
      game.players[1].deck.forEach(function (c) {
        var list = run.foePoolMods[c.cardId];
        if (list) list.forEach(function (id) { g.MUF_MODS.equip(c, id, game.players[1]); });
      });
    }
    // 营地整备：永久 +攻击/+生命（由 journey 的 onUnitCardPlaced / onCommanderSummoned 落到单位上）
    game.players[0].deck.concat(game.players[0].hand).forEach(function (c) {
      var bf = run.buffs && run.buffs[c.cardId];
      if (bf && (bf.a || bf.h)) c.buff = { a: bf.a || 0, h: bf.h || 0 };
    });

    // 等级跨关：把统帅补到 run.cmdLevel（新局默认 Lv1）
    if (run.cmdLevel > 1) {
      var cu = g.MUF.cmdUnits(game.players[0])[0];
      if (cu && (cu.level || 1) < run.cmdLevel) {
        var def = (g.MUF_DATA.commanders || []).filter(function (c) { return c.id === cu.cardId; })[0];
        while (cu.level < run.cmdLevel && def && def.levels[cu.level]) {
          var row = def.levels[cu.level];                 // levels[1] = Lv2 的增量
          g.MUF.fx.buff(game, cu, row.atk_gain || 0, row.hp_gain || 0, 'perm', true);
          cu.level += 1;
          g.MUF.syncCmdLevel(game, game.players[0], cu);
          g.MUF.cmdTraits(game, game.players[0], cu);
        }
        game.log.push('【征途】统帅等级继承 → Lv' + cu.level);
      }
    }
    game.run = run;
    game.journey.level = run.level;
    game.journey.rank = run.rank;
    game.journey.foe = foe;
    run.log.push('【第 ' + run.level + ' 关】' + foe.name + '｜敌城 ' + game.players[1].cityHp + '｜我方城血 ' + run.city);
    return game;
  };

  /* ---------------- 一关结束 ---------------- */
  J.finishLevel = function (run, game) {
    var win = game.winner === 0;
    run.history.push({ level: run.level, win: win, cityLeft: game.players[0].cityHp, turn: game.turn });

    if (!win) {
      run.dead = true;
      run.log.push('【失败】第 ' + run.level + ' 关城破');
      return { win: false, done: false };
    }

    run.city = Math.max(0, game.players[0].cityHp);      // 城血继承
    var cm = g.MUF.cmdUnits(game.players[0])[0];
    if (cm) run.cmdLevel = cm.level || 1;                // 等级继承
    else {
      /* ⭐ 2026-11-22：统帅在关内阵亡且没来得及重召，但玩家仍过关 ⇒ 等级必须清零。
       *   否则下一关会按旧 cmdLevel 又把牌换成 Lv3 专属牌并补到 Lv3 —— 与「阵亡变回 Lv1」冲突。 */
      run.cmdLevel = 1;
      run.log.push('【过关】场上无统帅 → 统帅等级清零（下一关从 Lv1 重召）');
    }
    run.log.push('【过关】第 ' + run.level + ' 关｜剩血 ' + run.city + '｜第 ' + game.turn + ' 回合');

    run.level += 1;                       // 回血已改由「营地」节点负责（见 J.campHeal）
    if (run.level > run.totalLevels) {
      run.level = run.totalLevels;
      run.done = true;
      run.log.push('【通关】RANK ' + run.rank + ' 完成');
    }
    return { win: true, done: run.done };
  };

  /* ---------------- 补给 ---------------- */
  function foeTakeCount(rank) {
    if (rank >= 7) return 3;          // RANK 7：剩余全拿
    if (rank >= 3) return 2;          // RANK 3-6：拿 2
    return 1;                          // RANK 0-2：拿 1
  }

  // 抽 5 + 二选一信息（玩家还没选）
  //   opts.opening = true → 开局专属：只玩家拿 2 件，敌方**不拿**（RANK 不加压）
  J.beginSupply = function (run, opts) {
    if (!run || run.done || run.dead) return null;      // 最后一关后 / 已结束 → 不再抽
    opts = opts || {};
    var opening = !!opts.opening;
    var rng = mulberry32(run.seed + (opening ? 991 : run.level * 7717) + run.rank * 13);
    var pool = (g.MUF_MODS && g.MUF_MODS.list) || [];
    if (!pool.length) return null;
    var drawn = [];
    for (var i = 0; i < 5; i++) drawn.push(pool[Math.floor(rng() * pool.length)].id);
    run._supply = { drawn: drawn, opening: opening };
    if (opening) run.needOpening = false;
    var lost = Math.max(0, run.maxCity - run.city);
    return {
      drawn: drawn,
      take: 2,
      opening: opening,
      foeTake: opening ? 0 : foeTakeCount(run.rank),
      city: run.city, maxCity: run.maxCity,
      lost: lost,
      healAmount: Math.ceil(lost * 0.5)      // 已损失血量的 50%，向上取整
    };
  };

  /**
   * 玩家提交选择：picks = [{ modId, deckIndex }]（最多 2 个）
   * 返回 { foeTook: [...], foeTake: n }
   * 敌方拿走的强化会随机撒到它 20 张池子的牌上（cardId 维度，跨关保留）。
   */
  J.resolveSupply = function (run, choice) {
    if (!run._supply) return null;
    var drawn = run._supply.drawn;
    // 兼容旧调用：UI 目前直接传 picks 数组（2026-11-20 新增 {kind,picks} 形式）
    if (Array.isArray(choice)) choice = { kind: 'mods', picks: choice };
    choice = choice || { kind: 'mods' };
    var kind = choice.kind === 'heal' ? 'heal' : 'mods';
    var picks = (kind === 'mods' ? (choice.picks || []) : []).slice(0, 2);

    // ① 玩家：拿到的强化记在 cardId 上，跨关保留
    picks.forEach(function (pk) {
      var key = pk.cardId || pk.deckIndex;
      var arr = run.mods[key] || (run.mods[key] = []);
      arr.push(pk.modId);
    });

    // ② 敌方：从"玩家没拿的"里按 RANK 取 1/2/3 个
    //    选回复时 picks 为空 ⇒ 池子是完整 5 个（玩家一件没拿，敌人可挑的更多）
    var used = picks.map(function (p) { return p.modId; });
    var rest = drawn.filter(function (id) { return used.indexOf(id) < 0; });
    var rng = mulberry32(run.seed + run.level * 3313 + 7);
    for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    var n = (run._supply && run._supply.opening) ? 0 : foeTakeCount(run.rank);
    var taken = rest.slice(0, n);
    taken.forEach(function (modId) {
      var target = FOE_POOL[Math.floor(rng() * FOE_POOL.length)];
      var arr = run.foePoolMods[target] || (run.foePoolMods[target] = []);
      arr.push(modId);
    });

    // ③ 选回复：回已损失血量的 50%（向上取整）
    var healed = 0;
    if (kind === 'heal') {
      var lost = Math.max(0, run.maxCity - run.city);
      healed = Math.ceil(lost * 0.5);
      run.city = Math.min(run.maxCity, run.city + healed);
      run.log.push('【修城墙】回血 ' + healed + '（损失 ' + lost + ' 的 50%）→ ' + run.city + '/' + run.maxCity);
    }

    run.supplyLog.push({ level: run.level, opening: !!(run._supply && run._supply.opening),
      kind: kind, picked: picks.map(function (p) { return p.modId; }), foeTook: taken, healed: healed });
    run._supply = null;
    return { kind: kind, foeTook: taken, foeTake: n, healed: healed, city: run.city };
  };

  /* ---------------- 狂暴（RANK≥5，第 5 回合起） ---------------- */
  J.applyRage = function (game) {
    var jr = game.journey;
    if (!jr || jr.rank < R.RAGE_FROM_RANK) return false;
    if (game.turn < R.RAGE_TURN) return false;
    var foe = game.players[1];
    var n = 0;
    M.allUnits(foe).forEach(function (u) {
      if (u.hp > 0) { M.fx.buff(game, u, 1, 0, 'perm', true); n++; }
    });
    if (n) M.fx.log(game, '  └ 【狂暴】RANK ' + jr.rank + '：敌方 ' + n + ' 个单位攻击力 +1（第 ' + game.turn + ' 回合）');
    return n > 0;
  };

  /* ---------------- 路线推进 ---------------- */
  J.nodeKind = function (run) {
    if (!run || !run.route) return null;
    return run.route[run.node] || null;
  };
  J.nodeIndexOfBoss = function (run) {
    return run.route ? run.route.indexOf('boss') : -1;
  };
  J.advanceNode = function (run) {
    if (!run) return null;
    run.node = Math.min(run.node + 1, run.route.length);
    if (run.node >= run.route.length) run.done = true;
    return J.nodeKind(run);
  };

  /* ---------------- 营地补给 ----------------
     一条路线上唯一「非战斗」的呼吸点：回血 + 整备一张牌（永久 +1/+1）。 */
  J.campHeal = function (run) {
    var before = run.city;
    run.city = Math.min(run.maxCity, run.city + R.HEAL);
    var got = run.city - before;
    run.log.push('【营地】回血 ' + got + ' → ' + run.city + '/' + run.maxCity);
    return got;
  };
  J.campUpgrade = function (run, cardId) {
    if (!cardId) return null;
    var bf = run.buffs[cardId] || (run.buffs[cardId] = { a: 0, h: 0 });
    bf.a += 1; bf.h += 1;
    run.log.push('【营地】整备 ' + cardId + ' → +1/+1（累计 +' + bf.a + '/+' + bf.h + '）');
    return bf;
  };

  /* ---------------- 存档（按节点存） ----------------
     localStorage 一条记录；只存可序列化字段，hero 存 id 读的时候查回整条。
     ⚠️ run 里有 hero 对象 / log 数组，直接 JSON 化会带一堆无用数据，这里显式挑选。 */
  var SAVE_KEY = 'muf_journey_run_v1';
  function store() { try { return g.localStorage || null; } catch (e) { return null; } }

  J.save = function (run) {
    var ls = store(); if (!ls || !run) return false;
    try {
      ls.setItem(SAVE_KEY, JSON.stringify({
        v: 1, seed: run.seed, rank: run.rank, heroId: run.hero.id, deck: run.deck,
        city: run.city, maxCity: run.maxCity, level: run.level, node: run.node,
        route: run.route, cmdLevel: run.cmdLevel, totalLevels: run.totalLevels,
        mods: run.mods, foePoolMods: run.foePoolMods, buffs: run.buffs,
        supplyLog: run.supplyLog, history: run.history,
        done: run.done, dead: run.dead, ts: Date.now()
      }));
      return true;
    } catch (e) { return false; }
  };

  J.hasSave = function () {
    var ls = store(); if (!ls) return false;
    try { return !!ls.getItem(SAVE_KEY); } catch (e) { return false; }
  };

  J.load = function () {
    var ls = store(); if (!ls) return null;
    var raw = null;
    try { raw = ls.getItem(SAVE_KEY); } catch (e) { return null; }
    if (!raw) return null;
    var d = null;
    try { d = JSON.parse(raw); } catch (e) { return null; }
    if (!d || d.v !== 1) return null;
    var hero = HEROES.filter(function (h) { return h.id === d.heroId; })[0];
    if (!hero) return null;
    return {
      seed: d.seed, rank: d.rank, hero: hero, deck: d.deck || [],
      city: d.city, maxCity: d.maxCity, level: d.level, node: d.node,
      route: d.route || buildRoute(d.totalLevels || 4),
      cmdLevel: d.cmdLevel || 1, totalLevels: d.totalLevels || 4,
      mods: d.mods || {}, foePoolMods: d.foePoolMods || {}, buffs: d.buffs || {},
      supplyLog: d.supplyLog || [], history: d.history || [],
      done: !!d.done, dead: !!d.dead, log: ['【征途】读档：第 ' + ((d.node || 0) + 1) + ' 个节点']
    };
  };

  J.clearSave = function () {
    var ls = store(); if (!ls) return false;
    try { ls.removeItem(SAVE_KEY); return true; } catch (e) { return false; }
  };

  /* ---------------- 自检 ---------------- */
  J.runSummary = function (run) {
    return {
      hero: run.hero.name, rank: run.rank,
      level: run.level + '/' + run.totalLevels,
      city: run.city + '/' + run.maxCity,
      done: run.done, dead: run.dead
    };
  };

  J.RULE = R;          // ⭐ 2026-11-16：界面要读 HERO_CITY / LEVELS_BY_RANK（别去读 engine 的 RULE，键不一样）
  g.MUF_RUN = J;
  console.log('[run] run 层就绪：敌方池 ' + FOE_POOL.length + ' 张');
})(globalThis);
