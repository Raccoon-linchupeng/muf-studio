/* ============================================================================
 * core/ai.js —— 对手 AI：**策略分层 + 难度档**（纯逻辑，零 DOM）
 *
 * ⭐ 2026-10-13 重构（结构参考 `Card-Combat-System` 的「AI 基类 + 多档实现」）：
 *   旧版 AI 是一坨对象方法 ⇒ **只能有一种打法**。现在：
 *     · **策略注册表** `AI.strategies`：
 *         `random`  随机（合法动作里乱挑）
 *         `greedy`  贪心 = **旧版行为，逐行等价**（默认档）
 *         `strong`  贪心 + 3 处强化（见下）
 *     · **门面**：`AI.takeAction / combatWindow / respond / commitAttack / commitBlock`
 *       —— 名字与签名**与旧版完全一致**。
 *     · **档位绑定**：`player.aiName`（由 `newGame({ ai0, ai1 })` 注入），缺省回落 `AI.current`（= `greedy`）。
 *   ⚠️ 门面签名不变 ⇒ 引擎（`ai.takeAction / combatWindow / commitAttack / commitBlock`）与
 *      测试 / demo（`AI.autoBlock / pickTargets / findKillSpell / pickChallenges / DMG`）**零改动**。
 *   ⚠️ 随机档一律用 `game.rng()`（**不用 `Math.random`**）→ 同种子可复现，无头测试才可断言。
 *   ⚠️ 策略方法内部**只用 `this.xxx` 调自己档位的其它决策点**（这样换档才是整体换档）。
 *
 * `strong` 档的 3 处强化（都针对 MUF 特有的**对位 / 格挡**博弈）：
 *   S1 **保守 lethal 预判**：算出"最少能穿透几个"，只有**最坏情况**下也够打穿城主才判定 lethal
 *      ⇒ lethal 时**不派【决斗】**（把攻击力全留给城主）。
 *      ⚠️ 不能照搬参考项目的"总攻击 ≥ 敌血量 → 全打脸" —— 那是**没有格挡博弈**的游戏才成立的假设，
 *      在 MUF 里会做出一个**送人头**的 AI。
 *   S2 **城池会被打穿时愿意"白送格挡"**：旧 `autoBlock` 只接受 rank > 0（能杀/能活）的挡；
 *      但当"全部放行"会直接打死城主时，**送一个最便宜的单位去挡也是对的**（挡住 = 该攻击不打城主）。
 *   S3 **伤害法术优先一击必杀**：目标里有"这一下就能打死"的，优先挑其中攻击力最高的；没有才挑弱的。
 * ==========================================================================*/
(function (g) {
  'use strict';

  var AI = {
    // ============ 档位注册表（难度） ============
    strategies: {},
    current: 'greedy',
    labels: { random: '随机', greedy: '普通（贪心）', strong: '困难（贪心 + 预判）' },

    // ============ 门面：按"当前玩家的档位"分派（方法名与旧版一致） ============
    takeAction: function (game, p) { return stratOf(game, p).takeAction(game, p); },
    combatWindow: function (game, p, beat) { return stratOf(game, p).combatWindow(game, p, beat); },
    respond: function (game, p) { return stratOf(game, p).respond(game, p); },
    commitAttack: function (game) { var p = game.combat.att; return stratOf(game, p).commitAttack(game, p); },
    commitBlock: function (game) { var cb = game.combat; return g.MUF.aiCommitBlock(game, stratOf(game, cb.def).chooseBlockers(game, cb)); },

    // ============ 共用助手（旧接口，语义不变） ============
    // 伤害类法术的"名义伤害"（用于快速估算能不能击杀）
    DMG: { 'SD-09': 5, 'SD-16': 2, 'GD-09': 2, 'GD-24': 2, 'GD-04': 3, 'ARM CB-2': 1 },

    // 找一张"打了就能击杀至少 1 个敌方单位"的法术；blockersOnly=true 时只盯战场上的格挡者
    findKillSpell: function (game, p, blockersOnly) {
      var M = g.MUF;
      var victims = M.aliveUnits(game.players[1 - p.idx]);
      if (game.combat) {
        // 战斗段：目标是"来袭者"（在战场）以及被分配去格挡的单位
        var ids = {};
        game.combat.attackers.forEach(function (u) { ids[u.uid] = 1; });
        game.combat.pairs.forEach(function (pr) { if (pr.blockerUid) ids[pr.blockerUid] = 1; });
        victims = victims.filter(function (u) { return ids[u.uid]; });
        if (!victims.length) return null;
      }
      var best = null, bestScore = 0;
      p.hand.forEach(function (c) {
        if (c.def.type !== '法术') return;
        if (!M.canPlay(game, p, c)) return;
        var dmg = AI.DMG[c.cardId || c.id]; if (!dmg) return;
        var kills = victims.filter(function (v) { return dmg >= v.hp; });
        if (!kills.length) return;
        var score = kills.length * 100 + kills.reduce(function (a, v) { return a + v.atk + v.hp; }, 0);
        if (score > bestScore) { bestScore = score; best = c; }
      });
      return best;
    },

    // 默认目标选择：按身材（atk+hp）降序
    pickTargets: function (game, p, inst) {
      var M = g.MUF, id = inst.id || inst.cardId;
      if (!M.needTargets(id)) return [];
      var gs = M.groups(game, p, id) || [], out = [];
      gs.forEach(function (x) {
        var pool = x.pool.slice().sort(function (a, b) { return (b.atk + b.hp) - (a.atk + a.hp); });
        out = out.concat(pool.slice(0, x.grp.n || 1));
      });
      return out;
    },

    pickChallenges: function (game, p, attackers) {
      var M = g.MUF, ch = [], taken = {};
      attackers.forEach(function (a) {
        if (!M.hasKw(a, '决斗')) return;
        var foes = M.foeUnits(game, p).filter(function (b) { return !taken[b.uid]; });
        var killable = foes.filter(function (b) { return a.atk >= b.hp; });
        if (!killable.length) return;
        killable.sort(function (x, y) { return (y.atk + y.hp) - (x.atk + x.hp); });
        taken[killable[0].uid] = 1;
        ch.push({ attackerUid: a.uid, blockerUid: killable[0].uid });
      });
      return ch;
    },

    // 格挡分配：rank 3(能杀且能活) > 2(能杀且不亏) > 0；旧行为**跳过纯白送**。
    //   `opts.allowChump`（strong 档在"放行会死城主"时打开）= 允许 rank 0，挑**最便宜**的单位去送。
    autoBlock: function (game, combat, opts) {
      var M = g.MUF, def = combat.def, pool = M.aliveUnits(def).slice();
      function val(u) { return u.atk + u.hp; }
      var pairs = [];
      var atk = combat.attackers.slice().sort(function (a, b) { return b.atk - a.atk; });
      atk.forEach(function (a) {
        var best = null, bestRank = 0;
        pool.forEach(function (b) {
          if (M.hasKw(b, '无法行动')) return;
          /* ⭐ 2026-11-27（用户裁决 · 批次1）：格挡估值纳入【疾步】——原来纯 atk/hp 静态比较，
           *   带疾步的格挡者"能在先制段先打死对方、不吃反击"这件事完全没被利用。
           *   ① 格挡者有疾步 且能打死 ⇒ 视为"能活"（不吃反击）；
           *   ② 攻击者有疾步 且能打死格挡者 ⇒ 这一挡一定先吃伤害，"能活"不成立。 */
          var bQ = M.hasKw(b, '疾步'), aQ = M.hasKw(a, '疾步');
          var kills = b.atk >= a.hp, survives = b.hp > a.atk;
          if (bQ && kills) survives = true;
          if (aQ && a.atk >= b.hp) survives = false;
          var rank = -1;
          if (kills && survives) rank = 3;
          else if (kills) rank = (val(b) <= val(a)) ? 2 : -1;
          if (rank > bestRank || (rank === bestRank && rank > 0 && best && val(b) < val(best))) { bestRank = rank; best = b; }
        });
        if (best && bestRank > 0) { pool.splice(pool.indexOf(best), 1); pairs.push({ attackerUid: a.uid, blockerUid: best.uid }); return; }
        if (opts && opts.allowChump) {
          var cheap = null;
          pool.forEach(function (b) { if (M.hasKw(b, '无法行动')) return; if (!cheap || val(b) < val(cheap)) cheap = b; });
          if (cheap) { pool.splice(pool.indexOf(cheap), 1); pairs.push({ attackerUid: a.uid, blockerUid: cheap.uid }); return; }
        }
        pairs.push({ attackerUid: a.uid, blockerUid: null });
      });
      return pairs;
    },

    // ============ 共用小工具 ============
    /* ⭐ 驻扎倾向（2026-11-16）：数据驱动，卡牌可以声明"我更适合待在哪"。
     *   'bench' = 军营型（上场会失去光环/触发，如织镜、锁链、削攻光环）
     *   'field' = 前线型（优先上场）
     *   'auto'  = 未声明，走原有"看攻击力"逻辑
     *   表在 MUF_ROLE（征途层注册）；标准模式不注册 ⇒ 全部 auto ⇒ 行为不变。 */
    roleOf: function (u) {
      var tbl = g.MUF_ROLE || {};
      return tbl[u.cardId] || 'auto';
    },
    /* ⭐ 该不该主动上场（2026-11-16，第二版）
     *   上一版写了「atk ≥2 才上」，结果把 1/2 的小兵全钉死在军营，
     *   双方战场连续 13 回合全空、谁也不进攻 —— 击杀类升级条件因此永远达不成。
     *   现在只按显式标记判断：'bench' 不上，其余一律照旧（攻击力 >0 就能上）。
     *   想表达"这张牌上场亏"的，请在 MUF_ROLE 里写 'bench'，不要靠数值猜。 */
    shouldAttack: function (u) {
      return AI.roleOf(u) !== 'bench';
    },
    isBenchOnly: function (u) { return !AI.shouldAttack(u); },
    // 可进攻单位（按攻击力降序），最多取战场列数
    attackerCandidates: function (game, p) {
      var M = g.MUF;
      var cand = M.aliveUnits(p).filter(function (u) {
        return (u.atk > 0 || M.hasAttackTrigger(u)) && !AI.isBenchOnly(u);
      });
      cand.sort(function (a, b) { return b.atk - a.atk; });
      return cand.slice(0, M.RULE.FIELD);
    },
    // 合法选项（手牌 + 军备），按费用降序
    playOptions: function (game, p) {
      var M = g.MUF, opts = [];
      p.hand.forEach(function (c) { if (M.canPlay(game, p, c)) opts.push({ c: c, cost: M.costOf(c, p) }); });
      [3, 2, 1].forEach(function (t) {
        var a = M.armInst(p, t);
        if (a && M.canPlay(game, p, a)) opts.push({ c: a, cost: M.costOf(a, p) });
      });
      opts.sort(function (a, b) { return b.cost - a.cost; });
      return opts;
    },
    /* ⭐ 2026-11-27 批次2【L2 定价打分】—— 只在 L1 硬规则未命中时用于候选排序。
     *   ⛔ 不新造权重：分数直接沿用已冻结的定价口径（单位 ≈ 2C+1、伤害 2VP/点），
     *      以后改数值这里自动跟着变，不需要二次调参，也不会出现"两套价值模型"。
     *   返回「这张牌此刻打出去的场面价值」，越大越该打。 */
    playScore: function (game, p, inst) {
      var M = g.MUF;
      if (!inst) return 0;
      var d = inst.def || (inst.cardId && M.CARD[inst.cardId]) || (inst.id && M.CARD[inst.id]) || {};
      var tl = d.type;
      if (tl === '单位') {
        var sc = (d.atk || 0) * 1.5 + (d.hp || 0);          // 身材：1 攻 ≈ 1.5 血
        var kw = d.keywords || d.kw || [];
        if (Object.prototype.toString.call(kw) === '[object Array]') sc += 2 * kw.length;
        if (d.isCommander) sc += 3;                          // 统帅能升级，长线价值更高
        if (!M.aliveUnits(p).length) sc += 6;                // 空场 ⇒ 铺场优先（否则白挨一回合）
        return sc;
      }
      if (tl === '法术') {
        var id = inst.id || inst.cardId;
        var dmg = AI.DMG[id] || 0;
        if (!dmg) return 2;                                  // 非伤害法术：默认低优先
        var foe = game.players[1 - p.idx] ? M.aliveUnits(game.players[1 - p.idx]) : [];
        var best = 0;
        foe.forEach(function (u) {
          if (dmg >= u.hp) { var v = u.atk * 1.5 + u.hp; if (v > best) best = v; }
        });
        if (best) return best * 1.4;                          // 能解掉 ⇒ 解场优于等价交换
        return dmg * 0.6;                                     // 打不死 ⇒ 折价，不鼓励空放
      }
      return 1;
    },
    // 把一张牌真正打出去（军备走 aiSupply）
    fire: function (game, p, pick, targets) {
      var M = g.MUF;
      if (pick.kind === 'arm') return M.aiSupply(game, p, pick.tier, targets);
      return M.humanPlayAI(game, p, pick, targets);
    },
    // 保守 lethal 预判（strong 档 S1）
    lethalInfo: function (game, p) {
      var M = g.MUF, cb = game.combat;
      var send = AI.attackerCandidates(game, p);
      var def = cb ? cb.def : game.players[1 - p.idx];
      var blockers = M.aliveUnits(def).filter(function (u) { return !M.hasKw(u, '无法行动'); }).length;
      var willConnect = Math.max(0, send.length - blockers);
      // ⚠️ 对手会优先挡**威胁最大**的 ⇒ 最坏情况下穿过去的是**最小的那几个**
      var vals = send.map(function (u) { return u.atk; }).sort(function (a, b) { return a - b; });
      var potential = vals.slice(0, willConnect).reduce(function (s, v) { return s + v; }, 0);
      return { send: send, cityHp: def.cityHp, willConnect: willConnect, potential: potential,
        lethal: willConnect > 0 && potential >= def.cityHp };
    }
  };

  function stratOf(game, p) {
    var n = (p && p.aiName) || AI.current;
    return AI.strategies[n] || AI.strategies.greedy;
  }
  AI.stratOf = stratOf;

  // ==================== 档 ①：随机 ====================
  AI.strategies.random = {
    label: AI.labels.random,
    takeAction: function (game, p) {
      var M = g.MUF, r = game.rng;
      if (game.stack && game.stack.length) { this.respond(game, p); return; }
      if (p.idx === game.token && game.attacksLeft > 0 && !game.combat && r() < 0.6) { M.declareAttack(game, p); return; }
      var opts = AI.playOptions(game, p);
      if (opts.length && r() < 0.8) { var pick = opts[Math.floor(r() * opts.length)].c; AI.fire(game, p, pick, this.pickTargets(game, p, pick)); return; }
      M.pass(game, p);
    },
    combatWindow: function (game, p, beat) {
      var M = g.MUF, r = game.rng;
      var us = p.hand.filter(function (c) { return M.canPlay(game, p, c); });
      if (us.length && r() < 0.5) { var pick = us[Math.floor(r() * us.length)]; AI.fire(game, p, pick, this.pickTargets(game, p, pick)); return; }
      M.pass(game, p);
    },
    respond: function (game, p) {
      var M = g.MUF, r = game.rng;
      var us = p.hand.filter(function (c) { return M.canPlay(game, p, c); });
      if (us.length && r() < 0.5) { var pick = us[Math.floor(r() * us.length)]; AI.fire(game, p, pick, this.pickTargets(game, p, pick)); return; }
      M.pass(game, p);
    },
    commitAttack: function (game, p) {
      var M = g.MUF, r = game.rng;
      var cand = M.aliveUnits(p).filter(function (u) {
        return (u.atk > 0 || M.hasAttackTrigger(u)) && !AI.isBenchOnly(u);
      });
      var send = [];
      cand.forEach(function (u) { if (send.length < M.RULE.FIELD && r() < 0.7) send.push(u); });
      M.aiCommitAttack(game, p, send.map(function (u) { return u.uid; }), []);
    },
    chooseBlockers: function (game, cb) {
      var M = g.MUF, r = game.rng, pool = M.aliveUnits(cb.def).slice(), pairs = [];
      cb.attackers.forEach(function (a) {
        var cand = pool.filter(function (b) { return !M.hasKw(b, '无法行动'); });
        if (cand.length && r() < 0.6) {
          var b = cand[Math.floor(r() * cand.length)];
          pool.splice(pool.indexOf(b), 1);
          pairs.push({ attackerUid: a.uid, blockerUid: b.uid });
        } else pairs.push({ attackerUid: a.uid, blockerUid: null });
      });
      return pairs;
    },
    pickTargets: function (game, p, inst) {
      var M = g.MUF, id = inst.id || inst.cardId;
      if (!M.needTargets(id)) return [];
      var gs = M.groups(game, p, id) || [], out = [];
      gs.forEach(function (x) {
        var pool = x.pool.slice(), n = x.grp.n || 1;
        // ⭐ 友方目标按「身材总和」从大到小选，而不是随机
        //   理由：给单位 +X/+Y 的法术，砸在最强单位上收益最大；
        //   而统帅通常是场上最强的（且升级条件常与血量挂钩，如拉美西斯「血 ≥10」）。
        //   旧实现随机选，实测出现「+0/+5 砸给 2/5 小兵、统帅 20 回合升不了级」。
        if (x.grp.side === 'ally') {
          pool.sort(function (a, b) {
            var sa = (a.atk + a.hp) + (a.isCommander ? 3 : 0);   // 统帅优先（同身材时）
            var sb = (b.atk + b.hp) + (b.isCommander ? 3 : 0);
            return sb - sa;
          });
        }
        for (var i = 0; i < n && pool.length; i++) out.push(pool.splice(0, 1)[0]);
      });
      return out;
    }
  };

  // ==================== 档 ②：贪心（= 旧版行为，逐行等价） ====================
  AI.strategies.greedy = {
    label: AI.labels.greedy,
    takeAction: function (game, p) {
      var M = g.MUF;
      if (game.stack && game.stack.length) { this.respond(game, p); return; }   // 响应窗口
      if (p.idx === game.token && game.attacksLeft > 0 && !game.combat) {       // 拍 1：宣布进攻
        var cand = M.aliveUnits(p).filter(function (u) {
          return !M.hasKw(u, '无法行动') && (u.atk > 0 || M.hasAttackTrigger(u)) && !AI.isBenchOnly(u);
        });
        if (cand.length) { M.declareAttack(game, p); return; }
      }
      var opts = AI.playOptions(game, p);
      if (opts.length) { var pick = opts[0].c; AI.fire(game, p, pick, this.pickTargets(game, p, pick)); return; }
      M.pass(game, p);
    },
    combatWindow: function (game, p, beat) {
      var M = g.MUF;
      if (beat === 2) {
        var us = p.hand.filter(function (c) { return c.def.type === '单位' && M.canPlay(game, p, c); });
        us.sort(function (a, b) { return b.def.cost - a.def.cost; });
        if (us.length && us[0].def.cost >= 2) { AI.fire(game, p, us[0], []); return; }
        M.pass(game, p); return;
      }
      // 拍 7：进攻方 —— 优先用"能干掉格挡者"的法术（这就是 §7.7 的格挡失效战术）
      var k = AI.findKillSpell(game, p, true);
      if (k) { AI.fire(game, p, k, this.pickTargets(game, p, k)); return; }
      M.pass(game, p);
    },
    commitAttack: function (game, p) {
      var M = g.MUF;
      var send = AI.attackerCandidates(game, p);
      M.aiCommitAttack(game, p, send.map(function (u) { return u.uid; }), AI.pickChallenges(game, p, send));
    },
    chooseBlockers: function (game, cb) { return AI.autoBlock(game, cb); },
    respond: function (game, p) {
      var M = g.MUF;
      var k = AI.findKillSpell(game, p, false);
      if (k) { AI.fire(game, p, k, this.pickTargets(game, p, k)); return; }
      M.pass(game, p);
    },
    pickTargets: AI.pickTargets
  };

  // ==================== 档 ③：困难（贪心 + S1 / S2 / S3） ====================
  AI.strategies.strong = {
    label: AI.labels.strong,
    /* ⛔ 2026-11-27 实测回退：分层打分版 `takeAction` 在同 seed 对照里 **38.8% 胜率**（比旧档更差）。
     *   原因：单特征打分（身材/伤害）忽略了费用效率与手牌节奏——AI 会为了解一个 8/8 把 5 费全花光，
     *   而旧档"按费用出牌"至少维持了资源曲线。
     *   ⇒ 出牌逻辑回退到 greedy；`AI.playScore` 保留但不接入（留作将来用 rollout 评估时的特征）。
     *   要重试：把下面这行换成分层版实现，并且**必须先跑 compare_ai 同 seed 对照**。 */
    takeAction: AI.strategies.greedy.takeAction,
    combatWindow: AI.strategies.greedy.combatWindow,
    respond: AI.strategies.greedy.respond,

    // S1：lethal 时不派【决斗】—— 攻击力全留给城主
    commitAttack: function (game, p) {
      var M = g.MUF, info = AI.lethalInfo(game, p);
      M.aiCommitAttack(game, p, info.send.map(function (u) { return u.uid; }),
        info.lethal ? [] : AI.pickChallenges(game, p, info.send));
    },
    // S2：全部放行会打死城主 ⇒ 允许白送格挡（挑最便宜的送）
    chooseBlockers: function (game, cb) {
      var total = cb.attackers.reduce(function (s, a) { return s + a.atk; }, 0);
      return AI.autoBlock(game, cb, { allowChump: total >= cb.def.cityHp });
    },
    // S3：伤害法术优先"这一下能打死"的（其中攻击力最高者）
    pickTargets: function (game, p, inst) {
      var M = g.MUF, id = inst.id || inst.cardId;
      if (!M.needTargets(id)) return [];
      var dmg = AI.DMG[id] || 0;
      var gs = M.groups(game, p, id) || [], out = [];
      gs.forEach(function (x) {
        var pool = x.pool.slice();
        if (dmg > 0) {
          var killable = pool.filter(function (u) { return dmg >= u.hp; });
          var src = killable.length ? killable : pool;
          src.sort(function (a, b) { return (b.atk - a.atk) || (a.hp - b.hp); });
          pool = src;
        } else {
          pool.sort(function (a, b) { return (b.atk + b.hp) - (a.atk + a.hp); });
        }
        out = out.concat(pool.slice(0, x.grp.n || 1));
      });
      return out;
    }
  };

  g.MUF_AI = AI;
})(typeof globalThis !== 'undefined' ? globalThis : this);
