// Unit + integration tests. Runs the REAL worker/worker.js in the browser (WebCrypto) against SQLite through the mock's /__d1 shim.
globalThis.__NIGUN_TEST = true;
await import('../worker/worker.js');
const W = globalThis.__nigun;
const { mergeOverlay, parseYoutube: clientYt } = await import('../js/api.js');
const out = document.getElementById('out');
let pass = 0, fail = 0;
const T = (name, cond, info) => { cond ? pass++ : fail++; out.append(Object.assign(document.createElement('li'), { className: cond ? 'ok' : 'bad', textContent: (cond ? 'PASS ' : 'FAIL ') + name + (cond ? '' : ' :: ' + JSON.stringify(info)) })); };
const throws = async (fn) => { try { await fn(); return false; } catch { return true; } };

/* ---------- validators ---------- */
T('yt id plain', W.parseYoutube('DOlJ5w-GZxc') === 'DOlJ5w-GZxc');
for (const u of ['https://www.youtube.com/watch?v=DOlJ5w-GZxc&t=5', 'https://youtu.be/DOlJ5w-GZxc?si=x', 'https://music.youtube.com/watch?v=DOlJ5w-GZxc', 'https://www.youtube.com/shorts/DOlJ5w-GZxc', 'youtube.com/embed/DOlJ5w-GZxc'])
  T('yt url ' + u, W.parseYoutube(u) === 'DOlJ5w-GZxc' && clientYt(u) === 'DOlJ5w-GZxc');
for (const u of ['', 'abc', 'https://evil.com/watch?v=DOlJ5w-GZxc', 'https://youtube.com.evil.com/watch?v=DOlJ5w-GZxc', 'javascript:alert(1)', 'https://youtu.be/short'])
  T('yt reject ' + u, W.parseYoutube(u) === null && clientYt(u) === null);
T('cleanStr strips RLO/control', W.cleanStr('a\u202Eb\u0000c  d') === 'abc d');
const V = (e, d, p) => { try { return W.validateEntity(e, d, p); } catch (x) { return x; } };
T('song ok + defaults', (() => { const s = V('song', { title: ' שיר ', youtubeId: 'DOlJ5w-GZxc', evil: 1 }); return s.title === 'שיר' && s.kind === 'studio' && s.hidden === false && !('evil' in s); })());
T('song bad yt', V('song', { title: 'x', youtubeId: 'bad' }).status === 400);
T('song missing title', V('song', { youtubeId: 'DOlJ5w-GZxc' }).status === 400);
T('song title too long', V('song', { title: 'x'.repeat(201), youtubeId: 'DOlJ5w-GZxc' }).status === 400);
T('song bad kind', V('song', { title: 'x', youtubeId: 'DOlJ5w-GZxc', kind: 'rock' }).status === 400);
T('song year type', V('song', { title: 'x', youtubeId: 'DOlJ5w-GZxc', year: '2020' }).status === 400);
T('song artistIds bad id', V('song', { title: 'x', youtubeId: 'DOlJ5w-GZxc', artistIds: ['A B'] }).status === 400);
T('partial ok', JSON.stringify(V('song', { hidden: true }, true)) === '{"hidden":true}');
T('title html stays text', V('song', { title: '<img onerror=x>', youtubeId: 'DOlJ5w-GZxc' }).title === '<img onerror=x>');
T('unknown entity', V('zzz', {}).status === 404);
T('cors allowed', W.corsFor({ ALLOWED_ORIGINS: 'https://a.github.io, http://localhost:8080/' }, 'http://localhost:8080')['Access-Control-Allow-Origin'] === 'http://localhost:8080');
T('cors denied', W.corsFor({ ALLOWED_ORIGINS: 'https://a.github.io' }, 'https://evil.com') === null);
T('cors wildcard ignored', W.corsFor({ ALLOWED_ORIGINS: '*' }, 'https://evil.com') === null);
T('cors no origin', Object.keys(W.corsFor({ ALLOWED_ORIGINS: 'https://a' }, null)).length === 0);

/* ---------- Google ID token verification (generated test keypair) ---------- */
const enc = new TextEncoder();
const gen = () => crypto.subtle.generateKey({ name: 'RSASSA-PKCS1-v1_5', modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: 'SHA-256' }, true, ['sign', 'verify']);
const kp = await gen(), kp2 = await gen();
const jwk = { ...(await crypto.subtle.exportKey('jwk', kp.publicKey)), kid: 'k1', use: 'sig', alg: 'RS256' };
const CID = 'test-client.apps.googleusercontent.com', NOW = Date.now();
const b = (o) => W.b64uEnc(enc.encode(JSON.stringify(o)));
async function idToken(claims = {}, { key = kp.privateKey, header = { alg: 'RS256', kid: 'k1', typ: 'JWT' } } = {}) {
  const t = Math.floor(NOW / 1000);
  const p = { iss: 'https://accounts.google.com', aud: CID, sub: '1234', email: 'Admin@Example.test', email_verified: true, name: 'Test User', iat: t, exp: t + 3600, ...claims };
  const body = b(header) + '.' + b(p);
  return body + '.' + W.b64uEnc(new Uint8Array(await crypto.subtle.sign('RSASSA-PKCS1-v1_5', key, enc.encode(body))));
}
const verify = (tok, over = {}) => W.verifyGoogleIdToken(tok, { clientId: CID, now: NOW, getJwks: async () => [jwk], ...over });
T('jwt valid', (await verify(await idToken())).email === 'admin@example.test');
T('jwt iss bare form', !!(await verify(await idToken({ iss: 'accounts.google.com' }))));
T('jwt wrong aud', await throws(async () => verify(await idToken({ aud: 'other' }))));
T('jwt wrong iss', await throws(async () => verify(await idToken({ iss: 'https://evil.com' }))));
T('jwt expired', await throws(async () => verify(await idToken({ exp: Math.floor(NOW / 1000) - 5 }))));
T('jwt email unverified', await throws(async () => verify(await idToken({ email_verified: false }))));
T('jwt iat in future', await throws(async () => verify(await idToken({ iat: Math.floor(NOW / 1000) + 9999 }))));
T('jwt signed by other key', await throws(async () => verify(await idToken({}, { key: kp2.privateKey }))));
T('jwt tampered payload', await throws(async () => { const t = (await idToken()).split('.'); t[1] = b({ iss: 'https://accounts.google.com', aud: CID, sub: 'x', email: 'evil@x.com', email_verified: true, exp: 9999999999 }); return verify(t.join('.')); }));
T('jwt alg none', await throws(async () => verify(await idToken({}, { header: { alg: 'none', kid: 'k1' } }))));
T('jwt alg HS256', await throws(async () => verify(await idToken({}, { header: { alg: 'HS256', kid: 'k1' } }))));
T('jwt unknown kid', await throws(async () => verify(await idToken({}, { header: { alg: 'RS256', kid: 'zz' } }))));
T('jwt garbage', await throws(async () => verify('a.b.c')) && await throws(async () => verify('x')));

/* ---------- session tokens ---------- */
const SECRET = 'unit-test-secret-0123456789-abcdefghijklmnop';
const { token } = await W.signSession(SECRET, 7, 3, NOW);
T('session ok', (await W.verifySession(SECRET, token, NOW)).uid === 7);
T('session wrong secret', (await W.verifySession(SECRET + 'x', token, NOW)) === null);
T('session expired', (await W.verifySession(SECRET, token, NOW + 31 * 864e5)) === null);
T('session tampered', (await W.verifySession(SECRET, token.replace(/\.[^.]+\./, '.' + b({ uid: 1, sv: 3, exp: 9e9 }) + '.'), NOW)) === null);
T('session garbage', (await W.verifySession(SECRET, 'v1.a.b', NOW)) === null && (await W.verifySession(SECRET, '', NOW)) === null);

/* ---------- client overlay merge ---------- */
const base = { songs: [{ id: 'a', title: 'A', youtubeId: 'AAAAAAAAAAA' }, { id: 'b', title: 'B', youtubeId: 'BBBBBBBBBBB' }], artists: [{ id: 'x', name: 'X' }], albums: [], playlists: [{ id: 'p1', title: 'P', songIds: ['a', 'b'] }], categories: [{ id: 'c', name: 'C' }] };
const snap = JSON.stringify(base);
const m = mergeOverlay(base, [
  { entity: 'song', id: 'a', deleted: false, data: { hidden: true, featured: true } }, { entity: 'song', id: 'b', deleted: true, data: {} },
  { entity: 'song', id: 'n1', deleted: false, data: { title: 'New', youtubeId: 'CCCCCCCCCCC', artistIds: ['x'] } }, { entity: 'song', id: 'bad', deleted: false, data: { title: 'no yt' } },
  { entity: 'artist', id: 'y', deleted: false, data: { name: 'Y' } }, { entity: 'category', id: 'c', deleted: false, data: { hidden: true } }, { entity: 'nope', id: 'q', deleted: false, data: {} }]);
T('merge: base not mutated', JSON.stringify(base) === snap);
T('merge: patch static', m.songs[0].hidden === true && m.songs[0].featured === true && m.songs[0].title === 'A');
T('merge: tombstone removes + cleans playlist', !m.songs.some((s) => s.id === 'b') && JSON.stringify(m.playlists[0].songIds) === '["a"]');
T('merge: new valid added / invalid skipped', m.songs.some((s) => s.id === 'n1') && !m.songs.some((s) => s.id === 'bad') && m.artists.length === 2);
T('merge: empty/undefined input', mergeOverlay({}, null).songs.length === 0);

/* ---------- integration: real worker.js + SQLite via the mock's /__d1 shim ---------- */
const SHIM = 'http://localhost:8090/__d1';
const shim = async (path, body) => { const r = await fetch(SHIM + path, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); if (!r.ok) throw new Error('shim ' + r.status + ' ' + await r.text()); return r.json(); };
class Stmt { constructor(sql) { this.sql = sql; this.params = []; } bind(...p) { this.params = p; return this; }
  async all() { return shim('', { sql: this.sql, params: this.params }); } async run() { return this.all(); } async first() { return (await this.all()).results[0] ?? null; } }
const DB = { prepare: (sql) => new Stmt(sql), batch: (s) => shim('/batch', { stmts: s.map((x) => ({ sql: x.sql, params: x.params })) }) };
const ENV = { DB, GOOGLE_CLIENT_ID: CID, SESSION_SECRET: SECRET, ADMIN_EMAILS: 'admin@example.test', ALLOWED_ORIGINS: 'https://site.example,http://127.0.0.1:8090' };
W.setJwksProvider(async () => [jwk]);
const ORIGIN = 'http://127.0.0.1:8090';
async function call(method, path, { body, token, origin = ORIGIN, ct = 'application/json', hdr = {} } = {}) {
  const headers = { ...hdr }; if (origin) headers.origin = origin; if (token) headers.authorization = 'Bearer ' + token; if (body !== undefined) headers['content-type'] = ct;
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body);
  const req = { method, url: 'https://api.test' + path, headers: { get: (k) => headers[k.toLowerCase()] ?? null }, text: async () => text };
  const res = await W.handle(req, ENV, null);
  let data = null; try { data = JSON.parse(await res.text()); } catch { /* 204/304 */ }
  return { status: res.status, data, headers: res.headers };
}
await shim('/reset', {});
const login = async (email, sub) => call('POST', '/api/auth/google', { body: { credential: await idToken({ email, sub }) } });
let r = await call('GET', '/api/health'); T('health', r.status === 200 && r.data.configured.google && r.data.configured.secret, r.data);
r = await call('GET', '/api/health', { origin: 'https://evil.com' }); T('disallowed origin -> 403, no ACAO', r.status === 403 && !r.headers.get('access-control-allow-origin'));
r = await call('OPTIONS', '/api/me'); T('preflight 204 with ACAO', r.status === 204 && r.headers.get('access-control-allow-origin') === ORIGIN);
r = await call('GET', '/api/me'); T('me without token -> 401', r.status === 401);
r = await call('GET', '/api/me', { token: 'x'.repeat(40) }); T('me garbage token -> 401', r.status === 401);
r = await call('POST', '/api/auth/google', { body: { credential: 'nonsense.token.here-nonsense-12345' } }); T('bad google token -> 401', r.status === 401, r);
r = await login('admin@example.test', 'sub-admin'); T('google login admin', r.status === 200 && r.data.user.isAdmin && r.data.token, r); const A = r.data.token;
r = await login('bob@example.test', 'sub-bob'); T('google login user', r.status === 200 && !r.data.user.isAdmin); const U = r.data.token;
r = await call('GET', '/api/me', { token: U }); T('me', r.data.user.email === 'bob@example.test');
r = await call('GET', '/api/admin/stats', { token: U }); T('admin route forbidden for user', r.status === 403);
r = await call('GET', '/api/admin/stats', { token: A }); T('admin stats', r.status === 200 && r.data.users === 2, r.data);
r = await call('POST', '/api/playlists', { body: { title: 'x' }, token: U, ct: 'text/plain' }); T('content-type enforced', r.status === 415);
r = await call('POST', '/api/playlists', { body: '{bad', token: U }); T('invalid json -> 400', r.status === 400);
r = await call('POST', '/api/playlists', { body: 'x'.repeat(70000), token: U }); T('oversize body -> 413/400', r.status === 413 || r.status === 400);
for (const id of ['s-a', 's-b', 's-c']) await call('PUT', '/api/favorites/' + id, { token: U });
r = await call('GET', '/api/favorites', { token: U }); T('favorites newest first', JSON.stringify(r.data.ids) === '["s-c","s-b","s-a"]', r.data);
r = await call('PUT', '/api/favorites/BAD%20ID', { token: U }); T('favorite bad id', r.status === 400);
r = await call('POST', '/api/playlists', { body: { title: 'שבת', songIds: ['s-a', 's-b'] }, token: U }); const pid = r.data.playlist.id; T('playlist create', r.status === 200);
await call('POST', `/api/playlists/${pid}/items`, { body: { songId: 's-c' }, token: U });
await call('PUT', `/api/playlists/${pid}/order`, { body: { songIds: ['s-c', 's-a', 's-b'] }, token: U });
r = await call('GET', '/api/playlists', { token: U }); T('playlist items + reorder', JSON.stringify(r.data.playlists[0].songIds) === '["s-c","s-a","s-b"]', r.data);
r = await call('PATCH', '/api/playlists/' + pid, { body: { title: 'x' }, token: A }); T('playlist ownership enforced', r.status === 404);
r = await call('POST', '/api/sync', { body: { favorites: ['n-1', 's-a'], playlists: [{ title: 'שבת', songIds: ['s-z'] }, { title: 'חדש', songIds: ['q'] }], history: ['h1'] }, token: U });
T('sync merge', r.status === 200 && r.data.favorites[0] === 'n-1' && r.data.playlists.length === 2 && r.data.playlists[0].songIds.includes('s-z'), r.data);
r = await call('POST', '/api/suggestions', { body: { url: 'https://youtu.be/DOlJ5w-GZxc', title: 'שיר', artist: 'זמר' }, token: U }); const sid = r.data.id; T('suggestion create', r.status === 200 && sid);
r = await call('POST', '/api/suggestions', { body: { url: 'nope' }, token: U }); T('suggestion bad url', r.status === 400);
r = await call('POST', '/api/admin/suggestions/' + sid + '/approve', { body: { song: { title: 'שיר', artistIds: ['fried'] } }, token: U }); T('approve forbidden for user', r.status === 403);
r = await call('POST', '/api/admin/suggestions/' + sid + '/approve', { body: { song: { title: 'שיר', artistIds: ['fried'] } }, token: A }); const songId = r.data.item.id; T('approve', r.status === 200 && r.data.item.data.youtubeId === 'DOlJ5w-GZxc', r);
r = await call('POST', '/api/admin/suggestions/' + sid + '/approve', { body: {}, token: A }); T('approve twice -> 409', r.status === 409);
r = await call('GET', '/api/overlay', { origin: ORIGIN }); const etag = r.headers.get('etag'); T('overlay public + etag', r.status === 200 && r.data.items[0].id === songId && etag, r);
r = await call('GET', '/api/overlay', { hdr: { 'if-none-match': etag } }); T('overlay 304', r.status === 304);
r = await call('POST', '/api/reports', { body: { songId, reason: 'broken' }, token: U }); const rid = r.data.id; T('report', r.status === 200);
r = await call('POST', `/api/admin/reports/${rid}/review`, { body: { status: 'resolved', hide: true }, token: A }); T('report review+hide', r.status === 200);
r = await call('GET', '/api/overlay'); T('hidden via overlay', r.data.items.find((i) => i.id === songId).data.hidden === true);
r = await call('PATCH', '/api/admin/catalog/songs/fried-mameh', { body: { data: { featured: true, evil: 1 } }, token: A }); T('patch static (unknown keys dropped)', r.status === 200 && JSON.stringify(r.data.item.data) === '{"featured":true}', r.data);
r = await call('DELETE', '/api/admin/catalog/songs/fried-mameh', { token: A }); T('tombstone', r.status === 200);
r = await call('POST', '/api/admin/catalog/songs/fried-mameh/restore', { token: A }); T('restore', r.status === 200);
r = await call('POST', '/api/admin/catalog/songs', { body: { data: { title: 'כפול', youtubeId: 'DOlJ5w-GZxc' } }, token: A }); T('duplicate youtube -> 409', r.status === 409 && r.data.error.id === songId);
r = await call('POST', '/api/admin/bulk', { body: { items: ['https://youtu.be/AAAAAAAAAAA', { url: 'CCCCCCCCCCC', title: 'עם כותרת' }, 'junk', 'DOlJ5w-GZxc'], defaults: { categories: ['chassidic'] } }, token: A }); T('bulk', r.status === 200 && r.data.created.length === 2 && r.data.skipped.length === 2, r.data);
r = await call('GET', '/api/admin/export', { token: A }); const items = r.data.items; T('export', r.status === 200 && items.length >= 4);
r = await call('POST', '/api/admin/import', { body: { items: [{ entity: 'song', id: 'imp-1', data: { title: 'יבוא', youtubeId: 'DDDDDDDDDDD' } }, { entity: 'artist', id: 'zz', deleted: true }] }, token: A }); T('import', r.status === 200 && r.data.count === 2, r);
r = await call('POST', '/api/admin/import', { body: { items: [{ entity: 'nope', id: 'a' }] }, token: A }); T('import rejects bad entity', r.status === 400);
r = await call('GET', '/api/admin/audit', { token: A }); T('audit log', r.status === 200 && r.data.items.length > 5 && r.data.items[0].actor === 'admin@example.test');
r = await call('POST', '/api/history', { body: { songId: 's-a' }, token: U }); await call('POST', '/api/history', { body: { songId: 's-b' }, token: U }); await call('POST', '/api/history', { body: { songId: 's-a' }, token: U });
r = await call('GET', '/api/history', { token: U }); T('history dedupe newest first', JSON.stringify(r.data.items.map((x) => x.songId)) === '["s-a","s-b","h1"]', r.data);
r = await call('POST', '/api/auth/logout', { token: U }); T('logout', r.status === 200);
r = await call('GET', '/api/me', { token: U }); T('session revoked after logout', r.status === 401);
r = await call('GET', '/api/nope', { token: A }); T('unknown route 404', r.status === 404);
r = await call('DELETE', '/api/overlay'); T('wrong method 405', r.status === 405);
// rate limit: the auth bucket allows 20 / 10 min / IP
let last; for (let i = 0; i < 22; i++) last = await call('POST', '/api/auth/google', { body: { credential: 'nonsense.token.here-nonsense-12345' } });
T('rate limit -> 429', last.status === 429, last.status);
await shim('/reset', {});
document.getElementById('sum').textContent = `PASS ${pass} / FAIL ${fail}`;
document.title = `backend tests: ${fail ? 'FAIL' : 'PASS'} ${pass}/${pass + fail}`;
