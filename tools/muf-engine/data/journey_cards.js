/* ============================================================================
 * data/journey_cards.js —— 征途模式 14 张专属新卡
 * ----------------------------------------------------------------------------
 * ⚠️ 必须在 core/engine.js **之前**加载：引擎初始化时会把 MUF_DATA.cards 读进 CARD 表。
 * 数据来源：MUF-数值工作台-v3.html（最新版），不是卡牌清单 xlsx（那里是早期版本）。
 * ============================================================================ */
(function (g) {
  var D = g.MUF_DATA;
  if (!D) { console.warn('[journey_cards] MUF_DATA 未加载'); return; }
  var EXIST = {};
  D.cards.forEach(function (c) { EXIST[c.id] = 1; });
  var NEW = [
 {
  "id": "GD-X01",
  "name": "斯巴达重装兵",
  "faction_code": "GD",
  "type": "单位",
  "cost": 6,
  "atk": 8,
  "hp": 3,
  "spell_speed": null,
  "effect": "攻击与格挡时，本回合赋予此牌以及我方最强统帅+0/+3",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'hp',q:6,d:'turn'}]"
 },
 {
  "id": "GD-X02",
  "name": "阿瑞斯的战吼",
  "faction_code": "GD",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "立即获得1次进攻权，本牌局此牌费用+1",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'atkup',q:1,d:'none'}]"
 },
 {
  "id": "GD-X03",
  "name": "佩琉斯之矛",
  "faction_code": "GD",
  "type": "法术",
  "cost": 8,
  "atk": 0,
  "hp": 0,
  "spell_speed": "慢速",
  "effect": "对 1 个敌方单位造成N点伤害，N取决于我方最强统帅的攻击力",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'dmg',q:9,d:'none'}]"
 },
 {
  "id": "CB-X01",
  "name": "乌林纵火者",
  "faction_code": "CB",
  "type": "单位",
  "cost": 2,
  "atk": 1,
  "hp": 2,
  "spell_speed": null,
  "effect": "此牌在场时，「火攻」的伤害+1",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'fire',q:4,d:'aura'}]"
 },
 {
  "id": "CB-X02",
  "name": "连环锁",
  "faction_code": "CB",
  "type": "法术",
  "cost": 3,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "对 1 个敌方单位施加锁链；若已被施加，则改为对其造成 2 点伤害",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'chain',q:1,d:'none'},{k:'dmg',q:2,d:'cond'}]"
 },
 {
  "id": "CB-X03",
  "name": "先登之勇",
  "faction_code": "CB",
  "type": "法术",
  "cost": 1,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "本回合赋予1 个我方单位疾步",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'haste',q:1,d:'turn'}]"
 },
 {
  "id": "CB-X04",
  "name": "火趁风威",
  "faction_code": "CB",
  "type": "法术",
  "cost": 4,
  "atk": 0,
  "hp": 0,
  "spell_speed": "慢速",
  "effect": "本回合每有1名敌方单位阵亡，则对敌方城邦造成1点伤害",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'city',q:3,d:'none'}]"
 },
 {
  "id": "MZ-X01",
  "name": "受光之镜",
  "faction_code": "MZ",
  "type": "单位",
  "cost": 12,
  "atk": 8,
  "hp": 5,
  "spell_speed": null,
  "effect": "无双，本牌局我方每打出 1 张增益法术牌，此牌费用-1，费用最低为5",
  "keywords": "无双",
  "status": "征途专属",
  "fx": "[{k:'trample',q:1,d:'none'},{k:'reduce',q:7,d:'none'}]"
 },
 {
  "id": "MZ-X02",
  "name": "镜前的祝祷",
  "faction_code": "MZ",
  "type": "法术",
  "cost": 4,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "移除1名我方单位的全部增益，然后赋予给本牌局下一个打出的我方单位。",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'ret',q:2,d:'none'}]"
 },
 {
  "id": "MZ-X03",
  "name": "照影成杀",
  "faction_code": "MZ",
  "type": "法术",
  "cost": 7,
  "atk": 0,
  "hp": 0,
  "spell_speed": "快速",
  "effect": "指定1名敌方单位，下个回合开始时，击杀该单位，若该单位为敌方统帅，则下下个回合开始时击杀。",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'kill',q:1,d:'none'}]"
 },
 {
  "id": "SD-X01",
  "name": "守碑者",
  "faction_code": "SD",
  "type": "单位",
  "cost": 1,
  "atk": 1,
  "hp": 1,
  "spell_speed": null,
  "effect": "打出此牌时，本牌局我方打出的下一个统帅获得+0/+2",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'hp',q:2,d:'turn'}]"
 },
 {
  "id": "SD-X02",
  "name": "奠基之礼",
  "faction_code": "SD",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "慢速",
  "effect": "立即以及接下来每个回合开始时，赋予我方最弱单位+0/+2",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'hp',q:10,d:'aura'}]"
 },
 {
  "id": "SD-X03",
  "name": "倾卷之仪",
  "faction_code": "SD",
  "type": "法术",
  "cost": 3,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "抽出剩余的牌",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'draw',q:3,d:'none'}]"
 },
 {
  "id": "SD-X04",
  "name": "索贝克之召",
  "faction_code": "SD",
  "type": "法术",
  "cost": 7,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬发",
  "effect": "召唤1个鳄鱼神索贝克，我方各处的鳄鱼神索贝克获得+0/+2，本牌局此牌费用+1",
  "keywords": "",
  "status": "征途专属",
  "fx": "[{k:'summon',q:13,d:'none'},{k:'spawn',q:1,d:'none'},{k:'hp',q:2,d:'none'}]"
 },
 {
  "id": "DM-01",
  "name": "蚁附卒",
  "faction_code": "DM",
  "type": "单位",
  "cost": 1,
  "atk": 1,
  "hp": 2,
  "spell_speed": null,
  "effect": "攻击时，此牌对敌方城邦造成双倍伤害",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "DM-02",
  "name": "镇石",
  "faction_code": "DM",
  "type": "单位",
  "cost": 5,
  "atk": 2,
  "hp": 2,
  "spell_speed": null,
  "effect": "基石；此牌在场时，敌方单位攻击力 -1，每合并 1 张基石便再多 -1",
  "keywords": "基石",
  "status": "征途专属"
 },
 {
  "id": "DM-03",
  "name": "噬恩者",
  "faction_code": "DM",
  "type": "单位",
  "cost": 7,
  "atk": 6,
  "hp": 4,
  "spell_speed": null,
  "effect": "无双；我方场上每有 1 名带强化道具的单位，此牌获得 +1/+0 与 1 层法术护盾",
  "keywords": "无双",
  "status": "征途专属"
 },
 {
  "id": "DM-04",
  "name": "协议·歼灭",
  "faction_code": "DM",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "赋予 1 名我方单位「协议：歼灭」",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "DM-05",
  "name": "协议·坚守",
  "faction_code": "DM",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "赋予 1 名我方单位「协议：坚守」",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "DM-06",
  "name": "协议·升级",
  "faction_code": "DM",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "赋予 1 名我方单位「协议：升级」",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "GC-S1",
  "name": "神怒",
  "faction_code": "GD",
  "type": "法术",
  "cost": 3,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "本回合，我方攻击力大于 5 的单位获得【疾步】；我方全体单位获得 +1/+0",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "CC-S1",
  "name": "焚天",
  "faction_code": "CB",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "对敌方所有已受伤的单位各造成 2 点伤害",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "MC-S1",
  "name": "千影",
  "faction_code": "MZ",
  "type": "法术",
  "cost": 4,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "赋予我方所有已有增益的单位 +2/+2",
  "keywords": "",
  "status": "征途专属"
 },
 {
  "id": "CH-S1",
  "name": "丰碑",
  "faction_code": "SD",
  "type": "法术",
  "cost": 5,
  "atk": 0,
  "hp": 0,
  "spell_speed": "瞬时",
  "effect": "我方统帅回复 7 点生命值",
  "keywords": "",
  "status": "征途专属"
 }
];
  // ⭐ 2026-11-16：两段式注入。
  //   · 引擎**还没**加载（node 测试顺序：slice → cards → engine）⇒ 直接进 D.cards，engine 建表时收进去。
  //   · 引擎**已经**加载（demo 单文件顺序：engine → cards）⇒ 只暂存，等 MUF_JOURNEY.arm() 在开局那一刻
  //     同时写 CARD / D.cards。否则标准模式的卡牌图鉴与卡组编辑会凭空多出 24 张征途卡。
  var LATE = !!(g.MUF && g.MUF.CARD);
  var DEFS = NEW.map(function (c) {
    var o = {};
    for (var k in c) if (k !== 'fx') o[k] = c[k];     // fx 是设计标注，引擎不读（原实现也是剥掉的）
    return o;
  });
  var added = 0;
  if (!LATE) {
    DEFS.forEach(function (card) {
      if (EXIST[card.id]) return;           // 幂等：重复加载不会重复插入
      D.cards.push(card);
      added++;
    });
  }
  g.MUF_JOURNEY_CARDS = DEFS;
  if (added) console.log('[journey_cards] 已注入 ' + added + ' 张征途专属卡');
  if (LATE) console.log('[journey_cards] 暂存 ' + DEFS.length + ' 张征途专属卡（开局 arm 时才进 CARD 表）');
})(globalThis);
