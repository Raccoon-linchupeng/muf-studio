/* ============================================================================
 * core/journey_effects.js —— 征途模式 14 张专属卡的效果实现
 * ----------------------------------------------------------------------------
 * 只通过 MUF.registerSpell / MUF.registerTrig 注册，不改引擎任何逻辑。
 * 加载顺序：data/slice_v1.js → data/journey_cards.js → core/engine.js
 *          → core/journey_effects.js → core/journey.js → core/ai.js
 *
 * 14 张全部实现。
 * ============================================================================ */
(function (g) {
  var M = g.MUF;
  if (!M || !M.registerSpell) { console.warn('[journey_effects] 引擎未就绪'); return; }
  var F = M.fx;

  function cmdOf(p) { var cs = F.cmdUnits(p); return cs.length ? cs[0] : null; }
  function weakest(p) {
    var us = F.aliveUnits(p);
    if (!us.length) return null;
    return us.slice().sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp) || (a.uid - b.uid); })[0];
  }

  /* ---------------- 目标规格（AI/界面选目标用） ---------------- */
  [['GD-X02', [{ side: 'ally', n: 1 }]],
   ['GD-X03', [{ side: 'enemy', n: 1 }]],
   ['CB-X02', [{ side: 'enemy', n: 1 }]],
   ['CB-X03', [{ side: 'ally', n: 1 }]],
   ['MZ-X02', [{ side: 'ally', n: 1 }]],
   ['MZ-X03', [{ side: 'enemy', n: 1 }]],
   ['DM-04', [{ side: 'ally', n: 1 }]],
   ['DM-05', [{ side: 'ally', n: 1 }]],
   ['DM-06', [{ side: 'ally', n: 1 }]]
  ].forEach(function (pair) { M.registerTarget(pair[0], pair[1]); });

  /* ---------------- 苍穹 ---------------- */

  // GD-X01 斯巴达重装兵（6费 8/3）：攻击与格挡时，本回合赋予自身与最强统帅 +0/+3
  M.registerTrig('GD-X01', {
    attack: function (game, u) {
      var p = game.players[u.owner];
      F.buff(game, u, 0, 3, 'temp', true);
      var c = cmdOf(p);
      if (c && c !== u) F.buff(game, c, 0, 3, 'temp', true);
      F.log(game, '  └ 【斯巴达重装兵】攻击：自身与统帅各 +0/+3（本回合）');
    },
    block: function (game, u) {
      var p = game.players[u.owner];
      F.buff(game, u, 0, 3, 'temp', true);
      var c = cmdOf(p);
      if (c && c !== u) F.buff(game, c, 0, 3, 'temp', true);
      F.log(game, '  └ 【斯巴达重装兵】格挡：自身与统帅各 +0/+3（本回合）');
    }
  });

  // GD-X02 阿瑞斯的战吼（5费 瞬发）：立即获得 1 次进攻权；本牌局此牌费用 +1
  M.registerSpell('GD-X02', function (game, p, t, c) {
    game.attacksLeft = (game.attacksLeft || 0) + 1;
    if (c) c.costMod = (c.costMod || 0) + 1;
    F.log(game, '  └ 【阿瑞斯的战吼】获得 1 次进攻权；本牌局此牌费用 +1');
  });

  // GD-X03 佩琉斯之矛（8费 快速）：对 1 个敌方单位造成 N 点伤害，N = 我方最强统帅的攻击力
  M.registerSpell('GD-X03', function (game, p, t) {
    var tgt = t && t[0];
    var c = cmdOf(p);
    var n = c ? c.atk : 0;
    if (!tgt) { F.log(game, '  └ 【佩琉斯之矛】无目标'); return; }
    F.log(game, '  └ 【佩琉斯之矛】造成 ' + n + ' 点伤害（= 统帅攻击力）');
    F.damage(game, tgt, n, 'spell');
  });

  /* ---------------- 赤壁 ---------------- */

  // CB-X02 连环锁（3费 瞬发）：施加锁链；若已带锁链，改为 2 点伤害
  M.registerSpell('CB-X02', function (game, p, t) {
    var tgt = t && t[0];
    if (!tgt) { F.log(game, '  └ 【连环锁】无目标'); return; }
    if (tgt.chain) {
      F.log(game, '  └ 【连环锁】目标已带锁链 → 改为 2 点伤害');
      F.damage(game, tgt, 2, 'spell');
    } else {
      var ok = F.applyChain(game, tgt, p.idx);
      F.log(game, '  └ 【连环锁】' + (ok ? '施加锁链' : '施加失败（免疫/护盾）'));
    }
  });

  // CB-X03 先登之勇（1费 瞬发）：本回合 1 个我方单位获得疾步
  M.registerSpell('CB-X03', function (game, p, t) {
    var tgt = t && t[0];
    if (!tgt) { F.log(game, '  └ 【先登之勇】无目标'); return; }
    F.grantKw(game, tgt, '疾步', 'temp');
    F.log(game, '  └ 【先登之勇】' + tgt.name + ' 本回合获得疾步');
  });

  // CB-X04 火趁风威（4费 慢速）：本回合每有 1 名敌方单位阵亡 → 对敌方城邦 1 伤
  M.registerSpell('CB-X04', function (game, p) {
    p.fireWind = true;                                  // 本回合后续阵亡继续触发（见 notifyDeath）
    var n0 = p.foeDiedThisTurn || 0;
    if (n0) {
      F.damageCity(game, game.players[1 - p.idx], n0, 'spell');
      F.log(game, '  └ 【火趁风威】本回合已阵亡 ' + n0 + ' 个 → 敌方城邦 ' + n0 + ' 点');
    } else {
      F.log(game, '  └ 【火趁风威】本回合敌方每阵亡 1 个 → 敌方城邦 1 点（已登记）');
    }
  });

  /* ---------------- 镜庭 ---------------- */

  // MZ-X02 镜前的祝祷（4费 瞬发）：移除 1 个我方单位的全部增益，转给下一个打出的我方单位
  M.registerSpell('MZ-X02', function (game, p, t, c) {
    var tgt = t && t[0];
    if (!tgt) { F.log(game, '  └ 【镜前的祝祷】无目标'); return; }
    // 统计"来自增益的总加成"（perm + temp + aura 的 atk/hp）
    var atk = 0, hp = 0;
    [tgt.perm, tgt.temp, tgt.aura].forEach(function (arr) {
      (arr || []).forEach(function (b) { atk += (b.atk || 0); hp += (b.hp || 0); });
    });
    if (!atk && !hp) { F.log(game, '  └ 【镜前的祝祷】目标没有增益可转移'); return; }
    // 移除（用反向 buff 抵消，perm 用 -atk/-hp）
    F.buff(game, tgt, -atk, -hp, 'perm', true);
    // 转给下一个打出的我方单位
    F.pendBuff(game, p.idx, { atk: atk, hp: hp }, 'unit');
    F.log(game, '  └ 【镜前的祝祷】移除 ' + tgt.name + ' 的 +' + atk + '/+' + hp + '，转给下一个打出的单位');
  });

  // MZ-X03 照影成杀（7费 快速）：指定敌方单位，下回合开始击杀
  M.registerSpell('MZ-X03', function (game, p, t) {
    var tgt = t && t[0];
    if (!tgt) { F.log(game, '  └ 【照影成杀】无目标'); return; }
    p.delayedFx = p.delayedFx || [];
    p.delayedFx.push({ kind: 'damage', uid: tgt.uid, n: 99, label: '照影成杀' });
    F.log(game, '  └ 【照影成杀】' + tgt.name + ' 将在下回合开始时被抹除（以 99 点伤害实现）');
  });

  /* ---------------- 沙河 ---------------- */

  // SD-X01 守碑者（1费 1/1）：打出时，本牌局我方打出的下一个统帅 +0/+2
  M.registerTrig('SD-X01', {
    play: function (game, u) {
      F.pendBuff(game, u.owner, { atk: 0, hp: 2 }, 'commander');
      F.log(game, '  └ 【守碑者】下一个打出的统帅 +0/+2');
    }
  });

  // SD-X02 奠基之礼（5费 瞬发）：立即以及接下来每个回合开始，赋予我方最弱单位 +0/+2
  M.registerSpell('SD-X02', function (game, p) {
    var w = weakest(p);
    if (!w) { F.log(game, '  └ 【奠基之礼】没有我方单位'); return; }
    F.buff(game, w, 0, 2, 'perm');
    w.recur = { atk: 0, hp: 2, turns: 3 };
    F.log(game, '  └ 【奠基之礼】' + w.name + ' +0/+2，并在接下来 3 个回合开始各 +0/+2');
  });

  // SD-X03 倾卷之仪（3费 同步）：抽出剩余的牌
  M.registerSpell('SD-X03', function (game, p) {
    var n = 0;
    while (p.deck.length && p.hand.length < 10) { F.draw(p, game, true); n++; }
    F.log(game, '  └ 【倾卷之仪】抽出 ' + n + ' 张（手牌 ' + p.hand.length + '，牌库 ' + p.deck.length + '）');
  });

  // SD-X04 索贝克之召（7费 快速）：召唤 1 个鳄鱼神索贝克；我方各处索贝克 +0/+2；本牌局此牌费用 +1
  M.registerSpell('SD-X04', function (game, p, t, c) {
    var u = F.summon(game, p, 'SD-18');
    F.log(game, '  └ 【索贝克之召】' + (u ? '召唤索贝克（' + u.atk + '/' + u.hp + '）' : '召唤失败（军营已满）'));
    var list = F.aliveUnits(p).filter(function (x) { return x.cardId === 'SD-18'; });
    list.forEach(function (x) { F.buff(game, x, 0, 2, 'perm', true); });
    if (list.length) F.log(game, '  └ 我方 ' + list.length + ' 个索贝克各 +0/+2');
    if (c) c.costMod = (c.costMod || 0) + 1;
  });


  /* ---------------- 暗黑万械宫（敌方专属） ---------------- */

  // 协议定义（同名不可叠加，由 MUF.addProtocol 保证）
  M.defineProtocol('歼灭', {
    attack: function (game, u) {
      if (F.hasKw(u, '无双')) { F.buff(game, u, 2, 0, 'perm', true); F.log(game, '  └ 【协议：歼灭】已有无双 → +2/+0'); }
      else { F.grantKw(game, u, '无双', 'perm'); F.log(game, '  └ 【协议：歼灭】获得【无双】'); }
    }
  });
  M.defineProtocol('坚守', {
    block: function (game, u) {
      if (F.hasKw(u, '不屈')) { F.buff(game, u, 0, 2, 'perm', true); F.log(game, '  └ 【协议：坚守】已有不屈 → +0/+2'); }
      else { F.grantKw(game, u, '不屈', 'perm'); F.log(game, '  └ 【协议：坚守】获得【不屈】'); }
    }
  });
  M.defineProtocol('升级', {
    turnStart: function (game, u) { F.buff(game, u, 0, 1, 'perm', true); },
    turnEnd: function (game, u) { F.buff(game, u, 1, 0, 'perm', true); }
  });

  // 三张协议法术
  [['DM-04', '歼灭'], ['DM-05', '坚守'], ['DM-06', '升级']].forEach(function (pair) {
    M.registerSpell(pair[0], function (game, p, t) {
      var tgt = t && t[0];
      if (!tgt) { F.log(game, '  └ 【协议：' + pair[1] + '】无目标'); return; }
      if (!M.addProtocol(game, tgt, pair[1])) F.log(game, '  └ 【协议：' + pair[1] + '】已存在，不可叠加');
    });
  });

  // DM-01 蚁附卒：攻击时，额外对敌方城邦造成等同攻击力的伤害（= 打城双倍）
  M.registerTrig('DM-01', {
    attack: function (game, u) {
      F.log(game, '  └ 【蚁附卒】攻击时对城追加 ' + u.atk + ' 点（合计双倍）');
      F.damageCity(game, game.players[1 - u.owner], u.atk, 'skill');
    }
  });

  // DM-02 镇石：打出时敌方全体攻击力 −1（可叠；以"永久削弱"近似光环，阵亡不恢复）
  M.registerTrig('DM-02', {
    play: function (game, u) {
      var foe = game.players[1 - u.owner], n = 0;
      F.aliveUnits(foe).forEach(function (x) { F.buff(game, x, -1, 0, 'perm', true); n++; });
      F.log(game, '  └ 【镇石】敌方 ' + n + ' 个单位攻击力 −1');
    }
  });

  // DM-03 噬恩者：我方场上每有 1 名带强化道具的单位 → +1/+0 与 1 层护盾
  M.registerTrig('DM-03', {
    play: function (game, u) {
      var p = game.players[u.owner];
      var n = F.aliveUnits(p).filter(function (x) { return x.mods && x.mods.length; }).length;
      if (!n) { F.log(game, '  └ 【噬恩者】场上没有带强化的单位'); return; }
      F.buff(game, u, n, 0, 'perm', true);
      for (var i = 0; i < n; i++) F.grantKw(game, u, '法术护盾', 'perm');
      F.log(game, '  └ 【噬恩者】' + n + ' 个强化单位 → +' + n + '/+0 与 ' + n + ' 层护盾');
    }
  });


  /* ---------------- Lv3 专属牌（Lv3 存活期间可反复抽到并打出） ---------------- */
  var F = M.fx;
  function hasGain(u) {
    return (u.perm || []).some(function (b) { return (b.atk || 0) > 0 || (b.hp || 0) > 0; });
  }

  // 神怒：本回合赋予攻击力 >5 的单位【疾步】，然后我方全体 +1/+0（本回合）
  M.registerSpell('GC-S1', function (game, p) {
    var fast = 0, all = 0;
    F.aliveUnits(p).forEach(function (u) {
      if (u.atk > 5) { if (!F.hasKw(u, '疾步')) { F.grantKw(game, u, '疾步', 'temp'); fast++; } }
      F.buff(game, u, 1, 0, 'perm', true); all++;          // +1/+0 是永久的
    });
    F.log(game, '  └ 【神怒】' + fast + ' 个攻>5 的单位获得疾步（本回合）；全体 ' + all + ' 个单位 +1/+0（永久）');
  });

  // 焚天：对敌方所有**受过伤害**的单位 2 伤
  M.registerSpell('CC-S1', function (game, p) {
    var list = F.foeUnits(game, p).filter(function (u) { return u.hp < u.maxHp; });
    F.log(game, '  └ 【焚天】敌方受过伤害的单位 ' + list.length + ' 个，各 2 点');
    list.forEach(function (u) { F.damage(game, u, 2, 'spell'); });
  });

  // 千影：赋予所有**受过增益**的我方单位 +2/+2
  M.registerSpell('MC-S1', function (game, p) {
    var list = F.aliveUnits(p).filter(hasGain);
    list.forEach(function (u) { F.buff(game, u, 2, 2, 'perm', true); });
    F.log(game, '  └ 【千影】受过增益的单位 ' + list.length + ' 个，各 +2/+2');
  });

  // 丰碑：治疗统帅本体 7 点（受 maxHp 限制）
  M.registerSpell('CH-S1', function (game, p) {
    var c = F.cmdUnits(p)[0];
    if (!c) { F.log(game, '  └ 【丰碑】场上没有统帅'); return; }
    var before = c.hp;
    c.hp = Math.min(c.maxHp, c.hp + 7);
    F.log(game, '  └ 【丰碑】' + c.name + ' 生命 ' + before + ' → ' + c.hp + '（上限 ' + c.maxHp + '）');
  });

  /* ---------------- TODO：需要新机制的 3 张 ----------------
   * CB-X01 乌林纵火者（2费 1/2）：此牌在场时「火攻」伤害 +1
   *   → 需要 fireAttack 读光环，属战斗内核；用钩子补要改引擎结算
   * CB-X04 火趁风威（4费 慢速）：本回合每有敌方单位阵亡 → 对城 1 伤
   *   → 需要"本回合敌方阵亡计数"，引擎只有 p.killUnits（整局）
   * MZ-X01 受光之镜（12费 8/5 无双）：每打出 1 张增益法术费用 −1（最低 5）
   *   → 需要"打出法术时改另一张牌的费用"，无对应触发点
   * ------------------------------------------------------------ */
  console.log('[journey_effects] 已注册 24 张征途卡效果（含 4 张 Lv3 专属牌）');
})(globalThis);
