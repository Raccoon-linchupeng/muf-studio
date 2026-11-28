/* ============================================================================
 * demo/index.html · 表现层 v2（**引擎接管版**，2026-10-15）
 * ----------------------------------------------------------------------------
 * 与原型相比**拆掉了什么**（原型那套"第二时序"）：
 *   SCENE / B / freshBoard / mk / placeInBench / phase(block|foe7|resolve|action|turnend)
 *   playCheck / legalTargets / unitState / laneDamage / runCombat / resolveStack /
 *   applyStackItem / applyBuff / applyVengeance / initStack / STACK / returnSurvivors /
 *   endTurn / rollTurn / newRound / debugPhase / assignBlocker / returnToBench / 拖拽层
 * 与原型相比**保留了什么**：CSS 全量、DOM 骨架、卡面三密度（ccCard/handCard）、
 *   关键词图标与阵营纹、详情弹窗、标题/引导/结算屏、☰ 菜单、演出层（toast/banner/飘字）。
 * **唯一的时间线来源 = 引擎**：读 `g.pending` / `g.combat.beat` / `g.phase` / `g.stack` / `g.winner`。
 * 数据源 = `MUF_DATA`（`data/slice_v1.js`），不再用 mockups/real-cards.js。
 * ========================================================================== */

/* ---------------- 常量与查表 ---------------- */
var D = MUF_DATA, M = MUF, AI = MUF_AI;

/* ⭐ 2026-10-24 S1-1 · 开发者模式门禁
   ---------------------------------------------------------------
   以前「开发工具（玩家不可见）」整组、结算页的 checkWin 脚注、详情页的
   「数据源：MUF-完整卡牌清单-v1.xlsx」都直接暴露在 dist 里。
   现在统一收敛到这一个开关：默认关闭，只有 ?dev=1 才放出来。
   ⛔ 不要再用「反正没人看」当理由把调试入口留在默认路径上。 */
var DEV = (function () {
  try { return /(?:^|[?&])dev=1(?:&|$)/.test(location.search) || /(?:^#|&)dev$/.test(location.hash); }
  catch (e) { return false; }
})();
function devOnly(el) {                       // 默认隐藏，仅 dev 模式放出（用 hidden 属性，天然不进 Tab 序列）
  if (!el) return;
  if (DEV) el.removeAttribute('hidden'); else el.setAttribute('hidden', '');
}
function applyDevGate() {
  /* ⭐ 2026-11-24 菜单精简：devGroup / devSep / resetViewBtn / devBeatBtn / devEndWinBtn / devEndLoseBtn
   *   的 DOM 与绑定一并删除（用户裁决：生产态从不可见、纯调试遗留）。devOnly() 对 null 安全，
   *   这里只留真正还在的 endDevTag。注意 `devmode-on`（?dev=1 的版本戳等）≠ `devmode`（拍位条），
   *   后者随 devBeatBtn 一起退役，别指望 URL 参数还能把它放出来。 */
  devOnly(document.getElementById('endDevTag'));      // 结算页脚注（checkWin 说明）
  if (DEV) document.body.classList.add('devmode-on');
}

var RN = M.RULE;                                  // { HAND, BENCH, FIELD, ... }
var FACNAME = { SD: '沙河王座', GD: '苍穹神域', CB: '赤壁', MZ: '镜庭' };
/* ⭐ 2026-10-26 修：原来只登记了 SD/CB/GD，**漏了 MZ** ⇒ 镜庭对局时城门图不换，
 *   实际停在上一张（实测停在赤壁），比空白更误导。gate-mz.jpg 早就画好了，只是没接上。
 *   这里用 1600×900 的压缩版（269KB vs 原图 545KB）：面板最宽只到 288px，2x 屏也只用到 ~576px。 */
var GATE = {
  SD: 'art-anchor/gate-sd.jpg',
  CB: 'art-anchor/gate-cb.jpg',
  GD: 'art-anchor/gate-gd.jpg',
  MZ: 'art-anchor/gate-mz-1600.jpg'
};
/* 每张城门图的"建筑焦点"（画面里主体在哪）：面板是竖条，cover 裁切会砍掉两侧，
 * 焦点给错了就会出现"图在、但只剩空水/空沙"——用户截图报的就是这个。 */
var GATE_FX = { SD: [30, 52], CB: [62, 52], GD: [34, 55], MZ: [50, 45] };
/* ⭐ 2026-10-27 每角色卡面锚点：不同立绘的头顶高度不一样（CH-01 头顶 28%、CH-02 头顶 17%），
 *   统一 52% 会把后者切头 ⇒ 由 make_cmd_art.py 量出来写进这张表；缺省走 CSS 的 52%。 */
/* ⭐ 2026-11-03：水印修复（裁顶 21px + 缩放 3.2%）后，内容整体上移约 2~3%；
 *    军营卡盒 93×68 只露约 55% 图高 ⇒ 位移被放大到 ~5%，低 fy 的卡头顶会顶到卡盒上边。
 *    实测四档 fy（20/22/29/55）后统一 **-5** 补偿；CH-01 原本没有条目（走默认 50%），补 45。
 *    ⚠️ 以后再裁立绘/改取景，这里要跟着重算。 */
var CMD_FY = { 'CH-01': 45, 'CH-01-lv2': 45, 'CH-01-lv3': 45, 'CH-02': 46, 'CH-02-lv2': 46, 'CH-02-lv3': 46, 'CH-03': 15, 'CH-03-lv2': 27, 'CH-03-lv3': 15, 'CC-01': 17, 'CC-01-lv2': 40, 'CC-01-lv3': 38, 'CC-02': 17, 'CC-02-lv2': 17, 'CC-02-lv3': 17, 'CC-03': 50, 'CC-03-lv2': 53, 'CC-03-lv3': 50, 'GC-01': 37, 'GC-01-lv2': 42, 'GC-01-lv3': 44, 'GC-02': 26, 'GC-02-lv2': 44, 'GC-02-lv3': 44, 'GC-03': 22, 'GC-03-lv2': 22, 'GC-03-lv3': 22, 'MC-01': 24, 'MC-01-lv2': 24, 'MC-01-lv3': 24, 'MC-02': 17, 'MC-02-lv2': 39, 'MC-02-lv3': 17, 'MC-03': 18, 'MC-03-lv2': 18, 'MC-03-lv3': 18 , 'DM-C1': 8, 'DM-C1-lv2': 10, 'DM-C1-lv3': 10, 'DM-C2': 6, 'DM-C2-lv2': 8, 'DM-C2-lv3': 8, 'DM-C3': 4, 'DM-C3-lv2': 6, 'DM-C3-lv3': 6, 'DM-C4': 10, 'DM-C4-lv2': 12, 'DM-C4-lv3': 12};
function imgTag(u) {
  if (!u || !u.img) return '';
  var id = u.id || u.cardId || '';
  var lvl = u.level || u.lv || 1;   // ⚠️ 卡面 view 里等级字段叫 lv，单位对象上叫 level —— 两个都要认
  var lvKey = (lvl > 1) ? (id + '-lv' + lvl) : null;
  var fy = (lvKey && CMD_FY[lvKey] != null) ? CMD_FY[lvKey]
         : ((CMD_FY[id] != null) ? CMD_FY[id] : null);
  // ⭐ 2026-11-02 统帅 Lv2/Lv3 卡面「箔面」动效层。
  //    学的炉石金卡（暴雪《Hearthside Chat - Golden Cards》）：箔纹 + 高光扫 + 描金框 + 底部光呼吸，四效果，
  //    ⛔ 不用粒子（粒子会跟原画里已有的碎镜/火星抢语义，且违反「动画要加进体验、不能成为焦点」那条准则）。
  //    ⛔ Lv1 一个层都不挂 —— 承诺 Δ明度 = 0，升级前的卡面跟以前完全一样。
  //    挂点：.ca（战场）/ .ha（手牌）/ .dhead（详情），三者都是 position:relative + overflow:hidden，绝对定位可被正确裁切。
  var foil = (lvl > 1)
    ? '<i class="cf ' + fac(u.faction) + '" data-lv="' + lvl + '" aria-hidden="true"></i>'
    : '';
  return '<img src="' + u.img + '" alt="" data-lv="' + lvl + '"'
    + (fy != null ? ' style="object-position:center ' + fy + '%"' : '') + '>' + foil;
}
var ART = {
  'DM-01': 'art/DM-01.jpg',
  'DM-02': 'art/DM-02.jpg',
  'DM-03': 'art/DM-03.jpg',
  'DM-04': 'art/DM-04.jpg',
  'DM-05': 'art/DM-05.jpg',
  'DM-06': 'art/DM-06.jpg',
  /* ⭐ 2026-11-18/19 征途玩家侧新卡（苍穹 GD-X01~03 + 赤壁 CB-X01~04 + 沙河 SD-X01~04 + 镜庭 MZ-X01~03） */
  'GD-X01': 'art/GD-X01.jpg',
  'GD-X02': 'art/GD-X02.jpg',
  'GD-X03': 'art/GD-X03.jpg',
  'CB-X01': 'art/CB-X01.jpg',
  'CB-X02': 'art/CB-X02.jpg',
  'CB-X03': 'art/CB-X03.jpg',
  'CB-X04': 'art/CB-X04.jpg',
  'SD-X01': 'art/SD-X01.jpg',
  'SD-X02': 'art/SD-X02.jpg',
  'SD-X03': 'art/SD-X03.jpg',
  'SD-X04': 'art/SD-X04.jpg',
  'MZ-X01': 'art/MZ-X01.jpg',
  'MZ-X02': 'art/MZ-X02.jpg',
  'MZ-X03': 'art/MZ-X03.jpg',
  /* ⭐ 2026-11-18 四张统帅 Lv3 专属牌（能力牌，画面不出现统帅本人的脸） */
  'GC-S1': 'art/GC-S1.jpg',
  'CC-S1': 'art/CC-S1.jpg',
  'MC-S1': 'art/MC-S1.jpg',
  'CH-S1': 'art/CH-S1.jpg',
  'DM-C1': 'art/DM-C1.jpg',
  'DM-C1-lv2': 'art/DM-C1-lv2.jpg',
  'DM-C1-lv3': 'art/DM-C1-lv3.jpg',
  'DM-C2': 'art/DM-C2.jpg',
  'DM-C2-lv2': 'art/DM-C2-lv2.jpg',
  'DM-C2-lv3': 'art/DM-C2-lv3.jpg',
  'DM-C3': 'art/DM-C3.jpg',
  'DM-C3-lv2': 'art/DM-C3-lv2.jpg',
  'DM-C3-lv3': 'art/DM-C3-lv3.jpg',
  'DM-C4': 'art/DM-C4.jpg',
  'DM-C4-lv2': 'art/DM-C4-lv2.jpg',
  'DM-C4-lv3': 'art/DM-C4-lv3.jpg',
  'MC-03-lv3': 'art/MC-03-lv3.jpg',
  'MC-03-lv2': 'art/MC-03-lv2.jpg',
  'MC-02-lv3': 'art/MC-02-lv3.jpg',
  'MC-02-lv2': 'art/MC-02-lv2.jpg',
  'GC-03-lv3': 'art/GC-03-lv3.jpg',
  'GC-02-lv3': 'art/GC-02-lv3.jpg',
  'CC-03-lv3': 'art/CC-03-lv3.jpg',
  'CC-03-lv2': 'art/CC-03-lv2.jpg',
  'CC-02-lv3': 'art/CC-02-lv3.jpg',
  'CC-02-lv2': 'art/CC-02-lv2.jpg',
  'CH-03-lv3': 'art/CH-03-lv3.jpg',
  'CH-02-lv3': 'art/CH-02-lv3.jpg',
  /* ⭐ 2026-10-27 统帅接线（旧图占位）——用户裁决"统帅全部重新生成、已有图先占位"。
     ⚠️ ART 的**源**在这里（ui_v2.js），不是 demo：splice 会用本文件重建 UI 块，
     往 demo 里加条目会被冲掉。Lv2/Lv3 用 `-lvN` 键，由 cmdArt(id, level) 按等级取图。 */
  'CC-01': 'art/CC-01.jpg',
  'CC-01-lv2': 'art/CC-01-lv2.jpg',
  'CC-01-lv3': 'art/CC-01-lv3.jpg',
  'CC-02': 'art/CC-02.jpg',
  'CC-03': 'art/CC-03.jpg',
  'CH-01': 'art/CH-01.jpg',
  'CH-01-lv2': 'art/CH-01-lv2.jpg',
  'CH-01-lv3': 'art/CH-01-lv3.jpg',
  'CH-02': 'art/CH-02.jpg',
  'CH-02-lv2': 'art/CH-02-lv2.jpg',
  'CH-03': 'art/CH-03.jpg',
  'CH-03-lv2': 'art/CH-03-lv2.jpg',
  'GC-01': 'art/GC-01.jpg',
  'GC-01-lv2': 'art/GC-01-lv2.jpg',
  'GC-01-lv3': 'art/GC-01-lv3.jpg',
  'GC-02': 'art/GC-02.jpg',
  'GC-02-lv2': 'art/GC-02-lv2.jpg',
  'GC-03': 'art/GC-03.jpg',
  'GC-03-lv2': 'art/GC-03-lv2.jpg',
  'MC-01': 'art/MC-01.jpg',
  'MC-01-lv2': 'art/MC-01-lv2.jpg',
  'MC-01-lv3': 'art/MC-01-lv3.jpg',
  'MC-02': 'art/MC-02.jpg',
  'MC-03': 'art/MC-03.jpg',
  // ⭐ 2026-10-21 可灵批次：赤壁 27 张常规卡全部换新（绘画性厚涂 · 逐张独立定影）
  'CB-01': 'art/CB-01.jpg',
  'CB-02': 'art/CB-02.jpg',
  'CB-03': 'art/CB-03.jpg',
  'CB-04': 'art/CB-04.jpg',
  'CB-05': 'art/CB-05.jpg',
  'CB-06': 'art/CB-06.jpg',
  'CB-07': 'art/CB-07.jpg',
  'CB-08': 'art/CB-08.jpg',
  'CB-09': 'art/CB-09.jpg',
  'CB-10': 'art/CB-10.jpg',
  'CB-11': 'art/CB-11.jpg',
  'CB-12': 'art/CB-12.jpg',
  'CB-13': 'art/CB-13.jpg',
  'CB-14': 'art/CB-14.jpg',
  'CB-15': 'art/CB-15.jpg',
  'CB-16': 'art/CB-16.jpg',
  'CB-17': 'art/CB-17.jpg',
  'CB-18': 'art/CB-18.jpg',
  'CB-19': 'art/CB-19.jpg',
  'CB-20': 'art/CB-20.jpg',
  'CB-21': 'art/CB-21.jpg',
  'CB-22': 'art/CB-22.jpg',
  'CB-23': 'art/CB-23.jpg',
  'CB-24': 'art/CB-24.jpg',
  'CB-25': 'art/CB-25.jpg',
  'CB-26': 'art/CB-26.jpg',
  'CB-27': 'art/CB-27.jpg',
  // ⭐ 2026-10-23 沙河常规 26 张全部接线（可灵批次 · 逐张定影 · 24/26 过闸门）
  'SD-01': 'art/SD-01.jpg',
  'SD-02': 'art/SD-02.jpg',
  'SD-03': 'art/SD-03.jpg',
  'SD-04': 'art/SD-04.jpg',
  'SD-05': 'art/SD-05.jpg',
  'SD-06': 'art/SD-06.jpg',
  'SD-07': 'art/SD-07.jpg',
  'SD-08': 'art/SD-08.jpg',
  'SD-09': 'art/SD-09.jpg',
  'SD-10': 'art/SD-10.jpg',
  'SD-11': 'art/SD-11.jpg',
  'SD-12': 'art/SD-12.jpg',
  'SD-13': 'art/SD-13.jpg',
  'SD-14': 'art/SD-14.jpg',
  'SD-15': 'art/SD-15.jpg',
  'SD-16': 'art/SD-16.jpg',
  'SD-17': 'art/SD-17.jpg',
  'SD-18': 'art/SD-18.jpg',
  'SD-19': 'art/SD-19.jpg',
  'SD-20': 'art/SD-20.jpg',
  'SD-21': 'art/SD-21.jpg',
  'SD-22': 'art/SD-22.jpg',
  'SD-23': 'art/SD-23.jpg',
  'SD-24': 'art/SD-24.jpg',
  'SD-25': 'art/SD-25.jpg',
  'SD-26': 'art/SD-26.jpg',
  // ⭐ 2026-10-23 苍穹常规 24/25 张接线（可灵批次 · **回归原生调子，不做色阶定影**）
  //    ⚠️ 定影靶值不可跨阵营复用：沙河的「中位 61」套到苍穹上曾把整批压暗 30–60 级。
  //    苍穹原生 mean 116.0（四城最亮：高空天光），25/25 过三闸门。
  //    ⛔ GD-19「阿喀琉斯的盔甲」暂不接线：现图为中世纪面罩板甲，违《苍穹视觉主题》§七禁例「骑士板甲」，待重出。
  'GD-01': 'art/GD-01.jpg',
  'GD-02': 'art/GD-02.jpg',
  'GD-03': 'art/GD-03.jpg',
  'GD-04': 'art/GD-04.jpg',
  'GD-05': 'art/GD-05.jpg',
  'GD-06': 'art/GD-06.jpg',
  'GD-07': 'art/GD-07.jpg',
  'GD-08': 'art/GD-08.jpg',
  'GD-09': 'art/GD-09.jpg',
  'GD-10': 'art/GD-10.jpg',
  'GD-11': 'art/GD-11.jpg',
  'GD-12': 'art/GD-12.jpg',
  'GD-13': 'art/GD-13.jpg',
  'GD-14': 'art/GD-14.jpg',
  'GD-15': 'art/GD-15.jpg',
  'GD-16': 'art/GD-16.jpg',
  'GD-17': 'art/GD-17.jpg',
  'GD-18': 'art/GD-18.jpg',
  'GD-19': 'art/GD-19.jpg',   // 占位：最早那版（封闭面罩、看不出人 ⇒ 读作「空甲」）。考据待重出，先用着。
  'GD-20': 'art/GD-20.jpg',
  'GD-21': 'art/GD-21.jpg',
  'GD-22': 'art/GD-22.jpg',
  'GD-23': 'art/GD-23.jpg',
  'GD-24': 'art/GD-24.jpg',
  'GD-25': 'art/GD-25.jpg',
  // ⭐ 2026-10-23 镜庭常规 25 张全部接线（用户自出品 · 高奇幻电影级 · 已去「豆包 AI 生成」水印）
  //    画幅 25/25 原生 0.75，无需裁切；交付 512×682 q88。
  //    实测：明度 121 / 饱和 71；G3 中位 0.540（**镜庭阈值 ≤0.65**，见《镜庭视觉主题 v2》§七）。
  //    与三城风格相似度 73%（对苍穹 81%）。
  'MZ-01': 'art/MZ-01.jpg',
  'MZ-02': 'art/MZ-02.jpg',
  'MZ-03': 'art/MZ-03.jpg',
  'MZ-04': 'art/MZ-04.jpg',
  'MZ-05': 'art/MZ-05.jpg',
  'MZ-06': 'art/MZ-06.jpg',
  'MZ-07': 'art/MZ-07.jpg',
  'MZ-08': 'art/MZ-08.jpg',
  'MZ-09': 'art/MZ-09.jpg',
  'MZ-10': 'art/MZ-10.jpg',
  'MZ-11': 'art/MZ-11.jpg',
  'MZ-12': 'art/MZ-12.jpg',
  'MZ-13': 'art/MZ-13.jpg',
  'MZ-14': 'art/MZ-14.jpg',
  'MZ-15': 'art/MZ-15.jpg',
  'MZ-16': 'art/MZ-16.jpg',
  'MZ-17': 'art/MZ-17.jpg',
  'MZ-18': 'art/MZ-18.jpg',
  'MZ-19': 'art/MZ-19.jpg',
  'MZ-20': 'art/MZ-20.jpg',
  'MZ-21': 'art/MZ-21.jpg',
  'MZ-22': 'art/MZ-22.jpg',
  'MZ-23': 'art/MZ-23.jpg',
  'MZ-24': 'art/MZ-24.jpg',
  'MZ-25': 'art/MZ-25.jpg',
  'ARM-SD-1': 'art/ARM-SD-1.jpg', 'ARM-SD-2': 'art/ARM-SD-2.jpg', 'ARM-SD-3': 'art/ARM-SD-3.jpg',
};
// ⭐ 2026-10-18 修：军备立绘原本**只按档位**取（1/2/3），而图片只有沙河那三张
//    ⇒ 赤壁/苍穹/镜庭的军备全显示成沙河的图。现在按「阵营-档位」取，缺图用阵营字纹占位。
// ⭐ 2026-10-23 军备 12/12 全部接线（用户自出品 · 已去「豆包 AI 生成」水印 · 512×682）
//    t1/t2/t3 三档按「局部 → 一片 → 宏大」递进。
//    ⚠️ GD-2 为占位：成图背景里模型自己长出一根方尖碑（违《苍穹视觉主题》§七），且冠是西式金冠，待重出。
//    ⚠️ MZ-2 为占位：成图画成了「崖边远眺」，没有镜墙也没有「只亮一块」，且与 MZ-3 构图撞车，待重出。
var ARM_ART = {
  'SD-1': 'art/ARM-SD-1.jpg', 'SD-2': 'art/ARM-SD-2.jpg', 'SD-3': 'art/ARM-SD-3.jpg',
  'GD-1': 'art/ARM-GD-1.jpg', 'GD-2': 'art/ARM-GD-2.jpg', 'GD-3': 'art/ARM-GD-3.jpg',
  'CB-1': 'art/ARM-CB-1.jpg', 'CB-2': 'art/ARM-CB-2.jpg', 'CB-3': 'art/ARM-CB-3.jpg',
  'MZ-1': 'art/ARM-MZ-1.jpg', 'MZ-2': 'art/ARM-MZ-2.jpg', 'MZ-3': 'art/ARM-MZ-3.jpg',
};
var ARM_FAC_C = { SD: '#c8a24a', GD: '#4a86c8', CB: '#c0554a', MZ: '#8f6bc0' };
var ARM_FAC_G = { SD: '沙', GD: '苍', CB: '赤', MZ: '镜' };
var ARM_TIER_R = { 1: 'Ⅰ', 2: 'Ⅱ', 3: 'Ⅲ' };
function armUnitImg(id) {                 // ⭐ 2026-10-21 修：军备单位（ARM SD-1）进战场没图
  if (!id) return '';
  var m = /^ARM ([A-Z]+)-(\d+)$/.exec(id);
  return m ? (ARM_ART[m[1] + '-' + m[2]] || '') : '';
}
function armArt(a, big) {
  var src = ARM_ART[(a.faction_code || '') + '-' + a.tier];
  if (src) return '<img src="' + src + '" alt="">';
  var c = ARM_FAC_C[a.faction_code] || '#b9a888', g = ARM_FAC_G[a.faction_code] || '?';
  return '<div class="armph' + (big ? ' big' : '') + '" style="--fac:' + c + '">'
    + '<b>' + g + '</b><i>' + (ARM_TIER_R[a.tier] || a.tier) + '</i></div>';
}
var SPG = { 'SD-03': '𓂀', 'SD-04': '☥', 'SD-14': '⚜' };   // 法术字形（缺立绘时的兜底）

/* ⭐ 2026-10-27：统帅按等级取图 —— cardId 不变、等级记在 u.level，
 *   所以 Lv2/Lv3 用 `-lvN` 后缀键（ART 表里已登记，旧图占位；将来重生成只需换文件）。 */
/* ⭐ 2026-10-28 方案 A：统帅头像/立绘背景工具 —— 供选组屏、教程对话条共用。
 *   脸部纵向位置由 CMD_FY 反算（头顶 = 3 + fy*0.451），头像窗口按此对准头部。 */
var GATE_BG = { SD: 'art-anchor/gate-sd.jpg', CB: 'art-anchor/gate-cb.jpg', GD: 'art-anchor/gate-gd.jpg', MZ: 'art-anchor/gate-mz.jpg' };
function cmdFace(id, extra) {
  var src = cmdArt(id, 1);
  if (!src) return '';
  var fy = (CMD_FY[id] != null) ? CMD_FY[id] : 52;
  var p = Math.max(0, Math.min(100, Math.round((fy * 0.451 - 1) * 4)));
  return 'background-image:url(\'' + src + '\');background-size:cover;background-position:center ' + p + '%' + (extra ? ';' + extra : '');
}
/* ⭐ 2026-11-06 取框公式：把 512×682 的立绘按「头顶落在框高 headAt 处」裁进 w×h 的框里。
 *   zoom=1 等价于 cover；zoom>1 = 拉近看脸。
 *   旧版 cmdFace 用 `(fy*0.451-1)*4` 这个**方形头像的经验公式**，套到 342×208 的宽横幅上会偏低 ~30px，
 *   于是 8 套预组里有 4 套把统帅的头切在框外。改成按真实框尺寸反算，任何比例都对。 */
function faceCrop(src, w, h, fy, headAt, zoom) {
  if (!src) return '';
  var IW = 512, IH = 682;
  fy = (fy == null) ? 52 : fy;
  zoom = zoom || 1;
  headAt = (headAt == null) ? 0.2 : headAt;
  // ⚠️ CMD_FY **不是**"头顶百分比"，而是原始量尺：头顶% = 3 + fy*0.451（见 CMD_FY 注释）
  var headPct = Math.max(0, Math.min(100, 3 + fy * 0.451));
  var scale = Math.max(w / IW, h / IH) * zoom;
  var sh = IH * scale, over = sh - h;
  var p = over > 0 ? ((headPct / 100) * sh - h * headAt) / over : 0;
  p = Math.max(0, Math.min(1, p));
  return 'background-image:url(\'' + src + '\');background-size:' + Math.round(IW * scale) + 'px auto;'
    + 'background-position:50% ' + Math.round(p * 100) + '%;background-repeat:no-repeat';
}
function deckGateBg(d) {
  var code = (d && d.faction) || '';
  var fk = (typeof facMeta === 'function' && d && d.faction_code) ? d.faction_code : code;
  return GATE_BG[fk] || GATE_BG.SD;
}
function cmdArt(id, lv) {
  if (!id) return '';
  if (lv && lv > 1) { var k = id + '-lv' + lv; if (ART[k]) return ART[k]; }
  return ART[id] || '';
}

function fac(c) { return String(c || '').toLowerCase(); }
function $(s) { return document.querySelector(s); }
function $$(s) { return Array.prototype.slice.call(document.querySelectorAll(s)); }
function escAttr(s) { return String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;'); }
function defOf(x) {
  if (!x) return null;
  var d = x.def || M.CARD[x.cardId] || M.CARD[x.id] || M.CMDR[x.cardId] || M.CMDR[x.id];
  if (d) return d;
  /* ⭐ 2026-11-24：x 本身可能就是一张**静态卡定义**（如补给页右键传来的 def）。
   *   征途专属牌在开局补给期（arm 之前）还没注入 M.CARD，按 id 查表必然落空 ⇒
   *   cardViewOf 拿到 null ⇒ openDetail 里 `u.id=...` 抛 TypeError ⇒ 右键详情打不开。
   *   ① 长得像 def（有 id + name）就直接用它；② 否则按 id 去 stash/主表回退（与 dexDef 同口径）。 */
  if (x.id && x.name) return x;
  if (x.cardId || x.id) {
    var id = x.id || x.cardId;
    if (typeof dexDef === 'function') return dexDef(id);
    var C = (window.MUF && window.MUF.CARD) || {}, K = (window.MUF && window.MUF.CMDR) || {};
    if (C[id]) return C[id]; if (K[id]) return K[id];
    var st = (window.MUF_JOURNEY_CARDS || []).concat(window.MUF_JOURNEY_HEROES || [])
      .concat(window.MUF_JOURNEY_COMMANDERS || []);
    for (var i = 0; i < st.length; i++) if (st[i] && st[i].id === id) return st[i];
  }
  return null;
}
function statsOf(d) {
  if (d.levels && d.levels[0]) {              // ⛔ 统帅数据没有 type 字段，必须按 levels 判定
    var s = String(d.levels[0].stats || '0/0').split('·')[0].split('/');
    return [parseInt(s[0], 10) || 0, parseInt(s[1], 10) || 0];
  }
  return [d.atk || 0, d.hp || 0];
}

/* ---------------- 视图层（引擎对象 → 卡面数据） ---------------- */
/* ⭐ 2026-10-21：统帅数据里 name 是「周瑜·江东大都督」——卡面只显示本名，称号进详情 */
/* 卡面名字：⛔ 不要一律截 '·'。
 *   统帅  —— 「本名·称号」⇒ 卡面只显示本名（排版定稿）
 *   其他卡 —— 「类别·具体」语义相反（协议·歼灭），截断会变成「协议」「协议」「协议」
 *              ⇒ 非统帅一律显示全名。
 *   ⚠️ 2026-11-17：协议系列是大版本「协议单位/协议法术」的前身，命名会继续用 '·' 分层。 */
function isCommanderView(x) {
  return !!(x && (x.isCmd || x.isCommander || x.type === '统帅' || (x.levels && x.levels[0])));
}
/* 统帅名的两段怎么取：标准统帅是「本名·称号」，征途敌方统帅是「称号·本名」（title_first）。
 *   ⛔ 不能靠猜顺序 —— 数据里用 title_first 显式标。 */
function isTitleFirst(x) {
  if (!x) return false;
  if (x.title_first) return true;
  // 视图对象（unitViewOf / cardViewOf）不带这个字段 ⇒ 回查一次定义
  try { var d = defOf(x); return !!(d && d.title_first); } catch (e) { return false; }
}
function namePart(x) {          // 本名
  var n = String((x && x.name) != null ? x.name : ''), i = n.indexOf('·');
  if (i <= 0) return n;
  return isTitleFirst(x) ? n.slice(i + 1) : n.slice(0, i);
}
function titlePart(x) {         // 称号
  var n = String((x && x.name) != null ? x.name : ''), i = n.indexOf('·');
  if (i <= 0) return '';
  return isTitleFirst(x) ? n.slice(0, i) : n.slice(i + 1);
}
/* 卡面名字栏很窄：长名字缩字号，不许省略号截断（敌方统帅是「无终恨意·千镜织华」9 字）。 */
function nmCls(n) {
  var L = String(n || '').length;
  return L > 8 ? ' nm-xs' : (L > 5 ? ' nm-s' : '');
}
function cardName(x) {
  var n = String((x && x.name) != null ? x.name : '');
  if (!isCommanderView(x)) return n;      // 普通卡/法术：全名（协议·歼灭）
  if (isTitleFirst(x)) return n;          // 敌方统帅：卡面就是全名（无终恨意·千镜织华）
  return namePart(x);                     // 我方/标准统帅：卡面只显示本名（阿喀琉斯）
}
function titleOf(x) {
  return isCommanderView(x) ? titlePart(x) : '';
}
function shortName(n) { var s = String(n == null ? '' : n), i = s.indexOf('·'); return i > 0 ? s.slice(0, i) : s; }
function cmdTitle(n) { var s = String(n == null ? '' : n), i = s.indexOf('·'); return i > 0 ? s.slice(i + 1) : ''; }
/* 卡面关键词徽章：⭐ 2026-10-21 改为「立绘下部居中 + 只显示小图标」
 *  - 旧版是流元素（会从 .ha flex:1 里抢高度 ⇒ 立绘越来越小），现在是绝对定位悬浮
 *  - 用户裁决：不放文字胶囊、不用 +N 折叠，直接用小图标（KWICON） */
function kwRow(kws, extra, tempKws) {
  // ⛔ 2026-10-28 修：数据把「法术护盾 ×1」拆成 ["法术护盾","×1"] 两个元素，
  //    旧逻辑把 "×1" 也当关键词渲染 ⇒ kwIcon("×1") 回退成**无双箭头** ⇒ 手牌上多出一个假徽章
  //    （实测 SD-24 / GD-14 / GD-23 / MZ-12 四张全中）。现在把 ×N 解析成层数，并入护盾徽章。
  var count = 0;
  var list = [];
  (kws || []).forEach(function (k) {
    var m = /^×\s*(\d+)$/.exec(String(k));
    if (m) { count = +m[1]; return; }
    list.push(k);
  });
  var items = list.map(function (k) {
    if (k === '法术护盾' && count > 0) {
      return '<i class="' + kwCls(k) + ' hascnt" title="法术护盾：剩 ' + count + ' 层">'
        + kwIcon(k) + '<b class="shn">×' + count + '</b></i>';
    }
    return '<i class="' + kwCls(k) + '" title="' + escAttr(k) + '">' + kwIcon(k) + '</i>';
  });
  /* ⭐ 2026-11-26 P1：本回合临时关键词 —— **虚线边框 + 半透明**与永久（实线金）区分。
   *   `data-tempkw` 供 expire 演出定位淡出、U80 探针断言；永久词不带此属性。 */
  (tempKws || []).forEach(function (k) {
    items.push('<i class="tempkw ' + kwCls(k) + '" data-tempkw="' + escAttr(k) + '" title="本回合【' + escAttr(k) + '】，回合末失效">'
      + kwIcon(k) + '</i>');
  });
  if (extra) items.push(extra);
  if (!items.length) return '';
  return '<div class="kwrow">' + items.join('') + '</div>';
}
/* 底部三段条：左 攻 / 中 类型 / 右 血（法术则中间放速度，两侧留空） */
function foot3(v) {
  var isU = (v.type === '单位' || v.type === '统帅');
  var mid = isU ? '单位' : ((v.speed || '') + '法术');
  return '<div class="hfoot3"><span class="le">' + (isU ? '⚔' + v.atk : '') + '</span>'
    + '<span class="ty3">' + escAttr(mid) + '</span>'
    + '<span class="ri">' + (isU ? '❤' + v.hp : '') + '</span></div>';
}

function cardViewOf(c) {                                   // 手牌实例 / 军备实例 / 卡定义
  var d = defOf(c); if (!d) return null;
  var isCmd = !!(d.levels && d.levels[0]);                 // ⭐ 统帅靠 levels 识别（数据无 type 字段）
  var st = statsOf(d);
  return {
    /* ⭐ 2026-11-19 修（架构债）：手牌/详情上的费用**必须问引擎** `M.costOf()`。
     *   旧版直接读 `d.cost`（原价）⇒ 有减费时（CC-01 Lv3 锁链法术 −1 / CC-03 Lv2 陨星 −2 /
     *   MZ-12 增益法术 −1 / 征途「速记」「背水」）卡面显示的仍是原价，与实际扣费不符。
     *   `costBase` 保留原价：卡组编辑 / 图鉴没有对局上下文，仍按原价展示。 */
    id: d.id, uid: (c && c.uid != null) ? c.uid : '', name: d.name, faction: fac(d.faction_code),
    cost: (function () { try { if (c && c.owner != null && typeof G !== 'undefined' && G && G.players) return M.costOf(c, G.players[c.owner]); } catch (e) { } return d.cost; })(),
    costBase: d.cost,
    // ⭐ 2026-10-21 修（内容总览全员 ❤undefined）：ccCard 读的是 hpCur，而这里原来只填 hp
    atk: st[0], hp: st[1], hpCur: st[1], kws: (d.keywords_list || []), img: cmdArt(d.id, 1) || armUnitImg(d.id) || '',
    speed: speedLabel(d.spell_speed), type: isCmd ? '统帅' : d.type, supplyCost: c.supply_cost || d.supply_cost,
    // ⭐ 手牌卡面渲染走 eff 字段（handCard）—— 统帅没有 effect 数据，必须回落到 levels[0].ability，否则手牌上空白
    eff: isCmd ? (d.levels[0].ability + '（Lv1）') : ((d.effect && d.effect !== '—') ? d.effect : ''),
    // ⭐ 2026-10-16：统帅数据**没有 effect 字段**（能力在 levels[].ability）—— 旧版卡面因此一片空白（用户实测）
    rules: isCmd ? (d.levels[0].ability + '（Lv1）') : d.effect,
    flavor: (d.flavor && d.flavor !== '—') ? d.flavor : '',
    // ⭐ 敌方统帅「称号·本名」标记：cardName 靠它显示全名，不能丢
    title_first: !!d.title_first, def: d
  };
}
function unitViewOf(u) {
  var d = defOf(u) || {};
  var kws = [];
  if (u.keywords && typeof u.keywords.forEach === 'function') u.keywords.forEach(function (k) { kws.push(k); });
  return {
    id: u.cardId, uid: u.uid, name: u.name, faction: fac(d.faction_code),
    atk: u.atk, hp: u.maxHp, hpCur: u.hp, hurt: (u.hp < u.maxHp ? u.maxHp : null),
    kws: kws, img: cmdArt(u.cardId, u.level) || armUnitImg(u.cardId) || '', type: '单位',
    /* ⭐ 2026-11-26 P1：本回合临时关键词 —— 卡面虚线徽章，到期淡出。
     *   引擎单位自带 tempKw（Set）；永久词在上面 kws 里，这里只放临时的。 */
    tempKws: (u.tempKw && u.tempKw.size) ? Array.from(u.tempKw) : [],
    shield: (u.shield > 0 ? u.shield : 0),                  // ⭐ 法术护盾层数（此前 1 层和 3 层看不出区别）
    chain: !!u.chain,                                       // ⭐ 锁链状态（此前界面上毫无提示）
    mods: (u.mods || []).slice(),                           // ⭐ 2026-11-16 征途强化：跟着牌上棋盘也要看得见
    lv: u.isCommander ? u.level : 0, isCmd: !!u.isCommander
  };
}

/* ---------------- 游戏状态 ---------------- */
var G = null;
var ui = { sel: null, pickAtk: null, attackers: {}, pairs: {}, spell: null, armTier: null, spec: null, tgt: [], tmap: {}, busy: false, placeUnit: null, drag: null, fxGen: 0, fxBusy: false, pace: 1 };
/* ⭐ 2026-11-27 用户裁决：默认 AI 档位 greedy → strong。
 *   strong 已实现三条改进（lethal 不派决斗 / 城会被穿时允许白送格挡 / 伤害法术优先打能打死的），
 *   此前一直没启用。回退方式：把 'strong' 改回 'greedy' 即可（旧档完整保留）。 */
var CFG = { human: 'SD', foe: 'CB', ai: 'strong', seed: 0 };
// ⭐ 2026-10-18 S1：8 套预组（源 = data/precons_v1.json → make_precons_js.py → 内联块）
var PRECONS = (globalThis.MUF_PRECONS && globalThis.MUF_PRECONS.decks) || [];

function preconIdx() {                     // 只给"没有经过 VS 舞台"的路径（启动背景局）用默认值
  var i = _vsPick, n = vsDecks().length;
  if (!(i >= 0 && i < n)) i = 0;
  return i;
}
function curPrecon() { var a = vsDecks(); return a.length ? a[preconIdx()] : null; }
function foePrecon(mine) {
  if (PRECONS.length < 2) return null;
  // ⚠️ 用**确定性**对手（当前索引 +1，只在 8 套预组里循环），不要 Math.random —— 否则测试结果会漂
  var i = preconIdx();
  for (var k = 1; k <= PRECONS.length; k++) {
    var d = PRECONS[(i + k) % PRECONS.length];
    if (!mine || d.name !== mine.name) return d;
  }
  return null;
}

function me() { return G ? G.players[G.human] : null; }
function op() { return G ? G.players[1 - G.human] : null; }
function findU(p, uid) {
  // ⚠️ 军营是**定长 7 槽**（空槽 null）⇒ 必须用 M.benchUnits 过滤，不能直接 concat
  var a = M.benchUnits(p).concat(p.field || []);
  for (var i = 0; i < a.length; i++) if (a[i] && a[i].uid === uid) return a[i];
  return null;
}

/* ============================================================================
 * BGM（2026-10-26 用户裁决：**每个城邦一条**）
 *   cb 赤壁 / sd 沙河 / gd 苍穹 / mz 镜庭 / home 首页·图鉴
 *   素材全部 CC0（见 data/bgm_v1.js 头部注释），已统一 64kbps 单声道 · highpass 60Hz · -16 LUFS
 *   行为：进对局按【我方主城邦】选曲；切曲 0.8s 交叉淡出；结算时下压让胜负音出来；静音一并生效。
 *   ⛔ 只做播放，绝不参与判定；任何异常静默吞掉。
 * ========================================================================== */
var BGM_FACTION = { cb: 1, sd: 1, gd: 1, mz: 1 };   // 有独立曲目的城邦（新增城邦时在这里登记）

var BGM = (function () {
  var cur = null, playing = false, muted = false, cache = {}, srcNode = null, gainNode = null, _ducked = false;
  var VOL = 0.0275;  // ⭐ BGM 基准音量（2026-10-27 用户："直接砍半" ⇒ 0.055 → 0.0275；滑杆 33 时的值）
  var DUCK = 0.003;  // 结算下压目标（同比例缩）

  function ctx() { var c = SFX.ac(); return c; }
  function decode(key, cb) {
    if (cache[key]) return cb(cache[key]);
    var data = window.MUF_BGM && window.MUF_BGM[key];
    var c = ctx(); if (!data || !c) return cb(null);
    try {
      if (data.indexOf('data:') === 0) {
        var b64 = data.split(',')[1], bin = atob(b64), n = bin.length, u8 = new Uint8Array(n);
        for (var i = 0; i < n; i++) u8[i] = bin.charCodeAt(i);
        c.decodeAudioData(u8.buffer, function (ab) { cache[key] = ab; cb(ab); }, function () { cb(null); });
      } else {
        /* ⭐ 2026-11-02：发布版把 BGM 外置成 assets/bgm-xx.mp3（首包不再背 2.5MB base64）。
           ⛔ file:// 下 fetch 会被浏览器拦 ⇒ 退回"没有音乐"，不能抛错打断整局。 */
        fetch(data).then(function (r) { return r.arrayBuffer(); }).then(function (ab) {
          if (!ab || !ab.byteLength) return cb(null);
          c.decodeAudioData(ab, function (b) { cache[key] = b; cb(b); }, function () { cb(null); });
        })['catch'](function () { cb(null); });
      }
    } catch (e) { cb(null); }
  }
  function fadeStop(dur) {
    var c = ctx(); if (!c || !gainNode || !srcNode) return;
    try {
      var g = gainNode, s2 = srcNode, t = c.currentTime;
      g.gain.cancelScheduledValues(t); g.gain.setValueAtTime(g.gain.value, t);
      g.gain.linearRampToValueAtTime(0.0001, t + (dur || 0.8));
      setTimeout(function () { try { s2.stop(); } catch (e) { } }, (dur || 0.8) * 1000 + 60);
    } catch (e) { }
    gainNode = null; srcNode = null; playing = false;
  }
  function play(key, fade) {
    if (!key || !window.MUF_BGM || !window.MUF_BGM[key]) return false;
    if (cur === key && playing) return true;
    cur = key; _ducked = false;
    var c = ctx(); if (!c) return false;
    try { if (c.state === 'suspended') c.resume(); } catch (e) { }
    decode(key, function (buf) {
      if (!buf || cur !== key) return;
      if (playing) fadeStop(fade || 0.8);
      try {
        var src = c.createBufferSource(); src.buffer = buf; src.loop = true;
        var g = c.createGain(); g.gain.value = 0.0001;
        src.connect(g); g.connect(c.destination); src.start();
        g.gain.setTargetAtTime(muted ? 0.0001 : VOL * mufVolScale(), c.currentTime, 0.28);
        srcNode = src; gainNode = g; playing = true;
      } catch (e) { }
    });
    return true;
  }
  function duck() {                       // 结算：下压让 jingle 出来
    var c = ctx(); if (!c || !gainNode) return;
    try { gainNode.gain.setTargetAtTime(DUCK, c.currentTime, 0.25); _ducked = true; } catch (e) { }
    setTimeout(function () { fadeStop(1.2); }, 2200);
  }
  function stop() { fadeStop(0.6); cur = null; }
  function setMuted(v) {
    muted = !!v;
    var c = ctx(); if (!c || !gainNode) return;
    try { gainNode.gain.setTargetAtTime(muted ? 0.0001 : (_ducked ? DUCK : VOL) * mufVolScale(), c.currentTime, 0.2); } catch (e) { }
  }
  return {
    play: play, stop: stop, duck: duck, setMuted: setMuted,
    refreshGain: function () { try { if (gainNode && !muted) gainNode.gain.setTargetAtTime((_ducked ? DUCK : VOL) * mufVolScale(), ctx().currentTime, 0.1); } catch (e) { } },
    current: function () { return cur; },
    isPlaying: function () { return playing; },
    muted: function () { return muted; },
    decoded: function (k) { return !!cache[k]; },
    gain: function () { return gainNode ? gainNode.gain.value : 0; }
  };
})();

/* ⭐ 音量滑杆（0–100）的缩放系数：33 = 基准 1.0；SFX 主链与 BGM 都按它缩放（存 localStorage） */
function mufVolScale() {
  var v = 33;
  try { v = parseInt(localStorage.getItem('muf_vol') || '33', 10); } catch (e) { }
  if (isNaN(v)) v = 33;
  return Math.max(0, Math.min(100, v)) / 33;
}

/* ============================================================================
 * 音效（③-A）——全部 WebAudio **现场合成**：0 字节、无素材、无版权
 * 设计参照同类卡牌游戏的四条通行做法：
 *   ① 短：单声 40–280ms，绝不允许盖过连续操作（点一张牌不该响 1 秒）
 *   ② 分层：点击=高频短点 / 出牌=摩擦噪+低频垫 / 受击=噪声爆+下滑 / 城邦=低频闷响
 *   ③ 克制：同名音 30ms 内节流（一回合连打三张牌不会变成机关枪）
 *   ④ 可关：菜单一键静音，存 localStorage；首次交互才解锁 AudioContext（浏览器策略）
 * ⛔ 音效**绝不参与判定**：任何异常都静默吞掉，不影响引擎与渲染。
 * ========================================================================== */
var SFX = (function () {
  var ctx = null, master = null, muted = false, lastAt = {}, noiseBuf = null;
  try { muted = localStorage.getItem('muf_mute') === '1'; } catch (e) { }

  var dryBus = null, wetBus = null;
  function AC() {
    if (ctx) return ctx;
    var C = window.AudioContext || window.webkitAudioContext;
    if (!C) return null;
    try {
      ctx = new C();
      /* ⭐ 让合成音"不像小游戏"的两件事：
       *   ① 低频垫（low-shelf +4dB @200Hz）—— 电子音最缺的就是"体重"
       *   ② 短混响（0.5s 衰减的噪声脉冲响应，干湿 78:22）—— 给所有声音一个"空间"
       *   全部用 WebAudio 现场生成，不加载任何音频文件。 */
      master = ctx.createGain(); master.gain.value = 0.5 * mufVolScale();
      var shelf = ctx.createBiquadFilter();
      shelf.type = 'lowshelf'; shelf.frequency.value = 200; shelf.gain.value = 4;
      dryBus = ctx.createGain(); dryBus.gain.value = 0.78;
      wetBus = ctx.createGain(); wetBus.gain.value = 0.22;
      var conv = ctx.createConvolver();
      var len = Math.floor(ctx.sampleRate * 0.5);
      var ir = ctx.createBuffer(2, len, ctx.sampleRate);
      for (var ch = 0; ch < 2; ch++) {
        var d = ir.getChannelData(ch);
        for (var i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6);
      }
      conv.buffer = ir;
      master.connect(shelf);
      shelf.connect(dryBus); dryBus.connect(ctx.destination);
      shelf.connect(conv); conv.connect(wetBus); wetBus.connect(ctx.destination);
    } catch (e) { ctx = null; }
    return ctx;
  }
  function tone(c, t0, f0, f1, dur, type, vol) {
    var o = c.createOscillator(), g = c.createGain();
    o.type = type || 'sine';
    o.frequency.setValueAtTime(f0, t0);
    if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(Math.max(20, f1), t0 + dur);
    g.gain.setValueAtTime(0.0001, t0);
    g.gain.exponentialRampToValueAtTime(vol, t0 + Math.min(0.012, dur * 0.3));
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    o.connect(g); g.connect(master);
    o.start(t0); o.stop(t0 + dur + 0.02);
  }
  function noise(c, t0, dur, vol, hp, lp) {
    if (!noiseBuf) {
      var n = Math.floor(c.sampleRate * 0.4);
      noiseBuf = c.createBuffer(1, n, c.sampleRate);
      var d = noiseBuf.getChannelData(0);
      for (var i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / n);
    }
    var src = c.createBufferSource(); src.buffer = noiseBuf;
    var f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = hp || 1600; f.Q.value = 0.8;
    var g = c.createGain();
    g.gain.setValueAtTime(vol, t0);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
    src.connect(f); f.connect(g); g.connect(master);
    src.start(t0); src.stop(t0 + dur + 0.02);
  }

  var LIB = {
    click: function (c, t) { tone(c, t, 1180, 900, 0.045, 'square', 0.05); },
    card: function (c, t) { noise(c, t, 0.07, 0.12, 1900); tone(c, t, 240, 120, 0.12, 'sine', 0.10); },
    attack: function (c, t) { tone(c, t, 180, 78, 0.15, 'sawtooth', 0.11); noise(c, t, 0.06, 0.09, 900); },
    hurt: function (c, t) { noise(c, t, 0.09, 0.16, 700); tone(c, t, 300, 140, 0.1, 'square', 0.07); },
    die: function (c, t) { tone(c, t, 540, 110, 0.26, 'triangle', 0.12); },
    city: function (c, t) { tone(c, t, 92, 62, 0.38, 'sine', 0.22); noise(c, t + 0.02, 0.16, 0.1, 320); },
    turn: function (c, t) { tone(c, t, 880, 880, 0.09, 'sine', 0.08); tone(c, t + 0.11, 1320, 1320, 0.12, 'sine', 0.07); },
    result: function (c, t) {
      var win = !G || G.winner === null || G.winner === G.human;
      var seq = win ? [523, 659, 784, 1046] : [392, 330, 262, 196];
      for (var i = 0; i < seq.length; i++) tone(c, t + i * 0.13, seq[i], seq[i], 0.22, 'triangle', 0.09);
    },
    // ⭐ 2026-10-27 专属「晋升」音（原来复用回合音 turn，听不出是升级）：上行三音 + 低八度垫 + 金属泛音
    levelup: function (c, t) {
      [587, 784, 1175].forEach(function (f, i) { tone(c, t + i * 0.075, f, f, 0.34, 'triangle', 0.085); });
      tone(c, t + 0.05, 293, 293, 0.5, 'sine', 0.11);
      tone(c, t + 0.15, 2349, 2349, 0.5, 'sine', 0.035);
    },
    // 满级（Lv3）更重：四个音、更低的地基、更长的尾巴
    levelup3: function (c, t) {
      [587, 784, 1175, 1568].forEach(function (f, i) { tone(c, t + i * 0.09, f, f, 0.5, 'triangle', 0.085); });
      tone(c, t, 147, 147, 0.9, 'sine', 0.14);
      tone(c, t + 0.2, 880, 880, 0.7, 'sine', 0.04);
      tone(c, t + 0.28, 2349, 2349, 0.6, 'sine', 0.045);
    }
  };

  function play(name) {
    if (muted) return false;
    var c = AC(); if (!c) return false;
    try { if (c.state === 'suspended') c.resume(); } catch (e) { }
    var now = c.currentTime;
    if (lastAt[name] != null && now - lastAt[name] < 0.03) return false;   // ③ 节流
    lastAt[name] = now;
    try { if (LIB[name]) LIB[name](c, now + 0.001); } catch (e) { return false; }
    return true;                                                            // ④ 静音时不建节点 = 闸门可察
  }
  function setMuted(v) {
    muted = !!v;
    try { localStorage.setItem('muf_mute', muted ? '1' : '0'); } catch (e) { }
    return muted;
  }
  function unlock() { var c = AC(); try { if (c && c.state === 'suspended') c.resume(); } catch (e) { } }
  return { play: play, unlock: unlock, setMuted: setMuted, isMuted: function () { return muted; }, toggle: function () { return setMuted(!muted); }, ac: function () { return AC(); }, refreshGain: function () { try { if (master) master.gain.value = 0.5 * mufVolScale(); } catch (e) { } } };
})();

/* ============================================================================
 * 引擎推进：所有玩家动作都走这里 —— 执行命令 → 引擎同步跑到"需要人类决策" → 重绘
 * ========================================================================== */
/* ⭐ 2026-10-21 修（用户报「打军备时人机抢跑，我的牌后出」）：
 *    旧版是「M.run(AI) → render」⇒ 玩家动作从来没被单独画出来，加延迟就变成"AI 先动"。
 *    现在支持 aiDelayMs：先把玩家动作画上屏（0 延迟），显示"对手思考中"，延时后才跑 AI。
 *    ⚠️ 不传 aiDelayMs 时行为与旧版完全一致（163 项卡测都走这条链路，默认必须同步）。
 *    ✏️ 2026-11-02 补：**教学局除外** —— `human()` 会给 TUT 补一个默认节拍（`TUT.aiDelay`），
 *       所以「不传 = 同步」这句只对普通对局成立；判据两条：`TUT.on` 为真 且 行动权已交给对手。 */
/* ⭐ 2026-10-30 演出改造 S2 ——「先演后画」
 *   ⛔ 原来：跑 → render() 画终态 → playEvents() 倒回去讲。
 *      而引擎 resolveCombat 第 ⑤ 步已经把存活单位搬回军营 ⇒ render 画出来时它们就在军营，
 *      于是伤害/阵亡只能打在【军营的卡】上 —— 战斗看起来发生在军营里。
 *   ✅ 现在：结算批把这个顺序反过来 —— 先播「过程」（卡还真实摆在战场上），
 *      播完才 render()（扣血 + 亡者移除 + 幸存回营），最后播「收兵」。
 *      因为 oneEvent 用 elByUid(uid) 找卡，只要 render 没跑，找到的就是战场上的那张卡。
 *      ⇒ 不需要任何装饰副本：卡在哪儿就在哪儿演。
 *   ⛔ 安全边界：只在 wait === 0 时启用。wait > 0 那条路径是 2026-10-21
 *      「打军备时人机抢跑」的修复（玩家动作必须先 0 延迟上屏，再让 AI 想），
 *      那条路径必须照旧立刻 render，绝不能推迟。
 */
/* ⚠️ 判据不能只看 `move(field→bench)`：若"摆人上战场"和"结算"塌进同一批，
 *    单位 bench→field→bench 的净变化为零 ⇒ **压根不会有回营事件**。
 *    所以改用快照里的 combat：战前有战斗、战后没了 ⇒ 这一批就是结算批。
 * ⚠️ 但同一批里若还有"摆人上战场"（bench→field），说明这批之前画面上还没把它们画到战场，
 *    这时推迟 render 反而会让战斗演在军营里 ⇒ 这种塌批只能照旧先画。 */
function isGoToField(e) { return e.t === 'move' && e.to === 'field'; }
function isReturnHome(e) { return e.t === 'move' && e.from === 'field'; }
function notReturnHome(e) { return !isReturnHome(e); }

/* ⭐ 2026-10-30 S3 —— 回营：合并成一拍 + 接通 @retreatOut
 *   原来：每个单位各一条 move 事件、各 260ms（实测 3 个单位 = 780ms，占结算时长 38.6%）。
 *        而且此时 render 已经画完，单位早站在军营里了 ⇒ move 只能让军营格子闪一下，**零信息**。
 *   现在：趁卡还在战场上，全体**同时**做一次撤离（`.cc.retreat` + `.retreat-mine/-foe`，CSS 早已写好，
 *        含 ±46px 方向变量，只是从未接线），播完才 render —— 军营里才出现它们。
 *   ⚠️ 阵亡的单位不参与撤离，而是在同一拍里直接隐去（否则战场上会留着"已经死了却还站着"的卡）。 */
var RETREAT_MS = 700;                                   // 与 .cc.retreat 的 animation:retreatOut .7s 对齐
/* ⭐ 2026-11-21 P3：最近一次阵亡翻转的结束时间戳（die 分支写入）。
 *   playRetreat 用它把撤离推迟到翻转播完 —— 实测二者曾重叠约 140ms（翻转的还在翻，存活者已开始撤）。 */
var _dieFlipUntil = 0;
function playRetreat(retList, deadUids, done) {
  var fin = function () { if (done) { try { done(); } catch (e) { } } };
  /* ⭐ P3：翻转还没播完 ⇒ 等它结束再撤（至多多等 ~780ms，只发生在"阵亡者+撤离"同批的结算） */
  var now = (window.performance && performance.now) ? performance.now() : Date.now();
  var waitFlip = _dieFlipUntil - now;
  if (waitFlip > 30) {
    return setTimeout(function () { playRetreat(retList, deadUids, done); }, waitFlip + 20);
  }
  // 已阵亡的：直接隐去（render 之后它们本就不在了，这里只是别让它们"站着不动")
  (deadUids || []).forEach(function (uid) {
    var el = elByUid(uid);
    if (el) { el.style.transition = 'opacity .22s'; el.style.opacity = '0'; }
  });
  var any = false;
  (retList || []).forEach(function (e) {
    var el = elByUid(e.uid);
    if (el) {
      el.classList.add('retreat', e.owner === G.human ? 'retreat-mine' : 'retreat-foe');
      any = true;
    }
    try { feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 回到军营'); } catch (err) { }
  });
  if (!any) return fin();
  setTimeout(fin, RETREAT_MS);
}
/* ⛔ 2026-10-30：先演后画期间，DOM 显示的是**战前**状态而引擎已是战后 —— 这是故意的演出窗口，
 *    但它会撞上 ui_test 的核心不变量「画面必须与引擎状态一致」。
 *    处理方式沿用本项目既有约定（同 withThink:612）：**jsdom 下不启用**。
 *    理由：jsdom 里没有真正的动画，"演出窗口"没有存在意义，只会制造不一致；
 *    真实浏览器里的行为由 probe_ux U37 断言（它是真机 Edge）。 */
function isJsdomEnv() { return /jsdom/i.test(navigator.userAgent); }
/* ⭐ S4d —— 把 hurt 事件排成**引擎真正的打击顺序**：先制段（疾步）在前，段内按"进攻方战场序号"从左到右。
 *   ⛔ 只重排 hurt 这一种子事件，并且**写回它们原来的位置** ⇒ 其它事件（受击/阵亡/城邦）的相对次序一点不动。
 *   ⚠️ 没有 quick 表（老路径 / 没打起来）就原样返回。 */
function orderHurts(ev, b, pairOf, quick, pairAtk) {
  if (!quick || !pairOf || !ev || ev.length < 2) return ev;
  var idx = [];
  for (var i = 0; i < ev.length; i++) if (ev[i] && ev[i].t === 'hurt') idx.push(i);
  if (idx.length < 2) return ev;
  var slotOf = function (uid) {
    var s = b && b.u && b.u[uid];
    return (s && s.zone === 'field' && s.slot != null) ? +s.slot : 99;
  };
  var items = idx.map(function (i) { return ev[i]; });
  items.sort(function (x, y) {
    var sx = pairOf[x.uid], sy = pairOf[y.uid];
    var qx = quick[sx] ? 0 : 1, qy = quick[sy] ? 0 : 1;      // 先制段在前
    if (qx !== qy) return qx - qy;
    var ax = (pairAtk && pairAtk[x.uid] != null) ? pairAtk[x.uid] : x.uid;
    var ay = (pairAtk && pairAtk[y.uid] != null) ? pairAtk[y.uid] : y.uid;
    return slotOf(ax) - slotOf(ay);                          // 段内从左到右
  });
  idx.forEach(function (i, k) { ev[i] = items[k]; });
  return ev;
}
/* ⭐ 2026-11-21 PR：抓"战前每张卡的真实屏幕位置"（在 render 之前调）。
 *   ⛔ 为什么必须有：塌批（摆人+结算同批）会走"先画后演"，render 先把单位挪回军营/移除，
 *      之后 strikeAt / dieFlip 再去量 DOM 就已经量到"军营"或量不到了 ⇒ 碰撞消失、翻转跑军营。
 *   有了这份快照，演出一律按"战前它在哪儿"来画，与 render 先后无关。
 *   ⚠️ 用 getBoundingClientRect（fixed 坐标系），与 .dmgnum / .lvupnote 同一套做法。 */
function captureUnitRects() {
  var m = {};
  try {
    Array.prototype.forEach.call(document.querySelectorAll('.slotm .cc[data-uid], .niche .cc[data-uid]'), function (el) {
      var uid = parseInt(el.getAttribute('data-uid'), 10); if (!uid) return;
      var r = el.getBoundingClientRect();
      if (r.width < 1 || r.height < 1) return;
      var inLane = !!el.closest('.lane');
      m[uid] = { left: r.left, top: r.top, width: r.width, height: r.height, inLane: inLane };
    });
  } catch (e) { }
  return m;
}
function renderAndPlay(b, a, deferOK, cb, unblocked, spells) {
  /* ⭐ 2026-11-02：新批次开始 ⇒ 作废旧批次的渲染锁（旧批次的回调不会再跑，不重置会漏光） */
  _fxHold = 0; _renderPending = false;
  /* ⚠️ 兼容两种调用：第 4 参既可以是**整包** `{pairOf, unblocked, quick, pairAtk}`，
   *    也可以是老写法的一张配对表（闸门里还在这么用）。 */
  var pairOf = (cb && cb.pairOf) ? cb.pairOf : (cb || null);
  var unblockedM = (cb && cb.unblocked) ? cb.unblocked : (unblocked || null);
  var quickM = (cb && cb.quick) || null;
  var pairAtk = (cb && cb.pairAtk) || null;
  var ev = (b && a) ? diffEvents(b, a) : [];
  ev = orderHurts(ev, b, pairOf, quickM, pairAtk);            // ⭐ S4d：让回放顺序 = 引擎打击顺序
  var settled = !!(b && a && b.combat && !a.combat);          // 战前有战斗、战后没了
  var toField = ev.some(isGoToField);
  /* ⭐ 演出上下文：一次搬完，避免参数列表越加越长
   *   flyFrom  （S3e）：上阵飞行起点 —— ⛔ 必须在 render() 之前抓，render 之后军营格子就空了
   *   pairOf   （S4a）：对位配对表 —— 谁撞谁（`M.run` 之前抄的，跑完就没了）
   *   unblocked（S4c）：没被格挡的进攻者 —— 冲城的是这批
   *   spells   （S5） ：这一批结算掉的法术（名字 + 目标），取栈顶开始的前 k 条 */
  var kSpell = (b && a) ? Math.max(0, (b.stack || 0) - (a.stack || 0)) : 0;
  /* ⭐ S5b：瞬发法术不入栈，栈差算不出它 ⇒ 从引擎日志认。
   *   认到了就在**批次最前面**插一条 cast（它是在这一批里最先发生的事），复用同一套 castFx。 */
  var midS = (cb && cb.mid) || null;
  var inst = instantSpellsFrom(b, midS || a);
  if (inst && inst.length) ev.unshift({ t: 'cast', viaLog: true });
  var ctx = {
    flyFrom: captureDeployFrom(ev), pairOf: pairOf || null, unblocked: unblockedM || null,
    pierce: (cb && cb.pierce) || null,
    quick: quickM, spells: (spells && kSpell) ? spells.slice(0, kSpell) : null,
    instantSpells: inst || null
  };
  /* ⭐ 2026-11-20 P0a：血条同步的起始值 —— 从战前快照抄，不读引擎终值。
   *   ⛔ 若直接读 G（终值），两段伤害会在第一段落点就一步到位，数字顺序又脱节了。
   *   演出层自己记累计变化（hpAccum），显示 = 起始 − 累计，逐段跟数字走。 */
  ctx.startHp = {};
  ctx.hpAccum = {};
  /* ⭐ 2026-11-26：**上限累计变化**。`paintHpNow` 用的是战前快照的 `maxHp`，
   *   而「本回合」增益到期会**同时降上限** ⇒ 不记这一笔就会显示「2/4」（旧上限），应「2/2」。
   *   只由 `expire` 事件累加；hurt 不改上限，行为不变。 */
  ctx.maxAccum = {};
  /* ⭐ 2026-11-28：**攻击力起始值 + 累计变化** —— 与血条同源，让「加成」在落地那一帧就可见。
   *   起因（用户实测）：栈上挂着增益法术，可单位"数字还没变就开撞"。
   *   真因是演出期 renderLock 冻结整块卡面，`buff` 事件原来只飘金色 `⚔+N`、**一个数字都不改**
   *   ⇒ 撞击用的是战前攻值，要等整批播完 render 才跳到终值。 */
  ctx.startAtk = {};
  ctx.atkAccum = {};
  (b && b.u ? Object.keys(b.u) : []).forEach(function (k) {
    var s = b.u[k];
    if (s && s.hp != null) ctx.startHp[k] = { hp: s.hp, maxHp: s.maxHp || s.hp };
    if (s && s.atk != null) ctx.startAtk[k] = s.atk;
  });
  /* ⭐ P0b：城邦起始血量（b.city[idx]）+ 累计变化 */
  ctx.startCity = (b && b.city) ? b.city.slice() : null;
  ctx.cityAccum = [0, 0];
  /* ⭐ 2026-11-25 不屈：本批里被不屈救过的 uid —— 血条最低停在 1（detail 见 paintHpNow）。 */
  ctx.indom = {};
  /* ⭐ PR：战前每张卡的真实位置（此刻 render 还没跑）—— 演出的唯一位置锚点 */
  ctx.preRect = captureUnitRects();
  /* ⭐ 2026-11-21（问题 2 修复）：**栈一变就立刻更新栈面板**。
   *   ⛔ 原来栈在结算后已清空，但画面要等整段演出播完才重绘 ⇒ 玩家看到"栈里还挂着牌"，
   *      于是以为"栈非空还能打单位"（实测：那种情况逻辑上是合法的，栈真的空了）。
   *   ⚠️ 只动栈区（renderStack 自成一体），不破坏演出期间的渲染锁。
   *   ⚠️ **不锁手牌**：演出期间玩家要能追加法术反制对手 —— 手牌一律可点，由 whyNot 判定。 */
  if (b && a && (b.stack || 0) !== (a.stack || 0)) { try { renderStack(); } catch (e) { } }
  /* ⭐ FX（规则 E1/E2）：**在这里取走本批事件并立刻清空** —— 不管这批走不走战斗分支。
   *   ⛔ 不能放在引擎 run() 里：玩家动作在 fn() 内就 emit 了，run 一清就全丢
   *      （实测：真实对局 6 次战斗 stream=0 / legacy=6）。
   *   ⛔ 也不能只清不清（放消费后）：非战斗批次会残留，下一场战斗混进来。 */
  var fxBatch = (G && G.fx && G.fx.length) ? G.fx.slice() : null;
  if (G) { G.fx = []; G._fxSeq = 0; }
  /* ⭐ 2026-11-27 采集：旁听本批事件（只读副本，不影响演出与判定） */
  try { if (window.MUF_REP && fxBatch) MUF_REP.onFx(fxBatch); } catch (e) { }
  if (deferOK && !isJsdomEnv() && settled && !toField) {
    var deadUids = ev.filter(function (e) { return e.t === 'die'; }).map(function (e) { return e.uid; });
    renderLock();                                      // ⭐ 整条链（结算 → 收兵）期间不重绘
    /* ⭐ P2：优先走**事件流**（引擎 emit 的 G.fx），对账不通过才回落 diffEvents。
     *   事件已在上面统一取走（fxBatch）并清空，这里只做对账与分派。 */
    var fxList = fxBatch;
    var rec = fxList ? fxReconcile(fxList, ev) : null;
    if (rec && rec.ok && ui.useFxStream !== false) {
      ui._fxMode = 'stream';
      ui._fxStats = ui._fxStats || { stream: 0, legacy: 0 };
      ui._fxStats.stream++;
      playFxStream(fxList, function () {
        renderUnlock(false);
        render();
      }, ctx);
      return;
    }
    if (rec && !rec.ok) {
      ui._fxFallbackReasons = (ui._fxFallbackReasons || 0) + 1;
      ui._fxLastReason = rec.why;
      try { console.warn('[fx] 对账失败，回落旧路径：' + rec.why); } catch (e) { }
    }
    ui._fxMode = 'legacy';
    ui._fxStats = ui._fxStats || { stream: 0, legacy: 0 };
    ui._fxStats.legacy++;
    playEvents(ev.filter(notReturnHome), function () {
      playRetreat(ev.filter(isReturnHome), deadUids, function () {
        renderUnlock(false);                           // 先解锁，再画（否则这一画会被自己锁掉）
        render();                                      // 最后才画：HP 更新 + 幸存回营 + 亡者移除
      });
    }, ctx);
  } else {
    render();
    renderLock();                                      // ⭐ 播这一批期间不重绘
    playEvents(ev, function () { renderUnlock(); }, ctx);
  }
}
function advance(fromSnap, aiDelayMs, midSnap) {
  var b = fromSnap || (G ? snapState() : null);
  /* ⭐ 2026-10-31 新延迟模型：等待只挂在「行动权已交给对手」的那一刻。
   * ⭐ 2026-11-02 教学局纳入延迟（用户：「为三个新手教程的对方人机添加一点延迟」）：
   *   原来这里是 `aiDelayMs && !TUT.on && ...`，教学局一律瞬发 ⇒ 对手的 pass 和玩家自己的动作
   *   挤在同一帧里完成，看不出"对手存在"。现在放开，但两条例外必须留着：
   *   ① jsdom 短路 —— probe_tutorial 按固定 wait(400) 的节奏点击，真等 700ms 会全线假红；
   *   ② withThink 里的 `|| TUT.on` **故意不动** —— 那里加的是"玩家动作执行**前**"的等待，
   *      教学局要的是"动作画上屏**之后**对手思考"；两边都开 = 双倍延迟，且体感变成
   *      "点了没反应，然后一次性全放开"。 */
  var wait = (aiDelayMs && !/jsdom/i.test(navigator.userAgent) && G && G.winner === null && G.active !== G.human) ? aiDelayMs : 0;
  // ⛔ S4a/S4c：配对表与"谁没被格挡"必须在 M.run **之前**抄（跑完 G.combat 就是 null 了）
  var cbi = captureCombatNow();
  var qk = captureQuickNow();                        // ⭐ S4d：谁带【疾步】、谁属于哪一对
  var stk = captureStackNow();                       // ⛔ S5：栈也要在 run 之前抄（跑完就结算空了）
  var cbInfo = cbi ? { pairOf: cbi.pairOf, unblocked: cbi.unblocked, pierce: cbi.pierce } : {};
  if (qk) { cbInfo.quick = qk.quick; cbInfo.pairAtk = qk.pairAtk; }
  if (midSnap) cbInfo.mid = midSnap;          // ⭐ 玩家动作刚结束那一刻（AI 还没动）
  if (G && G.winner === null && !wait) M.run(G, (TUT.on && TUT.ai) ? TUT.ai : AI);
  var a = G ? snapState() : null;
  renderAndPlay(b, a, !wait, cbInfo, null, stk);      // ⭐ wait>0 时不推迟（保住人机抢跑修复）
  if (!wait) return;
  ui.think = true; thinkChip(true); thinkDim(true);
  var mt0 = document.getElementById('mainBtnText');
  var old0 = mt0 ? mt0.textContent : null;
  if (mt0) mt0.textContent = '等待对手…';
  var myG = G;                                          // ⭐ 2026-11-02 守卫：等待窗口里可能已经换局
  setTimeout(function () {
    ui.think = false; thinkChip(false); thinkDim(false);
    if (mt0) mt0.textContent = old0;
    /* ⛔ 局已换（最典型：教学里点「⏏ 退出教学」或重开一局）⇒ 只清干净 UI 态，
     *   绝不能再把这次挂起的 AI 跑到新局上（否则新局开局就被对手偷走一个 pass）。 */
    if (G !== myG) return;
    var b2 = G ? snapState() : null;
    var cbi2 = captureCombatNow();
    var qk2 = captureQuickNow();
    var stk2 = captureStackNow();
    var cbInfo2 = cbi2 ? { pairOf: cbi2.pairOf, unblocked: cbi2.unblocked, pierce: cbi2.pierce } : {};
    if (qk2) { cbInfo2.quick = qk2.quick; cbInfo2.pairAtk = qk2.pairAtk; }
    M.run(G, (TUT.on && TUT.ai) ? TUT.ai : AI);
    var a2 = G ? snapState() : null;
    renderAndPlay(b2, a2, true, cbInfo2, null, stk2);   // ⭐ 这里没有"玩家动作先上屏"的约束，可以放心先演后画
    ui._pulse = true;
  }, Math.max(120, Math.round(wait * (ui.pace || 1))) + Math.random() * Math.max(120, Math.round(wait * (ui.pace || 1))) * 0.35);
}
/* ⭐ 2026-10-20 修正版：思考延迟挂在「交出主动权」的按钮上（宣布进攻 / 确认出击 / 结束行动 / 过牌）——
 *    advance 层的延迟会误伤玩家自己的行动结算（active 在 endAction 后已翻转 ⇒ 每次出牌都被延迟 = 一卡一卡）。 */
function withThink(ms, fn, replaySlow) {
  return function () {
    if (ui.think) return;                                        // 等待中：忽略一切再点击
    if (/jsdom/i.test(navigator.userAgent) || (G && G.winner !== null) || TUT.on) { fn(); return; }
    /* ⭐ 2026-11-19：征途（单人对 AI）把"假延迟"整体压到 45% —— 没有"对手也在等你"这回事，
     *   这些等待只为让玩家看清自己的动作。2400（确认出击）→1080 ｜ 1200（宣布进攻）→540 ｜ 600（确认格挡）→270。 */
    ms = Math.max(120, Math.round(ms * (ui.pace || 1)));
    ui.think = true; ui.slowReplay = !!replaySlow;
    thinkChip(true); thinkDim(true);
    var mt = document.getElementById('mainBtnText');             // 按钮文字态（LoR Pass→Okay 同思路）
    var oldTxt = mt ? mt.textContent : null;
    if (mt) mt.textContent = '等待对手…';
    setTimeout(function () {
      ui.think = false; thinkChip(false); thinkDim(false);
      if (mt) mt.textContent = oldTxt;
      ui._pulse = true;                                          // 回合回到玩家：主按钮脉冲提示
      SFX.play('turn');
      fn();
    }, ms + Math.random() * ms * 0.5);
  };
}
function thinkDim(on) {                                          // 等待期间：按钮置灰、不可点
  ["mainBtn", "goAtk"].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.classList[on ? "add" : "remove"]("thinking-dim");
  });
}
/* 对手思考提示：头像（avatar-p2）+ 呼吸光 + 「…」气泡 */
var THINK_AV = "art-anchor/avatar-p2.jpg";
function thinkChip(show) {
  var c = document.getElementById("thinkChip");
  if (!c) {
    c = document.createElement("div"); c.id = "thinkChip";
    c.innerHTML = '<div class="tav" style="background-image:url(' + "'" + THINK_AV + "'" + ')"></div>'
      + '<div class="tb">对手思考中<span class="think-dots"><i>·</i><i>·</i><i>·</i></span></div>';
    document.body.appendChild(c);
  }
  c.classList[show ? "add" : "remove"]("show");
}
function human(fn, aiDelayMs) {
  if (!G || ui.busy) return false;
  if (ui.think) return true;             // ⭐ 对手思考中：静默忽略（顶部头像气泡即提示）
  /* ⭐ 2026-11-02 教学局的「对手思考」节拍：没显式给毫秒数时补一个默认值。
   *   放在 human() 而不是各个调用点 —— 结束回合 / 结束行动 / 过牌 / 宣布进攻 / 确认格挡
   *   全都从这里过，一处覆盖全部"交权"动作；而 advance() 里的 `G.active !== G.human`
   *   会自动把「玩家自己的行动，本来就不该延迟」那些调用归零，不用逐个判断。
   *   ⚠️ 已在调用点写了 450/700 的（出牌、买军备）保持原值，不被这里覆盖。 */
  /* ⚠️ 用 `== null` 而不是 `||`：`TUT.aiDelay = 0`（某个 pack 想关掉延迟）必须真的能用，
   *   `|| 700` 会让 0 被兜底吞掉 —— 第一个反证就是被这个吞掉才「假绿」过一次。 */
  if (!aiDelayMs && TUT.on) aiDelayMs = (TUT.aiDelay == null ? 700 : TUT.aiDelay);
  var b = snapState();                       // ⭐ 演出层：动作**之前**的快照
  var ok = fn();
  if (ok === false) {
    // ⭐ 失败也可能已经改了引擎状态（例：确认出击没兵 → 引擎取消进攻并 finishCombat）
    //    不重绘的话画面滞留在旧环节，玩家怎么点都报「不可执行」＝假卡死（用户实测）
    toast('<span class="tag">不可执行</span>这一步现在不能做', 1800);
    render();
    return false;
  }
  // ⭐ 2026-10-19 修（用户报"必须先摆人"）：placeUnit **不能**跟着一起清 ——
  //    否则"拿着单位打了张法术，选格位就没了"，体感变成"打法术之前必须先摆人"。
  //    正确语义：行动环节里任意交替，挂起的选格位**跨行动保留**，直到摆完或玩家取消。
  var keepPlace = ui.placeUnit;
  ui.sel = null; ui.pickAtk = null; ui.spell = null; ui.tgt = []; ui.spec = null; ui.placeUnit = null; ui.drag = null; ui.challenges = {}; ui.think = false;
  if (keepPlace) { ui.placeUnit = keepPlace; toast('<span class="tag">选格位</span>继续：点军营空位放入 ' + defOf(keepPlace).name + '（再点这张牌取消）', 2400); }
  // ⭐ 2026-10-21 修（用户报「打军备时人机抢跑」）：延迟下沉到 advance()
  //    —— 先把玩家动作画上屏，再让 AI 思考；这里只负责把毫秒数传下去。
  /* ⭐ S5b：`fn()` 一结束就再拍一张 —— 此刻**玩家自己的动作已经结算完、AI 还没动**。
   *   瞬发法术的"目标推断"和"日志窗口"都以这张为右边界，否则 AI 同一批里的动作会把目标算进来。 */
  var mid = null;
  try { mid = snapState(); } catch (e) { mid = null; }
  if (mid && ui._castTgt) { mid.castTgt = ui._castTgt.slice(); }
  ui._castTgt = null;
  advance(b, aiDelayMs, mid);
  return true;
}
function startMatch(noAdvance, opts) {
  tutStopAll();                                          // ⭐ 开任何新局都先清教学状态（出口契约）
  jrLeave();                                             // ⭐ 征途 → 标准：摘钩子、收 HUD、关面板
  _lastBanner = null; _feed = []; _drawerOpen = false;
  _lastHandUids = null;   // ⭐ A2：新局重置手牌快照 ⇒ 起手牌不误判为"新抽的"播飞入
  ensureStyles(); ensureDrawer();
  opts = opts || {};
  var deck = opts.mine !== undefined ? opts.mine : curPrecon();
  var foe = opts.foe !== undefined ? opts.foe : foePrecon(deck);
  G = M.newGame({
    p0: deck ? deck.faction : CFG.human, p1: foe ? foe.faction : CFG.foe,
    human: 0, ai1: CFG.ai, build: 'precon', seed: CFG.seed || undefined,
    p0deck: deck ? deck.cards.slice() : undefined, p0cmds: deck ? deck.commanders.slice() : undefined,
    p1deck: foe ? foe.cards.slice() : undefined, p1cmds: foe ? foe.commanders.slice() : undefined
  });
  // ⭐ BGM：按我方主城邦选曲（cb 赤壁 / sd 沙河 / gd 苍穹 / mz 镜庭）
  try {
    var fk = String((G.players[0].faction || '')).toLowerCase();
    BGM.play(BGM_FACTION[fk] ? fk : 'home');
  } catch (e) { }
  if (deck && foe) toast('<span class="tag">卡组</span>' + deck.name + '　vs　' + foe.name, 2600);
  ui = { sel: null, pickAtk: null, attackers: {}, pairs: {}, spell: null, spec: null, tgt: [], tmap: {}, busy: false, placeUnit: null, drag: null, fxGen: 0, fxBusy: false, pace: 1 };
  /* ⭐ 2026-11-27 采集：开局登记（此刻 G 已建好，deck/foe 仍在作用域内） */
  try { if (window.MUF_REP) MUF_REP.begin(G, deck, foe); } catch (e) { }
  $('#titleScreen').classList.remove('open');
  $('#coachScreen').classList.remove('open');
  $('#endScreen').classList.remove('open', 'win', 'lose');
  if (!noAdvance) advance();
}

/* ============================================================================
 * 征途模式（PvE 爬塔）：入口 + 单局闭环（2026-11-16）
 * ----------------------------------------------------------------------------
 * 边界：**标准模式的流程一行不改**。
 *   · 标准局仍走 startMatch()，进来第一件事 jrLeave() —— 摘掉征途钩子（否则从征途退回主页
 *     再开标准局，会带着 8 张循环牌库的钩子跑）。
 *   · 征途局由 MUF_RUN.startLevel() 造 G，渲染 / 交互 / 演出全部复用现有实现。
 *   · 结算**不碰 #endScreen**（它的按钮绑死在 startMatch 上），另建 #jnEnd 覆盖层。
 * 尚未接入（后续任务，别当成已做）：补给抽 5 选 2（C4）、配牌 10 选 7（D1）、战前情报（D2）。
 * ========================================================================== */
var JRN = { on: false, run: null, away: false, finished: 0, result: null, lv: 0 };

function jrHud() {
  var h = document.getElementById('jnHud');
  if (!h) {
    h = document.createElement('div');
    h.id = 'jnHud';
    /* ⭐ 2026-11-24 结构性根治（用户两次报「战斗里 ☰ 不见」）：
     *   旧实现是 `position:fixed;left:14(后改64)` 浮在 topbar 上，靠挪 left 给 ☰ 让位——
     *   但玩家实际产物里仍出现 HUD 贴左盖住 ☰（缓存 / fixed 层脆弱）。
     *   改成**挂进 topbar 当普通 flex 子元素**，排在 ☰ 之后、turnPill 之前：
     *   物理布局上 ☰ 永远在它左边，不可能重叠，也不需要 z-index / left 数值对位。
     *   征途顶栏信息多，允许收缩 + 省略，窄屏也不挤爆。 */
    /* ⭐ 2026-11-24 终版（用户裁决「挪回左边，不要重叠」）：
     *   HUD 是 topbar 内的 flex 子元素，排在 ☰ 之后，靠 topbar 的 gap 自然留出间距 ⇒ 不重叠；
     *   不再用 margin-left:auto 顶到右边，也不再是 fixed 浮层靠 left 数值对位。 */
    h.style.cssText = 'display:none;flex:0 1 auto;min-width:0;overflow:hidden;'
      + 'white-space:nowrap;text-overflow:ellipsis;'
      + 'font:12px/1.5 var(--sans);color:#e9e4d8;background:rgba(18,23,30,.6);'
      + 'border:1px solid rgba(224,179,76,.45);border-radius:10px;padding:4px 11px;'
      + 'letter-spacing:.04em';
    var bar = document.querySelector('.topbar');
    var anchor = document.getElementById('turnPill') || document.querySelector('.title-mini');
    if (bar && anchor) bar.insertBefore(h, anchor); else (bar || document.body).appendChild(h);
  }
  return h;
}
function jrRefreshHud() {
  var h = jrHud(), r = JRN.run;
  if (!JRN.on || !r) {
    h.style.display = 'none';
    var tm0 = document.querySelector('.title-mini'); if (tm0) tm0.style.display = '';
    return;
  }
  h.style.display = 'block';
  /* HUD 已进 topbar 承载阵营/关卡信息 ⇒ 藏掉标准模式的 title-mini（"XX（你）· XX来攻"），
   *   避免两段信息叠在顶栏左侧；退出征途由 jrLeave 恢复。 */
  var tm = document.querySelector('.title-mini'); if (tm) tm.style.display = 'none';
  var hp = (G && G.players[0]) ? G.players[0].cityHp : r.city;
  var lv = JRN.lv || r.level;            // ⚠️ 用 JRN.lv 而不是 run.level：finishLevel 会 +1，结算期会串
  var p0 = G && G.players[0];
  var cnt = p0 ? ('　牌库 ' + p0.deck.length + ' · 手牌 ' + p0.hand.length) : '';
  var lvl = (r.route && r.route.length) ? ((r.node || 0) + 1) + ' / ' + r.route.length + ' 层' : (lv + ' / ' + r.totalLevels + ' 关');
  h.innerHTML = '<b style="color:#e0b34c">征 途</b>　' + lvl
    + '　第 ' + Math.min(r.level, r.totalLevels) + ' 战　城血 ' + hp + ' · ' + r.maxCity + cnt
    + '　' + r.hero.name + '　RANK ' + r.rank;
  /* ⭐ 牌库循环的可见反馈：牌「洗回」时在牌库计数器旁飘一下。
     没有它，打出的牌只是从手里消失 —— 玩家不会知道它回了牌库（这是本模式的核心规则）。
     挂 body + position:fixed（见 MEMORY 的飘字铁律）。 */
  if (p0) {
    var sig = p0.deck.length + '/' + p0.hand.length;
    if (JRN._sig && JRN._sig !== sig && p0.deck.length > JRN._lastDeck) {
      jrFloat('↻ 回库', p0.deck.length - JRN._lastDeck);
    }
    JRN._sig = sig; JRN._lastDeck = p0.deck.length;
  }
}

/* 飘字：固定挂在 body 上，不参与布局，不做判定 */
function jrFloat(text, n) {
  if (!JRN.on) return;
  var anchor = document.getElementById('deckInfo');
  var x = 60, y = 120;
  if (anchor && anchor.getBoundingClientRect) {
    var r2 = anchor.getBoundingClientRect();
    if (r2 && r2.width) { x = r2.left + 8; y = r2.top - 8; }
  }
  var el = document.createElement('div');
  el.className = 'jrfloat';
  el.textContent = text + (n > 1 ? ' ' + n : '');
  el.style.left = x + 'px'; el.style.top = y + 'px';
  document.body.appendChild(el);
  setTimeout(function () { if (el.parentNode) el.parentNode.removeChild(el); }, 1000);
}

/* 从征途退回标准（或回首页）：摘钩子 + 收 HUD + 关面板 */
function jrLeave() {
  if (JRN.on && window.MUF_JOURNEY && window.MUF_JOURNEY.disarm) {
    try { window.MUF_JOURNEY.disarm(); } catch (e) { }
  }
  JRN.on = false; JRN.run = null; JRN.away = false; JRN.finished = 0; JRN.result = null; JRN.lv = 0;
  ui.pace = 1;                                       // ⭐ 回到标准节奏
  document.body.classList.remove('jn-mode');         // 退回标准模式：恢复原背景
  JRN._sig = null; JRN._lastDeck = 0;
  var h = document.getElementById('jnHud'); if (h) h.style.display = 'none';
  var tm = document.querySelector('.title-mini'); if (tm) tm.style.display = '';   // 恢复标准模式顶栏
  var je = document.getElementById('jnEnd'); if (je) je.classList.remove('open', 'win', 'lose');
}

/* ============================================================================
 * 征途 · 选将 + 配牌 10 选 7（2026-11-16）
 * ----------------------------------------------------------------------------
 * 规则口径（规格书 §3 / §11）：每位统帅配 10 张，玩家选 7 张，加上统帅牌 = 8 张牌库。
 * ⚠️ 这里**不 arm**：征途卡还没进 CARD 表，取定义要走 jrDef()（CARD → CMDR → 暂存表 → 原始数据）。
 * ========================================================================== */
var JRP = { hero: null, picks: [], rank: 0 };

function jrDef(id) {
  var C = (window.MUF && window.MUF.CARD) || {}, K = (window.MUF && window.MUF.CMDR) || {};
  if (C[id]) return C[id];
  if (K[id]) return K[id];
  var stash = window.MUF_JOURNEY_CARDS || [];
  for (var i = 0; i < stash.length; i++) if (stash[i].id === id) return stash[i];
  var D = window.MUF_DATA;
  if (D && D.cards) for (var j = 0; j < D.cards.length; j++) if (D.cards[j].id === id) return D.cards[j];
  return null;
}
function jrHeroes() { return window.MUF_JOURNEY_HEROES || []; }

/* ---- 征途选将屏：复用 VS 屏的视觉语言（.vs-screen / .vs-plaque / .dex-grid / .hc.show）---- */
function jrEnsureCss() {
  if (document.getElementById('jnCss')) return;
  var st = document.createElement('style');
  st.id = 'jnCss';
  /* ⭐ 2026-11-24 字体统一：全库 48 处 `var(--ui,sans-serif)` 但 `--ui` 从未定义 ⇒ 静默回退浏览器默认字体。
   *   这里补上，指向主线的 `--sans`（PingFang/雅黑）。征途暖色叙事保留不动，只统一字体。 */
  /* ⭐ 2026-11-24 字体统一：全库 48 处 `var(--ui,sans-serif)` 但 `--ui` 从未定义 ⇒ 静默回退浏览器默认字体。
   *   这里补上，指向主线的 `--sans`（PingFang/雅黑）。征途暖色叙事保留不动，只统一字体。 */
  st.textContent = ''
    + ':root{--ui:var(--sans)}'
    + '.jn-heroes{display:flex;gap:12px;flex-wrap:wrap;justify-content:center;position:relative;z-index:2;margin:2px 0 18px}'
    + '.jn-hero{width:196px;border-radius:12px;overflow:hidden;background:#141210;border:1px solid rgba(224,179,76,.22);'
    + 'cursor:pointer;text-align:left;padding:0;transition:transform .16s,border-color .16s,box-shadow .16s}'
    + '.jn-hero:hover{transform:translateY(-3px);border-color:rgba(224,179,76,.5)}'
    + '.jn-hero.on{border-color:rgba(224,179,76,.9);box-shadow:0 0 0 1px rgba(224,179,76,.35),0 14px 34px #000a}'
    + '.jn-hero .vb{height:104px;background-size:cover;background-position:center 20%;position:relative}'
    + '.jn-hero .vb::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,rgba(10,9,7,.10) 0%,rgba(12,11,9,.55) 58%,#141210 100%)}'
    + '.jn-hero .tx{padding:0 13px 12px;position:relative;z-index:1;margin-top:-22px}'
    + '.jn-hero .nn{font-family:var(--serif);font-size:17px;letter-spacing:.06em;color:#f4ecdb}'
    + '.jn-hero .mt{font-size:11px;letter-spacing:.1em;color:#9a9080;margin-top:5px}'
    + '.jn-hero .mt b{color:#cfc4ac;font-weight:400}'
    + '.jn-hero .mt .hp{color:#d98b7a}'
    + '.jn-ranks{display:flex;gap:6px;flex-wrap:wrap;justify-content:center;position:relative;z-index:2}'
    + '.jn-rank{font:12px/1 var(--serif);letter-spacing:.08em;padding:7px 13px;border-radius:99px;color:#a49a86;'
    + 'border:1px solid rgba(224,179,76,.22);background:rgba(224,179,76,.04);cursor:pointer;transition:.14s}'
    + '.jn-rank:hover{color:#cfc4ac;border-color:rgba(224,179,76,.45)}'
    + '.jn-rank.on{color:#1c1403;background:linear-gradient(160deg,#f7dfa8,#d9a63a);border-color:#e0b34c;font-weight:700}'
    /* ⭐ 2026-11-20 B4：征途选将视觉增强 —— RANK 选中做成发光晋级节点、统帅卡选中更像"被点将"。纯 CSS */
    + '.jn-rank.on{box-shadow:0 0 16px rgba(224,179,76,.45),0 0 0 1px rgba(246,217,139,.6)}'
    + '.jn-hero{border-radius:14px}'
    + '.jn-hero.on{box-shadow:0 0 0 2px rgba(246,217,139,.85),0 18px 40px #000b;transform:translateY(-4px)}'
    + '.jn-hero.on .nn{text-shadow:0 0 14px rgba(224,179,76,.6)}'
    + '.jn-rank i{font-style:normal;opacity:.62;margin-left:5px;font-size:10.5px}'
    + '.jn-rank.on i{opacity:.72}'
    /* ⭐ 2026-11-28：未解锁档位 + 提前解锁开关 */
    + '.jn-rank.lock{opacity:.36;cursor:not-allowed;border-style:dashed}'
    + '.jn-rank.lock:hover{color:#a49a86;border-color:rgba(255,255,255,.14)}'
    + '.jn-rank.lock i{opacity:.55}'
    + '.jn-bypassrow{display:flex;justify-content:center;gap:9px;position:relative;z-index:2;margin-top:9px}'
    + '.jn-bypass{font:11.5px/1 var(--serif,Georgia);letter-spacing:.1em;padding:6px 14px;border-radius:99px;cursor:pointer;'
    + 'color:#8f8674;background:rgba(255,255,255,.03);border:1px solid rgba(255,255,255,.14);transition:.14s}'
    + '.jn-bypass:hover{color:#cfc4ac;border-color:rgba(224,179,76,.45)}'
    + '.jn-bypass.on{color:#f0d69a;border-color:rgba(224,179,76,.6);background:rgba(224,179,76,.12)}'
    + '.jn-ranksub{font-size:11.5px;letter-spacing:.14em;color:#8f8674;position:relative;z-index:2;margin:9px 0 18px;text-align:center}'
    + '.jn-deckwrap{width:100%;max-width:1120px;display:flex;flex-direction:column;min-height:0;position:relative;z-index:2}'
    + '.jn-deckhead{display:flex;align-items:baseline;justify-content:space-between;margin-bottom:8px;padding:0 2px}'
    + '.jn-deckhead .t{font-size:11.5px;letter-spacing:.2em;color:#9a9080}'
    + '.jn-deckhead .n{font-size:12px;letter-spacing:.1em;color:#8f8674}'
    + '.jn-deckhead .n.ok{color:#e0b34c}'
    + '.jn-screen{justify-content:flex-start;padding-top:26px}'+ '.jn-deck{flex:1 1 auto;min-height:0;overflow-y:auto;grid-template-columns:repeat(5,minmax(0,1fr));gap:12px;padding-bottom:4px;align-items:start}'+ '.jn-deck .hc{height:auto}'+ '.jn-deck .hcc{height:auto;aspect-ratio:512/682}'
    + '.jn-deck .hc{height:auto;margin:0 auto}'
    + '.jn-card{cursor:pointer;position:relative;border-radius:12px;transition:transform .14s}'
    + '.jn-card:hover{transform:translateY(-3px)}'
    + '.jn-card.off{opacity:.5}'
    + '.jn-card.on .hcc{box-shadow:inset 0 0 0 2px rgba(224,179,76,.85),0 0 16px rgba(224,179,76,.25)}'
    + '.jn-card .tick{position:absolute;top:-6px;right:-6px;width:22px;height:22px;border-radius:50%;'
    + 'background:linear-gradient(160deg,#f7dfa8,#d9a63a);color:#1c1403;font:800 13px/22px var(--sans);text-align:center;z-index:9;'
    + 'box-shadow:0 3px 8px #000a}'
    + '.jn-actions{flex-direction:row!important;gap:14px;justify-content:center;align-items:center;margin:20px 0 6px}'
    + '.jn-actions .go{min-width:150px}'
    + '.jn-actions .go[disabled]{opacity:.42;cursor:not-allowed;filter:grayscale(.4)}'+ '.jn-route{width:min(560px,92vw);display:flex;flex-direction:column;gap:8px;position:relative;z-index:2;margin-bottom:6px;padding-left:26px;border-left:1px solid rgba(224,179,76,.20);margin-left:10px}'+ '.jn-node{display:flex;align-items:center;gap:14px;padding:11px 16px;border-radius:11px;border:1px solid rgba(255,255,255,.10);background:rgba(255,255,255,.03);transition:.14s}'+ '.jn-node .nn-i{font:11.5px/1 var(--num,Georgia);color:#9a8f76;width:22px;height:22px;border-radius:50%;display:flex;align-items:center;justify-content:center;background:#0d0c0a;border:1px solid rgba(224,179,76,.3);flex:0 0 auto;margin-left:-38px}'+ '.jn-node.cur .nn-i{background:linear-gradient(160deg,#f7dfa8,#d9a63a);color:#1c1403;border-color:#e0b34c;box-shadow:0 0 10px rgba(224,179,76,.5)}'+ '.jn-node.done .nn-i{border-color:rgba(120,180,150,.4);color:#7fbf9a}'+ '.jn-node .nn-b{flex:1;min-width:0}'+ '.jn-node .nn-t{font-family:var(--serif,Georgia);font-size:14.5px;letter-spacing:.08em;color:#e9e4d8}'+ '.jn-node .nn-d{font-size:11px;letter-spacing:.08em;color:#8f8674;margin-top:3px}'+ '.jn-node .nn-s{font-size:11px;letter-spacing:.1em;color:#6f675a}'+ '.jn-node.cur{border-color:rgba(224,179,76,.85);background:rgba(224,179,76,.10);box-shadow:0 0 0 1px rgba(224,179,76,.22),0 10px 28px #000a}'+ '.jn-node.cur .nn-t{color:#f3cd7e}'+ '.jn-node.done{opacity:.42}'+ '.jn-node.next{opacity:.62}'+ '.jn-go{font-family:var(--serif,Georgia);font-size:13px;letter-spacing:.16em;text-indent:.16em;padding:8px 22px;border:none;border-radius:9px;cursor:pointer;font-weight:700;color:#241a05;background:linear-gradient(180deg,#e8bb5c,#bd8a2e);box-shadow:0 6px 18px rgba(224,179,76,.28)}'+ '.jn-go:hover{transform:translateY(-1px)}'+ '.jn-campdeck{grid-template-columns:repeat(4,minmax(0,1fr))!important;max-width:680px}'+ '.jn-campcard.on .hcc{box-shadow:inset 0 0 0 2px rgba(224,179,76,.85),0 0 16px rgba(224,179,76,.25)}'+ '.jn-card{position:relative}'+ '#jnInfoCards{grid-template-columns:repeat(4,minmax(0,1fr));max-width:660px;margin:0 auto}'+ '.jn-card .modbadge{position:absolute;top:-6px;right:-6px;width:20px;height:23px;z-index:9;display:flex;align-items:center;justify-content:center;clip-path:polygon(50% 0%,100% 25%,100% 75%,50% 100%,0% 75%,0% 25%);background:linear-gradient(160deg,#f7dfa8,#d9a63a);box-shadow:0 2px 6px #000a}'+ '.jn-card .modbadge b{font:800 11px/1 system-ui,sans-serif;color:#1c1403}'+ '.jn-card .modbadge.purple{background:linear-gradient(160deg,#cdb6e4,#7e62a0)}'+ '.jn-card .modbadge.purple b{color:#1a1322}'
    /* ⭐ 2026-11-20：征途是**独立一页**，进入后换掉标准模式的背景 */
    + 'body.jn-mode .scene{background:radial-gradient(1200px 620px at 50% -12%,#223040 0%,transparent 62%),'
    +   'linear-gradient(180deg,#0f141a 0%,#080b0f 100%)!important}'
    + 'body.jn-mode .scene img,body.jn-mode .scene canvas{display:none!important}'
    + 'body.jn-mode .scene::before{opacity:.10!important}'
    /* ⭐ 2026-11-20：补给里的八张立绘卡 */
    + '.jnpick-row{display:grid;grid-template-columns:repeat(8,1fr);gap:10px;margin-bottom:6px}'
    + '.jnpick-card{position:relative;border-radius:8px;overflow:visible;cursor:pointer;'
    +   'background:#1a2029;border:1px solid rgba(224,179,76,.16);display:flex;flex-direction:column;transition:.15s}'
    + '.jnpick-card.can{border-color:rgba(224,179,76,.6);box-shadow:0 0 0 1px rgba(224,179,76,.35),0 0 18px rgba(224,179,76,.18)}'
    + '.jnpick-card.can:hover{transform:translateY(-4px);box-shadow:0 0 0 1px rgba(224,179,76,.7),0 0 26px rgba(224,179,76,.3)}'
    + '.jnpick-card.no{opacity:.4;cursor:not-allowed}'
    + '.jnpick-card.hasmod{border-color:rgba(224,179,76,.45)}'
    + '.jnpk-art{position:relative;aspect-ratio:3/4;overflow:hidden;border-radius:7px 7px 0 0;background:#0e1319}'
    + '.jnpk-art img{width:100%;height:100%;object-fit:cover;display:block}'
    + '.jnpk-nm{font:11px/1.3 var(--serif);text-align:center;padding:3px 4px;color:#e9e4d8;'
    +   'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;background:rgba(20,26,34,.95)}'
    + '.jnpk-st{font:9.5px/1.4 var(--sans);text-align:center;padding:0 4px 4px;color:#8a8477;background:rgba(20,26,34,.95)}'
    + '.jnpk-badge{position:absolute;top:-6px;right:-6px;width:20px;height:23px;z-index:5;display:grid;place-items:center;'
    +   'clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);'
    +   'background:linear-gradient(160deg,#f7dfa8,#d9a63a);filter:drop-shadow(0 2px 4px rgba(0,0,0,.7))}'
    + '.jnpk-badge b{font:800 11px/1 var(--sans);color:#1c1403}'
    /* 补给整页三段 */
    + '.jnsup-top{flex:0 0 auto;height:54px;display:flex;align-items:center;gap:14px;padding:0 24px;'
    +   'background:linear-gradient(180deg,rgba(16,21,28,.96),rgba(12,16,21,.88));'
    +   'border-bottom:1px solid rgba(224,179,76,.18)}'
    + '.jnsup-menu{width:32px;height:32px;border-radius:8px;border:1px solid rgba(224,179,76,.28);'
    +   'background:rgba(224,179,76,.06);display:grid;place-items:center;font-size:14px;color:#f0d69a}'
    + '.jnsup-ttl{font-family:var(--serif);font-size:16px;letter-spacing:.24em;color:#f0d69a}'
    + '.jnsup-ttl em{font-style:normal;font-size:11.5px;letter-spacing:.1em;color:#7a7468;margin-left:12px}'
    + '.jnsup-stats{margin-left:auto;display:flex;gap:20px;font:12px/1 var(--num);color:#9c968a;letter-spacing:.06em}'
    + '.jnsup-stats b{color:#e0b34c;font-size:14px;font-family:var(--num)}'
    + '.jnsup-body{flex:1;min-height:0;overflow-y:auto;padding:22px 32px 24px}'
    + '.jnsup-foot{flex:0 0 auto;height:64px;display:flex;align-items:center;gap:16px;padding:0 32px;'
    +   'border-top:1px solid rgba(224,179,76,.14);background:linear-gradient(180deg,rgba(12,16,21,.6),rgba(8,11,15,.95))}'
    + '.jnsup-foot .hint{font:12px/1.6 var(--sans);color:#8a8477}'
    + '.jnsup-foot .hint b{color:#e0b34c}'
    + '.jnsup-foot .hint .warn{color:#c98a7e}'
    + '.jnsup-btn{margin-left:auto;padding:10px 30px;border-radius:99px;cursor:pointer;border:none;'
    +   'font:700 13.5px/1 var(--serif);letter-spacing:.18em;color:#241a05;'
    +   'background:linear-gradient(180deg,#e8bb5c,#bd8a2e);box-shadow:0 6px 20px rgba(224,179,76,.3)}'
    + '.jnsup-btn:disabled{background:rgba(255,255,255,.06);color:#5f594f;box-shadow:none;cursor:not-allowed}'
    + '.jnsup-lead{font:13px/1.7 var(--sans);color:#9c968a;letter-spacing:.04em;margin-bottom:16px}'
    + '.jnsup-choice{display:grid;grid-template-columns:1fr 1fr;gap:16px;max-width:760px}'
    + '.jnsup-opt{padding:18px 20px;border-radius:12px;cursor:pointer;transition:.15s;'
    +   'background:linear-gradient(165deg,#2b2419,#1a1510);border:1px solid rgba(224,179,76,.3)}'
    + '.jnsup-opt:hover{transform:translateY(-3px);border-color:#e0b34c;box-shadow:0 0 26px rgba(224,179,76,.2)}'
    + '.jnsup-opt.heal{background:linear-gradient(165deg,#1e2620,#141a16);border-color:rgba(122,154,94,.3)}'
    + '.jnsup-opt.heal:hover{border-color:#8fae72;box-shadow:0 0 26px rgba(122,154,94,.2)}'
    + '.jnsup-opt .ot{font:500 17px/1.3 var(--serif);letter-spacing:.22em;color:#f0d69a}'
    + '.jnsup-opt.heal .ot{color:#b8d49a}'
    + '.jnsup-opt .od{font:13px/1.7 var(--sans);color:#cfc7b6;margin-top:7px}'
    + '.jnsup-opt .od b{color:#e0b34c;font-size:15px}'
    + '.jnsup-opt.heal .od b{color:#b8d49a}'
    + '.jnsup-opt .od span{font-size:11px;color:#7d8a6d;margin-left:4px}'
    + '.jnsup-opt .oc{font:11.5px/1.6 var(--sans);color:#c98a7e;margin-top:9px;padding-top:9px;border-top:1px solid rgba(255,255,255,.06)}'
    + '.jnsup-opt .oc b{color:#e0a89e}'
    + '.jnsup-heal{padding:18px 22px;border-radius:12px;background:rgba(122,154,94,.10);'
    +   'border:1px solid rgba(122,154,94,.3);max-width:520px}'
    + '.jnsup-heal .hl{font:12px/1.6 var(--sans);letter-spacing:.18em;color:#a9c48d}'
    + '.jnsup-heal .hv{font:600 32px/1.2 var(--num);color:#b8d49a;margin:4px 0 2px}'
    + '.jnsup-heal .hs{font:11.5px/1.7 var(--sans);color:#7d8a6d}'
    + '.jnsup-note{font:12px/1.8 var(--sans);color:#c98a7e;margin-top:16px}'
    + '.jnsup-lead b{color:#f0d69a;font-weight:400}'
    /* 五件道具 */
    + '.jnsup-pool{display:grid;grid-template-columns:repeat(5,1fr);gap:11px;margin-bottom:14px}'
    + '.jnmod{position:relative;border-radius:9px;padding:10px 11px;cursor:pointer;'
    +   'background:linear-gradient(168deg,#262019,#16120d);border:1px solid rgba(224,179,76,.22);'
    +   'box-shadow:0 4px 14px rgba(0,0,0,.45);transition:transform .16s,box-shadow .16s,border-color .16s}'
    + '.jnmod:hover{transform:translateY(-4px);border-color:rgba(224,179,76,.5)}'
    + '.jnmod.on{border-color:#e0b34c;box-shadow:0 0 0 1px #e0b34c inset,0 0 22px rgba(224,179,76,.25)}'
    + '.jnmod.out{opacity:.4;filter:saturate(.4);cursor:default}'
    + '.jnmod.out:hover{transform:none;border-color:rgba(224,179,76,.22)}'
    + '.jnmod .mh{display:flex;align-items:center;gap:8px;margin-bottom:5px}'
    + '.jnmod .mhx{width:21px;height:23px;flex:none;display:grid;place-items:center;'
    +   'clip-path:polygon(50% 0,100% 25%,100% 75%,50% 100%,0 75%,0 25%);'
    +   'font:700 11px/1 var(--sans);color:#1c1403;background:linear-gradient(160deg,#f7dfa8,#d9a63a)}'
    + '.jnmod .mhx.b{background:linear-gradient(160deg,#cdb6e4,#7e62a0);color:#1a1322}'
    + '.jnmod .mn{font:13.5px/1.3 var(--serif);color:#f0d69a;letter-spacing:.05em}'
    + '.jnmod .mt{font-size:9px;padding:0 6px;border-radius:7px;margin-left:auto;'
    +   'font-family:var(--sans);line-height:15px}'
    + '.jnmod .mt.c2{background:rgba(180,84,74,.2);color:#e8a296}'
    + '.jnmod .mt.c3{background:rgba(122,154,94,.2);color:#b8d49a}'
    + '.jnmod .mt.c4{background:rgba(140,110,170,.2);color:#c9b2e0}'
    + '.jnmod .mx{font:11px/1.55 var(--sans);color:#a9a395;height:34px;overflow:hidden}'
    + '.jnmod .mk-done{position:absolute;top:6px;right:8px;font:10px/1 var(--sans);color:#e0b34c}'
    /* 手里 */
    + '.jnsup-hold{display:flex;align-items:center;gap:10px;padding:8px 14px;border-radius:9px;'
    +   'background:rgba(224,179,76,.10);border:1px solid rgba(224,179,76,.35);margin-bottom:12px}'
    + '.jnsup-hold .k{font:11px/1.6 var(--sans);color:#8a8268;letter-spacing:.14em}'
    + '.jnsup-hold .v{font:14.5px/1.4 var(--serif);color:#f0d69a;letter-spacing:.06em}'
    + '.jnsup-hold .r2{font:11.5px/1.5 var(--sans)}'
    + '.jnsup-hold .rr{margin-left:auto;font:11.5px/1.5 var(--sans);color:#c98a7e}'
    /* ⭐ 2026-11-24：征途结算屏正式版 —— 原 jrEndPanel 是内联裸框且 #jnEnd 无遮罩，
     *   底下牌桌/手牌/标准 topbar 全透出来，看着像"两套结算叠一起"。这里比照 #endScreen
     *   给全屏压暗 + blur，卡片走征途暖金叙事，按钮统一胶囊（不再是浏览器默认白底）。 */
    + '#jnEnd{background:rgba(6,5,3,.84);backdrop-filter:blur(4px)}'
    + '.jnend-card{text-align:center;width:560px;max-width:92vw;padding:40px 50px 34px;border-radius:18px;'
    +   'background:linear-gradient(180deg,#1d1810,#0f0c08);border:1.5px solid;'
    +   'box-shadow:0 30px 90px #000;position:relative;overflow:hidden}'
    + '.jnend-card::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;'
    +   'background:linear-gradient(90deg,transparent,rgba(224,179,76,.8),transparent)}'
    + '#jnEnd.win .jnend-card{border-color:rgba(224,179,76,.7)}'
    + '#jnEnd.lose .jnend-card{border-color:rgba(190,80,60,.6)}'
    + '.jnend-word{font-family:var(--serif);font-size:60px;letter-spacing:.3em;text-indent:.3em;'
    +   'margin:0 0 6px;line-height:1.2;animation:jnEndIn .5s cubic-bezier(.2,.9,.3,1) both}'
    + '#jnEnd.win .jnend-word{color:#f3cd7e;text-shadow:0 4px 34px rgba(224,179,76,.55)}'
    + '#jnEnd.lose .jnend-word{color:#e07a64;text-shadow:0 4px 34px rgba(224,90,60,.4)}'
    + '@keyframes jnEndIn{from{opacity:0;transform:translateY(12px) scale(.94)}to{opacity:1;transform:none}}'
    + '.jnend-kicker{font:11.5px/1.6 var(--sans);letter-spacing:.26em;color:#8f8674;margin-bottom:20px}'
    + '.jnend-sub{font:13.5px/1.9 var(--sans);color:#c9c4b8;min-height:44px;letter-spacing:.05em}'
    + '.jnend-sub b{color:#e0b34c;font-weight:400;font-family:var(--num)}'
    + '.jnend-stats{display:grid;grid-template-columns:repeat(4,1fr);gap:9px;margin:22px 0 26px}'
    + '.jnend-stats .st{background:rgba(255,255,255,.035);border:1px solid rgba(255,255,255,.07);'
    +   'border-radius:10px;padding:11px 6px}'
    + '.jnend-stats .st b{display:block;font-family:var(--num);font-size:23px;color:#ecdfc4;line-height:1.2}'
    + '.jnend-stats .st small{font-size:11px;color:#938970;letter-spacing:.1em}'
    + '.jnend-btns{display:flex;gap:12px;justify-content:center;flex-wrap:wrap}'
    + '.jnend-btn{font:700 14px/1 var(--serif);letter-spacing:.14em;padding:12px 30px;'
    +   'border-radius:99px;cursor:pointer;transition:transform .12s,box-shadow .12s,border-color .12s}'
    + '.jnend-btn:hover{transform:translateY(-2px)}'
    + '.jnend-btn.primary{border:none;color:#241a05;background:linear-gradient(180deg,#e8bb5c,#bd8a2e);'
    +   'box-shadow:0 6px 20px rgba(224,179,76,.3)}'
    + '.jnend-btn.ghost{background:#2e281c;color:#e6ddc8;border:1.5px solid #6a5a38}'
    + '.jnend-btn.ghost:hover{border-color:#e0b34c;color:#f6edd8}';
  document.head.appendChild(st);
}

function jrHeroCity(id) {
  try {
    var R = (window.MUF_RUN && window.MUF_RUN.RULE) || null;
    return (R && R.HERO_CITY && R.HERO_CITY[id]) ? R.HERO_CITY[id] : '';
  } catch (e) { return ''; }
}

function jrOpenPick() {
  JRP.hero = null; JRP.picks = []; JRP.rank = 0;
  jrPickPanel().classList.add('open');
  // 有存档就给「继续上次」——不弹对话框，多一个按钮就行
  var cont = document.getElementById('jnPickCont');
  if (cont) {
    var has = false;
    try { has = !!(window.MUF_RUN && window.MUF_RUN.hasSave()); } catch (e) { has = false; }
    cont.style.display = has ? '' : 'none';
    cont.onclick = jrResume;
  }
  jrRenderPick();
}

/* ⭐ 2026-11-28 征途 RANK 解锁（用户裁决）
 *   · 默认从 RANK 0 开打，**通关 RANK n 才解锁 n+1**（`muf_jr_unlock` = 已解锁到的档位，含）
 *   · 「提前解锁」是显式开关（`muf_jr_bypass`）——给时间不够、不想一档一档爬的玩家；
 *     开着时 8 档全可选，界面上明写"只影响能否选择"
 *   · 提前解锁打通高档位后，**中间档位一并算已通关**（用户原话）：
 *     进度一律取 `max(unlock, rank+1)`，不区分"跳着打"和"一档档打"
 *   · 老档迁移：此前版本没有进度键（8 档全开）。首次进入时用**进行中的 run** 的 rank 当起点，
 *     否则老玩家会被锁回 RANK 0 —— 这是唯一能拿到的线索（旧数据没记通关历史）。 */
var JR_MAX_RANK = 7;
var JR_UNLOCK_KEY = 'muf_jr_unlock', JR_BYPASS_KEY = 'muf_jr_bypass';
/* ⭐ 2026-11-29 修（关键）：解锁进度 / 提前解锁**以内存为准，localStorage 只做持久化**。
 *   病根：`jrUnlockMax()` / `jrBypass()` 每次都现场读 localStorage。file:// 打开 demo 时
 *   localStorage 可能是 opaque origin（读写抛 SecurityError，见本文件音量那段的同类注释），
 *   ⇒ 面板刚点开「提前解锁」时显示已开（同一个 tick 内的变量），进关时重新读却又是 false，
 *     于是「选了 RANK 7 → 开局变 RANK 0」，而玩家全程看不到任何提示。
 *   现在写操作同时落内存：只要面板让他选中了某一档，`startJourney` 就一定同意，
 *   两个判定源不会再打架；localStorage 写失败只影响「刷新后是否记住」，不影响这一局。 */
var JR_MEM = { unlock: null, bypass: null };
function jrUnlockMax() {
  if (JR_MEM.unlock != null) return JR_MEM.unlock;
  var v = null;
  try { v = localStorage.getItem(JR_UNLOCK_KEY); } catch (e) { }
  if (v == null) {
    /* ⛔ 2026-11-28 改判（用户实测：关掉提前解锁仍能选 RANK 7）：
       原先拿"进行中的 run 的 rank"当起点 —— 旧版本 8 档全开时，玩家只要点过一次 RANK 7，
       存档里就躺着 rank=7 的 run，首次进入直接把 unlock 写成 7 ⇒ 开关彻底失效、全档解锁。
       旧版本根本没有"解锁"概念，进行中的 run 只证明"点过那一档"，不证明"打通过"。
       ⇒ 一律从 0 开始；已有越界进度用面板上的【重置解锁进度】回退。 */
    try { localStorage.setItem(JR_UNLOCK_KEY, '0'); } catch (e) { }
    JR_MEM.unlock = 0; return 0;
  }
  var n = parseInt(v, 10);
  JR_MEM.unlock = isNaN(n) ? 0 : Math.max(0, Math.min(JR_MAX_RANK, n));
  return JR_MEM.unlock;
}
function jrGrantRank(rank) {
  var next = Math.max(0, Math.min(JR_MAX_RANK, (parseInt(rank, 10) || 0) + 1));
  if (next <= jrUnlockMax()) return;
  JR_MEM.unlock = next;                      // 内存先行（写不进去也不影响本局）
  try { localStorage.setItem(JR_UNLOCK_KEY, String(next)); } catch (e) { }
}
function jrBypass() {
  if (JR_MEM.bypass != null) return JR_MEM.bypass;
  try { JR_MEM.bypass = localStorage.getItem(JR_BYPASS_KEY) === '1'; } catch (e) { JR_MEM.bypass = false; }
  return JR_MEM.bypass;
}
function jrSetBypass(on) {
  JR_MEM.bypass = !!on;                      // ⭐ 同上：内存先行
  try { localStorage.setItem(JR_BYPASS_KEY, on ? '1' : '0'); } catch (e) { }
}

function jrPickPanel() {
  var el = document.getElementById('jnPick');
  if (el) return el;
  jrEnsureCss();
  // ⚠️ `.vs-screen` 那套样式属于 VS 屏（ensureVsScreen 里注入），只有点过「开始对战」才存在。
  //    这里必须确保它已注入，否则 .vs-screen 没有样式 ⇒ 面板「打开了但看不见」。
  try { if (!document.getElementById('mufVsCss')) ensureVsScreen(); } catch (e) { }
  el = document.createElement('div');
  el.className = 'vs-screen jn-screen';
  el.id = 'jnPick';
  el.innerHTML = '<div class="vs-plaque"><span class="ln"></span><h2>征 途</h2><span class="ln r"></span></div>'
    + '<div class="vs-sub">先选统帅，再从配牌里选 <b>7</b> 张 · 八张牌库一直循环，打出去就洗回来</div>'
    + '<div class="jn-heroes" id="jnHeroRow"></div>'
    + '<div class="jn-ranks" id="jnRankRow"></div>'
    /* ⭐ 2026-11-28：提前解锁开关（默认关 = 一档一档爬） */
    + '<div class="jn-bypassrow"><button class="jn-bypass" id="jnBypass"></button>'
    + '<button class="jn-bypass" id="jnReset"></button></div>'
    + '<div class="jn-ranksub" id="jnRankSub"></div>'
    + '<div class="jn-deckwrap"><div class="jn-deckhead"><div class="t">选 7 张进牌库</div>'
    + '<div class="n" id="jnPickCount">0 / 7</div></div>'
    + '<div class="dex-grid jn-deck" id="jnDeckGrid"></div></div>'
    + '<div class="title-btns jn-actions"><button class="home-btn" id="jnPickBack">返 回</button>'
    + '<button class="home-btn" id="jnPickCont" style="display:none">继续上次</button>'
    + '<button class="go" id="jnPickGo" disabled>出 发</button></div>';
  document.body.appendChild(el);
  return el;
}

function jrRenderPick() {
  var box = document.getElementById('jnPick');
  if (!box) return;
  var LV = [4, 4, 5, 5, 6, 6, 7, 7];

  /* ---- 四位统帅：立绘 + 城血 + 节奏 ---- */
  var hs = jrHeroes();
  var heroesHtml = '';
  hs.forEach(function (x) {
    var on = JRP.hero && JRP.hero.id === x.id;
    var art = (typeof cmdArt === 'function') ? cmdArt(x.id, 1) : '';
    var city = jrHeroCity(x.id);
    heroesHtml += '<button class="jn-hero' + (on ? ' on' : '') + '" data-hid="' + x.id + '">'
      + '<div class="vb" style="' + (art ? 'background-image:url(\'' + art + '\')' : '') + '"></div>'
      + '<div class="tx"><div class="nn">' + escAttr(x.name) + '</div>'
      + '<div class="mt"><span class="hp">城血 ' + (city || '—') + '</span>'
      + '　·　' + escAttr(x.style || '') + '　·　配牌 ' + x.deck.length + '</div></div></button>';
  });
  document.getElementById('jnHeroRow').innerHTML = heroesHtml;

  /* ---- RANK 0–7：规格书 §8「不是更难，是更长」----
   * ⭐ 2026-11-28：默认**逐档解锁**（通关 RANK n → 解锁 n+1）；「提前解锁」打开时全可选。
   *   锁着的档位不写 `disabled` 属性 —— 那样点击彻底静默，玩家不知道为什么不亮；
   *   改成 `.lock` + 点击回一句 toast（和商店"未开放"同一套路）。 */
  var unlocked = jrUnlockMax(), bypass = jrBypass();
  var ranksHtml = '';
  for (var ri = 0; ri < 8; ri++) {
    var locked = ri > unlocked && !bypass;
    ranksHtml += '<button class="jn-rank' + (JRP.rank === ri ? ' on' : '') + (locked ? ' lock' : '') + '" data-r="' + ri + '">'
      + 'RANK ' + ri + '<i>' + (locked ? '未解锁' : LV[ri] + ' 关') + '</i></button>';
  }
  document.getElementById('jnRankRow').innerHTML = ranksHtml;
  var byEl = document.getElementById('jnBypass');
  if (byEl) {
    byEl.textContent = '提前解锁：' + (bypass ? '开' : '关');
    byEl.className = 'jn-bypass' + (bypass ? ' on' : '');
    byEl.title = bypass ? '关闭后只能选已通关的档位（进度不会回退）' : '打开后 8 档全可选；适合时间不够、不想一档一档爬';
    byEl.onclick = function () {
      var next = !jrBypass();
      jrSetBypass(next);
      if (!next && JRP.rank > jrUnlockMax()) JRP.rank = jrUnlockMax();   // 关掉时把越界的选择收回来
      jrRenderPick();
      toast(next ? '已开启提前解锁：8 档全可选（不影响结算）' : '已关闭提前解锁：只能选已通关的档位', 2400);
    };
  }
  /* ⭐ 2026-11-28：重置解锁进度 —— 旧版本把"点过的高档"当成了进度，得给一条退路。
     两段式确认（不弹 confirm，避免和全局风格打架）：第一次变「再点一次确认」，3 秒后自动收回。 */
  var rsEl = document.getElementById('jnReset');
  if (rsEl) {
    rsEl.style.display = (unlocked > 0) ? '' : 'none';
    rsEl.textContent = '重置解锁进度';
    var _armR = 0, _armT = null;
    rsEl.onclick = function () {
      if (!_armR) {
        _armR = 1; rsEl.textContent = '再点一次确认';
        clearTimeout(_armT);
        _armT = setTimeout(function () { _armR = 0; rsEl.textContent = '重置解锁进度'; }, 3000);
        return;
      }
      clearTimeout(_armT); _armR = 0;
      JR_MEM.unlock = 0;                       // ⭐ 内存同步（否则本会话内仍按旧进度判定）
      try { localStorage.setItem(JR_UNLOCK_KEY, '0'); } catch (e) { }
      JRP.rank = 0;
      jrRenderPick();
      toast('已重置：只能从 RANK 0 开始（要跳档可打开提前解锁）', 2600);
    };
  }
  var sub = ['将以 RANK ' + JRP.rank + ' 开局', '共 ' + LV[JRP.rank] + ' 关'];
  if (JRP.rank >= 5) sub.push('第 5 回合起敌方狂暴');
  if (JRP.rank >= 6) sub.push('关底 Boss');
  /* ⚠️ 「提前解锁已开启」不再重复在这行 —— 它已经写在开关按钮上（`提前解锁：开/关`），
   *   四段拼在一起会把 11.5px 的副标题撑得过长。 */
  document.getElementById('jnRankSub').textContent = sub.join('　·　');

  /* ---- 10 张配牌：真实卡面 ---- */
  var grid = document.getElementById('jnDeckGrid');
  if (!JRP.hero) {
    grid.innerHTML = '<div style="grid-column:1/-1;text-align:center;padding:26px 0">'
      + '<div style="color:#a99e86;font-size:12px;letter-spacing:.1em;line-height:2">先选一位统帅——每位统帅自带 10 张专属牌、风格写在卡下（速攻 / 爆发 / 增益 / 耐久）。<br>选定后从这 10 张里挑 7 张，组成你的循环牌库。</div></div>';
  } else {
    var cardsHtml = '';
    JRP.hero.deck.forEach(function (cid) {
      var def = jrDef(cid);
      // ⚠️ 征途专属卡不在 M.CARD 里（要 arm 才注入）⇒ 直接传 def 给 cardViewOf 会走到 defOf(x.id) 查不到。
      //    包一层 {def:...} 让它命中 defOf 的第一条分支。
      var v = def ? cardViewOf({ def: def, id: cid }) : null;
      if (!v) { cardsHtml += '<div class="jn-card off" data-cid="' + cid + '">' + escAttr(cid) + '</div>'; return; }
      var on = JRP.picks.indexOf(cid) >= 0;
      var full = !on && JRP.picks.length >= 7;
      cardsHtml += '<div class="jn-card' + (on ? ' on' : '') + (full ? ' off' : '') + '" data-cid="' + cid + '">'
        + (on ? '<span class="tick">✓</span>' : '') + showcaseCard(v, '') + '</div>';
    });
    grid.innerHTML = cardsHtml;
  }

  var cnt = document.getElementById('jnPickCount');
  if (cnt) {
    cnt.textContent = JRP.picks.length + ' / 7';
    cnt.className = 'n' + (JRP.picks.length === 7 ? ' ok' : '');
  }
  var go = document.getElementById('jnPickGo');
  if (go) go.disabled = !(JRP.hero && JRP.picks.length === 7);

  /* ---- 绑定 ---- */
  Array.prototype.forEach.call(box.querySelectorAll('.jn-hero'), function (el) {
    el.onclick = function () {
      var id = el.getAttribute('data-hid');
      if (JRP.hero && JRP.hero.id === id) return;
      JRP.hero = hs.filter(function (x) { return x.id === id; })[0] || null;
      JRP.picks = [];
      jrRenderPick();
    };
  });
  Array.prototype.forEach.call(box.querySelectorAll('.jn-rank'), function (el) {
    /* ⭐ 2026-11-28：锁着的档位点了要有回声（不写 disabled 就是为了这一句） */
    el.onclick = function () {
      var want = +el.getAttribute('data-r') || 0;
      if (el.classList.contains('lock')) {
        toast('先通关 RANK ' + (want - 1) + ' 才解锁 RANK ' + want + '（或打开「提前解锁」）', 2600);
        return;
      }
      JRP.rank = want; jrRenderPick();
    };
  });
  Array.prototype.forEach.call(box.querySelectorAll('.jn-card'), function (el) {
    el.onclick = function () {
      var cid = el.getAttribute('data-cid');
      var i = JRP.picks.indexOf(cid);
      if (i >= 0) JRP.picks.splice(i, 1);
      else if (JRP.picks.length < 7) JRP.picks.push(cid);
      else { toast('<span class="tag">已满 7 张</span>先取消一张再选', 2000); return; }
      jrRenderPick();
    };
  });
  var back = document.getElementById('jnPickBack');
  if (back) back.onclick = function () {
    var el2 = document.getElementById('jnPick'); if (el2) el2.classList.remove('open');
    document.getElementById('titleScreen').classList.add('open');
  };
  var go2 = document.getElementById('jnPickGo');
  if (go2) {
    /* ⛔ 2026-11-29 回退：不要在按钮里塞「RANK 7 · 7 关」——
     *   按钮本身是全角字 + 大字距的主 CTA，中英混排会被拉成一排散字（用户实测截图）。
     *   档位信息放在按钮上方的 #jnRankSub 一行小字里（"将以 RANK N 开局 · 共 M 关"），
     *   那里字距和字号本来就是对副标题调的。 */
    go2.textContent = '出 发';
    go2.onclick = function () {
      if (!JRP.hero || JRP.picks.length !== 7) return;
      var el3 = document.getElementById('jnPick'); if (el3) el3.classList.remove('open');
      startJourney(JRP.hero.id, JRP.picks.slice(), JRP.rank);
    };
  }
}

/* ---- 战前情报：同一套 VS 屏语言 + 真实卡面（只给现状，不给预测）---- */
function jrInfoPanel() {
  var el = document.getElementById('jnInfo');
  if (el) return el;
  jrEnsureCss();
  try { if (!document.getElementById('mufVsCss')) ensureVsScreen(); } catch (e) { }
  el = document.createElement('div');
  el.className = 'vs-screen jn-screen';
  el.id = 'jnInfo';
  el.innerHTML = '<div class="vs-plaque"><span class="ln"></span><h2>战 前 情 报</h2><span class="ln r"></span></div>'
    + '<div class="vs-sub" id="jnInfoSub"></div>'
    + '<div class="jn-deckwrap"><div class="jn-deckhead">'
    + '<div class="t" id="jnInfoLead"></div><div class="n" id="jnInfoCity"></div></div>'
    + '<div class="dex-grid jn-deck" id="jnInfoCards"></div></div>'
    + '<div class="title-btns jn-actions"><button class="go" id="jnInfoGo">开 战</button></div>';
  document.body.appendChild(el);
  document.getElementById('jnInfoGo').onclick = function () {
    var e2 = document.getElementById('jnInfo'); if (e2) e2.classList.remove('open');
    advance();
  };
  return el;
}

function jrShowInfo() {
  if (!G || !JRN.run) return;
  jrInfoPanel().classList.add('open');
  var foe = G.players[1], me0 = G.players[0];
  var cmdU = (foe.bench || []).filter(function (u) { return u && u.isCommander; })[0] ||
             (foe.field || []).filter(function (u) { return u && u.isCommander; })[0];
  var seen = {}, list = [];
  (foe.hand || []).concat(foe.deck || []).forEach(function (c) {
    if (c && !seen[c.uid]) { seen[c.uid] = 1; list.push(c); }
  });

  document.getElementById('jnInfoSub').textContent =
    '第 ' + JRN.lv + ' 关　对面是 ' + (cmdU ? cmdU.name : (JRN.run.foe ? JRN.run.foe.name : '未知统帅'));
  document.getElementById('jnInfoLead').textContent = '它这一关带 ' + list.length + ' 张牌';
  document.getElementById('jnInfoCity').textContent =
    '敌城 ' + foe.cityHp + ' / ' + foe.maxCityHp + '　·　我方 ' + me0.cityHp + ' / ' + me0.maxCityHp;

  var html = '';
  list.forEach(function (c) {
    var def = jrDef(c.cardId);
    var v = def ? cardViewOf({ def: def, id: c.cardId }) : null;
    var mods = c.mods || [];
    html += '<div class="jn-card">' + (v ? showcaseCard(v, '') : escAttr(c.cardId))
      + (mods.length ? jrModBadge(mods) : '') + '</div>';
  });
  document.getElementById('jnInfoCards').innerHTML =
    html || '<div style="grid-column:1/-1;text-align:center;color:#6f6a60;font-size:12px;padding:24px 0">没有可展示的牌</div>';
}

/* ============================================================================
 * 征途 · 地图 / 营地 / 存档（2026-11-17；⚠️ 营地区块已于 11-20 废弃）
 * ----------------------------------------------------------------------------
 * 一条路，无分支（用户裁决）：节点顺序固定，只有"当前节点"能进。
 * 节点类型：battle（遭遇战）/ boss（关底）。
 * ⛔ 2026-11-20 设计变更：`core/run.js buildRoute()` 不再产生 `camp` 节点，
 *    改为"每关后二选一补给（取强化 / 修城墙）"，见 `jrRenderChoice` / `J.resolveSupply`。
 *    本文件里 `JRMAP` / `jrOpenCamp` / `jnCamp*` 一整段 consequently 成为**死代码**
 *    （无入口，仅为"废弃=标记不重写"保留）。**别再把它接回流程**——
 *    守卫断言 probe_journey 的 J2a/J35/J37 会在 camp 复活时变红。
 * 存档按节点存：进入节点前、节点结算后各存一次；关掉浏览器能续。
 * ========================================================================== */
var JRMAP = {};

function jrNodeLabel(k) {
  return k === 'camp' ? '营地补给' : (k === 'boss' ? '关底 · 机械造物主' : '遭遇战');
}
function jrNodeHint(k) {
  return k === 'camp' ? '回血，并整备一张牌' : (k === 'boss' ? '最后一层' : '');
}

function jrMapPanel() {
  var el = document.getElementById('jnMap');
  if (el) return el;
  jrEnsureCss();
  try { if (!document.getElementById('mufVsCss')) ensureVsScreen(); } catch (e) { }
  el = document.createElement('div');
  el.className = 'vs-screen jn-screen';
  el.id = 'jnMap';
  el.innerHTML = '<div class="vs-plaque"><span class="ln"></span><h2>征 途</h2><span class="ln r"></span></div>'
    + '<div class="vs-sub" id="jnMapSub"></div>'
    + '<div class="jn-route" id="jnRoute"></div>'
    + '<div class="title-btns jn-actions"><button class="home-btn" id="jnMapHome">回首页</button></div>';
  document.body.appendChild(el);
  document.getElementById('jnMapHome').onclick = function () {
    var e2 = document.getElementById('jnMap'); if (e2) e2.classList.remove('open');
    if (JRN.run && !JRN.run.dead && !JRN.run.done) { try { window.MUF_RUN.save(JRN.run); } catch (e) { } }
    document.getElementById('titleScreen').classList.add('open');
    try { BGM.play('home'); } catch (e) { }
  };
  return el;
}

function jrOpenMap() {
  if (!JRN.run) return;
  jrMapPanel().classList.add('open');
  jrRenderMap();
}

function jrRenderMap() {
  var r = JRN.run, box = document.getElementById('jnRoute');
  if (!box) return;
  document.getElementById('jnMapSub').textContent =
    'RANK ' + r.rank + '　·　第 ' + (r.node + 1) + ' / ' + r.route.length + ' 层　·　第 ' + Math.min(r.level, r.totalLevels) + ' 战'
    + '　·　城血 ' + r.city + ' / ' + r.maxCity;
  var html = '';
  r.route.forEach(function (k, i) {
    var st = i < r.node ? 'done' : (i === r.node ? 'cur' : 'next');
    var right = (st === 'done') ? '已过'
      : (st === 'cur' ? '<button class="jn-go" id="jnNodeGo">进 入</button>' : '未到');
    html += '<div class="jn-node ' + st + '">'
      + '<div class="nn-i">' + (i + 1) + '</div>'
      + '<div class="nn-b"><div class="nn-t">' + jrNodeLabel(k) + '</div>'
      + (jrNodeHint(k) ? '<div class="nn-d">' + jrNodeHint(k) + '</div>' : '') + '</div>'
      + '<div class="nn-s">' + right + '</div></div>';
  });
  box.innerHTML = html;
  var go = document.getElementById('jnNodeGo');
  if (go) go.onclick = jrEnterNode;
}

function jrEnterNode() {
  var r = JRN.run; if (!r) return;
  try { window.MUF_RUN.save(r); } catch (e) { }        // 进节点前存档
  var k = window.MUF_RUN.nodeKind(r);
  var m = document.getElementById('jnMap'); if (m) m.classList.remove('open');
  /* ⛔ 死代码分支（11-20 营地废弃）：新 route 不含 camp，这里永远走不到。
   *   保留仅为"废弃=标记不重写"；真出现 camp 说明有东西把旧设计接回来了，
   *   probe_journey 的 J2a/J35/J37 会先变红。 */
  if (k === 'camp') { jrOpenCamp(); return; }
  jrBeginLevel();                                       // battle / boss → 战前情报 → 开战
}

/* 节点结算完：推进 + 存档 + 回地图 */
function jrAfterNode() {
  var r = JRN.run; if (!r) return;
  window.MUF_RUN.advanceNode(r);
  if (r.done) { try { window.MUF_RUN.clearSave(); } catch (e) { } jrOpenMap(); return; }
  try { window.MUF_RUN.save(r); } catch (e) { }
  jrOpenMap();
}

/* ---------------- 营地补给 ---------------- */
function jrCampPanel() {
  var el = document.getElementById('jnCamp');
  if (el) return el;
  jrEnsureCss();
  try { if (!document.getElementById('mufVsCss')) ensureVsScreen(); } catch (e) { }
  el = document.createElement('div');
  el.className = 'vs-screen jn-screen';
  el.id = 'jnCamp';
  el.innerHTML = '<div class="vs-plaque"><span class="ln"></span><h2>营 地 补 给</h2><span class="ln r"></span></div>'
    + '<div class="vs-sub" id="jnCampSub"></div>'
    + '<div class="jn-deckwrap"><div class="jn-deckhead">'
    + '<div class="t" id="jnCampLead"></div><div class="n" id="jnCampPick"></div></div>'
    + '<div class="dex-grid jn-deck jn-campdeck" id="jnCampDeck"></div></div>'
    + '<div class="title-btns jn-actions"><button class="go" id="jnCampGo">继 续</button></div>';
  document.body.appendChild(el);
  document.getElementById('jnCampGo').onclick = function () {
    if (JRMAP.pick) { try { window.MUF_RUN.campUpgrade(JRN.run, JRMAP.pick); } catch (e) { } }
    var e2 = document.getElementById('jnCamp'); if (e2) e2.classList.remove('open');
    JRMAP.pick = null;
    jrAfterNode();
  };
  return el;
}

/* ⛔⛔ 死代码（2026-11-20 营地废弃）：`buildRoute` 不再产生 camp ⇒ **无入口，永不调用**。
 *   保留仅为遵守"废弃=标记不重写"。二选一补给的现行实现在 `jrRenderChoice` / `J.resolveSupply`。
 *   ⚠️ 不要把这里接回流程：那会与"每关后二选一"双重补给。 */
function jrOpenCamp() {
  var r = JRN.run; if (!r) return;
  var got = 0;
  try { got = window.MUF_RUN.campHeal(r); } catch (e) { }
  JRMAP.pick = null;
  jrCampPanel().classList.add('open');
  document.getElementById('jnCampSub').textContent =
    '第 ' + ((r.node || 0) + 1) + ' / ' + r.route.length + ' 层　·　'
    + (got > 0
      ? ('你在营地歇了一晚，城血 +' + got + ' → ' + r.city + ' / ' + r.maxCity)
      : ('城血已满　·　' + r.city + ' / ' + r.maxCity));
  document.getElementById('jnCampLead').textContent = '整备一张牌（永久 +1/+1）';
  document.getElementById('jnCampPick').textContent = '可不选';
  var ids = r.deck.concat([r.hero.id]);
  var html = '';
  ids.forEach(function (cid) {
    var def = jrDef(cid);
    var v = def ? cardViewOf({ def: def, id: cid }) : null;
    if (!v) return;
    html += '<div class="jn-card jn-campcard" data-cid="' + cid + '">' + showcaseCard(v, '') + '</div>';
  });
  document.getElementById('jnCampDeck').innerHTML = html;
  Array.prototype.forEach.call(document.querySelectorAll('#jnCampDeck .jn-campcard'), function (el) {
    el.onclick = function () {
      var cid = el.getAttribute('data-cid');
      JRMAP.pick = (JRMAP.pick === cid) ? null : cid;
      Array.prototype.forEach.call(document.querySelectorAll('#jnCampDeck .jn-campcard'), function (x) {
        x.classList.toggle('on', x.getAttribute('data-cid') === JRMAP.pick);
      });
      var nm = '';
      if (JRMAP.pick) { var d2 = jrDef(JRMAP.pick); nm = d2 ? d2.name : JRMAP.pick; }
      document.getElementById('jnCampPick').textContent = JRMAP.pick ? ('整备：' + nm) : '可不选';
    };
  });
}

/* ---------------- 读档 ---------------- */
function jrResume() {
  var r = null;
  try { r = window.MUF_RUN.load(); } catch (e) { r = null; }
  if (!r) { toast('<span class="tag">征途</span>没有可续的旅程', 2400); return; }
  tutStopAll();
  _lastBanner = null; _feed = []; _drawerOpen = false;
  JRN.on = true; JRN.away = false; JRN.finished = 0; JRN.result = null;
  document.body.classList.add('jn-mode');            // 征途：换掉标准模式的背景
  ui.pace = 0.45;                                    // ⭐ 征途：假延迟压到 45%
  JRN.run = r; JRN.lv = r.level;
  var el = document.getElementById('jnPick'); if (el) el.classList.remove('open');
  jrOpenMap();
}

function startJourney(heroId, deck, rank) {
  if (!window.MUF_RUN || !window.MUF_JOURNEY) { toast('<span class="tag">征途</span>模块未加载', 2600); return; }
  /* ⭐ 2026-11-28：入口兜底 —— 越界档位（关掉提前解锁后残留的选择、或旧存档）拉回到已解锁上限。
   *   这是第二道闸：UI 已经拦住点击，但 `startJourney` 还有"继续上次 / 再走一次"两个入口。 */
  var rk = Math.max(0, Math.min(JR_MAX_RANK, (rank == null ? 0 : (+rank || 0))));
  /* ⭐ 2026-11-29 修：这道闸**不再静默降档**。
   *   用户实测「选将页点了 RANK 7，进图却是 4 层」——根因就是这里把 rk 拉回 jrUnlockMax()
   *   却一句提示都没有（选将页的 `.lock` 只在**点击那一刻** toast，而「继续上次」、
   *   旧存档残留的 JRP.rank、关掉提前解锁后的越界选择都会绕过那层）。
   *   ⇒ 拉回照旧（解锁是产品规则），但必须让玩家看见自己实际打的是哪一档，
   *     否则「选了 7 却是 4 关」会被当成 bug 而不是规则。 */
  if (rk > jrUnlockMax() && !jrBypass()) {
    var cap = jrUnlockMax();
    toast('RANK ' + rk + ' 尚未解锁，已按 RANK ' + cap + ' 开局（选将页可打开「提前解锁」）', 3600);
    rk = cap;
  }
  tutStopAll();
  _lastBanner = null; _feed = []; _drawerOpen = false;
  JRN.on = true; JRN.away = false; JRN.finished = 0; JRN.result = null;
  ui.pace = 0.45;                                    // ⭐ 征途：假延迟压到 45%
  JRN.run = window.MUF_RUN.newRun({
    hero: heroId || 'GC-01',
    deck: (deck && deck.length === 7) ? deck : undefined,
    rank: rk,
    seed: (typeof CFG !== 'undefined' && CFG.seed) || undefined
  });
  try { window.MUF_RUN.save(JRN.run); } catch (e) { }   // 新局立刻存一次
  // ⭐ 2026-11-20：开局五选二（只玩家拿，敌方不拿）→ 拿完再进地图
  if (JRN.run.needOpening) jrOpenSupply(true);
  else jrOpenMap();
}

/* 开一关：G 换成 run 层造的这一局，其余交给原有渲染 */
function jrBeginLevel() {
  if (!JRN.run) return;
  G = window.MUF_RUN.startLevel(JRN.run);
  JRN.lv = JRN.run.level;
  /* ⭐ 2026-11-28：征途采集接线 —— 这条路径**不走 startMatch**（G 由 MUF_RUN.startLevel 直接造），
     所以 begin 从来没被调用过，PvE 一条战报都没有。这里补上；mode 由 JRN.on 自动判成 journey。 */
  try {
    if (window.MUF_REP) {
      var jh = (JRN.run.hero && JRN.run.hero.name) || '征途';
      var jTot = JRN.run.totalLevels || (JRN.run.route ? JRN.run.route.length : 4);
      MUF_REP.begin(G,
        { name: '征途·' + jh },
        { name: '第 ' + JRN.run.level + ' 关' },
        { runSeed: JRN.run.seed, rank: JRN.run.rank, level: JRN.run.level,
          totalLevels: jTot, hero: (JRN.run.hero && JRN.run.hero.id) || '' });
    }
  } catch (e) { }
  JRN._sig = null; JRN._lastDeck = G.players[0].deck.length;   // 换关时重置「回库」计数基线
  /* ⭐ 2026-11-27 BGM：征途按深度选曲（1–3 / 4–6 / 最后一关）。
     不写死 4–6：RANK 0 只有 4 关，L4 直接进 Boss 曲；5/6 关时 late 段自动缩短。
     2.2s 交叉淡化——这批曲子慢，0.8s 会像硬切。 */
  try {
    var jrTotal = JRN.run.totalLevels || (JRN.run.route ? JRN.run.route.length : 4);
    var jrLv = JRN.run.level || 1;
    var jrKey = (jrLv >= jrTotal) ? 'jr3' : (jrLv >= 4 ? 'jr2' : 'jr1');
    BGM.play(jrKey, 2.2);
  } catch (e) { }
  ui = { sel: null, pickAtk: null, attackers: {}, pairs: {}, spell: null, spec: null, tgt: [], tmap: {}, busy: false, placeUnit: null, drag: null, fxGen: 0, fxBusy: false, pace: 1 };
  ui.pace = JRN.on ? 0.45 : 1;            // ⚠️ ui 是整体重建的，换关必须重新带上节奏系数
  ['titleScreen', 'coachScreen', 'endScreen', 'deckScreen', 'dexScreen'].forEach(function (id) {
    var e = document.getElementById(id); if (e) e.classList.remove('open', 'win', 'lose');
  });
  var je = document.getElementById('jnEnd'); if (je) je.classList.remove('open', 'win', 'lose');
  jrRefreshHud();
  try { render(); } catch (e) { }            // 先把牌桌画出来（情报面板是覆盖层，底下要看得见）
  jrShowInfo();                             // ⭐ 每关开打前先给敌方现状（只给现状，不给预测）
}

function jrEndPanel() {
  var el = document.getElementById('jnEnd');
  if (el) return el;
  jrEnsureCss();
  el = document.createElement('div');
  el.className = 'fscreen'; el.id = 'jnEnd';
  /* ⭐ 2026-11-24 结算屏正式版：结构对齐标准 #endScreen（.end-card 那套），
   *   保留 jnWord/jnSub/jnBtns 三个 id 供闸门与逻辑引用，样式全走 jnCss。 */
  el.innerHTML = '<div class="jnend-card">'
    + '<div class="jnend-word" id="jnWord"></div>'
    + '<div class="jnend-kicker" id="jnKicker"></div>'
    + '<div class="jnend-sub" id="jnSub"></div>'
    + '<div class="jnend-stats" id="jnStats"></div>'
    + '<div class="jnend-btns" id="jnBtns"></div>'
    + '</div>';
  document.body.appendChild(el);
  return el;
}

function renderJourneyEnd() {
  if (JRN.away || !JRN.run) return;
  if (!G || G.winner === null) return;
  /* ⭐ 2026-11-28：每关一条战报。原来这里直接 `renderJourneyEnd(); return;`（在 renderEnd 里），
     把 `MUF_REP.finish()` 整段跳过了 ⇒ 打完一整个 RANK 也传不出任何东西。
     finish 内部幂等（发完把 cur 置 null），而本函数每帧都会跑到，所以只会发一次。 */
  try { if (window.MUF_REP) MUF_REP.finish(G); } catch (e) { }
  var el = jrEndPanel();
  if (el.classList.contains('open')) return;              // 同 renderEnd：避免每帧重入（音效会重放）

  var win = G.winner === G.human;
  if (JRN.finished !== JRN.run.level) {                   // finishLevel 只能调一次
    JRN.finished = JRN.run.level;
    JRN.result = window.MUF_RUN.finishLevel(JRN.run, G);
    /* ⭐ 2026-11-28：**通关即解锁下一档**（写在这里而不是 jrOpenMap：结算屏是唯一的"这条征途走到了头"瞬间）。
     *   提前解锁跳着打的（例如直接打 RANK 4），中间档位一并算已通关 —— 进度取 max(unlock, rank+1)。 */
    if (JRN.result && JRN.result.win && JRN.run.done) jrGrantRank(JRN.run.rank);
    // ⚠️ 这里**不刷新 HUD**：finishLevel 已经把 run.level +1，此时刷新会让「第 N 关结束」的面板
    //    与左上角「第 N+1 关」自相矛盾。HUD 保持在刚打完的那一关，点「下一关」时由 jrBeginLevel 更新。
  }
  var r = JRN.run, won = JRN.result && JRN.result.win;
  if (!won) { try { window.MUF_RUN.clearSave(); } catch (e) { } }
  el.className = 'fscreen open ' + (won ? 'win' : 'lose');
  document.getElementById('jnWord').textContent = won ? (r.done ? '通 关' : '过 关') : '城 破';
  document.getElementById('jnKicker').textContent = '征 途 · ' + (r.hero && r.hero.name ? r.hero.name : '') + ' · ' + (won ? '此关已定' : '征途止步');
  var sub = [];
  if (won) {
    sub.push('第 ' + (r.level - 1) + ' 关结束，城血剩 <b>' + r.city + ' / ' + r.maxCity + '</b>');
    if (r.done) sub.push('RANK <b>' + r.rank + '</b> 完成 —— 这条征途走到了头。');
  } else {
    sub.push('第 ' + r.level + ' 关城破，征途止步于第 <b>' + r.level + '</b> 关。');
  }
  document.getElementById('jnSub').innerHTML = sub.join('<br>');
  /* 四格战况：关卡 / 城血 / 回合 / RANK —— 与标准结算屏 .end-stats 同一视觉语言 */
  var lvNum = won ? (r.level - 1) : r.level;
  var turnNum = G ? G.turn : 0;
  document.getElementById('jnStats').innerHTML =
    '<div class="st"><b>' + lvNum + (r.totalLevels ? ' / ' + r.totalLevels : '') + '</b><small>关卡</small></div>'
    + '<div class="st"><b>' + (won ? r.city : 0) + ' / ' + r.maxCity + '</b><small>城血</small></div>'
    + '<div class="st"><b>' + turnNum + '</b><small>回合</small></div>'
    + '<div class="st"><b>' + r.rank + '</b><small>RANK</small></div>';
  try { SFX.play('result'); } catch (e) { }
  try { BGM.duck(); } catch (e) { }

  var box = document.getElementById('jnBtns');
  box.innerHTML = '';
  function btn(label, cls, fn) {
    var b = document.createElement('button'); b.className = 'jnend-btn ' + cls; b.textContent = label;
    b.onclick = fn; box.appendChild(b);
  }
  if (won && !r.done) {
    btn('补给', 'primary', function () { el.classList.remove('open', 'win', 'lose'); jrOpenSupply(); });
  } else {
    btn('再走一次', 'primary', function () {
      el.classList.remove('open', 'win', 'lose');
      var hero = r.hero.id, dk = r.deck.slice();     // 沿用这一局选的配牌，别偷偷换一套
      startJourney(hero, dk, r.rank);
    });
  }
  btn('回首页', 'ghost', function () {
    el.classList.remove('open', 'win', 'lose');
    JRN.away = true;                                      // 阻止 renderEnd 再次弹回来
    try { window.MUF_JOURNEY.disarm(); } catch (e) { }
    var h = document.getElementById('jnHud'); if (h) h.style.display = 'none';
    document.getElementById('titleScreen').classList.add('open');
    try { BGM.play('home'); } catch (e) { }
  });
}

/* ============================================================================
 * 征途 · 补给（抽 5 选 2 → 逐件嵌入 → 确认后才揭示敌方拿走什么）
 * ----------------------------------------------------------------------------
 * 规则口径（规格书 §5.2）：
 *   · 抽 5 个道具（两池混抽，可重复）→ 玩家选 2 个、并自己决定装到哪张牌
 *   · 池 A 只能装单位/统帅牌，池 B 只能装法术牌；每张牌上限 4 个
 *   · 剩余 3 个由敌方按 RANK 拿走 1–3 个，随机撒到它 20 张池子上
 * ⭐ 敌方拿走什么**必须确认后才揭示**（已验收原型的裁决）：提前显示会让玩家
 *    对"确定的损失"算账，而不是对"不确定的风险"下注。
 * ========================================================================== */
var JRS = { drawn: [], picks: [], sel: null, revealed: null };

function jrSupPanel() {
  var el = document.getElementById('jnSup');
  if (el) return el;
  el = document.createElement('div');
  el.className = 'fscreen'; el.id = 'jnSup';
  // ⭐ 2026-11-20：补给是**独立一页**，不叠在首页上 —— 不透明底 + 自己的氛围
  el.style.background = 'radial-gradient(1200px 600px at 50% -10%, #23303c 0%, transparent 62%),'
    + 'linear-gradient(180deg,#10151b 0%,#0a0d12 100%)';
  // ⭐ 2026-11-20：整页布局（不再是居中浮框）—— 顶栏 / 主体 / 底栏三段
  el.innerHTML = '<div id="jnSupBox" style="position:absolute;inset:0;display:flex;flex-direction:column;'
    + 'padding:0;color:#e9e4d8"></div>';
  document.body.appendChild(el);
  /* ⭐ 2026-11-24：☰ 可点——补给层 z-index 200 盖住 topbar(30)，菜单弹层必须临时挂到 body 才能显示。
   *   用事件委托绑在容器上（一次），别绑在按钮上——补给分「二选一 → 五选二」两步渲染，
   *   绑在渲染函数里会只在第二步生效，第一步的 ☰ 仍是死按钮。 */
  el.addEventListener('click', function (e) {
    if (!e.target.closest || !e.target.closest('#jnSupMenu')) return;
    e.stopPropagation();
    var mp = document.getElementById('menuPop'); if (!mp) return;
    menuToBody(mp);                                   // 脱离 topbar 堆叠上下文 + 提到补给层之上
    mp.classList.toggle('open'); renderVersionStamp();
  });
  return el;
}
/* ⭐ 2026-11-24（用户报「补给页 ☰ 是摆设」）：真 Edge 实测菜单**打开了**（mpOpen=true），
 *   但 #menuPop 的 CSS z-index:60 < 补给层 .fscreen 的 200 ⇒ 菜单被压在补给页下面，
 *   命中测试落到 .jnsup-body。闸门旧断言只看 class/open，假绿。
 *   修法：挂到 body 的同时把 z-index 提到 300（高于所有 fscreen），关闭时用 menuFromBody 复位。 */
function menuToBody(mp) {
  if (!mp) return;
  if (mp.parentNode !== document.body) document.body.appendChild(mp);
  mp.style.zIndex = '300';
}
function menuFromBody(mp) {
  if (!mp) return;
  mp.style.zIndex = '';
  var bar = document.querySelector('.topbar');
  if (bar && mp.parentNode !== bar) bar.appendChild(mp);
}

function jrModDef(id) { return (window.MUF_MODS && window.MUF_MODS.byId) ? window.MUF_MODS.byId[id] : null; }
/* ⭐ 2026-11-24：某张牌上"已装 + 待确认"的道具 id 列表。
 *   补给是两阶段：点卡嵌入只写 JRS.picks，点「确认补给」才 resolveSupply 写回 run.mods。
 *   角标 / 悬停 / 右键详情必须同时看这两处，否则"刚装上的道具"在确认前完全看不见。 */
function jrModsFor(cid) {
  var r = window.JRN && window.JRN.run;
  var out = (r && r.mods && r.mods[cid]) ? r.mods[cid].slice() : [];
  if (window.JRS && JRS.picks && !JRS.revealed) {
    /* ⚠️ 不能按 modId 去重：补给池混抽可重复，抽到两件同名道具装同一张牌时
     *   必须算 2 件（角标显示 2），去重会让"已嵌 2"只显示 1 个 ⇒ J1io 偶发红。 */
    JRS.picks.forEach(function (p) { if (p.cardId === cid) out.push(p.modId); });
  }
  return out;
}
function jrSupCardDef(id) {
  /* ⭐ 2026-11-24 修（用户报「补给宿主牌少牌」）：X 系列卡在浏览器里暂存于 `MUF_JOURNEY_CARDS`，
   *   要等 `J.arm()` 才注入 `M.CARD`；而开局补给跑在 arm 之前 ⇒ 旧实现查不到就 `return` 跳过，
   *   8 张候选只剩 4~5 张。`jrDef()` 早已带 stash / MUF_DATA 回退，直接复用，别再维护第二份查询。 */
  return jrDef(id);
}
function jrIsCommanderCard(id) { return !!(window.MUF && window.MUF.CMDR && window.MUF.CMDR[id]); }

/* 这一件道具能不能装到这张牌上（池 + 上限 4） */
function jrCanTake(modId, cardId) {
  var m = jrModDef(modId), def = jrSupCardDef(cardId);
  if (!m || !def) return false;
  var isUnit = jrIsCommanderCard(cardId) || def.type === '单位';
  if (m.pool === 'A' && !isUnit) return false;
  if (m.pool === 'B' && isUnit) return false;
  var already = ((JRN.run.mods[cardId] || []).length);
  var pending = JRS.picks.filter(function (p) { return p.cardId === cardId; }).length;
  return already + pending < 4;
}

function jrOpenSupply(opening) {
  if (!JRN.run) return;
  var s = window.MUF_RUN.beginSupply(JRN.run, opening ? { opening: true } : null);
  JRS.drawn = (s && s.drawn) ? s.drawn.slice() : [];
  JRS.picks = []; JRS.sel = null; JRS.revealed = null;
  JRS.sup = s || null; JRS.kind = null; JRS.opening = !!opening;
  if (!JRS.drawn.length) { if (JRS.opening) jrOpenMap(); else jrBeginLevel(); return; }  // 没有道具池就别把玩家卡在空面板里
  jrSupPanel().classList.add('open');                      // ⚠️ 必须先建面板再渲染：renderSupply 要往 #jnSupBox 里写
  if (JRS.opening) jrRenderSupply();                       // 开局：只拿强化，没有二选一
  else jrRenderChoice();                                   // 关后：先二选一
}

/* 二选一：取强化 / 修城墙 */
/* 补给的整页外壳：顶栏 / 主体 / 底栏 */
function jrSupShell(bodyHTML, footHTML) {
  var r = JRN.run || {};
  var city = r.city || 0, maxC = r.maxCity || 0;
  var score = r ? Object.keys(r.mods || {}).reduce(function (a, k) { return a + r.mods[k].length; }, 0) : 0;
  /* ⭐ 2026-11-22：顶栏与底栏同一口径 —— 确认前把已嵌入但未提交的也算上。
   *   以前这里只读 r.mods，嵌完 2 件还写「已装 0 件」，玩家以为没装上。 */
  var shown = score + (JRS.revealed ? 0 : JRS.picks.length);
  return '<div class="jnsup-top">'
      +   '<button class="jnsup-menu" id="jnSupMenu" title="菜单">☰</button>'
      +   '<div class="jnsup-ttl">补 给<em>' + (JRS.opening ? '开局准备' : ('第 ' + JRN.lv + ' 关后')) + '</em></div>'
      +   '<div class="jnsup-stats">'
      +     '<span>RANK <b>' + (r ? r.rank : 0) + '</b></span>'
      +     '<span>城血 <b>' + city + '</b> / ' + maxC + '</span>'
      +     '<span>已装 <b>' + shown + '</b> 件</span>'
      +   '</div>'
      + '</div>'
      + '<div class="jnsup-body">' + bodyHTML + '</div>'
      + '<div class="jnsup-foot">' + (footHTML || '') + '</div>';
}

function jrRenderChoice() {
  var box = document.getElementById('jnSupBox');
  if (!box) return;
  var sp = JRS.sup || {};
  var heal = sp.healAmount || 0, foeN = sp.foeTake || 0, lost = sp.lost || 0;

  var main = '<div class="jnsup-lead">这一站，你只能做一件事。</div>'
    + '<div class="jnsup-choice">'
    +   '<div class="jnsup-opt" data-kind="mods">'
    +     '<div class="ot">取 强 化</div>'
    +     '<div class="od">从五件里带走两件</div>'
    +     '<div class="oc">它们会从剩下的里拿走 <b>' + foeN + '</b> 件</div>'
    +   '</div>'
    +   '<div class="jnsup-opt heal" data-kind="heal">'
    +     '<div class="ot">修 城 墙</div>'
    +     '<div class="od">回复 <b>' + heal + '</b> 点城血<span>（已损失 ' + lost + ' 的 50%）</span></div>'
    +     '<div class="oc">你一件都不拿，它们照样拿 <b>' + foeN + '</b> 件</div>'
    +   '</div>'
    + '</div>';

  var foot = '<div class="hint">选一个，进入下一步</div>';
  box.innerHTML = jrSupShell(main, foot);

  box.querySelectorAll('.jnsup-opt').forEach(function (el) {
    el.onclick = function () {
      var kind = el.dataset.kind;
      JRS.kind = kind;
      if (kind === 'heal') {
        var r = window.MUF_RUN.resolveSupply(JRN.run, { kind: 'heal' }) || { healed: 0, foeTook: [] };
        var names = (r.foeTook || []).map(function (id) { var m = jrModDef(id); return m ? m.name : id; });
        var healedMain = '<div class="jnsup-lead" style="color:#b8d49a">城 墙 修 缮</div>'
          + '<div class="jnsup-heal">'
          +   '<div class="hl">城 池 回 复</div>'
          +   '<div class="hv">+' + (r.healed || 0) + '</div>'
          +   '<div class="hs">已损失 ' + lost + ' 点血量的 50%（向上取整）</div>'
          + '</div>'
          + '<div class="jnsup-note">它们拿走了：' + (names.length ? names.join('、') : '（无）') + '</div>';
        var healedFoot = '<div class="hint">城墙修好了 —— 回地图，准备下一场</div>'
          + '<button class="jnsup-btn" id="jnSupGo2">继 续</button>';
        box.innerHTML = jrSupShell(healedMain, healedFoot);
        var b2 = document.getElementById('jnSupGo2');
        if (b2) b2.onclick = function () {
          var el2 = document.getElementById('jnSup');
          if (el2) el2.classList.remove('open');
          JRS.picks = []; JRS.sel = null; JRS.revealed = null; JRS.drawn = []; JRS.kind = null;
          jrAfterNode();
        };
      } else {
        jrRenderSupply();
      }
    };
  });
}

function jrRenderSupply() {
  var r = JRN.run, box = document.getElementById('jnSupBox');
  if (!box) return;
  var pickedIdx = {};
  JRS.picks.forEach(function (p) { pickedIdx[p.i] = p.cardId; });

  /* ---------- 主体 ---------- */
  var main = '';

  // 五件道具
  main += '<div class="jnsup-lead">从这 <b>五件</b> 里拿一件，嵌到下面任意一张牌上。<b>嵌一件，才能拿下一件。</b></div>';
  main += '<div class="jnsup-pool">';
  JRS.drawn.forEach(function (id, i) {
    var m = jrModDef(id); if (!m) return;
    var isPicked = pickedIdx[i] !== undefined;
    var on = (JRS.sel && JRS.sel.i === i);
    main += '<div class="jnmod' + (on ? ' on' : '') + (isPicked ? ' out' : '') + '" data-i="' + i + '">'
      + '<div class="mh"><span class="mhx ' + (m.pool === 'B' ? 'b' : '') + '">' + (m.name[0] || '・') + '</span>'
      + '<span class="mn">' + m.name + '</span>'
      + '<span class="mt c' + (m.type === '代价' ? 2 : m.type === '规则' ? 4 : 3) + '">' + m.type + '</span></div>'
      + '<div class="mx">' + m.text + '</div>'
      + (isPicked ? '<div class="mk-done">已嵌</div>' : '')
      + '</div>';
  });
  main += '</div>';

  // 手里 + 八张牌
  var targets = r.deck.concat([r.hero.id]);
  var selId = JRS.sel ? JRS.drawn[JRS.sel.i] : null;
  var selMod = selId ? jrModDef(selId) : null;
  main += '<div class="jnsup-hold">'
    + (selMod
        ? '<span class="k">手 里</span><span class="v">' + selMod.name + '</span>'
          + '<span class="r2" style="color:' + (selMod.pool === 'A' ? '#9cc0e0' : '#c9b2e0') + '">只能嵌 '
          + (selMod.pool === 'A' ? '单位 / 统帅' : '法术') + '</span>'
          + '<span class="rr">点一张牌 → 嵌入后不可撤回</span>'
        : '<span class="k">手 里</span><span class="v" style="color:#6c6659">空</span>'
          + '<span class="rr">先从上面拿一件</span>')
    + '</div>';
  main += '<div class="jnpick-row">';
  targets.forEach(function (cid) {
    var def = jrSupCardDef(cid); if (!def) return;
    var ok = selId ? jrCanTake(selId, cid) : false;
    var installed = jrModsFor(cid);                   // 已确认 + 本轮刚嵌（待确认）
    var cnt = installed.length;
    var isCmd = jrIsCommanderCard(cid);
    /* ⭐ 2026-11-24：加 data-detail → 全局 contextmenu 处理器能接住，右键看卡面详情；
     *   title 里列出已装道具名，鼠标悬停也能一眼看到。
     *   ⭐ 用 jrModsFor（含待确认）⇒ 刚嵌上的道具立刻出角标 + 悬停可见，不用等"确认补给"。 */
    var modNames = installed.map(function (mid) { var mm = jrModDef(mid); return mm ? mm.name : mid; }).join('、');
    main += '<div class="jnpick-card ' + (ok ? 'can' : 'no') + (cnt ? ' hasmod' : '') + '" data-cid="' + cid + '"'
      + ' data-detail="' + escAttr(cid) + '"'
      + ' title="' + escAttr(def.name + (modNames ? ' · 已装：' + modNames : ' · 右键查看详情')) + '">'
      + (cnt ? '<div class="jnpk-badge"><b>' + cnt + '</b></div>' : '')
      /* ⭐ 2026-11-24 修（用户报「补给宿主牌缺图」）：旧代码硬编码 `art/{cid}.jpg`，绕过了 ART 映射。
       *   demo 有 `<base href="../mockups/">` 所以看着正常，但 dist 没有 `art/` 目录 ⇒ 发布版全 404、
       *   onerror 把透明度置 0 变成空白卡。改用 `ART[cid]`：构建时会被改写成 `assets/xxx.jpg`，
       *   demo / dist 两边自动适配；军备 id（ARM SD-1）另走 armUnitImg 回退。 */
      + '<div class="jnpk-art">' + (function () {
          var src = (typeof ART !== 'undefined' && ART[cid]) || armUnitImg(cid) || '';
          return src ? '<img src="' + src + '" alt="" onerror="this.style.opacity=0">'
                     : '<div style="width:100%;height:100%;display:grid;place-items:center;color:#6c6659;font-size:13px">'
                       + String(cid).slice(0, 2) + '</div>';
        })() + '</div>'
      + '<div class="jnpk-nm">' + def.name + '</div>'
      + '<div class="jnpk-st">' + (isCmd ? '统帅' : def.type) + '</div>'
      + '</div>';
  });
  main += '</div>';

  /* ⭐ 2026-11-24：☰ 可点——补给层 z-index 200 盖住 topbar(30)，菜单弹层必须临时挂到 body 才能显示。
   *   swapMenuToBody() 幂等，关闭时由 menuPop 自身的点击外部处理器收起；下次进战斗再挂回 topbar。 */
  /* ---------- 底栏 ---------- */
  var foot = '';
  if (JRS.revealed) {
    var names = (JRS.revealed.foeTook || []).map(function (id) { var m = jrModDef(id); return m ? m.name : id; });
    foot = '<div class="hint">它们拿走了：<b>' + (names.length ? names.join('、') : '（无）') + '</b></div>'
      + '<button class="jnsup-btn" id="jnSupGo">继 续</button>';
  } else {
    foot = '<div class="hint">已嵌 <b>' + JRS.picks.length + '</b> / 2'
      + (JRS.picks.length < 2 && selId ? '　<span class="warn">手里这 1 件还没嵌</span>' : '') + '</div>'
      + '<button class="jnsup-btn" id="jnSupOk" ' + (JRS.picks.length >= 2 ? '' : 'disabled') + '>确 认 补 给</button>';
  }
  box.innerHTML = jrSupShell(main, foot);

  /* ---------- 绑定 ---------- */
  Array.prototype.forEach.call(box.querySelectorAll('.jnmod'), function (el) {
    el.onclick = function () {
      if (JRS.revealed) return;
      var i = +el.getAttribute('data-i');
      if (JRS.picks.some(function (p) { return p.i === i; })) return;   // 已嵌不能反悔
      JRS.sel = { i: i }; jrRenderSupply();
    };
  });
  Array.prototype.forEach.call(box.querySelectorAll('.jnpick-card'), function (el) {
    el.onclick = function () {
      if (!JRS.sel || JRS.revealed) return;
      var cid = el.getAttribute('data-cid'), i = JRS.sel.i;
      if (!jrCanTake(JRS.drawn[i], cid)) return;
      JRS.picks.push({ modId: JRS.drawn[i], cardId: cid, i: i });
      JRS.sel = null; jrRenderSupply();
    };
  });
  var ok = document.getElementById('jnSupOk');
  if (ok) ok.onclick = function () {
    if (JRS.picks.length < 2) return;
    JRS.revealed = window.MUF_RUN.resolveSupply(JRN.run, JRS.picks.map(function (p) {
      return { modId: p.modId, cardId: p.cardId };
    })) || { foeTook: [] };
    jrRenderSupply();
  };
  var go = document.getElementById('jnSupGo');
  if (go) go.onclick = function () {
    var el2 = document.getElementById('jnSup');
    if (el2) el2.classList.remove('open');
    /* ⭐ 2026-11-24：离开补给层时把菜单弹层复位回 topbar + 恢复 z-index，
     *   否则 z-index:300 残留在战斗层会盖住别的浮层。 */
    try { menuFromBody(document.getElementById('menuPop')); } catch (e) { }
    var wasOpening = JRS.opening;
    JRS.picks = []; JRS.sel = null; JRS.revealed = null; JRS.drawn = []; JRS.opening = false;
    if (wasOpening) { try { window.MUF_RUN.save(JRN.run); } catch (e) { } jrOpenMap(); }
    else jrAfterNode();
  };
}

/* ⭐ 2026-11-02 · 演出期锁渲染 —— 修「DOM 重建把正在播的动画一起销毁」
 *   ⛔ jsdom 下不启用（没有真动画）；兜底看门狗 FX_HOLD_MAX 后强制解锁。
 *   ⚠️ 2026-11-20 事故：重写 jrRenderSupply 时用索引截断，把下面两行声明一起截掉了
 *      ⇒ 浏览器里 renderLock 抛 ReferenceError，卡在启动遮罩。测试没抓到（jsdom 直接 return）。
 */
var _fxHold = 0, _renderPending = false, _fxWatch = null;
var FX_HOLD_MAX = 4000;
function renderLock() {
  if (isJsdomEnv()) return;
  _fxHold++;
  if (_fxWatch) clearTimeout(_fxWatch);
  _fxWatch = setTimeout(function () {
    _fxWatch = null;
    if (!_fxHold) return;
    _fxHold = 0;
    if (_renderPending) { _renderPending = false; try { render(); } catch (e) { } }
  }, FX_HOLD_MAX);
}
function renderUnlock(flush) {
  if (isJsdomEnv()) return;
  if (_fxWatch) { clearTimeout(_fxWatch); _fxWatch = null; }
  if (_fxHold > 0) _fxHold--;
  if (!_fxHold && flush !== false && _renderPending) { _renderPending = false; render(); }
}
function renderHold() { return _fxHold > 0; }
function render() {
  if (!G) return;
  if (renderHold()) { _renderPending = true; return; }      // ⭐ 演出期只登记，播完补一次
  try { renderAll(); } catch (e) { toast('<span class="tag">渲染异常</span>' + e.message, 4000); throw e; }
  if (JRN.on) { try { jrRefreshHud(); } catch (e) { } }   // 城血是活的：每帧同步一次（只是文本）
  /* ⭐ 2026-11-22 战报：抽屉打开时跟着 G.log 增长刷新；长度没变就不重建 DOM。 */
  if (_drawerOpen && G && G.log && G.log.length !== _logLen) {
    _logLen = G.log.length;
    try { renderDrawer(); } catch (e) { }
  }
}
function renderAll() {
  syncDrafts();
  // ⭐ S2-08：选格位期间给 body 挂 placing —— 轨道压暗、军营发光（CSS 负责表现）
  if (document.body) document.body.classList.toggle('placing', !!(ui && ui.placeUnit));
  var pb = phaseBanner();
  if (pb && pb !== _lastBanner) banner(pb);     // 演出层：阶段横幅（去重，不刷屏）
  _lastBanner = pb;
  var a = me(), b = op();
  renderTop(a, b);
  renderCity(a, b);
  paintLowHp(a, b);
  renderPips(a);
  renderLanes(a, b);
  renderBench($('#myBench'), a, true);
  renderBench($('#foeBench'), b, false);
  renderHand(a);
  renderArm(a);
  renderAreas(a);
  renderBeats();
  renderOppHand(b);
  renderPiles(a, b);
  renderStack();
  renderGuide(a, b);
  renderEnd();
  // 决斗指定：攻击者撤下/取消进攻时清理；画标记
  if (G.pending && G.pending.type === 'attack' && ui.attackers) {
    Object.keys(ui.challenges || {}).forEach(function (k) {
      if (ui.attackers[k] == null) delete ui.challenges[k];
    });
  } else if (!G.pending || G.pending.type !== 'attack') { if (G.pending) ui.challenges = {}; }
  applyChallengeMarks();
  applyTargetOrderBadges();
  renderChoiceBox();
  if (TUT.on) tutPoll();
}
/* ============================================================================
 * 待决选择（二选一）：MZ-14 一重映 / CC-03 Lv1 —— 之前 UI 完全没实现 ⇒ 游戏卡死
 * ========================================================================== */
var CHOICE_META = {
  mz14:   { title: '一重映 · 二选一', lead: '为目标单位选择一项：', opts: [{ label: '获得 +0/+2', idx: 0 }, { label: '获得 +2/+0', idx: 1 }] },
  csPick: { title: '诸葛亮 Lv1 · 二选一', lead: '选择 1 张法术加入手牌：', opts: [{ label: '夜观天象', idx: 0 }, { label: '天降陨星', idx: 1 }] },
  /* ⭐ 2026-11-19：GD-04 阿尔忒弥斯的箭 = 双模，两步走：「先选模式 → 再选目标」。
     opts 由引擎按当场局面生成（`pc.opts`），这里只提供标题与引导语。 */
  gd04:       { title: '阿尔忒弥斯的箭 · 选模式', lead: '这一箭打向哪里？', opts: [] },
  gd04Target: { title: '阿尔忒弥斯的箭 · 选目标', lead: '选择受到 3 点伤害的单位：', opts: [] }
};
/* ⭐ 2026-11-26 P0/P1：选择弹窗改成「卡牌作选项」。
 *   依据竞品：炉石 Choose One 用的是带卡名与卡图的**选项卡**（不是文字按钮）、不可用项不高亮；
 *   LOR 拟物 + 目标高亮；Marvel Snap「选中的牌抬起」、动画解释变化而不盖住决策信息。
 *   共同点：**选项在游戏世界里是卡牌、场面保持可见、选择前有预览**。
 *   ⛔ 闸门契约不能破（probe_choice / probe_choice_ui / ui_test 依赖）：
 *      `#choiceBox` + `.open`、`#cpOpts button`、`data-idx`、**按钮 textContent 含 label 原文**
 *      （`+2/+0`、`天降陨星` 都要能被 indexOf 找到）、`#cpOpts` 第一项 = 打单位。 */
function choiceCssEnsure() {
  var st = document.getElementById('mufChoiceCss');
  if (!st) { st = document.createElement('style'); st.id = 'mufChoiceCss'; document.head.appendChild(st); }
  st.textContent =
    /* 居中 + 放大：二选一这类"看文案/数值就能决定"的选择，居中更有决策分量（炉石 Choose One 同理）。
     *   ⚠️ 但**选目标（gd04Target）必须看得见场上单位**，居正中会挡住战场 ⇒ 该类型用 `.pos-bottom` 靠底。
     *   面板宽度随选项数收缩（fit-content + min-width 560），否则 2 张卡摊在 780 宽里太空。
     *   遮罩统一 .42：即使居中，战场边缘与城邦血量仍可读。 */
    '#choiceBox{display:none;position:fixed;inset:0;z-index:270;background:rgba(4,6,9,.42);' +
    'align-items:center;justify-content:center;padding:24px}' +
    '#choiceBox.open{display:flex}' +
    '#choiceBox.pos-bottom{align-items:flex-end;padding-bottom:46px}' +
    '.cp-panel{width:fit-content;min-width:560px;max-width:820px;background:linear-gradient(180deg,#131820,#0b0e13);' +
    'border:1px solid rgba(224,179,76,.34);border-radius:14px;padding:20px 24px 22px;color:#e9e4d8;' +
    'text-align:center;box-shadow:0 24px 64px rgba(0,0,0,.68)}' +
    '.cp-panel h3{font-family:var(--serif,Georgia,serif);font-size:21px;font-weight:400;letter-spacing:.16em;' +
    'color:#f0d69a;margin:0 0 5px}' +
    '.cp-panel .lead{font-size:13px;color:#94918a;margin:0 0 16px}' +
    '.cp-opts{display:flex;gap:14px;justify-content:center;flex-wrap:wrap}' +
    '.cp-opts button{display:flex;flex-direction:column;width:136px;padding:8px;border-radius:10px;' +
    'cursor:pointer;background:#12171e;border:1px solid #3a4250;color:#e9e4d8;font:inherit;text-align:center;' +
    'transition:transform .16s,border-color .16s,background .16s,box-shadow .16s}' +
    '.cp-opts button:hover{transform:translateY(-8px);border-color:rgba(224,179,76,.85);background:#1c2530;' +
    'box-shadow:0 10px 26px rgba(0,0,0,.5)}' +
    '.cp-opts button:active{transform:translateY(-3px)}' +
    '.cp-opts button.off{opacity:.35;filter:grayscale(.85);cursor:not-allowed}' +
    '.cp-opts button.off:hover{transform:none;border-color:#3a4250;box-shadow:none}' +
    '.cp-pic{height:100px;border-radius:6px;overflow:hidden;background:#1e2731;position:relative;display:block}' +
    '.cp-pic img{width:100%;height:100%;object-fit:cover;object-position:top;display:block}' +
    '.cp-badge{position:absolute;left:4px;top:4px;background:rgba(10,12,16,.88);border-radius:4px;' +
    'font-size:11px;color:#f0d69a;padding:2px 5px;line-height:1.5}' +
    '.cp-nm{font-size:13px;margin-top:7px;display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.cp-sub{font-size:12px;color:#9fb8cf;margin-top:3px;display:block;font-family:ui-monospace,Menlo,monospace}' +
    '.cp-sub.warm{color:#d8a78f}';
}
/* 每个选项的"卡牌化"信息：卡图 / 角标 / 身材或结果。取不到就退回纯文字（绝不因此不渲染按钮）。 */
function choiceOptView(pc, o, i) {
  var v = { img: '', badge: '', sub: '', warm: false, off: false };
  try {
    if (pc.type === 'csPick') {                       // 两张真卡：夜观天象 / 天降陨星
      var cid = (o.idx === 1 ? 'CB-27' : 'CB-26');
      var def = (M.CARD && M.CARD[cid]) || {};
      v.img = artOfCardId(cid) || '';
      v.badge = (def.cost != null ? def.cost + ' 费' : '法术');
      v.sub = def.type || '法术';
      return v;
    }
    if (pc.type === 'mz14') {                         // 无独立卡图 → 目标卡 + 变化后身材（结果预览）
      var u0 = (pc.targets || [])[0] || null;
      v.img = u0 ? (cmdArt(u0.cardId, u0.level) || armUnitImg(u0.cardId) || artOfCardId(u0.cardId) || '')
                 : (artOfCardId('MZ-14') || '');
      v.badge = '';                                   // ⛔ 不要"结果"角标：label 已说明，拼进 textContent 会成乱码
      if (u0) {
        var da = (o.idx === 1 ? 2 : 0), dh = (o.idx === 1 ? 0 : 2);
        v.sub = '→ ' + (u0.atk + da) + '/' + (u0.hp + dh);
        v.warm = (o.idx === 1);
      }
      return v;
    }
    if (pc.type === 'gd04Target') {                   // 目标缩略卡 + 攻血
      var tu = (pc.units || [])[i];
      if (tu) {
        v.img = cmdArt(tu.cardId, tu.level) || armUnitImg(tu.cardId) || artOfCardId(tu.cardId) || '';
        v.badge = tu.isCommander ? '统帅' : '单位';
        v.sub = tu.atk + '/' + tu.hp;
      }
      return v;
    }
    if (pc.type === 'gd04') {                         // 选模式：同一张 GD-04 卡图 + 后果
      v.img = artOfCardId('GD-04') || '';
      v.badge = (o.idx === 1 ? '城邦' : '单位');
      v.sub = (o.idx === 1 ? '城 −1' : '−3 血');
      v.warm = (o.idx !== 1);
      return v;
    }
  } catch (e) { }
  return v;
}
function renderChoiceBox() {
  var pc = G && G.pendingChoice;
  var box = document.getElementById('choiceBox');
  if (!pc) { if (box) box.classList.remove('open'); return; }
  if (pc.owner !== G.human) return;                    // AI 自己会选
  choiceCssEnsure();
  if (!box) {
    box = document.createElement('div'); box.id = 'choiceBox';
    box.innerHTML = '<div class="cp-panel"><h3 id="cpTitle"></h3><p class="lead" id="cpLead"></p>' +
      '<div class="cp-opts" id="cpOpts"></div></div>';
    document.body.appendChild(box);
  }
  var meta = CHOICE_META[pc.type] || { title: '做出选择', lead: '', opts: [] };
  document.getElementById('cpTitle').textContent = meta.title;
  document.getElementById('cpLead').textContent = meta.lead + (pc.name ? '　目标：' + pc.name : '');
  var list = pc.opts || meta.opts || [];      // 引擎可按局面下发动态选项（GD-04 的目标列表）
  document.getElementById('cpOpts').innerHTML = list.map(function (o, i) {
    var v = choiceOptView(pc, o, i);
    /* ⛔ label 原样留在按钮文本里（闸门靠 textContent.indexOf 找 `+2/+0` / 天降陨星）。
     *   装饰部分（卡图角标 / 身材）加 aria-hidden，并在各段之间留空格 ——
     *   否则 textContent 会拼成「结果获得 +0/+22/8」这种读屏乱码。 */
    return '<button data-idx="' + o.idx + '"' + (v.off ? ' class="off" disabled' : '') + '>' +
      (v.img ? '<span class="cp-pic" aria-hidden="true"><img src="' + v.img + '" alt="">' +
        (v.badge ? '<span class="cp-badge">' + escAttr(v.badge) + '</span>' : '') + '</span> ' : '') +
      '<span class="cp-nm" title="' + escAttr(o.label) + '">' + o.label + '</span>' +
      (v.sub ? ' <span class="cp-sub' + (v.warm ? ' warm' : '') + '">' + escAttr(v.sub) + '</span>' : '') +
      '</button>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('#cpOpts button'), function (b) {
    b.onclick = function () {
      var idx = +b.getAttribute('data-idx');
      /* ⭐ 2026-11-19 修（用户报「一重映后对局卡住」）：这里**必须走 human() 包装**。
       *   裸调 `M.humanChoice()` 只清 pending、不推进流程；而模式选择现在发生在**入栈之前**
       *   （选完才 finishCast 入栈）⇒ 栈里躺着一张没人结算的法术，主按钮永久卡在「结算中…」。
       *   `human()` 负责「重绘 + advance()」，与军营替换弹窗（#benchPick）同一套收尾。 */
      human(function () { return M.humanChoice(G, idx); }, 420);
      if (!G.pendingChoice) document.getElementById('choiceBox').classList.remove('open');
    };
  });
  box.classList.add('open');
  /* ⭐ 2026-11-26：位置按"要不要看场面"分。
   *   选目标（gd04Target）必须能看见场上单位 ⇒ 靠底，让出战场所在地带；
   *   二选一（mz14 / csPick / gd04 选模式）只看文案与数值 ⇒ 居中放大，更有决策分量。 */
  box.classList.toggle('pos-bottom', pc.type === 'gd04Target');
}
/* ============================================================================
 * 开局检索 · 选 1 位统帅（2026-10-24 用户拍板：从「系统取牌库第一张」改为玩家可选）
 *   · 候选按**统帅名**去重（同名 ×N 只出一个选项）；卡面直接复用手牌渲染 handCard()
 *   · 强制选择：没有取消/关闭；点另一张可改选
 *   · 唯一候选不走这里（renderGuide 里直接提示 + 自动提交），避免无意义弹窗
 * ========================================================================== */
function closeCmdPick() {
  // ⛔ 关闭时**整节点移除**，不是只摘 open 类：
  //   否则 #pkOk 仍然带 onclick 活在 DOM 里（面板已关），
  //   任何按 id 取按钮的驱动/闸门会反复点到它 → 空转（ui_test 曾因此跑不完）。
  var b = document.getElementById('cmdPick');
  if (b && b.parentNode) b.parentNode.removeChild(b);
  ui.cmdPick = null;
}
/* 开局两个决策面板共用的一套样式（2026-10-24：检索 + 起手换牌，视觉语言统一）
   ⚠️ 只注入一次；两个面板只留差异部分（按钮区 / 卡片尺寸）。 */
function ensurePickStyles() {
  if (document.getElementById('mufPickCss')) return;
  var st = document.createElement('style'); st.id = 'mufPickCss';
  st.textContent =
    '#cmdPick,#mullPick{display:none;position:fixed;inset:0;background:rgba(4,6,9,.86);align-items:center;justify-content:center;padding:24px}' +
    '#cmdPick{z-index:275}#mullPick{z-index:274}' +
    '#cmdPick.open,#mullPick.open{display:flex}' +
    '.pk-panel{background:linear-gradient(180deg,#10141a,#0b0e13);border:1px solid #2b323d;border-radius:12px;' +
    'padding:20px 24px 18px;text-align:center;color:#e9e4d8;max-width:820px}' +
    '.pk-panel h3{font-family:var(--serif,Georgia,serif);font-size:17px;font-weight:400;letter-spacing:.16em;color:#f0d69a;margin:0 0 7px}' +
    '.pk-panel .lead{font-size:11.5px;color:#8d8b84;margin:0 0 16px;line-height:1.75}' +
    '.pk-row{display:flex;gap:18px;justify-content:center;align-items:flex-start;margin-bottom:16px}' +
    '.pk-card{cursor:pointer;padding:7px;border-radius:12px;border:2px solid transparent;background:rgba(255,255,255,.02);' +
    'transition:border-color .12s,transform .12s,box-shadow .12s}' +
    '.pk-card:hover{transform:translateY(-3px)}' +
    '.pk-card.on{border-color:#d9b46b;box-shadow:0 0 0 1px rgba(217,180,107,.35),0 12px 28px rgba(0,0,0,.55)}' +
    '.pk-card .hc{width:170px;height:236px;margin:0}' +          /* 复用手牌卡面，只覆盖尺寸 */
    '.pk-card .pk-name{font-family:var(--serif,Georgia,serif);font-size:14.5px;color:#e8ddc4;letter-spacing:.06em;margin-top:8px;line-height:1.3}' +
    '.pk-card.on .pk-name{color:#f4dc9f}' +
    '.pk-card .pk-title{font-size:10px;color:#7d7a70;letter-spacing:.06em;margin-top:2px;line-height:1.4}' +
    '.pk-card .pk-up{font-size:10.5px;color:#8d8b84;margin-top:5px;line-height:1.5;letter-spacing:.02em}' +
    '.pk-foot{font-size:10.5px;color:#6f6d66;margin:-6px 0 12px}' +
    '.pk-ok,.pk-btn2{font:inherit;font-size:13.5px;letter-spacing:.18em;text-indent:.18em;padding:10px 30px;border-radius:8px;cursor:pointer;' +
    'transition:border-color .12s,color .12s}' +
    '.pk-ok{background:#1a1408;border:1px solid rgba(217,180,107,.55);color:#f0d69a}' +
    '.pk-ok:disabled{opacity:.38;cursor:default}' +
    '.pk-ok:not(:disabled):hover{border-color:#f0d69a;color:#fff}' +
    /* 起手换牌面板：两张并排按钮；卡片只用于"看清 + 看详情"，不做选中态 */
    '#mullPick .pk-card:hover{transform:none;border-color:rgba(217,180,107,.35)}' +
    '#mullPick .pk-card .hc{width:150px;height:208px}' +
    '.pk-btns{display:flex;gap:14px;justify-content:center}' +
    '.pk-btn2{background:#12171e;border:1px solid #3a4351;color:#dcd6c8}' +
    '.pk-btn2:hover{border-color:rgba(217,180,107,.6);color:#f0d69a}' +
    '.pk-btn2.pri{background:#1a1408;border-color:rgba(217,180,107,.55);color:#f0d69a}' +
    /* 检索面板的空态（0 个候选） */
    '.pk-empty{width:230px;height:208px;border:2px dashed #333a46;border-radius:12px;display:flex;align-items:center;' +
    'justify-content:center;color:#8d8b84;font-size:12px;letter-spacing:.06em;padding:0 26px;line-height:1.8}';
  document.head.appendChild(st);
}
function closeMullPick() {
  // 同 closeCmdPick：整节点移除，避免 #opk/#opr 关面板后还带着 onclick 被反复触发
  var b = document.getElementById('mullPick');
  if (b && b.parentNode) b.parentNode.removeChild(b);
}
/* 起手换牌面板：4 张起手牌铺开给玩家看清（机制仍是"全有或全无"，不提供逐张选择） */
function openMullPick(p) {
  ensurePickStyles();
  var box = document.getElementById('mullPick');
  if (!box) {
    box = document.createElement('div'); box.id = 'mullPick';
    box.innerHTML = '<div class="pk-panel"><h3>开局准备 · 第 1 步 / 共 2 步　—　起手换牌</h3>'
      + '<p class="lead">换牌是「全有或全无」：要么保留，要么这 4 张<b>全部回牌库重洗</b>，不能只换其中几张</p>'
      + '<div class="pk-row" id="mkRow"></div>'
      + '<div class="pk-foot">点卡可看详情 · Esc 关闭详情</div>'
      + '<div class="pk-btns"><button class="pk-btn2 pri" id="opk">保留起手</button>'
      + '<button class="pk-btn2" id="opr">全部重抽</button></div></div>';
    document.body.appendChild(box);
  }
  var hand = p.hand || [];
  document.getElementById('mkRow').innerHTML = hand.map(function (c) {
    var v = cardViewOf(c); if (!v) return '';
    // ⛔ 面板里的卡面**不能带 data-uid**：位置表铁律是"一个单位整屏只出现一次"，
    //   带 uid 会让同一张牌在手牌区与面板里各算一份（ui_test 的 uid 唯一性闸门会直接红）。
    var html = String(handCard(v, c)).replace(/\sdata-uid="[^"]*"/g, '');
    return '<div class="pk-card" data-cid="' + escAttr(c.cardId) + '">' + html + '</div>';
  }).join('');
  $$('#mkRow .pk-card').forEach(function (el) {
    el.onclick = function () { openDetail(el.getAttribute('data-cid')); };   // ⚠️ 依赖 .overlay z-index ≥ 276
  });
  var k = document.getElementById('opk'), r = document.getElementById('opr');
  k.onclick = function () { closeMullPick(); toast('<span class="tag">起手</span>已保留起手 · ' + hand.length + ' 张', 2000); human(function () { return M.humanOpening(G, 'keep'); }); };
  r.onclick = function () { closeMullPick(); toast('<span class="tag">起手</span>已全部重抽 · ' + hand.length + ' 张回牌库重洗', 2400); human(function () { return M.humanOpening(G, 'redraw'); }); };
  box.classList.add('open');
}
/* 开局检索面板（2026-10-25 用户要求：**无论有几个候选都出面版**）
   · N≥2 个不同统帅 → 点选 + 确认
   · 恰好 1 个        → 该卡默认选中，按钮直接可点（仍要玩家按一次，不偷偷替他决定）
   · 0 个             → 空态 + 「改为抽 1 张」（规则里的例外条款） */
function openCmdPick(options) {
  ensurePickStyles();
  var opts = options || [];
  var box = document.getElementById('cmdPick');
  if (!box) {
    box = document.createElement('div'); box.id = 'cmdPick';
    box.innerHTML = '<div class="pk-panel"><h3 id="pkTitle">开局准备 · 第 2 步 / 共 2 步　—　选 1 位统帅</h3>'
      + '<p class="lead" id="pkLead"></p>'
      + '<div class="pk-row" id="pkRow"></div>'
      + '<div class="pk-foot" id="pkFoot"></div>'
      + '<button class="pk-ok" id="pkOk" disabled>确认入手</button></div>';
    document.body.appendChild(box);
  }
  var p = G.players[G.human];
  var row = document.getElementById('pkRow');
  var lead = document.getElementById('pkLead');
  var foot = document.getElementById('pkFoot');
  var ok = document.getElementById('pkOk');

  if (!opts.length) {                       // 空态：牌库里没有统帅
    lead.innerHTML = '你的牌库里<b>没有可检索的统帅</b><br>按下面的按钮继续，本回合改为普通抽 1 张';
    foot.textContent = '这是规则里的例外条款（§5.3）';
    row.innerHTML = '<div class="pk-empty">牌库里没有统帅</div>';
    ok.textContent = '改为抽 1 张';
    ok.disabled = false;
    ui.cmdPick = null;
    ok.onclick = function () {
      closeCmdPick();
      toast('<span class="tag">开局检索</span>牌库无统帅 · 改为普通抽 1 张', 2400);
      human(function () { return M.humanOpening(G, 'pick', ''); });
    };
    box.classList.add('open');
    return;
  }

  lead.innerHTML = opts.length === 1
    ? '牌库里只有<b>这一位</b>统帅，按「确认入手」直接加入手牌'
    : '从你的牌库里选 1 位直接入手，替代本回合抽牌<br>其余统帅留在牌库，之后抽到可以升级';
  foot.textContent = opts.length === 1 ? '双击卡面可看详情' : '点卡选中，可再点另一张改选 · 双击卡面可看详情';

  row.innerHTML = opts.map(function (o) {
    var inst = p.deck.filter(function (c) { return c.kind === 'commander' && c.def.name === o.name; })[0];
    var face = inst ? handCard(cardViewOf(inst), inst)
      : '<div class="hc" style="width:170px;height:236px;display:flex;align-items:center;justify-content:center;font-size:12px">' + escAttr(o.name) + '</div>';
    var seg = String(o.name).split('·');
    var base = seg[0], title = seg.slice(1).join('·');
    return '<div class="pk-card' + (opts.length === 1 ? ' on' : '') + '" data-name="' + escAttr(o.name) + '"'
      + (inst ? ' data-cid="' + escAttr(inst.cardId) + '"' : '') + '>' + face
      + '<div class="pk-name">' + escAttr(base) + '</div>'
      + (title ? '<div class="pk-title">' + escAttr(title) + '</div>' : '')
      + '<div class="pk-up">' + escAttr(o.cost + ' 费 · 牌库 ' + o.count + ' 张') + '</div></div>';
  }).join('');

  $$('#pkRow .pk-card').forEach(function (el) {
    el.onclick = function () {
      ui.cmdPick = el.getAttribute('data-name');
      $$('#pkRow .pk-card').forEach(function (x) { x.classList.toggle('on', x === el); });
      if (ok) ok.disabled = false;
    };
    el.ondblclick = function () { var cid = el.getAttribute('data-cid'); if (cid) openDetail(cid); };
  });

  ok.textContent = '确认入手';
  if (opts.length === 1) { ui.cmdPick = opts[0].name; ok.disabled = false; }   // 唯一候选默认选中
  else { ui.cmdPick = null; ok.disabled = true; }
  ok.onclick = function () {
    if (!ui.cmdPick) return;
    var nm = ui.cmdPick;
    closeCmdPick();
    human(function () { return M.humanOpening(G, 'pick', nm); });
  };
  box.classList.add('open');
}

/* 教学退出/完成时清理独立提示条 */

function renderTop(a, b) {
  var t = $('.title-mini');
  if (t) t.textContent = FACNAME[a.faction] + '（你） · ' + FACNAME[b.faction] + ' 来攻';
  var pd = G.pending;
  var who = G.active === G.human ? '你' : FACNAME[b.faction];
  /* ⭐ 2026-11-24：征途结算期顶栏不该冒标准模式的「XX持令牌｜对局结束」——
   *   HUD 上方已经有 jnHud（关卡/城血/RANK），这里换成征途语境，避免两套结算口径叠在一起。 */
  if (JRN.on && G.winner !== null) {
    $('#turnPill').innerHTML = '<b>征 途</b>　本关已结算';
    return;
  }
  var tail = G.winner !== null ? '对局结束'
    : (!pd ? '结算中…' : (pd.type === 'block' ? '你分配格挡'
      : pd.type === 'attack' ? '你摆人出击'
        : pd.type === 'action' && pd.combat === 7 ? FACNAME[b.faction] + ' 的响应窗口'
          : pd.type === 'action' && pd.responding ? '响应窗口（栈非空）'
            : pd.type === 'action' && pd.combat === 2 ? '你的行动环节（战前）'
              : pd.type === 'action' ? '你的行动环节'
                : pd.type === 'opening' ? '开局' : '进行中'));
  $('#turnPill').innerHTML = '回合 ' + G.turn + ' ｜ ' + (G.token === G.human ? '<b>你持令牌</b>' : FACNAME[b.faction] + '持令牌') + ' ｜ ' + tail;
}

function renderCity(a, b) {
  var li = $('.city.left img'), ri = $('.city.right img');
  // ⛔ 找不到图时不能"什么都不做"——那会让 img 保留上一局的 src（显示成别家的城门）
  function setGate(img, f) {
    if (!img) return;
    var g = GATE[f];
    if (g) {
      img.src = g; img.style.visibility = '';
      var fx = (GATE_FX[f] || [50, 50]);
      img.style.objectPosition = fx[0] + '% ' + fx[1] + '%';
    } else {
      img.removeAttribute('src'); img.style.visibility = 'hidden';   // 宁可空着，也不显示错图
    }
  }
  setGate(li, a.faction);
  setGate(ri, b.faction);
  var lg = $('.city.left .cityname'), rg = $('.city.right .cityname');
  if (lg) { lg.textContent = FACNAME[a.faction]; lg.className = 'cityname ' + fac(a.faction); }
  if (rg) { rg.textContent = FACNAME[b.faction]; rg.className = 'cityname ' + fac(b.faction); }
  var lh = $('.city.left .ghp'), rh = $('.city.right .ghp');
  if (lh) lh.className = 'ghp ' + fac(a.faction);
  if (rh) rh.className = 'ghp ' + fac(b.faction);
  var lim = $('.city.left .ghp b'), rim = $('.city.right .ghp b');
  // ⭐ 显示层钳制：damageCity 本身不减到负也不封顶（-5 / 超上限都会透传上来），数字不能吓人也不能说谎
  if (lim) lim.textContent = Math.max(0, Math.min(a.maxCityHp || 999, a.cityHp));
  if (rim) rim.textContent = Math.max(0, Math.min(b.maxCityHp || 999, b.cityHp));
  var lmax = $('.city.left .hp-line span'), rmax = $('.city.right .hp-line span');
  if (lmax) lmax.textContent = '/ ' + a.maxCityHp;
  if (rmax) rmax.textContent = '/ ' + b.maxCityHp;
  // ⭐ 血条按真实比例（骨架 CSS 把填充写死 100%，此前无人更新 ⇒ 6/25 也显示满格）
  var lbar = $('.city.left .ghp i'), rbar = $('.city.right .ghp i');
  var pct = function (pl) { return Math.max(0, Math.min(100, pl.cityHp / Math.max(1, pl.maxCityHp) * 100)).toFixed(1) + '%'; };
  if (lbar) lbar.style.setProperty('--citypct', pct(a));
  if (rbar) rbar.style.setProperty('--citypct', pct(b));
  var lt = $('#myTally'), rt = $('#foeTally');
  if (lt) lt.className = 'tally ' + fac(a.faction) + (G.token === a.idx ? ' on' : '');
  if (rt) rt.className = 'tally ' + fac(b.faction) + (G.token === b.idx ? ' on' : '');
}

function renderPips(p) {
  var cap = Math.max(1, p.energyCap || 0);
  // ⛔ 原写法 Array.prototype.map.call(new Array(cap), …) 是**稀疏数组**：map 会跳过空槽，
  //    join('') 恒为 ''⇒ 这排圆点从来没画出来过（实测 4/6 时 #pips i 数量 = 0）。
  var dots = [];
  for (var i = 0; i < cap; i++) dots.push('<i class="' + (i < p.energy ? 'on' : '') + '"></i>');
  $('#pips').innerHTML = dots.join('');
  var mb = $('.managem b');
  if (mb) mb.textContent = p.energy + '/' + p.energyCap;
  // ⭐ #06：title 由这里统一写（静态标记里那句「3 / 6」已删，避免悬停看到假数据）
  var box = document.getElementById('manaBox');
  if (box) box.title = '本回合可用费用：' + p.energy + ' / ' + p.energyCap + '（每回合 +1，上限 ' + RN.ECAP + '）';
}
/* 费用不足：资源区红闪一下（#06 —— 拒绝必须发生在"看得见资源的地方"） */
function flashManaShort() {
  var box = document.getElementById('manaBox');
  if (!box) return;
  box.classList.remove('short');
  void box.offsetWidth;                 // 强制回流，让动画能重放
  box.classList.add('short');
  clearTimeout(flashManaShort._t);
  flashManaShort._t = setTimeout(function () { box.classList.remove('short'); }, 700);
}

/* 五轨：左半＝我方 field / 右半＝敌方 field；来袭者按战场下标定轨 */
/* ⭐ 草稿态只在"它所属的那个窗口"里有效（2026-10-15 修"打完一场战场还显示着已回营单位"）
 *   为什么不能直接在 human() 里清：拍 3 摆人期间还可以打【瞬发】法术，那不是"提交"，
 *   清掉会把玩家刚排好的轨位全丢掉。所以判据是**窗口**，不是"有没有动作"。
 *   ⚠️ 这里是**唯一判据源**：`syncDrafts`（状态卫生）与 `renderLanes`（渲染卫生）都读它 ——
 *      这样反证器只要打断这一个函数，两处防护会一起失效、残影就能复现。 */
function draftActive(kind) {
  var t = G && G.pending ? G.pending.type : null;
  return t === kind;
}
function syncDrafts() {
  if (!draftActive('attack') && ui.attackers && Object.keys(ui.attackers).length) ui.attackers = {};
  if (!draftActive('block') && ui.pairs && Object.keys(ui.pairs).length) ui.pairs = {};
}

/* ⭐⭐⭐ 位置表（2026-10-15）：**一个单位在整屏上只有一个位置**
 *   铁律（用户裁决，与所有卡牌游戏一致）：**单位在战场，就不在军营；在军营，就不在战场**。
 *   唯一真源 = 引擎的 `bench[]` / `field[]`。草稿（拍 3 已安排上阵 / 拍 5 已配对格挡）
 *   **只把它的位置"提前"到目标轨**（打 `ghost` 视觉态），**不是**"军营再画一份"。
 *   ⇒ 两个渲染器一律**只按这张表画** ⇒ "重复显示"与"残影"在结构上不可能发生。
 *   （修前：`renderBench` 照常画军营 + `renderLanes` 另画一张预览 = 同一张卡出现两次。）
 */
function layout() {
  var a = me(), b = op();
  var L = { myBench: {}, foeBench: {}, myField: {}, foeField: {}, ghost: {}, ghostFoe: {} };
  // ⭐ 2026-10-16：按 **数组真值**（benchSlotOf）取格位，不信 `u.benchSlot` 字段（可能过期）
  M.benchUnits(a).forEach(function (u) { var s = M.benchSlotOf(a, u); if (s >= 0) L.myBench[s] = u; });
  M.benchUnits(b).forEach(function (u) { var s = M.benchSlotOf(b, u); if (s >= 0) L.foeBench[s] = u; });
  M.fieldUnits(a).forEach(function (u) { var s = M.fieldSlotOf(a, u); if (s >= 0) L.myField[s] = u; });
  M.fieldUnits(b).forEach(function (u) { var s = M.fieldSlotOf(b, u); if (s >= 0) L.foeField[s] = u; });
  function lift(u, lane) {                       // 把我的单位从军营"搬"到某条轨（唯一位置）
    var bs = M.benchSlotOf(a, u);
    if (bs >= 0 && L.myBench[bs] === u) delete L.myBench[bs];
    if (lane >= 0 && lane < RN.FIELD && L.myField[lane] == null) { L.myField[lane] = u; L.ghost[lane] = true; }
    else if (bs >= 0) L.myBench[bs] = u;         // 轨位被占 → 退回军营（绝不凭空消失）
  }
  if (draftActive('attack')) {
    Object.keys(ui.attackers || {}).forEach(function (k) {
      var u = findU(a, parseInt(k, 10));
      if (u) lift(u, ui.attackers[k]);
    });
  }
  /* ⭐ 2026-11-20（用户要求）：决斗指定的单位**立刻站到战场上**，不等「确认出击」。
   *   位置：我方攻击者所在轨的**敌方一侧** —— 这正是拍 6 引擎 `commitBlock` 会把它 `moveZone` 过去的地方，
   *   所以草稿预览 = 终态的提前显示，确认出击后不会"跳位置"。
   *   仍遵守位置表铁律：从对面军营/战场**移走**再放进来（同一张卡全屏只出现一次）。 */
  if (draftActive('attack')) {
    Object.keys(ui.challenges || {}).forEach(function (k) {
      var att = parseInt(k, 10), lane = (ui.attackers || {})[att];
      if (lane == null) return;
      var fu = findU(b, ui.challenges[k]); if (!fu) return;
      var fbs = M.benchSlotOf(b, fu); if (fbs >= 0 && L.foeBench[fbs] === fu) delete L.foeBench[fbs];
      var ffs = M.fieldSlotOf(b, fu); if (ffs >= 0 && L.foeField[ffs] === fu) delete L.foeField[ffs];
      /* ⭐ 2026-11-21（裁决 B）：草稿必须与引擎**同一个语义** —— 对位格被占时**占位者让位**
       *   （旧版这里是"退回军营"，与引擎的"挤到第一个空位"不一致 ⇒ 确认后卡片跳位置）。 */
      if (lane >= 0 && lane < RN.FIELD) {
        var occ = L.foeField[lane];
        if (occ && occ !== fu) {
          if (ffs >= 0) L.foeField[ffs] = occ;             // 占位者回格挡者原来的战场格
          else if (fbs >= 0) L.foeBench[fbs] = occ;        // 否则回它原来的军营格
        }
        L.foeField[lane] = fu; L.ghostFoe[lane] = true;
      } else if (fbs >= 0) L.foeBench[fbs] = fu;           // 没有任何空轨可站 → 回军营（保留）
    });
  }
  if (draftActive('block')) {
    Object.keys(ui.pairs || {}).forEach(function (k) {
      if (!ui.pairs[k]) return;
      var bu = findU(a, ui.pairs[k]), au = findU(b, parseInt(k, 10));
      if (!bu || !au) return;
      var lane = M.fieldSlotOf(b, au); if (lane < 0) return;
      lift(bu, lane);
    });
  }
  return L;
}

function renderLanes(a, b) {
  var cb = G.combat, pd = G.pending ? G.pending.type : null, L = layout();
  var atkOf = {}, blkOf = {};
  if (cb) {
    (cb.attackers || []).forEach(function (u) { atkOf[u.uid] = true; });
    (cb.pairs || []).forEach(function (pr) { if (pr.blockerUid) blkOf[pr.attackerUid] = pr.blockerUid; });
  }
  var draftBlk = {};
  Object.keys(ui.pairs || {}).forEach(function (k) { if (ui.pairs[k]) draftBlk[k] = ui.pairs[k]; });
  var draftBlockerOf = {};
  Object.keys(draftBlk).forEach(function (k) { draftBlockerOf[draftBlk[k]] = true; });

  $$('.lane').forEach(function (l) {
    l.querySelectorAll('.slotm,.collide,.threat-arrow').forEach(function (e) { e.remove(); });
    l.className = 'lane';
  });
  for (var i = 0; i < RN.FIELD; i++) {
    var el = $('.lane[data-lane="' + (i + 1) + '"]');
    if (!el) continue;
    var foe = L.foeField[i], my = L.myField[i], isGhost = !!L.ghost[i];
    if (foe) {
      var isAtk = !!atkOf[foe.uid];
      var blkUid = draftBlk[foe.uid] || blkOf[foe.uid];
      var pair = (isAtk || draftBlk[foe.uid]) ? (blkUid ? 'blocked' : 'city') : null;
      var d1 = document.createElement('div');
      d1.className = 'slotm foe';
      d1.innerHTML = ccCard(unitViewOf(foe), { ord: isAtk ? (i + 1) : null, pair: pair });
      el.appendChild(d1);
      if (ui.pickAtk === foe.uid) d1.querySelector('.cc').classList.add('targetable');
      var isChalGhost = !!L.ghostFoe[i];
      if (isChalGhost) { var cg = d1.querySelector('.cc'); cg.classList.add('ghost', 'chal'); }
      (function (u, node, laneIdx, chalGhost, chalAtt) {
        node.onclick = function (e) {
          e.stopPropagation();
          if (chalGhost) { cancelChallenge(chalAtt); return; }   // 点它 = 取消这次决斗指定
          onFoeClick(u);
        };
        node.ondragover = function (e) { if (e.preventDefault) e.preventDefault(); };
        node.ondrop = function (e) { if (e.preventDefault) e.preventDefault(); e.stopPropagation(); onLaneDrop(laneIdx); };
        if (chalGhost) {                                     // 拖它 = 换到别的挑战者 / 拖离 = 取消
          node.draggable = true;
          node.ondragstart = function (e) { ui.dragChal = u.uid; ui.dragChalFrom = chalAtt; if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'chal'); } };
          node.ondragend = function () { ui.dragChal = null; ui.dragChalFrom = null; };
          return;
        }
        if (chalPick() != null) {                            // ⭐ 决斗拖拽：敌方单位可拖入我方战场
          node.draggable = true;
          node.ondragstart = function (e) { ui.dragFoe = u.uid; if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'foe'); } };
          node.ondragend = function () { ui.dragFoe = null; };
        }
      })(foe, d1.querySelector('.cc'), i, isChalGhost, (function () {
        var hit = null;
        Object.keys(ui.challenges || {}).forEach(function (k) { if (ui.challenges[k] === foe.uid) hit = parseInt(k, 10); });
        return hit;
      })());
    }
    if (my) {
      var p2 = null;
      if (cb && cb.def === a) {
        for (var k = 0; k < (cb.pairs || []).length; k++) if (cb.pairs[k].blockerUid === my.uid) p2 = 'mine';
      }
      if (isGhost && draftBlockerOf[my.uid]) p2 = 'mine';
      var d2 = document.createElement('div');
      d2.className = 'slotm mine';
      d2.innerHTML = ccCard(unitViewOf(my), { pair: p2 });
      el.appendChild(d2);
      var c2 = d2.querySelector('.cc');
      if (isGhost) { c2.classList.add('ghost'); c2.classList.add('buffed'); }
      if (ui.sel && ui.sel.uid === my.uid) c2.classList.add('targetable');
      (function (u, node, ghost, isBlk) {
        node.onclick = function (e) {
          e.stopPropagation();
          if (ghost && isBlk) { unpairBlocker(u.uid); return; }      // 点草稿格挡者 = 取消这次格挡
          onMyUnitClick(u);
        };
        if (ghost) {                                                 // 草稿仍可拖：换轨 / 换来袭者
          if (!tutAllow('pair') && !tutAllow('lane')) { node.draggable = false; } else node.draggable = true;
          node.ondragstart = function (e) {
            ui.drag = u.uid; ui.sel = null;
            if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'unit'); }
            highlightDropZones();
          };
          node.ondragend = function () { ui.drag = null; clearDropZones(); render(); };
        }
      })(my, c2, isGhost, draftBlockerOf[my.uid]);
      if (p2) { var cl = document.createElement('div'); cl.className = 'collide'; el.appendChild(cl); el.classList.add('blocked'); }
    }
    if (!my && foe && atkOf[foe.uid] && !(draftBlk[foe.uid] || blkOf[foe.uid]) && pd === 'block') {
      var ar = document.createElement('div'); ar.className = 'threat-arrow'; el.appendChild(ar);
      el.classList.add('threat');
    }
    // ⭐ 状态光（2026-10-16，对标 Marvel Snap「用发光边框表示这一区谁领先」）
    //    只有一方在场 ⇒ 谁的刀会落在谁的城上，一眼可读；双方在场 ⇒ 交锋中（交给 collide/ribbon 表达）
    if (my && !foe) el.classList.add('lead-mine');
    else if (!my && foe) el.classList.add('lead-foe');
    if (pd === 'block' && (ui.sel || ui.drag)) el.classList.add('dropok');
    if (pd === 'attack' && (ui.sel || ui.drag)) el.classList.add('dropok');
    (function (laneIdx) {
      el.onclick = function () {
        if (!tutAllow('lane') && !tutAllow('pair')) { tutDeny(); return; }
        onLaneClick(laneIdx);
      };
      el.ondragover = function (e) { if (e.preventDefault) e.preventDefault(); };
      el.ondrop = function (e) {
        if (e.preventDefault) e.preventDefault(); e.stopPropagation();
        if (!tutAllow('lane') && !tutAllow('pair')) { tutDeny(); return; }
        onLaneDrop(laneIdx);
      };
    })(i);
  }
}

/* 轨道 / 军营格的点击与落点（三种等价路径：拖拽 · 点选 · 目标高亮） */
/* 选格位期间点到"非法位置"的统一回声：抖动 + 一句人话（S2-08） */
function shakeEl(el) {
  if (!el) return;
  el.classList.remove('shake'); void el.offsetWidth; el.classList.add('shake');
  setTimeout(function () { el.classList.remove('shake'); }, 380);
}
function denyPlacement(lane) {
  // ⚠️ onLaneClick/onLaneDrop 收到的是**轨道索引**（不是元素），这里统一解析
  var el = (typeof lane === 'number') ? $('.lane[data-lane="' + (lane + 1) + '"]') : lane;
  shakeEl(el);
  toast('<span class="tag">这里不能放</span>单位只能放进军营（最左 / 最右两列的空格）', 2400);
}
function onLaneClick(lane) {
  var pd = G.pending; if (!pd) return;
  // ⭐ 2026-10-25 S2-08：选格位期间点到轨道 = 明确说"这里不能放"（原来完全静默，玩家以为坏了）
  if (ui.placeUnit) { denyPlacement(lane); return; }
  if (pd.type === 'attack') {
    if (ui.sel) setAttackLane(ui.sel.uid, lane);
    else if (ui.attackers && Object.keys(ui.attackers).some(function (k) { return ui.attackers[k] === lane; })) {
      Object.keys(ui.attackers).forEach(function (k) { if (ui.attackers[k] === lane) delete ui.attackers[k]; });
      render();
    }
    return;
  }
  if (pd.type === 'block') {
    var foe = op().field[lane];
    if (!foe) { toast('<span class="tag">这一轨没有来袭者</span>', 1600); return; }
    if (ui.sel) { pairBlock(foe.uid, ui.sel.uid); ui.sel = null; render(); }
    else { ui.pickAtk = (ui.pickAtk === foe.uid) ? null : foe.uid; render(); }
  }
}
function onLaneDrop(lane) {
  var pd = G.pending; if (!pd) return;
  if (ui.dragChal != null) {                             // ⭐ 拖着"已被指定来挡"的单位
    var cf = ui.dragChal, from = ui.dragChalFrom; ui.dragChal = null; ui.dragChalFrom = null;
    var att = null;
    Object.keys(ui.attackers || {}).forEach(function (k) { if (ui.attackers[k] === lane) att = +k; });
    var au = (att != null) ? w2unit(att) : null;
    if (att != null && att !== from && au && M.hasKw(au, '决斗')) {
      if (from != null) delete ui.challenges[from];
      designateChallenge(cf, att);                       // 换到另一只挑战者
    } else {
      cancelChallenge(from);                             // 落到别处 / 落回原位 = 取消
    }
    return;
  }
  if (ui.dragFoe != null) {                              // ⭐ 决斗拖拽落点：敌方单位落到**某个具体挑战者**身上
    var fu = ui.dragFoe; ui.dragFoe = null;
    /* LoR「Challenger」口径：拖拽要落到**那只挑战者**上，而不是"我方战场任意位置"。
     * ⇒ 取这一轨的攻击者当挑战者；这一轨没有【决斗】单位就说明玩家放错了地方。 */
    var attUid = null;
    Object.keys(ui.attackers || {}).forEach(function (k) { if (ui.attackers[k] === lane) attUid = +k; });
    if (attUid == null) { toast('<span class="tag">决斗</span>把它拖到【决斗】单位身上（不是空轨）', 2400); return; }
    designateChallenge(fu, attUid);
    return;
  }
  if (ui.placeUnit && !ui.drag) { denyPlacement(lane); return; }
  var uid = ui.drag;
  if (uid != null) {
    ui.drag = null;
    if (pd.type === 'attack') { setAttackLane(uid, lane); return; }
    if (pd.type === 'block') {
      var foe = op().field[lane];
      if (foe) { pairBlock(foe.uid, uid); render(); }
      else toast('<span class="tag">这一轨没有来袭者</span>', 1600);
      return;
    }
  }
  if (ui.sel) { onLaneClick(lane); return; }
  render();
}

function renderBench(el, p, isMine) {
  if (!el) return;
  var mineBench = (el.id === 'myBench');
  var L = layout();
  var tbl = mineBench ? L.myBench : L.foeBench;        // ⭐ 只按位置表画
  var niches = el.querySelectorAll('.niche');
  for (var i = 0; i < niches.length; i++) {
    var nEl = niches[i];
    nEl.innerHTML = '';
    nEl.classList.remove('dropok', 'arrive-slot');
    if (mineBench) {
      nEl.classList.add('niche-slot');                 // 让"这一格"可被点/接落点
      if (ui.placeUnit || ui.drag) nEl.classList.add('dropok');
      if (ui.sel && ui.sel.benchSlot === i) nEl.classList.add('dropok');
    }
    // ⭐ 被草稿"搬"上战场的单位**不会再出现军营里**（原来这里画的是 p.bench[i]，才会两地重复）
    var u = tbl[i];
    if (u) {
      nEl.innerHTML = ccCard(unitViewOf(u), {});
      if (u.isCommander) {                                    // ⭐ 统帅：升级条件与进度（按**这只单位**取，不能取全局）
        // ⚠️ 2026-10-19 修：`M.cmdUpgrade()` 多统帅改造后返回**数组**，这里还按对象读 ⇒ 进度条会显示 undefined
        var up = (M.upgradeInfo && G) ? M.upgradeInfo(G, p, u) : null;
        if (up) {
          var bar = document.createElement('div');
          bar.className = 'cmdprog' + (up.ok ? ' ok' : '');
          bar.innerHTML = '<span>Lv' + up.next + '：' + escAttr(up.text) + '</span><b>' + escAttr(up.prog) + '</b>';
          nEl.appendChild(bar);
        }
      }
      if (!mineBench && chalPick() != null) {                 // ⭐ 决斗拖拽：敌方军营单位也可拖
        var fcard = nEl.querySelector('.cc');
        if (fcard) {
          fcard.draggable = true;
          /* ⛔ 2026-11-20 修（用户报「有决斗单位也拖不动」）：这里必须用 IIFE 捕获 `u`。
           *   `u` 是 `for` 里的 `var`（函数作用域）——回调执行时它已经是**循环结束后**的值
           *   （多数情况是 null）⇒ `u.uid` 抛 TypeError，dragstart 直接中断，浏览器连拖影都不给。
           *   上面「我方军营」那条早就用 `(function(uu){...})(u)` 包住了，这条漏了。 */
          (function (uu) {
            fcard.ondragstart = function (e) { ui.dragFoe = uu.uid; if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'foe'); } };
            fcard.ondragend = function () { ui.dragFoe = null; };
          })(u);
        }
      }
      if (mineBench) {
        var card = nEl.querySelector('.cc');
        if (!card) continue;
        card.draggable = true;                          // ⭐ 可拖（进攻/格挡/换格都从军营起手）
        if (ui.attackers[u.uid] != null) card.classList.add('buffed');
        (function (uu) {
          card.onclick = function (e) { e.stopPropagation(); onMyUnitClick(uu); };
          card.ondragstart = function (e) {
            ui.drag = uu.uid; ui.sel = null;
            if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'move'; e.dataTransfer.setData('text/plain', 'unit'); }
            highlightDropZones();            // ⚠️ 拖拽期间**不 render()**（重绘会重建被拖元素 → 拖动中断）
          };
          card.ondragend = function () { ui.drag = null; clearDropZones(); render(); };
        })(u);
      }
    }
    if (mineBench) {
      (function (slot, node) {
        node.onclick = function () { onBenchSlotClick(slot); };
        node.ondragover = function (e) { if (e.preventDefault) e.preventDefault(); node.classList.add('dropok'); };
        node.ondragleave = function () { if (!ui.placeUnit && !ui.drag) node.classList.remove('dropok'); };
        node.ondrop = function (e) { if (e.preventDefault) e.preventDefault(); e.stopPropagation(); onBenchDrop(slot); };
      })(i, nEl);
    }
  }
  var cap = el.querySelector('.cap');
  if (cap) cap.textContent = '军 营 ' + M.benchCount(p) + '/' + RN.BENCH;
}

/* 军营格位的点击 / 落点：落牌（选格位）· 换格（拖或点选） */
function onBenchSlotClick(slot) {
  if (ui.placeUnit) { placeUnitAt(slot); return; }
  if (ui.sel && ui.sel.benchSlot != null) { moveBenchTo(ui.sel.uid, slot); return; }
}
function onBenchDrop(slot) {
  if (ui.placeUnit) { placeUnitAt(slot); return; }
  if (ui.drag != null) {
    var uid = ui.drag; ui.drag = null;
    // ⭐ 拍 5：把已配对的格挡者拖回军营 = **取消这次格挡**（用户实测反馈：原来"放上去就撤不下来"）
    if (draftActive('block') && isDraftBlocker(uid)) { unpairBlocker(uid); return; }
    // 拍 3：把已安排上阵的单位拖回军营 = **取消上阵**（引擎里它本来就没离开军营，格位无需改）
    if (draftActive('attack') && ui.attackers[uid] != null) { delete ui.attackers[uid]; render(); return; }
    moveBenchTo(uid, slot); return;
  }
  if (ui.sel && ui.sel.benchSlot != null) moveBenchTo(ui.sel.uid, slot);
}
/* 这个单位是不是"已经排上去的格挡者"（草稿态） */
function isDraftBlocker(uid) {
  var hit = false;
  Object.keys(ui.pairs || {}).forEach(function (k) { if (ui.pairs[k] === uid) hit = true; });
  return hit;
}
/* 点草稿格挡者 = 取消这次格挡配对 */
function unpairBlocker(uid) {
  Object.keys(ui.pairs || {}).forEach(function (k) { if (ui.pairs[k] === uid) delete ui.pairs[k]; });
  render();
}
function placeUnitAt(slot) {
  if (ui.placeUnit && !tutAllow('play', ui.placeUnit.cardId)) { tutDeny(); return; }
  var c = ui.placeUnit; ui.placeUnit = null;
  // ⭐ 裁决 1：军营满时主动打出单位 → 弹「7 选 1」让玩家决定替换谁
  if (needBenchPick(c)) { openBenchPick(c, slot); return; }
  captureFly(c.uid);
  human(function () { return M.humanPlay(G, c.uid, [], slot); }, 450);
}
// 这张牌打出会不会需要先选"替换谁"（只有单位/新上场的统帅才会占格；同名统帅=升级，不占格）
function needBenchPick(c) {
  if (!G) return false;
  var p = me(), d = defOf(c);
  if (!d) return false;
  if (d.type === '统帅' || (d.levels && d.levels[0])) {
    // 同名统帅已上场 = 升级，不占格（引擎没导出 cmdUnit，用 cmdLv 判断）
    if (M.cmdLv && M.cmdLv(p, c.cardId) > 0) return false;
  }
  if (d.type !== '单位' && !(d.levels && d.levels[0])) return false;
  return M.benchCount(p) >= 7;
}
function benchPickEnsure() {
  if (document.getElementById('benchPick')) return;
  var st = document.createElement('style'); st.id = 'mufBenchCss';
  st.textContent =
    '#benchPick{display:none;position:fixed;inset:0;z-index:260;background:rgba(4,6,9,.82);' +
    'align-items:center;justify-content:center;padding:24px}' +
    '#benchPick.open{display:flex}' +
    '.bp-panel{width:100%;max-width:760px;background:linear-gradient(180deg,#10141a,#0b0e13);' +
    'border:1px solid #262d38;border-radius:10px;padding:18px 20px;color:#e9e4d8}' +
    '.bp-panel h3{font-family:var(--serif,Georgia,serif);font-size:16px;font-weight:400;letter-spacing:.16em;' +
    'color:#f0d69a;margin:0 0 4px}' +
    '.bp-panel .lead{font-size:11.5px;color:#8d8b84;margin:0 0 14px}' +
    '.bp-grid{display:grid;grid-template-columns:repeat(4,1fr);gap:9px}' +
    '.bp-item{background:none;border:none;padding:0;cursor:pointer;text-align:left;color:inherit}' +
    '.bp-item:hover .cc{outline:1px solid #d9b46b;outline-offset:2px}' +
    '.bp-foot{display:flex;justify-content:flex-end;margin-top:14px}';
  document.head.appendChild(st);
  var el = document.createElement('div'); el.id = 'benchPick';
  el.innerHTML = '<div class="bp-panel"><h3>军营已满 · 选择替换谁</h3>' +
    '<p class="lead">你要打出的单位需要 1 个军营位。点一张卡替换掉它；被替换的单位直接消失（不进弃牌堆）。</p>' +
    '<div class="bp-grid" id="bpGrid"></div>' +
    '<div class="bp-foot"><button class="ed-btn" id="bpCancel">取消出牌</button></div></div>';
  document.body.appendChild(el);
  document.getElementById('bpCancel').onclick = function () {
    document.getElementById('benchPick').classList.remove('open');
    ui.placeUnit = null; render();
  };
}
function openBenchPick(c, slot) {
  benchPickEnsure();
  var p = me(), us = M.benchUnits(p);
  document.getElementById('bpGrid').innerHTML = us.map(function (u) {
    return '<button class="bp-item" data-uid="' + u.uid + '">' + ccCard(unitViewOf(u), {}) + '</button>';
  }).join('');
  Array.prototype.forEach.call(document.querySelectorAll('#bpGrid .bp-item'), function (b) {
    b.onclick = function () {
      var uid = +b.getAttribute('data-uid');
      document.getElementById('benchPick').classList.remove('open');
      captureFly(c.uid);
      human(function () { return M.humanPlay(G, c.uid, [], slot, { replaceUid: uid }); }, 450);
    };
  });
  document.getElementById('benchPick').classList.add('open');
}
function moveBenchTo(uid, slot) {
  human(function () { return M.humanReorderBench(G, uid, slot); });
}
/* 拍 3：把某个军营单位安排到第 `lane` 轨（轨位 = 序位） */
function setAttackLane(uid, lane) {
  Object.keys(ui.attackers).forEach(function (k) {
    if (ui.attackers[k] === lane && parseInt(k, 10) !== uid) delete ui.attackers[k];
  });
  ui.attackers[uid] = lane;
  ui.sel = null;
  render();
}
function nextFreeLane() {
  for (var i = 0; i < RN.FIELD; i++) {
    var used = Object.keys(ui.attackers).some(function (k) { return ui.attackers[k] === i; });
    if (!used) return i;
  }
  return -1;
}
/* ⚠️ 拖拽期间只动 class、绝不 render()：重绘会把被拖的元素换掉 → 拖动直接中断
 *   （这条是 2026-10-12 在旧 demo 上用真浏览器踩出来的） */
function highlightDropZones() {
  var pd = G.pending;
  $$('#myBench .niche').forEach(function (n) { n.classList.add('dropok'); });
  if (pd && (pd.type === 'attack' || pd.type === 'block')) {
    $$('.lane').forEach(function (l) { l.classList.add('dropok'); });
  }
}
function clearDropZones() {
  $$('.niche, .lane').forEach(function (n) { n.classList.remove('dropok'); });
}

/* ⭐ 2026-11-20 去网页味 A2：抽牌飞入用的手牌 uid 快照。
 *   ⚠️ 首帧（newGame 起手）不播动画——只在"游戏进行中新增的牌"才飞入。
 *   _lastHandUids === null 表示还没建立过快照（首帧跳过）。 */
var _lastHandUids = null;
function renderHand(p) {
  var h = p.hand || [];
  var handUids = h.map(function (c) { return c.uid; });
  var hadSnapshot = _lastHandUids !== null;
  var oldSet = {};
  (_lastHandUids || []).forEach(function (u) { oldSet[u] = true; });
  _lastHandUids = handUids.slice();
  $('#hand').innerHTML = h.map(function (c) {
    var v = cardViewOf(c); if (!v) return '';
    v.uid = c.uid;
    return handCard(v, c);
  }).join('');
  // ⚠️ 必须在这里绑事件：手牌是每次 render 重建的，绑定不能放在 bindUi（一次性）
  $$('#hand .hc').forEach(function (el) {
    var uid = parseInt(el.getAttribute('data-uid'), 10);
    var inst = h.filter(function (x) { return x.uid === uid; })[0];
    if (!inst) return;
    /* ⭐ A2：新出现的牌（非首帧、非降级）播飞入动画。
     *   只加 class，不动 DOM 结构、不重建 —— 与 U55（演出期不重建 DOM）无冲突。 */
    if (hadSnapshot && !oldSet[uid]) {
      var rm = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
      if (!rm) {
        el.classList.add('drawin');
        setTimeout(function () { el.classList.remove('drawin'); }, 340);
      }
    }
    el.onclick = function () { onHandClick(inst); };
    var d = defOf(inst);
    if (d && (d.type === '单位' || (d.levels && d.levels[0]))) {   // ⭐ 统帅同样可拖（统帅数据无 type 字段）
      el.draggable = true;
      el.ondragstart = function (e) {
        if (!tutAllow('play', inst.cardId)) { if (e.preventDefault) e.preventDefault(); tutDeny(); return; }
        ui.placeUnit = inst;
        if (e.dataTransfer) { e.dataTransfer.effectAllowed = 'copy'; e.dataTransfer.setData('text/plain', 'handUnit'); }
        highlightDropZones();                           // ⚠️ 不 render()
      };
      el.ondragend = function () { ui.placeUnit = null; clearDropZones(); render(); };
    }
  });
  var n = h.length;
  var di = $('#deckInfo');
  if (di) {
    var o = op();
    di.textContent = '我方 牌库 ' + p.deck.length + ' · 弃 ' + p.discard.length
      + ' ｜ 敌方 手牌 ' + (o ? o.hand.length : 0) + ' · 牌库 ' + (o ? o.deck.length : 0)
      + ' · 弃 ' + (o ? o.discard.length : 0);
  }
}

function renderArm(p) {
  /* ⭐ 2026-11-16（用户报的 BUG）：征途**不启用军备值**（规格书 §3／§11），整根军备柱都不该出现。
     以前只是 `p.supply` 每回合被清零，柱子上照样写「军备值 0 / N」+ 三张买不起的牌
     ⇒ 玩家读到的不是"这个模式没有军备"，而是"有军备但我点不动"。
     ⛔ 不要改成"灰条 + 本模式不启用"的占位文案：那是拿加字补结构的洞。 */
  var dock = document.getElementById('armdock');
  if (typeof JRN !== 'undefined' && JRN.on) {
    if (dock) { dock.style.display = 'none'; dock.innerHTML = ''; }
    return;
  }
  if (dock) dock.style.display = '';
  var arms = D.armaments.filter(function (x) { return x.faction_code === p.faction; });
  arms.sort(function (x, y) { return x.tier - y.tier; });
  var html = '<div class="cap"><span>军备值</span><b>' + p.supply + ' / ' + RN.SUPPLY_CAP + '</b></div><div class="armcards">';
  /* ⭐ 2026-11-28（用户报：拍3 摆人 / 拍5 格挡时军备坞三档全灰）：
   *   旧判据 `pending.type === 'action'` 只认行动段，把整个战斗七拍的军备都挡在门外，
   *   但规则 §6.2 写明「军备法术与同速常规牌完全一致（同步可在战斗阶段打）」，
   *   引擎 whyNot(armInst) 在拍3/拍5 我方行动权下也返回 null。
   *   ⇒ 改为与手牌同一条判据链（active + pending + M.whyNot），不再自造第二套门禁。
   *   ⛔ 保留 `G.active === G.human`——非行动方仍灰（引擎 whyNot='turn'），与手牌同口径。 */
  var canAct = G && G.pending && G.pending.type !== 'opening' && G.active === G.human;
  html += arms.map(function (a) {
    var used = !!(p.armUsedTurn && p.armUsedTurn[a.tier]);      // ⭐ 每档每回合 1 次（仍用于「已用」标记）
    var ai = canAct ? M.armInst(p, a.tier) : null;
    var why = canAct ? (ai ? M.whyNot(G, p, ai) : 'other') : 'turn';
    var ok = why === null;
    var art = armArt(a);
    // ⭐ 2026-10-21（B3）：单位类军备的身材写在 effect 字段（"0/2"），
    //    旧版把 "0/2" 当效果文本打印、且底部没有身材位 ⇒ 现在按常规单位牌显示。
    var isU = a.type === '单位';
    var mm = /(\d+)\s*\/\s*(\d+)/.exec(a.effect || '');
    var av = { type: isU ? '单位' : '法术', atk: (isU && mm) ? +mm[1] : 0, hp: (isU && mm) ? +mm[2] : 0, speed: speedLabel(a.spell_speed) };
    var effTxt = isU ? '' : (a.effect || '');
    return '<button class="armcard" ' + (ok ? '' : 'disabled') + ' data-arm="' + a.tier + '" title="'
      + escAttr(a.name + '：' + a.effect) + '"><div class="hcc ' + p.faction.toLowerCase() + '">'
      + '<span class="costgem"><b>' + a.supply_cost + '</b></span>'
      + '<span class="armtag" title="不占手牌、用后不进弃牌堆；每个档位每回合限用 1 次">' + (used ? '已用' : '∞') + '</span>'
      + '<div class="ha">' + art + (used ? '<span class="armusedmark">本回合已用</span>' : '') + '</div>'
      + '<div class="hnm">' + escAttr(a.name) + '</div>'
      + (effTxt ? '<div class="heff">' + escAttr(effTxt) + '</div>' : '')
      + foot3(av)
      + '</div></button>';
  }).join('');
  html += '</div>';
  $('#armdock').innerHTML = html;
  $$('#armdock .armcard').forEach(function (btn) {
    btn.onclick = function () {
      if (!tutAllow('arm')) { tutDeny(); return; }
      if (btn.disabled) {
        var tier0 = +btn.getAttribute('data-arm');
        var inst0 = M.armInst(me(), tier0);
        var why0 = (G.active !== G.human) ? 'turn' : (inst0 ? M.whyNot(G, me(), inst0) : 'other');
        whyNotToast(inst0, why0); return;
      }
      var p2 = me(); if (!p2) return;
      var tier = +btn.getAttribute('data-arm');
      var tid = 'ARM ' + p2.faction + '-' + tier;           // ⛔ 引擎键带空格（'ARM SD-3'）
      if (M.needTargets(tid)) {                             // ⭐ 需要目标的军备：进选目标（否则会"无效结算"）
        var cands = M.groups(G, p2, tid);
        if (!cands || !cands.length) { toast('<span class="tag">目标不足</span>这件军备现在没有合法目标', 2400); return; }
        ui.armTier = tier; ui.spell = null; ui.spec = cands; ui.tgt = [];
        render(); markTargets();                                   // ⭐ 渲染后补打高亮（与法术同款）
        toast('<span class="tag">选择目标</span>点燃起的目标单位后生效', 3000);
        return;
      }
      human(function () { return M.humanSupply(G, tier, []); }, 700);
    };
    btn.oncontextmenu = function (e) { e.preventDefault(); e.stopPropagation(); openArmDetail(+btn.getAttribute('data-arm')); };
  });
}

/* ⭐ 法术栈（2026-10-16 重做，照 **LoR** 的口径）
 *   LoR：栈在**屏幕正中**排成一列，**后放的在左边**，**从左到右结算**
 *        ⇒ 最左 = 最后放 = 最先结算（LIFO 直接看得见）。
 *   我们：引擎 `g.stack` 的**栈顶在数组末尾** ⇒ 渲染时**倒序**，让栈顶落在最左 ✓
 *   ⚠️ 炉石**没有**这个区域（它没有响应窗口）；我们的引擎是同步跑完的，
 *      "AI 内部结算"那段照样看不见 ⇒ 那部分由**战报（History）**补，两边合起来才完整。 */
/* ⭐ ③-D 出牌飞行：从手牌位置飞向落点，300ms 飞完自己销毁
 *   ⛔ 铁律：飞行体是**纯装饰副本** —— 没有 data-uid、pointer-events:none、不参与任何位置判定；
 *      落点元素本身一动不动（位置表仍然是唯一位置表）。
 *   ⭐ S3e：加 from/hideDest/dur 三个参数，把同一套飞行复用到「军营 → 战场」。
 *      hideDest：「确认出击」时 render 已经先把卡画到战场上了，不隐藏落点就会
 *                出现**同一张卡的两份**（落点一份 + 飞行体一份）。 */
var FLY_MS = 300;
function captureFly(uid) {
  try {
    var hc = document.querySelector('#hand .hc[data-uid="' + uid + '"]');
    if (!hc) return;
    var r = hc.getBoundingClientRect();
    var img = hc.querySelector('.ha img');
    ui._flyFrom = {
      x: r.left, y: r.top, w: r.width, h: r.height,
      src: img ? img.getAttribute('src') : null
    };
  } catch (e) { ui._flyFrom = null; }
}
function flyCardTo(destEl, from, hideDest, durMs) {
  try {
    if (from === undefined) { from = ui._flyFrom; ui._flyFrom = null; }
    if (!from || !destEl) return false;
    if (!destEl.getBoundingClientRect) return false;
    if (window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches) return false;
    var dr = destEl.getBoundingClientRect();
    if (!dr.width || !dr.height) return false;
    var dur = durMs || FLY_MS;
    var n = document.createElement('div');
    n.className = 'flyCard';
    n.style.left = from.x + 'px';
    n.style.top = from.y + 'px';
    n.style.width = from.w + 'px';
    n.style.height = from.h + 'px';
    if (from.src) n.style.backgroundImage = 'url("' + from.src + '")';
    document.body.appendChild(n);
    var dx = dr.left - from.x, dy = dr.top - from.y;
    var sx = dr.width / from.w, sy = dr.height / from.h;
    /* ⛔ 落点先隐形、落地再显形；两处兜底（动画结束 + 定时器）走**同一个幂等** reveal。
     *    绝不能留下永久 opacity:0 的卡（那等于丢卡）；而 render() 重建 DOM 时 inline 样式
     *    本来就会消失，所以任何一次重绘都等于自动恢复 —— 安全性有双保险。 */
    var shown = false;
    function reveal() {
      if (shown) return; shown = true;
      try { if (destEl.style && destEl.style.opacity === '0') destEl.style.opacity = ''; } catch (e) { }
    }
    if (hideDest) destEl.style.opacity = '0';
    var a = n.animate([
      { transform: 'translate(0,0) scale(1)', opacity: 1, offset: 0 },
      { transform: 'translate(' + (dx * 0.55) + 'px,' + (dy * 0.55 - 30) + 'px) scale(' + (1 + (sx - 1) * 0.5).toFixed(3) + ',' + (1 + (sy - 1) * 0.5).toFixed(3) + ')', opacity: 1, offset: 0.62 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(' + sx.toFixed(3) + ',' + sy.toFixed(3) + ')', opacity: 0.85, offset: 1 }
    ], { duration: dur, easing: 'cubic-bezier(.32,.72,.3,1)', fill: 'forwards' });
    a.onfinish = function () { if (n.parentNode) n.parentNode.removeChild(n); reveal(); };
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); reveal(); }, dur + 400);   // 兜底
    return true;
  } catch (e) { return false; }
}

/* ⭐ S3e —— 上阵（军营 → 战场）的飞行起点
 *   ⛔ 必须在 render() **之前**抓：render 之后军营格子已经空了，卡的原位置永远拿不回来。
 *   ⛔ 起点只用**卡面美术**（与出牌飞行一致，纯装饰矩形）；拿不到美术就不飞 ⇒
 *      回落到原来的格子闪光，绝不飞一个空盒子。
 *   ⚠️ 只认 move(bench→field)：那是"摆人出击/确认出击"的位移。
 *      spawn（手牌打出的新单位）走 captureFly/_flyFrom 那条老路，不在这里抢。 */
function captureDeployFrom(ev) {
  var map = {};
  (ev || []).forEach(function (e) {
    if (!e || e.t !== 'move' || e.from !== 'bench' || e.to !== 'field') return;
    var el = elByUid(e.uid);
    if (!el) return;
    var r = el.getBoundingClientRect();
    if (!r.width || !r.height) return;
    var img = el.querySelector('.ca img') || el.querySelector('img');
    var src = img ? img.getAttribute('src') : null;
    if (!src) return;
    map[e.uid] = { x: r.left, y: r.top, w: r.width, h: r.height, src: src };
  });
  return map;
}

/* ⭐ ③-C 打击感：城邦受损时震屏 + 红晕，**血量越低越强**
 *   severity = 1 - 剩余血量比例（0 = 满血，1 = 将破）
 *   ⛔ 只动 transform / opacity，不参与判定，也不改任何布局尺寸。
 *   ⚠️ 用 .stage 的 transform 做震屏：它已经是 position:fixed inset:0 的整体容器。
 *   ⭐ 2026-11-20 C2：线性 amp=3+9×sev → trauma 累积 + trauma²。
 *      兼容性：仍写 --shake-amp / --shake-dur / .shaking（U31/U57 断言依赖，且 keyframes 驱动位移）。
 *      只把"幅度来源"从线性改成 trauma²：轻击几乎不抖、重击才 punch、连击累加。 */
/* ⭐ 2026-11-20 C3：反馈强度分级表 —— 全游戏的 trauma 增量集中一处，
 *   值沿用 C2 已验证的口径（不改效果行为，只是把散落的魔数收拢）。
 *   city 的按血量连续变化保留（它本来就该线性于 sev，不适合归类）。 */
var FEEDBACK = {
  light:  0.16,   // 普通受击（4-6 点）
  medium: 0.30,   // 重击（7+ 点）/ 普通晋升
  heavy:  0.55    // 满级晋升
};
var _shakeTrauma = 0, _shakeTraumaT = 0;
function shakeScreen(sev) {
  try {
    sev = Math.max(0, Math.min(1, sev || 0));
    /* ⭐ 2026-11-20 去网页味 A1：降级模式下不触发震屏（运动），但仍压红晕（颜色信息）。 */
    var reduceMotion = !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
    var st = document.querySelector('.stage');
    // ⭐ C2：trauma 按真实时间衰减（1.5/秒），再累加本次冲击；抖动 = trauma²
    var now = (window.performance && performance.now) ? performance.now() : Date.now();
    var dt = _shakeTraumaT ? (now - _shakeTraumaT) / 1000 : 0;
    if (dt > 0.5) dt = 0.5;                                  // 切后台回来别一次性清零
    _shakeTrauma = Math.max(0, _shakeTrauma - 1.5 * dt);
    _shakeTrauma = Math.min(1, _shakeTrauma + (0.25 + 0.75 * sev));
    _shakeTraumaT = now;
    var shake = _shakeTrauma * _shakeTrauma;                  // 核心：trauma² 让轻击弱、重击猛
    var amp = 2 + 13 * shake;                                 // 2px（几乎不抖）→ 15px（猛击）
    var dur = Math.round(140 + 220 * shake);
    if (st && !reduceMotion) {
      st.style.setProperty('--shake-amp', amp.toFixed(1) + 'px');
      st.style.setProperty('--shake-dur', dur + 'ms');
      st.classList.remove('shaking'); void st.offsetWidth; st.classList.add('shaking');
      clearTimeout(shakeScreen._t);
      shakeScreen._t = setTimeout(function () { st.classList.remove('shaking'); }, dur + 40);
    }
    var v = document.getElementById('dmgVig');
    if (!v) { v = document.createElement('div'); v.id = 'dmgVig'; document.body.appendChild(v); }
    v.style.setProperty('--vig', (0.16 + 0.66 * sev).toFixed(2));
    v.classList.add('on');
    clearTimeout(shakeScreen._v);
    shakeScreen._v = setTimeout(function () { v.classList.remove('on'); }, Math.round(240 + 320 * sev));
  } catch (e) { }
}
/* ⭐ 2026-11-20 C1：城邦受创推镜聚焦 —— 与 shakeScreen 分层（shake 在 .stage，focus 在 .board）。
 *   ⚠️ 只改 transform/class，不新建 DOM、不动位置表（layout() 唯一位置表铁律）。
 *   ⚠️ 演出期不重建 DOM（U55）；800ms 后清 class。reduced-motion 由 CSS 兜底（transform:none）。 */
function focusCity(idx) {
  try {
    var board = document.querySelector('.board');
    var city = (idx === G.human) ? $('.city.left') : $('.city.right');
    if (!board) return;
    var side = (idx === G.human) ? 'cam-left' : 'cam-right';
    board.classList.remove('cam-left', 'cam-right'); void board.offsetWidth;
    board.classList.add(side);
    if (city) city.classList.add('cam-focus');
    clearTimeout(focusCity._t);
    focusCity._t = setTimeout(function () {
      board.classList.remove('cam-left', 'cam-right');
      if (city) city.classList.remove('cam-focus');
    }, 820);
  } catch (e) { }
}
/* 低血常驻提示：城邦面板缓慢搏动（≤30%） */
function paintLowHp(a, b) {
  try {
    [[a, '.city.left'], [b, '.city.right']].forEach(function (pair) {
      var p = pair[0], el = $(pair[1]); if (!p || !el) return;
      var pct = p.maxCityHp ? (p.cityHp / p.maxCityHp) : 1;
      el.classList.toggle('lowhp', pct <= 0.30);
    });
  } catch (e) { }
}
/* 阵亡碎光：在卡片位置放一圈扩散的光环（纯装饰，0.5s 自动移除） */
/* ⭐ 2026-11-21 PR2：碎光也可接受"位置对象"（{left,top,width,height}）。
 *   ⛔ 结构修正：原来只吃 DOM 元素 ⇒ 与 dieFlip（用战前快照）**锚点不一致**：
 *      render 先画时元素在军营、快照在战场 ⇒ 碎光与翻转分处两地（用户实测报"军营翻转"）。
 *      现在两者都从 ctx.preRect 取同一个位置。 */
function deathRingAt(elOrRect) {
  try {
    if (!elOrRect) return;
    var r = (typeof elOrRect.getBoundingClientRect === 'function') ? elOrRect.getBoundingClientRect() : elOrRect;
    if (!r || !r.width) return;
    var d = Math.max(28, Math.min(r.width, r.height) * 0.9);
    var n = document.createElement('div');
    n.className = 'deathRing';
    n.style.cssText = 'left:' + (r.left + r.width / 2 - d / 2) + 'px;top:' + (r.top + r.height / 2 - d / 2) + 'px;width:' + d + 'px;height:' + d + 'px';
    document.body.appendChild(n);
    setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 520);
  } catch (e) { }
}

/* ⭐ 2026-10-26：法术栈「指向谁」可视化（用户选定方案 B）
 *   数据来源：引擎入栈时已记录 `targets`（单位对象数组，engine.js:1541），结算也用它。
 *   ⚠️ 技能类（火攻/攻击时/织镜/格挡时）入栈时**没有 targets**（目标在闭包里）⇒ 这些项不显示目标，属已知限制。
 *   ⛔ 只用 outline/box-shadow 做高亮，绝不改 border/padding —— 位置表铁律：一个单位整屏只有一个位置。 */
function clearSpellTargets() {
  Array.prototype.forEach.call(document.querySelectorAll('.spell-target'), function (e) { e.classList.remove('spell-target'); });
}
function markSpellTargets(csv) {
  clearSpellTargets();
  String(csv || '').split(',').forEach(function (s) {
    var uid = parseInt(s, 10); if (!uid) return;
    var el = elByUid(uid);
    if (el) el.classList.add('spell-target');
  });
}
function renderStack() {
  var z = $('#stackZone'); if (!z) return;
  clearSpellTargets();                       // 每次重绘先清掉上一轮的高亮，避免残留
  var st = G.stack || [];
  if (!st.length) {
    z.classList.remove('hot');
    z.innerHTML = '<div class="stack-empty">法术栈已清空</div>';
    return;
  }
  z.classList.add('hot');
  var list = st.slice().reverse();                       // 栈顶在**最左**（最左 = 最先结算 = ①）
  z.innerHTML = '<div class="stackwrap">'
    + '<span class="stackn">栈 ' + st.length + '</span>'
    + list.map(function (it, i) {
        var ord = i + 1;                                 // ⭐ 方案 C：序位徽标（位置即顺序，数字辅助）
        var card = it.card;
        // ⭐ 2026-11-06：军备卡的 id 是 'ARM SD-1' 这种形态，图在 ARM_ART 里 ⇒ ART[...] 取不到会退化成首字
        var img = card ? (ART[card.cardId] || armUnitImg(card.cardId) || '') : '';
        var nm = it.skillName || (card ? card.def.name : '效果');
        var who = it.caster ? (it.caster.idx === G.human ? '我方' : '敌方') : '';
        var eff = card ? (card.def.effect || '') : '';
        var sp = card ? speedLabel(card.def.spell_speed) : (it.skillName ? '技' : '');
        // ⭐ 2026-10-29：技能（无卡面）优先用技能图标图；缺图才回退名字首字
        var skImg = (card ? '' : skillIcon(nm));
        var circle = img
          ? '<img src="' + img + '" alt="">'
          : (skImg ? '<img src="' + skImg + '" alt="">' : '<span class="sk">' + escAttr(nm.slice(0, 1)) + '</span>');
        var tgu = (it.targets || []).map(function (t) { return (t && t.uid != null) ? t.uid : null; })
          .filter(function (x) { return x != null; });
        return '<div class="stackicon' + (i === 0 ? ' first' : '') + (card ? ' hascard' : '') + '"'
          + (card ? ' data-cid="' + card.cardId + '"' : '')
          + (tgu.length ? ' data-tgt="' + tgu.join(',') + '"' : '')
          + ' title="' + escAttr(nm) + '">'
          + circle
          + '<span class="sord">' + ord + '</span>'
          + (card ? '<span class="scost">' + (function () { try { return M.costOf(card, G.players[card.owner]); } catch (e) { return card.def.cost; } })() + '</span>' : '')
          + (sp ? '<span class="ssp">' + sp + '</span>' : '')
          + (it.defer ? '<span class="sdefer">⏳</span>' : '')
          + (i === 0 ? '<span class="nextlbl">▼ 下一个结算</span>' : '')
          + (img ? '<div class="sdetail"><b>' + escAttr(nm) + '</b>'
              + (who ? '<span class="swho">' + who + ' 施放</span>' : '')
              + (eff ? '<span class="seff">' + escAttr(eff.length > 64 ? eff.slice(0, 64) + '…' : eff) + '</span>' : '')
              + '</div>' : '')
          + '</div>';
      }).join('')
    + '</div>';
  // 点击带卡的图标 → 卡牌详情（LoR 同款：栈上可查要响应什么）
  // 悬停 → 目标描金边；移开 → 清除（触屏没有 hover，走点击看详情那条路）
  Array.prototype.forEach.call(z.querySelectorAll('.stackicon[data-tgt]'), function (el) {
    el.addEventListener('mouseenter', function () { markSpellTargets(el.getAttribute('data-tgt')); });
    el.addEventListener('mouseleave', clearSpellTargets);
  });
  Array.prototype.forEach.call(z.querySelectorAll('.stackicon.hascard'), function (el) {
    el.style.cursor = 'pointer';
    el.onclick = function () { openDetail(el.getAttribute('data-cid')); };
  });
}
function setMainBtn(cfg) {
  var b = $('#mainBtn');
  b.className = 'mainbtn' + (cfg.cls ? ' ' + cfg.cls : '');
  $('#mainBtnText').textContent = cfg.text;
  b.disabled = !!cfg.disabled;
  b.onclick = cfg.disabled ? null : cfg.act;
  // ⭐ 2026-10-20：对手思考结束、主动权回到玩家 → 主按钮脉冲两下（注意力引导）
  if (ui._pulse && !cfg.disabled) {
    ui._pulse = false;
    b.classList.add("attn");
    setTimeout(function () { b.classList.remove("attn"); }, 2000);
  }
}
/* 牌桌是否"看得见"（没有全屏浮层盖住）——开局面板只在这种情况下才允许弹出 */
function matchVisible() {
  return !document.querySelector('#titleScreen.open,#coachScreen.open,#endScreen.open,#deckScreen.open,#dexScreen.open,.vs-screen.open');
}
function renderGuide(a, b) {
  var pd = G.pending, g = $('#guide'), stackN = (G.stack || []).length;
  var liveN = M.liveStack(G) ? 1 : 0;
  var stk = stackN ? (' ｜ 栈上 ' + stackN + ' 项' + (liveN ? '' : '（全为延迟项）')) : '';

  if (G.winner !== null) { g.innerHTML = '<span class="beat">对局结束</span>'; setMainBtn({ text: '—', disabled: true }); return; }

  if (pd && pd.type === 'opening') {
    var mull = pd.stage === 'mulligan';
    // ⛔ 开局面板只在"看得见牌桌"时弹：启动时会跑一局背景局（pending 一直是 opening），
    //   若不设防，面板会盖在标题屏/VS 屏/结算屏上面（U2/U10 就是被它挡红的）。
    if (!matchVisible()) {
      closeMullPick(); closeCmdPick();
      g.innerHTML = '<span class="beat">开局</span>';
      setMainBtn({ text: '—', disabled: true });
      return;
    }
    if (mull) {
      // ⭐ 2026-10-24：起手换牌也做成面板（4 张牌铺开看清），机制仍是"全有或全无"
      closeCmdPick();
      g.innerHTML = '<span class="beat">开局 · 起手换牌</span><span class="todo">先看清这 4 张牌，再决定保留还是全部重抽</span>';
      setMainBtn({ text: '等待开局选择', disabled: true });
      openMullPick(G.players[G.human]);
      return;
    }
    // ⭐ 2026-10-24：开局检索 = 玩家可选（原来引擎直接取牌库第一张）
    // ⭐ 2026-10-25（用户要求）：**无论候选是 1 个还是 0 个，都把面板做出来**，不再自动跳过。
    closeMullPick();
    closeCmdPick();
    var opts = pd.options || [];
    g.innerHTML = '<span class="beat">开局检索</span><span class="todo">'
      + (!opts.length ? '牌库里没有可检索的统帅 · 改为普通抽 1 张'
        : opts.length === 1 ? '牌库里只有这一位统帅 · 确认后直接入手'
          : '从牌库里<b>选 1 位统帅</b>入手（替代本回合抽牌）') + '</span>';
    setMainBtn({ text: '等待选择', disabled: true });
    openCmdPick(opts);
    return;
  }
  closeCmdPick();

  if (!pd) { g.innerHTML = '<span class="beat">结算中</span><span class="todo">引擎自动推进，不需要你按按钮</span>'; setMainBtn({ text: '结算中…', disabled: true }); return; }

  if (pd.type === 'choice') {
    g.innerHTML = '<span class="beat">二选一</span><span class="todo">' + escAttr((pd.choice && pd.choice.name) || '需要你选一个') + '</span>';
    setMainBtn({ text: '请选择', disabled: true });
    return;
  }

  if (pd.type === 'block') {
    var cb = G.combat, n = (cb && cb.attackers ? cb.attackers.length : 0), paired = (cb && ui.pairs ? Object.keys(ui.pairs).length : 0);
    /* ⭐ 2026-11-22：把格挡表**在点击这一刻封存**。
     *   原来回调里才调 buildPairs()，withThink 的 270–400ms 等待期间战斗可能已结算，
     *   G.combat 变 null ⇒ TypeError 且动作没提交，玩家卡在「结算中…」。 */
    var blockPairs = cb ? buildPairs() : null;
    g.innerHTML = '<span class="beat">分配格挡</span><span class="todo">把军营里的单位<b>拖到来袭者那条轨</b>＝配对格挡（也可以点来袭者 → 再点你的单位）；再点一次取消。<b>不挡＝整份冲城</b>' + stk + '</span>';
    setMainBtn({
      text: '确认防守', cls: 'gold', disabled: false,
      // ⭐ 2026-10-30 S3d：这是全回合的情绪峰值（一次 6 单位大交换就在这一下之后），
      //    原来却是**唯一一个零延迟**的主动作 —— 延迟全给了「结束回合」那种平淡动作。
      //    现在补上思考延迟 + 开慢放（结算逐动作 1.9 倍速播，看得清谁先出手）。
      act: withThink(600, function () {
        if (!G || !G.combat || !blockPairs) {
          if (G && G.pending && G.pending.type === 'block') G.pending = null;   // 过期环节，清掉别再卡住玩家
          toast('<span class="tag">无需格挡</span>这一波已经结算', 1800);
          render(); return;
        }
        human(function () { return M.humanCommitBlock(G, blockPairs); });
      }, true)
    });
    return;
  }

  if (pd.type === 'attack') {
    var k = Object.keys(ui.attackers).length;
    var none = M.attackCandidates(a).length === 0;             // ⭐ 与引擎补齐同源（唯一判据源）
    g.innerHTML = '<span class="beat">摆人出击</span><span class="todo">'
      + (none
        ? '没有可出击的单位。按「取消进攻」回到行动环节（<b>本回合放弃攻击机会</b>，不返还）。'
        : '<b>把军营里的单位拖到某条轨</b>＝上阵到那一轨（轨位就是打击顺序）；点单位＝先占一条空轨、再点轨道可改；'
          + '已上阵 <b>' + k + '</b> / ' + RN.FIELD + '。一个都不选直接「确认出击」＝全派。' + '带【决斗】的单位上阵后，<b>把一个敌方单位拖进我方战场</b>（军营/战场均可，也可点击指定）＝指定它来格挡。') + stk + '</span>';
    setMainBtn(none ? {
      text: '取消进攻', cls: 'gold', disabled: false,
      act: function () { human(function () { return M.humanCancelAttack(G); }); }
    } : {
      text: '确认出击', cls: 'gold', disabled: false,
      act: withThink(2400, function () { human(function () {
        var ch = Object.keys(ui.challenges || {}).map(function (k) { return { attackerUid: +k, blockerUid: ui.challenges[k] }; });
        var r = M.humanCommitAttack(G, Object.keys(ui.attackers).map(Number), ch, ui.attackers);
        if (r) ui.challenges = {};
        return r;
      }); })
    });
    return;
  }

  if (pd.type === 'action' && pd.combat === 2) {
    g.innerHTML = '<span class="beat">你的行动环节（战前）</span><span class="todo">可以打单位/法术或军备牌；结束这一段由引擎切到进攻方摆人' + stk + '</span>';
    setMainBtn({ text: '结束行动', cls: 'gold power', disabled: false, act: withThink(250, function () { human(function () { M.humanPass(G); return true; }); }) });
    return;
  }

  if (pd.type === 'action' && (pd.combat === 7 || pd.responding)) {
    var stackLive = pd.responding;
    g.innerHTML = '<span class="beat">' + (pd.combat === 7 ? '进攻方窗口' : '响应窗口') + '</span><span class="todo">'
      + (stackLive ? '栈非空：只能打【快速 / 瞬发】法术，或点「过牌」' : '你可以追加【瞬发 / 快速】法术，或点「过牌」把机会交回') + stk + '</span>';
    setMainBtn({ text: '过 牌', cls: 'blue', disabled: false, act: withThink(250, function () { human(function () { M.humanPass(G); return true; }); }) });
    return;
  }

  if (pd.type === 'action') {
    // ⭐ 「宣布进攻」必须给入口：单主按钮只负责"推进（结束回合）"，
    //    进攻是**另一个动作**，放引导位上（与开局的换牌按钮同一处理方式）
    // ⭐ 2026-10-16（C+）：宣布**不看单位**（预留「宣布→瞬发召唤→确认」召唤流）；有没有兵在拍 3 确认按钮上区分
    var canAtk = (G.token === G.human) && (G.attacksLeft > 0) && !G.combat && !M.liveStack(G) && G.active === G.human;
    g.innerHTML = '<span class="beat">你的行动环节</span><span class="todo">点手牌出牌（需要目标的会高亮合法目标）；'
      + (canAtk ? '也可以<b>宣布进攻</b>；' : '') + '点「结束回合」把令牌交出去' + stk + '</span>'
      + (canAtk ? '<button class="btn pri" id="goAtk">宣布进攻</button>' : '');
    if (canAtk) {
      $('#goAtk').onclick = withThink(1200, function () { human(function () { return M.humanDeclare(G); }); }, true);
    }
    setMainBtn({ text: '结束回合', cls: 'gold power', disabled: false, act: withThink(250, function () { human(function () { M.humanPass(G); return true; }); }, true) });
    return;
  }

  g.innerHTML = '<span class="beat">进行中</span>';
  setMainBtn({ text: '等待…', disabled: true });
}

/* 结算数据格：真实结算与「开发预览」共用同一套版式（#05：预览不许清空数据，
   否则从 ☰ 点进去看到的是一张没有数字的空屏，和真打完的样子完全不一样） */
function endStatsHtml(s) {
  // ⭐ 2026-10-25 S3-13：第 4 格原来是「引擎判定 —」，恒为「—」（占位）。删掉占位，换成真数字。
  //   2×2 的网格少一格会空一块，所以必须补一个**有意义且真实**的数：本局打出张数 = 我方弃牌堆张数。
  return '<div class="st"><b>' + s.turn + '</b><small>回合数</small></div>'
    + '<div class="st"><b>' + s.my + '</b><small>我方城邦</small></div>'
    + '<div class="st"><b>' + s.foe + '</b><small>敌方城邦</small></div>'
    + '<div class="st"><b>' + s.plays + '</b><small>本局打出</small></div>';
}
function renderEnd() {
  if (G.winner === null) return;
  if (JRN.on) { renderJourneyEnd(); return; }     // ⭐ 征途：走自己的结算面板，不碰标准结算屏
  if (G.tutMatch) return;                       // ⭐ 教学局：结算屏由 B4 完成幕顶替（2026-10-28）
  /* ⭐ 2026-11-27 采集：结算即上传（内部幂等，重复调用只发一次） */
  try { if (window.MUF_REP) MUF_REP.finish(G); } catch (e) { }
  var es0 = $('#endScreen');
  if (es0.classList.contains('open')) return;   // ⭐ 2026-10-28 修「胜利音效反复播放」：
                                                //    renderEnd 随 render 每帧触发，曾导致 result 音效重放
  var win = G.winner === G.human;
  var a = me();
  var es = $('#endScreen');
  es.className = 'fscreen open ' + (win ? 'win' : 'lose');
  $('#endWord').textContent = win ? '胜 利' : '城 破';
  SFX.play('result');
  try { BGM.duck(); } catch (e) { }
  $('#endSub').textContent = win ? (FACNAME[op().faction] + '城邦陷落，' + FACNAME[a.faction] + '凯旋') : ('你的城邦被突破，' + FACNAME[a.faction] + '溃败');
  $('#endStats').innerHTML = endStatsHtml({
    turn: G.turn,
    my: a.cityHp + ' / ' + a.maxCityHp,
    foe: op().cityHp + ' / ' + op().maxCityHp,
    plays: a.discard.length
  });
  $('#endDevTag').textContent = '胜负由引擎实时判定（checkWin），非演示脚本';
}

/* ============================================================================
 * 交互（点选路径；拖拽在下一刀补）
 * ========================================================================== */
function onMyUnitClick(u) {
  var pd = G.pending; if (!pd) return;
  if (pd.type === 'block') {
    if (ui.pickAtk) { pairBlock(ui.pickAtk, u.uid); ui.pickAtk = null; ui.sel = null; }
    else { ui.sel = (ui.sel && ui.sel.uid === u.uid) ? null : u; }
    render(); return;
  }
  if (pd.type === 'attack') {
    if (ui.attackers[u.uid] != null) { delete ui.attackers[u.uid]; render(); return; }   // 再点一次 = 撤下
    var lane = nextFreeLane();
    if (lane < 0) { toast('<span class="tag">战场已满</span>最多上 ' + RN.FIELD + ' 个单位', 2200); return; }
    setAttackLane(u.uid, lane);                     // 点一下 = 先占一条空轨；想指定就拖它 / 再点那条轨
    return;
  }
  ui.sel = (ui.sel && ui.sel.uid === u.uid) ? null : u;
  render();
}
/* ⭐ 2026-10-29 决斗拖拽：拍 3 已上阵的【决斗】攻击者 → 把敌方单位（军营/战场均可）
      拖进我方战场（任意轨位）＝指定它来挡；与点击路径共用同一份 ui.challenges。 */
function chalPick() {
  if (!G || !G.pending || G.pending.type !== 'attack' || G.active !== G.human) return null;
  var atk = Object.keys(ui.attackers || {}).map(Number).filter(function (auid) {
    var uu = w2unit(auid); return uu && M.hasKw(uu, '决斗') && !(ui.challenges || {})[auid];
  });
  return atk.length ? atk[0] : null;
}
/* attUid：拖拽时指定的那只挑战者（LoR 的"拖到它身上"）；点击路径不传 → 取下一个未指定的。
 * ⭐ 2026-11-20 补两条 LoR 同款校验：
 *   ① 目标必须**能格挡**（带【无法行动】的挡不了，指定了也白指定）；
 *   ② 每只挑战者只能挑 1 个，且同一只敌方单位不能同时被两个人挑。 */
function designateChallenge(foeUid, attUid) {
  var foe = w2unit(foeUid);
  if (!foe) return;
  if (M.hasKw(foe, '无法行动')) {
    toast('<span class="tag">决斗</span>它【无法行动】，挡不了 —— 换一个', 2400); return;
  }
  var pick = (attUid != null) ? attUid : chalPick();
  if (pick == null) { toast('<span class="tag">决斗</span>没有可指定的【决斗】攻击者（或已全部指定）', 2200); return; }
  var au = w2unit(pick);
  if (!au || !M.hasKw(au, '决斗')) { toast('<span class="tag">决斗</span>这一轨的单位没有【决斗】', 2400); return; }
  ui.challenges = ui.challenges || {};
  var had = ui.challenges[pick];
  Object.keys(ui.challenges).forEach(function (k) { if (ui.challenges[k] === foeUid) delete ui.challenges[k]; });   // 一个目标只能被挑一次
  ui.challenges[pick] = foeUid;
  toast(had != null && had !== foeUid
    ? '<span class="tag">决斗</span>已换成新的目标（原目标回自己那边）'
    : '<span class="tag">决斗</span>已指定该单位来挡（确认出击后锁定）', 1800);
  render();
}
/* 取消某只挑战者的指定（点鬼影卡 / 把它拖离战场 / 换目标时用） */
function cancelChallenge(attUid) {
  if (!ui.challenges || attUid == null || ui.challenges[attUid] == null) return;
  delete ui.challenges[attUid];
  toast('<span class="tag">决斗</span>已取消指定（它回自己那边）', 1800);
  render();
}
function onFoeClick(u) {
  var pd = G.pending; if (!pd) return;
  // ⭐ 裁决（2026-10-19）：进攻摆人阶段，带【决斗】的已上阵攻击者可点一个敌方单位
  //    （**军营或战场均可**）指定它来格挡并锁定；再点一次 = 取消该指定。
  if (pd.type === 'attack') {
    var atk = Object.keys(ui.attackers || {}).map(Number).filter(function (auid) {
      var uu = w2unit(auid); return uu && M.hasKw(uu, '决斗');
    });
    var pick = atk.find(function (auid) { return (ui.challenges || {})[auid] === u.uid; });
    if (pick != null) { delete ui.challenges[pick]; render(); return; }   // 取消指定
    // 点击路径：指定"下一个没挑过对手的挑战者"；校验（无法行动 / 已挑过）统一在 designateChallenge 里
    designateChallenge(u.uid); return;
  }
  if (pd.type !== 'block') return;
  if (ui.sel) { pairBlock(u.uid, ui.sel.uid); ui.sel = null; }
  else ui.pickAtk = (ui.pickAtk === u.uid) ? null : u.uid;
  render();
}
// uid → 单位（双方全场找）
function w2unit(uid) {
  var hit = null;
  [me(), op()].forEach(function (p) { if (hit) return; M.allUnits(p).forEach(function (x) { if (x.uid === uid) hit = x; }); });
  return hit;
}
/* 把「决斗指定」标记画到敌方单位上 */
function applyChallengeMarks() {
  var ch = ui.challenges || {};
  $$('.cc.challenged').forEach(function (el) { el.classList.remove('challenged'); });
  Object.keys(ch).forEach(function (k) {
    if (ui.attackers && ui.attackers[k] == null) return;   // 攻击者已撤下 → 不画
    var f = elForUnit({ uid: ch[k] });                     // 标记画在【被指定的敌方单位】上
    if (f) f.classList.add('challenged');
  });
}
function pairBlock(attackerUid, blockerUid) {
  var cb = G.combat; if (!cb) return;
  // 【无法行动】的单位挡不了（与引擎同一条口径；这里先拦，给玩家一句人话）
  var bk0 = w2unit(blockerUid);
  if (bk0 && M.hasKw(bk0, '无法行动')) {
    toast('<span class="tag">无法行动</span>它不能格挡，换一个', 2000); return;
  }
  // 一个格挡者只能挡一个；一个来袭者也只接受一个格挡者
  Object.keys(ui.pairs).forEach(function (k) { if (ui.pairs[k] === blockerUid) delete ui.pairs[k]; });
  ui.pairs[attackerUid] = (ui.pairs[attackerUid] === blockerUid) ? undefined : blockerUid;
  if (!ui.pairs[attackerUid]) delete ui.pairs[attackerUid];
}
function buildPairs() {
  var cb = G && G.combat, out = [];                  // 结算窗口里 G.combat 可能是 null，别再抛空指针
  if (!cb) return out;
  (cb.attackers || []).forEach(function (a) {
    out.push({ attackerUid: a.uid, blockerUid: ui.pairs[a.uid] || null });
  });
  return out;
}

/* 出牌：点手牌 → （需要目标则）点高亮目标 → 提交 */
/* ============================================================================
 * 「为什么不能打」——把引擎的 whyNot 返回码翻成一句人话（S2-07）
 *   ⚠️ 返回码是引擎契约（见 core/engine.js whyNot），加新卡特殊条件时在引擎加分支。
 *   以前这里只有一句「不可打出 / 费用不足 / 阶段不符 / 目标不足」——四个原因全给等于没说。
 * ========================================================================== */
var WHY_TEXT = {
  cost:      { tag: '费用不足', text: '' },            // 文案在下面对 cost 单独算差值
  supply:    { tag: '军备值不足', text: '' },
  target:    { tag: '缺目标', text: '没有可以选的目标' },
  stack:     { tag: '正在结算', text: '先「过牌」再打' },
  phase:     { tag: '阶段不符', text: '这个阶段不能打它' },
  cmdmax:    { tag: '已满级', text: '统帅已经升到最高级' },
  upgrade:   { tag: '条件未满足', text: '升级条件还没达成' },
  needstack: { tag: '无可反制', text: '法术栈上是空的' },
  died:      { tag: '时机不符', text: '本回合还没有单位阵亡' },
  discard:   { tag: '弃牌堆为空', text: '还没有统帅阵亡' },
  noFoeUnit: { tag: '缺目标', text: '场上没有敌方单位' },
  noAllyUnit:{ tag: '缺目标', text: '场上没有我方单位' },
  turn:      { tag: '还没轮到你', text: '等对手的行动段结束（或过牌）' },
  other:     { tag: '不可打出', text: '现在不满足打出条件' }
};
function whyNotToast(c, why) {
  var p = me(), m = WHY_TEXT[why] || WHY_TEXT.other, text = m.text;
  var cost = (function () { try { return M.costOf(c, p); } catch (e) { return (defOf(c) || {}).cost || 0; } })();   // ⭐ 按实际费用（含减费）
  if (why === 'cost') text = '还差 ' + Math.max(0, cost - (p.energy || 0)) + ' 点';
  if (why === 'supply') text = '还差 ' + Math.max(0, cost - (p.supply || 0)) + ' 点军备值';
  if (why === 'armused') text = '这个档位本回合已经用过了（每档每回合 1 次，下回合恢复）';
  toast('<span class="tag">' + m.tag + '</span>' + text, 2400);
  if (why === 'cost') flashManaShort();          // 资源区同时红闪（#06 建立的通道）
}
function onHandClick(c) {
  if (!tutAllow('play', c && c.cardId)) { tutDeny(); return; }
  if (!G) return;
  var pd = G.pending;
  if (!pd || pd.type === 'opening') { toast('<span class="tag">现在不能出牌</span>引擎正在结算，等轮到你', 2200); return; }
  var p = me();
  // ⭐ 2026-10-25（S2-07）：不再把四种原因一起弹给玩家 —— 引擎给"为什么"，这里只说一句
  var why = (M.whyNot ? M.whyNot(G, p, c) : (M.canPlay(G, p, c) ? null : 'other'));
  if (why) { whyNotToast(c, why); return; }
  var id = defOf(c).id, def = defOf(c);
  if (ui.placeUnit && ui.placeUnit.uid === c.uid) { ui.placeUnit = null; render(); return; }   // 再点一次 = 取消
  if (ui.spell && ui.spell.uid === c.uid) { ui.spell = null; ui.spec = null; ui.tgt = []; render(); return; }
  var spec = M.specOf(id), need = M.needTargets(id), cands = need ? M.groups(G, p, id) : null;
  if (need && (!cands || !cands.length)) { toast('<span class="tag">目标不足</span>' + defOf(c).name + '：没有合法目标', 2600); return; }
  // ⭐ 单位牌 → 进入「选格位」：点（或拖到）军营任意一格放入（2026-10-15 裁决：真格位）
  if (!need && (def.type === '单位' || (def.levels && def.levels[0]))) {
    ui.placeUnit = c; ui.sel = null; ui.spell = null;
    render();
    toast('<span class="tag">选格位</span>点（或拖到）军营里任意一个空位，放入 ' + def.name + '（再点这张牌 = 取消；期间可照常打法术）', 4200);
    return;
  }
  if (!need) { captureFly(c.uid); human(function () { return M.humanPlay(G, c.uid, []); }, 450); return; }
  ui.spell = c; ui.spec = cands; ui.tgt = [];
  render();
  markTargets();
  var needTxt = (ui.need > 1) ? '（需 ' + ui.need + ' 个目标）' : '';
  toast('<span class="tag">选择目标</span>' + defOf(c).name + needTxt + '：点击高亮卡牌确认（再点该手牌取消）', 3600);
}
function markTargets() {
  if (!ui.spell && !ui.armTier) return;      // ⭐ 军备选目标也要高亮（此前只认法术 ⇒ 军备无目标可点）
  ui.tmap = {};
  // 🔴 2026-10-19 修（用户报：八阵之护/二重映只能点军营第一个单位）：
  //    原实现 `pool.slice(0, grp.n)` 把"需要选几个"误用成"只标记前几个候选" ⇒
  //    n=1 的法术只有第一个单位能点。正确做法：**全部合法候选都可点**，选够 n 个才结算。
  ui.need = 0;
  (ui.spec || []).forEach(function (grp) {
    var pool = grp.pool || [];
    ui.need += (grp.grp && grp.grp.n) || 1;
    pool.forEach(function (u) {
      if (ui.tmap[u.uid]) return;
      ui.tmap[u.uid] = u;                       // ⚠️ 引擎要的是**单位对象**（不是 uid）
      var el = elForUnit(u);
      if (el) { el.classList.add('targetable'); el.dataset.tu = u.uid; }
    });
  });
  /* ⭐ 2026-11-26 修（真 bug）：**需求数不能超过唯一可选目标数**，否则卡死。
   *   病根：CB-27 天降陨星在「诸葛亮 Lv3」时 TARGET 是两段 `[enemy n=1, enemy n=1(cond)]`，
   *   need 累加成 2；但两段共用同一个敌方池 ⇒ 场上只有 1 个敌人时唯一候选只有 1 个。
   *   点击逻辑对同一 uid 是"重复点 = 忽略"，于是**永远凑不够 2 个 ⇒ 无法提交、对局卡死**。
   *   语义上也对：卡面是"额外可指定 1 个敌方单位"，没有第二个敌人就不该打第二段
   *   （引擎 `t[1] && alive(t[1])` 本来就会跳过）。闸门 U82。 */
  var uniqN = Object.keys(ui.tmap).length;
  if (uniqN > 0 && ui.need > uniqN) ui.need = uniqN;
  if ((ui.need || 1) > 1) toast('<span class="tag">选择目标</span>需要 ' + ui.need + ' 个目标（已选 ' + (ui.tgt || []).length + '）', 2200);
}
function elForUnit(u) {
  if (!u) return null;
  var nodes = $$('.cc');
  for (var i = 0; i < nodes.length; i++) if (nodes[i].getAttribute('data-uid') === String(u.uid)) return nodes[i];
  return null;
}

/* ============================================================================
 * 卡面（保留原型的三密度组件，数据换成引擎视图）
 * ========================================================================== */
var KWICON = {
  '疾步': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M13 4 4 14h6l-1 6 9-10h-6z"/></svg>',
  '决斗': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M14.5 3.5 20 3l-.5 5.5L8 20l-4-4z"/><path d="M4 20l2.5-2.5M6 16l2 2"/></svg>',
  '锁链': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M10 14a3.5 3.5 0 0 0 5 0l2-2a3.5 3.5 0 0 0-5-5l-1 1"/><path d="M14 10a3.5 3.5 0 0 0-5 0l-2 2a3.5 3.5 0 0 0 5 5l1-1"/></svg>',
  '法术护盾': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 3l7 3v6c0 4-3 7-7 9-4-2-7-5-7-9V6z"/></svg>',
  '无双': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M3 12h13M12 6l6 6-6 6"/></svg>',
  '不屈': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M12 20s-7-4.5-7-9a4 4 0 0 1 7-2.6A4 4 0 0 1 19 11c0 4.5-7 9-7 9z"/></svg>',
  '无法行动': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><circle cx="12" cy="12" r="8"/><path d="M6 6l12 12"/></svg>',
  // ⭐ 2026-10-28 补：阵营关键词原本没有图标 ⇒ 图鉴里回退成「基」「增」首字块
  '基石': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M3 20h18"/><path d="M4 20v-5h7v5M11 20v-5h9v5"/><path d="M8 15v-4h5v4"/></svg>',
  '增幅': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20h4v-4h4v-4h4V8h4"/><path d="M16 8h4v4"/></svg>'
};
/* ⭐ 2026-10-28 命名技能图标（它们不是关键词、没有卡面，但在图鉴里应当有与关键词同款的图形） */
var SKICON = {
  '火攻': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"><path d="M12 21c3.6 0 6.2-2.5 6.2-5.8 0-4.2-4.2-6.6-4.2-9.8 0 2.2-3 3.2-3 6.2 0-2-2.2-3.2-2.2-5.2-2 2-3 4.8-3 7.8C5.8 18.5 8.4 21 12 21z"/></svg>',
  '织镜': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><rect x="5" y="3" width="14" height="18" rx="1.6"/><path d="M9.5 3v18M14.5 3v18M5 9h14M5 15h14"/></svg>',
  '呼唤你的名字': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"><path d="M4 10v4M8 7v10M12 4v16M16 7v10M20 10v4"/></svg>',
  '天赐神力': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linejoin="round"><path d="M12 2.5l1.7 4.6 4.6 1.7-4.6 1.7L12 15.1l-1.7-4.6L5.7 8.8l4.6-1.7z"/><path d="M12 16.5V22M8.6 22h6.8" stroke-linecap="round"/></svg>',
  '铭刻': '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round" stroke-linejoin="round"><path d="M4 20l3.5-.9 9.6-9.6-2.6-2.6-9.6 9.6z"/><path d="M15 4l2.6 2.6M7 16.5l2 2"/></svg>'
};
/* ⭐ 2026-10-29 技能图标（出图后裁成 128×128 入栈用）：键 = 技能名（不含「XX·」前缀） */
var SKILL_ART = {
  '火攻': 'art/skill/huogong.jpg',
  '织镜': 'art/skill/zhijing.jpg',
  '天赐神力': 'art/skill/tianci.jpg',
  '呼唤你的名字': 'art/skill/hujiao.jpg'
};
function skillIcon(name) {
  var k = String(name || '');
  /* ⛔ 2026-11-21 修（用户问「入栈都有图标吧」查出）：技能名是**三段**——
   *   `u.name + '·火攻'`，而统帅名本身带称号（「黄盖·江表虎臣」）⇒ 实际是
   *   「黄盖·江表虎臣·火攻」。旧实现 `indexOf('·')` 只切第一个分隔符，
   *   得到「江表虎臣·火攻」→ 查表 miss → 退化成"名字首字"，栈上显示一个「黄」字。
   *   ⇒ 改成**按后缀匹配**：`火计船·火攻`（两段）与 `黄盖·江表虎臣·火攻`（三段）都能命中。 */
  for (var key in SKILL_ART) {
    if (k === key || (k.length > key.length + 1 && k.slice(-(key.length + 1)) === '·' + key)) return SKILL_ART[key];
  }
  return '';
}

var KWDETAIL = {
  '疾步': '在本条轨内，若对方格挡单位没有疾步，你先结算攻击、再承受反击；先手打死格挡者就不吃反击。',
  '决斗': '摆人出击时，把敌方单位拖到【决斗】单位所在轨（也可点该敌方单位）＝指定它来挡，指定后它立刻站上战场。点它可取消；拖另一个敌方单位到同一轨可换人；拖到别的【决斗】单位那轨可改挂。确认出击后锁定，确认防守时强制改对位。可指定敌方军营或战场上的单位。',
  '锁链': '被锁链标记的单位受到任何对单位的法术伤害（含多目标 AOE）时，其余被标记者受到等量伤害；随后所有锁链一并解除。打城邦不触发。',
  '法术护盾': '每层抵挡一次法术／技能／亡语伤害或减益效果（含锁链），抵挡后消耗 1 层；不挡进攻与格挡伤害。',
  '无双': '攻击时对敌方单位造成的溢出伤害作用于敌方城邦。',
  '不屈': '此牌首次受到致命伤害时，改为保留 1 点生命。',
  '无法行动': '此单位不能进攻，也不能格挡（只能占据格子）。'
};
function kwCls(k) { if (k === '疾步') return 'q'; if (k.indexOf('锁链') >= 0) return 'x'; if (k === '法术护盾') return 'q'; return ''; }
// 2026-11-29 用户裁决：数据层与显示层统一为 慢速/快速/瞬发，不再映射
function speedLabel(spd) { return spd || ''; }
function kwIcon(k) {
  // ⚠️ 关键词可带后缀（赤壁「锁链法术」＝锁链+法术）—— 旧版直接回退到「无双」的图标 ⇒ 张冠李戴
  //    （查实：CB-02/03/10/18/19 五张全中）。改为与 kwCls 一致的**包含**匹配。2026-10-16
  if (KWICON[k]) return KWICON[k];
  for (var key in KWICON) { if (k.indexOf(key) >= 0) return KWICON[key]; }
  return KWICON['无双'];
}
function motifSvg(f) {
  if (f === 'cb') return '<svg class="motif" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><circle cx="74" cy="26" r="26" fill="rgba(232,112,63,.25)"/><path d="M0 70 q14 -6 28 0 t28 0 t28 0 t28 0" stroke="rgba(140,180,210,.3)" fill="none" stroke-width="1.5"/></svg>';
  return '<svg class="motif" viewBox="0 0 100 100" preserveAspectRatio="xMidYMid slice"><circle cx="26" cy="74" r="24" fill="rgba(224,179,76,.22)"/><g stroke="rgba(224,179,76,.32)" stroke-width="1.3"><line x1="58" y1="18" x2="96" y2="18"/><line x1="58" y1="30" x2="96" y2="30"/><line x1="58" y1="42" x2="88" y2="42"/></g></svg>';
}
function artHtml(u) { return u.img ? imgTag(u) : motifSvg(u.faction); }
function ccCard(u, o) {
  o = o || {};
  var ord = o.ord ? '<span class="ordbadge">' + o.ord + '</span>' : '';
  var ribbon = '';
  if (o.pair === 'blocked') ribbon = '<div class="ribbon blk">已格挡</div>';
  if (o.pair === 'city') ribbon = '<div class="ribbon city">未格挡 · 冲城 −' + u.atk + '</div>';
  if (o.pair === 'mine') ribbon = '<div class="ribbon blk">格挡</div>';
  var hp = u.hurt != null ? '<small>/' + u.hurt + '</small>' : '';
  var lv = u.lv ? '<span class="defer" style="font-size:9px;padding:1px 4px">Lv' + u.lv + '</span>' : '';
  // ⭐ 2026-10-25 用户裁决：护盾层数不单独挂右上角，与疾步/决斗的关键词图标同行展示
  var shkw = (u.shield > 0)
    ? '<i class="' + kwCls('法术护盾') + ' hascnt" title="法术护盾：剩 ' + u.shield + ' 层（法术/技能伤害与减益被挡）">'
      + kwIcon('法术护盾') + '<b class="shn">×' + u.shield + '</b></i>' : '';
  var chain = u.chain ? '<span class="chainbadge" title="已被施加锁链：受到的法术伤害会向同阵营扩散">⛓</span>' : '';
  var isCmd = u.isCmd || u.type === '统帅';
  // ⭐ 统帅唯一区别 = 名字与能力文本金色（用户裁决：不要金框/角饰/徽/放大）
  var cmdAb = isCmd && u.rules
    ? '<div class="cabl">' + escAttr(String(u.rules).replace(/（Lv\d+）/g, '')) + '</div>' : '';
  var modMark = (u.mods && u.mods.length)
    ? '<b class="modc" title="强化道具 ×' + u.mods.length + '">◆' + u.mods.length + '</b>' : '';
  return '<div class="cc ' + u.faction + (u.chain ? ' chained' : '') + (isCmd ? ' cmd' : '') + '" data-detail="' + u.id + '" data-uid="' + u.uid + '" title="' + escAttr(u.name) + '">'
    + '<div class="ca">' + artHtml(u) + ord + kwRow(u.shield > 0 ? (u.kws || []).filter(function (k) { return k !== '法术护盾'; }) : u.kws, shkw, u.tempKws) + chain + ribbon + lv + '</div>' + cmdAb
    // ⭐ 2026-10-27：攻/血胶囊**移出 .cbar**（提升为 .cc 的直接子节点）。
    //   原因：.niche .cc .stp 是 top:4px 的绝对定位，锚点是最近的定位祖先；
    //   把 .cbar 改成 absolute 后，胶囊的锚点变成那条 24px 窄条 ⇒ 全挤到名字行里。
    + '<span class="stp atk">⚔' + u.atk + '</span>'
    + '<span class="stp hp' + (u.hurt != null ? ' hurt' : '') + '">❤' + (u.hpCur != null ? u.hpCur : u.hp) + hp + '</span>'
    + '<div class="cbar"><span class="nm' + nmCls(cardName(u)) + '">' + escAttr(cardName(u)) + '</span>' + modMark + '</div></div>';
}
/* 强化角标（手牌用六边形）：1 个道具显首字、多个显数量；含池 B 的变紫（与已验收原型一致） */
var MOD_SHORT = { MD: '殉', YJ: '愈', CL: '淬', SG: '首', SJ: '速', ZL: '战', YL: '余', NS: '浓', TS: '铁', BS: '背', KF: '馈', BJ: '波' };
function jrModBadge(mods) {
  if (!mods || !mods.length) return '';
  var anyB = false;
  for (var i = 0; i < mods.length; i++) {
    var m = jrModDef(mods[i]);
    if (m && m.pool === 'B') { anyB = true; break; }
  }
  var txt = (mods.length === 1) ? (MOD_SHORT[mods[0]] || '◆') : String(mods.length);
  var tip = mods.map(function (id) { var m2 = jrModDef(id); return m2 ? m2.name : id; }).join('、');
  return '<span class="modbadge' + (anyB ? ' purple' : '') + '" title="强化：' + escAttr(tip) + '"><b>' + txt + '</b></span>';
}

function handCard(u, inst) {
  var mods = (inst && inst.mods) ? inst.mods : [];      // ⭐ 征途强化挂在牌实例上
  var art = u.img ? imgTag(u)
    : ((u.type === '单位' || u.type === '统帅') ? motifSvg(u.faction) : '<div class="spellglyph">' + (SPG[u.id] || '✦') + '</div>');
  var isU = (u.type === '单位' || u.type === '统帅');
  var st = foot3(u);                                  // ⭐ 2026-10-21 三段式：左攻 / 中类型 / 右血
  var ok = G && G.pending && G.pending.type !== 'opening' && M.canPlay(G, me(), inst);
  var isCmdH = (u.type === '统帅');
  // ⭐ S2（2026-10-19）：场上已有同名统帅 ⇒ 这张手牌是「升级：X」，卡面直接标出来
  var up = null;
  try { if (isCmdH && G && inst && inst.kind === 'commander' && M.upgradeInfo) up = M.upgradeInfo(G, me(), inst); } catch (e) { }
  var upBar = up ? '<div class="upbar" title="场上已有同名统帅，打出此牌即升级它">升级 · Lv' + up.next + '</div>' : '';
  return '<div class="hc' + (ok ? '' : ' dis') + (isCmdH ? ' cmd' : '') + (up ? ' up' : '') + (mods.length ? ' hasmod' : '') + '" data-detail="' + u.id + '" data-uid="' + u.uid + '" title="' + escAttr(u.name + (up ? '（打出=升级至 Lv' + up.next + '）' : '')) + '"><div class="hcc ' + u.faction + '">'
    + '<span class="costgem"><b>' + u.cost + '</b></span>'
    + '<div class="ha">' + art + kwRow(u.kws) + '</div>' + '<div class="hnm' + nmCls(cardName(u)) + '">' + escAttr(cardName(u)) + '</div>' + upBar
    + '<div class="heff">' + escAttr(u.eff || '') + '</div>' + st + '</div>' + jrModBadge(mods) + '</div>';
}

/* ============================================================================
 * 卡牌详情（右键 / ⓘ）
 * ========================================================================== */
/* ⭐ 2026-11-19：图鉴详情统一取卡入口。
 *   标准卡从 M.CARD/M.CMDR 取；征途卡在标准模式下已由 disarm 撤回 ⇒ 从征途原始表兜底。
 *   这样「全卡池 / 征途专属」两个页签点任意卡都能开大详情。 */
function dexDef(id) {
  if (!id) return null;
  var d = M.CARD[id] || M.CMDR[id];
  if (d) return d;
  // ⭐ 2026-11-19：必须含 MUF_JOURNEY_COMMANDERS——敌方统帅只存在这个数组里
  //    （M.CMDR / MUF_DATA.commanders 都没有），漏了 ⇒ 点击翻级时 dexDef 查不到，
  //    被当成普通卡走开详情，敌方统帅永远停在 Lv1。
  var list = (window.MUF_JOURNEY_CARDS || []).concat(window.MUF_JOURNEY_HEROES || [])
    .concat(window.MUF_JOURNEY_COMMANDERS || []);
  try { list = list.concat((window.MUF_DATA && window.MUF_DATA.commanders) || []); } catch (e) { }
  for (var i = 0; i < list.length; i++) if (list[i] && list[i].id === id) return list[i];
  return null;
}
/* ⭐ 2026-11-22：详情要能显示「这张牌实例」上的强化。
 *   以前 openDetail 只按 cardId 查静态卡表，牌上的 mods/buff 全部看不见。 */
function findCardInst(uid) {
  if (!G || uid == null) return null;
  uid = +uid;
  var zones = ['hand', 'deck', 'bench', 'field'];
  for (var i = 0; i < G.players.length; i++) {
    for (var z = 0; z < zones.length; z++) {
      var arr = G.players[i][zones[z]] || [];
      for (var j = 0; j < arr.length; j++) if (arr[j] && arr[j].uid === uid) return arr[j];
    }
  }
  return null;
}
function openDetail(id, uid) {
  var d = dexDef(id); if (!d) return;
  var u = cardViewOf(d); u.id = d.id;
  var inst = findCardInst(uid);
  var mods = (inst && inst.mods) || [];
  /* ⭐ 2026-11-24：征途补给期道具挂在 `JRN.run.mods[cardId]`（已确认）或 `JRS.picks`（本轮待确认），
   *   都不在牌实例上。右键补给宿主卡时 uid 为空 ⇒ 按 cardId 回退，详情里就能看到"已装强化"及效果。
   *   jrModsFor 同时覆盖两处 ⇒ 装好一件立刻能右键查看一次，不必等"确认补给"。 */
  if (!mods.length && id && typeof jrModsFor === 'function') {
    mods = jrModsFor(id);
  }
  var modBox = mods.length
    ? '<div class="dmods"><div class="dmods-h">已装强化</div>' + mods.map(function (mid) {
        var m = (window.MUF_MODS && window.MUF_MODS.byId && window.MUF_MODS.byId[mid]) || null;
        return '<div class="dmod"><b>' + escAttr(m ? m.name : mid) + '</b>'
          + '<span>' + escAttr(m ? m.text : '') + '</span>'
          + (m && m.cost ? '<small>代价：' + escAttr(m.cost) + '</small>' : '') + '</div>';
      }).join('') + '</div>'
    : '';
  var isU = (u.type === '单位' || u.type === '统帅');
  var kws = (d.keywords_list || []).map(function (k) {
    return '<div class="k"><i class="' + kwCls(k) + '">' + kwIcon(k) + '</i><div><b>' + k + '</b><p>' + (KWDETAIL[k] || '') + '</p></div></div>';
  }).join('');
  var tags = '<span>' + (FACNAME[d.faction_code] || d.faction_code) + '</span><span>' + u.type + '</span>' + (u.speed ? '<span>' + u.speed + '</span>' : '');
  var stats = isU ? '<div class="dstats"><div class="a"><b>' + u.atk + '</b><small>攻击力</small></div><div class="h"><b>' + u.hp + '</b><small>生命值</small></div></div>' : '';
  // ⭐ S2：手里这张统帅牌打出去是「升级」还是「新上场」，在详情里说清楚
  var upInfo = null;
  try { if (u.type === '统帅' && G && M.upgradeInfo) upInfo = M.upgradeInfo(G, me(), { cardId: d.id, kind: 'commander' }); } catch (e) { }
  var upBox = upInfo ? '<div class="dup"><b>升级：Lv' + (upInfo.next - 1) + ' → Lv' + upInfo.next + '</b>'
    + '<span>' + escAttr(upInfo.text) + '　' + escAttr(upInfo.prog) + (upInfo.ok ? '　· 条件已满足' : '') + '</span></div>' : '';
  var head = u.img ? imgTag(u)
    : '<div style="position:absolute;inset:0;display:grid;place-items:center;font-size:96px;background:radial-gradient(circle at 50% 35%,#2c2620,#121009)">'
      + (u.type === '法术' ? (SPG[d.id] || '✦') : String(d.name).slice(0, 1)) + '</div>';
  $('#dcard').innerHTML =
    '<div class="dhead">' + head + '<span class="dcost"><b>' + (u.cost || 0) + '</b></span><button class="dclose" id="dclose">✕</button>'
    + '<div class="dtitle"><h2>' + escAttr(d.name) + '</h2>'
    + '<div class="tags">' + tags + '</div></div></div>'
    + '<div class="dbody">' + upBox + modBox + stats + (kws ? '<div class="dkw">' + kws + '</div>' : '')
    + '<div class="drules">' + escAttr(u.rules || u.eff || '') + '</div>'
    + (d.levels && d.levels.length > 1 ? '<div class="dlv"><div class="dlv-h">三级成长 · 立绘与能力</div>' + d.levels.map(function (L, li) {
        var lvNo = li + 1, art = cmdArt(d.id, lvNo);
        var pic = art ? '<div class="lvpic" style="background-image:url(\'' + art + '\')"></div>'
          : '<div class="lvpic lvnone">' + escAttr(String(L.level)) + '</div>';
        return '<div class="lvrow">' + pic
          + '<div class="lvmain"><b>' + escAttr(String(L.level)) + '</b><span class="lvst">' + escAttr(String(L.stats || '').replace(/Lv\s*\d+/gi, '').trim()) + '</span>'
          + '<p>' + escAttr(L.ability || '') + '</p>'
          + (L.upgrade_cond && L.upgrade_cond !== '—' ? '<small>升级条件：' + escAttr(L.upgrade_cond) + '</small>' : '')
          + '</div></div>';
      }).join('') + '</div>' : '')
    + (u.flavor ? '<div class="dflavor">' + escAttr(u.flavor) + '</div>' : '')
    + '<div class="dhint">右键任意卡牌查看详情 · Esc 关闭</div></div>';
  $('#overlay').classList.add('open');
  $('#dclose').onclick = closeDetail;
}
function closeDetail() { $('#overlay').classList.remove('open'); }
function openArmDetail(tier) {
  var p = me(); if (!p) return;
  var a = D.armaments.filter(function (x) { return x.faction_code === p.faction && x.tier === tier; })[0];
  if (!a) return;
  var isU = a.type === '单位';
  var st = /(\d+)\s*\/\s*(\d+)/.exec(a.effect || '');
  var stats = isU && st ? '<div class="dstats"><div class="a"><b>' + st[1] + '</b><small>攻击力</small></div><div class="h"><b>' + st[2] + '</b><small>生命值</small></div></div>' : '';
  var head = armArt(a, true);
  $('#dcard').innerHTML =
    '<div class="dhead">' + head
    + '<span class="dcost" style="background:linear-gradient(150deg,#f0d089,#bd8a2e);border-color:#f6d98f"><b>' + a.supply_cost + '</b></span>'
    + '<button class="dclose" id="dclose">✕</button>'
    + '<div class="dtitle"><h2>' + escAttr(a.name) + '</h2><div class="tags"><span>' + FACNAME[p.faction] + '</span><span>军备选项 · ∞</span><span>' + a.type + (a.spell_speed ? ' · ' + speedLabel(a.spell_speed) : '') + '</span></div></div></div>'
    + '<div class="dbody">' + stats + '<div class="drules">' + escAttr(a.effect) + '</div>'
    + '<div class="dflavor">军备选项：不占用手牌上限，消耗军备值（回合末未用完的能量 1:1 转入，上限 ' + RN.SUPPLY_CAP + '）打出；用后不进入弃牌堆，每回合可再次使用。</div>'
    + (a.hook ? '<div class="dhint" style="text-align:left;color:var(--ink2);padding-top:10px;line-height:1.6">设计意图：' + escAttr(a.hook) + '</div>' : '')
    + '<div class="dhint">右键军备牌查看详情 · Esc 关闭</div></div>';
  $('#overlay').classList.add('open');
  $('#dclose').onclick = closeDetail;
}

/* ============================================================================
 * 演出层（最简：toast / 横幅 / 飘字；完整演出在下一刀补）
 * ========================================================================== */
/* ============================================================================
 * 演出层（2026-10-15）
 * 引擎是**同步跑完**的（一次 run 就把整场战斗结算掉），所以这里不可能"顺着播" ——
 * 做法是**状态差重放**：动作前记快照 → 跑 → 按前后差异把动画打在新画面上。
 * ⚠️ 动画**不参与任何判定**（不改 g、不改 DOM 的结构），只是"事后讲一遍刚才发生了什么"。
 * ========================================================================== */
var _lastBanner = null;

function snapState() {
  var m = {
    u: {}, city: [0, 0], stack: (G.stack || []).length, combat: !!(G && G.combat),
    /* ⭐ 瞬发法术不入栈 ⇒ 只能从**引擎自己写的日志**认出"这一批打出过法术"。
     *    记两个数就够：日志长度 + 最后一条（后者用来兜 800 条上限引起的位移）。 */
    logN: (G && G.log) ? G.log.length : 0,
    logTail: (G && G.log && G.log.length) ? G.log[G.log.length - 1] : null
  };
  G.players.forEach(function (p) {
    m.city[p.idx] = p.cityHp;
    M.benchUnits(p).concat(M.fieldUnits(p)).forEach(function (u) {
      m.u[u.uid] = {
        hp: u.hp, maxHp: u.maxHp, atk: u.atk, zone: u.zone, cardId: u.cardId, name: u.name, owner: u.owner,
        level: u.isCommander ? u.level : null,
        /* ⭐ 2026-11-26：本回合临时增益的**加血总量**（快照字段，不是判定数据）。
         *   `diffEvents` 靠它把「增益到期掉血」和「真挨打掉血」分开 ——
         *   LOR 口径：到期是属性重算，不进伤害通道（见 expire 事件）。 */
        tempHp: (u.temp || []).reduce(function (s, b) { return s + Math.max(0, b.hp || 0); }, 0),
        /* ⭐ 2026-11-26 P1/P2：临时**攻击**分量 + 临时**关键词**集合快照。
         *   `diffEvents` 靠 tempAtk 区分「本回合攻击到期」与「真 buff（光环/永久）」——
         *   前者产 expire.parts.atk（中性灰白），后者维持 buff（金色）。
         *   tempKw 用于识别临时关键词失效（原本零事件、玩家全程看不见的 P1 真空缺）。 */
        tempAtk: (u.temp || []).reduce(function (s, b) { return s + (b.atk || 0); }, 0),
        tempKw: (u.tempKw && u.tempKw.size) ? Array.from(u.tempKw) : [],
        slot: (u.zone === 'bench') ? M.benchSlotOf(p, u) : M.fieldSlotOf(p, u)
      };
    });
  });
  return m;
}
/* ⭐ S4a —— 对位配对表（谁撞谁）
 *   `diffEvents` 的 hurt 只带「谁受伤」，不知道「谁打的」。而引擎在 `M.run` **之前**
 *   就已经把 `G.combat.pairs` 摆好了（attackerUid / blockerUid）⇒ 在这里抄一份即可，
 *   **一行引擎规则都不用改**。
 *   ⚠️ 必须在 `M.run` 之前抄：跑完之后 `G.combat` 已经是 null。
 *   ⚠️ 做成**双向**表：一对卡互砍，两个方向都要能查到对面是谁。
 *   ⭐ S4c：顺带把「**没被格挡**的进攻者」也记下来 —— 它们是冲城的那批，演出要单独处理
 *      （它们没有"对面那张卡"，打的是城）。 */
function unitObjByUid(uid) {
  try {
    for (var i = 0; i < 2; i++) {
      var p = (G && G.players) ? G.players[i] : null;
      if (!p) continue;
      var arr = (p.field || []).concat(p.bench || []);
      for (var j = 0; j < arr.length; j++) if (arr[j] && arr[j].uid === uid) return arr[j];
    }
  } catch (e) { }
  return null;
}
function captureCombatNow() {
  try {
    if (!G || !G.combat) return null;
    var pm = {}, un = {}, n = 0, m = 0, pc = {}, q = 0;
    (G.combat.pairs || []).forEach(function (pr) {
      if (!pr || pr.blockerUid == null || pr.attackerUid == null) return;
      pm[pr.attackerUid] = pr.blockerUid;
      pm[pr.blockerUid] = pr.attackerUid;
      n++;
      /* ⭐ v3：抄一份「无双贯穿」——攻击者带【无双】且攻击力 > 格挡者战前血量。
       *   这次城伤不是"漏过去冲城"，而是**同一次撞击的力继续走**，演出要换成横向波。
       *   ⛔ 判定条件必须与引擎 2376-2377 一致（hasKw(a,'无双') && a.atk - hpBefore > 0）。 */
      var att = unitObjByUid(pr.attackerUid), blk = unitObjByUid(pr.blockerUid);
      if (att && blk && M.hasKw(att, '无双') && att.atk > blk.hp) {
        pc[pr.attackerUid] = { blocker: pr.blockerUid, owner: att.owner };
        q++;
      }
    });
    (G.combat.attackers || []).forEach(function (u) {
      if (!u || u.uid == null) return;
      if (pm[u.uid] != null) return;                      // 有格挡者 ⇒ 打的是单位，不是城
      un[u.uid] = u.owner; m++;
    });
    if (!n && !m) return null;
    return { pairOf: n ? pm : null, unblocked: m ? un : null, pierce: q ? pc : null };
  } catch (e) { return null; }
}
function capturePairsNow() { var r = captureCombatNow(); return r ? r.pairOf : null; }
/* ⭐ S5b —— **瞬发法术**：它不入栈，所以只能从引擎日志认。
 *   引擎出牌时写的是「P1 打出法术【X】（瞬发）」/「P1 打出军备选项【X】（瞬发）」——
 *   ⛔ 两种都要认：军备法术就是常规法术牌，只是从军备值拿到，不该被漏掉。
 *   ⚠️ 文本耦合：认不出来就**什么都不做**（退回原状），绝不崩、绝不编。 */
var SPELL_LOG_RE = /打出(?:法术|军备选项)【([^】]+)】（([^）]*)）/;
function newLogLines(b, a) {
  try {
    var L = (G && G.log) ? G.log : null;
    if (!L || !a || a.logN == null) return [];
    var start = (b && b.logN != null) ? b.logN : 0;
    // 被 800 条上限 shift 过 ⇒ 长度对不上，退化成"从尾部往前找上一条已知日志"
    if (start > 0 && L[start - 1] !== b.logTail) {
      start = 0;
      if (b && b.logTail) {
        for (var i = L.length - 1; i >= 0; i--) { if (L[i] === b.logTail) { start = i + 1; break; } }
      }
      if (!start) start = Math.max(0, L.length - 40);
    }
    var end = (a.logN > start) ? Math.min(a.logN, L.length) : L.length;
    return L.slice(start, end);
  } catch (e) { return []; }
}
function instantSpellsFrom(b, a) {
  try {
    var lines = newLogLines(b, a);
    if (!lines.length) return null;
    var out = [];
    for (var i = 0; i < lines.length; i++) {
      var m = SPELL_LOG_RE.exec(lines[i] || '');
      if (!m) continue;
      if ((m[2] || '').indexOf('瞬发') < 0) continue;          // 入栈的那些已经由 ctx.spells 覆盖
      if (((lines[i + 1] || '')).indexOf('打不出') >= 0) continue;   // 打出失败的那次不演
      var om = /^P(\d) /.exec(lines[i]);
      out.push({ name: m[1], kind: '法术', casterIdx: om ? (+om[1] - 1) : null, ids: [], cardId: null });
    }
    if (!out.length) return null;
    /* 目标只能**在没有战斗的批次里**安全推断：这一批没有任何对撞，那 hp/atk 的变化就只可能来自这张法术。
     * 有战斗（拍 5 / 拍 7 打的瞬发）⇒ 分不清是谁打的 ⇒ 只报名字，不放光点（不猜）。 */
    if (out.length === 1) {
      /* ① 最优：出牌那一刻 UI 就知道玩家选了谁 ⇒ 直接用，不用猜（精确） */
      if (a && a.castTgt && a.castTgt.length) out[0].ids = a.castTgt.slice();
      /* ② 兜底（AI 的瞬发法术没有点击路径）：只在**整批只有一个单位发生变化**时才敢认 ——
       *    多一个变化就分不清是谁被打的，宁可只报名字也不猜错对象。 */
      else if (b && a && !b.combat && !a.combat) {
        var ids = [];
        Object.keys(a.u).forEach(function (k) {
          var u0 = b.u[k], u1 = a.u[k];
          if (!u0 || !u1) return;
          if (u1.hp !== u0.hp || u1.atk !== u0.atk) ids.push(+k);
        });
        if (ids.length === 1) out[0].ids = ids;
      }
    }
    return out;
  } catch (e) { return null; }
}
/* ⭐ S4d —— 先制段（疾步）的**成员表**
 *   引擎把打击分两段：有【疾步】的单位在**先制段**打，其余在**普通段**打（每个单位每场只打一次）。
 *   但 `diffEvents` 的 hurt 是**按 uid 排**的，跟段序无关 ⇒ 回放时"谁先打"是假的。
 *   这里抄两样东西：
 *     quick[uid]   —— 这个单位有没有【疾步】（= 它在先制段出手）
 *     pairAtk[uid] —— 这个单位所属那一对的**进攻方 uid**（引擎段内就是按它的战场序号从左到右）
 *   ⛔ 纯只读；`M.hasKw` 是引擎自己导出的，不新增任何规则。 */
function captureQuickNow() {
  try {
    if (!G || !G.combat) return null;
    var quick = {}, pairAtk = {}, n = 0;
    var byUid = {};
    G.players.forEach(function (p) {
      M.benchUnits(p).concat(M.fieldUnits(p)).forEach(function (u) { if (u && u.uid != null) byUid[u.uid] = u; });
    });
    var flag = function (uid) {
      var u = byUid[uid];
      try { return !!(u && M.hasKw && M.hasKw(u, '疾步')); } catch (e) { return false; }
    };
    (G.combat.attackers || []).forEach(function (u) { if (u && u.uid != null) quick[u.uid] = flag(u.uid); });
    (G.combat.pairs || []).forEach(function (pr) {
      if (!pr || pr.attackerUid == null) return;
      pairAtk[pr.attackerUid] = pr.attackerUid;
      if (pr.blockerUid != null) {
        pairAtk[pr.blockerUid] = pr.attackerUid;
        quick[pr.blockerUid] = flag(pr.blockerUid);       // 格挡者也可能是疾步（它在先制段反击）
      }
      n++;
    });
    return n ? { quick: quick, pairAtk: pairAtk } : null;
  } catch (e) { return null; }
}
/* ⭐ S5 —— 这一批**结算了哪几条法术、打的是谁**
 *   `diffEvents` 的 `cast` 是一条**没有内容**的事件（栈变短了就 push 一条）⇒ 演出只能说"法术结算"。
 *   和 S4a 的配对表同一个思路：`M.run` 之前栈还是完整的，先把「栈顶 → 栈底」抄一份，
 *   再按 `b.stack - a.stack` 取"这一批真正结算掉的那几条"（栈顶先结算）。
 *   ⛔ 只读，不改引擎、不改栈。 */
function captureStackNow() {
  try {
    if (!G || !G.stack || !G.stack.length) return null;
    var out = [];
    for (var i = G.stack.length - 1; i >= 0; i--) {          // 栈顶先结算
      var it = G.stack[i];
      if (!it) continue;
      /* ⚠️ 真法术入栈时 `card` 是**手牌实例**（`{uid, def, cardId, …}`），名字在 `card.def.name` 里；
       *    `card.name` 只有本探针造的桩才有 ⇒ 两个都要认，否则永远显示成「法术」。 */
      var nm = '法术';
      if (it.card) nm = it.card.name || (it.card.def && it.card.def.name) || it.skillName || '法术';
      else if (it.skillName) nm = it.skillName;
      nm = String(nm);
      var ids = [];
      if (it.targets) {
        it.targets.forEach(function (t) {
          var uid = (t && typeof t === 'object') ? t.uid : t;
          if (uid != null && !isNaN(+uid)) ids.push(+uid);
        });
      }
      /* kind：有 card = 法术（含军备法术），没 card 只有 skillName = 单位触发的技能。
       * ⛔ 军备**不另立一类** —— 它就是法术，只是从军备值拿到的。 */
      var cid = it.card ? (it.card.cardId || (it.card.def && it.card.def.id) || null) : null;
      out.push({
        name: nm, ids: ids, kind: it.card ? '法术' : '技能', cardId: cid,
        casterIdx: (it.caster && it.caster.idx != null) ? it.caster.idx : null,
        srcUid: (it.src && it.src.uid != null) ? it.src.uid : null
      });
    }
    return out.length ? out : null;
  } catch (e) { return null; }
}
/* ⭐ S4a —— 对撞：出手方前冲 → 接触爆光 → 伤害数字才出现 → 弹回
 *   ⛔ 只用 animation 里的 transform（`.cc.striking` + CSS 变量 `--lx/--ly`），
 *      不动 layout、不改任何判定；类名在 250ms 后强制摘掉，绝不留位移残留。
 *   ⚠️ 找不到对手 / 无尺寸（jsdom）时**直接落地**，不影响伤害数字出现。
 *   ⭐ 2026-11-21 PR：新增 preRect 参数（战前位置快照）。
 *      —— 塌批（摆人+结算同批）会先 render，卡已被挪回军营/移除，此时 DOM 量不到战场位置
 *      ⇒ 原来 dist<24 直接落地 ⇒ **玩家看不到碰撞**（实测位移 0px）。现在用快照的两点算距离，
 *      并在"卡已不在战场"时用**冲刺体**（临时副本）从战前起点冲到落点，碰撞照常演。 */
/* ⭐ 2026-11-25 碰撞 v3：一次攻击 = 一段 260ms（接近 80 / 冲击 100 / 回位 80）。
 *   冲刺 80ms 到接触点、立刻回位 80ms —— **接触处不停顿**（旧版 96 冲 + 53 保持 + 91 回）。 */
/* ⭐ 2026-11-29 v4【对撞可感知性】：160ms/80ms 冲完即回、接触零停顿，同轨对位只冲 15px
 *   （卡宽 113 的 13%）⇒ 25fps 录屏与人眼都看着"卡没动、只有死亡翻转"。
 *   现在：接触处保持 70ms（动画 15%–65% 停在落点），总时长 260ms；冲程见 strikeAt 的 px 公式。 */
var STRIKE_MS = 260, STRIKE_HIT = 100, STRIKE_PX = 26;
function strikeAt(atkEl, hurtEl, onHit, cold, preAtk, preHurt, oneSided) {
  var done = false;
  function fin() { if (done) return; done = true; if (onHit) { try { onHit(); } catch (e) { } } }
  try {
    if (!atkEl || !hurtEl) return fin();
    var ar0 = atkEl.getBoundingClientRect(), hr0 = hurtEl.getBoundingClientRect();
    // 卡还要不要在"战场原位"做动作？不在（已回营/被移除）就用冲刺体替代
    var atkOnField = !!atkEl.closest('.lane');
    var useProxy = !atkOnField && !!(preAtk && preHurt);
    var ar = useProxy ? preAtk : ar0, hr = useProxy ? preHurt : hr0;
    if (!ar.width || !hr.width) return fin();
    var dx = (hr.left + hr.width / 2) - (ar.left + ar.width / 2);
    var dy = (hr.top + hr.height / 2) - (ar.top + ar.height / 2);
    var dist = Math.sqrt(dx * dx + dy * dy);
    if (dist < 24) return fin();                              // 两张卡叠在一起：没有"冲过去"这回事
    /* ⭐ v3：冲刺距离按**边缘空隙**算，不按中心距 —— 旧版 min(26, dist*.18) 让双方各冲 26，
     *   而间隙只有 36~54 ⇒ 两张卡互相插进去（实测重叠 16~24px）。现在：
     *   · 单方推进（这一组只有一条 hurt）→ 冲到底留 6px 缝；
     *   · 双方对冲（两条 hurt）→ 各冲一半留 6px 缝。
     *   ⇒ 永远刚好接触，不会穿模。 */
    var gapPx = dist - (ar.width + hr.width) / 2;
    if (gapPx < 2) return fin();                              // 已经贴住，没有"冲"这回事
    /* ⭐ 2026-11-29 v4：双向对撞也必须有**看得见**的冲程。
     *   旧公式 `gapPx/2-3` 在同轨对位（间隙 36px）只给 15px = 卡宽 13% ⇒ 看着像没撞。
     *   现在：按卡宽保底 22%（1280 视口 ≈25px、2560 ≈38px），仍不超过边缘空隙 + 少量重叠，
     *   避免两卡插穿；单向推进冲到底留 6px 缝。 */
    var minVisible = Math.round(ar.width * 0.22);
    var px = oneSided ? (gapPx - 6) : (gapPx / 2 - 3);
    px = Math.max(minVisible, px);
    px = Math.min(px, gapPx + 10, dist * 0.55);
    if (useProxy) {
      /* ⭐ PR：卡已不在战场（塌批先 render 了）⇒ 造一个**冲刺体**从战前起点冲到落点。
       *   这样"谁撞谁"依然看得见，且动作发生在战场原位（不会跑到军营去动）。 */
      var proxy = document.createElement('div');
      proxy.className = 'cc strike-proxy';
      var pImg = atkEl.querySelector('.ca img');
      proxy.innerHTML = '<div class="ca">' + (pImg ? '<img src="' + pImg.getAttribute('src') + '" alt="">' : '') + '</div>';
      proxy.style.cssText = 'position:fixed;pointer-events:none;z-index:120;'
        + 'left:' + ar.left + 'px;top:' + ar.top + 'px;width:' + ar.width + 'px;height:' + ar.height + 'px;'
        + 'transition:transform ' + STRIKE_HIT + 'ms cubic-bezier(.4,0,.2,1)';
      document.body.appendChild(proxy);
      fxTimers.push(setTimeout(function () { if (proxy.parentNode) proxy.parentNode.removeChild(proxy); }, STRIKE_MS + 220));
      // 下一帧再位移（保证 transition 生效）
      requestAnimationFrame(function () {
        proxy.style.transform = 'translate(' + (dx / dist * px).toFixed(1) + 'px,' + (dy / dist * px).toFixed(1) + 'px)';
      });
      try { SFX.play('attack'); } catch (err) { }
      var cx2 = ((ar.left + ar.width / 2) + (hr.left + hr.width / 2)) / 2;
      var cy2 = ((ar.top + ar.height / 2) + (hr.top + hr.height / 2)) / 2;
      fxTimers.push(setTimeout(function () { impactAt(cx2, cy2, cold); fin(); }, STRIKE_HIT));
      return;
    }
    atkEl.style.setProperty('--lx', (dx / dist * px).toFixed(1) + 'px');
    atkEl.style.setProperty('--ly', (dy / dist * px).toFixed(1) + 'px');
    /* ⛔ 两条动画（`.striking` / `.hurt-hit`）都写在 `.cc` 的 animation 上 ⇒ 后注入的规则会赢。
     *    实测：同一张卡先挨打（.hurt-hit，260ms）再出手时，如果不摘掉 .hurt-hit，
     *    它的前冲**完全播不出来**（U47 位移从 26px 掉到 7px）。两者必须互斥。 */
    atkEl.classList.remove('striking', 'hurt-hit');
    void atkEl.offsetWidth;                                   // 强制回流：同一张卡连打两次也能重播
    atkEl.classList.add('striking');
    fxTimers.push(setTimeout(function () { atkEl.classList.remove('striking'); }, STRIKE_MS + 40));
    try { SFX.play('attack'); } catch (err) { }               // ⭐ A6：音效终于落在"打击"这一刻
    var cx = ((ar.left + ar.width / 2) + (hr.left + hr.width / 2)) / 2;
    var cy = ((ar.top + ar.height / 2) + (hr.top + hr.height / 2)) / 2;
    fxTimers.push(setTimeout(function () { impactAt(cx, cy, cold); fin(); }, STRIKE_HIT));
  } catch (e) { fin(); }
}
/* ⭐ S4b —— 受击：被打的那张卡自己要有反应（朝出手方的**反方向**弹一下 + 卡面闪血光）
 *   ⛔ 只动 transform / filter（不动 layout、不改 DOM 结构）；
 *   ⚠️ 撞人的 `.striking` 与挨打的 `.hurt-hit` 都写在 `.cc` 的 transform 上 ⇒ 互相摘掉，绝不叠。
 *   ⚠️ 没有对手（法术伤害 / 城邦）时给一个向下的小顿挫，保证"受击"这件事永远有反馈。 */
var HURT_MS = 140;
/* ⭐ 2026-11-20 P0a：血条同步 —— 战斗"先演后画"期间（render 被推迟），让卡面血量跟着伤害数字走。
 *   显示值 = 战前血量 − 演出层累计变化（ctx.hpAccum），逐段更新；最终 render() 会用引擎真实值收口。
 *   ⛔ 只改 .stp.hp 的文本与 .hurt 类，不动布局、不触发 render（U55 演出期锁渲染铁律）。 */
function paintHpNow(el, uid, ctx) {
  try {
    if (!el || !ctx || !ctx.startHp) return;
    var st = ctx.startHp[uid];
    if (!st) return;
    var hp = st.hp - (ctx.hpAccum[uid] || 0);
    /* ⭐ 2026-11-25 不屈：被不屈救过的单位**最低停在 1**。
     *   ⛔ 旧口径一律 Math.max(0, …) ⇒ 8 攻打 2 血不屈：血条 2 → 0 →（收口时才）1，
     *      玩家看到"清空又回血"，疾步场景里甚至"0 血还在还手"。 */
    hp = (ctx.indom && ctx.indom[uid]) ? Math.max(1, hp) : Math.max(0, hp);
    var hpEl = el.querySelector ? el.querySelector('.stp.hp') : null;
    if (!hpEl) return;
    var maxHp = st.maxHp - ((ctx.maxAccum && ctx.maxAccum[uid]) || 0);
    if (maxHp < 1) maxHp = 1;
    hpEl.innerHTML = hp + '<small>/' + maxHp + '</small>';
    if (hp < maxHp) hpEl.classList.add('hurt'); else hpEl.classList.remove('hurt');
  } catch (e) { }
}
/* ⭐ 2026-11-28：攻击力即时落数 —— `buff` 事件的"数字面"（用户报"增益数字没变就开撞"）。
 *   ⛔ 只改 `.stp.atk` 文本 + 一个短高亮类，**不动布局、不触发 render**（U55 演出期锁渲染铁律）。
 *   与 paintHpNow 同源：显示 = 战前快照 − 本批累计变化（n 正 = 加攻 ⇒ 累计为负）。
 *   ⚠️ 高亮是 `.atk-bump`（金色描边 + 轻微放大 460ms），刻意与受伤的闪红区分开。 */
function paintAtkNow(el, uid, ctx) {
  try {
    if (!el || !ctx || !ctx.startAtk) return;
    var st = ctx.startAtk[uid];
    if (st == null) return;
    var atkEl = el.querySelector ? el.querySelector('.stp.atk') : null;
    if (!atkEl) return;
    var atk = Math.max(0, st - (ctx.atkAccum[uid] || 0));
    atkEl.textContent = '⚔' + atk;
    atkEl.classList.remove('atk-bump');
    void atkEl.offsetWidth;                      // 重启动画：连续两段加成时第二下也要闪
    atkEl.classList.add('atk-bump');
    setTimeout(function () { try { atkEl.classList.remove('atk-bump'); } catch (e) { } }, 460);
  } catch (e) { }
}

/* ⭐ 2026-11-20 P0b：城邦血量同步 —— 同 paintHpNow，冲城演出期间城门数字/血条跟着 city 事件走。 */
function paintCityNow(idx, ctx) {
  try {
    if (!ctx || !ctx.startCity) return;
    var start = ctx.startCity[idx];
    if (start == null) return;
    var hp = Math.max(0, start - (ctx.cityAccum[idx] || 0));
    var city = (idx === G.human) ? $('.city.left') : $('.city.right');
    if (!city) return;
    var numEl = city.querySelector('.ghp b');
    var max = (G.players[idx] && G.players[idx].maxCityHp) || start;
    if (numEl) numEl.textContent = hp;
    var spanEl = city.querySelector('.hp-line span');
    if (spanEl) spanEl.textContent = '/ ' + max;
    var bar = city.querySelector('.ghp i');
    if (bar) bar.style.setProperty('--citypct', (max ? (hp / max * 100) : 0).toFixed(1) + '%');
    /* 低血（≤30%）常驻搏动 —— 与 render 的 paintLowHp 同口径 */
    if (hp > 0 && hp <= max * 0.3) city.classList.add('lowhp'); else city.classList.remove('lowhp');
  } catch (e) { }
}
function hurtFx(hurtEl, n, atkEl) {
  try {
    if (!hurtEl) return;
    var px = Math.min(18, 4 + (n || 1) * 2);                // 伤害越大弹得越远（3 点→10px，7 点以上封顶 18px）
    var hx = 0, hy = Math.round(px * 0.7);                  // 默认：往下顿一下
    try {
      if (atkEl && atkEl.getBoundingClientRect) {
        var a = atkEl.getBoundingClientRect(), h = hurtEl.getBoundingClientRect();
        if (a.width && h.width) {
          var dx = (h.left + h.width / 2) - (a.left + a.width / 2);
          var dy = (h.top + h.height / 2) - (a.top + a.height / 2);
          var d = Math.sqrt(dx * dx + dy * dy);
          if (d >= 24) { hx = dx / d * px; hy = dy / d * px; }
        }
      }
    } catch (err) { }
    hurtEl.style.setProperty('--hx', hx.toFixed(1) + 'px');
    hurtEl.style.setProperty('--hy', hy.toFixed(1) + 'px');
    hurtEl.classList.remove('striking');
    hurtEl.classList.remove('hurt-hit');
    void hurtEl.offsetWidth;                                // 强制回流：连续挨两下也能重播
    hurtEl.classList.add('hurt-hit');
    fxTimers.push(setTimeout(function () { hurtEl.classList.remove('hurt-hit'); }, HURT_MS + 60));
  } catch (e) { }
}
/* ⭐ S4c —— 冲城：没被格挡的攻击者真的扑向对面城门，撞在门上，城门才掉血
 *   原来"漏过去的那个人"打城邦只有城邦自己在抖 + 一个数字，**看不出是谁冲过去的**。
 *   ⛔ 只动 transform；`--lx/--ly` 用"剩余跑道"算（`#battle` 是 `overflow:hidden`，
 *      卡一旦被推出战场边界就会被裁 ⇒ 冲到边界前 90% 就收，绝不撞墙）。
 *   ⚠️ 冲不过去的那段距离由**城门上的爆光**补上（爆光挂 body 层，不受战场裁切影响）。 */
/* ⭐ v3【无双贯穿】—— 不再"跑第二趟城"，而是**同一道冲击波横向延伸**到城门。
 *   ⛔ 挂 body + fixed（临时视觉统一口径），只动 width/opacity，不参与判定。
 *   起点 = 出手单位朝城门那一侧的边缘；终点 = 城门内缘。波到门 ⇒ 才抖 + 掉血。 */
var PIERCE_MS = 190;
function pierceWave(fromEl, cityEl, onHit) {
  var done = false;
  function fin() { if (done) return; done = true; if (onHit) { try { onHit(); } catch (e) { } } }
  try {
    if (!fromEl || !cityEl) return fin();
    if (!fromEl.getBoundingClientRect) return fin();
    var fr = fromEl.getBoundingClientRect(), cr = cityEl.getBoundingClientRect();
    if (!fr.width || !cr.width) return fin();
    var y = fr.top + fr.height * 0.46;
    var x0 = fr.left + fr.width * 0.74;
    var x1 = cr.left + 4;
    var w = Math.max(48, x1 - x0);
    var wv = document.createElement('div');
    wv.className = 'piercewave';
    /* 只给定位与终点宽度：动画全交给 .piercewave / pierceOut（CSS keyframes） */
    wv.style.cssText = 'left:' + Math.round(x0) + 'px;top:' + Math.round(y) + 'px;--pw:' + w + 'px';
    document.body.appendChild(wv);
    try { SFX.play('attack'); } catch (e) { }
    fxTimers.push(setTimeout(function () { if (wv.parentNode) wv.parentNode.removeChild(wv); }, PIERCE_MS + 220));
    fxTimers.push(setTimeout(function () { fin(); }, PIERCE_MS - 24));
  } catch (e) { fin(); }
}
var CHARGE_HIT = 130;
function chargeCity(cardEl, cityEl, onHit) {
  var done = false;
  function fin() { if (done) return; done = true; if (onHit) { try { onHit(); } catch (e) { } } }
  try {
    if (!cardEl || !cityEl) return fin();
    var cr = cardEl.getBoundingClientRect(), er = cityEl.getBoundingClientRect();
    if (!cr.width || !er.width) return fin();
    var dx = (er.left + er.width / 2) - (cr.left + cr.width / 2);
    var sx = dx >= 0 ? 1 : -1;
    // 跑道：卡朝城门那一侧到战场边界还剩多少（留 6px 余量，绝不越界被裁）
    var bt = $('#battle');
    var room = 140;
    if (bt) {
      var br = bt.getBoundingClientRect();
      room = sx > 0 ? (br.right - (cr.left + cr.width) - 6) : ((cr.left - br.left) - 6);
    }
    var px = Math.max(30, Math.min(140, Math.round(room * 0.9)));
    cardEl.style.setProperty('--lx', (sx * px) + 'px');
    cardEl.style.setProperty('--ly', '0px');
    cardEl.classList.remove('striking', 'hurt-hit');
    void cardEl.offsetWidth;
    cardEl.classList.add('striking');
    fxTimers.push(setTimeout(function () { cardEl.classList.remove('striking'); }, STRIKE_MS + 140));
    try { SFX.play('attack'); } catch (err) { }
    // 爆光落在"城门朝战场那一侧的边缘"，不在两张卡中间
    var hx = sx > 0 ? (er.left + er.width * 0.12) : (er.left + er.width * 0.88);
    var hy = er.top + er.height * 0.46;
    fxTimers.push(setTimeout(function () { impactAt(hx, hy); fin(); }, CHARGE_HIT));
  } catch (e) { fin(); }
}
/* ⭐ S5 —— 法术演出：报出法术名 → 金色光点从战场中央飞向每个目标 → 各自炸开
 *   ⛔ 光点/法术名都挂 **body 层 + fixed**（临时视觉统一口径），只动 transform / opacity。
 *   ⚠️ 光点**同时出发、同时落地**：`diffEvents` 只有"每个单位的净变化"，没有"这一发打了谁多少"，
 *      所以这里**不负责数字**（数字仍由 hurt / heal 事件按自己的节拍出现）。
 *      好处：目标顺序和我们没算准的结算顺序不会互相打脸。
 *   ⚠️ 目标已经不在画面上（法术把它打死了且批次已 render）就跳过那个光点，
 *      但**法术名和中央光一定照演** —— 不能因为找不到目标就什么都不发生。 */
var ORB_MS = 240;
function orbTo(x0, y0, x1, y1, onLand) {
  try {
    var d = document.createElement('div');
    d.className = 'spellorb';
    d.style.left = Math.round(x0 - 7) + 'px';
    d.style.top = Math.round(y0 - 7) + 'px';
    document.body.appendChild(d);
    var dx = Math.round(x1 - x0), dy = Math.round(y1 - y0);
    var a = d.animate([
      { transform: 'translate(0,0) scale(.45)', opacity: 0.25 },
      { transform: 'translate(' + Math.round(dx * 0.18) + 'px,' + Math.round(dy * 0.18) + 'px) scale(1)', opacity: 1, offset: 0.3 },
      { transform: 'translate(' + dx + 'px,' + dy + 'px) scale(1.1)', opacity: 1 }
    ], { duration: ORB_MS, easing: 'cubic-bezier(.35,.1,.55,1)', fill: 'forwards' });
    a.onfinish = function () { if (d.parentNode) d.parentNode.removeChild(d); if (onLand) { try { onLand(); } catch (e) { } } };
    fxTimers.push(setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, ORB_MS + 320));
  } catch (e) { if (onLand) { try { onLand(); } catch (err) { } } }
}
function spellNameAt(x, y, txt) {
  try {
    var d = document.createElement('div');
    d.className = 'spellname';
    d.textContent = txt;
    d.style.left = Math.round(x) + 'px';
    d.style.top = Math.round(y - 40) + 'px';
    d.style.zIndex = '151';
    document.body.appendChild(d);
    fxTimers.push(setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1250));
  } catch (e) { }
}
/* 卡面美术：常规牌走 `ART[id]`，军备牌走 `ARM_ART['阵营-档位']`（cardId 形如 `ARM SD-1`）。
 *   ⛔ 军备**不是特例**，只是"从哪儿拿到这张牌"不同；这里只是两种取图路径都要认。 */
function artOfCardId(id) {
  try {
    if (!id) return null;
    if (typeof ART !== 'undefined' && ART[id]) return ART[id];
    var a = armUnitImg(id);
    if (a) return a;
  } catch (e) { }
  return null;
}
var _artByName = null;
function artOfName(nm) {                                  // 从日志只拿到名字时用
  try {
    if (!_artByName) {
      _artByName = {};
      try { Object.keys(M.CARD).forEach(function (k) { var c = M.CARD[k]; if (c && c.name && ART[k]) _artByName[c.name] = ART[k]; }); } catch (e) { }
      try { if (M.ARM) Object.keys(M.ARM).forEach(function (k) { var a = M.ARM[k]; if (a && a.name && ARM_ART[k]) _artByName[a.name] = ARM_ART[k]; }); } catch (e) { }
    }
    return _artByName[nm] || null;
  } catch (e) { return null; }
}
/* ⭐ S5b —— 法术/技能的**来源点**
 *   法术在玩家手里，由玩家代表城邦打出 ⇒ 从**施放者的城邦内侧**浮出；
 *   技能长在单位身上 ⇒ 从**那个单位**浮出。
 *   ⛔ 原来那团"战场正中的金光"是**无源**的，还让敌方施法和我方施法长得一模一样。
 *   ⚠️ 来源元素找不到（单位已离场）就退回城邦，再找不到才退回战场中央 —— 不猜，也不消失。 */
function castSourceOf(sp) {
  try {
    if (sp && sp.srcUid != null) {
      var u = elByUid(sp.srcUid);
      if (u) {
        var ur = u.getBoundingClientRect();
        if (ur.width) return { x: ur.left + ur.width / 2, y: ur.top + ur.height / 2, dir: 0 };
      }
    }
  } catch (e) { }
  try {
    var mine = (sp && sp.casterIdx != null && typeof G !== 'undefined' && G) ? (sp.casterIdx === G.human) : true;
    var c = $(mine ? '.city.left' : '.city.right');
    if (c) {
      var cr = c.getBoundingClientRect();
      if (cr.width) {
        /* 起点取**城门朝战场那一侧的边缘**（图贴在门上），dir 用来把法术名挪进战场一侧 ——
         * ⚠️ 名字压在城邦立绘上会被切成半截（实测）。 */
        return { x: mine ? cr.right : cr.left, y: cr.top + cr.height * 0.46, dir: mine ? 1 : -1 };
      }
    }
  } catch (e) { }
  var host = $('#battle');
  if (host) {
    var br = host.getBoundingClientRect();
    return { x: br.left + br.width / 2, y: br.top + br.height * 0.42, dir: 0 };
  }
  return { x: window.innerWidth / 2, y: window.innerHeight / 2, dir: 0 };
}
/* 法术/技能的图标从来源浮起（一次性的小卡面，纯装饰、无 data-uid） */
function spellIconAt(x, y, src) {
  try {
    if (!src) return;
    var d = document.createElement('div');
    d.className = 'spellIcon';
    d.style.left = Math.round(x) + 'px';
    d.style.top = Math.round(y) + 'px';
    d.style.backgroundImage = 'url("' + src + '")';
    document.body.appendChild(d);
    fxTimers.push(setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1000));
  } catch (e) { }
}
/* ⭐ S5 —— 法术/技能演出：从**来源**浮出名字与图标 → 光点飞向每个目标 → 各自炸开
 *   ⚠️ 光点**同时出发、同时落地**：`diffEvents` 只有"每个单位的净变化"，没有"这一发打了谁多少"，
 *      所以这里**不负责数字**（数字仍由 hurt / heal 事件按自己的节拍出现）。
 *   ⚠️ 目标已经不在画面上（被打死且批次已 render）就跳过那个光点 —— 但**名字和图标照演**。 */
function castFx(sp) {
  try {
    var kind = sp.kind || '法术';
    feedAdd('<b class="s">' + escAttr(kind) + '</b> ' + escAttr(sp.name));
    var pt = castSourceOf(sp);
    // 名字往战场里让一点：压在城邦立绘上会被切成半截（实测）
    spellNameAt(pt.dir ? (pt.x + pt.dir * 92) : pt.x, pt.y, kind + ' · ' + sp.name);
    spellIconAt(pt.x, pt.y, artOfCardId(sp.cardId) || artOfName(sp.name));
    var ids = (sp.ids || []).slice(0, 8);              // 极端多目标别一次放几十个光点
    var live = 0;
    ids.forEach(function (uid) {
      var el = elByUid(uid);
      if (!el) return;
      var r = el.getBoundingClientRect();
      if (!r.width) return;
      live++;
      var tx2 = r.left + r.width / 2, ty2 = r.top + r.height / 2;
      orbTo(pt.x, pt.y, tx2, ty2, function () { impactAt(tx2, ty2); });
    });
    return live;
  } catch (e) { return 0; }
}
/* 接触点爆光：**挂 body 层 + position:fixed**（与 `floatOn` 同一套做法）
 *   硬理由只有一条：`.dmgnum` 挂 `.niche`（`overflow:hidden`）会被裁 —— 真实时间 + 5×5 命中测试证过（台账 #47 / U36）。
 *   其余位置统一挂 body 是**为了统一与稳妥**，不是因为 `#battle` 有问题。
 *   ✏️ 改判留痕（10-30）：曾记「`.castburst` 挂 `#battle` 完全画不出来，换纯红 + z-index 9999 也没用」——
 *      该结论**已作废**：那两个观测都来自"暂停动画后截图"，而暂停只改计算样式、不重绘。
 *      真实播放实测 `.castburst.go` 挂 `#battle` 正常显示。**别用暂停截图判定可见性。** */
function impactAt(cx, cy, cold) {
  try {
    if (!isFinite(cx) || !isFinite(cy)) return;
    var d = document.createElement('div');
    d.className = 'castburst hit' + (cold ? ' cold' : '');
    d.style.position = 'fixed';
    d.style.left = Math.round(cx) + 'px';
    d.style.top = Math.round(cy) + 'px';
    d.style.zIndex = '150';
    document.body.appendChild(d);
    fxTimers.push(setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 420));
  } catch (e) { }
}
function diffEvents(b, a) {
  var ev = [];
  Object.keys(b.u).forEach(function (k) {
    var u0 = b.u[k], u1 = a.u[k];
    // ⭐ 2026-10-30 修：die 事件必须带 uid。原来只 push 了 u（快照条目里**没有 uid**，uid 只存在于键名上）
    //    ⇒ oneEvent 里 `elByUid(e.u.uid)` 永远是 undefined ⇒ **阵亡金环（deathRing）从来没播过**。
    if (!u1) { ev.push({ t: 'die', uid: +k, u: u0 }); return; }
    /* ⭐ 2026-11-26 P1/P2：一次「本回合到期」可能同时含 生命 / 攻击 / 关键词 三分量，
     *   先在这里收集 parts，末尾合并成**一条** expire（避免同一单位演出三次、战报刷三行）。
     *   U79 依赖的 `n`/`dMax`/`cause` 全部保留。 */
    var expParts = null, expCause = null, expDMax = 0, expHp = 0;
    if (u1.hp < u0.hp) {
      /* LOR 口径：**上限下降导致的掉血不是伤害**。判据：伤害只降 hp、从不降 maxHp；
       *   maxHp 下降 ⇒ 属性撤销（临时增益到期 / 永久减益）。 */
      var dHp = u0.hp - u1.hp;
      var dMax = (u0.maxHp || 0) - (u1.maxHp || 0);
      var dTemp = Math.max(0, (u0.tempHp || 0) - (u1.tempHp || 0));
      if (dMax > 0) {
        expParts = expParts || {}; expParts.hp = dHp; expHp = dHp; expDMax = dMax;
        expCause = dTemp > 0 ? 'temp' : 'stat';
      } else {
        ev.push({ t: 'hurt', uid: +k, n: dHp, name: u0.name, owner: u0.owner });
      }
    }
    else if (u1.hp > u0.hp) ev.push({ t: 'heal', uid: +k, n: u1.hp - u0.hp, name: u0.name, owner: u0.owner });   // ⭐ buff/回复可见化
    if (u1.zone !== u0.zone) ev.push({ t: 'move', uid: +k, to: u1.zone, from: u0.zone, name: u0.name, owner: u0.owner });
    /* ⭐ S7a + 2026-11-26 P2：攻击力变化分两路。
     *   真 buff（光环 / 永久增益 / 法术加攻）→ 维持金色 `buff`；
     *   本回合到期（快照 tempAtk 归零，且它的变化量 == 攻击变化量）→ `expire.parts.atk`（中性灰白）。
     *   ⚠️ 双向都认：`+3/+0` 到期 atk 8→5（tempAtk 3→0，变化 −3）；
     *      `−2/−0` 减益到期 atk 3→5（tempAtk −2→0，变化 +2）—— 后者方向绝不能写成金色 +N。
     *   判据用「tempAtk 变化 == 攻击变化 且 tempAtk 确实变了」，真 buff 的 tempAtk 不变 ⇒ 仍走金色。 */
    if (u0.atk != null && u1.atk != null && u1.atk !== u0.atk) {
      var dAtk = u1.atk - u0.atk;
      var t0 = u0.tempAtk || 0, t1 = u1.tempAtk || 0;
      var tempDelta = t1 - t0;
      if (tempDelta !== 0 && Math.abs(tempDelta - dAtk) < 1e-6) {
        expParts = expParts || {}; expParts.atk = dAtk;   // 负=增益到期回落，正=减益到期回涨
        if (!expCause) expCause = 'temp';
      } else {
        ev.push({ t: 'buff', uid: +k, n: dAtk, name: u0.name, owner: u0.owner });
      }
    }
    /* ⭐ 2026-11-26 P1：临时关键词失效（原本零事件、全程不可见）。
     *   只认「战前快照有、战后没有」的那些；新增的临时词属于施加，不在这里报。 */
    var kw0 = u0.tempKw || [], kw1 = u1.tempKw || [];
    var lostKw = kw0.filter(function (x) { return kw1.indexOf(x) < 0; });
    if (lostKw.length) {
      expParts = expParts || {}; expParts.kw = lostKw;
      if (!expCause) expCause = 'temp';
    }
    if (expParts) {
      var _ex = { t: 'expire', uid: +k, n: expHp, dMax: expDMax, cause: expCause || 'temp', name: u0.name, owner: u0.owner, parts: expParts };
      if (expParts.kw) _ex.kws = expParts.kw;
      ev.push(_ex);
    }
  });
  // ⭐ ③-D：**新出现的单位**原来一条事件都没有（diff 只遍历"之前就存在"的单位）⇒ 上阵没声、没动画
  Object.keys(a.u).forEach(function (k) {
    if (b.u[k]) return;
    var u1 = a.u[k];
    ev.push({ t: 'spawn', uid: +k, to: u1.zone, owner: u1.owner, name: u1.name });
  });
  [0, 1].forEach(function (i) { if (a.city[i] < b.city[i]) ev.push({ t: 'city', idx: i, n: b.city[i] - a.city[i] }); });
  if (a.stack < b.stack && b.stack > 0) ev.push({ t: 'cast' });
  Object.keys(b.u).forEach(function (k) {                     // ⭐ 统帅晋升（Lv 变化）
    var u0 = b.u[k], u1 = a.u[k];
    if (u0 && u1 && u0.level != null && u1.level != null && u1.level > u0.level) {
      ev.push({ t: 'levelup', uid: +k, lv: u1.level, name: u0.name, owner: u0.owner });
    }
  });
  return ev;
}
function elByUid(uid) { return document.querySelector('.cc[data-uid="' + uid + '"]'); }
/* ⭐ ③-B 事件时间轴：按事件类型给时长（原来一律 70ms/条 ⇒ 5 条动作 0.35 秒闪完，等于没演）
 *   取值依据：① 越"重"的事件越长（城邦 > 阵亡 > 施法 > 上阵 > 受击）
 *             ② 最短 170ms ≈ 人能辨认一次视觉变化的下限
 *             ③ 音效在 oneEvent 里同步触发 ⇒ 声画天然对齐，不需要额外对表
 *   慢放（对手回合逐动作）在基础时长上 ×1.9 + 抖动，保持"对手在思考"的节奏感。 */
var EV_MS = { hurt: 170, heal: 170, expire: 200, die: 420, city: 480, cast: 300, move: 260, levelup: 320, spawn: 90, buff: 190 };
var DEPLOY_MS = 110;   // ⭐ S3e 上阵飞行的**间隔**（原来 move 一律 260ms ⇒ 4 个单位 = 1040ms 纯格子闪光）
var DEPLOY_FLY_MS = 260;   // 上阵飞行本身的时长（比出牌 300ms 略快，一串人上阵才有"涌出去"的感觉）
function evGap(e, slow) {
  var base = EV_MS[(e && e.t) || ''] || 200;
  if (e && e.t === 'move' && e.from === 'bench' && e.to === 'field') base = DEPLOY_MS;
  return slow ? Math.round(base * 1.9 + Math.random() * 120) : base;
}
/* ⭐ 2026-10-30 演出改造 S1：两处硬门槛
 *   ① 上限 24 → MAX_FX：一次「完整形态」（栈 2 层 + 3 对位 + 冲城 + 收兵）事件数会超过 24，
 *      原来的 `ev.slice(0, 24)` 会**静默丢弃**后面的事件（表现为"后面的演出莫名其妙不播"）。
 *   ② generation token：新一批演出开始时，作废上一批**还没播到**的定时器。
 *      原先的定时器无法取消 ⇒ 连续两批演出会叠在一起播（老事件打到新画面上）。
 *   ⛔ 依然不改任何判定：整个 oneEvent 仍在 try/catch 内，且演出不写 g。 */
var MAX_FX = 64;                                   // 单批最多播多少条事件（防极端局面拖住画面）
var fxTimers = [];                                 // 当前这批的定时器，便于整体取消
function fxCancelAll() {
  for (var i = 0; i < fxTimers.length; i++) clearTimeout(fxTimers[i]);
  fxTimers = [];
}
/* ⭐ 2026-10-30 S4b 修：本批"播完"的回调必须等**最后一条事件自己的动画**播完。
 *   ⛔ 原来固定 +80ms，而后摇/闪光要 260ms ⇒ 只有一条事件的批次（例：单挑一刀）
 *      会在最后一条动画刚起步时就被 `render()` 重建 DOM，动画被拦腰砍断
 *      （实测：U48 第一版"挨打方位移=0、闪光=false"，查下来就是这个）。
 *   结算批平时被 playRetreat 的 700ms 兜住了，所以一直没暴露。 */
var FX_TAIL = 300;                                 // 覆盖最长的单事件动画（后仰/闪光 260、前冲 240）
/* ==================== ⭐ P2：事件流消费（战斗结算专用） ====================
 * 数据源换成引擎的 `G.fx`（结算时逐条 emit，带顺序/因果/伤害值/死亡位置）。
 * ⛔ 只接「战斗结算」这一条路径；其它事件仍走 diffEvents。开关 `ui.useFxStream`（默认开）。
 * ⚠️ 对账失败自动回落旧路径 —— 宁可少一点演出，也不能播错。
 * 协议见 MUF-演出事件流-架构与约束-v1.md §二。 */
/* ⭐ 2026-11-21 P2b：节奏重做 —— 用户实测「结算没有一步一步走的感觉」。
 *   原因：① 新路径多出 strike 条目，两条 strike 各占 240ms 却什么都不播（开头空等 480ms）；
 *         ② 同一对位的两条 hurt 分开播 ⇒「双向对撞」被拆成「先后撞」；
 *         ③ die(360)/city(300) 比旧路径 EV_MS 的 420/480 更快，动画没播完下一条就来了。
 *   做法：**按 pairSeq 分组**（同一对位的 strike×2 + hurt×2 归一组）⇒ 组内**同时**播（双向对撞），
 *        组与组之间留 420ms 让人看清"这一对打完了、轮到下一对"。 */
var FX_GROUP_GAP = 320;                            // 组间间隔（旧口径，已被换轨停顿取代）
var FX_LANE_GAP = 150;                             // ⭐ v3：**换轨停顿** —— 同轨连续组之间 0，换到另一条轨时插这个
var FX_STRIKE_LEAD = 80;                           // 组内：先冲撞（= STRIKE_HIT），撞击后再落数字
var FX_TAIL = 300;                                 // 覆盖最长的单事件动画（后仰/闪光 260、前冲 240）

function fxBuildGroups(list) {
  var groups = [], i = 0;
  /* ⭐ 2026-11-25 不屈：`indomitable` **不单独成组** —— 它必须和紧随的 hurt 同拍，
   *   否则会白占一个 240ms 的组，把伤害数字往后推。
   *   做法：先攒着，附加到下一个组上，由 `fxExecGroup` 在播 hurt 之前执行（血条才不会先画 0）。 */
  var pendIndom = [];
  function pushGroup(g) {
    if (pendIndom.length) { g.indom = pendIndom; pendIndom = []; }
    groups.push(g);
  }
  while (i < list.length) {
    var f = list[i];
    if (f.t === 'retreat') { i++; continue; }             // 撤离最后统一播
    if (f.t === 'indomitable') { pendIndom.push(f); i++; continue; }
    if (f.t === 'strike') {
      var seq = f.pairSeq, strikes = [], hurts = [];
      /* 收集本 pairSeq 的所有 strike（相邻）与落在同一组的 hurt（紧跟其后、且 pairSeq **相同**）。
       * ⛔ 2026-11-25：原先这里写成 `(list[i].pairSeq === seq || !list[i].pairSeq)`，
       *   那个 `|| !pairSeq` 兜底会把**无编号伤害**（法术/亡语/buff 扣血，pairSeq=0或undefined）
       *   误收进当前对撞组 ⇒ 和不相干的对撞**同时播**、冲撞指向错的人。实测复现（uid9 被收进 g0）。
       *   现在只有同编号才收；无编号伤害走下面独立的 hits 组，按顺序单独播。 */
      while (i < list.length && list[i].t === 'strike' && list[i].pairSeq === seq) { strikes.push(list[i]); i++; }
      /* ⭐ 2026-11-25 修复：引擎事件序是 strike → **indomitable** → hurt（不屈判在扣血之前）。
       *   旧实现遇到 indomitable 就中断收集 ⇒ clash 组 hurts=0 空转 260ms、
       *   同一对位的第二条 hurt 被拆成独立组（双向对撞变"先后撞"）。
       *   ⇒ 收集时跳过 indomitable（它已被 pendIndom 攒着，会挂到本组同拍播）。
       * ⭐ 2026-11-28 修复【对撞被 die 打断】：引擎顺序是
       *   strike → strike → hurt(格挡者) → **die(格挡者)** → hurt(攻方)。
       *   旧实现遇到 die 就停止收 hurt ⇒ 同一对位只收到 1 条 hurt、
       *   被判成"单方出手"（实测：攻方冲 46px、格挡者只晃 16px，且延后一组）。
       *   ⇒ die 先攒进 `dies`，不打断 hurt 收集，组内演完再播翻转。 */
      var dies = [];
      while (i < list.length) {
        var nf = list[i];
        if (!nf) break;
        if (nf.t === 'hurt' && nf.pairSeq === seq) { hurts.push(nf); i++; continue; }
        if (nf.t === 'indomitable' && nf.pairSeq === seq) { pendIndom.push(nf); i++; continue; }
        if (nf.t === 'die') { dies.push(nf); i++; continue; }
        break;
      }
      pushGroup({ kind: 'clash', strikes: strikes, hurts: hurts, dies: dies });
      continue;
    }
    if (f.t === 'die') { pushGroup({ kind: 'die', f: f }); i++; continue; }
    if (f.t === 'rattle') { pushGroup({ kind: 'rattle', f: f }); i++; continue; }
    if (f.t === 'city') { pushGroup({ kind: 'city', f: f }); i++; continue; }
    if (f.t === 'hurt') { pushGroup({ kind: 'hits', hurts: [f] }); i++; continue; }
    /* ⭐ 2026-11-28：buff / heal 单独成 kind 'buff' —— 只为一个目的：给它们**更长的组时长**
     *   （320ms，见 fxGroupDur），让"数字变了"这一拍读得清，再进碰撞组。
     *   ⚠️ 同一次加成的攻/血是**两条紧邻事件**（engine buff() 先 buff 后 heal，同 uid）⇒
     *     必须合成一组同时播，否则会隔 320ms 才涨血，玩家看到"攻变了、血没变"。
     *   ⛔ 不要顺手把 240 的默认值整体改大：cast/spawn/move 也走 single，
     *      整体加 80ms 会把一回合 20+ 组拖长成十几秒（实测过）。 */
    if (f.t === 'buff' || f.t === 'heal') {
      var bgrp = { kind: 'buff', f: f, extra: [] };
      while (i + 1 < list.length && list[i + 1] && list[i + 1].t === 'heal' && list[i + 1].uid === f.uid) {
        bgrp.extra.push(list[i + 1]); i++;
      }
      i++;
      pushGroup(bgrp); continue;
    }
    pushGroup({ kind: 'single', f: f }); i++;
  }
  return groups;
}
function fxGroupDur(g) {
  /* ⚠️ 时长必须 ≥ 上一个动画播完（后仰/闪光 260、翻转 320），又不能长到让人等——
   *   实测一回合 20 组：380×20 ≈ 7.6s（可接受）；之前 670×20 ≈ 13s 太拖。 */
  if (g.kind === 'clash') return STRIKE_MS + 100;          // v3：冲刺 160 + 余波/数字 100 = 260
  if (g.kind === 'die') return 200;                        // v3：翻倒压短（撞→翻倒原本 360 太拖）
  if (g.kind === 'rattle') return 420;
  if (g.kind === 'city') return 380;
  if (g.kind === 'hits') return 300;
  /* ⭐ 2026-11-28：增益/回血 240 → **320ms** —— 玩家要看清"卡面攻/血数字已经变了"，
   *   才进下一组碰撞。240 的旧值里，数字刚落下就被撞飞，读不出因果。 */
  if (g.kind === 'buff') return 320;
  return 240;
}

function playFxStream(fxList, done, ctx) {
  if (!fxList || !fxList.length) { if (done) { try { done(); } catch (e) { } } return; }
  ctx = ctx || {};
  fxCancelAll();
  var gen = (ui.fxGen = (ui.fxGen || 0) + 1);
  var list = fxList.slice(0, MAX_FX);
  var retreats = [], deadUids = [];
  list.forEach(function (f) {
    if (f.t === 'retreat') retreats.push({ t: 'move', uid: f.uid, from: 'field', to: 'bench', name: f.name, owner: f.owner });
    if (f.t === 'die') deadUids.push(f.uid);
  });
  var groups = fxBuildGroups(list);
  var d = 0, curLane = null;
  ui.fxBusy = true;
  groups.forEach(function (g) {
    /* ⭐ v3【换轨停顿】—— 同一条轨的连续组（疾步先制→普通、撞→翻倒→冲城）**紧接**；
     *   换到另一条轨时插 150ms。这是整套演出里**唯一保留的停顿**（接触处是 0）。
     *   轨号取自 clash 组的 pairSeq（引擎按 pseq*10+phase 编号）；die/city 继承当前轨。 */
    var lane = null;
    if (g.kind === 'clash' && g.strikes && g.strikes[0] && g.strikes[0].pairSeq) {
      lane = Math.floor(g.strikes[0].pairSeq / 10);
    }
    if (lane == null) lane = curLane;
    if (curLane != null && lane != null && lane !== curLane) d += FX_LANE_GAP;
    var at = d;
    fxTimers.push(setTimeout(function () {
      if (gen !== ui.fxGen) return;
      try { fxExecGroup(g, ctx); } catch (e) { /* 演出不参与判定 */ }
    }, at));
    d += fxGroupDur(g);
    curLane = lane;
  });
  fxTimers.push(setTimeout(function () {
    if (gen !== ui.fxGen) return;
    if (retreats.length) {
      playRetreat(retreats, deadUids, function () {
        if (gen === ui.fxGen) { ui.fxBusy = false; fxTimers = []; if (done) { try { done(); } catch (e) { } } }
      });
    } else {
      ui.fxBusy = false; fxTimers = [];
      if (done) { try { done(); } catch (e) { } }
    }
  }, d + FX_TAIL));
}

function fxExecGroup(g, ctx) {
  /* ⭐ 2026-11-25 不屈：不屈碎光必须在同组的 hurt **之前**跑 —— 它会把 uid 标进 ctx.indom，
   *   后面的 paintHpNow 才知道"这一下最低停在 1"。 */
  if (g.indom) g.indom.forEach(function (f) { indomFx(f, ctx); });
  if (g.kind === 'clash') {
    /* 组内**同时**：两条 hurt 一起触发 ⇒ 双方同时冲、接触点同时爆光（这才是"互相对撞"）。
     * ⛔ 分开播会变成"先后撞"，用户实测就是这个感觉不对。
     * ⭐ 2026-11-28：solo 判据从 `hurts.length` 改为 `strikes.length` ——
     *   "是否单方出手"取决于**谁挥了手**，不是**谁挨了打**。
     *   实测反例：常规 vs 常规、格挡者被一击打死 ⇒ 双方都出手，但只有 1 条 hurt（另一条因
     *   格挡者已死而没产生）⇒ 旧判据把对撞误判成单向（攻方冲 46px、格挡者只 16px 且延后一组）。
     *   本组攒下的 `dies` 在撞击之后播（原来 die 会打断收集，现在不打断了，必须自己播）。 */
    var solo = (g.strikes ? g.strikes.length : 0) <= 1;
    g.hurts.forEach(function (h) { h._solo = solo; playOneFx(h, ctx); });
    if (g.dies && g.dies.length) {
      var _gen = ui.fxGen;
      fxTimers.push(setTimeout(function () {
        if (_gen !== ui.fxGen) return;
        g.dies.forEach(function (d) { try { playOneFx(d, ctx); } catch (e) { } });
      }, STRIKE_MS + 30));   // ⭐ v4：死亡翻转必须等冲刺完整播完（含接触停顿），不能压在撞击帧上
    }
    return;
  }
  if (g.kind === 'hits') { g.hurts.forEach(function (h) { playOneFx(h, ctx); }); return; }
  if (g.kind === 'die') {
    /* 组内先等撞击那一拍过去（clash 已经给了 FX_STRIKE_LEAD + 余量），这里直接翻转 */
    playOneFx(g.f, ctx); return;
  }
  if (g.kind === 'rattle') { rattleFx(g.f, ctx); return; }
  if (g.kind === 'city') { oneEvent({ t: 'city', idx: g.f.idx, n: g.f.n, by: g.f.by }, ctx); return; }
  if (g.kind === 'single') { playOneFx(g.f, ctx); return; }
  if (g.kind === 'buff') {
    playOneFx(g.f, ctx);
    if (g.extra) g.extra.forEach(function (x) { playOneFx(x, ctx); });   // 同一次加成的血分量：同拍落地
    return;
  }
}

/* 对账：只比「硬事实」，不比伤害总量（diff 对死者不产生 hurt，两者天然不等）
 *   ① die 的 uid 集合必须一致；② 城邦掉血总量必须一致；
 *   ③ 每条 die 之前必须出现过同 uid 的 hurt（因果链完整）。 */
function fxReconcile(fxList, evList) {
  try {
    var fxDie = {}, evDie = {}, fxCity = 0, evCity = 0, seenHurt = {}, evTouch = {}, fxFight = {}, nStrike = 0, nHurt = 0, nDie = 0;
    (fxList || []).forEach(function (e) {
      if (e.t === 'die') { fxDie[e.uid] = 1; nDie++; }
      if (e.t === 'hurt') { seenHurt[e.uid] = 1; nHurt++; }
      if (e.t === 'city') fxCity += e.n;
      if (e.t === 'strike') { nStrike++; fxFight[e.atk] = 1; fxFight[e.def] = 1; }
    });
    (evList || []).forEach(function (e) {
      if (e.t === 'die') evDie[e.uid] = 1;
      if (e.t === 'city') evCity += e.n;
      if (e.t === 'hurt' || e.t === 'die' || e.t === 'heal' || e.t === 'move') evTouch[e.uid] = 1;
    });
    /* ⛔ 第一道闸：本批必须**有伤害或死亡**事件 —— 否则不是战斗结算的产物
     *   （典型：闸门/手动构造快照、G.fx 是上一批残留）。
     *   ⚠️ 不能用"必须有 strike"：**法术致死 / 纯攻城**的战斗本来就没有对撞事件，
     *      那道闸会把合法批次误判成残留（实测：5 次战斗全被拦）。 */
    if (!nStrike && !nHurt && !nDie && !fxCity) return { ok: false, why: 'fx 无任何实质事件（疑似残留批次）' };
    var fk = Object.keys(fxDie).sort().join(','), ek = Object.keys(evDie).sort().join(',');
    if (fk !== ek) return { ok: false, why: 'die 集合不一致 fx=[' + fk + '] diff=[' + ek + ']' };
    if (fxCity !== evCity) return { ok: false, why: '城邦总量不一致 fx=' + fxCity + ' diff=' + evCity };
    var noCause = Object.keys(fxDie).filter(function (u) { return !seenHurt[u]; });
    if (noCause.length) return { ok: false, why: '有阵亡缺前置伤害 uid=' + noCause.join(',') };
    /* 第二道闸：fx 里涉及的每个 uid 都必须在 diff 里也出现过。 */
    var alien = Object.keys(fxFight).concat(Object.keys(seenHurt)).filter(function (u, i, arr) {
      return arr.indexOf(u) === i && !evTouch[u] && !fxDie[u];
    });
    if (alien.length) return { ok: false, why: 'fx 里有 diff 中不存在的 uid=' + alien.join(',') };
    return { ok: true };
  } catch (e) { return { ok: false, why: '对账异常 ' + e.message }; }
}

function playOneFx(f, ctx) {
  if (!f) return;
  if (f.t === 'strike' || f.t === 'retreat') return;
  if (f.t === 'indomitable') { indomFx(f, ctx); return; }
  /* ⭐ 2026-11-26：临时增益到期（引擎 `expire` 事件）—— 走"增益褪色"，不是受击。
   *   ⭐ P1/P2：透传 parts（{atk,hp,kw}），让 fxStream 路径与 legacy 路径演出一致。 */
  if (f.t === 'expire') { oneEvent({ t: 'expire', uid: f.uid, n: f.n, dMax: f.dMax, cause: f.cause, name: f.name, owner: f.owner, parts: f.parts, kws: f.kws }, ctx); return; }
  if (f.t === 'hurt') {
    /* ⛔ pairOf 必须**逐条**设：同一单位挨多刀时，每一刀的对手都可能不同。
     *   预先构造整表只会留下最后一次，碰撞会打到错的人身上。 */
    var c2 = { startHp: ctx.startHp, hpAccum: ctx.hpAccum, preRect: ctx.preRect, startCity: ctx.startCity, cityAccum: ctx.cityAccum, oneSided: !!f._solo, indom: ctx.indom,
      /* ⭐ 2026-11-28：**必须透传上限与攻值累计**。c2 是新建对象（不是浅拷贝），
       *   漏掉 maxAccum ⇒ 同一批里"先吃 +2/+2 再挨打"时，受伤那一拍会把分母画回起始值
       *   （5/5 突然变 3/3 再跳回来）；漏 atkAccum 同理会把攻值闪回旧值。 */
      maxAccum: ctx.maxAccum, startAtk: ctx.startAtk, atkAccum: ctx.atkAccum,
      /* ⭐ 2026-11-25 修复：先制段冷色要靠 ctx.quick[对手uid] 判定（oneEvent 的 isQuick）。
       *   旧实现漏传 ⇒ fxStream 路径下冷色永远出不来的假绿（U51 只 hook 了 legacy 路径的 oneEvent，没覆盖）。 */
      quick: ctx.quick };
    if (f.by != null && f.by !== f.uid) { c2.pairOf = {}; c2.pairOf[f.uid] = f.by; }
    /* ⚠️ `real` 必须带下去：不屈把这一刀压到 1 点，血条要按 real 走、飘字仍按 n 显示。 */
    oneEvent({ t: 'hurt', uid: f.uid, n: f.n, real: f.real, name: f.name, owner: f.owner }, c2);
    return;
  }
  if (f.t === 'die') {
    oneEvent({ t: 'die', uid: f.uid, u: { uid: f.uid, owner: f.owner, zone: f.zone, slot: f.slot, name: f.name, cardId: f.cardId, hp: 0 } }, ctx);
    return;
  }
  if (f.t === 'rattle') { rattleFx(f, ctx); return; }
  if (f.t === 'city') { oneEvent({ t: 'city', idx: f.idx, n: f.n }, ctx); return; }
  /* ⭐ 2026-11-28：`dMax` 必须带下去 —— 这是 heal 的"上限同增量"。
   *   ⛔ 这层是**白名单复制**，漏一个字段就等于引擎白给了：漏 dMax ⇒ 加血时上限不涨，
   *      卡面短暂显示「5/3」这种自相矛盾的数（U89 就是拿这条抓的）。 */
  if (f.t === 'heal') { oneEvent({ t: 'heal', uid: f.uid, n: f.n, dMax: f.dMax, name: f.name, owner: f.owner }, ctx); return; }
  if (f.t === 'buff') { oneEvent({ t: 'buff', uid: f.uid, n: f.n }, ctx); return; }
  if (f.t === 'levelup') { oneEvent({ t: 'levelup', uid: f.uid, lv: f.lv }, ctx); return; }
}
/* ⭐ 2026-11-25 不屈：金白护罩碎光 + 立字「不屈」。
 *   ⛔ 挂 document.body + position:fixed —— 铁律：飘在卡面上的临时视觉一律 body 层（不受祖先 overflow 裁）。
 *   ⛔ 环的扩散必须走 CSS keyframes：headless 下 rAF / transition / WAAPI 都会被节流（pierceWave 踩过）。
 *   尺寸按卡片实时矩形算（+28 / +24），所以战场卡与军营卡都能包住。 */
function indomFx(f, ctx) {
  try {
    if (ctx && ctx.indom) ctx.indom[f.uid] = 1;
    var el = elByUid(f.uid);
    var r = el ? el.getBoundingClientRect() : null;
    if (!r || (!r.width && !r.height)) return;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var w = r.width + 28, h = r.height + 24;
    var ring = document.createElement('div');
    ring.className = 'indomring';
    ring.style.width = w + 'px';
    ring.style.height = h + 'px';
    ring.style.left = cx + 'px';
    ring.style.top = cy + 'px';
    ring.style.marginLeft = (-w / 2) + 'px';
    ring.style.marginTop = (-h / 2) + 'px';
    document.body.appendChild(ring);
    setTimeout(function () { if (ring.parentNode) ring.parentNode.removeChild(ring); }, 720);
    /* ⚠️ 立字**延后 170ms**：伤害数字在同一拍上浮，卡面高度只有 ~111px，两个浮字同时出现会叠住。
     *   170ms 时数字已升到卡外上方，立字落在卡面中下部刚好错开。 */
    setTimeout(function () {
      var e2 = elByUid(f.uid) || el;
      floatOn(e2, '不屈', 'indom', 30);
    }, 170);
    try { SFX.play('levelup'); } catch (err) { }
    feedAdd(tagOf(f.owner) + ' <b>' + escAttr(f.name) + '</b> 触发 <b>不屈</b>，留 1 血');
  } catch (e) { /* 演出不参与判定 */ }
}
/* ⭐ 亡语爆发：在亡语者**原位置**炸一次金光（卡可能已消失 → 用 preRect 定位，body 层 fixed） */
function rattleFx(f, ctx) {
  try {
    var pr = (ctx && ctx.preRect) ? ctx.preRect[f.uid] : null;
    var el = elByUid(f.uid);
    var r = pr ? { left: pr.left, top: pr.top, width: pr.width, height: pr.height }
      : (el ? el.getBoundingClientRect() : null);
    if (!r) return;
    var cx = r.left + r.width / 2, cy = r.top + r.height / 2;
    var n = document.createElement('div');
    n.className = 'castburst nova';
    n.style.cssText = 'position:fixed;left:' + cx + 'px;top:' + cy + 'px;z-index:120;pointer-events:none;'
      + 'width:200px;height:200px;margin:-100px 0 0 -100px;border-radius:50%;'
      + 'background:radial-gradient(circle,rgba(255,240,196,.9) 0%,rgba(224,179,76,.45) 38%,transparent 66%)';
    document.body.appendChild(n);
    fxTimers.push(setTimeout(function () { if (n.parentNode) n.parentNode.removeChild(n); }, 700));
  } catch (e) { }
}
function playEvents(ev, done, ctx) {
  if (!ev || !ev.length) { if (done) { try { done(); } catch (e) { } } return; }
  ctx = ctx || {};
  var slow = !!ui.slowReplay; ui.slowReplay = false;             // β：对手回合逐动作节拍（一次性消费）
  fxCancelAll();                                                 // ② 作废上一批未播完的
  var gen = (ui.fxGen = (ui.fxGen || 0) + 1);
  var list = ev.slice(0, MAX_FX);
  var d = 0;
  ui.fxBusy = true;
  list.forEach(function (e) {
    d += evGap(e, slow);
    var dd = d;
    var t = setTimeout(function () {
      if (gen !== ui.fxGen) return;                              // 已被更新的批次作废
      try {
        if (slow) { foeTalkFor(e); glowNameplate(); }
        oneEvent(e, ctx);
      } catch (err) { /* 演出绝不参与判定：出错就静默跳过 */ }
    }, dd);
    fxTimers.push(t);
  });
  // 本批播完解锁（+FX_TAIL 余量，等最后一条自己的动画播完）
  var tEnd = setTimeout(function () {
    if (gen === ui.fxGen) {
      ui.fxBusy = false; fxTimers = [];
      if (done) { try { done(); } catch (e) { /* 演出回调出错也不能影响对局 */ } }
    }
  }, d + FX_TAIL);
  fxTimers.push(tEnd);
}
/* 供后续阶段使用：演出是否正在进行（先演后画期间要靠它挡住提前 render） */
function fxBusy() { return !!ui.fxBusy; }
/* 对话式战报短语（β）：按事件类型给对手动作配一句话 */
function foeTalkFor(e) {
  if (e.t === 'move') { foeTalk(e.to === 'field' ? '对手上阵单位' : '对手调度军营'); return; }
  if (e.t === 'cast') { foeTalk('对手施放法术'); return; }
  if (e.t === 'hurt') { foeTalk(e.owner === G.human ? '我方单位受创 −' + e.n : '对手单位受创 −' + e.n); return; }
  if (e.t === 'heal') { foeTalk('对手强化单位 +' + e.n); return; }
  if (e.t === 'expire') {
    var _pk = (e.parts && e.parts.kw && e.parts.kw.length) ? ('关键词「' + e.parts.kw.join('、') + '」失效') : '效果消退';
    foeTalk((e.owner === G.human ? '我方' : '对手') + '单位' + _pk); return;
  }
  if (e.t === 'die') { foeTalk(e.u.owner === G.human ? '我方单位阵亡' : '对手单位阵亡'); return; }
  if (e.t === 'city') { foeTalk(e.idx === G.human ? '我方城邦受创' : '敌方城邦受创'); return; }
  if (e.t === 'levelup') { foeTalk('对手统帅升级！'); return; }
  foeTalk('对手行动');
}
function applyTargetOrderBadges() {                  // ⭐ 方案 C·B：多目标法术的结算序位徽标
  Array.prototype.forEach.call($$('.tord'), function (el) { el.remove(); });
  if (!G || !G.stack || !G.stack.length) return;
  for (var i = G.stack.length - 1; i >= 0; i--) {      // 从栈顶（最先结算）往下找第一条多目标
    var it = G.stack[i];
    if (it.card && it.targets && it.targets.length >= 2) {
      it.targets.forEach(function (t, k) {
        var el = elForUnit(typeof t === 'object' ? t : { uid: t });
        if (el) {
          var b = document.createElement('span');
          b.className = 'tord'; b.textContent = (k + 1);
          el.appendChild(b);
        }
      });
      break;                                           // 只标「下一个结算」的那条
    }
  }
}
function foeTalk(text) {                                         // 顶栏下方的对手短语气泡
  var el = document.getElementById('foeTalk');
  if (!el) return;
  el.textContent = text;
  el.classList.remove('show'); void el.offsetWidth; el.classList.add('show');
  clearTimeout(el._t);
  el._t = setTimeout(function () { el.classList.remove('show'); }, 1500);
}
function glowNameplate() {                                       // 对手名牌短暂点亮
  var t = document.querySelector('.title-mini');
  if (!t) return;
  t.classList.remove('foe-glow'); void t.offsetWidth; t.classList.add('foe-glow');
  clearTimeout(t._g);
  t._g = setTimeout(function () { t.classList.remove('foe-glow'); }, 1100);
}
function oneEvent(e, ctx) {
  if (!G) return;
  ctx = ctx || {};
  // ⭐ ③-A 音效：按事件类型配音（绝不参与判定，play 内部全部 try/catch）
  // ⚠️ S4a：hurt 的音效**下移到落地那一刻**（对撞时在接触点响，见下面 hurt 分支）
  if (e.t === 'die') SFX.play('die');
  // ⚠️ S4c：city 的音效**下移到撞上城门那一刻**（见下面 city 分支的 landCity）
  else if (e.t === 'cast') SFX.play('card');
  else if (e.t === 'move') SFX.play(e.to === 'field' ? 'attack' : 'card');
  else if (e.t === 'spawn') {
    SFX.play(e.to === 'field' ? 'attack' : 'card');
    /* ⭐ 2026-11-21 PR：入场动画**双方都给**（原来只给玩家 ⇒ 对手打单位凭空出现，用户报）。
     *   玩家版：用 ui._flyFrom（手牌那张的真实位置）。
     *   敌方版：没有 flyFrom 数据 ⇒ 从**敌方军营**中心飞入（"从营中派上前线"，符合直觉）。 */
    var dst2 = elByUid(e.uid);
    if (e.owner === G.human) {
      if (ui._flyFrom && dst2) { flyCardTo(dst2, ui._flyFrom, true); }
      ui._flyFrom = null;
    } else if (dst2 && e.to === 'field') {
      var fb = $('#foeBench');
      if (fb) {
        var fr = fb.getBoundingClientRect();
        if (fr.width > 0) {
          // 起点 = 敌方军营中心（略偏内侧），落点 = 战场格子
          flyCardTo(dst2, { x: fr.left + fr.width / 2 - 50, y: fr.top + fr.height / 2 - 60, w: 100, h: 130 }, true);
        }
      } else {
        // 兜底：至少给落点一个"落位闪光"，别静默
        var slotEl = dst2.closest('.niche');
        if (slotEl) { slotEl.classList.add('arrive-slot'); setTimeout(function () { slotEl.classList.remove('arrive-slot'); }, 620); }
      }
    }
  }
  if (e.t === 'die') {
    /* ⭐ PR2：碎光与翻转**必须同一锚点** —— 都优先用战前位置快照。
     *   原来碎光用 elByUid（render 后可能已在军营）而翻转用快照 ⇒ 两者分处两地。 */
    var prRing = (ctx && ctx.preRect) ? ctx.preRect[e.uid] : null;
    var de = elByUid(e.uid != null ? e.uid : (e.u && e.u.uid));
    if (prRing) deathRingAt(prRing);
    else if (de) deathRingAt(de);
  }
  /* ⭐ 2026-11-26 LOR 口径：「本回合 +0/+N」到期 = **属性重算，不是伤害**。
   *   演出刻意与 hurt 完全不同：不闪红、不回弹、不震屏、不出受伤音、不写「受到 N 点伤害」。
   *   只做三件事：卡面增益光褪去 → 生命数字静默下降 → 战报一行「增益消退」。
   *   ⛔ 别图省事复用到 hurt 分支：那样玩家会把过期当成挨打（用户实测投诉的就是这个）。 */
  if (e.t === 'expire') {
    /* ⭐ 2026-11-26 P1/P2：一枚 expire 承载 {atk,hp,kw} 全部分量，统一「属性重算」语义。
     *   ⛔ 三条铁律：不闪红 / 不震屏 / 不响受伤音；数字一律中性灰白，不用金色 buff 色或 sev 红。
     *   U79 依赖：hp 分支的 −N + 血条分母 2/2 + 文案含「增益消退」；下面全部保留。 */
    var elx = elByUid(e.uid);
    var p = e.parts || (e.n > 0 ? { hp: e.n } : {});   // 老闸门手工构造的 expire 只有 n
    if (elx) {
      elx.classList.remove('striking', 'hurt-hit');       // 同卡同一批先挨打再到期时不叠动画
      elx.classList.add('buff-fade');
      fxTimers.push(setTimeout(function () { elx.classList.remove('buff-fade'); }, 620));
      /* ① 生命分量：中性灰白 −N（U79 依赖），血条上限同步降 */
      if (p.hp > 0) {
        floatOn(elx.parentNode || elx, '−' + p.hp, 'expire', -12);
        if (ctx && ctx.hpAccum) {
          ctx.hpAccum[e.uid] = (ctx.hpAccum[e.uid] || 0) + p.hp;
          if (e.dMax) { ctx.maxAccum = ctx.maxAccum || {}; ctx.maxAccum[e.uid] = (ctx.maxAccum[e.uid] || 0) + e.dMax; }
          paintHpNow(elx, e.uid, ctx);
        }
      }
      /* ② 攻击分量：中性灰白 ⚔±N（负=增益回落，正=减益回涨）—— 关键是**不用金色 `atk` 类**。
       *   读感从「被削攻 / 获得增益」纠正为「本回合攻值变化结束」。 */
      if (p.atk) {
        var atkTxt = (p.atk > 0 ? '+' : '−') + Math.abs(p.atk);
        floatOn(elx.parentNode || elx, '⚔' + atkTxt, 'expire', -34);
      }
      /* ③ 关键词分量：临时徽章淡出（只动 opacity，不位移、不变红）。
       *   ⚠️ 非战斗批次（deferOK=false）会**先 render 重建 DOM** 再演出，卡面旧徽章那时已被移除；
       *      所以淡出用 **body 层代理**（和飘字/碎光同一套路），不依赖卡面 DOM 是否还在。
       *   两条路径都做：现存徽章直接加 class（deferOK=true 的战斗批次），代理保证任何路径可见。 */
      if (p.kw && p.kw.length) {
        var kws = elx.querySelectorAll('.kwrow i.tempkw');
        for (var ki = 0; ki < kws.length; ki++) kws[ki].classList.add('tempkw-fade');
        try {
          var kr = elx.getBoundingClientRect();
          p.kw.forEach(function (kwName, wi) {
            var proxy = document.createElement('div');
            proxy.className = 'tempkw-proxy tempkw-fade';
            proxy.setAttribute('data-tempkw', kwName);
            proxy.title = '本回合【' + kwName + '】失效';
            proxy.innerHTML = kwIcon(kwName);
            proxy.style.left = (kr.left + kr.width / 2 - (p.kw.length > 1 ? (wi * 20 - 9) : 0)) + 'px';
            proxy.style.top = (kr.top + kr.height - 40) + 'px';
            document.body.appendChild(proxy);
            fxTimers.push(setTimeout(function () { if (proxy.parentNode) proxy.parentNode.removeChild(proxy); }, 700));
          });
        } catch (e) { }
      }
    }
    /* 战报合并一行：每个分量**自带完整类别前缀**，不再套总前缀。
     *   ⛔ 2026-11-26 修：旧写法先拼「的本回合增益消退」再拼 bits，攻击分量又带一整句前缀
     *      ⇒ 真机出现「本回合增益消退 本回合攻击增益消退 −3」双重重复；减益结束还会拼成
     *        「增益消退 减益结束、攻击恢复 +2」自相矛盾。现在四类各自成句，合并时用 · 相连。
     *   U79 依赖「增益消退」字样（生命/攻击两句都含）；U80 依赖「攻击增益消退 / 减益结束 / 关键词…失效」。 */
    var stat = e.cause === 'stat';
    var bits = [];
    if (p.hp > 0) bits.push(stat ? '状态消退 −' + p.hp : '本回合生命增益消退 −' + p.hp);
    if (p.atk > 0) bits.push((stat ? '状态消退、攻击恢复 +' : '本回合减益结束、攻击恢复 +') + p.atk);
    else if (p.atk < 0) bits.push((stat ? '状态消退、攻击 −' : '本回合攻击增益消退 −') + (-p.atk));
    if (p.kw && p.kw.length) bits.push((stat ? '状态消退：关键词' : '本回合关键词') + '「' + p.kw.join('、') + '」失效');
    if (!bits.length) bits.push((stat ? '状态消退' : '本回合效果消退') + ' −' + e.n);
    feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> ' + bits.join(' · '));
    return;
  }
  if (e.t === 'hurt') {
    /* ⭐ S4a：伤害不再"凭空出现"。三段：出手方前冲 → 接触爆光 → 这时才掉数字。
     *   对手是谁来自 ctx.pairOf（M.run 之前抄的配对表）。
     *   ⚠️ 查不到对手（法术伤害 / 城邦 / 阵亡前的最后一击对不上）就**直接落地**，
     *      绝不因为演出缺料而吞掉伤害数字。 */
    var el = elByUid(e.uid);
    var oppUid = ctx.pairOf ? ctx.pairOf[e.uid] : null;
    var oppEl = oppUid != null ? elByUid(oppUid) : null;
    var land = function () {
      // ⭐ S4b：挨打的那张卡自己也要有反应（朝出手方的反方向弹一下 + 卡面闪光）
      hurtFx(el, e.n, oppEl);
      if (el) floatOn(el.parentNode || el, '−' + e.n, sevClass(e.n));
      /* ⭐ P0a：血条跟着数字走（先演后画期间 render 被推迟，逐段更新）。
       *   ⭐ 2026-11-25：按 `real` 累加 —— 不屈把这一刀压到 1 点时，飘字仍是 −8，血条只掉 real。
       *   ⛔ ctx 判空：oneEvent / 老闸门路径传入的 ctx 没有 startHp/hpAccum ⇒ 直接跳过同步（行为同改动前），
       *      否则 TypeError 会炸掉整条演出链（实测殃及 U29/U31/U36/U44/U48/U57/U60 七条）。 */
      if (el && ctx && ctx.hpAccum) {
        ctx.hpAccum[e.uid] = (ctx.hpAccum[e.uid] || 0) + ((e.real != null) ? e.real : e.n);
        paintHpNow(el, e.uid, ctx);
      }
      // ⭐ S3c / C3：重击额外给一次轻微震屏（4 点起）；trauma 增量走 FEEDBACK 分级表
      if (e.n >= 4) { try { shakeScreen(e.n >= 7 ? FEEDBACK.medium : FEEDBACK.light); } catch (err) { } }
      try { SFX.play('hurt'); } catch (err) { }
      feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 受到 <b class="d">' + e.n + '</b> 点伤害');
    };
    /* ⭐ S4d：出手方带【疾步】⇒ 这一下属于**先制段**，爆光改用冷色，和普通段区分开 */
    var isQuick = !!(ctx.quick && oppUid != null && ctx.quick[oppUid]);
    /* ⭐ 2026-11-21 P4：降级路径可观测 —— 抄不到对手（法术/城邦/结算后对位丢失）时前冲演出静默退化，
     *   排查困难（审计发现）。console.warn 一条（DevTools 可见）+ ui._fxFallback 计数（自动化断言可读）。
     *   ⛔ 刻意**不进玩家可见层**（战报/浮字）：文案铁律不许写元语言，玩家也不需要知道内部降级。 */
    if (!(el && oppEl)) {
      ui._fxFallback = (ui._fxFallback || 0) + 1;
      try { console.warn('[演出] hurt 缺配对表，降级直落 uid=' + e.uid + ' n=' + e.n); } catch (err) { }
    }
    if (el && oppEl) {
      /* ⭐ PR：把战前位置快照传进去 —— 塌批时卡已被 render 挪走，靠快照仍能算出战场上的撞击 */
      var prA = (ctx && ctx.preRect && ctx.preRect[oppUid]) || null;
      var prH = (ctx && ctx.preRect && ctx.preRect[e.uid]) || null;
      strikeAt(oppEl, el, land, isQuick, prA, prH, ctx.oneSided);
      return;
    }
    land();
    return;
  }
  if (e.t === 'buff') {
    /* ⭐ S7a：攻击力变化可见化。金色、比伤害小一号、往下错开 26px（不与血量数字叠）。
     *   ⚠️ 故意**不写战报**：光环类效果一次可能改好几个单位的攻，全写进战报会把流水刷爆。
     *   ⭐ 2026-11-28：除了飘字，**卡面攻值当帧改掉**（paintAtkNow）——
     *     原来只飘字不改数字，演出期 renderLock 又冻结卡面，玩家看到的是"加成没生效就开撞"。 */
    var elb = elByUid(e.uid);
    if (elb) {
      floatOn(elb.parentNode || elb, '⚔' + (e.n > 0 ? '+' : '') + e.n, 'atk', 26);
      if (ctx && ctx.atkAccum) {
        ctx.atkAccum[e.uid] = (ctx.atkAccum[e.uid] || 0) - e.n;
        paintAtkNow(elb, e.uid, ctx);
      }
    }
    return;
  }
  if (e.t === 'heal') {                                        // ⭐ 统帅 +0/+1 等增益可见化（否则"好像没有效果"）
    var elh = elByUid(e.uid);
    if (elh) floatOn(elh.parentNode || elh, '+' + e.n, 'heal');
    /* ⭐ P0a：回复/加血也同步血条（buff 的 +hp 部分走 heal 事件）；ctx 判空同上 */
    /* ⭐ 2026-11-28：**上限也要同步**（引擎 heal 带 dMax）。只补当前血会把「2/2 吃 +2/+2」
     *   画成 **4/2** 这种自相矛盾的数，等整批播完 render 才纠正 —— 用户报的"数字不对"就是这个。 */
    if (elh && ctx && ctx.hpAccum) {
      ctx.hpAccum[e.uid] = (ctx.hpAccum[e.uid] || 0) - e.n;
      if (e.dMax) { ctx.maxAccum = ctx.maxAccum || {}; ctx.maxAccum[e.uid] = (ctx.maxAccum[e.uid] || 0) - e.dMax; }
      paintHpNow(elh, e.uid, ctx);
    }
    feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 获得 <b class="s">+' + e.n + '</b>');
    return;
  }
  if (e.t === 'city') {
    var c = (e.idx === G.human) ? $('.city.left') : $('.city.right');
    if (!c) return;
    /* ⭐ S4c：先让"漏过去的那批"扑向城门，撞上门之后城门才掉血。
     *   ⛔ 找不到卡（元素已被重建 / 纯 Overwhelm 溅射没有冲城单位）就照旧直接落地。 */
    var landCity = function () {
      c.classList.remove('gate-shake'); void c.offsetWidth; c.classList.add('gate-shake');
      setTimeout(function () { c.classList.remove('gate-shake'); }, 560);
      // ⭐ ③-C：血量越低，震得越狠（severity 由"受损后的剩余比例"决定）
      (function () {
        var pp = G.players[e.idx] || {};
        var pct = pp.maxCityHp ? (pp.cityHp / pp.maxCityHp) : 0.5;
        shakeScreen(1 - pct);
      })();
      /* ⭐ C1：推镜聚焦受创城邦（与震屏分层，不同元素各写 transform，不打架、不延后以保 U31 断言） */
      try { focusCity(e.idx); } catch (err) { }
      /* ⭐ P0b：城门血量跟着 city 事件走（先演后画期间逐段更新）；ctx 判空同上 */
      if (ctx && ctx.cityAccum) { ctx.cityAccum[e.idx] = (ctx.cityAccum[e.idx] || 0) + e.n; paintCityNow(e.idx, ctx); }
      try { SFX.play('city'); } catch (err) { }
      floatOn(c, '−' + e.n, 'city');
      feedAdd((e.idx === G.human ? '你的' : '敌方的') + '城邦受到 <b class="d">' + e.n + '</b> 点伤害');
    };
    var chargers = [];
    /* ⭐ 2026-11-25 修「多轨不格挡 = 每人冲 N 次」：city 事件现在带 `by`（打进来的那个攻击者）。
     *   旧实现拿**整张 unblocked 表**找冲城者 ⇒ 两轨不格挡有两条 city，每条都让**所有人**冲，
     *   实测 A/B 各冲 2 次（共 4 次）。现在只让这条 city 对应的 by 冲；
     *   ⚠️ by 缺失（法术打城 / 无双溢出走 pierce / 老闸门手工构造）时回落整表逻辑，行为不变。 */
    var byEl = (e.by != null && ctx.unblocked && ctx.unblocked[e.by] != null) ? elByUid(+e.by) : null;
    if (byEl) {
      chargers.push(byEl);
    } else if (ctx.unblocked) {
      Object.keys(ctx.unblocked).forEach(function (k) {
        if (+ctx.unblocked[k] === e.idx) return;          // 自己人不会打自己的城
        var el = elByUid(+k);
        if (el) chargers.push(el);
      });
    }
    /* ⭐ v3：无双贯穿 —— 没有"漏过去的人"（有格挡者），但它是打穿之后力继续走。
     *   ⇒ 用横向波从出手单位延伸到城门，波到门才抖 + 掉血（不再靠城门自己抖）。 */
    if (!chargers.length) {
      var piercers = [];
      if (ctx && ctx.pierce) {
        Object.keys(ctx.pierce).forEach(function (k3) {
          var rec = ctx.pierce[k3];
          if (rec && rec.owner !== e.idx) piercers.push(k3);
        });
      }
      if (piercers.length) {
        var pel = elByUid(+piercers[0]);
        if (pel) { pierceWave(pel, c, landCity); return; }
      }
      landCity(); return;
    }
    var left = chargers.length, landed = false;
    chargers.forEach(function (el) {
      chargeCity(el, c, function () {
        left--;
        if (left <= 0 && !landed) { landed = true; landCity(); }
      });
    });
    return;
  }
  if (e.t === 'die') {
    var mine = (e.u.owner === G.human), host = null, fixRect = null;
    /* ⭐ 2026-11-21 PR2【结构修正，优先级最高】：
     *   有战前位置快照（ctx.preRect）就直接用它做 body 层 fixed 翻转，
     *   **完全不查 DOM、不看 e.u.zone**。
     *   为什么：① DOM 在"先画后演"分支里已被 render 改成战后状态（卡回营/被移除）；
     *          ② e.u.zone 是"动作**之前**"的 zone，一批里若含"上阵"，它会是 bench 而人死亡在战场；
     *          ③ 按 zone 找格子会命中"同位置的另一张卡"（render 后新上场的单位）。
     *   ⇒ 三者都不可靠。只有"战前它真实渲染在哪"（preRect）是唯一真相。 */
    var pr = (ctx && ctx.preRect) ? ctx.preRect[e.uid] : null;
    if (pr) {
      fixRect = pr;
    } else if (e.u.zone === 'field') {
      var lane = $('.lane[data-lane="' + (e.u.slot + 1) + '"]');
      // ⚠️ 只在**卡面大小**的格子上播翻转；格子已空（结算后单位已离场）就跳过 ——
      //    原来退而求其次挂到**整条轨道** ⇒ 一张和轨道一样大的卡做 dieFlip（rotate）
      //    ⇒ 看起来像「战场轨道转了一下」（用户实测反馈）。战报流水里仍有阵亡记录，不丢信息。
      host = lane ? lane.querySelector('.slotm.' + (mine ? 'mine' : 'foe')) : null;
    } else {
      var be = mine ? $('#myBench') : $('#foeBench');
      host = be ? be.querySelector('.niche[data-niche="' + (e.u.slot + 1) + '"]') : null;
    }
    /* 无快照的老路径（oneEvent 直调）：按卡自身 DOM 找，⚠️ 严格限 zone，绝不跨区，
     *   跨区就会"战场阵亡、军营翻转"（P2 的 `closest('.niche')` 就是栽在这）。 */
    if (!host && !fixRect) {
      var selfEl = elByUid(e.uid);
      if (selfEl) {
        host = selfEl.closest(e.u.zone === 'field' ? '.slotm' : '.niche');
        if (!host) {
          var inRightZone = (e.u.zone === 'field') ? !!selfEl.closest('.lane') : !!selfEl.closest('.bench');
          if (inRightZone) fixRect = selfEl.getBoundingClientRect();
        }
      }
    }
    if (!host && !fixRect) return;
    /* ⭐ 2026-11-25 修「原卡 + 翻转卡叠影」：先演后画期间 DOM 仍是战前状态 —— 原卡还站在原位。
     *   如果不在这里隐去，整段 780ms 翻转里玩家会看到**彩色原卡 + 半透明黑白翻转卡**叠在同一格
     *   （实测原卡 opacity 全程 1，直到 playRetreat 才归 0，太晚）。翻转体就是「那张卡在翻」，
     *   原卡必须同帧让位。⛔ 只改 opacity（不动布局 / 不触发 render，U55 演出期锁渲染铁律）。 */
    var selfEl = elByUid(e.uid);
    if (selfEl) { selfEl.style.opacity = '0'; }
    var d = document.createElement('div');
    var fcode = fac((M.CARD[e.u.cardId] || {}).faction_code);
    d.className = 'cc dying ' + fcode;
    // ⭐ 2026-11-06：尺寸必须**等于卡面**（原来 inset:0 填满格子：军营 niche 有 2px 内边距 + 1px 边框
    //   ⇒ 翻转卡比卡面大 4px 且偏左上 2px）。这里按 host 的内容盒算，军营/战场都精确。
    // ⭐ 2026-11-21 P2 ③级兜底：host 都找不到时挂 body 层 fixed，定位/尺寸用卡自身 rect（恒为卡面大小）。
    if (fixRect) {
      d.style.cssText = 'position:fixed;pointer-events:none;z-index:30;'
        + 'left:' + fixRect.left.toFixed(1) + 'px;top:' + fixRect.top.toFixed(1) + 'px;'
        + 'width:' + fixRect.width.toFixed(1) + 'px;height:' + fixRect.height.toFixed(1) + 'px';
    } else {
      var cs = getComputedStyle(host);
      var pl = parseFloat(cs.paddingLeft) || 0, pr = parseFloat(cs.paddingRight) || 0;
      var pt = parseFloat(cs.paddingTop) || 0, pb = parseFloat(cs.paddingBottom) || 0;
      var bl = parseFloat(cs.borderLeftWidth) || 0, br2 = parseFloat(cs.borderRightWidth) || 0;
      var bt = parseFloat(cs.borderTopWidth) || 0, bb = parseFloat(cs.borderBottomWidth) || 0;
      // ⚠️ 用 clientWidth（= 内容盒 + padding，不含 border）算，别用 calc(100% - …)：
      //    百分比是相对 **padding 盒** 解析的，会再少 2px（实测 93.2 vs 目标 95.2）。
      d.style.cssText = 'position:absolute;pointer-events:none;z-index:30;'
        + 'left:' + (pl + bl) + 'px;top:' + (pt + bt) + 'px;'
        + 'width:' + (host.clientWidth - pl - pr) + 'px;height:' + (host.clientHeight - pt - pb) + 'px';
    }
    // ⭐ 翻转的必须是「那一张卡」本身：立绘 + 名字条（旧版只塞了名字条 ⇒ 翻的是一张空卡）
    var art = ART[e.u.cardId] || armUnitImg(e.u.cardId) || '';
    d.innerHTML = '<div class="ca">' + (art ? '<img src="' + art + '" alt="">' : motifSvg(fcode)) + '</div>'
      + '<div class="cbar"><span class="nm">' + escAttr(e.u.name) + '</span></div>';
    if (host) {
      if (!/relative|absolute/.test(host.style.position)) host.style.position = 'relative';
      host.appendChild(d);
    } else {
      document.body.appendChild(d);                 // P2 ③级：fixed 挂 body（不受任何 overflow 裁切）
    }
    feedAdd(tagOf(e.u.owner) + ' <b>' + escAttr(e.u.name) + '</b> 阵亡');
    /* ⭐ 2026-11-21 P3：记录翻转结束时间戳 —— playRetreat 用它把"撤离"推迟到翻转播完（消除 140ms 重叠）。 */
    _dieFlipUntil = (window.performance && performance.now ? performance.now() : Date.now()) + 780;
    setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 780);
    return;
  }
  if (e.t === 'move') {
    var el2 = elByUid(e.uid);
    /* ⭐ S3e：上阵不再是"格子闪一下"（零位移 ⇒ 看起来是瞬移），改成真的从军营飞过去落位。
     *   复用出牌飞行那一套（纯装饰矩形，无 data-uid）；落点卡先隐形，落地再显形。
     *   ⚠️ 拿不到美术/被 prefers-reduced-motion 拦下时 flyCardTo 返回 false ⇒ 回落成格子闪光。 */
    var flew = false;
    if (el2 && e.from === 'bench' && e.to === 'field' && ctx.flyFrom && ctx.flyFrom[e.uid]) {
      flew = flyCardTo(el2, ctx.flyFrom[e.uid], true, DEPLOY_FLY_MS);
    }
    if (!flew && el2) {
      var slot = el2.closest('.niche');
      if (slot) { slot.classList.add('arrive-slot'); setTimeout(function () { slot.classList.remove('arrive-slot'); }, 620); }
    }
    if (e.to === 'bench' && e.from === 'field') feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 回到军营');
    else if (e.to === 'field' && e.from === 'bench') feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 上阵');
    return;
  }
  if (e.t === 'levelup') {                                   // ⭐ 晋升演出：金光 + 浮字 + 新能力提示 + 卡面闪一下
    var lu = elByUid(e.uid);
    var isMax = (e.lv >= 3);
    feedAdd(tagOf(e.owner) + ' <b>' + escAttr(e.name) + '</b> 晋升 <b class="s">Lv' + e.lv + '</b>' + (isMax ? '（满级）' : ''));
    if (!lu) return;
    lu.classList.add('promote');
    if (isMax) lu.classList.add('promote3');
    setTimeout(function () { lu.classList.remove('promote', 'promote3'); }, isMax ? 1200 : 900);
    floatOn(lu.parentNode || lu, isMax ? 'Lv3 · 满 级' : 'Lv' + e.lv + ' 晋 升', 'lv');
    // ⭐ 新获得的能力写出来（玩家原来只知道"升级了"，不知道"多了什么"）
    try {
      var cid = lu.getAttribute('data-detail');
      var row = (M.CMDR[cid] && M.CMDR[cid].levels) ? M.CMDR[cid].levels[e.lv - 1] : null;
      var ab = row && row.ability ? String(row.ability).replace(/^新增：/, '').trim() : '';
      if (ab && ab !== '—') {
        var note = document.createElement('div');
        note.className = 'lvupnote' + (isMax ? ' max' : '');
        note.textContent = '新能力：' + ab;
        // ⛔ 不能挂进 .niche：军营格子是 overflow:hidden，提示条会被裁掉（实测）
        var rr = lu.getBoundingClientRect();
        note.style.left = Math.round(rr.left + rr.width / 2) + 'px';
        note.style.top = Math.round(rr.bottom - 2) + 'px';
        document.body.appendChild(note);
        setTimeout(function () { if (note.parentNode) note.parentNode.removeChild(note); }, 2600);
      }
    } catch (err) { }
    try { SFX.play(isMax ? 'levelup3' : 'levelup'); } catch (err) { }
    try { shakeScreen(isMax ? FEEDBACK.heavy : FEEDBACK.medium); } catch (err) { }
    var host3 = $('#battle');                                  // 战场中央放一次金色爆光
    if (host3) {
      var bu2 = document.createElement('div');
      bu2.className = 'castburst go';
      bu2.style.filter = 'sepia(1) saturate(2.2) hue-rotate(-12deg)';
      host3.appendChild(bu2);
      setTimeout(function () { if (bu2.parentNode) bu2.parentNode.removeChild(bu2); }, 950);
    }
    return;
  }
  if (e.t === 'cast') {
    /* ⭐ S5：从"一句『法术结算』+ 一团光"升级成"报名字 + 光点飞向每个目标"。
     *   ⚠️ 抄不到法术信息（老路径 / 触发技）就退回原样，绝不静默什么都不放。 */
    var list = e.viaLog ? ctx.instantSpells : ctx.spells;
    if (!list || !list.length) {
      feedAdd('<b class="s">法术结算</b>');
      var host2 = $('#battle'); if (!host2) return;
      var bu = document.createElement('div');
      bu.className = 'castburst go';
      host2.appendChild(bu);
      fxTimers.push(setTimeout(function () { if (bu.parentNode) bu.parentNode.removeChild(bu); }, 950));
      return;
    }
    // 多条法术按结算顺序（栈顶先）依次演，每条之间隔 420ms
    list.forEach(function (sp, i) {
      if (i === 0) { castFx(sp); return; }
      fxTimers.push(setTimeout(function () { castFx(sp); }, i * 420));
    });
    return;
  }
}
/* 战斗过程流水：JS 动态建浮层（**不动已冻结的骨架 HTML**），最多留 4 行、逐条淡出 */
function tagOf(owner) { return owner === G.human ? '<i class="me">我方</i>' : '<i class="foe">敌方</i>'; }
var _feed = [];
function feedAdd(html) {
  _feed.push(html);
  if (_feed.length > 80) _feed.shift();
  logFeed(html);
  renderDrawer();
}
function logFeed(html) {
  var host = $('#battle'); if (!host) return;
  if (!/relative|absolute/.test(host.style.position)) host.style.position = 'relative';
  var el = host.querySelector('.logfeed');
  if (!el) {
    el = document.createElement('div');
    el.className = 'logfeed';
    el.style.cssText = 'position:absolute;left:8px;bottom:6px;z-index:40;pointer-events:none;font:12px/1.85 var(--ui,sans-serif);max-width:42%;text-shadow:0 1px 5px #000';
    host.appendChild(el);
  }
  var line = document.createElement('div');
  line.style.cssText = 'opacity:0;transition:opacity .25s ease';
  line.innerHTML = html;
  el.appendChild(line);
  setTimeout(function () { line.style.opacity = '0.95'; }, 10);
  setTimeout(function () {
    line.style.opacity = '0';
    setTimeout(function () { if (line.parentNode) line.parentNode.removeChild(line); }, 320);
  }, 4600);
  while (el.children.length > 4 && el.firstChild) el.removeChild(el.firstChild);
}

/* ================= 战报抽屉（JS 自建，不改骨架） ================= */
var _drawerOpen = false;
var _logTab = 'engine';          // engine = 引擎原始战报；feed = 事件流
var _logLen = -1;                 // 已渲染的 G.log 长度（避免每帧重建抽屉）
var LG_BEAT = { 1: '宣布进攻', 2: '战前窗口', 3: '摆人出击', 4: '攻击触发', 5: '分配格挡', 6: '确认防守', 7: '战斗结算' };
function lgPhaseText(s) {
  return String(s)
    .replace(/[（(]拍\s*([1-7])[)）]/g, '')
    .replace(/【拍\s*([1-7])】/g, function (_, d) { return '【' + (LG_BEAT[d] || ('阶段' + d)) + '】'; })
    .replace(/拍\s*([1-7])/g, function (_, d) { return LG_BEAT[d] || ('阶段' + d); });
}
/* ⭐ 新增视觉统一注入一小段样式 —— **不改骨架 HTML**（2026-10-16） */
function ensureStyles() {
  if (document.getElementById('mufUiExtra')) return;
  var st = document.createElement('style');
  st.id = 'mufUiExtra';
  st.textContent = [
    /* ⭐ 2026-10-21 卡面统一排版：关键词行（名称正上方居中）+ 底部三段条 + 图鉴右栏 */
    // ⭐ 2026-10-31 用户裁决：特性图标就贴在名字正上方，不留空隙
    '.kwrow{position:absolute;left:0;right:0;bottom:2px;z-index:6;display:flex;justify-content:center;gap:4px;pointer-events:none}',
    '.kwrow i{width:17px;height:17px;border-radius:50%;display:grid;place-items:center;background:rgba(8,12,18,.78);border:1px solid rgba(226,200,140,.55);box-shadow:0 1px 3px rgba(0,0,0,.55);color:#f2dca8}',
    '.kwrow i svg{width:11px;height:11px}',
    // ⛔ 2026-10-31 修：名字条是 24px 的绝对定位浮层（bottom:0），
    //    徽章原 bottom:3px 正好落在名字条里 ⇒ 压住卡名。抬到名字条上方 26px。
    '.cc .kwrow{bottom:24px;gap:3px}',   // 军营卡：名字条 min-height 24px ⇒ 徽章贴其上沿
    // ⛔ 战场卡（.slotm）名字条没有 min-height（实测 20px）⇒ 统一用 24 会留 4px 空隙，单独压到 20
    '.slotm .cc .kwrow{bottom:20px}',
    '.cc .kwrow i{width:13px;height:13px}',
    '.cc .kwrow i svg{width:9px;height:9px}',
    '.kwrow i.x{color:#f0a98c;border-color:rgba(240,169,140,.55)}',
    '.kwrow i.q{color:#a9d2f5;border-color:rgba(169,210,245,.5)}',
    /* ⭐ 2026-11-26 P1：本回合临时关键词 —— 虚线边框 + 冷青色，与永久（实线金）一眼可分。
     *   到期时只淡出 opacity，不位移、不变红（LOR 口径：关键词消失是属性重算）。 */
    '.kwrow i.tempkw{border-style:dashed;border-color:rgba(150,205,225,.8);color:#bfe0ef;background:rgba(18,40,52,.72)}',
    '.kwrow i.tempkw.tempkw-fade{animation:tempkwFade .6s ease-out forwards}',
    '@keyframes tempkwFade{from{opacity:1}to{opacity:0}}',
    /* body 层淡出代理：非战斗批次重建 DOM 后仍能看到关键词失效（挂 fixed 不受裁剪）。 */
    '.tempkw-proxy{position:fixed;z-index:151;width:17px;height:17px;border-radius:50%;display:grid;place-items:center;'
      + 'transform:translate(-50%,-50%);border:1px dashed rgba(150,205,225,.9);color:#bfe0ef;background:rgba(18,40,52,.86);pointer-events:none}',
    '.tempkw-proxy svg{width:11px;height:11px}',
    '.hfoot3{flex:0 0 20px;display:grid;grid-template-columns:1fr auto 1fr;align-items:center;padding:0 9px;margin-top:2px;font-size:11.5px}',
    '.hfoot3 .le{text-align:left;color:#f0c674;font-family:var(--num);font-weight:700}',
    '.hfoot3 .ri{text-align:right;color:#e88b7d;font-family:var(--num);font-weight:700}',
    '.hfoot3 .ty3{text-align:center;color:#c9b48a;font-size:9.5px;letter-spacing:.08em;white-space:nowrap}',
    '.dex-split{display:flex;gap:22px;align-items:flex-start}',
    '.dex-main{flex:1;min-width:0}',
    '.dex-side{flex:0 0 280px;width:280px;position:sticky;top:0;border:1px solid rgba(255,255,255,.1);border-radius:12px;background:#151a22;padding:12px;font-size:12px;color:#c3cddb;min-height:320px}',
    '.dex-side .art{height:132px;border-radius:8px;background-size:cover;background-position:center 20%;margin-bottom:8px;background-color:#0f1319}',
    '.dex-side h5{margin:0 0 2px;font-size:15px;color:#eaf1fb;font-weight:600}',
    '.dex-side .ttl{font-size:11px;color:#8f9db3;margin-bottom:6px}',
    '.dex-side .m{font-size:11.5px;color:#9fb0c6;margin-bottom:6px}',
    '.dex-side .e{font-size:12px;line-height:1.65;color:#d6dfea;max-height:190px;overflow:auto}',
    '.dex-side .kws2{margin-top:8px;display:flex;flex-wrap:wrap;gap:4px}',
    '.dex-side .kws2 i{font-style:normal;font-size:10px;padding:1px 5px;border-radius:4px;background:#1e2733;color:#a9c0da}',
    '.dex-side .hint{color:#77839a;font-size:11px;margin-top:8px}',
    /* ⭐ 2026-10-21 B4/B1 收口：军备区加宽 + 图鉴网格里的手牌卡去负边距 */
    '.bottomrow .armdock{flex:0 0 clamp(248px,17vw,300px)}',
    '.bottomrow .armdock .armcards{gap:10px}',
    '.dex-grid .hc{margin:0 auto;height:auto}',
    '.dex-grid .hc .hcc{border-radius:10px}',
    /* ⭐ 2026-10-21 用户反馈修正：军备费用宝石曾被覆盖成深棕（"变黑了"）⇒ 改为金色小牌 */
    /* ⭐ 效果文字必须明显小于卡名（卡名 13px） */
    '.hc .heff{font-size:11px!important;line-height:1.38!important}',
    '.armcard .heff{font-size:11px!important;line-height:1.38!important}',
    '.dttl{font-size:12px;color:#9fb0c6;margin:3px 0 0;line-height:1.35;font-weight:400}',
    /* 法术栈：非空时发光 + 栈顶更亮 */
    '#stackZone.hot{filter:drop-shadow(0 0 14px rgba(224,179,76,.45))}',
    '#stackZone .stackn{font:700 11px/1 var(--ui,sans-serif);letter-spacing:2px;color:#f0dcae;align-self:center;margin-right:6px}',
    '#stackZone .stackcard.top{border-color:rgba(240,220,174,.9)!important;box-shadow:0 0 16px rgba(224,179,76,.5)}',
    /* 对手手牌竖边栏 */
    '#oppRail{position:absolute;right:5px;top:50%;transform:translateY(-50%);display:flex;flex-direction:column;align-items:center;gap:4px;z-index:34;pointer-events:none}',
    '#oppRail .cnt{font:700 22px/1 var(--num,serif);color:#f0dcae;text-shadow:0 2px 8px #000}',
    '#oppRail .lbl{font:10px/1 var(--ui,sans-serif);letter-spacing:2px;color:rgba(232,226,214,.72);text-shadow:0 1px 4px #000}',
    '#oppRail .backcard{display:block;width:26px;height:38px;border-radius:4px;border:1px solid rgba(224,179,76,.5);background:linear-gradient(160deg,#3a2f1c,#171310);box-shadow:0 2px 6px #000}',
    '#thinkChip{position:fixed;right:16px;top:46px;z-index:120;display:none;align-items:center;gap:8px;pointer-events:none}',
    '#thinkChip.show{display:flex}',
    '#thinkChip .tav{width:40px;height:40px;border-radius:50%;background-size:cover;background-position:center 20%;border:1.5px solid rgba(224,179,76,.5);animation:thinkGlow 1.6s ease-in-out infinite}',
    '#thinkChip .tb{position:relative;background:#14181f;border:1px solid rgba(224,179,76,.35);border-radius:8px;padding:7px 12px;color:#d8d1c2;font:12px var(--ui,sans-serif);letter-spacing:.12em}',
    '#thinkChip .tb::before{content:"";position:absolute;left:-5px;top:50%;margin-top:-5px;border:5px solid transparent;border-right-color:#14181f}',
    '@keyframes thinkGlow{0%,100%{box-shadow:0 0 0 0 rgba(224,179,76,.45)}50%{box-shadow:0 0 0 8px rgba(224,179,76,0)}}',
    '.think-dots i{animation:thinkDot 1.2s infinite;display:inline-block;font-style:normal}',
    '.think-dots i:nth-child(2){animation-delay:.2s}',
    '.think-dots i:nth-child(3){animation-delay:.4s}',
    '@keyframes thinkDot{0%,60%,100%{opacity:.25}30%{opacity:1}}',
    '.thinking-dim{filter:grayscale(1)!important;opacity:.45!important;cursor:default!important;pointer-events:none!important}',
    '@keyframes attnPulse{0%{box-shadow:0 0 0 0 rgba(224,179,76,.55)}100%{box-shadow:0 0 0 16px rgba(224,179,76,0)}}',
    '.mainbtn.attn{animation:attnPulse .8s ease-out 2}',
    '.armusedmark{position:absolute;inset:0;display:grid;place-items:center;background:rgba(6,9,13,.62);color:#c9c1ae;'
      +'font:11px var(--ui,sans-serif);letter-spacing:.16em;z-index:5;border-radius:6px}',
    '.armcard[disabled] .armtag{color:#8d8b84;border-color:#3a3630}',
    '.kwrow i.hascnt{width:auto;min-width:17px;border-radius:99px;padding:0 4px;gap:1px;display:flex;align-items:center}',
    '.kwrow i .shn{font:700 9px/1 var(--ui,sans-serif);color:#f2dca8}',
    '.kwrow i.hascnt svg{width:10px;height:10px}',
    '#foeTalk{position:absolute;left:50%;top:40px;transform:translateX(-50%);z-index:60;'
      +'background:#14181f;border:1px solid rgba(224,179,76,.4);border-radius:99px;padding:5px 14px;'
      +'color:#e8dfc8;font:11.5px var(--ui,sans-serif);letter-spacing:.1em;opacity:0;pointer-events:none;'
      +'transition:opacity .25s}',
    '#foeTalk.show{opacity:1}',
    '.title-mini{position:relative}',
    '.title-mini.foe-glow{color:#f0d69a!important;text-shadow:0 0 14px rgba(224,179,76,.55)!important}',
    '.stackwrap{display:flex;align-items:center;gap:12px}',
    '.stackicon{position:relative;width:56px;height:56px;border-radius:50%;flex:0 0 auto;transition:transform .15s}',
    '.stackicon.hascard{cursor:pointer}',
    '.stackicon:hover{transform:translateY(-3px)}',
    '.stackicon img{width:100%;height:100%;border-radius:50%;object-fit:cover;object-position:center 15%;border:2px solid rgba(224,179,76,.4)}',
    '.stackicon.first img{border-color:var(--gold,#e0b34c);box-shadow:0 0 16px rgba(224,179,76,.5)}',
    '.stackicon .sk{display:grid;place-items:center;width:100%;height:100%;border-radius:50%;background:linear-gradient(160deg,#1c2733,#101820);color:#f0d69a;font-family:var(--serif);font-size:20px;border:2px solid rgba(224,179,76,.4)}',
    '.stackicon .sord{position:absolute;left:-5px;top:-5px;width:20px;height:20px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f6d98a,#c2973c);color:#221806;font:700 11px/20px var(--ui,sans-serif);text-align:center;box-shadow:0 2px 6px rgba(0,0,0,.6)}',
    '.stackicon .scost{position:absolute;left:-3px;bottom:-3px;width:17px;height:17px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#9fd6ff,#3f7fbe);color:#08131f;font:700 10px/17px var(--ui,sans-serif);text-align:center;border:1px solid rgba(255,255,255,.5)}',
    '.stackicon .ssp{position:absolute;right:-4px;bottom:-4px;font-size:8.5px;background:#14181f;border:1px solid rgba(224,179,76,.5);border-radius:99px;padding:2px 6px;color:#f0d69a;white-space:nowrap}',
    '.stackicon .sdefer{position:absolute;right:0;top:-13px;font-size:10px;color:#9fb6d8}',
    '.stackicon .nextlbl{position:absolute;top:-15px;left:50%;transform:translateX(-50%);font-size:9px;color:#f0d69a;letter-spacing:.1em;white-space:nowrap}',
    '.stackicon .sdetail{position:absolute;top:62px;left:50%;transform:translateX(-50%);width:210px;background:#12171e;border:1px solid rgba(224,179,76,.45);border-radius:10px;padding:11px 13px;display:none;z-index:50;text-align:left;box-shadow:0 14px 34px rgba(0,0,0,.65)}',
    '.stackicon:hover .sdetail{display:block}',
    '.stackicon .sdetail b{font-family:var(--serif);color:#f0d69a;font-weight:400;font-size:12.5px;letter-spacing:.06em}',
    '.stackicon .sdetail .swho{display:block;font-size:10px;color:#8d8b84;margin-top:2px}',
    '.stackicon .sdetail .seff{display:block;font-size:10.5px;color:#a9a294;line-height:1.6;margin-top:4px}',
    '.cc{position:relative}',
    '.tord{position:absolute;left:6px;top:6px;width:24px;height:24px;border-radius:50%;background:radial-gradient(circle at 35% 30%,#f6d98a,#c2973c);color:#221806;font:700 12px/24px var(--ui,sans-serif);text-align:center;box-shadow:0 0 10px rgba(224,179,76,.6);z-index:8;pointer-events:none}',
    '#oppRail .more{font:11px/1 var(--ui,sans-serif);opacity:.7;color:#e8e2d6}',
    /* 统帅升级进度 */
    '.cmdprog{margin-top:3px;padding:2px 3px;border-radius:4px;background:rgba(0,0,0,.55);border:1px solid rgba(224,179,76,.28);font:9px/1.35 var(--ui,sans-serif);color:#e8e2d6;text-align:center}',
    '.cmdprog span{display:block;opacity:.8}',
    '.cmdprog b{display:block;margin-top:1px;color:#f0dcae;letter-spacing:.02em}',
    /* ⭐ 2026-11-26 修「阿喀琉斯卡底下半个金色闪烁条」：
       ⛔ 旧写法复用 `tallyPulse` —— 那组关键帧带 `translateX(-50%)`（为居中 tally 设计），
          套在文档流里的 .cmdprog 上会把它左移自身宽度一半 ⇒ 左半截跑出军营格、只剩半条。
       ✅ 专属动画只改边框发光，transform 完全不碰。 */
    '.cmdprog.ok{border-color:rgba(240,220,174,.95);animation:cmdReadyPulse .9s ease-in-out infinite}',
    '@keyframes cmdReadyPulse{0%,100%{box-shadow:0 0 4px rgba(224,179,76,.35)}50%{box-shadow:0 0 14px rgba(224,179,76,.75)}}',
    /* 晋升演出 */
    '.cc.promote{animation:castPopSoft .9s ease-out}',
    // ⭐ 2026-10-28 首页卡带无缝滚动（用户需求）：两端渐隐 + 悬停暂停 + 尊重 reduced-motion
    '.title-band{justify-content:flex-start;position:relative;' +
      '-webkit-mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent);' +
      'mask-image:linear-gradient(90deg,transparent,#000 12%,#000 88%,transparent)}',
    '.title-band .tb-track{display:flex;gap:2px;width:max-content;animation:tbMarquee 465s linear infinite}',
    '.title-band:hover .tb-track{animation-play-state:paused}',
    '@keyframes tbMarquee{to{transform:translateX(-50%)}}',
    '@media (prefers-reduced-motion:reduce){.title-band .tb-track{animation:none}}',
    /* ⭐ 2026-11-20 去网页味 A1：战斗内 reduced-motion 降级。
     *   关掉"运动"（震屏/爆光/上阵飞行/粒子位移），但**保留颜色与数字**——
     *   伤害数字、红晕颜色、低血脉搏是信息不是装饰，关掉就"降级后看不懂"。
     *   WCAG 2.3.1：大面积闪光 ≤ 3 次/秒；这里直接把 .castburst 的 scale 动画停掉。 */
    '@media (prefers-reduced-motion:reduce){' +
      '.stage.shaking{animation:none!important}' +
      '#dmgVig{transition:none!important}' +
      '.castburst,.castburst.hit{animation:none!important;opacity:.45!important}' +
      '.flyCard{display:none!important}' +
      '.deathRing{animation:none!important;opacity:.4!important}' +
      '.cc.promote,.cc.promote3{animation:none!important}' +
      '.hc.drawin{animation:none!important}' +
    '}',
    /* ⭐ 2026-11-20 去网页味 A2：抽牌飞入 —— 牌背从下方 overshoot 落位。
     *   ⚠️ 只对"新出现的 uid"加 .drawin（在 renderHand 里做 uid 差集）。
     *   #hand 是每次 render 全量 innerHTML 重建，动画 class 必须在重建之后加。 */
    '.hc.drawin{animation:drawIn .28s cubic-bezier(.34,1.56,.64,1) both}',
    '@keyframes drawIn{0%{opacity:0;transform:translateY(42px) scale(.88)}' +
      '70%{opacity:1;transform:translateY(-3px) scale(1.04)}' +
      '100%{opacity:1;transform:translateY(0) scale(1)}}',
    /* ⭐ 2026-11-20 去网页味 A3：伤害数字横向漂移 —— 多段伤害不再叠成一坨。
     *   --dx 由 floatOn 按 ±8px 随机注入；覆盖 demo 静态区的 @floatUp（静态区 transform 无 translateX）。
     *   ⚠️ 漂移幅度刻意小：U36 要求飘字全程可读，不能跑出可视区。 */
    '@keyframes floatUpDrift{0%{opacity:0;transform:translate(calc(-50% + var(--dx,0px)),6px)}' +
      '20%{opacity:1}100%{opacity:0;transform:translate(calc(-50% + var(--dx,0px)),-30px)}}',
    '.dmgnum{animation:floatUpDrift 1s forwards}',
    /* ⭐ 2026-11-25 不屈：立字「不屈」+ 护罩碎光（body 层 fixed，环形走 keyframes） */
    '.dmgnum.indom{font-size:16px;color:#ffe8b0;letter-spacing:.16em;text-indent:.16em;text-shadow:0 0 14px rgba(255,205,120,.95),0 2px 8px #000}',
    '.indomring{position:fixed;pointer-events:none;z-index:148;border-radius:50%;border:2px solid rgba(255,232,176,.95);box-shadow:0 0 24px rgba(255,206,120,.6) inset,0 0 30px rgba(255,206,120,.45);animation:indomRing .66s cubic-bezier(.2,.6,.3,1) forwards}',
    '@keyframes indomRing{0%{opacity:.95;transform:scale(.52)}60%{opacity:.62;transform:scale(1.05)}100%{opacity:0;transform:scale(1.22)}}',
    /* ⭐ 2026-11-20 C1：相机语义 —— 城邦受创时 .board 推镜聚焦受创方。
     *   ⚠️ 与震屏分层：震屏在 .stage（@screenShake 写 transform），推镜在 .board（本规则写 transform），
     *      两个不同元素各写各的 transform，绝不抢同一属性 —— 这是"focus 与 shake 分层"的落地方式。
     *   受约束：scale≤1.06、位移≤24px，transform-origin 指向受创城邦，只叠视觉层、不动 layout() 位置。 */
    '.board{transition:transform .30s cubic-bezier(.4,0,.2,1)}',
    '.board.cam-left{transform-origin:12% 50%;transform:scale(1.05) translate(14px,0)}',
    '.board.cam-right{transform-origin:88% 50%;transform:scale(1.05) translate(-14px,0)}',
    '.city.cam-focus{border-color:#e8c36a;box-shadow:0 0 0 2px rgba(232,195,106,.4),0 0 26px rgba(224,179,76,.35)}',
    '@media (prefers-reduced-motion:reduce){.board{transition:none}.board.cam-left,.board.cam-right{transform:none}}',
    /* ⭐ 2026-11-20 B2：首页模式卡场景化 —— 给两张 mode-plate 加战场/城门大图 + 暗角。
     *   ⚠️ 纯 CSS 注入，不动首页静态 DOM（MEMORY 铁律：首页 = 静态预渲染终态）。
     *   ::before 做背景图（z-index 0，在 .mp-* 文字 z-index 1 之下）；::after 的金色径向光保留。 */
    '#menuStart::before,#menuJourney::before{content:"";position:absolute;inset:0;z-index:0;' +
      'background-size:cover;background-position:center;filter:brightness(.5) saturate(.85);' +
      'box-shadow:inset 0 -90px 90px rgba(10,8,5,.92),inset 0 0 70px rgba(10,8,5,.55);transition:transform .3s,filter .3s}',
    '#menuStart::before{background-image:url(\'art-anchor/battlefield.jpg\');filter:brightness(.55) saturate(.85)}',
    '#menuJourney::before{background-image:url(\'art-anchor/gate-sd.jpg\');filter:brightness(.45) saturate(.85)}',
    '.mode-plate:hover::before{transform:scale(1.06);filter:brightness(.65) saturate(.95)}',
    '.mode-plate .mp-kicker,.mode-plate .mp-name,.mode-plate .mp-desc{text-shadow:0 2px 10px #000,0 1px 4px #000}',
    // ⭐ 2026-10-27 晋升演出加强：满级更亮更久 + 新能力提示条（fixed，挂 body，避免被军营 overflow 裁掉）
    '.cc.promote3{animation:castPopSoft 1.2s ease-out;box-shadow:0 0 0 2px rgba(240,214,154,.9),0 0 28px 6px rgba(224,179,76,.75)}',
    '.lvupnote{position:fixed;transform:translateX(-50%);z-index:78;max-width:190px;padding:3px 7px;border-radius:7px;' +
      'background:rgba(18,14,8,.95);border:1px solid rgba(224,179,76,.55);color:#f0d69a;font-size:9.5px;line-height:1.35;' +
      'text-align:center;pointer-events:none;box-shadow:0 4px 14px #000a;animation:lvupNote .26s ease-out}',
    '.lvupnote.max{border-color:#f6d98f;box-shadow:0 0 0 1px rgba(246,217,143,.75),0 4px 18px #000a}',
    '@keyframes lvupNote{0%{opacity:0;transform:translateX(-50%) translateY(5px)}100%{opacity:1;transform:translateX(-50%) translateY(0)}}',
    '@keyframes castPopSoft{0%{transform:scale(1)}35%{transform:scale(1.14);filter:brightness(1.6) drop-shadow(0 0 14px rgba(240,220,174,.9))}100%{transform:scale(1)}}',
    '.dmgnum.lv{color:#f0dcae;font-size:18px;text-shadow:0 0 12px rgba(224,179,76,.9)}',
    '.dmgnum.heal{color:#9fd89f;font-size:15px;text-shadow:0 0 10px rgba(140,220,140,.8)}',
    /* ⭐ 2026-11-26 LOR 口径：「本回合」增益到期 —— 中性灰白、比伤害小一号。
     *   ⛔ 不许用红（sev1–sev4）：红色在这个界面里等于"受伤"，到期不是受伤。 */
    '.dmgnum.expire{font-size:15px;color:#c9c2b4;text-shadow:0 1px 6px #000;letter-spacing:.02em}',
    /* ⭐ 2026-10-30 S3c：伤害分档 —— 原来 2 点和 8 点视觉完全等价（都是 24px 同色），
       玩家读不出"这一下有多重"。按伤害量分四档：字号 + 描边光 + 颜色由浅到重。 */
    '.dmgnum.sev1{font-size:17px;color:#ffb9b1;text-shadow:0 1px 5px #000}',
    '.dmgnum.sev2{font-size:24px;color:#ff8a82;text-shadow:0 2px 7px #000}',
    '.dmgnum.sev3{font-size:31px;color:#ff7065;text-shadow:0 0 10px rgba(255,90,70,.75),0 2px 8px #000}',
    '.dmgnum.sev4{font-size:40px;color:#ff5446;text-shadow:0 0 16px rgba(255,60,50,.9),0 3px 10px #000;letter-spacing:.02em}',
    /* ⭐ S7a：攻击力变化（金色，比伤害小一号） */
    '.dmgnum.atk{font-size:20px;color:#f5d489;text-shadow:0 0 12px rgba(224,179,76,.9),0 2px 7px #000;letter-spacing:.02em}',
    /* ⭐ 2026-10-30 S4a：对撞 —— 出手方朝对手前冲 / 接触点爆光。
       ⛔ 只用 transform（不动 layout）；`.cc` 上已有 `@retreatOut` 等动画，这里靠"后注入的规则覆盖"取胜，
          但 JS 会在 250ms 后强制摘类，不会长期霸占 `.cc` 的 animation。
       ⚠️ 方向用两个 CSS 变量给（--lx / --ly），因为"同一轨里我方在左、敌方在右"是横排，
          但窄屏/未来改版可能是竖排 —— 按两点连线方向冲，两种排法都对。 */
    /* v3：到接触点就立刻回位 —— 没有 40%~62% 的"保持段"（那就是接触处的停顿） */
    /* ⭐ 2026-11-29 v4：0→15% 冲上去、**15%→65% 停在接触点（70ms 停顿）**、65%→100% 弹回。
     *   旧版 50% 才到落点、立刻回位 ⇒ 接触处零停顿，对撞看着像"擦肩而过"。 */
    '@keyframes lungeOut{0%{transform:translate(0,0)}15%{transform:translate(var(--lx,0px),var(--ly,0px))}65%{transform:translate(var(--lx,0px),var(--ly,0px))}100%{transform:translate(0,0)}}',
    /* ⭐ v3【无双贯穿】横向冲击波：终点宽度由 --pw 传入。
       ⛔ 用 CSS animation 而不用 WAAPI/transition —— headless 下 rAF 与 transition 起步都实测失败（宽度卡在 12px）。 */
    '.piercewave{position:fixed;pointer-events:none;z-index:150;height:14px;margin-top:-7px;border-radius:8px;'
      + 'background:linear-gradient(90deg,rgba(255,236,180,.98),rgba(255,166,96,.86) 55%,rgba(255,110,70,.22));'
      + 'box-shadow:0 0 18px rgba(255,170,90,.85);animation:pierceOut .19s cubic-bezier(.2,.9,.3,1) forwards}',
    '@keyframes pierceOut{0%{width:12px;opacity:1}70%{opacity:.9}100%{width:var(--pw,360px);opacity:0}}',
    '.cc.striking{animation:lungeOut .26s cubic-bezier(.25,.85,.3,1) both;z-index:26}',
    /* ⭐ 2026-11-27 修：冲刺体（塌批路径：先 render，卡已回营/移除，用它代替真卡冲过去）此前
     *   **只有类名没有样式** ⇒ 一个透明空盒子，实测"人根本没冲过去"。
     *   ⛔ 内联样式已给 position/left/top/width/height/transition，这里只补"看得见"的部分：
     *      卡形、圆角裁切、暗色兜底底（取不到卡图时也不是全透明）、金色描边与落影。 */
    '.cc.strike-proxy{border-radius:10px;overflow:hidden;background:rgba(18,15,12,.92);'
      + 'box-shadow:0 8px 26px rgba(0,0,0,.6),0 0 0 1px rgba(224,179,76,.4)}',
    '.cc.strike-proxy .ca{width:100%;height:100%;position:relative}',
    '.cc.strike-proxy .ca img{width:100%;height:100%;object-fit:cover;display:block}',
    /* v3：接触帧**满亮起步**（旧版 0% 全透明 ⇒ 要到 157ms 才最亮，比压缩峰值晚 60ms） */
    '@keyframes hitPop{0%{opacity:1;transform:translate(-50%,-50%) scale(.72)}16%{opacity:1;transform:translate(-50%,-50%) scale(1.06)}100%{opacity:0;transform:translate(-50%,-50%) scale(1.3)}}',
    '.castburst.hit{width:96px;height:96px;background:radial-gradient(circle,rgba(255,248,226,.98) 0%,rgba(255,202,120,.62) 32%,transparent 62%);animation:hitPop .26s ease-out forwards}',
    /* ⭐ S4d：先制段（疾步）的打击用**冷色** —— 段序本身已经重排成"先制先打"，颜色是第二重线索 */
    '.castburst.hit.cold{background:radial-gradient(circle,rgba(232,246,255,.98) 0%,rgba(120,190,255,.62) 40%,transparent 68%)}',
    /* ⭐ 2026-10-30 S4b：受击 —— 挨打方朝反方向弹一下 + 卡面闪血光。
       ⛔ 只用 transform / filter，不动 layout；`drop-shadow` 给一圈红晕（不动 box-shadow，避免与卡面固有阴影打架）。 */
    '@keyframes hurtHit{0%{transform:translate(0,0);filter:none}15%{transform:translate(var(--hx,0px),var(--hy,0px));filter:brightness(1.95) saturate(1.35) drop-shadow(0 0 13px rgba(255,84,62,.95))}42%{transform:translate(calc(var(--hx,0px) * -.3),calc(var(--hy,0px) * -.3));filter:brightness(1.3) saturate(1.2) drop-shadow(0 0 7px rgba(255,84,62,.6))}100%{transform:translate(0,0);filter:none}}',
    '.cc.hurt-hit{animation:hurtHit .14s cubic-bezier(.2,.9,.3,1) both;z-index:27}',
    /* ⭐ 2026-11-28：攻击力加成「落数」高亮 —— buff 事件的数字面（用户报"数字没变就开撞"）。
     *   金色描边 + 轻微放大，和受伤的 hurt-hit（红闪 + 位移）刻意区分：一个是"变强"，一个是"挨打"。
     *   ⛔ 只动 .stp 胶囊自身的 transform / box-shadow，不参与布局测量、不改卡面尺寸。 */
    '.stp.atk.atk-bump{animation:atkBump .46s ease-out both;z-index:6}',
    '@keyframes atkBump{0%{transform:scale(1)}35%{transform:scale(1.22);box-shadow:0 0 10px 2px rgba(240,214,154,.75)}100%{transform:scale(1)}}',
    /* ⭐ 2026-11-26 LOR 口径：临时增益到期 —— **只褪色、不位移、不闪红**。
     *   金色内/外光"亮一下再抽走"，读感是"这层加成散掉了"，而不是"挨了一下"。
     *   ⛔ 不许借 hurtHit / striking：那两个都带 transform，会被读成受击/出手。 */
    '@keyframes buffFade{0%{box-shadow:0 0 0 rgba(224,179,76,0),inset 0 0 0 rgba(224,179,76,0)}22%{box-shadow:0 0 14px 2px rgba(224,179,76,.5),inset 0 0 20px rgba(224,179,76,.3)}100%{box-shadow:0 0 0 rgba(224,179,76,0),inset 0 0 0 rgba(224,179,76,0)}}',
    '.cc.buff-fade{animation:buffFade .58s ease-out;z-index:26}',
    /* ⭐ 2026-10-30 S5：法术光点（飞向每个目标）+ 法术名。
       ⛔ 两者都挂 body + fixed（临时视觉统一口径）；光点只动 transform / opacity。 */
    '.spellorb{position:fixed;width:14px;height:14px;border-radius:50%;pointer-events:none;z-index:150;background:radial-gradient(circle,#fff8e2 0%,#e8c574 42%,rgba(224,179,76,0) 72%);box-shadow:0 0 14px 4px rgba(240,200,110,.8)}',
    /* ⭐ S5b：法术/技能的图标从**来源**（城邦 / 单位）浮起 */
    '.spellIcon{position:fixed;width:46px;height:46px;border-radius:8px;pointer-events:none;z-index:150;background-size:cover;background-position:center;box-shadow:0 0 18px 6px rgba(240,200,110,.7);animation:spellIconOut .95s ease-out forwards}',
    '@keyframes spellIconOut{0%{opacity:0;transform:translate(-50%,-50%) scale(.5)}18%{opacity:1;transform:translate(-50%,-50%) translateY(-8px) scale(1)}72%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) translateY(-44px) scale(.85)}}',
    '.spellname{position:fixed;transform:translate(-50%,-50%);pointer-events:none;font-family:var(--serif,serif);font-size:21px;letter-spacing:.16em;color:#f6e2ad;text-shadow:0 0 16px rgba(224,179,76,.85),0 2px 8px #000;animation:spellNameIn 1.15s ease-out forwards}',
    '@keyframes spellNameIn{0%{opacity:0;transform:translate(-50%,-50%) translateY(7px)}16%{opacity:1;transform:translate(-50%,-50%) translateY(0)}70%{opacity:1}100%{opacity:0;transform:translate(-50%,-50%) translateY(-12px)}}',
    /* 教学关卡高亮 */
    '.tut-glow{outline:1.5px solid rgba(214,178,96,.6)!important;outline-offset:2px;animation:tutPulse 2.2s ease-in-out infinite}',
    '@keyframes tutPulse{0%,100%{outline-color:rgba(214,178,96,.6)}50%{outline-color:rgba(214,178,96,.28)}}',
    '.hcc.sd{border-color:#57471d!important}',
    '.hcc.cb{border-color:#6e3724!important}',
    '#tutChip button{cursor:pointer}',
    '/* 选目标：已选中的目标加金框 */',
    '.cc.picked{outline:2px solid rgba(217,180,107,.9)!important;outline-offset:2px}',
    '.cc.challenged{outline:2px dashed rgba(224,120,90,.95)!important;outline-offset:2px}',
    '.cc.challenged::after{content:"⚔ 决斗";position:absolute;right:4px;top:3px;font-size:9px;color:#efc9a8;letter-spacing:.05em}',
    '/* 法术栈：条目内的效果摘要 */',
    '.stackcard .seff{display:block;font-size:10px;color:#a9a294;line-height:1.5;text-align:left;max-width:170px;margin-top:2px}',
    '#phaseBanner{font-size:15px!important;letter-spacing:.06em!important;padding:8px 16px!important;'
    + 'background:rgba(12,10,8,.82)!important;border:1px solid rgba(224,179,76,.35)!important;border-radius:10px!important}',
    '#phaseBanner b{color:#f0dcae}',
    /* 首页主菜单 */
    '.title-btns .go,.title-btns .home-btn{width:320px;text-align:center;font-family:var(--serif,serif);'
    + 'border-radius:10px;cursor:pointer;transition:transform .12s,border-color .12s}',
    '.title-btns .go{font-size:20px;letter-spacing:.3em;text-indent:.3em;padding:14px 0;font-weight:700;'
    + 'background:linear-gradient(180deg,#e8bb5c,#bd8a2e);color:#241a05;border:none;'
    + 'box-shadow:0 8px 26px rgba(224,179,76,.35),inset 0 1px 0 rgba(255,255,255,.5)}',
    '.title-btns .go:hover{transform:translateY(-2px) scale(1.02)}',
    '.title-btns .home-btn{font-size:15px;letter-spacing:.24em;text-indent:.24em;padding:12px 0;font-weight:600;'
    + 'border:1px solid rgba(224,179,76,.45);background:rgba(14,16,20,.72);color:#e8e2d6}',
    '.title-btns .home-btn:hover{transform:translateY(-1px);border-color:rgba(240,220,174,.9);color:#f0dcae}',
    /* 卡牌图鉴 */
    /* ⭐ 2026-11-20 B1：背景改不透明 —— 原来 rgba(...,.96) 让首页"万界归墟/开始对战"透出，
     *   在规则文字后面形成一层幽灵文字，是"文档味+杂乱"的最大来源。改成实色零功能风险。 */
    '#dexScreen{background:#08090c;flex-direction:column;padding:18px 22px;gap:12px;z-index:310}',
    '.dex-head{display:flex;align-items:center;gap:16px;color:#f0dcae;font:700 20px/1 var(--serif,serif);letter-spacing:.3em}',
    '.dex-head span{font:12px/1 var(--ui,sans-serif);letter-spacing:.1em;opacity:.7}',
    '.dex-head button{margin-left:auto;font:13px/1 var(--ui,sans-serif);padding:8px 14px;border-radius:8px;'
    + 'border:1px solid rgba(224,179,76,.5);background:rgba(14,16,20,.8);color:#e8e2d6;cursor:pointer}',
    '.dex-tabs{display:flex;gap:8px;flex-wrap:wrap}',
    '.dex-tabs button{font:12px/1 var(--ui,sans-serif);padding:7px 14px;border-radius:16px;'
    + 'border:1px solid rgba(140,154,180,.35);background:rgba(14,16,20,.7);color:#aeb8c8;cursor:pointer}',
    '.dex-tabs button.on{border-color:rgba(240,220,174,.9);color:#f0dcae;background:rgba(60,48,20,.55)}',
    '.dex-grid{flex:1;min-height:0;overflow-y:auto;display:grid;grid-template-columns:repeat(auto-fill,minmax(210px,1fr));gap:18px 16px;padding:6px 4px 18px}',
    '.dex-card .cc{width:100%!important;height:auto!important}',
    '.dex-card{cursor:pointer}',
    /* ⭐ 2026-11-19：统帅翻级徽章 + 底部升级条件小字（沿用既有金色/三段条语言，不引入新视觉） */
    '.dex-lvbadge{position:absolute;top:6px;right:6px;z-index:6;font:11px/1 var(--serif);letter-spacing:.06em;padding:3px 8px;border-radius:99px;background:rgba(224,179,76,.92);color:#241a05}',
    /* ⭐ 2026-11-19：升级条件改为绝对定位浮在立绘底部，不占卡内高度 ⇒ 统帅卡与常规卡外框等高 */
    '.dex-cond{position:absolute;left:0;right:0;bottom:0;z-index:5;font-size:9.5px;line-height:1.3;color:#e0c893;'
      + 'padding:5px 8px 4px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;'
      + 'background:linear-gradient(180deg,transparent,rgba(8,7,5,.9) 45%);text-shadow:0 1px 2px #000}',
    '.dex-cond:hover{color:#f7e6bd}',
    // ⭐ 2026-11-19：加宽 + 暗色滚动条（默认白条在暗色界面里很突兀）
    '.dex-body{width:100%;max-width:min(1500px,94vw);overflow-x:hidden;overflow-y:auto;flex:1;min-height:0}',
    '.dex-body::-webkit-scrollbar,.dex-grid::-webkit-scrollbar,.dex-side .e::-webkit-scrollbar{width:8px;height:8px}',
    '.dex-body::-webkit-scrollbar-track,.dex-grid::-webkit-scrollbar-track,.dex-side .e::-webkit-scrollbar-track{background:rgba(255,255,255,.03);border-radius:8px}',
    '.dex-body::-webkit-scrollbar-thumb,.dex-grid::-webkit-scrollbar-thumb,.dex-side .e::-webkit-scrollbar-thumb{background:rgba(224,179,76,.28);border-radius:8px}',
    '.dex-body::-webkit-scrollbar-thumb:hover,.dex-grid::-webkit-scrollbar-thumb:hover{background:rgba(224,179,76,.5)}',
    '.dex-body,.dex-grid,.dex-side .e{scrollbar-width:thin;scrollbar-color:rgba(224,179,76,.3) rgba(255,255,255,.03)}',
    '.dex-sec{margin-bottom:18px}',
    '.dex-sec h4{font-family:var(--serif,serif);color:#f0d69a;letter-spacing:.14em;font-weight:400;font-size:14px;margin:0 0 8px}',
    '.rule-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(255px,1fr));gap:9px}',
    '.rule-card{background:#12171e;border:1px solid #262d38;border-radius:8px;padding:10px 12px;position:relative}',
    '.rule-card .ri{font-size:17px}',
    '.rule-card .src{position:absolute;right:10px;top:9px;font-size:9px;color:#6f675a}',
    '.rule-card b{display:block;font-size:12.5px;color:#e8e2d5;margin:4px 0 3px;font-weight:400}',
    '.rule-card p{margin:0;font-size:12px;line-height:1.7;color:#c0b9aa}',
    '.rule-card p strong{color:#d8d1c2}',
    /* ⭐ 2026-11-20 B1：图鉴视觉升级 —— 规则页从"文档表格"往"规则手册"走。
     *   只加装饰性 CSS，不动任何 DOM/类名/JS（probe_dex 依赖 .rule-card/.src/.dex-sec 全部保留）。 */
    '.dex-body{background:radial-gradient(900px 380px at 50% -8%,rgba(224,179,76,.07),transparent 62%)}',
    '.dex-sec h4{padding-left:11px;border-left:2px solid rgba(224,179,76,.75);line-height:1.3}',
    '.rule-card{transition:border-color .15s,box-shadow .15s,transform .15s}',
    '.rule-card:hover{border-color:rgba(224,179,76,.45);box-shadow:0 4px 18px rgba(0,0,0,.35);transform:translateY(-2px)}',
    '.rule-card .ri{color:#f0d69a;opacity:.9}',
    '.kw-item{display:flex;gap:10px;background:#12171e;border:1px solid #262d38;border-left:2px solid #d9b46b;border-radius:6px;padding:9px 11px;margin-bottom:7px;align-items:flex-start}',
    '.kw-item .kicon{width:26px;height:26px;flex:0 0 auto;display:grid;place-items:center;color:#f0d69a}',
    /* ⭐ 2026-10-28 边界节：命名技能 / 衍生法术 芯片（图标或卡图缩略 + 名字） */
    '.skchips{display:flex;flex-wrap:wrap;gap:8px;margin-top:8px}',
    '.skchip{display:inline-flex;align-items:center;gap:6px;padding:5px 10px 5px 6px;border-radius:99px;'
      + 'border:1px solid rgba(224,179,76,.3);background:rgba(224,179,76,.06)}',
    '.skchip .kicon{width:20px;height:20px;flex:0 0 auto;display:grid;place-items:center;color:#f0d69a}',
    '.skchip .kicon svg{width:20px;height:20px}',
    '.skchip b{font:500 12.5px/1 var(--ui,sans-serif);color:#e8e2d6;font-weight:500;letter-spacing:.02em}',
    '.skchip .skthumb{width:20px;height:26px;border-radius:3px;object-fit:cover;border:1px solid rgba(224,179,76,.45)}',
    '.skchip .skthumb.sq{width:22px;height:22px;border-radius:4px}',
    '.kw-item .kicon svg{width:20px;height:20px}',
    '.kw-item b{font-size:12.5px;color:#e8e2d5;font-weight:400}',
    '.kw-item .kd{font-size:11px;color:#a9a294;line-height:1.6;margin-top:2px}',
    '.kw-item .kc{margin-left:auto;font-size:10px;color:#8d8b84;white-space:nowrap}',
    '.kw-item.fac{border-left-color:var(--fac,#d9b46b)}',
    '.dex-chips{display:flex;gap:6px;flex-wrap:wrap;margin:0 0 10px;align-items:center}',
    '.dex-chip{font:11.5px/1 var(--ui,sans-serif);padding:6px 12px;border-radius:99px;border:1px solid #333a46;background:none;color:#9d9384;cursor:pointer}',
    '.dex-chip.on{border-color:#d9b46b;color:#f0d69a}',
    '.dex-search{flex:1 1 200px;background:#0a0d11;border:1px solid #2b3340;border-radius:6px;color:#e9e4d6;padding:7px 10px;font:12px var(--ui,sans-serif);outline:none}',
    '.dex-search:focus{border-color:#d9b46b}',
    '.arm-fac{font-size:10.5px;color:#8d8b84;letter-spacing:.12em;margin:12px 0 6px}',
    '.dex-armgrid{display:grid;grid-template-columns:repeat(auto-fill,minmax(175px,1fr));gap:10px}',
    '.dex-armgrid .armcard{cursor:default}',
    /* 教学提示条上的步骤章 */
    '.tut-line{display:flex;align-items:center;gap:8px;flex-wrap:wrap;padding:4px 0}',
    /* A 版式：底部教练条 */
    '.guidebar{position:relative}',
    '.tut-coach{display:flex;align-items:center;gap:14px;background:rgba(12,10,8,.93);border:1px solid rgba(224,179,76,.55);'
    + 'border-radius:10px;padding:9px 14px;box-shadow:0 14px 34px #000c}',
    '.tc-l{display:flex;flex-direction:column;gap:3px;min-width:112px;border-right:1px solid rgba(224,179,76,.28);padding-right:12px}',
    '.tc-step{font:500 12px/1 var(--ui,sans-serif);color:#e0b34c;letter-spacing:.08em}',
    '.tc-name{font:12px/1 var(--ui,sans-serif);color:#9a907a}',
    '.tc-dots{display:flex;gap:3px}',
    '.tc-dots i{width:6px;height:6px;border-radius:50%;background:rgba(154,144,122,.45)}',
    '.tc-dots i.on{background:#e0b34c}',
    '.tc-m{flex:1;min-width:0}',
    /* ⭐ 2026-10-28 B1：统帅对话条 —— 头像 + 台词 + 滑入/呼吸动画 */
    '#guide:has(#tutLine){background:none;border-color:transparent;box-shadow:none;min-height:0;padding:0;height:auto}',
    '#tutLine{position:absolute;bottom:calc(100% + 10px);left:50%;transform:translateX(-50%);'
      + 'width:max-content;max-width:min(620px,92vw);z-index:40}',
    '.tut-coach.slide-in{animation:tcFade .26s ease-out}',
    '@keyframes tcFade{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}',
    /* ⛔ 2026-11-02 修「步骤框每动一下向右晃一下」：
     *   `#tutLine` 靠 `transform:translateX(-50%)` 居中，而 tcFade 的 transform 只写 translateY
     *   ⇒ 动画一开始就把 -50% 顶掉，整条**向右跳半个身位**，动画结束再弹回中间。
     *   实测跳变量 = 129px = 半个宽度（316 → 258 时同理）。
     *   ⇒ #tutLine 用自己的一套关键帧，把 -50% 带进去（id+class 特异性高于 .tut-coach.slide-in）。 */
    '#tutLine.slide-in{animation:tcFadeC .26s ease-out}',
    '@keyframes tcFadeC{from{opacity:0;transform:translate(-50%,8px)}to{opacity:1;transform:translate(-50%,0)}}',
    /* ⛔ 2026-11-02 修「教学文案显示不全」：`.toast` 固定在 bottom:262px，正好落在教练条内部
     *   ⇒ "选格位/费用不足"这类一次性提示会**横穿教练条那行话**，看上去就是文案被切了一半。
     *   教练条在的时候用 --toast-lift 把 toast 整体抬到教练条上方（高度由 tutApplyControls 实测写入）。 */
    'body #toast{bottom:calc(262px + var(--toast-lift,0px))}',
    '.tut-coach .tc-ava{width:48px;height:54px;flex:0 0 auto;border-radius:6px;background-size:cover;background-position:center;'
      + 'border:1px solid rgba(224,179,76,.55);box-shadow:0 4px 12px #000a;animation:tcBreath 3.2s ease-in-out infinite}',
    '.tut-coach .tc-main{flex:1;min-width:0}',
    '.tut-coach .tc-nm{font-family:var(--serif,Georgia,serif);font-size:14px;color:#f0dcae;letter-spacing:.06em;margin-right:8px}',
    '.tut-coach .tc-say{font:500 14px/1.5 var(--serif,Georgia,serif);color:#f4ead2;margin:4px 0 5px;text-shadow:0 1px 0 #000}',
    '@keyframes tcSlide{from{opacity:0;transform:translateX(-14px)}to{opacity:1;transform:translateX(0)}}',
    '@keyframes tcBreath{0%,100%{transform:scale(1)}50%{transform:scale(1.03)}}',
    /* ⭐ 2026-10-28 B4：教学完成反馈幕 */
    '#tutDoneScreen{position:fixed;inset:0;z-index:70;display:none;align-items:center;justify-content:center;'
      + 'background:rgba(5,4,2,.82);backdrop-filter:blur(3px)}',
    '#tutDoneScreen.open{display:flex}',
    '#tutDoneScreen .td-card{display:flex;align-items:stretch;max-width:720px;border-radius:16px;overflow:hidden;'
      + 'border:1.5px solid rgba(224,179,76,.55);box-shadow:0 30px 90px #000;background:#14100a;animation:tcSlide .3s ease-out}',
    '#tutDoneScreen .td-art{width:300px;min-height:340px;background-size:cover;filter:saturate(.95)}',
    '#tutDoneScreen .td-tx{padding:34px 34px 28px;display:flex;flex-direction:column;justify-content:center;gap:10px}',
    '#tutDoneScreen .td-k{font:500 12px/1 var(--ui,sans-serif);letter-spacing:.3em;color:#9a907a}',
    '#tutDoneScreen h2{font-family:var(--serif,Georgia,serif);font-size:34px;letter-spacing:.2em;color:#f3cd7e;margin:0}',
    '#tutDoneScreen p{font:14px/1.7 var(--ui,sans-serif);color:#cfc7b6;margin:0}',
    '#tutDoneScreen .td-btns{display:flex;gap:10px;margin-top:14px}',
    '#tutDoneScreen .td-go{font:500 14px/1 var(--ui,sans-serif);letter-spacing:.1em;padding:11px 22px;border-radius:8px;'
      + 'background:#e0b34c;color:#241a05;border:none;cursor:pointer}',
    '#tutDoneScreen .td-hm{font:500 14px/1 var(--ui,sans-serif);letter-spacing:.1em;padding:11px 22px;border-radius:8px;'
      + 'background:transparent;color:#cfc7b6;border:1px solid #4a4339;cursor:pointer}',
    '@media(max-width:820px){#tutDoneScreen .td-art{display:none}}',
    /* ⭐ 2026-10-28 教程二：蜕变三要素小卡 */
    '#tutAscCard{position:fixed;inset:0;z-index:72;display:none;align-items:center;justify-content:center;'
      + 'background:rgba(5,4,2,.72);backdrop-filter:blur(2px)}',
    '#tutAscCard.open{display:flex}',
    '#tutAscCard .ta-card{width:560px;border-radius:16px;padding:24px 28px 20px;background:#14100a;'
      + 'border:1.5px solid rgba(224,179,76,.55);box-shadow:0 30px 90px #000;animation:tcFade .3s ease-out}',
    '#tutAscCard .ta-h{font-family:var(--serif,Georgia,serif);font-size:22px;letter-spacing:.18em;color:#f3cd7e;text-align:center;margin-bottom:14px}',
    '#tutAscCard .ta-pair{display:flex;align-items:center;justify-content:center;gap:14px;margin-bottom:12px}',
    '#tutAscCard .ta-a{width:120px;height:160px;border-radius:8px;background-size:cover;background-position:center 12%;'
      + 'border:1.5px solid rgba(224,179,76,.45);position:relative}',
    '#tutAscCard .ta-a span{position:absolute;left:8px;bottom:6px;font:500 12px/1 var(--ui,sans-serif);color:#e8e2d6;text-shadow:0 1px 2px #000}',
    '#tutAscCard .ta-arrow{font-size:26px;color:#e0b34c}',
    '#tutAscCard .ta-list{list-style:none;margin:0 0 6px;padding:0}',
    '#tutAscCard .ta-list li{font:13px/1.9 var(--ui,sans-serif);color:#cfc7b6;border-bottom:1px dashed rgba(224,179,76,.2);padding:4px 2px}',
    '#tutAscCard .ta-list li b{color:#f0dcae;margin-right:10px;font-weight:500}',
    '#tutAscCard .ta-list li b.s{color:#e0b34c}',
    '#tutAscCard .ta-btns{text-align:center;margin-top:10px}',
    '#tutAscCard .ta-go{font:500 14px/1 var(--ui,sans-serif);letter-spacing:.2em;padding:10px 36px;border-radius:8px;'
      + 'background:#e0b34c;color:#241a05;border:none;cursor:pointer}',
    '.tc-h{font:13px/1.55 var(--ui,sans-serif);color:#e8e2d6}',
    '.tc-h b{color:#f0dcae}',
    '.tc-rule{margin-top:3px;font:12px/1.5 var(--ui,sans-serif);color:#a8c9a8}',
    '#tutBigNext{font:500 13px/1 var(--ui,sans-serif);letter-spacing:.1em;padding:10px 20px;border-radius:8px;white-space:nowrap;'
    + 'background:#e0b34c;color:#241a05;border:none;cursor:pointer}',
    '.tut-num{position:absolute;top:-7px;right:-7px;width:17px;height:17px;border-radius:50%;background:rgba(214,178,96,.78);'
    + 'color:#1c1508;font:500 11px/17px var(--ui,sans-serif);text-align:center;z-index:6;pointer-events:none}',
    '.ghp i::before{width:var(--citypct,100%)!important;transition:width .25s ease}',
    /* ===== A 字体三级制（最小 12px；标题走系统衬线——骨架已有 --serif: 楷体栈）===== */
    '.bench .cap{font-family:var(--serif);font-size:12px!important;letter-spacing:.22em!important}',
    '.ghp small{font-family:var(--serif);font-size:12px!important;letter-spacing:.16em!important}',
    '.hc .hnm,.armcard .hnm{font-family:var(--serif);font-size:13px!important;letter-spacing:.04em!important}',
    '.hc .heff,.armcard .heff{font-size:11px!important;line-height:1.38!important}',   // ⭐ 2026-10-26 变体一：12px/2行 → 11px/3行
    '.hc .hfoot .ty,.hc .hfoot .hs,.armcard .hfoot .ty{font-size:12px!important}',
    '.tc-step{font-family:var(--serif)!important;font-size:12.5px!important}',
    '.tc-name{font-family:var(--serif);font-size:12.5px!important;color:#c9b78c!important}',
    '.tc-h{font-size:13.5px!important;line-height:1.6!important}',
    /* ===== B 军营/卡槽半透明化（暖色透出城邦美术，去掉近黑实板与重内阴影）===== */
    '.bench{background:linear-gradient(180deg,rgba(52,40,22,.38),rgba(26,20,12,.52))!important;'
    + 'border:1px solid rgba(224,179,76,.22)!important;box-shadow:inset 0 1px 0 rgba(224,179,76,.10)!important}',
    '.bench.right{background:linear-gradient(180deg,rgba(48,30,22,.38),rgba(24,16,12,.52))!important;'
    + 'border-color:rgba(214,140,96,.24)!important}',
    '.niche{background:rgba(0,0,0,.18)!important;border:1px solid rgba(224,179,76,.16)!important;'
    + 'box-shadow:inset 0 1px 3px rgba(0,0,0,.35)!important;border-radius:8px!important}',
    '.bench.right .niche{border-color:rgba(214,140,96,.16)!important}',
    /* ===== C 统帅四件套（金框 + 角饰 + 徽 + 能力常驻）===== */
    /* 统帅唯一区别：名字与能力文本金色（不描边、不放大、无徽章） */
    '.cc.cmd .cbar .nm{color:#e0b34c!important}',
    '.cc .cabl{position:absolute;left:3px;right:3px;bottom:22px;z-index:4;font:11.5px/1.45 var(--ui,sans-serif);color:#d9b566;'
    + 'text-align:center;background:rgba(0,0,0,.38);border-radius:4px;padding:2px 3px;pointer-events:none;'
    + 'display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}',
    '.hc.cmd .hnm{color:#e0b34c!important}',
    /* 统帅详情：Lv1/Lv2/Lv3 立绘 + 能力与升级条件（2026-11-19 补立绘） */
    '.dlv{margin-top:12px;border-top:1px dashed rgba(224,179,76,.28);padding-top:10px}',
    '.dlv-h{font-size:11px;letter-spacing:.16em;color:#c9a96a;margin-bottom:8px}',
    '.dlv .lvrow{display:flex;gap:12px;align-items:flex-start;padding:9px 0;border-bottom:1px dashed rgba(140,154,180,.16)}',
    '.dlv .lvrow:last-child{border-bottom:none}',
    '.dlv .lvpic{width:56px;height:76px;flex:0 0 auto;border-radius:6px;border:1px solid rgba(224,179,76,.34);background-size:cover;background-position:center top;background-repeat:no-repeat}',
    '.dlv .lvpic.lvnone{display:grid;place-items:center;font-size:11px;color:#8f8674;background:rgba(255,255,255,.03)}',
    '.dlv .lvmain{flex:1;min-width:0}',
    '.dlv .lvrow b{color:#f0dcae;letter-spacing:.1em;margin-right:8px}',
    '.dlv .lvrow .lvst{color:#9fb0c8;font-size:12px}',
    '.dlv .lvrow p{margin:4px 0;line-height:1.7}',
    '.dlv .lvrow small{color:#8f9aab}',
    '.dstats{display:flex;gap:18px;margin:8px 0}',
    /* 锁链可视化 */
    '.cc.chained .ca{box-shadow:inset 0 0 0 2px rgba(196,74,74,.92),0 0 12px rgba(196,74,74,.45)}',
    /* 战报抽屉（统一主题） */
    '#logDrawer .lghead{font:700 13px/1 var(--serif,serif);letter-spacing:.24em;color:#f0dcae;'
    + 'padding-bottom:10px;border-bottom:1px solid rgba(224,179,76,.3);margin-bottom:10px}',
    '#logDrawer .lgtabs{display:flex;gap:8px;margin:0 0 8px}',
    '#logDrawer .lgtabs button{flex:1;padding:7px 0;border-radius:7px;cursor:pointer;'
    + 'border:1px solid rgba(140,154,180,.28);background:rgba(255,255,255,.03);color:#a9a294;'
    + 'font:600 12px/1 var(--ui,sans-serif);letter-spacing:.08em}',
    '#logDrawer .lgtabs button.on{border-color:rgba(224,179,76,.7);background:rgba(224,179,76,.14);color:#f0dcae}',
    '#logDrawer .lgsub{font-size:11px;line-height:1.6;color:#8f9aab;margin:0 0 10px}',
    '#logBody>div{padding:4px 2px;border-bottom:1px dashed rgba(140,154,180,.13);line-height:1.7;'
    + 'white-space:pre-wrap;word-break:break-word}',
    '#logBody>div:nth-child(odd){background:rgba(255,255,255,.02)}',
    '#logBody .lg-turn{color:#e8c883;font-weight:700;margin-top:6px}',
    '#logBody .lg-combat{color:#b9c7da}',
    '#logBody .lg-city{color:#e8a58c}',
    '#logBody .lg-dead{color:#d99a9a}',
    '#logBody .lg-note{color:#9cc0e0}',
    '#logDrawer .lgfoot{display:flex;gap:8px;margin-top:14px}',
    '#logDrawer .lgfoot button{flex:1;padding:9px 0;border-radius:8px;cursor:pointer;'
    + 'border:1px solid rgba(224,179,76,.45);background:rgba(14,16,20,.85);color:#e8e2d6;'
    + 'font:600 12px/1 var(--ui,sans-serif);letter-spacing:.12em}',
    '#logDrawer .lgfoot button:hover{border-color:rgba(240,220,174,.9);color:#f0dcae}',
    '#logClose:hover{border-color:rgba(240,220,174,.9);color:#f0dcae}',
    '.chainbadge{position:absolute;left:2px;bottom:2px;font-size:11px;line-height:1;padding:2px 4px;border-radius:6px;'
    + 'background:rgba(120,26,26,.92);color:#ffd9d9;border:1px solid rgba(255,140,140,.6);z-index:3}',
    '#tutBigNext{font:700 13px/1 var(--ui,sans-serif);letter-spacing:.12em;padding:8px 18px;border-radius:8px;'
    + 'background:linear-gradient(180deg,#e8bb5c,#bd8a2e);color:#241a05;border:none;cursor:pointer;'
    + 'box-shadow:0 4px 14px rgba(224,179,76,.4);animation:tutPulse 1.4s ease-in-out infinite}',
    '.tut-step{display:inline-block;margin-right:10px;padding:4px 10px;border-radius:14px;'
    + 'background:rgba(60,48,20,.7);border:1px solid rgba(224,179,76,.55);color:#f0dcae;font-weight:700}',
    '.tut-rule{display:block;margin-top:6px;padding:6px 10px;border-radius:8px;'
    + 'background:rgba(40,52,30,.55);border-left:3px solid #9fd89f;color:#d6ecd6}',

    /* ==================== #6 战场中缝过渡带（2026-10-16） ====================
     * 意图：**每半棋盘是城邦主题，战场是过渡** —— 不做全局统一色罩（那样会抹平城邦个性），
     * 改为在**中缝桥接**：左暖（沙河金）→ 中央中性 → 右冷（赤壁青蓝），
     * 让"亮 → 过渡 → 暗"读成**一条连续的光轴**，而不是两块拼图。 */
    /* ① 中缝两侧的城邦气息（只渗入两端，中央保持中性） */
    '#battle::before{content:"";position:absolute;inset:0;pointer-events:none;z-index:12;'
    + 'background:linear-gradient(90deg,rgba(214,168,92,.22),rgba(214,168,92,0) 30%),'
    + 'linear-gradient(270deg,rgba(86,124,178,.24),rgba(86,124,178,0) 30%)}',
    /* ② 接缝光：左边一道暖光、右边一道冷光，把两半"焊"在战场上 */
    '#battle::after{content:"";position:absolute;inset:0;pointer-events:none;z-index:13;'
    + 'box-shadow:inset 20px 0 28px -20px rgba(240,200,120,.55),inset -20px 0 28px -20px rgba(130,175,255,.45)}',
    /* ③ 轨道可见化：原来是 16% 透明 ≈ 看不见；提到 30% 并加一条低位底光（读得出"这是 5 条轨"） */
    '.lane{border-color:rgba(168,186,214,.30)!important}',
    '.lane::after{content:"";position:absolute;left:7%;right:7%;bottom:5px;height:2px;border-radius:2px;'
    + 'background:linear-gradient(90deg,transparent,rgba(224,179,76,.34),transparent);pointer-events:none}',
    /* ④ 军营空格退到背景：原来是 34% 金边 + 有框的"黑抽屉"，比战场还抢眼 */
    '.niche{border-color:rgba(180,156,96,.14)!important;background:rgba(8,10,14,.30)!important;box-shadow:none!important}',
    '.niche::before,.niche svg{opacity:.30}',
    '.bench .cap{opacity:.62}',
    /* ⑤ 统一暗角：给整块棋盘一层内暗角 + 细描边，保证"这是一个棋盘" */
    '.board{box-shadow:inset 0 0 90px 22px rgba(0,0,0,.42)}',

    /* ==================== 状态光（2026-10-16） ====================
     * 对标 Marvel Snap 设计师自述最得意的做法：「用发光边框表示这一区谁领先」。
     * 我们口径：这条轨**只有一方**在场 ⇒ 谁的刀会落在谁的城上。 */
    '.lane.lead-mine{box-shadow:inset 0 0 26px rgba(224,179,76,.20),inset 0 0 0 1px rgba(224,179,76,.32)}',
    '.lane.lead-foe{box-shadow:inset 0 0 26px rgba(232,112,63,.20),inset 0 0 0 1px rgba(232,112,63,.34)}',
    /* ⑥ 军营略窄（-12%）→ 战场更宽：军营是次要区，战场是主舞台 */
    ':root{--bench-w:clamp(112px,8vw,132px)}',   // ⭐ 2026-10-26：回退单列（2 列被否），略加宽到 112~132   // ⭐ 2026-10-26 A1：军营 2 列（原 clamp(108px,7.3vw,150px)）
    /* ⑦ 军备立绘占位（2026-10-18）：缺图时用「阵营字 + 档位罗马数字」，不再错放沙河的图 */
    '.armph{display:flex;flex-direction:column;align-items:center;justify-content:center;width:100%;height:100%;'
    + 'background:linear-gradient(160deg,#2a2419,#151109);border-radius:8px}',
    '.armph b{font-family:var(--serif,Georgia,serif);font-size:30px;line-height:1;color:var(--fac,#e0b34c);opacity:.92}',
    '.armph i{font-style:normal;font-size:11px;letter-spacing:.18em;color:#8d8272;margin-top:5px}',
    '.armph.big{position:absolute;inset:0;border-radius:0}',
    '.armph.big b{font-size:96px}',
    '.armph.big i{font-size:14px;margin-top:12px}',
    /* ⭐ S2：手牌「升级」角标 + 详情横幅 */
    '.hc.up .hcc{border-color:#e0b34c!important;box-shadow:inset 0 0 0 1px rgba(224,179,76,.75),0 0 14px rgba(224,179,76,.35)}',
    '.upbar{margin:2px 3px 1px;padding:2px 0;border-radius:4px;text-align:center;font:700 9px/1.2 var(--ui,sans-serif);'
    + 'letter-spacing:.08em;color:#241a05;background:linear-gradient(90deg,#e8bb5c,#bd8a2e)}',
    '.dup{margin:0 0 10px;padding:8px 10px;border-radius:8px;border:1px solid rgba(224,179,76,.45);'
    + 'background:rgba(224,179,76,.10);color:#f0dcae;font-size:12.5px;line-height:1.65}',
    '.dup b{display:block;color:#f6d98f;margin-bottom:3px;letter-spacing:.04em}',
    '.dup span{display:block;opacity:.88}',
    /* ⭐ 2026-11-22 征途强化：详情里的「已装强化」段（实例驱动，静态卡表查不到） */
    '.dmods{margin:0 0 10px;padding:8px 10px;border-radius:8px;border:1px solid rgba(190,156,214,.45);'
    + 'background:rgba(140,110,170,.12);color:#e5d8ee;font-size:12.5px;line-height:1.55}',
    '.dmods-h{color:#d9bdf0;font:700 11px/1.4 var(--ui,sans-serif);letter-spacing:.1em;margin-bottom:5px}',
    '.dmod{padding:3px 0;border-top:1px dashed rgba(190,156,214,.22)}',
    '.dmod b{display:inline-block;margin-right:8px;color:#f0dcae}',
    '.dmod small{display:block;opacity:.72}',
    /* ══════════════════════════════════════════════════════════════════════
     * ⭐ 2026-11-02 统帅 Lv2/Lv3「箔面」动效（学炉石金卡，⛔ 无粒子）
     *   四效果 = ①箔纹（静态细斜纹）②高光扫（只动 transform）③描金框（inset 阴影）④光呼吸（opacity）
     *   Lv1 不挂这个层；Lv2 只开 ①②④；Lv3 四层全开 + 双扫。
     *
     *   ⭐ 第二版：**按阵营细分**。不只换颜色，五个维度各自不同 ——
     *     --cf-base  扫光周期（阵营的"性子"：赤壁急 6s / 镜庭缓 12s）
     *     --cf-bbase 呼吸周期      --cf-spd 等级倍率（Lv3 = .76，都比 Lv2 快一点）
     *     --cf-sk    扫光倾角（镜庭几乎垂直 -4deg，赤壁最陡 -20deg）
     *     --cf-wd    扫光宽度（镜庭最窄 17%，赤壁最宽 34%）
     *     --cf-foil  箔纹密度 + 光的位置（苍穹光从顶上来，赤壁压在底部，镜庭偏中段）
     *   ⚠️ 刻意不给 will-change：同屏最多约 20 张统帅卡，逐个提升图层会撑爆显存，交给浏览器自己判断。
     * ══════════════════════════════════════════════════════════════════════ */
    '.cf{position:absolute;inset:0;z-index:1;pointer-events:none;border-radius:inherit;overflow:hidden;'
    + 'opacity:0;mix-blend-mode:screen;'
    + '--cf-base:9.2s;--cf-bbase:8.5s;--cf-spd:1;--cf-sk:-11deg;--cf-wd:26%;'
    + 'background-image:var(--cf-foil);'
    + 'animation:cfBreathe calc(var(--cf-bbase) * var(--cf-spd)) ease-in-out infinite}',
    '@keyframes cfBreathe{0%,100%{opacity:calc(var(--cf-o) * .55)}50%{opacity:var(--cf-o)}}',
    '.cf::before,.cf::after{content:"";position:absolute;top:-25%;bottom:-25%;left:0;width:var(--cf-wd);'
    + 'background:linear-gradient(90deg,transparent,var(--cf-hi),transparent);'
    + 'transform:translateX(-140%) skewX(var(--cf-sk));'
    + 'animation:cfSweep calc(var(--cf-base) * var(--cf-spd)) cubic-bezier(.45,0,.25,1) infinite}',
    '.cf::after{display:none;opacity:.55;'
    + 'animation-delay:calc(var(--cf-base) * var(--cf-spd) / 2)}',
    '@keyframes cfSweep{0%{transform:translateX(-140%) skewX(var(--cf-sk))}'
    + '52%,100%{transform:translateX(340%) skewX(var(--cf-sk))}}',
    '.cf[data-lv="2"]{--cf-o:.16;--cf-spd:1}',
    '.cf[data-lv="3"]{--cf-o:.28;--cf-spd:.76;'
    + 'box-shadow:inset 0 0 0 1px var(--cf-edge),inset 0 0 22px -8px var(--cf-gl)}',
    '.cf[data-lv="3"]::after{display:block}',
    /* ══ 四阵营：材质、性子、光位各不相同 ══ */
    /* 沙河 · 旧黄铜 + 沙尘 —— 厚重、慢，光压在底部，扫光宽而平 */
    '.cf.sd{--cf-gl:rgba(226,206,150,.55);--cf-hi:rgba(255,238,200,.22);--cf-edge:rgba(226,206,150,.55);'
    + '--cf-base:11s;--cf-bbase:10s;--cf-sk:-8deg;--cf-wd:30%;'
    + '--cf-foil:repeating-linear-gradient(104deg,rgba(255,236,190,.065) 0 1px,transparent 1px 3px),'
    + 'radial-gradient(ellipse 66% 42% at 50% 90%,var(--cf-gl) 0%,transparent 72%)}',
    /* 苍穹 · 抛光银 + 高空强光 —— 快而窄、角度陡，光从顶上来（不是从底下发） */
    '.cf.gd{--cf-gl:rgba(150,196,238,.52);--cf-hi:rgba(226,242,255,.26);--cf-edge:rgba(196,222,255,.55);'
    + '--cf-base:7.5s;--cf-bbase:7s;--cf-sk:-16deg;--cf-wd:20%;'
    + '--cf-foil:repeating-linear-gradient(104deg,rgba(228,242,255,.075) 0 1px,transparent 1px 5px),'
    + 'radial-gradient(ellipse 74% 34% at 50% 6%,var(--cf-gl) 0%,transparent 74%)}',
    /* 赤壁 · 暗青铜 + 火 —— 最急最宽最陡，光压在底部（火在下面烧） */
    '.cf.cb{--cf-gl:rgba(216,128,62,.62);--cf-hi:rgba(255,214,160,.26);--cf-edge:rgba(226,158,96,.60);'
    + '--cf-base:6s;--cf-bbase:5.2s;--cf-sk:-20deg;--cf-wd:34%;'
    + '--cf-foil:repeating-linear-gradient(104deg,rgba(255,190,120,.085) 0 1px,transparent 1px 4px),'
    + 'radial-gradient(ellipse 62% 40% at 50% 86%,var(--cf-gl) 0%,transparent 70%)}',
    /* 镜庭 · 真镜面 —— 最缓最窄、几乎垂直，光偏中段（像有东西在镜面上滑过） */
    '.cf.mz{--cf-gl:rgba(150,190,238,.58);--cf-hi:rgba(232,244,255,.22);--cf-edge:rgba(198,222,255,.60);'
    + '--cf-base:12s;--cf-bbase:11s;--cf-sk:-4deg;--cf-wd:17%;'
    + '--cf-foil:repeating-linear-gradient(104deg,rgba(232,244,255,.055) 0 1px,transparent 1px 2px),'
    + 'radial-gradient(ellipse 60% 36% at 50% 68%,var(--cf-gl) 0%,transparent 70%)}',
    '@media (prefers-reduced-motion:reduce){.cf,.cf::before,.cf::after{display:none!important}}',
    /* ⭐ 2026-11-28 统一滚动条：UA 默认的滚动条是浅灰白，落在暗金面板上非常扎眼
       （设置面板、征途选将/选卡、战报抽屉都会露出来）。这里做一条全局兜底，
       以后新面板自动继承；图鉴 / 工坊已有各自更细的覆盖，不动它们。 */
    '::-webkit-scrollbar{width:10px;height:10px}',
    '::-webkit-scrollbar-track{background:rgba(255,255,255,.035);border-radius:10px}',
    '::-webkit-scrollbar-thumb{background:rgba(224,179,76,.32);border-radius:10px;'
      + 'border:2px solid transparent;background-clip:padding-box}',
    '::-webkit-scrollbar-thumb:hover{background:rgba(224,179,76,.58);background-clip:padding-box}',
    '::-webkit-scrollbar-corner{background:transparent}',
    'html{scrollbar-width:thin;scrollbar-color:rgba(224,179,76,.38) rgba(255,255,255,.04)}'
  ].join('\n');
  document.head.appendChild(st);
}

function ensureDrawer() {
  if (document.getElementById('logDrawer')) return;
  var d = document.createElement('div');
  d.id = 'logDrawer';
  d.setAttribute('aria-hidden', 'true');
  d.style.cssText = 'position:fixed;right:0;top:0;height:100%;width:min(430px,94vw);z-index:320;'
    + 'background:rgba(12,10,8,.96);border-left:1px solid rgba(224,179,76,.35);padding:14px 14px 22px;'
    + 'overflow:auto;font:12px/1.7 var(--ui,sans-serif);color:#e8e2d6;transform:translateX(100%);'
    + 'transition:transform .22s ease;pointer-events:auto';
  d.innerHTML = '<div class="lghead">战 报</div>'
    + '<div class="lgtabs"><button id="logTabEngine" class="on">引擎战报</button>'
    + '<button id="logTabFeed">事件流</button></div>'
    + '<div class="lgsub" id="lgSub">引擎原始流水：按轨显示谁打谁、伤害、亡语、阵亡、未格挡、无双、城邦伤害</div>'
    + '<div id="logBody"></div>'
    + '<div class="lgfoot"><button id="logCopy">复制战报</button><button id="logClose">关 闭</button></div>';
  document.body.appendChild(d);
  d.querySelector('#logClose').onclick = function () { toggleDrawer(false); };
  d.querySelector('#logTabEngine').onclick = function () { _logTab = 'engine'; _logLen = -1; renderDrawer(); };
  d.querySelector('#logTabFeed').onclick = function () { _logTab = 'feed'; _logLen = -1; renderDrawer(); };
  d.querySelector('#logCopy').onclick = function () {
    var txt = (G && G.log ? G.log.map(lgPhaseText).join('\n') : '')
      + '\n\n— 事件流 —\n' + _feed.join('\n').replace(/<[^>]+>/g, '');
    var ok = false;
    try { if (navigator.clipboard) { navigator.clipboard.writeText(txt); ok = true; } } catch (e) { }
    if (!ok) {
      var ta = document.createElement('textarea'); ta.value = txt;
      ta.style.cssText = 'position:fixed;left:-9999px;top:0'; document.body.appendChild(ta);
      ta.select(); try { document.execCommand('copy'); ok = true; } catch (e) { }
      ta.parentNode.removeChild(ta);
    }
    toast(ok ? '<span class="tag">战报</span>已复制到剪贴板' : '<span class="tag">战报</span>复制失败', 1800);
  };
  var btn = document.createElement('button');
  btn.id = 'logMenuBtn'; btn.textContent = '战 报';
  var mp = $('#menuPop');
  /* ⭐ 2026-11-24：<hr id="devSep"> 已随开发组一起删除，战报按钮改为直接 append 到菜单末尾。 */
  if (mp) mp.appendChild(btn);
  btn.onclick = function () { toggleDrawer(!_drawerOpen); };
}
function toggleDrawer(on) {
  ensureDrawer();
  _drawerOpen = !!on;
  var d = document.getElementById('logDrawer'); if (!d) return;
  d.style.transform = _drawerOpen ? 'translateX(0)' : 'translateX(100%)';
  d.setAttribute('aria-hidden', _drawerOpen ? 'false' : 'true');
  renderDrawer();
}
function renderDrawer() {
  if (!_drawerOpen) return;
  var body = document.getElementById('logBody'); if (!body) return;
  var te = document.getElementById('logTabEngine'), tf = document.getElementById('logTabFeed');
  if (te) te.className = (_logTab === 'engine') ? 'on' : '';
  if (tf) tf.className = (_logTab === 'feed') ? 'on' : '';
  var logs = (G && G.log) ? G.log : [];
  _logLen = logs.length;
  if (_logTab === 'feed') {
    var sub0 = document.getElementById('lgSub');
    if (sub0) sub0.textContent = '事件流：按玩家可见层归纳的摘要（伤害 / 阵亡 / 增益 / 城邦）';
    body.innerHTML = _feed.length ? _feed.slice(-80).map(function (t) { return '<div>' + t + '</div>'; }).join('')
      : '<div style="opacity:.5">（本局还没有事件）</div>';
    return;
  }
  if (!logs.length) { body.innerHTML = '<div style="opacity:.5">（本局还没有战报）</div>'; return; }
  var start = Math.max(0, logs.length - 800);
  var sub = document.getElementById('lgSub');
  if (sub) sub.textContent = '引擎原始流水 · 共 ' + logs.length + ' 行'
    + (start > 0 ? '（只显示最后 800 行）' : '') + ' · 按轨显示谁打谁 / 亡语 / 城邦伤害';
  body.innerHTML = logs.slice(start).map(function (s) {
    s = lgPhaseText(s);
    var cls = 'lgline';
    if (/^—— 第 |^【[BE]\d/.test(s)) cls += ' lg-turn';
    else if (/^  ─ |^  ├ |^  └ |^  结算：/.test(s)) cls += ' lg-combat';
    if (/城邦|未格挡|无双|完美格挡|冲城/.test(s)) cls += ' lg-city';
    if (/阵亡|亡语|击杀/.test(s)) cls += ' lg-dead';
    if (/【宣布进攻】|【RANK|【征途】/.test(s)) cls += ' lg-note';
    return '<div class="' + cls + '">' + escAttr(s) + '</div>';
  }).join('');
}

/* ================= 分区标签（阶段 2 收尾） ================= */
//   军营/城邦/军备本来就有标签（`.cap` / `.cityname`），缺的是「手牌」与「战场」这两处。
//   手牌沿用 `.cap` 同一套视觉；战场标签 JS 自建（不改骨架 HTML），随阶段显示当前战斗环节。
var BEATNAME = { 2: '战前盘点', 3: '出击布阵', 5: '分配格挡', 7: '战斗结算' };
function renderAreas(a) {
  var hw = document.querySelector('.handwrap');
  if (hw) {
    var el = hw.querySelector('.cap');
    if (!el) { el = document.createElement('div'); el.className = 'cap'; hw.insertBefore(el, hw.firstChild); }
    el.textContent = '手 牌 ' + (a ? a.hand.length : 0);
  }
  var bt = $('#battle');
  if (bt) {
    var lb = bt.querySelector('.arealabel');
    if (!lb) {
      lb = document.createElement('div');
      lb.className = 'arealabel';
      // ⚠️ 骨架的 `.stackzone`（法术栈）在 `top:4px; left:50%` 居中 ⇒ 标签必须让开它，
      //    否则两者会叠在一起（2026-10-15 截图实测发现）—— 放左上角。
      lb.style.cssText = 'position:absolute;left:10px;top:7px;z-index:36;'
        + 'font:11px/1 var(--ui,sans-serif);letter-spacing:3px;color:rgba(232,226,214,.6);pointer-events:none';
      bt.appendChild(lb);
    }
    var cb = G.combat;
    lb.textContent = '战 场' + (cb ? (' · ' + (BEATNAME[cb.beat] || '进行中')) : '');
  }
}

/* ================= 拍位指示：按引擎盘活（原来永远是静态"拍 5"） ================= */
function renderBeats() {
  var beat = G.combat ? G.combat.beat : null;
  $$('.beattabs [data-beat]').forEach(function (b) {
    var on = (beat != null && parseInt(b.getAttribute('data-beat'), 10) === beat);
    if (on) b.classList.add('on'); else b.classList.remove('on');
    b.style.opacity = on ? '1' : '.45';
  });
}

/* ⭐ 对手手牌（2026-10-16 重做）：挪到**对手那半场的边**，竖排一摞牌背
 *   为什么：① 对手的东西就该在对手那半场（LoR/炉石都把手牌放在自己一侧）
 *          ② 不再占用战场（战场要留给"当前局面"）
 *          ③ 一摞牌背 + 大号张数 —— 一眼读出"对面还有几张、牌堆多厚" */
function renderOppHand(b) {
  var host = document.querySelector('.city.right'); if (!host) return;
  if (!/relative|absolute/.test(host.style.position)) host.style.position = 'relative';
  var el = document.getElementById('oppRail');
  if (!el) { el = document.createElement('div'); el.id = 'oppRail'; host.appendChild(el); }
  var n = b.hand.length, show = Math.min(n, 7), h = '';
  h += '<b class="cnt">' + n + '</b><span class="lbl">敌方手牌</span>';
  for (var i = 0; i < show; i++) h += '<i class="backcard"></i>';
  if (n > show) h += '<span class="more">＋' + (n - show) + '</span>';
  el.innerHTML = h;
  var old = document.querySelector('#battle .oppstack');            // 清掉旧位置留下的元素
  if (old && old.parentNode) old.parentNode.removeChild(old);
}

/* ================= 弃牌堆读数 ================= */
function renderPiles(a, b) {
  var host = $('#deckInfo'); if (!host || !host.parentNode) return;
  var el = host.parentNode.querySelector('.piles');
  if (!el) {
    el = document.createElement('div');
    el.className = 'piles';
    el.style.cssText = 'font:11px/1.7 var(--ui,sans-serif);opacity:.75;margin-top:4px';
    if (host.nextSibling) host.parentNode.insertBefore(el, host.nextSibling);
    else host.parentNode.appendChild(el);
  }
  el.textContent = '弃牌堆 — 我方 ' + a.discard.length + ' ｜ 敌方 ' + b.discard.length;
}

/* ==================== 卡组工坊 v6（折中 · 单屏 · 2026-11-27） ====================
 * 结构：单屏三栏（身份 / 卡池 / 卡组匣），主城邦/统帅两个弹层。
 * 视觉：保留 MUF 的冷黑 + 金线 + 衬线；只把右栏从"报表"换成"卡组匣"
 *   （卡堆 + 30/30 + 8 费用桩 + 3 列迷你卡架，无进度条/柱图/表格行）。
 * 左栏：3 张统帅卡（含 Lv2 条件）+ 3 张游戏内军备卡。
 * 卡面：居中 + 菱形费用 + 卡厚；主城邦用词；统帅弹层右侧 Lv1–Lv3。
 * 入口签名不变：edStart(deck|null)；dkStore / dkList / dkPlay / schema 不变。
 * ============================================================================ */
/* ============================================================================
 * MUF · 卡组工坊 v4（原型实现）
 * ----------------------------------------------------------------------------
 * 设计目标：
 *   ① 单屏完成「选主城邦 → 选统帅 → 挑牌 → 看曲线 → 保存/开战」，不再四步向导；
 *   ② 一切约束都做成「看得见的结构」：槽 1 锁主城邦、外邦统帅开启副城邦、卡池只列已开启城邦；
 *   ③ 卡池 = 真卡面（立绘 + 费用 + 身材 + 效果），点/右键/Shift 三种加减方式；
 *   ④ 右栏常驻 30/30、曲线、类型构成、性格标签与逐行步进器；
 *   ⑤ 不合法也能存草稿，但「保存并开战」禁用并写明原因。
 *
 * 依赖（都是全局既有件，不新增数据）：
 *   MUF（M.CARD / M.CMDR / M.CITY / M.validateDeck / M.validateCommanders）
 *   MUF_DATA（D.armaments）、ART、GATE、PRECONS、escAttr、facMeta、speedLabel、
 *   toast、dkStore / dkSave / dkList / dkPlay / renderDeckCfg / dkMsg / deckTraits
 * ========================================================================== */
(function () {
  'use strict';

  /* v6 折中版样式表（43KB）。由 ensure() 注入 #mufDfCss。 */
  var DF_CSS = `/* ============================================================================
   MUF · 卡组工坊 v4 —— 单屏构筑（原型样式）
   所有规则都收在 #editScreen 作用域内，不影响对局/首页。
   ========================================================================== */
#editScreen{
  --gold:#e0b34c; --gold2:#f3d792; --gold3:#ffe9b8;
  --line:rgba(224,179,76,.15); --line2:rgba(224,179,76,.30);
  --txt:#ece5d6; --dim:#a2988a; --muted:#7d7569;
  --serif:Georgia,"Songti SC","STSong","SimSun",serif;
  --ui:"PingFang SC","Microsoft YaHei",system-ui,sans-serif;
  position:fixed; inset:0; z-index:320; display:none;
  color:var(--txt); font:13px/1.55 var(--ui);
  background:#08070b; overflow:hidden;
}
#editScreen.open{display:block}
body.df-open{overflow:hidden}
@keyframes dfIn{from{opacity:0}to{opacity:1}}
@keyframes dfRise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
@keyframes dfPop{0%{transform:scale(.94);opacity:.4}100%{transform:scale(1);opacity:1}}

#editScreen *, #editScreen *::before, #editScreen *::after{box-sizing:border-box}
#editScreen button{font-family:var(--ui)}
#editScreen ::-webkit-scrollbar{width:8px;height:8px}
#editScreen ::-webkit-scrollbar-thumb{background:rgba(224,179,76,.22);border-radius:4px}
#editScreen ::-webkit-scrollbar-thumb:hover{background:rgba(224,179,76,.38)}
#editScreen ::-webkit-scrollbar-track{background:transparent}

/* ---------------- 场景底 ---------------- */
#editScreen .df-bg{position:absolute;inset:-3%;background-size:cover;background-position:center 34%;
  filter:blur(1.5px) saturate(.6) brightness(.34);transform:scale(1.03);transition:background-image .5s}
#editScreen .df-veil{position:absolute;inset:0;pointer-events:none;background:
  radial-gradient(820px 520px at 14% -6%,rgba(224,179,76,.13),transparent 62%),
  radial-gradient(1100px 700px at 88% 2%,rgba(86,116,168,.11),transparent 62%),
  linear-gradient(180deg,rgba(8,7,11,.74) 0%,rgba(8,7,11,.92) 56%,#08070b 100%)}

#editScreen .df-shell{position:relative;z-index:2;height:100%;min-height:0;max-width:1560px;margin:0 auto;
  padding:16px 26px 18px;display:flex;flex-direction:column}

/* ---------------- 顶栏 ---------------- */
#editScreen .df-top{flex:0 0 auto;display:flex;align-items:center;gap:20px;
  padding:2px 2px 13px;border-bottom:1px solid var(--line)}
#editScreen .df-brand{display:flex;flex-direction:column;min-width:168px}
#editScreen .df-eyebrow{font-size:9.5px;letter-spacing:.32em;color:#8b8271}
#editScreen .df-brand h1{font:400 23px/1.15 var(--serif);letter-spacing:.2em;margin:2px 0 0;color:var(--gold2)}
#editScreen .df-name{position:relative;display:flex;align-items:center;gap:8px;flex:0 1 300px;
  padding:3px 0 6px;border-bottom:1px solid rgba(224,179,76,.22);transition:border-color .15s}
#editScreen .df-name:focus-within{border-bottom-color:rgba(224,179,76,.6)}
#editScreen .df-name input{flex:1;min-width:0;background:none;border:0;outline:0;color:#f4ecdc;
  font:14.5px/1.3 var(--ui);letter-spacing:.02em}
#editScreen .df-name input::placeholder{color:#6c655a}
#editScreen .df-name .pen{font-size:11px;color:#8e8574;line-height:1;white-space:nowrap}
#editScreen .df-state{position:relative;display:flex;align-items:center;gap:9px;margin-left:auto}
#editScreen .df-cnt{font-size:11px;color:#948a7b;white-space:nowrap;letter-spacing:.02em}
#editScreen .df-cnt b{color:#e3d9c4;font-weight:500}
#editScreen .df-pill{display:inline-flex;align-items:center;gap:6px;height:26px;padding:0 11px;
  border-radius:999px;border:1px solid rgba(159,216,159,.34);background:rgba(159,216,159,.07);
  font-size:11px;color:#c3e6c3;cursor:pointer;white-space:nowrap;max-width:250px;
  overflow:hidden;text-overflow:ellipsis;transition:.15s}
#editScreen .df-pill:hover{background:rgba(159,216,159,.13)}
#editScreen .df-pill.bad{border-color:rgba(240,154,138,.38);background:rgba(240,154,138,.08);color:#f2b3a6}
#editScreen .df-pill.bad:hover{background:rgba(240,154,138,.14)}
#editScreen .df-pill .dot{width:6px;height:6px;border-radius:50%;background:currentColor;box-shadow:0 0 8px currentColor;flex:0 0 auto}
#editScreen .df-issues{position:absolute;right:0;top:35px;width:332px;padding:12px 15px;border-radius:10px;
  border:1px solid rgba(240,154,138,.32);background:linear-gradient(180deg,#1a1620,#0e0d13);
  box-shadow:0 22px 60px rgba(0,0,0,.72);display:none;z-index:30}
#editScreen .df-issues.show{display:block;animation:dfRise .15s ease-out both}
#editScreen .df-issues b{display:block;font-size:10px;font-weight:400;letter-spacing:.18em;color:#f0b4a8;margin-bottom:7px}
#editScreen .df-issues ul{margin:0;padding-left:16px}
#editScreen .df-issues li{font-size:11.5px;line-height:1.75;color:#dcc3ba}
#editScreen .df-acts{display:flex;align-items:center;gap:8px}
#editScreen .df-btn{font:12.5px/1 var(--ui);letter-spacing:.05em;padding:9px 16px;border-radius:8px;
  border:1px solid rgba(224,179,76,.22);background:linear-gradient(180deg,rgba(34,29,40,.86),rgba(18,16,22,.9));
  color:#d8cfbc;cursor:pointer;transition:transform .14s,border-color .14s,color .14s,filter .14s;white-space:nowrap}
#editScreen .df-btn:hover{border-color:rgba(224,179,76,.55);color:var(--gold2);transform:translateY(-1px)}
#editScreen .df-btn.gold{background:linear-gradient(180deg,#f2d68c,#c1983c);border-color:#f2d68c;color:#241a08;font-weight:600}
#editScreen .df-btn.gold:hover{filter:brightness(1.06);color:#241a08}
#editScreen .df-btn.quiet{background:none;border-color:rgba(255,255,255,.10);color:#a2988a}
#editScreen .df-btn.quiet:hover{border-color:rgba(255,255,255,.24);color:#ddd4c2}
#editScreen .df-btn.icon{width:34px;height:34px;padding:0;display:grid;place-items:center;font-size:16px;line-height:1}
#editScreen .df-btn[disabled]{opacity:.26;cursor:not-allowed;transform:none;filter:saturate(.35) brightness(.8)}

/* ---------------- 三栏 ---------------- */
#editScreen .df-main{flex:1;min-height:0;display:grid;grid-template-columns:264px minmax(0,1fr) 368px;grid-template-rows:minmax(0,1fr);gap:16px;padding:16px 0 2px}
#editScreen .df-panel{position:relative;min-height:0;min-width:0;overflow:hidden;border-radius:12px;border:1px solid var(--line);
  background:linear-gradient(180deg,rgba(21,19,27,.88),rgba(11,10,14,.92));
  box-shadow:0 24px 64px rgba(0,0,0,.45),inset 0 1px 0 rgba(255,255,255,.03);display:flex;flex-direction:column}
#editScreen .df-panel::before{content:"";position:absolute;left:14px;top:-1px;width:44px;height:1px;
  background:linear-gradient(90deg,var(--gold),transparent);pointer-events:none}
#editScreen .df-sech{display:flex;align-items:center;gap:8px;margin:16px 2px 8px;
  font-size:10px;letter-spacing:.2em;color:#8e8574;white-space:nowrap}
#editScreen .df-sech::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,rgba(224,179,76,.22),transparent)}
#editScreen .df-sech em{font-style:normal;letter-spacing:.04em;color:#b9aa8e;font-size:10.5px}

/* ---------------- 左：身份 ---------------- */
#editScreen .df-id{display:block;overflow:auto;overflow-x:hidden;padding:13px 13px 15px}
#editScreen .df-city{position:relative;display:block;width:100%;height:146px;border-radius:10px;overflow:hidden;
  border:1px solid rgba(224,179,76,.22);background:#0d0c11;cursor:pointer;padding:0;text-align:left;color:inherit;
  transition:border-color .18s,transform .18s}
#editScreen .df-city:hover{border-color:rgba(224,179,76,.55);transform:translateY(-1px)}
#editScreen .df-city img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;object-position:center 38%;
  filter:saturate(.82) brightness(.76);transition:transform .5s,filter .3s}
#editScreen .df-city:hover img{transform:scale(1.05);filter:saturate(.95) brightness(.86)}
#editScreen .df-city .veil{position:absolute;inset:0;background:linear-gradient(180deg,rgba(8,7,11,.02) 22%,rgba(8,7,11,.9) 100%)}
#editScreen .df-city .tx{position:absolute;left:13px;right:74px;bottom:11px;display:block;min-width:0}
#editScreen .df-city .code{font-family:var(--serif);font-size:10.5px;letter-spacing:.22em;color:var(--gold);display:block;margin-bottom:2px}
#editScreen .df-city .nm{display:block;font:400 18px/1.2 var(--serif);letter-spacing:.06em;color:#fbf4e4;text-shadow:0 2px 8px rgba(0,0,0,.7)}
#editScreen .df-city .tagline{display:block;font-size:10px;color:#c6b99c;margin-top:3px;letter-spacing:.04em}
#editScreen .df-city .hp{position:absolute;right:12px;bottom:9px;text-align:right;line-height:1;padding:0}
#editScreen .df-city .hp b{display:block;font:400 32px/1 var(--serif);color:var(--gold2);text-shadow:0 0 18px rgba(224,179,76,.4)}
#editScreen .df-city .hp i{display:block;font-style:normal;font-size:9.5px;color:#a89d88;margin-top:3px;letter-spacing:.08em}
#editScreen .df-city .swap{position:absolute;right:10px;top:10px;font-size:10px;letter-spacing:.08em;
  padding:3px 8px;border-radius:99px;border:1px solid rgba(255,255,255,.16);background:rgba(8,7,11,.55);
  color:#d8cfbc;backdrop-filter:blur(3px)}
#editScreen .df-city:hover .swap{border-color:rgba(224,179,76,.5);color:var(--gold2)}

#editScreen .df-cmds{display:flex;flex-direction:column;gap:5px}
#editScreen .df-cmd{display:flex;align-items:center;gap:10px;width:100%;padding:6px 7px;border-radius:9px;
  border:1px solid transparent;background:rgba(255,255,255,.018);cursor:pointer;text-align:left;color:inherit;
  transition:.15s}
#editScreen .df-cmd:hover{background:rgba(224,179,76,.07);border-color:rgba(224,179,76,.28)}
#editScreen .df-cmd .por{position:relative;flex:0 0 auto;width:44px;height:58px;border-radius:5px;overflow:hidden;
  border:1px solid rgba(255,255,255,.09);background:#15131a}
#editScreen .df-cmd .por img{width:100%;height:100%;object-fit:cover;display:block}
#editScreen .df-cmd .seal{position:absolute;left:-4px;top:-4px;width:17px;height:17px;border-radius:50%;
  background:linear-gradient(180deg,#f2d68c,#b8892f);color:#241a08;font:9px/17px var(--ui);text-align:center;
  box-shadow:0 2px 6px rgba(0,0,0,.6);letter-spacing:0}
#editScreen .df-cmd .tx{min-width:0;flex:1;display:flex;flex-direction:column;gap:2px}
#editScreen .df-cmd .tx b{font:400 13.5px/1.35 var(--serif);color:#f0e7d5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cmd .tx small{font-size:10px;color:#948a7b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cmd .tx .next{font-size:9px;color:#7d7569;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cmd .dup{flex:0 0 auto;font-size:9.5px;color:var(--gold);border:1px solid rgba(224,179,76,.35);
  border-radius:99px;padding:1px 6px;letter-spacing:.02em}
#editScreen .df-cmd .chev{flex:0 0 auto;color:#655f55;font-size:13px}

#editScreen .df-facs{display:flex;flex-direction:column;gap:5px}
#editScreen .df-fac{display:flex;align-items:center;gap:8px;font-size:11.5px;color:#c9c0ae;
  padding:5px 7px;border-radius:7px;background:rgba(255,255,255,.02);border:1px solid rgba(255,255,255,.05)}
#editScreen .df-fac i{width:8px;height:8px;border-radius:2px;background:var(--fac);box-shadow:0 0 8px var(--fac);flex:0 0 auto}
#editScreen .df-fac em{margin-left:auto;font-style:normal;font-size:9.5px;color:#8e8574;letter-spacing:.06em}

#editScreen .df-armcards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:5px;margin-top:2px}
#editScreen .df-armcard{width:100%;height:auto;aspect-ratio:76/162;cursor:default;margin:0}
#editScreen .df-armcard .hcc{width:100%;height:100%;border-radius:8px}
#editScreen .df-armcard .heff{display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden}
#editScreen .df-armcard .hnm{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-armnote{font-size:9px;line-height:1.5;color:#7d7569;margin-top:6px;letter-spacing:.02em}

#editScreen .df-emptyid{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;
  height:100%;min-height:320px;text-align:center;padding:20px 8px}
#editScreen .df-emptyid .ring{width:66px;height:66px;border-radius:50%;border:1px dashed rgba(224,179,76,.35);
  display:grid;place-items:center;font:400 26px var(--serif);color:rgba(224,179,76,.6)}
#editScreen .df-emptyid b{font:400 16px var(--serif);letter-spacing:.12em;color:#ddd4c2}
#editScreen .df-emptyid p{margin:0;font-size:11px;line-height:1.7;color:#8e8574;max-width:190px}

/* ---------------- 中：卡池 ---------------- */
#editScreen .df-pool{overflow:hidden}
#editScreen .df-tools{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:13px 14px 9px}
#editScreen .df-search{flex:1;display:flex;align-items:center;gap:8px;padding:8px 11px;border-radius:8px;
  border:1px solid rgba(255,255,255,.075);background:rgba(0,0,0,.24);transition:.15s}
#editScreen .df-search:focus-within{border-color:rgba(224,179,76,.45);box-shadow:0 0 0 3px rgba(224,179,76,.06)}
#editScreen .df-search svg{flex:0 0 auto;opacity:.5}
#editScreen .df-search input{flex:1;min-width:0;background:none;border:0;outline:0;color:var(--txt);font:12.5px var(--ui)}
#editScreen .df-search input::placeholder{color:#6c655a}
#editScreen .df-search kbd{flex:0 0 auto;font:9.5px/1 var(--ui);color:#8e8574;border:1px solid rgba(255,255,255,.12);
  border-radius:3px;padding:2px 5px;background:rgba(255,255,255,.03)}
#editScreen .df-seg{flex:0 0 auto;display:flex;padding:3px;border-radius:8px;border:1px solid rgba(255,255,255,.075);background:rgba(0,0,0,.24)}
#editScreen .df-seg button{font:11.5px var(--ui);padding:5px 11px;border-radius:6px;border:0;background:none;
  color:#948a7b;cursor:pointer;transition:.14s}
#editScreen .df-seg button:hover{color:#d8cfbc}
#editScreen .df-seg button.on{background:rgba(224,179,76,.15);color:var(--gold2);box-shadow:inset 0 0 0 1px rgba(224,179,76,.2)}
#editScreen .df-poolhead{flex:0 0 auto;display:flex;align-items:center;gap:7px;padding:0 14px 10px;flex-wrap:wrap}
#editScreen .df-fchip{font:10.5px/1 var(--ui);padding:4px 9px;border-radius:99px;cursor:pointer;
  border:1px solid rgba(255,255,255,.09);background:none;color:#948a7b;transition:.14s;display:inline-flex;align-items:center;gap:5px}
#editScreen .df-fchip i{width:6px;height:6px;border-radius:50%;background:var(--fac);box-shadow:0 0 6px var(--fac)}
#editScreen .df-fchip:hover{color:#d8cfbc;border-color:rgba(255,255,255,.2)}
#editScreen .df-fchip.on{color:var(--gold2);border-color:rgba(224,179,76,.42);background:rgba(224,179,76,.08)}
#editScreen .df-hint{margin-left:auto;font-size:9.5px;color:#6f685c;letter-spacing:.03em;white-space:nowrap}

#editScreen .df-grid{flex:1;min-height:0;overflow:auto;display:grid;
  grid-template-columns:repeat(auto-fill,minmax(126px,1fr));gap:10px;padding:2px 14px 16px;align-content:start}
#editScreen .df-grid:empty::after{content:"没有符合条件的卡牌";grid-column:1/-1;padding:40px 0;text-align:center;
  font-size:12px;color:#7d7569}

#editScreen .df-card{position:relative;display:block;padding-top:139%;border-radius:9px;overflow:hidden;
  border:1px solid rgba(255,255,255,.075);background:linear-gradient(180deg,#16141c,#0d0c12);cursor:pointer;
  transition:transform .16s,box-shadow .16s,border-color .16s;isolation:isolate}
#editScreen .df-card:hover{transform:translateY(-4px);border-color:rgba(224,179,76,.5);
  box-shadow:0 14px 30px rgba(0,0,0,.55),0 0 0 1px rgba(224,179,76,.2)}
#editScreen .df-card .art{position:absolute;left:0;right:0;top:0;height:59%;overflow:hidden;background:#121017}
#editScreen .df-card .art img{width:100%;height:100%;object-fit:cover;object-position:center 26%;display:block;
  filter:saturate(.92) brightness(.88);transition:transform .5s,filter .3s}
#editScreen .df-card:hover .art img{transform:scale(1.05);filter:saturate(1) brightness(.96)}
#editScreen .df-card::before{content:"";position:absolute;left:0;right:0;top:0;height:2px;z-index:3;
  background:var(--fac);opacity:.6}
#editScreen .df-card .art::after{content:"";position:absolute;inset:0;pointer-events:none;
  background:linear-gradient(180deg,rgba(8,7,11,.04) 45%,rgba(14,13,19,.85) 100%)}
#editScreen .df-card .cost{position:absolute;left:6px;top:6px;z-index:2;width:23px;height:23px;border-radius:50%;
  background:linear-gradient(180deg,#f6da92,#bf9435);color:#241a08;font:600 12px/23px var(--serif);text-align:center;
  box-shadow:0 2px 8px rgba(0,0,0,.66),inset 0 1px 0 rgba(255,255,255,.45)}
#editScreen .df-card .cnt{position:absolute;right:6px;top:7px;z-index:2;display:inline-flex;align-items:center;gap:3px;
  font:10.5px/1 var(--ui);color:#f6e3af;background:rgba(8,7,11,.74);border:1px solid rgba(224,179,76,.42);
  border-radius:99px;padding:2px 7px;backdrop-filter:blur(3px)}
#editScreen .df-card .cnt:empty{display:none}
#editScreen .df-card .cnt b{font-weight:500}
#editScreen .df-card .cnt .minus{display:none;width:14px;height:14px;line-height:1;padding:0;margin-left:1px;
  border:0;border-radius:50%;background:rgba(224,179,76,.22);color:#ffe9b8;font:12px/14px var(--ui);cursor:pointer}
#editScreen .df-card:hover .cnt .minus{display:grid;place-items:center}
#editScreen .df-card .cnt .minus:hover{background:var(--gold);color:#241a08}
#editScreen .df-card.max .cnt{background:linear-gradient(180deg,#f2d68c,#c1983c);color:#241a08;border-color:#f2d68c}
#editScreen .df-card.max{border-color:rgba(224,179,76,.38)}\n#editScreen .df-card.has{border-color:rgba(224,179,76,.26)}
#editScreen .df-card .info{position:absolute;left:0;right:0;bottom:0;height:41%;overflow:hidden;padding:7px 8px 8px;
  background:linear-gradient(180deg,#15131b,#0e0d13)}
#editScreen .df-card .nm{font:400 12.5px/1.3 var(--serif);color:#f4ecdc;text-align:center;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-card .meta{display:flex;align-items:center;justify-content:center;gap:6px;margin-top:2px;font-size:10px;color:#c9bfa8}
#editScreen .df-card .meta .atk{color:#e8c9a0}
#editScreen .df-card .meta .hp{color:#e0a8a0}
#editScreen .df-card .meta .spd{color:#b9aa8e}
#editScreen .df-card .meta .kw{color:var(--gold2)}
#editScreen .df-card .fx{margin:4px 0 0;font-size:9.5px;line-height:1.42;color:#a9a091;text-align:center;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:27px}

/* ---------------- 右：卡组 ---------------- */
#editScreen .df-traits{display:flex;gap:5px;flex-wrap:wrap;margin-top:7px}
#editScreen .df-traits span{font-size:9px;color:#c6b99c;border:1px solid rgba(224,179,76,.24);
  border-radius:99px;padding:1px 7px;letter-spacing:.02em}
#editScreen .df-dupline{font-size:9.5px;line-height:1.5;color:#948a7b;margin:7px 2px 0;
  padding-left:8px;border-left:1px solid rgba(224,179,76,.28)}
#editScreen .df-poolblank{grid-column:1/-1;padding:64px 0;text-align:center;font-size:12px;color:#7d7569}
#editScreen .df-deck{overflow:hidden;padding:13px 14px 0}
#editScreen .df-deckhead{flex:0 0 auto}
#editScreen .df-deckcount{display:flex;align-items:baseline;gap:8px}
#editScreen .df-deckcount b{font:400 27px/1 var(--serif);color:var(--gold2)}
#editScreen .df-deckcount span{font-size:11.5px;color:#8e8574}
#editScreen .df-deckcount .legal{margin-left:auto;font-size:10px;color:#9fd89f;letter-spacing:.08em}
#editScreen .df-deckcount .legal.bad{color:#f09a8a}
#editScreen .df-prog{height:3px;border-radius:2px;background:rgba(255,255,255,.08);margin:8px 0 9px;overflow:hidden}
#editScreen .df-prog i{display:block;height:100%;background:linear-gradient(90deg,#a97d24,#f0d183);transition:width .25s}
#editScreen .df-prog.bad i{background:linear-gradient(90deg,#8a4a3f,#e08a78)}
#editScreen .df-stats{display:flex;gap:3px 12px;flex-wrap:wrap;font-size:10.5px;color:#948a7b}
#editScreen .df-stats b{color:#d9d0be;font-weight:500}
#editScreen .df-curve{display:flex;align-items:flex-end;gap:5px;height:54px;margin:12px 0 0;padding:0 1px}
#editScreen .df-curve .b{position:relative;flex:1;height:100%;display:flex;align-items:flex-end;justify-content:center}
#editScreen .df-curve .b i{display:block;width:100%;max-width:21px;border-radius:2px 2px 0 0;
  background:linear-gradient(180deg,#f0d183,#8a6a1f);opacity:.82;transition:height .25s}
#editScreen .df-curve .b.zero i{background:#2b2721;opacity:1}
#editScreen .df-curve .b em{position:absolute;top:-3px;left:50%;transform:translateX(-50%);font:9px var(--ui);
  font-style:normal;color:#cbb98f;opacity:0;transition:.12s}
#editScreen .df-curve .b:hover em{opacity:1}
#editScreen .df-curvex{display:flex;gap:5px;margin-top:3px;padding:0 1px}
#editScreen .df-curvex span{flex:1;text-align:center;font-size:9px;color:#655f55}
#editScreen .df-decklist{flex:1;min-height:0;overflow:auto;margin:9px -4px 0;padding:0 4px 8px;position:relative}
#editScreen .df-grp{display:flex;align-items:center;gap:7px;margin:9px 2px 3px;font-size:9px;letter-spacing:.14em;color:#7d7569}
#editScreen .df-grp b{font:11px var(--serif);color:var(--gold);letter-spacing:0}
#editScreen .df-grp em{margin-left:auto;font-style:normal;font-size:9px;color:#655f55;letter-spacing:0}
#editScreen .df-grp::after{content:"";flex:1;height:1px;background:linear-gradient(90deg,rgba(255,255,255,.09),transparent)}
#editScreen .df-row{display:grid;grid-template-columns:22px 1fr auto 52px;align-items:center;gap:7px;
  padding:4px 5px;border-radius:6px;transition:background .12s}
#editScreen .df-row:hover{background:rgba(224,179,76,.06)}
#editScreen .df-row .c{width:19px;height:19px;border-radius:4px;border:1px solid rgba(224,179,76,.24);
  font:10.5px/17px var(--serif);color:var(--gold);text-align:center}
#editScreen .df-row .n{font-size:11.5px;color:#ded5c4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-row .q{font-size:10px;color:#948a7b}
#editScreen .df-row .st{display:flex;gap:3px;justify-content:flex-end;opacity:.45;transition:.12s}
#editScreen .df-row:hover .st{opacity:1}
#editScreen .df-row .st button{width:19px;height:19px;padding:0;border-radius:50%;border:1px solid rgba(255,255,255,.14);
  background:none;color:#c9bfa8;font:12px/17px var(--ui);cursor:pointer;transition:.12s}
#editScreen .df-row .st button:hover{border-color:rgba(224,179,76,.6);color:var(--gold2);background:rgba(224,179,76,.1)}
#editScreen .df-empty{flex:1;min-height:0;display:flex;flex-direction:column;align-items:center;justify-content:center;
  gap:9px;text-align:center;padding:18px 8px;color:#8e8574}
#editScreen .df-empty .ico{width:44px;height:44px;border-radius:50%;border:1px dashed rgba(224,179,76,.3);
  display:grid;place-items:center;font:400 18px var(--serif);color:rgba(224,179,76,.55)}
#editScreen .df-empty b{font:400 14px var(--serif);letter-spacing:.1em;color:#cfc4ae}
#editScreen .df-empty p{margin:0;font-size:10.5px;line-height:1.7;max-width:220px}
#editScreen .df-empty .row{display:flex;gap:7px;margin-top:4px}
#editScreen .df-deckfoot{flex:0 0 auto;display:flex;gap:7px;padding:9px 0 11px;border-top:1px solid rgba(255,255,255,.06)}
#editScreen .df-mini{flex:1;font:10.5px/1 var(--ui);padding:8px 8px;border-radius:7px;cursor:pointer;
  border:1px solid rgba(255,255,255,.09);background:none;color:#a2988a;transition:.14s;white-space:nowrap}
#editScreen .df-mini:hover{border-color:rgba(224,179,76,.4);color:var(--gold2)}
#editScreen .df-mini.warn:hover{border-color:rgba(240,154,138,.45);color:#f0b0a4}

/* ---------------- 弹层 ---------------- */
#editScreen .df-mask{position:absolute;inset:0;z-index:40;display:flex;align-items:center;justify-content:center;
  padding:28px;background:rgba(5,4,8,.74);backdrop-filter:blur(7px);animation:dfIn .18s ease-out both}
#editScreen .df-modal{position:relative;width:min(1000px,94vw);max-height:91vh;overflow:auto;
  border-radius:14px;border:1px solid rgba(224,179,76,.28);
  background:linear-gradient(180deg,#18151f,#0c0b11 72%);
  box-shadow:0 34px 100px rgba(0,0,0,.75),inset 0 1px 0 rgba(255,255,255,.05);padding:22px 24px 20px;
  animation:dfPop .2s ease-out both}
#editScreen .df-modal::before{content:"";position:absolute;left:24px;top:-1px;width:64px;height:1px;
  background:linear-gradient(90deg,var(--gold),transparent)}
#editScreen .df-mhead{display:flex;align-items:flex-start;gap:14px}
#editScreen .df-mhead h3{font:400 21px/1.2 var(--serif);letter-spacing:.16em;color:var(--gold2);margin:0}
#editScreen .df-mhead p{font-size:11px;line-height:1.65;color:#948a7b;margin:5px 0 0;max-width:720px}
#editScreen .df-mx{margin-left:auto;flex:0 0 auto;width:30px;height:30px;border-radius:50%;border:1px solid rgba(255,255,255,.12);
  background:none;color:#a2988a;font:14px/1 var(--ui);cursor:pointer;transition:.14s}
#editScreen .df-mx:hover{border-color:rgba(224,179,76,.5);color:var(--gold2);transform:rotate(90deg)}
#editScreen .df-mfoot{margin-top:16px;display:flex;align-items:center;gap:10px;font-size:10.5px;color:#7d7569}

/* 主城邦选择 */
#editScreen .df-citygrid{display:grid;grid-template-columns:1fr 1fr;gap:12px;margin-top:18px}
#editScreen .df-cityopt{position:relative;display:grid;grid-template-columns:150px 1fr;height:154px;
  border-radius:10px;overflow:hidden;border:1px solid rgba(255,255,255,.08);background:#0f0e14;
  cursor:pointer;text-align:left;color:inherit;transition:.16s}
#editScreen .df-cityopt:hover{transform:translateY(-2px);border-color:rgba(224,179,76,.5);
  box-shadow:0 16px 40px rgba(0,0,0,.5)}
#editScreen .df-cityopt.on{border-color:var(--gold);box-shadow:inset 0 0 0 1px var(--gold),0 0 30px rgba(224,179,76,.12)}
#editScreen .df-cityopt .gate{position:relative;overflow:hidden}
#editScreen .df-cityopt .gate img{width:100%;height:100%;object-fit:cover;object-position:center 40%;display:block;
  filter:saturate(.85) brightness(.8)}
#editScreen .df-cityopt .info{padding:14px 16px;display:flex;flex-direction:column;min-width:0}
#editScreen .df-cityopt .code{font-family:var(--serif);font-size:10px;letter-spacing:.22em;color:var(--gold)}
#editScreen .df-cityopt h4{font:400 18px/1.2 var(--serif);letter-spacing:.06em;color:#fbf4e4;margin:3px 0 0}
#editScreen .df-cityopt .hp{font:400 27px/1 var(--serif);color:var(--gold2);margin-top:5px}
#editScreen .df-cityopt .hp i{font:9.5px var(--ui);color:#8e8574;margin-left:5px;font-style:normal;letter-spacing:.06em}
#editScreen .df-cityopt .cm{font-size:9.5px;line-height:1.55;color:#a89d88;margin-top:6px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cityopt .tag{margin-top:auto;font-size:9.5px;letter-spacing:.06em;color:#c6b99c}
#editScreen .df-cityopt .pick{position:absolute;right:10px;top:10px;font-size:9px;color:#241a08;
  background:linear-gradient(180deg,#f2d68c,#c1983c);border-radius:99px;padding:2px 8px;letter-spacing:.06em}

/* 统帅选择 */
#editScreen .df-cmdmodal{width:min(1120px,95vw)}
#editScreen .df-cmdbody{display:grid;grid-template-columns:minmax(0,1fr) 300px;gap:18px;margin-top:16px;align-items:start}
#editScreen .df-cmdgroups{display:grid;grid-template-columns:repeat(4,1fr);gap:10px;margin-top:0}
#editScreen .df-cmdinfo{position:sticky;top:0;align-self:start;border-left:1px solid rgba(224,179,76,.18);
  padding-left:16px;max-height:76vh;overflow:auto}
#editScreen .df-cmdinfo .por{height:148px;border-radius:8px;overflow:hidden;border:1px solid rgba(255,255,255,.08);background:#15131a}
#editScreen .df-cmdinfo .por img{width:100%;height:100%;object-fit:cover;object-position:center 26%;display:block}
#editScreen .df-cmdinfo h4{font:400 17px/1.2 var(--serif);letter-spacing:.06em;color:#f3e8d2;margin:10px 0 2px}
#editScreen .df-cmdinfo .mt{font-size:10px;color:#948a7b}
#editScreen .df-cmdinfo .levels{margin-top:10px}
#editScreen .df-cmdinfo .lv{border-top:1px solid rgba(255,255,255,.07);padding:8px 0 7px}
#editScreen .df-cmdinfo .lv .hd{display:flex;align-items:baseline;gap:7px}
#editScreen .df-cmdinfo .lv .hd b{font:400 11.5px var(--serif);color:var(--gold2);letter-spacing:.06em}
#editScreen .df-cmdinfo .lv .hd span{font-size:9.5px;color:#8e8574}
#editScreen .df-cmdinfo .lv .ab{font-size:10.5px;line-height:1.6;color:#d7cebd;margin-top:3px}
#editScreen .df-cmdinfo .lv .cond{font-size:9px;line-height:1.5;color:#8e8574;margin-top:4px}
#editScreen .df-cmdinfo .lv .cond::before{content:"↑ ";color:#c6a45c}
#editScreen .df-cmdgroup h5{display:flex;align-items:center;gap:6px;margin:0 0 8px;
  font:10px/1 var(--ui);font-weight:400;letter-spacing:.14em;color:#b9aa8e}
#editScreen .df-cmdgroup h5 i{width:7px;height:7px;border-radius:2px;background:var(--fac);box-shadow:0 0 8px var(--fac)}
#editScreen .df-cmdgroup h5 em{margin-left:auto;font-style:normal;font-size:8.5px;color:#7d7569;letter-spacing:.04em}
#editScreen .df-cmdopt{display:block;width:100%;margin-bottom:9px;border-radius:8px;overflow:hidden;
  border:1px solid rgba(255,255,255,.07);background:#121017;cursor:pointer;text-align:left;color:inherit;
  position:relative;transition:.15s}
#editScreen .df-cmdopt:hover{transform:translateY(-2px);border-color:rgba(224,179,76,.48)}
#editScreen .df-cmdopt.on{border-color:var(--gold);box-shadow:0 0 0 1px rgba(224,179,76,.5)}
#editScreen .df-cmdopt .por{height:108px;overflow:hidden;background:#15131a;position:relative}
#editScreen .df-cmdopt .por img{width:100%;height:100%;object-fit:cover;object-position:center 26%;display:block;
  filter:saturate(.9) brightness(.9)}
#editScreen .df-cmdopt .por::after{content:"";position:absolute;inset:0;background:linear-gradient(180deg,transparent 55%,rgba(18,16,23,.9))}
#editScreen .df-cmdopt .tx{padding:6px 8px 8px}
#editScreen .df-cmdopt .nm{display:flex;align-items:center;gap:5px;font:400 12px/1.3 var(--serif);color:#f1e8d7}
#editScreen .df-cmdopt .nm em{font-style:normal;font-size:8.5px;color:var(--gold);border:1px solid rgba(224,179,76,.35);
  border-radius:99px;padding:0 4px}
#editScreen .df-cmdopt .mt{font-size:9px;color:#948a7b;margin-top:2px}
#editScreen .df-cmdopt .fx{font-size:9px;line-height:1.42;color:#a9a091;margin-top:4px;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden;min-height:25px}
#editScreen .df-cmdopt .tick{position:absolute;right:7px;top:7px;width:17px;height:17px;border-radius:50%;
  background:linear-gradient(180deg,#f2d68c,#b8892f);color:#241a08;font:10px/17px var(--ui);text-align:center;
  box-shadow:0 2px 6px rgba(0,0,0,.6)}
#editScreen .df-cmdnote{font-size:10.5px;color:#8e8574;margin-top:12px;line-height:1.6}
#editScreen .df-cmdnote b{color:#d8cfbc;font-weight:400}

/* 预组模板 */
#editScreen .df-tplgrid{display:grid;grid-template-columns:1fr 1fr;gap:9px;margin-top:16px}
#editScreen .df-tpl{display:flex;align-items:center;gap:10px;padding:9px 11px;border-radius:8px;
  border:1px solid rgba(255,255,255,.07);background:rgba(255,255,255,.02);cursor:pointer;text-align:left;color:inherit;transition:.14s}
#editScreen .df-tpl:hover{border-color:rgba(224,179,76,.45);background:rgba(224,179,76,.05);transform:translateY(-1px)}
#editScreen .df-tpl .dot{width:9px;height:9px;border-radius:2px;background:var(--fac);box-shadow:0 0 8px var(--fac);flex:0 0 auto}
#editScreen .df-tpl .tx{min-width:0}
#editScreen .df-tpl b{display:block;font:400 12.5px/1.4 var(--serif);color:#eee5d4;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-tpl small{display:block;font-size:9.5px;color:#948a7b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}

/* 确认弹层 */
#editScreen .df-confirm{width:min(430px,92vw)}
#editScreen .df-confirm .df-mhead h3{font-size:18px}
#editScreen .df-confirm .body{padding:14px 0 0;font-size:12px;line-height:1.75;color:#b9b0a0}
#editScreen .df-confirm .acts{display:flex;justify-content:flex-end;gap:9px;margin-top:18px}

/* 悬停预览 */
#editScreen .df-preview{position:fixed;z-index:60;width:252px;display:none;pointer-events:none;
  border-radius:11px;overflow:hidden;border:1px solid rgba(224,179,76,.42);
  background:linear-gradient(180deg,#18151f,#0b0a10);box-shadow:0 26px 70px rgba(0,0,0,.75)}
#editScreen .df-preview .art{height:148px;overflow:hidden}
#editScreen .df-preview .art img{width:100%;height:100%;object-fit:cover;object-position:center 26%;display:block}
#editScreen .df-preview .bd{padding:9px 12px 12px}
#editScreen .df-preview .nm{font:400 14.5px/1.3 var(--serif);color:#f6eedd}
#editScreen .df-preview .mt{font-size:9.5px;color:#948a7b;margin-top:3px}
#editScreen .df-preview .e{font-size:10.5px;line-height:1.62;color:#cfc6b4;margin-top:7px}
#editScreen .df-preview .fl{font-size:9.5px;line-height:1.55;color:#7d7569;margin-top:7px;font-style:italic}
#editScreen .df-preview .kws{display:flex;gap:5px;flex-wrap:wrap;margin-top:7px}
#editScreen .df-preview .kws span{font-size:9px;color:var(--gold2);border:1px solid rgba(224,179,76,.35);
  border-radius:99px;padding:1px 6px}

/* 窄屏兜底 */
@media (max-width:1280px){
  #editScreen .df-main{grid-template-columns:238px minmax(0,1fr) 332px;gap:12px}
  #editScreen .df-brand h1{font-size:21px}
  #editScreen .df-cnt{font-size:10px}
  #editScreen .df-search kbd{display:none}
  #editScreen .df-hint{display:none}
  #editScreen .df-armcard .hnm{font-size:11.5px!important}
  #editScreen .df-armcard .heff{font-size:9.5px!important;line-height:1.32!important}
}
@media (max-width:1080px){
  #editScreen .df-shell{padding:12px 14px;overflow:auto}
  #editScreen .df-main{grid-template-columns:1fr;display:flex;flex-direction:column;overflow:visible}
  #editScreen .df-id,#editScreen .df-pool,#editScreen .df-deck{flex:0 0 auto;max-height:none}
  #editScreen .df-grid{max-height:52vh}
  #editScreen .df-decklist{max-height:40vh}
  #editScreen .df-top{flex-wrap:wrap;gap:10px}
  #editScreen .df-state{margin-left:0}
  #editScreen .df-cmdgroups{grid-template-columns:repeat(2,1fr)}

  #editScreen .df-cmdbody{grid-template-columns:1fr}
  #editScreen .df-cmdinfo{position:static;border-left:0;border-top:1px solid rgba(224,179,76,.18);
    padding:12px 0 0;max-height:none}
  #editScreen .df-citygrid{grid-template-columns:1fr}
}


/* ============================================================================
   v6 折中版：保留 MUF 的冷色/金线/衬线，只把"报表件"换成"卡组匣"
   - 不回 v5 的暖皮革/黄铜/红蜡；所有材质仍用 MUF 的 #07090c + 金
   - 右栏：卡堆 + 30/30 印 + 8 费用桩 + 3 列迷你卡架（无进度条/柱图/表格）
   - 左栏：3 张统帅卡（代替 3 行）+ 3 张军备卡（v4.1）
   - 卡面：居中 + 菱形费用 + 厚卡边
   ========================================================================== */

/* ---------- 左：3 张统帅卡 ---------- */
#editScreen .df-cmds{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:6px}
#editScreen .df-cmd{
  display:flex;flex-direction:column;align-items:stretch;gap:3px;padding:4px;
  border-radius:5px;border:1px solid rgba(224,179,76,.16);
  background:linear-gradient(180deg,#121118,#0b0a0f);
  box-shadow:0 5px 12px rgba(0,0,0,.55),inset 0 1px 0 rgba(255,255,255,.03)
}
#editScreen .df-cmd:hover{
  background:linear-gradient(180deg,#181620,#0d0c12);
  border-color:rgba(224,179,76,.5);transform:translateY(-2px);
  box-shadow:0 9px 18px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.06)
}
#editScreen .df-cmd .por{width:100%;height:86px;border-radius:3px;border:1px solid rgba(255,255,255,.08)}
#editScreen .df-cmd .por img{width:100%;height:100%;object-fit:cover;object-position:center 24%;display:block}
#editScreen .df-cmd .tx{text-align:center;gap:1px;min-width:0}
#editScreen .df-cmd .tx b{font:400 10.5px/1.3 var(--serif);color:#f0e7d5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cmd .tx small{font-size:8px;text-align:center;color:#948a7b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-cmd .tx .next{
  font-size:7.5px;line-height:1.3;text-align:center;color:#7d7569;white-space:normal;
  display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden
}
#editScreen .df-cmd .chev{display:none}

/* ---------- 中：卡面厚度 + 菱形费用 ---------- */
#editScreen .df-card{
  border-radius:7px;border:1px solid rgba(224,179,76,.18);
  background:#0c0b10;
  box-shadow:0 10px 20px rgba(0,0,0,.55),0 3px 0 #07060a,inset 0 0 0 1px rgba(255,255,255,.03)
}
#editScreen .df-card:hover{
  transform:translateY(-4px);border-color:rgba(224,179,76,.55);
  box-shadow:0 18px 30px rgba(0,0,0,.65),0 4px 0 #07060a,0 0 0 1px rgba(224,179,76,.18)
}
#editScreen .df-card .cost{
  width:24px;height:24px;border-radius:4px;transform:rotate(45deg);
  background:linear-gradient(135deg,#f3d792,#b8892f);border:1px solid #f7e3b0;
  display:grid;place-items:center;
  box-shadow:0 2px 6px rgba(0,0,0,.65),inset 0 1px 0 rgba(255,255,255,.5)
}
#editScreen .df-card .cost b{transform:rotate(-45deg);font:700 12px/1 var(--serif);color:#241a08}
#editScreen .df-card .cnt{
  border-color:rgba(224,179,76,.45);background:rgba(8,7,11,.8);
  color:#f6e3af;border-radius:99px;padding:1px 7px
}
#editScreen .df-card.max{border-color:rgba(224,179,76,.6)}
#editScreen .df-card.max .cnt{background:linear-gradient(180deg,#f3d792,#c39a3c);color:#241a08;border-color:#f7e3b0}

/* ---------- 右：卡组匣 ---------- */
#editScreen .df-deck{padding:0 14px;overflow:hidden}
#editScreen .df-altar{display:flex;align-items:center;gap:13px;padding:14px 0 7px}
#editScreen .df-stack{position:relative;flex:0 0 auto;width:82px;height:108px;margin:2px 5px 0 2px}
#editScreen .df-stack i{
  position:absolute;inset:0;border-radius:5px;
  background:
    linear-gradient(135deg,rgba(224,179,76,.18),rgba(10,9,14,.9) 55%),
    #0e0d13;
  border:1px solid rgba(224,179,76,.25);box-shadow:0 3px 6px rgba(0,0,0,.6)
}
#editScreen .df-stack .l3{transform:translate(8px,8px) rotate(2.6deg);opacity:.5}
#editScreen .df-stack .l2{transform:translate(4px,4px) rotate(1.3deg);opacity:.75}
#editScreen .df-topface{
  position:absolute;inset:0;border-radius:5px;border:1px solid rgba(224,179,76,.5);
  /* ⭐ 2026-11-28（用户报"这块像半成品"）：正面底图换成**主城邦城门**，上面压一层半透明棕，
     ＊30/30 与「常规牌」浮在最上层。没选主城邦时不传 --face ⇒ var(--face,none) 回落成原来的黑金底，
     不会出现"半张空图"。
     ⛔ 蒙版必须**上浅下深**：82×108 的尺寸里整块均匀压会糊成一团灰，建筑轮廓和 30 这个数字互相打架。
     ⛔ 未定义变量在 background-image 里会让**整条声明**失效（不是回落）——所以保底值 none 不能省。 */
  background-image:
    linear-gradient(180deg,rgba(92,62,36,.34) 0%,rgba(48,33,21,.66) 52%,rgba(20,14,10,.90) 100%),
    var(--face,none);
  background-position:center 36%,center 36%;
  background-size:cover,cover;
  background-color:#0f0d11;
  box-shadow:inset 0 0 0 3px #0a0910,inset 0 0 0 4px rgba(224,179,76,.25),inset 0 0 26px rgba(0,0,0,.8);
  display:flex;flex-direction:column;align-items:center;justify-content:center
}
/* 底图变亮后的可读性兜底：文字一律带投影（不改字号/不做描边，保持原来的排版） */
#editScreen .df-topface > *{text-shadow:0 2px 6px rgba(0,0,0,.92),0 0 14px rgba(0,0,0,.7)}
#editScreen .df-crest{font:400 15px/1 var(--serif);color:#e0b34c;opacity:.7;margin-bottom:2px}
#editScreen .df-topface b{font:400 30px/1 var(--serif);color:#fbe7b8;
  /* ⭐ 2026-11-28：底图变亮后，30 这个数字压在城墙上会糊 —— 双重投影当"描边"用（不改字号/不加边框） */
  text-shadow:0 2px 5px rgba(0,0,0,.96),0 0 16px rgba(0,0,0,.9),0 0 3px rgba(0,0,0,.9)}
#editScreen .df-topface em{font:10px/1 var(--serif);font-style:normal;color:#8d8371;margin-top:3px}
#editScreen .df-topface small{font:8px var(--ui);letter-spacing:.2em;color:#7d7569;margin-top:4px}
#editScreen .df-altarmeta{flex:1;min-width:0}
#editScreen .df-wax{
  width:46px;height:46px;border-radius:50%;display:grid;place-items:center;
  font:10px/1.2 var(--serif);letter-spacing:.06em;text-align:center;
  color:#d8efd2;border:1px solid rgba(159,216,159,.55);
  background:radial-gradient(circle at 35% 30%,rgba(159,216,159,.22),rgba(14,22,17,.92) 72%);
  box-shadow:0 0 0 3px rgba(8,7,11,.6),inset 0 0 14px rgba(159,216,159,.12),0 3px 8px rgba(0,0,0,.6)
}
#editScreen .df-wax.bad{
  color:#f2b3a6;border-color:rgba(240,154,138,.6);
  background:radial-gradient(circle at 35% 30%,rgba(240,154,138,.22),rgba(26,14,14,.92) 72%);
  box-shadow:0 0 0 3px rgba(8,7,11,.6),inset 0 0 14px rgba(240,154,138,.12),0 3px 8px rgba(0,0,0,.6)
}
#editScreen .df-altartitle{font:400 15px/1.2 var(--serif);letter-spacing:.24em;color:#f0d69a;margin-top:5px}
#editScreen .df-altarsub{font-size:10px;color:#8d8371;margin-top:4px}
#editScreen .df-altarsub b{font:400 13px var(--serif);color:#f3d792}
#editScreen .df-traits{gap:3px;margin-top:5px}
#editScreen .df-traits span{
  font-size:8px;color:#c6b99c;border:1px solid rgba(224,179,76,.22);
  background:rgba(224,179,76,.04);padding:1px 5px;border-radius:2px
}

/* 费用桩：卡背堆 */
#editScreen .df-piles{
  display:grid;grid-template-columns:repeat(8,1fr);gap:4px;
  padding:8px 0 7px;border-top:1px solid rgba(255,255,255,.06);border-bottom:1px solid rgba(255,255,255,.06)
}
#editScreen .df-pile{display:flex;flex-direction:column;align-items:center;gap:1px;min-width:0}
#editScreen .df-pileback{position:relative;width:26px;height:44px;display:flex;align-items:flex-end;justify-content:center}
#editScreen .df-pileback i{
  position:absolute;left:2px;right:2px;bottom:0;height:100%;border-radius:2px;
  background:linear-gradient(135deg,rgba(224,179,76,.2),#0d0c12 60%);
  border:1px solid rgba(224,179,76,.22);box-shadow:0 1px 0 rgba(0,0,0,.8)
}
#editScreen .df-pileback i:nth-child(2){left:4px;right:4px;bottom:2px;opacity:.8}
#editScreen .df-pileback i:nth-child(3){left:6px;right:6px;bottom:4px;opacity:.55}
#editScreen .df-pile b{font:9px var(--serif);color:#d9b46b;line-height:1}
#editScreen .df-pile span{font-size:8px;color:#8d8371;line-height:1}
#editScreen .df-pile.zero{opacity:.35}
#editScreen .df-pile.zero .df-pileback{height:4px}
#editScreen .df-pile.zero .df-pileback i:nth-child(2),#editScreen .df-pile.zero .df-pileback i:nth-child(3){display:none}

/* 卡架：3 列迷你卡 */
#editScreen .df-rack{
  flex:1;min-height:0;overflow:auto;display:grid;
  grid-template-columns:repeat(3,minmax(0,1fr));gap:7px;
  padding:10px 0 8px;align-content:start
}
#editScreen .df-mini{
  position:relative;flex:none;min-width:0;border-radius:4px;overflow:hidden;
  border:1px solid rgba(224,179,76,.16);background:#0c0b10;padding:0;
  box-shadow:0 5px 10px rgba(0,0,0,.55),0 2px 0 #07060a;
  cursor:pointer;transition:transform .14s,border-color .14s
}
#editScreen .df-mini:hover{transform:translateY(-3px);border-color:rgba(224,179,76,.55)}
#editScreen .df-miniart{height:60px;overflow:hidden;background:#0e0d13}
#editScreen .df-miniart img{width:100%;height:100%;object-fit:cover;object-position:center 26%;display:block;filter:saturate(.9) brightness(.85)}
#editScreen .df-mininm{
  font:10px/1.25 var(--serif);text-align:center;color:#e9e0cd;padding:3px 4px 4px;
  white-space:nowrap;overflow:hidden;text-overflow:ellipsis;
  background:linear-gradient(180deg,#141219,#0c0b10)
}
#editScreen .df-minicost{
  position:absolute;left:4px;top:4px;width:17px;height:17px;border-radius:3px;
  transform:rotate(45deg);display:grid;place-items:center;
  background:linear-gradient(135deg,#f3d792,#b8892f);border:1px solid #f7e3b0;
  box-shadow:0 1px 3px rgba(0,0,0,.6)
}
#editScreen .df-minicost b{transform:rotate(-45deg);font:700 8.5px/1 var(--serif);color:#241a08}
#editScreen .df-minicnt{
  position:absolute;right:4px;top:4px;font:9px var(--ui);color:#f6e3af;
  background:rgba(8,7,11,.82);border:1px solid rgba(224,179,76,.4);border-radius:99px;padding:0 5px
}
#editScreen .df-miniacts{
  position:absolute;left:0;right:0;bottom:0;display:flex;gap:2px;justify-content:center;
  padding:3px;background:linear-gradient(180deg,transparent,#08070b 45%);
  opacity:0;transition:.12s
}
#editScreen .df-mini:hover .df-miniacts{opacity:1}
#editScreen .df-miniacts button{
  width:20px;height:20px;padding:0;border-radius:50%;border:1px solid rgba(224,179,76,.45);
  background:rgba(8,7,11,.85);color:#e0b34c;font:12px/18px var(--ui);cursor:pointer
}
#editScreen .df-miniacts button:hover{background:#e0b34c;color:#241a08}
#editScreen .df-miniacts button[disabled]{opacity:.3;cursor:not-allowed}

/* 空态 / 底栏按钮 */
#editScreen .df-mini-btn{
  flex:1;font:10.5px/1 var(--ui);padding:8px 6px;border-radius:5px;cursor:pointer;
  border:1px solid rgba(255,255,255,.09);background:rgba(255,255,255,.02);color:#a2988a
}
#editScreen .df-mini-btn:hover{border-color:rgba(224,179,76,.4);color:#f0d69a}
#editScreen .df-mini-btn.warn:hover{border-color:rgba(240,154,138,.45);color:#f0b0a4}
#editScreen .df-deckfoot{gap:6px;padding:9px 0 11px;border-top:1px solid rgba(255,255,255,.06)}

/* 1280 */
@media (max-width:1280px){
  #editScreen .df-cmd .por{height:76px}
  #editScreen .df-cmd .tx b{font-size:9.5px}
  #editScreen .df-cmd .tx .next{font-size:7px}
  #editScreen .df-altar{gap:9px;padding:12px 0 6px}
  #editScreen .df-stack{width:72px;height:96px;margin-right:3px}
  #editScreen .df-topface b{font-size:26px}
  #editScreen .df-altartitle{font-size:13px;letter-spacing:.18em}
  #editScreen .df-rack{gap:5px}
  #editScreen .df-miniart{height:54px}
  #editScreen .df-mininm{font-size:9px}
  #editScreen .df-minicost{width:15px;height:15px}
  #editScreen .df-minicost b{font-size:8px}
  #editScreen .df-pileback{width:23px;height:40px}
}

/* v6 1280：卡架 3 列必须落在右栏内 */
@media (max-width:1280px){
  #editScreen .df-deck{padding:0 11px}
  #editScreen .df-rack{gap:5px}
  #editScreen .df-miniart{height:52px}
  #editScreen .df-mininm{font-size:9px}
  #editScreen .df-minicnt{font-size:8.5px;padding:0 4px}
  #editScreen .df-pileback{width:22px;height:40px}
}
/* ==================== v6.1 ==================== */
/* 卡组名并入标题行：从独立输入框改成标题旁的可编辑名牌 */
#editScreen .df-brand{min-width:0;flex:0 1 auto}
#editScreen .df-titlerow{display:flex;align-items:baseline;gap:0;min-width:0}
#editScreen .df-brand h1{flex:0 0 auto}
#editScreen .df-name{
  flex:0 1 300px;min-width:170px;margin:0 0 0 16px;padding:0 0 2px 16px;
  border:0;border-left:1px solid rgba(224,179,76,.22);
  border-bottom:1px solid transparent;border-radius:0;background:none;box-shadow:none;
  align-items:baseline;gap:6px
}
#editScreen .df-name:focus-within{border-bottom-color:rgba(224,179,76,.55);box-shadow:none}
#editScreen .df-name input{font:15px/1.3 var(--serif);letter-spacing:.04em;color:#f0e7d5}
#editScreen .df-name .pen{order:-1;font-size:10px;color:#8e8574}
#editScreen .df-name input::placeholder{color:#6c655a}

/* 军备：3 行横置；立绘 / 菱形费用 / ∞ / 攻血或速度保留，效果 3 行完整 */
#editScreen .df-armlines{display:flex;flex-direction:column;gap:6px;margin-top:2px}
#editScreen .df-armline{
  display:flex;height:86px;border-radius:5px;overflow:hidden;
  border:1px solid rgba(224,179,76,.16);
  background:linear-gradient(180deg,#121118,#0b0a0f);
  box-shadow:0 5px 12px rgba(0,0,0,.5),inset 0 1px 0 rgba(255,255,255,.03);
  transition:.14s
}
#editScreen .df-armline:hover{border-color:rgba(224,179,76,.45);transform:translateY(-1px)}
#editScreen .df-armline-art{position:relative;flex:0 0 58px;width:58px;background:#0e0d13;overflow:hidden}
#editScreen .df-armline-art img{width:100%;height:100%;object-fit:cover;object-position:center 30%;display:block;filter:saturate(.9) brightness(.85)}
#editScreen .df-armline-cost{
  position:absolute;left:5px;top:5px;width:18px;height:18px;border-radius:3px;
  transform:rotate(45deg);display:grid;place-items:center;
  background:linear-gradient(135deg,#f3d792,#b8892f);border:1px solid #f7e3b0;
  box-shadow:0 1px 3px rgba(0,0,0,.65)
}
#editScreen .df-armline-cost span{transform:rotate(-45deg);font:700 9px/1 var(--serif);color:#241a08}
#editScreen .df-armline-inf{
  position:absolute;right:4px;top:4px;font:9px var(--ui);font-style:normal;color:#f6e3af;
  background:rgba(8,7,11,.72);border:1px solid rgba(224,179,76,.35);border-radius:99px;padding:0 4px
}
#editScreen .df-armline-bd{flex:1;min-width:0;padding:6px 8px 5px;display:flex;flex-direction:column}
#editScreen .df-armline-bd .nm{font:400 12px/1.3 var(--serif);color:#f0e7d5;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
#editScreen .df-armline-bd .fx{
  font-size:9px;line-height:1.4;color:#a2988a;margin-top:2px;flex:1;
  display:-webkit-box;-webkit-line-clamp:3;-webkit-box-orient:vertical;overflow:hidden
}
#editScreen .df-armline-bd .ft{display:flex;align-items:center;gap:6px;margin-top:2px;font-size:8.5px;color:#c6b99c}
#editScreen .df-armline-bd .ft .atk{color:#e8c9a0}
#editScreen .df-armline-bd .ft .hp{color:#e0a8a0;margin-left:auto}
#editScreen .df-armline-bd .ft .ty{color:#9a8f7c;margin-left:auto}
#editScreen .df-armline-bd .ft .spd{margin-left:auto;color:#b9aa8e}

/* 去掉大印后，卡组匣标题回到正常间距 */
#editScreen .df-altarmeta{padding-top:2px}
#editScreen .df-altartitle{margin-top:0}

@media (max-width:1280px){
  #editScreen .df-name{flex:0 1 230px;min-width:150px;margin-left:12px;padding-left:12px}
  #editScreen .df-name input{font-size:14px}
  #editScreen .df-armline{height:82px}
  #editScreen .df-armline-art{flex-basis:54px;width:54px}
  #editScreen .df-armline-bd .fx{font-size:8.5px;-webkit-line-clamp:3}
}

`;

  if (!window.MUF || !window.MUF_DATA) return;
  var M = window.MUF, D = window.MUF_DATA;
  var CARD = M.CARD, CMDR = M.CMDR;
  var CITY = M.CITY || { SD: 28, GD: 22, CB: 25, MZ: 25 };
  var FAC_ORDER = ['SD', 'GD', 'CB', 'MZ'];
  var FAC_TAG = { SD: '亡语 · 铺场', GD: '决斗 · 高攻', CB: '火攻 · 锁链', MZ: '织镜 · 复制' };
  var ROLE = ['主城邦统帅', '任意城邦', '任意城邦'];

  var DF = null;
  var MODAL_SLOT = -1;
  var PREV_T = 0;
  var PREV_ANCHOR = null;

  /* ---------------- 小工具 ---------------- */
  function $(id) { return document.getElementById(id); }
  function esc(s) { return window.escAttr ? window.escAttr(s == null ? '' : s) : String(s == null ? '' : s); }
  function fm(f) { return window.facMeta ? window.facMeta(f) : { c: '#b9a888', n: f || '—' }; }
  function facName(f) { return fm(f).n || f || '—'; }
  function artOf(id) { return (window.ART && window.ART[id]) || ''; }
  function gateOf(f) { return (window.GATE && window.GATE[f]) || ''; }
  function toastMsg(t, ms) { if (window.toast) window.toast(t, ms || 2200); }
  function each(sel, fn) { Array.prototype.forEach.call(document.querySelectorAll(sel), fn); }
  function speed(spd) { return window.speedLabel ? window.speedLabel(spd) : (spd || '法术'); }

  function cmd(id) { return CMDR[id]; }
  function cName(id) { return CMDR[id] ? String(CMDR[id].name).split('·')[0] : id; }
  function cTitle(id) { var c = CMDR[id]; return c ? (String(c.name).split('·')[1] || '') : ''; }
  function cFac(id) { return CMDR[id] ? CMDR[id].faction_code : null; }
  function cStats(id) { var c = CMDR[id]; return (c && c.levels && c.levels[0] && c.levels[0].stats) || ''; }
  function cLv1(id) { var c = CMDR[id]; return (c && c.levels && c.levels[0]) || {}; }
  function cmdsOfFac(f) {
    return Object.keys(CMDR).filter(function (id) { return cFac(id) === f; });
  }

  /* ---------------- 状态 ---------------- */
  function init(deck) {
    var main = (deck && deck.faction) || null;
    var cmds = (deck && deck.commanders ? deck.commanders.slice(0, 3) : []);
    while (cmds.length < 3) cmds.push(null);
    var cards = {};
    ((deck && deck.cards) || []).forEach(function (id) { if (CARD[id]) cards[id] = (cards[id] || 0) + 1; });
    DF = {
      name: (deck && deck.name) || '',
      main: main,
      cmds: cmds,
      deck: cards,
      q: '', type: 'all', fac: 'all',
      editing: deck || null,
      hist: [],
      base: '',
      showIssues: false,
      hadDeckScreen: false,
      modal: null,
      confirmKind: null
    };
    DF.base = key();
  }

  function key() { return JSON.stringify([DF.main, DF.cmds, DF.deck, DF.name]); }
  function dirty() { return !!DF && key() !== DF.base; }
  function snap() {
    if (!DF) return;
    DF.hist.push(key());
    if (DF.hist.length > 40) DF.hist.shift();
  }
  function undo() {
    if (!DF || !DF.hist.length) return;
    var s = JSON.parse(DF.hist.pop());
    DF.main = s[0]; DF.cmds = s[1]; DF.deck = s[2]; DF.name = s[3];
    var ne = $('dfName'); if (ne) ne.value = DF.name || '';
    closeModal(); hidePreview(); renderAll();
    toastMsg('已撤销上一步', 1400);
  }

  function total() {
    return Object.keys(DF.deck).reduce(function (a, id) { return a + (DF.deck[id] || 0); }, 0);
  }
  function cardsArr() {
    var out = [];
    Object.keys(DF.deck).forEach(function (id) {
      for (var i = 0; i < DF.deck[id]; i++) out.push(id);
    });
    return out;
  }
  function subFrom(arr) {
    for (var i = 1; i < 3; i++) {
      if (arr[i]) { var f = cFac(arr[i]); if (f && f !== DF.main) return f; }
    }
    return null;
  }
  function openedOf(arr) {
    if (!DF.main) return [];
    var s = subFrom(arr);
    return s ? [DF.main, s] : [DF.main];
  }
  function opened() { return openedOf(DF.cmds); }
  function cmdCount(id) { return DF.cmds.filter(function (x) { return x === id; }).length; }

  function errors() {
    var es = [];
    if (!DF.main) es.push('未选择主城邦');
    var ids = DF.cmds.filter(Boolean);
    if (ids.length < 3) es.push('统帅未选满（' + ids.length + '/3）');
    if (DF.main && ids.length === 3 && M.validateCommanders) {
      var e1 = M.validateCommanders(DF.main, ids);
      if (e1) es.push(e1);
    }
    var n = total();
    if (n !== 30) es.push('常规牌 ' + n + '/30');
    else if (DF.main && M.validateDeck) {
      var e2 = M.validateDeck(DF.main, cardsArr());
      if (e2) es.push(e2);
    }
    return es;
  }
  function identityOk() { return !!DF.main && DF.cmds.filter(Boolean).length === 3; }

  function prune() {
    var op = opened(), drop = 0;
    Object.keys(DF.deck).forEach(function (id) {
      var c = CARD[id];
      if (!c || op.indexOf(c.faction_code) < 0) { drop += DF.deck[id]; delete DF.deck[id]; }
    });
    return drop;
  }

  function setCity(f) {
    if (!f) return;
    var changed = !!DF.main && DF.main !== f;
    var had = total() + DF.cmds.filter(Boolean).length;
    if (!changed && DF.main === f) { closeModal(); renderAll(); return; }
    snap();
    DF.main = f;
    var list = cmdsOfFac(f);
    DF.cmds = [list[0] || null, list[1] || null, list[2] || null];
    DF.deck = {};
    DF.fac = 'all';
    closeModal(); renderAll();
    if (changed && had > 0) toastMsg('已更换主城邦：统帅与卡组重置（Ctrl+Z 可撤销）', 2800);
    else toastMsg('主城邦已定为「' + facName(f) + '」', 1800);
  }

  function setCmd(slot, id) {
    if (!id || !CMDR[id]) return;
    if (slot === 0 && DF.main && cFac(id) !== DF.main) {
      toastMsg('第 1 张统帅必须来自主城邦', 2000); return;
    }
    var sub = subFrom(DF.cmds);
    if (slot === 2 && sub && [DF.main, sub].indexOf(cFac(id)) < 0) {
      toastMsg('第 3 张统帅只能来自已开启的城邦', 2200); return;
    }
    snap();
    DF.cmds[slot] = id;
    var cleared = false;
    var allowed = openedOf(DF.cmds);
    if (DF.cmds[2] && allowed.indexOf(cFac(DF.cmds[2])) < 0) { DF.cmds[2] = null; cleared = true; }
    var drop = prune();
    closeModal(); renderAll();
    if (cleared) toastMsg('副城邦已变：第 3 个统帅槽已清空', 2600);
    if (drop) toastMsg('已移除 ' + drop + ' 张不在当前城邦内的牌', 2400);
  }

  /* ---------------- 加牌 / 减牌 ---------------- */
  function add(id, n) {
    var c = CARD[id]; if (!c) return;
    var cur = DF.deck[id] || 0;
    if (cur >= 3) { toastMsg('同名最多 3 张', 1200); return; }
    if (total() >= 30) { toastMsg('常规牌已满 30 张', 1200); return; }
    var k = Math.min(n || 1, 3 - cur, 30 - total());
    snap();
    DF.deck[id] = cur + k;
    afterChange(id);
  }
  function remove(id, n) {
    var cur = DF.deck[id] || 0; if (!cur) return;
    snap();
    var k = Math.min(n || 1, cur);
    DF.deck[id] = cur - k;
    if (!DF.deck[id]) delete DF.deck[id];
    afterChange(id);
  }
  function afterChange(id) {
    renderDeck(); renderTop(); paintCard(id);
  }
  function paintCard(id) {
    var el = document.querySelector('#dfGrid .df-card[data-id="' + id + '"]');
    if (!el) return;
    var n = DF.deck[id] || 0;
    el.classList.toggle('max', n >= 3);
    el.classList.toggle('has', n > 0);
    var cnt = el.querySelector('.cnt');
    if (cnt) cnt.innerHTML = n ? '<b>×' + n + '</b><button class="minus" data-minus="' + id + '" title="移除 1 张">−</button>' : '';
  }

  /* ---------------- 保证 DOM ---------------- */
  var ICON_SEARCH = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true">' +
    '<circle cx="6.8" cy="6.8" r="4.6" stroke="#c9bfa8" stroke-width="1.3"/>' +
    '<path d="M10.4 10.4L14 14" stroke="#c9bfa8" stroke-width="1.3" stroke-linecap="round"/></svg>';

  function ensure() {
    if (!document.getElementById('mufDfCss')) {
      var st = document.createElement('style'); st.id = 'mufDfCss'; st.textContent = DF_CSS;
      document.head.appendChild(st);
    }
    var old = $('editScreen');
    if (old && old.parentNode) old.parentNode.removeChild(old);
    var el = document.createElement('div');
    el.id = 'editScreen';
    el.innerHTML =
      '<div class="df-bg" id="dfBg"></div><div class="df-veil"></div>' +
      '<div class="df-shell">' +
        '<header class="df-top">' +
          '<div class="df-brand"><span class="df-eyebrow">MUF · 卡组工坊</span>' +
            '<div class="df-titlerow"><h1>卡组配置</h1>' +
            '<label class="df-name"><span class="pen">✎</span><input id="dfName" maxlength="20" placeholder="未命名卡组" autocomplete="off" spellcheck="false"></label></div>' +
          '</div>' +
          '<div class="df-state" id="dfState"></div>' +
          '<div class="df-acts">' +
            '<button class="df-btn icon" id="dfUndo" title="撤销（Ctrl+Z）">↶</button>' +
            '<button class="df-btn" id="dfSave">保存草稿</button>' +
            '<button class="df-btn gold" id="dfPlay">保存并开战</button>' +
            '<button class="df-btn quiet" id="dfExit">返回</button>' +
          '</div>' +
        '</header>' +
        '<main class="df-main">' +
          '<aside class="df-panel df-id" id="dfId"></aside>' +
          '<section class="df-panel df-pool">' +
            '<div class="df-tools">' +
              '<label class="df-search">' + ICON_SEARCH + '<input id="dfQ" placeholder="搜索卡名 / 效果 / 关键词"><kbd>/</kbd></label>' +
              '<div class="df-seg" id="dfType">' +
                '<button data-t="all">全部</button><button data-t="单位">单位</button><button data-t="法术">法术</button>' +
              '</div>' +
            '</div>' +
            '<div class="df-poolhead" id="dfPoolHead"></div>' +
            '<div class="df-grid" id="dfGrid"></div>' +
          '</section>' +
          '<aside class="df-panel df-deck" id="dfDeck"></aside>' +
        '</main>' +
      '</div>' +
      '<div id="dfModalRoot"></div>' +
      '<div class="df-preview" id="dfPreview"></div>';
    document.body.appendChild(el);
    document.body.classList.add('df-open');
    bindAll();
  }

  function bindAll() {
    $('dfExit').onclick = exit;
    $('dfSave').onclick = function () { save(false); };
    $('dfPlay').onclick = function () { save(true); };
    $('dfUndo').onclick = undo;
    $('dfName').oninput = function () { DF.name = this.value; };

    $('dfQ').oninput = function () { DF.q = this.value; renderPool(); };
    $('dfType').onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-t]') : null;
      if (!b) return;
      DF.type = b.getAttribute('data-t');
      renderTypeSeg(); renderPool();
    };
    $('dfPoolHead').onclick = function (e) {
      var b = e.target.closest ? e.target.closest('button[data-f]') : null;
      if (!b) return;
      DF.fac = b.getAttribute('data-f');
      renderPool();
    };
    $('dfState').onclick = function (e) {
      if (e.target.closest && e.target.closest('.df-pill')) {
        DF.showIssues = !DF.showIssues;
        renderTop();
      }
    };
    $('dfId').onclick = function (e) {
      var slot = e.target.closest ? e.target.closest('[data-slot]') : null;
      if (slot) { openCmdModal(+slot.getAttribute('data-slot')); return; }
      var city = e.target.closest ? e.target.closest('[data-city]') : null;
      if (city || (e.target.closest && e.target.closest('[data-act="city"]'))) openCityModal();
    };
    var grid = $('dfGrid');
    grid.onclick = onGridClick;
    grid.oncontextmenu = onGridCtx;
    grid.onmouseover = onGridOver;
    grid.onmouseout = onGridOut;
    grid.onscroll = hidePreview;

    var deck = $('dfDeck');
    deck.onclick = onDeckClick;
    deck.onmouseover = onDeckOver;
    deck.onmouseout = onDeckOut;

    $('dfModalRoot').onclick = function (e) {
      if (e.target.classList && e.target.classList.contains('df-mask')) { closeModal(); return; }
      var x = e.target.closest ? e.target.closest('[data-close]') : null;
      if (x) { closeModal(); return; }
      var city = e.target.closest ? e.target.closest('[data-city]') : null;
      if (city) { setCity(city.getAttribute('data-city')); return; }
      var cm = e.target.closest ? e.target.closest('[data-cmd]') : null;
      if (cm) { setCmd(MODAL_SLOT, cm.getAttribute('data-cmd')); return; }
      var tp = e.target.closest ? e.target.closest('[data-tpl]') : null;
      if (tp) { useTemplate(+tp.getAttribute('data-tpl')); return; }
      var cf = e.target.closest ? e.target.closest('[data-confirm]') : null;
      if (cf) { doConfirm(cf.getAttribute('data-confirm')); return; }
    };

    document.addEventListener('keydown', onKey);
    window.addEventListener('resize', hidePreview);
  }

  /* ---------------- 渲染：总 ---------------- */
  function renderAll() {
    if (!DF) return;
    var ne = $('dfName');
    if (ne && document.activeElement !== ne) ne.value = DF.name || '';
    renderBg(); renderId(); renderPool(); renderDeck(); renderTop();
  }
  function renderBg() {
    var bg = $('dfBg'); if (!bg) return;
    var g = gateOf(DF.main || 'SD');
    if (g) bg.style.backgroundImage = 'url("' + g + '")';
  }
  function renderTypeSeg() {
    each('#dfType button', function (b) {
      b.classList.toggle('on', b.getAttribute('data-t') === DF.type);
    });
  }

  /* ---------------- 渲染：左栏 ---------------- */
  function renderId() {
    var box = $('dfId'); if (!box) return;
    if (!DF.main) {
      box.innerHTML = '<div class="df-emptyid">' +
        '<span class="ring">邦</span><b>还没有主城邦</b>' +
        '<p>主城邦决定城邦血量、本城统帅与可用卡池。先定主城邦，其余都能在这一屏里改。</p>' +
        '<button class="df-btn gold" data-act="city">选择主城邦</button>' +
        '</div>';
      return;
    }
    var f = DF.main, meta = fm(f), gate = gateOf(f);
    var html = '<button class="df-city" data-city="' + f + '" style="--fac:' + meta.c + '" title="更换主城邦">' +
      (gate ? '<img src="' + gate + '" alt="">' : '') +
      '<span class="veil"></span><span class="swap">更换主城邦</span>' +
      '<div class="tx"><div><span class="code">' + f + '</span>' +
        '<span class="nm">' + esc(facName(f)) + '</span>' +
        '<span class="tagline">' + esc(FAC_TAG[f] || '') + '</span></div>' +
        '<div class="hp"><b>' + (CITY[f] || '—') + '</b><i>城邦血量</i></div></div></button>';

    html += '<div class="df-sech">统帅 <em>' + DF.cmds.filter(Boolean).length + '/3</em></div><div class="df-cmds">';
    for (var i = 0; i < 3; i++) {
      var id = DF.cmds[i];
      if (!id) {
        html += '<button class="df-cmd" data-slot="' + i + '">' +
          '<span class="por" style="display:grid;place-items:center;color:#655f55;font-size:16px">＋</span>' +
          '<span class="tx"><b style="color:#948a7b">' + ROLE[i] + '</b><small>' +
          (i === 0 ? '只能选 ' + esc(facName(DF.main)) : '点击选择') + '</small></span><span class="chev">›</span></button>';
        continue;
      }
      var art = artOf(id);
      var L2 = (CMDR[id].levels || [])[1];
      html += '<button class="df-cmd" data-slot="' + i + '" title="更换第 ' + (i + 1) + ' 位统帅">' +
        '<span class="por">' + (art ? '<img src="' + art + '" alt="">' : '') +
        (i === 0 ? '<span class="seal">主</span>' : '') + '</span>' +
        '<span class="tx"><b>' + esc(cName(id)) + '</b><small>' + esc(facName(cFac(id))) +
        ' · ' + (CMDR[id].cost || 0) + ' 费 · ' + esc(cStats(id)) + '</small>' +
        (L2 ? '<small class="next">Lv2 条件：' + esc(L2.upgrade_cond || '—') + '</small>' : '') +
        '</span><span class="chev">›</span></button>';
    }
    html += '</div>';
    var dup = {}, dupId = null;
    DF.cmds.filter(Boolean).forEach(function (x) { dup[x] = (dup[x] || 0) + 1; });
    Object.keys(dup).forEach(function (x) { if (dup[x] > 1 && !dupId) dupId = x; });
    if (dupId) {
      html += '<div class="df-dupline">同名 ×' + dup[dupId] + ' · 同名牌打出可升级</div>';
    }

    var sub = subFrom(DF.cmds);
    html += '<div class="df-sech">城邦 <em>最多 2</em></div><div class="df-facs">' +
      '<div class="df-fac" style="--fac:' + meta.c + '"><i></i>' + esc(facName(f)) + '<em>主城邦</em></div>';
    if (sub) {
      html += '<div class="df-fac" style="--fac:' + fm(sub).c + '"><i></i>' + esc(facName(sub)) +
        '<em>副城邦 · 由统帅开启</em></div>';
    } else {
      html += '<div class="df-fac" style="--fac:#5a5449"><i></i>副城邦未开启<em>选一位外邦统帅</em></div>';
    }
    html += '</div>';
    html += armoryHTML(f);
    box.innerHTML = html;
  }

  function armoryHTML(f) {
    var list = (D.armaments || []).filter(function (x) { return x.faction_code === f; })
      .sort(function (a, b) { return a.tier - b.tier; });
    if (!list.length) return '';
    return '<div class="df-sech">军备值选项 <em>本城 ' + list.length + ' 张</em></div>' +
      '<div class="df-armlines">' + list.map(armLineHTML).join('') + '</div>' +
      '<div class="df-armnote">不占手牌 · 用后不进弃牌堆 · 每档每回合 1 次</div>';
  }

  /* 军备卡横置：保留游戏内军备的立绘 / 菱形费用 / ∞ / 攻血或速度，
     但把 76px 宽竖卡改成 238×84 的行，效果 3 行完整可读（竖卡在左栏会挤到只剩省略号）。 */
  function armLineHTML(a) {
    var isU = a.type === '单位';
    var mm = /(\d+)\s*\/\s*(\d+)/.exec(a.effect || '');
    var eff = a.effect || '';
    if (isU && /^\s*\d+\s*\/\s*\d+\s*$/.test(eff)) eff = '';   // 身材已在 foot，别重复成效果
    var art = window.armArt ? window.armArt(a) : '';
    var spd = window.speedLabel ? window.speedLabel(a.spell_speed) : (a.spell_speed || '法术');
    var foot = isU
      ? '<span class="atk">⚔' + ((mm && +mm[1]) || 0) + '</span><span class="ty">单位</span><span class="hp">❤' + ((mm && +mm[2]) || 0) + '</span>'
      : '<span class="spd">' + esc(spd) + ' 法术</span>';
    return '<div class="df-armline" title="' + esc(a.name + '：' + (a.effect || '')) + '">' +
      '<div class="df-armline-art">' + art +
        '<b class="df-armline-cost"><span>' + a.supply_cost + '</span></b>' +
        '<i class="df-armline-inf">∞</i>' +
      '</div>' +
      '<div class="df-armline-bd">' +
        '<div class="nm">' + esc(a.name) + '</div>' +
        '<div class="fx">' + esc(eff || '—') + '</div>' +
        '<div class="ft">' + foot + '</div>' +
      '</div></div>';
  }

  /* ---------------- 渲染：卡池 ---------------- */
  function poolCards() {
    var op = opened(), q = String(DF.q || '').trim().toLowerCase();
    return Object.keys(CARD).map(function (id) { return CARD[id]; }).filter(function (c) {
      if (op.indexOf(c.faction_code) < 0) return false;
      if (c.status === '衍生') return false;
      if (DF.type !== 'all' && c.type !== DF.type) return false;
      if (DF.fac !== 'all' && c.faction_code !== DF.fac) return false;
      if (q) {
        var hay = (c.name + ' ' + (c.effect || '') + ' ' + (c.keywords_list || []).join(' ')).toLowerCase();
        if (hay.indexOf(q) < 0) return false;
      }
      return true;
    }).sort(function (a, b) { return a.cost - b.cost || a.id.localeCompare(b.id); });
  }

  function cardHTML(c) {
    var n = DF.deck[c.id] || 0, art = artOf(c.id), meta = fm(c.faction_code);
    var st = c.type === '单位'
      ? '<span class="atk">⚔ ' + c.atk + '</span><span class="hp">❤ ' + c.hp + '</span>'
      : '<span class="spd">' + esc(speed(c.spell_speed)) + '</span>';
    var kws = (c.keywords_list || []).filter(function (k) { return !/^×\d+$/.test(k); }).slice(0, 1);
    if (kws.length) st += '<span class="kw">' + esc(kws.join('')) + '</span>';
    return '<article class="df-card' + (n >= 3 ? ' max' : '') + (n ? ' has' : '') + '" data-id="' + c.id + '"' +
      ' style="--fac:' + meta.c + '" title="' + esc(c.name) + ' · 左键加入 / 右键移除">' +
      '<div class="art">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
      '<span class="cost"><b>' + c.cost + '</b></span>' +
      '<span class="cnt">' + (n ? '<b>×' + n + '</b><button class="minus" data-minus="' + c.id + '" title="移除 1 张">−</button>' : '') + '</span>' +
      '<div class="info"><div class="nm">' + esc(c.name) + '</div>' +
      '<div class="meta">' + st + '</div>' +
      '<p class="fx">' + esc(c.effect || '—') + '</p></div></article>';
  }

  function renderPool() {
    var op = opened();
    if (DF.fac !== 'all' && op.indexOf(DF.fac) < 0) DF.fac = 'all';
    var head = $('dfPoolHead');
    if (head) {
      var chips = ['<button class="df-fchip' + (DF.fac === 'all' ? ' on' : '') + '" data-f="all">全部城邦</button>'];
      op.forEach(function (f) {
        chips.push('<button class="df-fchip' + (DF.fac === f ? ' on' : '') + '" data-f="' + f +
          '" style="--fac:' + fm(f).c + '"><i></i>' + esc(facName(f)) + '</button>');
      });
      head.innerHTML = chips.join('') +
        '<span class="df-hint">左键 +1 · 右键 −1 · Shift +3 快速铺满</span>';
    }
    renderTypeSeg();
    var grid = $('dfGrid'); if (!grid) return;
    var st = grid.scrollTop;
    if (!DF.main) {
      grid.innerHTML = '<div class="df-poolblank">先选择主城邦，卡池才会展开</div>';
    } else {
      var list = poolCards();
      grid.innerHTML = list.length ? list.map(cardHTML).join('')
        : '<div class="df-poolblank">没有符合条件的卡牌</div>';
    }
    grid.scrollTop = st;
    hidePreview();
  }

  /* ---------------- 渲染：右栏 ---------------- */
  function deckStats() {
    var cv = [0, 0, 0, 0, 0, 0, 0, 0, 0], n = 0, cost = 0, units = 0, spells = 0;
    Object.keys(DF.deck).forEach(function (id) {
      var c = CARD[id]; if (!c) return;
      var q = DF.deck[id];
      n += q; cost += (c.cost || 0) * q;
      if (c.type === '单位') units += q; else spells += q;
      var k = Math.min(9, Math.max(1, c.cost || 1)) - 1;
      cv[k] += q;
    });
    return { cv: cv, n: n, avg: n ? (cost / n).toFixed(2) : '—', units: units, spells: spells };
  }

  function renderDeck() {
    var box = $('dfDeck'); if (!box) return;
    var oldRack = box.querySelector('.df-rack');
    var st = oldRack ? oldRack.scrollTop : 0;
    var s = deckStats(), es = errors(), legal = es.length === 0;
    var n = s.n, cm = DF.cmds.filter(Boolean).length;
    var glyph = DF.main ? (fm(DF.main).g || '?') : '?';
    var fac = DF.main ? DF.main.toLowerCase() : 'sd';

    /* 费用桩：每一费 = 一叠卡背，高度随张数长；取代柱状图 */
    var pileCosts = [1, 2, 3, 4, 5, 6, 7, 8];
    var pileCounts = pileCosts.map(function (c) {
      return c === 8 ? (s.cv[7] || 0) + (s.cv[8] || 0) : (s.cv[c - 1] || 0);
    });
    var piles = pileCosts.map(function (c, i) {
      var x = pileCounts[i];
      var h = x ? Math.min(42, 10 + x * 3) : 3;
      return '<div class="df-pile' + (x ? '' : ' zero') + '" title="' + (c === 8 ? '8+ 费' : c + ' 费') + ' · ' + x + ' 张">' +
        '<div class="df-pileback" style="height:' + h + 'px"><i></i><i></i><i></i></div>' +
        '<b>' + (c === 8 ? '8+' : c) + '</b><span' + (x ? '' : ' class="z"') + '>' + (x || '·') + '</span></div>';
    }).join('');

    var ids = Object.keys(DF.deck).filter(function (id) { return !!CARD[id]; })
      .sort(function (a, b) { return (CARD[a].cost - CARD[b].cost) || CARD[a].name.localeCompare(CARD[b].name); });
    var minis = ids.map(function (id) {
      var c = CARD[id], q = DF.deck[id], art = artOf(id);
      return '<div class="df-mini" data-id="' + id + '" title="' + esc(c.name) + ' · ×' + q + '">' +
        '<div class="df-miniart">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
        '<span class="df-minicost"><b>' + c.cost + '</b></span>' +
        '<span class="df-minicnt">×' + q + '</span>' +
        '<div class="df-mininm">' + esc(c.name) + '</div>' +
        '<div class="df-miniacts"><button data-m="' + id + '" title="移除 1 张">−</button>' +
        '<button data-p="' + id + '" title="再加 1 张"' + (q >= 3 ? ' disabled' : '') + '>＋</button></div>' +
        '</div>';
    }).join('');

    var traits = [];
    try { if (window.deckTraits) traits = window.deckTraits({ cards: cardsArr(), commanders: DF.cmds.filter(Boolean) }); } catch (e) { }
    var traitHTML = traits.length ? '<div class="df-traits">' + traits.slice(0, 4).map(function (t) {
      return '<span>' + esc(t) + '</span>';
    }).join('') + '</div>' : '';

    /* ⭐ 2026-11-28：卡堆正面用**主城邦城门**当底图（没选主城邦就不传，回落黑金底）。
     *   只影响 `--face` 一个自定义属性，尺寸/排版/数字全不动 —— 换底不换结构。 */
    var faceUrl = (DF.main && typeof GATE !== 'undefined' && GATE[DF.main]) ? GATE[DF.main] : '';
    var altar = '<div class="df-altar">' +
      '<div class="df-stack">' +
        '<i class="l3"></i><i class="l2"></i><i class="l1"></i>' +
        '<div class="df-topface ' + fac + '"' + (faceUrl ? ' style="--face:url(&quot;' + faceUrl + '&quot;)"' : '') + '><span class="df-crest">' + esc(glyph) + '</span>' +
        '<b>' + n + '</b><em>/30</em><small>常规牌</small></div>' +
      '</div>' +
      '<div class="df-altarmeta">' +
        '<div class="df-altartitle">卡 组 匣</div>' +
        '<div class="df-altarsub">常规 <b>' + n + '</b> / 30　统帅 <b>' + cm + '</b> / 3</div>' +
        traitHTML +
      '</div>' +
    '</div>';

    box.innerHTML = altar +
      '<div class="df-piles">' + piles + '</div>' +
      (n ? '<div class="df-rack">' + minis + '</div>'
        : '<div class="df-empty"><span class="ico">∅</span><b>空卡组</b>' +
          '<p>从中间卡池点牌加入；也可以先用一套预组起手，再逐张替换。</p>' +
          '<div class="row"><button class="df-mini-btn" data-act="fill">自动补满</button>' +
          '<button class="df-mini-btn" data-act="tpl">预组模板</button></div></div>') +
      '<div class="df-deckfoot">' +
        '<button class="df-mini-btn" data-act="fill">自动补满</button>' +
        '<button class="df-mini-btn" data-act="tpl">预组模板</button>' +
        '<button class="df-mini-btn warn" data-act="clear">清空</button>' +
      '</div>';

    var nl = box.querySelector('.df-rack');
    if (nl) nl.scrollTop = st;
  }

  /* ---------------- 渲染：顶栏 ---------------- */
  function renderTop() {
    var es = errors(), legal = es.length === 0, n = total();
    var state = $('dfState');
    if (state) {
      var label = legal ? '合法' : (es[0] || '不合法');
      state.innerHTML =
        '<span class="df-cnt">常规 <b>' + n + '</b>/30 · 统帅 <b>' + DF.cmds.filter(Boolean).length + '</b>/3</span>' +
        '<span class="df-pill' + (legal ? '' : ' bad') + '" title="' + esc(legal ? '可以保存并开战' : es.join(' / ')) + '">' +
        '<i class="dot"></i>' + esc(label) + '</span>' +
        '<div class="df-issues' + (DF.showIssues ? ' show' : '') + '">' +
        '<b>' + (legal ? '合法性检查' : '还不能开战') + '</b>' +
        (es.length ? '<ul>' + es.map(function (x) { return '<li>' + esc(x) + '</li>'; }).join('') + '</ul>'
          : '<ul><li>30 / 30 张常规牌</li><li>统帅 3 / 3（主城邦 ≥ 1）</li><li>城邦 ≤ 2 · 同名 ≤ 3</li></ul>') +
        '</div>';
    }
    var saveBtn = $('dfSave');
    if (saveBtn) {
      var isCopy = DF.editing && DF.editing._own == null && DF.editing._built != null;
      saveBtn.textContent = isCopy ? '另存为副本' : '保存草稿';
      saveBtn.disabled = !identityOk();
      saveBtn.title = identityOk() ? '保存到本地（允许不完整卡组）' : '先选满 3 位统帅才能保存';
    }
    var playBtn = $('dfPlay');
    if (playBtn) {
      playBtn.disabled = !legal;
      playBtn.title = legal ? '保存并开始对战' : (es[0] || '卡组不合法');
    }
    var undoBtn = $('dfUndo');
    if (undoBtn) { undoBtn.disabled = !DF.hist.length; undoBtn.title = DF.hist.length ? '撤销上一步（Ctrl+Z）' : '没有可撤销的操作'; }
  }

  /* ---------------- 弹层 ---------------- */
  function openModal(html, cls) {
    var root = $('dfModalRoot'); if (!root) return;
    root.innerHTML = '<div class="df-mask"><div class="df-modal ' + (cls || '') + '">' + html + '</div></div>';
    DF.modal = true;
    hidePreview();
  }
  function closeModal() {
    var root = $('dfModalRoot'); if (root) root.innerHTML = '';
    if (DF) DF.modal = false;
    MODAL_SLOT = -1;
  }

  function openCityModal() {
    var cur = DF.main;
    var cards = FAC_ORDER.map(function (f) {
      var meta = fm(f), g = gateOf(f), sel = cur === f;
      return '<button class="df-cityopt' + (sel ? ' on' : '') + '" data-city="' + f + '" style="--fac:' + meta.c + '">' +
        '<div class="gate">' + (g ? '<img src="' + g + '" alt="">' : '') + '</div>' +
        '<div class="info"><span class="code">' + f + '</span><h4>' + esc(facName(f)) + '</h4>' +
        '<div class="hp">' + (CITY[f] || '—') + '<i>城邦血量</i></div>' +
        '<div class="cm">' + cmdsOfFac(f).map(cName).join(' · ') + '</div>' +
        '<div class="tag">' + esc(FAC_TAG[f] || '') + '</div></div>' +
        (sel ? '<span class="pick">当前主城邦</span>' : '') + '</button>';
    }).join('');
    openModal(
      '<div class="df-mhead"><div><h3>选择主城邦</h3>' +
      '<p>主城邦决定城邦血量、本城统帅与可用卡池。更换主城邦会清空当前统帅与卡组（可 Ctrl+Z 撤销）。</p></div>' +
      '<button class="df-mx" data-close>✕</button></div>' +
      '<div class="df-citygrid">' + cards + '</div>' +
      '<div class="df-mfoot">城邦 = 阵营 · 一套构筑最多 2 个城邦 · 统帅里至少 1 张属于主城邦</div>',
      'df-citymodal');
  }

  function openCmdModal(slot) {
    if (!DF.main) { openCityModal(); return; }
    MODAL_SLOT = slot;
    var sub = subFrom(DF.cmds);
    var groups;
    if (slot === 0) groups = [DF.main];
    else if (slot === 2 && sub) groups = [DF.main, sub];
    else groups = FAC_ORDER.slice();
    var title = '选择第 ' + (slot + 1) + ' 位统帅';
    var hint = slot === 0
      ? '第 1 张只能来自主城邦 ' + facName(DF.main) + '；这是「至少 1 张主城邦统帅」的结构保证。'
      : (slot === 1
        ? '第 2 张可来自任意城邦。选了外邦，副城邦就此开启；第 3 张随之只限这 2 个城邦。'
        : (sub ? '第 3 张只限已开启的 2 个城邦：' + facName(DF.main) + ' + ' + facName(sub) + '。'
          : '第 3 张仍可来自任意城邦——选外邦会把它定为副城邦。'));
    var html = '<div class="df-mhead"><div><h3>' + title + '</h3><p>' + esc(hint) + '</p></div>' +
      '<button class="df-mx" data-close>✕</button></div>' +
      '<div class="df-cmdbody"><div class="df-cmdgroups">';
    FAC_ORDER.forEach(function (f) {
      if (groups.indexOf(f) < 0) return;
      var meta = fm(f), isMain = f === DF.main, isSub = sub === f;
      html += '<div class="df-cmdgroup" style="--fac:' + meta.c + '"><h5><i></i>' + esc(facName(f)) +
        '<em>' + (isMain ? '主城邦' : (isSub ? '副城邦' : '可开启')) + '</em></h5>';
      cmdsOfFac(f).forEach(function (id) {
        var c = CMDR[id], L = cLv1(id), sel = DF.cmds[slot] === id, n = cmdCount(id), art = artOf(id);
        html += '<button class="df-cmdopt' + (sel ? ' on' : '') + '" data-cmd="' + id + '" title="点击选择，右侧看 Lv1–Lv3">' +
          '<div class="por">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
          (sel ? '<span class="tick">✓</span>' : '') +
          '<div class="tx"><div class="nm">' + esc(cName(id)) +
          (n > 1 ? '<em>已选 ×' + n + '</em>' : '') + '</div>' +
          '<div class="mt">' + (c.cost || 0) + ' 费 · ' + esc(L.stats || '') + ' · ' + c.faction_code + '</div>' +
          '<div class="fx">' + esc(L.ability || '') + '</div></div></button>';
      });
      html += '</div>';
    });
    html += '</div><aside class="df-cmdinfo" id="dfCmdInfo"></aside></div>' +
      '<div class="df-cmdnote">同名统帅可以重复选取：场上已有同名统帅时，手上的同名牌打出 = 升级（最高 Lv3）。</div>';
    openModal(html, 'df-cmdmodal');
    var first = DF.cmds[slot];
    if (!first) {
      for (var i = 0; i < FAC_ORDER.length && !first; i++) {
        if (groups.indexOf(FAC_ORDER[i]) >= 0) first = cmdsOfFac(FAC_ORDER[i])[0];
      }
    }
    showCmdInfo(first);
    each('#dfModalRoot .df-cmdopt', function (el) {
      var id = el.getAttribute('data-cmd');
      el.onmouseenter = function () { showCmdInfo(id); };
      el.onfocus = function () { showCmdInfo(id); };
    });
  }

  function showCmdInfo(id) {
    var box = $('dfCmdInfo'); if (!box) return;
    var c = CMDR[id];
    if (!c) { box.innerHTML = ''; return; }
    var L = c.levels || [], art = artOf(id);
    box.innerHTML = '<div class="por">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
      '<h4>' + esc(cName(id)) + '</h4>' +
      '<div class="mt">' + esc(facName(c.faction_code)) + ' · ' + (c.cost || 0) + ' 费</div>' +
      '<div class="levels">' + L.map(function (lv, i) {
        return '<div class="lv"><div class="hd"><b>Lv' + (i + 1) + '</b><span>' + esc(lv.stats || '') + '</span></div>' +
          '<div class="ab">' + esc(lv.ability || '') + '</div>' +
          '<div class="cond">' + (i === 0 ? '初始能力' : '升级条件：' + esc(lv.upgrade_cond || '—')) + '</div></div>';
      }).join('') + '</div>';
  }

  function openTemplateModal() {
    var list = (window.PRECONS || []);
    var html = '<div class="df-mhead"><div><h3>以预组为模板</h3>' +
      '<p>复制一套现成卡组作为起点，再逐张替换。载入后可 Ctrl+Z 撤销，不会改动原预组。</p></div>' +
      '<button class="df-mx" data-close>✕</button></div><div class="df-tplgrid">';
    html += list.map(function (p, i) {
      var meta = fm(p.faction);
      var cs = (p.commanders || []).map(cName).join(' · ');
      return '<button class="df-tpl" data-tpl="' + i + '" style="--fac:' + meta.c + '">' +
        '<i class="dot"></i><span class="tx"><b>' + esc(p.name) + '</b>' +
        '<small>' + esc(facName(p.faction)) + ' · ' + esc(cs) + '</small></span></button>';
    }).join('');
    html += '</div><div class="df-mfoot">共 ' + list.length + ' 套 · 均为 30 常规 + 3 统帅</div>';
    openModal(html, 'df-tplmodal');
  }

  function useTemplate(i) {
    var p = (window.PRECONS || [])[i]; if (!p) return;
    snap();
    DF.main = p.faction;
    DF.cmds = (p.commanders || []).slice(0, 3);
    DF.deck = {};
    (p.cards || []).forEach(function (id) { if (CARD[id]) DF.deck[id] = (DF.deck[id] || 0) + 1; });
    DF.name = p.name + ' 副本';
    var ne = $('dfName'); if (ne) ne.value = DF.name;
    closeModal(); renderAll();
    toastMsg('已载入模板「' + p.name + '」（Ctrl+Z 可撤销）', 2600);
  }

  function openConfirm(kind, title, body, okText, cancelText) {
    DF.confirmKind = kind;
    openModal('<div class="df-mhead"><div><h3>' + esc(title) + '</h3></div><button class="df-mx" data-close>✕</button></div>' +
      '<div class="body">' + body + '</div>' +
      '<div class="acts"><button class="df-btn quiet" data-close>' + esc(cancelText || '取消') + '</button>' +
      '<button class="df-btn gold" data-confirm="' + kind + '">' + esc(okText || '确定') + '</button></div>',
      'df-confirm');
  }
  function doConfirm(kind) {
    if (kind === 'exit') { closeModal(); close(); }
    else if (kind === 'clear') {
      snap(); DF.deck = {}; closeModal(); renderAll(); toastMsg('已清空卡组（Ctrl+Z 可撤销）', 2000);
    }
  }

  /* ---------------- 交互 ---------------- */
  function onGridClick(e) {
    var minus = e.target.closest ? e.target.closest('.minus') : null;
    if (minus) { e.preventDefault(); e.stopPropagation(); remove(minus.getAttribute('data-minus')); return; }
    var card = e.target.closest ? e.target.closest('.df-card') : null;
    if (!card) return;
    add(card.getAttribute('data-id'), e.shiftKey ? 3 : 1);
  }
  function onGridCtx(e) {
    var card = e.target.closest ? e.target.closest('.df-card') : null;
    if (!card) return;
    e.preventDefault();
    remove(card.getAttribute('data-id'));
  }
  function onGridOver(e) {
    var card = e.target.closest ? e.target.closest('.df-card') : null;
    if (!card || card === PREV_ANCHOR) return;
    PREV_ANCHOR = card;
    clearTimeout(PREV_T);
    PREV_T = setTimeout(function () { showPreview(card.getAttribute('data-id'), card); }, 170);
  }
  function onGridOut(e) {
    var card = e.target.closest ? e.target.closest('.df-card') : null;
    if (!card) return;
    if (e.relatedTarget && card.contains(e.relatedTarget)) return;
    PREV_ANCHOR = null; clearTimeout(PREV_T); hidePreview();
  }

  function onDeckClick(e) {
    var m = e.target.closest ? e.target.closest('button[data-m]') : null;
    if (m) { remove(m.getAttribute('data-m')); return; }
    var p = e.target.closest ? e.target.closest('button[data-p]') : null;
    if (p) { add(p.getAttribute('data-p'), 1); return; }
    var act = e.target.closest ? e.target.closest('[data-act]') : null;
    if (act) {
      var k = act.getAttribute('data-act');
      if (k === 'fill') autofill();
      else if (k === 'tpl') openTemplateModal();
      else if (k === 'clear') {
        if (total()) openConfirm('clear', '清空卡组？', '会移除当前 <b style="color:#f0d69a">' + total() + '</b> 张常规牌，可用 Ctrl+Z 撤销。', '清空', '保留');
        else toastMsg('卡组已经是空的', 1200);
      }
      return;
    }
    var mini = e.target.closest ? e.target.closest('.df-mini') : null;
    if (mini) showPreview(mini.getAttribute('data-id'), mini);
  }
  function onDeckOver(e) {
    var mini = e.target.closest ? e.target.closest('.df-mini') : null;
    if (!mini) return;
    clearTimeout(PREV_T);
    PREV_T = setTimeout(function () { showPreview(mini.getAttribute('data-id'), mini); }, 220);
  }
  function onDeckOut(e) {
    var mini = e.target.closest ? e.target.closest('.df-mini') : null;
    if (!mini) return;
    if (e.relatedTarget && mini.contains(e.relatedTarget)) return;
    clearTimeout(PREV_T); hidePreview();
  }

  function onKey(e) {
    if (!DF) return;
    var el = $('editScreen');
    if (!el || !el.classList.contains('open')) return;
    var tag = (document.activeElement && document.activeElement.tagName) || '';
    if (e.key === 'Escape') {
      if (DF.modal) { closeModal(); e.preventDefault(); }
      else if ($('dfPreview') && $('dfPreview').style.display === 'block') hidePreview();
      else exit();
      return;
    }
    if (e.key === '/' && !/INPUT|TEXTAREA/.test(tag)) {
      e.preventDefault();
      var q = $('dfQ'); if (q) { q.focus(); q.select(); }
      return;
    }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 's') { e.preventDefault(); save(false); return; }
  }

  /* ---------------- 预览 ---------------- */
  function showPreview(id, anchor) {
    var c = CARD[id], isCmd = false;
    if (!c && CMDR[id]) { c = CMDR[id]; isCmd = true; }
    if (!c || !anchor) return;
    var box = $('dfPreview'); if (!box) return;
    var art = artOf(id);
    var kws = (c.keywords_list || []).filter(function (k) { return !/^×\d+$/.test(k); });
    var meta, eff;
    if (isCmd) {
      var L = cLv1(id);
      meta = (c.cost || 0) + ' 费 · ' + esc(L.stats || '') + ' · ' + c.faction_code + ' ' + esc(facName(c.faction_code));
      eff = L.ability || '';
    } else {
      meta = (c.cost || 0) + ' 费 · ' + (c.type === '单位' ? ('⚔ ' + c.atk + ' / ❤ ' + c.hp) : esc(speed(c.spell_speed))) +
        ' · ' + c.faction_code + ' ' + esc(facName(c.faction_code));
      eff = c.effect || '';
    }
    box.innerHTML = '<div class="art">' + (art ? '<img src="' + art + '" alt="">' : '') + '</div>' +
      '<div class="bd"><div class="nm">' + esc(isCmd ? cName(id) : c.name) + '</div>' +
      '<div class="mt">' + meta + '</div>' +
      (kws.length ? '<div class="kws">' + kws.map(function (k) { return '<span>' + esc(k) + '</span>'; }).join('') + '</div>' : '') +
      '<div class="e">' + esc(eff || '—') + '</div>' +
      (c.flavor ? '<div class="fl">' + esc(c.flavor) + '</div>' : '') + '</div>';
    box.style.display = 'block';
    var w = 252, h = box.offsetHeight, r = anchor.getBoundingClientRect();
    var x = r.right + 12;
    if (x + w > window.innerWidth - 10) x = r.left - w - 12;
    if (x < 10) x = Math.min(window.innerWidth - w - 10, Math.max(10, r.left));
    var y = Math.min(Math.max(10, r.top), window.innerHeight - h - 10);
    box.style.left = x + 'px'; box.style.top = y + 'px';
  }
  function hidePreview() {
    clearTimeout(PREV_T);
    var box = $('dfPreview'); if (box) box.style.display = 'none';
    PREV_ANCHOR = null;
  }

  /* ---------------- 自动补满 ---------------- */
  function autofill() {
    if (!DF.main) { openCityModal(); return; }
    var op = opened();
    var pool = Object.keys(CARD).map(function (id) { return CARD[id]; })
      .filter(function (c) { return op.indexOf(c.faction_code) >= 0 && c.status !== '衍生'; });
    var target = { 1: 5, 2: 7, 3: 6, 4: 5, 5: 4, 6: 2, 7: 1 };
    snap();
    var n = total();
    function atCost(cost) {
      return Object.keys(DF.deck).reduce(function (a, id) {
        return a + ((CARD[id].cost || 0) === cost ? DF.deck[id] : 0);
      }, 0);
    }
    function pick(cost) {
      var list = pool.filter(function (c) { return (c.cost || 0) === cost && (DF.deck[c.id] || 0) < 3; })
        .sort(function (a, b) {
          return (DF.deck[a.id] || 0) - (DF.deck[b.id] || 0) || a.id.localeCompare(b.id);
        });
      return list[0];
    }
    for (var cost = 1; cost <= 7; cost++) {
      var need = Math.max(0, (target[cost] || 0) - atCost(cost));
      for (var k = 0; k < need && n < 30; k++) {
        var c = pick(cost); if (!c) break;
        DF.deck[c.id] = (DF.deck[c.id] || 0) + 1; n++;
      }
    }
    var guard = 0;
    while (n < 30 && guard++ < 300) {
      var rest = pool.filter(function (c) { return (DF.deck[c.id] || 0) < 3; })
        .sort(function (a, b) {
          return (a.cost || 0) - (b.cost || 0) ||
            (DF.deck[a.id] || 0) - (DF.deck[b.id] || 0) || a.id.localeCompare(b.id);
        });
      if (!rest.length) break;
      DF.deck[rest[0].id] = (DF.deck[rest[0].id] || 0) + 1; n++;
    }
    renderAll();
    toastMsg('已按 1–7 费曲线补到 ' + total() + ' 张' + (total() < 30 ? '（可用牌种类不足）' : ''), 2600);
  }

  /* ---------------- 保存 / 退出 ---------------- */
  function save(play) {
    if (!identityOk()) { toastMsg('先选满 3 位统帅再保存', 2000); return; }
    var ne = $('dfName');
    var name = (ne && ne.value.trim()) || (facName(DF.main) + ' · 未命名');
    var out = {
      version: 1, name: name, faction: DF.main,
      commanders: DF.cmds.filter(Boolean).map(String),
      cards: cardsArr(), note: ''
    };
    var store = window.dkStore ? window.dkStore() : { decks: [] };
    store.decks = store.decks || [];
    var idx = -1;
    if (DF.editing && DF.editing._own != null) {
      store.decks[DF.editing._own] = out;
      idx = ((window.PRECONS || []).length) + DF.editing._own;
    } else {
      var taken = (window.PRECONS || []).map(function (d) { return d.name; })
        .concat(store.decks.map(function (d) { return d.name; }));
      var base = out.name, k = 2;
      while (taken.indexOf(out.name) >= 0) { out.name = base + ' ' + k; k++; }
      store.decks.push(out);
      idx = ((window.PRECONS || []).length) + store.decks.length - 1;
    }
    if (window.dkSave) window.dkSave(store);
    close();
    if (window.renderDeckCfg && $('deckScreen')) window.renderDeckCfg();
    if (window.dkMsg) window.dkMsg('已保存「' + out.name + '」', true);
    if (play && idx >= 0 && window.dkPlay) window.dkPlay(idx);
  }

  function exit() {
    if (dirty()) {
      openConfirm('exit', '放弃这次修改？', '当前主城邦 / 统帅 / 卡牌 / 名称的改动都会丢失。', '放弃修改', '继续编辑');
      return;
    }
    close();
  }
  function close() {
    closeModal(); hidePreview();
    var el = $('editScreen'); if (el) el.classList.remove('open');
    document.body.classList.remove('df-open');
    if (DF && DF.hadDeckScreen) {
      var dk = $('deckScreen'); if (dk) dk.classList.add('open');
      DF.hadDeckScreen = false;
    }
  }

  /* ---------------- 入口 ---------------- */
  function edStart(deck) {
    init(deck || null);
    ensure();
    /* 只收起卡组列表屏：它就在编辑器正下方，且带 8 套封面图，没必要继续画。
       ⛔ 不要把 #titleScreen 一起关掉 —— 关闭编辑器后用户还要从卡组列表返回标题；
       标题若被关掉会落到空屏。标题在 z=200，被 z=320 的不透明编辑器自然盖住。 */
    var dk = $('deckScreen');
    if (dk && dk.classList.contains('open')) { DF.hadDeckScreen = true; dk.classList.remove('open'); }
    var el = $('editScreen');
    el.classList.add('open');
    if (DF.name) { var ne = $('dfName'); if (ne) ne.value = DF.name; }
    renderAll();
    if (!DF.main) openCityModal();
  }

  /* ---------------- 导出全局 ---------------- */
  window.edStart = edStart;
  window.edClose = close;
  window.dfDebug = function () { return DF; };
  window.dfOpenCmd = openCmdModal;
  window.dfOpenCity = openCityModal;
  window.dfOpenTpl = openTemplateModal;
})();


/* ==================== 卡组配置（S3 · P1） ====================
 * 本阶段：列表（内置 8 + 自建）+ 导入 JSON + 导出 + 校验 + 直接开战
 * 下一阶段（P2）才做可视化编辑器：选牌/加减/费用曲线。
 * 数据：内置来自 MUF_PRECONS；自建存 localStorage['muf_decks_v1'].decks
 * ============================================================== */
var DECKS_KEY = 'muf_decks_v1';
function dkStore() { try { return JSON.parse(localStorage.getItem(DECKS_KEY) || '{"decks":[]}'); } catch (e) { return { decks: [] }; } }
function dkSave(o) { try { localStorage.setItem(DECKS_KEY, JSON.stringify(o)); } catch (e) { } }
function dkList() {
  var built = PRECONS.map(function (d, i) {
    return { name: d.name, faction: d.faction, commanders: d.commanders.slice(), cards: d.cards.slice(), _built: i };
  });
  var own = (dkStore().decks || []).map(function (d, i) {
    return { name: d.name || ('自建 ' + (i + 1)), faction: d.faction, commanders: (d.commanders || []).slice(), cards: (d.cards || []).slice(), _own: i };
  });
  return built.concat(own);
}
function dkErr(d) {
  if (!d || !d.faction || !Array.isArray(d.cards) || !Array.isArray(d.commanders)) return '缺少 faction / cards / commanders';
  if (!M.CARD) return '引擎未就绪';
  var e = M.validateDeck(d.faction, d.cards); if (e) return e;
  var e2 = M.validateCommanders ? M.validateCommanders(d.faction, d.commanders) : null;
  return e2 || null;
}
function ensureDeckScreen() {
  if (document.getElementById('deckScreen')) return;
  var st = document.createElement('style'); st.id = 'mufDeckCss';
  st.textContent =
    '#deckScreen{display:none;position:fixed;inset:0;z-index:300;background:' +
    'radial-gradient(900px 480px at 50% -20%,#141a22 0%,transparent 62%),linear-gradient(180deg,#07090c,#080a0e 55%,#06080a);' +
    'color:#e9e4d8;flex-direction:column;align-items:center;padding:24px 20px;overflow:auto}' +
    '#deckScreen.open{display:flex}' +
    '.dk-wrap{width:100%;max-width:1120px}' +
    '.dk-head{display:flex;align-items:flex-end;gap:12px;border-bottom:1px solid #262d38;padding-bottom:10px;margin-bottom:16px;flex-wrap:wrap}' +
    '.dk-head h2{font-family:var(--serif,Georgia,serif);font-size:20px;font-weight:400;letter-spacing:.3em;color:#d9b46b;margin:0}' +
    '.dk-head .cnt{font-size:11px;color:#8d8b84;letter-spacing:.06em;margin-bottom:3px}' +
    '.dk-seg{display:flex;border:1px solid #262d38;border-radius:6px;overflow:hidden;margin-left:6px}' +
    '.dk-seg button{font:inherit;font-size:11.5px;padding:5px 12px;background:none;border:none;color:#8d8b84;cursor:pointer}' +
    '.dk-seg button.on{background:#1d232c;color:#f0d69a}' +
    '.dk-tools{margin-left:auto;display:flex;gap:7px}' +
    '.dk-btn{font:inherit;font-size:12px;letter-spacing:.05em;padding:7px 14px;border-radius:6px;cursor:pointer;' +
    'background:none;border:1px solid #333a46;color:#cfc7b6}' +
    '.dk-btn:hover{border-color:rgba(217,180,107,.34);color:#f0d69a}' +
    '.dk-btn.go{background:linear-gradient(180deg,#e2c07a,#b8892f);border-color:#e2c07a;color:#1d1508;font-weight:500}' +
    '.dk-tiles{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:12px}' +
    '.dk-tile{position:relative;display:grid;grid-template-columns:108px 1fr;overflow:hidden;cursor:pointer;' +
    'background:linear-gradient(120deg,#141920,#0e1218);border:1px solid #262d38;border-radius:8px;transition:.14s}' +
    '.dk-tile:hover{transform:translateY(-2px);border-color:#3d4655}' +
    '.dk-tile.sel{border-color:rgba(217,180,107,.34);box-shadow:0 0 0 1px rgba(217,180,107,.18)}' +
    '.dk-tile .art{background-size:cover;background-position:center;position:relative;filter:saturate(.82) brightness(.72)}' +
    '.dk-tile .art::after{content:"";position:absolute;inset:0;background:linear-gradient(90deg,transparent 40%,#0e1218)}' +
    '.dk-tile .art .no{position:absolute;left:8px;top:5px;font-family:var(--serif,Georgia,serif);font-size:19px;color:#f0d69a;text-shadow:0 2px 8px #000}' +
    '.dk-tile .bd{padding:12px 15px 11px 13px;display:flex;flex-direction:column;justify-content:space-between;min-height:104px}' +
    '.dk-tile .nm{font-family:var(--serif,Georgia,serif);font-size:15px;color:#f2ecdd;letter-spacing:.03em}' +
    '.dk-tile .cm{font-size:10.5px;color:#8d8b84;margin-top:3px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}' +
    '.dk-tile .foot{display:flex;align-items:center;gap:10px;margin-top:9px;flex-wrap:wrap}' +
    '.dk-mini{display:flex;align-items:flex-end;gap:2px;height:17px}' +
    '.dk-mini i{width:4px;background:#d9b46b;opacity:.55;border-radius:1px}' +
    '.dk-avg{font-size:10px;color:#8d8b84}' +
    '.dk-chip{font-size:9.5px;letter-spacing:.06em;border:1px solid #333a46;border-radius:99px;padding:1px 7px;color:#8d8b84}' +
    '.dk-chip.ok{color:#8fd39a;border-color:rgba(143,211,154,.4)}' +
    '.dk-chip.bad{color:#ef9b8b;border-color:rgba(239,155,139,.4)}' +
    '.dk-chip.own{color:#f0d69a;border-color:rgba(217,180,107,.4)}' +
    '.dk-ops{display:flex;gap:6px;margin-left:auto}' +
    '.dk-ops button{font:inherit;font-size:11px;padding:5px 11px;border-radius:5px;cursor:pointer;background:none;border:1px solid #333a46;color:#cfc7b6;white-space:nowrap}' +
    '.dk-ops button:hover{border-color:rgba(217,180,107,.34);color:#f0d69a}' +
    '.dk-ops .pri{background:#1d232c;border-color:#3c4655;color:#f0d69a}' +
    '.dk-io{width:100%;margin-top:14px;background:#10141a;border:1px solid #262d38;border-radius:8px;padding:12px 13px}' +
    '.dk-io.hidden{display:none}' +
    '.dk-io h3{margin:0 0 8px;font-size:11.5px;font-weight:400;letter-spacing:.12em;color:#8d8b84}' +
    '.dk-io textarea{width:100%;height:92px;resize:vertical;background:#0a0d11;color:#e9e4d8;border:1px solid #2b3340;' +
    'border-radius:6px;padding:9px 10px;font:12px/1.5 ui-monospace,Consolas,monospace;outline:none}' +
    '.dk-io textarea:focus{border-color:#d9b46b}' +
    '.dk-io .row{display:flex;gap:8px;align-items:center;margin-top:8px;flex-wrap:wrap}' +
    '.dk-io .msg{font-size:11.5px;line-height:1.5}' +
    '.dk-io .msg.bad{color:#ef9b8b}' +
    '.dk-io .msg.ok{color:#8fd39a}' +
    '.dk-foot{display:flex;gap:10px;align-items:center;margin-top:16px}' +
    '.dk-foot .msg{font-size:11.5px;color:#8d8b84}' +
    '@media(max-width:780px){.dk-tiles{grid-template-columns:1fr}.dk-tile{grid-template-columns:84px 1fr}}';
  document.head.appendChild(st);
  var el = document.createElement('div');
  el.id = 'deckScreen';
  el.innerHTML = '<div class="dk-wrap">' +
    '<div class="dk-head"><h2>卡组配置</h2><span class="cnt" id="dkCount"></span>' +
    '<div class="dk-seg" id="dkSeg"><button data-t="all" class="on">全部</button>' +
    '<button data-t="built">内置</button><button data-t="own">自建</button></div>' +
    '<div class="dk-tools"><button class="dk-btn" id="dkDexBtn">内容总览</button>' +
    '<button class="dk-btn" id="dkImportToggle">导入</button>' +
    '<button class="dk-btn" id="dkExportSel">导出</button>' +
    '<button class="dk-btn go" id="dkNew">＋ 新建卡组</button></div></div>' +
    '<div class="dk-tiles" id="dkList"></div>' +
    '<div class="dk-io hidden" id="dkIO"><h3>导入 / 编辑 JSON（先校验，通过才入库）</h3>' +
    '<textarea id="dkJson" placeholder=\'{"version":1,"name":"…","faction":"CB","commanders":["CC-01","CH-01","CH-01"],"cards":["…30 个 id"]}\'></textarea>' +
    '<div class="row"><button class="dk-btn" id="dkImport">导入这份</button>' +
    '<span class="msg" id="dkMsg"></span></div></div>' +
    '<div class="dk-foot"><button class="dk-btn" id="dkClose">返回</button>' +
    '<span class="msg" id="dkFootMsg"></span></div></div>';
  document.body.appendChild(el);
  document.getElementById('dkClose').onclick = function () { document.getElementById('deckScreen').classList.remove('open'); };
  document.getElementById('dkDexBtn').onclick = function () { openDex('rules'); };
  document.getElementById('dkImport').onclick = dkImport;
  document.getElementById('dkExportSel').onclick = function () { dkExport(); };
  document.getElementById('dkImportToggle').onclick = function () {
    document.getElementById('dkIO').classList.toggle('hidden');
  };
  var nb = document.getElementById('dkNew'); if (nb) nb.onclick = function () { edStart(null); };
  document.getElementById('dkSeg').onclick = function (ev) {
    var b = ev.target.closest ? ev.target.closest('button[data-t]') : null;
    if (!b) return;
    _dkTab = b.getAttribute('data-t');
    Array.prototype.forEach.call(document.querySelectorAll('#dkSeg button'), function (x) {
      x.classList.toggle('on', x === b);
    });
    renderDeckCfg();
  };
  document.getElementById('dkList').onclick = function (ev) {
    var b = ev.target.closest ? ev.target.closest('button[data-act]') : null;
    if (b) {
      var i = +b.closest('.dk-tile').getAttribute('data-i');
      var act = b.getAttribute('data-act');
      if (act === 'play') dkPlay(i);
      else if (act === 'exp') dkExport(i);
      else if (act === 'del') dkDelete(i);
      else if (act === 'edit') edStart(dkList()[i]);
      else if (act === 'copy') { var src = dkList()[i]; edStart({ name: src.name + ' 副本', faction: src.faction, commanders: src.commanders.slice(), cards: src.cards.slice() }); }
      return;
    }
    var t = ev.target.closest ? ev.target.closest('.dk-tile') : null;
    if (t) { _dkSel = +t.getAttribute('data-i'); renderDeckCfg(); }
  };
}
var _dkSel = 0, _dkTab = 'all';
function openDeckCfg() {
  ensureDeckScreen();
  renderDeckCfg();
  document.getElementById('deckScreen').classList.add('open');
}
function renderDeckCfg() {
  var ds = dkList();
  var own = ds.length - PRECONS.length;
  document.getElementById('dkCount').textContent = '内置 ' + PRECONS.length + ' · 自建 ' + own;
  var view = ds.map(function (d, i) { return { d: d, i: i }; }).filter(function (x) {
    if (_dkTab === 'built') return x.d._own == null;
    if (_dkTab === 'own') return x.d._own != null;
    return true;
  });
  if (view.length && !view.some(function (x) { return x.i === _dkSel; })) _dkSel = view[0].i;
  document.getElementById('dkList').innerHTML = view.map(function (x) {
    var d = x.d, i = x.i, fm = facMeta(d.faction), err = dkErr(d);
    var gate = (typeof GATE !== 'undefined' && GATE[d.faction]) || '';
    var cv = deckCurve(d), mx = Math.max.apply(null, cv.slice(1).concat([1]));
    return '<div class="dk-tile' + (i === _dkSel ? ' sel' : '') + '" data-i="' + i + '">' +
      '<div class="art"' + (gate ? ' style="background-image:url(\'' + gate + '\')"' : '') + '>' +
      '<span class="no">' + deckNo(i) + '</span></div>' +
      '<div class="bd"><div><div class="nm">' + escAttr(d.name) + '</div>' +
      '<div class="cm">' + escAttr(deckCmdNames(d)) + '</div></div>' +
      '<div class="foot"><div class="dk-mini">' + cv.slice(1).map(function (n) {
        return '<i style="height:' + Math.max(2, Math.round(n / mx * 16)) + 'px"></i>';
      }).join('') + '</div>' +
      '<span class="dk-avg">均费 ' + deckAvg(d) + '</span>' +
      '<span class="dk-chip ' + (err ? 'bad' : 'ok') + '" title="' + escAttr(err || '合法') + '">' + (err ? '不合法' : '合法') + '</span>' +
      (d._own != null ? '<span class="dk-chip own">自建</span>' : '') +
      '<div class="dk-ops"><button class="pri" data-act="play">开战</button>' +
      '<button data-act="edit">编辑</button>' +
      (d._own != null ? '<button data-act="del">删除</button>' : '') + '</div></div></div></div>';
  }).join('') || '<div style="font-size:12px;color:#8d8b84;padding:14px">（这里还没有卡组）</div>';
}
function dkMsg(t, ok) {
  var cls = 'msg ' + (ok ? 'ok' : 'bad');
  ['dkMsg', 'dkFootMsg'].forEach(function (id) {
    var m = document.getElementById(id); if (!m) return;
    m.className = cls; m.textContent = t || '';
  });
}
function dkImport() {
  var txt = (document.getElementById('dkJson') || {}).value || '';
  var d;
  try { d = JSON.parse(txt); } catch (e) { dkMsg('JSON 解析失败：' + e.message, false); return; }
  var err = dkErr(d);
  if (err) { dkMsg('不合法：' + err, false); return; }
  var store = dkStore(); store.decks = store.decks || [];
  if (store.decks.some(function (x) { return x.name === d.name; })) {
    dkMsg('同名卡组已存在，已改名后导入', true); d.name = d.name + ' 2';
  }
  store.decks.push({ version: 1, name: d.name, faction: d.faction, commanders: d.commanders.slice(), cards: d.cards.slice(), note: d.note || '' });
  dkSave(store); _dkSel = PRECONS.length + store.decks.length - 1;
  renderDeckCfg(); dkMsg('已导入「' + d.name + '」', true);
}
function dkExport(i) {
  var ds = dkList();
  var d = (i == null) ? ds[_dkSel] : ds[i];
  if (!d) return;
  var out = { version: 1, name: d.name, faction: d.faction, commanders: d.commanders, cards: d.cards };
  var txt = JSON.stringify(out, null, 2);
  var io = document.getElementById('dkIO'); if (io) io.classList.remove('hidden');
  var ta = document.getElementById('dkJson'); if (ta) ta.value = txt;
  try { if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(txt); } catch (e) { }
  dkMsg('已导出「' + d.name + '」到下方文本框（可直接复制）', true);
}
function dkDelete(i) {
  var d = dkList()[i]; if (!d || d._own == null) return;
  var store = dkStore(); store.decks.splice(d._own, 1); dkSave(store);
  if (_dkSel >= dkList().length) _dkSel = dkList().length - 1;
  renderDeckCfg(); dkMsg('已删除', true);
}
function dkPlay(i) {
  var d = dkList()[i == null ? _dkSel : i]; if (!d) return;
  var err = dkErr(d); if (err) { dkMsg('这套不合法，不能开战：' + err, false); return; }
  var pool = PRECONS.filter(function (x) { return x.name !== d.name; });
  var foe = pool.length ? pool[Math.floor(Math.random() * pool.length)] : null;
  document.getElementById('deckScreen').classList.remove('open');
  startMatch(false, { mine: d, foe: foe });
}

/* ==================== 主菜单首页 + 卡牌图鉴（2026-10-16） ==================== */
// ⭐ 2026-10-18 S1：首页「出战卡组」选择条（8 套预组；数据来自 MUF_PRECONS）
// ⭐ 2026-10-19：VS 舞台也要能选"我自建的卡组"（内置 8 套在前，自建追加在后）
function vsDecks() {
  var built = PRECONS.map(function (d) {
    return { name: d.name, faction: d.faction, commanders: d.commanders.slice(), cards: d.cards.slice() };
  });
  var own = (dkStore().decks || []).map(function (d, i) {
    return { name: d.name, faction: d.faction, commanders: (d.commanders || []).slice(), cards: (d.cards || []).slice(), _own: i };
  });
  return built.concat(own);
}
function preconDefault() {
  // 默认挑一套"多统帅"的（统帅不是 3 张同名）——否则第一局看不到双统帅
  for (var i = 0; i < PRECONS.length; i++) {
    var cs = PRECONS[i].commanders || [];
    if (cs.length > 1 && cs[0] !== cs[1]) return i;
  }
  return 0;
}
// ⭐ 2026-10-18 S1b：C 方案「左右对立 VS 舞台」——只选我方，开战后人机从其余 7 套里随机
var FAC_META = {
  SD: { c: '#c8a24a', n: '沙河王座', g: '沙' },
  GD: { c: '#4a86c8', n: '苍穹神域', g: '苍' },
  CB: { c: '#c0554a', n: '赤壁', g: '赤' },
  MZ: { c: '#8f6bc0', n: '镜庭', g: '镜' }
};
var _vsPick = -1;
function facMeta(f) { return FAC_META[f] || { c: '#b9a888', n: f, g: '?' }; }
function deckNo(i) { return ('0' + (i + 1)).slice(-2); }
function deckShort(d) { return String(d.name).split('·').pop().trim(); }
function deckCmdNames(d) {
  var m = {};
  (d.commanders || []).forEach(function (id) { m[id] = (m[id] || 0) + 1; });
  return Object.keys(m).map(function (id) {
    var nm = ((M.CMDR[id] && M.CMDR[id].name) || id).split('·')[0];
    return m[id] > 1 ? nm + ' ×' + m[id] : nm;
  }).join('　');
}
function deckAvg(d) {
  var t = 0, n = 0;
  (d.cards || []).forEach(function (id) { var c = M.CARD[id]; if (c) { t += c.cost; n++; } });
  return n ? (t / n).toFixed(2) : '—';
}
function deckCurve(d) {
  var b = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0];
  (d.cards || []).forEach(function (id) { var c = M.CARD[id]; if (c) b[Math.min(c.cost || 0, 9)]++; });
  return b;
}
/* ⭐ 2026-11-02 乙方案：卡组「性格条」—— 全部从卡表算，不手写
   ⛔ 不要硬编码某套卡组的标签：换卡表/自建卡组必须自动跟着变
   「增益」故意不进词表：`+N` 几乎每张卡都有，测出来的全是噪声，区分不了卡组 */
var VS_MECH = [
  ['锁链', /锁链/], ['火攻', /火攻|燃烧/], ['织镜', /织镜|镜像/], ['亡语', /亡语/],
  ['召唤', /召唤|生成/], ['回复', /恢复|治疗|回复/], ['直伤', /造成\s*\d+\s*点伤害/],
  ['过牌', /抽.{0,4}牌|抓.{0,4}牌/], ['守卫', /守卫/], ['疾步', /疾步/],
  ['反制', /反制|无效/], ['复制', /复制/], ['不屈', /不屈/], ['决斗', /决斗/]
];
function deckTraits(d) {
  var cs = [], i, k;
  for (i = 0; i < (d.cards || []).length; i++) { var c = M.CARD[d.cards[i]]; if (c) cs.push(c); }
  if (!cs.length) return [];
  var sum = 0, unit = 0, hit = {}, tx;
  for (i = 0; i < cs.length; i++) {
    sum += cs[i].cost || 0;
    if (cs[i].type === '单位') unit++;
    tx = (cs[i].effect || '') + ' / ' + (cs[i].keywords || '');
    for (k = 0; k < VS_MECH.length; k++) {
      if (VS_MECH[k][1].test(tx)) hit[VS_MECH[k][0]] = (hit[VS_MECH[k][0]] || 0) + 1;
    }
  }
  var avg = sum / cs.length, up = unit / cs.length * 100;
  var out = [avg < 2.9 ? '抢攻' : (avg <= 3.15 ? '中速' : '后期')];
  out.push(up >= 70 ? '单位流' : (up >= 55 ? '混编' : '法术流'));
  var top = null;
  for (k in hit) if (!top || hit[k] > hit[top]) top = k;
  if (top && hit[top] >= 3) out.push(top + ' ×' + hit[top]);   // 低于 3 张不算"性格"，宁缺勿假
  var uq = {};
  (d.commanders || []).forEach(function (id) { uq[id] = 1; });
  var n = Object.keys(uq).length;
  out.push(n <= 1 ? '单统帅' : (n === 2 ? '双统帅' : '三统帅'));
  return out;
}
function vsIdx() {
  var i = _vsPick, n = vsDecks().length;
  if (!(i >= 0 && i < n)) i = 0;
  return i;
}
/* 阵营色在深底上太暗，分组标题需要提亮一档（t=0.42 差不多是"同色系浅版"） */
function vsTint(hex, t) {
  var m = /^#?([0-9a-f]{6})$/i.exec(String(hex || ''));
  if (!m) return hex;
  var n = parseInt(m[1], 16);
  function f(v) { return Math.round(v + (255 - v) * t); }
  return 'rgb(' + f(n >> 16) + ',' + f((n >> 8) & 255) + ',' + f(n & 255) + ')';
}
function ensureVsScreen() {
  if (document.getElementById('vsScreen')) return;
  var st = document.createElement('style'); st.id = 'mufVsCss';
  st.textContent =
    '.vs-screen{display:none;position:fixed;inset:0;z-index:300;color:#e9e3d6;opacity:1;pointer-events:auto;'
    + 'flex-direction:column;align-items:center;justify-content:center;padding:24px 20px 40px;overflow:auto;'
    + 'background:radial-gradient(1000px 640px at 50% 34%,#191510 0%,#0c0b09 58%,#060508 100%)}'
    + '.vs-screen.open{display:flex}'
    + '.vs-screen::before{content:"";position:fixed;inset:0;pointer-events:none;z-index:0;'
    + 'background:radial-gradient(520px 420px at 30% 42%,rgba(224,179,76,.11),transparent 70%),'
    + 'radial-gradient(520px 420px at 70% 42%,rgba(92,174,128,.10),transparent 70%)}'
    + '.vs-plaque{display:flex;align-items:center;gap:18px;position:relative;z-index:2}'
    + '.vs-plaque .ln{width:92px;height:1px;background:linear-gradient(90deg,transparent,rgba(224,179,76,.6))}'
    + '.vs-plaque .ln.r{transform:scaleX(-1)}'
    + '.vs-plaque h2{font-family:var(--serif,Georgia,serif);font-size:28px;font-weight:400;letter-spacing:.42em;'
    + 'text-indent:.42em;color:#f0d69a;margin:0;text-shadow:0 6px 26px rgba(224,179,76,.18)}'
    + '.vs-sub{margin:11px 0 20px;font-size:12px;letter-spacing:.18em;color:#9a9080;position:relative;z-index:2}'
    + '.vs-sub b{color:#c3b795;font-weight:400}'
    + '.vs-stage{display:grid;grid-template-columns:344px 120px 344px;align-items:stretch;perspective:1200px;position:relative;z-index:2}'
    + '.vs-card{position:relative;border-radius:14px;overflow:hidden;background:#141210;border:1px solid rgba(224,179,76,.3);'
    + 'box-shadow:0 30px 70px #000b,0 0 0 1px rgba(224,179,76,.06),0 0 60px var(--glow,transparent)}'
    + '.vs-mine{width:344px;height:446px;display:flex;flex-direction:column;transform-origin:50% 50%}'
    + '.vs-mine.flip{animation:vsFlip .52s cubic-bezier(.4,.1,.2,1)}'
    + '@keyframes vsFlip{0%{transform:rotateY(0)}48%{transform:rotateY(88deg)}100%{transform:rotateY(0)}}'
    + '.vs-card .vbg{position:relative;flex:0 0 208px;height:208px;background-size:cover;background-position:center 16%;'
    + 'filter:saturate(.95) brightness(.98)}'
    + '.vs-card .vbg::after{content:"";position:absolute;inset:0;'
    + 'background:linear-gradient(180deg,rgba(8,7,5,.12) 0%,rgba(9,8,6,.42) 62%,#15120f 100%)}'
    + '.vs-mine .vbody{position:relative;z-index:1;flex:1;display:flex;flex-direction:column;padding:12px 18px 16px;'
    + 'background:linear-gradient(180deg,#15120f,#0e0c0a)}'
    + '.vs-card .no{font-family:var(--serif,Georgia,serif);font-size:50px;line-height:.9;color:var(--fac,#e0b34c);'
    + 'letter-spacing:.04em;margin-top:-8px;text-shadow:0 6px 26px rgba(0,0,0,.7)}'
    + '.vs-card .fac{display:flex;align-items:center;gap:7px;font-size:11.5px;letter-spacing:.22em;color:#a49a86;margin-top:6px}'
    + '.vs-card .fac .dot{width:4px;height:4px;border-radius:50%;background:var(--fac,#e0b34c)}'
    + '.vs-card .nm{font-family:var(--serif,Georgia,serif);font-size:24px;letter-spacing:.06em;color:#f4ecdb;margin:7px 0 0}'
    + '.vs-card .cmdrow{display:flex;gap:6px;margin-top:9px}'
    + '.vs-card .cmdrow i{display:block;width:36px;height:36px;border-radius:6px;background-size:cover;background-position:center 12%;'
    + 'border:1px solid rgba(224,179,76,.5);box-shadow:0 4px 12px #000a}'
    + '.vs-card .chips{display:flex;gap:6px;flex-wrap:wrap;margin-top:9px}'
    + '.vs-card .chips span{font-size:10.5px;letter-spacing:.12em;padding:3px 8px;border-radius:99px;color:#cfc4ac;'
    + 'border:1px solid rgba(224,179,76,.28);background:rgba(224,179,76,.06)}'
    + '.vs-card .foot{margin-top:auto;padding-top:10px;display:flex;align-items:flex-end;justify-content:space-between;gap:10px}'
    + '.vs-card .avg{font-size:11.5px;letter-spacing:.1em;color:#8f8674}'
    + '.vs-curve{display:flex;align-items:flex-end;gap:3px;height:28px;border-bottom:1px solid rgba(224,179,76,.16);padding-bottom:1px}'
    + '.vs-curve i{display:block;width:7px;border-radius:1px 1px 0 0;background:var(--fac,#e0b34c);opacity:.72}'
    + '.vs-vs{display:flex;align-items:center;justify-content:center;position:relative}'
    + '.vs-vs .ring{width:84px;height:84px;border-radius:50%;display:flex;align-items:center;justify-content:center;'
    + 'font-family:var(--serif,Georgia,serif);font-size:23px;letter-spacing:.06em;color:#f0d69a;'
    + 'border:1px solid rgba(224,179,76,.5);background:radial-gradient(circle,rgba(224,179,76,.14),transparent 72%);'
    + 'box-shadow:0 0 0 9px rgba(224,179,76,.045),0 0 0 10px rgba(224,179,76,.12)}'
    /* ⭐ 2026-11-20 B5：VS 圆环发光增强 + 缓慢呼吸（降级模式关动画）。纯 CSS */
    + '.vs-vs .ring{box-shadow:0 0 0 9px rgba(224,179,76,.06),0 0 0 10px rgba(224,179,76,.22),0 0 34px rgba(224,179,76,.35);animation:vsPulse 3.6s ease-in-out infinite}'
    + '@keyframes vsPulse{0%,100%{box-shadow:0 0 0 9px rgba(224,179,76,.06),0 0 0 10px rgba(224,179,76,.22),0 0 26px rgba(224,179,76,.28)}'
    + '50%{box-shadow:0 0 0 9px rgba(224,179,76,.09),0 0 0 10px rgba(224,179,76,.34),0 0 44px rgba(224,179,76,.5)}}'
    + '@media(prefers-reduced-motion:reduce){.vs-vs .ring{animation:none}}'
    + '.vs-vs::before,.vs-vs::after{content:"";position:absolute;top:50%;width:56px;height:1px;'
    + 'background:linear-gradient(90deg,transparent,rgba(224,179,76,.55))}'
    + '.vs-vs::before{left:-4px}.vs-vs::after{right:-4px;transform:scaleX(-1)}'
    + '.vs-card.sealed{width:344px;height:446px;display:flex;flex-direction:column;align-items:center;justify-content:center;'
    + 'text-align:center;border-color:rgba(120,180,150,.22);'
    + 'background:repeating-linear-gradient(45deg,rgba(224,179,76,.045) 0 7px,transparent 7px 14px),'
    + 'radial-gradient(circle at 50% 38%,rgba(58,104,80,.34),#101310 68%)}'
    + '.vs-card.sealed::before{content:"";position:absolute;inset:8px;border-radius:9px;border:1px solid rgba(120,180,150,.14)}'
    + '.vs-card.sealed::after{content:"";position:absolute;inset:0;border-radius:inherit;pointer-events:none;'
    + 'box-shadow:inset 0 0 52px rgba(92,174,128,.10);animation:vsBreathe 3.8s ease-in-out infinite}'
    + '@keyframes vsBreathe{0%,100%{opacity:.3}50%{opacity:1}}'
    + '.vs-card.sealed .qm{font-family:var(--serif,Georgia,serif);font-size:86px;color:#5cae80;opacity:.85;'
    + 'text-shadow:0 0 34px rgba(92,174,128,.28);line-height:1}'
    + '.vs-card.sealed .lb{font-size:13px;letter-spacing:.18em;color:#7fbf9a;margin-top:14px}'
    + '.vs-card.sealed .sub{font-size:11px;opacity:.55;margin-top:7px;line-height:1.9}'
    + '.vs-groups{display:flex;gap:24px;margin-top:26px;position:relative;z-index:2;align-items:flex-end;'
    + 'max-width:100%;overflow-x:auto;padding:2px 2px 10px}'
    + '.vs-group{display:flex;flex-direction:column;gap:7px;position:relative}'
    + '.vs-group::before{content:"";position:absolute;left:0;right:0;top:-10px;height:1px;'
    + 'background:linear-gradient(90deg,transparent,currentColor,transparent);opacity:.42}'
    + '.vs-group .gh{display:flex;align-items:center;justify-content:center;gap:7px;font-size:10.5px;'
    + 'letter-spacing:.2em;color:var(--gl,currentColor);opacity:1;text-shadow:0 1px 8px rgba(0,0,0,.9)}'
    + '.vs-group .gh i{width:5px;height:5px;border-radius:50%;background:currentColor;display:block}'
    + '.vs-group .row{display:flex;gap:9px}'
    + '.vs-tile{flex:0 0 auto;width:112px;height:124px;background:#171511;border:1px solid #332e26;border-radius:10px;'
    + 'color:#cfc7b6;cursor:pointer;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;'
    + 'padding:6px 4px;position:relative;transition:transform .16s,border-color .16s,box-shadow .16s}'
    + '.vs-tile .fg{position:absolute;right:6px;top:6px;font-size:9.5px;letter-spacing:.1em;color:var(--fac,#e0b34c);opacity:.9}'
    + '.vs-tile .ava{display:block;width:62px;height:72px;border-radius:5px;background-size:cover;background-position:center 12%;'
    + 'border:1px solid rgba(224,179,76,.3);opacity:.86;transition:.16s}'
    + '.vs-tile .tn{font-family:var(--serif,Georgia,serif);font-size:17px;line-height:1.2;color:#e0b34c;letter-spacing:.06em}'
    + '.vs-tile .tt{font-size:10.5px;line-height:1.2;color:#9c927f;max-width:96px;overflow:hidden;white-space:nowrap;text-overflow:ellipsis}'
    + '.vs-tile:hover{border-color:#6b6152;transform:translateY(-3px)}'
    + '.vs-tile:hover .ava{opacity:1}'
    + '.vs-tile.sel{border-color:#e0b34c;box-shadow:0 0 0 1px #e0b34c,0 12px 28px rgba(224,179,76,.18);transform:translateY(-5px)}'
    + '.vs-tile.sel .ava{opacity:1;border-color:#f0d69a}'
    + '.vs-tile.sel::after{content:"";position:absolute;left:50%;bottom:-7px;transform:translateX(-50%);'
    + 'border-left:5px solid transparent;border-right:5px solid transparent;border-top:6px solid #e0b34c}'
    + '.vs-foot{display:flex;align-items:center;gap:26px;margin-top:26px;position:relative;z-index:2}'
    + '.vs-btn{font-family:inherit;font-size:12.5px;letter-spacing:.16em;cursor:pointer;background:transparent;'
    + 'color:#9a907a;border:0;border-bottom:1px solid transparent;padding:10px 6px;transition:.16s}'
    + '.vs-btn:hover{color:#f4ecdb;border-bottom-color:rgba(224,179,76,.5)}'
    + '.vs-btn.go{min-width:196px;height:48px;padding:0 22px;border-radius:9px;font-size:14px;letter-spacing:.2em;'
    + 'background:linear-gradient(180deg,#f2d99f,#d7a53e);border:1px solid #f0d69a;color:#241a05;'
    + 'box-shadow:0 12px 30px rgba(224,179,76,.2);display:inline-flex;align-items:center;justify-content:center;gap:10px}'
    + '.vs-btn.go::after{content:"▸";font-size:15px;opacity:.85}'
    + '.vs-btn.go:hover{background:linear-gradient(180deg,#ffe6b2,#e2af47);color:#241a05}'
    + '@media(max-height:820px){.vs-mine,.vs-card.sealed{height:392px}.vs-mine .vbg{flex-basis:170px;height:170px}'
    + '.vs-card .no{font-size:42px}.vs-card .nm{font-size:21px}.vs-tile{width:104px;height:112px}'
    + '.vs-tile .ava{width:56px;height:64px}.vs-groups{margin-top:16px}.vs-sub{margin:8px 0 14px}'
    + '.vs-plaque h2{font-size:24px}.vs-foot{margin-top:16px}}'
    + '@media(max-width:1180px){.vs-stage{grid-template-columns:300px 100px 300px}'
    + '.vs-mine{width:300px}.vs-card.sealed{width:300px}}'
    + '@media(max-width:900px){.vs-stage{grid-template-columns:1fr}.vs-vs{display:none}'
    + '.vs-mine,.vs-card.sealed{width:100%;height:auto;min-height:280px}}';
  document.head.appendChild(st);
  var el = document.createElement('div');
  el.id = 'vsScreen'; el.className = 'vs-screen';   // ⛔ 不要加 fscreen：它默认 opacity:0 + pointer-events:none，会"打开了但看不见" 
  el.innerHTML =
    '<div class="vs-plaque"><i class="ln"></i><h2>选择出战卡组</h2><i class="ln r"></i></div>'
    + '<p class="vs-sub" id="vsSub"></p>'
    + '<div class="vs-stage">'
    + '  <div class="vs-card vs-mine" id="vsMine"><div class="vbg" id="vsBg"></div>'
    + '    <div class="vbody">'
    + '      <div class="no" id="vsNum">01</div>'
    + '      <div class="fac"><span id="vsFac">沙河王座</span><i class="dot"></i><span id="vsCnt">33 张</span></div>'
    + '      <div class="nm" id="vsName">—</div>'
    + '      <div class="cmdrow" id="vsCmdRow"></div>'
    + '      <div class="chips" id="vsChips"></div>'
    + '      <div class="foot"><div class="avg" id="vsAvg">均费 —</div><div class="vs-curve" id="vsCurve"></div></div>'
    + '    </div></div>'
    + '  <div class="vs-vs"><span class="ring">VS</span></div>'
    + '  <div class="vs-card sealed"><div class="qm">?</div><div class="lb">人机 · 随机</div>'
    + '    <div class="sub">开战后揭晓<br>可能是任意一套</div></div>'
    + '</div>'
    + '<div class="vs-groups" id="vsTiles"></div>'
    + '<div class="vs-foot"><button class="vs-btn" id="vsBack">返回</button>'
    + '  <button class="vs-btn go" id="vsGo">开始对战</button></div>';
  document.body.appendChild(el);
  document.getElementById('vsBack').onclick = closeVsPick;
  document.getElementById('vsGo').onclick = vsConfirm;
  document.getElementById('vsTiles').onclick = function (ev) {
    var b = ev.target && ev.target.closest ? ev.target.closest('.vs-tile') : null;
    if (!b) return;
    vsSelect(+b.getAttribute('data-i'));
  };
}
/* ⭐ 2026-10-28 三教程：教程选择层 —— 自由选择 + 首次推荐（basics 角标） */
function tutDoneMap() {
  try { return JSON.parse(localStorage.getItem('muf_tut_done') || '{}'); } catch (e) { return {}; }
}
function ensureTutSelect() {
  if (document.getElementById('tutSelect')) return;
  var el = document.createElement('div');
  el.id = 'tutSelect'; el.className = 'tut-sel';
  el.innerHTML = '<div class="ts-head"><h2>新手教程</h2><p>自由选择——推荐按顺序进行</p></div>'
    + '<div class="ts-cards" id="tsCards"></div>'
    + '<div class="ts-foot"><button class="ts-btn" id="tsBack">返回</button></div>';
  document.body.appendChild(el);
  document.getElementById('tsBack').onclick = function () { el.classList.remove('open'); };
  el.addEventListener('click', function (ev) {
    var card = ev.target && ev.target.closest ? ev.target.closest('.ts-card') : null;
    if (!card) return;
    var pid = card.getAttribute('data-pack');
    var pack = TUT_PACKS[pid];
    if (!pack || !pack.goals) { toast('这个教程还在制作中', 2400); return; }
    el.classList.remove('open');
    startTutorial(pid);
  });
  var st = document.createElement('style');
  st.textContent = ''
    + '.tut-sel{position:fixed;inset:0;z-index:60;display:none;align-items:center;justify-content:center;'
    + 'background:radial-gradient(circle at 50% 30%,rgba(30,24,14,.88),rgba(5,4,2,.94))}'
    + '.tut-sel.open{display:flex}'
    + '.ts-head{text-align:center;margin-bottom:18px}'
    + '.ts-head h2{font-family:var(--serif,Georgia,serif);font-size:30px;letter-spacing:.24em;color:#f3cd7e;margin:0 0 6px}'
    + '.ts-head p{font:13px/1 var(--ui,sans-serif);color:#9a907a;margin:0;letter-spacing:.14em}'
    + '.ts-cards{display:flex;gap:16px}'
    + '.ts-card{width:196px;padding:16px 14px 14px;border-radius:12px;cursor:pointer;text-align:center;'
    + 'background:linear-gradient(180deg,rgba(24,19,11,.95),rgba(12,9,5,.95));border:1.5px solid rgba(224,179,76,.4);'
    + 'transition:transform .16s ease,border-color .16s ease;position:relative}'
    + '.ts-card:hover{transform:translateY(-4px);border-color:rgba(240,214,154,.85)}'
    + '.ts-card .t-ava{width:104px;height:104px;margin:0 auto 10px;border-radius:10px;background-size:cover;'
    + 'background-position:center 14%;border:1.5px solid rgba(224,179,76,.5);box-shadow:0 10px 26px #000b}'
    + '.ts-card .t-nm{font-family:var(--serif,Georgia,serif);font-size:19px;letter-spacing:.14em;color:#f0dcae}'
    + '.ts-card .t-sub{font:12px/1.5 var(--ui,sans-serif);color:#9a907a;margin-top:5px}'
    + '.ts-card .t-done{display:inline-block;margin-top:9px;font:500 11px/1 var(--ui,sans-serif);letter-spacing:.12em;'
    + 'color:#b9d489;border:1px solid rgba(185,212,137,.5);border-radius:99px;padding:4px 12px}'
    + '.ts-card .t-todo{display:inline-block;margin-top:9px;font:500 11px/1 var(--ui,sans-serif);letter-spacing:.12em;'
    + 'color:#9a907a;border:1px solid rgba(154,144,122,.35);border-radius:99px;padding:4px 12px}'
    + '.ts-card .t-rec{position:absolute;top:-11px;left:50%;transform:translateX(-50%);font:500 11px/1 var(--ui,sans-serif);'
    + 'letter-spacing:.14em;padding:5px 12px;border-radius:99px;background:#e0b34c;color:#241a05;white-space:nowrap}'
    + '.ts-card.soon{opacity:.55;cursor:default}'
    + '.ts-card.soon:hover{transform:none;border-color:rgba(224,179,76,.4)}'
    + '.ts-foot{text-align:center;margin-top:20px}'
    + '.ts-btn{font:500 13px/1 var(--ui,sans-serif);letter-spacing:.12em;padding:10px 30px;border-radius:8px;'
    + 'background:transparent;color:#cfc7b6;border:1px solid #4a4339;cursor:pointer}'
    + '.ts-btn:hover{border-color:#8b7f68;color:#f2ead9}';
  document.head.appendChild(st);
}
function openTutSelect() {
  ensureTutSelect();
  var done = tutDoneMap();
  var first = Object.keys(done).length === 0;                   // 首次：无任何完成记录
  var order = [['basics', '从这开始'], ['ascend', ''], ['armory', '']];
  document.getElementById('tsCards').innerHTML = order.map(function (o) {
    var pk = TUT_PACKS[o[0]], isDone = !!done[pk.id], ready = !!pk.goals;
    var rec = (first && o[1] && !isDone) ? '<span class="t-rec">' + o[1] + '</span>' : '';
    var badge = isDone ? '<span class="t-done">✓ 已受训</span>' : '<span class="t-todo">' + (ready ? '未开始' : '制作中') + '</span>';
    return '<div class="ts-card' + (ready ? '' : ' soon') + '" data-pack="' + pk.id + '">'
      + rec + '<div class="t-ava" style="' + cmdFace(pk.face) + '"></div>'
      + '<div class="t-nm">' + pk.name + '</div><div class="t-sub">' + pk.sub + '</div>'
      + badge + '</div>';
  }).join('');
  document.getElementById('tutSelect').classList.add('open');
}
function openVsPick() {
  if (!vsDecks().length) { startMatch(); return; }
  ensureVsScreen();
  var saved = null; try { saved = localStorage.getItem('muf_precon'); } catch (e) { }
  _vsPick = (saved != null && +saved >= 0 && +saved < vsDecks().length) ? +saved : preconDefault();
  document.getElementById('vsScreen').classList.add('open');   // ⭐ 先 open 再 render：faceCrop 要读真实框尺寸
  vsRender();
}
function closeVsPick() { var el = document.getElementById('vsScreen'); if (el) el.classList.remove('open'); }
function vsSelect(i) {
  var moved = (i !== vsIdx());
  _vsPick = i;
  try { localStorage.setItem('muf_precon', String(i)); } catch (e) { }
  vsRender();
  if (moved) vsFlipCard();          // 只有真换了卡组才翻，点同一张不翻（否则像卡了）
}
/* ⭐ 2026-11-02：切卡组 3D 翻牌（transform，不用 filter —— filter 会掉帧且触发重绘整层） */
function vsFlipCard() {
  var el = document.getElementById('vsMine');
  if (!el) return;
  el.classList.remove('flip');
  void el.offsetWidth;              // 强制回流：同一个类名才能重放动画
  el.classList.add('flip');
  el.addEventListener('animationend', function h() {
    el.classList.remove('flip');
    el.removeEventListener('animationend', h);
  });
}
function vsRandomFoe() {
  // 人机只从内置 8 套里抽（自建卡组是"我方"的）
  var mine = vsIdx(), pool = PRECONS.filter(function (_, i) { return i !== mine; });
  if (!pool.length) return null;
  return pool[Math.floor(Math.random() * pool.length)];
}
function vsRender() {
  var ALL = vsDecks();
  if (!ALL.length) return;
  var i = vsIdx(), d = ALL[i], fm = facMeta(d.faction);
  var card = document.getElementById('vsMine');
  if (!card) return;
  card.style.setProperty('--fac', fm.c);
  document.getElementById('vsNum').textContent = deckNo(i);
  document.getElementById('vsFac').textContent = fm.n;
  document.getElementById('vsName').textContent = deckShort(d);
  document.getElementById('vsCnt').textContent =
    ((d.cards || []).length + (d.commanders || []).length) + ' 张';
  document.getElementById('vsAvg').textContent = '均费 ' + deckAvg(d);
  var sub = document.getElementById('vsSub');
  if (sub) {
    sub.innerHTML = '共 <b>' + ALL.length + '</b> 套可选　·　人机从其余预组中随机应战';
  }
  // 性格条
  var chips = document.getElementById('vsChips');
  if (chips) {
    chips.innerHTML = deckTraits(d).map(function (t) {
      return '<span>' + escAttr(t) + '</span>';
    }).join('');
  }
  // ⭐ 2026-10-28 方案 A：大卡背景 = 主统帅 Lv1 立绘（压暗），自建卡组退回城邦门楼图
  var bgEl = document.getElementById('vsBg');
  var prim = (d.commanders && d.commanders[0] && ART[d.commanders[0]]) ? d.commanders[0] : null;
  if (bgEl) {
    if (prim) {
      // ⭐ 2026-11-06：按横幅**真实尺寸**把头顶压在 20% 高度处（旧版套方形头像公式 ⇒ 4/8 套切头）
      var br0 = bgEl.getBoundingClientRect();
      var bw = Math.round(br0.width) || 342, bh = Math.round(br0.height) || 208;
      var fy0 = (typeof CMD_FY !== 'undefined' && CMD_FY[prim] != null) ? CMD_FY[prim] : 52;
      bgEl.style.cssText = faceCrop(cmdArt(prim, 1), bw, bh, fy0, 0.2);
    } else {
      bgEl.style.cssText = 'background-image:url(\'' + deckGateBg(d) + '\');background-size:cover;background-position:center';
    }
  }
  // 统帅头像行（去重，最多 3 个）
  var row = document.getElementById('vsCmdRow');
  if (row) {
    var seen = {}, faces = '';
    ((d.commanders || [])).forEach(function (cid) {
      if (seen[cid] || !ART[cid]) return;
      seen[cid] = 1;
      // ⭐ 2026-11-06：头像框 1:1 + 拉近 2.2 倍取脸（旧版 36×42 的 cover 实际显示的是"整个人"）
      var fy1 = (typeof CMD_FY !== 'undefined' && CMD_FY[cid] != null) ? CMD_FY[cid] : 52;
      faces += '<i style="' + faceCrop(cmdArt(cid, 1), 36, 36, fy1, 0.18, 2.2) + '" title="'
        + escAttr((M.CMDR[cid] && M.CMDR[cid].name) || cid) + '"></i>';
    });
    row.innerHTML = faces;
  }
  var cv = deckCurve(d).slice(1), mx = Math.max.apply(null, cv) || 1;
  document.getElementById('vsCurve').innerHTML = cv.map(function (n, k) {
    return '<i style="height:' + Math.max(3, Math.round(n / mx * 28)) + 'px" title="' + (k + 1) + ' 费 ' + n + ' 张"></i>';
  }).join('');
  // 卡组列表：按阵营分组（自建单独一组），组色 = 阵营色
  var order = [], gmap = {};
  ALL.forEach(function (x, k) {
    var key = (x._own != null) ? 'OWN' : x.faction;
    if (!gmap[key]) { gmap[key] = { key: key, list: [] }; order.push(gmap[key]); }
    gmap[key].list.push(k);
  });
  document.getElementById('vsTiles').innerHTML = order.map(function (g) {
    var gf = g.key === 'OWN' ? { c: '#b9a888', n: '自建', g: '＋' } : facMeta(g.key);
    var tiles = g.list.map(function (k) {
      var x = ALL[k];
      var ava = (x.commanders && x.commanders[0] && ART[x.commanders[0]])
        ? '<span class="ava" style="' + cmdFace(x.commanders[0]) + '"></span>'
        : '<span class="ava" style="' + 'background-image:url(\'' + deckGateBg(x) + '\');background-size:cover;background-position:center' + '"></span>';
      return '<button class="vs-tile' + (k === i ? ' sel' : '') + '" data-i="' + k + '"'
        + ' style="--fac:' + gf.c + '" title="' + escAttr(String(x.name)) + '">'
        + '<span class="fg">' + gf.g + '</span>'
        + ava
        + '<span class="tn">' + deckNo(k) + '</span>'
        + '<span class="tt">' + deckShort(x) + '</span></button>';
    }).join('');
    return '<div class="vs-group" data-g="' + escAttr(g.key) + '" style="color:' + gf.c
      + ';--gl:' + vsTint(gf.c, .42) + '">'
      + '<div class="gh"><i></i>' + gf.n + '</div>'
      + '<div class="row">' + tiles + '</div></div>';
  }).join('');
}
function vsConfirm() {
  var mine = vsDecks()[vsIdx()] || null, foe = vsRandomFoe();
  if (mine && mine._own != null) {
    var err = dkErr(mine);
    if (err) { toast('这套自建卡组不合法：' + err, 3200); return; }
  }
  closeVsPick();
  startMatch(false, { mine: mine, foe: foe });
}
/* ==================== 内容总览（原卡牌图鉴 · 2026-10-19 升级） ==================== */
var DEX_TABS = [['rules', '规则入门'], ['kw', '关键词'], ['arm', '军备'], ['pool', '全卡池'], ['journey', '征途专属']];
var DEX_RULES = [
  { g: '场上与资源', items: [
    { i: '🏛', t: '城邦血量', x: '沙河 28 / 苍穹 22 / 赤壁 25 / 镜庭 25。一方城邦血量归零 → 对方获胜。', s: '§9' },
    { i: '⛺', t: '军营 7 格 · 战场 5 格', x: '单位都在军营待命；宣布进攻后才摆上战场，格挡者同样要上阵（站到来袭者的轨位上）。', s: '§5.1 / §7.1' },
    { i: '⚡', t: '能量', x: '每回合能量上限 +1（第 1 回合 1 点，第 10 回合起封顶 10）并回满；未用完的 1:1 转入军备值（上限 3）。', s: 'B3 / E4' },
    { i: '📚', t: '牌库 33 张', x: '3 统帅 + 30 常规混洗；起手 4 张。第 1 回合开始时可从牌库里选 1 位统帅直接入手（替代当回合抽牌，其余留在牌库）。牌库抽空、无法抽牌 → 判负。', s: '§5.3 / §9' },
    { i: '🧱', t: '卡组构筑', x: '33 张 = 3 张统帅 + 30 张常规单位/法术；一副牌最多 2 个阵营。构筑规则见《构筑规则表》。', s: '§3 / §3.4' }
  ]},
  { g: '回合时序（四段）', items: [
    { i: '🌅', t: '回合开始（B1–B3）', x: '结算「回合开始时」效果与上一回合登记的延迟效果 → 双方各抽 1 张 → 能量上限 +1 并回满。', s: '§5.2' },
    { i: '⚔', t: '行动环节', x: '双方轮流各做一个行动段：**慢速每段最多 1 张**（需栈空且非战斗）；快速与瞬发可连打多张；**三档法术都不交权，只有点「过牌」才把机会交给对手**。摆人与打牌可任意交替。', s: '§5.2' },
    { i: '🌙', t: '回合结束（E1–E5）', x: '回合结束效果 → 其他回合末效果 → 「本回合」效果过期 → 未用完能量 1:1 转入军备值（上限 3）→ 攻击令牌无条件交给对方。', s: '§5.2' },
    { i: '🔑', t: '令牌与优先权', x: '同时持令牌者有行动优先权。<strong>三档法术打出都不交权</strong>（2026-10-28 裁决）：常规行动回合与防守方响应窗口同样成立；慢速每段最多 1 张，快速／瞬发可连打多张；过牌才交权。', s: '§5.1 / 10-28' }
  ]},
  { g: '一次进攻的流程', items: [
    { i: '🚩', t: '宣布进攻', x: '按「宣布进攻」只是宣告，还没摆人；随后防守方先获得一个行动窗口（可打单位 / 法术，或过牌）。', s: '§7.1' },
    { i: '🧍', t: '摆人出击', x: '进攻方把单位摆上战场（可同时打瞬发 / 快速法术）；确认进攻 → 「攻击时」技能进入法术栈。', s: '§7.1' },
    { i: '🧱', t: '分配格挡', x: '防守方摆格挡（可同时打瞬发 / 快速）；确认防守 = 一次过牌。若防守方全程无动作（未摆格挡且未打牌）→ 直接结算，跳过收尾（2026-10-19 裁决）。', s: '§7.1' },
    { i: '💥', t: '结算与收尾', x: '回到进攻方：可追加法术或过牌；连续两次过牌 → 先结算法术栈、再结算战斗。未格挡的伤害 = 攻击力打城邦。', s: '§7.1' },
    { i: '📜', t: '进攻流程（七步）', x: '宣布进攻 → 防守方行动 → 摆人出击 → 确认进攻（技能入栈）→ 分配格挡 → 确认防守（这一次确认本身就等于过牌）→ 进攻方窗口（追加法术或过牌 → 结算）。', s: '§7.1' }
  ]},
  { g: '战斗细则', items: [
    { i: '🛡', t: '格挡失效', x: '在战斗伤害那一步被打死的格挡者不算「失效」，伤害照样按原格挡结算；但**结算前被法术／技能移除**就算失效、攻击直接冲城（MUF 与 LoR 的关键差异）。', s: '§7.7' },
    { i: '✨', t: '完美格挡', x: '格挡者存活且所有来袭都被挡下 → **城邦不掉血**；战报记一条「完美格挡」。**没有额外奖励**（城邦无被动）。', s: '§7.8' },
    { i: '0️⃣', t: '0 攻击力单位', x: '0 攻单位可以摆上场，但打城邦不造成伤害，也不会反向治疗。', s: '§7.9' },
    { i: '🏹', t: '城邦伤害公式', x: '未格挡伤害 = 攻击力打城邦；无双的溢出伤害也作用于城邦。城邦伤害统一走 damageCity()。', s: '§7.4' },
    { i: '⏱', t: '法术栈结算', x: '法术入栈后，双方各过一次牌（连续两次过牌）才结算；同批次技能按结算顺序入栈。', s: '§7.3·补' }
  ]},
  { g: '卡牌类型与属性', items: [
    { i: '🧙', t: '统帅', x: '单位牌，等级在 u.level；同名再打出 = 升级（最高 Lv3），异名作为新单位上场。升到 Lv3 解锁专属能力。', s: '§4.1 / §6' },
    { i: '⚔', t: '单位属性', x: '攻击力 / 生命值 / 费用是三个基础数值；「最强 / 最弱」按 攻击力→生命值→费用 排序。', s: '§4.2.1' },
    { i: '💫', t: '法术三速', x: '**慢速**：每个行动段最多 1 张，且需栈空 + 非战斗。**快速／瞬发**：打出不算一次行动，可继续连打其他快速／瞬发法术，直到你点「过牌」。**三档都不交权**。', s: '§4.3' },
    { i: '⚙', t: '军备值', x: '回合末未用完能量 1:1 转入（上限 3），只能买本城邦的选项牌；每档每回合限 1 次，用后不进弃牌堆。', s: '§6.2' },
    { i: '🗑', t: '离场去向', x: '单位阵亡 → 其牌进弃牌堆（统帅同口径，打出时不进）；军营满被替换 → 撕卡；召唤物不离场入堆。弃牌堆内容不可查看。', s: '§3.2.1' }
  ]},
  { g: '机制速查', items: [
    { i: '🔗', t: '锁链', x: '带锁链的单位受到任何对单位的法术伤害（含多目标 AOE）时，所有其他带锁链的单位受到等额伤害，随后锁链全部解除。锁链不带归属——我方单位也会被对手挂上、一起参与扩散；只有打城邦不触发。', s: '术语表 §五' },
    { i: '💠', t: '法术护盾', x: '挡法术伤害（含技能伤害、亡语伤害）与减益效果（含锁链）；不挡进攻与格挡伤害。可叠加，每次抵挡消耗一层；卡面明写「无视法术护盾」才穿透。', s: '§8.3' },
    { i: '⚔', t: '决斗', x: '带【决斗】的攻击者上阵后，可指定一个敌方单位（军营或战场均可）强制来格挡自己。', s: '§8.4' },
    { i: '🏃', t: '未格挡与先制', x: '未格挡的伤害 = 攻击力打城邦；带疾步的单位在先制段先打，先手打死格挡者不吃反击。', s: '§7.3 / §8.1' },
    { i: '👑', t: '统帅与升级', x: '同名统帅在场时再打出同名牌 = 升级（不占新格位），异名统帅则作为新单位上场；升级条件见统帅详情，最高 3 级。统帅牌与常规单位同一口径——打出时留在场上，阵亡后才进弃牌堆。', s: '§6' }
  ]}
];
var DEX_KW = {
  common: [
    { n: '疾步', def: '在**本条轨**内，若对方格挡单位没有疾步，你先结算攻击、再承受反击；先手打死格挡者就不吃反击。格挡单位带疾步也同样先打。每个单位每场战斗只打一次。', src: '§8.1' },
    { n: '不屈', def: '受到任何伤害都不会直接死亡，至少保留 1 点血量；触发后此词条移除（一次性）。护盾先结算——护盾完全免伤时不屈不触发。', src: '§8.2' },
    { n: '法术护盾', def: '挡法术伤害（含技能伤害、亡语伤害）与减益效果（含锁链）；不挡进攻与格挡伤害。可叠加，每次抵挡消耗一层；只有卡面明写「无视法术护盾」才穿透。', src: '§8.3' },
    { n: '决斗', def: '进攻阶段可指定对方一名单位（军营或战场均可）来格挡自己，由你决定谁挡谁。', src: '§8.4' },
    { n: '无双', def: '攻击时对敌方单位造成的溢出伤害（攻击力 − 格挡者当前血量，>0 的部分）作用于敌方城邦。', src: '术语表 §三' },
    { n: '无法行动', def: '此牌不能进攻，也不能格挡（只能占据格子）。', src: '术语表 §三' },
    { n: '无法进攻', def: '此牌不能主动出击，但仍可格挡（与【无法行动】的区别：后者连格挡也不行）。', src: '术语表 §三' },
    /* ⭐ 2026-11-29：基石从「阵营关键词」挪到「通用」——
     *   它虽然由沙河军备 Ⅰ 档「奠基之石」引入，但征途敌方单位「镇石」也在用，
     *   是**跨城邦的记账词**，不是城邦专属（用户指出：锁链/增幅才是阵营关键词）。 */
    { n: '基石', def: '与场上已有<strong>基石</strong>合并成一个单位：<strong>按层数叠加</strong>（合并 2 张 = 2 层，身材 0/2；写「该效果可叠加」的卡按层数结算）。出现在标准模式军备 Ⅰ 档「奠基之石」、征途模式敌方单位「镇石」（<strong>−1 × 层数</strong>），不进入 103 张常规卡池。', src: '§8 军备 / 征途' },
    { n: '技能', def: '专属于某个单位的法术——不是牌、无费用、不入牌库弃牌堆。<strong>技能伤害 = 法术伤害的一种</strong>：吃「法术伤害 +1」、参与锁链扩散、被法术护盾挡。有名字的技能（火攻/织镜等）按「有名字才入栈」结算；无名能力（如「攻击时此牌 +3/+0」）直接结算，不算技能伤害。', src: '术语表 §三' },
    { n: '亡语', def: '阵亡单位最后施放的法术。<strong>亡语伤害 = 法术伤害的一种</strong>：与技能同待遇——吃「法术伤害 +1」、参与锁链扩散、被法术护盾挡。', src: '术语表 §三' }
  ],
  faction: [
    { n: '锁链', fac: 'CB', def: '赤壁关键词。带锁链的单位受到任何对单位的法术伤害（含多目标 AOE）时，<strong>所有</strong>带锁链的单位（不分敌我）受到等额伤害，随后全部解除；打城邦不触发。', cross: '少量跨界：每座城邦可有 0–2 个单位掌握' },
    { n: '增幅', fac: 'MZ', def: '镜庭统帅机制（<strong>MC-03 镜外无名</strong>的特性；千镜织华是 MC-01，技能为「织镜」，别混）。该单位受到的增益数值 ×1.5（Lv3 为 ×2）——是倍率而非加值、向下取整；常规卡池里 0 张。', cross: '极少跨界（从严）：跨城邦叠加会带来数值膨胀' }
    /* ⛔ 基石不在这里：它跨城邦（沙河军备 + 征途敌方单位），已移到上面的「通用关键词」。 */
  ],
  boundary: '以下不是关键词，而是绑定在特定卡牌 / 统帅上的能力，既不共享也不跨界（判据：关键词 = 可被多张卡拥有、需要记账的词）：',
  named: ['火攻', '织镜', '呼唤你的名字', '天赐神力'],
  derived: ['连锁', '夜观天象', '天降陨星', '跻身神列', '镜花水月'],
  armSkill: '铭刻（沙河军备 3 档「铭于丰碑」）'
};
var DERIVED_ID = { '连锁': 'CB-25', '夜观天象': 'CB-26', '天降陨星': 'CB-27', '跻身神列': 'GD-25', '镜花水月': 'MZ-25' };
var DEX_FACNAME = { SD: '沙河王座', GD: '苍穹神域', CB: '赤壁', MZ: '镜庭' };
var DEXF = { q: '', type: 'all', fac: 'all' };   // 全卡池筛选状态（跨页签保留）

function dexFacChips(cur, cb) {
  var list = [['all', '全部'], ['SD', '沙河'], ['GD', '苍穹'], ['CB', '赤壁'], ['MZ', '镜庭']];
  return list.map(function (t) {
    return '<button class="dex-chip' + (cur === t[0] ? ' on' : '') + '" data-f="' + t[0] + '">' + t[1] + '</button>';
  }).join('');
}
function dexRenderRules(body) {
  document.getElementById('dexCount').textContent = '规则速览 · ' + DEX_RULES.reduce(function (a, g) { return a + g.items.length; }, 0) + ' 条';
  body.innerHTML = DEX_RULES.map(function (g) {
    return '<div class="dex-sec"><h4>' + g.g + '</h4><div class="rule-grid">' +
      g.items.map(function (it) {
        return '<div class="rule-card"><span class="ri">' + it.i + '</span><span class="src">' + it.s + '</span>' +
          '<b>' + it.t + '</b><p>' + it.x + '</p></div>';
      }).join('') + '</div></div>';
  }).join('');
}
function dexKwCount(n) {
  var c = 0;
  Object.keys(M.CARD).forEach(function (id) {
    var l = M.CARD[id].keywords_list || [];
    for (var i = 0; i < l.length; i++) {
      if (String(l[i]).indexOf(n) >= 0) { c++; return; }      // ⭐ 与 kwIcon/kwCls 同款包含匹配（锁链法术 → 锁链）
    }
  });
  return c;
}
function dexRenderKw(body) {
  var icon = function (n) {
    var svg = KWICON[n];
    return svg ? '<span class="kicon">' + svg + '</span>' : '<span class="kicon"><b style="font-size:15px">' + n.slice(0, 1) + '</b></span>';
  };
  var html = '<div class="dex-sec"><h4>通用关键词（全城邦共享）</h4>' +
    DEX_KW.common.map(function (k) {
      return '<div class="kw-item">' + icon(k.n) + '<div><b>' + k.n + '</b><div class="kd">' + k.def + '</div></div>' +
        '<span class="kc">' + (dexKwCount(k.n) ? dexKwCount(k.n) + ' 张卡' : '机制') + '</span></div>';
    }).join('') + '</div>';
  html += '<div class="dex-sec"><h4>阵营关键词（城邦专属）</h4>' +
    DEX_KW.faction.map(function (k) {
      var fm = facMeta(k.fac);
      return '<div class="kw-item fac" style="--fac:' + fm.c + '">' + icon(k.n) + '<div><b>' + k.n + ' · ' + fm.n +
        '</b><div class="kd">' + k.def + '</div><div class="kd" style="color:#8d8b84">跨界政策：' + k.cross + '</div></div>' +
        '<span class="kc">' + (dexKwCount(k.n) ? dexKwCount(k.n) + ' 张卡' : '阵营机制') + '</span></div>';
    }).join('') + '</div>';
  // ⭐ 2026-10-28：边界节三项都配图 —— 命名技能用 SKICON，衍生法术用**真卡立绘缩略**（它们本身就是实体卡）
  var chip = function (nm, iconHtml) {
    return '<span class="skchip">' + (iconHtml || '') + '<b>' + nm + '</b></span>';
  };
  var namedChips = DEX_KW.named.map(function (nm) {
    // ⭐ 2026-10-29：有技能图的用图（火攻/织镜/天赐神力/呼唤你的名字），没有的仍用线稿图标
    if (SKILL_ART[nm]) return chip(nm, '<img class="skthumb sq" src="' + SKILL_ART[nm] + '" alt="">');
    return chip(nm, '<span class="kicon">' + (SKICON[nm] || KWICON['无双']) + '</span>');
  }).join('');
  var derivedChips = DEX_KW.derived.map(function (nm) {
    var cid = (window.DERIVED_ID || {})[nm];
    var img = cid && ART[cid] ? '<img class="skthumb" src="' + ART[cid] + '" alt="">' : '';
    return chip(nm, img);
  }).join('');
  html += '<div class="dex-sec"><h4>边界：这些「看起来像关键词」的东西不是</h4>' +
    '<div class="rule-card"><b>判据</b><p>' + DEX_KW.boundary + '</p></div>' +
    '<div class="kw-item"><div style="flex:1;min-width:0"><b>命名技能</b><div class="kd">绑定在特定统帅 / 卡牌上的技能。</div>' +
    '<div class="skchips">' + namedChips + '</div></div></div>' +
    '<div class="kw-item"><div style="flex:1;min-width:0"><b>衍生法术</b><div class="kd">由效果生成、可进手牌的法术（本身是实体卡）。</div>' +
    '<div class="skchips">' + derivedChips + '</div></div></div>' +
    '<div class="kw-item"><div style="flex:1;min-width:0"><b>军备档位技</b><div class="kd">绑在军备档位上的技能。</div>' +
    '<div class="skchips">' + chip('铭刻', '<span class="kicon">' + SKICON['铭刻'] + '</span>') + '</div></div></div></div>';
  // ⭐ 2026-11-19：术语速查（术语表 §二 属性词表 8 类）——卡面用词统一口径，写新卡只能从这里挑
  var TERM = [
    ['归属', '我方 / 敌方（必须写全）· 任意 / 任一（双方都可）'],
    ['对象', '单位 / 法术 / 统帅 / 非统帅'],
    ['范围', '所有 / 每有 1 个 / 1 个 / 各处（数量必须写明）'],
    ['数值轴', '攻击力 / 生命值 / 费用 / 等级（Lv1–Lv3）/ 层数'],
    ['比较', '最强 / 最弱（攻击力→生命值→费用→常规＞统帅→特性→位置）· 不小于 / 不大于'],
    ['区域', '战场 / 军营 / 手牌 / 牌库 / 弃牌堆 · 场上＝战场+军营 · 各处＝五区全域'],
    ['动作', '指定 / 赋予 / 获得 / 施放 / 生成 / 召唤 / 复制 · 击杀 / 阵亡 / 移除 / 解除'],
    ['结算', '伤害 / 增益 / 减益 / 特性（特性＝关键词与已获得的能力）']
  ];
  html += '<div class="dex-sec"><h4>术语速查 · 卡面用词统一口径（8 类）</h4>'
    + '<div class="rule-grid">' + TERM.map(function (t) {
      return '<div class="rule-card"><b>' + escAttr(t[0]) + '</b><p>' + escAttr(t[1]) + '</p></div>';
    }).join('') + '</div>'
    + '<p style="font-size:11px;color:#8d8b84;margin-top:6px">摘自《术语表》§二属性词表——卡面文字只能从这张表里挑，不自造。</p></div>';
  document.getElementById('dexCount').textContent = '关键词 ' + (DEX_KW.common.length + DEX_KW.faction.length) + ' 个 + 术语速查 8 类';
  body.innerHTML = html;
}
function dexRenderArm(body) {
  var arms = (typeof D !== 'undefined' && D.armaments) ? D.armaments : [];
  var groups = {};
  arms.forEach(function (a) { (groups[a.faction_code] = groups[a.faction_code] || []).push(a); });
  var html = '<div class="rule-card" style="margin-bottom:12px"><b>军备值怎么用</b><p>回合末未用完的能量 1:1 转入军备值（上限 3）；'
    + '只能花在<strong>本城邦</strong>的选项牌上（费用 1/2/3 军备值）；<strong>每档每回合限 1 次</strong>（整局不限次，回合开始重置）；用后不进弃牌堆。</p></div>';
  ['SD', 'GD', 'CB', 'MZ'].forEach(function (f) {
    var list = (groups[f] || []).sort(function (a, b) { return a.tier - b.tier; });
    if (!list.length) return;
    html += '<div class="arm-fac">' + DEX_FACNAME[f] + '</div><div class="dex-armgrid">' +
      list.map(function (a) {
        return '<div class="armcard"><div class="hcc sd">'
          + '<span class="costgem"><b>' + a.supply_cost + '</b></span>'
          + '<span class="armtag">∞</span>'
          + '<div class="ha">' + armArt(a) + '</div>'
          + '<div class="hnm">' + escAttr(a.name) + '</div>'
          + '<div class="heff">' + escAttr(a.effect || '') + '</div>'
          + '<div class="hfoot"><span class="ty">' + ['Ⅰ 档', 'Ⅱ 档', 'Ⅲ 档'][a.tier - 1] + ' · ' + DEX_FACNAME[f] + '</span><span class="hs"></span></div>'
          + '</div></div>';
      }).join('') + '</div>';
  });
  document.getElementById('dexCount').textContent = '军备 ' + arms.length + ' 项（4 城邦 × 3 档）';
  body.innerHTML = html;
}
/* ⭐ 2026-11-19 图鉴：统帅卡点击翻级。DEX_LV[cardId] = 当前展示等级（1..3）。
 *   卡面只换立绘 + 能力文本 + 身材；关键词/三段条/费用宝石全复用 showcaseCard，保持风格统一。 */
var DEX_LV = {};
function cmdStatsAt(d, lv) {
  try {
    var base = String(d.levels[0].stats || '0/0').split('·')[0].split('/');
    var atk = parseInt(base[0], 10) || 0, hp = parseInt(base[1], 10) || 0;
    for (var i = 1; i < lv; i++) {
      var L = d.levels[i]; if (!L) break;
      atk += parseInt(L.atk_gain, 10) || 0; hp += parseInt(L.hp_gain, 10) || 0;
    }
    return [atk, hp];
  } catch (e) { return [0, 0]; }
}
function cmdViewAt(d, lv) {
  var v = cardViewOf(d);
  if (!v || !d.levels || !d.levels[lv - 1]) return v;
  var L = d.levels[lv - 1], st = cmdStatsAt(d, lv);
  v.img = cmdArt(d.id, lv) || v.img;
  // ⭐ 不追加「（LvN）」后缀：右上角已有 Lv 徽章，后缀纯属重复且会把 3 行文本挤成 4 行被截
  v.eff = (L.ability || '');
  v.rules = L.ability || '';
  v.atk = st[0]; v.hp = st[1]; v.hpCur = st[1];
  v.lv = lv;
  // ⭐ 敌方统帅是「称号·本名」(title_first)，cardName 靠这个字段决定显示全名；
  //    cardViewOf 不传它 ⇒ isTitleFirst 回查 defOf(v) 失败 ⇒ 误截成「无终恨意」。
  if (d.title_first) { v.title_first = true; v.def = d; }
  return v;
}
function dexCondAt(d, lv) {
  if (!d.levels || !d.levels[lv - 1]) return '';
  var u = d.levels[lv - 1].upgrade_cond || '';
  return lv >= 3 ? '已满级' : ('升级：' + u);
}
/* ⭐ 2026-10-21：内容总览专用展示卡 —— 与手牌卡同构（同尺寸、同排版、同信息量），
 *    解决「图鉴里法术也显示 ⚔0/❤0」「关键词看不见」两个问题。 */
function showcaseCard(v, uid, extra) {
  // ⚠️ 2026-11-17：原来这里自己拼 <img>，绕过了 imgTag ⇒ 拿不到 CMD_FY 的纵向锚点，
  //    头顶高的图（如 DM-C3 千镜织华）在情报/图鉴里会被切掉头。统一走 imgTag。
  var art = v.img ? imgTag(v)
    : ((v.type === '单位' || v.type === '统帅') ? motifSvg(v.faction) : '<div class="spellglyph">' + (SPG[v.id] || '✦') + '</div>');
  return '<div class="hc show" data-detail="' + v.id + '" data-uid="' + (uid || '') + '" title="' + escAttr(v.name) + '">'
    + '<div class="hcc ' + v.faction + '">'
    + '<span class="costgem"><b>' + v.cost + '</b></span>'
    + '<div class="ha">' + art + kwRow(v.kws) + (extra || '') + '</div>'
    + '<div class="hnm' + nmCls(cardName(v)) + '">' + escAttr(cardName(v)) + '</div>'
    + '<div class="heff">' + escAttr(v.eff || '') + '</div>'
    + foot3(v) + '</div></div>';
}
/* 图鉴统一卡片：统帅带 Lv 徽章 + 底部升级条件小字，其余卡照常。
 *   extra 拼进 .ha 内（position:relative），徽章/条件绝对定位浮在立绘上，不占卡内高度。 */
function dexCardHtml(d) {
  var isCmd = !!(d.levels && d.levels.length > 1);
  var lv = isCmd ? (DEX_LV[d.id] || 1) : 1;
  var v = isCmd ? cmdViewAt(d, lv) : cardViewOf(d);
  if (!v) return '';
  var extra = '';
  if (isCmd) {
    var cond = escAttr(dexCondAt(d, lv));
    extra = '<div class="dex-lvbadge">Lv' + lv + '</div>'
      + '<div class="dex-cond" title="' + cond + '">' + cond + '</div>';
  }
  var html = showcaseCard(v, '', extra);
  // ⭐ 卡面固定 3 行（项目既有取舍），长文本靠悬停看全：把完整能力 + 条件写进 title
  if (isCmd) {
    var tip = escAttr(String(v.eff || '') + '\n' + dexCondAt(d, lv));
    html = html.replace('title="' + escAttr(v.name) + '"', 'title="' + tip + '"');
  }
  return '<div class="dex-card">' + html + '</div>';
}
/* 右侧详情栏（内容总览） */
function dexSideHtml(id) {
  var d = dexDef(id);
  if (!d) return '<div class="hint">把鼠标移到左侧卡面上，这里显示完整内容。</div>';
  var v = cardViewOf(d);
  var isU = (v.type === '单位' || v.type === '统帅');
  var art = v.img ? '<div class="art" style="background-image:url(\'' + v.img + '\')"></div>' : '<div class="art"></div>';
  var meta = v.cost + ' 费　·　' + (isU ? ('⚔' + v.atk + ' / ❤' + v.hp) : (v.speed || '法术') + '法术');
  var kws = (d.keywords_list || []).map(function (k) { return '<i>' + escAttr(k) + '</i>'; }).join('');
  return art
    + '<h5>' + escAttr(v.name) + '</h5>'
    + '<div class="m">' + meta + '</div>'
    + '<div class="e">' + escAttr(v.rules || v.eff || '—') + '</div>'
    + (kws ? '<div class="kws2">' + kws + '</div>' : '')
    + '<div class="hint">点卡面 → 打开大详情</div>';
}
function dexPoolCards() {
  var q = String(DEXF.q || '').trim().toLowerCase();
  var defs = [];
  Object.keys(M.CARD).forEach(function (id) { defs.push(M.CARD[id]); });
  Object.keys(M.CMDR).forEach(function (id) { defs.push(M.CMDR[id]); });
  return defs.filter(function (d) {
    if (!d || !d.name) return false;
    if (DEXF.type === 'cmdr') { if (!d.levels) return false; }
    else if (DEXF.type !== 'all' && d.type !== DEXF.type) return false;
    if (DEXF.fac !== 'all' && d.faction_code !== DEXF.fac) return false;
    if (DEXF.cost && d.cost !== DEXF.cost) return false;
    if (q && (d.name + ' ' + (d.effect || '')).toLowerCase().indexOf(q) < 0) return false;
    return true;
  }).sort(function (a, b) {
    // ⭐ 2026-11-19：统帅排最前（与征途页签一致），组内按 ID
    var ca = !!(a.levels && a.levels.length), cb = !!(b.levels && b.levels.length);
    return (cb - ca) || String(a.id || '').localeCompare(String(b.id || ''));
  });
}
function dexRenderPool(body) {
  var chips = '<div class="dex-chips"><input class="dex-search" id="dexQ" placeholder="搜索卡名 / 效果" value="' + escAttr(DEXF.q) + '">'
    + [['all', '全部'], ['单位', '单位'], ['法术', '法术'], ['cmdr', '统帅']].map(function (t) {
      return '<button class="dex-chip' + (DEXF.type === t[0] ? ' on' : '') + '" data-t="' + t[0] + '">' + t[1] + '</button>';
    }).join('')
    + '<span style="width:10px"></span>'
    + [0, 1, 2, 3, 4, 5, 6, 7, 8, 9].map(function (c) {
      var lab = c === 0 ? '费用·全部' : c + '费';
      return '<button class="dex-chip' + (DEXF.cost === c ? ' on' : '') + '" data-c="' + c + '">' + lab + '</button>';
    }).join('') + '</div>'
    + '<div class="dex-chips">' + dexFacChips(DEXF.fac) + '</div>';
  var list = dexPoolCards();
  var grid = '<div class="dex-grid" id="dexGrid">'
    + (list.map(function (d) { return dexCardHtml(d); }).join('')
       || '<div style="color:#8d8b84;font-size:12px;padding:12px">（没有符合条件的卡牌）</div>')
    + '</div>';
  var _nc = 0, _nm = 0;
  try { _nc = Object.keys(M.CARD || {}).length; _nm = Object.keys(M.CMDR || {}).length; } catch (e) { }
  document.getElementById('dexCount').textContent = '标准模式 · ' + list.length + ' 张（常规 ' + _nc + ' + 统帅 ' + _nm + '）';
  // ⭐ 2026-11-19：取消右侧详情栏（与卡面/大详情重复），280px 还给卡区
  body.innerHTML = chips + grid;
  var q = document.getElementById('dexQ');
  if (q) q.oninput = function () { DEXF.q = q.value; dexRenderPool(document.getElementById('dexBody')); var nq = document.getElementById('dexQ'); nq.focus(); nq.setSelectionRange(nq.value.length, nq.value.length); };
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-t]'), function (b) {
    b.onclick = function () { DEXF.type = b.getAttribute('data-t'); openDex('pool'); };
  });
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-f]'), function (b) {
    b.onclick = function () { DEXF.fac = b.getAttribute('data-f'); openDex('pool'); };
  });
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-c]'), function (b) {
    b.onclick = function () { DEXF.cost = +b.getAttribute('data-c'); openDex('pool'); };
  });
  bindDexCards(body);
}
/* ⭐ 2026-11-19 征途专属页签：征途卡的独立陈列处。
 *   数据源直接读征途表，不依赖 M.CARD（标准模式不该被注入征途卡）。
 *   含：24 张征途专属卡 + 4 位敌方统帅 + 4 位玩家统帅（与标准重复，按用户裁决仍各放一份）。 */
function dexJourneyCards() {
  var out = [], seen = {};
  function add(def, tag) {
    if (!def || !def.id || seen[def.id]) return;
    seen[def.id] = 1;
    var copy = {};
    for (var k in def) copy[k] = def[k];
    // ⭐ defOf(x) 优先认 x.def。征途卡在标准模式下已从 M.CARD 撤回，
    //    不补这一句 cardViewOf() 会查不到 def ⇒ 静默跳过（标题 32 张、网格只画 4 张）。
    copy.def = copy;
    copy._jtag = tag;
    out.push(copy);
  }
  // 我方统帅在标准卡库里有完整数据（cost/levels 等）；征途表只有 id/name/style/deck，
  // 直接拿来渲染会让费用宝石显示 undefined ⇒ 优先用 M.CMDR 的完整定义。
  (window.MUF_JOURNEY_HEROES || []).forEach(function (d) { add((M.CMDR && M.CMDR[d.id]) || d, '我方统帅'); });
  (window.MUF_JOURNEY_COMMANDERS || []).forEach(function (d) { add(d, '敌方统帅'); });
  try { (window.MUF_DATA && window.MUF_DATA.commanders || []).forEach(function (d) { if (/^DM-C/.test(d.id)) add(d, '敌方统帅'); }); } catch (e) { }
  (window.MUF_JOURNEY_CARDS || []).forEach(function (d) { add(d, '征途专属卡'); });
  // 排序（2026-11-19 用户裁决）：敌方统帅 → 我方统帅 → 专属卡，组内按 ID
  var order = { '敌方统帅': 0, '我方统帅': 1, '征途专属卡': 2 };
  return out.sort(function (a, b) {
    return (order[a._jtag] - order[b._jtag]) || String(a.id).localeCompare(String(b.id));
  });
}
/* 征途敌方常用池（run.js FOE_POOL 的 20 张）：14 张标准卡 + 6 张 DM 专属。
 *  ⭐ 2026-11-19：在图鉴里单列一组，让玩家看清敌人会出什么（与全卡池重复没关系）。 */
var DEX_FOE_POOL = ['SD-10','SD-15','CB-13','CB-17','MZ-02','DM-01','DM-02','DM-03',
  'GD-15','GD-24','CB-05','CB-15','CB-18','MZ-19','MZ-20','SD-09','SD-20','DM-04','DM-05','DM-06'];
function bindDexCards(body) {
  // ⭐ 2026-11-19：统帅卡点击翻级（Lv1→Lv2→Lv3→Lv1），其余卡点开大详情。绑外层整卡可点。
  Array.prototype.forEach.call(body.querySelectorAll('#dexGrid .dex-card'), function (el) {
    var hc = el.querySelector('.hc');
    var id = hc ? hc.getAttribute('data-detail') : '';
    var d = id ? dexDef(id) : null;
    // ⭐ 2026-11-19：dexDef 返回的征途原始对象不带 def ⇒ dexCardHtml→cardViewOf→defOf 查不到，
    //    翻级重绘会返回空串把卡片整张删掉。这里补一份带 def 的浅拷贝再交给 dexCardHtml。
    if (d) { var dd = {}; for (var k in d) dd[k] = d[k]; dd.def = dd; d = dd; }
    var isCmd = !!(d && d.levels && d.levels.length > 1);
    el.style.cursor = 'pointer';
    el.onclick = function () {
      if (isCmd) {
        var cur = DEX_LV[id] || 1;
        DEX_LV[id] = cur >= 3 ? 1 : cur + 1;
        el.outerHTML = dexCardHtml(d);                 // 只换这一张卡，保住滚动位置
        bindDexCards(el.parentNode ? el.parentNode.parentNode : body);
      } else openDetail(id);
    };
  });
}
function dexRenderJourney(body) {
  var q = String(DEXF.jq || '').trim().toLowerCase();
  var all = dexJourneyCards();
  // 敌方池：20 张里已有 6 张 DM 牌收在「征途专属卡 24 张」中，跳过避免同页签内重复。
  // 只把 14 张标准卡单列为「敌方卡池」——它们原本只在全卡池里，玩家看不出也参与征途。
  var allIds = {};
  all.forEach(function (d) { if (d && d.id) allIds[d.id] = 1; });
  var foe = [], foeSkip = 0;
  DEX_FOE_POOL.forEach(function (id) {
    if (allIds[id]) { foeSkip++; return; }           // 已在专属卡组里出现 ⇒ 不重复画
    var d = M.CARD[id] || dexDef(id);
    if (!d) return;
    var copy = {}; for (var k in d) copy[k] = d[k];
    copy.def = copy; copy._jtag = '敌方卡池';
    foe.push(copy);
  });
  var list = all.concat(foe).filter(function (d) {
    if (q && (String(d.name || '') + ' ' + String(d.effect || '')).toLowerCase().indexOf(q) < 0) return false;
    if (DEXF.jtype && DEXF.jtype !== 'all') {
      var isCmd = !!(d.levels && d.levels.length);
      if (DEXF.jtype === 'cmdr' && !isCmd) return false;
      if (DEXF.jtype !== 'cmdr' && isCmd) return false;
      if (DEXF.jtype !== 'cmdr' && d.type !== DEXF.jtype) return false;
    }
    if (DEXF.jfac && DEXF.jfac !== 'all' && d.faction_code !== DEXF.jfac) return false;
    if (DEXF.jcost && d.cost !== DEXF.jcost) return false;
    return true;
  });
  var chips = '<div class="dex-chips"><input class="dex-search" id="dexJQ" placeholder="搜索征途卡名 / 效果" value="' + escAttr(DEXF.jq || '') + '">'
    + [['all','全部'],['单位','单位'],['法术','法术'],['cmdr','统帅']].map(function (t) {
      return '<button class="dex-chip' + (DEXF.jtype === t[0] ? ' on' : '') + '" data-jt="' + t[0] + '">' + t[1] + '</button>';
    }).join('') + '<span style="width:10px"></span>'
    + [0,1,2,3,4,5,6,7,8,9].map(function (c) {
      return '<button class="dex-chip' + (DEXF.jcost === c ? ' on' : '') + '" data-jc="' + c + '">' + (c===0?'费用·全部':c+'费') + '</button>';
    }).join('') + '</div>'
    + '<div class="dex-chips">' + dexFacChips(DEXF.jfac || 'all').replace(/data-f=/g,'data-jf=') + '</div>';
  var grid = '<div class="dex-grid" id="dexGrid">'
    + (list.map(function (d) { return dexCardHtml(d); }).join('')
       || '<div style="color:#8d8b84;font-size:12px;padding:12px">（没有符合条件的征途卡）</div>')
    + '</div>';
  var nCmd = all.filter(function(d){return d._jtag==='我方统帅'||d._jtag==='敌方统帅';}).length;
  var nSp = all.filter(function(d){return d._jtag==='征途专属卡';}).length;
  document.getElementById('dexCount').textContent = '征途专属 · ' + list.length + ' 张（统帅 ' + nCmd + ' + 专属卡 ' + nSp + ' + 敌方池 ' + foe.length + '，另 ' + foeSkip + ' 张 DM 牌已含在专属卡中）';
  body.innerHTML = chips + grid;
  var inp = document.getElementById('dexJQ');
  if (inp) inp.oninput = function () { DEXF.jq = inp.value; dexRenderJourney(document.getElementById('dexBody')); var n = document.getElementById('dexJQ'); n.focus(); n.setSelectionRange(n.value.length, n.value.length); };
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-jt]'), function (b) {
    b.onclick = function () { DEXF.jtype = b.getAttribute('data-jt'); openDex('journey'); };
  });
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-jc]'), function (b) {
    b.onclick = function () { DEXF.jcost = +b.getAttribute('data-jc'); openDex('journey'); };
  });
  Array.prototype.forEach.call(body.querySelectorAll('.dex-chip[data-jf]'), function (b) {
    b.onclick = function () { DEXF.jfac = b.getAttribute('data-jf'); openDex('journey'); };
  });
  bindDexCards(body);
}
function openDetailById(el) {                          // 兜底：从卡面节点反查 def
  var nm = el.querySelector('.hnm'); if (!nm) return;
}
function openDex(tab) {
  tab = tab || 'rules';
  var scr = document.getElementById('dexScreen');
  if (!scr) {
    scr = document.createElement('div');
    scr.className = 'fscreen'; scr.id = 'dexScreen';
    scr.innerHTML = '<div class="dex-head"><b>内 容 总 览</b><span id="dexCount"></span>'
      + '<button id="dexClose">✕ 返回</button></div><div class="dex-tabs" id="dexTabs"></div>'
      + '<div id="dexBody" class="dex-body"></div>';
    document.body.appendChild(scr);
    document.getElementById('dexClose').onclick = function () { scr.classList.remove('open'); };
  }
  var tabs = document.getElementById('dexTabs');
  tabs.innerHTML = '';
  DEX_TABS.forEach(function (t) {
    var b = document.createElement('button');
    b.textContent = t[1]; b.className = (t[0] === tab) ? 'on' : '';
    b.onclick = function () { openDex(t[0]); };
    tabs.appendChild(b);
  });
  var body = document.getElementById('dexBody');
  if (tab === 'rules') dexRenderRules(body);
  else if (tab === 'kw') dexRenderKw(body);
  else if (tab === 'arm') dexRenderArm(body);
  else if (tab === 'journey') dexRenderJourney(body);
  else dexRenderPool(body);
  scr.classList.add('open');
}

/* ==================== 教学 v4：正常对局 + 目标提示（2026-10-17） ====================
 *  用户裁决：**只定死** 牌库 / 起手 / 敌城血量 / 对手行为；其余全部走引擎正常时序。
 *  ⛔ 绝不写 pending / token / attacksLeft；绝不代答决策；绝不设脚本终局。
 *  剧情链：出统帅 → 出单位 → 结束回合 → 对手出击(触发) → 分配格挡者
 *          → 剧情：敌城塌陷至 6 → 宣布进攻/摆人/确认出击 → 自由收官打到 0 */
/* ⭐ `aiDelay` = 教学局「对手思考」节拍（ms）。设 0 可关掉某个 pack 的延迟（例：无对手的教程二）。 */
var TUT = { on: false, i: 0, ruleText: '', _enemyAttack: false, _blockSeen: false, aiDelay: 700 };

var TUT_GOALS = [
  { tag: '出统帅',
    line: '战场是我的棋盘，先看我把它摆开。',
    hint: '点【拉美西斯二世】→ 军营空格位',
    hl: ['#hand .hc', '#myBench .niche'],
    play: 'CH-01',
    done: function (g) { return !!(g.players[0].cmd && g.players[0].cmd.unit); } },
  { tag: '出单位',
    line: '把我的部队带上来。',
    hint: '点【负石者】→ 军营空格位',
    hl: ['#hand .hc', '#myBench .niche'],
    play: 'SD-01',
    done: function (g) { return M.benchUnits(g.players[0]).length >= 2; } },
  { tag: '结束回合',
    line: '他们不会站着挨打——下令冲锋。',
    hint: '点「结束回合」，行动权移交对手（对手会稍作思考再行动）',
    hl: ['#mainBtn'],
    allowMain: true, mainMust: '结束回合',
    onEnter: function () { TUT._enemyAttack = true; },          // 交回合后，对手会出击（它自己回合里的正常动作）
    done: function (g) { return !!g.combat; } },                 // 对手出击了 ⇒ 推进（不依赖回合数）
  { tag: '观看对手',
    line: '让敌人撞上我的盾。',
    hint: '对手【丹杨兵】发起进攻——准备格挡',
    hl: ['.lane .slotm.foe .cc'],
    done: function (g) { return !!(g.pending && g.pending.type === 'block'); } },
  { tag: '分配格挡者',
    line: '法术是看不见的箭。',
    hint: '拖【负石者】到【丹杨兵】的格位，再点「确认防守」',
    hl: ['#myBench .cc', '.lane .slotm.foe .cc'],
    allowPair: true, allowMain: true, mainMust: '确认防守',
    onEnter: function () { TUT._blockSeen = false; },
    tick: function (g) { if (g.pending && g.pending.type === 'block') TUT._blockSeen = true; },
    done: function (g) { return !g.combat && TUT._blockSeen; },
    storyDone: '<b>格挡者站到哪个格位，该格位的攻击就打不到城邦</b>。' },
  { tag: '宣布进攻',
    line: '城邦是棋局的终点。',
    hint: function (g) {
      return tutCanAtk(g) ? '点「宣布进攻」→ 摆人上战场 → 「确认出击」'
        : '点「结束回合」，下一回合轮到你进攻';
    },
    hl: function (g) { return tutCanAtk(g) ? ['#goAtk', '#myBench .cc'] : ['#mainBtn']; },
    allowAtk: true, allowLane: true, allowMain: true, mainMust: '确认出击', allowMainPass: true,
    onEnter: function (g) {
      g.players[1].cityHp = 15;                                  // ⭐ 剧情事件（2026-10-28 修：原 6 会被第 6 步攻击直接打穿 ⇒ 第 7 步闪没）
      TUT._attackSeen = false;
      banner('【剧情】赤壁城防在火攻中塌陷 —— <b>敌方城邦血量过半！</b>');
      feedAdd('<b class="s">教学</b> 敌城塌陷：血量过半');
    },
    // ⛔ 不能用 attacksLeft===0 判定：对手的进攻也会消耗它 ⇒ 进这一步时就已满足（空过）。
    //    必须看到「我方的进攻」真正发生后才算完成。
    tick: function (g) {
      if (g.combat && g.combat.att && g.combat.att.idx === g.human) TUT._attackSeen = true;
    },
    done: function (g) { return TUT._attackSeen && g.combat === null; },
    storyDone: '<b>未被格挡的攻击直取城邦</b>——这就是进攻的基本盘。' },
  { tag: '自由收官',
    line: '现在，为我赢下这一局。',
    hint: function (g) {
      return tutCanAtk(g) ? '继续进攻，把敌方城邦打到 0' : '点「结束回合」，下一回合继续进攻';
    },
    hl: function (g) { return tutCanAtk(g) ? ['#goAtk', '#myBench .cc'] : ['#mainBtn']; },
    free: true,                                                   // 自由收官：解除全部限制
    done: function (g) { return g.winner !== null; },
    storyDone: '<b>基本功你已经全会了</b>。进阶课在等你：<b>升华</b>教统帅升级，<b>武库</b>教军备与法术。' }
];
/* ⭐ 2026-10-28 三教程：注册表（补充型挂载，教程一原样引用）。pack.boot(G) = 开局脚本。 */
var TUT_PACKS = {
  basics: { id: 'basics', name: '初阵', sub: '基础操作 · 出牌与战斗', face: 'CH-01',
            goals: TUT_GOALS, boot: tutBootBasics, store: 'muf_tut_done',
            banner: '【教学 · 出统帅】沙河历二一四年·夏，赤壁水军趁夜渡江。先让法老亲临前线。',
            doneKicker: '教学 · 完成', doneSub: '军营已整备。接下来，为你自己而战。' },
  ascend: { id: 'ascend', name: '升华', sub: '统帅升级 · 蜕变之路', face: 'CH-01',
            goals: [
    { tag: '出统帅',
      line: '这是我，Lv1。看我头像下方的升级条——那是通往更强之路的刻度。',
      hint: '点【拉美西斯二世】→ 军营空格位',
      hl: ['#hand .hc', '#myBench .niche'],
      play: 'CH-01',
      done: function (g) { return !!(g.players[0].cmd && g.players[0].cmd.unit); } },
    { tag: '升级条件',
      line: '升级条件写在这里：生命值不小于 10。现在——看它发光。',
      hint: '条件已达成：升级条正在发光',
      onEnter: function (g) {
        var u = M.cmdUnit(g.players[0], 'CH-01');
        if (u) M.buff(g, u, 0, 5, 'perm');                     // HP 5 → 10 ⇒ 条件达成
        TUT._condSeen = false;
        setTimeout(function () { TUT._condSeen = true; try { render(); } catch (e) { } }, 1500);
      },
      done: function (g) { return !!TUT._condSeen; } },
    { tag: '完成升级',
      line: '打出我的同名牌——看我蜕变。',
      hint: '点【拉美西斯二世】（同名牌）→ 军营空格位',
      hl: ['#hand .hc', '#myBench .niche'],
      play: 'CH-01',
      done: function (g) { var u = M.cmdUnit(g.players[0], 'CH-01'); return !!(u && (u.level || 1) >= 2); } },
    { tag: '蜕变三要素',
      line: '属性提升、新能力、还有——全新的我。',
      hint: '升级三要素：属性 · 新能力 · 立绘',
      onEnter: function (g) { setTimeout(function () { try { tutAscCardShow(2); } catch (e) { } }, 1100); },
      done: function (g) { return !!TUT._ascCardClosed; } },
    { tag: '再进一步',
      line: '还不够。神明看见的，是更远的远方。',
      hint: '升级条再度发光——条件已满足',
      onEnter: function (g) {
        var u = M.cmdUnit(g.players[0], 'CH-01');
        if (u) M.buff(g, u, 0, 10, 'perm');                    // HP → 20 ⇒ Lv3 条件达成
        TUT._condSeen = false;
        setTimeout(function () { TUT._condSeen = true; try { render(); } catch (e) { } }, 1500);
      },
      done: function (g) { return !!TUT._condSeen; } },
    { tag: '升至 Lv3',
      line: '最后一次——见证神威。',
      hint: '点【拉美西斯二世】（同名牌）→ 军营空格位',
      hl: ['#hand .hc', '#myBench .niche'],
      play: 'CH-01',
      done: function (g) { var u = M.cmdUnit(g.players[0], 'CH-01'); return !!(u && (u.level || 1) >= 3); } },
    { tag: '神威已至',
      line: '属性提升、城邦守护——这就是 Lv3 的我。',
      hint: '三要素：属性 15/15 · 城邦伤害转移 · 立绘再变',
      onEnter: function (g) { setTimeout(function () { try { tutAscCardShow(3); } catch (e) { } }, 1100); },
      done: function (g) { return !!TUT._ascCardClosed; } },
    { tag: '收官',
      line: '记住这个循环：升级，然后变得不可战胜。',
      hint: '升华教学完成',
      onEnter: function (g) { setTimeout(function () { TUT._endSeen = true; try { render(); } catch (e) { } }, 1600); },
      done: function (g) { return !!TUT._endSeen; } }
  ],
            boot: tutBootAscend, noPoke: true,                    // 本教程不打架：禁用自动推进（AI 不行动）
            store: 'muf_tut_ascend',
            doneKicker: '升华 · 完成', doneSub: '你已见证蜕变。升级，然后变得不可战胜。' },
  armory: { id: 'armory', name: '武库', sub: '军备与法术 · 三线齐备', face: 'CH-01',
            goals: [
    { tag: '出单位',
      line: '先有士兵，才谈得上武装。',
      hint: '点【王室译吏】→ 军营空格位',
      hl: ['#hand .hc', '#myBench .niche'],
      play: 'SD-11',
      done: function (g) { return M.benchUnits(g.players[0]).length >= 1; } },
    { tag: '结束回合',
      line: '没用完的能量不会浪费——它们会 1 比 1 变成军备值。',
      hint: '点「结束回合」，然后看左下角军备坞上方的军备值（0 / 3 → 3 / 3）',
      hl: ['#mainBtn'], allowMain: true, mainMust: '结束回合',
      onEnter: function (g) { g.pending = null; },   // ⭐ 恢复 poke/advance 循环（boot 的 {} 只为出牌放行）
      /* ⭐ 2026-11-02 修：原来写 `g.turn >= 3 && supply > 0` ⇒ 玩家必须点**两次**结束回合才推进
       *   （第一次 turn 1→2 已经满足 supply>0，但 turn 还是 2 < 3）。
       *   `turn>=3` 其实是在给"军备值预存 3"打补丁 —— 预存取消了，这个补丁也就不需要了。 */
      done: function (g) { return g.players[0].supply > 0; } },
    /* ⭐ 2026-11-02 扩到 8 步：原版只教了「点第一档」和「慢速法术不交权」两句，
     *   军备的「分单位/法术」「每档每回合 1 次」「吃完就见底」全没讲。
     *   沙河三件军备恰好覆盖三种形态：
     *     t1 奠基之石 单位·1 费（会上场、与基石合并）→ 证明军备也能是单位
     *     t2 夯土成垒 法术·2 费（无目标、回合结束自动生效）→ 证明军备可以不选目标
     *     t3 铭于丰碑 法术·3 费（要指定目标）→ 留给第 5 步当"买不起"的对照
     *   军备值 3 的消耗链：3 →(t1) 2 →(t2) 0，第 5 步正好空手。 */
    { tag: '军备Ⅰ·单位',
      line: '军备也分「单位」和「法术」。第一档是单位——买了会真的站上军营，而且它和已有的基石会合并身材。',
      hint: '点左下角军备坞第一档【奠基之石】（1 点军备值）',
      hl: ['#armdock .armcard'], allowArm: true,
      /* ⚠️ 单位军备走 play() → 会 endAction 交权，玩家会看到"轮到对手"。第 3 步台词里已提示。 */
      done: function (g) { return !!(g.players[0].armUsedTurn && g.players[0].armUsedTurn[1]); } },
    { tag: '军备Ⅱ·法术',
      line: '第二档是法术，而且它不需要你选目标——回合结束时自动给最强的单位加固。军备不占手牌、用后也不进弃牌堆，每档每回合限用 1 次。',
      hint: '点第二档【夯土成垒】（2 点军备值）',
      hl: ['#armdock .armcard'], allowArm: true,
      done: function (g) { return !!(g.players[0].armUsedTurn && g.players[0].armUsedTurn[2]); } },
    { tag: '军备值见底',
      line: '军备值花完了——三档全变灰。上限只有 3，花完这一回合就没了；下一回合才按「未用能量」补回来。',
      hint: '看一眼灰掉的军备坞，马上继续',
      hl: ['#armdock'], free: true,
      onEnter: function (g) { setTimeout(function () { TUT._armEmptySeen = true; try { render(); } catch (e) { } }, 2600); },
      done: function (g) { return !!TUT._armEmptySeen; } },
    { tag: '新回合·已用清零',
      line: '换回合了：军备值回补，「已用」标记也清零——所以每档每回合都能再用一次。',
      hint: '点「结束回合」，然后看左下的军备坞重新变亮',
      hl: ['#mainBtn'], allowMain: true, mainMust: '结束回合',
      onEnter: function (g) { g.pending = null; },
      done: function (g) { return g.turn >= 3; } },
    { tag: '出法术',
      line: '瞬发法术打出后不交权、也不占行动——打完你还能继续行动。点牌之后要再点一个目标，有金边的才是合法目标。',
      hint: '点【开口仪式】→ 再点我方的单位（给它 +0/+2）',
      hl: ['#hand .hc', '#myBench .cc'], play: 'SD-22', free: true,
      done: function (g) { return g.players[0].discard.some(function (c) { return c.cardId === 'SD-22'; }); } },
    { tag: '收官',
      line: '兵、甲、术——三线齐备。现在去图鉴里看看还有什么。',
      hint: '武库教学完成',
      onEnter: function (g) { setTimeout(function () { TUT._endSeen = true; try { render(); } catch (e) { } }, 1600); },
      done: function (g) { return !!TUT._endSeen; } }
  ],
            boot: tutBootArmory,
            store: 'muf_tut_armory',
            doneKicker: '武库 · 完成', doneSub: '兵、甲、术——三线齐备。去图鉴里看看还有什么。' }
};
TUT.goals = TUT_GOALS;                       // ⭐ 当前教程的步骤表（startTutorial 装入）
TUT.face = 'CH-01';                          // ⭐ 当前教程的对话统帅
TUT.pack = TUT_PACKS.basics;
function tutStep() { return TUT.goals[TUT.i]; }
// ⭐ 教学锁：目标在白名单里才放行（自由收官 free=true 全放行）
function tutAllow(kind, arg) {
  if (!TUT.on) return true;
  var st = tutStep(); if (!st || st.free) return true;
  if (kind === 'play') return !!st.play && st.play === arg;      // 只能打指定的那张
  if (kind === 'pair') return !!st.allowPair;
  if (kind === 'lane') return !!st.allowLane;
  if (kind === 'atk') return !!st.allowAtk;
  if (kind === 'main') {
    if (!st.allowMain) return false;
    if (st.mainMust && typeof arg === 'string' && arg.indexOf(st.mainMust) < 0) return st.allowMainPass ? true : false;
    return true;
  }
  if (kind === 'arm') return !!st.allowArm;      // ⭐ 三教程：武库的军备选牌步放行（教程一无此字段 ⇒ 仍锁）
  return false;
}
function tutDeny() { toast('<span class="tag">教学</span>先完成当前步骤——照底部提示操作', 2200); }
function tutCanAtk(g) {
  return !!g && g.token === g.human && g.attacksLeft > 0 && !g.combat && !M.liveStack(g)
    && g.pending && g.pending.type === 'action';
}
function tutCard(id, owner) {
  var cmd = !!M.CMDR[id];                                  // ⛔ 统帅不在 CARD 表，必须分开取 def
  return { uid: (Math.random() * 1e7 | 0), def: cmd ? M.CMDR[id] : M.CARD[id], cardId: id, owner: owner, kind: cmd ? 'commander' : 'regular' };
}

// ⭐ 木头人对手：默认过牌；仅当"触发旗"亮起时，在**自己回合**用【丹杨兵】出击一次（正常 AI 动作，不写引擎状态）
TUT.ai = {
  takeAction: function (g, p) {
    if (p.idx !== g.human && TUT._enemyAttack) {
      var u = M.benchUnits(p).filter(function (x) { return x.cardId === 'CB-06'; })[0];
      if (u) { TUT._enemyAttack = false; try { M.attack(g, p, [u.uid], []); } catch (e) { } return; }
    }
    try { M.pass(g, p); } catch (e) { }
  },
  combatWindow: function (g, p, beat) { try { M.pass(g, p); } catch (e) { } },
  respond: function (g, p) { try { M.pass(g, p); } catch (e) { } },
  commitAttack: function () { return false; },
  commitBlock: function (g) {
    var cb = g.combat;
    var pairs = ((cb && cb.attackers) || []).map(function (a) { return { attackerUid: a.uid, blockerUid: null }; });
    try { M.aiCommitBlock(g, pairs); } catch (e) { }
  }
};

function tutEnsureUI() {
  if (document.getElementById('tutChip')) return;
  var bar = document.querySelector('.topbar');
  var chip = document.createElement('span');
  chip.id = 'tutChip';
  chip.style.cssText = 'margin-left:auto;display:flex;gap:6px;align-items:center;font:12px/1 var(--ui,sans-serif);color:#f0dcae;'
    + 'background:rgba(12,10,8,.82);border:1px solid rgba(224,179,76,.4);border-radius:99px;padding:5px 10px;white-space:nowrap';
  chip.innerHTML = '<b id="tutTag">教学</b>';
  if (bar) bar.appendChild(chip);
}
function tutEnsureBigNext() { }
function tutHintFlash() { }

function tutApplyControls() {
  var st = tutStep(); if (!st) return;
  var tt = document.getElementById('tutTag');
  if (tt) tt.textContent = '教学 ' + (TUT.i + 1) + '/' + TUT.goals.length + ' · ' + st.tag;
  var gi = $('#guide');
  if (gi) {
    // ⭐ 2026-10-28 修「对话条一闪一闪」：tutPoll 高频调用本函数，每次重建 #tutLine 会
    //    反复重启滑入/呼吸动画 ⇒ 闪烁。改为**内容签名没变就不重建对话条**。
    //    ⚠️ 只守对话条本身——后面的 tut-glow 重挂与教学锁**每次都必须执行**
    //    （render 会销毁手牌 DOM，跳过重挂会让高亮消失）。
    var sig = (TUT.i + 1) + '|' + st.tag + '|' + (TUT.ruleText || '');
    var oldLine = document.getElementById('tutLine');
    var lineChanged = !(oldLine && oldLine.getAttribute('data-sig') === sig);
    if (lineChanged && oldLine && oldLine.parentNode) oldLine.parentNode.removeChild(oldLine);
    // ⛔ 只清“文字噪音”，**保留按钮**（goAtk「宣布进攻」就长在提示条里 —— 清掉它按钮就永远不出现）
    Array.prototype.slice.call(gi.childNodes).forEach(function (n) {
      if (n.id === 'tutLine') return;
      if (n.tagName === 'BUTTON') return;
      gi.removeChild(n);
    });
    if (lineChanged) {
    var ln = document.createElement('div');
    ln.id = 'tutLine';
    /* ⭐ 2026-11-02：滑入动画**只在步骤真的变了**时播。
     *   tutPoll 每 350ms 跑一次，ruleText 一增一减就会改签名 ⇒ 重建 ⇒ 动画重播 ⇒ 看上去"一直在晃"。
     *   步骤没变就只换文字，不加 slide-in。 */
    var stepChanged = !(oldLine && oldLine.getAttribute('data-step') === String(TUT.i));
    ln.className = 'tut-coach' + (stepChanged ? ' slide-in' : '');
    ln.setAttribute('data-step', String(TUT.i));
    ln.setAttribute('data-sig', sig);
    var dots = TUT.goals.map(function (_, i) { return '<i class="' + (i <= TUT.i ? 'on' : '') + '"></i>'; }).join('');
    // ⭐ 2026-10-28 B1：提示条升级为「统帅对话条」——头像 + 名字 + 台词（cmdFace 裁脸）
    var tutFace = TUT.face || 'CH-01';                       // 教学统帅（随 pack 变化）
    ln.innerHTML = '<div class="tc-ava" style="' + cmdFace(tutFace) + '"></div>'
      + '<div class="tc-main">'
      + '<div class="tc-l"><span class="tc-nm">拉美西斯二世</span><span class="tc-step">教学 ' + (TUT.i + 1) + '/' + TUT.goals.length + '</span><span class="tc-name">' + st.tag + '</span><span class="tc-dots">' + dots + '</span></div>'
      + (st.line ? '<div class="tc-say">' + st.line + '</div>' : '')
      + '<div class="tc-m"><div class="tc-h">' + ((typeof st.hint === 'function') ? st.hint(G) : (st.hint || '')) + '</div>'
      + (TUT.ruleText ? '<div class="tc-rule">' + TUT.ruleText + '</div>' : '') + '</div></div>';
    gi.appendChild(ln);
    }
  }
  /* ⭐ 2026-11-02：把 toast 抬到教练条上方（教练条高度随台词行数变化，所以每次都实测一次）。
   *   没有教练条时复位为 0 —— 否则普通对局的 toast 会莫名其妙飘高一截。
   *   ⛔ 这里用 getBoundingClientRect 是**排版**用途（给另一个元素定位置），不参与任何点击判定。 */
  try {
    var lnNow = document.getElementById('tutLine');
    document.documentElement.style.setProperty('--toast-lift',
      lnNow ? Math.round(lnNow.getBoundingClientRect().height + 26) + 'px' : '0px');
  } catch (e) { }
  // ⭐ 教学锁的界面侧：不该用的按钮直接禁用/隐藏
  (function () {
    var ga2 = $('#goAtk');
    if (ga2 && !tutAllow('atk')) ga2.style.display = 'none';
    var mb2 = $('#mainBtn');
    if (mb2 && !tutAllow('main', (document.getElementById('mainBtnText') || {}).textContent || '')) {
      mb2.disabled = true; mb2.onclick = null;
    }
    $$('#armdock .armcard').forEach(function (b) { if (!tutAllow('arm')) { b.disabled = true; } });
  })();
  // 高亮 + 角标
  $$('.tut-glow').forEach(function (e) { e.classList.remove('tut-glow'); });
  $$('.tut-num').forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
  var hlList = (typeof st.hl === 'function') ? (st.hl(G) || []) : (st.hl || []);
  hlList.forEach(function (sel, gi2) {
    $$(sel).forEach(function (e) {
      e.classList.add('tut-glow');
      if (getComputedStyle(e).position === 'static') e.style.position = 'relative';
      var b2 = document.createElement('b');
      b2.className = 'tut-num'; b2.textContent = String(gi2 + 1);
      e.appendChild(b2);
    });
  });
}

function tutNextGoal() {
  var st = tutStep();
  if (st && st.storyDone) {
    banner(st.storyDone);
    feedAdd('<b class="s">教学</b> ' + st.storyDone.replace(/<[^>]+>/g, ''));
    TUT.ruleText = st.storyDone;
  }
  TUT.i++;
  var nx = tutStep();
  if (nx) {
    if (nx.onEnter) { try { nx.onEnter(G); } catch (e) { } }
    tutApplyControls(); render();
  } else {
    TUT.on = false; tutStopHeartbeat();
    var chip = document.getElementById('tutChip'); if (chip && chip.parentNode) chip.parentNode.removeChild(chip);
    $$('.tut-glow').forEach(function (e) { e.classList.remove('tut-glow'); });
    $$('.tut-num').forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
    tutDoneShow();                                              // ⭐ 2026-10-28 B4：完成反馈幕
  }
}

/* ⭐ 2026-10-28 教程二「升华」：蜕变三要素小卡（升级演出后弹出，点继续关闭） */
function tutAscCardShow(lv) {
  TUT._ascCardClosed = false;
  var ov = document.getElementById('tutAscCard');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'tutAscCard';
    ov.innerHTML = '<div class="ta-card"><div class="ta-h">统帅蜕变 · 三要素</div>'
      + '<div class="ta-pair"><div class="ta-a" id="taPrev"><span>前</span></div>'
      + '<div class="ta-arrow">➜</div><div class="ta-a" id="taCur"><span>后</span></div></div>'
      + '<ul class="ta-list" id="taList"></ul>'
      + '<div class="ta-btns"><button class="ta-go" id="taGo">继 续</button></div></div>';
    document.body.appendChild(ov);
    document.getElementById('taGo').onclick = function () {
      ov.classList.remove('open'); TUT._ascCardClosed = true;
      try { render(); } catch (e) { }
    };
  }
  var C = M.CMDR['CH-01'], L = C.levels;
  var statsAt = function (lv) {
    var a = L[0].stats.split('/')[0] * 1, h = L[0].stats.split('/')[1] * 1;
    for (var i = 1; i < lv; i++) { a += L[i].atk_gain; h += L[i].hp_gain; }
    return a + '/' + h;
  };
  var ab = (L[lv - 1].ability || '').replace(/^新增：/, '');
  document.getElementById('taPrev').style.cssText =
    'background-image:url(\'' + cmdArt('CH-01', lv - 1) + '\');filter:grayscale(.75) brightness(.55)';
  document.getElementById('taCur').style.cssText =
    'background-image:url(\'' + cmdArt('CH-01', lv) + '\')';
  document.getElementById('taList').innerHTML =
    '<li><b>属性</b>' + statsAt(lv - 1) + ' → <b class="s">' + statsAt(lv) + '</b></li>'
    + (ab && ab !== '—' ? '<li><b>新能力</b>' + ab + '</li>' : '')
    + '<li><b>立绘</b>已进化为 Lv' + lv + ' 形态</li>';
  ov.classList.add('open');
}
/* ⭐ 2026-10-28 B4：教学完成反馈幕 —— 立绘 + 「入门完成」+ 自由模式/返回标题 */
function tutDoneShow() {
  try { var doneObj = {}; try { doneObj = JSON.parse(localStorage.getItem('muf_tut_done') || '{}'); } catch (e2) { }
    doneObj[(TUT.pack && TUT.pack.id) || 'basics'] = true;
    localStorage.setItem('muf_tut_done', JSON.stringify(doneObj)); } catch (e) { }
  var ov = document.getElementById('tutDoneScreen');
  if (!ov) {
    ov = document.createElement('div');
    ov.id = 'tutDoneScreen';
    ov.innerHTML = '<div class="td-card"><div class="td-art"></div><div class="td-tx">'
      + '<div class="td-k">教学 · 完成</div><h2 id="tdTitle">教 学 完 成</h2>'
      + '<p id="tdSub">军营已整备。接下来，为你自己而战。</p>'
      + '<div class="td-btns"><button class="td-go" id="tdFree">再来一局 · 自由模式</button>'
      + '<button class="td-hm" id="tdHome">返回标题</button></div></div></div>';
    document.body.appendChild(ov);
    var st = getComputedStyle(ov);
    $('#tdFree').onclick = function () { ov.classList.remove('open'); };      // 当前对局已在自由模式，继续即可
    $('#tdHome').onclick = function () {
      ov.classList.remove('open'); tutStopAll();
      $('#endScreen').classList.remove('open', 'win', 'lose');
      $('#titleScreen').classList.add('open');
      try { BGM.play('home'); } catch (e) { }
    };
  }
  var artEl = ov.querySelector('.td-art');
  if (artEl) artEl.style.cssText = cmdFace('CH-01') + ';background-size:cover;background-position:center 20%';
  var win = (G && G.winner === G.human);
  var pk = TUT.pack || TUT_PACKS.basics;
  var tt = ov.querySelector('#tdTitle'), ts = ov.querySelector('#tdSub');
  var tk = ov.querySelector('.td-k');
  if (tk) tk.textContent = (pk.doneKicker || '教学 · 完成');
  if (tt) tt.textContent = win ? '对 局 胜 利 · ' + pk.name + ' 完 成' : pk.name + ' 完 成';
  if (ts) ts.textContent = (pk.doneSub || '军营已整备。') + (win ? '' : '胜负只是开始——再来一局，把方法用出来。');
  var go = ov.querySelector('#tdFree');
  if (go) go.onclick = function () { ov.classList.remove('open'); try { startMatch(false); } catch (e) { } };
  ov.classList.add('open');
}

function tutPoll() {
  if (!TUT.on || !G) return;
  var st = tutStep(); if (!st) return;
  // ⭐ 2026-10-28 修「第 7 步看不到 / B4 不弹」：done 判定**必须放在 poke 分支之前**。
  //   G.winner = 0（我方胜）在 JS 里是 falsy，!G.winner 恒为真 ⇒ 我方获胜后 poke 分支
  //   （pending 为空时）永远提前 return，done 判定被饿死 ⇒ 完成幕永不弹出。
  if (st.done && st.done(G)) { tutNextGoal(); return; }
  /* ⭐ 2026-11-02 加 `&& !ui.think`：advance() 的「对手思考」等待期间 ui.think 为真。
   *   若不挡，心跳会在等待窗口里再 poke 一次 —— 那次 advance() 不带 aiDelayMs ⇒ wait=0
   *   ⇒ 对手当场又 pass 一遍。心跳 350ms、教学等待 700ms，这个重叠是必然的，不是偶发。 */
  if (!G.winner && !ui.think && (!G.pending || G.active !== G.human) && !(TUT.pack && TUT.pack.noPoke)) {
    if (TUT._poking) return;
    TUT._poking = true;
    setTimeout(function () {
      TUT._poking = false;
      /* ⭐ 2026-11-02 守卫必须放在**回调里**，只挡外层是不够的：
       *   外层判完 → 排队 → 这中间玩家点了「结束回合」，ui.think 才被置真，
       *   排队中的回调照样会 advance() ⇒ 那次不带 aiDelayMs ⇒ wait=0 ⇒ 对手当场 pass 完。
       *   实测症状：点下后 400ms 读到的回合数已经是 2（延迟形同不存在）。 */
      if (ui.think) return;
      try { if (TUT.on && G && !G.winner && !G.pending) advance(); } catch (e) { }
      if (TUT.on) render();
    }, 0);
    return;
  }
  if (st.tick) { try { st.tick(G); } catch (e) { } }
  tutApplyControls();
}
function tutStopHeartbeat() { if (TUT._hb) { clearInterval(TUT._hb); TUT._hb = null; } }
/* ⛔ 2026-11-02 删掉一份**重复定义**：这里原本还有一份 `tutStopAll`（旧版，少了 turnSeen 复位），
 *   函数声明会被后面那份静默覆盖 ⇒ 改这里等于白改，而且旧版多出来的清理项（#tutLine / .tut-num）
 *   也就跟着丢了。现在全库只有末尾那一份，见「教学状态的唯一出口」注释。 */

/* ⭐ 2026-10-28 三教程：教程一的开局脚本（原 startTutorial 内联逻辑原样抽出） */
function tutBootBasics(G) {
  var p = G.players[G.human], o = G.players[1 - G.human];
  G.opening = null; G.pending = null; G.phase = 'action'; G.active = 0; G.token = 0;
  G.attacksLeft = 1; G.turn = 1; G.passCount = 0; G.combat = null;
  [p, o].forEach(function (q) { q.hand = []; q.bench = []; q.field = []; q.discard = []; q.deck = []; q.supply = 0; });
  p.energyCap = 6; p.energy = 6;
  p.energyPin = 6;                            // ⭐ 钉住上限：否则下一回合起引擎按 min(ECAP,turn) 重算 ⇒ 6 掉到 2
  o.energyCap = 1; o.energy = 1;
  for (var di = 0; di < 8; di++) { p.deck.push(tutCard('SD-23', p.idx)); o.deck.push(tutCard('CB-01', o.idx)); }
  p.hand = [tutCard('CH-01', p.idx), tutCard('SD-01', p.idx), tutCard('SD-20', p.idx), tutCard('SD-23', p.idx)];
  tutPlaceForAI(G, o, 'CB-06');                              // 哑巴对手（丹杨兵）
}
/* ⭐ 2026-10-29 修：开局替 AI 摆单位时 `whyNot` 会因「不是它的回合」返回 'turn' ⇒ 静默失败
 *   （教程一的哑巴对手 CB-06 上不了场 ⇒ 对手永远不过牌而是不攻击 ⇒ 格挡步死掉）。
 *   这里临时把行动权交给它、摆完再还回去。 */
function tutPlaceForAI(G, o, cardId) {
  var e = tutCard(cardId, o.idx);
  var prev = G.active;
  o.hand.push(e);
  G.active = o.idx;
  try { M.humanPlayAI(G, o, e, []); } catch (err) { }
  G.active = prev;
  o.hand = o.hand.filter(function (c) { return c !== e; });
}
/* ⭐ 2026-10-28 教程二「升华」开局脚本：手牌 = CH-01×3，能量拉满，无对手干扰 */
function tutBootAscend(G) {
  var p = G.players[G.human], o = G.players[1 - G.human];
  G.opening = null; G.pending = {}; G.phase = 'action'; G.active = 0; G.token = 0;   // ⭐ {} = 无待结、可出牌（null 会被 onHandClick 拦）
  G.attacksLeft = 1; G.turn = 1; G.passCount = 0; G.combat = null;
  [p, o].forEach(function (q) { q.hand = []; q.bench = []; q.field = []; q.discard = []; q.deck = []; q.supply = 0; });
  p.energyCap = 15; p.energy = 15;                          // ⭐ 三次升级 = 3 × 5 费
  p.energyPin = 15;                                         // ⭐ 钉住：15 费是三次升级的本钱，被回合重算掉就卡死
  o.energyCap = 0; o.energy = 0;
  for (var di = 0; di < 8; di++) { p.deck.push(tutCard('SD-23', p.idx)); o.deck.push(tutCard('CB-01', o.idx)); }
  p.hand = [tutCard('CH-01', p.idx), tutCard('CH-01', p.idx), tutCard('CH-01', p.idx)];
}
/* ⭐ 2026-10-28 教程三「武库」开局脚本：军备值预存 3，手牌 = 单位 + 法术，敌方一个哑巴单位 */
function tutBootArmory(G) {
  var p = G.players[G.human], o = G.players[1 - G.human];
  G.opening = null; G.pending = {}; G.phase = 'action'; G.active = 0; G.token = 0;
  G.attacksLeft = 1; G.turn = 1; G.passCount = 0; G.combat = null;
  [p, o].forEach(function (q) { q.hand = []; q.bench = []; q.field = []; q.discard = []; q.deck = []; q.supply = 0; });
  p.energyCap = 9; p.energy = 9;
  p.energyPin = 9;                                // ⭐ 钉住上限（同教程一）
  /* ⭐ 2026-11-02 改：军备值**不再预存 3**。
   *   原写法 `p.supply = 3` 让军备值一开局就是满的(0/3 → 3/3)，
   *   于是第二步「结束回合，看未用能量变成军备值」根本看不出变化，
   *   而且 `done` 只能靠 `turn>=3` 兜住 ⇒ 玩家要点两次「结束回合」才推进。
   *   现在从 0 起步：交一次回合 → 未用能量 1:1 变成军备值（0/3 → 3/3），一眼可见。 */
  p.supply = 0;
  o.supply = 0;
  for (var dj = 0; dj < 8; dj++) { p.deck.push(tutCard('SD-23', p.idx)); o.deck.push(tutCard('CB-01', o.idx)); }
  p.hand = [tutCard('SD-11', p.idx), tutCard('SD-22', p.idx)];
  tutPlaceForAI(G, o, 'CB-06');
}
function startTutorial(packId) {
  var pack = TUT_PACKS[packId || 'basics'] || TUT_PACKS.basics;
  startMatch(true);
  G.tutMatch = true;                            // ⭐ 教学局标记：结算屏由 B4 完成幕顶替
  TUT.on = true; TUT.i = 0; TUT.ruleText = ''; TUT._enemyAttack = false; TUT._blockSeen = false;
  TUT._endSeen = false; TUT._armEmptySeen = false;      // ⭐ 一次性旗标必须在开局清零，否则重进教程会直接跳过那两步
  TUT.goals = pack.goals; TUT.face = pack.face; TUT.pack = pack;
  if (pack.boot) pack.boot(G);
  tutEnsureUI(); banner(pack.banner || ('【教学 · ' + pack.name + '】'));
  tutApplyControls();
  if (TUT._hb) clearInterval(TUT._hb);
  TUT._hb = setInterval(function () { try { if (TUT.on) tutPoll(); } catch (e) { } }, 350);
  render();
}
// ⭐⭐ 教学状态的**唯一出口**：状态 + 心跳 + 教学专属 DOM + 高亮，一次清干净。
//    凡"离开教学局"的路径（开新局 / 退出 / 返回标题 / 结算回首页）都必须先调它。
//    此前没有出口 ⇒ 教学状态残留 ⇒ 普通对局被心跳接管（能量恒 99 / 主按钮失控 / 提示条不消失）。
function tutStopAll() {
  TUT.on = false; TUT.i = 0; TUT.turnSeen = -1; TUT._poking = false; TUT.ruleText = '';
  TUT._enemyAttack = false; TUT._blockSeen = false;                    // ⭐ 2026-11-02 补：两个触发器一并复位
  tutStopHeartbeat();
  ['tutChip', 'tutHintBar', 'tutBigNext'].forEach(function (id) {
    var e = document.getElementById(id); if (e && e.parentNode) e.parentNode.removeChild(e);
  });
  /* ⭐ 2026-11-02 补：#tutLine 与 .tut-num 原来只有被删掉的那份旧函数会清。
   *   实测「教学 → 退出到标题」会留下教练条 + 宣布进攻按钮 + 10 个编号徽章
   *   （被标题屏和"下次 render 重建 #guide"掩盖，所以一直没被发现）。 */
  var ln = document.getElementById('tutLine'); if (ln && ln.parentNode) ln.parentNode.removeChild(ln);
  $$('.tut-num').forEach(function (e) { if (e.parentNode) e.parentNode.removeChild(e); });
  try { document.documentElement.style.setProperty('--toast-lift', '0px'); } catch (e) { }
  $$('.tut-glow').forEach(function (e) { e.classList.remove('tut-glow'); });
}

/* 阶段横幅（只在"用户要决策的阶段变化"时出现，避免刷屏） */
function phaseBanner() {
  var pd = G && G.pending; if (!pd) return null;
  if (pd.type === 'attack') return '摆 人 布 阵';
  if (pd.type === 'block') return '分 配 格 挡';
  if (pd.type === 'action' && pd.combat === 7) return '进 攻 方 窗 口';
  if (pd.type === 'action' && pd.responding) return '响 应 窗 口';
  if (pd.type === 'action') return null;                       // 行动环节太频繁，不出横幅
  return null;
}

function toast(html, ms) {
  var t = $('#toast'); t.innerHTML = html; t.classList.add('show');
  clearTimeout(toast._t); toast._t = setTimeout(function () { t.classList.remove('show'); }, ms || 2200);
}
function banner(txt) {
  var b = $('#phaseBanner'); b.innerHTML = txt;   // ⭐ 文案含 <b> 等强调标签，必须 innerHTML b.classList.remove('go'); void b.offsetWidth; b.classList.add('go');
}
/* ⭐ 2026-10-29：飘字一律挂 body 层，不再挂目标元素的父节点。
 *   为什么必须改：
 *     原实现把 .dmgnum 塞进目标单位的宿主容器（军营 = .niche、城邦 = .city —— 都是 overflow:hidden），
 *     而 .dmgnum 自身是 top:-14px 再叠加 @floatUp 向上平移 30px ⇒ 上浮过程被容器裁掉。
 *     实测（probe_ux U36，1440×900）：改前伤害数字只有约 120ms 处在「不透明度≥0.5 且至少六成可见」
 *     的可读窗口内，随后完全消失；玩家看到的不是数字，是一次抖动。
 *   改后的落点：
 *     · 挂 document.body + position:fixed ⇒ 不受任何祖先 overflow 影响
 *     · z-index 150 ⇒ 高于 .topbar(30) / #thinkChip(120)，低于 .fscreen(200) / 各决策浮层(260+)
 *     · 起点落在目标卡面内部，整段上浮轨迹都留在可见区
 *   ⚠️ 坐标一律走 getBoundingClientRect —— 与 .lvupnote 同一套做法（避开祖先 transform 的影响）
 */
/* ⭐ S3c：伤害分档 —— 2 点与 8 点视觉等价是"打牌没手感"的直接原因之一。
 *   分档口径：1 轻微 / 2–3 普通 / 4–6 沉重 / 7+ 致命。字号 17→24→31→40px，颜色由浅到重。 */
function sevClass(n) {
  if (n >= 7) return 'sev4';
  if (n >= 4) return 'sev3';
  if (n >= 2) return 'sev2';
  return 'sev1';
}
function floatOn(el, txt, cls, dy) {
  if (!el) return;
  var r = el.getBoundingClientRect();
  if (!r.width && !r.height) return;                    // 元素还没上屏（render 之前）→ 不画，别留孤儿节点
  var d = document.createElement('div');
  d.className = 'dmgnum' + (cls ? ' ' + cls : '');
  d.textContent = txt;
  d.style.position = 'fixed';
  d.style.left = Math.round(r.left + r.width / 2) + 'px';
  // ⭐ dy：血量与攻击力可能同一下变化，两个数字不能叠在一起 ⇒ 允许纵向错位
  d.style.top = Math.round(r.top + Math.min(28, r.height * 0.34) + (dy || 0)) + 'px';
  d.style.zIndex = '150';
  /* ⭐ A3：横向随机漂移 —— 多段伤害散开、不叠成一坨（@floatUpDrift 读这个变量）。
   *   ⚠️ 单纯 random 有概率两个数字撞同一值 ⇒ 用递增序列做底 + 随机微调，保证连续两个必不同。
   *   幅度 ±14px：够散开，又不至于跑出可视区（U36 要求全程可读）。 */
  floatOn._seq = (floatOn._seq || 0) + 1;
  var dx = Math.round(((floatOn._seq % 3) - 1) * 10 + (Math.random() * 2 - 1) * 4);
  d.style.setProperty('--dx', dx + 'px');
  document.body.appendChild(d);
  setTimeout(function () { if (d.parentNode) d.parentNode.removeChild(d); }, 1000);
}

/* ---------------- 音量 / 静音：☰ 与首页 ⚙ 共用这一套 ----------------
   ⭐ 2026-11-27：0–100 的滑杆只有在**所有 BGM 文件本身响度统一**时才有意义。
   文件侧由 make_bgm_v2.py 统一到 -16/-17 LUFS；这里只做全局缩放，不逐曲补偿。
   ⚠️ file:// 下 localStorage 可能是 opaque origin（读写都抛 SecurityError）。
      所以音量/静音先写内存，再尽力写 localStorage —— 双击 demo 也能调，不会“拉回 33”。 */
var MUF_VOL_MEM = null, MUF_MUTE_MEM = null;
function mufVol() {
  if (MUF_VOL_MEM != null) return MUF_VOL_MEM;
  var v = 33;
  try { v = parseInt(localStorage.getItem('muf_vol') || '33', 10); } catch (e) { }
  if (isNaN(v)) v = 33;
  return Math.max(0, Math.min(100, v));
}
function mufMuted() {
  if (MUF_MUTE_MEM != null) return MUF_MUTE_MEM;
  try { return localStorage.getItem('muf_mute') === '1'; } catch (e) { return false; }
}
function updateMufMuteLabel(v, m) {
  if (v == null) v = mufVol();
  if (m == null) m = mufMuted() || v === 0;
  var chk = document.getElementById('mufSetMuteChk');
  if (chk) chk.checked = !!m;
}
function applyMufVol(v, user) {
  v = Math.max(0, Math.min(100, parseInt(v, 10) || 0));
  MUF_VOL_MEM = v;
  try { localStorage.setItem('muf_vol', String(v)); } catch (e) { }
  /* 用户主动拉滑杆 ⇒ 解除显式静音；0 仍然等于静音 */
  if (user && v > 0) {
    MUF_MUTE_MEM = false;
    try { localStorage.setItem('muf_mute', '0'); } catch (e) { }
  }
  var a = document.getElementById('volSlider'); if (a) a.value = v;
  var b = document.getElementById('volVal'); if (b) b.textContent = v;
  var c = document.getElementById('mufSetVol'); if (c) c.value = v;
  var d = document.getElementById('mufSetVolVal'); if (d) d.textContent = v;
  var m = (v === 0) || mufMuted();
  try { BGM.setMuted(m); SFX.setMuted(m); } catch (e) { }
  try { SFX.refreshGain(); BGM.refreshGain(); } catch (e) { }
  updateMufMuteLabel(v, m);
}

/* ============================================================================
 * 事件绑定
 * ========================================================================== */
function bindUi() {
  /* ⭐ ③-A 音效：首次交互解锁 AudioContext（浏览器要求手势）；任何按钮点击给一声短点 */
  document.addEventListener('pointerdown', function () { SFX.unlock(); }, { once: true });
  document.addEventListener('click', function (e) {
    var b = e.target && e.target.closest ? e.target.closest('button') : null;
    if (b && b.id !== 'sfxBtn') SFX.play('click');
  }, true);
  // 音量滑杆（0–100，存 localStorage，同时管音效与 BGM；0 = 全静）
  (function () {
    var sl = $('#volSlider'); if (!sl) return;
    sl.value = mufVol();
    sl.oninput = function () { applyMufVol(sl.value, true); };
    applyMufVol(mufVol());
  })();
  document.addEventListener('click', function (e) {
    if (!ui.spell && !ui.armTier) return;
    var el = e.target.closest ? e.target.closest('.cc.targetable') : null;
    if (el) {
      e.stopPropagation();
      var uid = parseInt(el.dataset.tu, 10);
      var tg = ui.tmap[uid];
      if (!tg) return;
      ui.tgt = ui.tgt || [];
      if (ui.tgt.some(function (x) { return x.uid === uid; })) return;   // 重复点同一张 = 忽略
      ui.tgt.push(tg);
      el.classList.remove('targetable'); el.classList.add('picked');   // 已选的不再可点
      var need = ui.need || 1;
      if (ui.tgt.length < need) { toast('<span class="tag">选择目标</span>还需 ' + (need - ui.tgt.length) + ' 个', 1800); return; }
      var list = ui.tgt.slice();
      if (ui.armTier) { var t2 = ui.armTier; ui.armTier = null; ui.spec = null; ui.tgt = []; human(function () { return M.humanSupply(G, t2, list); }, 700); return; }
      var sp = ui.spell; ui.spell = null; ui.spec = null; ui.tgt = [];
      ui._castTgt = list.map(function (x) { return x.uid; });   // ⭐ S5b：玩家真正选中的目标（演出用，别猜）
      captureFly(sp.uid);
      human(function () { return M.humanPlay(G, sp.uid, list); }, 450);
      /* 法术落点不一定是新卡（可能只是效果），无落点就不飞 */
      return;
    }
    if (e.target.closest && (e.target.closest('#hand') || e.target.closest('#mainBtn'))) return;
    ui.spell = null; ui.armTier = null; ui.spec = null; ui.tgt = []; render();
  }, true);
  document.addEventListener('contextmenu', function (e) {
    var el = e.target.closest ? e.target.closest('[data-detail]') : null;
    if (el) {
      e.preventDefault(); e.stopPropagation();
      openDetail(el.getAttribute('data-detail'), el.getAttribute('data-uid'));
      return;
    }
    if (e.target.closest && e.target.closest('#menuPop')) e.preventDefault();
  });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') { closeDetail(); ui.spell = null; ui.sel = null; ui.pickAtk = null; render(); }
  });
  $('#menuBtn').onclick = function (e) { e.stopPropagation(); $('#menuPop').classList.toggle('open'); renderVersionStamp(); };
  document.addEventListener('click', function () { var m = $('#menuPop'); if (m) m.classList.remove('open'); });
  $('#restartBtn').onclick = function () { tutStopAll(); $('#titleScreen').classList.add('open'); };
  /* ⭐ 2026-11-24 菜单精简：resetViewBtn / coachMenuBtn / devBeatBtn / devEndWinBtn / devEndLoseBtn 已删。
   *   结算预览仍可用：`?screen=win` / `?screen=lose` URL 参数直接调 previewEnd()（见文件末尾）。 */
  // ⭐ 2026-10-18：首页按钮改成**静态预渲染**（消灭"先看到旧文案/旧按钮再被 JS 换掉"的闪屏）
  //    绑定放在这里；异常兜底：选择屏出错就直接开局，绝不让按钮变死键。
  var mStart = $('#menuStart'), mTut = $('#menuTut'), mDex = $('#menuDex'), mShop = $('#menuShop'), mDecks = $('#menuDecks');
  if (mStart) mStart.onclick = function () { try { openVsPick(); } catch (e) { toast('选择屏异常：' + e.message + '（已直接开局）', 3000); startMatch(); } };
  /* ⭐ 2026-11-16：征途入口。异常也要有回声 —— 静默失败会表现成"按钮点了没反应"，
     和 2026-10-24 那次"商店占位"是同一类体验事故。 */
  var mJrn = $('#menuJourney');
  if (mJrn) mJrn.onclick = function () {
    try { jrOpenPick(); }
    catch (e) { toast('<span class="tag">征途</span>选将异常：' + e.message, 4200); }
  };
  if (mTut) mTut.onclick = function () { $('#titleScreen').classList.remove('open'); openTutSelect(); };
  if (mDex) mDex.onclick = function () { openDex(); };
  /* ⭐ 2026-10-24 S1-3：商店仍是占位，但要点是"先说清楚"，不是"点完才说"。
     ① 按钮本体的虚线框 + 「即将开放」角标（见 demo/index.html 的 .home-btn.soon）；
     ② 点击后这条 toast 只负责回答玩家真正关心的那个问题：我会不会少玩到什么。 */
  if (mShop) mShop.onclick = function () {
    toast('<span class="tag">游戏商店</span>本轮未开放 · 全部对战内容与卡组编辑不受影响', 3000);
  };
  if (mDecks) mDecks.onclick = function () { openDeckCfg(); };
  /* ⭐ 2026-11-24 菜单精简（用户裁决）：删掉「退出教学」（创建即 display:none 的死代码，
   *   全库无一处设为可见）与「重看教学关卡」（隐藏 IIFE 因创建顺序 bug 失效、且与首页 menuTut 重复）。
   *   教学入口只剩首页 menuTut → openTutSelect()；退出教学走菜单第一项「返回标题」→ tutStopAll()。 */
  $('#skipCoachBtn').onclick = startMatch;
  $('#coachNext').onclick = function () { if (coachStep < COACH.length - 1) { coachStep++; renderCoach(); } else enterGame(); };
  $('#coachSkip').onclick = enterGame;
  $('#endAgain').onclick = startMatch;
  $('#endHome').onclick = function () {
    tutStopAll(); $('#endScreen').classList.remove('open', 'win', 'lose'); $('#titleScreen').classList.add('open');
    try { BGM.play('home'); } catch (e) { }
  };
  $('#overlay').onclick = function (e) { if (e.target.id === 'overlay') closeDetail(); };
  // ⭐ 2026-10-19：首页底部「卡牌剪影带」——用已内联的卡图，零新美术
  try {
    var tb = document.getElementById('titleBand');
    if (tb && typeof ART !== 'undefined') {
      // ⭐ 2026-10-28 二版（用户反馈"不能只有这么几张"）：卡带改用**全卡池**——
      //   103 张常规 + 12 张统帅 = 127 张，按「编号升序、城邦交错」排序（SD/CB/GD/MZ 轮着来），
      //   2 组相同内容 + translateX(-1/2) 无缝循环。滚动速度保持 ~18px/s ⇒ 时长 = 组宽/速度。
      var ids = Object.keys(ART).filter(function (k) {
        return /^(SD|CB|GD|MZ)-\d+$/.test(k) || /^(CH|CC|GC|MC)-\d+$/.test(k);
      });
      ids.sort(function (a, b) {
        var na = a.split('-')[1] * 1, nb = b.split('-')[1] * 1;
        return (na - nb) || (a < b ? -1 : 1);
      });
      var set = ids.filter(function (id) { return ART[id]; }).map(function (id) {
        return '<div class="tb" style="background-image:url(\'' + ART[id] + '\')"></div>';
      }).join('');
      tb.innerHTML = '<div class="tb-track">' + set + set + '</div>';
    }
  } catch (e) { }
  // ⭐ 2026-10-19：首页炫技层 JS —— ① 金色余烬粒子 ② 鼠标视差（背景反向、卡片正向）
  try {
    var tbg = document.querySelector('#titleScreen .title-bg');
    var cvs = document.getElementById('embers');
    var reduce = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    var headless = /jsdom/i.test(navigator.userAgent);   // jsdom 无 canvas：getContext 会吐 Not implemented 污染测试
    if (tbg && cvs && !reduce && !headless) {
      cvs.width = tbg.clientWidth || window.innerWidth;
      cvs.height = tbg.clientHeight || window.innerHeight;
      var cx = cvs.getContext('2d');
      var ps = [];
      for (var i = 0; i < 42; i++) ps.push({
        x: Math.random(), y: Math.random(), r: 0.7 + Math.random() * 1.9,
        v: 0.12 + Math.random() * 0.4, dx: (Math.random() - 0.5) * 0.14,
        a: 0.25 + Math.random() * 0.55, ph: Math.random() * 6.28
      });
      var tick = function (t) {
        var scr = document.getElementById('titleScreen');
        if (!scr || !scr.classList.contains('open')) { requestAnimationFrame(tick); return; }
        cx.clearRect(0, 0, cvs.width, cvs.height);
        for (var j = 0; j < ps.length; j++) {
          var q = ps[j];
          q.y -= q.v / cvs.height * 2.2; q.x += q.dx / cvs.width;
          if (q.y < -0.03) { q.y = 1.03; q.x = Math.random(); }
          if (q.x < -0.02 || q.x > 1.02) q.x = Math.random();
          var al = q.a * (0.55 + 0.45 * Math.sin(t / 900 + q.ph));
          cx.beginPath();
          cx.fillStyle = 'rgba(232,195,110,' + al.toFixed(3) + ')';
          cx.shadowColor = 'rgba(232,195,110,.8)'; cx.shadowBlur = 6;
          cx.arc(q.x * cvs.width, q.y * cvs.height, q.r, 0, 6.2832); cx.fill();
        }
        cx.shadowBlur = 0;
        requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
      document.addEventListener('mousemove', function (e) {
        var mx = (e.clientX / window.innerWidth - 0.5), my = (e.clientY / window.innerHeight - 0.5);
        tbg.style.transform = 'translate3d(' + (mx * -10).toFixed(1) + 'px,' + (my * -7).toFixed(1) + 'px,0)';
        var card = document.querySelector('#titleScreen .title-card');
        if (card) card.style.transform = 'translate3d(' + (mx * 6).toFixed(1) + 'px,' + (my * 4).toFixed(1) + 'px,0)';
      });
    }
  } catch (e) { }
}
function previewEnd(r) {
  closeMullPick(); closeCmdPick();      // ⚠️ 开局面板 z 更高（274/275），不关掉会盖住结算预览
  var es = $('#endScreen');
  es.className = 'fscreen open ' + (r === 'win' ? 'win' : 'lose');
  $('#endWord').textContent = r === 'win' ? '胜 利' : '城 破';
  $('#endSub').textContent = '【开发预览】示例数据，不是本局结果';
  try { BGM.duck(); } catch (e) { }
  // ⭐ #05：预览也要把数据格填满（原来 innerHTML='' ⇒ 看到的是空屏，跟真打完完全不一样）
  $('#endStats').innerHTML = endStatsHtml({
    turn: 8,
    my: (r === 'win' ? '25 / 28' : '0 / 25'),
    foe: (r === 'win' ? '0 / 22' : '19 / 22'),
    plays: 14
  });
  $('#endDevTag').textContent = '开发预览：数字为示例，正式胜负由引擎 checkWin 实时判定';
}

/* 引导屏（文案换成引擎口径） */
var COACH = [
  {
    t: '分配格挡：把来犯者挡在城前',
    body: '<p>对手的进攻回合里，你要为每条来袭轨道<b>配对格挡者</b>。</p>'
      + '<p>点<b>来袭者</b>再点<b>你的单位</b>＝配对；再点一次取消。<b>不挡，就让它直冲你的城邦</b>。</p>'
      + '<div class="picline"><div style="background-image:url(\'art-anchor/sobek.jpg\')"></div><div style="background-image:url(\'art-anchor/gate-sd.jpg\')"></div></div>',
    nx: '下 一 步'
  },
  {
    t: '全场只有一颗主按钮',
    body: '<p>所有"推进流程"的动作都在右下角那颗金色按钮上，它<b>只在需要你决策时可用</b>：</p>'
      + '<p><b>确认防守 → 过牌 → 结束回合</b>。</p>'
      + '<p>结算由引擎自动完成，你不需要按任何按钮。</p>',
    nx: '下 一 步'
  },
  {
    t: '右键，看任何一张牌的全貌',
    body: '<p>在任意卡牌上<b>右键</b>可以查看：全幅原画、完整效果文本、关键词逐条释义。</p>'
      + '<div class="picline"><div style="background-image:url(\'art/SD-14.jpg\')"></div><div style="background-image:url(\'art/SD-04.jpg\')"></div><div style="background-image:url(\'art/ARM-SD-1.jpg\')"></div></div>',
    nx: '开 始 对 战'
  }
];
var coachStep = 0;
function openCoach() {
  coachStep = 0; renderCoach();
  $('#titleScreen').classList.remove('open');
  $('#endScreen').classList.remove('open', 'win', 'lose');
  $('#coachScreen').classList.add('open');
}
function renderCoach() {
  var s = COACH[coachStep];
  $('#coachTag').textContent = '第 ' + (coachStep + 1) + ' 步 / 共 ' + COACH.length + ' 步';
  $('#coachTitle').textContent = s.t;
  $('#coachBody').innerHTML = s.body;
  $('#coachNext').textContent = s.nx;
  $('#coachDots').innerHTML = COACH.map(function (_, i) { return '<i class="' + (i === coachStep ? 'on' : '') + '"></i>'; }).join('');
}
function enterGame() {
  $('#coachScreen').classList.remove('open');
  $('#titleScreen').classList.remove('open');
  startMatch();
}

/* ---------------- 构建戳（只读展示，不参与任何判定） ----------------
   ⭐ 2026-10-24 S1-2：之前发布版永远显示「DEV · 未发布」。
   根因不是忘了填，是**时序**：build.py 把 window.MUF_VERSION 注入在 body 结束标签之前，
   而本函数在 UI 脚本里立即执行 —— 读到 undefined，且此后不再刷新。
   ⛔ 在本文件里不要写裸的 "<" + "/body" 之类字面量（哪怕在注释里）：外层 HTML 是靠字符串
      查找结束标签来注入的，注释里的假标签会让注入点落进脚本内部，直接把整包打成 SyntaxError。
   现在双保险：① build.py 注入挪到 head 结束标签之前；② 这里改成**可重入 + 自愈**：
      · 没有版本戳就诚实地写「开发版 · 未注入版本戳」，不再冒充 DEV 发布态；
      · 在 window load 与每次打开 ☰ 时各刷一次，即使注入点以后又变也不会再翻车；
      · dirty 只在 ?dev=1 时显示（评审看到的构建号不该带「未提交」这种半成品味道）。 */
function versionStampText() {
  var v = window.MUF_VERSION;
  if (!v || !v.version) return '开发版 · 未注入版本戳';
  var t = 'v' + v.version + ' · ' + v.date + ' · ' + v.build;
  if (v.dirty && DEV) t += ' · 含未提交改动';
  return t;
}
function renderVersionStamp() {
  var txt = versionStampText();
  var mp = document.getElementById('menuPop');
  if (!mp) return;
  var el = document.getElementById('verstamp');
  if (!el) {
    el = document.createElement('div');
    el.id = 'verstamp';
    el.style.cssText = 'font:10px/1.6 ui-monospace,Consolas,monospace;opacity:.55;padding:6px 10px 8px;border-top:1px solid rgba(255,255,255,.12);margin-top:4px;letter-spacing:.02em;user-select:text';
    mp.appendChild(el);
  }
  el.textContent = '版本 ' + txt;
  el.title = window.MUF_VERSION ? '构建戳只读展示；?dev=1 可看更详细状态' : '本地开发版（demo 未经 tools/release/build.py 打包）';
}

/* ============================================================================
 * 首页设置（2026-11-27）：独立 ⚙，音量 + 制作名单 / 测试说明
 *   为什么不在首页放出 ☰：☰ 里有「返回标题 / 重新开局」，在标题页语义是反的；
 *   而且 #titleScreen 打开时 ☰ 被 CSS 主动隐藏（index.html 的 :has 规则）。
 *   ⛔ 只做展示与音量，不参与任何判定；任何异常静默吞掉。
 * ========================================================================== */
function ensureSettings() {
  if (document.getElementById('mufSetBtn')) return;
  var host = document.getElementById('titleScreen');
  if (!host) return;

  var css = document.getElementById('mufSetCss');
  if (!css) {
    css = document.createElement('style');
    css.id = 'mufSetCss';
    css.textContent =
      '#mufSetBtn{position:absolute;right:20px;bottom:20px;z-index:6;height:48px;padding:0 20px;border-radius:999px;' +
      'border:1px solid rgba(224,179,76,.7);background:rgba(10,8,5,.9);color:#f3cd7e;' +
      'font:13.5px/1 var(--serif);letter-spacing:.14em;display:flex;align-items:center;gap:9px;cursor:pointer;' +
      'backdrop-filter:blur(4px);opacity:.96;box-shadow:0 8px 24px #0009,0 0 18px rgba(224,179,76,.10),' +
      'inset 0 1px 0 rgba(255,236,180,.10);transition:.16s}' +
      '#mufSetBtn .ic{font:18px/1 "Segoe UI Symbol",serif;color:#e0b34c}' +
      '#mufSetBtn:hover{opacity:1;border-color:rgba(240,220,174,.85);color:#f3cd7e;transform:translateY(-1px)}' +
      '#mufSetPanel{position:fixed;inset:0;z-index:260;display:none;align-items:center;justify-content:center;padding:22px;' +
      'background:rgba(4,4,6,.68);backdrop-filter:blur(6px)}' +
      '#mufSetPanel.open{display:flex}' +
      '.mufset-card{position:relative;width:clamp(640px,44vw,720px);max-width:94vw;max-height:min(84vh,760px);overflow:auto;' +
      'padding:32px 36px 30px;border:1.5px solid rgba(224,179,76,.55);border-radius:18px;color:#e9e2d2;' +
      'background:radial-gradient(120% 80% at 50% 0%,rgba(224,179,76,.10),transparent 55%),linear-gradient(180deg,#17130c,#0a0805);' +
      'box-shadow:0 30px 90px #000,inset 0 1px 0 rgba(255,236,180,.12)}' +
      '.mufset-card::before,.mufset-card::after{content:"";position:absolute;width:28px;height:28px;pointer-events:none;border:1.5px solid rgba(224,179,76,.5)}' +
      '.mufset-card::before{left:10px;top:10px;border-right:none;border-bottom:none}' +
      '.mufset-card::after{right:10px;bottom:10px;border-left:none;border-top:none}' +
      '.mufset-x{position:absolute;right:14px;top:12px;width:34px;height:34px;border:none;border-radius:50%;background:none;' +
      'color:#9a8f76;font:22px/1 serif;cursor:pointer;transition:.14s}' +
      '.mufset-x:hover{color:#f3cd7e;background:rgba(224,179,76,.08)}' +
      '.mufset-kicker{font-family:ui-monospace,Consolas,monospace;font-size:clamp(10.5px,0.8vw,11.5px);line-height:1.4;letter-spacing:.24em;color:#b8ab8c}' +
      '.mufset-title{font-family:var(--serif);font-size:clamp(30px,2vw,34px);letter-spacing:.3em;text-indent:.3em;color:#f3cd7e;margin:8px 0 10px}' +
      '.mufset-rule{height:1px;margin:0 0 18px;background:linear-gradient(90deg,rgba(224,179,76,.55),rgba(224,179,76,.06))}' +
      '.mufset-sound{display:flex;align-items:center;gap:14px;padding:14px 16px;margin-bottom:20px;' +
      'border:1px solid rgba(224,179,76,.18);border-radius:12px;background:rgba(255,255,255,.025)}' +
      '.mufset-sound .lab{font-family:var(--serif);font-size:clamp(12.5px,0.85vw,13.5px);line-height:1;letter-spacing:.18em;color:#b8ab8c;white-space:nowrap}' +
      '.mufset-sound input[type=range]{flex:1;min-width:0;accent-color:#e0b34c;height:4px}' +
      '.mufset-sound .val{width:36px;text-align:right;font-family:ui-monospace,Consolas,monospace;font-size:clamp(12.5px,0.85vw,13.5px);line-height:1;color:#e0c893}' +
      '.mufset-id{display:flex;align-items:center;gap:10px;flex-wrap:wrap;padding:12px 16px;margin-bottom:20px;' +
      'border:1px solid rgba(224,179,76,.18);border-radius:12px;background:rgba(255,255,255,.025)}' +
      '.mufset-id .lab{font-family:var(--serif);font-size:clamp(12.5px,0.85vw,13.5px);line-height:1;letter-spacing:.18em;color:#b8ab8c;white-space:nowrap}' +
      '.mufset-id .idv{flex:1;min-width:110px;font-size:clamp(12.5px,0.85vw,13.5px);color:#e0c893}' +
      '.mufset-id button{padding:6px 12px;border-radius:999px;border:1px solid rgba(224,179,76,.5);' +
      'background:rgba(224,179,76,.14);color:#f2d99a;font:inherit;font-size:clamp(11.5px,0.8vw,12.5px);cursor:pointer}' +
      '.mufset-id button.alt{border-color:rgba(255,255,255,.16);background:transparent;color:#a8a29a}' +
      '.mufset-switch{display:flex;align-items:center;gap:8px;cursor:pointer;user-select:none;white-space:nowrap}' +
      '.mufset-switch input{position:absolute;opacity:0;pointer-events:none}' +
      '.mufset-switch .trk{position:relative;width:38px;height:20px;border-radius:999px;background:rgba(255,255,255,.12);' +
      'border:1px solid rgba(224,179,76,.25);transition:.16s}' +
      '.mufset-switch .trk::after{content:"";position:absolute;left:2px;top:2px;width:14px;height:14px;border-radius:50%;' +
      'background:#b8ab8c;transition:.16s}' +
      '.mufset-switch input:checked + .trk{background:rgba(224,179,76,.35);border-color:rgba(224,179,76,.6)}' +
      '.mufset-switch input:checked + .trk::after{transform:translateX(18px);background:#f3cd7e}' +
      '.mufset-switch .txt{font-family:var(--serif);font-size:clamp(11.5px,0.8vw,12.5px);line-height:1;letter-spacing:.12em;color:#b8ab8c}' +
      '.mufset-tabs{display:grid;grid-template-columns:1fr 1fr;margin:0 0 16px;border:1px solid rgba(224,179,76,.22);' +
      'border-radius:9px;overflow:hidden;background:rgba(0,0,0,.18)}' +
      '.mufset-tabs button{padding:9px 0;border:none;background:none;color:#9a8f76;font-family:var(--serif);' +
      'font-size:clamp(13px,0.9vw,14px);line-height:1.4;letter-spacing:.12em;cursor:pointer;transition:.14s}' +
      '.mufset-tabs button + button{border-left:1px solid rgba(224,179,76,.18)}' +
      '.mufset-tabs button:hover{color:#f0dcae}' +
      '.mufset-tabs button.on{background:linear-gradient(180deg,#e8bb5c,#c99a36);color:#241a05;font-weight:700}' +
      '.mufset-body{min-height:300px;font-size:clamp(14px,0.95vw,15.5px);line-height:1.95;color:#d8ceb8;letter-spacing:.02em}' +
      '.mufset-body p{margin:0 0 10px}' +
      '.mufset-body ul{margin:0 0 10px;padding-left:18px}' +
      '.mufset-body li{margin:3px 0}' +
      '.mufset-h{font-family:var(--serif);font-size:17px;letter-spacing:.14em;color:#f3cd7e;margin:2px 0 8px}' +
      '.mufset-lead{color:#e2d8c2}' +
      '.mufset-rows{display:flex;flex-direction:column;margin:12px 0 10px}' +
      '.mufset-rows .row{display:grid;grid-template-columns:148px 1fr;gap:16px;align-items:baseline;padding:9px 0;' +
      'border-bottom:1px solid rgba(224,179,76,.10)}' +
      '.mufset-rows .row:last-child{border-bottom:none}' +
      '.mufset-rows b{font-family:var(--serif);font-size:clamp(12.5px,0.85vw,13.5px);line-height:1.5;font-weight:400;letter-spacing:.08em;color:#c9a44a;white-space:nowrap}' +
      '.mufset-rows span{font-size:clamp(13.5px,0.9vw,15px);line-height:1.7;color:#e9e2d2}' +
      '.mufset-list{margin:0 0 12px;padding-left:18px;font-size:clamp(13.5px,0.9vw,15px);line-height:1.95;color:#d8ceb8}' +
      '.mufset-callout{padding:12px 14px;margin:10px 0;border:1px solid rgba(224,179,76,.18);border-radius:10px;' +
      'background:rgba(224,179,76,.05);font-size:clamp(13px,0.9vw,14px);line-height:1.8;color:#e2d8c2}' +
      '.mufset-callout b{color:#f0dcae}' +
      '.mufset-fine{font-size:clamp(11.5px,0.8vw,12.5px);line-height:1.7;color:#9a8f76;margin-top:10px}' +
      '@media(max-width:640px){#mufSetBtn{right:12px;bottom:12px;height:42px;padding:0 14px;font-size:12px}' +
      '.mufset-card{padding:24px 18px 22px}.mufset-title{font-size:24px}' +
      '.mufset-rows .row{grid-template-columns:118px 1fr;gap:10px}}';
    document.head.appendChild(css);
  }

  var btn = document.createElement('button');
  btn.id = 'mufSetBtn';
  btn.type = 'button';
  btn.title = '设置';
  btn.setAttribute('aria-label', '设置');
  btn.textContent = '';
  btn.innerHTML = '<span class="ic">⚙</span><span>设置</span>';
  host.appendChild(btn);

  var panel = document.createElement('div');
  panel.id = 'mufSetPanel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-modal', 'true');
  panel.setAttribute('aria-label', '设置');
  panel.innerHTML =
    '<div class="mufset-card">' +
    '<button class="mufset-x" id="mufSetClose" type="button" aria-label="关闭">×</button>' +
    '<div class="mufset-kicker">M-UNIVERSE\'S FIGHT</div>' +
    '<div class="mufset-title">设 置</div>' +
    '<div class="mufset-rule"></div>' +
    '<div class="mufset-sound">' +
    '<span class="lab">声音</span>' +
    '<input id="mufSetVol" type="range" min="0" max="100" step="1" value="33">' +
    '<b class="val" id="mufSetVolVal">33</b>' +
    '<label class="mufset-switch"><input id="mufSetMuteChk" type="checkbox">' +
    '<span class="trk"></span><span class="txt">静音</span></label>' +
    '</div>' +
    /* ⭐ 2026-11-28：测试身份从 ☰ 菜单搬到这里 —— 那是对局内的菜单，标题页根本看不到，
       测试者在首页找不到"换码"的地方。 */
    '<div class="mufset-id">' +
    '<span class="lab">测试身份</span>' +
    '<span class="idv" id="mufSetId">未登记</span>' +
    '<button id="mufSetJoin" type="button">加入测试</button>' +
    '<button id="mufSetChange" type="button" class="alt">更换测试码</button>' +
    '<button id="mufSetRestore" type="button" class="alt">用恢复码登录</button>' +
    '</div>' +
    '<div class="mufset-tabs" role="tablist">' +
    '<button type="button" data-set-tab="credits" class="on" role="tab">制作名单</button>' +
    '<button type="button" data-set-tab="test" role="tab">测试说明</button></div>' +
    '<div class="mufset-body" id="mufSetCredits">' +
    '<div class="mufset-h">M-UNIVERSE\'S FIGHT / 万界归墟</div>' +
    '<p class="mufset-lead">一个关于「未完成的伟业」的卡牌对战原型。</p>' +
    '<div class="mufset-rows">' +
    '<div class="row"><b>设计 / 程序 / 文案</b><span>MUF 制作组（个人作品）</span></div>' +
    '<div class="row"><b>卡牌美术</b><span>AI 辅助生成 + 人工筛选与排版</span></div>' +
    '<div class="row"><b>音乐</b><span>「归墟」BGM 组曲（AI 生成）</span></div>' +
    '<div class="row"><b>来源 / 授权</b><span>见 README-测试者.md §五；公开部署前确认商用口径</span></div>' +
    '<div class="row"><b>音效</b><span>WebAudio 现场合成（0 字节素材）</span></div>' +
    '<div class="row"><b>引擎</b><span>自研 MUF Engine · 无第三方运行时</span></div>' +
    '<div class="row"><b>特别感谢</b><span>所有试玩与反馈的朋友</span></div>' +
    '</div>' +
    '<p class="mufset-fine">AI 生成内容按 EU AI Act / 加州 SB 942 披露。</p>' +
    '</div>' +
    '<div class="mufset-body" id="mufSetTest" style="display:none">' +
    '<div class="mufset-h">写给测试者</div>' +
    '<p class="mufset-lead">这是可玩原型，不是成品。你不需要打完，只需要记下「哪里让你犹豫 / 烦躁 / 看不懂」。</p>' +
    '<ul class="mufset-list">' +
    '<li>标准对战：1v1 人机；选预组 → 选统帅 → 开打。</li>' +
    '<li>征途：PvE 爬塔；八张牌循环，每关后抽 5 选 2。</li>' +
    '<li>第一次点击后才有声音（浏览器策略）；右下角 ⚙ 可调音量。</li>' +
    '</ul>' +
    '<div class="mufset-callout"><b>反馈请带：</b>模式 / 关卡 / 回合 / 卡组 / 你预期什么 / 实际发生了什么。截图更好。</div>' +
    '<p class="mufset-fine"><b>已知：</b>手机竖屏仅兜底；无联机、无云存档；部分统帅 Lv2/Lv3 立绘未接。</p>' +
    /* ⭐ 2026-11-28：正式首测 —— 反馈问卷放进「测试说明」，测试者不用问作者要链接 */
    '<div class="mufset-callout" style="margin-top:14px"><b>玩完请填反馈问卷（约 6 分钟）</b><br>'
    + '我们只想知道你在哪里卡住、哪张牌没看懂，不评价好坏。' +
    '<div style="margin-top:9px"><a href="https://wj.qq.com/s2/28860883/vhci" target="_blank" rel="noopener" '
    + 'style="display:inline-block;padding:7px 15px;border-radius:999px;border:1px solid rgba(224,179,76,.55);'
    + 'background:rgba(224,179,76,.16);color:#f2d99a;text-decoration:none;font-size:12.5px;letter-spacing:.04em">'
    + '打开问卷</a></div></div>' +
    '</div></div>';
  document.body.appendChild(panel);

  var refreshId = function () {
    var el = document.getElementById('mufSetId');
    var jb = document.getElementById('mufSetJoin');
    var cb = document.getElementById('mufSetChange');
    if (!el || !jb || !cb) return;
    var st = (window.MUF_REP && MUF_REP.identity) ? MUF_REP.identity() : { has: false };
    el.textContent = st.has ? ('已登记 · ' + (st.handle || st.uid)) : '未登记（对局不会上传）';
    jb.style.display = st.has ? 'none' : '';
    cb.style.display = st.has ? '' : 'none';
    if (st.has && !st.handle && MUF_REP.pullHandle) MUF_REP.pullHandle();
  };

  var open = function () {
    panel.classList.add('open');
    applyMufVol(mufVol());
    refreshId();
  };
  var close = function () { panel.classList.remove('open'); };
  btn.onclick = function (e) { e.stopPropagation(); open(); };
  panel.onclick = function (e) { if (e.target === panel) close(); };
  document.getElementById('mufSetClose').onclick = close;
  var jb0 = document.getElementById('mufSetJoin');
  if (jb0) jb0.onclick = function () { if (!window.MUF_REP) return; close(); MUF_REP.join(false); };
  var cb0 = document.getElementById('mufSetChange');
  if (cb0) cb0.onclick = function () { if (!window.MUF_REP) return; close(); MUF_REP.join(true); };
  var rb0 = document.getElementById('mufSetRestore');
  if (rb0) rb0.onclick = function () { if (!window.MUF_REP) return; close(); MUF_REP.restore(); };

  Array.prototype.forEach.call(panel.querySelectorAll('[data-set-tab]'), function (b) {
    b.onclick = function () {
      var k = b.getAttribute('data-set-tab');
      Array.prototype.forEach.call(panel.querySelectorAll('[data-set-tab]'), function (x) {
        x.classList.toggle('on', x === b);
      });
      document.getElementById('mufSetCredits').style.display = (k === 'credits') ? 'block' : 'none';
      document.getElementById('mufSetTest').style.display = (k === 'test') ? 'block' : 'none';
    };
  });

  var sl = document.getElementById('mufSetVol');
  sl.oninput = function () { applyMufVol(sl.value, true); };
  var chk = document.getElementById('mufSetMuteChk');
  chk.onchange = function () {
    var want = chk.checked;
    MUF_MUTE_MEM = want;
    try { localStorage.setItem('muf_mute', want ? '1' : '0'); } catch (e) { }
    if (!want && mufVol() === 0) applyMufVol(33); else applyMufVol(mufVol());
  };
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') close();
  });
  applyMufVol(mufVol());
  /* QA：?settings=1 直接打开设置面板（真机截图/回归用，不影响正常流程） */
  if (/[?&]settings=1/.test(location.search)) setTimeout(open, 350);
}

/* ---------------- 启动 ---------------- */
bindUi();
ensureSettings();
applyDevGate();          // ⭐ S1-1：先收开发入口，再渲染任何东西
renderVersionStamp();
// ⭐ S1-2 自愈：即使注入点以后又被挪到脚本之后，load 时也会补上一次
window.addEventListener('load', renderVersionStamp);
startMatch();
// ⭐ 启动即首页：startMatch 会隐藏标题屏，这里重新打开（打开 index.html 第一眼必须是首页）
$('#titleScreen').classList.add('open');
render();

/* ⭐ BGM：首页/图鉴曲（第一次点击后才会出声——浏览器要求手势解锁） */
try { BGM.play('home'); } catch (e) { }

/* ⭐ 2026-10-25 S3-15：首屏骨架收尾 —— 第一帧已经画完，撤掉 #bootVeil */
(function dropBootVeil() {
  var v = document.getElementById('bootVeil');
  if (!v) return;
  v.classList.add('out');
  setTimeout(function () { if (v.parentNode) v.parentNode.removeChild(v); }, 300);
})();

/* ⭐ 2026-10-25 S3-14：窄屏兜底 —— <1000 宽 或 <600 高 就拦一层，允许"仍然打开"越过 */
var NARROW_OK = false;
function applyNarrowGate() {
  var narrow = (window.innerWidth < 1000 || window.innerHeight < 600);
  if (document.body) document.body.classList.toggle('is-narrow', narrow && !NARROW_OK);
}
(function bindNarrowGate() {
  var g = document.getElementById('ngGo');
  if (g) g.onclick = function () { NARROW_OK = true; applyNarrowGate(); };
  window.addEventListener('resize', applyNarrowGate);
  applyNarrowGate();
})();
// 开发直链：?play=1 跳过标题；?screen=coach|win|lose；⭐ ?auto=N 自动点 N 步（供无头截图拍中盘）
(function () {
  var qs = new URLSearchParams(location.search);
  if (qs.get('play') === '1') $('#titleScreen').classList.remove('open');
  if (qs.get('screen') === 'coach') { $('#titleScreen').classList.remove('open'); openCoach(); }
  if (qs.get('screen') === 'win') previewEnd('win');
  if (qs.get('screen') === 'lose') previewEnd('lose');
  var n = parseInt(qs.get('auto') || '0', 10);
  if (n > 0) {
    for (var i = 0; i < n && G && G.winner === null; i++) {
      var ob = $('#opk');
      if (ob && ob.onclick) { ob.onclick(); continue; }
      var mb = $('#mainBtn');
      if (!mb || mb.disabled || !mb.onclick) break;
      mb.onclick();
    }
    render();
  }
})();

/* ============================================================================
 * 对局采集与上传（2026-11-27）
 * ----------------------------------------------------------------------------
 * 职责：测试码认领 / 三层战报组装 / 结算自动上传 / 失败队列补传 / 首次告知
 * 后端：https://muf-api.pages.dev（Pages 独立项目，非 workers.dev）
 * 设计：tools/muf-engine/MUF-数据回收与测试账号-实施设计-v1.md
 *
 * ⛔ 三条纪律
 *   ① 只旁听事件流（G.fx 批次）与读写 G.log，**不改任何判定**；
 *   ② 任何异常都必须被吞掉并 console.warn，绝不能影响对局；
 *   ③ 上传成功/失败对玩家都是一行小提示，失败静默入队。
 * ========================================================================== */
var MUF_REP = (function () {
  var API = 'https://muf-api.pages.dev';
  /* ⭐ 2026-11-28：团队码预填 —— 测试者不用手动抄码再粘。
     码不是密钥（人数上限由服务端 invites.max_uses 控），写在包里只为省一步；
     换码只改这一行（服务端建码返回的 8 位大写字母数字）。 */
  var TEAM_CODE = '6KQQY5F3';
  var K = { uid: 'muf_uid', tok: 'muf_token', hd: 'muf_handle', tel: 'muf_telemetry', q: 'muf_upload_q', seen: 'muf_tel_prompt' };
  var R = { cur: null };
  var MAX_Q = 20;

  function ls(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
  function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
  function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { } }
  function warn(m, e) { try { console.warn('[rep] ' + m, e || ''); } catch (e2) { } }

  function telemetryOn() { return ls(K.tel) !== '0'; }
  function hasId() { return !!ls(K.tok); }

  /* ---------------- 采集 ---------------- */

  /* extra（2026-11-28，征途用）：{runSeed, rank, level, totalLevels, hero}
   *   —— 征途的各关 `game.seed` 每关不同（run.seed + level*101），
   *      只靠 matches.id 串不成一次爬塔；把 run 级上下文写进 L0，事后才拼得回来。 */
  R.begin = function (game, deck, foe, extra) {
    try {
      if (!game) return;
      var p0 = game.players[0], p1 = game.players[1];
      var v = window.MUF_VERSION || {};
      R.cur = {
        startedAt: Date.now(),
        turn: 1,
        units: {},
        fx: [],
        debut: {},      // ⭐ 批次4：uid → 首次上场的回合
        energy: {},     // ⭐ 批次4：回合 → 双方剩余能量（留最后一次观测）
        meta: {
          version: v.version || 'dev', build: v.build || '', date: v.date || '',
          mode: (window.JRN && JRN.on) ? 'journey' : 'standard',
          seed: game.seed,
          startedAt: Date.now(), endedAt: 0, durationMs: 0,
          p0: { faction: p0.faction || '', deck: (deck && deck.name) || '', cmd: (p0.commanderIds || [])[0] || '', city: 0, max: 0 },
          p1: { faction: p1.faction || '', deck: (foe && foe.name) || '', cmd: (p1.commanderIds || [])[0] || '', city: 0, max: 0 },
          firstPlayer: game.token, turns: 0, winner: null,
          /* node 走 D1 的 node 列（征途 = 关卡号 1..7；标准 = null） */
          node: (extra && extra.level != null) ? extra.level : null,
          run: extra || null
        }
      };
    } catch (e) { warn('begin', e); R.cur = null; }
  };

  R.onFx = function (batch) {
    try {
      if (!R.cur || !batch || !batch.length) return;
      var turn = (window.G && G.turn) || R.cur.turn || 1;
      R.cur.turn = turn;
      /* ⛔⛔ 2026-11-27 实测修：`pairSeq` 每场战斗都从 11 重新开始（pseq 在 resolveCombat 内计数），
       *   只按 pairSeq 分组会把**上一场战斗的第 1 轨**和这一场的合并成一条
       *   （实测：同一条 beat 里出现 143→133 与 180→172 两组不同对位）。
       *   ⇒ 每个批次（= 一次 run）一个自增 bid，分组键 = bid + pairSeq。 */
      var bid = (R.cur.bid = (R.cur.bid || 0) + 1);
      for (var i = 0; i < batch.length; i++) {
        var e = batch[i], c = {};
        for (var k in e) { if (Object.prototype.hasOwnProperty.call(e, k)) c[k] = e[k]; }
        c.r = turn;
        c.b = bid;
        R.cur.fx.push(c);
        if (e.name && e.uid != null) {
          /* ⚠️ hurt/strike 先于 die 到达，且不带 cardId；若首次占位时不回填，cardId 就永久丢失。
           *   ⇒ 已存在但缺 c 时补写。 */
          var uu = R.cur.units[e.uid];
          if (!uu) R.cur.units[e.uid] = { n: e.name, f: (e.owner === 0 ? 'p0' : 'p1'), c: e.cardId || null };
          else if (!uu.c && e.cardId) uu.c = e.cardId;
        }
      }
      /* ⭐ 批次4（2026-11-27）：每批顺带记两样东西，用来回答"AI 弱在哪"——
       *   ① 谁第一次上战场（debut）→ 算卡牌存活拍数（阵亡事件只知道死，不知道何时上场）
       *   ② 本回合双方剩余能量（每批覆盖，保留该回合最后一次观测 ≈ 回合末）→ 看是否在浪费资源
       *   ⛔ 纯读 G，不写任何状态。 */
      var gg = window.G;
      if (gg && gg.players) {
        for (var pi = 0; pi < 2; pi++) {
          var pl = gg.players[pi];
          if (!pl || !pl.field) continue;
          for (var si = 0; si < pl.field.length; si++) {
            var fu = pl.field[si];
            if (fu && fu.uid != null && R.cur.debut[fu.uid] === undefined) {
              R.cur.debut[fu.uid] = turn;      // ⛔ 不进 fx：L2 的 raw.fx 必须保持"引擎原样"
            }
          }
        }
        R.cur.energy[turn] = { p0: gg.players[0].energy, p1: gg.players[1].energy };
      }
    } catch (e) { warn('onFx', e); }
  };

  /* L1 投影：把事件流压成「逐拍条目」，顺序保留（顺序本身是信息） */
  function buildBeats(fx) {
    var out = [], bySeq = {};
    var keyOf = function (e) { return (e.b || 0) + '|' + (e.pairSeq || 0); };
    for (var i = 0; i < fx.length; i++) {
      var e = fx[i];
      if (e.t === 'strike') {
        var key = keyOf(e);
        var b = bySeq[key];
        if (!b) {
          b = { r: e.r, l: (e.lane == null ? null : e.lane), s: (e.phase === 'quick' ? 'q' : 'n'),
                a: e.atk, d: e.def, n: e.n, h: null, p: e.pairSeq };
          bySeq[key] = b; out.push(b);
        } else {
          b.a2 = e.atk; b.d2 = e.def; b.n2 = e.n;
        }
      } else if (e.t === 'hurt') {
        var b2 = bySeq[keyOf(e)];
        var real = (e.real == null ? e.n : e.real);
        if (b2) {
          if (b2.d != null && b2.d === e.uid && b2.h == null) b2.h = real;
          else if (b2.d2 != null && b2.d2 === e.uid && b2.h2 == null) b2.h2 = real;
          else if (b2.a != null && b2.a === e.uid && b2.ha == null) b2.ha = real;
          else out.push({ r: e.r, x: 'dmg', u: e.uid, n: real, p: e.pairSeq || 0 });
        } else {
          out.push({ r: e.r, x: 'dmg', u: e.uid, n: real });
        }
      } else if (e.t === 'die') {
        out.push({ r: e.r, x: 'die', u: e.uid });
      } else if (e.t === 'city') {
        out.push({ r: e.r, x: 'city', l: (e.lane == null ? null : e.lane), c: e.idx, n: e.n });
      }
    }
    return out;
  }

  function build(cur, game) {
    var p0 = game.players[0], p1 = game.players[1], m = cur.meta;
    m.endedAt = Date.now();
    m.durationMs = m.endedAt - m.startedAt;
    m.turns = game.turn;
    m.winner = game.winner;
    m.firstPlayer = game.token;
    /* ⛔ 标准模式的城邦允许为负（`clampCityHp` 只在征途开）——实测出现过 p1_city=-3。
     *   ⇒ 上报归一化到 0，溢出量单独记 over：既不丢信息，也不会让统计把负数当真实血量。 */
    m.p0.city = Math.max(0, p0.cityHp); m.p0.max = p0.maxCityHp;
    m.p0.over = p0.cityHp < 0 ? -p0.cityHp : 0;
    m.p1.city = Math.max(0, p1.cityHp); m.p1.max = p1.maxCityHp;
    m.p1.over = p1.cityHp < 0 ? -p1.cityHp : 0;
    /* ⭐ 批次4：诊断字段（回答"AI 弱在哪"，不是平衡数据） */
    m.debuts = cur.debut;          // uid → 首次上场回合（算存活拍数）
    m.energyByTurn = cur.energy;   // 回合 → 双方剩余能量（看是否浪费）
    /* 补全 uid→卡面：事件里只有阵亡/受伤过的单位，活着的在这里扫 */
    [p0, p1].forEach(function (p, idx) {
      var all = [].concat(p.hand || [], p.deck || [], p.bench || [], p.field || [], p.discard || []);
      all.forEach(function (c) {
        if (c && c.uid != null && !cur.units[c.uid]) {
          cur.units[c.uid] = { n: c.name, f: 'p' + idx, c: c.cardId || c.id || null };
        }
      });
    });
    return {
      schemaV: 1,
      meta: m,
      units: cur.units,
      beats: buildBeats(cur.fx),
      raw: { log: (game.log || []).slice(), fx: cur.fx },
      mismatch: false
    };
  }

  /* ---------------- 上传 ---------------- */

  function enqueue(p) {
    try {
      var q = JSON.parse(ls(K.q) || '[]');
      q.push(p);
      while (q.length > MAX_Q) q.shift();
      lsSet(K.q, JSON.stringify(q));
    } catch (e) { warn('enqueue', e); }
  }

  function post(payload, quiet) {
    var tok = ls(K.tok);
    if (!tok) return;
    var opt = { method: 'POST', headers: { 'Content-Type': 'application/json', 'Authorization': 'Bearer ' + tok }, body: JSON.stringify(payload) };
    var ctrl = null, to = null;
    try { ctrl = new AbortController(); opt.signal = ctrl.signal; } catch (e) { }
    if (ctrl) to = setTimeout(function () { try { ctrl.abort(); } catch (e) { } }, 8000);
    fetch(API + '/api/matches', opt).then(function (r) { return r.json(); }).then(function (j) {
      if (to) clearTimeout(to);
      if (!j || !j.ok) throw new Error((j && j.reason) || 'bad');
      if (!quiet) toast('<span class="tag">对局</span>已记录', 1500);
    }).catch(function (e) {
      if (to) clearTimeout(to);
      warn('upload fail, queued', e);
      enqueue(payload);
    });
  }

  R.flush = function () {
    try {
      if (!hasId() || !telemetryOn()) return;
      var q = JSON.parse(ls(K.q) || '[]');
      if (!q.length) return;
      lsSet(K.q, '[]');
      q.forEach(function (p) { post(p, true); });
    } catch (e) { warn('flush', e); }
  };

  R.finish = function (game) {
    try {
      if (!R.cur || !game) return;
      var cur = R.cur; R.cur = null;
      if (!telemetryOn() || !hasId()) return;
      if (game.winner === null) return;            // 未分胜负不上传
      if (game.tutMatch) return;                   // 教学局不上传
      post(build(cur, game));
    } catch (e) { warn('finish', e); }
  };

  /* ---------------- 认领界面 ---------------- */

  function overlay(html, onMount) {
    var d = document.createElement('div');
    d.id = 'repOv';
    d.style.cssText = 'position:fixed;inset:0;z-index:360;background:rgba(8,7,6,.72);display:flex;'
      + 'align-items:center;justify-content:center;padding:20px;font:13px/1.7 var(--ui,sans-serif);color:#e8e2d6';
    d.innerHTML = '<div style="width:min(420px,100%);background:rgba(16,14,11,.98);border:1px solid rgba(224,179,76,.35);'
      + 'border-radius:14px;padding:22px 22px 18px;box-shadow:0 18px 60px rgba(0,0,0,.6)">' + html + '</div>';
    document.body.appendChild(d);
    d.addEventListener('click', function (ev) { if (ev.target === d) close(); });
    function close() { if (d.parentNode) d.parentNode.removeChild(d); }
    d.querySelectorAll('[data-close]').forEach(function (b) { b.onclick = close; });
    if (onMount) onMount(d, close);
    return d;
  }

  var INP = 'width:100%;box-sizing:border-box;margin:6px 0 12px;padding:9px 11px;border-radius:8px;'
    + 'border:1px solid rgba(224,179,76,.35);background:rgba(0,0,0,.35);color:#f0e9da;font:inherit;outline:none';
  var BTN = 'padding:8px 16px;border-radius:8px;border:1px solid rgba(224,179,76,.5);'
    + 'background:rgba(224,179,76,.14);color:#f2d99a;font:inherit;cursor:pointer';
  var BTN2 = 'padding:8px 14px;border-radius:8px;border:1px solid rgba(255,255,255,.16);'
    + 'background:transparent;color:#a8a29a;font:inherit;cursor:pointer';

  function openJoin(restoreMode, changing) {
    var title = restoreMode ? '用恢复码登录' : (changing ? '更换测试码' : '加入测试');
    var body = restoreMode
      ? '<p style="margin:0 0 4px;color:#a8a29a">粘贴之前那串恢复码（64 位）。</p>'
        + '<input id="repTok" placeholder="恢复码" style="' + INP + '">'
      : (changing ? '<p style="margin:0 0 8px;color:#e0b34c;line-height:1.6">换码会换成一个新身份：已经上传的几局仍挂在旧名字下，不会搬过来。</p>' : '')
        + '<p style="margin:0 0 4px;color:#a8a29a">测试码已填好，填个昵称就能开始。</p>'
        + '<input id="repCode" value="' + TEAM_CODE + '" placeholder="测试码" maxlength="12" style="' + INP + '">'
        + '<input id="repName" value="' + (changing ? (ls(K.hd) || '') : '') + '" placeholder="昵称" maxlength="24" style="' + INP + '">';
    var d = overlay(
      '<h3 style="margin:0 0 10px;font-size:15px;color:#f2d99a;font-weight:500">' + title + '</h3>'
      + body
      + '<div id="repMsg" style="min-height:18px;color:#e08a7a;font-size:12px"></div>'
      + '<div style="display:flex;gap:10px;justify-content:flex-end;margin-top:12px">'
      + '<button data-close style="' + BTN2 + '">取消</button>'
      + '<button id="repGo" style="' + BTN + '">确认</button></div>',
      function (root, close) {
        var go = root.querySelector('#repGo'), msg = root.querySelector('#repMsg');
        /* ⭐ 码已预填 ⇒ 光标直接落在名字框，回车即提交（测试者只需输入名字） */
        var nm = root.querySelector('#repName');
        if (nm) {
          try { nm.focus(); } catch (e) { }
          nm.addEventListener('keydown', function (ev) { if (ev.key === 'Enter') { ev.preventDefault(); go.click(); } });
        }
        go.onclick = function () {
          go.disabled = true; msg.textContent = '';
          if (restoreMode) {
            var tok = (root.querySelector('#repTok').value || '').trim().toLowerCase();
            if (!/^[a-f0-9]{64}$/.test(tok)) { msg.textContent = '恢复码格式不对（应为 64 位十六进制）'; go.disabled = false; return; }
            fetch(API + '/api/me', { headers: { 'Authorization': 'Bearer ' + tok } }).then(function (r) { return r.json(); })
              .then(function (j) {
                if (!j || !j.ok) throw new Error('无效');
                lsSet(K.tok, tok); lsSet(K.uid, j.userId); lsSet(K.hd, j.handle || ''); lsSet(K.tel, '1');
                close(); toast('<span class="tag">已恢复</span>' + j.handle + ' · 共 ' + j.matches + ' 局', 2600);
                R.flush();
              }).catch(function () { msg.textContent = '恢复码无效或已失效'; go.disabled = false; });
            return;
          }
          var code = (root.querySelector('#repCode').value || '').trim().toUpperCase();
          var name = (root.querySelector('#repName').value || '').trim() || '测试者';
          if (code.length < 4) { msg.textContent = '请填测试码'; go.disabled = false; return; }
          fetch(API + '/api/claim', {
            method: 'POST', headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ code: code, handle: name })
          }).then(function (r) { return r.json(); }).then(function (j) {
            if (!j || !j.ok) {
              var map = { code_invalid: '测试码不存在', code_expired: '测试码已过期', code_full: '测试码已用完', code_revoked: '测试码已作废' };
              throw new Error(map[j && j.reason] || '登记失败');
            }
            lsSet(K.tok, j.token); lsSet(K.uid, j.userId); lsSet(K.hd, j.handle || name);
            lsSet(K.tel, '1'); lsSet(K.seen, '1');
            close();
            toast(changing
              ? '<span class="tag">已更换</span>' + (j.handle || name) + ' · 之后的局记在新身份下'
              : '<span class="tag">已登记</span>' + (j.handle || name) + ' · 对局会自动记录', 3000);
          }).catch(function (e) { msg.textContent = e.message || '登记失败，稍后再试'; go.disabled = false; });
        };
      }
    );
  }

  /* 首次告知条（底部一条，不遮游戏；选择后不再自动出现） */
  R.prompt = function () {
    try {
      if (ls(K.seen)) return;
      if (document.getElementById('repBar')) return;
      var d = document.createElement('div');
      d.id = 'repBar';
      /* ⛔ 2026-11-27 U2 回归：挂在 body 上会被判「浮层外可见按钮」（泄漏 repYes/repNo）。
       *   ⇒ 挂进 #titleScreen 内部（成为标题浮层的一部分），只在标题页出现。 */
      d.style.cssText = 'position:absolute;left:12px;right:12px;bottom:16px;z-index:5;max-width:640px;margin:0 auto;'
        + 'background:rgba(16,14,11,.97);border:1px solid rgba(224,179,76,.35);border-radius:12px;'
        + 'padding:12px 14px;font:12px/1.6 var(--ui,sans-serif);color:#cfc8bb;display:flex;gap:12px;align-items:center;flex-wrap:wrap';
      d.innerHTML = '<span style="flex:1 1 220px">测试版会记录对局数据用于平衡分析，不含个人信息。</span>'
        + '<button id="repYes" style="' + BTN + '">加入测试</button>';
      var host = document.getElementById('titleScreen') || document.body;
      host.appendChild(d);
      d.querySelector('#repYes').onclick = function () {
        lsSet(K.seen, '1'); d.parentNode.removeChild(d); openJoin(false);
      };
    } catch (e) { warn('prompt', e); }
  };

  /* 身份查询 / 入口（首页 ⚙ 设置面板用；☰ 菜单入口已于 2026-11-28 移除） */
  R.identity = function () {
    return { has: hasId(), handle: ls(K.hd) || '', uid: ls(K.uid) || '' };
  };
  /* 老客户端只存了 uid/token、没存 handle ⇒ 补拉一次，面板才显示得出"是谁" */
  R.pullHandle = function () {
    if (!hasId() || ls(K.hd)) return;
    try {
      fetch(API + '/api/me', { headers: { 'Authorization': 'Bearer ' + ls(K.tok) } })
        .then(function (r) { return r.json(); })
        .then(function (j) { if (j && j.ok && j.handle) lsSet(K.hd, j.handle); })
        .catch(function () { });
    } catch (e) { }
  };
  R.join = function (changing) { openJoin(false, changing); };
  R.restore = function () { openJoin(true); };

  /* 启动：补传积压 + 首次告知 */
  R.boot = function () {
    try {
      /* 旧版有"不参与"开关，会留下 tel='0'；取消开关后一律回到默认上传 */
      if (ls(K.tel) === '0') lsDel(K.tel);
      R.pullHandle();
      R.flush();
      setTimeout(function () { R.prompt(); }, 1200);
    } catch (e) { warn('boot', e); }
  };

  if (typeof window !== 'undefined') {
    window.MUF_REP = R;
    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', R.boot);
    else setTimeout(R.boot, 600);
  }
  return R;
})();
