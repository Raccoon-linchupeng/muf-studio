/* ============================================================================
 * data/journey_commanders.js —— 敌方 4 位统帅（无终恨意 / 暗黑万械宫）
 * ----------------------------------------------------------------------------
 * ⚠️ 必须在 core/engine.js **之前**加载（引擎初始化时把 D.commanders 读进 CMDR）。
 * ⚠️ faction_code 暂借用原阵营：引擎目前只有 SD/GD/CB/MZ 四个阵营，
 *    "暗黑万械宫"作为独立阵营尚未实装（等资本模式上线）。玩法上无影响。
 * ⚠️ upgrade_cond 必须能被 core/engine.js 的 COND_PAT 正则解析，否则视为"无条件升级"。
 * ============================================================================ */
(function (g) {
  var D = g.MUF_DATA;
  if (!D || !D.commanders) { console.warn('[journey_commanders] 数据未就绪'); return; }
  var EXIST = {};
  D.commanders.forEach(function (c) { EXIST[c.id] = 1; });

  var NEW = [
    {
      id: 'DM-C1',
      title_first: true,   /* 名字是「称号·本名」：卡面取本名、详情取称号 */ faction: '沙河王座', faction_code: 'SD',
      name: '无终恨意·图特摩斯三世', cost: 4,
      levels: [
        { level: 'Lv1', stats: '4/4', atk_gain: 4, hp_gain: 4, vp_stats: 8, vp_keywords: 0, vp_extra: 6,
          vp_total: 14, vp_budget: 13.5, delta: 0.5,
          ability: '回合结束时，此牌和我方最强的 1 个非统帅单位各获得 +1/+1',
          upgrade_cond: '此牌在场时，完成 1 次击杀' },
        { level: 'Lv2', stats: '+1/+1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 0, vp_extra: 3,
          vp_total: 5, vp_budget: 13.5, delta: 0,
          ability: '新增：升级时，立即对最强的敌方单位造成相当于此牌攻击力的伤害',
          upgrade_cond: '此牌在场时，完成 3 次击杀' },
        { level: 'Lv3', stats: '+1/+1 · 决斗', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 3, vp_extra: 4,
          vp_total: 9, vp_budget: 13.5, delta: 0,
          ability: '新增：击杀敌方单位时，全部我方单位获得 +1/+0（永久）',
          upgrade_cond: '—' }
      ]
    },
    {
      id: 'DM-C2',
      title_first: true,   /* 名字是「称号·本名」：卡面取本名、详情取称号 */ faction: '赤壁', faction_code: 'CB',
      name: '无终恨意·周瑜', cost: 3,
      levels: [
        { level: 'Lv1', stats: '2/3 · 法术护盾 ×1', atk_gain: 2, hp_gain: 3, vp_stats: 5, vp_keywords: 3, vp_extra: 6,
          vp_total: 14, vp_budget: 13.5, delta: 0.5,
          ability: '打出此牌时以及回合开始时，赋予未被施加锁链的敌方最弱单位锁链',
          upgrade_cond: '本牌局我方为 4 个敌方单位施加锁链' },
        { level: 'Lv2', stats: '+1/+1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 0, vp_extra: 4,
          vp_total: 6, vp_budget: 13.5, delta: 0,
          ability: '新增：我方对敌方单位施加锁链时，对敌方城邦造成 1 点伤害；每回合至多触发 3 次',
          upgrade_cond: '本牌局我方为 8 个敌方单位施加锁链' },
        { level: 'Lv3', stats: '+1/+1 · 法术护盾 ×1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 3, vp_extra: 5,
          vp_total: 10, vp_budget: 13.5, delta: 0,
          ability: '新增：升级时，赋予所有被施加锁链的敌方单位 −3/−0，然后给全部未锁链的敌方单位上锁链；攻击力小于 3 的敌方单位无法格挡此牌',
          upgrade_cond: '—' }
      ]
    },
    {
      id: 'DM-C3',
      title_first: true,   /* 名字是「称号·本名」：卡面取本名、详情取称号 */ faction: '镜庭', faction_code: 'MZ',
      name: '无终恨意·千镜织华', cost: 2,
      levels: [
        { level: 'Lv1', stats: '1/2', atk_gain: 1, hp_gain: 2, vp_stats: 3, vp_keywords: 0, vp_extra: 6,
          vp_total: 9, vp_budget: 9.5, delta: 0.5,
          ability: '我方攻击时，若此牌不在战场，则施放技能「织镜」',
          upgrade_cond: '本牌局我方施放 2 次「织镜」' },
        { level: 'Lv2', stats: '+1/+1 · 法术护盾 ×1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 3, vp_extra: 4,
          vp_total: 9, vp_budget: 9.5, delta: 0,
          ability: '新增：将【织镜】改为——额外赋予我方最强的 1 个单位此牌的特性（不可叠加的特性不会重复赋予）',
          upgrade_cond: '本牌局我方施放 4 次「织镜」' },
        { level: 'Lv3', stats: '+1/+1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 0, vp_extra: 4,
          vp_total: 6, vp_budget: 9.5, delta: 0,
          ability: '新增：回合开始时，若本回合我方有进攻权，此牌获得 +1/+1',
          upgrade_cond: '—' }
      ]
    },
    {
      id: 'DM-C4',
      title_first: true,   /* 名字是「称号·本名」：卡面取本名、详情取称号 */ faction: '暗黑万械宫', faction_code: 'MZ',
      name: '无终恨意·机械造物主', cost: 5,
      levels: [
        { level: 'Lv1', stats: '5/5 · 无双', atk_gain: 5, hp_gain: 5, vp_stats: 10, vp_keywords: 4, vp_extra: 6,
          vp_total: 20, vp_budget: 19.5, delta: 0.5,
          ability: '打出此牌以及回合开始时，在手牌中随机生成 1 张费用为 1 的「协议」牌',
          upgrade_cond: '本牌局我方打出 3 次「协议」牌' },
        { level: 'Lv2', stats: '+1/+1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 0, vp_extra: 8,
          vp_total: 10, vp_budget: 19.5, delta: 0,
          ability: '新增：回合结束时，我方拥有 3 种协议或以上的单位将清空自身全部协议特性及协议带来的增益；每触发一次，对全体敌方单位造成 2 点伤害，共 2 次',
          upgrade_cond: '本牌局我方打出 6 次「协议」牌' },
        { level: 'Lv3', stats: '+1/+1 · 法术护盾 ×1', atk_gain: 1, hp_gain: 1, vp_stats: 2, vp_keywords: 3, vp_extra: 6,
          vp_total: 11, vp_budget: 19.5, delta: 0,
          ability: '新增：升级时，我方每拥有 1 个协议特性，对敌方最弱单位造成 1 点伤害，并赋予我方最强单位 +2/+0',
          upgrade_cond: '—' }
      ]
    }
  ];

  // ⭐ 2026-11-16：同 journey_cards —— 引擎已加载时只暂存，由 MUF_JOURNEY.arm() 开局注入
  var LATE = !!(g.MUF && g.MUF.CMDR);
  var added = 0;
  if (!LATE) NEW.forEach(function (c) { if (!EXIST[c.id]) { D.commanders.push(c); added++; } });
  g.MUF_JOURNEY_COMMANDERS = NEW;
  if (added) console.log('[journey_commanders] 已注入 ' + added + ' 位敌方统帅');
  if (LATE) console.log('[journey_commanders] 暂存 ' + NEW.length + ' 位敌方统帅（开局 arm 时才进 CMDR 表）');
})(globalThis);
