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
- ⭐ **发布构建**：`./.venv/Scripts/python.exe tools/release/build.py` → `dist/index.html`（注入 `window.MUF_VERSION`，2.3MB）+ robots/_headers/SHA256；`node tools/release/smoke.js` 冒烟。构建戳显示在游戏内 ☰ 菜单底部。
- ⚠️ **本机 python 无 Pillow**：`inline_art.py` 必须用 `.venv/Scripts/python.exe`（`.venv` 已 ignored）。`splice_ui_v2.py` 会重写 UI 块并**抹掉内联图**，之后必须跑 `inline_art.py`；三步顺序仍为 splice → sync → inline。
- 主表：`./.venv/Scripts/python.exe tools/xlsx构建工具/rebuild.py`（openpyxl 在 .venv；系统 python 没有）；recalc 判据 = JSON status/total_errors；锁占用者是 WPS `et.exe` **绝不 kill**。
- 改 `core/`/`data/` 后必跑 `python tools/muf-engine/sync_demo.py`（`--check` 只校验）。
- ⛔⭐ **demo 构建三步缺一不可**：`splice_ui_v2.py` → `sync_demo.py` → **`inline_art.py`（必须最后）**；直接改 `demo/index.html` 的 UI 块会被下次 splice 抹掉；UI 源码 = `tools/muf-engine/ui/ui_v2.js`（2026-10-18 从 `.workbuddy/tmp/` 迁入，别再往 tmp 写）。
- ⭐ **预组是第 4 段 SYNC**：`data/precons_v1.json`（权威）→ `make_precons_js.py` → `data/precons_v1.js` → `sync_demo.py` 内联（`--check` 显示 4/4）。改预组必须跑 `make_precons_js.py`，否则 demo 里还是旧数据。
- 反证器：`bash verify_fixes.sh`（必须 bash）；**绝不能与其他闸门并发跑**（种 bug→还原，并发会读到中间态 ⇒ 假红）；跑完补跑一次 `sync_demo.py`。
- 本机限制：node 不能起子进程；无头浏览器时好时坏不可依赖；`params.json`/`engine.js`/`demo/index.html` **现为 LF**（2026-10-17 实测 `\r` 计数 0，旧记录"CRLF"已过期）。
- ✅ **私有仓已建（2026-10-19）**：`.git` 已存在，`main` 分支，基线 `99d9393` + tag `v0.0.1-import`（344 文件 / 39MB）。日常用 `git status` + 小步 commit；`.workbuddy/tmp/backup_*` 退为临时草稿。**远端已建并 push（2026-10-20）**：`github.com/Raccoon-linchupeng/muf-studio`（私有）；`main` 已推，tag `v0.0.1-import` → 基线 `99d9393`。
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

## ⭐ 路线
1. **近期 = 作品集版 v1.0 ≥90%**（尺子 = `00-作品集总纲/作品集版v1.0-完成度自评表-v1.md` §〇 v1.6，**2026-10-18 重评 83.6%**；卡点 = 界面/对外/可交付）。现处第 6 步 Demo 完善（宿主 = 横版原型骨架，2026-10-15 定型）。
2. **远期 = Godot 发布版**；⛔ 铁律：先作品集 90%+ 再转 Godot。Godot 路线已论证（`00-作品集总纲/MUF-从作品集到发布级游戏-可行性分析-v1.html`）：数据/规格/测试三 layer 复用，内核重写为 GDScript + 双向对拍；形态建议 PvE roguelite。
3. 内容扩展：以城邦横向扩（4 赛季→8 城邦）；8 城邦 ≈ 人工管理上限。

## ⭐ 当前状态（2026-10-17 全闸门复跑）
引擎 v3.0 / demo v3.0（横版宿主 · 自包含 2.5MB · 图片已内联）；卡池 103 常规 + 12 统帅（Lv1–Lv3）+ 12 军备。
**教学关卡 v4 已落地**（目标驱动 TUT_GOALS / 正常对局+提示不接管 / 操作锁 / probe_tutorial 三场景）。
绿：`card_test` **163/163** · `sim_scenarios` 3/3 · `arm_test` · `ui_test` 全绿 · `ui_stress` 20/20 · `headless` 600 崩溃 0 · `audit_proto` 0 问题 · `probe_tutorial` 3/3 · `sync --check` **4/4** · 反证 **69 案（66 红/0 绿/3 废弃）** · `probe_slice3` **硬失败 0**（含退出码，2026-10-18）。
红：无。
⭐ **统帅模型（2026-10-18 裁决 7 落地）**：统帅 = 单位牌（`isCommander`），等级记在 `u.level`；**同名只能一个**（同名牌=升级、异名牌=新上场）；**可跨城邦招募**（统帅 ≤2 阵营、至少 1 张主城邦）——`newGame({p0cmds:[3 个 id]})` 已支持；判据只用 `cmdUnits/cmdUnit/cmdLv/hasCmdLv/anyCmdLv`，`p.cmd` 只是兼容视图。
⚠️ 已裁决待实现：① 军营满（A：召唤溢出消失 + 打出后可弹「7 选 1」替换，需 UI）② 2 阵营自动构筑 + 8 套预组 + **卡组编辑（含导入/导出，用户已提上日程）** ③ 城池回血 + 1 张回血卡（用户改口：**以后更新再做**）④ 完美格挡降级为展示标签（B，文档+日志）。**已落地**：瞬时随时可打 / 统帅阵营校验 / 同名才升级 / 多统帅同时在场（引擎侧；UI 角标与 AI 择优待做）。
✅ **SD-13 已修（2026-10-19 裁决 A）**：统帅牌**打出/升级后进弃牌堆**，SD-13 正常可达；`card_test` 的 SD-13 用例改为「打出统帅 → 再打 SD-13」，不再手工塞牌。
⭐ **首页 = VS 舞台（2026-10-18 S1b，方案 C）**：点「开始对战」→ 选我方 8 套预组之一（编号大字占位立绘）→ 开战后人机从其余 7 套**随机**。闸门 = `probe_vspick.js`。`startMatch(noAdvance, opts)` 支持 `{mine, foe}`；无参调用走默认（启动背景局/测试用）。
⭐ **多统帅 UI 已完成（2026-10-19 S2）**：每位统帅各自一条 `.cmdprog`（按单位取 `M.upgradeInfo(g,p,u)`，**不要**读 `M.cmdUpgrade()` 的数组）；手牌同名牌 `.hc.up` + `.upbar`「升级 · LvN」；详情 `.dup` 横幅。闸门 = `probe_cmd_ui.js`。
⭐ **卡组配置 P1 已上线（2026-10-19 S3）**：首页「卡组配置」→ `#deckScreen`（内置 8 + 自建列表 / 导入 JSON / 导出 / 直接开战）；自建存 `localStorage['muf_decks_v1']`；校验用 `M.validateDeck` + `M.validateCommanders`。闸门 = `probe_deckcfg.js`。**P2 四步编辑器已上线**（闸门 `probe_deckedit.js`）。
美术：ART 已接线 23/127（`art-缺图清单-v1.md`）。
⭐ **发布路线 v1.4（2026-10-20）**：`07/MUF-发布路线与GitHub版本管理方案-v1.md` + **用户操作手册** `07/MUF-上线操作手册-你需要做的-v1.md`。私有仓已建（`99d9393` / `v0.0.1-import`，344 文件 / 39MB，**远端已 push**）；P0-2 可移植化 + P0-9 已闭合，全闸门可从**项目根**跑通；**可玩链接已上线（2026-10-20）**：https://muf-demo.pages.dev （Cloudflare Pages 直传项目 `muf-demo`；构建 `0008ebc` / SHA `7415adf3…`；在线核验 200 + noindex + 哈希一致）。⛔ 远端/部署需用户授权，不得代办账号或碰凭据。
