# mockups/ · 目录索引

> **2026-10-24 整理**。文件总量约 **22MB**（源图已全部移出到仓库根的 `art-src/`，该目录被 `.gitignore` 忽略）。
> ⛔ **`art/`、`art-anchor/` 里的文件名被 `ui/ui_v2.js` 的 `ART{}` / `ARM_ART{}` 引用**——**改名会让 demo 破图**。要动必须先改表、再重跑三步构建（splice → sync → inline）。

## 一 · 现行（会被 demo 用到的）

| 目录 | 内容 | 引用方 |
|---|---|---|
| `art/` | **卡面立绘成品**（512×682 q88）：`CB-01..27` `SD-01..26` `GD-01..25` `MZ-01..25` `ARM-*-*` `CC/CH/GC/MC-*` | `ART{}` / `ARM_ART{}` |
| `art-anchor/` | 锚点图：四座城门、头像、周瑜、旧素材（archer/dz/sobek…） | `GATE{}` / `ART['CC-01']` / 教程 |
| 根目录 `proto-cardface-real.html` | **卡面排版自检页**（手牌 / 军备 / 棋盘），生成器 `make_cardface_check.py` | `KNOWN_ISSUES` |
| 根目录 `pai-horizontal.html` | 横版原型（**已验收 = 终态形态，冻结基准件**） | 十余份设计文档 |
| 根目录 `deck-editor-v3.html` | 卡组编辑器 v3 样张（现行方案） | 构筑类文档 |

## 二 · 工具脚本（可复用）

| 脚本 | 作用 |
|---|---|
| **`gate_check.py`** | ⭐ **三闸门测量**，严格按《美术验收标准 v1》§一 的规定尺寸：G1 在 **134×179**、G2 在 **48×64**、G3 在中心 **300×300** 主体区。`from gate_check import g1,g2,g3` |
| `wall_audit.py` | 批量拼墙 + 逐张测明度/饱和/G1/G2/G3，并汇总 `summarize()` |
| `recolor_batch.py` | 批量重上色管线模板（裁切 / 降细粒 / L 通道 gamma·拉伸 / 饱和），**不含定影靶值**——每批先测原生直方图再定参数 |
| `gen-real-cards.py` | 旧版卡面合成 |

⛔ **不要再用「定影到某个中位」的固定靶值**：沙河的中位 61 套到苍穹上曾把整批压暗 30–60 级。每个阵营先测自己的原生直方图。

## 三 · 各批处理产物

| 目录 | 内容 | 备注 |
|---|---|---|
| `art-trial-20261021/` | 赤壁 / 沙河 / 苍穹的试色与定稿中间件 | 约 9.5MB，只剩 `sd-fixed/`（沙河采用版）、`gd-native/`（苍穹采用版）、`refs/`（LoR/炉石对照参考） |
| `art-trial-20261023/` | 镜庭 + 军备的试打与交付记录 | 约 4.9MB：`MZ-ref-city.jpg`（用户给的奇观基准图）、`MZ-v3/`（"人+奇观"两张验证图）、`mz-user/`（镜庭 512 交付版）、`jb/`（军备 512 交付+调色版） |

> **源图不在 mockups 里。** 112 张全尺寸 PNG 已统一归档到仓库根 **`art-src/{CB,SD,GD,MZ,JB}/`**（469MB，`.gitignore` 已忽略，按约定应另存移动硬盘）。

## 四 · 墙与对比图（根目录，仅留最终版与论证用）

| 文件 | 用途 |
|---|---|
| `sd-wall-20261023-v4.jpg` | 沙河整墙（采用版） |
| `wall-gd-native.jpg` | 苍穹整墙（采用版，3:4 取景） |
| `mz-user-wall-512.jpg` | 镜庭整墙（交付版） |
| `jb-wall.jpg` | 军备 9 张 |
| `gd-before-after.jpg` | ★ 论证「定影靶值不可跨阵营复用」事故的对照 |
| `mz-epic-vs-ref.jpg` | ★ 论证镜庭「人 + 奇观背景」方向 |
| `gd-19-vs-02.jpg` | ★ 论证头盔考据（科林斯盔 vs 中世纪板甲） |
| `mz-color-ab.jpg` | ★ 论证主色 A/B（全白漂白 vs 深青成立） |
| `mz-oil-vs-digital.jpg` | ★ 论证画种（油画 vs 数字绘画跑成动漫） |

## 五 · 退役与归档

| 目录 | 内容 |
|---|---|
| `_legacy-ui/` | 退役界面样张：P5R 风格截图、卡组编辑器 v4、图鉴「列表视图」方案、词条四方案样张 |

⚠️ **`_legacy-ui/` 与 `art-trial-*/{sd-fixed,gd-native,refs,MZ-v3,mz-user,jb}` 已在 `.gitignore` 里排除**——
它们要么是与 `art/` 成品重复的副本，要么是外部参考图 / 中间试打 / 退役留档，**只保留在本地**，不进仓库。
历史版本要找回的话：`git show 47179f4:tools/muf-engine/mockups/p5r-title-1366.png > /tmp/x.png`。

## 六 · 命名约定（新批次请遵守）

- 原图：`art-src/<阵营>/<卡ID>-src.png`（不要用 `XX (1).png` 这种导出默认名）
- 成品：`art/<卡ID>.jpg`，统一 `512×682 q88`，底部水印裁净
- 中间试色：进 `art-trial-<日期>/<方案名>/`，被取代后整目录删掉，只留采用版与一张墙

## 七 · 已清理记录

**2026-10-24**：删 `art-trial-20261021/` 下的 `_void`(102M)、`cb-wall`(120M)、`cb-v3/v4/v5`(39M)、`gd-mid`/`gd-fixed`/`gd-lift-a/b`/`gd-unify`(14M)、`sd-processed`/`sd-processed-bright`(9M)、`grain-check`(8M)、`web-kling`(9.6M)、`commander-builtin`(4.6M) 与已空源图目录 —— 共约 **305MB**；删镜庭试打 `MZ-v1`/`MZ-v2` 及散图约 **22MB**；墙图由 21 张精简到 9 张。母版 112 张已归档 `art-src/`。

**2026-10-21**：删 `_void/cb-wall-unified`（118.4MB，作废的「统一曝光」方案）、`art-cand/`（19.3MB，零引用）。
