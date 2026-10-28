# MUF 项目 · 长期约定（project MEMORY）

> **细节不在这里**：设计/数值以 根 `README.md`（索引+定稿速查，冲突以此为准）+ `01`–`07` + 主表 xlsx 为准；引擎细则见 `tools/muf-engine/README.md`；过程踩坑见 `.workbuddy/memory/YYYY-MM-DD.md`。本文件只留**跨会话必须遵守的约定**。

## ⭐ 总原则（最高优先级）
1. **接受超模，数值冻结**（Δ 离群挂账；冻结 ≠ 容忍算错的数）。
2. **引擎化完成前不跑胜率模拟**；全库「实测/胜率/极差」封存，引用即失效（纯机制论证除外）。
3. 无冲突待办自己判并登记，不拿来问。
4. 废弃口径 = 标记不重写（术语表 §十一；承重文档加 ⛔ 横幅）；`archive/`、`其他-零价值留档/`、`07/M-UNIVERSE'S FIGHT.md` 一律不改。

## ⭐ 目录与权威源
- 主表 = 唯一权威卡牌源：根 `MUF-完整卡牌清单-v1.xlsx`；根 `README.md` = 索引；`00-作品集总纲/` = 对外交付唯一出口；`tools/muf-engine/` = ⭐现行引擎。
- ⛔ PDF 不反复重跑；未要求不动 PDF。

## ⭐ 维护命令（照此执行，别发明新路径）
- ⭐ **体验修复日志（2026-10-24 起）**：`过程记录/MUF-游戏体验修复日志-v1.md` = 15 条上手问题的**唯一进度台账**；每完成一条必须同步四件事（§0 总览状态 + §2 追加一节 + §3 新发现 + CHANGELOG/memory）。改判写 §1，不改写历史。
- ⭐ **可感知性闸门（2026-10-24 新增）**：`probe_ux.js`（U0/U1/U2/U3/U10/U11/U12）。跑法：`export NODE_PATH=<managed node_modules> && node tools/muf-engine/probe_ux.js [--only U12] [--target dist/index.html]`；依赖 `playwright-core` + 本机 Edge（`channel:'msedge'`，**不下载 chromium**）。⛔ 新断言必须做反证（构造坏版本变红），且判据要落在"玩家可见层"（祖先链可见性 / elementFromPoint / 可见文本），只看 class 必假绿。
- ⭐ **发布构建**：`./.venv/Scripts/python.exe tools/release/build.py` → `dist/index.html`（注入 `window.MUF_VERSION`，**必须注入在 `</head>` 前**，否则 UI 立即执行的 `renderVersionStamp()` 读到 undefined）+ robots/_headers/SHA256；`node tools/release/smoke.js` 冒烟。构建戳显示在 ☰ 菜单底部。
- ⚠️ **本机 python 无 Pillow**：`inline_art.py` 必须用 `.venv/Scripts/python.exe`（`.venv` 已 ignored）。`splice_ui_v2.py` 会重写 UI 块并**抹掉内联图**，之后必须跑 `inline_art.py`；三步顺序仍为 splice → sync → inline。
- 主表：`./.venv/Scripts/python.exe tools/xlsx构建工具/rebuild.py`（openpyxl 在 .venv；系统 python 没有）；recalc 判据 = JSON status/total_errors；锁占用者是 WPS `et.exe` **绝不 kill**。
- 改 `core/`/`data/` 后必跑 `python tools/muf-engine/sync_demo.py`（`--check` 只校验）。
- ⛔⭐ **demo 构建三步缺一不可**：`splice_ui_v2.py` → `sync_demo.py` → **`inline_art.py`（必须最后）**；直接改 `demo/index.html` 的 UI 块会被下次 splice 抹掉；UI 源码 = `tools/muf-engine/ui/ui_v2.js`（2026-10-18 从 `.workbuddy/tmp/` 迁入，别再往 tmp 写）。
- ⭐ **预组是第 4 段 SYNC**：`data/precons_v1.json`（权威）→ `make_precons_js.py` → `data/precons_v1.js` → `sync_demo.py` 内联（`--check` 显示 4/4）。改预组必须跑 `make_precons_js.py`，否则 demo 里还是旧数据。
- 卡面排版自检（本机无 Playwright）：`python make_cardface_check.py` → `mockups/proto-cardface-real.html`（抽 demo 真 CSS + ensureStyles + KWICON，渲染手牌/军备/棋盘三类）
- 反证器：`bash verify_fixes.sh`（必须 bash）；**绝不能与其他闸门并发跑**（种 bug→还原，并发会读到中间态 ⇒ 假红）；跑完补跑一次 `sync_demo.py`。
- 本机限制：node 不能起子进程；无头浏览器时好时坏不可依赖；`params.json`/`engine.js`/`demo/index.html` **现为 LF**（2026-10-17 实测 `\r` 计数 0，旧记录"CRLF"已过期）。
- ✅ **私有仓已建（2026-10-19）**：`.git` 已存在，`main` 分支，基线 `99d9393` + tag `v0.0.1-import`（344 文件 / 39MB）。日常用 `git status` + 小步 commit；`.workbuddy/tmp/backup_*` 退为临时草稿。**远端已建并 push（2026-10-20）**：`github.com/Raccoon-linchupeng/muf-studio`（私有）；`main` 已推，tag `v0.0.1-import` → 基线 `99d9393`。
## ⭐ 首次上手体验 15 条（2026-10-25/26 收口）
台账 = `过程记录/MUF-游戏体验修复日志-v1.md`。**14 条完成 · #09 挂起（用户自行设计，勿照 v2 原型实现）· #10/#11 用户裁决不修**（数据与备选方案留在台账 §1）。闸门 `probe_ux` **19/19**（U0–U23），dist `bf87d2ca`。

## ⭐ 引擎铁律
- 军营定长 7 槽 / 战场定长 5 槽（空槽 null）；数量判据只用 `M.benchCount/M.fieldCount`，不用 `.length`。
- ⭐ **军营满（裁决 1，2026-10-19 落地）**：`pushBench(g,p,u,slot,opts)`；`opts.summon` → 溢出**消失**；`opts.replaceUid` → 替换指定单位；都不传才回落「最弱」。界面走 `#benchPick` 七选一，`needBenchPick()` 用 `M.cmdLv` 判「同名=升级不占格」。闸门 `probe_bench.js`。
- **位置表铁律**：一个单位整屏只有一个位置；`ui_v2.js` 的 `layout()` 是唯一位置表，`renderLanes`/`renderBench` 只按表画；草稿只提前搬位 + `.ghost`。
- 演出层 = 引擎状态差重放（snap→run→diffEvents→playEvents）；⛔ 动画不参与判定。
- `liveStack(g)` ≠ `g.stack.length`（defer 项不算）；判响应窗口一律用 `liveStack`；栈非空只能打同步/瞬时或过牌。
- 城池伤害唯一入口 `damageCity()`；锁链：减益（护盾挡、MZ-10 免疫）、AOE 也扩散（唯一例外=打城池）、盾全挡⇒不扩散不清链；结算序 = `dmgOrder`（军营行左→右）。
- 界面交互零几何测量（HTML5 拖放 + 点击路径并存）；`ui_test`/`ui_stress` 判据 = uid 唯一性 + 位置合法与总量守恒 + 草稿窗口；信息面板必须真渲染（闸门 J）。
- ⚠️ **首页是运行时重建的**：`buildHome()`（demo 内联脚本，ui_v2.js 源）会覆写 `.title-sub`、清空 `.title-btns` 重建 5 个按钮（开始对战/新手教程/卡牌图鉴/卡组管理/游戏商店），并塞入隐藏的 `#skipCoachBtn`（缺它 boot 绑 null 会炸）。⇒ 静态 HTML 里的 `title-sub`/`title-btns` **永远不显示**，改文案必须改 `buildHome()` 或 `.title-note`；核查界面一律用 jsdom 渲染后的 DOM，不能只读源码。
- ⚠️ **首页是静态预渲染的（2026-10-18 起）**：`demo/index.html` 的 `.title-sub` + `.title-btns`（4 个按钮 `#menuStart/#menuTut/#menuDex/#menuShop` + 隐藏 `#skipCoachBtn`）**就是终态**，`buildHome()` 已删除。改首页文案/按钮 = 改静态 HTML + `bindUi` 里的绑定，**不要再加"运行时重建首页"的逻辑**（那会造成刷新时旧版闪一下）。
- ⚠️ 测试假绿三来源：兜底吞异常 / DOM 桩凭空造元素 / 加载路径与真浏览器不一致。新测试必须反证。
- ⚠️ **jsdom 不算样式表**：只断言 class 会把"看不见/点不到"放过去。涉及显隐/层级的测试必须断言 `getComputedStyle`（`display/opacity/pointer-events`）——2026-10-18 VS 屏就是这么假绿的（借用 `.fscreen` 的 `opacity:0 + pointer-events:none`）。
- ⚠️ **闸门只覆盖"卡效果层"**：系统规则（军营满溢出替换 / 栈非空时瞬时被禁 / 统帅阵营校验 / 2 阵营 / 完美格挡无状态 / 城池回血）目前**零自动测试** ⇒ 「全绿」≠ 规则对。`card_test` 的统帅用例只 27 条，覆盖 36 条能力里的部分（GC-02 Lv2/Lv3 无断言）。
- ⚠️ **`params.json` 引擎根本不读**（`require/readFileSync/JSON.parse` 命中 0；`R`/`CITY` 硬编码在 `engine.js:46/58`）⇒ 改参数文件不会有任何效果；《构筑规则表》称其"唯一权威源"是口径失真。

## ⭐ 卡名
镜庭 4–8 字、其余 3–8；专名只给高费强效果；L1 统帅真名 > L2 具名 > L3 无名（含全部衍生牌）；统帅称号 = `名称·称号`；同名 ≤3；统帅场上唯一。

- ⛔ **玩家可见文案不得出现「拍 N」**（R4 · `07-史料与索引/MUF-交接文档-v2.md`）：编号只许留在 ☰ 开发视图；判据 = 玩家可见层 grep「拍 」命中 0。界面用游戏内说法（摆人出击 / 分配格挡 / 结束回合）。
- ⛔ **界面不许用"加字"解决问题**（用户 2026-10-25 明确批评）：按钮/控件**不加副标题、不写元语言**（如「执行上方动作」）；分类靠**位置 + 形状**（金色胶囊 = 推进；方角按钮 = 动作），同一位置永远只做同一类事。

## ⭐ 路线
1. **近期 = 作品集版 v1.0 ≥90%**（尺子 = `00-作品集总纲/作品集版v1.0-完成度自评表-v1.md` §〇 **v1.9，2026-10-27 重评 89.2%**；D 维 80→90：美术 115/115 全齐＋音效/BGM/演出三件套＋上手 15 条；**卡点只剩 F 维「部署刷新」——把 dist 部署一次即 90.4% 跨线**）。现处第 6 步 Demo 完善（宿主 = 横版原型骨架，2026-10-15 定型）。
2. **远期 = Godot 发布版**；⛔ 铁律：先作品集 90%+ 再转 Godot。Godot 路线已论证（`00-作品集总纲/MUF-从作品集到发布级游戏-可行性分析-v1.html`）：数据/规格/测试三 layer 复用，内核重写为 GDScript + 双向对拍；形态建议 PvE roguelite。
3. 内容扩展：以城邦横向扩（4 赛季→8 城邦）；8 城邦 ≈ 人工管理上限。

## ⭐ 当前状态（2026-10-27 更新）
- **完成度 v1.9 = 89.2%**（D 维 90：美术 115/115、音效 8 个 + BGM 每城邦 + 音量滑杆、演出三件套、上手 15 条）；**跨线只差部署刷新**。
- dist **7.32MB** `549246e4`（含 BGM 5 条内联）；`probe_ux` **28/28**（U0–U34）。
- **修复工作流 SOP 已固化**（失误复盘 2026-10-27）：先取证→根因清单→复测症状→改 demo 必重建 dist→工具自证→记录只写事实。
引擎 v3.0 / demo v3.0（横版宿主 · 自包含 **4.47MB** · 内联图 128 处 · 外链 0）；卡池 103 常规 + 12 统帅（Lv1–Lv3）+ 12 军备。
**版本**：`VERSION` 仍为 **`0.1.0-alpha.1`**。用户在 2026-10-24 明确否决"美术齐了就升 0.2.0"——**0.2.0 留到下次真正够分量时再打，别重提**。
**Git**：2026-10-24 推送 `649fc59..d6935f1`（4 个提交：art / engine / docs / chore-clean）。⚠️ 本机推 GitHub **必须走 Clash 代理 `127.0.0.1:7897`**（`git config --global http.https://github.com/.proxy`），直连 github.com:443 被 IP 层阻断。
**线上**：`https://muf-demo.pages.dev` 仍为旧版（2.4MB / `0008ebc` / 10-20）。更新方式＝Cloudflare 后台 → `muf-demo` → Create new deployment → 选 `dist` 文件夹（本机无 wrangler / 无 CF token）。
**2026-10-23 闸门**：`card_test` 163 · `ui_test` 全绿（含详情冒烟 103 张）· `arm_test` · `probe_dex` · `probe_cb17` · `probe_armdelay` · `probe_bench` · `probe_cmd_ui` · `probe_deckcfg` · `probe_vspick` —— **9 项全绿**。
**教学关卡 v4 已落地**（目标驱动 TUT_GOALS / 正常对局+提示不接管 / 操作锁 / probe_tutorial 三场景）。
绿：`card_test` **163/163** · `sim_scenarios` 3/3 · `arm_test` · `ui_test` 全绿 · `ui_stress` 20/20 · `headless` 600 崩溃 0 · `audit_proto` 0 问题 · `probe_tutorial` 3/3 · `sync --check` **4/4** · 反证 **69 案（66 红/0 绿/3 废弃）** · `probe_slice3` **硬失败 0**（含退出码，2026-10-18）。
红：无。
⭐ **统帅模型（2026-10-18 裁决 7 落地）**：统帅 = 单位牌（`isCommander`），等级记在 `u.level`；**同名只能一个**（同名牌=升级、异名牌=新上场）；**可跨城邦招募**（统帅 ≤2 阵营、至少 1 张主城邦）——`newGame({p0cmds:[3 个 id]})` 已支持；判据只用 `cmdUnits/cmdUnit/cmdLv/hasCmdLv/anyCmdLv`，`p.cmd` 只是兼容视图。
⚠️ 已裁决待实现：① 军营满（A：召唤溢出消失 + 打出后可弹「7 选 1」替换，需 UI）② 2 阵营自动构筑 + 8 套预组 + **卡组编辑（含导入/导出，用户已提上日程）** ③ 城池回血 + 1 张回血卡（用户改口：**以后更新再做**）④ 完美格挡降级为展示标签（B，文档+日志）。**已落地**：瞬时随时可打 / 统帅阵营校验 / 同名才升级 / 多统帅同时在场（引擎侧；UI 角标与 AI 择优待做）。
✅ **SD-13 已修（2026-10-19 裁决 A）**：统帅牌**打出/升级后进弃牌堆**，SD-13 正常可达；`card_test` 的 SD-13 用例改为「打出统帅 → 再打 SD-13」，不再手工塞牌。
⭐ **首页 = VS 舞台（2026-10-18 S1b，方案 C）**：点「开始对战」→ 选我方 8 套预组之一（编号大字占位立绘）→ 开战后人机从其余 7 套**随机**。闸门 = `probe_vspick.js`。`startMatch(noAdvance, opts)` 支持 `{mine, foe}`；无参调用走默认（启动背景局/测试用）。
⭐ **多统帅 UI 已完成（2026-10-19 S2）**：每位统帅各自一条 `.cmdprog`（按单位取 `M.upgradeInfo(g,p,u)`，**不要**读 `M.cmdUpgrade()` 的数组）；手牌同名牌 `.hc.up` + `.upbar`「升级 · LvN」；详情 `.dup` 横幅。闸门 = `probe_cmd_ui.js`。
⭐ **卡组配置 P1 已上线（2026-10-19 S3）**：首页「卡组配置」→ `#deckScreen`（内置 8 + 自建列表 / 导入 JSON / 导出 / 直接开战）；自建存 `localStorage['muf_decks_v1']`；校验用 `M.validateDeck` + `M.validateCommanders`。闸门 = `probe_deckcfg.js`。**P2 四步编辑器已上线**（闸门 `probe_deckedit.js`）。
美术（**2026-10-23 更新**）：**常规卡 103/103 全齐 + 军备 12/12 全齐** ＝ 卡池主体 115 张 100% 完成。
- 分布：赤壁 27 · 沙河 26 · 苍穹 25 · 镜庭 25 · 军备 12（4 阵营 × t1-3）。全部 `512×682 q88`，水印已裁净。
- 统帅：Lv1 **12 张有图但未接线**（用户说以后重做）；Lv2 8/12、Lv3 4/12。
- 四城明度/饱和：赤壁 74/104 · 沙河 71/120 · 苍穹 116/114 · 镜庭 121/71。镜庭与三城风格相似度 **73%**（量化法：明度/饱和/色相三条归一化直方图 + Bhattacharyya）。
- 验收标准 = `MUF-美术验收标准-v1.md`。管线 **去水印(裁底 5–6%)→回 3:4→降细粒→L 通道调色**，顺序不可换。⛔ 别用"统一曝光"（会把亮卡推过曝）。
- ⭐ 闸门工具 `mockups/gate_check.py`（按 §一 规定尺寸测：G1 134×179 / G2 48×64 / G3 300×300 主体区）。
- ⭐ **G3 分档**：沙河/苍穹 0.36 · 赤壁 0.48 · **镜庭 ≤0.65**（细节密度高）。军备 0.46–0.54 与同阵营常规卡同档。
- ⛔⛔ **定影靶值不可跨阵营复用**（苍穹曾套用沙河的「中位 61」被压暗 30–60 级）；**「冷」不等于「暗」**，冷感靠色温。
- **阵营视觉主题文档**（写提示词前必读）：`05-阵营与决策/MUF-四城视觉主题-v1.md`（四城总表）＋ `MUF-苍穹视觉主题-v1.md`＋**`MUF-镜庭视觉主题-v2.md`（v1 已 ⛔ 作废）**。镜庭＝千重世家 / 贵族镜宫 / 未来复古主义（与永阙互为反义：永阙是沉在夯土青铜里的越代，镜庭是穿在缎面镜面上的越代）/ 高奇幻电影级；镜型有 8 谱系，**不要锁死成"竖立镜墙"**。


## ⭐ 卡面排版口径（2026-10-21 用户逐条裁决，改卡面必读）
- 底部三段条：**左⚔ / 中类型文字 / 右❤**；法术两侧留空、中为「瞬时法术」。（棋盘卡 `.cc` 沿用旧排版，用户裁决不动）
- 特性：**立绘区内底部居中 + 小图标**（四类卡面统一：手牌/图鉴/军备/棋盘）；手牌图标 17px、棋盘 13px；不折叠 +N。
- 军备卡：费用仍用 `.costgem` 金色宝钻 + 数字（⛔ 别改样式）；单位身材走三段条；`effect` 若只是 "0/2" 这类身材串，不能再当效果打印。
- 统帅：卡面只显示本名（`shortName` 按 `·` 切分），称号进详情换行小字（`.dttl`）。
- 已删：法术右上角速度徽章、右下角 ⓘ 按钮。

## ⭐ 弃牌堆（2026-10-21 定稿，`01-规则与内核/MUF-弃牌堆机制-v1.md`）
数量可见 / **内容不可查看**；取回=**随机**且卡面须写「随机取回 1 张」；弃牌成本=手牌手选；条件不满足→不可打出+给原因。v1 仅 SD-13 读取。
⭐ **美术调子 v2（2026-10-21 用户确认，覆盖提示词包 v1 §2）**：**不要"硬"** —— 忌死黑、硬边单主光、高饱和橙、锐利金属高光、贴脸满幅。要**魔戒式电影感**：体积光穿雾穿尘、暗部抬亮有层次、低饱和莫兰迪调色（青灰蓝底+赭石暖）、哑光材质、轻微景深+胶片颗粒；构图**中远景、人物约占 1/4**，史诗感来自体量与空气感。⇒ `MUF-美术生图提示词包-v1.md` 画风锚待改 v2。
⭐ **发布路线 v1.4（2026-10-20）**：`07/MUF-发布路线与GitHub版本管理方案-v1.md` + **用户操作手册** `07/MUF-上线操作手册-你需要做的-v1.md`。私有仓已建（`99d9393` / `v0.0.1-import`，344 文件 / 39MB，**远端已 push**）；P0-2 可移植化 + P0-9 已闭合，全闸门可从**项目根**跑通；**可玩链接已上线（2026-10-20）**：https://muf-demo.pages.dev （Cloudflare Pages 直传项目 `muf-demo`；构建 `0008ebc` / SHA `7415adf3…`；在线核验 200 + noindex + 哈希一致）。⛔ 远端/部署需用户授权，不得代办账号或碰凭据。
