/* ============================================================================
 * core/journey.js —— 征途模式规则层（复用引擎，另起炉灶）
 * ----------------------------------------------------------------------------
 * 架构约定（2026-11-14 用户裁决）：
 *   · 主模式机制**不允许修改**；征途只通过 engine.js 的三个空钩子扩展。
 *   · 钩子内部不判断模式，只做"征途该做的事"；未注册时主模式走原逻辑。
 *
 * ⭐⭐ 征途 vs 标准的**全部差异**（单一清单，2026-11-20 整理；改差异必须回来改这里）
 *   ┌ 构筑 / 抽牌 ─────────────────────────────────────────────
 *   │ ① 牌库 7 常规 + 1 统帅 = 8        （DECK_SIZE / REGULAR）
 *   │ ② 起手 5、每回合抽 5               （OPEN_HAND）
 *   │ ③ 打出的牌**立刻洗回牌库**          （onUnitCardPlaced / onSpellResolved / onCommanderSummoned）
 *   │ ④ 回合结束剩余手牌洗回牌库          （onTurnEnd）
 *   │ ⑤ 开局直接召唤 Lv1 统帅，无换牌/检索
 *   ├ 对局规则 ─────────────────────────────────────────────
 *   │ ⑥ 起始能量 T1=2（标准 T1=1）        —— 引擎内按 g.mode==='journey' 判断
 *   │ ⑦ **不启用军备值**（规格书 §3/§11）  —— 界面整根军备柱不出现
 *   │ ⑧ 升级条件可按模式覆写：CH-01 Lv2→Lv3 = **15**（标准 20）  —— upgradeCond
 *   │ ⑨ 单位阵亡 / 法术结算后牌**不进弃牌堆**（洗回牌库，同 ③④）
 *   ├ 数值 ─────────────────────────────────────────────────
 *   │ ⑩ 城血：玩家 26–34（按统帅）· 敌方 20→50 线性递增（run.js）
 *   │ ⑪ RANK 加成（规格书 §8）：RANK≥1 敌方起始能量 +1；RANK≥3 首领 +1/+1；
 *   │    RANK≥7 关底 Boss +2/+2 且能量再 +1（run.js · energyBonus）
 *   │    ⭐ 2026-11-29：三档**全部落地**（此前 RANK 3 零实现、RANK 7 语义错位，见 run.js 注释）
 *   │ ⑫ 强化道具 12 件（journey_mods.js）+ Lv3 专属增益牌（journey_effects.js）
 *   └──────────────────────────────────────────────────────
 *   ⚠️ 每个差异对应的**钩子实现位置与闸门**见 README「八、模式差异（钩子）总表」。
 *
 * 依赖加载顺序：data/muf_data.js → core/engine.js → core/journey.js
 * ============================================================================ */
(function (g) {
  var M = g.MUF;
  var D = g.MUF_DATA;
  if (!M || !D) { console.warn('[journey] 引擎或数据未加载'); return; }

  var CARD = {}, CMDR = {};
  D.cards.forEach(function (c) { CARD[c.id] = c; });
  D.commanders.forEach(function (c) { CMDR[c.id] = c; });

  var J = {
    DECK_SIZE: 8,      // 1 统帅 + 7 常规
    REGULAR: 7,
    DRAW_PER_TURN: 5,
    OPEN_HAND: 5
  };

  /* ⭐ 2026-11-22：Lv3 统帅牌 ↔ 专属牌的**可逆映射**。
   *   原来 newGame 里把牌库唯一那张统帅牌直接替换成专属牌（CC-02 → CC-S1），
   *   统帅阵亡后牌库只剩专属牌，再也抽不到 Lv1 统帅 ⇒ 永久失去核心单位。
   *   规格 §4.3 要求「阵亡 → 变回 Lv1 可重召，等级清零、道具保留」，敌我同口径。
   *   ⇒ 映射提到模块级：升级时把 mods/buff 带到专属牌；阵亡时再带回来。
   *   ⭐ 2026-11-29（用户裁决「等级不跨关继承」后）：**换牌只有一个入口** ——
   *     关内升级到 Lv3 的那一刻（`onCommanderUpgraded`）。开局不再换牌。 */
  var LV3_EXCLUSIVE = { 'GC-01': 'GC-S1', 'CC-02': 'CC-S1', 'MC-03': 'MC-S1', 'CH-01': 'CH-S1' };
  var EXCLUSIVE_TO_CMD = {};
  Object.keys(LV3_EXCLUSIVE).forEach(function (k) { EXCLUSIVE_TO_CMD[LV3_EXCLUSIVE[k]] = k; });

  function swapCardState(from, to) {
    if (!from || !to) return;
    if (from.mods && from.mods.length) to.mods = from.mods.slice();
    if (from.buff && (from.buff.a || from.buff.h)) to.buff = { a: from.buff.a || 0, h: from.buff.h || 0 };
    if (from.costMod) to.costMod = from.costMod;
  }

  /* 统帅阵亡：牌库/手牌里那张专属牌变回 Lv1 统帅牌（双方都调用，敌我同口径） */
  function restoreCommanderCard(game, p, u) {
    if (!u || !u.isCommander) return false;
    var cmdId = u.cardId, exId = LV3_EXCLUSIVE[cmdId];
    if (!exId) return false;
    ['deck', 'hand'].forEach(function (zone) {
      (p[zone] || []).forEach(function (c, i) {
        if (!c || c.cardId !== exId) return;
        var nc = M.makeCard(cmdId, p.idx, 'commander');
        if (!nc) return;
        swapCardState(c, nc);                       // 道具/整备跨形态保留
        nc.uid = c.uid;                              // 牌库签名按 uid 记，必须沿用原 uid
        p[zone][i] = nc;
        if (p.deckSig) {
          var s = p.deckSig.indexOf(c.uid);
          if (s < 0) p.deckSig.push(nc.uid);
        }
        if (game.log) game.log.push('【征途】' + (cmdId) + ' 阵亡 → 专属牌变回 Lv1 统帅牌（可再次打出）');
      });
    });
    return true;
  }

  /* ---------------- 钩子：征途的三条差异 ---------------- */
  var HOOKS = {
    /* ⭐ 2026-11-19：拉美西斯 Lv3 的升级门槛**征途 15 / 标准 20**（用户 2026-11-16 裁决「不要动」）。
     *   以前靠手改 slice 数据实现，导致标准模式也被改成 15；现改为模式级覆写（disarm 时 clearHooks 自动撤销）。 */
    upgradeCond: function (id, toLevel) {
      if (id === 'CH-01' && toLevel === 3) return '生命值不小于 15';
      return null;
    },
    // ③ 单位牌打出：道具拷到单位，牌立刻洗回牌库
    onUnitCardPlaced: function (game, p, c, u) {
      if (c.mods && c.mods.length) u.mods = c.mods.slice();
      // 营地整备（永久 +1/+1）：在牌上记着，单位一上场就落到它身上
      if (c.buff && (c.buff.a || c.buff.h)) M.fx.buff(game, u, c.buff.a || 0, c.buff.h || 0, 'perm', true, { noAmp: true });
      // 强化道具的"打出时"效果（由 journey_mods 提供，不抢钩子）
      if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.unitPlaced) g.MUF_MODS_HOOKS.unitPlaced(game, p, c, u);
      u.srcCard = null;            // 牌已回库，单位不再持有牌
      p.deck.push(c);
      swapIn(game, p, c);          // 洗入随机位置，不是固定在顶部
    },
    // ③ 法术结算完：牌洗回牌库（替代"进弃牌堆"）
    onSpellResolved: function (game, p, c) {
      if (c.kind === 'arm') return;    // 军备选项 = 临时实例，不属于 8 张牌库
      // 强化道具的"打出时"效果（余力/铁索/馈赠/波及）
      if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.spellResolved) g.MUF_MODS_HOOKS.spellResolved(game, p, c);
      p.deck.push(c);
      swapIn(game, p, c);              // 同上
    },
    // 首次召唤/重召统帅：牌回牌库（征途只有 1 张统帅牌，必须留在库里等升级）
    onCommanderSummoned: function (game, p, c, u) {
      if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.commanderSummoned) g.MUF_MODS_HOOKS.commanderSummoned(game, p, c, u);
      if (c.buff && (c.buff.a || c.buff.h)) M.fx.buff(game, u, c.buff.a || 0, c.buff.h || 0, 'perm', true, { noAmp: true });
      u.srcCard = null;
      p.deck.push(c);
    },
    /* 升级消耗的统帅牌：回牌库（征途只有 1 张统帅牌，用掉就没了）
     * ⭐ 2026-11-29 修：**升到 Lv3 时换成专属增益牌**（规格 §4.1「升到 Lv3 后，牌库里的统帅牌
     *   变成专属增益牌」）。旧实现只在 newGame 的「开局 heroLv>=3」分支做过一次，
     *   关内升级这条路完全没接线 ⇒ 升到 Lv3 后抽到的统帅牌命中 whyNot='cmdmax'，
     *   变成一张**打不出去的废牌**在 8 张循环牌库里占位，直到下一关开局才被动换掉。
     * ⚠️ uid 必须沿用：`p.deckSig` 按 uid 判定「哪 8 张属于这套牌」，换 uid 会在回合末
     *   被当成衍生物直接消散（journey.js onTurnEnd）。
     * ⚠️ 状态必须跟着走：mods / buff / costMod 由 swapCardState 拷过去，
     *   否则统帅阵亡回滚（restoreCommanderCard）时道具丢失。 */
    onCommanderUpgraded: function (game, p, c) {
      /* ⚠️ 这个钩子**每次升级都会调**（Lv1→Lv2 也调）⇒ 必须自己判「升完是不是 Lv3」。
       *   引擎的调用点在 liveCmd.level 已经 +1 之后，所以读场上单位即可。 */
      var live = M.cmdUnits(p).filter(function (u) { return u && u.cardId === c.cardId; })[0];
      var exId = (live && (live.level || 1) >= 3) ? LV3_EXCLUSIVE[c.cardId] : null;
      if (exId) {
        var nc = M.makeCard(exId, p.idx, 'regular');
        if (nc) {
          swapCardState(c, nc);
          nc.uid = c.uid;
          p.deck.push(nc);
          if (game.log) game.log.push('【征途】升到 Lv3 → 牌库中的 ' + c.cardId + ' 化为专属牌「' + (nc.def ? nc.def.name : exId) + '」');
          return;
        }
      }
      p.deck.push(c);
    },
    // 单位离场：牌回牌库，并且**阻止引擎的兜底造牌**（否则每个阵亡单位都会凭空多一张牌）
    onUnitLeft: function (game, p, u, cause, card) {
      if (card) p.deck.push(card);
      if (cause === 'death' && u && u.isCommander) restoreCommanderCard(game, p, u);
      return true;   // 已接管：不造兜底牌、不进弃牌堆
    },
    // ④ 回合结束：剩余手牌全部洗回牌库
    onTurnEnd: function (game) {
      // 狂暴（RANK≥5）：第 5 回合起，每个回合结束时敌方全体 +1 攻（可叠）
      if (game.journey && game.journey.rank >= 5 && game.turn >= 5) {
        var foeP = game.players[1], rageN = 0;
        M.fx.aliveUnits(foeP).forEach(function (u) { M.fx.buff(game, u, 1, 0, 'perm', true); rageN++; });
        if (rageN) game.log.push('  └ 【狂暴】RANK ' + game.journey.rank + ' 第 ' + game.turn + ' 回合：敌方 ' + rageN + ' 个单位 +1 攻');
      }
      if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.turnEnd) g.MUF_MODS_HOOKS.turnEnd(game);
      game.players.forEach(function (p) {
        p.supply = 0;                   // 征途不启用军备值
        var moved = 0, dropped = 0;
        while (p.hand.length) {
          var c = p.hand.pop();
          // 只有牌库签名里的 8 张参与循环；衍生物（连锁、镜花水月、生成的协议）回合结束即消散
          if (!p.deckSig || p.deckSig.indexOf(c.uid) >= 0) { p.deck.push(c); moved++; }
          else dropped++;
        }
        // 牌库里若混进衍生物，也一并剔出去
        for (var i = p.deck.length - 1; i >= 0; i--) {
          if (p.deckSig && p.deckSig.indexOf(p.deck[i].uid) < 0) { p.deck.splice(i, 1); dropped++; }
        }
        // ⚠️ 必须洗牌：只 push 不洗 → 顺序固定 → 落在末尾 3 张的牌永远抽不到
        //    （实测：黄盖的统帅牌连续 14 回合没进过手牌）
        for (var k = p.deck.length - 1; k > 0; k--) {
          var j = Math.floor(game.rng() * (k + 1));
          var tmp = p.deck[k]; p.deck[k] = p.deck[j]; p.deck[j] = tmp;
        }
        if (moved || dropped) game.log.push('  └ 【征途】P' + (p.idx + 1) + ' 洗回 ' + moved + ' 张'
          + (dropped ? '，消散 ' + dropped + ' 张衍生牌' : '') + '（牌库 ' + p.deck.length + '）');
      });
    }
  };
  /* ⭐ 2026-11-16：钩子 / 角色表 / CARD 注入改为 **开局才启用（arm）**，不再加载期注册。
     原因：demo 是自包含单文件，journey 模块会一并内联进主产物。若加载即注册，
     标准对局会立刻套上征途规则（8 张循环 / 抽 5），且 AI 读到 MUF_ROLE 会把织镜按 bench 处理。
     node 测试不受影响 —— J.newGame 里第一句就 arm()。 */
  /* ⭐ 2026-11-19：记录本次注入的 ID，disarm 时按 ID 撤回。
     旧版只清钩子不撤卡 ⇒ 打完征途回标准局，图鉴全卡池从 115 涨到 143（混入征途卡），
     且计数文案仍写「103 + 12」。虽然标准牌库抽不到征途卡（预组里没那些 ID），
     但两个模式的卡池必须彻底分开——征途卡在图鉴的「征途专属」页签里看。 */
  var injected = { cards: [], commanders: [] };
  function injectData() {
    var n = 0;
    (g.MUF_JOURNEY_CARDS || []).forEach(function (def) {
      if (M.CARD[def.id]) return;
      M.CARD[def.id] = def;
      if (D.cards.indexOf(def) < 0) D.cards.push(def);
      injected.cards.push(def.id);
      n++;
    });
    (g.MUF_JOURNEY_COMMANDERS || []).forEach(function (def) {
      if (M.CMDR[def.id]) return;
      M.CMDR[def.id] = def;
      if (D.commanders.indexOf(def) < 0) D.commanders.push(def);
      injected.commanders.push(def.id);
      n++;
    });
    return n;
  }
  function ejectData() {
    injected.cards.forEach(function (id) {
      delete M.CARD[id];
      var i = D.cards.findIndex(function (d) { return d && d.id === id; });
      if (i >= 0) D.cards.splice(i, 1);
    });
    injected.commanders.forEach(function (id) {
      delete M.CMDR[id];
      var i = D.commanders.findIndex(function (d) { return d && d.id === id; });
      if (i >= 0) D.commanders.splice(i, 1);
    });
    injected.cards = []; injected.commanders = [];
  }
  J.injectedIds = function () { return injected.cards.concat(injected.commanders); };
  J.arm = function () {
    injectData();
    M.registerHooks(HOOKS);
    M.setModePolicy({ drawCount: J.DRAW_PER_TURN, clampCityHp: true });   // 双方每回合抽 5；城邦伤害不出现负数
    if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.arm) g.MUF_MODS_HOOKS.arm();
    g.MUF_ROLE = ROLE;
  };
  J.disarm = function () {
    M.clearHooks();
    M.clearModePolicy();
    if (g.MUF_MODS_HOOKS && g.MUF_MODS_HOOKS.disarm) g.MUF_MODS_HOOKS.disarm();
    if (g.MUF_ROLE) delete g.MUF_ROLE;
    ejectData();
  };

  /* ---------------- 驻扎倾向（给 AI 用） ---------------- */
  /* 'bench' = 待在军营才有价值；'field' = 优先上场。
     AI 在 core/ai.js 的 shouldAttack() 里读这张表。
     未列出的卡走 auto（攻击力 ≥2 才上）。 */
  var ROLE = {
    'MC-01': 'bench',    // 织镜：此牌不在战场时才施放
    'DM-C3': 'bench',    // 无终恨意·千镜织华：同上
    'MC-02': 'bench',    // 映心照法：法术伤害光环，本体无攻击
    'DM-01': 'field',    // 蚁附卒：1/2 但打城双倍，值得送上去
    'DM-03': 'field'     // 噬恩者：6/4 无双
  };

  /* ---------------- 内部工具 ---------------- */
  // 把刚洗回牌库的那张牌换到随机位置（模拟"洗入牌堆"）
  function swapIn(game, p, c) {
    var i = p.deck.indexOf(c);
    if (i < 0 || p.deck.length < 2) return;
    var j = Math.floor(game.rng() * p.deck.length);
    p.deck[i] = p.deck[j]; p.deck[j] = c;
  }
  function drawN(game, p, n) {
    for (var i = 0; i < n; i++) {
      if (!p.deck.length) break;              // 循环牌库下不该发生；真发生了就少抽
      p.hand.push(p.deck.shift());
    }
  }

  // 把标准模式的 30+3 张牌库裁剪成 7 常规 + 1 统帅
  function shapeDeck(p, wantIds) {
    // ⚠️ 必须把起手抽走的牌算进来：newGame 已经把 4 张抽到 hand，只筛 deck 会漏
    var allCards = p.deck.concat(p.hand);
    var cmdCards = allCards.filter(function (c) { return c.kind === 'commander'; });
    var regs = allCards.filter(function (c) { return c.kind !== 'commander'; });
    var keep = [], used = [];

    if (wantIds && wantIds.length) {
      wantIds.forEach(function (id) {
        for (var i = 0; i < regs.length; i++) {
          if (regs[i].cardId === id && used.indexOf(i) < 0) { keep.push(regs[i]); used.push(i); return; }
        }
      });
    }
    // 不足：按「需要的张数 vs 已有的张数」补齐（支持跨阵营的敌方卡池）
    //   ⚠️ 旧写法用索引和 keep.length 比较，逻辑错误 → 指定的牌补不出来
    //      （实测：敌方配牌里的 DM-01/DM-02 从来没进过牌库）
    if (wantIds && wantIds.length) {
      wantIds.forEach(function (id) {
        var want = wantIds.filter(function (x) { return x === id; }).length;
        var have = keep.filter(function (c) { return c.cardId === id; }).length;
        while (have < want) {
          var mc = M.makeCard(id, p.idx, 'regular');
          if (!mc) break;
          keep.push(mc); have++;
        }
      });
    }
    for (var i = 0; i < regs.length && keep.length < J.REGULAR; i++) {
      if (used.indexOf(i) < 0) keep.push(regs[i]);
    }

    p.deck = cmdCards.slice(0, 1).concat(keep.slice(0, J.REGULAR));
    p.hand = [];
    p.discard = [];
  }

  // 开局把 Lv1 统帅召唤到军营（借用引擎原生 play，保证被动/特性全部初始化）
  function summonCommander(game, p) {
    var cmdCard = p.deck.filter(function (c) { return c.kind === 'commander'; })[0];
    if (!cmdCard) return null;

    p.deck.splice(p.deck.indexOf(cmdCard), 1);
    p.hand.push(cmdCard);

    // 出牌需要行动权 + 足够能量（开局召唤免费）
    var prevActive = game.active, prevEnergy = p.energy, prevPass = game.passCount;
    game.active = p.idx; p.energy = 99; game.passCount = 0;
    var ok = M.humanPlayAI(game, p, cmdCard, []);
    p.energy = prevEnergy; game.active = prevActive; game.passCount = prevPass;

    if (!ok) {
      var hi = p.hand.indexOf(cmdCard);
      if (hi >= 0) p.hand.splice(hi, 1);
      p.deck.push(cmdCard);            // 回滚，不复制
      game.log.push('  ⚠ P' + (p.idx + 1) + ' 开局召唤统帅失败');
      return null;
    }

    // 牌的去向由 onCommanderSummoned 钩子处理（回牌库）
    var u = M.allUnits(p).filter(function (x) { return x.isCommander; })[0];
    var hi2 = p.hand.indexOf(cmdCard);
    if (hi2 >= 0) p.hand.splice(hi2, 1);      // 保险：牌若还在手上，摘掉（钩子已 push 回库）
    return u;
  }

  /* ---------------- 建一局征途 ---------------- */
  J.newGame = function (opt) {
    opt = opt || {};
    J.arm();                                 // ⭐ 开局才挂钩子 / 注入征途卡（见 arm 注释）
    var game = M.newGame({
      seed: opt.seed,
      human: opt.human === undefined ? 0 : opt.human,
      p0: opt.p0 || 'SD',
      p1: opt.p1 || 'GD',
      p0cmd: opt.p0cmd,
      p1cmd: opt.p1cmd
    });

    game.mode = 'journey';
    game.opening = null;                     // 徵途没有换牌 / 检索阶段
    game.pending = {};                       // ⭐ 无换牌阶段 ⇒ 直接可出牌（`{}` = 无待结；null 会被 onHandClick 拦）
    game.journey = { level: opt.level || 1, rank: opt.rank || 0 };

    game.players.forEach(function (p) {
      var want = p.idx === 0 ? opt.p0deck : opt.p1deck;
      shapeDeck(p, want);
      // 城血：由 run 层传入
      var city = p.idx === 0 ? opt.city : opt.foeCity;
      if (city != null) { p.cityHp = city; p.maxCityHp = city; }
    });

    // ⑤ 开局召唤 Lv1 统帅
    var sum = summonCommander(game, game.players[0]);
    var sum2 = summonCommander(game, game.players[1]);
    if (opt.foeCity != null) { var q = game.players[1]; q.cityHp = opt.foeCity; q.maxCityHp = opt.foeCity; }

    /* ⑤.5 Lv3 专属牌 —— ⛔ 2026-11-29 删除「开局 heroLv>=3 就换牌」这一段。
     *   原因（用户裁决）：**统帅等级不跨关继承**。每关开局恒为 Lv1，只有在本关内
     *   升到 Lv3 才会触发换牌，入口是 `onCommanderUpgraded`（关内升级那一刻）。
     *   ⛔ 不要再把换牌搬回这里：那等于「上一关的 Lv3 白带到下一关」，
     *     与「等级只在本关有效」自相矛盾，且会让 Lv3 的升级条件失去意义。 */

    // ② 记录牌库签名（哪 8 个 cardId 属于这套牌）+ 起手 5 张
    game.players.forEach(function (p) {
      p.deckSig = p.deck.map(function (c) { return c.uid; });   // 用 uid：衍生牌（同 cardId 新实例）不会混进来
      drawN(game, p, J.OPEN_HAND);
    });

    game.log.push('【征途】第 ' + game.journey.level + ' 关｜牌库 ' +
      game.players.map(function (p) { return p.deck.length + '+' + p.hand.length; }).join(' / ') +
      '｜统帅 ' + (sum ? '已召唤' : '未召唤') + ' / ' + (sum2 ? '已召唤' : '未召唤'));

    return game;
  };

  /* ---------------- 自检 ---------------- */
  J.audit = function (game) {
    var out = [];
    game.players.forEach(function (p) {
      var n = p.deck.length + p.hand.length;
      var cmd = p.bench.filter(function (u) { return u && u.isCommander; }).length;
      out.push({
        idx: p.idx,
        cards: n,
        cmdOnBench: cmd,
        cityHp: p.cityHp,
        ok: n === J.DECK_SIZE && cmd === 1 && p.hand.length <= 5
      });
    });
    return out;
  };

  g.MUF_JOURNEY = J;
})(globalThis);
