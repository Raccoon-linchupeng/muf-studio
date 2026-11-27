# MUF 后端与账号体系方案 v1

> **日期**：2026-11-27
> **范围**：Web 测试版的数据回收、身份体系、进度存储；不含 PvP 实现（PvP 属 Godot 阶段）
> **前置状态**：无后端、无账号；全部状态在 `localStorage`（`muf_decks_v1` / `muf_journey_run_v1` / `muf_tut_done` / `muf_vol` / `muf_precon`）
> **一句话结论**：现在做「身份 + 存储 + 采集」的地基，**不做**「注册密码 + 商店支付」的上层建筑。

---

## 0. 结论先行

| 问题 | 结论 | 理由摘要 |
|---|---|---|
| 自动上传 vs 手动点一下 | **自动** | 手动采集率通常 <50%，自动接近 100%；补上失败队列即可 |
| 现在做完整注册登录 | **不做** | 密码/找回/验证/合规四项都是持续成本，测试期收益为零 |
| 现在做测试账号 | **做**，用「邀请码 → 设备令牌」 | 30 行代码即可满足"多个测试者同时在线、数据各自归属、可随时踢人" |
| 现在做商店/付费 | **不做**，只留表 | 卡在支付资质（个人拿不到商户号），不是技术问题 |
| 征途进度 / 自定义卡组云端存储 | **做**，本地优先 + 云端备份 | 单人场景无并发，LWW 足够；云端只承担"换设备恢复"和"你远程查看" |
| 未来 PvP | **不在本架构上做** | 客户端权威 → 服务端权威等于重写引擎；留给 Godot |

**核心设计原则**：`user_id` 这个概念现在就要存在，认证方式以后可以换。这样从"邀请码"升级到"真账号"时，所有对局、卡组、进度数据**零迁移**——只给 `users` 表加几个字段。

---

## 1. 需求拆解

把诉求拆成 6 条，逐条判断"现在做 / 以后做 / 不做"：

| # | 诉求 | 判断 | 说明 |
|---|---|---|---|
| R1 | 完整对局结束自动收战报 | **现在做** | 结算时静默上传，失败进本地队列补传 |
| R2 | 多个可同时登录的测试账号 | **现在做**（轻量） | 邀请码认领，一人一码，独立 `user_id` |
| R3 | 完整账号功能（注册/登录/找回） | **以后做** | Godot 版或正式发布前再上 |
| R4 | 为付费/商店铺垫 | **只留数据模型** | 建 `entitlements` 空表，不写任何支付代码 |
| R5 | 征途进度、自定义卡组存储 | **现在做**（备份级） | 本地优先，云端兜底，不做实时同步 |
| R6 | 未来 PvP | **现在只保证不挡路** | 账号系统保持平台无关（纯 HTTP + Token） |

---

## 2. 为什么不做完整注册登录

这一节写给"我不懂账号系统"的场景——说明成本到底花在哪。

| 成本项 | 具体内容 | 测试期是否需要 |
|---|---|---|
| 密码存储 | 必须用慢哈希（PBKDF2/Argon2）+ 盐；存错方式等于送库 | 否 |
| 找回密码 | 需要发邮件 → 要 SMTP 或第三方邮件服务 → 要域名 SPF/DKIM 配置 | 否 |
| 邮箱/手机验证 | 需要验证码服务（短信要钱、邮件要防滥用） | 否 |
| 风控 | 撞库、批量注册、刷接口，都要限流与验证码 | 否 |
| **合规** | 《个人信息保护法》：收集个人信息需告知同意、最小必要、可删除、可携带；不满 14 周岁需监护人同意 | **一旦收集真实个人信息就成立** |
| 泄露责任 | 真实姓名/邮箱/密码泄露，责任在你个人 | 同上 |

**关键判断**：测试期你只需要回答一个问题——"这份战报是谁打的"。这个问题的答案不需要姓名、邮箱、密码，只需要一个稳定的标识符。

**邀请码方案用 30 行代码回答同一个问题，且天然是白名单**：只有你发出去的码能换到令牌，爬虫和陌生人都进不来。

---

## 3. 推荐方案：邀请码 + 设备令牌

### 3.1 角色与流程

```
你（管理员）
  │ 后台生成 8 位邀请码，发给测试者
  ▼
测试者首次打开游戏
  │ 输入邀请码 + 取个名字
  ▼
POST /api/claim { code, handle }
  │ 服务端校验码 → 建 user → 生成 32 字节随机 token
  │ 只存 token 的 sha256（不存明文）
  ▼
返回 { userId, token }（仅此一次）
  │ 客户端存 localStorage['muf_token']
  ▼
之后所有请求：Authorization: Bearer <token>
```

### 3.2 为什么是"设备令牌"而不是 JWT

| 维度 | 随机 Token + 查表 | JWT |
|---|---|---|
| 撤销 | 改一行 `revoked=1`，立即生效 | 要等过期，或维护黑名单（等于又要查表） |
| 实现 | `crypto.getRandomValues` + sha256 | 要做签名/校验/刷新 |
| 规模适配 | 几十个测试者，一次查询可忽略 | 无状态优势在这个规模下为零 |

结论：测试期用不透明 Token + D1 查表，**更简单且更安全**。将来要接 Godot 或第三方登录，也只换 `claim` 这一环。

### 3.3 邀请码的两种形态

| 形态 | 用法 | 适用 |
|---|---|---|
| 一码一人（推荐） | 每人一个码，认领后作废 | 数据归属清晰，能单独踢人 |
| 一码多人（团队码） | 一个码可被多人认领，各自建 user | 图省事，但仍每人独立 `user_id` |
| ⛔ 一码共用一号 | 多人共用一个 `user_id` | **禁止**——数据混在一起，无法区分谁是谁 |

---

## 4. 自动上传策略

### 4.1 触发条件

只在"一局正常结束"时上传，判据是引擎的终局标志，不是 UI 的按钮：

| 条件 | 处理 |
|---|---|
| `G.winner !== null`（城池归零） | ✅ 上传 |
| 玩家中途关闭页面 / 返回标题 | ❌ 不上传（可选上报一条 `abandon` 轻量记录） |
| 教学局（`G.tutMatch`） | ❌ 不上传（教学数据污染平衡统计） |
| 征途单关结束 | ✅ 上传，标记 `mode='journey'` + `node` |
| 征途整局结束/死亡 | ✅ 额外上传一条 `run` 汇总 |

### 4.2 上传时序

```
checkWin 判定 → 组装 payload → fetch POST（8s 超时）
   ├─ 200 → 右上角一个小勾，无打扰
   └─ 失败/超时 → 写入 localStorage 队列（最多 20 条 FIFO）
                    └─ 下次启动、下次结算时自动 flush
```

**为什么不用 `sendBeacon`**：它拿不到结果，失败了没人知道。数据回收场景必须知道"传上去了没有"，所以用 `fetch + AbortController`。

### 4.3 首次告知（合规最小实现）

进游戏时一行提示条，不是全屏弹窗：

> 测试版会记录对局数据用于平衡分析，不含个人信息。　[知道了]　[关闭上传]

选择存 `localStorage['muf_telemetry']`（`'1'` / `'0'`）。关闭后不发送任何请求，本地功能不受影响。

**这条提示条是必须的**，不是可选项——它是"告知同意"的最低形式。

### 4.4 去重

`match.id = seed + '_' + startedAt`（开局时生成，整局不变）。KV/D1 按主键 upsert，玩家重试或重复结算只会有一条。

---

## 5. 数据模型（D1）

**现在一次定到位**，因为改表比改代码贵。

```sql
-- ① 用户：一行 = 一个测试者（将来 = 一个正式账号）
CREATE TABLE users (
  id           TEXT PRIMARY KEY,      -- u_xxxxxxxx，永不变
  handle       TEXT NOT NULL,         -- 显示名，可改
  role         TEXT DEFAULT 'tester', -- tester | admin
  status       TEXT DEFAULT 'active', -- active | banned
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  -- 以下字段现在为空，接正式账号时填
  email        TEXT,
  password_hash TEXT,
  provider     TEXT,                  -- null | email | wechat | google
  email_verified INTEGER DEFAULT 0
);

-- ② 会话：一个用户可多设备，token 只存哈希
CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,      -- sha256(token)
  user_id      TEXT NOT NULL,
  ua           TEXT,
  created_at   INTEGER,
  last_seen_at INTEGER,
  revoked      INTEGER DEFAULT 0
);

-- ③ 邀请码
CREATE TABLE invites (
  code         TEXT PRIMARY KEY,
  mode         TEXT DEFAULT 'single', -- single | multi
  used_by      TEXT,                  -- user_id（single 用）
  created_at   INTEGER,
  expires_at   INTEGER
);

-- ④ 对局（三层战报一起存）
CREATE TABLE matches (
  id           TEXT PRIMARY KEY,      -- seed_startedAt
  user_id      TEXT NOT NULL,
  schema_v     INTEGER NOT NULL,      -- 3
  version      TEXT, build TEXT,
  mode         TEXT,                  -- standard | journey | tutorial
  seed         INTEGER,
  started_at   INTEGER, ended_at INTEGER, duration_ms INTEGER,
  p0_faction   TEXT, p1_faction TEXT,
  p0_deck      TEXT, p1_deck TEXT,
  p0_cmd       TEXT, p1_cmd TEXT,
  first_player INTEGER, turns INTEGER, winner INTEGER,
  p0_city      INTEGER, p0_max INTEGER,
  p1_city      INTEGER, p1_max INTEGER,
  l0_json      TEXT,                  -- 摘要，<1KB
  l1_json      TEXT,                  -- 逐拍投影，~5KB
  l2_json      TEXT,                  -- 原文 + 事件流 + uid 快照，~30KB
  mismatch     INTEGER DEFAULT 0,     -- 自动对账不一致
  created_at   INTEGER
);
CREATE INDEX idx_matches_user ON matches(user_id, created_at DESC);

-- ⑤ 卡组云端备份
CREATE TABLE decks (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  name       TEXT, faction TEXT,
  json       TEXT,                    -- mufdeck/1 结构
  rev        INTEGER DEFAULT 1,
  updated_at INTEGER,
  deleted_at INTEGER                  -- 软删除，避免"删了又同步回来"
);
CREATE INDEX idx_decks_user ON decks(user_id, updated_at DESC);

-- ⑥ 征途进度
CREATE TABLE runs (
  id         TEXT PRIMARY KEY,
  user_id    TEXT NOT NULL,
  seed       INTEGER, rank TEXT,
  node       INTEGER, level INTEGER,
  city       INTEGER, max_city INTEGER,
  done       INTEGER, dead INTEGER,
  json       TEXT,
  updated_at INTEGER
);

-- ⑦ 预留：解锁/付费（现在空表，不写逻辑）
CREATE TABLE entitlements (
  user_id    TEXT NOT NULL,
  sku        TEXT NOT NULL,
  source     TEXT,                    -- grant | purchase | promo
  granted_at INTEGER,
  PRIMARY KEY (user_id, sku)
);
```

**为什么 `matches` 不按用户分表**：D1 单库够用，靠索引和 `WHERE user_id` 过滤；分表会让统计查询变复杂。

**为什么 `l2_json` 存 D1 而不是 R2**：单条 ~30KB，D1 单行上限 2MB，完全够；多一个 R2 就多一套权限和计费心智，不值得。

---

## 6. API 设计

| 方法 | 路径 | 说明 |
|---|---|---|
| POST | `/api/claim` | `{code, handle}` → `{userId, token}` |
| GET | `/api/me` | 校验 token，返回 handle / role |
| POST | `/api/matches` | 上传一局（自动），返回 `{id}` |
| GET | `/api/matches?limit=50` | 管理员：列表（L0 字段） |
| GET | `/api/matches/:id` | 管理员：单局详情（含三层） |
| GET | `/api/dump.csv` | 管理员：L0 全量导出 |
| GET / PUT | `/api/decks` | 拉取/覆盖云端卡组（数组整体替换或单条 PATCH） |
| GET / PUT | `/api/runs` | 征途进度备份 |
| POST | `/api/admin/invites` | 管理员：生成邀请码 |

**鉴权分层**：玩家 token 只能读写自己的数据；管理员另用一个 `ADMIN_KEY` 环境变量（放在 Worker secret 里，不进代码）。

**CORS**：Worker 独立域名，需允许 `https://muf-demo.pages.dev`。`POST /api/matches` 用 `Content-Type: application/json` 会触发预检，Worker 要正确处理 `OPTIONS`。

---

## 7. 卡组与征途：本地优先 + 云端备份

### 7.1 为什么不做"实时云同步"

单人 PvE，同一时刻只有一个人在用一份数据，没有并发。实时同步带来：冲突解决、离线队列、版本合并——全是成本，收益为零。

### 7.2 具体策略

| 场景 | 行为 |
|---|---|
| 新建/编辑卡组 | 先写 `localStorage`，成功后异步 `PUT /api/decks/:id`（失败静默，标记 `dirty`） |
| 打开卡组列表 | 先渲染本地，再 `GET /api/decks` 比对 `updated_at` |
| 发现云端更新 | **不自动覆盖**，弹一条「发现云端版本，导入？」——卡组是创作物，误覆盖代价高 |
| 换设备 | 输入邀请码认领后自动拉云端卡组 |
| 删除 | 软删除（`deleted_at`），避免"删了下次同步又回来" |

### 7.3 征途进度

`run` 对象已有 `J.save()`（`core/run.js:341`），序列化字段完整。上传时把同一份 JSON 存 `runs.json`，`node/city/done/dead` 抽成列供 SQL 查询。

**注意**：`run` 里含 `log` 数组（每次读档会 push 一条），上传前要截断，否则越长越大。

---

## 8. 商店 / 付费：现在只留表，不写代码

### 8.1 为什么不做

| 障碍 | 说明 |
|---|---|
| **支付资质** | 中国大陆 Web 端收款需要微信支付/支付宝商户号，个人开发者几乎拿不到；Stripe 需境外主体 |
| **无真实用户** | 测试期没有付费对象，商店是空转 |
| **合规** | 虚拟货币/内购涉及消费者权益、退款、未成年人充值限制（防沉迷） |
| **作品集价值** | 面试官看的是"你怎么设计经济系统"，不是"你能不能接支付" |

### 8.2 如果一定要展示

做成**本地演示**：假余额、假商品、点击扣减但不落库，并在文档标注"支付链路未接入"。这样能展示经济系统设计能力，且零风险。

### 8.3 将来实现时的最小骨架

```sql
CREATE TABLE wallets (user_id TEXT PRIMARY KEY, balance INTEGER DEFAULT 0);
CREATE TABLE ledger (
  id TEXT PRIMARY KEY, user_id TEXT, delta INTEGER,
  reason TEXT,          -- purchase | refund | reward
  ref TEXT,             -- order_id
  created_at INTEGER
);
CREATE TABLE orders (
  id TEXT PRIMARY KEY, user_id TEXT, sku TEXT,
  amount_cents INTEGER, status TEXT,   -- created | paid | refunded
  provider_txn TEXT,
  idempotency_key TEXT UNIQUE,         -- 防重复回调
  created_at INTEGER, paid_at INTEGER
);
```

三条铁律：**回调必须验签**、**订单必须幂等**、**余额变动只能写 ledger 不能直接改 balance**（可审计）。

---

## 9. PvP 对架构的影响

### 9.1 为什么不能"顺手加"

现在引擎跑在浏览器（`core/engine.js` 挂在 `globalThis`），所有判定在客户端。PvP 必须做到：

| 要求 | 现状 | 差距 |
|---|---|---|
| 服务端权威判定 | 客户端跑引擎 | 引擎要能在 Node/Workers 跑，且无 DOM 依赖 |
| 操作序列上行、状态下行 | 无 | 要设计协议 + 断线重连 + 超时裁决 |
| 匹配/房间 | 无 | 要 Durable Objects 或长连接 |
| 反作弊 | 无 | 客户端可改内存 → 服务端必须复核 |

工作量约等于"把引擎搬一遍 + 写一套网络层"，与 Godot 版重合。

### 9.2 现在唯一要做的

**保证账号层平台无关**：纯 HTTP + Bearer Token，不依赖浏览器 Cookie / localStorage 结构。这样 Godot 版可以直接复用同一套 `/api/*`，不用重做账号。

**不要做的事**：不要在账号表里塞"当前对局状态"（PvP 需要的是服务端权威状态，不是客户端快照）。

---

## 10. 从「邀请码」升级到「正式账号」的路径

| 步骤 | 操作 | 数据影响 |
|---|---|---|
| 1 | `users` 表加 `email` / `password_hash` / `provider` 字段（已在表里预留） | 无 |
| 2 | 新增 `POST /api/auth/register`、`/api/auth/login` | 无 |
| 3 | 玩家用邮箱注册后，把当前设备 token 绑到新账号（同一 `user_id`） | 历史对局自动归属 |
| 4 | 邀请码退化为"内测白名单"，或直接废弃 | 无 |

**关键**：因为 `matches/decks/runs` 全部按 `user_id` 外键，而 `user_id` 从第一天就存在，**升级不需要迁移任何历史数据**。这就是为什么现在不做密码、但要把 `user_id` 定下来。

---

## 11. 实施顺序

| 阶段 | 内容 | 依赖 |
|---|---|---|
| **P0** | D1 建表 + Worker 骨架 + `/api/claim` + 邀请码生成 | 需要 CF Account ID + Token |
| **P1** | 引擎 `pushFx` 补 `lane`；组装 L0/L1/L2；结算自动上传 + 失败队列 | P0 |
| **P2** | 管理端列表页 + `/dump.csv`（你能看数据） | P1 |
| **P3** | 卡组云端备份 + 征途进度备份（本地优先） | P1 |
| **P4** | 首屏告知条 + 设置里的上传开关 | P1 |
| **P5**（Godot 前） | 正式账号：邮箱注册/登录、找回密码 | P2–P3 稳定后 |
| **P6**（需要资质） | 商店 / 付费 | P5 + 商户号 |

**P0–P2 是"能收到数据"的最小闭环**，做完就能发链接。P3–P4 是同批次的完善项。

---

## 12. 风险与"现在不做"清单

### 12.1 风险

| 风险 | 影响 | 缓解 |
|---|---|---|
| 免费额度用尽 | 上传失败（静默） | 每日 1000 局内不会触发；本地队列兜底 |
| 单点故障 | Worker 挂了数据传不上 | 本地队列最多留 20 局，恢复后补传 |
| 数据归属争议 | 玩家要求删除自己的数据 | `user_id` 可定位，一条 SQL 全删（合规要求，必须能删） |
| 玩家不想被记录 | 信任问题 | 首屏告知 + 开关，关闭后零请求 |
| 令牌泄露 | 他人冒充 | Token 只存哈希、可即时撤销、一人一码 |

### 12.2 现在明确不做

- 密码注册 / 找回密码 / 邮箱验证
- 第三方登录（微信/QQ/Google）
- 商店、内购、虚拟货币、支付回调
- 排行榜、好友、观战
- PvP、匹配、房间
- 实时云同步（卡组/进度的双向合并）

这七项里，**只有"删数据"是现在就要能做的**（合规底线），其余都可以推迟。

---

## 13. 附：三个关键判断的通俗解释

**① 为什么"邀请码"就够了**
你现在的需求不是"玩家能在任何设备登录自己的账号"，而是"我要搞清楚这局是谁打的、他打了多少局"。前者是产品需求，后者是数据需求。数据需求只需要一个 ID。邀请码给你的就是这个 ID，还顺带解决了"不让陌生人进来"。

**② 为什么账号要"平台无关"**
你未来要迁 Godot。如果现在把身份绑死在浏览器（Cookie、localStorage 结构、页面跳转），迁的时候就得重写。如果只是"HTTP + 一个 Token 字符串"，Godot 里一行 `HTTPRequest` 就能用同一套接口。

**③ 为什么 PvP 是分水岭**
PvE 里客户端说"我赢了"就算赢了，因为没有第二个人受损。PvP 里客户端说"我赢了"必须服务端复核，否则改内存就能赢。这一条决定了"引擎在哪跑"，而引擎在哪跑决定了整个后端形态。所以 PvP 不是"加个联机按钮"，是换一套判定归属。
