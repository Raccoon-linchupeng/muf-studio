# MUF 部署与上线操作卡 v1

> **日期**：2026-11-04 ｜ **执行人**：你 ｜ **耗时**：约 20 分钟
> **目标**：把线上 `muf-demo.pages.dev` 从 10-29 的 9.51MB 旧包，换成 11-03 的 0.68MB 新包。
> **前置事实**（已核实）：
> - 本地 `dist/` = `index.html` 708KB + `assets/` 170 个文件（165 图 + 5 BGM），冒烟 13/13 通过
> - 线上当前 = 9,507,937 字节单文件（图全部内联），构建 `d0841e1`（10-29）
> - 本地构建 = `b3cb02d`（11-03，dirty），与 HEAD 差 3 个提交

---

## 〇、三条前置纪律（先看，别跳）

1. **不要重新构建**。工作区有 11 个文件未提交（含 `engine.js` / `ui_v2.js`），现在跑 `build.py` 会把半成品打进发布包。**直接部署现有 `dist/`。**
2. **必须传整个 `dist` 文件夹**，不是只传 `index.html`。新包的图片和音乐在 `assets/` 里，少传就是满屏破图。
3. **部署前记下旧构建号** `d0841e1`。回滚要靠它。

---

## 一、方案 A · 命令行（推荐，以后一条命令）

### 1.1 打开 Git Bash，执行

```bash
cd "E:/Desktop/M-UNIVERSE'S FIGHT"
export HTTPS_PROXY=http://127.0.0.1:7897
export HTTP_PROXY=http://127.0.0.1:7897
npx wrangler@latest pages deploy dist --project-name=muf-demo --branch=main --commit-dirty=true
```

### 1.2 第一次会发生什么

- 终端提示 `Allow Wrangler to open a page in your browser?` → 输 `y`
- 浏览器弹出 Cloudflare 授权页 → 登录你的账号 → 点 **Allow**
- 回到终端，开始上传 171 个文件，约 10–40 秒
- 成功输出形如：`Deployment complete! Take a peek over at https://xxxx.muf-demo.pages.dev`

> 若提示 `project not found`：把 `--project-name=muf-demo` 换成你实际的项目名（Cloudflare 后台 Workers & Pages 里能看到）。
> 若 `npx` 卡在下载：确认代理那两行 `export` 执行了；或在后台方案 B 走一遍。

---

## 二、方案 B · 后台拖拽（最稳，不需要命令行）

1. 打开 <https://dash.cloudflare.com> → 左侧 **Workers & Pages**
2. 点进项目 **muf-demo**（就是现在提供 `muf-demo.pages.dev` 的那个）
3. 右上角 **Create new deployment**（旧界面叫 **Upload assets**）
4. 把 **`E:\Desktop\M-UNIVERSE'S FIGHT\dist` 这个文件夹整个拖进上传区**
   - 拖文件夹，不是拖里面的文件；上传后应能看到 `index.html` 与 `assets/` 同级
5. 点 **Deploy**，等 10–30 秒
6. 看到 **Success** 即替换完成（生产环境自动切到新版本，旧版留作历史）

---

## 三、验收（5 项，必须真做）

| # | 怎么验 | 通过标准 |
|---|---|---|
| 1 | 电脑 Chrome 打开 `https://muf-demo.pages.dev/?v=1104` | 3 秒内出首页，不是黑屏 |
| 2 | 点 **☰** → 菜单最下方版本行 | `v0.1.0-alpha.1 · 2026-11-03 · b3cb02d` |
| 3 | F12 → Network → 刷新 → 按状态排序 | **0 个 404**（有 404 就是 assets 没传全） |
| 4 | 开局选预组 → 看图鉴 | 卡面是**插画**，不是「阵营纹 + 汉字」兜底 |
| 5 | 手机 4G 打开同一链接 | 能进对局；用**点选**（先点手牌，再点格位）能出牌 |

**加分项**：点开音量滑杆，BGM 能播（5 条 mp3 已外置）。

---

## 四、出问题怎么办

| 现象 | 原因 | 处理 |
|---|---|---|
| 白屏 | 只传了 `index.html`，`assets/` 没传 | 重传整个 `dist` 文件夹 |
| 图全破 / 404 | 同上，或传到了子目录里 | 确认 `index.html` 与 `assets/` 同级 |
| 版本行还是旧的 | 浏览器/CDN 缓存 | 加 `?v=1104` 或 Ctrl+F5；等 1 分钟 |
| `npx` 报网络错误 | 代理没生效 | 确认两行 `export`；或走方案 B |
| 想退回旧版 | —— | Cloudflare → 项目 → **Deployments** → 找 `d0841e1` → **Rollback** |

---

## 五、上线之后（同一天顺手做）

1. 把链接填进三处：简历 PDF、作品集 PDF、BOSS 个人优势。
2. 手机扫自己链接，截一张「对局中」的图 —— 60 秒视频的封面就用它。
3. 建问卷（腾讯问卷，四问已在总规划 §四），把链接贴在游戏里或发给测试者。

---

## 六、`dist/` 里每个文件是干什么的（传错了会知道）

| 文件 | 作用 | 能不能少 |
|---|---|---|
| `index.html` | 整个游戏（含 UI、引擎、卡数据） | 不能 |
| `assets/*.jpg` | 165 张卡图与立绘 | 不能（少一张就破一张） |
| `assets/*.mp3` | 5 条 BGM | 能少，但少一条少一首 |
| `robots.txt` | 禁止搜索引擎收录 | 建议留 |
| `_headers` | `noindex` 等响应头 | 建议留 |
| `SHA256SUMS.txt` | 发布包校验和 | 建议留 |

---

## 七、附：单机游戏怎么算"上线"

**单机不是不能上线，只是"上线"的含义不同。**

| | 网游 / 服务型游戏 | MUF（单机本地对战） |
|---|---|---|
| 上线 = | 开服，持续运营 | **发布 / 上架**，出一个可下载或可访问的版本 |
| 需要 | 服务器、账号、匹配、反作弊、运维 | 一个静态托管 + 一个能被人找到的页面 |
| 数据来源 | 后台埋点（DAU/留存/付费） | **问卷 + 试玩会**（拿不到后台数据） |
| 成本 | 每月服务器 + 人力 | **0 元**（Cloudflare Pages 免费额度足够） |
| 备案 | 境内服务器需 ICP 备案 | `pages.dev` 子域名**不需要备案** |

MUF 的技术事实（已核实）：纯静态、零后端、无 XHR / WebSocket / 联网请求；存档只在 `localStorage`（音效开关 / 音量 / 上次卡组 / 教学进度 / 自组卡组），**换设备不同步**。所以它天然是"单机"，也天然能零成本发布。

**对求职的影响**：`上线` 这个词别用，用「已发布可试玩」。面试时说"上线"会被追问 DAU，说"网页可试玩、已发布"没人能挑刺。
