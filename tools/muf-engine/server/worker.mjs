/**
 * MUF 数据回收 Worker
 * ----------------------------------------------------------------------------
 * 职责：测试码认领 / 对局上传 / 卡组与征途备份 / 管理员查看与导出
 * 绑定：DB (D1) · ADMIN_KEY (secret)
 * 设计文档：tools/muf-engine/MUF-数据回收与测试账号-实施设计-v1.md
 *
 * ⛔ 安全铁律
 *   ① token 只存 sha256，明文只在 claim 响应里出现一次
 *   ② 管理员口令只从 env 读，不写进代码
 *   ③ 玩家接口只允许读写自己 user_id 的行
 */

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-Admin-Key',
  'Access-Control-Allow-Methods': 'GET, POST, PUT, DELETE, OPTIONS',
  'Access-Control-Max-Age': '86400',
};

const now = () => Date.now();

function json(o, status = 200, extra) {
  return new Response(JSON.stringify(o), {
    status,
    headers: Object.assign({ 'Content-Type': 'application/json; charset=utf-8' }, CORS, extra || {}),
  });
}
const bad = (reason, status = 400) => json({ ok: false, reason }, status);

function randHex(n) {
  const a = new Uint8Array(n);
  crypto.getRandomValues(a);
  return Array.from(a).map((b) => b.toString(16).padStart(2, '0')).join('');
}
async function sha256hex(s) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s));
  return Array.from(new Uint8Array(buf)).map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ---------------- 鉴权 ---------------- */

async function authUser(req, env) {
  const h = req.headers.get('Authorization') || '';
  const m = h.match(/^Bearer\s+([a-f0-9]{64})$/i);
  if (!m) return null;
  const th = await sha256hex(m[1].toLowerCase());
  const row = await env.DB.prepare(
    'SELECT s.user_id AS uid, s.revoked AS rv, u.handle AS hd, u.status AS st ' +
    'FROM sessions s JOIN users u ON u.id = s.user_id WHERE s.token_hash = ?'
  ).bind(th).first();
  if (!row || row.rv || row.st !== 'active') return null;
  await env.DB.prepare('UPDATE sessions SET last_seen_at = ? WHERE token_hash = ?').bind(now(), th).run();
  return { userId: row.uid, handle: row.hd, tokenHash: th };
}

function adminOk(req, env) {
  if (!env.ADMIN_KEY) return false;
  const u = new URL(req.url);
  const k = req.headers.get('X-Admin-Key') || u.searchParams.get('k') || '';
  return k === env.ADMIN_KEY;
}

/* ---------------- 玩家接口 ---------------- */

async function claim(req, env) {
  const b = await req.json().catch(() => null);
  if (!b || typeof b.code !== 'string' || typeof b.handle !== 'string') return bad('bad_input');
  const code = b.code.trim().toUpperCase().replace(/\s+/g, '');
  const handle = (b.handle.trim() || '测试者').slice(0, 24);
  if (!code) return bad('bad_input');

  const inv = await env.DB.prepare('SELECT * FROM invites WHERE code = ?').bind(code).first();
  if (!inv) return bad('code_invalid');
  if (inv.revoked) return bad('code_revoked');
  if (inv.expires_at && inv.expires_at < now()) return bad('code_expired');
  if (inv.used_count >= inv.max_uses) return bad('code_full');

  const userId = 'u_' + randHex(4);
  const token = randHex(32);
  const th = await sha256hex(token);
  const ts = now();
  const ua = (req.headers.get('User-Agent') || '').slice(0, 120);

  await env.DB.batch([
    env.DB.prepare('INSERT INTO users(id,handle,invite_code,created_at,last_seen_at) VALUES(?,?,?,?,?)')
      .bind(userId, handle, code, ts, ts),
    env.DB.prepare('INSERT INTO sessions(token_hash,user_id,ua,created_at,last_seen_at) VALUES(?,?,?,?,?)')
      .bind(th, userId, ua, ts, ts),
    env.DB.prepare('UPDATE invites SET used_count = used_count + 1 WHERE code = ?').bind(code),
  ]);

  return json({ ok: true, userId, token, handle });
}

async function me(req, env, u) {
  const m = await env.DB.prepare('SELECT COUNT(*) AS n FROM matches WHERE user_id = ?').bind(u.userId).first();
  const d = await env.DB.prepare('SELECT COUNT(*) AS n FROM decks WHERE user_id = ? AND deleted_at IS NULL').bind(u.userId).first();
  return json({ ok: true, userId: u.userId, handle: u.handle, matches: m ? m.n : 0, decks: d ? d.n : 0 });
}

const MATCH_COLS = [
  'id', 'user_id', 'schema_v', 'version', 'build', 'mode', 'seed', 'started_at', 'ended_at',
  'duration_ms', 'p0_faction', 'p1_faction', 'p0_deck', 'p1_deck', 'p0_cmd', 'p1_cmd',
  'first_player', 'turns', 'winner', 'p0_city', 'p0_max', 'p1_city', 'p1_max', 'node',
  'l0_json', 'l1_json', 'l2_json', 'mismatch', 'created_at',
];

async function postMatch(req, env, u) {
  const b = await req.json().catch(() => null);
  if (!b || !b.meta) return bad('bad_input');
  const m = b.meta || {};
  const p0 = m.p0 || {};
  const p1 = m.p1 || {};
  const id = String(m.seed == null ? 0 : m.seed) + '_' + String(m.startedAt || now());

  const vals = [
    id, u.userId, b.schemaV || 1, m.version || '', m.build || '', m.mode || 'standard',
    m.seed == null ? null : m.seed,
    m.startedAt == null ? null : m.startedAt,
    m.endedAt == null ? null : m.endedAt,
    m.durationMs == null ? null : m.durationMs,
    p0.faction || '', p1.faction || '', p0.deck || '', p1.deck || '', p0.cmd || '', p1.cmd || '',
    m.firstPlayer == null ? null : m.firstPlayer,
    m.turns == null ? null : m.turns,
    m.winner == null ? null : m.winner,
    p0.city == null ? 0 : p0.city, p0.max == null ? 0 : p0.max,
    p1.city == null ? 0 : p1.city, p1.max == null ? 0 : p1.max,
    m.node == null ? null : m.node,
    JSON.stringify(m), JSON.stringify(b.beats || []),
    JSON.stringify({ units: b.units || {}, raw: b.raw || {} }),
    b.mismatch ? 1 : 0, now(),
  ];

  const exists = await env.DB.prepare('SELECT id FROM matches WHERE id = ?').bind(id).first();
  if (exists) {
    await env.DB.prepare('UPDATE matches SET l0_json = ?, l1_json = ?, l2_json = ?, mismatch = ? WHERE id = ?')
      .bind(vals[24], vals[25], vals[26], vals[27], id).run();
    return json({ ok: true, id, dup: true });
  }

  const ph = MATCH_COLS.map(() => '?').join(',');
  const stmt = env.DB.prepare('INSERT INTO matches(' + MATCH_COLS.join(',') + ') VALUES(' + ph + ')');
  await stmt.bind(...vals).run();
  return json({ ok: true, id, mismatch: !!b.mismatch });
}

async function listDecks(env, u) {
  const r = await env.DB.prepare(
    'SELECT id,name,faction,json,rev,updated_at FROM decks WHERE user_id = ? AND deleted_at IS NULL ORDER BY updated_at DESC'
  ).bind(u.userId).all();
  return json({ ok: true, decks: r.results || [] });
}

async function putDeck(req, env, u, id) {
  const b = await req.json().catch(() => null);
  if (!b) return bad('bad_input');
  const ts = b.updatedAt || now();
  const payload = typeof b.json === 'string' ? b.json : JSON.stringify(b.json || {});
  const exists = await env.DB.prepare('SELECT id FROM decks WHERE id = ? AND user_id = ?').bind(id, u.userId).first();
  if (exists) {
    await env.DB.prepare('UPDATE decks SET name = ?, faction = ?, json = ?, rev = rev + 1, updated_at = ?, deleted_at = NULL WHERE id = ? AND user_id = ?')
      .bind(b.name || '', b.faction || '', payload, ts, id, u.userId).run();
  } else {
    await env.DB.prepare('INSERT INTO decks(id,user_id,name,faction,json,rev,updated_at) VALUES(?,?,?,?,?,1,?)')
      .bind(id, u.userId, b.name || '', b.faction || '', payload, ts).run();
  }
  return json({ ok: true, id });
}

async function delDeck(env, u, id) {
  await env.DB.prepare('UPDATE decks SET deleted_at = ? WHERE id = ? AND user_id = ?').bind(now(), id, u.userId).run();
  return json({ ok: true });
}

async function latestRun(env, u) {
  const r = await env.DB.prepare(
    'SELECT id,seed,rank,node,level,city,max_city,done,dead,json,updated_at FROM runs WHERE user_id = ? ORDER BY updated_at DESC LIMIT 1'
  ).bind(u.userId).first();
  return json({ ok: true, run: r || null });
}

async function putRun(req, env, u, id) {
  const b = await req.json().catch(() => null);
  if (!b) return bad('bad_input');
  const ts = b.updatedAt || now();
  const payload = typeof b.json === 'string' ? b.json : JSON.stringify(b.json || {});
  const exists = await env.DB.prepare('SELECT id FROM runs WHERE id = ? AND user_id = ?').bind(id, u.userId).first();
  if (exists) {
    await env.DB.prepare('UPDATE runs SET node = ?, level = ?, city = ?, max_city = ?, done = ?, dead = ?, json = ?, updated_at = ? WHERE id = ? AND user_id = ?')
      .bind(b.node == null ? null : b.node, b.level == null ? null : b.level,
        b.city == null ? null : b.city, b.maxCity == null ? null : b.maxCity,
        b.done ? 1 : 0, b.dead ? 1 : 0, payload, ts, id, u.userId).run();
  } else {
    await env.DB.prepare('INSERT INTO runs(id,user_id,seed,rank,node,level,city,max_city,done,dead,json,updated_at) VALUES(?,?,?,?,?,?,?,?,?,?,?,?)')
      .bind(id, u.userId, b.seed == null ? null : b.seed, b.rank || '',
        b.node == null ? null : b.node, b.level == null ? null : b.level,
        b.city == null ? null : b.city, b.maxCity == null ? null : b.maxCity,
        b.done ? 1 : 0, b.dead ? 1 : 0, payload, ts).run();
  }
  return json({ ok: true, id });
}

/* ---------------- 管理端 ---------------- */

async function adminData(env, url) {
  const limit = Math.min(parseInt(url.searchParams.get('limit') || '200', 10) || 200, 1000);
  const mode = url.searchParams.get('mode') || '';
  const ver = url.searchParams.get('version') || '';
  let sql = 'SELECT m.id,m.created_at,m.mode,m.version,m.p0_faction,m.p1_faction,m.first_player,m.turns,m.winner,m.p0_city,m.p0_max,m.p1_city,m.p1_max,m.mismatch,m.node,u.handle ' +
    'FROM matches m LEFT JOIN users u ON u.id = m.user_id WHERE 1=1';
  const args = [];
  if (mode) { sql += ' AND m.mode = ?'; args.push(mode); }
  if (ver) { sql += ' AND m.version = ?'; args.push(ver); }
  sql += ' ORDER BY m.created_at DESC LIMIT ?';
  args.push(limit);

  const r = await env.DB.prepare(sql).bind(...args).all();
  const tot = await env.DB.prepare('SELECT COUNT(*) AS n FROM matches').first();
  const usr = await env.DB.prepare('SELECT COUNT(*) AS n FROM users').first();
  return json({ ok: true, total: tot ? tot.n : 0, users: usr ? usr.n : 0, rows: r.results || [] });
}

async function adminMatch(env, id) {
  const r = await env.DB.prepare('SELECT * FROM matches WHERE id = ?').bind(id).first();
  if (!r) return bad('not_found', 404);
  return json({ ok: true, match: r });
}

function csvCell(v) {
  const s = v == null ? '' : String(v);
  return /[",\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
}

async function adminCsv(env) {
  const r = await env.DB.prepare(
    'SELECT m.*, u.handle FROM matches m LEFT JOIN users u ON u.id = m.user_id ORDER BY m.created_at DESC'
  ).all();
  const rows = r.results || [];
  const cols = ['id', 'created_at', 'handle', 'mode', 'version', 'build', 'seed', 'p0_faction', 'p1_faction',
    'p0_deck', 'p1_deck', 'p0_cmd', 'p1_cmd', 'first_player', 'turns', 'winner',
    'p0_city', 'p0_max', 'p1_city', 'p1_max', 'node', 'duration_ms', 'mismatch'];
  const lines = [cols.join(',')];
  for (const row of rows) lines.push(cols.map((c) => csvCell(row[c])).join(','));
  return new Response('\ufeff' + lines.join('\n'), {
    headers: { 'Content-Type': 'text/csv; charset=utf-8', 'Content-Disposition': 'attachment; filename="muf-matches.csv"' },
  });
}

async function adminUsers(env) {
  const r = await env.DB.prepare(
    'SELECT u.id,u.handle,u.invite_code,u.status,u.created_at,u.last_seen_at,' +
    ' (SELECT COUNT(*) FROM matches m WHERE m.user_id = u.id) AS n_match' +
    ' FROM users u ORDER BY u.created_at DESC'
  ).all();
  return json({ ok: true, users: r.results || [] });
}

async function createInvite(req, env) {
  const b = await req.json().catch(() => ({}));
  const maxUses = Math.max(1, Math.min(parseInt(b.maxUses || 10, 10) || 10, 200));
  const days = Math.max(1, Math.min(parseInt(b.days || 14, 10) || 14, 365));
  const alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  let code = '';
  for (let i = 0; i < 8; i++) code += alpha[Math.floor(Math.random() * alpha.length)];
  await env.DB.prepare('INSERT INTO invites(code,max_uses,used_count,expires_at,revoked,note,created_at) VALUES(?,?,0,?,0,?,?)')
    .bind(code, maxUses, now() + days * 86400000, b.note || '', now()).run();
  return json({ ok: true, code, maxUses, days });
}

/* ---------------- 管理页 ---------------- */

const ADMIN_HTML = `<!DOCTYPE html><html lang="zh-CN"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><title>MUF 测试数据</title>
<style>
*{box-sizing:border-box}body{margin:0;font:13px/1.6 -apple-system,"Segoe UI",system-ui,sans-serif;background:#f5f4f0;color:#1c1b19}
header{padding:16px 22px;background:#fff;border-bottom:1px solid #e2ded4;display:flex;gap:18px;align-items:baseline;flex-wrap:wrap}
h1{margin:0;font-size:15px;font-weight:600}
.k{color:#7a756a}.num{font-weight:600;color:#1c1b19}
main{padding:18px 22px}
table{border-collapse:collapse;width:100%;background:#fff;border:1px solid #e2ded4}
th,td{padding:7px 10px;text-align:left;border-bottom:1px solid #efebe2;white-space:nowrap}
th{background:#faf9f6;font-weight:600;color:#6b665c;font-size:12px}
tr:hover td{background:#fbfaf7}
.win{color:#b23a2e;font-weight:600}.lose{color:#2f6b4f}
button{font:inherit;padding:6px 12px;border:1px solid #d6d0c4;background:#fff;border-radius:6px;cursor:pointer}
button:hover{background:#f2efe8}
input{padding:6px 9px;border:1px solid #d6d0c4;border-radius:6px;font:inherit}
#det{position:fixed;inset:0;background:rgba(20,18,15,.45);display:none;padding:40px;overflow:auto}
#det.on{display:block}
#detBox{max-width:1000px;margin:0 auto;background:#fff;border-radius:10px;padding:20px}
pre{white-space:pre-wrap;word-break:break-word;background:#faf9f6;padding:12px;border-radius:8px;font-size:12px;max-height:340px;overflow:auto}
.tabs{display:flex;gap:8px;margin:10px 0}
.tabs button.on{background:#1c1b19;color:#fff;border-color:#1c1b19}
</style></head><body>
<header><h1>MUF 测试数据</h1>
<span class="k">共 <b class="num" id="tot">-</b> 局 · <b class="num" id="usr">-</b> 位测试者</span>
<span style="margin-left:auto"><button onclick="load()">刷新</button> <button onclick="dl()">导出 CSV</button></span></header>
<main><table><thead><tr>
<th>时间</th><th>测试者</th><th>模式</th><th>对阵</th><th>先手</th><th>回合</th><th>结果</th><th>城池</th><th></th>
</tr></thead><tbody id="tb"><tr><td colspan="9" class="k">加载中…</td></tr></tbody></table></main>
<div id="det" onclick="if(event.target.id==='det')close_()"><div id="detBox">
<div style="display:flex;justify-content:space-between;align-items:center">
<h2 style="font-size:14px;margin:0" id="detTitle">-</h2><button onclick="close_()">关闭</button></div>
<div class="tabs"><button class="on" data-t="l0" onclick="tab('l0')">摘要</button>
<button data-t="l1" onclick="tab('l1')">逐拍</button><button data-t="l2" onclick="tab('l2')">原文</button></div>
<pre id="detBody">-</pre></div></div>
<script>
var K=new URL(location.href).searchParams.get('k')||'';
function f(t){var d=new Date(t);return (d.getMonth()+1)+'-'+String(d.getDate()).padStart(2,'0')+' '+String(d.getHours()).padStart(2,'0')+':'+String(d.getMinutes()).padStart(2,'0')}
var ROWS=[],CUR=null,CT='l0';
function load(){fetch('/admin/data?k='+K).then(r=>r.json()).then(j=>{
document.getElementById('tot').textContent=j.total;document.getElementById('usr').textContent=j.users;
ROWS=j.rows||[];
document.getElementById('tb').innerHTML=ROWS.map((r,i)=>{
var w=r.winner==null?'-':(r.winner===0?'P1 胜':'P2 胜');
return '<tr><td>'+f(r.created_at)+'</td><td>'+(r.handle||'-')+'</td><td>'+r.mode+'</td>'+
'<td>'+r.p0_faction+' vs '+r.p1_faction+'</td><td>'+(r.first_player===0?'P1':r.first_player===1?'P2':'-')+'</td>'+
'<td>'+r.turns+'</td><td>'+w+'</td><td>'+r.p0_city+'/'+r.p0_max+' · '+r.p1_city+'/'+r.p1_max+'</td>'+
'<td><button onclick="open_('+i+')">详情</button></td></tr>'}).join('');
})}
function open_(i){CUR=ROWS[i];document.getElementById('detTitle').textContent='对局 '+(CUR.id||'');
document.getElementById('det').classList.add('on');tab('l0')}
function close_(){document.getElementById('det').classList.remove('on')}
function tab(t){CT=t;document.querySelectorAll('.tabs button').forEach(b=>b.classList.toggle('on',b.dataset.t===t));
document.getElementById('detBody').textContent='加载中…';
fetch('/admin/match/'+encodeURIComponent(CUR.id)+'?k='+K).then(r=>r.json()).then(j=>{
var m=j.match||{},v;
if(t==='l0'){v=JSON.parse(m.l0_json||'{}');document.getElementById('detBody').textContent=JSON.stringify(v,null,2)}
else if(t==='l1'){v=JSON.parse(m.l1_json||'[]');document.getElementById('detBody').textContent=v.map(x=>JSON.stringify(x)).join('\\n')}
else{v=JSON.parse(m.l2_json||'{}');document.getElementById('detBody').textContent=
(v.raw&&v.raw.log?v.raw.log.join('\\n'):'')+'\\n\\n— 事件流 —\\n'+((v.raw&&v.raw.fx)||[]).map(e=>JSON.stringify(e)).join('\\n')}
})}
function dl(){location.href='/admin/matches.csv?k='+K}
load();
</script></body></html>`;

/* ---------------- 路由 ---------------- */

export default {
  async fetch(req, env) {
    const url = new URL(req.url);
    const p = url.pathname;

    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: CORS });

    if (p === '/health') return json({ ok: true, ts: now() });

    if (p === '/api/claim' && req.method === 'POST') return claim(req, env);

    if (p.startsWith('/api/')) {
      const u = await authUser(req, env);
      if (!u) return json({ ok: false, reason: 'unauthorized' }, 401);

      if (p === '/api/me' && req.method === 'GET') return me(req, env, u);
      if (p === '/api/matches' && req.method === 'POST') return postMatch(req, env, u);
      if (p === '/api/decks' && req.method === 'GET') return listDecks(env, u);
      if (p === '/api/runs/latest' && req.method === 'GET') return latestRun(env, u);

      let m = p.match(/^\/api\/decks\/([\w.-]{1,64})$/);
      if (m && req.method === 'PUT') return putDeck(req, env, u, m[1]);
      if (m && req.method === 'DELETE') return delDeck(env, u, m[1]);

      m = p.match(/^\/api\/runs\/([\w.-]{1,64})$/);
      if (m && req.method === 'PUT') return putRun(req, env, u, m[1]);

      return bad('not_found', 404);
    }

    if (p === '/admin' || p === '/admin/') {
      if (!adminOk(req, env)) return new Response('需要口令：/admin?k=<ADMIN_KEY>', { status: 401 });
      return new Response(ADMIN_HTML, { headers: { 'Content-Type': 'text/html; charset=utf-8' } });
    }

    if (p.startsWith('/admin/')) {
      if (!adminOk(req, env)) return bad('unauthorized', 401);
      if (p === '/admin/data') return adminData(env, url);
      if (p === '/admin/matches.csv') return adminCsv(env);
      if (p === '/admin/users') return adminUsers(env);
      if (p === '/admin/invites' && req.method === 'POST') return createInvite(req, env);
      let m = p.match(/^\/admin\/match\/(.+)$/);
      if (m) return adminMatch(env, decodeURIComponent(m[1]));
      m = p.match(/^\/admin\/users\/([\w]+)\/revoke$/);
      if (m && req.method === 'POST') {
        await env.DB.prepare('UPDATE sessions SET revoked = 1 WHERE user_id = ?').bind(m[1]).run();
        return json({ ok: true });
      }
    }

    // ⭐ 双形态（2026-11-27）：Pages 的 _worker.js 会注入 env.ASSETS，未命中的请求交给静态资源；
    //   独立 Worker 没有 ASSETS ⇒ 404。同一份文件两处都能用。
    if (env.ASSETS) {
      try {
        return await env.ASSETS.fetch(req);
      } catch (e) {
        return json({ ok: false, reason: 'assets_fetch_error', detail: String(e).slice(0, 300) }, 500);
      }
    }
    return bad('not_found', 404);
  },
};
