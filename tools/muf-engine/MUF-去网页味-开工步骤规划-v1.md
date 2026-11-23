# MUF · 去网页味 开工步骤规划 v1

> **建立**：2026-11-20
> **依据**：`MUF-去网页味可执行清单-v1.md`（战斗演出）+ `去网页味-全流程界面预览-v1.html`（5 个界面设计稿，用户已确认结构方向）
> **原则**：不动规则、不动数值、演出层不参与判定。所有改动落在 `ui/ui_v2.js` 与样式层，按风险从低到高分批落地。
> **⚠️ 路径校正**：MEMORY 里记的 `tools/splice_ui_v2.py` 等路径**已过时**。真实路径全部在 `tools/muf-engine/` 下（2026-11-20 实测）：`splice_ui_v2.py` / `sync_demo.py` / `inline_art.py` / `make_precons_js.py`。下文一律用真实路径。

---

## 〇、开工前必须知道的 4 条铁律

1. **唯一源码 = `tools/muf-engine/ui/ui_v2.js`**（不是 `demo/index.html`）。改完走三步构建：`splice_ui_v2.py` → `sync_demo.py` → **`inline_art.py`（必须最后，会重建内联图）**。
2. **每次构建后验漂移**：`sync_demo.py --check`（6/6 段，含界面块）+ `splice_ui_v2.py --check`；发布前 `./.venv/Scripts/python.exe tools/release/build.py` + `node tools/release/smoke.js`。
3. **闸门必须串行跑**：`probe_ux`（~3min）/ `probe_tutorial` / `ui_stress` 并发会假红。反证器 `bash verify_fixes.sh` **绝不能与其他闸门并发**。
4. **每页改动都有对应闸门**（下方每步会列）；新断言判据落在玩家可见层，且必须带**反证**（种回 bug 会变红）与**对照组**。

---

## 一、总览：四个批次，按风险从低到高

```
批次 A  低风险 · 纯演出/CSS       → 战斗演出预览里的 P0-3/P0-2/P1-4
批次 B  中风险 · 界面视觉升级     → 全流程预览的首页/图鉴/卡组编辑
批次 C  中高风险 · 相机/结构      → P0-1 相机语义（动到已覆盖断言）
批次 D  收尾 · 反证 + 发布        → 全闸门回归 + 构建 + smoke
```

> 每完成一页/一条：**跑闸门 → 做反证 → 当轮回来改 `MUF-演出与特效总表-v1.md` §12.3/§12.4 与台账**。

---

## 二、批次 A —— 战斗演出（低风险，先做）

对应预览页《去网页味-效果对比预览-v1.html》的 ①②③④。按顺序：

### A1 · reduced-motion 战斗内降级（P0-3，风险最低）
- **改**：`ui_v2.js:2883` `shakeScreen()` 入口加 `matchMedia` 守卫；样式注入区（`:4471` 附近已有同类规则）加一条全局 `@media (prefers-reduced-motion:reduce)`，关 `.stage.shaking` / `#dmgVig` / `.castburst` / 粒子，**保留数字与颜色**。
- **闸门**：新增 `probe_ux` Uxx（`emulateMedia({reducedMotion:'reduce'})`：不震但数字仍更新；对照组=正常模式必须震）。
- **反证**：去掉守卫 → 降级模式下仍震屏 → 必须变红。

### A2 · 抽牌飞入演出（P0-2，体感最直接）
- **改**：`ui_v2.js:2699-2732` `renderHand()`，在 `:2701` 重建后对新 uid 集合加 `.drawin`（下方飞入 + overshoot 落位 220–280ms）。**不动 `diffEvents()`、不新增 `draw` 事件**。
- **闸门**：新增 Uxx（新卡带 `.drawin`、300ms 后 class 清）；已有 U55（演出期不重建 DOM）必须仍绿。
- **反证**：注释掉 uid 差集 → 变红。

### A3 · 数字漂移 + 命中白闪（P1-4）
- **改**：`.dmgnum` 样式 `ui_v2.js:4480-4489` 加 `--dx` 横向漂移；创建点 `:7209` 附近设置随机值；命中单位加 1–3 帧白 tint（WAAPI 改 `filter`）。
- **铁律**：飘字挂 `document.body` + `position:fixed`（U36 / 台账 #47），**绝不挂 `.niche`**（`overflow:hidden` 会裁）。
- **闸门**：复用 U36 命中测试 + 新增"多段伤害数字水平坐标不全相同"。
- **★ 预览页踩过的坑**：我做预览时把飘字挂在 `.slot`（`overflow:hidden`），DOM 有元素、opacity 正常但被裁看不见——**精确复现 U36**。改回舞台层才显示。这是必检项。

---

## 三、批次 B —— 界面视觉升级（中风险，逐页来）

对应《去网页味-全流程界面预览-v1.html》的 ①③④⑤（②征途页见批次 B4）。**每页独立提交、独立跑闸门**，不要一次全上。

### B1 · 内容总览 / 图鉴（收益最大，先做）
- **改**：`ui_v2.js:6583` `openDex()`。把"规则文字卡片瀑布流"改造为"卡面画廊"：真实卡面网格 + 顶部标签 + 城邦筛选。规则文字移入独立 tab。
- **闸门**：`probe_dex.js`（现有）+ `probe_ux`；新增断言"卡面元素可见且数量 > 文字规则卡"。
- **风险**：中——这页是全项目文档味最重、也是改动最大的一页，务必单独提交便于回退。

### B2 · 首页视觉升级（结构不动）
- **⚠️ 关键认知**：真实首页**已经是"首页直接选模式"**（`#menuStart` + `#menuJourney` 并排），**不需要改流程**。只做视觉：模式卡放大成场景大图、悬浮抬升；胶囊与卡面走廊保留。
- **改**：首页样式注入区（`#titleScreen` 相关内容）。**不要重建首页 DOM**——MEMORY 铁律：首页是静态预渲染终态（`.title-sub` + 四个 `#menuXxx` + 隐藏 `#skipCoachBtn`），不要加运行时重建。
- **闸门**：`probe_ux` U0–Uxx 首页相关断言全绿；`ui_test` 不回退。

### B3 · 卡组编辑视觉升级
- **改**：`ui_v2.js:5643` `openDeckCfg()` 相关样式：四步改符文印记、卡池悬浮、卡位真实化、费用曲线可视化。**功能逻辑不动**。
- **闸门**：`probe_deckcfg.js` + `probe_deckedit.js`（现有）+ `ui_test`。

### B4 · 征途选将页
- **改**：`openTutSelect()` 征途分支 / 征途选择界面样式。统帅卡放大、RANK 关卡做成晋级之路节点、7 选牌空位可视化。
- **闸门**：`probe_journey.js` + `journey_test.js` + `journey_supply_test.js`。

### B5 · 标准模式选卡组（改动最小，最后做）
- 底子本就好（大封面 + VS 环），只做微调：卡组实物化、卡架浮起、开战按钮放大。
- **改**：`ui_v2.js:6027` `openVsPick()` 相关样式。
- **闸门**：`probe_vspick.js`。

---

## 四、批次 C —— 相机语义（中高风险，最后做）

### C1 · 相机分层 + 语义推镜（P0-1，杠杆最大）
- **改**：`shakeScreen()`（`:2883`）+ `.stage` transform 变量化。focus 与 shake **时间错开 + 独立变量组**（`--cam-*` / `--shake-*`），**不改 DOM 结构**（改结构会动 `layout()` 定位上下文，`layout()` 是唯一位置表）。
- **约束**：推镜 `scale ≤ 1.06`、位移 ≤ 24px，防止战场切出视野。
- **闸门**：`probe_ux.js:599-637` 震屏断言（带 hi/lo 对照组）必须仍绿；新增"推镜期间 UI 命中点不偏移"。

### C2 · Trauma² 震屏改造（P1-6，动到已覆盖断言）
- **依赖**：必须在 A1、C1 完成后做。
- **改**：`shakeScreen()` 线性 `amp=3+9×sev` → trauma 累积 + `shake=trauma²` + 真实时间衰减 + 分层正弦噪声。
- **闸门**：`probe_ux.js:599-637` 依赖 `--shake-amp`/`.shaking`/hi-lo 对照，**改造时同步更新断言且保留对照**。新增"轻击抖动 < 重击×0.4"、"trauma 在 1/decay 秒内归零"。
- **反证**：把 shake 改回线性 → 轻击断言变红。

### C3 · 反馈分级表 + 缓动曲线表（P1-5）
- **改**：新建 `FEEDBACK` 表（light/medium/heavy），统一 trauma/粒子/flash/推镜/时长；缓动收敛（pop=overshoot / settle=ease-out / 镜头=ease-in-out）。**分批迁移**，每次 2–3 类事件。
- **闸门**：`card_test`（当前 165/165）+ `probe_ux` 全绿。

---

## 五、批次 D —— 收尾与发布

1. **全闸门串行回归**：`card_test`(165) · `ui_test` · `arm_test` · `sim_scenarios` · `ui_stress` 30 · `headless` 300 · `probe_tutorial` 5 · `probe_ux`（U0–Uxx 全部）· 各 probe_* · `sync_demo.py --check`(6/6) · `splice_ui_v2.py --check`。
2. **构建**：`./.venv/Scripts/python.exe tools/release/build.py`（`window.MUF_VERSION` 必须在 `</head>` 前）→ `node tools/release/smoke.js`。
3. **可感知性闸门（真 Edge）**：`export NODE_PATH=<managed node_modules> && node tools/muf-engine/probe_ux.js --target dist/index.html`。
4. **部署**：Cloudflare 后台手传 `dist/` 整个文件夹（本机无 wrangler/token）。远端/推送需用户授权。
5. **回填**：完成当轮更新 `MUF-演出与特效总表-v1.md` §12.3/§12.4、体验修复台账 §0/§2/§3、CHANGELOG、memory。**写完复读新增行**，尤其提交号/dist SHA/闸门读数。

---

## 六、开工前请你拍板的一件事

预览里 5 个界面你都看了。**批次 B 从哪一页先落地？** 我的建议顺序：

1. **图鉴（B1）** —— 收益最大、反差最强，且与战斗演出改动不冲突；
2. **首页（B2）** —— 结构不动、纯视觉，安全；
3. **卡组编辑 / 征途 / 选卡组（B3–B5）** —— 有专门闸门，逐页来。

批次 A（战斗演出）与批次 B 相互独立，也可以 A 先做、边做边给你看效果。你点头后我按这个顺序开工，每完成一步回来同步。
