import { h } from '../util/dom.js';
import * as S from '../store.js';
import { C, KIND, GROUP, artistSongs, catSongs } from '../catalog.js';
import { search } from '../search.js';
import { navigate } from '../router.js';
import { currentSeasons, SEASONS } from '../seasons.js';
import { section, songCard, songList, artistCard, albumCard, playlistCard, catCard, crumbs, empty, playButtons, href, pic, catArt, nSongs, nArtists, nAlbums } from './common.js';

export const pageHead = (cr, title, sub, actions) => h('div', {}, cr && crumbs(cr), h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, title), sub && h('p', { class: 'muted' }, sub)), actions));
const byNew = (a, b) => (b.addedAt || '').localeCompare(a.addedAt || '') || (b.year || 0) - (a.year || 0);

const plIds = (id) => { const p = C.by.pl.get(id); return p ? (p.songIds || []).filter((i) => C.by.song.has(i)) : []; };
// seasonal strip (current / approaching holiday) + chips for every season; the strip is hidden when its playlist is missing
function seasonBlocks() {
  const cur = currentSeasons(), on = new Set(cur.map((z) => z.id));
  const z = cur.find((x) => plIds(x.playlist).length >= 3);
  let strip = null;
  if (z) {
    const ids = plIds(z.playlist), shown = ids.slice(0, 12).map((i) => C.by.song.get(i)), s = SEASONS.find((x) => x.id === z.id);
    strip = h('section', { class: 'season-strip', 'aria-labelledby': 'season-h' },
      h('div', { class: 'season-head' }, h('div', {}, h('h2', { id: 'season-h' }, z.greeting), h('p', { class: 'season-status' }, z.status)), playButtons(ids)),
      h('div', { class: 'grid' }, shown.map((x) => songCard(x, { list: ids }))),
      h('a', { class: 'u', href: href.pl(z.playlist) }, s ? s.allLabel : 'לכל השירים'));
  }
  const chips = h('nav', { class: 'chips season-chips', 'aria-label': 'מועדים' },
    SEASONS.filter((x) => plIds(x.playlist).length >= 3).map((x) => h('a', { class: 'chip' + (on.has(x.id) ? ' on' : ''), href: href.pl(x.playlist) }, x.name)),
    h('a', { class: 'chip', href: '#/zmanim' }, 'כל המועדים ›'));
  return { strip, chips };
}
export function zmanimPage() {
  const now = new Map(currentSeasons().map((z) => [z.id, z]));
  const list = h('div', { class: 'season-list' });
  for (const s of SEASONS) {
    const p = C.by.pl.get(s.playlist), ids = plIds(s.playlist), z = now.get(s.id);
    list.append(h('article', { class: 'season-item', 'aria-labelledby': 'z-' + s.id },
      ids.length >= 3 ? playlistCard(p) : null,
      h('div', { class: 'season-info' },
        h('h2', { id: 'z-' + s.id }, s.name, z && h('span', { class: 'tag' }, z.active ? 'עכשיו' : 'מתקרב')),
        h('p', {}, s.desc),
        h('p', { class: 'muted' }, ids.length >= 3 ? nSongs(ids.length) : 'עדיין אין מספיק שירים — בקרוב'),
        ids.length >= 3 ? [playButtons(ids), h('a', { class: 'u', href: href.pl(s.playlist) }, s.allLabel)] : null)));
  }
  return { title: 'מועדים', desc: 'שירים לכל חג ומועד: חנוכה, פורים, פסח, שבועות, סוכות, הימים הנוראים, שבת וימי הספירה.', el: h('div', {}, pageHead([['בית', '#/'], ['מועדים']], 'מועדים', 'שירים לכל חג ומועד, גם מחוץ לעונה'), list) };
}

export function home() {
  const root = h('div', {});
  const sb = seasonBlocks();
  if (sb.strip) root.append(sb.strip);
  const inp = h('input', { type: 'search', placeholder: 'חפשו שיר, זמר או אלבום', 'aria-label': 'חיפוש' });
  root.append(h('section', { class: 'hero' + (S.imgMode() === 'off' ? ' plain' : '') }, S.imgMode() !== 'off' && pic('assets/img/hero-home.jpg', { w: 1600, h: 640, eager: true, cls: 'hero-bg' }),
    h('h1', {}, 'מוזיקה חסידית וחרדית, מסודר ונקי'),
    h('p', { class: 'muted' }, `${C.songs.length} שירים · ${C.artists.length} זמרים · בלי פרסומות ובלי הפרעות`),
    h('form', { onsubmit: (e) => { e.preventDefault(); if (inp.value.trim()) location.hash = '#/search?q=' + encodeURIComponent(inp.value.trim()); } }, inp, h('button', { class: 'btn primary', type: 'submit' }, 'חיפוש'))));
  root.append(sb.chips);
  const hist = S.get('hist', []).map((id) => C.by.song.get(id)).filter(Boolean).slice(0, 6);
  if (hist.length) root.append(section('המשך להאזין', h('div', { class: 'grid' }, hist.map((s) => songCard(s, { list: hist.map((x) => x.id) }))), ['#/history', 'כל ההיסטוריה']));
  const fresh = [...C.songs].sort(byNew).slice(0, 8);
  root.append(section('חדשים', h('div', { class: 'grid' }, fresh.map((s) => songCard(s, { list: fresh.map((x) => x.id) }))), ['#/songs?sort=new', 'לכל השירים']));
  const cats = C.categories.filter((c) => catSongs(c.id).length);
  root.append(section('גלו לפי', h('div', { class: 'grid' }, cats.map(catCard)), ['#/browse', 'כל הקטגוריות']));
  const top = [...C.artists].sort((a, b) => artistSongs(b.id).length - artistSongs(a.id).length).slice(0, 8);
  root.append(section('זמרים מובילים', h('div', { class: 'grid' }, top.map(artistCard)), ['#/artists', 'כל הזמרים']));
  if (C.playlists.length) root.append(section('פלייליסטים נבחרים', h('div', { class: 'grid wide' }, C.playlists.slice(0, 6).map((p) => playlistCard(p))), ['#/playlists', 'כל הפלייליסטים']));
  return { title: '', desc: 'קטלוג מסודר ונקי של שירים חסידיים וחרדיים: זמרים, אלבומים, פלייליסטים ונגן רציף.', el: root };
}

function setQ(q, key, val) {
  const n = { ...q, [key]: val };
  Object.keys(n).forEach((k) => !n[k] && delete n[k]);
  const s = new URLSearchParams(n).toString();
  navigate('#/songs' + (s ? '?' + s : ''), true);
}
function chipGroup(label, key, opts, q) {
  return h('div', { class: 'grp', role: 'group', 'aria-label': label }, h('span', {}, label),
    opts.map(([v, name]) => h('button', { type: 'button', class: 'chip', 'aria-pressed': q[key] === v ? 'true' : 'false', onclick: () => setQ(q, key, q[key] === v ? '' : v) }, name)));
}
const sel = (label, key, opts, q) => h('div', { class: 'grp' }, h('label', { for: 'f-' + key, class: 'muted' }, label),
  h('select', { id: 'f-' + key, onchange: (e) => setQ(q, key, e.target.value) }, h('option', { value: '' }, 'הכל'), opts.map(([v, n]) => h('option', { value: v, selected: q[key] === v }, n))));

export function songsPage(_, q) {
  const list = C.songs.filter((s) => (!q.cat || (s.categories || []).includes(q.cat)) && (!q.occ || (s.occasions || []).includes(q.occ)) &&
    (!q.kind || s.kind === q.kind) && (!q.artist || (s.artistIds || []).includes(q.artist)) && (!q.year || String(s.year) === q.year));
  const sort = q.sort || 'new';
  const an = (s) => (C.by.artist.get((s.artistIds || [])[0]) || {}).name || s.artistText || '';
  if (sort === 'new') list.sort(byNew);
  else if (sort === 'title') list.sort((a, b) => a.title.localeCompare(b.title, 'he'));
  else list.sort((a, b) => an(a).localeCompare(an(b), 'he'));
  const style = C.categories.filter((c) => c.group !== 'occasion' && catSongs(c.id).length).map((c) => [c.id, c.name]);
  const occ = C.categories.filter((c) => c.group === 'occasion' && catSongs(c.id).length).map((c) => [c.id, c.name]);
  const kinds = [...new Set(C.songs.map((s) => s.kind))].filter(Boolean).map((k) => [k, KIND[k] || k]);
  const arts = C.artists.filter((a) => artistSongs(a.id).length).sort((a, b) => a.name.localeCompare(b.name, 'he')).map((a) => [a.id, a.name]);
  const years = [...new Set(C.songs.map((s) => s.year).filter(Boolean))].sort((a, b) => b - a).map((y) => [String(y), String(y)]);
  const filters = h('div', { class: 'filters' }, chipGroup('קטגוריה', 'cat', style, q), chipGroup('אירוע', 'occ', occ, q), chipGroup('סוג', 'kind', kinds, q),
    h('div', { class: 'row' }, sel('זמר', 'artist', arts, q), sel('שנה', 'year', years, q),
      h('div', { class: 'grp' }, h('label', { for: 'f-sort', class: 'muted' }, 'מיון'), h('select', { id: 'f-sort', onchange: (e) => setQ(q, 'sort', e.target.value) },
        [['new', 'חדשים'], ['title', 'א-ת לפי שיר'], ['artist', 'לפי זמר']].map(([v, n]) => h('option', { value: v, selected: sort === v }, n))))));
  const el = h('div', {}, pageHead([['בית', '#/'], ['שירים']], 'כל השירים', nSongs(list.length), list.length ? playButtons(list.map((s) => s.id)) : null), filters,
    list.length ? songList(list) : empty('לא נמצאו שירים לפי הסינון הנוכחי.', h('a', { class: 'btn', href: '#/songs' }, 'ניקוי סינון')));
  return { title: 'שירים', desc: 'כל השירים בקטלוג, עם סינון לפי קטגוריה, אירוע, סוג וזמר.', el };
}

export function searchPage(_, q) {
  const term = q.q || '';
  const res = search(term, 300);
  const songs = res.filter((r) => r.type === 'song').map((r) => C.by.song.get(r.id));
  const arts = res.filter((r) => r.type === 'artist').map((r) => C.by.artist.get(r.id));
  const albs = res.filter((r) => r.type === 'album').map((r) => C.by.album.get(r.id));
  const inp = h('input', { type: 'search', value: term, 'aria-label': 'חיפוש', placeholder: 'חיפוש' });
  const el = h('div', {}, pageHead([['בית', '#/'], ['חיפוש']], term ? `תוצאות עבור "${term}"` : 'חיפוש'),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); navigate('#/search?q=' + encodeURIComponent(inp.value.trim()), true); } }, inp, h('button', { class: 'btn primary', type: 'submit' }, 'חיפוש')));
  if (term && !res.length) el.append(empty('לא נמצאו תוצאות. נסו איות אחר, שם בלועזית או מילה אחת בלבד.'));
  if (arts.length) el.append(section('זמרים', h('div', { class: 'grid' }, arts.map(artistCard))));
  if (albs.length) el.append(section('אלבומים', h('div', { class: 'grid' }, albs.map(albumCard))));
  if (songs.length) el.append(section(`שירים (${songs.length})`, songList(songs)));
  return { title: term ? 'חיפוש: ' + term : 'חיפוש', el };
}

export function artistsPage() {
  const list = [...C.artists].sort((a, b) => a.name.localeCompare(b.name, 'he'));
  const grid = h('div', { class: 'grid' });
  const draw = (t) => grid.replaceChildren(...list.filter((a) => !t || (a.name + ' ' + (a.nameEn || '') + ' ' + (a.aliases || []).join(' ')).toLowerCase().includes(t.toLowerCase())).map(artistCard));
  draw('');
  const f = h('input', { type: 'search', 'aria-label': 'סינון זמרים', placeholder: 'סינון זמרים' });
  f.addEventListener('input', () => draw(f.value.trim()));
  return { title: 'זמרים', desc: 'כל הזמרים והמקהלות בקטלוג.', el: h('div', {}, pageHead([['בית', '#/'], ['זמרים']], 'זמרים', nArtists(list.length) + (list.length === 1 ? '' : ' ומקהלות')), h('div', { class: 'field' }, f), grid) };
}
export function albumsPage() {
  const list = [...C.albums].sort((a, b) => (b.year || 0) - (a.year || 0));
  return { title: 'אלבומים', desc: 'אלבומים בקטלוג.', el: h('div', {}, pageHead([['בית', '#/'], ['אלבומים']], 'אלבומים', nAlbums(list.length)), list.length ? h('div', { class: 'grid' }, list.map(albumCard)) : empty('עדיין אין אלבומים בקטלוג.')) };
}
export function playlistsPage() {
  const mine = S.pls();
  const el = h('div', {}, pageHead([['בית', '#/'], ['פלייליסטים']], 'פלייליסטים'),
    section('נבחרים', C.playlists.length ? h('div', { class: 'grid wide' }, C.playlists.map((p) => playlistCard(p))) : empty('אין עדיין פלייליסטים נבחרים.')),
    section('הפלייליסטים שלי', mine.length ? h('div', { class: 'grid wide' }, mine.map((p) => playlistCard(p, href.my(p.id)))) : empty('עדיין לא יצרתם פלייליסטים.', h('a', { class: 'btn primary', href: '#/my' }, 'יצירת פלייליסט')), ['#/my', 'ניהול']));
  return { title: 'פלייליסטים', desc: 'פלייליסטים נבחרים ופלייליסטים אישיים.', el };
}
export function browseIndex() {
  const el = h('div', {}, pageHead([['בית', '#/'], ['קטגוריות']], 'קטגוריות'));
  for (const g of Object.keys(GROUP)) {
    const cs = C.categories.filter((c) => c.group === g && catSongs(c.id).length);
    if (cs.length) el.append(section(GROUP[g], h('div', { class: 'grid' }, cs.map(catCard))));
  }
  return { title: 'קטגוריות', desc: 'עיון בשירים לפי חצר, סגנון, סוג ואירוע.', el };
}
export function browsePage({ id }) {
  const c = C.by.cat.get(id);
  if (!c) return notFound('הקטגוריה לא נמצאה');
  const songs = [...catSongs(id)].sort(byNew), ids = songs.map((s) => s.id);
  const arts = C.artists.filter((a) => artistSongs(a.id).some((s) => (s.categories || []).includes(id) || (s.occasions || []).includes(id)));
  const banner = catArt(h('header', { class: 'cat-banner' }, h('div', { class: 'cat-in' }, h('h1', {}, c.name), h('p', { class: 'muted' }, `${GROUP[c.group] || ''} · ${nSongs(songs.length)}`))), id);
  const el = h('div', {}, crumbs([['בית', '#/'], ['קטגוריות', '#/browse'], [c.name]]), banner, songs.length ? h('div', { class: 'page-head' }, playButtons(ids)) : null);
  if (arts.length) el.append(section('זמרים', h('div', { class: 'grid' }, arts.slice(0, 8).map(artistCard))));
  el.append(section('שירים', songs.length ? songList(songs, { from: 'cat:' + id }) : empty('עדיין אין שירים בקטגוריה הזו.')));
  return { title: c.name, desc: `שירים בקטגוריה ${c.name}`, el };
}
export function favoritesPage() {
  const songs = S.favs().map((i) => C.by.song.get(i)).filter(Boolean);
  return { title: 'מועדפים', el: h('div', {}, pageHead([['בית', '#/'], ['מועדפים']], 'מועדפים', nSongs(songs.length), songs.length ? playButtons(songs.map((s) => s.id)) : null),
    songs.length ? songList(songs, { from: 'fav' }) : empty('עוד לא סימנתם מועדפים. לחצו על הלב ליד כל שיר.', h('a', { class: 'btn', href: '#/songs' }, 'לכל השירים'))) };
}
export function historyPage() {
  const songs = S.get('hist', []).map((i) => C.by.song.get(i)).filter(Boolean);
  const clr = h('button', { type: 'button', class: 'btn danger', onclick: () => { S.set('hist', []); navigate('#/history', true); } }, 'ניקוי היסטוריה');
  return { title: 'היסטוריה', el: h('div', {}, pageHead([['בית', '#/'], ['היסטוריה']], 'היסטוריית האזנה', 'נשמרת רק בדפדפן שלכם', songs.length ? clr : null),
    songs.length ? songList(songs) : empty('עוד לא האזנתם לשירים.')) };
}
export function notFound(msg = 'הדף שחיפשתם לא נמצא') {
  const inp = h('input', { type: 'search', 'aria-label': 'חיפוש', placeholder: 'חיפוש שיר או זמר' });
  return { title: 'לא נמצא', el: h('div', { class: 'empty' }, h('h1', {}, '404'), h('p', {}, msg),
    h('form', { class: 'row', onsubmit: (e) => { e.preventDefault(); location.hash = '#/search?q=' + encodeURIComponent(inp.value); } }, inp, h('button', { class: 'btn primary', type: 'submit' }, 'חיפוש')),
    h('p', {}, h('a', { class: 'u', href: '#/' }, 'חזרה לדף הבית'))) };
}
