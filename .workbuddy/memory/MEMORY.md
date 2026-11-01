# MUF 项目 · 长期约定（project MEMORY）

> **本文件只留跨会话必须遵守的约定**。设计/数值以根 `README.md` + `01`–`07` + 主表 xlsx 为准；引擎细则见 `tools/muf-engine/README.md`；踩坑见 `.workbuddy/memory/YYYY-MM-DD.md`。

## 总原则
1. 数值冻结（Δ 离群挂账；冻结 ≠ 容忍算错）；引擎化完成前不跑胜率模拟，全库「实测/胜率」引用即失效。
2. 无冲突待办自己判并登记，不拿来问。
3. 废弃口径 = 标记不重写；`archive/`、`其他-零价值留档/`、`07/M-UNIVERSE'S FIGHT.md` 一律不改。
4. ⛔ PDF 不反复重跑；未要求不动 PDF。
5. ⛔ **「现状盘点」类文档每条状态必须带闸门名或行号**，改完当轮回来改（`MUF-演出与特效总表-v1.md` §12 吃过一次亏：10-29 的 5 条结论 10-30 就作废，却挂着当现状，差点照旧结论返工）。看到"未接线/没有/不支持"这类断言，先 grep 再信。

## 权威源与目录
- 主表 `MUF-完整卡牌清单-v1.xlsx` = 唯一卡牌源；`tools/muf-engine/` = ⭐现行引擎；`00-作品集总纲/` = 对外交付唯一出口。
- UI 源码 = `tools/muf-engine/ui/ui_v2.js`（**不是** `demo/index.html`）。

## 维护命令
- ⭐ **改 demo 三步缺一不可**：`splice_ui_v2.py` → `sync_demo.py` → **`inline_art.py`（必须最后，会重建内联图）**。改 `core/`/`data/` 后跑 `sync_demo.py`（`--check` 校验 4/4）。改预组先跑 `make_precons_js.py`。
- ⭐ **发布构建**：`./.venv/Scripts/python.exe tools/release/build.py` → `dist/index.html`（`window.MUF_VERSION` 必须注入在 `</head>` 前）；`node tools/release/smoke.js`。
- ⭐ **可感知性闸门**：`export NODE_PATH=<managed node_modules> && node tools/muf-engine/probe_ux.js [--only Uxx] [--target dist/index.html]`（playwright-core + 本机 Edge，不下载 chromium）。新断言必须反证；判据落在玩家可见层（祖先链可见性 / elementFromPoint / 可见文本），只看 class 必假绿。
- 主表 `./.venv/Scripts/python.exe tools/xlsx构建工具/rebuild.py`（系统 python 无 openpyxl/Pillow）；WPS `et.exe` **绝不 kill**。
- 反证器 `bash verify_fixes.sh`：**绝不能与其他闸门并发跑**。
- 体验修复台账 = `过程记录/MUF-游戏体验修复日志-v1.md`（每条完成须同步 §0/§2/§3/CHANGELOG/memory）。
- ⛔ **写入 memory / 台账 / CHANGELOG 后必须复读新增行**：重点校验其中的**提交号 / dist SHA / 领先提交数 / 闸门读数**。这类硬事实**过期最快且没有任何闸门会报警**（实测：dist SHA 被 `e5648de` 静默重建覆盖，台账记的仍是旧值；"本地领先 4 提交"实际已变 9）。下工前回头核一遍，别让旧数字变成下次误判的依据。
- Git：私有仓 `github.com/Raccoon-linchupeng/muf-studio`。⚠️ 推 GitHub 必须走代理 `127.0.0.1:7897`。远端/部署需用户授权。

## 引擎铁律
- 军营 7 槽 / 战场 5 槽（空槽 null）；数量只用 `M.benchCount/M.fieldCount`。
- 军营满：`pushBench(g,p,u,slot,opts)`（`opts.summon` 溢出消失 / `opts.replaceUid` 替换 / 都不传回落最弱）；UI 走 `#benchPick` 七选一。
- 位置表铁律：`ui_v2.js` 的 `layout()` 是唯一位置表；草稿只提前搬位 + `.ghost`。
- **演出层 = 引擎状态差重放**（snap→run→diffEvents→playEvents）；⛔ 动画不参与判定。
- `liveStack(g)` ≠ `g.stack.length`；栈非空只能打同步/瞬时或过牌。
- 城池伤害唯一入口 `damageCity()`；AOE 也扩散（唯一例外=打城池）；结算序 `dmgOrder`。
- 统帅 = 单位牌（`isCommander`，等级在 `u.level`）；同名才升级，异名新上场；≤2 阵营。
- 界面交互零几何测量（HTML5 拖放 + 点击路径并存）。
- ⛔ **飘在卡面上的临时视觉（飘字 / 爆光 / 光环）统一挂 `document.body` + `position:fixed`**。理由只有一条硬的：`.dmgnum` 挂 `.niche`（`overflow:hidden`）会被裁——这条是**真实时间 + 5×5 命中测试**证明的（台账 #47 / U36）。其余位置照用是为了统一与稳妥，**不是因为容器有问题**。
  - ✏️ **改判留痕（10-30）**：曾记「`.castburst` 挂 `#battle` 完全画不出来，换纯红 + z-index 9999 也没用」——**该结论已作废**。那两个观测都来自「暂停动画后截图」，而暂停只更新计算样式、不重绘（见下一条）。真实播放实测：`.castburst.go` 挂 `#battle`（`overflow:hidden; z-index:11`）**画得出来**，金色光正常显示。**别再基于暂停截图判定可见性。**
- ⛔ 截图/验证动画**不能靠 `document.getAnimations().pause()`**：它只更新计算样式、不重绘（`getComputedStyle` 已是 `translateX(-26px)`，画面上卡一动没动）。正解 = 时间常数 + `animation-duration` **整体放慢 N 倍**后真实播放再截。另注：先演后画会在 ~420ms 重建 DOM 冲掉动画，截图期间要临时封住 `window.render`。

## 文案 UI 口径
- ⛔ 玩家可见文案不得出现「拍 N」（编号只在 ☰ 开发视图）；用「摆人出击 / 分配格挡 / 结束回合」。
- ⛔ 不许用"加字"解决问题：按钮不加副标题、不写元语言；分类靠位置 + 形状（金色胶囊=推进，方角按钮=动作）。
- 首页 = 静态预渲染（`.title-sub` + `#menuStart/#menuTut/#menuDex/#menuShop` + 隐藏 `#skipCoachBtn` 就是终态，**不要再加运行时重建首页**）。

## 测试可信度（⛔ 防假绿）
- 假绿三来源：兜底吞异常 / DOM 桩造元素 / 加载路径与浏览器不一致。**新测试必须反证**。
- jsdom 不算样式表：显隐/层级必须断言 `getComputedStyle`（display/opacity/pointer-events）。
- 闸门只覆盖卡效果层，系统规则多处零覆盖 ⇒ 「全绿」≠ 规则对。
- `params.json` 引擎根本不读（`R`/`CITY` 硬编码在 `engine.js`）⇒ 改它无效。
- ⛔⛔ **重型闸门必须串行跑**：`probe_ux`(3min) / `probe_tutorial` / `ui_stress`(jsdom) 并发 ⇒ jsdom 连第 0 步都走不完，报「uid 重复 / pending=opening / 0 步」的**假红**。看到疑似回归，先隔离重跑 + 基线比对，别急着归因。
- ⛔⛔ **做"回退基线"不要 `git checkout -- <源文件>`**（多会话并行时会冲掉别人的未提交改动）。正解：构建产物 `demo/index.html` 临时另存 → 生成基线 → 用副本还原；或走支持 `--target` 的闸门指向临时副本。
- 判「元素可见」的新招：`.dmgnum` 这类带 `pointer-events:none` 的元素 `elementFromPoint` 永远打不到 ⇒ 取样期临时置 `auto`、取完还原，用「命中顺序=绘制顺序」一次测出**裁切**与**遮挡**。见 U36。
- 新闸门务必带**对照组**（同城事件换一个宿主再测一遍）：对照也不达标 = 量具坏了，不是修好了。

## 美术
- 常规 103/103 + 军备 12/12 **全齐**；统帅 Lv1 12 张有图未接线，Lv2 8/12、Lv3 4/12。
- 全部 `512×682 q88`；管线：去水印→回 3:4→降细粒→L 通道调色（顺序不可换；⛔ 不用"统一曝光"）。
- 闸门 `mockups/gate_check.py`；**G3 分档**：沙河/苍穹 0.36 · 赤壁 0.48 · 镜庭 ≤0.65 · 军备 0.46–0.54。
- ⛔⛔ 定影靶值不可跨阵营复用；「冷」≠「暗」，冷感靠色温。
- **调子 v2**：魔戒式电影感 —— 体积光穿雾、暗部抬亮、低饱和莫兰迪（青灰蓝底+赭石暖）、哑光、中远景人物约占 1/4。忌死黑/硬边单主光/高饱和橙/贴脸满幅。
- 写提示词前必读 `05-阵营与决策/MUF-四城视觉主题-v1.md` + 苍穹 + **镜庭 v2**（v1 ⛔ 作废）。
- 卡面排版口径见下节，改卡面必读。

### 卡面排版定稿
- 底部三段条：左⚔ / 中类型文字 / 右❤；法术两侧留空、中为「瞬时法术」（棋盘卡 `.cc` 沿用旧排版）。
- 特性：立绘区内底部居中 + 小图标（手牌 17px / 棋盘 13px），不折叠 +N，四类卡面统一。
- 军备：费用仍用 `.costgem` 金色宝钻；单位身材走三段条；`effect` 为 "0/2" 这类身材串时不再当效果打印。
- 统帅卡面只显示本名，称号进详情 `.dttl`。已删：法术速度徽章、右下 ⓘ 按钮。

## 弃牌堆
数量可见 / **内容不可查看**；取回=随机且卡面须写「随机取回 1 张」；弃牌成本=手牌手选；条件不满足→不可打出+给原因。v1 仅 SD-13 读取。

## 路线与状态
- **近期 = 作品集 v1.0 ≥90%**（尺子：`00-作品集总纲/作品集版v1.0-完成度自评表-v1.md`）。**远期 = Godot**，铁律：先作品集 90%+ 再转 Godot。
- 版本仍 **`0.1.0-alpha.1`**；用户 2026-10-24 否决"美术齐了就升 0.2.0"，别重提。
- 线上 `https://muf-demo.pages.dev`；更新 = Cloudflare 后台传 `dist` 文件夹（本机无 wrangler/CF token）。
- 教学关卡 v4（目标驱动 TUT_GOALS）；卡组配置 P1 + P2 四步编辑器已上线（闸门 `probe_deckcfg.js` / `probe_deckedit.js`）。
- 首次上手 15 条：14 完成 · #09 挂起（用户自行设计，勿照 v2 原型）· #10/#11 裁决不修。
- 常规闸门：`card_test` · `ui_test` · `arm_test` · `sim_scenarios` · `ui_stress` 30 · `headless` 300 · `probe_tutorial` 5 · `probe_ux` 30（U0–U36）· 其余 probe_* 。
- ⚠️ 2026-10-29 起 `card_test`(9 红) / `arm_test`(抛异常) / `sim_scenarios`(2/3) / `probe_tutorial`(C 红) 处于**规则迁移半成品**状态，跑之前先看 `.workbuddy/memory/2026-10-29.md`，别当成自己的回归。
- 多会话并行时：改完尽快提交并只在自己那份文件上动手；临时脚本用完即删，别留在已被 `commit` 的位置。
- 演出审计素材：`tools/muf-engine/MUF-演出与特效总表-v1.md`（含 §12 二审增补 S1–S5）+ `过程记录/MUF-演出优化方案集-v1.html`（Q1–Q7 + 结算节奏模拟器）+ `过程记录/MUF-Godot迁移-演出收益评估-v1.html`。**21 条问题的优先级排序只在 10-29 的对话里**（P0 四条：飘字被裁〔已修〕/ 结算顺序倒置 / 确认防守零延迟 / `retreatOut` 未接线），下次开工前照这个序推进。
