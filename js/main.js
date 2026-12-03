import { $, $$, h, debounce } from './util/dom.js';
import config from './config.js';
import * as S from './store.js';
import * as Pl from './player.js';
import { C, loadCatalog, build, songArtists } from './catalog.js';
import { buildIndex, search } from './search.js';
import { registerRoute, startRouter, setNotFound, navigate, refresh, render } from './router.js';
import { initBar } from './ui/bar.js';
import { toast, refreshLikes, modal, closeMenu, songMenuExtras, thumbUrl, avatar, cover, thumb, sep } from './ui/common.js';
import * as common from './ui/common.js';
import * as P1 from './ui/pages1.js';
import * as P2 from './ui/pages2.js';
import * as P3 from './ui/pages3.js';

const view = $('#view');
const navItems = [['בית', '#/'], ['שירים', '#/songs'], ['זמרים', '#/artists'], ['אלבומים', '#/albums'], ['פלייליסטים', '#/playlists']];
const moreItems = [['מועדים', '#/zmanim'], ['קטגוריות', '#/browse'], ['מועדפים', '#/favorites'], ['היסטוריה', '#/history'], ['הפלייליסטים שלי', '#/my'], ['הוספת שיר', '#/add'], ['הגדרות', '#/settings'], ['אודות', '#/about']];

function applySettings() {
  const st = S.settings(), r = document.documentElement;
  r.dataset.theme = st.theme || 'auto';
  r.style.setProperty('--fs', String(st.size || 1));
  r.dataset.img = S.imgMode();
}
function buildNav() {
  const nav = $('#nav');
  nav.replaceChildren(...navItems.map(([t, to]) => h('a', { href: to }, t)),
    h('details', { id: 'nav-more' }, h('summary', {}, 'עוד ▾'), h('div', { class: 'more', id: 'nav-more-list' }, moreItems.map(([t, to]) => h('a', { href: to }, t)))));
  nav.addEventListener('click', (e) => { if (e.target.closest('.more a')) $('#nav-more').open = false; });
  document.addEventListener('click', (e) => { const d = $('#nav-more'); if (d && d.open && !d.contains(e.target)) d.open = false; });
}
export function addNavLink(label, to, inMore = true) {
  const a = h('a', { href: to }, label);
  if (inMore) $('#nav-more-list').append(a); else $('#nav').insertBefore(a, $('#nav-more'));
  markNav();
}
function markNav() {
  const cur = location.hash.split('?')[0] || '#/';
  $$('#nav a').forEach((a) => { const t = a.getAttribute('href'); const on = t === cur || (t !== '#/' && cur.startsWith(t + '/')); if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current'); });
}

function initSearch() {
  const inp = $('#q'), list = $('#q-list');
  let items = [], sel = -1;
  const close = () => { list.hidden = true; inp.setAttribute('aria-expanded', 'false'); sel = -1; inp.removeAttribute('aria-activedescendant'); };
  const mark = () => items.forEach((a, i) => a.setAttribute('aria-selected', i === sel ? 'true' : 'false'));
  const draw = () => {
    const q = inp.value.trim();
    if (!q) return close();
    const res = search(q, 80);
    const pick = (t, n) => res.filter((r) => r.type === t).slice(0, n);
    list.replaceChildren(); items = [];
    const add = (head, rs, mk) => { if (!rs.length) return; list.append(h('h4', {}, head)); rs.forEach((r) => { const a = mk(r); a.setAttribute('role', 'option'); a.id = 'qo' + items.length; items.push(a); list.append(a); }); };
    add('זמרים', pick('artist', 3), (r) => { const a = C.by.artist.get(r.id); return h('a', { href: '#/artist/' + a.id }, avatar(a, 'xs'), h('span', { class: 'qt' }, h('span', {}, a.name), h('small', { class: 'muted' }, a.nameEn || ''))); });
    add('שירים', pick('song', 6), (r) => { const s = C.by.song.get(r.id); return h('a', { href: '#/song/' + s.id }, thumb(s, { play: false }), h('span', { class: 'qt' }, h('span', {}, s.title), h('small', { class: 'muted' }, songArtists(s).map((x) => x.name).join(sep) || s.artistText || ''))); });
    add('אלבומים', pick('album', 2), (r) => { const a = C.by.album.get(r.id); return h('a', { href: '#/album/' + a.id }, cover(a, 'xs'), h('span', { class: 'qt' }, h('span', {}, a.title))); });
    if (!items.length) list.append(h('h4', {}, 'לא נמצאו תוצאות'));
    else list.append(h('a', { href: '#/search?q=' + encodeURIComponent(q), class: 'q-all' }, 'כל התוצאות עבור "' + q + '"'));
    list.hidden = false; inp.setAttribute('aria-expanded', 'true'); sel = -1;
  };
  inp.addEventListener('input', debounce(draw, 80));
  inp.addEventListener('focus', () => { if (inp.value.trim()) draw(); });
  inp.addEventListener('keydown', (e) => {
    if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
      if (list.hidden) draw();
      if (!items.length) return;
      e.preventDefault(); sel = (sel + (e.key === 'ArrowDown' ? 1 : -1) + items.length) % items.length; mark(); inp.setAttribute('aria-activedescendant', items[sel].id); items[sel].scrollIntoView({ block: 'nearest' });
    } else if (e.key === 'Enter') {
      e.preventDefault(); const q = inp.value.trim();
      location.hash = sel >= 0 ? items[sel].getAttribute('href') : '#/search?q=' + encodeURIComponent(q);
      close(); inp.blur();
    } else if (e.key === 'Escape') { close(); }
  });
  document.addEventListener('click', (e) => { if (!e.target.closest('.searchbox')) close(); });
  list.addEventListener('click', () => { close(); });
  document.addEventListener('route', () => { close(); });
}

function isTyping(t) { return t && (/^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) || t.isContentEditable); }
function initKeys() {
  document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey || isTyping(e.target) || e.defaultPrevented) return;
    const interactive = e.target.closest && e.target.closest('button,a,summary,[role=menuitem]');
    if (e.key === '/' || e.code === 'Slash' && !e.shiftKey) { e.preventDefault(); $('#q').focus(); return; }
    if (e.key === '?') { e.preventDefault(); modal('קיצורי מקלדת', h('div', { class: 'kbd' }, ...P3.shortcuts().flatMap(([k, d]) => [h('kbd', {}, k), d]))); return; }
    if (!Pl.current()) return;
    if (e.code === 'Space') { if (interactive) return; e.preventDefault(); Pl.togglePlay(); }
    else if (e.code === 'ArrowRight') { e.preventDefault(); Pl.seekBy(5); }
    else if (e.code === 'ArrowLeft') { e.preventDefault(); Pl.seekBy(-5); }
    else if (e.code === 'KeyN') Pl.next(false);
    else if (e.code === 'KeyP') Pl.prev();
    else if (e.code === 'KeyM') Pl.toggleMute();
    else if (e.code === 'KeyL') { const s = Pl.current(); const v = S.toggleFav(s.id); toast(v ? 'נוסף למועדפים' : 'הוסר מהמועדפים'); }
  });
}

function showFatal(err) {
  console.error(err);
  view.replaceChildren(h('div', { class: 'empty' }, h('h1', {}, 'לא ניתן לטעון את הקטלוג'),
    h('p', {}, location.protocol === 'file:' ? 'נראה שהאתר נפתח ישירות מהקובץ. יש להריץ את start-local.bat ולגלוש אל http://localhost:8080.' : 'בדקו את החיבור לאינטרנט ורעננו את הדף.'),
    h('button', { class: 'btn primary', type: 'button', onclick: () => location.reload() }, 'ניסיון חוזר')));
}

async function main() {
  applySettings();
  buildNav();
  view.replaceChildren(h('div', { class: 'skel' }), h('div', { class: 'skel' }), h('div', { class: 'skel' }));
  try { await loadCatalog(); } catch (e) { return showFatal(e); }
  buildIndex();
  Pl.setNotify(toast);
  Pl.init();
  const R = registerRoute;
  R('/', P1.home); R('/songs', P1.songsPage); R('/search', P1.searchPage); R('/artists', P1.artistsPage); R('/albums', P1.albumsPage);
  R('/playlists', P1.playlistsPage); R('/zmanim', P1.zmanimPage); R('/browse', P1.browseIndex); R('/browse/:id', P1.browsePage); R('/favorites', P1.favoritesPage); R('/history', P1.historyPage);
  R('/song/:id', P2.songPage); R('/artist/:id', P2.artistPage); R('/album/:id', P2.albumPage); R('/playlist/:id', P2.playlistPage);
  R('/my', P2.myIndex); R('/my/:id', P2.myPage); R('/add', P3.addPage); R('/about', P3.aboutPage); R('/settings', P3.settingsPage);
  setNotFound(() => P1.notFound());
  initBar(); initSearch(); initKeys();
  S.on((k) => {
    if (k === 'favs') refreshLikes();
    if (k === 'settings') { const m = S.imgMode(); const changed = m !== document.documentElement.dataset.img; applySettings(); if (changed) refresh(); }
  });
  Pl.onChange(() => {
    const cur = Pl.current();
    $$('.song').forEach((li) => li.classList.toggle('current', !!cur && li.dataset.id === cur.id));
  });
  document.addEventListener('route', markNav);
  document.addEventListener('remove-user-song', (e) => { S.set('usongs', S.get('usongs', []).filter((s) => s.id !== e.detail)); build(); buildIndex(); refresh(); });
  await startRouter(view);
  markNav();
  // optional backend (Cloudflare Worker); the site works fully without it
  const ctx = { C, S, Pl, config, h, $, $$, toast, common, registerRoute, navigate, refresh, build, buildIndex, addNavLink, songMenuExtras, thumbUrl };
  window.__nigunCtx = ctx;
  if (config.apiBase) {
    try { const m = await import('./api.js'); if (m.mountBackend) await m.mountBackend(ctx); } catch (e) { console.info('backend not mounted', e && e.message); }
  }
}
main();
