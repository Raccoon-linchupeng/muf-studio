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
    HEAL_AT: [3, 6],                                    // 第 N 场结束后回血
    HEAL: 8,
    RAGE_FROM_RANK: 5,                                  // RANK≥5 起，第 5 回合开始狂暴
    RAGE_TURN: 5
  };

  /* ---------------- 敌方（暗黑万械宫） ---------------- */
  var FOE_CMD = ['DM-C1', 'DM-C2', 'DM-C3'];           // 三位「无终恨意」
  var FOE_BOSS = 'DM-C4';                              // 关底：机械造物主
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
      level: 1,
      cmdLevel: 1,          // 统帅等级跨关保留（专属牌存在的前提）
      totalLevels: R.LEVELS_BY_RANK[rank],
      mods: {},          // 玩家：{cardId: [modId, ...]} —— 按卡 ID 记（牌序抽牌后会变）
      foePoolMods: {},   // 敌方：{cardId: [modId, ...]} —— 撒在 20 张池子上
      supplyLog: [],
      history: [], done: false, dead: false,
      log: []
    };
    run.log.push('【征途】' + hero.name + '｜RANK ' + rank + '｜共 ' + run.totalLevels + ' 关｜城血 ' + cityMax);
    return run;
  };

  /* ---------------- 敌方构筑（每关随机） ---------------- */
  J.foeBuild = function (run) {
    var rng = mulberry32(run.seed + run.level * 9973 + run.rank * 31);
    var isBoss = run.level >= run.totalLevels;
    var cmdId = isBoss ? FOE_BOSS : FOE_CMD[Math.floor(rng() * FOE_CMD.length)];
    var deck = pickN(FOE_POOL, 7, rng);
    var def = (g.MUF_DATA.commanders || []).filter(function (c) { return c.id === cmdId; })[0];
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
    run.log.push('【过关】第 ' + run.level + ' 关｜剩血 ' + run.city + '｜第 ' + game.turn + ' 回合');

    // 回血节点
    if (R.HEAL_AT.indexOf(run.level) >= 0) {
      var before = run.city;
      run.city = Math.min(run.maxCity, run.city + R.HEAL);
      run.log.push('【补给】回血 ' + (run.city - before) + ' → ' + run.city + '/' + run.maxCity);
    }

    run.level += 1;
    if (run.level > run.totalLevels) {
      run.level = run.totalLevels;
      run.done = true;
      run.log.push('【通关】RANK ' + run.rank + ' 完成');
    }
    return { win: true, done: run.done };
  };

  /* ---------------- 补给 ---------------- */
  function foeTakeCount(rank) { return Math.min(3, 1 + Math.floor(rank / 2)); }

  // 抽 5（玩家还没选）
  J.beginSupply = function (run) {
    var rng = mulberry32(run.seed + run.level * 7717 + run.rank * 13);
    var pool = (g.MUF_MODS && g.MUF_MODS.list) || [];
    if (!pool.length) return null;
    var drawn = [];
    for (var i = 0; i < 5; i++) drawn.push(pool[Math.floor(rng() * pool.length)].id);
    run._supply = { drawn: drawn };
    return { drawn: drawn, take: 2, foeTake: foeTakeCount(run.rank) };
  };

  /**
   * 玩家提交选择：picks = [{ modId, deckIndex }]（最多 2 个）
   * 返回 { foeTook: [...], foeTake: n }
   * 敌方拿走的强化会随机撒到它 20 张池子的牌上（cardId 维度，跨关保留）。
   */
  J.resolveSupply = function (run, picks) {
    if (!run._supply) return null;
    var drawn = run._supply.drawn;
    picks = (picks || []).slice(0, 2);

    // 玩家：记在牌序上，跨关保留
    picks.forEach(function (pk) {
      var key = pk.cardId || pk.deckIndex;      // 兼容旧调用
      var arr = run.mods[key] || (run.mods[key] = []);
      arr.push(pk.modId);
    });

    // 敌方：从剩余里随机拿走 1~3 个
    var used = picks.map(function (p) { return p.modId; });
    var rest = drawn.filter(function (id) { return used.indexOf(id) < 0; });
    var rng = mulberry32(run.seed + run.level * 3313 + 7);
    for (var i = rest.length - 1; i > 0; i--) { var j = Math.floor(rng() * (i + 1)); var t = rest[i]; rest[i] = rest[j]; rest[j] = t; }
    var n = foeTakeCount(run.rank);
    var taken = rest.slice(0, n);

    // 撒到敌方池子的随机牌上
    taken.forEach(function (modId) {
      var target = FOE_POOL[Math.floor(rng() * FOE_POOL.length)];
      var arr = run.foePoolMods[target] || (run.foePoolMods[target] = []);
      arr.push(modId);
    });

    run.supplyLog.push({ level: run.level, picked: picks.map(function (p) { return p.modId; }), foeTook: taken });
    run._supply = null;
    return { foeTook: taken, foeTake: n, foeTargets: taken.length };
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
