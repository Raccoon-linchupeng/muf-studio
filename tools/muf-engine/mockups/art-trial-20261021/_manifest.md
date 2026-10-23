# art-trial-20261021 · 整理清单（2026-10-21）

> 所有移动均可逆：按右列路径移回左列即可。

> ## ⚠️ 路径已二次变更（2026-10-24）
> 下表右列的 `src/` **已不存在** —— 27 张源图连同沙河/苍穹/镜庭/军备的源图一起，
> 统一归档到了**仓库根 `art-src/{CB,SD,GD,MZ,JB}/`**（`.gitignore` 已忽略）。
> 即 `src/CB-01-src.png` 现在是 `art-src/CB/CB-01-src.png`。
> 同时下表涉及的 `cb-wall/`、`cb-v3~v5/`、`grain-check/`、`_void/` 等试色目录已于同日删除。
> 本文件仅作历史追溯保留。

| 原位置 | 新位置 |
|---|---|
| `CB (1).png` | `src/CB-01-src.png` |
| `CB (2).png` | `src/CB-02-src.png` |
| `CB (3).png` | `src/CB-03-src.png` |
| `CB (4).png` | `src/CB-04-src.png` |
| `CB (5).png` | `src/CB-05-src.png` |
| `CB (6).png` | `src/CB-06-src.png` |
| `CB (7).png` | `src/CB-07-src.png` |
| `CB (8).png` | `src/CB-08-src.png` |
| `CB (9).png` | `src/CB-09-src.png` |
| `CB (10).png` | `src/CB-10-src.png` |
| `CB (11).png` | `src/CB-11-src.png` |
| `CB (12).png` | `src/CB-12-src.png` |
| `CB (13).png` | `src/CB-13-src.png` |
| `CB (14).png` | `src/CB-14-src.png` |
| `CB (15).png` | `src/CB-15-src.png` |
| `CB (16).png` | `src/CB-16-src.png` |
| `CB (17).png` | `src/CB-17-src.png` |
| `CB (18).png` | `src/CB-18-src.png` |
| `CB (19).png` | `src/CB-19-src.png` |
| `CB (20).png` | `src/CB-20-src.png` |
| `CB (21).png` | `src/CB-21-src.png` |
| `CB (22).png` | `src/CB-22-src.png` |
| `CB (23).png` | `src/CB-23-src.png` |
| `CB (24).png` | `src/CB-24-src.png` |
| `CB (25).png` | `src/CB-25-src.png` |
| `CB (26).png` | `src/CB-26-src.png` |
| `CB (27).png` | `src/CB-27-src.png` |
| `cb-wall-unified/` | `_void/cb-wall-unified/` |
| `cb22/` | `_void/cb22/` |
| `preview/` | `_void/preview/` |
| `cb-cards/` | `_void/cb-cards/` |
| `cb-reskin/` | `_void/cb-reskin/` |
| `cb-soft/` | `_void/cb-soft/` |
| `cb-soft-v2/` | `_void/cb-soft-v2/` |
| `concept/` | `_void/concept/` |
| `refs-out/` | `_void/refs-out/` |

## 保留在原位（有引用，不能随便动）

| 目录 | 原因 |
|---|---|
| `cb-wall/` | `batch.py` 与《美术验收标准》引用；CB-xx.png 是定稿逐张定影版 |
| `web-kling/` | `check_kling.py` 与《美术验收标准》引用 |
| `grain-check/` | 《美术验收标准》引用（笔触比测量） |
| `refs/` | LoR / 炉石 参考图，标准文档的对照基准 |
| `cb-v3/` `cb-v4/` `cb-v5/` | 管线各版本试验，`pipeline5.py` 等脚本按名引用 |
| `mockups/art/` | **`ART{}` 表引用，重命名会让 demo 破图** |
| `mockups/art-anchor/` `art-cand/` | 同上（ART 表另有引用） |