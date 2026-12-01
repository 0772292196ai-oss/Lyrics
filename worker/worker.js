/* ============================================================================
 * Nigun backend - Cloudflare Worker + D1.  ONE self-contained ES module:
 * no imports, no build step. Paste it as-is into the Cloudflare dashboard editor.
 *
 * Bindings / variables (see SETUP-CLOUDFLARE.md):
 *   DB               D1 database binding (run db/schema.sql in it first)
 *   GOOGLE_CLIENT_ID plain variable - the Google OAuth "Web client" id
 *   ADMIN_EMAILS     plain variable - comma separated admin e-mails
 *   ALLOWED_ORIGINS  plain variable - comma separated site origins, e.g.
 *                    https://user.github.io,http://localhost:8080   (no path, no trailing slash)
 *   SESSION_SECRET   SECRET        - random string, >= 32 chars (signs session tokens)
 *
 * Auth: Google ID token -> POST /api/auth/google -> our own HMAC-SHA256 session token
 * (30 days, revocable through users.session_version). The client sends it as
 * "Authorization: Bearer <token>". No cookies are ever set. Admin = e-mail listed in ADMIN_EMAILS,
 * checked server-side on every admin call.
 *
 * Structure: small pure helpers (validators, JWT/session crypto) + handlers `(c) => data`
 * + a thin fetch adapter at the bottom (`handle`). All SQL lives in the SQL table below,
 * one statement per line (tools/mock_api.py and the tests reuse these strings verbatim).
 * ========================================================================== */

const VERSION = '1.0.0';
const SESSION_TTL_S = 30 * 24 * 3600;
const JWKS_URL = 'https://www.googleapis.com/oauth2/v3/certs';
const GOOGLE_ISS = ['accounts.google.com', 'https://accounts.google.com'];
const MAX_BODY = 64 * 1024;
const MAX_IMPORT_BODY = 400 * 1024;
const LIM = { favorites: 2000, playlists: 50, playlistItems: 500, history: 200, pendingSug: 30, bulk: 100, importItems: 1000, syncPlaylists: 20 };

const YT_RE = /^[A-Za-z0-9_-]{11}$/;
const ID_RE = /^[a-z0-9][a-z0-9-]{0,63}$/;
const KINDS = ['studio', 'live', 'vocal', 'instrumental', 'kids', 'nigun', 'chazzanut', 'dance'];
const ARTIST_TYPES = ['solo', 'choir', 'group', 'composer'];
const CAT_GROUPS = ['court', 'style', 'kind', 'occasion'];
const REPORT_REASONS = ['broken', 'wrong', 'duplicate', 'inappropriate', 'other'];
const ENTITY_PLURAL = { songs: 'song', artists: 'artist', albums: 'album', playlists: 'playlist', categories: 'category' };
const ID_PREFIX = { song: 'n', artist: 'a', album: 'b', playlist: 'l', category: 'c' };

// ---- SQL-BEGIN (one statement per line, backtick quoted) ----
const SQL = {
  userById: `SELECT id,email,name,picture,session_version,banned FROM users WHERE id=?`,
  userUpsert: `INSERT INTO users(google_sub,email,name,picture,created_at,last_login) VALUES(?,?,?,?,?,?) ON CONFLICT(google_sub) DO UPDATE SET email=excluded.email,name=excluded.name,picture=excluded.picture,last_login=excluded.last_login RETURNING id,email,name,picture,session_version,banned`,
  userBump: `UPDATE users SET session_version=session_version+1 WHERE id=?`,
  userDelete: `DELETE FROM users WHERE id=?`,
  favList: `SELECT song_id FROM favorites WHERE user_id=? ORDER BY created_at DESC, rowid DESC`,
  favCount: `SELECT COUNT(*) AS n FROM favorites WHERE user_id=?`,
  favAdd: `INSERT OR IGNORE INTO favorites(user_id,song_id,created_at) VALUES(?,?,?)`,
  favDel: `DELETE FROM favorites WHERE user_id=? AND song_id=?`,
  favMerge: `INSERT OR IGNORE INTO favorites(user_id,song_id,created_at) SELECT ?, value, ? FROM json_each(?) ORDER BY key`,
  plList: `SELECT id,title,created_at,updated_at FROM playlists WHERE user_id=? ORDER BY created_at, rowid`,
  plItems: `SELECT pi.playlist_id AS pid, pi.song_id AS sid FROM playlist_items pi JOIN playlists p ON p.id=pi.playlist_id WHERE p.user_id=? ORDER BY pi.playlist_id, pi.pos`,
  plGet: `SELECT id,title,created_at,updated_at FROM playlists WHERE id=? AND user_id=?`,
  plCount: `SELECT COUNT(*) AS n FROM playlists WHERE user_id=?`,
  plInsert: `INSERT INTO playlists(id,user_id,title,created_at,updated_at) VALUES(?,?,?,?,?)`,
  plRename: `UPDATE playlists SET title=?,updated_at=? WHERE id=? AND user_id=?`,
  plTouch: `UPDATE playlists SET updated_at=? WHERE id=?`,
  plDelete: `DELETE FROM playlists WHERE id=? AND user_id=?`,
  plMaxPos: `SELECT playlist_id AS pid, MAX(pos) AS m FROM playlist_items WHERE playlist_id IN (SELECT id FROM playlists WHERE user_id=?) GROUP BY playlist_id`,
  plBulkInsert: `INSERT INTO playlists(id,user_id,title,created_at,updated_at) SELECT json_extract(value,'$.id'), ?, json_extract(value,'$.title'), ?, ? FROM json_each(?)`,
  plBulkItems: `INSERT OR IGNORE INTO playlist_items(playlist_id,song_id,pos) SELECT json_extract(p.value,'$.id'), i.value, i.key FROM json_each(?) p, json_each(json_extract(p.value,'$.songIds')) i`,
  pliInsert: `INSERT OR IGNORE INTO playlist_items(playlist_id,song_id,pos) VALUES(?,?,?)`,
  pliInsertJson: `INSERT OR IGNORE INTO playlist_items(playlist_id,song_id,pos) SELECT ?, value, ? + key FROM json_each(?)`,
  pliClear: `DELETE FROM playlist_items WHERE playlist_id=?`,
  pliDel: `DELETE FROM playlist_items WHERE playlist_id=? AND song_id=?`,
  pliMax: `SELECT COALESCE(MAX(pos),-1) AS m, COUNT(*) AS n FROM playlist_items WHERE playlist_id=?`,
  histList: `SELECT song_id,played_at FROM history WHERE user_id=? ORDER BY id DESC LIMIT 200`,
  histCount: `SELECT COUNT(*) AS n FROM history WHERE user_id=?`,
  histDelSong: `DELETE FROM history WHERE user_id=? AND song_id=?`,
  histAdd: `INSERT INTO history(user_id,song_id,played_at) VALUES(?,?,?)`,
  histMerge: `INSERT INTO history(user_id,song_id,played_at) SELECT ?, value, ? FROM json_each(?) ORDER BY key`,
  histTrim: `DELETE FROM history WHERE user_id=? AND id NOT IN (SELECT id FROM history WHERE user_id=? ORDER BY id DESC LIMIT 200)`,
  histClear: `DELETE FROM history WHERE user_id=?`,
  sugInsert: `INSERT INTO suggestions(user_id,youtube_id,title,artist,note,created_at) VALUES(?,?,?,?,?,?) RETURNING id`,
  sugDup: `SELECT id FROM suggestions WHERE user_id=? AND youtube_id=? AND status='pending'`,
  sugPendingCount: `SELECT COUNT(*) AS n FROM suggestions WHERE user_id=? AND status='pending'`,
  sugMine: `SELECT id,youtube_id,title,status,created_at FROM suggestions WHERE user_id=? ORDER BY id DESC LIMIT 50`,
  sugList: `SELECT s.id,s.youtube_id,s.title,s.artist,s.note,s.status,s.created_at,s.reviewed_by,s.reviewed_at,s.review_note,s.song_id,u.email,u.name FROM suggestions s JOIN users u ON u.id=s.user_id WHERE s.status=? AND s.id<? ORDER BY s.id DESC LIMIT ?`,
  sugGet: `SELECT id,youtube_id,title,artist,note,status FROM suggestions WHERE id=?`,
  sugReview: `UPDATE suggestions SET status=?,reviewed_by=?,reviewed_at=?,review_note=?,song_id=? WHERE id=? AND status='pending'`,
  repInsert: `INSERT INTO reports(user_id,song_id,youtube_id,reason,note,created_at) VALUES(?,?,?,?,?,?) RETURNING id`,
  repDup: `SELECT id FROM reports WHERE user_id=? AND song_id=? AND status='open'`,
  repList: `SELECT r.id,r.song_id,r.youtube_id,r.reason,r.note,r.status,r.created_at,r.reviewed_by,r.reviewed_at,u.email,u.name FROM reports r JOIN users u ON u.id=r.user_id WHERE r.status=? AND r.id<? ORDER BY r.id DESC LIMIT ?`,
  repGet: `SELECT id,song_id,status FROM reports WHERE id=?`,
  repReview: `UPDATE reports SET status=?,reviewed_by=?,reviewed_at=? WHERE id=? AND status='open'`,
  ovAll: `SELECT entity,id,json,deleted,updated_at FROM catalog_overrides ORDER BY entity,id`,
  ovGet: `SELECT entity,id,json,deleted,updated_at FROM catalog_overrides WHERE entity=? AND id=?`,
  ovUpsert: `INSERT INTO catalog_overrides(entity,id,json,deleted,updated_at,updated_by) VALUES(?,?,?,?,?,?) ON CONFLICT(entity,id) DO UPDATE SET json=excluded.json,deleted=excluded.deleted,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
  ovDelete: `DELETE FROM catalog_overrides WHERE entity=? AND id=?`,
  ovYtDup: `SELECT id FROM catalog_overrides WHERE entity='song' AND deleted=0 AND json_extract(json,'$.youtubeId')=? AND id<>?`,
  ovYtAll: `SELECT json_extract(json,'$.youtubeId') AS yt FROM catalog_overrides WHERE entity='song' AND deleted=0`,
  ovBulkInsert: `INSERT OR IGNORE INTO catalog_overrides(entity,id,json,deleted,updated_at,updated_by) SELECT ?, json_extract(value,'$.id'), json_extract(value,'$.data'), 0, ?, ? FROM json_each(?)`,
  ovImport: `INSERT INTO catalog_overrides(entity,id,json,deleted,updated_at,updated_by) SELECT json_extract(value,'$.entity'), json_extract(value,'$.id'), json_extract(value,'$.data'), json_extract(value,'$.deleted'), ?, ? FROM json_each(?) WHERE true ON CONFLICT(entity,id) DO UPDATE SET json=excluded.json,deleted=excluded.deleted,updated_at=excluded.updated_at,updated_by=excluded.updated_by`,
  auditAdd: `INSERT INTO audit_log(ts,actor,action,entity,entity_id,detail) VALUES(?,?,?,?,?,?)`,
  auditList: `SELECT id,ts,actor,action,entity,entity_id,detail FROM audit_log WHERE id<? ORDER BY id DESC LIMIT ?`,
  auditTrim: `DELETE FROM audit_log WHERE id < (SELECT COALESCE(MAX(id),0)-5000 FROM audit_log)`,
  rateHit: `INSERT INTO rate_limits(k,w,n,exp) VALUES(?,?,1,?) ON CONFLICT(k,w) DO UPDATE SET n=n+1 RETURNING n`,
  rateClean: `DELETE FROM rate_limits WHERE exp<?`,
  statsMain: `SELECT (SELECT COUNT(*) FROM users) AS users, (SELECT COUNT(*) FROM users WHERE created_at>?) AS newUsers7d, (SELECT COUNT(*) FROM favorites) AS favorites, (SELECT COUNT(*) FROM playlists) AS playlists, (SELECT COUNT(*) FROM suggestions WHERE status='pending') AS pendingSuggestions, (SELECT COUNT(*) FROM reports WHERE status='open') AS openReports, (SELECT COUNT(*) FROM catalog_overrides WHERE deleted=0) AS overrides, (SELECT COUNT(*) FROM catalog_overrides WHERE deleted=1) AS tombstones, (SELECT COUNT(*) FROM catalog_overrides WHERE entity='song' AND deleted=0) AS overlaySongs`,
  statsTopFav: `SELECT song_id, COUNT(*) AS n FROM favorites GROUP BY song_id ORDER BY n DESC LIMIT 10`,
  statsTopRep: `SELECT song_id, COUNT(*) AS n FROM reports WHERE status='open' GROUP BY song_id ORDER BY n DESC LIMIT 10`,
};
// ---- SQL-END ----

/* ------------------------------------------------------------------ errors / small helpers */
class HttpError extends Error {
  constructor(status, code, message, extra) { super(message || code); this.status = status; this.code = code; this.extra = extra; }
}
const FIELD_HE = { title: 'כותרת', titleEn: 'כותרת באנגלית', name: 'שם', nameEn: 'שם באנגלית', youtubeId: 'קישור יוטיוב', artistIds: 'זמרים', albumId: 'אלבום', categories: 'קטגוריות',
  occasions: 'אירועים', kind: 'סוג', year: 'שנה', songIds: 'שירים', credits: 'קרדיטים', note: 'הערה', reason: 'סיבה', songId: 'שיר', desc: 'תיאור', aliases: 'כינויים', type: 'סוג', group: 'קבוצה', tags: 'תגיות' };
const bad = (code, field) => new HttpError(400, code, (code.startsWith('missing_') ? 'חסר שדה: ' : 'ערך לא תקין: ') + (FIELD_HE[field || code.replace(/^(missing|invalid)_/, '')] || field || code));
const enc = new TextEncoder();
const dec = new TextDecoder();
const nowS = (ms) => Math.floor(ms / 1000);
const isObj = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);

function b64uEnc(bytes) {
  let s = '';
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function b64uDec(s) {
  if (typeof s !== 'string' || !/^[A-Za-z0-9_-]*$/.test(s)) throw new Error('b64');
  s = s.replace(/-/g, '+').replace(/_/g, '/');
  s += '='.repeat((4 - (s.length % 4)) % 4);
  const bin = atob(s), u = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) u[i] = bin.charCodeAt(i);
  return u;
}
function rand(n) {
  const a = new Uint8Array(n); crypto.getRandomValues(a);
  let s = ''; for (const x of a) s += 'abcdefghijklmnopqrstuvwxyz0123456789'[x % 36];
  return s;
}
const genId = (prefix) => prefix + Date.now().toString(36) + rand(4);
async function sha1hex(text) {
  const d = new Uint8Array(await crypto.subtle.digest('SHA-1', enc.encode(text)));
  return [...d].map((b) => b.toString(16).padStart(2, '0')).join('');
}

/* ------------------------------------------------------------------ validators (pure) */
// strips control chars and bidi override/embedding controls (spoofing), normalises whitespace
const CTRL = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F-\u009F‪-‮⁦-⁩﻿]/g;
function cleanStr(s, multi) {
  s = s.normalize('NFC').replace(CTRL, '');
  s = multi ? s.replace(/\r/g, '').replace(/[ \t]+/g, ' ').replace(/\n{3,}/g, '\n\n') : s.replace(/\s+/g, ' ');
  return s.trim();
}
function vStr(v, name, o = {}) {
  const { max = 200, req = false, multi = false } = o;
  if (v == null || v === '') { if (req) throw bad('missing_' + name, name); return ''; }
  if (typeof v !== 'string' || v.length > max * 4) throw bad('invalid_' + name, name);
  const s = cleanStr(v, multi);
  if (req && !s) throw bad('missing_' + name, name);
  if (s.length > max) throw bad('invalid_' + name, name);
  return s;
}
function vId(v, name) { if (typeof v !== 'string' || !ID_RE.test(v)) throw bad('invalid_' + name, name); return v; }
function vIdArr(v, name, max) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > max) throw bad('invalid_' + name, name);
  const out = [];
  for (const x of v) { vId(x, name); if (!out.includes(x)) out.push(x); }
  return out;
}
function vInt(v, name, min, max, nullable = true) {
  if (v == null || v === '') { if (nullable) return null; throw bad('missing_' + name, name); }
  if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) throw bad('invalid_' + name, name);
  return v;
}
function vBool(v, name) { if (v == null) return false; if (typeof v !== 'boolean') throw bad('invalid_' + name, name); return v; }
function vEnum(v, name, list, dflt) {
  if (v == null || v === '') { if (dflt !== undefined) return dflt; throw bad('missing_' + name, name); }
  if (!list.includes(v)) throw bad('invalid_' + name, name);
  return v;
}
function vYt(v, name = 'youtubeId') { if (typeof v !== 'string' || !YT_RE.test(v)) throw bad('invalid_' + name, name); return v; }
function vDate(v, name) {
  if (v == null || v === '') return '';
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) throw bad('invalid_' + name, name);
  return v;
}
function vCredits(v) {
  if (v == null) return {};
  if (!isObj(v)) throw bad('invalid_credits', 'credits');
  const keys = Object.keys(v);
  if (keys.length > 12) throw bad('invalid_credits', 'credits');
  const out = {};
  for (const k of keys) {
    if (k.length > 40 || k === '__proto__') throw bad('invalid_credits', 'credits');
    out[cleanStr(k)] = vStr(v[k], 'credits', { max: 160 });
  }
  return out;
}
function vStrArr(v, name, max, itemMax) {
  if (v == null) return [];
  if (!Array.isArray(v) || v.length > max) throw bad('invalid_' + name, name);
  return v.map((x) => vStr(x, name, { max: itemMax, req: true }));
}

/** Accepts a bare id or any common YouTube URL form. Returns the 11 char id or null. */
function parseYoutube(s) {
  if (typeof s !== 'string') return null;
  s = s.trim();
  if (YT_RE.test(s)) return s;
  if (s.length > 300) return null;
  let u;
  try { u = new URL(/^https?:\/\//i.test(s) ? s : 'https://' + s); } catch { return null; }
  const host = u.hostname.toLowerCase().replace(/^(www|m|music)\./, '');
  let id = null;
  if (host === 'youtu.be') id = u.pathname.slice(1).split('/')[0];
  else if (host === 'youtube.com' || host === 'youtube-nocookie.com') {
    if (u.pathname === '/watch') id = u.searchParams.get('v');
    else { const m = u.pathname.match(/^\/(?:embed|shorts|live|v)\/([^/]+)/); if (m) id = m[1]; }
  }
  return id && YT_RE.test(id) ? id : null;
}

// field validators per catalog entity. Unknown keys are dropped. `req` must be present on create.
const SPEC = {
  song: {
    req: ['title', 'youtubeId'],
    defaults: { artistIds: [], albumId: null, categories: [], occasions: [], kind: 'studio', year: null, featured: false, hidden: false },
    f: {
      title: (v) => vStr(v, 'title', { req: true, max: 200 }), titleEn: (v) => vStr(v, 'titleEn', { max: 200 }),
      artistIds: (v) => vIdArr(v, 'artistIds', 10), albumId: (v) => (v ? vId(v, 'albumId') : null),
      categories: (v) => vIdArr(v, 'categories', 20), occasions: (v) => vIdArr(v, 'occasions', 20),
      kind: (v) => vEnum(v, 'kind', KINDS, 'studio'), year: (v) => vInt(v, 'year', 1800, 2100), youtubeId: (v) => vYt(v),
      durationSec: (v) => vInt(v, 'durationSec', 0, 86400), trackNo: (v) => vInt(v, 'trackNo', 1, 999), credits: vCredits,
      featured: (v) => vBool(v, 'featured'), hidden: (v) => vBool(v, 'hidden'), addedAt: (v) => vDate(v, 'addedAt'),
    },
  },
  artist: {
    req: ['name'], defaults: { type: 'solo', aliases: [], tags: [], hidden: false },
    f: {
      name: (v) => vStr(v, 'name', { req: true, max: 120 }), nameEn: (v) => vStr(v, 'nameEn', { max: 120 }),
      aliases: (v) => vStrArr(v, 'aliases', 20, 80), type: (v) => vEnum(v, 'type', ARTIST_TYPES, 'solo'),
      tags: (v) => vIdArr(v, 'tags', 20), hidden: (v) => vBool(v, 'hidden'),
    },
  },
  album: {
    req: ['title'], defaults: { artistIds: [], year: null, hidden: false },
    f: {
      title: (v) => vStr(v, 'title', { req: true, max: 200 }), titleEn: (v) => vStr(v, 'titleEn', { max: 200 }),
      artistIds: (v) => vIdArr(v, 'artistIds', 10), year: (v) => vInt(v, 'year', 1800, 2100), hidden: (v) => vBool(v, 'hidden'),
    },
  },
  playlist: {
    req: ['title'], defaults: { songIds: [], featured: false, hidden: false },
    f: {
      title: (v) => vStr(v, 'title', { req: true, max: 120 }), desc: (v) => vStr(v, 'desc', { max: 500, multi: true }),
      songIds: (v) => vIdArr(v, 'songIds', 500), featured: (v) => vBool(v, 'featured'), hidden: (v) => vBool(v, 'hidden'),
    },
  },
  category: {
    req: ['name'], defaults: { group: 'style', hidden: false },
    f: {
      name: (v) => vStr(v, 'name', { req: true, max: 80 }), group: (v) => vEnum(v, 'group', CAT_GROUPS, 'style'), hidden: (v) => vBool(v, 'hidden'),
    },
  },
};
function validateEntity(entity, d, partial = false) {
  const spec = SPEC[entity];
  if (!spec) throw new HttpError(404, 'unknown_entity');
  if (!isObj(d)) throw bad('invalid_body', 'body');
  const out = {};
  for (const k of Object.keys(d)) { const fn = spec.f[k]; if (fn) out[k] = fn(d[k]); }
  if (!partial) {
    for (const r of spec.req) if (out[r] === undefined || out[r] === '') throw bad('missing_' + r, r);
    for (const k of Object.keys(spec.defaults)) if (out[k] === undefined) out[k] = JSON.parse(JSON.stringify(spec.defaults[k]));
  }
  return out;
}

/* ------------------------------------------------------------------ crypto: Google ID token + session token */
async function verifyGoogleIdToken(token, { clientId, getJwks, now }) {
  if (typeof token !== 'string' || token.length > 4096) throw new Error('token');
  const parts = token.split('.');
  if (parts.length !== 3) throw new Error('format');
  const header = JSON.parse(dec.decode(b64uDec(parts[0])));
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('alg');
  const keys = await getJwks(header.kid);
  const jwk = (keys || []).find((k) => k.kid === header.kid && k.kty === 'RSA');
  if (!jwk) throw new Error('kid');
  const key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true }, { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64uDec(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
  if (!ok) throw new Error('signature');
  const p = JSON.parse(dec.decode(b64uDec(parts[1])));
  const t = nowS(now);
  if (!clientId || p.aud !== clientId) throw new Error('aud');
  if (!GOOGLE_ISS.includes(p.iss)) throw new Error('iss');
  if (typeof p.exp !== 'number' || p.exp <= t) throw new Error('exp');
  if (typeof p.iat === 'number' && p.iat > t + 300) throw new Error('iat');
  if (typeof p.nbf === 'number' && p.nbf > t + 300) throw new Error('nbf');
  if (!(p.email_verified === true || p.email_verified === 'true')) throw new Error('email_verified');
  if (typeof p.sub !== 'string' || !p.sub || typeof p.email !== 'string' || !p.email.includes('@')) throw new Error('claims');
  return { sub: p.sub, email: p.email.toLowerCase(), name: typeof p.name === 'string' ? p.name : '', picture: typeof p.picture === 'string' ? p.picture : '' };
}

let _jwks = null; // { keys, at } module level cache (survives between requests in the same isolate)
let _jwksProvider = null; // tests only
async function getGoogleJwks(kid, now) {
  if (_jwksProvider) return _jwksProvider(kid);
  const fresh = _jwks && now - _jwks.at < 3600e3;
  if (fresh && _jwks.keys.some((k) => k.kid === kid)) return _jwks.keys;
  if (_jwks && fresh && now - _jwks.at < 60e3) return _jwks.keys; // unknown kid: refetch at most once a minute
  const r = await fetch(JWKS_URL, { cf: { cacheTtl: 3600, cacheEverything: true } });
  if (!r.ok) throw new Error('jwks');
  const j = await r.json();
  if (!j || !Array.isArray(j.keys)) throw new Error('jwks');
  _jwks = { keys: j.keys, at: now };
  return _jwks.keys;
}

async function hmacKey(secret) { return crypto.subtle.importKey('raw', enc.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign', 'verify']); }
async function signSession(secret, uid, sv, now) {
  const t = nowS(now);
  const body = 'v1.' + b64uEnc(enc.encode(JSON.stringify({ uid, sv, iat: t, exp: t + SESSION_TTL_S })));
  const sig = new Uint8Array(await crypto.subtle.sign('HMAC', await hmacKey(secret), enc.encode(body)));
  return { token: body + '.' + b64uEnc(sig), expiresAt: t + SESSION_TTL_S };
}
async function verifySession(secret, token, now) {
  if (typeof token !== 'string' || token.length > 2048) return null;
  const parts = token.split('.');
  if (parts.length !== 3 || parts[0] !== 'v1') return null;
  try {
    const ok = await crypto.subtle.verify('HMAC', await hmacKey(secret), b64uDec(parts[2]), enc.encode(parts[0] + '.' + parts[1]));
    if (!ok) return null;
    const p = JSON.parse(dec.decode(b64uDec(parts[1])));
    if (!p || !Number.isInteger(p.uid) || !Number.isInteger(p.sv) || typeof p.exp !== 'number' || p.exp <= nowS(now)) return null;
    return p;
  } catch { return null; }
}

/* ------------------------------------------------------------------ config helpers */
const csv = (s) => String(s || '').split(',').map((x) => x.trim()).filter(Boolean);
const allowedOrigins = (env) => csv(env.ALLOWED_ORIGINS).map((o) => o.replace(/\/+$/, '')).filter((o) => o !== '*');
const isAdminEmail = (env, email) => csv(env.ADMIN_EMAILS).some((a) => a.toLowerCase() === String(email || '').toLowerCase());
const publicUser = (env, u) => ({ id: u.id, email: u.email, name: u.name, picture: u.picture, isAdmin: isAdminEmail(env, u.email) });
/** null = origin not allowed; {} = no Origin header (non-browser); otherwise the CORS headers to send. Never "*". */
function corsFor(env, origin) {
  if (!origin) return {};
  if (!allowedOrigins(env).includes(origin)) return null;
  return {
    'Access-Control-Allow-Origin': origin, Vary: 'Origin', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS',
    'Access-Control-Allow-Headers': 'Authorization, Content-Type', 'Access-Control-Max-Age': '86400',
  };
}

/* ------------------------------------------------------------------ D1 helpers */
const stmt = (db, sql, ...a) => db.prepare(sql).bind(...a);
const one = (db, sql, ...a) => stmt(db, sql, ...a).first();
const many = async (db, sql, ...a) => (await stmt(db, sql, ...a).all()).results || [];
const exec = (db, sql, ...a) => stmt(db, sql, ...a).run();
const auditStmt = (c, action, entity = '', id = '', detail = '') =>
  stmt(c.db, SQL.auditAdd, nowS(c.now), c.user ? c.user.email : '-', action, entity, String(id), String(typeof detail === 'string' ? detail : JSON.stringify(detail)).slice(0, 500));

async function rateLimit(c, bucket, max, windowS, who) {
  const w = Math.floor(nowS(c.now) / windowS);
  const row = await one(c.db, SQL.rateHit, `${bucket}:${who}`, w, (w + 2) * windowS);
  if (Math.random() < 0.02) await exec(c.db, SQL.rateClean, nowS(c.now));
  if (row && row.n > max) throw new HttpError(429, 'rate_limited', 'יותר מדי בקשות, נסו שוב בעוד רגע');
}

/* ------------------------------------------------------------------ response helpers */
const BASE_HEADERS = { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'; frame-ancestors 'none'", 'Referrer-Policy': 'no-referrer' };
const jsonRes = (data, status = 200, extra = {}) => new Response(JSON.stringify(data), { status, headers: { ...BASE_HEADERS, ...extra } });
const errRes = (e, extra = {}) => jsonRes({ error: { code: e.code, message: e.message, ...(e.extra || {}) } }, e.status, extra);

async function readJson(req, max = MAX_BODY) {
  const ct = req.headers.get('content-type') || '';
  if (!/^application\/json\b/i.test(ct)) throw new HttpError(415, 'unsupported_media_type', 'נדרש JSON');
  if ((+req.headers.get('content-length') || 0) > max) throw new HttpError(413, 'too_large', 'הבקשה גדולה מדי');
  const text = await req.text();
  if (text.length > max) throw new HttpError(413, 'too_large', 'הבקשה גדולה מדי');
  let v;
  try { v = JSON.parse(text); } catch { throw bad('invalid_json', 'body'); }
  if (!isObj(v)) throw bad('invalid_body', 'body');
  return v;
}
const limitParam = (url, dflt = 100, max = 200) => { const n = parseInt(url.searchParams.get('limit'), 10); return Number.isInteger(n) ? Math.max(1, Math.min(max, n)) : dflt; };
const beforeParam = (url) => { const n = parseInt(url.searchParams.get('before'), 10); return Number.isInteger(n) && n > 0 ? n : Number.MAX_SAFE_INTEGER; };

/* ------------------------------------------------------------------ handlers: public */
function hHealth(c) {
  return { ok: true, version: VERSION, time: nowS(c.now), configured: { db: !!c.env.DB, google: !!c.env.GOOGLE_CLIENT_ID, secret: String(c.env.SESSION_SECRET || '').length >= 32, origins: allowedOrigins(c.env).length > 0, admins: csv(c.env.ADMIN_EMAILS).length > 0 } };
}

function overlayItems(rows, withMeta) {
  return rows.map((r) => {
    let data = {};
    try { data = JSON.parse(r.json); } catch { /* corrupt row: treat as empty */ }
    const it = { entity: r.entity, id: r.id, deleted: !!r.deleted, data };
    if (withMeta) it.updatedAt = r.updated_at;
    return it;
  });
}
let _overlayMem = null; // { at, body, etag }  (used when the Cache API is unavailable)
async function hOverlay(c) {
  const cacheKey = new Request(new URL('/api/overlay', c.url).href);
  const cache = typeof caches !== 'undefined' && caches.default ? caches.default : null;
  let body = null, etag = null;
  if (cache) { const hit = await cache.match(cacheKey); if (hit) { body = await hit.text(); etag = hit.headers.get('etag'); } }
  else if (_overlayMem && c.now - _overlayMem.at < 15e3) ({ body, etag } = _overlayMem);
  if (!body) {
    const rows = await many(c.db, SQL.ovAll);
    body = JSON.stringify({ version: 1, items: overlayItems(rows, false) });
    etag = '"' + (await sha1hex(body)).slice(0, 20) + '"';
    if (cache) c.ectx && c.ectx.waitUntil(cache.put(cacheKey, new Response(body, { headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'public, max-age=60', ETag: etag } })));
    else _overlayMem = { at: c.now, body, etag };
  }
  const h = { ETag: etag, 'Cache-Control': 'public, max-age=30, stale-while-revalidate=300' };
  if (c.req.headers.get('If-None-Match') === etag) return new Response(null, { status: 304, headers: h });
  return new Response(body, { status: 200, headers: { ...BASE_HEADERS, ...h } });
}
async function bustOverlay(c) {
  _overlayMem = null;
  try { if (typeof caches !== 'undefined' && caches.default) await caches.default.delete(new Request(new URL('/api/overlay', c.url).href)); } catch { /* best effort */ }
}

async function hAuthGoogle(c) {
  const credential = c.body.credential;
  if (typeof credential !== 'string' || credential.length < 20 || credential.length > 4096) throw bad('invalid_credential', 'credential');
  if (!c.env.GOOGLE_CLIENT_ID || String(c.env.SESSION_SECRET || '').length < 32) throw new HttpError(500, 'not_configured', 'השרת לא מוגדר');
  let claims;
  try { claims = await verifyGoogleIdToken(credential, { clientId: c.env.GOOGLE_CLIENT_ID, now: c.now, getJwks: (kid) => getGoogleJwks(kid, c.now) }); }
  catch { throw new HttpError(401, 'invalid_token', 'ההתחברות עם גוגל נכשלה'); }
  const picture = /^https:\/\/[^\s]{1,480}$/.test(claims.picture) ? claims.picture : '';
  const name = cleanStr(claims.name || '').slice(0, 100);
  const t = nowS(c.now);
  const user = await one(c.db, SQL.userUpsert, claims.sub, claims.email, name, picture, t, t);
  if (!user || user.banned) throw new HttpError(403, 'banned', 'החשבון חסום');
  const { token, expiresAt } = await signSession(c.env.SESSION_SECRET, user.id, user.session_version, c.now);
  return { token, expiresAt, user: publicUser(c.env, user) };
}

/* ------------------------------------------------------------------ handlers: user */
const hMe = (c) => ({ user: publicUser(c.env, c.user) });
async function hMeDelete(c) {
  if (c.body.confirm !== true) throw bad('missing_confirm', 'confirm');
  await c.db.batch([auditStmt(c, 'user.delete', 'user', c.user.id), stmt(c.db, SQL.userDelete, c.user.id)]);
  return { ok: true };
}
async function hLogout(c) { await exec(c.db, SQL.userBump, c.user.id); return { ok: true }; } // revokes every session of this user

async function loadFavs(c) { return (await many(c.db, SQL.favList, c.user.id)).map((r) => r.song_id); }
async function loadPlaylists(c) {
  const [pls, items] = await Promise.all([many(c.db, SQL.plList, c.user.id), many(c.db, SQL.plItems, c.user.id)]);
  const by = new Map(pls.map((p) => [p.id, { id: p.id, title: p.title, songIds: [], createdAt: p.created_at, updatedAt: p.updated_at }]));
  for (const it of items) { const p = by.get(it.pid); if (p) p.songIds.push(it.sid); }
  return [...by.values()];
}
async function loadHistory(c) { return (await many(c.db, SQL.histList, c.user.id)).map((r) => ({ songId: r.song_id, playedAt: r.played_at })); }
async function loadState(c) { const [favorites, playlists, history] = await Promise.all([loadFavs(c), loadPlaylists(c), loadHistory(c)]); return { favorites, playlists, history }; }

const hSyncGet = (c) => loadState(c);
async function hSyncPost(c) {
  const t = nowS(c.now), uid = c.user.id, b = c.body;
  const favs = vIdArr(b.favorites, 'favorites', LIM.favorites);   // newest first (client order)
  const hist = vIdArr(b.history, 'history', LIM.history);          // newest first
  const pls = b.playlists == null ? [] : b.playlists;
  if (!Array.isArray(pls) || pls.length > LIM.syncPlaylists) throw bad('invalid_playlists', 'playlists');
  const cleanPls = pls.map((p) => { if (!isObj(p)) throw bad('invalid_playlists', 'playlists'); return { title: vStr(p.title, 'title', { req: true, max: 120 }), songIds: vIdArr(p.songIds, 'songIds', LIM.playlistItems) }; });
  const stmts = [];
  // favorites: insert oldest first so the newest ends up first; respect the cap
  const room = LIM.favorites - (await one(c.db, SQL.favCount, uid)).n;
  const favNew = favs.slice().reverse();
  if (favNew.length && room > 0) stmts.push(stmt(c.db, SQL.favMerge, uid, t, JSON.stringify(favNew.slice(-room))));
  // history: only when the server has none yet
  if (hist.length && (await one(c.db, SQL.histCount, uid)).n === 0) stmts.push(stmt(c.db, SQL.histMerge, uid, t, JSON.stringify(hist.slice().reverse())));
  // playlists: same title => merge items into the existing one, otherwise create
  if (cleanPls.length) {
    const existing = await loadPlaylists(c);
    const maxPos = new Map((await many(c.db, SQL.plMaxPos, uid)).map((r) => [r.pid, r.m]));
    let count = existing.length;
    const create = [];
    for (const p of cleanPls) {
      const ex = existing.find((e) => e.title === p.title);
      if (ex) stmts.push(stmt(c.db, SQL.pliInsertJson, ex.id, (maxPos.has(ex.id) ? maxPos.get(ex.id) : -1) + 1, JSON.stringify(p.songIds.filter((s) => !ex.songIds.includes(s)))));
      else if (count < LIM.playlists) { create.push({ id: 'p' + rand(10), title: p.title, songIds: p.songIds }); count++; }
    }
    if (create.length) {
      stmts.push(stmt(c.db, SQL.plBulkInsert, uid, t, t, JSON.stringify(create)));
      stmts.push(stmt(c.db, SQL.plBulkItems, JSON.stringify(create)));
    }
  }
  if (stmts.length) { stmts.push(stmt(c.db, SQL.histTrim, uid, uid)); await c.db.batch(stmts); }
  return loadState(c);
}

const hFavList = async (c) => ({ ids: await loadFavs(c) });
async function hFavPut(c) {
  const id = vId(c.params.id, 'songId');
  if ((await one(c.db, SQL.favCount, c.user.id)).n >= LIM.favorites) throw new HttpError(409, 'limit', 'הגעתם למגבלת המועדפים');
  await exec(c.db, SQL.favAdd, c.user.id, id, nowS(c.now));
  return { ok: true };
}
async function hFavDel(c) { await exec(c.db, SQL.favDel, c.user.id, vId(c.params.id, 'songId')); return { ok: true }; }

const hPlList = async (c) => ({ playlists: await loadPlaylists(c) });
async function ownPlaylist(c) {
  const id = c.params.id;
  if (typeof id !== 'string' || !/^p[a-z0-9]{4,20}$/.test(id)) throw new HttpError(404, 'not_found');
  const p = await one(c.db, SQL.plGet, id, c.user.id);
  if (!p) throw new HttpError(404, 'not_found');
  return p;
}
async function hPlCreate(c) {
  const title = vStr(c.body.title, 'title', { req: true, max: 120 });
  const songIds = vIdArr(c.body.songIds, 'songIds', LIM.playlistItems);
  if ((await one(c.db, SQL.plCount, c.user.id)).n >= LIM.playlists) throw new HttpError(409, 'limit', 'הגעתם למגבלת הפלייליסטים');
  const id = 'p' + rand(10), t = nowS(c.now);
  const st = [stmt(c.db, SQL.plInsert, id, c.user.id, title, t, t)];
  if (songIds.length) st.push(stmt(c.db, SQL.pliInsertJson, id, 0, JSON.stringify(songIds)));
  await c.db.batch(st);
  return { playlist: { id, title, songIds, createdAt: t, updatedAt: t } };
}
async function replaceItems(c, id, songIds) {
  await c.db.batch([stmt(c.db, SQL.pliClear, id), stmt(c.db, SQL.pliInsertJson, id, 0, JSON.stringify(songIds)), stmt(c.db, SQL.plTouch, nowS(c.now), id)]);
}
async function hPlPatch(c) {
  const p = await ownPlaylist(c);
  const has = (k) => c.body[k] !== undefined;
  if (has('title')) await exec(c.db, SQL.plRename, vStr(c.body.title, 'title', { req: true, max: 120 }), nowS(c.now), p.id, c.user.id);
  if (has('songIds')) await replaceItems(c, p.id, vIdArr(c.body.songIds, 'songIds', LIM.playlistItems));
  return { ok: true };
}
async function hPlOrder(c) { const p = await ownPlaylist(c); await replaceItems(c, p.id, vIdArr(c.body.songIds, 'songIds', LIM.playlistItems)); return { ok: true }; }
async function hPlDelete(c) { const p = await ownPlaylist(c); await exec(c.db, SQL.plDelete, p.id, c.user.id); return { ok: true }; }
async function hPlItemAdd(c) {
  const p = await ownPlaylist(c), songId = vId(c.body.songId, 'songId');
  const m = await one(c.db, SQL.pliMax, p.id);
  if (m.n >= LIM.playlistItems) throw new HttpError(409, 'limit', 'הפלייליסט מלא');
  await c.db.batch([stmt(c.db, SQL.pliInsert, p.id, songId, m.m + 1), stmt(c.db, SQL.plTouch, nowS(c.now), p.id)]);
  return { ok: true };
}
async function hPlItemDel(c) {
  const p = await ownPlaylist(c);
  await c.db.batch([stmt(c.db, SQL.pliDel, p.id, vId(c.params.song, 'songId')), stmt(c.db, SQL.plTouch, nowS(c.now), p.id)]);
  return { ok: true };
}

const hHistList = async (c) => ({ items: await loadHistory(c) });
async function hHistAdd(c) {
  const id = vId(c.body.songId, 'songId'), uid = c.user.id;
  await c.db.batch([stmt(c.db, SQL.histDelSong, uid, id), stmt(c.db, SQL.histAdd, uid, id, nowS(c.now)), stmt(c.db, SQL.histTrim, uid, uid)]);
  return { ok: true };
}
async function hHistClear(c) { await exec(c.db, SQL.histClear, c.user.id); return { ok: true }; }

async function hSugCreate(c) {
  const yt = parseYoutube(c.body.url != null ? c.body.url : c.body.youtubeId);
  if (!yt) throw bad('invalid_youtubeId', 'youtubeId');
  const title = vStr(c.body.title, 'title', { max: 200 }), artist = vStr(c.body.artist, 'artist', { max: 120 }), note = vStr(c.body.note, 'note', { max: 500, multi: true });
  if (await one(c.db, SQL.sugDup, c.user.id, yt)) return { ok: true, duplicate: true };
  if ((await one(c.db, SQL.sugPendingCount, c.user.id)).n >= LIM.pendingSug) throw new HttpError(409, 'limit', 'יש לכם יותר מדי הצעות ממתינות');
  const row = await one(c.db, SQL.sugInsert, c.user.id, yt, title, artist, note, nowS(c.now));
  return { ok: true, id: row.id };
}
async function hSugMine(c) { return { items: (await many(c.db, SQL.sugMine, c.user.id)).map((r) => ({ id: r.id, youtubeId: r.youtube_id, title: r.title, status: r.status, createdAt: r.created_at })) }; }
async function hReportCreate(c) {
  const songId = vId(c.body.songId, 'songId');
  const reason = vEnum(c.body.reason, 'reason', REPORT_REASONS, 'broken');
  const note = vStr(c.body.note, 'note', { max: 500, multi: true });
  const yt = c.body.youtubeId ? vYt(c.body.youtubeId) : '';
  if (await one(c.db, SQL.repDup, c.user.id, songId)) return { ok: true, duplicate: true };
  const row = await one(c.db, SQL.repInsert, c.user.id, songId, yt, reason, note, nowS(c.now));
  return { ok: true, id: row.id };
}

/* ------------------------------------------------------------------ handlers: admin */
async function hStats(c) {
  const [main, topFav, topRep] = await Promise.all([one(c.db, SQL.statsMain, nowS(c.now) - 7 * 86400), many(c.db, SQL.statsTopFav), many(c.db, SQL.statsTopRep)]);
  return { ...main, topFavorites: topFav.map((r) => ({ songId: r.song_id, n: r.n })), topReported: topRep.map((r) => ({ songId: r.song_id, n: r.n })) };
}
const mapSug = (r) => ({ id: r.id, youtubeId: r.youtube_id, title: r.title, artist: r.artist, note: r.note, status: r.status, createdAt: r.created_at, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, reviewNote: r.review_note, songId: r.song_id, email: r.email, name: r.name });
async function hSugList(c) {
  const status = vEnum(c.url.searchParams.get('status') || 'pending', 'status', ['pending', 'approved', 'rejected']);
  return { items: (await many(c.db, SQL.sugList, status, beforeParam(c.url), limitParam(c.url))).map(mapSug) };
}
async function hSugApprove(c) {
  const sid = parseInt(c.params.id, 10);
  const s = Number.isInteger(sid) ? await one(c.db, SQL.sugGet, sid) : null;
  if (!s) throw new HttpError(404, 'not_found');
  if (s.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'ההצעה כבר טופלה');
  const input = isObj(c.body.song) ? { youtubeId: s.youtube_id, title: s.title, ...c.body.song } : { youtubeId: s.youtube_id, title: s.title };
  const data = validateEntity('song', input);
  const id = c.body.song && c.body.song.id ? vId(c.body.song.id, 'id') : genId(ID_PREFIX.song);
  const dup = await one(c.db, SQL.ovYtDup, data.youtubeId, id);
  if (dup && c.body.force !== true) throw new HttpError(409, 'duplicate_youtube', 'השיר כבר קיים בקטלוג', { id: dup.id });
  if (await one(c.db, SQL.ovGet, 'song', id)) throw new HttpError(409, 'exists', 'מזהה כבר קיים');
  await c.db.batch([stmt(c.db, SQL.ovUpsert, 'song', id, JSON.stringify(data), 0, nowS(c.now), c.user.email),
    stmt(c.db, SQL.sugReview, 'approved', c.user.email, nowS(c.now), vStr(c.body.note, 'note', { max: 300 }), id, sid),
    auditStmt(c, 'suggestion.approve', 'song', id, { suggestion: sid, youtubeId: data.youtubeId })]);
  await bustOverlay(c);
  return { ok: true, item: { entity: 'song', id, data, deleted: false } };
}
async function hSugReject(c) {
  const sid = parseInt(c.params.id, 10);
  const s = Number.isInteger(sid) ? await one(c.db, SQL.sugGet, sid) : null;
  if (!s) throw new HttpError(404, 'not_found');
  if (s.status !== 'pending') throw new HttpError(409, 'already_reviewed', 'ההצעה כבר טופלה');
  await c.db.batch([stmt(c.db, SQL.sugReview, 'rejected', c.user.email, nowS(c.now), vStr(c.body.note, 'note', { max: 300 }), null, sid), auditStmt(c, 'suggestion.reject', 'suggestion', sid)]);
  return { ok: true };
}

const entityOf = (plural) => { const e = ENTITY_PLURAL[plural]; if (!e) throw new HttpError(404, 'not_found'); return e; };
async function checkSongDup(c, data, id, force) {
  if (!data.youtubeId) return;
  const dup = await one(c.db, SQL.ovYtDup, data.youtubeId, id);
  if (dup && force !== true) throw new HttpError(409, 'duplicate_youtube', 'סרטון זה כבר קיים בקטלוג', { id: dup.id });
}
async function hCatCreate(c) {
  const entity = entityOf(c.params.ent);
  const data = validateEntity(entity, c.body.data);
  const id = c.body.id ? vId(c.body.id, 'id') : genId(ID_PREFIX[entity]);
  if (await one(c.db, SQL.ovGet, entity, id)) throw new HttpError(409, 'exists', 'מזהה כבר קיים');
  if (entity === 'song') await checkSongDup(c, data, id, c.body.force);
  await c.db.batch([stmt(c.db, SQL.ovUpsert, entity, id, JSON.stringify(data), 0, nowS(c.now), c.user.email), auditStmt(c, entity + '.create', entity, id, data.title || data.name || '')]);
  await bustOverlay(c);
  return { item: { entity, id, data, deleted: false } };
}
async function hCatPut(c) {
  const entity = entityOf(c.params.ent), id = vId(c.params.id, 'id');
  const data = validateEntity(entity, c.body.data);
  if (entity === 'song') await checkSongDup(c, data, id, c.body.force);
  await c.db.batch([stmt(c.db, SQL.ovUpsert, entity, id, JSON.stringify(data), 0, nowS(c.now), c.user.email), auditStmt(c, entity + '.update', entity, id, data.title || data.name || '')]);
  await bustOverlay(c);
  return { item: { entity, id, data, deleted: false } };
}
/** partial update: merges validated keys over the existing override (or creates a partial override for a static item) */
async function hCatPatch(c) {
  const entity = entityOf(c.params.ent), id = vId(c.params.id, 'id');
  const part = validateEntity(entity, c.body.data, true);
  if (!Object.keys(part).length) throw bad('invalid_body', 'body');
  const row = await one(c.db, SQL.ovGet, entity, id);
  let cur = {};
  try { cur = row ? JSON.parse(row.json) : {}; } catch { cur = {}; }
  const data = { ...cur, ...part };
  if (entity === 'song' && part.youtubeId) await checkSongDup(c, data, id, c.body.force);
  await c.db.batch([stmt(c.db, SQL.ovUpsert, entity, id, JSON.stringify(data), 0, nowS(c.now), c.user.email), auditStmt(c, entity + '.patch', entity, id, Object.keys(part).join(','))]);
  await bustOverlay(c);
  return { item: { entity, id, data, deleted: false } };
}
/** DELETE ?mode=tombstone (default: hides a static item everywhere) | revert (drops the override row: removes an overlay-only item / restores a static one) */
async function hCatDelete(c) {
  const entity = entityOf(c.params.ent), id = vId(c.params.id, 'id');
  const mode = c.url.searchParams.get('mode') === 'revert' ? 'revert' : 'tombstone';
  if (mode === 'revert') {
    await c.db.batch([stmt(c.db, SQL.ovDelete, entity, id), auditStmt(c, entity + '.revert', entity, id)]);
  } else {
    const row = await one(c.db, SQL.ovGet, entity, id);
    await c.db.batch([stmt(c.db, SQL.ovUpsert, entity, id, row ? row.json : '{}', 1, nowS(c.now), c.user.email), auditStmt(c, entity + '.delete', entity, id)]);
  }
  await bustOverlay(c);
  return { ok: true, mode };
}
async function hCatRestore(c) {
  const entity = entityOf(c.params.ent), id = vId(c.params.id, 'id');
  const row = await one(c.db, SQL.ovGet, entity, id);
  if (!row) throw new HttpError(404, 'not_found');
  const st = row.json === '{}' ? stmt(c.db, SQL.ovDelete, entity, id) : stmt(c.db, SQL.ovUpsert, entity, id, row.json, 0, nowS(c.now), c.user.email);
  await c.db.batch([st, auditStmt(c, entity + '.restore', entity, id)]);
  await bustOverlay(c);
  return { ok: true };
}

async function hBulk(c) {
  const items = c.body.items;
  if (!Array.isArray(items) || !items.length || items.length > LIM.bulk) throw bad('invalid_items', 'items');
  const d = isObj(c.body.defaults) ? c.body.defaults : {};
  const base = validateEntity('song', { title: 'x', youtubeId: 'AAAAAAAAAAA', artistIds: d.artistIds, categories: d.categories, occasions: d.occasions, kind: d.kind, albumId: d.albumId, year: d.year });
  const known = new Set((await many(c.db, SQL.ovYtAll)).map((r) => r.yt));
  const created = [], skipped = [], rows = [];
  for (const it of items) {
    const yt = parseYoutube(isObj(it) ? (it.url != null ? it.url : it.youtubeId) : it);
    if (!yt) { skipped.push({ input: String(isObj(it) ? it.url : it).slice(0, 60), reason: 'invalid' }); continue; }
    if (known.has(yt)) { skipped.push({ youtubeId: yt, reason: 'duplicate' }); continue; }
    known.add(yt);
    const title = isObj(it) ? vStr(it.title, 'title', { max: 200 }) : '';
    const song = { ...base, youtubeId: yt, title: title || 'שיר חדש', hidden: !title, addedAt: new Date(c.now).toISOString().slice(0, 10) };
    const id = genId(ID_PREFIX.song);
    rows.push({ id, data: song }); created.push({ id, youtubeId: yt, draft: !title });
  }
  if (rows.length) {
    await c.db.batch([stmt(c.db, SQL.ovBulkInsert, 'song', nowS(c.now), c.user.email, JSON.stringify(rows)), auditStmt(c, 'bulk.add', 'song', '', { count: rows.length })]);
    await bustOverlay(c);
  }
  return { created, skipped };
}

const mapRep = (r) => ({ id: r.id, songId: r.song_id, youtubeId: r.youtube_id, reason: r.reason, note: r.note, status: r.status, createdAt: r.created_at, reviewedBy: r.reviewed_by, reviewedAt: r.reviewed_at, email: r.email, name: r.name });
async function hRepList(c) {
  const status = vEnum(c.url.searchParams.get('status') || 'open', 'status', ['open', 'resolved', 'dismissed']);
  return { items: (await many(c.db, SQL.repList, status, beforeParam(c.url), limitParam(c.url))).map(mapRep) };
}
async function hRepReview(c) {
  const rid = parseInt(c.params.id, 10);
  const r = Number.isInteger(rid) ? await one(c.db, SQL.repGet, rid) : null;
  if (!r) throw new HttpError(404, 'not_found');
  if (r.status !== 'open') throw new HttpError(409, 'already_reviewed', 'הדיווח כבר טופל');
  const status = vEnum(c.body.status, 'status', ['resolved', 'dismissed']);
  const st = [stmt(c.db, SQL.repReview, status, c.user.email, nowS(c.now), rid), auditStmt(c, 'report.' + status, 'report', rid, { songId: r.song_id })];
  if (c.body.hide === true) {
    const row = await one(c.db, SQL.ovGet, 'song', r.song_id);
    let cur = {}; try { cur = row ? JSON.parse(row.json) : {}; } catch { cur = {}; }
    st.push(stmt(c.db, SQL.ovUpsert, 'song', r.song_id, JSON.stringify({ ...cur, hidden: true }), row ? row.deleted : 0, nowS(c.now), c.user.email));
    st.push(auditStmt(c, 'song.hide', 'song', r.song_id, 'from report ' + rid));
  }
  await c.db.batch(st);
  if (c.body.hide === true) await bustOverlay(c);
  return { ok: true };
}
async function hAuditList(c) { return { items: await many(c.db, SQL.auditList, beforeParam(c.url), limitParam(c.url, 100, 500)) }; }
async function hExport(c) {
  const items = overlayItems(await many(c.db, SQL.ovAll), true);
  return { version: 1, exportedAt: new Date(c.now).toISOString(), items };
}
async function hImport(c) {
  const items = c.body.items;
  if (!Array.isArray(items) || !items.length || items.length > LIM.importItems) throw bad('invalid_items', 'items');
  const rows = [], seen = new Set();
  for (const it of items) {
    if (!isObj(it) || typeof it.entity !== 'string' || !Object.prototype.hasOwnProperty.call(SPEC, it.entity)) throw bad('invalid_items', 'items');
    const entity = it.entity;
    const id = vId(it.id, 'id'), key = entity + ':' + id;
    if (seen.has(key)) throw bad('invalid_items', 'items');
    seen.add(key);
    const deleted = it.deleted === true;
    // a stored override may be a partial patch of a static item, so only validate the keys that are present
    const data = deleted && !isObj(it.data) ? {} : validateEntity(entity, it.data, true);
    rows.push({ entity, id, data, deleted: deleted ? 1 : 0 });
  }
  await c.db.batch([stmt(c.db, SQL.ovImport, nowS(c.now), c.user.email, JSON.stringify(rows)), auditStmt(c, 'overlay.import', '', '', { count: rows.length })]);
  await bustOverlay(c);
  return { ok: true, count: rows.length };
}

/* ------------------------------------------------------------------ routing */
const W = ['w', 90, 60];               // default write bucket: 90 writes / minute / user
const ROUTES = [
  // method, path, auth ('none'|'user'|'admin'), handler, options {body: 'json'|'big', rl: [bucket, max, windowSec, 'ip'|'user'] | false}
  ['GET', '/api/health', 'none', hHealth, { db: false }],
  ['GET', '/api/overlay', 'none', hOverlay],
  ['POST', '/api/auth/google', 'none', hAuthGoogle, { body: 'json', rl: ['auth', 20, 600, 'ip'] }],
  ['POST', '/api/auth/logout', 'user', hLogout],
  ['GET', '/api/me', 'user', hMe],
  ['DELETE', '/api/me', 'user', hMeDelete, { body: 'json' }],
  ['GET', '/api/sync', 'user', hSyncGet],
  ['POST', '/api/sync', 'user', hSyncPost, { body: 'json', rl: ['sync', 10, 600] }],
  ['GET', '/api/favorites', 'user', hFavList],
  ['PUT', '/api/favorites/:id', 'user', hFavPut],
  ['DELETE', '/api/favorites/:id', 'user', hFavDel],
  ['GET', '/api/playlists', 'user', hPlList],
  ['POST', '/api/playlists', 'user', hPlCreate, { body: 'json' }],
  ['PATCH', '/api/playlists/:id', 'user', hPlPatch, { body: 'json' }],
  ['PUT', '/api/playlists/:id/order', 'user', hPlOrder, { body: 'json' }],
  ['DELETE', '/api/playlists/:id', 'user', hPlDelete],
  ['POST', '/api/playlists/:id/items', 'user', hPlItemAdd, { body: 'json' }],
  ['DELETE', '/api/playlists/:id/items/:song', 'user', hPlItemDel],
  ['GET', '/api/history', 'user', hHistList],
  ['POST', '/api/history', 'user', hHistAdd, { body: 'json', rl: ['hist', 120, 60] }],
  ['DELETE', '/api/history', 'user', hHistClear],
  ['POST', '/api/suggestions', 'user', hSugCreate, { body: 'json', rl: ['sug', 10, 3600] }],
  ['GET', '/api/suggestions/mine', 'user', hSugMine],
  ['POST', '/api/reports', 'user', hReportCreate, { body: 'json', rl: ['rep', 20, 3600] }],
  ['GET', '/api/admin/stats', 'admin', hStats],
  ['GET', '/api/admin/suggestions', 'admin', hSugList],
  ['POST', '/api/admin/suggestions/:id/approve', 'admin', hSugApprove, { body: 'json' }],
  ['POST', '/api/admin/suggestions/:id/reject', 'admin', hSugReject, { body: 'json' }],
  ['POST', '/api/admin/catalog/:ent', 'admin', hCatCreate, { body: 'json' }],
  ['PUT', '/api/admin/catalog/:ent/:id', 'admin', hCatPut, { body: 'json' }],
  ['PATCH', '/api/admin/catalog/:ent/:id', 'admin', hCatPatch, { body: 'json' }],
  ['DELETE', '/api/admin/catalog/:ent/:id', 'admin', hCatDelete],
  ['POST', '/api/admin/catalog/:ent/:id/restore', 'admin', hCatRestore],
  ['POST', '/api/admin/bulk', 'admin', hBulk, { body: 'json' }],
  ['GET', '/api/admin/reports', 'admin', hRepList],
  ['POST', '/api/admin/reports/:id/review', 'admin', hRepReview, { body: 'json' }],
  ['GET', '/api/admin/audit', 'admin', hAuditList],
  ['GET', '/api/admin/export', 'admin', hExport],
  ['POST', '/api/admin/import', 'admin', hImport, { body: 'big' }],
].map(([method, path, auth, fn, opt]) => ({ method, path, auth, fn, opt: opt || {}, re: new RegExp('^' + path.replace(/:[a-z]+/g, '([^/]+)') + '$'), names: (path.match(/:[a-z]+/g) || []).map((s) => s.slice(1)) }));

function matchRoute(method, pathname) {
  let pathMatched = false;
  for (const r of ROUTES) {
    const m = r.re.exec(pathname);
    if (!m) continue;
    pathMatched = true;
    if (r.method !== method) continue;
    const params = {};
    try { r.names.forEach((n, i) => { params[n] = decodeURIComponent(m[i + 1]); }); } catch { return { error: new HttpError(400, 'bad_path') }; }
    return { route: r, params };
  }
  return { error: pathMatched ? new HttpError(405, 'method_not_allowed') : new HttpError(404, 'not_found') };
}

async function authenticate(c) {
  const m = /^Bearer ([A-Za-z0-9._-]{20,2048})$/.exec(c.req.headers.get('Authorization') || '');
  if (!m || String(c.env.SESSION_SECRET || '').length < 32) throw new HttpError(401, 'unauthorized', 'נדרשת התחברות');
  const p = await verifySession(c.env.SESSION_SECRET, m[1], c.now);
  if (!p) throw new HttpError(401, 'unauthorized', 'נדרשת התחברות');
  const u = await one(c.db, SQL.userById, p.uid);
  if (!u || u.session_version !== p.sv) throw new HttpError(401, 'unauthorized', 'ההתחברות פגה, יש להתחבר מחדש');
  if (u.banned) throw new HttpError(403, 'banned', 'החשבון חסום');
  return u;
}

async function dispatch(req, env, ectx) {
  const url = new URL(req.url);
  const { route, params, error } = matchRoute(req.method, url.pathname);
  if (error) throw error;
  if (route.opt.db !== false && !env.DB) throw new HttpError(500, 'not_configured', 'מסד הנתונים לא מחובר');
  const c = { req, env, ectx, url, params, db: env.DB, now: Date.now(), user: null, body: {}, ip: req.headers.get('CF-Connecting-IP') || 'local' };
  if (route.auth !== 'none') {
    c.user = await authenticate(c);
    if (route.auth === 'admin' && !isAdminEmail(env, c.user.email)) throw new HttpError(403, 'forbidden', 'אין הרשאה');
  }
  if (route.opt.body) c.body = await readJson(req, route.opt.body === 'big' ? MAX_IMPORT_BODY : MAX_BODY);
  const isWrite = req.method !== 'GET';
  let rl = route.opt.rl;
  if (rl === undefined && isWrite) rl = route.auth === 'admin' ? ['adm', 300, 60] : W;
  if (rl) await rateLimit(c, rl[0], rl[1], rl[2], rl[3] === 'ip' || !c.user ? 'ip' + c.ip : 'u' + c.user.id);
  return route.fn(c);
}

/** thin fetch adapter: CORS, routing, error mapping. Exported (via default) for the Workers runtime. */
async function handle(req, env, ectx) {
  const origin = req.headers.get('Origin');
  const cors = corsFor(env, origin);
  if (req.method === 'OPTIONS') {
    if (!cors) return new Response(null, { status: 403 });
    return new Response(null, { status: 204, headers: cors });
  }
  if (!cors) return errRes(new HttpError(403, 'origin_not_allowed', 'מקור לא מורשה')); // no ACAO header: the browser blocks it
  try {
    const out = await dispatch(req, env, ectx);
    if (out instanceof Response) { const h = new Headers(out.headers); for (const k in cors) h.set(k, cors[k]); return new Response(out.body, { status: out.status, headers: h }); }
    return jsonRes(out, 200, cors);
  } catch (e) {
    if (e instanceof HttpError) return errRes(e, cors);
    console.error('unhandled', e && e.stack || e);
    return errRes(new HttpError(500, 'server_error', 'שגיאת שרת'), cors);
  }
}

export default { fetch: (req, env, ectx) => handle(req, env, ectx) };

// Test hook: the browser test page (tools/test_backend.html) sets globalThis.__NIGUN_TEST = true BEFORE importing this file.
// Nothing is exported besides the default handler, and nothing is exposed in production.
if (globalThis.__NIGUN_TEST) {
  globalThis.__nigun = {
    SQL, SPEC, ROUTES, validateEntity, parseYoutube, verifyGoogleIdToken, signSession, verifySession, corsFor, cleanStr, b64uEnc, b64uDec, handle, isAdminEmail,
    setJwksProvider(fn) { _jwksProvider = fn; },
  };
}
