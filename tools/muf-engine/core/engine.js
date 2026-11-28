/* ============================================================================
 * core/engine.js —— MUF 引擎 v3.0（**切片 3：四阵营全卡池**）
 * ----------------------------------------------------------------------------
 * 纯逻辑 · 零依赖 · 零 DOM。界面只调用 MUF 的命令、读 MUF 的状态。
 *
 * v3.0（2026-10-12）切片 3 —— 补上赤壁 / 镜庭，4 阵营可玩：
 *   ① **锁链**（赤壁）：标记 + 单体法术伤害的等额扩散（附 10b：只有第 1 次触发）。
 *   ② **火攻**（命名技能，黄盖 / 火计船）：打格挡者 1 点；无格挡者 → 打城池 1 点。
 *      ⚠️ 它必须**知道格挡者**才能求值 → 见下方「延迟技能（defer）」。
 *   ③ **织镜 / 增幅**（镜庭）：织镜 = 把我方最强单位加上千镜织华此刻身材；增幅 = 受到的增益数值 ×1.5 / ×2。
 *   ④ **反制**（MZ-24 千重之限）：把栈上那一张（它响应的那张）整张抹掉，不进结算。
 *   ⑤ 复制体（MZ-25 / MZ-06）、驱散（MZ-16 破盾 / MZ-18 去增益 / MZ-20 连坐之网）、
 *      SET_STAT、法术伤害光环（MC-02 Lv1，持续检查）、军备值获取（CC-01 Lv2）。
 *   ⑥ 赤壁 / 镜庭各 3 张军备选项牌；统帅 12 位全上（Lv1–Lv3）。
 *
 * ⭐ 「延迟技能（defer）」——本版新增的一个小机制，只为一件事：
 *   「攻击时」技能里，**需要知道格挡者才能求值**的那条「火攻」（黄盖 / 火计船）
 *   不能像 GD-11 / GD-16 那样在拍 4 立刻结算（那时还没分配格挡）。
 *   处理：它照常**在拍 4 入栈**（所以看得见、可被响应、计数也在），但打上 `defer` 标记；
 *   ⚠️ 另一条同样"要先知道格挡者"的 **MZ-09 镜痕之盾** 没走 defer —— 它没有入栈语义
 *      （不是"施放技能"），而是在拍 7 结算前由 `combatPrestrike()` 静态求值（见该函数）。
 *   在被推迟的这段时间里（拍 4–6）整个栈**不推进**，`resolveStack` 也**跳过**它们；
 *   直到**拍 7 的栈结算**时才真正求值 —— 那时 `cb.pairs` 已确定。战斗若提前终止，defer 项被丢弃。
 *
 * v2.11（2026-10-12）：
 * v2.11（2026-10-12）：
 *   ① **统帅 Lv3 开放** —— `CMD_MAX_LV = 3`（旧版 `canPlay` 写死 `level >= 2` → Lv2→Lv3 永远升不了）
 *   ② **升级条件改为数据驱动** —— 阈值/进度串从 `levels[N-1].upgrade_cond` 文本解析，
 *      并修掉 `upgradeInfo` 的**偏一级**（Lv1 时显示的是"升 Lv3 条件"）
 *   ③ **城池伤害收成唯一入口 `damageCity()`** —— 供拉美西斯 Lv3「城池伤害转移给此牌」拦截
 *   ④ 补两张 Lv3 技能：拉美西斯 Lv3（转移城池伤害）· 阿喀琉斯 Lv3（回合结束击杀敌方 atk≤3）
 *   ⑤ 补 SD-24 麦斯凯泰特（我方 Lv3 统帅在场 → 召唤神礼士兵）——Lv3 开放后该触发变为可达
 *
 * v2（切片 2 起）：
 *   ① 法术栈 + 响应窗口（瞬时/同步/行动 三档真正生效）
 *   ② 军备值（回合末 E4：未用能量 1:1 转入；每城邦 3 张选项牌，当"额外手牌"用）
 *   ③ 进攻七拍（拍 1 宣布 / 拍 2 防守方行动 / 拍 3 摆人 / 拍 4 攻击时入栈 / 拍 5 格挡 / 拍 6 格挡时入栈 / 拍 7 进攻方行动 → 过牌结算）
 *   ④ 沙河 / 苍穹 全卡池（51 张）+ 6 张军备选项牌
 * ==========================================================================*/
(function (g) {
  'use strict';
  var D = g.MUF_DATA;
  if (!D) throw new Error('[engine] 缺少数据：请先加载 data/slice_v1.js');
  var ROOT = g;

  var R = { HAND: 10, BENCH: 7, FIELD: 5, ECAP: 10, MAXR: 30, OPEN: 4, SUPPLY_CAP: 3 };

  /* ⭐ 扩展钩子（2026-11-14）：给征途模式预留的**空接口**。
   *   口径（用户裁决）：主模式机制不允许修改；扩展只能"注册钩子"，不能"改原逻辑"。
   *   ⛔ 钩子内部不得判断模式，只能判断"有没有注册"——否则等于把模式分支埋回引擎。
   *   未注册时，全部走 else 分支 = 原来那行代码，标准模式行为不变。 */
  var HOOKS = {};

  /* ⭐ 2026-11-22：模式策略（结构层）。
   *   原来「每回合抽几张」「城池血能不能为负」这类差异散落在各模块：
   *   journey.js 写了 DRAW_PER_TURN=5，引擎却写死抽 1 —— 常量成了死代码。
   *   ⇒ 引擎只认这一张策略表；模式在 arm() 时注册、disarm() 时清空。
   *   默认值 = 标准模式原行为；未注册策略时引擎逐字节走老路径。 */
  var MODE = { drawCount: 1, clampCityHp: false };
  function resetMode() { MODE.drawCount = 1; MODE.clampCityHp = false; }

  // ---------------- 基础工具 ----------------
  var seq = 1; function nid() { return seq++; }
  function mulberry32(a) { return function () { a |= 0; a = (a + 0x6D2B79F5) | 0; var t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
  function shuf(a, r) { for (var i = a.length - 1; i > 0; i--) { var j = Math.floor(r() * (i + 1)); var t = a[i]; a[i] = a[j]; a[j] = t; } return a; }
  function log(g, s) { g.log.push(s); if (g.log.length > 800) g.log.shift(); }

  var CARD = {}, CMDR = {}, ARM = {};
  D.cards.forEach(function (c) { CARD[c.id] = c; });
  D.commanders.forEach(function (c) { CMDR[c.id] = c; });
  (D.armaments || []).forEach(function (a) { ARM[a.faction_code + '-' + a.tier] = a; });
  var CITY = { SD: 28, GD: 22, CB: 25, MZ: 25 };
  var FNAME = { SD: '沙河王座', GD: '苍穹神域', CB: '赤壁', MZ: '镜庭' };

  // ---------------- 单位 ----------------
  function parseStats(s) { var m = /(\d+)\s*\/\s*(\d+)/.exec(s || ''); return m ? [+m[1], +m[2]] : [0, 1]; }
  // ⚠️ `×1` 不是关键词，是"层数"标记 —— 以前会被当成关键词塞进 keywords，而真正的「法术护盾」又被 sync 删掉（见下）
  function kwsOf(s) { var S = new Set(); (s || '').split(/[、,，/\s]+/).forEach(function (k) { if (k && !/^\d+$/.test(k) && k.charAt(0) !== '×') S.add(k); }); return S; }
  // 卡面「法术护盾 ×N」→ N 层；只写「法术护盾」没写 ×N → 1 层
  function faceShield(def) {
    var s = (def && def.keywords) || '';
    if (s.indexOf('法术护盾') < 0) return 0;
    var m = /×\s*(\d+)/.exec(s);
    return m ? +m[1] : 1;
  }
  // ⚠️ 统帅的护盾写在 **stats 行**里（`1/2 · 法术护盾 ×1`），统帅的 `keywords` 字段是空的 ——
  //    旧的 `faceShield(def)` 读 keywords → 统帅护盾恒为 0，再被 sync() 把关键词也删掉
  //    ⇒ CC-01 / MC-02 / MC-03 / GC-03 的护盾被**静默抹掉**（2026-10-12 切片 3 修）。
  function cmdFaceShield(def, level) {
    var s = (((def || {}).levels || [])[level - 1] || {}).stats || '';
    if (s.indexOf('法术护盾') < 0) return 0;
    var m = /×\s*(\d+)/.exec(s);
    return m ? +m[1] : 1;
  }
  function mkUnit(def, owner, opt) {
    opt = opt || {};
    var st = opt.isCmd ? parseStats(def.levels[opt.level - 1].stats) : [def.atk || 0, def.hp || 1];
    var u = {
      uid: nid(), cardId: def.id, name: def.name, owner: owner,
      baseAtk: st[0], baseMaxHp: st[1], atk: 0, maxHp: 0, hp: 0,
      perm: [], temp: [], aura: [],
      keywords: opt.isCmd
        ? kwsOf((def.levels[opt.level - 1].stats || '').split('·').slice(1).join('·'))
        : kwsOf(def.keywords),
      tempKw: null, zone: 'bench', isCommander: !!opt.isCmd, level: opt.level || 0,
      // ⚠️ 必须从卡面读层数：否则下面 sync() 的 `shield<=0 → 删掉「法术护盾」` 会把卡面关键词当场抹掉
      //    （统帅走 cmdFaceShield —— 它的护盾在 stats 行里，不在 keywords 字段）
      shield: opt.isCmd ? cmdFaceShield(def, opt.level) : faceShield(def),
      usedIndomitable: false, killCount: 0, bornTurn: 0,
      benchSlot: null,   // 军营「家格」（定长 7 槽，见 pushBench）；离开再回来优先回原位
      token: !!opt.token,
      // ---------------- v3.0（切片 3）新增 ----------------
      chain: false,        // 锁链标记（赤壁）：不带归属 —— 谁身上有标记谁参与扩散
      amp: 0,              // 增幅（镜庭 MC-03）：受到的增益数值提高的比例（0.5 / 1.0）
      cb09: false,         // 穿阵而过（CB-09）：攻击力不大于 3 的单位无法格挡此牌
      noDebuff: def.id === 'MZ-10',   // 承镜重甲（MZ-10）：不会受到来自敌方的减益效果
      buffFirst: false,    // 「首次受到增益」（MZ-01 / MZ-07）用的一次性开关
      copied: null         // MZ-06 用：标记这份增益是复制来的（避免重复复制）
    };
    sync(u, true);
    return u;
  }
  function sync(u, init) {
    var pa = 0, ph = 0, ta = 0, th = 0, aa = 0, ah = 0;
    u.perm.forEach(function (b) { pa += b.atk; ph += b.hp; });
    u.temp.forEach(function (b) { ta += b.atk; th += b.hp; });
    u.aura.forEach(function (b) { aa += b.atk; ah += b.hp; });
    var oldMax = u.maxHp;
    var newMax = u.baseMaxHp + ph + th + ah;
    if (init) u.hp = newMax;
    else if (newMax > oldMax) u.hp += (newMax - oldMax);
    else if (newMax < oldMax) u.hp = Math.min(u.hp, newMax);
    u.maxHp = newMax;
    /* ⭐ 2026-11-27 用户裁决：**攻击力只会被降到 0，不会为负** —— 夹在这里（唯一的属性重算口）。
     *   口径细节（用户原话的场景）：0/3 的单位吃到敌方 −5/−0 光环 ⇒ 有效攻击力 0；
     *   此时再给它 +5/+0 ⇒ **仍然是 0/3**（那 +5 只是把账面从 −5 拉回 0，不是"从 0 加到 5"）。
     *   ⇒ 所以**不能**在叠加时截断（那会把 −5 记成 0，+5 就变成 +5）；只能在重算末尾 `max(0, 账面和)`，
     *     账面（perm/temp/aura）原样保留负值。这与 `maxHp` 的`不低于 0` 是同一类账。 */
    u.atk = Math.max(0, u.baseAtk + pa + ta + aa);
    if (u.shield > 0 && !hasKw(u, '法术护盾')) u.keywords.add('法术护盾');
    if (u.shield <= 0) u.keywords.delete('法术护盾');
    if (u.hp > u.maxHp) u.hp = u.maxHp;
  }
  /* 增幅（镜庭 · 规则全文见 术语表 §七「增幅」：取整、+1 项不提高、构筑期加成不放大）
   * 实现要点：`ampVal` 只处理**正分量**且 `|v| === 1` 原样返回；**减益不经这里**（`debuff()` 不调 `buff()`）。
   * ⛔ 别把负数塞进放大分支 —— 卡面写的是「受到的**增益**提高 50%/100%」（2026-11-19 用户指出）。 */
  function ampVal(v, amp) {
    if (!v || !amp) return v || 0;
    if (v < 0) return v;                       // 减益：不放大
    if (v === 1) return 1;                     // 「最低为 +1 的项不提高」
    return Math.floor(v * (1 + amp));
  }
  /* `opts.noAmp`：**不吃增幅**（2026-11-19 用户裁决）——
   *   贴**单位牌**的征途增益道具（愈坚 / 淬炼）与营地整备属于**构筑期加成**，登记在牌上、上场时一次性结算，
   *   不算"战斗中受到的增益"，不放大；贴**法术牌**的（余力 +2/+2）仍按增幅放大。 */
  function buff(g, u, a, h, dur, silent, opts) {
    if (!u) return;
    // ⭐ 2026-10-28 防御：军备基石等特殊单位可能不走 mkUnit ⇒ temp/perm 缺失时补齐
    //    （否则对它放增益法术直接 TypeError —— 教程三「武库」实测踩中）
    if (!u.temp) u.temp = [];
    if (!u.perm) u.perm = [];
    if (!u.aura) u.aura = [];
    var noAmp = opts && opts.noAmp;
    if (u.amp > 0 && !noAmp) { if (a > 0) a = ampVal(a, u.amp); if (h > 0) h = ampVal(h, u.amp); }   // 只放大正分量；noAmp = 构筑期加成
    var b = { atk: a || 0, hp: h || 0 };
    /* ⭐ 2026-11-25：临时加血 = **护甲**，要单独记"还剩多少没被用掉"。
     *   到期扣的是**余量**（加血总量 − 本回合实际吸收的伤害），不是加血总量 ——
     *   否则护甲挡下的那些伤害会在到期时再扣一遍（实测 5/4 挨 2 点 → 回合末变 5/2）。 */
    if (dur === 'temp' && b.hp > 0) b.hpLeft = b.hp;
    if (dur === 'temp') u.temp.push(b); else u.perm.push(b);
    // 加血同时加上限与当前
    var d = (h || 0);
    if (d) { u.maxHp += d; u.hp += d; }
    sync(u);
    /* ⭐ FX（P1）：增益/回血也走事件流（用户 2026-11-21 要求补齐 heal/buff/levelup）。
     *   ⚠️ 只在**非 silent** 时推（silent = 光环/构筑期批量加成，推了会刷屏且没有演出价值）。 */
    /* ⛔ 2026-11-21：只在**玩家可见的动作**期间推（`g._fxBuffOn`）——
     *   光环重算 / 统帅静态加成会成片调 buff()，全推的话一场战斗 70+ 条事件，
     *   把真正的打斗淹没（实测：seed=1 一场 77 条，其中 20+ 条是这种噪声）。
     *   `_fxBuffOn` 由 resolveSpell（法术/技能）与亡语块开启。 */
    if (!silent && g._fxBuffOn) {
      if (a) pushFx(g, { t: 'buff', uid: u.uid, n: a, name: u.name, owner: u.owner });
      /* ⭐ 2026-11-28：heal 带 `dMax`（上限同增量）。UI 演出期用「起始上限 − maxAccum」算分母，
       *   不认识这一笔就会把「2/2 吃 +2/+2」画成 **4/2**，要等整批播完 render 才跳回 4/4。
       *   ⛔ 别让 UI 拿 `n` 当上限增量：本函数现在"加血必然同时加 maxHp"，
       *      但军备/光环将来若做"只补当前血"，`n` 就不等于上限增量了 —— 所以由引擎显式给。 */
      if (h > 0) pushFx(g, { t: 'heal', uid: u.uid, n: h, dMax: h, name: u.name, owner: u.owner });
      else if (h < 0) pushFx(g, { t: 'hurt', uid: u.uid, n: -h, name: u.name, owner: u.owner });
    }
    if (!silent && (a || h)) log(g, '  └ ' + u.name + ' ' + (a ? (a > 0 ? '+' : '') + a : '') + '/' + (h ? (h > 0 ? '+' : '') + h : '') + (dur === 'temp' ? '（本回合）' : '') + (u.amp > 0 ? '（增幅 ×' + (1 + u.amp) + '）' : ''));
    // ⭐ 「此牌**首次**受到增益时，……」（MZ-01 映镜学徒 / MZ-07 镜廊行者）
    //    只认**正增益**（a>0 或 h>0）且**只触发一次**；先置位再回调 → 回调里再 buff 不会递归。
    //    ⭐ 2026-11-26：`opts.noFirst` = **"复制"不是"受到增益"**（MZ-25 复制体 / MZ-06 复制），
    //    不传这个的话，复制一个已经吃过增益的 MZ-01 时复制体会自己再触发一次「首次」⇒ 比原体大。
    if (!u.buffFirst && !(opts && opts.noFirst) && ((a || 0) > 0 || (h || 0) > 0)) {
      u.buffFirst = true;
      var t = TRIG[u.cardId];
      if (t && t.firstBuff) t.firstBuff(g, u);
    }
  }
  function debuff(g, u, a, h, opts) {
    if (!u) return;
    opts = opts || {};
    // ⭐ MZ-10 承镜重甲：不会受到**来自敌方**的减益效果（本库所有 debuff 都来自敌方；opts.self 留作自我减益的出口）
    if (u.noDebuff && !opts.self) { log(g, '  └ ' + u.name + '【承镜重甲】不受来自敌方的减益'); return; }
    if (shieldBlocks(g, u, opts)) return;
    var b = { atk: a || 0, hp: h || 0 };
    u.perm.push(b);
    var oldMax = u.maxHp;
    var newMax = u.maxHp + (h || 0);      // 只改上限
    if (newMax < 0) newMax = 0;
    u.maxHp = newMax;
    if (u.hp > u.maxHp) u.hp = u.maxHp;   // 封顶（不扣减）
    sync(u);
    log(g, '  └ ' + u.name + ' 受到减益 ' + (a || 0) + '/' + (h || 0));
  }
  function grantKw(g, u, k, dur) {
    if (!u) return;
    if (k === '法术护盾') { u.shield = (u.shield || 0) + 1; u.keywords.add(k); log(g, '  └ ' + u.name + ' 获得法术护盾（' + u.shield + ' 层）'); return; }
    /* ⭐ 2026-11-25：「不屈」**重新获得 = 重新可用**。
     *   ⛔ 旧实现只把词条塞回 keywords，`usedIndomitable` 仍是 true ⇒ 卡面挂着不屈、却永远不再触发。
     *      征途 DM-05「协议·坚守：格挡时赋予不屈」每回合都在发这种假词条（实测：第 1 次救，第 2 次直接死）。
     *   ⚠️ 只在**外部赋予**时复位；`applyHit` 内部不回写这个标志。 */
    if (k === '不屈') u.usedIndomitable = false;
    if (dur === 'temp') { u.tempKw = u.tempKw || new Set(); u.tempKw.add(k); }
    else u.keywords.add(k);
  }
  // ⚠️ 必须返回**严格布尔**：`false || undefined` 会得到 `undefined`，
  //    任何 `hasKw(...) === false` 的比较都会恒为假（2026-10-10 疾步两段打击踩到过）。
  function hasKw(u, k) { return !!(u && (u.keywords.has(k) || (u.tempKw && u.tempKw.has(k)))); }
  function alive(u) { return u && u.hp > 0; }
  // ⭐ 2026-10-21 修（用户报「江夏守军对军备单位不生效」）：军备值单位的 cardId 是
  //    'ARM CB-1'（带空格、不在 CARD/CMDR 表里）⇒ 旧版 facOf 一律返回 null，
  //    CB-17 的「我方赤壁单位阵亡」把军备单位整个漏掉。按 cardId 前缀 / 实例字段兜底。
  function facOf(u) {
    if (!u) return null;
    var d = CARD[u.cardId] || CMDR[u.cardId];
    if (d && d.faction_code) return d.faction_code;
    var m = /^ARM\s+([A-Z]{2})-/.exec(String(u.cardId || ''));
    if (m) return m[1];
    return u.faction || null;
  }
  // 「拥有增益或特性」（MZ-09 镜痕之盾 / MZ-11 千面映者）—— 唯一出处，别复制第二份
  function hasGain(u) {
    return (u.perm || []).some(function (b) { return b.atk > 0 || b.hp > 0; })
        || (u.temp || []).some(function (b) { return b.atk > 0 || b.hp > 0; })
        || (u.keywords && u.keywords.size > 0) || (u.shield > 0) || (u.tempKw && u.tempKw.size > 0);
  }

  // ---------------- 伤害 / 死亡 ----------------
  // 法术护盾：挡 法术伤害 + 亡语伤害 + 技能伤害 + 减益效果（2026-10-09 口径）
  function shieldBlocks(g, u, opts) {
    if (opts && opts.ignoreShield) return false;
    if (!u || !hasKw(u, '法术护盾') || u.shield <= 0) return false;
    u.shield--;
    if (u.shield <= 0) u.keywords.delete('法术护盾');
    log(g, '  └ ' + u.name + ' 的法术护盾挡下了这次效果（剩 ' + u.shield + ' 层）');
    return true;
  }
  // ---------------- 法术伤害光环（MC-02 映心照法 Lv1）----------------
  // 规则见 术语表 §七「映心照法 · 法术伤害 +1 的持续检查」（在场上且持盾则生效、每次结算动态判定）。
  // 实现要点：只看伤害 `kind` —— 'spell' / 'skill'（技能、亡语）都算，唯一排除 'combat'（进攻 / 格挡）。
  // ⚠️ 亡语仍记作 'skill'（沿用 2026-10-13 锁链口径）⇒ 同样吃这 +1；要拆成独立类别需另行裁决。
  var CAST_BY = -1;                 // 正在结算的法术 / 技能 的施放者（由 resolveSpell / 技能闭包设置）
  function spellAmp(g, kind) {
    if (kind === 'combat' || CAST_BY < 0) return 0;
    var p = g.players[CAST_BY]; if (!p) return 0;
    return allUnits(p).some(function (x) {
      return alive(x) && x.cardId === 'MC-02' && hasKw(x, '法术护盾') && x.shield > 0;
    }) ? 1 : 0;
  }

  // ---------------- 锁链（赤壁 · 切片 3）----------------
  // 规则全文见 术语表 §五「锁链」（定义 / 多目标也扩散 / 护盾全挡不触发 / 护盾分配是已知特性）。
  // 实现要点（改这一块必看）：
  //   ① 锁链是**标记**、不带归属 ⇒ 扩散对象 = 全体带标记者（镜像赛里我方也会被挂）；
  //   ② `damage()` 里 `shieldBlocks()` 命中的那一次**必须早退**，⛔ 别挪到锁链分支之后（否则"0 伤害也引爆"）；
  //   ③ ⛔ 别再加「多目标不扩散」开关（无裁决支持，2026-10-13 已删 `opts.area`）；
  //   ④ 扩散后立刻清空全部标记 ⇒「多次伤害只触发第 1 次」自然成立，不需要计数。
  function chainedUnits(g) {
    var out = [];
    g.players.forEach(function (p) { allUnits(p).forEach(function (u) { if (alive(u) && u.chain) out.push(u); }); });
    return out;
  }
  // `by` = 施加方玩家下标（可省）：只统计**对敌方**的施加，供 CC-01 的升级条件（我方为 N 个敌方单位施加锁链）
  function applyChain(g, u, by) {
    if (!u || !alive(u)) return false;
    if (u.chain) return false;
    // ⭐⭐ 2026-10-13 用户裁决：**锁链是「减益效果」** ⇒ 两道免疫都要挡（与 `debuff()` 同序、同语义）：
    //   ① MZ-10 承镜重甲「不受来自敌方的减益效果」—— **免疫**（不消耗层数）；
    //   ② 法术护盾 —— **挡下并消耗 1 层**（§8.3「减益效果（含…指定效果）」）。
    //   ⇒ 这一条也让"一张牌有多段效果就吃多层护盾"成立：CB-10（锁链 + 2 点伤害）= **2 层**。
    //   ⚠️ 放在 `u.chain` 早退**之后** —— 已带锁链的目标上再"施加"是无事发生，不该白吃一层护盾。
    var fromFoe = (by == null) || (u.owner !== by);
    if (u.noDebuff && fromFoe) { log(g, '  └ ' + u.name + '【承镜重甲】不受来自敌方的减益（锁链被免疫）'); return false; }
    if (shieldBlocks(g, u)) return false;
    u.chain = true; log(g, '  └ ' + u.name + ' 被施加锁链');
    if (by != null && u.owner !== by && g.players[by]) g.players[by].chainApplied = (g.players[by].chainApplied || 0) + 1;
    return true;
  }
  function removeChain(g, u) {
    if (!u || !u.chain) return false;
    u.chain = false; log(g, '  └ ' + u.name + ' 的锁链被解除');
    return true;
  }
  function clearAllChains(g) {
    g.players.forEach(function (p) { allUnits(p).forEach(function (u) { u.chain = false; }); });
  }

  /* ⭐ 2026-11-21 FX（P1）：演出事件流 —— 引擎把"做过的事"结构化说出来，供 UI 演出层消费。
   *   ⛔ 纯附加通道：不改任何判定 / 数值 / 时序，`g.fx` 只是旁路记录。
   *   ⚠️ 一批 = 一次 run()（run 开头清空）；UI 取走后自行丢弃。
   *   协议见 tools/muf-engine/MUF-演出事件流-架构与约束-v1.md §二。 */
  function pushFx(g, ev) {
    if (!g || !ev) return;
    if (!g.fx) g.fx = [];
    ev.seq = (g._fxSeq = (g._fxSeq || 0) + 1);
    g.fx.push(ev);
  }
  function applyHit(g, u, n, opts) {
    /* ⭐ FX：战斗伤害的"凶手"是**攻击者本人**，不是 CAST_BY（那才恒为法术施放者 / -1）。
     *   ⇒ strike 通过 opts.by 显式传下攻击者 uid；没有就回落到 CAST_BY。 */
    var hitBy = (opts && opts.by != null) ? opts.by : ((CAST_BY == null || CAST_BY < 0) ? null : CAST_BY);
    u._lastHurtBy = hitBy;                            // 供"击杀时"钩子识别击杀者
    /* ⭐ 2026-11-27：只记**战斗**凶手（`opts.by` 只有 combat 伤害会带，值是攻击者 uid）。
     *   法术/技能伤害不带 ⇒ 这里写 null，于是 GC-03 Lv3 的「进攻/格挡中击杀」不会把法术击杀算进来。
     *   ⛔ 别改用 `_lastHurtBy`：法术命中时它存的是 **玩家下标**（CAST_BY），不是 uid。 */
    u._lastCombatBy = (opts && opts.by != null) ? opts.by : null;
    /* ⭐ 2026-11-25：本回合护甲（`temp` 的血量分量）先**记账**，再扣血。
     *   只记"还剩多少能吃"，**不减少 n** —— 血照常扣，护甲到期时按剩余量退回（见 doTurnEnd）。
     *   ⛔ 别在这里减少 n：那会变成"护甲挡一次 + 到期再退一次"，同一笔伤害退两遍。 */
    if (u.temp && u.temp.length) {
      var _left = n;
      for (var _i = 0; _i < u.temp.length && _left > 0; _i++) {
        var _tb = u.temp[_i];
        if (_tb.hpLeft > 0) { var _use = Math.min(_tb.hpLeft, _left); _tb.hpLeft -= _use; _left -= _use; }
      }
    }
    /* ⭐⭐ 2026-11-25 不屈：**判在扣血之前**。
     *   ⛔ 旧实现先 `u.hp -= n`、先推 `hurt(全额)`，再回填 1 血 ⇒ 事件流里根本没有"不屈"这件事，
     *      界面只好先画 0 再跳回 1（疾步场景里甚至出现"0 血还在还手"）。
     *   ⇒ 现在先判：先推 `indomitable`（UI 据此把血条钳在 1、同拍弹碎光），再推 `hurt`。 */
    var hp0 = u.hp;
    if (hp0 - n <= 0 && hasKw(u, '不屈') && !u.usedIndomitable) {
      var real = Math.max(0, hp0 - 1);                 // 这一刀真正吃掉多少血
      u.usedIndomitable = true;
      u.hp = 1;
      u._lastHitN = real;
      u.keywords.delete('不屈'); if (u.tempKw) u.tempKw.delete('不屈');
      pushFx(g, { t: 'indomitable', uid: u.uid, name: u.name, owner: u.owner,
                  real: real, over: n - real, pairSeq: (opts && opts.pairSeq) || 0 });
      pushFx(g, { t: 'hurt', uid: u.uid, n: n, real: real, by: hitBy, name: u.name, owner: u.owner,
                  pairSeq: (opts && opts.pairSeq) || 0 });
      log(g, '  └ ' + u.name + ' 触发【不屈】，留 1 血（实际 −' + real + '）');
      var t = TRIG[u.cardId];
      if (t && t.indomitable) t.indomitable(g, u);     // ⭐ MZ-03 执镜卒：触发不屈时 +2/+2
      applyAuras(g);                                   // ⭐ 血量变了 → 阈值光环立刻重算（见下方 SD-12 说明）
      return;
    }
    u.hp -= n;
    u._lastHitN = n;                                  // ⭐ FX：记"这一下多少点"，供 die.lastHit 用
    /* ⚠️ `real` 一律带上（普通伤害 = n）—— UI 的血条按 real 累加、飘字按 n 显示，两条线分开。 */
    pushFx(g, { t: 'hurt', uid: u.uid, n: n, real: n, by: hitBy, name: u.name, owner: u.owner,
                pairSeq: (opts && opts.pairSeq) || 0 });
    if (u.hp <= 0) {
      // ⭐ 2026-10-31：锁链一次事件的「伤害 + 扩散」要连贯 —— 需要时把死亡（含亡语）押后
      if (opts && opts.deferDeath) { (g._deathQ || (g._deathQ = [])).push(u); return; }
      killUnit(g, u);        // killUnit 末尾自带 applyAuras
      return;
    }
    /* ⭐⭐ 2026-11-26 修（用户裁决）：**扣血后必须重算光环**。
     *   真 bug：SD-12 亚历山大里亚的使节「我方生命值≥5 的单位 +1/+0」——
     *     7/5 的单位吃 2 点伤害掉到 7/3，`u.atk` 还停在 7（应回落到 6），多轨战斗后续轨道继续按 +1 攻算。
     *   根因：applyAuras 只在 killUnit / 打牌 / 升级 / 法术结算 / 战斗结束 / 回合始末调用，**applyHit 里没有**。
     *   ⛔ 别只在 `damage()` 或战斗结算里补 —— applyHit 是**所有**伤害（战斗 / 法术 / 技能 / 锁链扩散）的唯一扣血口。
     *   ⚠️ 只在本单位**活着**时补（hp>0）：濒死单位交给 killUnit，避免"光环加血把判死单位救回来"这类跨口径问题。 */
    applyAuras(g);
  }
  /* 该单位是否还在场上（未结算死亡）—— 押后处死时用来判断谁真的该走了 */
  function stillOnBoard(g, u) {
    var p = g.players[u.owner]; if (!p) return false;
    return (p.bench || []).indexOf(u) >= 0 || (p.field || []).indexOf(u) >= 0;
  }
  // MC-02 升级条件「本牌局我方造成 N 点法术伤害」：只统计**打向敌方**的伤害，按**实际有效伤害**封顶
  function trackSpellDmg(g, u, n) {
    if (CAST_BY < 0) return;
    var by = g.players[CAST_BY]; if (!by || u.owner === CAST_BY) return;
    by.spellDmgDealt = (by.spellDmgDealt || 0) + Math.max(0, Math.min(n, u.hp));
  }
  function damage(g, u, n, kind, opts) {
    // ⚠️ `!alive(u)` 也必须早退：多目标法术按**快照**逐个结算，前一个目标触发的锁链扩散可能已经把
    //    后面某个目标打死 → 再对它调 `applyHit` 会**二次 `killUnit`**（阵亡日志重复、亡语重复触发）。
    //    （2026-10-13 AOE 恢复扩散后暴露；单体时代的旧实现同样有此隐患 —— 顺手补上。）
    if (!u || n <= 0 || !alive(u)) return;
    opts = opts || {};
    if (kind !== 'combat') {
      if (!opts.ampDone) n += spellAmp(g, kind);         // MC-02 Lv1：我方法术伤害 +1（持续检查）
      if (n <= 0) return;
      if (shieldBlocks(g, u, opts)) return;
      trackSpellDmg(g, u, n);
    }
    // ⭐ 锁链扩散：**所有**对单位的法术伤害都认（含多目标 AOE）；唯一不认的是"打城池"（走 `damageCity()`，不进本函数）。
    if (kind !== 'combat' && !opts.noChain && u.chain && !g._chainSpread) {
      // ⭐ 2026-10-31 修结算顺序：一次法术的「伤害 + 锁链扩散 + 清链」是一个事件。
      //    旧版 applyHit 立刻 killUnit ⇒ **主目标阵亡与亡语插在扩散之前**（实测战报：主目标先死 → 亡语 → 才扩散）。
      //    现在把这几步的死亡统一押后，事件收束完再一起处死。
      var others = chainedUnits(g).filter(function (x) { return x.uid !== u.uid; });
      var q0 = g._deathQ; g._deathQ = [];
      applyHit(g, u, n, { deferDeath: true });
      if (others.length) {
        g._chainSpread = true;
        log(g, '  └ 【锁链】' + u.name + ' 受到 ' + n + ' 点单体法术伤害 → 其余 ' + others.length + ' 个被施加锁链的单位各受 ' + n + ' 点等额伤害');
        // ⚠️ ampDone：扩散是「**等额**伤害」，n 里已经含过 +1；再叠一次就变成"等额 +1"，与卡面不符
        others.forEach(function (o) {
          if (alive(o)) damage(g, o, n, kind, { noChain: true, ampDone: true, deferDeath: true });
        });
        g._chainSpread = false;
      }
      clearAllChains(g);                                  // 「此后解除**所有**锁链」
      var q = g._deathQ || []; g._deathQ = q0;            // 还原队列（支持嵌套）
      q.forEach(function (d) { if (d.hp <= 0 && stillOnBoard(g, d)) killUnit(g, d); });
      return;
    }
    applyHit(g, u, n, opts);
    if (HOOKS.onUnitHurt) HOOKS.onUnitHurt(g, u, n);
  }
  // ==================== 单位离场（**唯一入口**） ====================
  // ⭐ 2026-11-03：把"单位从场上消失"收敛成**一个函数 + 一张去向表**。
  //    起因：牌的去向原先散在 killUnit（直接移除）和 pushBench（`b[gi] = null`）两处各写一遍，
  //    每加一种离场玩法（回手 / 放逐 / 移回牌库 / 交换控制）都得回头改这两处 —— 漏一处就是"有时进有时不进"
  //    （军备入弃牌堆就是这么踩的，见 #65）。
  //    以后**只加一行 `LEAVE_ROUTE`，不要在各处直接 splice / 置 null**。
  var LEAVE_ROUTE = {
    death: 'discard',       // 阵亡 → 进弃牌堆（常规单位 / 统帅同口径；召唤物与军备单位除外）
    obliterate: 'void',     // 撕卡（军营满被替换）→ 牌移出牌局
    bounce: 'hand',         // 回手 → 牌回手牌（**预留**：现在没有卡用到，加卡时直接调本函数）
    exile: 'void'           // 放逐 / 移出牌局 → 不进弃牌堆（**预留**）
  };
  function leaveBoard(g, p, u, cause, opts) {
    opts = opts || {};
    if (!u || u._left) return null;                  // 防重入：同一单位只离场一次
    u._left = true;
    // ① 摘出场地。默认 splice（与既有阵亡路径逐字节一致）；`keepSlot` 时只置 null，
    //    保留定长格位（军营满替换要用它接位，见 pushBench）。
    ['bench', 'field'].forEach(function (z) {
      var i = p[z].indexOf(u);
      if (i < 0) return;
      if (opts.keepSlot) p[z][i] = null; else p[z].splice(i, 1);
    });
    // ② 那张**牌**去哪 —— 牌不是单位的附属品，它是牌库里的实体，所以去向必须显式声明。
    var card = u.srcCard || null;
    u.srcCard = null;                                // 交还归属：防止二次入堆（SD-13 会捞到两张）
    var route = LEAVE_ROUTE[cause] || 'void';
    if (u.token) return null;                        // 召唤物 / 军备单位：不在 33 张牌库里，没有牌可给
    // 钩子：外部接管"离场时牌的去向"（征途：牌回牌库；返回 true 表示已处理，跳过下面的兜底与入堆）
    if (HOOKS.onUnitLeft && HOOKS.onUnitLeft(g, p, u, cause, card)) return card;
    if (!card && (route === 'discard' || route === 'hand')) {
      var d = CARD[u.cardId] || (CMDR && CMDR[u.cardId]);
      if (d) card = inst(d, p.idx, u.isCommander ? 'commander' : 'regular');   // 兜底（测试直接造的单位）
    }
    if (route === 'discard' && card) toDiscard(g, p, card);
    else if (route === 'hand' && card) pushHand(g, p, card);
    /* ⭐ 2026-11-19 基石合并：合并后是「一个单位、多张牌」（`u.mergedCards`）。
     *   单位阵亡时这些牌走**同一条去向** —— 否则合并会凭空吞牌（牌库里少一张、弃牌堆也不多）。 */
    if (u.mergedCards && u.mergedCards.length) {
      u.mergedCards.forEach(function (mc) {
        if (route === 'discard') toDiscard(g, p, mc);
        else if (route === 'hand') pushHand(g, p, mc);
      });
      u.mergedCards = [];
    }
    return card;
  }
  function killUnit(g, u) {
    if (HOOKS.onUnitKill) HOOKS.onUnitKill(g, u, u._lastHurtBy);
    var p = g.players[u.owner];
    if (u._left) return;                             // 已经离场（被替换 / 已阵亡）→ 不重复结算死亡
    /* ⭐ FX（规则 E5）：zone/slot 必须取**死亡发生的那一刻**（leaveBoard 会改 zone，必须先抓）。
     *   ⛔ 这正是"战场阵亡、军营翻转"错位的根治点 —— 位置由引擎给事实，不给 UI 反推的机会。 */
    var dZone = u.zone;
    var dSlot = (dZone === 'field') ? fieldSlotOf(p, u) : benchSlotOf(p, u);
    pushFx(g, {
      t: 'die', uid: u.uid, by: (u._lastHurtBy == null ? null : u._lastHurtBy),
      lastHit: (u._lastHitN || 0), zone: dZone, slot: dSlot, name: u.name, owner: u.owner, cardId: u.cardId
    });
    var goneCard = leaveBoard(g, p, u, 'death');     // 摘出场地 + 牌进弃牌堆
    u.hp = 0;
    log(g, '  └ ' + u.name + ' 阵亡');
    if (goneCard) log(g, '  └ ' + (u.isCommander ? '统帅' : '单位') + '牌进入弃牌堆（弃牌堆我方 ' + p.discard.length + ' 张）');
    g.players[1 - u.owner].onDeathCount = (g.players[1 - u.owner].onDeathCount || 0); // 预留
    // 敌方指挥官"在场时敌方阵亡数"
    allUnits(g.players[1 - u.owner]).forEach(function (x) { if (x.isCommander) x.killCount++; });
    // 本回合是否有人阵亡（SD-04 / SD-21）
    g.players[u.owner].diedThisTurn = true;
    if (u.isCommander) { syncCmdView(p); log(g, '  └ ' + u.name + ' 阵亡 → 手中同名牌变回普通统帅牌（可再次打出）'); }
    // ⭐ 击杀计数（GC-03 升级条件「本牌局我方累计击杀 N 个敌方单位 / 1 个敌方统帅」）
    var killer = g.players[1 - u.owner];
    killer.killUnits = (killer.killUnits || 0) + 1;
    if (u.isCommander) killer.killCmdrs = (killer.killCmdrs || 0) + 1;
    // ⭐ CH-03 克利奥帕特拉 Lv1：我方其他统帅阵亡时，在牌库中复制 1 张该统帅牌
    if (u.isCommander) {
      g.players.forEach(function (q) {
        allUnits(q).forEach(function (x) {
          if (alive(x) && x.isCommander && x.cardId === 'CH-03' && x.uid !== u.uid && x.owner === u.owner) {
            // ⚠️ 2026-10-18 修：统帅在 CMDR 表不在 CARD 表 —— 旧写法 CARD[u.cardId] = undefined ⇒ inst() 抛异常
            q.deck.push(inst(CARD[u.cardId] || CMDR[u.cardId], q.idx, 'commander'));
            log(g, '  └ 【克利奥帕特拉】我方统帅【' + u.name + '】阵亡 → 牌库复制 1 张');
          }
        });
      });
    }
    /* ⭐⭐ GC-03 珀尔修斯 Lv3（2026-11-27 用户裁决改口径）：
     *   卡面「若此牌在**进攻时或格挡时**击杀敌方统帅，则此牌获得 +4/+0、不屈」。
     *   ⇒ 判据必须同时满足两条：① **凶手就是这张珀尔修斯本人**（不是"我方有珀尔修斯"）；
     *     ② 这一击来自**战斗伤害**（进攻或格挡的互相打击都算；法术/技能打死不算）。
     *   ⛔ 旧实现只判"敌方统帅阵亡 + 场上有 Lv3 珀尔修斯" ⇒ 用法术打死敌方统帅也会 +4/+0、不屈
     *      （实测珀尔修斯 6/6 → 10/6），强度严重超标。
     *   `_lastCombatBy` 由 `applyHit` 在**每次**命中时重写：只有战斗伤害带 `opts.by`（攻击者 uid），
     *   法术伤害不带（回落到 CAST_BY = 玩家下标，不是 uid）⇒ 天然可区分。 */
    if (u.isCommander) {
      var kUid = (u._lastCombatBy == null) ? null : u._lastCombatBy;
      var kUnit = null;
      if (kUid != null) {
        g.players.forEach(function (q) { allUnits(q).forEach(function (x) { if (x.uid === kUid) kUnit = x; }); });
      }
      if (kUnit && kUnit.cardId === 'GC-03' && (kUnit.level || 1) >= 3 && alive(kUnit) && kUnit.owner === 1 - u.owner) {
        buff(g, kUnit, 4, 0, 'perm', true); grantKw(g, kUnit, '不屈', 'perm');
        log(g, '  └ 【珀尔修斯 Lv3】进攻/格挡中击杀敌方统帅【' + u.name + '】→ +4/+0 并获得不屈');
      }
    }
    // ⭐ CH-03 升级条件「存活时，N 个其他统帅阵亡」→ 给所有**其他在场上**的统帅各记一笔
    if (u.isCommander) {
      g.players.forEach(function (q) { allUnits(q).forEach(function (x) { if (x.isCommander && x.uid !== u.uid) x.otherCmdDeaths = (x.otherCmdDeaths || 0) + 1; }); });
    }
    // 亡语：直接触发这个刚死的单位（它已不在场地）
    /* ⭐ 2026-11-19 用户裁决：「**亡语伤害 = 阵亡单位最后施放的法术**」⇒ 亡语伤害属于法术伤害：
     *   ① 吃「我方所有法术伤害 +1」（MC-02）；② 参与锁链扩散；③ 计入「本牌局我方造成的法术伤害」。
     *   实现：亡语结算期间把施放者设为**阵亡单位的所有者**（`CAST_BY`），结算完原样还原（支持嵌套亡语）。
     *   ⚠️ 连带效果（符合直觉、但确实是变化）：亡语打死的人算**该方**的击杀（`_lastHurtBy` 不再是 null）。 */
    var t = TRIG[u.cardId];
    if (t && t.death) {
      /* ⭐ FX：亡语必须先于它产生的伤害被播出（规则 S3 的对偶）—— 先亮一下"它在发动亡语"，
       *   再播它打出的 strike。UI 靠 seq 顺序天然正确。 */
      pushFx(g, { t: 'rattle', uid: u.uid, cardId: u.cardId, name: u.name, owner: u.owner });
      var cbSave = CAST_BY, buffWasOn = g._fxBuffOn;
      CAST_BY = u.owner; g._fxBuffOn = true;             // ⭐ FX：亡语产生的增益也可见
      try { t.death(g, u); } finally { CAST_BY = cbSave; g._fxBuffOn = buffWasOn; }
    }
    // 全局：任一单位阵亡（拉美西斯 Lv1）
    g.players.forEach(function (q) {
      allUnits(q).forEach(function (x) {
        if (x.isCommander && x.cardId === 'CH-01') { buff(g, x, 0, 1, 'perm', true); log(g, '  └ 拉美西斯获得 +0/+1'); }
      });
    });
    notifyDeath(g, u);
    // ⭐ 我方单位阵亡时的持续钩子（CB-17 江夏守军「每有 1 个我方赤壁单位阵亡 → +1/+1」）
    //   ⚠️ 必须在 removeFromZone 之后：自己阵亡不触发自己（它已不在 allUnits 里）
    allUnits(g.players[u.owner]).forEach(function (x) {
      var t = TRIG[x.cardId];
      if (t && t.allyDeath) t.allyDeath(g, x, u);
    });
    applyAuras(g);
  }

  // ---------------- 城池伤害（唯一入口）----------------
  // ⭐ 2026-10-12 v2.11：全库「对（敌方）城池造成 N 点伤害」**必须走这里**。
  //   理由：拉美西斯二世 Lv3「存活时，我方城池所受伤害转移给此牌」需要拦截**每一处**城池伤害。
  //   （旧版城池伤害散在 2 处：GD-04 与战斗结算——第 2 处漏掉就会静默产生"转移不生效"的假象。）
  // kind 照传：战斗伤害传 'combat'（不吃法术护盾）；法术来源传 'spell'（先吃护盾）。
  /* ⭐ 2026-11-27：`lane` = 触发这条城伤的战场槽位（1–5），只给回收/复盘用。
   *   ⛔ 不参与判定，也不影响拉美西斯转移分支（那条路径 return 0，不产生 city 事件）。 */
  function damageCity(g, d, n, kind, atkUid, lane) {
    if (!d || n <= 0) return 0;
    kind = kind || 'spell';
    /* ⭐ 2026-11-19 用户裁决：「技能 = 专属于这个单位的法术」⇒ **技能伤害属于法术伤害**。
     *   ⇒ 「我方所有法术伤害 +1」（MC-02 Lv1）必须对称地作用于**城池**：
     *   否则同一个技能（火攻）打单位是 2 点、打城池是 1 点，同一张牌两套算法。
     *   ⚠️ 判据沿用 `spellAmp()`：**除 `combat` 之外一律算**（`spell` / `skill` / `effect`）——
     *      `effect` 目前只有两处：天赐神力（技能）与 CH-03 Lv3（统帅能力），按新口径都属技能伤害。
     *   ⚠️ 与 `damage()` 同序：先加成、再走转移；转移那一跳必须 `ampDone:true`，否则会加两次。 */
    if (kind !== 'combat') n += spellAmp(g, kind);
    // MC-02 升级条件：法术 / 技能造成的城池伤害也算「我方造成的法术伤害」（按**加成后**的实际值计）
    if (kind !== 'combat' && CAST_BY >= 0 && g.players[CAST_BY] && d.idx !== CAST_BY) {
      g.players[CAST_BY].spellDmgDealt = (g.players[CAST_BY].spellDmgDealt || 0) + n;
    }
    var ch = cmdUnit(d, 'CH-01');
    if (ch && (ch.level || 1) < 3) ch = null;          // ⭐ 多统帅：找**拉美西斯本人**（不再看"第一个统帅"）
    if (ch) {
      log(g, '  └ 【拉美西斯 Lv3】城池所受 ' + n + ' 点转移给此牌');
      damage(g, ch, n, kind, { ampDone: true });
      return 0;
    }
    d.cityHp -= n;
    if (MODE.clampCityHp && d.cityHp < 0) d.cityHp = 0;   // 不变量守在伤害源头；UI 不再负责兜底
    /* ⭐ 2026-11-23 用户裁决：两边城可能在同一次进攻/格挡回合都破；按**先破的那一边**判负。
     *   旧实现只在战斗结束按 players[0]/[1] 顺序查，先破的顺序会丢。 */
    if (d.cityHp <= 0 && g.cityBreakFirst == null) g.cityBreakFirst = d.idx;
    /* ⭐ 2026-11-25 演出：带上"是谁打进来的" uid —— 多轨都不格挡时会有多条 city 事件，
     *   UI 靠 by 才知道这条对应哪个冲城者（旧实现没有 by ⇒ 每条 city 都让**所有**未格挡者冲，
     *   实测两轨 = 每人冲 2 次、共 4 次）。`by` 只被演出层消费，不参与任何判定。 */
    pushFx(g, { t: 'city', idx: d.idx, n: n, by: (atkUid == null ? null : atkUid), lane: (lane == null ? null : lane) });
    log(g, '  └ 城池共掉 ' + n + ' 点（剩 ' + Math.max(0, d.cityHp) + '）');
    return n;
  }

  // ---------------- 光环 ----------------
  function applyAuras(g) {
    g.players.forEach(function (p) {
      allUnits(p).forEach(function (u) { if (u.aura.length) { u.aura = []; sync(u); } });
    });
    g.players.forEach(function (p) {
      var hasSD12 = allUnits(p).some(function (u) { return alive(u) && u.cardId === 'SD-12'; });
      if (hasSD12) allUnits(p).forEach(function (u) { if (u.hp >= 5) { u.aura.push({ atk: 1, hp: 0 }); } });
      // GC-03 珀尔修斯 Lv2：在场时，敌方所有非统帅单位攻击力 −2
      var hasGC03 = allUnits(p).some(function (u) { return alive(u) && u.cardId === 'GC-03' && u.level >= 2; });
      if (hasGC03) allUnits(g.players[1 - p.idx]).forEach(function (u) { if (alive(u) && !u.isCommander) u.aura.push({ atk: -2, hp: 0 }); });
      /* DM-02 镇石：此牌在场时，敌方**所有单位**攻击力 −1 × **基石层数**`u.stoneLayers`。
       * 2026-11-19 由「打出时快照 + 永久削弱」改为**真光环**（用户裁决）：
       *   - 后进场的敌方单位照样吃（每次 applyAuras 重算）；
       *   - 镇石阵亡 / 被移除后自动恢复（aura 清空 → sync 重算）；
       *   - 层数 = 合并过几张基石（「该效果可叠加」按层数兑现，见 术语表 §四）。 */
      allUnits(p).forEach(function (st) {
        if (!alive(st) || st.cardId !== 'DM-02') return;
        var lay = st.stoneLayers || 1;
        allUnits(g.players[1 - p.idx]).forEach(function (u) { if (alive(u)) u.aura.push({ atk: -lay, hp: 0 }); });
      });
    });
    g.players.forEach(function (p) { allUnits(p).forEach(function (u) { sync(u); }); });
  }

  // ---------------- 玩家 / 牌库 ----------------
  function mkPlayer(i, fac) {
    return {
      idx: i, faction: fac, name: FNAME[fac],
      cityHp: CITY[fac], maxCityHp: CITY[fac],
      energy: 0, energyCap: 0, supply: 0,
      hand: [], deck: [], discard: [], bench: benchSlots(), field: fieldSlots(),
      cmd: null, pendingBuff: null, diedThisTurn: false, firstDeathDone: false,
      _achillesTurn: -1, grantedTriggers: false,
      // ---------------- v3.0（切片 3）新增 ----------------
      chainEngine: false,        // CB-02 军令连坐：此后每个回合结束时给未锁链的敌人挂锁链
      chainApplied: 0,           // CC-01 升级条件：我方为**敌方**单位施加锁链的累计个数
      fireCount: 0,              // 本牌局「火攻」成功施放次数（CB-21 / CC-02 升级条件）
      meteorCount: 0,            // 本牌局「天降陨星」打出次数（CB-22 / CC-03 升级条件）
      weaveCount: 0,             // 本牌局我方施放「织镜」的次数（MC-01 升级条件）
      spellDmgDealt: 0,          // 本牌局我方造成的法术伤害合计（MC-02 升级条件）
      bigAtkAttacks: 0,          // 本牌局我方攻击力≥8 的单位累计攻击次数（GC-02 升级条件）
      killUnits: 0,              // 本牌局我方击杀的敌方单位数（GC-03 升级条件）
      killCmdrs: 0,              // 本牌局我方击杀的敌方统帅数（GC-03 升级条件）
      delayedFx: [],             // 「下个回合开始时」的延迟效果（CB-05 / CB-12）
      spellPlayedTurn: 0,        // 本回合我方打出的法术数（MZ-08）
      spellsPlayedGame: 0,       // 本牌局我方打出的法术数（军备 MZ-3）
      spellIdsThisTurn: []       // 本回合我方打出过的法术 cardId（MZ-22）
    };
  }
  function inst(def, owner, kind, extra) {
    var c = { uid: nid(), def: def, cardId: def.id, owner: owner, kind: kind };
    if (extra) for (var k in extra) c[k] = extra[k];
    return c;
  }
  // 该阵营可选的统帅（**数据驱动** —— 以前把 'CH-01' / 'GC-01' 写死，加新统帅会静默失效）
  function commandersOf(faction) {
    return (D.commanders || []).filter(function (c) { return c.faction_code === faction; });
  }
  // ⭐ 2026-10-18 裁决 7：**支持多名统帅同时在场**（统帅 = 单位牌，唯一区别是"同名统帅只能有一个"）
  //    ⇒ 不再有"单统帅槽"；统帅就是带 isCommander 的单位，等级记在单位身上（u.level）。
  //    以下 4 个 helper 是唯一判据来源，别再写 p.cmd.xxx 的新代码。
  function cmdUnits(p) { return allUnits(p).filter(function (u) { return u.isCommander && alive(u); }); }
  function cmdUnit(p, id) { return cmdUnits(p).filter(function (u) { return u.cardId === id; })[0] || null; }
  function cmdLv(p, id) { var u = cmdUnit(p, id); return u ? (u.level || 1) : 0; }
  function hasCmdLv(p, id, n) { return cmdLv(p, id) >= n; }
  function anyCmdLv(p, n) { return cmdUnits(p).some(function (u) { return (u.level || 1) >= n; }); }
  // 兼容视图：界面仍读 p.cmd（取"第一个在场统帅"）；引擎内部一律用上面的 helper。
  function syncCmdView(p) {
    var u = cmdUnits(p)[0] || null;
    p.cmd = u ? { cardId: u.cardId, def: CMDR[u.cardId] || CARD[u.cardId], level: u.level || 1, unit: u } : null;
  }
  // ⭐ 2026-10-13：**显式指定卡组**（样例卡组 / 测试）的合法性校验。
  //   规则出处：`params.json` 的 `deck` 段（`regular_size` 30 / `max_same_name` 3 / `max_factions` 2）。
  //   ⚠️ `data/slice_v1.json` 的 `deck_rule` 只带 `regular_cards` / `commander_copies`，
  //      所以同名上限与阵营上限在这里用**与 params.json 一致的字面默认值**兜底。
  //   返回 `null` = 合法；返回字符串 = 不合格原因（调用方回落固定预组并写 `buildNote`）。
  function validateDeck(faction, ids) {
    var need = D.deck_rule.regular_cards, maxF = D.deck_rule.max_factions || 2, maxSame = D.deck_rule.max_same_name || 3;
    if (!ids || !ids.length) return '空卡组';
    if (ids.length !== need) return '常规牌张数不对：' + ids.length + ' ≠ ' + need;
    var byName = {}, facs = {};
    for (var i = 0; i < ids.length; i++) {
      var c = CARD[ids[i]];
      if (!c) return '未知卡牌 ' + ids[i];
      if (c.status === '衍生') return ids[i] + '（' + c.name + '）是衍生牌，不可入构筑';
      byName[c.name] = (byName[c.name] || 0) + 1;
      facs[c.faction_code] = 1;
    }
    for (var n in byName) if (byName[n] > maxSame) return '同名超过 ' + maxSame + ' 张：' + n + ' ×' + byName[n];
    var fk = Object.keys(facs);
    if (fk.length > maxF) return '阵营数超过 ' + maxF + '：' + fk.join(' / ');
    // ⭐ 2026-10-18 用户改判：**常规牌不要求含主城邦**（≤2 阵营即可）。
    //    只有"统帅"才要求至少 1 张主城邦（见 validateCommanders）。
    return null;
  }

  // ⭐ 2026-10-18 用户改判：**允许跨城邦招募统帅**（最多 2 个城邦），但**至少 1 张必须属于主城邦**。
  //    （旧版要求全部同阵营 —— 过严；示例：赤壁主城邦可以带「周瑜 + 拉美西斯」。）
  function validateCommanders(faction, ids) {
    if (!ids || !ids.length) return '空统帅';
    var maxF = D.deck_rule.max_factions || 2, facs = {}, main = 0;
    for (var i = 0; i < ids.length; i++) {
      var c = CMDR[ids[i]];
      if (!c) return '未知统帅 ' + ids[i];
      facs[c.faction_code] = 1;
      if (c.faction_code === faction) main++;
    }
    var fk = Object.keys(facs);
    if (fk.length > maxF) return '统帅阵营数超过 ' + maxF + '：' + fk.join(' / ');
    if (!main) return '统帅里至少要有 1 张属于主城邦 ' + faction;
    return null;
  }

  // mode：'precon'（固定预组，默认）| 'random'（随机合法构筑）| 'custom'（`explicit` 指定常规牌）
  // cmdIds（可选）= 3 张统帅牌，可跨城邦（≤2 阵营、至少 1 张主城邦，见 validateCommanders）
  function buildDeck(p, rng, mode, cmdId, explicit, cmdIds) {
    var cmds = commandersOf(p.faction);
    var want = D.deck_rule.commander_copies || 3;
    var ids = (cmdIds && cmdIds.length) ? cmdIds.slice(0, want) : null;
    if (ids) {
      var badC = validateCommanders(p.faction, ids);
      if (badC) { p.buildNote = '⚠ 指定统帅不合法（' + badC + '）→ 已回落本阵营首位统帅 ×' + want; ids = null; }
    }
    var cmId = cmdId || (cmds[0] && cmds[0].id);
    if (!ids) {
      // 只有单个 id 时：默认本阵营首位；显式传了别阵营 → 回落（单独一张异阵营 = 0 张主城邦，不合法）
      if (cmdId && CMDR[cmdId] && CMDR[cmdId].faction_code !== p.faction) {
        p.buildNote = '⚠ 指定统帅【' + CMDR[cmdId].name + '】不属于本阵营（' + p.faction + '），且没有主城邦统帅 → 已回落本阵营首位';
        cmId = cmds[0] && cmds[0].id;
      }
      ids = [];
      for (var k0 = 0; k0 < want; k0++) ids.push(cmId);
    }
    p.commanderCandidates = cmds.map(function (c) { return c.id; });
    if (!ids.length || ids.some(function (x) { return !CMDR[x]; })) {   // 数据缺失时不能让整局崩掉
      p.cmd = null; p.buildMode = mode === 'random' ? 'random' : 'precon';
      p.buildNote = '⚠ 该阵营（' + p.faction + '）没有统帅数据';
      return;
    }
    p.commanderIds = [];
    for (var i = 0; i < ids.length; i++) { p.commanderIds.push(ids[i]); p.deck.push(inst(CMDR[ids[i]], p.idx, 'commander')); }
    p.cmd = null;                                     // 场上还没有统帅（p.cmd 只是兼容视图，打出时再同步）
    var pool = D.cards.filter(function (c) { return c.faction_code === p.faction && c.status !== '衍生'; });
    pool.sort(function (a, b) { return a.cost - b.cost; });
    var need = D.deck_rule.regular_cards, picks = [];
    // ⭐ ① 显式指定（样例卡组 / 测试）—— 先逐条校验，不合法就回落固定预组（**不静默接受非法卡组**）
    if (explicit && explicit.length) {
      var bad = validateDeck(p.faction, explicit);
      if (!bad) { p.buildMode = 'custom'; picks = explicit.map(function (id) { return CARD[id]; }); }
      else p.buildNote = '⚠ 指定卡组不合法（' + bad + '）→ 已回落固定预组';
    }
    if (!picks.length && mode === 'random') {
      // 随机合法构筑：从全池随机取，同名 ≤3
      while (picks.length < need) {
        var avail = pool.filter(function (c) {
          return picks.filter(function (x) { return x.id === c.id; }).length < 3;
        });
        if (!avail.length) break;
        picks.push(avail[Math.floor(rng() * avail.length)]);
      }
      p.buildMode = 'random';
    } else if (!picks.length) {
      // 固定预组：按费用序把所有牌面各铺 1 张，再从头补到 30（同名 ≤3）
      var k = 0;
      while (picks.length < need) {
        var c = pool[k % pool.length];
        var n = picks.filter(function (x) { return x.id === c.id; }).length;
        if (n < 3) { picks.push(c); k++; } else k++;
      }
      p.buildMode = 'precon';
    }
    picks.forEach(function (c) { p.deck.push(inst(c, p.idx, 'regular')); });
    shuf(p.deck, rng);
  }

  // ---------------- 新游戏 ----------------
  function newGame(opt) {
    opt = opt || {};
    var seed = opt.seed || Math.floor(Math.random() * 1e9), rng = mulberry32(seed);
    var g = {
      seed: seed, rng: rng, turn: 1, human: opt.human === undefined ? 0 : opt.human,
      token: rng() < 0.5 ? 0 : 1, active: 0, phase: 'turn_start',
      passCount: 0, attacksLeft: 0, stack: [], stackPass: 0,
      log: [], winner: null, pending: null, combat: null, players: [], cityBreakFirst: null
    };
    g.players.push(mkPlayer(0, opt.p0 || 'SD'));
    g.players.push(mkPlayer(1, opt.p1 || 'GD'));
    g.players.forEach(function (p) {
      buildDeck(p, rng, opt.build, p.idx === 0 ? opt.p0cmd : opt.p1cmd,
        p.idx === 0 ? opt.p0deck : opt.p1deck,
        p.idx === 0 ? opt.p0cmds : opt.p1cmds);   // ⭐ 3 张统帅牌（可跨城邦）
      log(g, '【构筑·P' + (p.idx + 1) + '】' + (p.buildMode === 'random' ? '随机合法构筑' : (p.buildMode === 'custom' ? '指定卡组（样例）' : '固定预组'))
        + '：统帅 ' + (p.commanderIds && p.commanderIds.length ? CMDR[p.commanderIds[0]].name : '（无）') + ' ×' + (D.deck_rule.commander_copies || 3)
        + ' + 常规 ' + D.deck_rule.regular_cards + ' 张（该阵营共 ' + (p.commanderCandidates || []).length + ' 位统帅可选）');
    });
    // ⭐ AI 难度档（2026-10-13）：引擎只存"档位名"，**不认识 AI 实现**（分层纪律）。
    //   档位表与回落逻辑在 `core/ai.js` 的 `AI.strategies` / `AI.current`。
    if (opt.ai0) g.players[0].aiName = opt.ai0;
    if (opt.ai1) g.players[1].aiName = opt.ai1;
    log(g, '【开局】掷骰定先手 → P' + (g.token + 1) + '（' + g.players[g.token].name + '）同时持有行动优先权与攻击令牌');
    g.players.forEach(function (p) {
      for (var i = 0; i < R.OPEN; i++) draw(p, g, true);
      log(g, '【起手·P' + (p.idx + 1) + '】抽 4 张 → 手牌 ' + p.hand.length + '，牌库 ' + p.deck.length);
    });
    g.opening = { stage: 'mulligan', humanPicked: false, humanChoice: null };   // 两阶段：换牌 → 检索统帅
    g.active = g.token; g.attacksLeft = 1;
    return g;
  }
  // ==================== 军营 = 定长 7 槽（2026-10-15 用户裁决：**真格位**） ====================
  //   口径（用户裁决）：① 军营位序**交给玩家控制**；② 用**真格位**（可留空）；③
  //   规则原文「军营**行**从左→右」在横版竖列布局下改写为「军营**列**从上到下」。
  //   实现：槽 0..6 = 界面从上到下；**空槽 = null** ⇒ `p.bench.length` 恒 = R.BENCH，
  //   **容量判据一律用 `benchCount(p)`，不要用 `.length`**。
  //   `benchNorm()` 自愈：老代码/测试里常见的 `p.bench = []` 会被就地纠正（不必改测试文件）。
  //   `u.benchSlot` = 家格：离开军营（上战场格挡/出击）再回来时**优先回原位**（与已验收原型一致）。
  function benchSlots() { var a = []; for (var i = 0; i < R.BENCH; i++) a.push(null); return a; }
  function benchNorm(p) {
    if (!p.bench) { p.bench = benchSlots(); return p.bench; }
    if (p.bench.length !== R.BENCH) {
      var a = benchSlots();
      for (var i = 0; i < R.BENCH; i++) a[i] = p.bench[i] || null;
      p.bench = a;
    }
    // ⭐ 2026-10-16（ui_stress 批量随机局抓到）：数组位置与 `u.benchSlot`（家格）**脱钩** ——
    //    两个单位自称同一格 ⇒ 界面按家格渲染时后者覆盖前者（**单位凭空消失**），
    //    「离开再回来优先回原位」也会落错格。**数组位置才是唯一真源** ⇒ 就地校正家格。
    var bb = p.bench;
    for (var j = 0; j < R.BENCH; j++) if (bb[j] && bb[j].benchSlot !== j) bb[j].benchSlot = j;
    return bb;
  }
  function benchCount(p) { var b = benchNorm(p), n = 0; for (var i = 0; i < R.BENCH; i++) if (b[i]) n++; return n; }
  function benchUnits(p) { var b = benchNorm(p), o = []; for (var i = 0; i < R.BENCH; i++) if (b[i]) o.push(b[i]); return o; }
  function benchSlotOf(p, u) { var b = benchNorm(p); for (var i = 0; i < R.BENCH; i++) if (b[i] === u) return i; return -1; }
  function benchFree(p, prefer) {
    var b = benchNorm(p);
    if (prefer != null && prefer >= 0 && prefer < R.BENCH && !b[prefer]) return prefer;
    for (var i = 0; i < R.BENCH; i++) if (!b[i]) return i;
    return -1;
  }
  // ==================== 战场 = 定长 5 槽（2026-10-15 用户裁决：与军营**对称**） ====================
  //   槽 0..4 = 界面**左→右**的 5 条轨道；空槽 = null ⇒ 判据一律用 `fieldCount(p)`。
  //   ⚠️ 战场顺序**同时就是**打击顺序（§7.3 左→右，见 `fieldIdx`）—— 轨位与序位是同一件事。
  //   `fieldNorm()` 自愈：老代码/测试写 `p.field = []` 会被就地纠正。
  function fieldSlots() { var a = []; for (var i = 0; i < R.FIELD; i++) a.push(null); return a; }
  function fieldNorm(p) {
    if (!p.field) { p.field = fieldSlots(); return p.field; }
    if (p.field.length !== R.FIELD) {
      var a = fieldSlots();
      for (var i = 0; i < R.FIELD; i++) a[i] = p.field[i] || null;
      p.field = a;
    }
    return p.field;
  }
  function fieldCount(p) { var f = fieldNorm(p), n = 0; for (var i = 0; i < R.FIELD; i++) if (f[i]) n++; return n; }
  function fieldUnits(p) { var f = fieldNorm(p), o = []; for (var i = 0; i < R.FIELD; i++) if (f[i]) o.push(f[i]); return o; }
  function fieldSlotOf(p, u) { var f = fieldNorm(p); for (var i = 0; i < R.FIELD; i++) if (f[i] === u) return i; return -1; }
  function fieldFree(p, prefer) {
    var f = fieldNorm(p);
    if (prefer != null && prefer >= 0 && prefer < R.FIELD && !f[prefer]) return prefer;
    for (var i = 0; i < R.FIELD; i++) if (!f[i]) return i;
    return -1;
  }
  function pushBench(g, p, u, slot, opts) {         // 上场统一走这里
    opts = opts || {};
    var b = benchNorm(p);
    if (benchCount(p) >= R.BENCH) {
      // ⭐ 裁决 1（2026-10-18）：召唤/衍生溢出 → **消失**，不替换
      if (opts.summon) {
        log(g, '  └ 军营已满 → 召唤的【' + u.name + '】直接消失');
        return null;
      }
      // 玩家主动打出 → 由界面指定替换谁（opts.replaceUid）；没指定时回落"最弱"
      var gone = null;
      if (opts.replaceUid != null) {
        gone = benchUnits(p).filter(function (x) { return x.uid === opts.replaceUid; })[0] || null;
      }
      if (!gone) {
        var cs = benchUnits(p).filter(function (x) { return !x.isCommander; });
        if (!cs.length) cs = benchUnits(p);
        cs.sort(function (a, b2) { return (a.atk + a.hp) - (b2.atk + b2.hp); });
        gone = cs[0];
      }
      if (gone) {
        var gi = benchSlotOf(p, gone);
        /* ⭐ 撕卡：走 leaveBoard 的 'obliterate' 分支（牌移出牌局、不进弃牌堆）。
         *   keepSlot ⇒ 只置 null 不 splice —— 新牌要**直接占用被替换者的格位**。 */
        if (gi >= 0) leaveBoard(g, p, gone, 'obliterate', { keepSlot: true });
        slot = gi;                                  // 直接占用被替换者的格位
        log(g, '  └ 军营已满 → 替换掉【' + gone.name + '】（玩家指定=' + (opts.replaceUid != null) + '）');
      }
    }
    var i = benchFree(p, slot);
    if (i < 0) i = benchFree(p, null);
    if (i < 0) { log(g, '  └ ⚠️ 军营没有任何空位，【' + u.name + '】未能上场'); return null; }
    b[i] = u; u.benchSlot = i;
    return u;
  }
  function pushHand(g, p, c) {                      // 入手上限统一在这里
    p.hand.push(c);
    if (p.hand.length > R.HAND) { p.hand.pop(); log(g, 'P' + (p.idx + 1) + ' 手牌溢出，烧毁 1 张'); }
    return c;
  }
  // ⭐ 2026-10-12 v2.11：召唤 1 个「衍生单位」（不占手牌、不进牌库；军营满则按既定规则替换）
  //   出处：SD-24 麦斯凯泰特 Lv3 条件达成后召唤【神礼士兵】。
  function summon(g, p, id) {
    var def = CARD[id];
    if (!def) { log(g, '  └ ⚠️ 召唤失败：卡表里没有 ' + id); return null; }
    var u = mkUnit(def, p.idx, { token: true });
    var placed = pushBench(g, p, u, null, { summon: true });
    if (!placed) return null;                     // 军营满：召唤物消失（裁决 1）
    log(g, '  └ 召唤【' + def.name + '】' + u.atk + '/' + u.hp);
    return u;
  }
  function summonN(g, p, id, n) { var out = []; for (var i = 0; i < n; i++) out.push(summon(g, p, id)); return out; }
  // 抽 1 张**法术牌**（MZ-02 镜卫军亡语）；牌库无法术 → 退化为普通抽 1
  //   ⭐ 2026-11-26 并入 `draw()` 的 pick 通道（tutor 也是抽牌，见 draw 上方说明）
  function tutorSpell(g, p) {
    var c = draw(p, g, false, function (x) { return x.def && x.def.type === '法术'; });
    return !!(c && c.def && c.def.type === '法术');
  }
  // ---------------- 切片 3 新增：命名技能 / 复制 / 结算前求值 ----------------
  // 「火攻」（术语表 §五）：对格挡者造成 1 点伤害；若没有格挡者，则对敌方城池造成 1 点伤害。
  //   ⚠️ 因果方向（§7.5）：是「先决定有没有格挡者，再据此结算」，不是「火攻由格挡产生」。
  //   ⚠️ 必须知道格挡者 → 拍 4 入栈时打 `defer` 标记，拍 7 栈结算时才执行（见文件头）。
  //   ⚠️ 打城池那一支**不触发锁链**（锁链只对"单位的单体法术伤害"生效）。
  // 需要等到拍 7 才能求值的「攻击时」技能（火攻）：照常入栈（**看得见 / 可被【千重之限】反制 / 计数正常**），
  // 但打 `defer` 标记 —— 拍 4–6 期间 resolveStack 会跳过它，直到拍 7 的栈结算（见 stepCombat case 7）。
  var DEFER_ATTACK = { 'CB-24': 1 };              // CB-24 火计船（CC-02 黄盖在 commitAttack 里单独处理）
  function pushFireSkill(g, p, u) {
    g.stack.push({ caster: p, defer: true, src: u, skillName: u.name + '·火攻', fn: function (gg) { fireAttack(gg, u); } });
  }
  function fireAttack(g, src) {
    var p = g.players[src.owner], d = g.players[1 - src.owner], bk = null;
    var cb = g.combat;
    if (cb && cb.def === d) {
      (cb.pairs || []).forEach(function (pr) {
        if (pr.attackerUid === src.uid && pr.blockerUid) {
          var b = findUnit(d, pr.blockerUid); if (b && alive(b)) bk = b;
        }
      });
    }
    p.fireCount = (p.fireCount || 0) + 1;                 // CB-21 / CC-02 升级条件 的计数器
    // ⭐ 火攻加成（征途 CB-X01 乌林纵火者）：我方场上每有 1 个，火攻 +1。没有这张卡时为 0
    var fireAmp = 0;
    allUnits(p).forEach(function (u) { if (alive(u) && u.cardId === 'CB-X01') fireAmp += 1; });
    if (bk) {
      log(g, '  └ 【火攻】' + src.name + ' → 格挡者 ' + bk.name + ' 受 ' + (1 + fireAmp) + ' 点伤害');
      damage(g, bk, 1 + fireAmp, 'skill');
    } else {
      log(g, '  └ 【火攻】' + src.name + ' → 无格挡者 → 对敌方城池造成 ' + (1 + fireAmp) + ' 点伤害');
      damageCity(g, d, 1 + fireAmp, 'spell');
    }
  }
  // 织镜（命名技能 · 规则见 术语表 §七「织镜」：目标 = 我方**非千镜织华**的最强单位，**排除自身**）
  // 实现要点：⛔ 别直接用 `strongest(p)`（会把 MC-01 算进去 ⇒ 自我翻倍滚雪球）。
  // 触发时机：我方攻击时、且此牌不在战场（在军营即可）—— 见 `commitAttack`；Lv3 额外赋予同一目标特性。
  function weaveMirror(g, mc) {
    var p = g.players[mc.owner], t = strongest(p, { filter: function (x) { return x !== mc; } });
    if (!t) { log(g, '  └ 【织镜】我方场上没有（千镜织华以外的）单位，无事发生'); return; }
    buff(g, t, mc.atk, mc.hp, 'perm');
    log(g, '  └ 【织镜】' + t.name + ' 获得千镜织华此刻身材的加成 +' + mc.atk + '/+' + mc.hp);
    if (mc.canWeave ? !!mc.weaveUpgrade : ((mc.level || 1) >= 3)) {
      var add = [];
      (mc.keywords || new Set()).forEach(function (k) {
        if (k === '法术护盾') { if (!hasKw(t, '法术护盾')) add.push(k); return; }
        if (!hasKw(t, k)) add.push(k);
      });
      if (add.length) { add.forEach(function (k) { grantKw(g, t, k, 'perm'); }); log(g, '  └ 【织镜·强化】额外赋予 ' + add.join('、')); }
      else log(g, '  └ 【织镜·强化】目标已具备全部特性，不重复赋予');
    }
  }
  // MZ-06 镜庭之主：为此牌复制 1 个**任意单位**的全部增益与特性。
  //   「任意单位」= 不限定归属 → 引擎自动取**双方场上身材最大者**（不需要选目标）。
  /* ⭐ 2026-11-26 重写：MZ-06 镜庭之主「复制 1 个任意非统帅单位的全部增益与特性」。
   *   ① **目标由玩家选**（旧实现自动取最强，与卡面"任意"不符）—— 调用方传 `src`；
   *   ② **跨侧**：src 可以是我方，也可以是敌方；
   *   ③ **本回合的增益与特性一律落成永久**（用户裁决：到期不掉）；
   *   ④ 复制是"快照"不是"受到增益" ⇒ 传 `noFirst`，不让复制体触发自己的「首次受到增益」。 */
  function copyAll(g, u, src) {
    if (!src || !alive(src)) { log(g, '  └ 【镜庭之主】目标已不在场 → 无从复制'); return; }
    // 数值增益：perm + temp 全部落成 perm（本回合的也变永久）
    ['perm', 'temp'].forEach(function (k) {
      (src[k] || []).forEach(function (b) {
        if (b.atk > 0 || b.hp > 0) buff(g, u, b.atk, b.hp, 'perm', true, { noFirst: true });
      });
    });
    // 永久特性（法术护盾单独按层数处理，避免重复计数）
    (src.keywords || new Set()).forEach(function (k) {
      if (k === '法术护盾') return;
      if (!hasKw(u, k)) grantKw(g, u, k, 'perm');
    });
    // ⭐ 本回合特性（tempKw）也转永久 —— 旧实现整块漏了，等于"本回合疾步/无法行动"复制不过来
    (src.tempKw || new Set()).forEach(function (k) {
      if (k === '法术护盾') return;
      if (!hasKw(u, k)) grantKw(g, u, k, 'perm');
    });
    for (var i = 0; i < (src.shield || 0); i++) grantKw(g, u, '法术护盾', 'perm');
    log(g, '  └ 【镜庭之主】复制了 ' + src.name + ' 的全部增益与特性（现 ' + u.atk + '/' + u.hp + '）');
  }
  // ⭐ 结算前一刻才求值的「攻击时」效果（都收在这一个函数里，避免散成两处）：
  //   MZ-09 镜痕之盾：攻击时，若格挡的敌方单位拥有增益或特性，则此牌获得 +3/+0。
  function combatPrestrike(g, cb) {
    (cb.pairs || []).forEach(function (pr) {
      var a = findUnit(cb.att, pr.attackerUid);
      if (!a || !alive(a) || a.cardId !== 'MZ-09') return;
      var b = pr.blockerUid ? findUnit(cb.def, pr.blockerUid) : null;
      if (!b || !alive(b)) return;
      if (hasGain(b)) { buff(g, a, 3, 0, 'perm'); log(g, '  └ 【镜痕之盾】格挡者 ' + b.name + ' 拥有增益或特性 → 此牌 +3/+0'); }
    });
  }
  /* ⭐⭐ 抽牌的**唯一出口**（2026-11-26 用户裁决）。
   *   「从牌库中抽 1 张 X；若没有 X 则抽 1 张牌」这类**定向取牌（tutor）也是抽牌** ——
   *   只是"抽哪一张"不同，抽牌的其余语义完全一致：牌库空 → 判负、手牌溢出 → 烧 1 张、
   *   将来任何「抽牌时」触发的效果都必须被它捕获。
   *   `pick(card)` 返回 true 即为定向命中；未命中（无此类牌）自动退化为抽牌顶 1 张。
   *   ⛔ 别再写 `pushHand(g, p, p.deck.splice(i, 1)[0])` 绕开这里 ——
   *      绕开的版本牌库空不判负、抽牌钩子静默失效，且和"抽牌"两套口径分裂。
   *   ⚠️ 起手定向检索（`stepOpening` 的 tutor 阶段）是**开局特例**：要洗牌、要按名字去重给玩家选，不走这里。 */
  function draw(p, g, silent, pick) {
    if (!p.deck.length) { if (!silent && g.winner === null) { g.winner = 1 - p.idx; log(g, 'P' + (p.idx + 1) + ' 牌库抽空 → 判负'); } return null; }
    var i = 0, searched = false;
    if (typeof pick === 'function') { var j = p.deck.findIndex(pick); if (j >= 0) { i = j; searched = true; } }
    var c = p.deck.splice(i, 1)[0]; p.hand.push(c);
    if (p.hand.length > R.HAND) { p.hand.pop(); log(g, 'P' + (p.idx + 1) + ' 手牌溢出，烧毁 1 张'); }
    /* ⭐ 2026-11-26 用户裁决：**检索后洗牌**。
     *   理由：定向取牌 = 玩家看过了牌库顺序（"统帅在第 3 张"本身就是信息），不洗等于白送情报。
     *   同源先例：起手定向检索在 `stepOpening` 里也是取完立刻 `shuf`；SD-13「移回牌库」同样洗。
     *   只对**命中 pick** 的检索洗 —— 没命中（退化为抽牌顶 1 张）那次不是检索，不该额外扰动牌序。
     *   ⚠️ 手牌溢出把这张烧掉了也照样洗：情报已经看到了。 */
    if (searched) shuf(p.deck, g.rng);
    return c;
  }

  // ---------------- 查询 ----------------
  function allUnits(p) { return benchUnits(p).concat(fieldUnits(p)); }
  function aliveUnits(p) { return allUnits(p).filter(alive); }
  function strongest(p, opts) {
    opts = opts || {};
    var us = aliveUnits(p).filter(function (u) { return opts.onlyCmd ? u.isCommander : (opts.nonCmd ? !u.isCommander : true); });
    if (opts.filter) us = us.filter(opts.filter);          // ⭐ 额外筛选（如织镜要**排除千镜织华自己**，见 `weaveMirror`）
    if (!us.length) return null;
    // ⭐ 2026-10-29 用户裁决：并列时按 费用高 → 统帅优先 → 位置从左到右 决出唯一目标
    return us.slice().sort(function (a, b) {
      return (b.atk - a.atk) || (b.hp - a.hp)
        || (((CARD[b.cardId] || CMDR[b.cardId] || {}).cost || 0) - ((CARD[a.cardId] || CMDR[a.cardId] || {}).cost || 0))
        || ((b.isCommander ? 1 : 0) - (a.isCommander ? 1 : 0))
        || ((a.slot != null ? a.slot : 99) - (b.slot != null ? b.slot : 99))
        || (a.uid - b.uid);
    })[0];
  }
  function foeUnits(g, p, f) { return aliveUnits(g.players[1 - p.idx]).filter(f || function () { return true; }); }
  /* 「我方最弱的 1 个单位」（SD-X02 奠基之礼）—— 与 `strongest` 对称。
   *   ⚠️ 判据是 **攻+血总量**（不是只看攻）：只看攻的话 0/9 的墙和 0/1 的兵会同权，
   *   而卡面的「最弱」在玩家读感里明显是"又小又脆"那个。并列时按 uid 取先上场的。 */
  function weakest(p) {
    var us = aliveUnits(p);
    if (!us.length) return null;
    return us.slice().sort(function (a, b) {
      return ((a.atk + a.hp) - (b.atk + b.hp)) || (a.uid - b.uid);
    })[0];
  }

  // ⭐⭐ 多目标法术的**逐次结算顺序**（2026-10-13 用户裁决显式固化，= 附 10b 那条「第 1 次」的"第 1 个是谁"）
  //   口径 = **目标阵营的排列顺序**：军营行（从左→右）→ 战场行（从左→右）。
  //   ① 为什么必须写出来：这个顺序决定「**第一个被成功造成伤害的带链单位**」是谁。
  //      若部分目标带【法术护盾】，**被挡掉的那一次不触发扩散、锁链保留** ⇒ 首个成功命中者换人 ⇒ 整条链走向改变。
  //   ② ⚠️ 不要和**战斗**的排序混：战斗打击用 `fieldIdx(p, uid)`（进攻方**战场下标**，见 `resolveCombat`）。
  //      非战斗时单位都在军营（战场行是空的），所以法术的"从左到右"取的是**军营行**。
  function unitRank(p, u) {
    var i = benchSlotOf(p, u); if (i >= 0) return i;   // 槽位序 = 从上到下（2026-10-15 裁决）
    var j = fieldSlotOf(p, u); return j >= 0 ? 1000 + j : 99999;   // 战场按轨位（= 打击序）
  }
  function dmgOrder(p, units) { return units.slice().sort(function (a, b) { return unitRank(p, a) - unitRank(p, b); }); }
  // 取"敌方单位的结算顺序"（等价于 `dmgOrder` 后的 `foeUnits`；写成一句以免各处各写一遍）
  function foeOrder(g, p, f) { return dmgOrder(g.players[1 - p.idx], foeUnits(g, p, f)); }

  // ---------------- 效果表 ----------------
  // ★★★ 单位触发（只对"触发它的那个单位"生效）
  // ⭐ 2026-10-29 裁决：「天赐神力」是**有名字**的攻击时技能 ⇒ 入法术栈（可被响应）；
  //    赫拉克勒斯 Lv2 的 +2n 是**无名字**的纯数值触发 ⇒ 在拍 4 直接结算，不入栈。
  function tianCiShenLi(g, u) {
    var dmg = Math.floor(u.atk / 10) * 2;
    if (dmg > 0) {
      damageCity(g, g.players[1 - u.owner], dmg, 'effect');
      log(g, '  └ 【天赐神力】攻击力 ' + u.atk + ' → 敌方城池 ' + dmg + ' 点（每 10 点 2 点，整除）');
    } else {
      log(g, '  └ 【天赐神力】攻击力 ' + u.atk + ' 不足 10 → 0 点');
    }
  }
  var TRIG = {
    'SD-01': { death: function (g, u) { pendBuff(g, u.owner, { atk: 0, hp: 1 }, 'unit'); log(g, '  └ 亡语：下一个打出的单位 +0/+1'); } },
    'SD-02': { play: function (g, u) { buff(g, u, 0, 1, 'perm'); }, turnEnd: function (g, u) { buff(g, u, 0, 1, 'perm'); } },
    'SD-05': { death: function (g, u) { var t = strongest(g.players[u.owner], { onlyCmd: true }); if (t) { buff(g, t, 0, 3, 'perm'); log(g, '  └ 亡语：最强统帅 +0/+3'); } } },
    'SD-07': { play: function (g, u) { var t = strongest(g.players[u.owner], { nonCmd: true }); if (t) buff(g, t, 0, 1, 'perm'); }, turnEnd: function (g, u) { var t = strongest(g.players[u.owner], { nonCmd: true }); if (t) buff(g, t, 0, 1, 'perm'); } },
    /* SD-08 尼罗河盾列「我方每有 1 个生命值不小于 6 的单位，此牌获得 +0/+2」
     *   ⭐ 2026-11-26 用户裁决：**数当前 hp**（`x.hp`，含临时加血；不是 `baseMaxHp`/`maxHp`）。
     *   范围沿用 术语表 §一「场上 = 战场 + 军营」⇒ `aliveUnits`（= allUnits 过滤存活）。
     *   ⚠️ 结算时机 = 打出时快照；之后再有单位长到 6 血不会补算（卡面「打出此牌时」）。 */
    'SD-08': { play: function (g, u) { var n = aliveUnits(g.players[u.owner]).filter(function (x) { return x.hp >= 6; }).length; if (n) { buff(g, u, 0, 2 * n, 'perm'); log(g, '  └ 每有 1 个生命值≥6 的单位 → +0/+2（共 ' + n + ' 个）'); } } },
    'SD-10': { block: function (g, u) { buff(g, u, 3, 3, 'perm'); } },
    'SD-11': { death: function (g, u) { draw(g.players[u.owner], g); log(g, '  └ 亡语：抽 1 张'); } },
    // ⭐ 多目标（对敌方 hp≤3 的**所有**单位）—— 2026-10-13 二次裁决：**AOE 也触发锁链扩散**，不传任何豁免开关。
    'SD-15': { death: function (g, u) { var p = g.players[u.owner]; foeOrder(g, p, function (e) { return e.hp <= 3; }).forEach(function (e) { damage(g, e, 3, 'skill'); }); log(g, '  └ 亡语：对敌方生命值≤3 的单位各 3 点'); } },
    'SD-24': { turnStart: function (g, u) { var p = g.players[u.owner]; if (anyCmdLv(p, 3)) { log(g, '  └ 【麦斯凯泰特】我方 Lv3 统帅在场 → 召唤神礼士兵'); summon(g, p, 'SD-25'); } } },
    'SD-25': { death: function (g, u) { var t = strongest(g.players[u.owner], { onlyCmd: true }); if (t) { buff(g, t, 4, 4, 'perm'); grantKw(g, t, '法术护盾', 'perm'); log(g, '  └ 亡语：最强统帅 +4/+4 与 1 层护盾'); } } },
    'GD-07': { play: function (g, u) { buff(g, u, 3, 0, 'temp'); } },
    'GD-08': { play: function (g, u) { grantKw(g, u, '不屈', 'temp'); log(g, '  └ ' + u.name + ' 本回合获得不屈'); } },
    'GD-10': { death: function (g, u) { allUnits(g.players[u.owner]).forEach(function (x) { if (x.atk >= 5) buff(g, x, 0, 2, 'perm', true); }); log(g, '  └ 亡语：我方攻击力≥5 的单位各 +0/+2'); } },
    'GD-11': { attack: function (g, u) { if (!hasKw(u, '疾步')) { grantKw(g, u, '疾步', 'perm'); log(g, '  └ ' + u.name + ' 攻击时获得疾步'); } } },
    'GD-13': { play: function (g, u) { skillCallName(g, g.players[u.owner]); } },
    'GD-14': { play: function (g, u) { gainToken(g, g.players[u.owner], u); }, turnStart: function (g, u) { gainToken(g, g.players[u.owner], u); } },
    'GD-16': { attack: function (g, u) { buff(g, u, 3, 0, 'temp'); } },
    'GD-18': { turnEnd: function (g, u) { buff(g, u, -2, 0, 'perm', true); log(g, '  └ ' + u.name + ' 回合结束 −2/−0'); } },
    // 2026-11-20 用户定：盔甲不自杀、加成只在本回合（且可格挡，只是不能主动进攻）
    'GD-19': { turnStart: function (g, u) { var p = g.players[u.owner]; var ak = allUnits(p).filter(function (x) { return x.cardId === 'GC-01' && alive(x); })[0]; if (ak) { buff(g, ak, u.atk, u.maxHp, 'temp'); log(g, '  └ ' + u.name + ' 本回合把 ' + u.atk + '/' + u.maxHp + ' 交给阿喀琉斯'); } } },
    'GD-22': { death: function (g, u) { var p = g.players[u.owner]; p.hand.forEach(function (c) { if (c.def.type === '单位' && c.def.atk >= 8) c.costMod = (c.costMod || 0) - 1; }); log(g, '  └ 亡语：手牌中攻击力≥8 的单位牌费用 −1'); } },
    'GD-23': { anyDeath: function (g, u) { if (g.players[u.owner].firstDeathDone) return; var p = g.players[u.owner]; /* 由 notifyDeath 处理 */ } },

    // ==================== 切片 3 · 赤壁 ====================
    // CB-13 屯田吏：亡语 → 在手牌中生成 2 张「连锁」
    'CB-13': { death: function (g, u) { for (var i = 0; i < 2; i++) pushHand(g, g.players[u.owner], inst(CARD['CB-25'], u.owner, 'regular')); log(g, '  └ 亡语：在手牌中生成 2 张「连锁」'); } },
    // CB-06 丹杨兵：本牌局我方下一张打出的**赤壁单位牌**获得 +1/+1（保留至生效）
    'CB-06': { play: function (g, u) { pendBuff(g, u.owner, { atk: 1, hp: 1 }, 'cbunit'); log(g, '  └ 【丹杨兵】预置：下一张打出的赤壁单位牌 +1/+1'); } },
    // CB-17 江夏守军：每有 1 个我方**赤壁**单位阵亡 → +1/+1（持续钩子）
    // ⚠️ 2026-11-26 修：计数原写 `(++u.warDead || 1)` —— `undefined++` 得到 NaN 且永久保持 NaN
     //   ⇒ 战报永远显示"第 1 个"（数值本身是对的，只有文案错）。
    'CB-17': { allyDeath: function (g, u, dead) { if (dead.owner !== u.owner || facOf(dead) !== 'CB') return; buff(g, u, 1, 1, 'perm', true); u.warDead = (u.warDead || 0) + 1; log(g, '  └ 【江夏守军】我方第 ' + u.warDead + ' 个赤壁单位阵亡 → +1/+1（现 ' + u.atk + '/' + u.hp + '）'); } },
    // CB-23 蒙冲斗舰：打出此牌时以及亡语 → 召唤 2 个「火计船」
    'CB-23': { play: function (g, u) { summonN(g, g.players[u.owner], 'CB-24', 2); },
               death: function (g, u) { log(g, '  └ 亡语：'); summonN(g, g.players[u.owner], 'CB-24', 2); } },
    // CB-24 火计船：攻击时，施放技能「火攻」（→ 见 commitAttack 的 defer 入栈）
    'CB-24': { attack: function (g, u) { fireAttack(g, u); } },

    // ==================== 切片 3 · 镜庭 ====================
    'MZ-01': { firstBuff: function (g, u) { buff(g, u, 1, 1, 'perm', true); log(g, '  └ 【映镜学徒】首次受到增益 → +1/+1'); } },
    'MZ-02': { death: function (g, u) { var ok = tutorSpell(g, g.players[u.owner]); log(g, '  └ 亡语：' + (ok ? '抽 1 张法术牌' : '牌库无法术牌 → 改为抽 1 张')); } },
    'MZ-03': { indomitable: function (g, u) { buff(g, u, 2, 2, 'perm', true); log(g, '  └ 【执镜卒】触发不屈 → +2/+2'); } },
    // ⚠️ MZ-04 双镜相照「打出此牌时，赋予 1 个**我方单位** 1 层法术护盾」**必须选目标** →
    //    TRIG.play 拿不到目标列表，改在 play() 的单位分支里按 TARGET['MZ-04'] 解析（别在这里自我赋予）。
    'MZ-05': { spellPlayed: function (g, u) { buff(g, u, 1, 0, 'perm', true); log(g, '  └ 【数重之眼】我方打出法术 → +1/+0'); } },
    /* MZ-06 镜庭之主：**不在这里**——它要玩家选目标（可跨侧），走 play() 的 tgtList 分支。
     *   ⛔ 别再往这里加 play: copyAll —— 会和 play() 里的复制**重复触发两次**。 */
    'MZ-07': { firstBuff: function (g, u) { grantKw(g, u, '疾步', 'perm'); log(g, '  └ 【镜廊行者】首次受到增益 → 获得疾步'); } },
    'MZ-08': { turnEnd: function (g, u) { if (g.players[u.owner].spellPlayedTurn > 0) { buff(g, u, 1, 1, 'perm', true); log(g, '  └ 【叠影术士】本回合打出过法术 → +1/+1'); } } },
    // MZ-11 千面映者：打出此牌时，我方每有 1 个「拥有增益的单位」→ 此牌 +1/+0
    'MZ-11': { play: function (g, u) {
      var n = allUnits(g.players[u.owner]).filter(function (x) { return alive(x) && hasGain(x); }).length;
      if (n) { buff(g, u, n, 0, 'perm'); log(g, '  └ 【千面映者】我方有 ' + n + ' 个拥有增益的单位 → +' + n + '/+0'); }
      else log(g, '  └ 【千面映者】我方没有拥有增益的单位 → 不触发');
    } },

    // ==================== 切片 3 · 统帅的「回合开始时」====================
    // ⚠️ 口径：本引擎的「回合」是**全局回合**（双方在同一回合内轮流行动），
    //    doTurnStart 会对**双方**的「回合开始」效果各触发一次 —— 与 SD-02 / GD-14 等既有写法一致。
    // CC-01 周瑜：Lv1 回合开始 → 手牌生成 1 张「连锁」；Lv2 新增 最弱未锁链敌人 / 全锁链则 +3 军备值
    'CC-01': { turnStart: function (g, u) {
      var p = g.players[u.owner];
      grantChainCard(g, p);
      if (u.level >= 2) {
        var cand = foeUnits(g, p, function (e) { return !e.chain; });
        if (cand.length) {
          cand.sort(function (a, b) { return (a.atk + a.hp) - (b.atk + b.hp); });   // 「最弱」= atk+hp 最小
          if (applyChain(g, cand[0], p.idx)) log(g, '  └ 【周瑜 Lv2】回合开始：为最弱且未被施加锁链的敌方单位施加锁链');
        } else {
          /* ⭐ 2026-11-26 用户口径：敌方场上**没有单位**时，**按"所有敌方单位都被施加锁链"处理** ⇒ 照样 +3。
           *   （不是"敌方有单位"前置；别在这加守卫）—— 只是战报要把两种情况说清。 */
          var anyFoe = foeUnits(g, p).length > 0;
          p.supply = Math.min(R.SUPPLY_CAP, p.supply + 3);
          log(g, '  └ 【周瑜 Lv2】' + (anyFoe ? '敌方全部已被施加锁链' : '敌方场上无单位（视为全部已被施加锁链）') +
                 ' → 我方 +3 军备值（现 ' + p.supply + '/' + R.SUPPLY_CAP + '）');
        }
      }
    } },
    // CC-03 诸葛亮：Lv1 回合开始 → 二选一进手牌；Lv3 回合开始 → 此牌 +1 层法术护盾
    'CC-03': { turnStart: function (g, u) {
      var p = g.players[u.owner];
      queueChoice(g, { type: 'csPick', owner: p.idx });
      log(g, '  └ 【诸葛亮 Lv1】回合开始：请从『夜观天象』或『天降陨星』中选择 1 张加入手牌');
      if (u.level >= 3) grantKw(g, u, '法术护盾', 'perm');
    } },
    // CH-02 图特摩斯三世：Lv1/Lv2 回合结束 → 此牌与最强非统帅各 +1/+1；Lv3 回合开始 → 各 +2/+2；
    //   Lv2 回合开始时场上无法老战车 → 召唤 1 个（升级时那次在 cmdOnUpgrade）
    'CH-02': {
      turnEnd: function (g, u) {
        var p = g.players[u.owner];
        var mates = allUnits(p).filter(function (x) { return alive(x) && !x.isCommander; });
        mates.sort(function (a, b) { return (b.atk + b.hp) - (a.atk + a.hp); });
        buff(g, u, 1, 1, 'perm', true);
        if (mates[0]) buff(g, mates[0], 1, 1, 'perm', true);
        log(g, '  └ 【图特摩斯 Lv' + u.level + '】回合结束：此牌与最强非统帅「' + (mates[0] ? mates[0].name : '—') + '」各 +1/+1');
      },
      turnStart: function (g, u) {
        var p = g.players[u.owner];
        if (u.level >= 2 && allUnits(p).filter(function (x) { return alive(x) && x.cardId === 'SD-26'; }).length === 0) {
          summon(g, p, 'SD-26'); log(g, '  └ 【图特摩斯 Lv2】回合开始：场上无法老战车 → 召唤 1 个');
        }
        if (u.level >= 3) {
          var mates = allUnits(p).filter(function (x) { return alive(x) && !x.isCommander; });
          mates.sort(function (a, b) { return (b.atk + b.hp) - (a.atk + a.hp); });
          buff(g, u, 2, 2, 'perm', true);
          if (mates[0]) buff(g, mates[0], 2, 2, 'perm', true);
          log(g, '  └ 【图特摩斯 Lv3】回合开始：此牌与最强非统帅各 +2/+2');
        }
      }
    },
    // CH-03 克利奥帕特拉：Lv3 回合开始 → 对敌方城池造成「我方所有统帅等级之和」的伤害
    'CH-03': { turnStart: function (g, u) {
      if (u.level >= 3) {
        var p = g.players[u.owner];
        var lv = 0; allUnits(p).forEach(function (x) { if (alive(x) && x.isCommander) lv += (x.level || 1); });
        damageCity(g, g.players[1 - p.idx], lv, 'effect');
        log(g, '  └ 【克利奥帕特拉 Lv3】回合开始：对敌方城池造成 ' + lv + ' 点伤害（我方统帅等级之和）');
      }
    } },
    // GC-02 赫拉克勒斯：Lv1 回合开始 → 手牌生成 1 张「跻身神列」；Lv2/Lv3 攻击时（见下 attack）
    'GC-02': { turnStart: function (g, u) {
      var p = g.players[u.owner];
      pushHand(g, p, inst(CARD['GD-25'], p.idx, 'regular'));
      log(g, '  └ 【赫拉克勒斯 Lv' + u.level + '】回合开始：手牌生成 1 张「跻身神列」');
    },
    // ⭐ 2026-10-18 补实现（原注释写"见 TRIG.attack"，但 attack 根本不存在 ⇒ Lv2/Lv3 静默空转）
    attack: function (g, u) {
      // Lv2：攻击时，**战场上**我方每有 1 个攻击力≥8 的单位 → 此牌 +2/+0（永久；按卡面字面含自身）
      if (u.level >= 2) {
        var n = 0;
        (g.players[u.owner].field || []).forEach(function (x) { if (x && alive(x) && x.atk >= 8) n++; });
        if (n) {
          buff(g, u, 2 * n, 0, 'perm', true);
          log(g, '  └ 【赫拉克勒斯 Lv' + u.level + '】攻击时：战场我方 ' + n + ' 个攻≥8 → +' + (2 * n) + '/+0（现 ' + u.atk + '）');
        }
      }
      // Lv3 的「天赐神力」**不在这里**：它是命名技能，由 commitAttack 的拍 4 单独入栈（见 tianCiShenLi）
    } },
    // GC-03 珀尔修斯：Lv1 攻击时 → +2/+2（打出时那份在 cmdOnPlay；Lv3 击杀统帅在死亡处理）
    'GC-03': { attack: function (g, u) {
      buff(g, u, 2, 2, 'perm', true);
      log(g, '  └ 【珀尔修斯 Lv' + u.level + '】攻击时：+2/+2');
    } },
    // ⚠️ MZ-09 镜痕之盾 的「攻击时，若格挡的敌方单位拥有增益或特性 → +3/+0」**不在这里** ——
    //    它和火攻一样需要先知道格挡者，走 resolveCombat 的 combatPrestrike()。
  };
  function pendBuff(g, owner, b, kind) { g.players[owner].pendingBuff = { atk: b.atk, hp: b.hp, kind: kind || 'unit' }; }
  function skillCallName(g, p) {  // 「呼唤你的名字」：随机使手牌中 1 张攻击力≥8 的单位牌费用 −7
    var cands = p.hand.filter(function (c) { return c.def.type === '单位' && c.def.atk >= 8; });
    if (!cands.length) { log(g, '  → 「呼唤你的名字」：手牌中没有攻击力≥8 的单位牌'); return; }
    var c = cands[Math.floor(g.rng() * cands.length)];
    c.costMod = (c.costMod || 0) - 7;
    log(g, '  → 「呼唤你的名字」：【' + c.def.name + '】费用 −7');
  }
  // 百臂巨人（GD-14）：卡面是「**我方场上有 1 个**攻击力≥20 的单位」——**是"是否存在"**，
  // 不是看百臂巨人自己（它只有 5/5）。旧实现写成 `u.atk >= 20` → 这张牌几乎永远不触发。
  function gainToken(g, p, u) {
    var hasBig = allUnits(p).some(function (x) { return alive(x) && x.atk >= 20; });
    if (hasBig && g.attacksLeft <= 0) { g.attacksLeft = 1; log(g, '  └ 【' + u.name + '】我方场上有攻≥20 的单位 → 立即获得进攻权'); }
    else if (hasBig) { log(g, '  └ 【' + u.name + '】条件达成，但本回合进攻权已用过'); }
  }
  function notifyDeath(g, dead) {
    // ⭐ 本回合敌方阵亡计数（征途 CB-X04 火趁风威用的）：标准模式没有任何地方读它
    if (dead && dead.owner != null && g.players[1 - dead.owner]) {
      var q = g.players[1 - dead.owner];
      q.foeDiedThisTurn = (q.foeDiedThisTurn || 0) + 1;
      // 征途 CB-X04 火趁风威：本回合已登记时，敌方每阵亡 1 个 → 敌方城邦 1 伤
      if (q.fireWind) damageCity(g, g.players[dead.owner], 1, 'spell');
    }
    // GD-23：每回合首次有我方攻击力≥8 的单位阵亡 → 生成 1 张相同的牌
    g.players.forEach(function (p) {
      if (p.firstDeathDone) return;
      var has23 = allUnits(p).some(function (x) { return alive(x) && x.cardId === 'GD-23'; });
      if (has23 && dead.owner === p.idx && dead.atk >= 8) {
        p.firstDeathDone = true;
        var def = CARD[dead.cardId] || CMDR[dead.cardId];
        if (def) { pushHand(g, p, inst(def, p.idx, dead.isCommander ? 'commander' : 'regular')); log(g, '  └ GD-23：本回合首次我方攻击力≥8 的单位阵亡 → 在手牌中生成 1 张【' + dead.name + '】'); }
      }
    });
  }

  // ★★★ 法术
  var SPELL = {
    'SD-03': function (g, p, t) { var u = t[0]; if (!u) return; buff(g, u, u.isCommander ? 2 : 0, 3, 'perm'); },
    'SD-04': function (g, p, t) {
      if (!p.diedThisTurn) { log(g, '  → 本回合我方无单位阵亡，效果不生效'); return; }
      /* ⭐ 2026-11-26 修（真 bug）：**按归属取目标，不靠数组位置**。
       *   病根：UI 的 markTargets 把两段目标池（敌方 n=1 + 我方 n=1）**合并高亮**、need=2，
       *   点击顺序直接成为 t 数组顺序 ⇒ 玩家先点我方时 `t[0]` 是我方 ⇒ damage 打自己人、
       *   buff 加到敌人身上（实测：我方 3/3 → 3/1、敌方 5/5 → 5/7，完全反了）。
       *   现在按 owner 挑，怎么点都不会错。闸门 U82。 */
      var foe = null, my = null;
      (t || []).forEach(function (u) {
        if (!u) return;
        if (u.owner !== p.idx) { if (!foe) foe = u; }
        else if (!my) my = u;
      });
      if (foe) damage(g, foe, 2, 'spell');
      if (my) buff(g, my, 0, 2, 'perm');
    },
    /* SD-06 隘道急行「本回合，我方最强的 1 个单位获得疾步」
     *   ⭐ 2026-11-26 用户裁决：**含统帅**（统帅 = 单位牌）⇒ 直接 `strongest(p)`，别传 `nonCmd`。
     *   并列裁决沿用 2026-10-29：攻 → 血 → 费用高 → 统帅优先 → 位置从左到右。 */
    'SD-06': function (g, p) { var s = strongest(p); if (s) { grantKw(g, s, '疾步', 'temp'); log(g, '  → ' + s.name + ' 本回合获得疾步'); } },
    'SD-09': function (g, p, t) { if (!t[0]) return; damage(g, t[0], 5, 'spell'); log(g, '  → 对 ' + t[0].name + ' 造成 5 点法术伤害'); },
    'SD-13': function (g, p) { var i = p.discard.findIndex(function (c) { return c.kind === 'commander'; }); if (i < 0) { log(g, '  → 弃牌堆没有统帅牌'); return; } var c = p.discard.splice(i, 1)[0]; p.deck.push(c); shuf(p.deck, g.rng); log(g, '  → 将 1 张统帅牌移回牌库'); },
    'SD-14': function (g, p) { allUnits(p).forEach(function (u) { if (u.isCommander) buff(g, u, 0, 2, 'perm', true); }); log(g, '  → 我方各处统帅 +0/+2'); draw(p, g); },
    // ⭐ 2026-10-13 用户裁决定稿：卡面 =「对所有敌方单位造成 1 点伤害；若其处于战场，则**改为**造成 2 点伤害」
    //   ⇒ 每单位**只有 1 段伤害** ⇒ **只消耗 1 层法术护盾**（不是"1 点 + 额外 1 点"两段）。
    //   同型先例：SD-03「若该单位是统帅，则改为 +2/+3」。
    //   ⚠️ 同日早先曾按「额外造成 1 点」实现成**两次** `damage`（= 吃 2 层护盾）；卡面改成「改为」后**作废**。
    //   ⚠️ 多目标**不传任何豁免开关**（同日二次裁决：AOE 也触发锁链扩散）。
    'SD-16': function (g, p) {
      foeOrder(g, p).forEach(function (e) { damage(g, e, e.zone === 'field' ? 2 : 1, 'spell'); });
      log(g, '  → 对所有敌方单位造成 1 点法术伤害；处于战场者改为 2 点');
    },
    /* SD-17 唤名之仪「从牌库中抽 1 张统帅牌；若没有统帅牌可抽，则抽 1 张牌」
     *   ⭐ 2026-11-26 用户裁决：**两条分支都是"抽牌"** ⇒ 统一走 `draw()`（pick 定向）。
     *     · 有统帅牌 → 定向抽到它；没有 → 退化为抽牌顶 1 张（用户原话："抽 1 张牌也是抽牌"）。
     *   ⛔ 旧实现走 `pushHand(p, deck.splice(i,1)[0])`，绕开了抽牌语义（牌库空不判负、抽牌钩子失效）。 */
    'SD-17': function (g, p) {
      var c = draw(p, g, false, function (x) { return x.kind === 'commander'; });
      if (c && c.kind === 'commander') log(g, '  → 从牌库抽出 1 张统帅牌【' + c.def.name + '】');
      else log(g, '  → 牌库无统帅牌，改为抽 1 张');
    },
    'SD-19': function (g, p) { pendBuff(g, p.idx, { atk: 0, hp: 3 }, 'commander'); log(g, '  → 本牌局下一张打出的统帅 +0/+3'); },
    'SD-20': function (g, p, t, c) { var u = t[0]; if (!u) return; var before = alive(u); log(g, '  → 对 ' + u.name + ' 造成 2 点法术伤害'); damage(g, u, 2, 'spell'); if (before && !alive(u)) { pushHand(g, p, inst(c.def, p.idx, 'regular')); log(g, '  → 造成击杀 → 在手牌中复制 1 张此牌'); } },
    'SD-21': function (g, p, t) { if (!p.diedThisTurn) { log(g, '  → 本回合我方无单位阵亡，效果不生效'); return; } if (t[0]) grantKw(g, t[0], '法术护盾', 'perm'); },
    'SD-22': function (g, p, t) { if (t[0]) buff(g, t[0], 0, 2, 'temp'); },
    /* GD-04 阿尔忒弥斯的箭（**双模**）：「对 1 个敌方非统帅单位造成 3 点**或**对敌方城池造成 1 点」。
     *   ⭐ 2026-11-19 用户裁决：按「**先二选一 → 再选目标** → 才入栈」实现（模式决定目标类型，
     *   所以不能像一重映那样先锁目标）。选择在 `play()` 里由 `CAST_CHOICE['GD-04']` 发起，
     *   这里只按已固化的 `c.mode` / `c.targetUid` 兑现 —— 结算仍发生在栈中（可被响应 / 反制）。 */
    'GD-04': function (g, p, t, c) {
      var mode = (c && c.mode != null) ? c.mode : 0;
      if (mode === 1) { log(g, '  → 【阿尔忒弥斯的箭】选择城池 → 造成 1 点伤害'); damageCity(g, g.players[1 - p.idx], 1, 'spell'); return; }
      var e = null;
      if (c && c.targetUid != null) e = foeUnits(g, p).filter(function (x) { return x.uid === c.targetUid; })[0];
      if (!e) e = (t && t[0]) || null;                    // 兜底（AI / 旧存档）
      if (!e || !alive(e)) { log(g, '  → 目标已离场，无效果'); return; }
      damage(g, e, 3, 'spell'); log(g, '  → 【阿尔忒弥斯的箭】对 ' + e.name + ' 造成 3 点法术伤害');
    },
    'GD-06': function (g, p, t) { if (t[0]) buff(g, t[0], 2, 0, 'perm'); draw(p, g); },
    // ⚠️ 结算顺序 = 目标阵营排列序（`dmgOrder`），**不按玩家点选先后** —— 与 AOE 统一口径（见 `dmgOrder` 注释）。
    'GD-09': function (g, p, t) { var l = dmgOrder(g.players[1 - p.idx], (t && t.length) ? t : foeOrder(g, p).slice(0, 2)); l.forEach(function (e) { damage(g, e, 2, 'spell'); }); log(g, '  → 对 ' + l.length + ' 个敌方单位各 2 点法术伤害'); },
    'GD-12': function (g, p, t) { if (t[0]) { grantKw(g, t[0], '法术护盾', 'perm'); buff(g, t[0], 2, 0, 'perm'); } },
    'GD-15': function (g, p, t) { if (t[0]) { grantKw(g, t[0], '无双', 'perm'); log(g, '  → ' + t[0].name + ' 获得【无双】'); } },
    'GD-20': function (g, p, t) { if (!t[0]) return; var u = t[0]; var d = u.atk - 3; if (d > 0) debuff(g, u, -d, 0); log(g, '  → 将 ' + u.name + ' 的攻击力降低为 3'); pushHand(g, p, inst(CARD['GD-20'], p.idx, 'regular')); log(g, '  → 在手牌中生成 1 张「美杜莎的凝视」'); },
    'GD-21': function (g, p) {
      allUnits(p).forEach(function (u) { u.grantedFx = true; });
      p.hand.forEach(function (c) { if (c.def.type === '单位') c.grantedFx = true; });
      p.grantedTriggers = true;
      log(g, '  → 我方各处单位获得「打出此牌时以及回合开始时 +1/+0」');
    },
    'GD-24': function (g, p, t) { var u = t[0]; if (!u) return; var has = hasKw(u, '法术护盾') && u.shield > 0; for (var i = 0; i < (has ? 3 : 1); i++) damage(g, u, 2, 'spell'); log(g, '  → 对 ' + u.name + ' 造成 ' + (has ? '3 次 2 点' : '2 点') + '法术伤害'); },
    'GD-25': function (g, p, t) { var u = t[0]; if (!u) return; var d = 8 - u.atk; if (d > 0) buff(g, u, d, 0, 'perm'); log(g, '  → 将 ' + u.name + ' 的攻击力提升至 8'); },

    // ==================== 切片 3 · 赤壁 ====================
    // CB-02 军令连坐（5 费 · 行动）：「回合结束时，对所有未被施加锁链的敌方单位施加锁链」。
    //   ⚠️ 这是**持续型引擎牌**（《锚提案》附 10 明写"持续维持全场锁链的引擎牌"）：打出后
    //      **每个回合结束时**都生效；未写持续期 = 永久（《文本规范》§一）→ 登记 p.chainEngine。
    'CB-02': function (g, p) { p.chainEngine = true; log(g, '  → 已登记【军令连坐】：此后每个回合结束时，对所有未被施加锁链的敌方单位施加锁链'); },
    'CB-03': function (g, p, t) { chainOne(g, t[0], p.idx); },
    'CB-05': function (g, p, t) {                                  // 一炬连舟：立即 + 下个回合开始（同 1 个目标）各 2 点
      var u = t[0]; if (!u) return;
      damage(g, u, 2, 'spell');
      (p.delayedFx = p.delayedFx || []).push({ kind: 'damage', uid: u.uid, n: 2, label: '一炬连舟' });
      log(g, '  → 登记：「一炬连舟」下个回合开始时，对同 1 个敌方单位再造成 2 点伤害');
    },
    'CB-07': function (g, p, t) { var u = t[0]; if (!u) return; grantKw(g, u, '疾步', 'temp'); buff(g, u, 1, 0, 'temp'); log(g, '  → ' + u.name + ' 本回合获得疾步与 +1/+0'); },
    'CB-09': function (g, p, t) { var u = t[0]; if (!u) return; u.cb09 = true; log(g, '  → ' + u.name + ' 获得效果：攻击力不大于 3 的单位无法格挡此牌'); },
    'CB-10': function (g, p, t) {                                   // 锁而后焚：先施加锁链，再造成 2 点（这一刀会立刻触发扩散）
      var u = t[0]; if (!u) return;
      chainOne(g, u, p.idx);
      if (alive(u)) damage(g, u, 2, 'spell');
    },
    'CB-11': function (g, p, t) { if (t[0]) grantKw(g, t[0], '法术护盾', 'perm'); },
    'CB-12': function (g, p) {                                      // 隆中之对：立即 + 下个回合开始各抽 1
      draw(p, g);
      (p.delayedFx = p.delayedFx || []).push({ kind: 'draw', n: 1, label: '隆中之对' });
      log(g, '  → 立刻抽 1 张；并登记下个回合开始时再抽 1 张');
    },
    'CB-14': function (g, p) { var n = 0; p.hand.forEach(function (c) { if (c.def.type === '法术') { c.costMod = (c.costMod || 0) - 1; n++; } }); log(g, '  → 手牌中 ' + n + ' 张法术牌费用 −1'); },
    'CB-15': function (g, p, t) {                                   // 连弩齐射：1 点 ×5（附 10b：只有第 1 次吃锁链）
      var u = t[0]; if (!u) return;
      for (var i = 0; i < 5 && alive(u); i++) damage(g, u, 1, 'spell');
      log(g, '  → 对 ' + u.name + ' 造成 1 点伤害，共 5 次');
    },
    // CB-18 沿索之火（**口径 2026-11-26 用户定稿**）：对"**施放瞬间**已被施加锁链"的敌方单位逐个施加
    //   「本回合 −2/−0」—— 是**快照**，本回合之后才被挂上锁链的**不吃**（文案已改成"对所有已被施加锁链的…"）。
    'CB-18': function (g, p) { var n = 0; foeUnits(g, p, function (e) { return e.chain; }).forEach(function (e) { buff(g, e, -2, 0, 'temp'); n++; }); log(g, '  → 对 ' + n + ' 个已处于锁链状态的敌方单位施加：本回合各 −2/−0'); },
    'CB-19': function (g, p, t) {                                   // 首尾相接：2 个敌方单位各施加锁链 + 抽 2 张
      var n = 0; (t || []).forEach(function (u) { if (chainOne(g, u, p.idx)) n++; });
      draw(p, g); draw(p, g);
      log(g, '  → 对 ' + (t || []).length + ' 个敌方单位施加锁链（新挂上 ' + n + ' 个）并抽 2 张牌');
    },
    'CB-20': function (g, p) {                                      // 连坐之网：解我方全部锁链 + 给所有未锁链的敌方挂上
      var off = 0; allUnits(p).forEach(function (u) { if (removeChain(g, u)) off++; });
      var on = 0; foeUnits(g, p, function (e) { return !e.chain; }).forEach(function (e) { if (applyChain(g, e, p.idx)) on++; });
      log(g, '  → 解除我方 ' + off + ' 个锁链；对 ' + on + ' 个未被施加锁链的敌方单位施加锁链');
    },
    'CB-21': function (g, p, t) {                                   // 同时发火：无双 + 每成功施放 1 次火攻额外 +1/+0
      var u = t[0]; if (!u) return;
      grantKw(g, u, '无双', 'perm');
      var n = p.fireCount || 0;
      if (n) buff(g, u, n, 0, 'perm');
      log(g, '  → ' + u.name + ' 获得无双；本牌局已施放 ' + n + ' 次「火攻」→ 额外 +' + n + '/+0');
    },
    'CB-22': function (g, p, t) {                                   // 出师表：1 层护盾 + 每打出 1 次天降陨星额外 +0/+1
      var u = t[0]; if (!u) return;
      grantKw(g, u, '法术护盾', 'perm');
      var n = p.meteorCount || 0;
      if (n) buff(g, u, 0, n, 'perm');
      log(g, '  → ' + u.name + ' 获得 1 层法术护盾；本牌局已打出 ' + n + ' 次「天降陨星」→ 额外 +0/+' + n);
    },
    'CB-25': function (g, p, t) { var u = t[0]; if (!u) return; if (u.chain) removeChain(g, u); else applyChain(g, u, p.idx); },
    'CB-26': function (g, p) { var z = allySpecific(g, p, 'CC-03'); if (z) grantKw(g, z, '法术护盾', 'perm'); else log(g, '  → 诸葛亮不在场上 → 无事发生'); },
    // ⭐ 天降陨星：3 × 诸葛亮全部护盾层数。
    //   ⭐ 2026-10-13 用户裁决（**先甲后乙**，定稿）：Lv3 的「额外指定 1 个受等额伤害」是**两次独立的单体伤害**、
    //      且**先完整结算 t[0]（含锁链扩散 + `clearAllChains`）、再打 t[1]** —— 于是"两个目标都带链"时：
    //      t[0] 挨 3×层数 → 触发扩散 → t[1] 吃等额 → 锁链全清 → t[1] 再吃自己那份 ⇒ **t[1] 共计 2 份**。
    //      这不是 bug，是裁决；两处 `damage` 都**不传任何豁免**（单体伤害天然触发扩散）。
    'CB-27': function (g, p, t) {                                   // 天降陨星：3 × 诸葛亮全部护盾层数
      var u = t[0]; if (!u) return;
      p.meteorCount = (p.meteorCount || 0) + 1;
      var z = allySpecific(g, p, 'CC-03');
      if (!z) { log(g, '  → 诸葛亮不在场上 → 层数为 0，不造成伤害'); return; }
      var lv = z.shield || 0;
      z.shield = 0; z.keywords.delete('法术护盾');
      var dmg = 3 * lv;
      log(g, '  → 消耗诸葛亮全部法术护盾（' + lv + ' 层）→ 对 ' + u.name + ' 造成 ' + dmg + ' 点伤害');
      if (dmg > 0) damage(g, u, dmg, 'spell');
      if (dmg > 0 && t[1] && alive(t[1]) && hasCmdLv(p, 'CC-03', 3)) {
        log(g, '  → 【诸葛亮 Lv3】额外指定 ' + t[1].name + ' 受等额伤害');
        damage(g, t[1], dmg, 'spell');
      }
    },

    // ==================== 切片 3 · 镜庭 ====================
    'MZ-13': function (g, p, t) { if (t[0]) buff(g, t[0], 1, 1, 'temp'); },
    // MZ-14 一重映「+0/+2 **或** +2/+0」：模式在**打出时**就选（见 play() 的 CAST_CHOICE），
    //   此处只按已固化的 `c.mode` 生效 —— 保证对手在响应时**已知模式**，且被反制时不会先问后废。
    'MZ-14': function (g, p, t, c) {
      var u = t[0]; if (!u || !alive(u)) { log(g, '  → 目标已离场，无效果'); return; }
      var mode = (c && c.mode != null) ? c.mode : 0;
      if (mode === 1) { buff(g, u, 2, 0, 'perm'); log(g, '  → 【一重映·+2/+0】' + u.name + ' 获得 +2/+0'); }
      else { buff(g, u, 0, 2, 'perm'); log(g, '  → 【一重映·+0/+2】' + u.name + ' 获得 +0/+2'); }
    },
    'MZ-15': function (g, p, t) { var u = t[0]; if (!u) return; damage(g, u, 2, 'spell'); log(g, '  → 对 ' + u.name + ' 造成 2 点伤害'); if (!alive(u)) { draw(p, g); log(g, '  → 造成击杀 → 抽 1 张牌'); } },
    'MZ-16': function (g, p, t) {
      var u = t[0]; if (!u) return;
      if ((u.shield || 0) > 0 || hasKw(u, '法术护盾')) { u.shield = 0; u.keywords.delete('法术护盾'); log(g, '  → 使 ' + u.name + ' 的全部法术护盾失效'); }
      else log(g, '  → ' + u.name + ' 本来就没有法术护盾');
    },
    'MZ-17': function (g, p, t) { if (t[0]) buff(g, t[0], 2, 2, 'temp'); },
    'MZ-18': function (g, p, t) { if (t[0]) dispelBuffs(g, t[0]); },
    'MZ-19': function (g, p, t) { var u = t[0]; if (!u) return; grantKw(g, u, '无法行动', 'temp'); log(g, '  → ' + u.name + ' 本回合无法进攻或格挡'); },
    'MZ-20': function (g, p) { var n = 0; allUnits(p).forEach(function (u) { buff(g, u, 1, 1, 'perm', true); n++; }); log(g, '  → 我方 ' + n + ' 个单位各 +1/+1'); },
    'MZ-21': function (g, p, t) { var u = t[0]; if (!u) return; buff(g, u, 2, 2, 'perm'); grantKw(g, u, '法术护盾', 'perm'); draw(p, g); log(g, '  → ' + u.name + ' +2/+2、1 层法术护盾，并抽 1 张牌'); },
    'MZ-22': function (g, p) {                                      // 往返之映：随机生成 1 张本回合已打出过的法术
      /* ⛔ 2026-11-26 修：**必须排除自己**。`play()` 在结算前就把本牌的 cardId 记进
       *   `spellIdsThisTurn`（:1896），不过滤的话随机池里含 MZ-22 自己 ⇒ 实测"复制自己"
       *   （闸门 card_test MZ-22 报「手牌新增：MZ-22」）。与 GD-13「先离手再结算」同一类问题。 */
      var list = (p.spellIdsThisTurn || []).filter(function (id) { return id !== 'MZ-22'; });
      if (!list.length) { log(g, '  → 本回合还没打出过其它法术 → 无事发生'); return; }
      var def = CARD[list[Math.floor(g.rng() * list.length)]];
      if (!def) return;
      pushHand(g, p, inst(def, p.idx, 'regular'));
      log(g, '  → 在手牌中随机生成 1 张【' + def.name + '】');
    },
    'MZ-23': function (g, p, t) {                                   // 照留其形：生成 1 张指定场上统帅的牌
      var u = t[0]; if (!u) return;
      var def = CMDR[u.cardId]; if (!def) return;
      pushHand(g, p, inst(def, p.idx, 'commander'));
      log(g, '  → 在手牌中生成 1 张【' + def.name + '】');
    },
    'MZ-24': function (g, p) { counterTop(g, p); },                 // 千重之限：格挡 1 个技能或法术
    'MZ-25': function (g, p, t) { if (t[0]) copyUnit(g, p, t[0]); }
  };
  // ---------------- 切片 3 的零碎算子 ----------------
  function allySpecific(g, p, cardId) { return allUnits(p).filter(function (u) { return alive(u) && u.cardId === cardId; })[0] || null; }
  function chainOne(g, u, by) { return u ? applyChain(g, u, by) : false; }
  // 驱散（MZ-18 拭镜归无）：移除目标身上**所有增益效果**（= 正的属性增益条目；减益条目保留）
  function dispelBuffs(g, u) {
    var n = 0;
    ['perm', 'temp'].forEach(function (k) {
      var keep = [];
      (u[k] || []).forEach(function (b) { if (b.atk > 0 || b.hp > 0) n++; else keep.push(b); });
      u[k] = keep;
    });
    sync(u);
    log(g, '  └ ' + u.name + ' 的 ' + n + ' 条增益被移除' + (n ? '' : '（原本就没有增益）'));
  }
  // 复制体（MZ-25 镜花水月 / 术语表 §一）：复制某个指定单位**当前状态**（含全部增益与特性）
  function copyUnit(g, p, u) {
    var def = CARD[u.cardId];
    if (!def) { log(g, '  └ ⚠️ 复制失败：卡表里没有 ' + u.cardId); return null; }
    var c = mkUnit(def, p.idx, { token: true });
    // ⚠️ 「当前状态（含其**全部**增益与特性）」—— temp（本回合）也要一起复制，且维持同样的时长档
    //    ⭐ 2026-11-26 用户裁决：**复制体 = 原体的精确快照**。所以：
    //    ① 复制走 `noFirst`（复制不是"受到增益"，不该触发复制体自己的「首次」）；
    //    ② 复制完把 `buffFirst` 也照抄原体 —— 否则原体已用过「首次」、复制体却能再用一次。
    ['perm', 'temp'].forEach(function (k) { (u[k] || []).forEach(function (b) { buff(g, c, b.atk, b.hp, k, true, { noFirst: true }); }); });
    (u.keywords || new Set()).forEach(function (k) { if (k === '法术护盾') return; if (!hasKw(c, k)) grantKw(g, c, k, 'perm'); });
    /* 本回合特性也照抄（保持时长档：tempKw 仍是 tempKw，因为它本身就是"快照"） */
    (u.tempKw || new Set()).forEach(function (k) { if (k === '法术护盾') return; if (!hasKw(c, k)) grantKw(g, c, k, 'temp'); });
    for (var i = 0; i < (u.shield || 0); i++) grantKw(g, c, '法术护盾', 'perm');
    if (u.buffFirst) c.buffFirst = true;              // ②「首次」状态是快照的一部分
    if (u.hp < c.hp) c.hp = u.hp;                     // 受伤状态一并复制（"当前状态"）
    pushBench(g, p, c);
    log(g, '  └ 召唤【' + def.name + '】的复制体（' + c.atk + '/' + c.hp + '）');
    return c;
  }
  /* ⭐ 2026-11-03 用户裁决：**所有军备选项都不进弃牌堆**。
   *   理由：军备是"可无限次重复使用"的常驻选项（卡面 ∞ / 军备面板、卡组编辑器、图鉴三处文案都这么写），
   *   用后回到选项栏，不是一次性消耗品。
   *   ⛔ 必须**只剩这一个入口**：法术进弃牌堆原本有 3 条路 ——
   *     ① 瞬时直结算（打出即入堆）② 栈结算（行动/同步法术）③ 被【千重之限】反制抹掉；
   *   漏一条就会变成"同一条军备有时进弃牌堆、有时不进"的幽灵 BUG（改完实测三条都验）。
   *   ⚠️ 军备**单位档**（SD-1/GD-1/CB-1/MZ-3）本来就不走这里：单位阵亡不入弃牌堆（全库只有统帅与法术入堆）。 */
  function toDiscard(g, p, c) {
    if (!c) return;
    if (c.kind === 'arm') return;                  // 军备选项：用后不进弃牌堆
    p.discard.push(c);
  }
  // 反制（MZ-24 千重之限）：把**它此刻响应的那一张**（栈顶，即它下面那张）整张抹掉、不进结算。
  //   ⚠️ 不设"选目标"：玩家用"什么时候打"来表达它要挡谁 —— 与 LoR 的 Deny 一致。
  //   ⚠️ 【瞬时】法术不进栈，因此**不可被反制**（与《锚提案》"瞬时不可被反制"一致）。
  function counterTop(g, p) {
    if (!g.stack.length) { log(g, '  → 栈上没有可反制的技能 / 法术'); return; }
    var top = g.stack[g.stack.length - 1];
    g.stack.pop();
    var nm = top.card ? top.card.def.name : (top.skillName || '技能');
    log(g, '  → 【千重之限】格挡了【' + nm + '】—— 它被整张抹掉，不进入结算');
    if (top.card && top.caster) toDiscard(g, g.players[top.caster.idx], top.card);
  }
  // 待决选择：人类弹窗 / AI 自选（CC-03 Lv1 的二选一、MZ-14 的 +0/+2 或 +2/+0）
  // AI / 无人类玩家时的自动选择（人类走 api.humanChoice）
  function autoChoose(g, pc) {
    if (pc.type === 'csPick') {
      var z = allySpecific(g, g.players[pc.owner], 'CC-03');
      return (z && (z.shield || 0) > 0) ? 1 : 0;       // 有护盾 → 『天降陨星』（这一张才打得出来），否则『夜观天象』
    }
    if (pc.type === 'mz14') return 1;                   // 默认 +2/+0
    if (pc.type === 'gd04') return 0;                   // 双模：有单位就打单位（与修前行为一致）
    if (pc.type === 'gd04Target') return 0;             // 打最靠前的那个单位
    return 0;
  }
  function resolveChoice(g, pc, idx) {
    g.pendingChoice = null;
    if (pc.type === 'csPick') {                       // CC-03 Lv1：从「夜观天象」或「天降陨星」中选 1 张加入手牌
      var def = CARD[idx === 1 ? 'CB-27' : 'CB-26'];
      if (def) { pushHand(g, g.players[pc.owner], inst(def, pc.owner, 'regular')); log(g, '  → 【诸葛亮】选择『' + def.name + '』加入手牌'); }
      nextChoice(g);
      return;
    }
    if (pc.type === 'gd04') {                         // GD-04 双模：**先定模式**
      var g4 = pc.card;
      if (idx === 1) {
        g4.mode = 1;
        log(g, '  └ 【阿尔忒弥斯的箭】选定：对敌方城池造成 1 点');
        nextChoice(g);
        if (pc.pendingCast) finishCast(g, g.players[g4.owner], g4, []);
        return;
      }
      g4.mode = 0;
      var pool = foeUnits(g, g.players[g4.owner]).filter(function (x) { return alive(x) && !x.isCommander; });
      log(g, '  └ 【阿尔忒弥斯的箭】选定：打单位 → 再选目标');
      queueChoice(g, {
        type: 'gd04Target', owner: g4.owner, card: g4, targets: [], pendingCast: true, units: pool,
        opts: pool.map(function (u, i) { return { label: '对 ' + u.name + ' 造成 3 点', idx: i }; })
      });
      return;
    }
    if (pc.type === 'gd04Target') {                   // GD-04 双模：**再定目标**
      var g5 = pc.card, tu = (pc.units || [])[idx];
      g5.targetUid = tu && tu.uid;
      log(g, '  └ 【阿尔忒弥斯的箭】选定目标：' + (tu ? tu.name : '（已失效）'));
      nextChoice(g);
      if (pc.pendingCast) finishCast(g, g.players[g5.owner], g5, tu ? [tu] : []);
      return;
    }
    if (pc.type === 'mz14') {                         // MZ-14：+0/+2 或 +2/+0 —— **入栈前**定模式
      var mzC = pc.card || null;
      if (mzC) {
        mzC.mode = idx;
        log(g, '  └ 【一重映】选定模式：' + (idx === 1 ? '+2/+0' : '+0/+2') + '（随后入栈，对手可据此响应）');
      }
      nextChoice(g);
      // 选完才继续"打出→入栈"的收尾（此时才真正出现在法术栈上）
      if (mzC && pc.pendingCast) {
        var mzP = g.players[mzC.owner];
        finishCast(g, mzP, mzC, pc.targets || []);
      }
      return;
    }
  }

  // ★★★ 军备值选项牌（当作"不占手牌上限、可反复使用的手牌"，与常规卡时序一致）
  var ARM_FX = {
    // ⚠️ 键必须与 c.cardId 一致（带 'ARM ' 前缀），否则永远查不到
    'ARM SD-2': function (g, p) { p.turnEndBuff = { atk: 0, hp: 2 }; log(g, '  → 已登记：回合结束时，我方最强的 1 个非统帅单位 +0/+2'); },
    'ARM SD-3': function (g, p, t) { var u = t[0]; if (!u) return; buff(g, u, 0, 1, 'perm'); u.recur = { turns: 3, atk: 0, hp: 1 }; log(g, '  → ' + u.name + ' 立即 +0/+1，并将在之后 3 个回合开始各 +0/+1'); },
    'ARM GD-2': function (g, p, t) { if (t[0]) buff(g, t[0], 1, 0, 'temp'); },
    'ARM GD-3': function (g, p, t) { var u = t[0]; if (!u) return; u.delayed = { atk: 2, hp: 1 }; log(g, '  → ' + u.name + ' 将在下个回合开始时 +2/+1'); },
    // ==================== 切片 3 · 赤壁 / 镜庭 军备 ====================
    'ARM CB-2': function (g, p, t) { if (t[0]) { damage(g, t[0], 1, 'spell'); log(g, '  → 【流矢】对 ' + t[0].name + ' 造成 1 点法术伤害'); } },
    'ARM CB-3': function (g, p, t) { var u = t[0]; if (!u) return; chainOne(g, u, p.idx); if (alive(u)) debuff(g, u, -1, 0); log(g, '  → 【连环计】施加锁链并 −1/−0'); },
    'ARM MZ-1': function (g, p, t) {
      var u = t[0]; if (!u) return;
      var d = 3 - u.atk;
      if (d > 0) { buff(g, u, d, 0, 'temp'); log(g, '  → 【照以成锐】' + u.name + ' 本回合攻击力提升至 3'); }
      else log(g, '  → 【照以成锐】攻击力已不小于 3 → 无效果');
    },
    'ARM MZ-2': function (g, p) {
      var cands = p.hand.filter(function (c) { return c.def.type === '法术'; });
      if (!cands.length) { log(g, '  → 【惜墨如金】手牌没有法术牌 → 无效果'); return; }
      var c = cands[Math.floor(g.rng() * cands.length)];
      c.costMod = (c.costMod || 0) - 1;
      log(g, '  → 【惜墨如金】随机使【' + c.def.name + '】费用 −1');
    }
  };

  // 单位类军备的"落地效果"（除基石外的特殊落地）
  // ⚠️ 2026-11-19：**基石不再放在这里** —— 它是**关键词**，必须对「军备选项 + 常规牌 + 将来新增的基石单位」一体生效，
  //    见下方 `keystoneMerge()`（按 `hasKw(u,'基石')` 判据，不再按 cardId 白名单）。
  var ARM_UNIT_FX = {
    // MZ-3 远见之镜（0/1 单位）：打出此牌时，若**本牌局我方已打出 6 次法术**，则此牌获得 +2/+2
    'ARM MZ-3': function (g, p, u) {
      var n = p.spellsPlayedGame || 0;
      if (n >= 6) { buff(g, u, 2, 2, 'perm'); log(g, '  → 【远见之镜】本牌局已打出 ' + n + ' 次法术（≥6）→ 此牌 +2/+2'); }
      else log(g, '  → 【远见之镜】本牌局只打出过 ' + n + ' 次法术（<6）→ 不触发');
    }
  };

  /* 基石（阵营关键词 · 规则全文见 术语表 §四「基石」与「基石层数」）
   * 实现要点：按 `hasKw(u,'基石')` 判定，⛔ **不要按 cardId 白名单**（新卡会静默不合并）；
   * 合并记层数 `u.stoneLayers`，卡面写「该效果可叠加」的按层数在 `applyAuras()` 里兑现，
   * 无叠加效果的层数只作记账。 */
  function isKeystone(u) { return !!u && hasKw(u, '基石'); }
  function keystoneMerge(g, p, u) {
    if (!isKeystone(u)) return false;
    var base = allUnits(p).filter(function (x) { return x !== u && alive(x) && isKeystone(x); })[0];
    if (!base) {
      u.stoneLayers = u.stoneLayers || 1;
      log(g, '  → 场上无基石，【' + u.name + '】作为第 1 层基石留下');
      return false;
    }
    // ① 身材相加（只动基值，增益留在各自的 perm / temp 里，避免被"加两次"）
    base.baseAtk += u.baseAtk;
    base.baseMaxHp += u.baseMaxHp;
    // ② 层数相加
    base.stoneLayers = (base.stoneLayers || 1) + (u.stoneLayers || 1);
    // ③ 增益跟着牌走：新单位身上的 perm / temp 一并移交（否则合并会吞掉它吃过的增益）
    (u.perm || []).forEach(function (b) { base.perm.push(b); });
    (u.temp || []).forEach(function (b) { base.temp.push(b); });
    // ④ 牌也移交：合并后仍是"多张牌共用一个单位"，阵亡时一起进弃牌堆（不是阵亡的牌不能丢）
    if (u.srcCard) { (base.mergedCards = base.mergedCards || []).push(u.srcCard); u.srcCard = null; }
    // ⑤ 摘掉新单位（不是阵亡 —— 不进弃牌堆、不触发亡语）
    var i = benchSlotOf(p, u); if (i >= 0) p.bench[i] = null;
    var j = p.field.indexOf(u); if (j >= 0) p.field[j] = null;
    u._left = true;
    sync(base);
    log(g, '  → 与场上基石合并：身材相加、层数 ' + base.stoneLayers + '（现 ' + base.atk + '/' + base.hp + '）');
    return true;
  }

  // ---------------- 目标规格 ----------------
  // 数组形式：[{side,n,filter,label}]，按顺序选
  var TARGET = {
    'SD-03': [{ side: 'ally', n: 1 }],
    'SD-04': [{ side: 'enemy', n: 1 }, { side: 'ally', n: 1 }],
    'SD-09': [{ side: 'enemy', n: 1, filter: function (e) { return e.hp >= 8; } }],
    'SD-20': [{ side: 'enemy', n: 1 }],
    'SD-21': [{ side: 'ally', n: 1, onlyCmd: true }],
    'SD-22': [{ side: 'ally', n: 1 }],
    // ⚠️ GD-04 阿尔忒弥斯的箭已改「先选模式、再选目标」：目标在 `gd04Target` 选择里内定，
    //    不走 TARGET 预选（两模式目标类型不同，预选会让「打城池」永远不可达）。
    'GD-06': [{ side: 'ally', n: 1 }],
    'GD-09': [{ side: 'enemy', n: 2, upTo: true }],   // 卡面「不大于 2 个」⇒ 1 个敌人也能打（2026-11-27 修）
    'GD-12': [{ side: 'ally', n: 1, filter: function (e) { return e.atk >= 5; } }],
    'GD-15': [{ side: 'ally', n: 1, filter: function (e) { return e.atk >= 8; } }],
    'GD-20': [{ side: 'enemy', n: 1, filter: function (e) { return !e.isCommander; } }],
    'GD-24': [{ side: 'enemy', n: 1 }],
    'GD-25': [{ side: 'ally', n: 1 }],
    'ARM SD-3': [{ side: 'ally', n: 1 }],
    'ARM GD-2': [{ side: 'ally', n: 1 }],
    'ARM GD-3': [{ side: 'ally', n: 1 }],
    // ==================== 切片 3 ====================
    'CB-03': [{ side: 'enemy', n: 1 }],
    'CB-05': [{ side: 'enemy', n: 1 }],
    'CB-07': [{ side: 'ally', n: 1, nonCmd: true }],
    'CB-09': [{ side: 'ally', n: 1 }],
    'CB-10': [{ side: 'enemy', n: 1 }],
    'CB-11': [{ side: 'ally', n: 1 }],
    'CB-15': [{ side: 'enemy', n: 1 }],
    'CB-19': [{ side: 'enemy', n: 2 }],
    'CB-21': [{ side: 'ally', n: 1 }],
    'CB-22': [{ side: 'ally', n: 1 }],
    'CB-25': [{ side: 'enemy', n: 1 }],
    // CB-27 天降陨星：Lv1/Lv2 只 1 个目标；**CC-03 Lv3** 时额外可指定 1 个（等额伤害）
    'CB-27': [{ side: 'enemy', n: 1 }, { side: 'enemy', n: 1, cond: function (g, p) { return hasCmdLv(p, 'CC-03', 3); } }],
    // ⚠️ MZ-04 是**单位牌但要选目标**（赋予 1 个我方单位 1 层法术护盾）—— 表里必须有它，否则界面不会进"选目标"
    'MZ-04': [{ side: 'ally', n: 1 }],
    /* ⭐ 2026-11-26：MZ-06 镜庭之主「复制 1 个任意单位的全部增益与特性」——
     *   ① 玩家选（旧实现自动取最强，与卡面"任意"不符）；
     *   ② **跨侧**：我方或敌方都能选（`side:'any'`）；
     *   ③ **排除统帅**（用户裁决：怕强度崩坏与连带 BUG）。 */
    'MZ-06': [{ side: 'any', n: 1, nonCmd: true }],
    'MZ-13': [{ side: 'ally', n: 1 }],
    'MZ-14': [{ side: 'ally', n: 1 }],
    'MZ-15': [{ side: 'enemy', n: 1 }],
    'MZ-16': [{ side: 'enemy', n: 1, nonCmd: true }],
    'MZ-17': [{ side: 'ally', n: 1 }],
    'MZ-18': [{ side: 'enemy', n: 1 }],
    'MZ-19': [{ side: 'enemy', n: 1 }],
    'MZ-21': [{ side: 'ally', n: 1 }],
    'MZ-23': [{ side: 'ally', n: 1, onlyCmd: true }],
    'MZ-25': [{ side: 'ally', n: 1, nonCmd: true }],
    'ARM CB-2': [{ side: 'enemy', n: 1 }],
    'ARM CB-3': [{ side: 'enemy', n: 1 }],
    'ARM MZ-1': [{ side: 'ally', n: 1, nonCmd: true }]
  };
  function specOf(id) { return TARGET[id] || null; }
  function groups(g, p, id) {
    var sp = specOf(id); if (!sp) return null;
    var out = [];
    sp.forEach(function (grp) {
      if (grp.cond && !grp.cond(g, p)) return;               // ⭐ 条件目标组（如 CB-27 的第二个目标只在 CC-03 Lv3 时出现）
      if (grp.side === 'enemyCity') { out.push({ grp: grp, pool: [], city: true }); return; }
      /* ⭐ 2026-11-26：新增 `side:'any'` = **跨侧单段，任选 1 个**（MZ-06 镜庭之主）。
       *   与 SD-04 的"跨侧两段各 1 个"不同：这里只有**一段**、need=1，候选池是双方合并。
       *   ⇒ markTargets 天然支持（合并池 + 全部可点 + need=1），UI 不用改。 */
      var pool = grp.side === 'ally' ? aliveUnits(p)
        : (grp.side === 'any' ? aliveUnits(p).concat(foeUnits(g, p)) : foeUnits(g, p));
      if (grp.onlyCmd) pool = pool.filter(function (u) { return u.isCommander; });
      if (grp.nonCmd) pool = pool.filter(function (u) { return !u.isCommander; });
      if (grp.filter) pool = pool.filter(grp.filter);
      out.push({ grp: grp, pool: pool });
    });
    return out;
  }
  function needTargets(id) { return !!specOf(id); }

  // ---------------- 费用 ----------------
  // 锁链类法术（CC-01 Lv3 的减费范围）：术语表 §五「锁链法术」= 会施加或操作锁链的牌
  var CHAIN_SPELLS = { 'CB-02': 1, 'CB-03': 1, 'CB-10': 1, 'CB-18': 1, 'CB-19': 1, 'CB-20': 1, 'CB-25': 1, 'ARM CB-3': 1 };
  // 增益型法术（MZ-12 万镜之壁的减费范围）：《镜庭卡牌评估》§"增益型（5 张）"
  var BUFF_SPELLS = { 'MZ-13': 1, 'MZ-14': 1, 'MZ-17': 1, 'MZ-20': 1, 'MZ-21': 1,
    // 征途增益法术（给 MZ-X01 计数；标准模式抽不到这些卡，因此无副作用）
    'GD-X02': 1, 'SD-X02': 1, 'MZ-X02': 1 };
  function cmdIs(p, id, minLv) { return hasCmdLv(p, id, minLv); }
  /* ⭐ 2026-11-19 修：动态减费钩子改成**可注册多个**。
   *   旧版只有 `HOOKS.costOf` 一个槽，而 `journey_mods.js` 调的是 `M.registerCostHook`——
   *   那个 API **根本不存在**，`M.registerCostHook && ...` 静默短路 ⇒ 道具「背水」
   *   （我方城血少于一半时此牌费用 −2）**从来没生效过**，玩家在补给里花 1.6 VP 买了个空。
   *   ⇒ 现在：数组式注册 + 求和；`HOOKS.costOf` 保留兼容。 */
  var COST_HOOKS = [];
  function costOf(c, p) {
    var id = c.cardId || c.id;
    var base = c.def.cost + (c.costMod || 0);
    var dyn = 0;
    COST_HOOKS.forEach(function (fn) { dyn += (fn(c, p) || 0); });
    if (HOOKS.costOf) dyn += (HOOKS.costOf(c, p) || 0);      // 兼容旧槽位
    base -= dyn;
    /* ⭐ 征途 MZ-X01 受光之镜（2026-11-27 修）：本牌局我方每打出 1 张增益法术 → 此牌费用 −1，最低 5。
     *   旧实现把减费绑在「**场上已有**受光之镜」上（还会逐张实例改 `costMod`）⇒ 12 费的镜子
     *   必须先花满 12 费打出第一张，之后才有减费，实测连打三张增益法术是 12→12→12，等于永不生效。
     *   ⇒ 改为**牌局级计数**（记在玩家身上）：后抽到的、洗回牌库再抽到的都自动吃到，也不会重复减。
     *   ⚠️ `p` 在 UI 的费用预览里可能是 undefined（`ui_v2` 用 try 兜），所以这里必须容错。 */
    if (id === 'MZ-X01') base = Math.max(5, base - ((p && p.buffSpellsPlayed) || 0));
    var red = 0;
    // CC-01 周瑜 Lv3（此牌存活时）：我方所有**锁链类**法术牌费用 −1
    if (cmdIs(p, 'CC-01', 3) && CHAIN_SPELLS[id]) red += 1;
    // CC-03 诸葛亮 Lv2（此牌在场时）：我方**各处**的「天降陨星」费用 −2
    if (cmdIs(p, 'CC-03', 2) && id === 'CB-27') red += 2;
    // MZ-12 万镜之壁（此牌在场时）：我方**增益型**法术费用 −1
    if (BUFF_SPELLS[id] && allUnits(p).some(function (u) { return alive(u) && u.cardId === 'MZ-12'; })) red += 1;
    return Math.max(0, base - red);
  }
  function payFrom(p, c) {
    var cost = costOf(c, p);
    if (cost <= p.energy) { p.energy -= cost; return { src: 'energy', amount: cost }; }
    return null;
  }
  /* ⭐ 2026-10-25（S2-07）：把「能不能打」拆成「为什么不能打」。
     之前 UI 只能拿到一个布尔，只好把四种原因一起弹给玩家（"费用不足 / 阶段不符 / 目标不足"），
     等于没说。现在判定链只写一遍，canPlay = whyNot(...) === null，UI 按返回码说一句人话。
     ⚠️ 返回码是**稳定契约**：加新卡的特殊条件时，在这里加分支，别在 UI 里猜。 */
  function whyNot(g, p, c) {
    // ⭐ 2026-10-29 用户裁决：只有行动方（g.active）能打牌——非行动方一律 'turn'。
    //    （反应窗口里对手过牌后你会自然成为行动方；这条同时堵住「对手行动段打军备/单位/法术」的洞）
    if (g.active !== p.idx) return 'turn';
    var cost = costOf(c, p);
    if (c.kind === 'arm') {
      if (cost > p.supply) return 'supply';
      // ⭐ 2026-10-28 用户裁决：军备每个选项**每回合限用 1 次**（下回合恢复）
      if (p.armUsedTurn && p.armUsedTurn[c.tier]) return 'armused';
    }
    else if (cost > p.energy) return 'cost';
    if (c.kind === 'commander') {
      var liveCmd = cmdUnit(p, c.cardId);
      if (!liveCmd) return null;                       // 场上没有**同名**统帅 → 作为新统帅单位打出
      if ((liveCmd.level || 1) >= CMD_MAX_LV) return 'cmdmax';
      return upgradeReady(g, p, liveCmd) ? null : 'upgrade';   // 同名才能升（异名不会走到这里）
    }
    // ⚠️ 与阶段无关的合法性检查 —— **放在"阶段限制"之前**，两个理由：
    //   ① 战斗中同样要过（否则会出现"能点、但没有合法目标、点了没反应"的假卡死）；
    //   ② **单位牌也要过** —— MZ-04 双镜相照「打出此牌时，赋予 1 个我方单位 1 层法术护盾」是必须选目标的单位。
    var gs = groups(g, p, c.id || c.cardId);
    if (gs) {
      var need = 0, have = 0;
      /* ⭐ 2026-11-27 修（GD-09 宙斯的雷霆）：支持卡面「**不大于 N 个**」的至多语义。
       *   旧实现一律把 `n` 当"必须正好 N 个"，于是 GD-09 在敌方只有 1 个单位时 whyNot='target'
       *   —— 卡面写着"不大于 2 个"，实战却灰着打不出（`card_test` 那条用例摆了正好 2 个靶子，
       *   名字承诺了"至多"、断言没覆盖，所以一直没抓到）。
       *   ⇒ 标了 `upTo:true` 的目标组：需要数 = min(n, 候选数)，但**至少 1**（没有候选仍然不能打）。 */
      gs.forEach(function (x) {
        var n = x.grp.n || 1;
        need += x.grp.upTo ? Math.max(1, Math.min(n, x.pool.length)) : n;
        if (x.city) have++; else have += Math.min(x.pool.length, n);
      });
      if (have < need) return 'target';
    }
    var isUnit = (c.def.type === '单位');
    if (isUnit) {
      if (g.combat) return (g.combat.beat === 2 && g.active === p.idx && g.stack.length === 0) ? null : 'phase';
      return g.stack.length === 0 ? null : 'stack';
    }
    // 法术：先过"阶段限制"（注意：这里**不能提前 return null**，后面还有卡牌特有条件要过）
    if (g.combat) {
      var spd = c.def.spell_speed;
      // ⭐ 2026-10-28：第 2 拍 = 防守方的完整行动段，行动法术也能打；其余战斗拍仍只放行瞬时/同步
      var slowOK = (spd === '行动' && g.combat.beat === 2);
      if (!(spd === '瞬时' || spd === '同步' || slowOK)) return 'phase';
    } else if (g.stack.length) {
      if (c.def.spell_speed === '行动') return 'stack';
    }
    if ((c.id || c.cardId) === 'MZ-24' && !g.stack.length) return 'needstack';   // 千重之限：没有可反制的
    if (c.id === 'SD-04' && !p.diedThisTurn) return 'died';
    if (c.id === 'SD-21' && !p.diedThisTurn) return 'died';
    if (c.id === 'SD-13' && !p.discard.some(function (x) { return x.kind === 'commander'; })) return 'discard';
    if (c.id === 'SD-16' && !foeUnits(g, p).length) return 'noFoeUnit';
    if (c.id === 'SD-06' && !aliveUnits(p).length) return 'noAllyUnit';
    return null;
  }
  function canPlay(g, p, c) { return whyNot(g, p, c) === null; }
  // 军备选项牌转成"卡实例"
  function armInst(p, tier) {
    var a = ARM[p.faction + '-' + tier]; if (!a) return null;
    // ⚠️ 单位类军备的兵身材必须从卡面解析（"1/1" / "0/1 基石（…）"），不能写死
    var st = [0, 1], m = /(\d+)\s*\/\s*(\d+)/.exec(a.effect || '');
    if (a.type === '单位' && m) st = [+m[1], +m[2]];
    /* ⭐ 2026-11-19：军备的关键词从**卡面文本**取（军备数据没有 keywords 字段）。
     *   目前只有「基石」一类：卡面写 `0/1 基石` ⇒ 关键词列补上「基石」，
     *   这样 `keystoneMerge()` 才能按关键词统一处理军备 / 常规 / 将来的新基石单位。
     *   ⚠️ 只有「基石」在白名单里；其余关键词仍以卡面文字为准，勿顺手扩成"文本里出现即入表"。 */
    var kw = /基石/.test(a.effect || '') ? '基石' : '';
    return { uid: nid(), def: { id: 'ARM ' + p.faction + '-' + tier, name: a.name, cost: a.supply_cost, type: a.type === '单位' ? '单位' : '法术', spell_speed: a.spell_speed || null, atk: st[0], hp: st[1], effect: a.effect, keywords: kw }, cardId: 'ARM ' + p.faction + '-' + tier, owner: p.idx, kind: 'arm', tier: tier, arm: a };
  }

  // ---------------- 统帅升级条件（⭐ 数据驱动 · 2026-10-12 v2.11）----------------
  // 口径：`levels[N-1].upgrade_cond` = **从 LvN 升到 Lv(N+1)** 的条件（最后一级写「—」= 无）。
  //   ⇒ 要升到 Lv3，读的是 **Lv2 行**的 upgrade_cond。
  // ⚠️ 旧版两个坑（2026-10-12 修）：
  //   ① 阈值与进度串**写死在引擎里**（CH-01 hp≥10 / GC-01 击杀≥2）→ 加新统帅会静默失效；
  //   ② `upgradeInfo` 取 `levels[p.cmd.level]` —— **多偏一级**（Lv1 时显示的是"升 Lv3 的条件"）。
  var CMD_MAX_LV = 3;
  // ⭐ 2026-10-12 v3.0：扩到**全部 12 位统帅**。`read(u, p)` —— u = 该统帅场上的单位实例，p = 其拥有者。
  //    ⚠️ 表内**顺序即优先**：更具体的写法放前面（如"累计击杀 6 个敌方单位" vs "击杀 1 个敌方统帅"）。
  var COND_PAT = [
    { re: /生命值不小于\s*(\d+)/,                    read: function (u) { return u.hp; } },
    { re: /完成\s*(\d+)\s*次击杀/,                   read: function (u) { return u.killCount || 0; } },
    { re: /敌方阵亡\s*(\d+)\s*个单位/,               read: function (u) { return u.killCount || 0; } },
    { re: /我方为\s*(\d+)\s*个敌方单位施加锁链/,     read: function (u, p) { return p.chainApplied || 0; } },
    { re: /「火攻」成功施放\s*(\d+)\s*次/,           read: function (u, p) { return p.fireCount || 0; } },
    { re: /我方打出\s*(\d+)\s*次天降陨星/,           read: function (u, p) { return p.meteorCount || 0; } },
    { re: /我方施放\s*(\d+)\s*次「织镜」/,           read: function (u, p) { return p.weaveCount || 0; } },
    { re: /本牌局我方造成\s*(\d+)\s*点法术伤害/,     read: function (u, p) { return p.spellDmgDealt || 0; } },
    { re: /攻击力不小于\s*8\s*的单位累计攻击\s*(\d+)\s*次/, read: function (u, p) { return p.bigAtkAttacks || 0; } },
    { re: /本牌局我方累计击杀\s*(\d+)\s*个敌方单位/, read: function (u, p) { return p.killUnits || 0; } },
    { re: /本牌局我方击杀\s*(\d+)\s*个敌方统帅/,     read: function (u, p) { return p.killCmdrs || 0; } },
    { re: /此牌存活\s*(\d+)\s*个回合/,               read: function (u) { return u.survivedTurns || 0; } },
    { re: /本牌局我方打出\s*(\d+)\s*次「协议」牌/,   read: function (u, p) { return p.protocolCount || 0; } }
  ];
  // 无法用"文本里的单个数字"表达的条件（「又有 1 个其他统帅阵亡」= 累计 2）单独兜底
  var COND_SPECIAL = [
    { re: /其他统帅阵亡/, need: function (toLevel) { return toLevel >= 3 ? 2 : 1; }, read: function (u) { return u.otherCmdDeaths || 0; } }
  ];
  // 解析「升到 toLevel」的条件；解析不出（含「—」/空）→ **无条件**（恒可升级）
  function condAt(id, toLevel) {
    var lvls = (CMDR[id] || {}).levels || [];
    var text = (((lvls[toLevel - 2]) || {}).upgrade_cond) || '';
    /* ⭐ 2026-11-19：升级条件允许**按模式覆写**（征途通过 HOOKS 注册，标准模式不注册）。
     *   起因：`CH-01` 拉美西斯的 Lv2→Lv3 门槛**两个模式不同** —— 标准 20（主表），征途 15（用户 2026-11-16 裁决）。
     *   ⛔ 旧实现是靠手改 `data/slice_v1.js` 做到的 ⇒ 同一份数据被两个模式共用，
     *      标准模式也被拖成 15（比设计低），而数据一重新生成就丢。现在改成模式级注入。 */
    if (HOOKS.upgradeCond) { var _ov = HOOKS.upgradeCond(id, toLevel); if (_ov) text = _ov; }
    for (var i = 0; i < COND_PAT.length; i++) {
      var m = COND_PAT[i].re.exec(text);
      if (m) return { text: text, need: +m[1], get: COND_PAT[i].read };
    }
    for (var j = 0; j < COND_SPECIAL.length; j++) {
      if (COND_SPECIAL[j].re.test(text)) return { text: text, need: COND_SPECIAL[j].need(toLevel), get: COND_SPECIAL[j].read };
    }
    return { text: text || '—', need: null, get: null };
  }
  function upgradeReady(g, p, u) {                    // u = 场上那个统帅单位（多统帅：按单位判，不看全局槽）
    if (!u) return true;
    if ((u.level || 1) >= CMD_MAX_LV) return false;
    var k = condAt(u.cardId, (u.level || 1) + 1);
    return (k.need === null) ? true : (k.get(u, p) >= k.need);
  }
  function upgradeInfo(g, p, c) {
    var u = (c && c.uid && c.isCommander) ? c : (c && c.cardId ? cmdUnit(p, c.cardId) : null);
    if (!u) return null;                              // 场上没有同名统帅 → 这张牌是"新上场"，不谈升级
    if ((u.level || 1) >= CMD_MAX_LV) return null;    // 已满级 → 界面不再提示"升级条件"
    var k = condAt(u.cardId, (u.level || 1) + 1);
    var prog = (k.need === null) ? '—' : (k.get(u, p) + ' / ' + k.need);
    return { text: k.text, prog: prog, ok: upgradeReady(g, p, u), next: (u.level || 1) + 1 };
  }

  // ---------------- 出牌 ----------------
  function play(g, p, c, tgtList, opts) {
    opts = opts || {};
    if (!canPlay(g, p, c)) return false;
    var cost = costOf(c, p);
    if (c.kind === 'arm') {
      p.supply -= cost;
      // ⭐ 每档每回合 1 次：打上本回合已用标记（doTurnStart 清零）
      p.armUsedTurn = p.armUsedTurn || {};
      p.armUsedTurn[c.tier] = 1;
    } else p.energy -= cost;
    g.passCount = 0;

    // 指挥官
    if (c.kind === 'commander') {
      var liveCmd = cmdUnit(p, c.cardId);
      if (!liveCmd) {
        var u = mkUnit(c.def, p.idx, { isCmd: true, level: 1 });
        var placed = pushBench(g, p, u, opts.slot, opts);
        // ⭐ 裁决（2026-11-03）：统帅牌**打出时不进弃牌堆**——牌跟着单位留在场上，
        //    **阵亡才入堆**（与常规单位同一口径）。旧裁决（2026-10-19 A）作废。
        //    ⇒ 弃牌堆的唯一来源变成「单位阵亡」，SD-13 因此从"捞打出的统帅"变为"捞阵亡的统帅"。
        if (placed) {
          if (HOOKS.onCommanderSummoned) HOOKS.onCommanderSummoned(g, p, c, u); else u.srcCard = c;
        }
        log(g, 'P' + (p.idx + 1) + ' 打出统帅【' + c.def.name + '】Lv1（' + u.atk + '/' + u.hp + '）');
        if (p.pendingBuff && p.pendingBuff.kind === 'unit') { buff(g, u, p.pendingBuff.atk, p.pendingBuff.hp, 'perm'); p.pendingBuff = null; }
        if (p.pendingBuff && p.pendingBuff.kind === 'commander') { buff(g, u, p.pendingBuff.atk, p.pendingBuff.hp, 'perm'); p.pendingBuff = null; }
        cmdTraits(g, p, u); cmdStatic(g, p, u); cmdOnPlay(g, p, u); applyAuras(g);
        syncCmdView(p);
      } else {
        var lv = CMDR[c.cardId].levels[liveCmd.level || 1];   // 当前等级（1-based）→ 下一级那一行（0-based）
        buff(g, liveCmd, lv.atk_gain, lv.hp_gain, 'perm');
        liveCmd.level = (liveCmd.level || 1) + 1;
        pushFx(g, { t: 'levelup', uid: liveCmd.uid, lv: liveCmd.level, name: liveCmd.name, owner: liveCmd.owner });   // ⭐ FX：晋升
        cmdTraits(g, p, liveCmd);        // MC-03 的增幅随等级提高
        syncCmdLevel(g, p, liveCmd);     // 该等级 stats 行里的新关键词
        log(g, 'P' + (p.idx + 1) + ' 升级【' + c.def.name + '】→ Lv' + liveCmd.level + '（' + liveCmd.atk + '/' + liveCmd.hp + '）');
        if (c.cardId === 'GC-01' && liveCmd.level === 2) { foeOrder(g, p, function (e) { return e.hp >= 5; }).forEach(function (e) { damage(g, e, 2, 'spell'); }); log(g, '  └ 阿喀琉斯 Lv2：对敌方生命值≥5 的单位各 2 点'); }
        cmdOnUpgrade(g, p, liveCmd); applyAuras(g);
        syncCmdView(p);
        // ⭐ 裁决（2026-11-03）：升级消耗的同名统帅牌**也不进弃牌堆**——
        //    它没有变成单位，也就没有"阵亡"这一步；入堆的唯一条件是单位阵亡。
        if (HOOKS.onCommanderUpgraded) HOOKS.onCommanderUpgraded(g, p, c);
        log(g, '  └ 升级消耗的同名统帅牌离开牌局（不进弃牌堆）');
      }
      return 'commander';
    }

    // 单位
    if (c.def.type === '单位') {
      // ⚠️ 军营满 → 替换最弱的逻辑**只在 pushBench 里**（这里曾重复一份，改动时容易分叉）
      var nu = mkUnit(c.def, p.idx, { token: c.kind === 'arm' });
      var placedU = pushBench(g, p, nu, opts.slot, opts);      // opts.slot = 指定格位；opts.replaceUid = 满军营时替换谁
      // ⭐ 裁决（2026-11-03）：牌跟着单位留在场上，**阵亡才进弃牌堆**（弃牌堆的唯一来源）。
      if (placedU && c.kind !== 'arm') {
        // 钩子：征途模式把牌洗回牌库并清空 srcCard；未注册 = 原行为（牌跟着单位）
        if (HOOKS.onUnitCardPlaced) HOOKS.onUnitCardPlaced(g, p, c, nu); else nu.srcCard = c;
      }
      log(g, 'P' + (p.idx + 1) + ' 打出单位【' + c.def.name + '】（' + nu.atk + '/' + nu.hp + '）');
      if (p.pendingBuff && p.pendingBuff.kind === 'unit') { buff(g, nu, p.pendingBuff.atk, p.pendingBuff.hp, 'perm'); p.pendingBuff = null; }
      // CB-06 丹杨兵：「本牌局我方下一张打出的**赤壁单位牌**获得 +1/+1（保留至生效）」
      if (p.pendingBuff && p.pendingBuff.kind === 'cbunit' && c.def.faction_code === 'CB') {
        buff(g, nu, p.pendingBuff.atk, p.pendingBuff.hp, 'perm');
        log(g, '  └ 【丹杨兵】预置的 +1/+1 生效');
        p.pendingBuff = null;
      }
      if (p.grantedTriggers) { nu.grantedFx = true; }
      fireUnit(g, nu, 'play');
      // ⭐ 需要**选目标**的单位牌（MZ-04 双镜相照）：目标走 tgtList
      //   （人类来自棋盘点选 / AI 来自 pickTargets；合法性已在 canPlay 的 groups() 里校验过）
      if (c.cardId === 'MZ-04') {
        var tg = (tgtList || [])[0];
        if (tg && alive(tg)) grantKw(g, tg, '法术护盾', 'perm');
        else log(g, '  └ 【双镜相照】没有合法目标 → 未赋予护盾');
      }
      /* ⭐ 2026-11-26：MZ-06 镜庭之主「复制 1 个任意单位的全部增益与特性」。
       *   目标由玩家选（TARGET `side:'any', nonCmd`）⇒ 必须在这里拿 `tgtList`，
       *   因为 `fireUnit(g,u,evt)` 只传 (g,u) 拿不到目标。 */
      if (c.cardId === 'MZ-06') {
        var tg6 = (tgtList || [])[0];
        if (tg6 && alive(tg6)) copyAll(g, nu, tg6);
        else log(g, '  └ 【镜庭之主】没有合法目标 → 无从复制');
      }
      if (p.grantedTriggers) { buff(g, nu, 1, 0, 'perm', true); }
      /* ⭐ 基石（阵营关键词）：**任何**带「基石」的单位（军备选项 / 常规牌 / 将来新增）都在这里合并。
       *   顺序说明：排在 `fireUnit(play)` 之后 —— 「打出时」触发仍算在**打出的那张牌**身上；
       *   它给自己上的增益（走 `buff()`）会在合并时随 perm / temp 一起移交给存活的基石。
       *   合并成功后新单位已被摘掉，不再跑下面的军备落地效果。 */
      var merged = keystoneMerge(g, p, nu);
      if (!merged && c.kind === 'arm' && ARM_UNIT_FX[c.cardId]) ARM_UNIT_FX[c.cardId](g, p, nu);
      applyAuras(g);
      return 'unit';
    }

    // 法术 / 军备法术
    var SPD_CN = { '行动': '慢速', '同步': '快速', '瞬时': '瞬发' };
    log(g, 'P' + (p.idx + 1) + ' 打出' + (c.kind === 'arm' ? '军备选项' : '法术') + '【' + c.def.name + '】（' + (SPD_CN[c.def.spell_speed] || '—') + '）');
    // ⭐ 切片 3：法术打出的计数与钩子
    //   MZ-05 数重之眼（我方打出法术 → +1/+0）· MZ-08 叠影术士（回合结束检查本回合有无打法）
    //   MZ-22 往返之映（本回合已打出过的法术）· 军备 MZ-3 远见之镜（本牌局第 6 次）· MC-02 Lv3
    p.spellPlayedTurn = (p.spellPlayedTurn || 0) + 1;
    p.spellsPlayedGame = (p.spellsPlayedGame || 0) + 1;
    // 征途：协议牌计数（机械造物主的升级条件用）
    if (c.cardId === 'DM-04' || c.cardId === 'DM-05' || c.cardId === 'DM-06') p.protocolCount = (p.protocolCount || 0) + 1;
    // ⭐ 征途 MZ-X01 受光之镜：本牌局我方每打出 1 张增益法术 → 此牌费用 −1（下限 5 在 costOf 里夹）
    //   ⛔ 别改回「逐张实例扣 costMod」：那样新抽到的、复制出来的实例拿不到，且离场再回库会重复扣。
    if (BUFF_SPELLS[c.cardId]) p.buffSpellsPlayed = (p.buffSpellsPlayed || 0) + 1;
    (p.spellIdsThisTurn = p.spellIdsThisTurn || []).push(c.cardId);
    if (hasCmdLv(p, 'MC-02', 3)) {
      var s2 = strongest(p);
      if (s2) { buff(g, s2, 1, 1, 'perm', true); log(g, '  └ 【映心照法 Lv3】我方打出法术 → 最强单位 ' + s2.name + ' +1/+1'); }
    }
    fireAll(g, p, 'spellPlayed');
    if (g.combat && g.combat.beat === 5 && p.idx === g.combat.def.idx) g.combat.defActed = true;   // 拍 5 防守方有动作
    /* ⭐⭐ 2026-11-19 用户裁决：**模式选择发生在「打出时」，早于入栈**（LoR / MTG 的 modal 牌都如此）。
     *   旧实现是「入栈 → 双方过牌 → 结算时才弹二选一」，两个问题：
     *     ① 对手在**不知道模式**的情况下就要决定是否响应（信息不对称，且模态牌的价值正来自"事先声明"）；
     *     ② 该牌若被【千重之限】反制，模式的弹窗却已经弹过 —— 玩家先做了选择，牌却被整张抹掉。
     *   ⇒ 现在：先弹选择 → 选完才 `finishCast()` 入栈 → 栈中照常结算（模式已固化在 `c.mode`）。 */
    if (CAST_CHOICE[c.cardId] && c.mode == null) {
      if (startCastChoice(g, p, c, tgtList)) return 'choice';
      // 没有选择可做（例：阿尔忒弥斯只剩城池分支）→ 直接继续
    }
    return finishCast(g, p, c, tgtList);
  }
  /* 打出→入栈/结算的收尾（原 play() 尾部原样搬出，供"选完模式后再继续"复用） */
  /* 卡面写「或」、且**在结算前**就必须确定的模式选择：
   *   mz14 → 先选模式；目标已由 TARGET 预选（两模式同目标，先后无所谓）
   *   gd04 → 先选模式、**再选目标**（两模式目标类型不同：单位 / 城池） */
  var CAST_CHOICE = { 'MZ-14': 'mz14', 'GD-04': 'gd04' };
  function startCastChoice(g, p, c, tgtList) {
    var type = CAST_CHOICE[c.cardId];
    if (type === 'gd04') {
      var units = foeUnits(g, p).filter(function (x) { return alive(x) && !x.isCommander; });
      if (!units.length) {                    // 没有合法单位目标 → 只剩城池分支，不必弹窗
        c.mode = 1;
        log(g, '  → 敌方没有非统帅单位 → 直接走「对城池造成 1 点」');
        return false;
      }
      queueChoice(g, {
        type: 'gd04', owner: p.idx, card: c, targets: tgtList || [], pendingCast: true,
        opts: [{ label: '对 1 个敌方单位造成 3 点', idx: 0 }, { label: '对敌方城池造成 1 点', idx: 1 }]
      });
      log(g, '  → 双模：先选模式，再选目标（选定后才入栈）');
      return true;
    }
    var t0 = (tgtList || [])[0];
    queueChoice(g, {
      type: 'mz14', owner: p.idx, card: c, targets: tgtList || [], pendingCast: true,
      uid: t0 && t0.uid, name: t0 && t0.name
    });
    log(g, '  → 需先选定模式；选定后才进入法术栈（栈深仍为 ' + g.stack.length + '）');
    return true;
  }
  function finishCast(g, p, c, tgtList) {
    var speed = c.def.spell_speed;
    if (speed === '瞬时') {                       // 瞬时：即结算，不占行动、不交优先权
      // ⭐ 拍 7：打出「瞬时」也算**追加** → 过牌计数归零（打断连续过牌）
      if (g.combat && g.combat.beat === 7) g.combat.pass7 = 0;
      resolveSpell(g, p, c, tgtList);
      if (HOOKS.onSpellResolved) HOOKS.onSpellResolved(g, p, c); else toDiscard(g, p, c);
      applyAuras(g); return 'instant';
    }
    if (speed === '行动' && (g.stack.length || (g.combat && g.combat.beat !== 2))) {
      log(g, '  → 栈非空或战斗段（拍 2 以外），行动法术打不出'); return false;
    }
    g.stack.push({ caster: p, card: c, targets: tgtList });
    if (g.combat) g.combat.afterStack = g.combat.beat;      // 战斗段：结算后回到当前这一拍
    // ⭐ 拍 7：只要有人还愿意追加，过牌计数就归零 → 打断"连续过牌"，战斗不结算
    if (g.combat && g.combat.beat === 7) g.combat.pass7 = 0;
    // ⭐ 2026-10-28 用户裁决：法术打出**不交权**，只有「过牌」才把机会交给对方；
    //    栈在双方都过牌后结算（见 step 的 stackPass>=2）。
    g.stackPass = 0; g.stackCaster = p.idx;
    log(g, '  → 进入法术栈（栈深 ' + g.stack.length + '）');
    return 'stack';
  }
  function resolveSpell(g, p, c, t) {
    var prev = CAST_BY; CAST_BY = p.idx;                  // ⭐ MC-02 的"法术伤害 +1"要知道施放者
    var prevBuffOn = g._fxBuffOn; g._fxBuffOn = true;     // ⭐ FX：法术/技能期间的 buff/heal 才可见
    if (c.kind === 'arm') { var f = ARM_FX[c.cardId]; if (f) f(g, p, t || []); }
    else { var s = SPELL[c.cardId]; if (s) s(g, p, t || [], c); else log(g, '  → ⚠️ ' + c.cardId + ' 的效果尚未实现'); }
    CAST_BY = prev;
    g._fxBuffOn = prevBuffOn;
    applyAuras(g);
  }
  // ⭐ 栈里"是否还有**活的**项" —— `defer` 项（拍 4–6 的「火攻」）不算，
  //    否则拍 4 / 拍 6 的过渡会被永远卡住（step 会一直以为"栈还没走完"）。
  function liveStack(g) { return g.stack.some(function (it) { return !it.defer; }); }
  // `force` = 拍 7：连 `defer` 项一起求值（那一刻 cb.pairs 已经确定）。
  function resolveStack(g, force) {
    var held = [];
    while (g.stack.length) {
      var top = g.stack.pop();
      if (top.defer && !force) { held.unshift(top); continue; }     // 拍 4–6：推迟，原序保留在栈上
      var prev = CAST_BY; CAST_BY = top.caster ? top.caster.idx : -1;   // 技能也算「法术伤害」的施放者（
      // ⭐ 2026-10-29 用户裁决：**所有来自单位的技能**，结算前原单位阵亡 → 结算时失效
      if (top.src && !alive(top.src)) {
        log(g, '  ⟵ 技能【' + top.skillName + '】的原单位已阵亡 → 失效');
        CAST_BY = prev; continue;
      } //（原注释续：供 MC-02 的"法术伤害 +1"要知道施放者）
      if (top.fn) { log(g, '  ⟵ 结算技能【' + top.skillName + '】'); top.fn(g); CAST_BY = prev; continue; }
      log(g, '  ⟵ 结算法术【' + top.card.def.name + '】');
      resolveSpell(g, top.caster, top.card, top.targets);
      if (HOOKS.onSpellResolved) HOOKS.onSpellResolved(g, g.players[top.caster.idx], top.card);
      else toDiscard(g, g.players[top.caster.idx], top.card);
      CAST_BY = prev;
    }
    if (held.length) g.stack = held.concat(g.stack);
    g.stackPass = 0;
  }

  function fireUnit(g, u, evt) { var t = TRIG[u.cardId]; if (t && t[evt]) t[evt](g, u); }

  /* ⭐ 协议（征途）：单位身上挂的**动态特性**，同名不可叠加。
   *   引擎只给触发点，效果由外部 MUF.defineProtocol 注册。
   *   没有协议的单位直接返回 ⇒ 标准模式零影响。 */
  var PROTOCOLS = {};
  function fireProtocol(g, u, evt) {
    if (!u || !u.protocols) return;
    for (var name in u.protocols) {
      var h = PROTOCOLS[name];
      if (h && h[evt]) h[evt](g, u);
    }
  }
  function addProtocol(g, u, name) {
    if (!u || !name) return false;
    u.protocols = u.protocols || {};
    if (u.protocols[name]) return false;      // 同名不可叠加
    u.protocols[name] = 1;
    log(g, '  └ ' + u.name + ' 获得协议「' + name + '」' + (u.reportProtocols !== false ? '' : ''));
    return true;
  }
  function fireAll(g, p, evt) { allUnits(p).forEach(function (u) { fireUnit(g, u, evt); }); }

  /* ⭐ 统帅技能注册表（2026-11-16）：让新统帅可以"注册"而不是"改引擎"。
   *   老统帅（12 位）仍然走下面的 if 链，行为完全不变；
   *   CMD_FX 里没有某个 id 时，这四处前置调用直接返回。 */
  var CMD_FX = {};
  function fireCmdFx(evt, g, p, u) {
    var fx = CMD_FX[u.cardId];
    if (fx && fx[evt]) fx[evt](g, p, u);
  }
  function cmdStatic(g, p, u) {  // 阿喀琉斯 Lv1
    fireCmdFx('static', g, p, u);
    if (u.cardId === 'GC-01' && p.idx === g.token && p._achillesTurn !== g.turn) {
      p._achillesTurn = g.turn; buff(g, u, 0, 2, 'temp'); log(g, '  └ 阿喀琉斯：本回合持进攻权 → +0/+2');
    }
  }
  // ⭐ 切片 3：统帅的「静态特性」（随等级变化，打出 / 升级时都要重算）
  function cmdTraits(g, p, u) {
    fireCmdFx('traits', g, p, u);
    // MC-03 镜外无名：此牌受到的增益提高 50%（Lv1）/ 100%（Lv2+）
    if (u.cardId === 'MC-03') u.amp = (u.level >= 2) ? 1.0 : 0.5;
  }
  // 统帅**升级时**：把该等级 stats 行里的新关键词补上；护盾按该等级的「×N」补齐
  //   ⚠️ 统帅的 atk/hp 走增量（+X/+Y），但**关键词与护盾层数是"该等级的身材"**（绝对值）。
  //      如 CC-01：Lv1 `2/3 · 法术护盾 ×1` → Lv3 `+2/+2 · 法术护盾 ×2`。
  function syncCmdLevel(g, p, cu) {
    fireCmdFx('level', g, p, cu);
    var def = CMDR[cu.cardId]; if (!def) return;
    var line = ((def.levels[cu.level - 1] || {}).stats) || '';
    kwsOf(line.split('·').slice(1).join('·')).forEach(function (k) {
      if (k === '法术护盾') return;                     // 护盾按层数单独处理（下面）
      if (!hasKw(cu, k)) { cu.keywords.add(k); log(g, '  └ ' + cu.name + ' 获得【' + k + '】'); }
    });
    var fs = cmdFaceShield(def, cu.level);
    if (fs > (cu.shield || 0)) { cu.shield = fs; cu.keywords.add('法术护盾'); log(g, '  └ ' + cu.name + ' 的法术护盾补至 ' + fs + ' 层'); }
  }
  // ⭐ 切片 3：统帅的「打出此牌时」触发
  function cmdOnPlay(g, p, u) {
    fireCmdFx('onPlay', g, p, u);
    // CC-01 周瑜 Lv1：打出此牌时（以及回合开始时）在手牌中生成 1 张「连锁」
    if (u.cardId === 'CC-01') { grantChainCard(g, p); }
    // CC-03 诸葛亮 Lv1：打出此牌时（以及回合开始时）从「夜观天象」/「天降陨星」中二选一进手牌
    if (u.cardId === 'CC-03') { queueChoice(g, { type: 'csPick', owner: p.idx }); log(g, '  └ 【诸葛亮 Lv1】请从『夜观天象』或『天降陨星』中选择 1 张加入手牌'); }
    // CH-03 克利奥帕特拉 Lv1：打出此牌时，赋予我方各处统帅 +0/+2
    if (u.cardId === 'CH-03') {
      var nCh = 0; allUnits(p).forEach(function (x) { if (alive(x) && x.isCommander) { buff(g, x, 0, 2, 'perm', true); nCh++; } });
      log(g, '  └ 【克利奥帕特拉 Lv1】打出时：我方 ' + nCh + ' 处统帅各 +0/+2');
    }
    // GC-03 珀尔修斯 Lv1：打出此牌时，此牌 +2/+2（攻击时那份在 TRIG.attack）
    if (u.cardId === 'GC-03') { buff(g, u, 2, 2, 'perm', true); log(g, '  └ 【珀尔修斯 Lv1】打出时：+2/+2'); }
  }
  // ⭐ 切片 3：统帅的「升级时」触发
  function cmdOnUpgrade(g, p, u) {
    var lv = u.level;
    fireCmdFx('onUpgrade', g, p, u);
    // CC-02 黄盖 Lv3：升级时，赋予我方所有单位决斗和 +2/+2
    if (u.cardId === 'CC-02' && lv >= 3) {
      var n = 0; allUnits(p).forEach(function (x) { grantKw(g, x, '决斗', 'perm'); buff(g, x, 2, 2, 'perm', true); n++; });
      log(g, '  └ 【黄盖 Lv3】升级时：我方 ' + n + ' 个单位获得决斗与 +2/+2');
    }
    // MC-03 镜外无名 Lv3：升级时，在手牌中生成 2 张「镜花水月」
    if (u.cardId === 'MC-03' && lv >= 3) {
      for (var i = 0; i < 2; i++) pushHand(g, p, inst(CARD['MZ-25'], p.idx, 'regular'));
      log(g, '  └ 【镜外无名 Lv3】升级时：在手牌中生成 2 张「镜花水月」');
    }
    // CH-02 图特摩斯 Lv2：升级时，立即召唤 1 个法老战车
    if (u.cardId === 'CH-02' && lv >= 2) { summon(g, p, 'SD-26'); log(g, '  └ 【图特摩斯 Lv2】升级时：召唤 1 个法老战车'); }
    // CH-03 克利奥帕特拉 Lv2：升级时，手牌生成 1 张「克利奥帕特拉七世」并赋予我方各处统帅 +0/+3
    if (u.cardId === 'CH-03' && lv >= 2) {
      // ⚠️ 2026-10-18 修：统帅在 CMDR 表 —— 旧写法 CARD['CH-03'] = undefined ⇒ inst() 抛 "Cannot read properties of undefined (reading 'id')"
      pushHand(g, p, inst(CMDR['CH-03'], p.idx, 'commander'));
      var nCh2 = 0; allUnits(p).forEach(function (x) { if (alive(x) && x.isCommander) { buff(g, x, 0, 3, 'perm', true); nCh2++; } });
      log(g, '  └ 【克利奥帕特拉 Lv2】升级时：手牌 +1 张自身；我方 ' + nCh2 + ' 处统帅各 +0/+3');
    }
    // MC-02 映心照法 Lv2：升级时，在手牌中各复制 1 张我方场上所有统帅牌
    if (u.cardId === 'MC-02' && lv >= 2) {
      var cmds = allUnits(p).filter(function (x) { return x.isCommander; });
      cmds.forEach(function (x) { var d = CMDR[x.cardId]; if (d) pushHand(g, p, inst(d, p.idx, 'commander')); });
      log(g, '  └ 【映心照法 Lv2】升级时：复制了 ' + cmds.length + ' 张我方场上统帅牌进手牌');
    }
  }
  function grantChainCard(g, p) { pushHand(g, p, inst(CARD['CB-25'], p.idx, 'regular')); log(g, '  └ 【周瑜】在手牌中生成 1 张「连锁」'); }
  // 待决选择用**队列**（可能同时存在两个：如 MZ-14 还没选完，CC-03 的回合开始触发又来了）
  function queueChoice(g, pc) { (g.choiceQueue = g.choiceQueue || []).push(pc); nextChoice(g); }
  function nextChoice(g) { if (!g.pendingChoice && g.choiceQueue && g.choiceQueue.length) g.pendingChoice = g.choiceQueue.shift(); }

  // ---------------- 进攻 ----------------
  // 拍 1：宣布进攻（还不摆人）
  // ⭐ 2026-10-16（C+，用户拍板）：可出击候选 —— 与 commitAttack 的自动补齐**同源**（唯一判据源）。
  //    「宣布」不看单位（**预留召唤流**：宣布→瞬时召唤→摆上→确认）；有没有兵只在**确认时**判定。
  function attackCandidates(p) {
    return aliveUnits(p).filter(function (u) { return !hasKw(u, '无法行动') && !hasKw(u, '无法进攻') && (u.atk > 0 || hasAtkTrig(u)); });
  }
  function declareAttack(g, p) {
    // ⚠️ 2026-10-13 修：**响应窗口（栈非空）里不能宣布进攻**（§5.2 / §7.3·补响应窗口；用户 2026-10-13 报过）。
    //    ⛔ 这行守卫是**唯一**的资格挡门（2026-10-16 C+：宣布不看单位，"有没有兵"由提交时的取消路径处理）。
    if (g.token !== p.idx || g.attacksLeft <= 0 || g.combat || liveStack(g)) return false;
    var d = g.players[1 - p.idx];
    g.combat = { att: p, def: d, attackers: [], pairs: [], challenges: [], beat: 2, defPassed: false, afterStack: 5, pass7: 0 };
    g.attacksLeft--; g.passCount = 0;
    log(g, 'P' + (p.idx + 1) + ' 按下「宣布进攻」（拍 1）—— 还没摆人');
    g.active = d.idx; g.phase = 'combat';
    return true;
  }

  // 拍 3：摆人上战场；拍 4：攻击时技能入栈
  function commitAttack(g, p, uids, challenges, slots) {
    var cb = g.combat; if (!cb || cb.beat !== 3) return false;
    var us = (uids || []).map(function (id) { return allUnits(p).filter(function (u) { return u.uid === id; })[0]; })
      .filter(function (u) { return u && alive(u); });
    if (!us.length) us = attackCandidates(p);
    us = us.slice(0, R.FIELD);
    var banned = us.filter(function (u) { return hasKw(u, '无法行动') || hasKw(u, '无法进攻'); });
    if (banned.length) { log(g, '  → 【无法行动】的单位不能出击，已剔除：' + banned.map(function (u) { return u.name; }).join('、')); us = us.filter(function (u) { return !hasKw(u, '无法行动') && !hasKw(u, '无法进攻'); }); }
    if (!us.length) { log(g, '  → 没有可出击的单位，进攻取消'); finishCombat(g); return false; }
    // ⭐ 走玩家指定的轨位（`slots` = {uid: 轨位}）；没给就按顺序落第一条空轨（= 旧行为，AI 不受影响）
    us.forEach(function (u) { moveZone(p, u, 'field', (slots && slots[u.uid] != null) ? slots[u.uid] : null); });
    cb.attackers = us; cb.challenges = challenges || [];
    log(g, 'P' + (p.idx + 1) + ' 摆人上战场（拍 3）：' + us.map(function (u) { return u.name; }).join('、'));

    // ⭐ GC-02 升级条件：我方攻击力≥8 的单位累计攻击次数
    var big = us.filter(function (u) { return u.atk >= 8; }).length;
    if (big) p.bigAtkAttacks = (p.bigAtkAttacks || 0) + big;

    // 拍 4：攻击时技能入栈
    //   ⚠️ 需要**先知道格挡者才能求值**的（火攻）打 `defer` 标记 —— 拍 4–6 不推进、拍 7 才求值（见文件头）。
    var n = 0, imm = 0;
    us.forEach(function (u) {
      fireProtocol(g, u, 'attack');            // 协议：攻击时（无协议 → 直接返回）
      // CC-02 黄盖（统帅）：攻击时施放技能「火攻」×1（Lv1）/ ×2（Lv2+）
      if (u.cardId === 'CC-02') {
        var t = (u.level >= 2) ? 2 : 1;
        for (var i = 0; i < t; i++) { pushFireSkill(g, p, u); n++; }
        return;
      }
      var tr = TRIG[u.cardId];
      if (!tr || !tr.attack) return;
      if (DEFER_ATTACK[u.cardId]) { pushFireSkill(g, p, u); n++; return; }   // CB-24 火计船 = 火攻（有名字）
      // ⭐ 2026-10-29 裁决：**有名字**的攻击时技能入栈（可被响应），**无名字**的触发直接结算、不入栈。
      //   天赐神力（赫拉克勒斯 Lv3）= 命中"有名字"那一档；Lv2 的 +2n 属于无名，走下面直接结算。
      if (u.cardId === 'GC-02' && u.level >= 3) {
        (function (uu) {
          g.stack.push({ caster: p, src: uu, skillName: uu.name + '·天赐神力', fn: function (gg) { tianCiShenLi(gg, uu); } });
        })(u);
        n++;
      }
      tr.attack(g, u);
      imm++;
    });
    // ⭐ 2026-10-19 裁决：**有名字的技能一律进法术栈** —— 织镜之前在这里被"直接执行"，绕过了拍 4。
    //    它不需要格挡者信息 → 不打 defer；「成功施放」计数（weaveCount）在**结算时** +1（与火攻口径一致）。
    (function () {
      var mc = allUnits(p).filter(function (x) { return alive(x) && (x.cardId === 'MC-01' || x.canWeave); })[0];
      if (!mc || mc.zone === 'field') return;
      var t = mc.canWeave ? (mc.weaveTimes || 1) : ((mc.level >= 2) ? 2 : 1);
      for (var i = 0; i < t; i++) {
        (function (mmc) {
          g.stack.push({ caster: p, src: mmc, skillName: mmc.name + '·织镜', fn: function (gg) {
            weaveMirror(gg, mmc);
            g.players[mmc.owner].weaveCount = (g.players[mmc.owner].weaveCount || 0) + 1;
          } });
        })(mc);
      }
      n += t;
      log(g, '  └ 【千镜织华】我方攻击时此牌不在战场 → 「织镜」×' + t + ' 入法术栈');
    })();
    log(g, '  → 确认进攻（拍 4）'
      + (n ? '：' + n + ' 个命名技能进入法术栈' : '')
      + (imm ? (n ? '，' : '：') + imm + ' 个无名攻击触发直接结算' : ''));
    g.stackPass = 0; g.active = 1 - p.idx; cb.afterStack = 5; cb.beat = n ? 4 : 5;
    if (!n) g.active = cb.def.idx;
    return true;
  }
  function hasAtkTrig(u) { return !!(TRIG[u.cardId] && TRIG[u.cardId].attack); }
  // 拍 5-6：分配格挡 + 确认防守 → 格挡时技能入栈
  function commitBlock(g, pairs) {
    var cb = g.combat; if (!cb || cb.beat !== 5) return false;
    assignBlockers(g, cb, pairs);
    if (cb.pairs.some(function (pr) { return !!pr.blockerUid; })) cb.defActed = true;   // 摆了格挡 = 有动作
    /* ⚠️ 格挡者也要**摆上战场**（§7.1 拍 5「把单位摆上战场进行格挡」）。
     *    修前它一直留在军营 → 吃不到光环、坎新风这类「战场中额外 +1」只算 1 点、界面上也看不到它上阵。
     * ⭐ 2026-11-21（用户裁决 B）：「决斗 = **强制站到对位**」——
     *    ⛔ 旧实现 `moveZone(def, bk, 'field', lane)` 在目标格**已被占**时会退到"第一个空位"
     *      （`fieldFree` 的兜底），于是格挡者跑到别的轨上去 ⇒ 用户实测「确认格挡后它自己挪了位置」
     *      （对位数据一直是对的，所以结算正确 —— 这正是"结算对、位置错"的来源）。
     *    ⇒ 现在：先把所有格挡者腾离战场，再按对位落位；**目标格被占时占位者让位**
     *      （能回格挡者原来的战场格就回那里，否则回军营）—— 等价于"交换位置"。 */
    var bplan = [];
    cb.pairs.forEach(function (pr) {
      if (!pr.blockerUid) return;
      var bk = findUnit(cb.def, pr.blockerUid); if (!bk || !alive(bk)) return;
      /* ⛔⛔ 2026-11-21 实锤：`fieldSlotOf` 要的是**单位对象**，不是 uid（`f[i] === u` 是引用比较）。
       *   这里原来写成 `fieldSlotOf(cb.att, pr.attackerUid)` ⇒ 传数字 ⇒ **永远 -1** ⇒
       *   格挡者从未站到对位，一律 `fieldFree(null)` 随机落位。
       *   这就是"确认格挡后位置乱跳、但结算正确"的真正根源（对位数据一直是对的）。 */
      var aU = findUnit(cb.att, pr.attackerUid);
      bplan.push({
        bk: bk,
        lane: aU ? fieldSlotOf(cb.att, aU) : -1,        // 攻击者在第几轨（传对象！）
        fromField: fieldSlotOf(cb.def, bk),             // 格挡者原战场格（-1 = 原本在军营）
        fromBench: benchSlotOf(cb.def, bk)
      });
    });
    bplan.forEach(function (it) {                       // ① 腾空：格挡者先离开战场
      if (it.fromField >= 0) moveZone(cb.def, it.bk, 'bench', it.fromBench >= 0 ? it.fromBench : null);
    });
    bplan.forEach(function (it) {                       // ② 落位：占位者让位
      if (it.lane < 0 || it.lane >= R.FIELD) { if (it.fromBench >= 0) moveZone(cb.def, it.bk, 'bench', it.fromBench); return; }
      var f = fieldNorm(cb.def), occ = f[it.lane];
      if (occ && occ !== it.bk) {
        if (it.fromField >= 0) moveZone(cb.def, occ, 'field', it.fromField);   // 占位者回格挡者原格
        else moveZone(cb.def, occ, 'bench', null);                            // 否则回军营
      }
      moveZone(cb.def, it.bk, 'field', it.lane);
    });
    var n = 0, immb = 0;
    cb.pairs.forEach(function (pr) {
      var b = pr.blockerUid ? findUnit(cb.def, pr.blockerUid) : null;
      if (!b) return;
      fireProtocol(g, b, 'block');             // 协议：格挡时
      var t = TRIG[b.cardId];
      // ⭐ 2026-10-29 裁决：「格挡时」目前全是无名字的纯数值触发 ⇒ 直接结算、不入栈
      if (t && t.block) { t.block(g, b); immb++; }
    });
    log(g, '  → 确认防守（拍 6）'
      + (n ? '：' + n + ' 个命名技能进入法术栈' : '')
      + (immb ? (n ? '，' : '：') + immb + ' 个无名格挡触发直接结算' : ''));
    // ⭐ 2026-10-12 定案：「确认防守（拍 6）」= **防守方的一次过牌**（它结束了防守方这一段、把机会交给进攻方）。
    //    ⇒ 进入拍 7 时过牌计数**已经是 1**；进攻方再过一次牌 = 2 → **直接结算战斗**，
    //      不再把机会递回防守方（旧代码在这里写 pass7 = 0，等于白送防守方一段窗口）。
    g.stackPass = 0; cb.afterStack = 7; cb.beat = n ? 6 : 7; cb.pass7 = 1;
    g.active = cb.att.idx;
    // ⭐ 2026-10-19 裁决：拍 6 确认防守 = 过牌①；若防守方在拍 5 **无任何动作**
    //    （未分配格挡且未打出法术）⇒ 视为过牌② → **直接结算战斗，跳过拍 7**。
    if (!cb.defActed) {
      log(g, '  └ 防守方无任何动作（过牌②）→ 直接结算战斗');
      combatPrestrike(g, cb);
      resolveStack(g, true);
      checkWin(g);
      if (g.winner === null) { resolveCombat(g, cb); if (g.winner === null) finishCombat(g); }
      else g.combat = null;
      return true;
    }
    return true;
  }
  // ⭐ 2026-10-12 裁决：**战后行动优先权归防守方**
  //   依据 ① 我们自己的 §5.1「一方执行一个行动（打出 1 张牌 / 宣布进攻 / 过牌）后，优先权立刻移交对手」；
  //        ② LoR 官方措辞 "After the striking is finished, it is the Blocking player's turn."
  function finishCombat(g) {
    // ⭐ 战斗提前终止（没有可出击的单位 / 城池已被打爆）→ 栈上还没求值的 `defer` 技能**丢弃**
    g.stack = g.stack.filter(function (it) { return !it.defer; });
    g.combat = null; g.phase = 'action'; g.active = 1 - g.token; g.passCount = 0;
  }
  // 兼容入口（AI 用）：一次做完 宣布+摆人
  function attack(g, p, uids, challenges) {
    if (!declareAttack(g, p)) return false;
    g.combat.beat = 3;
    commitAttack(g, p, uids, challenges);
    return true;
  }
  // 军营是**定长槽** ⇒ 离开/进入都要按槽处理（`u.benchSlot` = 家格，回来优先回原位）
  function moveZone(p, u, z, slot) {
    var bi = benchSlotOf(p, u); if (bi >= 0) p.bench[bi] = null;
    var fi = fieldSlotOf(p, u); if (fi >= 0) p.field[fi] = null;
    u.zone = z;
    if (z === 'bench') {
      var k = benchFree(p, slot != null ? slot : u.benchSlot);
      if (k < 0) k = benchFree(p, null);
      p.bench[k] = u; u.benchSlot = k;
    } else {
      var k2 = fieldFree(p, slot);
      if (k2 < 0) k2 = fieldFree(p, null);
      if (k2 >= 0) p.field[k2] = u;
    }
    return u;
  }
  function findUnit(p, uid) { return allUnits(p).filter(function (u) { return u.uid === uid; })[0]; }
  function assignBlockers(g, cb, pairs) {
    /* ⭐ 2026-11-20 修（用户报「决斗拖拽指定的单位没有真的来挡」）：
     *   旧顺序是「先裁格挡表（去重 / 5 格上限）→ 再把挑战套上去」。
     *   ⛔ 但挑战的落点是 `cb.pairs` 里**已有的那一项**：防守方**完全不放格挡**时 `pairs` 是空数组，
     *      挑战无处可套 ⇒ 决斗直接失效（人类点「确认防守」不摆人、或 AI 判定不打时都会触发）。
     *   ⇒ 现在改成：**先补齐攻击者条目 → 套挑战（决斗是"指定它必须挡"，优先级最高）→ 再裁表**。
     */
    pairs = (pairs || []).slice();
    // ① 每个攻击者都要有条目（缺的补成"未格挡"），挑战才有落点
    (cb.attackers || []).forEach(function (a) {
      if (!pairs.some(function (pr) { return pr.attackerUid === a.uid; })) pairs.push({ attackerUid: a.uid, blockerUid: null });
    });
    // ② 套挑战：把指定单位强行挂到对应攻击者身上（先从别处摘下来，避免一个单位挡两路）
    (cb.challenges || []).forEach(function (ch) {
      var a = findUnit(cb.att, ch.attackerUid), b = findUnit(cb.def, ch.blockerUid);
      if (!a || !b || !alive(a) || !alive(b)) return;
      // ⭐ 【无法行动】的单位挡不了（MZ-19 / GD-19 一类）：指定了也不该让它凭空格挡
      if (hasKw(b, '无法行动')) { log(g, '  · 【决斗】' + b.name + '【无法行动】，挡不了'); return; }
      pairs.forEach(function (pr) { if (pr.blockerUid === b.uid) pr.blockerUid = null; });
      var hit = null;
      pairs.forEach(function (pr) { if (pr.attackerUid === a.uid) hit = pr; });
      if (!hit) { hit = { attackerUid: a.uid, blockerUid: null }; pairs.push(hit); }
      hit.blockerUid = b.uid;
      log(g, '  · 【决斗】' + a.name + ' 指定 ' + b.name + ' 来挡');
    });
    /* ③ 【无法行动】的单位挡不了（术语表 §三「不能进攻，也不能格挡」）。
     *   ⛔ 2026-11-21 修（复核时实测）：旧版只过滤了「不能出击」，格挡路径**完全没有检查**
     *   ⇒ 挂【无法行动】的单位照样被指派去挡，与卡面写的不符，也让「无法行动 / 无法进攻」实战无差别。 */
    pairs = pairs.map(function (pr) {
      if (!pr.blockerUid) return pr;
      var bk = findUnit(cb.def, pr.blockerUid);
      if (bk && hasKw(bk, '无法行动')) {
        log(g, '  → 【无法行动】的 ' + bk.name + ' 不能格挡，已改判放行');
        return { attackerUid: pr.attackerUid, blockerUid: null };
      }
      return pr;
    });
    /* ④ 【穿阵而过】CB-09：被赋予该效果的单位进攻时，**攻击力 ≤ 3 的格挡者挡不了**。
     *   ⛔ 2026-11-26 新增（审计发现）：此前 `u.cb09 = true` 只写不读，等于空实现
     *      （card_test 只断言标记 ⇒ 假绿）。这里按**格挡时**的当前攻击力判，
     *      不是施放时的快照 —— 卡面写的是"攻击力不大于 3 的**单位**"，是单位当下的属性。
     *   ⚠️ 与【无法行动】同为硬性限制，**优先级高于决斗指派**（决斗也不能把 3 攻兵塞去挡）。
     */
    pairs = pairs.map(function (pr) {
      if (!pr.blockerUid) return pr;
      var a = findUnit(cb.att, pr.attackerUid), bk = findUnit(cb.def, pr.blockerUid);
      if (a && a.cb09 && bk && bk.atk <= 3) {
        log(g, '  → 【穿阵而过】' + bk.name + '（' + bk.atk + ' 攻 ≤ 3）无法格挡 ' + a.name + ' → 改判放行');
        return { attackerUid: pr.attackerUid, blockerUid: null };
      }
      return pr;
    });
    // ⑤ 去重 + 战场 5 格上限（挑战已经落位，所以被裁掉的只会是普通格挡）
    var used = {}, cnt = 0;
    cb.pairs = pairs.map(function (pr) {
      if (!pr.blockerUid) return pr;
      if (used[pr.blockerUid] || cnt >= R.FIELD) return { attackerUid: pr.attackerUid, blockerUid: null };
      used[pr.blockerUid] = 1; cnt++; return pr;
    });
  }
  // 单位在**进攻方战场**上的位置（0 = 最左）。用于「打击 从左到右」排序。
  function fieldIdx(p, uid) {
    var f = fieldNorm(p);
    for (var i = 0; i < f.length; i++) if (f[i] && f[i].uid === uid) return i;
    return 9999;                                   // 不在战场（异常）→ 排到最后，不打断顺序
  }
  function resolveCombat(g, cb) {
    var p = cb.att, d = cb.def;
    log(g, '  结算：');

    // ① 单遍按轨道：**格挡关系在每条轨开始时重取**，不再做全局快照。
    //    · 本轨之前已被移除的格挡者 → 该攻击未格挡，立刻冲城（§7.7）。
    //    · 在本轨“互相伤害”中才死的格挡者 → 仍算挡住（攻击已被它消耗掉，§7.7）。
    //    · 城伤也在本轨立刻结算，不用等所有轨道打完（README「结算遍历」）。
    //    ⛔ 旧实现：先 `blocked` 快照、全部轨道打完后统一算 `city` ⇒ 早轨城伤会被晚轨亡语回滚，
    //       晚轨格挡者中途死亡/加血也不会更新。2026-11-23 按用户裁决改成逐轨。

    // ② 打击分两段（= LoR 的 **先制攻击段 Quick Attack → 普通段**，§7.3 第 2/3 步 + §8.1）
    //    · 带【疾步】的单位在**先制段**打；其余单位在**普通段**打 —— **每个单位每场战斗只打一次**。
    //    · ⭐ 2026-10-11 用户定案：**段内按进攻方战场「从左到右」逐个对位结算**（= LoR，不再是"同段同时"）。
    //      左边那一对先打完，才轮到右边那一对 —— 所以左边触发的亡语 / 阵亡效果**会影响右边**的对位
    //      （例：左侧格挡者阵亡，其亡语打死右侧进攻方 → 右边这一刀就不打了）。
    //    · **同一个对位内部**仍是「互相伤害（同时）」：一方被打死，它自己那一击**照样生效**。
    //    · 先制段打死格挡者 → 它不再参与普通段 → **进攻方不吃反击**（§8.1 推断条）。
    //    ⚠️ 2026-10-10 修：旧实现让带【疾步】的进攻方"先制段打一次 + 同时段又打一次" → **双倍伤害**（用户实测抓到）。
    //    对照：**技能入栈**也是「从左到右」——但那说的是**入栈顺序**，出栈按 LIFO 自然是右→左（§7.3·补）。
    var ordered = cb.pairs.slice().sort(function (x, y) {
      return fieldIdx(p, x.attackerUid) - fieldIdx(p, y.attackerUid);
    });
    /* ⭐ 2026-11-21（用户裁决）：**单遍按轨道从上到下**结算 —— 一条轨内部再分先制/普通两小步。
     *   ⛔ 旧实现是「先跑完所有轨的先制段，再跑所有轨的普通段」⇒ lane4 的疾步会抢在 lane1 前面，
     *      画面上看起来"跳轨"（用户实测："为什么不一条轨一条轨走"）。
     *   ⇒ 现在：按进攻方战场（= 轨道，从上到下）逐条处理，每条轨内先制在前、普通在后。
     *   ⚠️ 语义变化（用户 2026-11-21 已知悉并同意）：旧版 laneN 的疾步能先出手、其亡语影响 lane1；
     *      新版 lane1 先结算，所以 laneN 的亡语只影响 laneN **之后**的轨道。
     *   ⚠️ 不变：① 格挡关系按轨重取；② 对位内"同时互相伤害"；③ 先制段打死格挡者 → 普通段不反击。
     *   ⛔ pairSeq = **一条轨一个编号**（同一条轨的先制+普通共用）—— UI 据此把这两小步聚成一组播。 */
    var pairCounter = 0;
    var cityAttempt = 0, cityTotal = 0;
    var strikeOne = function (a, b, pseq, quick, label, lane) {
      if (!a || !b || !alive(a) || !alive(b)) return;
      var aHits = (!!hasKw(a, '疾步') === !!quick);
      var bHits = (!!hasKw(b, '疾步') === !!quick);
      if (!aHits && !bHits) return;
      log(g, '  ─ ' + label + '（第 ' + pseq + ' 轨）');
      // 同一对位＝互相伤害：两边额度先收好，再一起施加 —— 谁被打死，它那一击仍然生效
      var toB = aHits ? a.atk : 0, toA = bHits ? b.atk : 0;
      /* ⭐ FX（规则 E4）：同一对位的两条 strike **必须相邻** push —— 演出层靠"同 pairSeq 出现两条"
       *   判定这是"同时互撞"（双向）而不是"单方面出手"（单向）。 */
      var phase = quick ? 'quick' : 'normal';
      /* ⭐ 2026-11-25（v3 演出）：先制段 / 普通段**各给一个编号**（pseq*10+1 / pseq*10+2）。
       *   ⛔ 旧实现两段共用一个 pairSeq ⇒ 演出层只能把它们聚成一组"同时播"，
       *      疾步就看起来只撞了一次（用户实测报"看起来像两次伤害同时发生"）。
       *   现在同轨的两次攻击是两个组，UI 才能演成"我撞过去 → 对方撞回来"。
       *   ⚠️ pairSeq 只被演出层消费（fxBuildGroups），不参与任何判定。 */
      var fxSeq = pseq * 10 + (quick ? 1 : 2);
      /* ⭐ 2026-11-27：`lane`（战场槽位 1–5）与 `pairSeq`（结算序号）**并存**——
       *   pairSeq 遇空轨会与"第几槽"错位，回收端按 lane 复原玩家看到的轨道。 */
      var fxLane = (lane == null ? null : lane);
      if (toB) pushFx(g, { t: 'strike', atk: a.uid, def: b.uid, n: toB, phase: phase, pairSeq: fxSeq, lane: fxLane });
      if (toA) pushFx(g, { t: 'strike', atk: b.uid, def: a.uid, n: toA, phase: phase, pairSeq: fxSeq, lane: fxLane });
      if (toB && alive(b)) { log(g, '  ├ ' + a.name + ' 打 ' + b.name + ' ' + toB); damage(g, b, toB, 'combat', { by: a.uid, pairSeq: fxSeq }); }
      if (toA && alive(a)) { log(g, '  ├ ' + b.name + ' 反击 ' + a.name + ' ' + toA); damage(g, a, toA, 'combat', { by: b.uid, pairSeq: fxSeq }); }
    };
    ordered.forEach(function (pr) {
      var pseq = ++pairCounter;
      /* ⭐ 2026-11-27：lane = 进攻方战场**槽位**（1–5），与 pseq（结算序号）区分：
       *   空轨会让 pseq 与"第几槽"错位，回收端要复原玩家看到的轨道必须用 lane。
       *   fieldIdx 返回 9999 = 不在战场（异常）→ lane 置 null，不伪造槽位。 */
      var _fi = fieldIdx(p, pr.attackerUid);
      var lane = (_fi < 9000 ? _fi + 1 : null);
      var a = findUnit(p, pr.attackerUid);
      if (!a || !alive(a)) return;                       // 攻击者在自己的轨道之前已阵亡 → 不出手、不冲城

      // ② 该轨开始时重取格挡者：之前已死 → 未格挡
      var b = pr.blockerUid ? findUnit(d, pr.blockerUid) : null;
      if (!b || !alive(b)) {
        if (pr.blockerUid) log(g, '  · 格挡者在结算前已被移除 → 该攻击不被阻止（格挡失效）');
        log(g, '  ─ 第 ' + pseq + ' 轨（未格挡）');
        if (a.atk > 0) {
          cityAttempt += a.atk;
          log(g, '  ├ ' + a.name + ' 未被格挡 → 对城池造成 ' + a.atk + ' 点');
          cityTotal += damageCity(g, d, a.atk, 'combat', a.uid, lane);
        } else {
          log(g, '  ├ ' + a.name + ' 未被格挡，但攻击力为 0 → 城池不掉血');
        }
        return;
      }

      // ③ 有格挡：先制/普通两小步；血量取本轨开始时的值（早轨亡语可能已经加过血）
      var hpBefore = b.hp;
      strikeOne(a, b, pseq, true, '先制攻击段（疾步）', lane);
      strikeOne(a, b, pseq, false, '普通段', lane);

      // ④ 无双溢出：用本轨开始时的格挡者血量算；溢出也立刻打城
      if (alive(a) && hasKw(a, '无双')) {
        var over = a.atk - hpBefore;
        if (over > 0) {
          cityAttempt += over;
          log(g, '  ├ ' + a.name + '【无双】溢出 ' + over + ' 点转打城池');
          cityTotal += damageCity(g, d, over, 'combat', null, lane);
        }
      }
    });
    if (cityAttempt > 0) {
      if (cityTotal > 0) log(g, '  └ 本轮城池共掉 ' + cityTotal + ' 点');
    } else log(g, '  └ 完美格挡：城池不掉血');

    // ⑤ 存活单位返回军营
    /* ⭐ FX：retreat 必须排在所有 die 之后（UI 要等阵亡演完才开撤）—— seq 天然保证。 */
    fieldUnits(p).forEach(function (u) { if (alive(u)) { moveZone(p, u, 'bench'); pushFx(g, { t: 'retreat', uid: u.uid, name: u.name, owner: u.owner }); } });
    fieldUnits(d).forEach(function (u) { if (alive(u)) { moveZone(d, u, 'bench'); pushFx(g, { t: 'retreat', uid: u.uid, name: u.name, owner: u.owner }); } });
    cb.attackers.forEach(function (u) { if (benchSlotOf(p, u) >= 0) u.zone = 'bench'; });   // 槽位化后：只在真的在槽里才改 zone
    g.combat = null; applyAuras(g); checkWin(g);
  }
  function orderPlayers(g) { return g.token === 0 ? [g.players[0], g.players[1]] : [g.players[1], g.players[0]]; }
  function doTurnStart(g) {
    // ⭐ 「本回合」计数归零（MZ-08 叠影术士 / MZ-22 往返之映 都按"本回合"读）
    g.players.forEach(function (p) { p.spellPlayedTurn = 0; p.spellIdsThisTurn = []; p.armUsedTurn = {}; p.foeDiedThisTurn = 0; p.fireWind = false; });
    log(g, '【B1】结算所有「回合开始时」效果（先手方先）');
    orderPlayers(g).forEach(function (p) {
      // ⭐ 「下个回合开始时」的延迟效果（CB-05 一炬连舟 / CB-12 隆中之对）：**本回合登记的，此刻才求值**
      if (p.delayedFx && p.delayedFx.length) {
        var fx = p.delayedFx; p.delayedFx = [];
        fx.forEach(function (e) {
          /* ⭐ 2026-11-27 MZ-X03 照影成杀：`when` = 还要经过几个「回合开始」才求值。
           *   普通目标 when=1（下个回合开始）；敌方**统帅** when=2（下下个回合开始）——卡面本就如此，
           *   旧实现一视同仁 ⇒ 敌帅下一个回合就被抹除。 */
          if (e.when > 1) { e.when--; p.delayedFx.push(e); log(g, '  └ 【' + e.label + '】延迟效果再等 1 个回合开始'); return; }
          if (e.kind === 'damage') {
            var t = null;
            g.players.forEach(function (q) { allUnits(q).forEach(function (x) { if (x.uid === e.uid) t = x; }); });
            if (t && alive(t)) {
              var prev = CAST_BY; CAST_BY = p.idx;            // 让 MC-02 的法术伤害光环照常生效
              log(g, '  └ 【' + e.label + '】延迟效果：对 ' + t.name + ' 再造成 ' + e.n + ' 点伤害');
              damage(g, t, e.n, 'spell');
              CAST_BY = prev;
            } else log(g, '  └ 【' + e.label + '】延迟目标已不在场 → 效果失效');
          } else if (e.kind === 'draw') {
            draw(p, g); log(g, '  └ 【' + e.label + '】延迟效果：抽 ' + e.n + ' 张');
          }
        });
      }
      /* ⭐ 征途 SD-X02 奠基之礼（2026-11-27 用户裁决：**无限持续，每回合重新找最弱单位**）：
       *   旧实现把 `recur` 挂在**打出时那个单位**身上、只走 3 回合 ⇒ 那个单位一死效果就断，
       *   也永远不会改投给新的最弱单位。现在改成**玩家级**，每回合开始重新扫一次。 */
      if (p.recurWeak) {
        var _wk = weakest(p);
        if (_wk) {
          buff(g, _wk, p.recurWeak.atk || 0, p.recurWeak.hp || 0, 'perm', true);
          log(g, '  └ 【奠基之礼】我方最弱单位 ' + _wk.name + ' +' + (p.recurWeak.atk || 0) + '/+' + (p.recurWeak.hp || 0));
        } else log(g, '  └ 【奠基之礼】我方场上没有单位 → 本回合不结算');
      }
      allUnits(p).forEach(function (u) {
        if (u.isCommander && u.cardId === 'CH-01' && (u.level || 1) >= 2 && !(hasKw(u, '法术护盾') && u.shield > 0)) { grantKw(g, u, '法术护盾', 'perm'); }
        if (u.recur && u.recur.turns > 0) { buff(g, u, u.recur.atk, u.recur.hp, 'perm', true); u.recur.turns--; log(g, '  └ 【铭于丰碑】' + u.name + ' +' + u.recur.atk + '/+' + u.recur.hp); }
        if (u.delayed) { buff(g, u, u.delayed.atk, u.delayed.hp, 'perm', true); log(g, '  └ 【功业加身】' + u.name + ' +' + u.delayed.atk + '/+' + u.delayed.hp); u.delayed = null; }
        fireUnit(g, u, 'turnStart');
        fireProtocol(g, u, 'turnStart');
        if (u.grantedFx) buff(g, u, 1, 0, 'perm', true);
      });
    });
    // 手牌里被 GD-21 赋予触发的单位牌：打出时已经处理
    g.players.forEach(function (p) { p.diedThisTurn = false; p.firstDeathDone = false; });
    if (g.turn === 1) log(g, '【B2】第 1 回合不抽牌 —— 起手阶段的「定向检索 1 张统帅」已替代当回合抽牌');
    else {
      var dn = MODE.drawCount || 1;                  // 标准=1；征途由模式策略注册为 5（双方同口径）
      g.players.forEach(function (p) { for (var i = 0; i < dn; i++) draw(p, g); });
      log(g, '【B2】双方各抽 ' + dn + ' 张（手牌 ' + g.players[0].hand.length + ' / ' + g.players[1].hand.length + '）');
    }
    /* ⭐ 2026-11-02 修「教学能量异常」：教学局的开局脚本会把能量设为固定值（教程一 6 / 教程二 15 / 教程三 9），
     *   但这一行无条件按 `min(ECAP, turn)` 重算 ⇒ 玩家一交回合，上限就从 6 掉到 2（圆点从 6 个变 2 个）。
     *   教程二更致命：15 费是三次升级的本钱，交一次回合就只剩 2，直接卡死。
     *   ⇒ 用 `p.energyPin` 作为"钉住上限"的通用钩子：设了就不按回合重算。普通对局不设该字段，行为不变。 */
    g.players.forEach(function (p) {
      if (p.energyPin) { p.energyCap = p.energyPin; p.energy = p.energyPin; return; }
      // 征途：起始 2 点（T1=2 / T2=3 …）；标准模式仍是 T1=1
      // p.energyBonus：额外能量偏移（征途 RANK 1 / 关底 Boss 用），默认 0
      p.energyCap = Math.min(R.ECAP, g.turn + (g.mode === 'journey' ? 1 : 0) + (p.energyBonus || 0));
      p.energy = p.energyCap;
    });
    log(g, '【B3】双方能量上限 → ' + g.players.map(function (p) { return p.energyCap; }).join(' / ') + ' 并回满');
    var tp = g.players[g.token];
    allUnits(tp).forEach(function (u) { if (u.isCommander) cmdStatic(g, tp, u); });
    applyAuras(g);
  }
  function doTurnEnd(g) {
    log(g, '【E1】结算「回合结束时」效果（先手方先）');
    orderPlayers(g).forEach(function (p) {
      if (p.turnEndBuff) {                       // 【夯土成垒】类：回合结束时才结算
        var tb = strongest(p, { nonCmd: true });
        if (tb) { buff(g, tb, p.turnEndBuff.atk, p.turnEndBuff.hp, 'perm', true);
                  log(g, '  └ 【夯土成垒】' + tb.name + ' +' + p.turnEndBuff.atk + '/+' + p.turnEndBuff.hp); }
        p.turnEndBuff = null;
      }
      allUnits(p).forEach(function (u) {
        fireUnit(g, u, 'turnEnd');
        fireProtocol(g, u, 'turnEnd');
        if (u.grantedFx) { /* 回合开始那一下已在 turnStart 处理 */ }
      });
      // ⭐ 阿喀琉斯 Lv3「回合结束时，击杀敌方所有攻击力不大于 3 的单位」（2026-10-12 v2.11 开放 Lv3 时补）
      if (hasCmdLv(p, 'GC-01', 3)) {
        var prey = foeUnits(g, p, function (x) { return x.atk <= 3; });
        if (prey.length) log(g, '  └ 【阿喀琉斯 Lv3】回合结束 → 击杀敌方攻击力≤3 的单位 ' + prey.length + ' 个');
        prey.forEach(function (e) { killUnit(g, e); });
      }
      // ⭐ 切片 3 的回合末持续效果
      //  ① CB-02 军令连坐（持续型引擎牌）：回合结束时对所有未被施加锁链的敌方单位施加锁链
      if (p.chainEngine) {
        var unchained = foeUnits(g, p, function (e) { return !e.chain; });
        if (unchained.length) { unchained.forEach(function (e) { applyChain(g, e, p.idx); }); log(g, '  └ 【军令连坐】回合结束：对 ' + unchained.length + ' 个未被施加锁链的敌方单位施加锁链'); }
      }
      //  ② MC-03 镜外无名：存活回合数 +1（升级条件「此牌存活 N 个回合」）
      allUnits(p).forEach(function (u) { if (u.isCommander) u.survivedTurns = (u.survivedTurns || 0) + 1; });
      //  ③ MC-02 映心照法 Lv2：回合结束时，在手牌中复制 1 张本回合最后打出的法术牌
      if (hasCmdLv(p, 'MC-02', 2)) {
        var ids = p.spellIdsThisTurn || [], lastId = ids[ids.length - 1];
        if (lastId && CARD[lastId]) { pushHand(g, p, inst(CARD[lastId], p.idx, 'regular')); log(g, '  └ 【映心照法 Lv2】回合结束：复制本回合最后打出的法术【' + CARD[lastId].name + '】'); }
      }
    });
    log(g, '【E2/E3】结算其他回合末效果 → 最后让「本回合」增益过期（只封顶、不扣减）');
    g.players.forEach(function (p) {
      allUnits(p).forEach(function (u) {
        // ⭐ 2026-10-15 用户裁决（方案 B）：「本回合」过期 → **扣回没用掉的那部分**（下限 1）
        //    与《术语表》§三「本回合 +0/+N = N 点临时护甲」自洽 —— 护甲用完就该消失、没用完的才退回。
        //    ⛔ 2026-11-25 修：旧实现扣的是**加血总量**（`b.hp`），护甲挡下的伤害会在到期时再扣一遍
        //       （实测 5/4 +0/+2 挨 2 点 → 回合末 5/2，应 5/4）。现在扣 `b.hpLeft`（余量）。
        //    ⚠️ 顺序不能反：**先扣、后 sync**。先 sync 会按新上限把多出的部分封掉，再扣就扣多了
        //       （满血 2/2→4/4 会变成 1/2）。
        /* ⭐ 2026-11-26 P1/P2 统一：expire 一枚事件承载「本回合」四类到期的全部分量。
         *   parts = { hp: 血量消退量, atk: 攻击变化量(正=回涨/减益结束,负=回落), kw:[失效关键词] }。
         *   ① 生命值到期已有 `n`/`dMax` 语义（U79 依赖），保持不破坏；
         *   ② 攻击力到期（temp 的 atk 分量）原本**静默**，现在并入 parts.atk；
         *   ③ 临时关键词原本**零事件**（用户裁决 P1「全程看不见」），现在并入 parts.kw；
         *   ④ 本回合减益（temp 的负 atk）到期回涨，同样 parts.atk（正）—— 不写金色 buff 语义。
         *   ⛔ 只清 temp/tempKw 而不发事件 = 玩家永远看不见，这正是本批要修的真空缺。
         *   ⚠️ `atkDelta` 必须在 `sync()` **之后**取（那时 temp 已清空、攻击已回落到基线）。 */
        var gain = 0, maxCut = 0;
        u.temp.forEach(function (b) { if (b.hpLeft > 0) gain += b.hpLeft; maxCut += Math.max(0, b.hp || 0); });
        var kwLost = (u.tempKw && u.tempKw.size) ? Array.from(u.tempKw) : [];
        var atkBefore = u.atk;
        u.temp = [];
        var _cut = 0;
        if (gain && u.hp > 0) {
          var _hp0 = u.hp;
          u.hp = Math.max(1, u.hp - gain);
          _cut = _hp0 - u.hp;
        }
        sync(u);
        var atkDelta = u.atk - atkBefore;
        if (u.tempKw) u.tempKw.clear();
        /* ⭐ LOR 口径：「本回合」增益到期是**属性重算，不是伤害**。
         *   推独立 `expire` 事件（不带 hurt 语义）—— UI 演「增益褪色 + 中性数字静默下降」，不演受击。
         *   `dMax` = 上限降幅；`n` 仍是血量消退量（U79 依赖）。⛔ 别改成 pushFx({t:'hurt'})。 */
        if (_cut > 0 || atkDelta !== 0 || kwLost.length) {
          var parts = {};
          if (_cut > 0) parts.hp = _cut;
          if (atkDelta !== 0) parts.atk = atkDelta;
          if (kwLost.length) parts.kw = kwLost;
          var _ex = { t: 'expire', uid: u.uid, n: _cut, dMax: maxCut, cause: 'temp', name: u.name, owner: u.owner, parts: parts };
          if (kwLost.length) _ex.kws = kwLost;
          pushFx(g, _ex);
          var _bits = [_cut > 0 ? ('生命 −' + _cut) : null, atkDelta ? ('攻击 ' + (atkDelta > 0 ? '+' : '') + atkDelta) : null,
            kwLost.length ? ('关键词 ' + kwLost.join('、') + ' 失效') : null].filter(Boolean);
          log(g, '  └ ' + u.name + ' 的本回合效果消退：' + _bits.join(' · ') + (_cut > 0 ? '（不视为伤害）' : ''));
        }
      });
      p.supply = Math.min(R.SUPPLY_CAP, p.supply + p.energy);   // E4：未用能量 1:1 → 军备值
      if (p.energy > 0) log(g, '  └ P' + (p.idx + 1) + ' 未用能量 ' + p.energy + ' → 军备值（现 ' + p.supply + '/' + R.SUPPLY_CAP + '）');
    });
    if (HOOKS.onTurnEnd) HOOKS.onTurnEnd(g);   // 钩子：征途在此把剩余手牌洗回牌库
    applyAuras(g);
    log(g, '【E5】攻击令牌无条件移交给对方（严格交替，与是否进攻无关）');
    g.token = 1 - g.token;                     // E5：无条件移交
  }
  function nextTurn(g) {
    g.turn++;
    if (g.turn > R.MAXR) { g.winner = -1; log(g, '第 ' + R.MAXR + ' 回合 → 平局'); return; }
    g.passCount = 0; g.attacksLeft = 1; g.active = g.token; g.phase = 'turn_start';
  }
  function checkWin(g) {
    if (g.winner !== null) return;
    /* ⭐ 2026-11-23：先破城的那一边输 —— 两边同回合都破时，不能按 players 顺序判。 */
    if (g.cityBreakFirst != null) {
      var fi = g.cityBreakFirst;
      g.winner = 1 - fi;
      log(g, '★ P' + (fi + 1) + ' 城池归零（先破）→ P' + (1 - fi + 1) + ' 获胜');
      return;
    }
    g.players.forEach(function (p) { if (p.cityHp <= 0 && g.winner === null) { g.winner = 1 - p.idx; log(g, '★ P' + (p.idx + 1) + ' 城池归零 → P' + (1 - p.idx + 1) + ' 获胜'); } });
  }

  // ---------------- 主动推进 ----------------
  function run(g, ai) {
    /* ⛔⛔ 2026-11-21 实锤：**清空不能放在这里**。
     *   玩家的动作（确认格挡 / 出击）是在 UI 的 `fn()` 里跑的，事件在 `fn()` 内就 push 了；
     *   而 `human()` 随后会调 `advance()` → `M.run()` → 这里一清空 ⇒ **事件全丢**。
     *   实测症状：真实对局 6 次战斗 `stream=0 / legacy=6`，新路径从未生效。
     *   ⇒ 批次清空移到 UI 的 `advance()` 开头（一个动作 = 一批）。 */
    if (g.opening) { var n0 = 0; while (g.opening && !g.pending && n0++ < 20) step(g, ai); if (g.pending) return g; }
    // ⭐ 自愈不变量：pending={action} 只可能在"轮到人类"时成立。
    //   若不自洽（行动权已交回 AI），先清掉 —— 否则调用方按什么键都没反应（表现为"卡住"）。
    if (g.pending && g.winner === null && g.pending.type === 'action' && g.active !== g.human) {
      log(g, '（自愈）清理不自洽的等待状态');
      g.pending = null;
    }
    var n = 0;
    while (g.winner === null && !g.pending && n++ < 4000) step(g, ai);
    return g;
  }
  // 开局两阶段：① 全部换牌（规则：不可自选） ② 定向检索 1 张统帅
  // 起手换牌是「全有或全无」：要么**保留起手**，要么**全部重抽**；不能只挑几张换（§5.3）。
  function mulliganKeep(p) {
    // 简单启发：手上已有 ≥1 张统帅，且至少有 1 张 ≤2 费的牌可早打 → 值得留；否则重抽
    var hasCmd = p.hand.some(function (c) { return c.kind === 'commander'; });
    var cheap = p.hand.some(function (c) { return (c.def.cost || 0) <= 2; });
    return hasCmd && cheap;
  }
  function stepOpening(g, ai) {
    var op = g.opening;
    if (op.stage === 'mulligan') {
      if (g.human >= 0 && !op.humanPicked) { g.pending = { type: 'opening', stage: 'mulligan' }; return; }
      g.players.forEach(function (p) {
        var keep = (p.idx === g.human) ? (op.humanChoice === 'keep') : mulliganKeep(p);
        if (keep) {
          log(g, '【起手·P' + (p.idx + 1) + '】**保留起手（不换牌）**→ 手牌 ' + p.hand.length + '，牌库 ' + p.deck.length);
          return;
        }
        for (var j = 0; j < R.OPEN; j++) p.deck.push(p.hand.pop());
        shuf(p.deck, g.rng);
        for (var k = 0; k < R.OPEN; k++) draw(p, g, true);
        log(g, '【起手·P' + (p.idx + 1) + '】全部重抽（4 张洗回、不可只挑几张）→ 手牌 ' + p.hand.length + '，牌库 ' + p.deck.length);
      });
      op.stage = 'tutor'; op.humanPicked = false; op.humanChoice = null;
      return;
    }
    if (op.stage === 'tutor') {
      // ⭐ 2026-10-24（用户拍板）：检索从「系统取牌库第一张」改为**玩家可选**。
      //   候选 = 牌库里还剩的统帅，按**名字去重**（同名 ×N 视为一个选项：同名牌之间无差别）。
      //   · 多候选 → 弹面板等你选（pending 带 options）
      //   · 唯一候选 → 仍然走 pending，但带 auto:true，由 UI 直接提示并自动提交（不弹面板）
      //   · 无候选 → 退化为普通抽 1 张（原行为）
      if (g.human >= 0 && !op.humanPicked) {
        var hp = g.players[g.human];
        var hopts = commanderOptions(hp);
        g.pending = { type: 'opening', stage: 'tutor', options: hopts, auto: hopts.length === 1 };
        return;
      }
      g.players.forEach(function (p) {
        var opts = commanderOptions(p);
        if (!opts.length) { draw(p, g, true); log(g, '【起手·P' + (p.idx + 1) + '】牌库无统帅可检索 → 改为普通抽 1 张'); return; }
        var pick = (p.idx === g.human && op.humanChoice) ? op.humanChoice : aiTutorPick(p, opts);
        var idx = p.deck.findIndex(function (c) { return c.kind === 'commander' && c.def.name === pick; });
        if (idx < 0) idx = p.deck.findIndex(function (c) { return c.kind === 'commander'; });   // 兜底：名字失效时退回第一张
        var cc = p.deck.splice(idx, 1)[0];
        shuf(p.deck, g.rng);
        pushHand(g, p, cc);
        log(g, '【起手·P' + (p.idx + 1) + '】第 1 回合开始时定向检索统帅【' + cc.def.name + '】（替代当回合抽牌）→ 起手 ' + p.hand.length + ' 张，牌库 ' + p.deck.length);
      });
      g.opening = null;
      return;
    }
  }
  // 牌库里可检索的统帅（按名字去重，保留牌库顺序；同名多张只记 count）
  function commanderOptions(p) {
    var seen = {}, out = [];
    p.deck.forEach(function (c) {
      if (c.kind !== 'commander') return;
      var nm = c.def.name;
      if (seen[nm]) { seen[nm].count++; return; }
      seen[nm] = { name: nm, defId: c.def.id, cost: c.def.cost || 0, count: 1 };
      out.push(seen[nm]);
    });
    return out;
  }
  // AI 选统帅（与人类同一套判据，可解释）：
  //   ① 手里已有同名统帅 → 选同名（走升级路线，机制上更强）
  //   ② 否则选费用最低的（早期能打出去；同费按牌库顺序，保持稳定）
  function aiTutorPick(p, opts) {
    opts = opts || commanderOptions(p);
    if (!opts.length) return '';
    var inHand = {};
    p.hand.forEach(function (c) { if (c.kind === 'commander') inHand[c.def.name] = 1; });
    for (var i = 0; i < opts.length; i++) if (inHand[opts[i].name]) return opts[i].name;
    var best = opts[0];
    for (var j = 1; j < opts.length; j++) if (opts[j].cost < best.cost) best = opts[j];
    return best.name;
  }
  function step(g, ai) {
    if (g.opening) { stepOpening(g, ai); return; }
    // ⭐ 待决选择（CC-03 Lv1 的『夜观天象 / 天降陨星』二选一、MZ-14 的 +0/+2 或 +2/+0）—— 优先于一切
    if (g.pendingChoice) {
      var pc = g.pendingChoice;
      if (g.human >= 0 && pc.owner === g.human) { g.pending = { type: 'choice', choice: pc }; return; }
      resolveChoice(g, pc, autoChoose(g, pc));
      return;
    }
    // 法术栈 / 响应窗口优先（行动环节与战斗段共用）
    if (liveStack(g)) {
      // ⭐ 2026-10-28/29 新口径：**双方各过一次牌（连续两次过牌）才结算**；法术不交权可连打。
      if (g.stackPass >= 2) {                       // ⭐ 2026-10-28：连续两次过牌才结算（双方各一次）
        // ⭐ 2026-10-29 用户裁决（回跳 bug 定稿）：栈结算后**直接按拍序推进**，不回 afterStack。
        //    · 拍 2 的响应链结算完 → 进攻方摆人（拍 3）
        //    · 拍 3/5/7 的响应链结算完 → 战斗伤害 → 战斗结束（行动权归防守方）
        //    · 行动环节的响应链结算完 → 轮到对手的完整行动段
        var wasBeat2 = g.combat && g.combat.afterStack === 2;
        resolveStack(g);
        if (g.winner !== null) return;
        if (g.combat) {
          if (wasBeat2) { stepCombat(g, ai); return; }   // 拍 2：防守方行动段继续（栈已清空）
          combatPrestrike(g, g.combat);
          resolveStack(g, true);                    // defer 技能（火攻等）此刻随 pairs 求值
          if (g.winner !== null) { g.combat = null; return; }
          resolveCombat(g, g.combat);
          if (g.winner === null) finishCombat(g);
          return;
        }
        g.active = 1 - g.stackCaster; g.passCount = 0;
        return;
      }
      // ⭐ 2026-10-29：战斗中的窗口路由（含栈非空）——拍 2/5/7 的窗口由 stepCombat 给出，
      //    摆格挡因此不再被"响应窗口"挡住（用户问题 1 的修复）。
      if (g.combat) { stepCombat(g, ai); return; }
      if (g.active === g.human) { g.pending = { type: 'action', responding: true }; return; }
      if (!ai) { g.pending = { type: 'action', responding: true }; return; }
      ai.takeAction(g, g.players[g.active]); return;
    }
    switch (g.phase) {
      case 'turn_start':
        doTurnStart(g); g.phase = 'action'; g.active = g.token; g.passCount = 0;
        log(g, '—— 第 ' + g.turn + ' 回合（P' + (g.token + 1) + ' 持令牌）——'); return;
      case 'combat': return stepCombat(g, ai);
      case 'action':
        if (g.passCount >= 2) { g.phase = 'turn_end'; return; }
        if (g.active === g.human) { g.pending = { type: 'action' }; return; }
        if (!ai) { g.pending = { type: 'action' }; return; }
        ai.takeAction(g, g.players[g.active]); return;
      case 'turn_end':
        doTurnEnd(g); checkWin(g);
        if (g.winner === null) nextTurn(g);
        return;
      default: return;
    }
  }
  function stepCombat(g, ai) {
    var cb = g.combat;
    if (!cb) { g.phase = 'action'; g.active = g.token; return; }
    switch (cb.beat) {
      case 2:                                                   // 拍 2：防守方行动环节
        /* ⭐ 2026-11-21：**只有过牌（defPassed）才关窗**。三方法术不关窗，可继续追加；
         *   单位/统帅由 afterPlay 直接设 defPassed。 */
        if (cb.defPassed) {
          cb.beat = 3; g.active = cb.att.idx;
          log(g, '【拍 3】轮到进攻方摆人上战场'); return;
        }
        if (g.active === g.human) { g.pending = { type: 'action', combat: 2 }; return; }
        if (!ai) { g.pending = { type: 'action', combat: 2 }; return; }
        ai.combatWindow(g, g.players[g.active], 2); return;
      case 3:                                                   // 拍 3：进攻方摆人
        if (g.active === g.human) { g.pending = { type: 'attack' }; return; }
        if (!ai) { g.pending = { type: 'attack' }; return; }
        ai.commitAttack(g); return;
      case 4:                                                   // 拍 4 过渡：攻击时技能栈已结算 → 进入格挡
        cb.beat = 5; g.active = cb.def.idx; return;
      case 6:                                                   // 拍 6 过渡：格挡时技能栈已结算 → 进入拍 7
        // ⭐ 同上：确认防守已算一次过牌 → 进拍 7 时计数 = 1，进攻方过一次牌就结算。
        cb.beat = 7; cb.pass7 = 1; g.active = cb.att.idx; return;
      case 5:                                                   // 拍 5：防守方分配格挡
        if (!cb._logged5) { cb._logged5 = true; log(g, '【拍 5】轮到防守方分配格挡者（可用已在军营的单位；也可放弃格挡）'); }
        if (g.active === g.human) { g.pending = { type: 'block', combat: cb }; return; }
        if (!ai) { g.pending = { type: 'block', combat: cb }; return; }
        ai.commitBlock(g); return;
      case 7:                                                   // 拍 7：攻守交替（**进攻方先**）
        if (!cb._logged7) { cb._logged7 = true; log(g, '【拍 7】回到进攻方行动 —— 可打瞬时/同步法术解掉格挡者，或过牌结算'); }
        // ⭐ 结算条件 = **连续两次过牌**（§7.1 拍 7 窗口层）。
        //    ⚠️ 栈上的那次过牌**也算一次**（见 pass 的栈分支）—— 所以"打同步 → 对手过牌"
        //    之后只会回到拍 7，**不会**顺手把战斗也结算掉。
        if ((cb.pass7 || 0) >= 2) {
          // ⭐ 拍 7 结算战斗前必须先做两件事：
          //   ① combatPrestrike：那些"攻击时、但要看格挡者"的静态判定（MZ-09 镜痕之盾）
          //   ② resolveStack(g, true)：把拍 4 起被 defer 的「火攻」此刻真正求值（cb.pairs 已定）
          combatPrestrike(g, cb);
          resolveStack(g, true);
          checkWin(g);
          if (g.winner !== null) { g.combat = null; return; }
          resolveCombat(g, cb);
          if (g.winner === null) finishCombat(g);
          return;
        }
        if (g.active === g.human) { g.pending = { type: 'action', combat: 7 }; return; }
        if (!ai) { g.pending = { type: 'action', combat: 7 }; return; }
        ai.combatWindow(g, g.players[g.active], 7); return;
      default: return;
    }
  }
  function afterPlay(g, p, r) {                 // 出牌后的收尾（含战斗段）
    g.pending = null;
    if (g.combat) {
      var cb = g.combat;
      /* 拍 2（战前窗口）是防守方的**一个行动环节**（玩法详解 §6.1：打 1 张牌 = 一个行动，
       * 做完立刻交优先权；只有**瞬时**法术"不占行动、不交优先权"）。
       * ⛔ 2026-10-28 曾按"法术一律不交权"实现 ⇒ 防守方打完同步法术后还停在自己窗口（用户报）。
       * ⭐ 2026-11-20 修：非瞬时法术（r === 'stack'，同步/行动）同样**用掉这次行动**，
       * 但**不立刻切 active** —— 栈还在，防守方仍可响应自己的牌；等栈空了再进拍 3。 */
      /* ⭐ 2026-11-21 用户裁决（新口径）：**只有打出单位/统帅才立刻关窗**；
       *   三方法术（瞬时/快速/慢速）一律**窗口保持，直到主动过牌**。
       *   ⛔ 旧口径是"打 1 张牌 = 一个行动，做完立刻交优先权（瞬时除外）"，
       *      实现里 `defSpellCast` 让"非瞬时法术"在栈空后自动进拍 3 —— 与用户口径冲突，已删除。 */
      if (cb.beat === 2 && p.idx === cb.def.idx) {
        if (r === 'unit' || r === 'commander') { cb.defPassed = true; g.active = cb.att.idx; }
      }
      return;
    }
    if (r === 'unit' || r === 'commander') endAction(g);
  }
  function endAction(g) { g.active = 1 - g.active; }
  function pass(g, p) {
    // ⚠️⚠️ 判据必须是 **liveStack**（= 栈里还有"活的"项），不是 `g.stack.length`。
    //    切片 3 起栈上可能只躺着 `defer` 技能（拍 4 入栈、拍 7 才求值）：那时栈**非空但没活项**，
    //    而"过牌"在这一刻的语义是**该拍的过牌**（拍 5 = 放弃格挡 / 拍 7 = 交机会 + 计 pass7），
    //    不是"响应栈"。用 `g.stack.length` 会让拍 5 的「放弃格挡」被吞掉（人类点了没反应），
    //    拍 7 的日志也会误报成「过牌（响应）」。—— 2026-10-12 对抗性自检抓到的真 BUG。
    if (liveStack(g)) {
      g.stackPass++;
      // ⭐ 拍 7 的「栈上过牌」有两重含义：① 让整个栈结算（§7.3 末「一次过牌即结算」）；
      //    ② 结束自己这一段、把机会交给对方（§7.1 拍 7 窗口）—— 所以它**要计入** pass7。
      //    ⚠️ 但它**不等于结算战斗**：战斗只在「连续两次过牌」时结算。
      //    2026-10-11 修：旧代码在这里写 `atkPassed = true`，于是"拍 7 一打同步 → 对手一过牌"
      //    就把栈和战斗一起结算，另一方**再也拿不到拍 7 窗口**（用户报的就是这个）。
      if (g.combat && g.combat.beat === 7) g.combat.pass7 = (g.combat.pass7 || 0) + 1;
      /* ⭐ 2026-11-28：拍 2 防守方对**自己那张法术栈**的过牌，同时算「关窗」——
       *   用户口径：打一张慢速 / 多张快速法术后点过牌 ⇒ 攻方反应、双方过牌期间无追加即结算法术，
       *   **直接进拍 3**，不该残留一次「防守方拍 2」。
       *   ⛔ 旧实现这里只 stackPass++ / endAction，defPassed 没置 ⇒ 栈结完 stepCombat 回到拍 2 防守方窗口（2890–2903），
       *      玩家要多过一次牌才进拍 3（实测 A/B 场景均卡住）。
       *   ⚠️ 严格限定「拍 2 + 过牌者=防守方」：攻方在拍 7 的栈响应过牌绝不走这条，pass7 计数不受影响。 */
      if (g.combat && g.combat.beat === 2 && p.idx === g.combat.def.idx) g.combat.defPassed = true;
      log(g, 'P' + (p.idx + 1) + ' 过牌（响应）'); endAction(g); return;
    }
    var cb = g.combat;
    if (cb) {
      // ⚠️ 战斗段每一拍都必须有明确后果 —— 绝不能"什么都不做"（否则调用方一按就死循环）
      // ⚠️ 每一拍都必须有后果。**不再要求"过牌者 = 该拍的行动方"** ——
      //   否则一旦对上不号就会变成"按了没反应"的死循环（2026-10-10 用户实测抓到的正是这个）。
      if (cb.beat === 2) { cb.defPassed = true; log(g, 'P' + (p.idx + 1) + ' 过牌（拍 2）→ 进入摆人'); g.active = cb.att.idx; return; }
      if (cb.beat === 3) { log(g, 'P' + (p.idx + 1) + ' 过牌（拍 3）→ 不摆人，改为全派'); commitAttack(g, cb.att, [], cb.challenges); return; }
      if (cb.beat === 5) { log(g, 'P' + (p.idx + 1) + ' 过牌（拍 5）→ 放弃格挡（全部放行）'); commitBlock(g, cb.attackers.map(function (a) { return { attackerUid: a.uid, blockerUid: null }; })); return; }
      if (cb.beat === 7) {
        // ⭐ 2026-10-10 用户澄清：拍 7 的窗口里**可以打 0…N 张**；一次过牌 = 结束自己这一段、**把机会交给对方**，
        //    **不是**结算；要**连续两次过牌**才结算战斗。（栈的结算另走 A：一次过牌即结算，见 step 的栈分支。）
        cb.pass7 = (cb.pass7 || 0) + 1;
        // ⚠️ 文案别串味：第 2 次过牌就是**结算**，不该再说"把机会交给对方"（用户照着日志核对时序时会被误导）。
        log(g, 'P' + (p.idx + 1) + ' 过牌（拍 7）→ '
          + ((cb.pass7 >= 2) ? ('双方连续过牌 ' + cb.pass7 + ' 次 → **结算战斗**')
                             : ('把机会交给对方（连续过牌 ' + cb.pass7 + ' 次）')));
        endAction(g); return;
      }
      // 拍 4 / 拍 6 是"技能入栈"的过渡拍；任何其他情况一律推进，绝不空转
      cb.beat += 1;
      return;
    }
    g.passCount++; log(g, 'P' + (p.idx + 1) + ' 过牌');
    endAction(g);
  }

  // ---------------- 人类 API ----------------
  var api = {
    humanPlay: function (g, uidOrCard, targets, slot, opts) {
      var p = g.players[g.human];
      var c = (typeof uidOrCard === 'object') ? uidOrCard : p.hand.filter(function (x) { return x.uid === uidOrCard; })[0];
      if (!c) return false;
      if (c.kind !== 'arm' && p.hand.indexOf(c) < 0) return false;
      if (!canPlay(g, p, c)) return false;
      if (c.kind !== 'arm') p.hand.splice(p.hand.indexOf(c), 1);   // ⚠️ 先离手
      opts = opts || {}; opts.slot = slot;
      var r = play(g, p, c, targets || [], opts);
      if (!r) { if (c.kind !== 'arm') p.hand.push(c); return false; }
      afterPlay(g, p, r);
      checkWin(g);
      return true;
    },
    humanOpening: function (g, choice, arg) {               // 确认开局的当前阶段
      if (!g.opening) return false;
      // 换牌阶段：choice = 'keep'（保留起手）| 'redraw'（全部重抽）；默认 redraw
      if (g.opening.stage === 'mulligan') g.opening.humanChoice = (choice === 'keep') ? 'keep' : 'redraw';
      // 检索阶段：choice = 'pick' + arg=统帅名（玩家选择）；兼容旧调用 'keep' → 交给默认挑法
      else if (g.opening.stage === 'tutor') g.opening.humanChoice = (choice === 'pick' && arg) ? arg : null;
      g.opening.humanPicked = true; g.pending = null;
      return true;
    },
    humanDeclare: function (g) { var p = g.players[g.human]; if (!declareAttack(g, p)) return false; g.pending = null; return true; },
    // ⭐ 2026-10-16（C+）：拍 3 取消进攻 = **本回合放弃攻击机会**（attacksLeft 不返还，用户拍板；
    //    宣布已把拍 2 送给对手，返还会让对手循环白赚战前回合）。确认出击之后不可撤。
    humanCancelAttack: function (g) {
      var cb = g.combat; if (!cb || cb.beat !== 3) return false;
      var p = cb.att;                                       // ⭐ 用战斗里的进攻方（测试场景没有 g.human）
      g.combat = null; g.pending = null; g.phase = 'action'; g.active = p.idx; g.passCount = 0;
      log(g, 'P' + (p.idx + 1) + ' 取消进攻（本回合放弃攻击机会）');
      return true;
    },
    humanCommitAttack: function (g, uids, ch, slots) { var p = g.players[g.human]; var ok = commitAttack(g, p, uids, ch, slots); g.pending = null; if (!ok) return false; if (!g.stack.length) g.active = g.combat.def.idx; return true; },
    humanCommitBlock: function (g, pairs) { if (!commitBlock(g, pairs)) return false; g.pending = null; return true; },
    humanSupply: function (g, tier, targets) {
      var p = g.players[g.human];
      var c = armInst(p, tier); if (!c || !canPlay(g, p, c)) return false;
      var r = play(g, p, c, targets || []); if (!r) return false;
      g.pending = null;
      if (r === 'unit' || r === 'commander') endAction(g);
      checkWin(g); return true;
    },
    humanAttack: function (g, uids, ch) {          // 兼容：一次做完 宣布+摆人
      var p = g.players[g.human];
      if (!declareAttack(g, p)) return false;
      g.combat.beat = 3;
      var ok = commitAttack(g, p, uids, ch);
      g.pending = null;
      return ok;
    },
    aiCommitAttack: function (g, p, uids, ch) { var ok = commitAttack(g, p, uids, ch); g.pending = null; if (!ok) return false; if (!g.stack.length) g.active = g.combat.def.idx; return true; },
    aiCommitBlock: function (g, pairs) { if (!commitBlock(g, pairs)) return false; g.pending = null; return true; },
    declareAttack: declareAttack, commitAttack: commitAttack, commitBlock: commitBlock,
    // ⚠️ 2026-10-11 删掉 `humanBlock(g, pairs)`：它直接 `assignBlockers + resolveCombat`，
    //    **完全绕过** commitBlock（不进「格挡时」技能栈）、拍 6 过渡与拍 7 窗口 → 正是用户报的
    //    "还没到拍 7 就结算了"。它当时已无任何调用方（死代码），留着就是把同一个坑埋回去。
    humanPass: function (g) {
      var p = g.players[g.human];
      pass(g, p); g.pending = null;
      return true;   // ⚠️ 结算一律交给 run()/step() 处理 —— 这里再手动 resolveStack 会和 step 的口径分叉（旧代码就是 `>=2` 写死在这里）
    },
    // ⭐ 军营内换格（2026-10-15 裁决「位序交给玩家」）：**免费、不占行动**
    //   目标格空 → 移过去；目标格有单位 → **交换**（两边 benchSlot 都要对上）
    humanReorderBench: function (g, uid, slot) {
      var p = g.players[g.human];
      var u = findUnit(p, uid);
      if (!u || benchSlotOf(p, u) < 0) return false;
      if (slot == null || slot < 0 || slot >= R.BENCH) return false;
      var b = benchNorm(p), cur = benchSlotOf(p, u), occ = b[slot];
      if (cur === slot) return false;
      b[cur] = occ || null; if (occ) occ.benchSlot = cur;
      b[slot] = u; u.benchSlot = slot;
      return true;
    },
    // ⭐ 待决选择的人类入口（CC-03 Lv1 二选一 / MZ-14 +0/+2 或 +2/+0）：idx 由界面按钮给出
    humanChoice: function (g, idx) {
      if (!g.pendingChoice) return false;
      resolveChoice(g, g.pendingChoice, idx); g.pending = null;
      return true;
    },
    // 查询/工具
    run: run, step: step, play: play, attack: attack, canPlay: canPlay, costOf: costOf,
    endAction: endAction, pass: pass,
    // AI 专用入口（与人类入口同逻辑，只是不需要 pending 检查）
    humanPlayAI: function (g, p, c, targets) {
      if (p.hand.indexOf(c) < 0) return false;
      if (!canPlay(g, p, c)) return false;
      p.hand.splice(p.hand.indexOf(c), 1);           // ⚠️ 先离手，再结算"打出时"效果
      var r = play(g, p, c, targets || []);
      if (!r) { p.hand.push(c); return false; }      // 失败回滚
      afterPlay(g, p, r);
      checkWin(g); return true;
    },
    aiSupply: function (g, p, tier, targets) {
      var c = armInst(p, tier); if (!c || !canPlay(g, p, c)) return false;
      var r = play(g, p, c, targets || []); if (!r) return false;
      afterPlay(g, p, r);
      checkWin(g); return true;
    },
    specOf: specOf, groups: groups, needTargets: needTargets, armInst: armInst, liveStack: liveStack,
    allUnits: allUnits, aliveUnits: aliveUnits, foeUnits: foeUnits, strongest: strongest, weakest: weakest,
    hasKw: hasKw, hasAttackTrigger: function (u) { return !!(TRIG[u.cardId] && TRIG[u.cardId].attack); },
    // ⭐ 军营定长 7 槽（2026-10-15）：界面/测试请用这几个，别直接读 p.bench.length
    benchCount: benchCount, benchUnits: benchUnits, benchSlotOf: benchSlotOf,
    // ⭐ 统帅查询（界面的「同名=升级」判断用）
    cmdUnits: cmdUnits, cmdUnit: cmdUnit, cmdLv: cmdLv,
    // ⭐ 战场定长 5 槽（2026-10-15）：界面/测试请用这几个，别直接读 p.field.length
    fieldCount: fieldCount, fieldUnits: fieldUnits, fieldSlotOf: fieldSlotOf,
    upgradeInfo: upgradeInfo, applyAuras: applyAuras, sync: sync, attackCandidates: attackCandidates,
    // ⭐ 界面用：统帅「升级条件 + 进度」（直接用场上单位，不需要手牌实例）—— 2026-10-16
    // ⭐ 2026-10-18 裁决 7：多统帅 ⇒ 返回**数组**（每个在场且未满级的统帅一条），无可升级者返回 null
    cmdUpgrade: function (g, p) {
      var out = cmdUnits(p).map(function (u) {
        var lv = u.level || 1;
        if (lv >= CMD_MAX_LV) return null;
        var k = condAt(u.cardId, lv + 1);
        var prog = (k.need === null) ? '—' : (k.get(u, p) + ' / ' + k.need);
        return { uid: u.uid, cardId: u.cardId, level: lv, next: lv + 1, text: k.text, prog: prog, ok: upgradeReady(g, p, u) };
      }).filter(Boolean);
      return out.length ? out : null;
    },
    damage: damage, damageCity: damageCity, summon: summon, debuff: debuff, buff: buff, grantKw: grantKw,
    // ⭐ 单位离场的唯一入口（cause: 'death' 阵亡 / 'obliterate' 撕卡 / 'bounce' 回手 / 'exile' 放逐）。
    //   加"回手"类卡牌时直接 `M.leaveBoard(g, p, u, 'bounce')`，别再自己 splice。
    leaveBoard: leaveBoard, LEAVE_ROUTE: LEAVE_ROUTE,
    ARM: ARM, CARD: CARD, CMDR: CMDR, RULE: R, CITY: CITY, FNAME: FNAME,
    newGame: newGame, log: log, checkWin: checkWin, whyNot: whyNot,
    validateDeck: function (faction, ids) { return validateDeck(faction, ids); },   // ⭐ 卡组合法性校验（样例卡组/测试用）
    validateCommanders: function (faction, ids) { return validateCommanders(faction, ids); },   // ⭐ 统帅合法性（跨城邦 ≤2、≥1 主城邦）
  };
  /* ⭐ 效果原语导出（2026-11-14）：给征途专属卡实现效果用。
   *   只导出已有函数的**引用**，不改任何逻辑；标准模式不受影响。 */
  api.fx = {
    damage: damage, damageCity: damageCity, buff: buff, debuff: debuff,
    grantKw: grantKw, hasKw: hasKw, alive: alive,
    summon: summon, summonN: summonN,
    pushHand: pushHand, draw: draw, applyChain: applyChain, removeChain: removeChain,
    strongest: strongest, weakest: weakest, cmdUnit: cmdUnit, cmdUnits: cmdUnits,
    allUnits: allUnits, aliveUnits: aliveUnits, foeUnits: foeUnits,
    gainToken: gainToken, costOf: costOf, log: log, sync: sync,
    pendBuff: pendBuff, applyAuras: applyAuras
  };
  /* 造一张指定卡的实例（征途的敌方卡池跨阵营，绕开 buildDeck 的阵营校验） */
  api.makeCard = function (id, owner, kind) {
    var def = CARD[id] || (CMDR && CMDR[id]);
    if (!def) return null;
    return inst(def, owner, kind || 'regular');
  };
  api.registerCommander = function (id, tbl) { CMD_FX[id] = tbl; };
  api.syncCmdLevel = syncCmdLevel;      // 征途：跨关保留等级时，补该级的关键词/护盾
  api.cmdTraits = cmdTraits;
  api.fireCmdFx = fireCmdFx;
  api.registerTarget = function (id, spec) {
    if (TARGET[id]) { console.warn('[fx] 目标 ' + id + ' 已存在，拒绝覆盖'); return false; }
    TARGET[id] = spec; return true;
  };
  api.defineProtocol = function (name, handlers) { PROTOCOLS[name] = handlers; };
  api.addProtocol = addProtocol;
  api.hasProtocol = function (u, name) { return !!(u && u.protocols && u.protocols[name]); };
  api.registerSpell = function (id, fn) {
    if (SPELL[id]) { console.warn('[fx] 法术 ' + id + ' 已有实现，拒绝覆盖'); return false; }
    SPELL[id] = fn; return true;
  };
  api.registerTrig = function (id, tbl) {
    if (TRIG[id]) { console.warn('[fx] 触发 ' + id + ' 已有实现，拒绝覆盖'); return false; }
    TRIG[id] = tbl; return true;
  };
  api.hooks = HOOKS;                                   // 只读引用（调试用）
  api.modePolicy = MODE;                               // 只读引用（调试/闸门用）
  api.registerHooks = function (h) { for (var k in h) HOOKS[k] = h[k]; };
  api.clearHooks = function () { for (var k in HOOKS) delete HOOKS[k]; };
  api.setModePolicy = function (p) {
    if (p && typeof p.drawCount === 'number' && p.drawCount > 0) MODE.drawCount = p.drawCount;
    if (p && typeof p.clampCityHp === 'boolean') MODE.clampCityHp = p.clampCityHp;
    return MODE;
  };
  api.clearModePolicy = function () { resetMode(); return MODE; };
  /* ⭐ 2026-11-19：动态减费钩子（可注册多个，求和）。
   *   调用方 `journey_mods.js` 一直在调它 —— 但引擎此前**没有这个 API**，
   *   `M.registerCostHook && ...` 静默短路 ⇒ 道具「背水」永久失效（1.6 VP 买空）。
   *   ⚠️ 与 `registerHooks` 不同：这里**追加**而不是覆盖；征途开局 arm / 退出 disarm 会清零。 */
  api.registerCostHook = function (fn) { if (typeof fn === 'function') COST_HOOKS.push(fn); return true; };
  api.clearCostHooks = function () { COST_HOOKS.length = 0; };
  g.MUF = api; g.MUF_ENGINE = api;
})(typeof globalThis !== 'undefined' ? globalThis : this);
