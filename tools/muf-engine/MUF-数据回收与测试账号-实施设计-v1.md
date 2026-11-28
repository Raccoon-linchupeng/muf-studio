# MUF 数据回收与测试账号 · 实施设计 v1

> **日期**：2026-11-27
> **范围**：R1 对局自动采集 / R2 测试账号（一码多人）/ R5 卡组与征途进度云端备份
> **不做**：注册密码登录、商店支付、排行榜、PvP、实时双向同步
> **上游文档**：`MUF-后端与账号体系方案-v1.md`（架构判断与理由）；本文是落地设计，冲突时以本文为准

---

## 0. 一句话设计

> 测试者输一次团队码 → 拿到一个长期身份 → 之后每局结束**自动上传**三层战报 → 卡组和征途进度静默备份到云端 → 你在一个管理页面上看到所有数据，并能一键导出 CSV。

---

## 1. 用户可见的完整旅程

```
① 第一次打开 muf-demo.pages.dev
   标题页多一个入口：[输入测试码]
        ↓
② 输入 8 位测试码 + 取个名字（例：老林）
        ↓
   POST /api/claim {code, handle}
        ↓
   成功 → 本地存两个东西：
          muf_uid   = "u_7f3a2c91"
          muf_token = "9c1e...44字节"
        ↓
③ 正常玩。每次完整对局结束，右上角飘一个小勾「已记录」
   （失败则静默入队，下次启动补传，玩家无感）
        ↓
④ 换设备 / 清了缓存
   标题页 [输入测试码] 下面多一行：[用恢复码登录]
        ↓
   粘贴设置页里那串恢复码 → 身份回来，卡组与征途进度自动拉回
```

**关键体验点**：
- 全程不需要邮箱、密码、验证码
- 恢复码 = token 本身的可复制形式，丢了就等于丢号（测试期可接受，文档里会写明）
- 上传失败对玩家不可见，不影响任何操作

---

## 2. 团队码规则（一码多人）

你选了"一码多人"，需要定清楚边界，否则码一泄露就收不住。

| 字段 | 含义 | 建议默认值 |
|---|---|---|
| `code` | 8 位大写字母+数字，排除易混字符（0/O/1/I/L） | 你生成 |
| `max_uses` | 最多允许多人认领 | **10**（按你这批测试人数 + 余量） |
| `used_count` | 已认领次数 | 自动累加 |
| `expires_at` | 过期时间 | **发码后 14 天** |
| `revoked` | 立即作废开关 | 随时可置 1 |

**规则**：

1. 同一个码可以被 N 个不同的人认领，**每人得到独立的 `user_id`**，数据互不可见
2. 认领时 `handle` 由测试者自己填；同名不阻止（测试期重名不影响数据，因为有 `user_id`）
3. 码用满 / 过期 / 撤销后，新的认领请求返回明确原因（"测试码已失效，找发码人要新的"），不报错不说技术细节
4. **撤销码不影响已认领的人**——他们的 token 仍然有效，只挡住新认领。要踢具体某人，走"撤销该用户的所有 session"
5. 管理页能看到：这个码被谁认领、各自打了多少局

**为什么不设"一码一人"**：你说要一码多人，多人共码的最大风险是码流传出去。用 `max_uses + expires_at + 可撤销` 三件把它框住即可，不需要改设计。

---

## 3. 数据表（D1，本轮只建 6 张）

比上游方案少一张 `entitlements`（本轮不做付费）。**全部用 D1，不用 KV**——因为要统计（`GROUP BY 阵营`、`按版本筛`），KV 只能按 key 取值，做统计要全量拉。

```sql
-- ① 测试码
CREATE TABLE invites (
  code       TEXT PRIMARY KEY,
  max_uses   INTEGER NOT NULL DEFAULT 10,
  used_count INTEGER NOT NULL DEFAULT 0,
  expires_at INTEGER,
  revoked    INTEGER NOT NULL DEFAULT 0,
  note       TEXT,
  created_at INTEGER NOT NULL
);

-- ② 用户（一个测试者一行；将来接正式账号只加字段）
CREATE TABLE users (
  id           TEXT PRIMARY KEY,        -- u_ + 8 位 hex
  handle       TEXT NOT NULL,
  invite_code  TEXT,                    -- 来自哪个码（便于追责）
  role         TEXT NOT NULL DEFAULT 'tester',
  status       TEXT NOT NULL DEFAULT 'active',
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  -- 预留（本轮不填）
  email TEXT, password_hash TEXT, provider TEXT, email_verified INTEGER DEFAULT 0
);

-- ③ 会话（一个用户可多设备）
CREATE TABLE sessions (
  token_hash   TEXT PRIMARY KEY,        -- sha256(token)，永不存明文
  user_id      TEXT NOT NULL,
  ua           TEXT,
  created_at   INTEGER NOT NULL,
  last_seen_at INTEGER,
  revoked      INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

-- ④ 对局（三层一起存）
CREATE TABLE matches (
  id           TEXT PRIMARY KEY,        -- {seed}_{startedAt}
  user_id      TEXT NOT NULL,
  schema_v     INTEGER NOT NULL,        -- 1
  version      TEXT, build TEXT,
  mode         TEXT NOT NULL,           -- standard | journey
  seed         INTEGER,
  started_at   INTEGER, ended_at INTEGER, duration_ms INTEGER,
  p0_faction   TEXT, p1_faction TEXT,
  p0_deck      TEXT, p1_deck TEXT,
  p0_cmd       TEXT, p1_cmd TEXT,
  first_player INTEGER, turns INTEGER, winner INTEGER,
  p0_city      INTEGER, p0_max INTEGER,
  p1_city      INTEGER, p1_max INTEGER,
  node         INTEGER,                 -- 征途：第几关
  l0_json      TEXT, l1_json TEXT, l2_json TEXT,
  mismatch     INTEGER NOT NULL DEFAULT 0,
  created_at   INTEGER NOT NULL
);
CREATE INDEX idx_matches_user ON matches(user_id, created_at DESC);
CREATE INDEX idx_matches_mode ON matches(mode, version, created_at DESC);

-- ⑤ 卡组云端备份
CREATE TABLE decks (
  id         TEXT PRIMARY KEY,          -- 客户端生成的 dk_xxxx
  user_id    TEXT NOT NULL,
  name       TEXT, faction TEXT,
  json       TEXT NOT NULL,
  rev        INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL,
  deleted_at INTEGER
);
CREATE INDEX idx_decks_user ON decks(user_id, updated_at DESC);

-- ⑥ 征途进度（一用户一份，按 seed 区分多局）
CREATE TABLE runs (
  id         TEXT PRIMARY KEY,          -- {user_id}_{seed}
  user_id    TEXT NOT NULL,
  seed       INTEGER, rank TEXT,
  node       INTEGER, level INTEGER,
  city       INTEGER, max_city INTEGER,
  done       INTEGER, dead INTEGER,
  json       TEXT NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_runs_user ON runs(user_id, updated_at DESC);
```

---

## 4. API 契约

统一前缀 `/api`。除 `claim` 外全部要求 `Authorization: Bearer <token>`。

### 4.1 `POST /api/claim`（免鉴权）

```jsonc
// 请求
{ "code": "K7M2QX9P", "handle": "老林" }

// 200
{ "userId": "u_7f3a2c91", "token": "9c1e...(64 hex)", "handle": "老林" }

// 4xx（统一结构，不暴露内部细节）
{ "ok": false, "reason": "code_invalid" }   // code_invalid | code_expired | code_full | code_revoked | bad_input
```

服务端动作：校验码 → `used_count + 1` → 建 user → 生成 32 字节随机 token → 存 `sha256(token)` → 返回明文 token（仅此一次）。

### 4.2 `GET /api/me`

```jsonc
{ "userId": "u_7f3a2c91", "handle": "老林", "matches": 12, "decks": 3 }
```

### 4.3 `POST /api/matches`（自动上传）

```jsonc
// 请求：见 §5 的 payload
// 200
{ "ok": true, "id": "482139047_1732629000000", "mismatch": false }
// 409（重复，幂等返回成功语义）
{ "ok": true, "id": "...", "dup": true }
```

### 4.4 卡组 / 征途

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/api/decks` | 返回该用户全部未删除卡组 |
| PUT | `/api/decks/:id` | 整体覆盖单条（含 `updated_at`） |
| DELETE | `/api/decks/:id` | 软删除（置 `deleted_at`） |
| GET | `/api/runs/latest` | 最近一份进度 |
| PUT | `/api/runs/:id` | 覆盖 |

### 4.5 管理端（`X-Admin-Key` 头，值放 Worker secret）

| 方法 | 路径 | 说明 |
|---|---|---|
| GET | `/admin` | HTML 页面：对局列表 + 筛选 + 详情 |
| GET | `/admin/matches.csv` | L0 全量导出 |
| GET | `/admin/match/:id` | 单局三层详情（JSON） |
| GET | `/admin/users` | 用户列表（局数/最近活跃） |
| POST | `/admin/invites` | 生成码 `{maxUses, days}` |
| POST | `/admin/invites/:code/revoke` | 作废 |
| POST | `/admin/users/:id/revoke` | 踢人（撤销全部 session） |

---

## 5. 三层战报 payload（本轮核心）

### 5.1 总体

```jsonc
{
  "schemaV": 1,
  "meta": {                       // ← L0：统计用，< 1 KB
    "version": "0.6.3", "build": "7a7aedf",
    "mode": "standard",
    "seed": 482139047,
    "startedAt": 1732629000000, "endedAt": 1732631400000, "durationMs": 2400000,
    "p0": { "faction": "SD", "deck": "白骨渡口", "cmd": "SD-02", "city": 12, "max": 28 },
    "p1": { "faction": "CB", "deck": "焚城",     "cmd": "CB-01", "city": 0,  "max": 22 },
    "firstPlayer": 1, "turns": 11, "winner": 0,
    "node": null,                 // 标准 = null；征途 = 关卡号 1..7（进 D1 的 node 列）
    "run": null                   // 标准 = null；征途 = {runSeed,rank,level,totalLevels,hero}
  },
  "units": { /* uid → 卡面快照，见 5.2 */ },
  "beats": [ /* L1：逐拍指针事件，见 5.3 */ ],
  "raw":   { /* L2：log / fx 原文，见 5.4 */ }
}
```

### 5.2 `units` — uid 快照（必须在开局存一份）

引擎的 `strike` 事件只有 uid（`engine.js:2544`），没有名字。所以开局时对双方全部单位做一次快照：

```jsonc
"units": {
  "12": { "n": "涅墨亚的狮子", "c": "SD-07", "f": "SD", "atk": 8, "hp": 6, "kw": ["疾步"] },
  "31": { "n": "眼镜蛇神瓦吉特", "c": "CB-03", "f": "CB", "atk": 4, "hp": 7, "kw": [] }
}
```

只在单位**首次出现**时写一条（含后来召唤的 token），整局共用。

### 5.3 `beats` — L1 逐拍投影

一条 = 一次**对位交互或一次冲城**，按结算顺序排列：

```jsonc
{ "r": 5, "lane": 1, "seg": "q", "a": 12, "d": 31, "n": 6, "h": 6, "die": [31] }
{ "r": 5, "lane": 2, "seg": "n", "a": 14, "d": 33, "n": 4, "h": 3, "die": [] }
{ "r": 5, "lane": 3, "seg": "n", "a": 15, "d": null, "n": 6, "city": 1 }
```

| 字段 | 含义 | 来源 |
|---|---|---|
| `r` | 回合数 | `g.turn` |
| `lane` | 战场槽位 1–5（**不是结算序号**） | 待补：`pushFx` 加 `lane` |
| `seg` | `q` 先制 / `n` 普通 | `strike.phase` |
| `a` / `d` | 攻击者 / 防御者 uid（未格挡时 `d=null`） | `strike.atk` / `.def` |
| `n` | 原始伤害 | `strike.n` |
| `h` | **实际掉血** | `hurt.real`（有护甲/减伤时 ≠ `n`） |
| `die` | 本次死亡的单位 uid 列表 | `die` 事件 |
| `city` | 冲城时目标方（0/1） | `city` 事件 |

**为什么 `n` 和 `h` 都要**：`strike.n` 是"打出去多少"，`hurt.real` 是"实际掉多少"。有护甲/减伤时两者不同。只存 `n` 会高估伤害，只存 `h` 会看不出原始攻击力——两个都要，才能既验算又分析。

**为什么 `lane` 必须补**：`pairSeq` 是结算序号（`ordered.forEach` 的计数器，`engine.js:2552`），空轨会让它和"第几槽"错位。玩家看见的是槽位，你复盘对的也是槽位。

### 5.4 `raw` — L2 原文（唯一无损层）

```jsonc
"raw": {
  "log": [ "【构筑·P0】...", "【拍 3】...", "  ├ 涅墨亚的狮子 打 眼镜蛇神瓦吉特 8", "..." ],
  "fx":  [ { "t": "strike", "atk": 12, "def": 31, "n": 6, "phase": "quick", "pairSeq": 11, "seq": 87 }, "..." ]
}
```

- `log`：`G.log` 原样，不做任何裁剪
- `fx`：`g.fx` 原样（含 `seq` / `pairSeq`），这是机械可对账的部分

**体积实测预期**：一局 12 回合，`log` 约 446 行 / 23 KB，`fx` 约 300–600 条 / 12–20 KB，加上 `units` 与 `beats`，整包 **35–45 KB**，gzip 后 **7–9 KB**。一次 POST 完全承受得住。

---

> **2026-11-28 实测口径（征途接线后）**
> 征途每关是独立一局，`game.seed = run.seed + level*101` —— **每关 seed 都不同**，`matches.id = seed_startedAt` 串不成一次爬塔。
> 所以 L0 必须带 `run.runSeed`（`run.js:66` 的 `run.seed`，跨关稳定）与 `node`（关卡号）。
> 接线点：`jrBeginLevel()` 调 `MUF_REP.begin(..., {runSeed,rank,level,totalLevels,hero})`；`renderJourneyEnd()` 调 `finish(G)`。
> ⛔ 这条路径**不走 `startMatch`**，所以 `begin` 必须显式调用 —— 之前就是漏在这里，PvE 一条战报都没有。
> 已知：**中途退出/回首页的那一关不记录**（无 winner，与标准局同口径）。

## 6. 自动上传的工程细节

### 6.1 触发点

| 事件 | 上传 | mode |
|---|---|---|
| 标准局城邦归零（`G.winner !== null`） | ✅ | `standard` |
| 征途单关结束（`renderJourneyEnd`） | ✅ 每关一条 | `journey`，带 `node` = 关卡号 |
| 征途整局通关/死亡 | ❌ **不另发汇总**（2026-11-28 改判） | 由最后一关的 `winner` + `node === totalLevels` 推；run 级上下文写在每条 L0 的 `run` 里 |
| 教学局 | ❌ | — |
| 中途返回标题 / 关页面 | ❌ | — |

### 6.2 流程

```
结算判定
  → 组装 payload（§5）
  → 本地跑一次对账（fx 反算血量 vs meta 里的城邦/单位血量）
  → fetch POST /api/matches（AbortController 8s）
      ├─ 200 → 小勾提示，清队列
      └─ 失败/超时/离线 → 写入 localStorage['muf_upload_q']（最多 20 条 FIFO）
                            → 下次启动 / 下次结算时 flush 一次
```

### 6.3 三个必须的防错

| 问题 | 处理 |
|---|---|
| 玩家连点两次「再战一局」 | `id = seed_startedAt` 主键幂等，重复插入返回 `dup:true` |
| 上传时玩家关页面 | `fetch` 在 `beforeunload` 里不可靠 → 先写队列再发，成功才删队列 |
| 队列越积越多（长期离线） | FIFO 上限 20 条，超出丢最旧，并在控制台留一行记录 |

### 6.4 开关与告知

- 首次进游戏：底部一行提示条「测试版会记录对局数据用于平衡分析，不含个人信息。［知道了］［关闭上传］」，存 `localStorage['muf_telemetry']`
- 设置面板加一项「上传对局数据：开/关」
- 关闭后：不发送任何请求，队列也不写

---

## 7. 卡组与征途的云端备份（R5）

### 7.1 策略：本地永远优先，云端只做兜底

| 动作 | 行为 |
|---|---|
| 新建/编辑卡组 | 立即写 `localStorage`，**debounce 5 秒**后静默 `PUT /api/decks/:id` |
| 打开卡组列表 | 先渲染本地；后台 `GET /api/decks`，只在"云端有本地没有"时提示导入 |
| 云端有同名更新 | **不自动覆盖**，弹「发现云端版本（3 天前），导入？」 |
| 删除 | 本地删 + 软删除云端 |
| 新设备认领成功 | 自动 `GET /api/decks` + `/api/runs/latest`，有则提示「发现 3 套卡组，恢复？」 |

### 7.2 征途进度

- 复用 `J.save()` 的序列化（`core/run.js:341`），**上传前截断 `run.log`**（每次读档 push 一条，会无限增长），只留最近 20 条
- `runs.id = user_id + '_' + seed`，同一局多次覆盖写
- 恢复时走 `J.load()` 的既有路径，不新写读档逻辑

### 7.3 为什么不做实时双向同步

单人 PvE 没有并发；实时同步要处理冲突合并、离线队列、字段级 diff——三项全是成本，收益为零。**"本地优先 + 手动恢复"已经能覆盖 100% 的真实场景**（换设备、清缓存）。

---

## 8. 管理端页面（你能看到什么）

`https://muf-log.<你的>.workers.dev/admin?k=<口令>`

```
┌─ MUF 测试数据 ────────────────────────────────┐
│ 共 37 局 · 6 位测试者 · 最近同步 3 分钟前      │
│ [全部] [标准 31] [征途 6]   版本 [0.6.3 ▾]     │
│                              [导出 CSV]        │
├───────────────────────────────────────────────┤
│ 时间    测试者  模式  阵营对阵      先手 回合 结果 │
│ 11-27  老林    标准  SD vs CB       P2   11  胜  │
│ 11-27  Aki     标准  MZ vs GD       P1    9  负  │
│ ...                                            │
└───────────────────────────────────────────────┘
点某一行 → 三层折叠详情（摘要 / 逐拍 / 原文）
```

CSV 列 = `meta` 的全部扁平字段，直接拖进 Excel 做透视：按阵营胜率、按先手胜率、按版本对比。

---

## 9. 安全与隐私（测试期最小实现）

| 项 | 做法 |
|---|---|
| Token 存储 | 只存 `sha256`，泄露数据库也拿不到可用令牌 |
| 令牌传递 | `Authorization: Bearer`，不放 URL（避免进日志/Referer） |
| 管理员口令 | Worker `secret`，不进代码、不进 Git |
| 限流 | 每 IP 每分钟 30 次（够用，防误刷） |
| 不收集 | IP 不落库、不收集邮箱、不收集设备指纹、不做行为追踪 |
| 可删除 | 提供 `DELETE /admin/users/:id`，一条 SQL 清空该用户全部数据（合规底线） |
| 留存 | D1 里保留到测试结束，导出 CSV 后可整体清空 |

---

## 10. 验收标准（怎么算做对了）

| # | 断言 | 手段 |
|---|---|---|
| 1 | 认领流程闭环 | 输码 → 拿到 uid/token → 刷新页面身份还在 |
| 2 | 团队码上限生效 | `max_uses=2` 时第 3 次认领返回 `code_full` |
| 3 | 过期码被拒 | `expires_at` 设为昨天 → 返回 `code_expired` |
| 4 | 撤销码不影响老用户 | revoke 后老 token 仍能上传，新认领失败 |
| 5 | 对局自动上传 | 打完一局，管理页 1 分钟内出现该条 |
| 6 | 断网不丢 | 断网打完 → 队列有 1 条 → 恢复网络重启 → 管理页出现 |
| 7 | **战报无损** | 用 `beats` 重建战报，与原 `log` 逐条比对：每条轨的伤害数、死亡、城伤**完全一致** |
| 8 | **多轨不错报** | 构造 3 轨含疾步的对局，`beats` 的 `lane/seg` 顺序与引擎结算序一致 |
| 9 | 实扣不虚高 | 带护甲的对局，`h` < `n` 且 `h` 等于血量真实变化 |
| 10 | 卡组恢复 | 换浏览器认领 → 提示恢复 → 卡组内容逐字一致 |
| 11 | 删除生效 | 删用户后，该 uid 的 matches/decks/runs 全部为空 |
| 12 | 关闭开关后零请求 | 关掉上传，打完整局，网络面板无请求 |

**第 7、8 条是这套设计里最容易被糊弄过去的**，所以要做成自动脚本：`tools/muf-engine/verify_rep.js` 跑 50 局 AI vs AI，每局用 `beats` 反解，跟 `log` 里的 `├ 伤害` / `└ 阵亡` / 城伤行做字符串级比对，任何不一致立即报错并打印「第几回合第几轨」。没有这道闸门，"不丢信息"只是口头承诺。

---

## 11. 实施顺序（本轮）

| 步 | 内容 | 依赖 | 谁能做 |
|---|---|---|---|
| S1 | `_headers` 缓存策略（顺带，降故障率） | 无 | 我 |
| S2 | 引擎 `pushFx` 补 `lane` + 跑闸门 | 你点头 | 我 |
| S3 | 前端：开局快照 / beats 组装 / 对账 / 上传 + 队列 | S2 | 我 |
| S4 | `verify_rep.js` 无损闸门（50 局） | S3 | 我 |
| S5 | Worker：claim / matches / decks / runs | 你的 Token | 我 |
| S6 | D1 建表 + 生成首个团队码 | S5 | 我 |
| S7 | 管理端页面 + CSV | S5 | 我 |
| S8 | 首屏告知条 + 开关 | S3 | 我 |

S1–S4 不依赖你的 Token，可以先做完；S5 之后需要你授权。

---

## 12. 部署形态（2026-11-27 实测修正）

### 12.1 为什么不是 Worker

`*.workers.dev` 在国内**长期不可达**：本机直连返回 `HTTP=000`，挂代理才通；用户浏览器"很久打不开"。这不是配置问题，是这类子域被针对性阻断。

⇒ 后端改为 **Pages 独立项目 `muf-api`**，域名 `muf-api.pages.dev`（与游戏同属 pages.dev 家族，可达性同级）。

### 12.2 三个项目的分工

| 项目 | 域名 | 内容 |
|---|---|---|
| `muf-demo` | `muf-demo.pages.dev` | **游戏本体**，纯静态；**不含 `_worker.js`** |
| `muf-api` | `muf-api.pages.dev` | 只有 `_worker.js`（后端），无静态资源 |
| D1 `muf-log` | — | 6 张表，`muf-api` 与 `muf-demo` 都绑定（后者留作将来同域用） |

⛔ **绝不要**把 `_worker.js` 放进 `dist/`：用户拖 `dist` 覆盖 `muf-demo` 时整个游戏站会被改成 Worker 模式（实测首页 500）。`build.py` 现在会主动删除 dist 里的 `_worker.js`。

### 12.3 部署命令

```bash
export CF_TOKEN=... CF_ACCT=... MUF_ADMIN_KEY=...
python tools/muf-engine/server/deploy.py --deploy   # 部署 muf-api
```

### 12.4 两个技术坑（已验证）

| 坑 | 现象 | 正解 |
|---|---|---|
| Pages 上传是**两步** | 把文件塞进 deployments 的 multipart：`_worker.js` 生效，其余全 404 | 先 `POST /pages/assets/{check-missing,upload,upsert-hashes}` 按 **sha256 hex** 存内容，再 `POST .../deployments` 传 `manifest`（键带前导 `/`） |
| 独立 Worker 需开子域 | 上传后访问 `error 1042` | `POST /workers/scripts/<name>/subdomain {"enabled":true}` |
| Python 默认 UA | CF 边缘返回 `403 / error 1010` | 必须设浏览器 UA |

### 12.5 同域（`muf-demo.pages.dev/api`）的可行性结论

试过，**放弃**：`_worker.js` 能被识别（`/health` 200），但 `env.ASSETS` 的文件索引与内容对不上——`/index.html` 返回 308、`/` 与静态图返回 500。原因是 Direct Upload 下 assets 库与 manifest 的绑定关系无法通过 API 稳定复现。

结论：**API 单独一个 Pages 项目更干净**，代价只是一次跨域（`CORS: *` 已放开）。游戏站点零风险。

