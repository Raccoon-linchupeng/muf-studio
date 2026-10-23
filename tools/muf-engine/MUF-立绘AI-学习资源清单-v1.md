# MUF · 立绘 AI · 学习资源清单 v1

> **这是检索整理的链接清单，不是教程正文。** 所有链接来自 2026-10-22 的检索结果，只确认了"出处有效"，**没有逐条播放验证**——视频可能被删、文章可能改版。
> **用法**：不要通读。按 §0 的顺序，只看到能解决当前卡点的那一段就停。

---

## §0 阅读顺序（按你现在的卡点排）

| 你要解决的问题 | 看哪一节 | 预计耗时 |
|---|---|---|
| 还不知道 ComfyUI 怎么用 | §2.1（B站 20 课，只看 6 课） | 3 小时 |
| 同一个人出三张不漂 | §3（IP-Adapter / FaceID / Kontext） | 2 小时 |
| 想知道"整套卡牌"到底怎么管 | §4（两个真实整包案例） | 1 小时 |
| 怕以后有版权纠纷 | §5（两个判例） | 20 分钟 |
| 想知道 Seedream 怎么用组图 | §1.3 | 30 分钟 |

---

## §1 官方文档（最可靠，先看这些）

**1.1 ComfyUI 官网（中文）**
https://www.comfy.org/zh-cn
→ 看三件事：节点式管线是什么、社区工作流模板在哪、云端版和桌面版差别。**不用全读。**

**1.2 Seedream 4.0 官方能力页**
http://www.seedreaming.com/
→ 重点看 "Consistency / Multi-Reference / Batch" 三块。它明确写了：多参考输入 + 批量输出 = 保持角色一致。

**1.3 即梦 Seedream 操作手册（第三方整理，但结构最清楚）**
https://runyoung0613.github.io/jimeng-tutorial/charpter/ch03-AI%E7%94%9F%E5%9B%BE.html
→ **对 MUF 最有价值的一页**：参考图分五种模式（风格参考 / 人物形象参考 / 构图姿势参考 / 多图融合 / **组图生成 2–4 张**）。我们的"三张一套"直接对应"组图生成"。

**1.4 Seedream 官方提示词建议（转载，含原话口径）**
https://github.com/ppdbxdawj/ai-skills/blob/main/aigc-drama-skills/seedream-image/reference.md
→ 三句关键：① 触发组图用「一系列 / 组图 / 帮我生成几张图」，**最多 10 张**；② 编辑公式 = **变化动作 + 变化对象 + 变化特征**（例："将骑士的头盔变为金色"）；③ 多图参考要**明确指定每张图管什么**。

**1.5 LiblibAI 官网 / 客户端**
https://www.liblib.art/ ｜ 客户端：https://pc.liblib.art/
→ 在线 ComfyUI + 在线 LoRA 训练（预设人像/ACG/画风模式），免显卡。**训练入口在"我的 → LoRA 训练"。**

**1.6 可灵更新公告（查能力边界用）**
https://klingai.com/release-note/release-history
→ 2026-01-31 图片 3.0 全量：4K 直出、组图、角色参考、多图融合、局部重绘。**确认它有什么，再决定它能不能当主力。**

**1.7 Holopix AI（国产游戏美术向平台，候选）**
https://holopix.cn
→ 300+ 游戏画风模型（含"质感厚涂""格斗游戏厚涂""日系 RPG 立绘"）、相似图裂变、姿势生图、**2D 转 3D 后按任意角度回出 2D**、智能拆补图层、一键抠图。
→ **优先试这三样**：2D→3D 拿多角度参考（补"三张同人不同角度"的缺口）、相似图裂变（常规卡批量）、拆图层/抠图（卡面适配）。
→ ⚠️ 未实测；定位是"补一条腿"，不是管线（没有卡片库/台账/拼版）。

---

## §2 视频（有具体链接的）

**2.1 B站：秋叶 ComfyUI 整合包 + 20 课系统教程** ⭐ 最实用
https://www.bilibili.com/video/BV1bA2cBAEky/
→ 20 节课，**只看这 6 节就够 MUF 用**：
- 第 10 课 修脸和修手（卡面最常见的翻车点）
- 第 12 课 局部重绘（Lv2/Lv3 演化靠它）
- 第 15 课 ControlNet 基础（锁构图）
- **第 16 课 IP-Adapter 基础应用**（锁人）
- **第 18 课 FaceID 换脸**（锁脸，比 IP-Adapter 更硬）
- 第 19 课 InstantID 换脸（零训练方案）
其余（文生视频、Wan 工作流、标签器）与立绘无关，跳过。

**2.2 YouTube：ComfyUI Tutorial Series Ep.28 — Consistent Characters with Flux + 在线训练 LoRA**
https://www.youtube.com/watch?v=n_x44pTLpak
→ 完整走一遍"**先出角色设定图 → 拿去训 LoRA → 用 LoRA 出不同姿势/场景**"。这正是"母版 → 升级"的技术对应。要点：训练集要含**特写 + 中景 + 全身**三种景别，四张就够。

**2.3 YouTube 播放列表：LoRA 训练 + 多角度角色一致性（云 GPU）**
https://www.youtube.com/watch?v=KkxLPPvo4cU&list=PLSeeVxYIqiCxj-sbNOpau2-hrTG2Aynyw
→ 用 RunPod 云端训练，不用买显卡。**本机算力不确定时看这条。**
（注：这个播放列表是从一篇教程文章里引用的，来源可靠度中等。）

---

## §3 一致性技术文档（MUF 的核心卡点）

**3.1 IP-Adapter 完整教程（装到出第一张，含参数）**
https://aiofm.info/guides/ip-adapter-tutorial
→ 记三个数：**权重 0.8 起调**；参考图 **1024×1024 起**、正面清晰、单张脸；FaceID Plus V2 权重可到 1.0。

**3.2 ComfyUI 角色一致性进阶（三层锁：FaceID + LoRA + ControlNet）**
https://apatero.com/blog/comfyui-character-consistency-advanced-workflows-2026
→ **这是 MUF 最该抄的结构**：Layer1 FaceID 锁脸（0.7–0.85）／Layer2 角色 LoRA 锁体型服饰（0.8）／Layer3 ControlNet 锁姿势。并给了"要脸准 / 要自然 / 要特定姿势"三套权重配比。

**3.3 FLUX Kontext 角色一致性（含节点级细节 + 显存门槛）**
https://www.earngenix.com/tutorials/flux-kontext-character-consistency-comfyui
→ 关键一句：**"KEEP"指令写在最前面**（先写要保留什么，再写新场景），权重比写在结尾大。**最小 11GB 显存（fp8）**。参考图必须先过 `FluxKontextImageScale`，否则脸会歪。
→ 这条路最适合"Lv1 母版 → Lv2/Lv3 换姿势但保脸"。

**3.4 角色一致性综合指南（Qwen Image Edit + FluxKontext 重锁 + 工作流模板下载）**
https://ingostudio.com/filmmaking/character-consistency/
→ 有现成模板可下：Civitai 上的 **Consistent Character Creator 3.8**、RunComfy 上的 3.0（作者 Mickmumpitz）。没显卡就先在 RunComfy 云端跑通。
→ 一条极重要的纪律：**指令要短**（"keep the face, change the pose"），**别把人物特征再描述一遍**——你描得越多，越和参考图打架。

**3.5 人物一致性的"演员资料卡"工作流（InstantID + IPAdapter + ControlNet，零训练）**
https://blog.csdn.net/weixin_29051245/article/details/165804557
→ **不想训 LoRA 时看这条**。核心：一张正脸照锁身份 + 风格参考锁服装 + ControlNet 锁姿态，三段式采样（Base 注身份、Refiner 只修细节），避免"第一张像、第二张不像"。

**3.6 Liblib 站内教程：HyperLoRA 人物一致性（保姆级）**
https://www.liblib.art/modelinfo/f9d1686cd2b4423081c8a5b87b162011
→ 含节点与模型文件放哪、权重怎么调、**"提示词里避免描述五官"**这条反直觉要点。

**3.7 Liblib 站内教程：In-Context LoRA（跨场景锁角色）**
https://www.liblib.art/modelinfo/e356c4c475c6415fb0744d8f73bd8785
→ 适合"同一个人在不同地点"（MUF 正好是四城邦不同地景）。

---

## §4 整套卡牌/桌游的真实产线案例（最贴 MUF 需求）

**4.1 NC Tarot：78 张牌的完整 AI 产线** ⭐ 必看
https://aotsp.schmidtpabst.com/gallery-tarot.html
→ 一句话总结："**一致性 > 新颖性，第 27 张崩了，前面再惊艳都没用**"。
三条可抄的做法：① 提示词做成模板（固定 base + 只换颜色/主体/风格注记三个变量）；② **用上一张成功的图作视觉锚**往后迭代；③ 最后一步是"卡面系统"（字体/边框/编号/符号），不是生成图。

**4.2 《Antica》桌游：184 张插画的生产工具**
https://www.linkedin.com/pulse/i-built-production-tool-board-game-marcel-hofer-hg8lf
→ 原话："生成一张好图很容易；生成 184 张属于同一个游戏、扛得住多轮反馈、适配版面、能上印刷拼版的图，是另一个问题。"
→ 他的解法是**写一个工具**：卡片库 + 模板（框/字/符号/文字区）+ 提示词绑到卡上 + 审稿流（生成变体→比较→否决→批准→精修）+ 拼版导出。**MUF 未来要批量时，这就是要做的那个东西。**

**4.3 indienova：15 年游戏美术的商用 ComfyUI 管线**
https://indienova.com/groups/1853
→ 五步：风格锚定（训 LoRA）→ ControlNet 锁构图 → 批量出图 → 只修关键部位 → 归档。**出图可用率约 30%**。"别让 AI 定风格，让它执行风格。"

**4.4 复盘：190 张素材 = 30 人力资源小时**
http://www.lpqz.cn/news/170783
→ 最有价值的一句："**这 30 小时里 AI 画画只占 3 小时，剩下全是裁图、抠通道、调色、重命名、整理文件夹**。"⇒ 成本从"画"转移到了"修"。

**4.5 程序员做游戏美术的完整工作流（AI 能做什么/做不到什么，有张评分表）**
https://devpress.csdn.net/v1/article/detail/160431471
→ 表里"卡牌插画 / 皮肤立绘 ⭐⭐⭐⭐（Midjourney + 手工修图）"；明确列出 AI 做不好的：风格完全统一会漂移、角色动画抖动、像素级精确、版权干净。

---

## §5 法务与平台（20 分钟，必须看）

**5.1 判例解读：为什么一张图受保护、另一张不受** ⭐ 必看
https://www.kepuchina.cn/article/articleinfo?ar_id=746036
→ 正：北京互联网法院 2023 年「AI 文生图第一案」——能说清提示词设计/排序/调参/筛选 → 构成美术作品，著作权归使用者。
→ 反：2025 年江苏法院「蝴蝶椅」案——**拿不出创作过程记录** → 不构成作品。
→ **结论：台账（prompt + seed + 参数 + 被淘汰的版本）= 法务资产。**

**5.2 北京互联网法院专题报道（更详细的庭审细节）**
https://news.bjd.com.cn/2026/10/22/12004340.shtml

**5.3 人民政协网：AI 生成内容版权综述（含苏州案细节）**
https://www.rmzxb.com.cn/c/2026-05-29/3923773.shtml

**5.4 Steam 披露规则（二手来源，需自己复核官方页）**
https://teachaitools.blog/blog/ai-game-art-generators-2026
→ 说法：预生成资产（立绘/贴图）必须披露；仅当效率工具（草案/代码/排版）不强制。**这条请以 Steamworks 官方文档为准，别信二手。**

---

## §6 不要看的东西（避坑）

- 标题带「最强」「一键」「零基础月入」的，99% 是卖课或卖算力，里面的"工作流"多是拼凑。
- 只讲"提示词咒语"、不讲"筛选与修图"的教程，与真实产线无关。
- 任何声称"AI 能让美术成本归零"的——§4.4 的 3 小时 vs 27 小时就是反证。
- 二手转载的"官方价格"——Liblib/可灵/即梦 的价格与额度变动频繁，一律以官网实时页面为准。

---

*v1 · 2026-10-22 · 检索整理，未逐条验证；失效自行跳过。*
