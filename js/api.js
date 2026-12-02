// Optional backend client (Cloudflare Worker + D1). Entry point: mountBackend(ctx), called by main.js.
// Does NOTHING unless config.apiBase AND config.googleClientId are set, so the site stays a pure static site.
import * as S from './store.js';
import * as Auth from './auth.js';
import { h, $ } from './util/dom.js';
import { dialog, confirmBox, field, textInput, select, msgLine, setMsg, errText, fmtDate } from './ui/admin/ui.js';

/* ------------------------------------------------------------------ http */
export class ApiError extends Error {
  constructor(status, code, message, info) { super(message); this.status = status; this.code = code; this.info = info || {}; }
}
let cfg = { apiBase: '', googleClientId: '' };
const root = () => String(cfg.apiBase || '').replace(/\/+$/, '').replace(/\/api$/, '') + '/api';

/** JSON request to the Worker. Bearer token only (no cookies). Throws ApiError (status 0 = network). */
export async function request(method, path, { body, auth = true, cache = 'no-store' } = {}) {
  const headers = {};
  const token = Auth.getToken();
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  if (auth && token) headers.Authorization = 'Bearer ' + token;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 15000);
  let res;
  try {
    res = await fetch(root() + path, { method, headers, body: body !== undefined ? JSON.stringify(body) : undefined, signal: ctrl.signal, cache, credentials: 'omit', mode: 'cors' });
  } catch { throw new ApiError(0, 'network', 'אין חיבור לשרת'); } finally { clearTimeout(timer); }
  let data = null;
  try { data = await res.json(); } catch { /* empty body */ }
  if (!res.ok) {
    if (res.status === 401 && auth && token) Auth.clearSession();
    const e = data && data.error ? data.error : {};
    throw new ApiError(res.status, e.code || 'error', e.message || 'שגיאה', e);
  }
  return data;
}
export const get = (p, o) => request('GET', p, o);
export const post = (p, body, o) => request('POST', p, { ...o, body: body || {} });

/** Same parsing rules as the Worker: bare id or any common YouTube URL. */
export function parseYoutube(s) {
  if (typeof s !== 'string') return null;
  s = s.trim();
  if (/^[A-Za-z0-9_-]{11}$/.test(s)) return s;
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
  return id && /^[A-Za-z0-9_-]{11}$/.test(id) ? id : null;
}

/* ------------------------------------------------------------------ overlay merge (pure, exported for tests) */
const LISTS = { song: 'songs', artist: 'artists', album: 'albums', playlist: 'playlists', category: 'categories' };
const NEW_OK = {
  song: (d) => d.title && /^[A-Za-z0-9_-]{11}$/.test(d.youtubeId || ''), artist: (d) => d.name, album: (d) => d.title, playlist: (d) => d.title, category: (d) => d.name,
};
/** base = parsed data/catalog.json, items = [{entity,id,deleted,data}]. Returns a NEW catalog (never mutates base); hidden items are kept (flagged). */
export function mergeOverlay(base, items) {
  const out = JSON.parse(JSON.stringify(base || {}));
  for (const k of Object.values(LISTS)) if (!Array.isArray(out[k])) out[k] = [];
  const idx = {};
  for (const [e, k] of Object.entries(LISTS)) idx[e] = new Map(out[k].map((x) => [x.id, x]));
  const dead = { song: new Set(), artist: new Set(), album: new Set(), playlist: new Set(), category: new Set() };
  for (const it of items || []) {
    const m = idx[it.entity];
    if (!m || !it.id) continue;
    if (it.deleted) { if (m.has(it.id)) dead[it.entity].add(it.id); continue; }
    const data = it.data && typeof it.data === 'object' ? it.data : {};
    const cur = m.get(it.id);
    if (cur) Object.assign(cur, data);
    else if (NEW_OK[it.entity](data)) {
      const nx = { id: it.id, ...data };
      if (it.entity === 'song') { nx.addedAt = nx.addedAt || ''; nx.credits = nx.credits || {}; }
      out[LISTS[it.entity]].push(nx); m.set(it.id, nx);
    }
  }
  for (const [e, ids] of Object.entries(dead)) if (ids.size) out[LISTS[e]] = out[LISTS[e]].filter((x) => !ids.has(x.id));
  if (dead.song.size) for (const p of out.playlists) if (Array.isArray(p.songIds)) p.songIds = p.songIds.filter((s) => !dead.song.has(s));
  return out;
}

/* ------------------------------------------------------------------ state */
const st = { ctx: null, base: null, items: new Map(), merged: null, health: null, mounted: false, applied: '' };
export const getState = () => st;
export const itemKey = (e, id) => e + ':' + id;
const SINGULAR = { songs: 'song', artists: 'artist', albums: 'album', playlists: 'playlist', categories: 'category' };
export const singular = (plural) => SINGULAR[plural];

function rebuild(refresh = true) {
  const { ctx } = st;
  const items = [...st.items.values()];
  const sig = JSON.stringify(items);
  st.merged = mergeOverlay(st.base, items);
  if (sig === st.applied) return false;
  st.applied = sig;
  ctx.C.raw = { ...st.merged, categories: st.merged.categories.filter((c) => !c.hidden) };
  ctx.build();
  try { ctx.buildIndex(); } catch (e) { console.warn(e); }
  if (refresh && !location.hash.startsWith('#/admin')) try { ctx.refresh(); } catch { /* router not ready; admin views redraw themselves */ }
  return true;
}
/** Apply a result item locally right after an admin write (no need to re-download the overlay). */
const persist = () => S.set('overlay', { items: [...st.items.values()] }, true);
export function applyItem(item) { st.items.set(itemKey(item.entity, item.id), item); persist(); return rebuild(); }
export function removeItem(entity, id) { st.items.delete(itemKey(entity, id)); persist(); return rebuild(); }

async function loadOverlay() {
  const cached = S.get('overlay', null);
  if (cached && Array.isArray(cached.items)) { st.items = new Map(cached.items.map((i) => [itemKey(i.entity, i.id), i])); rebuild(false); }
  try {
    const r = await get('/overlay', { auth: false, cache: 'no-cache' });
    if (r && Array.isArray(r.items)) {
      st.items = new Map(r.items.map((i) => [itemKey(i.entity, i.id), i]));
      S.set('overlay', { items: r.items }, true);
      rebuild(true);
    }
  } catch (e) { console.info('overlay unavailable', e.message); }
}
export async function reloadOverlay() { const r = await get('/overlay', { auth: false, cache: 'reload' }); st.items = new Map(r.items.map((i) => [itemKey(i.entity, i.id), i])); S.set('overlay', { items: r.items }, true); rebuild(true); }

/* ------------------------------------------------------------------ sync (favorites / playlists / history) */
const sync = { ready: false, applying: false, favs: new Set(), pls: new Map(), hist: null, q: Promise.resolve(), timer: 0, status: 'idle', last: 0 };
const OK_ID = /^[a-z0-9][a-z0-9-]{0,63}$/;
const cleanIds = (a, max) => [...new Set((a || []).filter((x) => typeof x === 'string' && OK_ID.test(x)))].slice(0, max);
const enqueue = (fn) => { sync.q = sync.q.then(fn).catch((e) => { setStatus('err'); console.warn('sync', e && e.message); }); return sync.q; };
const transient = (e) => !(e instanceof ApiError) || e.status === 0 || e.status >= 500 || e.status === 429;

function setStatus(s) { sync.status = s; const d = $('.sync-dot'); if (d) d.className = 'sync-dot' + (s === 'busy' ? ' busy' : s === 'err' ? ' err' : ''); }

function applyState(state) {
  sync.applying = true;
  try {
    S.set('favs', state.favorites);
    S.set('pls', state.playlists.map((p) => ({ id: p.id, title: p.title, songIds: p.songIds, created: p.createdAt * 1000 })));
    S.set('hist', state.history.map((x) => x.songId));
  } finally { sync.applying = false; }
  sync.favs = new Set(state.favorites);
  sync.pls = new Map(state.playlists.map((p) => [p.id, { title: p.title, songIds: p.songIds.slice() }]));
  sync.hist = state.history.length ? state.history[0].songId : null;
}

async function initialSync() {
  const u = Auth.getUser();
  if (!u) return;
  sync.ready = false; setStatus('busy');
  const flag = 'synced:' + u.id;
  let state;
  if (!S.get(flag, false)) {
    const local = S.pls();
    state = await post('/sync', { favorites: cleanIds(S.favs(), 2000), history: cleanIds(S.get('hist', []), 200),
      playlists: local.slice(0, 20).map((p) => ({ title: p.title, songIds: cleanIds(p.songIds, 500) })) });
    for (const p of local.slice(20, 50)) { try { await post('/playlists', { title: p.title, songIds: cleanIds(p.songIds, 500) }); } catch { /* skip */ } }
    if (local.length > 20) state = await get('/sync');
    S.set(flag, true, true);
  } else state = await get('/sync');
  applyState(state);
  sync.ready = true; sync.last = Date.now(); setStatus('ok');
}

function onFavs() {
  const cur = new Set(S.favs());
  const add = [...cur].filter((x) => !sync.favs.has(x) && OK_ID.test(x)), del = [...sync.favs].filter((x) => !cur.has(x));
  if (!add.length && !del.length) return;
  enqueue(async () => {
    setStatus('busy');
    for (const id of add.reverse()) { try { await request('PUT', '/favorites/' + encodeURIComponent(id)); sync.favs.add(id); } catch (e) { if (transient(e)) throw e; sync.favs.add(id); } }
    for (const id of del) { try { await request('DELETE', '/favorites/' + encodeURIComponent(id)); sync.favs.delete(id); } catch (e) { if (transient(e)) throw e; sync.favs.delete(id); } }
    setStatus('ok');
  });
}

async function reconcilePlaylists() {
  setStatus('busy');
  const seen = new Set();
  for (const p of S.pls()) {
    const ids = cleanIds(p.songIds, 500), title = String(p.title || '').slice(0, 120) || 'פלייליסט';
    const srv = sync.pls.get(p.id);
    if (!srv) {
      let r;
      try { r = await post('/playlists', { title, songIds: ids }); } catch (e) { if (transient(e)) throw e; continue; }
      const np = r.playlist;
      sync.applying = true;
      try { S.set('pls', S.pls().map((x) => (x.id === p.id ? { ...x, id: np.id } : x))); } finally { sync.applying = false; }
      sync.pls.set(np.id, { title: np.title, songIds: np.songIds.slice() });
      seen.add(np.id);
      if (location.hash.includes(p.id)) { try { st.ctx.navigate(location.hash.replace(p.id, np.id), true); } catch { /* ignore */ } }
      continue;
    }
    seen.add(p.id);
    try {
      if (srv.title !== title) { await request('PATCH', '/playlists/' + p.id, { body: { title } }); srv.title = title; }
      if (JSON.stringify(srv.songIds) !== JSON.stringify(ids)) { await request('PUT', '/playlists/' + p.id + '/order', { body: { songIds: ids } }); srv.songIds = ids; }
    } catch (e) { if (transient(e)) throw e; }
  }
  for (const id of [...sync.pls.keys()]) {
    if (seen.has(id)) continue;
    try { await request('DELETE', '/playlists/' + id); } catch (e) { if (transient(e)) throw e; }
    sync.pls.delete(id);
  }
  setStatus('ok');
}
function onPls() { clearTimeout(sync.timer); sync.timer = setTimeout(() => enqueue(reconcilePlaylists), 700); }
function onHist() {
  const head = S.get('hist', [])[0];
  if (!head || head === sync.hist || !OK_ID.test(head)) return;
  sync.hist = head;
  enqueue(async () => { try { await post('/history', { songId: head }); } catch (e) { if (transient(e)) throw e; } });
}
function startSync() {
  if (startSync.on) return;
  startSync.on = true;
  S.on((k) => {
    if (sync.applying || !sync.ready || !Auth.getToken()) return;
    if (k === 'favs') onFavs(); else if (k === 'pls') onPls(); else if (k === 'hist') onHist();
  });
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible' && sync.ready && Date.now() - sync.last > 5 * 60e3) {
      enqueue(async () => { applyState(await get('/sync')); sync.last = Date.now(); });
    }
  });
}

/* ------------------------------------------------------------------ account UI */
function navLink(label, to, on) {
  const nav = $('#nav');
  if (!nav) return;
  const ex = nav.querySelector(`a[href="${to}"]`);
  if (on && !ex) st.ctx.addNavLink(label, to, true);
  if (!on && ex) ex.remove();
}
function refreshNav() {
  navLink('הצעת שיר', '#/suggest', !!Auth.getUser());
  navLink('ניהול', '#/admin', Auth.isAdmin());
}

async function afterLogin(r, closeDlg) {
  Auth.setSession({ token: r.token, expiresAt: r.expiresAt, user: r.user });
  if (closeDlg) closeDlg();
  st.ctx.toast('שלום ' + (r.user.name || r.user.email));
  refreshNav();
  try { await initialSync(); } catch (e) { setStatus('err'); st.ctx.toast('הסנכרון נכשל: ' + errText(e)); }
}

export function openLogin(reason) {
  const slot = h('div', { class: 'gsi-slot' }), msg = msgLine();
  let dlgEl = null;
  const body = h('div', {}, h('p', {}, reason || 'התחברו עם חשבון גוגל כדי לשמור מועדפים ופלייליסטים בכל המכשירים, להציע שירים ולדווח על תקלות.'), slot, msg,
    h('p', { class: 'muted' }, 'האתר מקבל רק את שמכם, כתובת הדוא"ל והתמונה מגוגל, ולא סיסמה. כל התכונות הבסיסיות עובדות גם בלי התחברות.'));
  if (st.health && st.health.devLogin) {
    const em = textInput('', { placeholder: 'dev@example.test', type: 'text' });
    body.append(h('div', { class: 'dev-login' }, h('h3', {}, 'מצב פיתוח (שרת מדומה בלבד)'), field('דוא"ל', em),
      h('button', { type: 'button', class: 'btn sm', onclick: async () => {
        try { await afterLogin(await post('/dev/login', { email: em.value, name: em.value.split('@')[0] }, { auth: false }), () => dlgEl && dlgEl.close('ok')); } catch (e) { setMsg(msg, errText(e), 'err'); }
      } }, 'התחברות פיתוח')));
  }
  return dialog({ title: 'התחברות', body, actions: [{ label: 'סגור', value: '' }], onOpen: (d) => {
    dlgEl = d;
    Auth.renderGoogleButton(slot, cfg.googleClientId, async (credential) => {
      setMsg(msg, 'מתחבר…');
      try { await afterLogin(await post('/auth/google', { credential }, { auth: false }), () => d.close('ok')); } catch (e) { setMsg(msg, errText(e), 'err'); }
    }).catch(() => setMsg(msg, 'לא ניתן לטעון את ההתחברות של גוגל (חוסם פרסומות או אין חיבור?)', 'err'));
  } });
}

async function logout(all) {
  try { if (all) await post('/auth/logout'); } catch { /* token may already be invalid */ }
  Auth.clearSession(); sync.ready = false;
  refreshNav(); st.ctx.toast(all ? 'נותקתם מכל המכשירים' : 'התנתקתם');
  if (/^#\/(admin|suggest)/.test(location.hash)) st.ctx.refresh();
}

function drawAccount() {
  const box = $('.acct'); if (!box) return;
  const u = Auth.getUser();
  box.replaceChildren();
  if (!u) { box.append(h('button', { type: 'button', class: 'btn sm', onclick: () => openLogin() }, 'התחברות')); return; }
  const initial = (u.name || u.email || '?').trim()[0].toUpperCase();
  const btn = h('button', { type: 'button', class: 'avatar-btn', 'aria-label': 'החשבון של ' + (u.name || u.email), 'aria-haspopup': 'menu', onclick: () => {
    const info = h('div', { class: 'acct-info' }, h('strong', {}, u.name || u.email), h('span', { class: 'muted' }, u.email));
    const items = [
      { label: 'הצעת שיר', icon: 'plus', href: '#/suggest' },
      u.isAdmin && { label: 'ניהול האתר', icon: 'list', href: '#/admin' },
      { label: 'התנתקות', icon: 'x', fn: () => logout(false) },
      { label: 'התנתקות מכל המכשירים', icon: 'x', fn: () => logout(true) },
      { label: 'מחיקת החשבון והנתונים שלי', icon: 'trash', fn: deleteAccount },
    ];
    st.ctx.common.openMenu(btn, items);
    const m = document.querySelector('.menu'); if (m) m.prepend(info);
  } });
  if (u.picture && /^https:\/\/[a-z0-9.-]*googleusercontent\.com\//i.test(u.picture)) btn.append(h('img', { src: u.picture, alt: '', referrerpolicy: 'no-referrer', onerror: (e) => e.target.remove() }));
  else btn.append(initial);
  box.append(btn, h('span', { class: 'sync-dot', title: 'סנכרון', role: 'img', 'aria-label': 'מצב סנכרון' }));
  setStatus(sync.status);
}

async function deleteAccount() {
  if (!(await confirmBox('למחוק את החשבון ואת כל הנתונים השמורים בשרת (מועדפים, פלייליסטים, היסטוריה, הצעות)? הנתונים המקומיים בדפדפן יישארו. אי אפשר לבטל.', 'מחק', true))) return;
  try { await request('DELETE', '/me', { body: { confirm: true } }); S.set('synced:' + Auth.getUser().id, false, true); Auth.clearSession(); sync.ready = false; refreshNav(); st.ctx.toast('החשבון נמחק'); } catch (e) { st.ctx.toast(errText(e)); }
}

/* ------------------------------------------------------------------ user features: suggest + report */
const REASONS = [['broken', 'הסרטון לא מתנגן / הוסר'], ['wrong', 'השיר או הפרטים לא נכונים'], ['duplicate', 'כפילות'], ['inappropriate', 'תוכן לא מתאים'], ['other', 'אחר']];
const STATUS_HE = { pending: 'ממתין', approved: 'אושר', rejected: 'נדחה' };

export async function reportDialog(song) {
  if (!Auth.getUser()) { await openLogin('כדי לדווח על תקלה יש להתחבר (כדי למנוע הצפות).'); if (!Auth.getUser()) return; }
  const reason = select(REASONS, 'broken'), note = h('textarea', { maxlength: 500, rows: 3 }), msg = msgLine();
  const body = h('div', {}, h('p', { class: 'muted' }, song.title), field('מה הבעיה?', reason), field('פרטים (לא חובה)', note), msg);
  await dialog({ title: 'דיווח על בעיה', body, actions: [{ label: 'ביטול', value: '' }, { label: 'שליחה', value: 'ok', primary: true, fn: async () => {
    try { const r = await post('/reports', { songId: song.id, youtubeId: song.youtubeId, reason: reason.value, note: note.value }); st.ctx.toast(r.duplicate ? 'כבר דיווחתם על השיר הזה, תודה' : 'הדיווח נשלח, תודה!'); } catch (e) { setMsg(msg, errText(e), 'err'); return false; }
  } }] });
}

async function suggestView() {
  const el = h('div', { class: 'page-narrow' }, h('h1', {}, 'הצעת שיר'));
  const u = Auth.getUser();
  if (!u) {
    const slot = h('div', { class: 'gsi-slot' });
    el.append(h('p', {}, 'כדי להציע שיר יש להתחבר עם חשבון גוגל.'), slot);
    setTimeout(() => Auth.renderGoogleButton(slot, cfg.googleClientId, async (credential) => {
      try { await afterLogin(await post('/auth/google', { credential }, { auth: false })); st.ctx.refresh(); } catch (e) { st.ctx.toast(errText(e)); }
    }).catch(() => {}), 50);
    return { title: 'הצעת שיר', el };
  }
  const url = textInput('', { placeholder: 'https://www.youtube.com/watch?v=…', dir: 'ltr', maxlength: 300 });
  const title = textInput('', { placeholder: 'שם השיר' }), artist = textInput('', { placeholder: 'שם הזמר' });
  const note = h('textarea', { maxlength: 500, rows: 3, placeholder: 'הערות למנהל (לא חובה)' }), msg = msgLine();
  const mine = h('ul', { class: 'sug-list', 'aria-label': 'ההצעות שלי' });
  const drawMine = async () => {
    try {
      const r = await get('/suggestions/mine');
      mine.replaceChildren(...r.items.map((i) => h('li', {}, h('span', {}, i.title || i.youtubeId), h('span', { class: 'tag ' + (i.status === 'approved' ? 'good' : i.status === 'rejected' ? 'bad' : 'warn') }, STATUS_HE[i.status] || i.status))));
    } catch { /* ignore */ }
  };
  const form = h('form', { novalidate: true, onsubmit: async (ev) => {
    ev.preventDefault();
    const id = parseYoutube(url.value);
    if (!id) return setMsg(msg, 'הדביקו קישור תקין מיוטיוב (או מזהה בן 11 תווים)', 'err');
    if (st.ctx.C.songs.some((s) => s.youtubeId === id)) return setMsg(msg, 'השיר הזה כבר קיים בקטלוג', 'err');
    setMsg(msg, 'שולח…');
    try { const r = await post('/suggestions', { url: url.value, title: title.value, artist: artist.value, note: note.value }); setMsg(msg, r.duplicate ? 'כבר שלחתם את ההצעה הזו, היא ממתינה לבדיקה' : 'תודה! ההצעה נשלחה לבדיקה', 'ok'); url.value = title.value = artist.value = note.value = ''; drawMine(); } catch (e) { setMsg(msg, errText(e), 'err'); }
  } }, field('קישור ליוטיוב', url), field('שם השיר', title), field('זמר', artist), field('הערה', note),
  h('button', { type: 'submit', class: 'btn primary' }, 'שליחת ההצעה'), msg);
  el.append(h('p', { class: 'muted' }, 'מצאתם שיר שחסר? הדביקו קישור והמנהל יבדוק ויוסיף אותו לקטלוג.'), form, h('h2', {}, 'ההצעות שלי'), mine);
  drawMine();
  return { title: 'הצעת שיר', el };
}

/* ------------------------------------------------------------------ admin route (lazy) */
let adminMod = null;
async function adminView(tab, q) {
  if (!Auth.isAdmin()) {
    const el = h('div', { class: 'empty' }, h('h1', {}, 'ניהול האתר'), h('p', {}, Auth.getUser() ? 'אין לחשבון הזה הרשאת ניהול.' : 'יש להתחבר עם חשבון מנהל.'),
      !Auth.getUser() && h('button', { type: 'button', class: 'btn primary', onclick: () => openLogin().then(() => st.ctx.refresh()) }, 'התחברות'));
    return { title: 'ניהול', el };
  }
  adminMod = adminMod || await import('./ui/admin/admin.js');
  return adminMod.view(tab, q || {}, { api: { request, get, post, applyItem, removeItem, reloadOverlay, getState, parseYoutube, singular }, ctx: st.ctx });
}

/* ------------------------------------------------------------------ mount */
function loadCss() {
  if (document.getElementById('backend-css')) return;
  const l = document.createElement('link'); l.id = 'backend-css'; l.rel = 'stylesheet';
  l.href = new URL('../css/backend.css', import.meta.url).href;
  document.head.append(l);
}

export async function mountBackend(ctx) {
  const c = ctx.config || {};
  cfg = { apiBase: c.apiBase || '', googleClientId: c.googleClientId || '' };
  if (!cfg.apiBase || !cfg.googleClientId || st.mounted) return;
  st.mounted = true; st.ctx = ctx;
  st.base = JSON.parse(JSON.stringify(ctx.C.raw));
  await loadOverlay();                                  // catalog overlay is public and independent of login
  try { st.health = await get('/health', { auth: false }); } catch { return console.info('backend unreachable: account features hidden'); }
  loadCss();
  const bar = $('.topbar-in');
  if (bar) bar.append(h('div', { class: 'acct' }));
  Auth.onAuth(() => { drawAccount(); });
  drawAccount();
  const R = ctx.registerRoute;
  R('/suggest', suggestView);
  R('/admin', (p, q) => adminView('dashboard', q));
  R('/admin/:tab', (p, q) => adminView(p.tab, q));
  const extras = ctx.songMenuExtras || (ctx.common && ctx.common.songMenuExtras);
  if (extras) extras.push((song) => ({ label: 'דיווח על בעיה בסרטון…', icon: 'x', fn: () => reportDialog(song) }));
  startSync();
  refreshNav();
  if (Auth.getToken()) {
    try {
      const me = await get('/me');
      Auth.updateUser(me.user); refreshNav(); drawAccount();
      await initialSync();
    } catch (e) { if (e.status === 0) setStatus('err'); }
  }
  if (/^#\/(admin|suggest)/.test(location.hash)) ctx.refresh();
}

export { fmtDate };
