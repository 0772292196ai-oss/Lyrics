#!/usr/bin/env python3
"""Local mock of the Nigun backend (worker/worker.js) for browser QA. Python stdlib only.

  python tools/mock_api.py                       # http://localhost:8090  (data in _dev/mock_api.db)
  python tools/mock_api.py --db :memory: --sql-shim --serve-site --port 8090
      --sql-shim   exposes /__d1 so tools/test_backend.html can run the REAL worker.js against this SQLite DB
      --serve-site serves the repo as a CROSS-ORIGIN dev site at http://127.0.0.1:8090/site/ (API = http://localhost:8090):
                   index.html is patched on the fly (CSP incl. the API + Google, backend enabled via /site/__dev.js).
                   Nothing in the repo is modified.

Same routes, same JSON shapes, same CORS + Bearer behaviour and the very same SQL strings as worker.js
(they are extracted from it), so the client (js/api.js) can be tested end-to-end without Cloudflare.

DEV ONLY:  POST /api/dev/login {"email","name"}  signs a user in WITHOUT Google. It exists only here -
never in worker.js. Admins are the e-mails given with --admin (default admin@example.test).
Real Google ID-token verification is NOT exercised by this server (it is unit-tested in tools/test_backend.html).
"""
import argparse, base64, hashlib, hmac, json, re, secrets, sqlite3, sys, threading, time, unicodedata
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse, parse_qs, unquote

ROOT = Path(__file__).resolve().parent.parent
DEV_SECRET = 'mock-dev-secret-NOT-the-real-one-0123456789abcdef'
SESSION_TTL = 30 * 24 * 3600
MAX_BODY, MAX_IMPORT = 64 * 1024, 400 * 1024
LIM = dict(favorites=2000, playlists=50, playlistItems=500, history=200, pendingSug=30, bulk=100, importItems=1000, syncPlaylists=20)
YT_RE = re.compile(r'^[A-Za-z0-9_-]{11}$')
ID_RE = re.compile(r'^[a-z0-9][a-z0-9-]{0,63}$')
KINDS = ['studio', 'live', 'vocal', 'instrumental', 'kids', 'nigun', 'chazzanut', 'dance']
ARTIST_TYPES = ['solo', 'choir', 'group', 'composer']
CAT_GROUPS = ['court', 'style', 'kind', 'occasion']
REPORT_REASONS = ['broken', 'wrong', 'duplicate', 'inappropriate', 'other']
ENTITY_PLURAL = {'songs': 'song', 'artists': 'artist', 'albums': 'album', 'playlists': 'playlist', 'categories': 'category'}
ID_PREFIX = {'song': 'n', 'artist': 'a', 'album': 'b', 'playlist': 'l', 'category': 'c'}


def load_sql():
    src = (ROOT / 'worker' / 'worker.js').read_text(encoding='utf8')
    a, b = src.index('// ---- SQL-BEGIN'), src.index('// ---- SQL-END')
    return dict(re.findall(r'^\s{2}(\w+): `([^`]*)`,?$', src[a:b], re.M))


SQL = load_sql()


class HttpError(Exception):
    def __init__(self, status, code, message=None, extra=None):
        super().__init__(message or code)
        self.status, self.code, self.message, self.extra = status, code, message or code, extra or {}


def bad(code, field=None):
    return HttpError(400, code, ('חסר שדה: ' if code.startswith('missing_') else 'ערך לא תקין: ') + (field or code))


# ---------------------------------------------------------------- database (D1-like)
class DB:
    def __init__(self, path):
        self.path, self.lock = path, threading.RLock()
        self.open()

    def open(self):
        self.c = sqlite3.connect(self.path, check_same_thread=False, isolation_level=None)
        self.c.row_factory = sqlite3.Row
        self.c.execute('PRAGMA foreign_keys=ON')
        self.c.executescript((ROOT / 'db' / 'schema.sql').read_text(encoding='utf8'))

    def reset(self):
        with self.lock:
            self.c.close()
            if self.path != ':memory:':
                Path(self.path).unlink(missing_ok=True)
            self.open()

    def all(self, sql, *a):
        return [dict(r) for r in self.c.execute(sql, a).fetchall()]

    def first(self, sql, *a):
        r = self.all(sql, *a)
        return r[0] if r else None

    def run(self, sql, *a):
        cur = self.c.execute(sql, a)
        cur.fetchall()
        return cur

    def batch(self, stmts):
        self.c.execute('BEGIN')
        try:
            out = [self.all(sql, *a) for sql, a in stmts]
            self.c.execute('COMMIT')
            return out
        except Exception:
            self.c.execute('ROLLBACK')
            raise


# ---------------------------------------------------------------- crypto helpers
def b64u(b):
    return base64.urlsafe_b64encode(b).rstrip(b'=').decode()


def b64d(s):
    return base64.urlsafe_b64decode(s + '=' * (-len(s) % 4))


def sign_session(uid, sv):
    t = int(time.time())
    body = 'v1.' + b64u(json.dumps({'uid': uid, 'sv': sv, 'iat': t, 'exp': t + SESSION_TTL}, separators=(',', ':')).encode())
    sig = hmac.new(DEV_SECRET.encode(), body.encode(), hashlib.sha256).digest()
    return body + '.' + b64u(sig), t + SESSION_TTL


def verify_session(token):
    try:
        v, p, s = token.split('.')
        if v != 'v1':
            return None
        exp_sig = hmac.new(DEV_SECRET.encode(), f'{v}.{p}'.encode(), hashlib.sha256).digest()
        if not hmac.compare_digest(exp_sig, b64d(s)):
            return None
        d = json.loads(b64d(p))
        return d if d['exp'] > time.time() and isinstance(d['uid'], int) and isinstance(d['sv'], int) else None
    except Exception:
        return None


# ---------------------------------------------------------------- validators (port of worker.js)
CTRL = re.compile('[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩﻿]')


def clean_str(s, multi=False):
    s = CTRL.sub('', unicodedata.normalize('NFC', s))
    if multi:
        s = re.sub(r'\n{3,}', '\n\n', re.sub(r'[ \t]+', ' ', s.replace('\r', '')))
    else:
        s = re.sub(r'\s+', ' ', s)
    return s.strip()


def v_str(v, name, max=200, req=False, multi=False):
    if v is None or v == '':
        if req:
            raise bad('missing_' + name, name)
        return ''
    if not isinstance(v, str) or len(v) > max * 4:
        raise bad('invalid_' + name, name)
    s = clean_str(v, multi)
    if req and not s:
        raise bad('missing_' + name, name)
    if len(s) > max:
        raise bad('invalid_' + name, name)
    return s


def v_id(v, name):
    if not isinstance(v, str) or not ID_RE.match(v):
        raise bad('invalid_' + name, name)
    return v


def v_idarr(v, name, mx):
    if v is None:
        return []
    if not isinstance(v, list) or len(v) > mx:
        raise bad('invalid_' + name, name)
    out = []
    for x in v:
        v_id(x, name)
        if x not in out:
            out.append(x)
    return out


def v_int(v, name, lo, hi, nullable=True):
    if v is None or v == '':
        if nullable:
            return None
        raise bad('missing_' + name, name)
    if isinstance(v, bool) or not isinstance(v, (int, float)) or int(v) != v or v < lo or v > hi:
        raise bad('invalid_' + name, name)
    return int(v)


def v_bool(v, name):
    if v is None:
        return False
    if not isinstance(v, bool):
        raise bad('invalid_' + name, name)
    return v


def v_enum(v, name, lst, dflt=None):
    if v is None or v == '':
        if dflt is not None:
            return dflt
        raise bad('missing_' + name, name)
    if v not in lst:
        raise bad('invalid_' + name, name)
    return v


def v_yt(v, name='youtubeId'):
    if not isinstance(v, str) or not YT_RE.match(v):
        raise bad('invalid_' + name, name)
    return v


def v_date(v, name):
    if v is None or v == '':
        return ''
    if not isinstance(v, str) or not re.match(r'^\d{4}-\d{2}-\d{2}$', v):
        raise bad('invalid_' + name, name)
    return v


def v_credits(v):
    if v is None:
        return {}
    if not isinstance(v, dict) or len(v) > 12:
        raise bad('invalid_credits', 'credits')
    out = {}
    for k, x in v.items():
        if len(k) > 40 or k == '__proto__':
            raise bad('invalid_credits', 'credits')
        out[clean_str(k)] = v_str(x, 'credits', 160)
    return out


def v_strarr(v, name, mx, item_max):
    if v is None:
        return []
    if not isinstance(v, list) or len(v) > mx:
        raise bad('invalid_' + name, name)
    return [v_str(x, name, item_max, True) for x in v]


def parse_youtube(s):
    if not isinstance(s, str):
        return None
    s = s.strip()
    if YT_RE.match(s):
        return s
    if len(s) > 300:
        return None
    u = urlparse(s if re.match(r'^https?://', s, re.I) else 'https://' + s)
    host = re.sub(r'^(www|m|music)\.', '', (u.hostname or '').lower())
    vid = None
    if host == 'youtu.be':
        vid = u.path[1:].split('/')[0]
    elif host in ('youtube.com', 'youtube-nocookie.com'):
        if u.path == '/watch':
            vid = (parse_qs(u.query).get('v') or [None])[0]
        else:
            m = re.match(r'^/(?:embed|shorts|live|v)/([^/]+)', u.path)
            vid = m.group(1) if m else None
    return vid if vid and YT_RE.match(vid) else None


SPEC = {
    'song': dict(req=['title', 'youtubeId'], defaults=dict(artistIds=[], albumId=None, categories=[], occasions=[], kind='studio', year=None, featured=False, hidden=False), f={
        'title': lambda v: v_str(v, 'title', 200, True), 'titleEn': lambda v: v_str(v, 'titleEn', 200),
        'artistIds': lambda v: v_idarr(v, 'artistIds', 10), 'albumId': lambda v: v_id(v, 'albumId') if v else None,
        'categories': lambda v: v_idarr(v, 'categories', 20), 'occasions': lambda v: v_idarr(v, 'occasions', 20),
        'kind': lambda v: v_enum(v, 'kind', KINDS, 'studio'), 'year': lambda v: v_int(v, 'year', 1800, 2100), 'youtubeId': v_yt,
        'durationSec': lambda v: v_int(v, 'durationSec', 0, 86400), 'trackNo': lambda v: v_int(v, 'trackNo', 1, 999), 'credits': v_credits,
        'featured': lambda v: v_bool(v, 'featured'), 'hidden': lambda v: v_bool(v, 'hidden'), 'addedAt': lambda v: v_date(v, 'addedAt')}),
    'artist': dict(req=['name'], defaults=dict(type='solo', aliases=[], tags=[], hidden=False), f={
        'name': lambda v: v_str(v, 'name', 120, True), 'nameEn': lambda v: v_str(v, 'nameEn', 120),
        'aliases': lambda v: v_strarr(v, 'aliases', 20, 80), 'type': lambda v: v_enum(v, 'type', ARTIST_TYPES, 'solo'),
        'tags': lambda v: v_idarr(v, 'tags', 20), 'hidden': lambda v: v_bool(v, 'hidden')}),
    'album': dict(req=['title'], defaults=dict(artistIds=[], year=None, hidden=False), f={
        'title': lambda v: v_str(v, 'title', 200, True), 'titleEn': lambda v: v_str(v, 'titleEn', 200),
        'artistIds': lambda v: v_idarr(v, 'artistIds', 10), 'year': lambda v: v_int(v, 'year', 1800, 2100), 'hidden': lambda v: v_bool(v, 'hidden')}),
    'playlist': dict(req=['title'], defaults=dict(songIds=[], featured=False, hidden=False), f={
        'title': lambda v: v_str(v, 'title', 120, True), 'desc': lambda v: v_str(v, 'desc', 500, False, True),
        'songIds': lambda v: v_idarr(v, 'songIds', 500), 'featured': lambda v: v_bool(v, 'featured'), 'hidden': lambda v: v_bool(v, 'hidden')}),
    'category': dict(req=['name'], defaults=dict(group='style', hidden=False), f={
        'name': lambda v: v_str(v, 'name', 80, True), 'group': lambda v: v_enum(v, 'group', CAT_GROUPS, 'style'), 'hidden': lambda v: v_bool(v, 'hidden')}),
}


def validate_entity(entity, d, partial=False):
    spec = SPEC.get(entity)
    if not spec:
        raise HttpError(404, 'unknown_entity')
    if not isinstance(d, dict):
        raise bad('invalid_body', 'body')
    out = {k: spec['f'][k](d[k]) for k in d if k in spec['f']}
    if not partial:
        for r in spec['req']:
            if out.get(r) in (None, ''):
                raise bad('missing_' + r, r)
        for k, dv in spec['defaults'].items():
            if k not in out:
                out[k] = json.loads(json.dumps(dv))
    return out


# ---------------------------------------------------------------- request context + helpers
ADMINS = set()
ORIGINS = []
import mimetypes
DEV_CSP = ("default-src 'self'; script-src 'self' https://www.youtube.com https://s.ytimg.com https://accounts.google.com/gsi/client; "
           "frame-src https://www.youtube-nocookie.com https://www.youtube.com https://accounts.google.com/gsi/; "
           "img-src 'self' https://i.ytimg.com https://*.googleusercontent.com data:; style-src 'self' https://fonts.googleapis.com https://accounts.google.com/gsi/style; "
           "font-src https://fonts.gstatic.com; connect-src 'self' https://www.youtube.com http://localhost:%(port)d https://accounts.google.com/gsi/; "
           "object-src 'none'; base-uri 'self'; form-action 'self'")


def now_s():
    return int(time.time())


def rand(n):
    return ''.join(secrets.choice('abcdefghijklmnopqrstuvwxyz0123456789') for _ in range(n))


def gen_id(prefix):
    return prefix + base36(int(time.time() * 1000)) + rand(4)


def base36(n):
    s = ''
    while n:
        n, r = divmod(n, 36)
        s = '0123456789abcdefghijklmnopqrstuvwxyz'[r] + s
    return s or '0'


def is_admin(email):
    return (email or '').lower() in ADMINS


def public_user(u):
    return {'id': u['id'], 'email': u['email'], 'name': u['name'], 'picture': u['picture'], 'isAdmin': is_admin(u['email'])}


class C:
    def __init__(self, db, method, url, headers, body_bytes):
        self.db, self.method, self.url, self.headers, self.raw = db, method, urlparse(url), headers, body_bytes
        self.q = parse_qs(self.url.query)
        self.user, self.body, self.params = None, {}, {}
        self.now = time.time()

    def qs(self, k, d=None):
        return (self.q.get(k) or [d])[0]

    def limit(self, dflt=100, mx=200):
        try:
            return max(1, min(mx, int(self.qs('limit'))))
        except (TypeError, ValueError):
            return dflt

    def before(self):
        try:
            n = int(self.qs('before'))
            return n if n > 0 else 2 ** 62
        except (TypeError, ValueError):
            return 2 ** 62

    def audit(self, action, entity='', eid='', detail=''):
        d = detail if isinstance(detail, str) else json.dumps(detail, ensure_ascii=False)
        return (SQL['auditAdd'], (now_s(), self.user['email'] if self.user else '-', action, entity, str(eid), d[:500]))


def rate_limit(c, bucket, mx, win, who):
    w = now_s() // win
    row = c.db.first(SQL['rateHit'], f'{bucket}:{who}', w, (w + 2) * win)
    if row and row['n'] > mx:
        raise HttpError(429, 'rate_limited', 'יותר מדי בקשות, נסו שוב בעוד רגע')


# ---------------------------------------------------------------- handlers
def h_health(c):
    return {'ok': True, 'version': 'mock', 'time': now_s(), 'devLogin': True, 'configured': {'db': True, 'google': False, 'secret': True, 'origins': True, 'admins': bool(ADMINS)}}


def overlay_items(rows, meta=False):
    out = []
    for r in rows:
        try:
            data = json.loads(r['json'])
        except Exception:
            data = {}
        it = {'entity': r['entity'], 'id': r['id'], 'deleted': bool(r['deleted']), 'data': data}
        if meta:
            it['updatedAt'] = r['updated_at']
        out.append(it)
    return out


def h_overlay(c):
    body = json.dumps({'version': 1, 'items': overlay_items(c.db.all(SQL['ovAll']))}, ensure_ascii=False, separators=(',', ':'))
    etag = '"' + hashlib.sha1(body.encode()).hexdigest()[:20] + '"'
    hdr = {'ETag': etag, 'Cache-Control': 'public, max-age=30, stale-while-revalidate=300'}
    if c.headers.get('If-None-Match') == etag:
        return Raw(304, hdr, b'')
    return Raw(200, {**hdr, 'Content-Type': 'application/json; charset=utf-8'}, body.encode())


class Raw:
    def __init__(self, status, headers, body):
        self.status, self.headers, self.body = status, headers, body


def h_dev_login(c):  # MOCK ONLY
    email = v_str(c.body.get('email'), 'email', 120, True).lower()
    if '@' not in email:
        raise bad('invalid_email', 'email')
    name = v_str(c.body.get('name'), 'name', 100) or email.split('@')[0]
    t = now_s()
    u = c.db.first(SQL['userUpsert'], 'dev:' + email, email, name, '', t, t)
    token, exp = sign_session(u['id'], u['session_version'])
    return {'token': token, 'expiresAt': exp, 'user': public_user(u)}


def h_auth_google(c):
    raise HttpError(501, 'mock_no_google', 'השרת המדומה לא מאמת טוקן של גוגל. השתמשו בהתחברות הפיתוח.')


def h_me(c):
    return {'user': public_user(c.user)}


def h_me_delete(c):
    if c.body.get('confirm') is not True:
        raise bad('missing_confirm', 'confirm')
    c.db.batch([c.audit('user.delete', 'user', c.user['id']), (SQL['userDelete'], (c.user['id'],))])
    return {'ok': True}


def h_logout(c):
    c.db.run(SQL['userBump'], c.user['id'])
    return {'ok': True}


def load_favs(c):
    return [r['song_id'] for r in c.db.all(SQL['favList'], c.user['id'])]


def load_playlists(c):
    pls = c.db.all(SQL['plList'], c.user['id'])
    items = c.db.all(SQL['plItems'], c.user['id'])
    by = {p['id']: {'id': p['id'], 'title': p['title'], 'songIds': [], 'createdAt': p['created_at'], 'updatedAt': p['updated_at']} for p in pls}
    for it in items:
        if it['pid'] in by:
            by[it['pid']]['songIds'].append(it['sid'])
    return list(by.values())


def load_history(c):
    return [{'songId': r['song_id'], 'playedAt': r['played_at']} for r in c.db.all(SQL['histList'], c.user['id'])]


def load_state(c):
    return {'favorites': load_favs(c), 'playlists': load_playlists(c), 'history': load_history(c)}


def h_sync_get(c):
    return load_state(c)


def h_sync_post(c):
    t, uid, b = now_s(), c.user['id'], c.body
    favs = v_idarr(b.get('favorites'), 'favorites', LIM['favorites'])
    hist = v_idarr(b.get('history'), 'history', LIM['history'])
    pls = b.get('playlists') or []
    if not isinstance(pls, list) or len(pls) > LIM['syncPlaylists']:
        raise bad('invalid_playlists', 'playlists')
    clean = []
    for p in pls:
        if not isinstance(p, dict):
            raise bad('invalid_playlists', 'playlists')
        clean.append({'title': v_str(p.get('title'), 'title', 120, True), 'songIds': v_idarr(p.get('songIds'), 'songIds', LIM['playlistItems'])})
    st = []
    room = LIM['favorites'] - c.db.first(SQL['favCount'], uid)['n']
    fav_new = list(reversed(favs))
    if fav_new and room > 0:
        st.append((SQL['favMerge'], (uid, t, json.dumps(fav_new[-room:]))))
    if hist and c.db.first(SQL['histCount'], uid)['n'] == 0:
        st.append((SQL['histMerge'], (uid, t, json.dumps(list(reversed(hist))))))
    if clean:
        existing = load_playlists(c)
        max_pos = {r['pid']: r['m'] for r in c.db.all(SQL['plMaxPos'], uid)}
        count, create = len(existing), []
        for p in clean:
            ex = next((e for e in existing if e['title'] == p['title']), None)
            if ex:
                st.append((SQL['pliInsertJson'], (ex['id'], max_pos.get(ex['id'], -1) + 1, json.dumps([s for s in p['songIds'] if s not in ex['songIds']]))))
            elif count < LIM['playlists']:
                create.append({'id': 'p' + rand(10), 'title': p['title'], 'songIds': p['songIds']})
                count += 1
        if create:
            st.append((SQL['plBulkInsert'], (uid, t, t, json.dumps(create))))
            st.append((SQL['plBulkItems'], (json.dumps(create),)))
    if st:
        st.append((SQL['histTrim'], (uid, uid)))
        c.db.batch(st)
    return load_state(c)


def h_fav_list(c):
    return {'ids': load_favs(c)}


def h_fav_put(c):
    sid = v_id(c.params['id'], 'songId')
    if c.db.first(SQL['favCount'], c.user['id'])['n'] >= LIM['favorites']:
        raise HttpError(409, 'limit', 'הגעתם למגבלת המועדפים')
    c.db.run(SQL['favAdd'], c.user['id'], sid, now_s())
    return {'ok': True}


def h_fav_del(c):
    c.db.run(SQL['favDel'], c.user['id'], v_id(c.params['id'], 'songId'))
    return {'ok': True}


def h_pl_list(c):
    return {'playlists': load_playlists(c)}


def own_pl(c):
    pid = c.params['id']
    if not re.match(r'^p[a-z0-9]{4,20}$', pid):
        raise HttpError(404, 'not_found')
    p = c.db.first(SQL['plGet'], pid, c.user['id'])
    if not p:
        raise HttpError(404, 'not_found')
    return p


def h_pl_create(c):
    title = v_str(c.body.get('title'), 'title', 120, True)
    ids = v_idarr(c.body.get('songIds'), 'songIds', LIM['playlistItems'])
    if c.db.first(SQL['plCount'], c.user['id'])['n'] >= LIM['playlists']:
        raise HttpError(409, 'limit', 'הגעתם למגבלת הפלייליסטים')
    pid, t = 'p' + rand(10), now_s()
    st = [(SQL['plInsert'], (pid, c.user['id'], title, t, t))]
    if ids:
        st.append((SQL['pliInsertJson'], (pid, 0, json.dumps(ids))))
    c.db.batch(st)
    return {'playlist': {'id': pid, 'title': title, 'songIds': ids, 'createdAt': t, 'updatedAt': t}}


def replace_items(c, pid, ids):
    c.db.batch([(SQL['pliClear'], (pid,)), (SQL['pliInsertJson'], (pid, 0, json.dumps(ids))), (SQL['plTouch'], (now_s(), pid))])


def h_pl_patch(c):
    p = own_pl(c)
    if 'title' in c.body:
        c.db.run(SQL['plRename'], v_str(c.body['title'], 'title', 120, True), now_s(), p['id'], c.user['id'])
    if 'songIds' in c.body:
        replace_items(c, p['id'], v_idarr(c.body['songIds'], 'songIds', LIM['playlistItems']))
    return {'ok': True}


def h_pl_order(c):
    p = own_pl(c)
    replace_items(c, p['id'], v_idarr(c.body.get('songIds'), 'songIds', LIM['playlistItems']))
    return {'ok': True}


def h_pl_delete(c):
    p = own_pl(c)
    c.db.run(SQL['plDelete'], p['id'], c.user['id'])
    return {'ok': True}


def h_pl_item_add(c):
    p = own_pl(c)
    sid = v_id(c.body.get('songId'), 'songId')
    m = c.db.first(SQL['pliMax'], p['id'])
    if m['n'] >= LIM['playlistItems']:
        raise HttpError(409, 'limit', 'הפלייליסט מלא')
    c.db.batch([(SQL['pliInsert'], (p['id'], sid, m['m'] + 1)), (SQL['plTouch'], (now_s(), p['id']))])
    return {'ok': True}


def h_pl_item_del(c):
    p = own_pl(c)
    c.db.batch([(SQL['pliDel'], (p['id'], v_id(c.params['song'], 'songId'))), (SQL['plTouch'], (now_s(), p['id']))])
    return {'ok': True}


def h_hist_list(c):
    return {'items': load_history(c)}


def h_hist_add(c):
    sid, uid = v_id(c.body.get('songId'), 'songId'), c.user['id']
    c.db.batch([(SQL['histDelSong'], (uid, sid)), (SQL['histAdd'], (uid, sid, now_s())), (SQL['histTrim'], (uid, uid))])
    return {'ok': True}


def h_hist_clear(c):
    c.db.run(SQL['histClear'], c.user['id'])
    return {'ok': True}


def h_sug_create(c):
    yt = parse_youtube(c.body.get('url') if c.body.get('url') is not None else c.body.get('youtubeId'))
    if not yt:
        raise bad('invalid_youtubeId', 'youtubeId')
    title, artist, note = v_str(c.body.get('title'), 'title', 200), v_str(c.body.get('artist'), 'artist', 120), v_str(c.body.get('note'), 'note', 500, False, True)
    if c.db.first(SQL['sugDup'], c.user['id'], yt):
        return {'ok': True, 'duplicate': True}
    if c.db.first(SQL['sugPendingCount'], c.user['id'])['n'] >= LIM['pendingSug']:
        raise HttpError(409, 'limit', 'יש לכם יותר מדי הצעות ממתינות')
    row = c.db.first(SQL['sugInsert'], c.user['id'], yt, title, artist, note, now_s())
    return {'ok': True, 'id': row['id']}


def h_sug_mine(c):
    return {'items': [{'id': r['id'], 'youtubeId': r['youtube_id'], 'title': r['title'], 'status': r['status'], 'createdAt': r['created_at']} for r in c.db.all(SQL['sugMine'], c.user['id'])]}


def h_report_create(c):
    sid = v_id(c.body.get('songId'), 'songId')
    reason = v_enum(c.body.get('reason'), 'reason', REPORT_REASONS, 'broken')
    note = v_str(c.body.get('note'), 'note', 500, False, True)
    yt = v_yt(c.body['youtubeId']) if c.body.get('youtubeId') else ''
    if c.db.first(SQL['repDup'], c.user['id'], sid):
        return {'ok': True, 'duplicate': True}
    row = c.db.first(SQL['repInsert'], c.user['id'], sid, yt, reason, note, now_s())
    return {'ok': True, 'id': row['id']}


def h_stats(c):
    main = c.db.first(SQL['statsMain'], now_s() - 7 * 86400)
    main['topFavorites'] = [{'songId': r['song_id'], 'n': r['n']} for r in c.db.all(SQL['statsTopFav'])]
    main['topReported'] = [{'songId': r['song_id'], 'n': r['n']} for r in c.db.all(SQL['statsTopRep'])]
    return main


def map_sug(r):
    return {'id': r['id'], 'youtubeId': r['youtube_id'], 'title': r['title'], 'artist': r['artist'], 'note': r['note'], 'status': r['status'], 'createdAt': r['created_at'],
            'reviewedBy': r['reviewed_by'], 'reviewedAt': r['reviewed_at'], 'reviewNote': r['review_note'], 'songId': r['song_id'], 'email': r['email'], 'name': r['name']}


def h_sug_list(c):
    status = v_enum(c.qs('status', 'pending'), 'status', ['pending', 'approved', 'rejected'])
    return {'items': [map_sug(r) for r in c.db.all(SQL['sugList'], status, c.before(), c.limit())]}


def h_sug_approve(c):
    try:
        sid = int(c.params['id'])
    except ValueError:
        raise HttpError(404, 'not_found')
    s = c.db.first(SQL['sugGet'], sid)
    if not s:
        raise HttpError(404, 'not_found')
    if s['status'] != 'pending':
        raise HttpError(409, 'already_reviewed', 'ההצעה כבר טופלה')
    song = c.body.get('song')
    inp = {'youtubeId': s['youtube_id'], 'title': s['title'], **(song if isinstance(song, dict) else {})}
    data = validate_entity('song', inp)
    sid_new = v_id(song['id'], 'id') if isinstance(song, dict) and song.get('id') else gen_id(ID_PREFIX['song'])
    dup = c.db.first(SQL['ovYtDup'], data['youtubeId'], sid_new)
    if dup and c.body.get('force') is not True:
        raise HttpError(409, 'duplicate_youtube', 'השיר כבר קיים בקטלוג', {'id': dup['id']})
    if c.db.first(SQL['ovGet'], 'song', sid_new):
        raise HttpError(409, 'exists', 'מזהה כבר קיים')
    c.db.batch([(SQL['ovUpsert'], ('song', sid_new, json.dumps(data, ensure_ascii=False), 0, now_s(), c.user['email'])),
                (SQL['sugReview'], ('approved', c.user['email'], now_s(), v_str(c.body.get('note'), 'note', 300), sid_new, sid)),
                c.audit('suggestion.approve', 'song', sid_new, {'suggestion': sid, 'youtubeId': data['youtubeId']})])
    return {'ok': True, 'item': {'entity': 'song', 'id': sid_new, 'data': data, 'deleted': False}}


def h_sug_reject(c):
    try:
        sid = int(c.params['id'])
    except ValueError:
        raise HttpError(404, 'not_found')
    s = c.db.first(SQL['sugGet'], sid)
    if not s:
        raise HttpError(404, 'not_found')
    if s['status'] != 'pending':
        raise HttpError(409, 'already_reviewed', 'ההצעה כבר טופלה')
    c.db.batch([(SQL['sugReview'], ('rejected', c.user['email'], now_s(), v_str(c.body.get('note'), 'note', 300), None, sid)), c.audit('suggestion.reject', 'suggestion', sid)])
    return {'ok': True}


def entity_of(plural):
    e = ENTITY_PLURAL.get(plural)
    if not e:
        raise HttpError(404, 'not_found')
    return e


def check_song_dup(c, data, sid, force):
    if not data.get('youtubeId'):
        return
    dup = c.db.first(SQL['ovYtDup'], data['youtubeId'], sid)
    if dup and force is not True:
        raise HttpError(409, 'duplicate_youtube', 'סרטון זה כבר קיים בקטלוג', {'id': dup['id']})


def dumps(d):
    return json.dumps(d, ensure_ascii=False, separators=(',', ':'))


def h_cat_create(c):
    ent = entity_of(c.params['ent'])
    data = validate_entity(ent, c.body.get('data'))
    eid = v_id(c.body['id'], 'id') if c.body.get('id') else gen_id(ID_PREFIX[ent])
    if c.db.first(SQL['ovGet'], ent, eid):
        raise HttpError(409, 'exists', 'מזהה כבר קיים')
    if ent == 'song':
        check_song_dup(c, data, eid, c.body.get('force'))
    c.db.batch([(SQL['ovUpsert'], (ent, eid, dumps(data), 0, now_s(), c.user['email'])), c.audit(ent + '.create', ent, eid, data.get('title') or data.get('name') or '')])
    return {'item': {'entity': ent, 'id': eid, 'data': data, 'deleted': False}}


def h_cat_put(c):
    ent, eid = entity_of(c.params['ent']), v_id(c.params['id'], 'id')
    data = validate_entity(ent, c.body.get('data'))
    if ent == 'song':
        check_song_dup(c, data, eid, c.body.get('force'))
    c.db.batch([(SQL['ovUpsert'], (ent, eid, dumps(data), 0, now_s(), c.user['email'])), c.audit(ent + '.update', ent, eid, data.get('title') or data.get('name') or '')])
    return {'item': {'entity': ent, 'id': eid, 'data': data, 'deleted': False}}


def h_cat_patch(c):
    ent, eid = entity_of(c.params['ent']), v_id(c.params['id'], 'id')
    part = validate_entity(ent, c.body.get('data'), True)
    if not part:
        raise bad('invalid_body', 'body')
    row = c.db.first(SQL['ovGet'], ent, eid)
    try:
        cur = json.loads(row['json']) if row else {}
    except Exception:
        cur = {}
    data = {**cur, **part}
    if ent == 'song' and part.get('youtubeId'):
        check_song_dup(c, data, eid, c.body.get('force'))
    c.db.batch([(SQL['ovUpsert'], (ent, eid, dumps(data), 0, now_s(), c.user['email'])), c.audit(ent + '.patch', ent, eid, ','.join(part))])
    return {'item': {'entity': ent, 'id': eid, 'data': data, 'deleted': False}}


def h_cat_delete(c):
    ent, eid = entity_of(c.params['ent']), v_id(c.params['id'], 'id')
    mode = 'revert' if c.qs('mode') == 'revert' else 'tombstone'
    if mode == 'revert':
        c.db.batch([(SQL['ovDelete'], (ent, eid)), c.audit(ent + '.revert', ent, eid)])
    else:
        row = c.db.first(SQL['ovGet'], ent, eid)
        c.db.batch([(SQL['ovUpsert'], (ent, eid, row['json'] if row else '{}', 1, now_s(), c.user['email'])), c.audit(ent + '.delete', ent, eid)])
    return {'ok': True, 'mode': mode}


def h_cat_restore(c):
    ent, eid = entity_of(c.params['ent']), v_id(c.params['id'], 'id')
    row = c.db.first(SQL['ovGet'], ent, eid)
    if not row:
        raise HttpError(404, 'not_found')
    st = (SQL['ovDelete'], (ent, eid)) if row['json'] == '{}' else (SQL['ovUpsert'], (ent, eid, row['json'], 0, now_s(), c.user['email']))
    c.db.batch([st, c.audit(ent + '.restore', ent, eid)])
    return {'ok': True}


def h_bulk(c):
    items = c.body.get('items')
    if not isinstance(items, list) or not items or len(items) > LIM['bulk']:
        raise bad('invalid_items', 'items')
    d = c.body.get('defaults') if isinstance(c.body.get('defaults'), dict) else {}
    base = validate_entity('song', {'title': 'x', 'youtubeId': 'AAAAAAAAAAA', 'artistIds': d.get('artistIds'), 'categories': d.get('categories'), 'occasions': d.get('occasions'),
                                    'kind': d.get('kind'), 'albumId': d.get('albumId'), 'year': d.get('year')})
    known = {r['yt'] for r in c.db.all(SQL['ovYtAll'])}
    created, skipped, rows = [], [], []
    for it in items:
        yt = parse_youtube((it.get('url') if it.get('url') is not None else it.get('youtubeId')) if isinstance(it, dict) else it)
        if not yt:
            skipped.append({'input': str(it.get('url') if isinstance(it, dict) else it)[:60], 'reason': 'invalid'})
            continue
        if yt in known:
            skipped.append({'youtubeId': yt, 'reason': 'duplicate'})
            continue
        known.add(yt)
        title = v_str(it.get('title'), 'title', 200) if isinstance(it, dict) else ''
        song = {**base, 'youtubeId': yt, 'title': title or 'שיר חדש', 'hidden': not title, 'addedAt': time.strftime('%Y-%m-%d', time.gmtime())}
        sid = gen_id(ID_PREFIX['song'])
        rows.append({'id': sid, 'data': song})
        created.append({'id': sid, 'youtubeId': yt, 'draft': not title})
    if rows:
        c.db.batch([(SQL['ovBulkInsert'], ('song', now_s(), c.user['email'], dumps(rows))), c.audit('bulk.add', 'song', '', {'count': len(rows)})])
    return {'created': created, 'skipped': skipped}


def map_rep(r):
    return {'id': r['id'], 'songId': r['song_id'], 'youtubeId': r['youtube_id'], 'reason': r['reason'], 'note': r['note'], 'status': r['status'], 'createdAt': r['created_at'],
            'reviewedBy': r['reviewed_by'], 'reviewedAt': r['reviewed_at'], 'email': r['email'], 'name': r['name']}


def h_rep_list(c):
    status = v_enum(c.qs('status', 'open'), 'status', ['open', 'resolved', 'dismissed'])
    return {'items': [map_rep(r) for r in c.db.all(SQL['repList'], status, c.before(), c.limit())]}


def h_rep_review(c):
    try:
        rid = int(c.params['id'])
    except ValueError:
        raise HttpError(404, 'not_found')
    r = c.db.first(SQL['repGet'], rid)
    if not r:
        raise HttpError(404, 'not_found')
    if r['status'] != 'open':
        raise HttpError(409, 'already_reviewed', 'הדיווח כבר טופל')
    status = v_enum(c.body.get('status'), 'status', ['resolved', 'dismissed'])
    st = [(SQL['repReview'], (status, c.user['email'], now_s(), rid)), c.audit('report.' + status, 'report', rid, {'songId': r['song_id']})]
    if c.body.get('hide') is True:
        row = c.db.first(SQL['ovGet'], 'song', r['song_id'])
        try:
            cur = json.loads(row['json']) if row else {}
        except Exception:
            cur = {}
        st.append((SQL['ovUpsert'], ('song', r['song_id'], dumps({**cur, 'hidden': True}), row['deleted'] if row else 0, now_s(), c.user['email'])))
        st.append(c.audit('song.hide', 'song', r['song_id'], 'from report %d' % rid))
    c.db.batch(st)
    return {'ok': True}


def h_audit(c):
    return {'items': c.db.all(SQL['auditList'], c.before(), c.limit(100, 500))}


def h_export(c):
    return {'version': 1, 'exportedAt': time.strftime('%Y-%m-%dT%H:%M:%SZ', time.gmtime()), 'items': overlay_items(c.db.all(SQL['ovAll']), True)}


def h_import(c):
    items = c.body.get('items')
    if not isinstance(items, list) or not items or len(items) > LIM['importItems']:
        raise bad('invalid_items', 'items')
    rows, seen = [], set()
    for it in items:
        if not isinstance(it, dict) or it.get('entity') not in SPEC:
            raise bad('invalid_items', 'items')
        ent, eid = it['entity'], v_id(it.get('id'), 'id')
        if (ent, eid) in seen:
            raise bad('invalid_items', 'items')
        seen.add((ent, eid))
        deleted = it.get('deleted') is True
        data = {} if deleted and not isinstance(it.get('data'), dict) else validate_entity(ent, it.get('data'), True)
        rows.append({'entity': ent, 'id': eid, 'data': data, 'deleted': 1 if deleted else 0})
    c.db.batch([(SQL['ovImport'], (now_s(), c.user['email'], dumps(rows))), c.audit('overlay.import', '', '', {'count': len(rows)})])
    return {'ok': True, 'count': len(rows)}


W = ('w', 90, 60)
R = [  # method, path, auth, handler, body, rl
    ('GET', '/api/health', 'none', h_health, None, None),
    ('GET', '/api/overlay', 'none', h_overlay, None, None),
    ('POST', '/api/dev/login', 'none', h_dev_login, 'json', ('dev', 60, 600, 'ip')),
    ('POST', '/api/auth/google', 'none', h_auth_google, 'json', ('auth', 20, 600, 'ip')),
    ('POST', '/api/auth/logout', 'user', h_logout, None, None),
    ('GET', '/api/me', 'user', h_me, None, None),
    ('DELETE', '/api/me', 'user', h_me_delete, 'json', None),
    ('GET', '/api/sync', 'user', h_sync_get, None, None),
    ('POST', '/api/sync', 'user', h_sync_post, 'json', ('sync', 10, 600)),
    ('GET', '/api/favorites', 'user', h_fav_list, None, None),
    ('PUT', '/api/favorites/:id', 'user', h_fav_put, None, None),
    ('DELETE', '/api/favorites/:id', 'user', h_fav_del, None, None),
    ('GET', '/api/playlists', 'user', h_pl_list, None, None),
    ('POST', '/api/playlists', 'user', h_pl_create, 'json', None),
    ('PATCH', '/api/playlists/:id', 'user', h_pl_patch, 'json', None),
    ('PUT', '/api/playlists/:id/order', 'user', h_pl_order, 'json', None),
    ('DELETE', '/api/playlists/:id', 'user', h_pl_delete, None, None),
    ('POST', '/api/playlists/:id/items', 'user', h_pl_item_add, 'json', None),
    ('DELETE', '/api/playlists/:id/items/:song', 'user', h_pl_item_del, None, None),
    ('GET', '/api/history', 'user', h_hist_list, None, None),
    ('POST', '/api/history', 'user', h_hist_add, 'json', ('hist', 120, 60)),
    ('DELETE', '/api/history', 'user', h_hist_clear, None, None),
    ('POST', '/api/suggestions', 'user', h_sug_create, 'json', ('sug', 10, 3600)),
    ('GET', '/api/suggestions/mine', 'user', h_sug_mine, None, None),
    ('POST', '/api/reports', 'user', h_report_create, 'json', ('rep', 20, 3600)),
    ('GET', '/api/admin/stats', 'admin', h_stats, None, None),
    ('GET', '/api/admin/suggestions', 'admin', h_sug_list, None, None),
    ('POST', '/api/admin/suggestions/:id/approve', 'admin', h_sug_approve, 'json', None),
    ('POST', '/api/admin/suggestions/:id/reject', 'admin', h_sug_reject, 'json', None),
    ('POST', '/api/admin/catalog/:ent', 'admin', h_cat_create, 'json', None),
    ('PUT', '/api/admin/catalog/:ent/:id', 'admin', h_cat_put, 'json', None),
    ('PATCH', '/api/admin/catalog/:ent/:id', 'admin', h_cat_patch, 'json', None),
    ('DELETE', '/api/admin/catalog/:ent/:id', 'admin', h_cat_delete, None, None),
    ('POST', '/api/admin/catalog/:ent/:id/restore', 'admin', h_cat_restore, None, None),
    ('POST', '/api/admin/bulk', 'admin', h_bulk, 'json', None),
    ('GET', '/api/admin/reports', 'admin', h_rep_list, None, None),
    ('POST', '/api/admin/reports/:id/review', 'admin', h_rep_review, 'json', None),
    ('GET', '/api/admin/audit', 'admin', h_audit, None, None),
    ('GET', '/api/admin/export', 'admin', h_export, None, None),
    ('POST', '/api/admin/import', 'admin', h_import, 'big', None),
]
ROUTES = [(m, re.compile('^' + re.sub(r':[a-z]+', '([^/]+)', p) + '$'), re.findall(r':([a-z]+)', p), a, fn, body, rl) for m, p, a, fn, body, rl in R]


def cors_for(origin):
    if not origin:
        return {}
    if origin not in ORIGINS:
        return None
    return {'Access-Control-Allow-Origin': origin, 'Vary': 'Origin', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
            'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400'}


def dispatch(db, method, rawurl, headers, raw):
    path = urlparse(rawurl).path
    matched = False
    for m, rx, names, auth, fn, body, rl in ROUTES:
        mm = rx.match(path)
        if not mm:
            continue
        matched = True
        if m != method:
            continue
        c = C(db, method, rawurl, headers, raw)
        c.params = {n: unquote(mm.group(i + 1)) for i, n in enumerate(names)}
        if auth != 'none':
            tok = re.match(r'^Bearer ([A-Za-z0-9._-]{20,2048})$', headers.get('Authorization') or '')
            p = verify_session(tok.group(1)) if tok else None
            u = db.first(SQL['userById'], p['uid']) if p else None
            if not u or u['session_version'] != p['sv']:
                raise HttpError(401, 'unauthorized', 'נדרשת התחברות')
            if u['banned']:
                raise HttpError(403, 'banned', 'החשבון חסום')
            c.user = u
            if auth == 'admin' and not is_admin(u['email']):
                raise HttpError(403, 'forbidden', 'אין הרשאה')
        if body:
            mx = MAX_IMPORT if body == 'big' else MAX_BODY
            if not re.match(r'^application/json\b', headers.get('Content-Type') or '', re.I):
                raise HttpError(415, 'unsupported_media_type', 'נדרש JSON')
            if len(raw) > mx:
                raise HttpError(413, 'too_large', 'הבקשה גדולה מדי')
            try:
                c.body = json.loads(raw.decode('utf8') or 'null')
            except Exception:
                raise bad('invalid_json', 'body')
            if not isinstance(c.body, dict):
                raise bad('invalid_body', 'body')
        spec = rl
        if spec is None and method != 'GET':
            spec = ('adm', 300, 60) if auth == 'admin' else W
        if spec:
            ip_scope = len(spec) > 3 and spec[3] == 'ip'
            rate_limit(c, spec[0], spec[1], spec[2], 'ip127' if ip_scope or not c.user else 'u%d' % c.user['id'])
        return fn(c)
    raise HttpError(405 if matched else 404, 'method_not_allowed' if matched else 'not_found')


BASE_HEADERS = {'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
                'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer'}


class Handler(BaseHTTPRequestHandler):
    server_version = 'NigunMock/1'
    db = None
    sql_shim = False
    site = False

    def log_message(self, fmt, *a):
        if not getattr(self.server, 'quiet', False):
            sys.stderr.write('%s %s\n' % (self.command, self.path))

    def send(self, status, headers, body=b''):
        self.send_response(status)
        for k, v in headers.items():
            self.send_header(k, v)
        self.send_header('Content-Length', str(len(body)))
        self.end_headers()
        if self.command != 'HEAD' and status != 304:
            self.wfile.write(body)

    def handle_any(self):
        if self.site and self.command == 'GET' and (self.path.startswith('/site/') or self.path == '/site'):
            return self.serve_site()
        origin = self.headers.get('Origin')
        cors = cors_for(origin)
        if self.command == 'OPTIONS':
            return self.send(403 if not cors else 204, cors or {})
        n = int(self.headers.get('Content-Length') or 0)
        raw = self.rfile.read(n) if 0 < n <= MAX_IMPORT + 1024 else b''
        if n > MAX_IMPORT + 1024:
            return self.send(413, {**BASE_HEADERS, **(cors or {})}, b'{"error":{"code":"too_large"}}')
        if cors is None:
            return self.send(403, BASE_HEADERS, dumps({'error': {'code': 'origin_not_allowed', 'message': 'מקור לא מורשה'}}).encode())
        try:
            with self.db.lock:
                if self.sql_shim and self.path.startswith('/__d1'):
                    return self.send(200, {**BASE_HEADERS, **cors}, dumps(self.d1_shim(raw)).encode())
                out = dispatch(self.db, self.command, self.path, self.headers, raw)
            if isinstance(out, Raw):
                return self.send(out.status, {**BASE_HEADERS, **out.headers, **cors}, out.body)
            return self.send(200, {**BASE_HEADERS, **cors}, dumps(out).encode())
        except HttpError as e:
            return self.send(e.status, {**BASE_HEADERS, **cors}, dumps({'error': {'code': e.code, 'message': e.message, **e.extra}}).encode())
        except Exception as e:  # noqa
            import traceback
            traceback.print_exc()
            return self.send(500, {**BASE_HEADERS, **cors}, dumps({'error': {'code': 'server_error', 'message': 'שגיאת שרת'}}).encode())

    def serve_site(self):
        """--serve-site: static dev copy of the repo under /site/, with index.html patched (nothing is written to disk)."""
        rel = unquote(urlparse(self.path).path[len('/site/'):] if self.path.startswith('/site/') else '')
        port = self.server.server_address[1]
        if rel in ('', 'index.html'):
            html = (ROOT / 'index.html').read_text(encoding='utf8')
            html = re.sub(r'(<meta http-equiv="Content-Security-Policy" content=")[^"]*(")', lambda m: m.group(1) + DEV_CSP % {'port': port} + m.group(2), html)
            html = html.replace('src="js/main.js"', 'src="__dev.js"')
            return self.send(200, {'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store'}, html.encode())
        if rel == '__dev.js':
            js = ("import config from './js/config.js';
config.apiBase = 'http://localhost:%d';
"
                  "config.googleClientId = 'dev-client-id.apps.googleusercontent.com';
await import('./js/main.js');
" % port)
            return self.send(200, {'Content-Type': 'text/javascript; charset=utf-8', 'Cache-Control': 'no-store'}, js.encode())
        f = (ROOT / rel).resolve()
        if ROOT not in f.parents or not f.is_file() or any(part.startswith(('.', '_dev')) for part in f.relative_to(ROOT).parts):
            return self.send(404, {'Content-Type': 'text/plain'}, b'not found')
        ctype = mimetypes.guess_type(str(f))[0] or 'application/octet-stream'
        if ctype.startswith('text/') or ctype in ('application/javascript', 'application/json'):
            ctype += '; charset=utf-8'
        return self.send(200, {'Content-Type': ctype, 'Cache-Control': 'no-store'}, f.read_bytes())

    def d1_shim(self, raw):
        """Dev-only SQL endpoint so tools/test_backend.html can run the real worker.js against this SQLite DB."""
        req = json.loads(raw or b'{}')
        if self.path == '/__d1/reset':
            self.db.reset()
            return {'ok': True}
        db = self.db

        def one(s):
            cur = db.c.execute(s['sql'], s.get('params') or [])
            rows = [dict(r) for r in cur.fetchall()]
            return {'results': rows, 'meta': {'changes': cur.rowcount, 'last_row_id': cur.lastrowid}}
        if self.path == '/__d1/batch':
            db.c.execute('BEGIN')
            try:
                out = [one(s) for s in req['stmts']]
                db.c.execute('COMMIT')
                return out
            except Exception:
                db.c.execute('ROLLBACK')
                raise
        return one(req)

    do_GET = do_POST = do_PUT = do_PATCH = do_DELETE = do_OPTIONS = handle_any


def main():
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('--port', type=int, default=8090)
    ap.add_argument('--db', default=str(ROOT / '_dev' / 'mock_api.db'))
    ap.add_argument('--origins', default='http://localhost:8080,http://127.0.0.1:8080,http://localhost:8081,http://localhost:8082,http://127.0.0.1:8090')
    ap.add_argument('--admin', default='admin@example.test', help='comma separated admin e-mails (dev login)')
    ap.add_argument('--sql-shim', action='store_true', help='expose /__d1 (dev only) for tools/test_backend.html')
    ap.add_argument('--serve-site', action='store_true', help='serve the repo at http://127.0.0.1:PORT/site/ (cross-origin dev copy)')
    ap.add_argument('--quiet', action='store_true')
    a = ap.parse_args()
    ORIGINS[:] = [o.strip().rstrip('/') for o in a.origins.split(',') if o.strip()]
    ADMINS.update(x.strip().lower() for x in a.admin.split(',') if x.strip())
    if a.db != ':memory:':
        Path(a.db).parent.mkdir(parents=True, exist_ok=True)
    Handler.db = DB(a.db)
    Handler.sql_shim = a.sql_shim
    Handler.site = a.serve_site
    srv = ThreadingHTTPServer(('127.0.0.1', a.port), Handler)
    srv.quiet = a.quiet
    print(f'mock API on http://localhost:{a.port}  origins={ORIGINS}  admins={sorted(ADMINS)}  sql_shim={a.sql_shim}', flush=True)
    try:
        srv.serve_forever()
    except KeyboardInterrupt:
        pass


if __name__ == '__main__':
    main()
