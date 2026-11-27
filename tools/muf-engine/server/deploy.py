#!/usr/bin/env python3
"""MUF 数据回收后端 · 部署与运维脚本

⭐ 为什么不是 Worker：`*.workers.dev` 在国内长期不可达（实测直连 HTTP 000）。
   现在部署到 Pages 项目 `muf-api`（域名 `muf-api.pages.dev`），只放 `_worker.js`，不放静态资源。

敏感值只走环境变量，不落盘、不入库：

    export CF_TOKEN=...        # Workers Scripts:Edit + D1:Edit + Pages:Edit
    export CF_ACCT=...         # Account ID
    export MUF_ADMIN_KEY=...   # 管理页口令（8 位以上）

    python deploy.py --setup-db            # 建表（幂等）
    python deploy.py --deploy              # 部署到 Pages（muf-api）
    python deploy.py --worker              # 备选：独立 Worker（国内不可达，仅留能力）
    python deploy.py --invite --uses 10 --days 14
    python deploy.py --sql "SELECT COUNT(*) FROM matches"

首次全量：--setup-db --deploy --invite

⭐ 两个踩坑（别重犯）
   ① Pages 上传是两步：先 `POST /pages/assets/{check-missing,upload,upsert-hashes}` 把内容按
      sha256 hex 存进 assets，再 `POST /pages/projects/{p}/deployments` 传 manifest（`/路径` → hash）。
      直接把文件塞进 deployments 只会让 `_worker.js` 生效，其余文件全是空引用。
   ② 独立 Worker 上传后必须 `POST /workers/scripts/<name>/subdomain {"enabled":true}`，
      否则访问返回 `error 1042`。
"""
import argparse
import base64
import hashlib
import json
import os
import random
import string
import sys
import time
import urllib.error
import urllib.request

ACCT = os.environ.get('CF_ACCT', '')
TOKEN = os.environ.get('CF_TOKEN', '')
ADMIN_KEY = os.environ.get('MUF_ADMIN_KEY', '')
DB_NAME = 'muf-log'
PAGES_PROJECT = os.environ.get('MUF_PAGES_PROJECT', 'muf-api')
WORKER_NAME = 'muf-log'
COMPAT_DATE = '2026-11-20'

HERE = os.path.dirname(os.path.abspath(__file__))
API = 'https://api.cloudflare.com/client/v4'
ACC = API + '/accounts/' + ACCT


def api(method, url, body=None, token=None, raw=None, ctype=None):
    if not TOKEN or not ACCT:
        sys.exit('缺少 CF_TOKEN / CF_ACCT')
    data = raw if raw is not None else (json.dumps(body).encode('utf-8') if body is not None else None)
    req = urllib.request.Request(url, data=data, method=method)
    req.add_header('Authorization', 'Bearer ' + (token or TOKEN))
    req.add_header('User-Agent', 'MUF-Deploy/1.0')
    if data is not None:
        req.add_header('Content-Type', ctype or 'application/json')
    try:
        with urllib.request.urlopen(req, timeout=300) as r:
            txt = r.read().decode('utf-8')
            return r.status, (json.loads(txt) if txt.strip() else {})
    except urllib.error.HTTPError as e:
        try:
            return e.code, json.loads(e.read().decode('utf-8'))
        except Exception:
            return e.code, {'raw': 'http error'}


# ---------------- D1 ----------------

def get_db_id():
    code, j = api('GET', ACC + '/d1/database')
    if not j.get('success'):
        sys.exit('读取 D1 列表失败：' + json.dumps(j, ensure_ascii=False)[:300])
    for d in j.get('result') or []:
        if d.get('name') == DB_NAME:
            return d['uuid']
    return None


def d1_id():
    p = os.path.join(HERE, 'd1_id.txt')
    if os.path.exists(p):
        v = open(p).read().strip()
        if v:
            return v
    return get_db_id()


TABLES = [
    """CREATE TABLE IF NOT EXISTS invites (
  code TEXT PRIMARY KEY, max_uses INTEGER NOT NULL DEFAULT 10,
  used_count INTEGER NOT NULL DEFAULT 0, expires_at INTEGER,
  revoked INTEGER NOT NULL DEFAULT 0, note TEXT, created_at INTEGER NOT NULL)""",
    """CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY, handle TEXT NOT NULL, invite_code TEXT,
  role TEXT NOT NULL DEFAULT 'tester', status TEXT NOT NULL DEFAULT 'active',
  created_at INTEGER NOT NULL, last_seen_at INTEGER,
  email TEXT, password_hash TEXT, provider TEXT, email_verified INTEGER DEFAULT 0)""",
    """CREATE TABLE IF NOT EXISTS sessions (
  token_hash TEXT PRIMARY KEY, user_id TEXT NOT NULL, ua TEXT,
  created_at INTEGER NOT NULL, last_seen_at INTEGER, revoked INTEGER NOT NULL DEFAULT 0)""",
    "CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id)",
    """CREATE TABLE IF NOT EXISTS matches (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, schema_v INTEGER NOT NULL,
  version TEXT, build TEXT, mode TEXT NOT NULL, seed INTEGER,
  started_at INTEGER, ended_at INTEGER, duration_ms INTEGER,
  p0_faction TEXT, p1_faction TEXT, p0_deck TEXT, p1_deck TEXT,
  p0_cmd TEXT, p1_cmd TEXT, first_player INTEGER, turns INTEGER, winner INTEGER,
  p0_city INTEGER, p0_max INTEGER, p1_city INTEGER, p1_max INTEGER, node INTEGER,
  l0_json TEXT, l1_json TEXT, l2_json TEXT,
  mismatch INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_matches_user ON matches(user_id, created_at DESC)",
    "CREATE INDEX IF NOT EXISTS idx_matches_mode ON matches(mode, version, created_at DESC)",
    """CREATE TABLE IF NOT EXISTS decks (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, name TEXT, faction TEXT,
  json TEXT NOT NULL, rev INTEGER NOT NULL DEFAULT 1,
  updated_at INTEGER NOT NULL, deleted_at INTEGER)""",
    "CREATE INDEX IF NOT EXISTS idx_decks_user ON decks(user_id, updated_at DESC)",
    """CREATE TABLE IF NOT EXISTS runs (
  id TEXT PRIMARY KEY, user_id TEXT NOT NULL, seed INTEGER, rank TEXT,
  node INTEGER, level INTEGER, city INTEGER, max_city INTEGER,
  done INTEGER, dead INTEGER, json TEXT NOT NULL, updated_at INTEGER NOT NULL)""",
    "CREATE INDEX IF NOT EXISTS idx_runs_user ON runs(user_id, updated_at DESC)",
]


def setup_db():
    db_id = get_db_id()
    if db_id:
        print('复用 D1：' + db_id)
    else:
        code, j = api('POST', ACC + '/d1/database', {'name': DB_NAME})
        if not j.get('success'):
            sys.exit('建库失败：' + json.dumps(j, ensure_ascii=False)[:300])
        db_id = j['result']['uuid']
        print('已建 D1：' + db_id)
    for s in TABLES:
        code, j = api('POST', ACC + '/d1/database/%s/query' % db_id, {'sql': s})
        print(('  OK   ' if j.get('success') else '  FAIL '), s.split('(')[0].strip())
    open(os.path.join(HERE, 'd1_id.txt'), 'w').write(db_id)
    return db_id


# ---------------- Pages（推荐路径） ----------------

def pages_bind(db):
    if not ADMIN_KEY:
        sys.exit('缺少 MUF_ADMIN_KEY')
    cfg = {'deployment_configs': {
        'production': {'d1_databases': {'DB': {'id': db}},
                       'env_vars': {'ADMIN_KEY': {'type': 'plain_text', 'value': ADMIN_KEY}}},
        'preview': {'d1_databases': {'DB': {'id': db}},
                    'env_vars': {'ADMIN_KEY': {'type': 'plain_text', 'value': ADMIN_KEY}}},
    }}
    code, j = api('PATCH', ACC + '/pages/projects/' + PAGES_PROJECT, cfg)
    print('绑定', code, 'ok=', j.get('success'))
    if not j.get('success'):
        print(json.dumps(j, ensure_ascii=False)[:400])
        return False
    return True


def deploy_pages():
    db = d1_id()
    if not db:
        sys.exit('找不到 D1，先跑 --setup-db')
    if not pages_bind(db):
        sys.exit(1)

    with open(os.path.join(HERE, 'worker.mjs'), 'rb') as f:
        content = f.read()
    h = hashlib.sha256(content).hexdigest()
    print('worker %d 字节 · sha256 %s' % (len(content), h[:16]))

    code, j = api('GET', ACC + '/pages/projects/%s/upload-token' % PAGES_PROJECT)
    jwt = (j.get('result') or {}).get('jwt')
    if not jwt:
        sys.exit('拿不到 upload-token：' + json.dumps(j, ensure_ascii=False)[:300])

    code, j = api('POST', API + '/pages/assets/check-missing', {'hashes': [h]}, token=jwt)
    missing = j.get('result') or []
    print('check-missing', code, '缺失', len(missing))
    if missing:
        payload = [{'key': h, 'value': base64.b64encode(content).decode('ascii'),
                    'metadata': {'contentType': 'application/javascript+module'}, 'base64': True}]
        code, j = api('POST', API + '/pages/assets/upload', payload, token=jwt)
        print('assets upload', code, 'ok=', j.get('success'))
    api('POST', API + '/pages/assets/upsert-hashes', {'hashes': [h]}, token=jwt)

    bnd = '----muf' + ''.join(random.choices(string.ascii_lowercase + string.digits, k=16))
    parts = [
        ('--%s\r\nContent-Disposition: form-data; name="branch"\r\n\r\nmain\r\n' % bnd).encode(),
        ('--%s\r\nContent-Disposition: form-data; name="manifest"\r\n\r\n' % bnd).encode(),
        json.dumps({'/_worker.js': h}).encode(),
        ('\r\n--%s\r\nContent-Disposition: form-data; name="_worker.js"; filename="_worker.js"\r\n'
         'Content-Type: application/javascript+module\r\n\r\n' % bnd).encode(),
        content,
        ('\r\n--%s--\r\n' % bnd).encode(),
    ]
    code, j = api('POST', ACC + '/pages/projects/%s/deployments' % PAGES_PROJECT,
                  raw=b''.join(parts), ctype='multipart/form-data; boundary=' + bnd)
    print('deploy', code, 'ok=', j.get('success'))
    if not j.get('success'):
        sys.exit(json.dumps(j, ensure_ascii=False)[:500])
    print('  url  = https://%s.pages.dev' % PAGES_PROJECT)
    print('  管理页 = https://%s.pages.dev/admin?k=<MUF_ADMIN_KEY>' % PAGES_PROJECT)


# ---------------- 独立 Worker（备选） ----------------

def deploy_worker():
    if not ADMIN_KEY:
        sys.exit('缺少 MUF_ADMIN_KEY')
    db = d1_id()
    code, j = api('GET', ACC + '/workers/subdomain')
    sub = (j.get('result') or {}).get('subdomain') if j.get('success') else None
    if not sub:
        for cand in ['muf-log', 'muf-' + ''.join(random.choices(string.ascii_lowercase + string.digits, k=6))]:
            c2, j2 = api('POST', ACC + '/workers/subdomain', {'subdomain': cand})
            if j2.get('success'):
                sub = (j2.get('result') or {}).get('subdomain') or cand
                break
    script = open(os.path.join(HERE, 'worker.mjs'), 'r', encoding='utf-8').read()
    meta = {'main_module': 'worker.mjs', 'compatibility_date': COMPAT_DATE,
            'bindings': [{'type': 'd1', 'name': 'DB', 'id': db},
                         {'type': 'plain_text', 'name': 'ADMIN_KEY', 'text': ADMIN_KEY}]}
    bnd = '----muf' + ''.join(random.choices(string.ascii_lowercase + string.digits, k=16))
    body = b''.join([
        ('--%s\r\nContent-Disposition: form-data; name="metadata"\r\n'
         'Content-Type: application/json\r\n\r\n' % bnd).encode(),
        json.dumps(meta).encode(),
        ('\r\n--%s\r\nContent-Disposition: form-data; name="worker.mjs"; filename="worker.mjs"\r\n'
         'Content-Type: application/javascript+module\r\n\r\n' % bnd).encode(),
        script.encode('utf-8'),
        ('\r\n--%s--\r\n' % bnd).encode(),
    ])
    code, j = api('PUT', ACC + '/workers/scripts/' + WORKER_NAME, raw=body,
                  ctype='multipart/form-data; boundary=' + bnd)
    print('上传', code, 'ok=', j.get('success'))
    if not j.get('success'):
        sys.exit(json.dumps(j, ensure_ascii=False)[:400])
    # ⚠️ 不开子域会 1042
    api('POST', ACC + '/workers/scripts/%s/subdomain' % WORKER_NAME,
        {'enabled': True, 'previews_enabled': True})
    print('URL: https://%s.%s.workers.dev（⚠️ 国内不可达）' % (WORKER_NAME, sub))


# ---------------- 运维 ----------------

def invite(uses, days):
    db = d1_id()
    alpha = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789'
    code8 = ''.join(random.choices(alpha, k=8))
    ts = int(time.time() * 1000)
    s = ("INSERT INTO invites(code,max_uses,used_count,expires_at,revoked,note,created_at) "
         "VALUES('%s',%d,0,%d,0,'',%d)" % (code8, uses, ts + days * 86400000, ts))
    code, j = api('POST', ACC + '/d1/database/%s/query' % db, {'sql': s})
    print(('团队码：%s（上限 %d 人 / %d 天）' % (code8, uses, days)) if j.get('success')
          else ('失败 ' + json.dumps(j, ensure_ascii=False)[:300]))


def raw_sql(s):
    code, j = api('POST', ACC + '/d1/database/%s/query' % d1_id(), {'sql': s})
    res = j.get('result') or []
    print(json.dumps(res[0].get('results') if res else j, ensure_ascii=False, indent=2))


if __name__ == '__main__':
    ap = argparse.ArgumentParser()
    ap.add_argument('--setup-db', action='store_true')
    ap.add_argument('--deploy', action='store_true', help='部署到 Pages（推荐）')
    ap.add_argument('--worker', action='store_true', help='部署独立 Worker（国内不可达）')
    ap.add_argument('--invite', action='store_true')
    ap.add_argument('--uses', type=int, default=10)
    ap.add_argument('--days', type=int, default=14)
    ap.add_argument('--sql')
    a = ap.parse_args()
    if a.setup_db:
        setup_db()
    if a.deploy:
        deploy_pages()
    if a.worker:
        deploy_worker()
    if a.invite:
        invite(a.uses, a.days)
    if a.sql:
        raw_sql(a.sql)
    if not any([a.setup_db, a.deploy, a.worker, a.invite, a.sql]):
        ap.print_help()
