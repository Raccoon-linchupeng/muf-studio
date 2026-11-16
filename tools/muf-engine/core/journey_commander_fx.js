/* ============================================================================
 * core/journey_commander_fx.js —— 敌方 4 位统帅的技能实现
 * ----------------------------------------------------------------------------
 * 全部通过 MUF.registerCommander（CMD_FX 表）与 MUF.registerTrig 注册，
 * 不改引擎里 12 位老统帅的任何一行 if 链。
 *
 * 五个可用钩子（CMD_FX）：
 *   traits  —— 静态特性（打出 / 升级时重算，如 amp、canWeave）
 *   static  —— 每回合刷新的静态效果
 *   onPlay  —— 打出此牌时
 *   onUpgrade —— 升级时
 *   level   —— 等级变化时（syncCmdLevel 前置）
 * 回合事件走 TRIG：turnStart / turnEnd
 * ============================================================================ */
(function (g) {
  var M = g.MUF, F = M && M.fx;
  if (!M || !F) { console.warn('[commander_fx] 引擎未就绪'); return; }

  function foe(g, p) { return g.players[1 - p.idx]; }
  function weakestNoChain(g, p) {
    var list = F.foeUnits(g, p).filter(function (x) { return !x.chain; });
    if (!list.length) return null;
    return list.slice().sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp) || (a.uid - b.uid); })[0];
  }
  function myWeakest(p) {
    var list = F.aliveUnits(p);
    if (!list.length) return null;
    return list.slice().sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp) || (a.uid - b.uid); })[0];
  }

  /* ================= DM-C1 无终恨意·图特摩斯三世 ================= */
  M.registerCommander('DM-C1', {
    onUpgrade: function (game, p, u) {
      if ((u.level || 1) < 2) return;
      var e = F.strongest(foe(game, p));
      if (!e) { F.log(game, '  └ 【图特摩斯 Lv2】敌方无人'); return; }
      F.log(game, '  └ 【图特摩斯 Lv2】对 ' + e.name + ' 造成 ' + u.atk + ' 点（= 攻击力）');
      F.damage(game, e, u.atk, 'skill');
    }
  });
  M.registerTrig('DM-C1', {
    turnEnd: function (game, u) {
      var p = game.players[u.owner];
      F.buff(game, u, 1, 1, 'perm', true);
      var mate = F.strongest(p, { nonCmd: true });
      if (mate) F.buff(game, mate, 1, 1, 'perm', true);
      F.log(game, '  └ 【图特摩斯 Lv1】回合结束：自身' + (mate ? '与 ' + mate.name : '') + ' 各 +1/+1');

      // Lv3：击杀 → 全军 +1/+0（按 killCount 增量结算）
      if ((u.level || 1) >= 3) {
        var now = u.killCount || 0, last = u._killSeen || 0;
        var delta = now - last;
        if (delta > 0) {
          var n = 0;
          F.aliveUnits(p).forEach(function (x) { F.buff(game, x, delta, 0, 'perm', true); n++; });
          F.log(game, '  └ 【图特摩斯 Lv3】本回合击杀 ' + delta + ' 个 → 我方 ' + n + ' 个单位 +' + delta + '/+0');
        }
        u._killSeen = now;
      }
    }
  });

  /* ================= DM-C2 无终恨意·周瑜 ================= */
  function chainWeakest(game, u) {
    var p = game.players[u.owner];
    var t = weakestNoChain(game, p);
    if (!t) { F.log(game, '  └ 【周瑜】敌方已全部带锁链'); return; }
    var ok = F.applyChain(game, t, p.idx);
    F.log(game, '  └ 【周瑜】为最弱的 ' + t.name + ' 施加锁链' + (ok ? '' : '（失败）'));
  }
  M.registerCommander('DM-C2', {
    onPlay: function (game, p, u) { chainWeakest(game, u); },
    onUpgrade: function (game, p, u) {
      if ((u.level || 1) < 3) return;
      // 升级时：给所有已锁链的敌人 −3/−0，然后给未锁链的全部上锁链
      var list = F.foeUnits(game, p);
      var chained = list.filter(function (x) { return x.chain; });
      chained.forEach(function (x) { F.buff(game, x, -3, 0, 'perm', true); });
      F.log(game, '  └ 【周瑜 Lv3】' + chained.length + ' 个带锁链的单位 −3/−0');
      list.filter(function (x) { return !x.chain; }).forEach(function (x) { F.applyChain(game, x, p.idx); });
      F.log(game, '  └ 【周瑜 Lv3】给全部未锁链单位上锁链；攻<3 的单位无法格挡此牌');
    }
  });
  M.registerTrig('DM-C2', {
    turnStart: function (game, u) {
      chainWeakest(game, u);
      // Lv2：本回合施加锁链的每一次 → 敌方城邦 1 伤（上限 3 次）
      if ((u.level || 1) >= 2) {
        var p = game.players[u.owner];
        var cnt = Math.min(3, p.chainApplied || 0);
        if (cnt > 0 && p._chainCityTurn !== game.turn) {
          p._chainCityTurn = game.turn;
          F.damageCity(game, foe(game, p), cnt, 'spell');
          F.log(game, '  └ 【周瑜 Lv2】锁链生伤：本回合 ' + cnt + ' 次 → 敌方城邦 ' + cnt + ' 点');
        }
      }
    }
  });

  /* ================= DM-C3 无终恨意·千镜织华 ================= */
  M.registerCommander('DM-C3', {
    traits: function (game, p, u) {
      var lv = u.level || 1;
      u.canWeave = true;
      u.weaveTimes = (lv >= 2) ? 2 : 1;
      u.weaveUpgrade = (lv >= 2);          // Lv2 起：织镜额外赋予特性
    },
    static: function (game, p, u) {
      if ((u.level || 1) < 3) return;
      if (p.idx !== game.token) return;
      if (p._weaveCmdTurn === game.turn) return;
      p._weaveCmdTurn = game.turn;
      F.buff(game, u, 1, 1, 'perm', true);
      F.log(game, '  └ 【千镜织华 Lv3】本回合持进攻权 → +1/+1');
    }
  });

  /* ================= DM-C4 无终恨意·机械造物主 ================= */
  var PROTO_IDS = ['DM-04', 'DM-05', 'DM-06'];
  function genProtocol(game, p) {
    var id = PROTO_IDS[Math.floor(game.rng() * PROTO_IDS.length)];
    var c = M.makeCard(id, p.idx, 'regular');
    if (!c) return null;
    c.costMod = 1 - c.def.cost;            // 费用压到 1
    F.pushHand(game, p, c);
    F.log(game, '  └ 【机械造物主】生成 1 张费用 1 的「' + c.def.name + '」');
    return c;
  }
  function protoCount(u) {
    var n = 0;
    if (u.protocols) for (var k in u.protocols) n++;
    return n;
  }
  M.registerCommander('DM-C4', {
    onPlay: function (game, p, u) { genProtocol(game, p); },
    onUpgrade: function (game, p, u) {
      if ((u.level || 1) < 3) return;
      var p2 = game.players[u.owner];
      var total = 0;
      F.aliveUnits(p2).forEach(function (x) { total += protoCount(x); });
      if (!total) { F.log(game, '  └ 【机械造物主 Lv3】场上没有协议'); return; }
      var t = myWeakest(foe(game, p2));
      if (t) { F.damage(game, t, total, 'skill'); }
      var s = F.strongest(p2);
      if (s) F.buff(game, s, 2, 0, 'perm', true);
      F.log(game, '  └ 【机械造物主 Lv3】协议 ' + total + ' 个 → 最弱敌人 ' + total + ' 伤，最强单位 +2/+0');
    }
  });
  M.registerTrig('DM-C4', {
    turnStart: function (game, u) {
      if ((u.level || 1) >= 1) genProtocol(game, game.players[u.owner]);
    },
    turnEnd: function (game, u) {
      if ((u.level || 1) < 2) return;
      var p = game.players[u.owner];
      var exploded = 0;
      F.aliveUnits(p).forEach(function (x) {
        if (protoCount(x) >= 3) {
          x.protocols = {};               // 清空全部协议
          exploded++;
        }
      });
      if (!exploded) return;
      for (var i = 0; i < 2; i++) {
        F.foeUnits(game, p).forEach(function (e) { F.damage(game, e, 2, 'spell'); });
      }
      F.log(game, '  └ 【机械造物主 Lv2】' + exploded + ' 个单位集齐 3 协议 → 引爆：全体敌人 2 伤 ×2');
    }
  });

  console.log('[commander_fx] 已注册 4 位敌方统帅技能');
})(globalThis);
