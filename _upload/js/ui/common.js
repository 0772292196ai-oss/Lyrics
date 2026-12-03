// Shared UI components. All text goes through textContent (h()), never innerHTML.
import { h, icon, $$, YT_RE } from '../util/dom.js';
import * as S from '../store.js';
import * as Pl from '../player.js';
import { C, KIND, songArtists, catName, isUnavail, artistSongs, albumSongs, catSongs, artistImage, albumImage, playlistCover, catImage, PH_ARTIST, PH_ALBUM } from '../catalog.js';

export const href = {
  song: (id, from) => '#/song/' + id + (from ? '?from=' + encodeURIComponent(from) : ''),
  artist: (id) => '#/artist/' + id, album: (id) => '#/album/' + id, pl: (id) => '#/playlist/' + id,
  my: (id) => '#/my/' + id, browse: (id) => '#/browse/' + id,
};
export const thumbUrl = (id) => (YT_RE.test(id) ? `https://i.ytimg.com/vi/${id}/mqdefault.jpg` : '');
export const shareUrl = (id) => new URL('#/song/' + id, location.href.split('#')[0]).href;

// ---- toast / copy / modal ----
export function toast(msg) {
  const box = document.getElementById('toasts');
  const t = h('div', { class: 'toast', role: 'status' }, msg);
  box.append(t);
  setTimeout(() => t.remove(), 3500);
}
export async function copyText(t, okMsg = 'הקישור הועתק') {
  try { await navigator.clipboard.writeText(t); toast(okMsg); }
  catch {
    const ta = h('textarea', { 'aria-hidden': 'true' }); ta.value = t; document.body.append(ta); ta.select();
    try { document.execCommand('copy'); toast(okMsg); } catch { toast('לא ניתן להעתיק'); }
    ta.remove();
  }
}
export function modal(title, body, actions = [{ label: 'סגור', value: '' }]) {
  return new Promise((res) => {
    const d = h('dialog', { 'aria-labelledby': 'dlg-t' }, h('h2', { id: 'dlg-t' }, title), body,
      h('div', { class: 'actions' }, actions.map((a) => h('button', { type: 'button', class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''),
        onclick: async () => { if (a.fn && (await a.fn(d)) === false) return; d.close(a.value ?? a.label); } }, a.label))));
    d.addEventListener('close', () => { d.remove(); res(d.returnValue); });
    document.body.append(d); d.showModal();
  });
}
export const confirmBox = (msg, ok = 'אישור', danger = false) =>
  modal('אישור', h('p', {}, msg), [{ label: 'ביטול', value: '' }, { label: ok, primary: !danger, danger, value: 'ok' }]).then((v) => v === 'ok');
export async function promptBox(title, label, val = '') {
  const inp = h('input', { type: 'text', id: 'pb-in', value: val, maxlength: 80 });
  let out = null;
  const body = h('div', { class: 'field' }, h('label', { for: 'pb-in' }, label), inp);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { out = inp.value.trim(); inp.closest('dialog').close('ok'); } });
  const r = await modal(title, body, [{ label: 'ביטול', value: '' }, { label: 'אישור', primary: true, value: 'ok', fn: () => { out = inp.value.trim(); } }]);
  setTimeout(() => {}, 0);
  return r === 'ok' && out ? out : null;
}
export async function pickPlaylist(ids) {
  ids = [].concat(ids);
  let chosen = null;
  const list = S.pls();
  const body = h('div', { class: 'row', style: null }, h('div', { class: 'chips' },
    list.map((p) => h('button', { type: 'button', class: 'chip', onclick: (e) => { chosen = p.id; e.target.closest('dialog').close('pick'); } }, p.title)),
    h('button', { type: 'button', class: 'chip', onclick: async (e) => {
      const dlg = e.target.closest('dialog');
      const t = await promptBox('פלייליסט חדש', 'שם הפלייליסט');
      if (t) { chosen = S.createPl(t).id; dlg.close('pick'); }
    } }, '+ פלייליסט חדש')));
  const r = await modal('הוספה לפלייליסט', body, [{ label: 'ביטול', value: '' }]);
  if (r === 'pick' && chosen) { S.addToPl(chosen, ids); toast('נוסף לפלייליסט'); }
}

// ---- menu ----
let openMenuEl = null;
export function closeMenu() { if (openMenuEl) { openMenuEl.remove(); openMenuEl = null; } }
export function openMenu(anchor, items) {
  closeMenu();
  const m = h('div', { class: 'menu', role: 'menu' }, items.filter(Boolean).map((it) => {
    const attrs = { role: 'menuitem', onclick: () => { closeMenu(); it.fn && it.fn(); } };
    const kids = [it.icon && icon(it.icon), it.label];
    return it.href ? h('a', { ...attrs, href: it.href, target: it.ext ? '_blank' : null, rel: it.ext ? 'noopener noreferrer' : null }, kids) : h('button', { ...attrs, type: 'button' }, kids);
  }));
  document.body.append(m);
  const r = anchor.getBoundingClientRect(), w = m.offsetWidth, hh = m.offsetHeight;
  m.style.left = Math.max(8, Math.min(innerWidth - w - 8, r.left)) + 'px';
  m.style.top = (r.bottom + hh + 8 > innerHeight ? Math.max(8, r.top - hh - 4) : r.bottom + 4) + 'px';
  openMenuEl = m;
  m.querySelector('button,a')?.focus();
  m.addEventListener('keydown', (e) => {
    const els = [...m.querySelectorAll('button,a')], i = els.indexOf(document.activeElement);
    if (e.key === 'ArrowDown') { e.preventDefault(); els[(i + 1) % els.length].focus(); }
    if (e.key === 'ArrowUp') { e.preventDefault(); els[(i - 1 + els.length) % els.length].focus(); }
    if (e.key === 'Escape') { closeMenu(); anchor.focus(); }
  });
}
document.addEventListener('pointerdown', (e) => { if (openMenuEl && !openMenuEl.contains(e.target)) closeMenu(); }, true);
document.addEventListener('route', closeMenu);

// extension hook for the optional backend (e.g. "report broken video")
export const songMenuExtras = [];
export function songMenu(song, anchor) {
  openMenu(anchor, [
    { label: 'נגן הבא', icon: 'play', fn: () => Pl.playNext(song.id) },
    { label: 'הוסף לתור', icon: 'list', fn: () => Pl.addToQueue(song.id) },
    { label: 'הוסף לפלייליסט…', icon: 'plus', fn: () => pickPlaylist(song.id) },
    { label: 'לדף השיר', icon: 'note', href: href.song(song.id) },
    { label: 'העתק קישור', icon: 'link', fn: () => copyText(shareUrl(song.id)) },
    { label: 'פתח ביוטיוב', icon: 'ext', href: Pl.getOpenUrl(song), ext: true },
    ...songMenuExtras.map((f) => f(song)),
    song.user && { label: 'הסר מהשירים שלי', icon: 'trash', fn: () => document.dispatchEvent(new CustomEvent('remove-user-song', { detail: song.id })) },
  ]);
}

// ---- images (one place that honours the images setting: normal | abstract | off) ----
export const imgMode = S.imgMode;
// <img> with explicit size, lazy loading and a fallback chain (fb, then removed so the tinted box stays instead of a broken icon)
export function pic(src, { w, h: ht, alt = '', fb, pos, eager, cls } = {}) {
  const img = h('img', { src, alt, width: w, height: ht, decoding: 'async', loading: eager ? 'eager' : 'lazy', fetchpriority: eager ? 'high' : null, class: cls });
  if (pos) img.style.objectPosition = pos;
  img.addEventListener('error', () => { if (fb && img.getAttribute('src') !== fb) img.src = fb; else img.remove(); });
  return img;
}
// round artist avatar (cls: '', 'sm', 'lg')
export function avatar(a, cls = '') {
  const box = h('span', { class: 'avatar-img ' + cls }, icon('note'));
  const mode = S.imgMode();
  if (mode !== 'off') box.append(pic((mode === 'normal' && artistImage(a)) || PH_ARTIST, { w: 160, h: 160, alt: a.name, fb: PH_ARTIST }));
  return box;
}
// square album cover
export function cover(al, cls = '') {
  const box = h('span', { class: 'cover ' + cls }, icon('note'));
  const mode = S.imgMode();
  if (mode !== 'off') box.append(pic((mode === 'normal' && albumImage(al)) || PH_ALBUM, { w: 160, h: 160, alt: 'עטיפת ' + al.title, fb: PH_ALBUM }));
  return box;
}
// playlist cover: generated category cover for auto-cat-*, else a 2x2 mosaic with no empty cells
export function plCover(pl, cls = '') {
  const cov = playlistCover(pl), mode = S.imgMode();
  const box = h('div', { class: 'mosaic ' + cls }, icon('note'));
  if (mode === 'off') return box;
  const cell = (src) => h('span', { class: 'mcell' }, pic(src, { w: 160, h: 90, fb: cov.fill }));
  if (cov.cat || mode === 'abstract' || !cov.thumbs.length) { box.classList.add('single'); box.append(pic(cov.cat || cov.fill, { w: 320, h: 180, fb: PH_ALBUM })); return box; }
  if (cov.thumbs.length === 1) { box.classList.add('single'); box.append(pic(cov.thumbs[0], { w: 320, h: 180, fb: cov.fill })); return box; }
  const srcs = [...cov.thumbs]; while (srcs.length < 4) srcs.push(cov.fill);
  box.append(...srcs.map(cell));
  return box;
}
// Hebrew counts: one -> "שיר אחד", else "N שירים"
const cnt = (one, many) => (n) => (n === 1 ? one : `${n} ${many}`);
export const nSongs = cnt('שיר אחד', 'שירים'), nArtists = cnt('זמר אחד', 'זמרים'), nAlbums = cnt('אלבום אחד', 'אלבומים'), nPlaylists = cnt('פלייליסט אחד', 'פלייליסטים');
export const sep = ', ';

// ---- atoms ----
export function thumb(song, { lg = false, list, from, play = true } = {}) {
  const t = h('div', { class: 'thumb' + (lg ? ' lg' : '') }, icon('note'));
  const src = S.imgMode() === 'normal' ? thumbUrl(song.youtubeId) : '';
  if (src) t.append(pic(src, { w: 320, h: 180 }));
  if (play) t.append(h('button', { type: 'button', class: 'play', 'aria-label': 'נגן: ' + song.title, onclick: () => playFrom(song, list) }, icon('play', 'fill')));
  return t;
}
export function playFrom(song, list) {
  const cur = Pl.current();
  if (cur && cur.id === song.id && Pl.P.started) return Pl.togglePlay();
  Pl.playSong(song.id, list);
}
export function artistLinks(song, { avatars = false } = {}) {
  const sp = h('span', { class: 'artists' });
  const items = songArtists(song).map((a) => h('a', { href: href.artist(a.id) }, avatars && avatar(a, 'xs'), a.name));
  if (song.artistText) items.push(song.artistText);
  items.forEach((it, i) => { if (i) sp.append(sep); sp.append(it); });
  return sp;
}
export function likeBtn(id) {
  const on = S.isFav(id);
  return h('button', { type: 'button', class: 'icon-btn like-btn' + (on ? ' liked' : ''), 'data-id': id, 'aria-pressed': on ? 'true' : 'false',
    'aria-label': 'מועדף', onclick: () => { const v = S.toggleFav(id); toast(v ? 'נוסף למועדפים' : 'הוסר מהמועדפים'); } }, icon('heart'));
}
export function refreshLikes() {
  const f = new Set(S.favs());
  $$('.like-btn').forEach((b) => { const on = f.has(b.dataset.id); b.classList.toggle('liked', on); b.setAttribute('aria-pressed', on ? 'true' : 'false'); });
}
export function moreBtn(song) {
  const b = h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'עוד פעולות', 'aria-haspopup': 'menu', onclick: () => songMenu(song, b) }, icon('more'));
  return b;
}
export function songRow(song, { list, from, extra } = {}) {
  const cur = Pl.current();
  const catTag = (song.categories || [])[0];
  return h('li', { class: 'song' + (cur && cur.id === song.id ? ' current' : '') + (isUnavail(song) ? ' unavail' : '') + (extra ? ' has-extra' : ''), 'data-id': song.id },
    thumb(song, { list, from }),
    h('div', { class: 'main' }, h('a', { class: 'title', href: href.song(song.id, from) }, song.title), h('div', { class: 'sub' }, artistLinks(song))),
    h('div', { class: 'meta' }, KIND[song.kind] && h('span', { class: 'tag' }, KIND[song.kind]), catTag && h('span', { class: 'tag' }, catName(catTag)), song.year && h('span', {}, song.year)),
    likeBtn(song.id), moreBtn(song), extra);
}
export function songList(songs, { from, pageSize = 60 } = {}) {
  const ids = songs.map((s) => s.id);
  const ul = h('ul', { class: 'songs' }), more = h('div', { class: 'pager' }), wrap = h('div', {}, ul, more);
  let n = 0;
  const step = () => {
    const before = n;
    songs.slice(n, n + pageSize).forEach((s) => ul.append(songRow(s, { list: ids, from })));
    n = Math.min(songs.length, n + pageSize);
    more.replaceChildren();
    if (n < songs.length) more.append(h('button', { type: 'button', class: 'btn', onclick: step }, `הצג עוד (${songs.length - n})`));
    if (before) ul.children[before]?.querySelector('a.title')?.focus();
  };
  step();
  return wrap;
}
export function songCard(song, { list } = {}) {
  return h('div', { class: 'card' }, thumb(song, { list }),
    h('div', { class: 'body' }, h('a', { href: href.song(song.id), class: 'title' }, h('strong', {}, song.title)), h('div', { class: 'muted' }, artistLinks(song))));
}
export function artistCard(a) {
  const n = artistSongs(a.id).length;
  return h('a', { class: 'card artist', href: href.artist(a.id) }, avatar(a),
    h('div', { class: 'body' }, h('strong', {}, a.name), h('span', { class: 'muted' }, n ? nSongs(n) : 'זמר')));
}
export function albumCard(al) {
  return h('a', { class: 'card album', href: href.album(al.id) }, cover(al),
    h('div', { class: 'body' }, h('strong', {}, al.title), h('span', { class: 'muted' }, [(al.artistIds || []).map((i) => (C.by.artist.get(i) || {}).name).filter(Boolean).join(sep), al.year].filter(Boolean).join(' · '))));
}
export const mosaic = (songs) => plCover({ id: '', songIds: songs.map((s) => s.id) });
export function playlistCard(pl, to) {
  const n = (pl.songIds || []).filter((i) => C.by.song.has(i)).length;
  return h('a', { class: 'card', href: to || href.pl(pl.id) }, plCover(pl),
    h('div', { class: 'body' }, h('strong', {}, pl.title), h('span', { class: 'muted' }, nSongs(n))));
}
// category cover as an <img> inside `box` (normal/abstract modes only); box keeps a gradient when there is no file or images are off
export function catArt(box, id) {
  const src = S.imgMode() === 'off' ? '' : catImage(id);
  if (src) box.prepend(pic(src, { w: 640, h: 360 }));
  return box;
}
export function catCard(c) {
  const n = catSongs(c.id).length;
  return catArt(h('a', { class: 'card cat', href: href.browse(c.id) }, h('div', { class: 'cat-in' }, h('strong', {}, c.name), h('span', { class: 'muted' }, nSongs(n)))), c.id);
}
export function section(title, content, more) {
  return h('section', { class: 'section' }, h('header', {}, h('h2', {}, title), more && h('a', { class: 'u', href: more[0] }, more[1])), content);
}
export function crumbs(items) {
  const n = h('nav', { class: 'crumbs', 'aria-label': 'מיקום באתר' });
  items.forEach(([label, to], i) => {
    if (i) n.append(h('span', { 'aria-hidden': 'true' }, '‹'));
    n.append(to ? h('a', { href: to }, label) : h('span', { 'aria-current': 'page' }, label));
  });
  return n;
}
export function empty(msg, ...actions) { return h('div', { class: 'empty' }, h('p', {}, msg), actions); }
export function playButtons(ids, { shuffleLabel = 'ערבוב' } = {}) {
  return h('div', { class: 'row' },
    h('button', { type: 'button', class: 'btn primary', onclick: () => Pl.playAll(ids) }, icon('play', 'fill'), 'נגן הכל'),
    h('button', { type: 'button', class: 'btn', onclick: () => Pl.playAll(ids, { shuffle: true }) }, icon('shuffle'), shuffleLabel),
    h('button', { type: 'button', class: 'btn', onclick: () => Pl.addMany(ids) }, icon('list'), 'הוסף לתור'));
}
export function skeleton(n = 5) { return h('div', {}, Array.from({ length: n }, () => h('div', { class: 'skel' }))); }
export function download(name, text, type = 'application/json') {
  const a = h('a', { href: URL.createObjectURL(new Blob([text], { type })), download: name });
  document.body.append(a); a.click(); a.remove();
}
export function fromList(from) {
  if (!from) return null;
  const [k, id] = from.split(':');
  const ids = (l) => l.map((s) => s.id);
  if (k === 'album' && C.by.album.get(id)) return { ids: ids(albumSongs(id)), crumb: ['אלבומים', '#/albums'], label: C.by.album.get(id).title, to: href.album(id) };
  if (k === 'artist' && C.by.artist.get(id)) return { ids: ids(artistSongs(id)), crumb: ['זמרים', '#/artists'], label: C.by.artist.get(id).name, to: href.artist(id) };
  if (k === 'playlist' && C.by.pl.get(id)) return { ids: C.by.pl.get(id).songIds.filter((i) => C.by.song.has(i)), crumb: ['פלייליסטים', '#/playlists'], label: C.by.pl.get(id).title, to: href.pl(id) };
  if (k === 'my') { const p = S.pls().find((x) => x.id === id); if (p) return { ids: p.songIds.filter((i) => C.by.song.has(i)), crumb: ['הפלייליסטים שלי', '#/my'], label: p.title, to: href.my(id) }; }
  if (k === 'cat' && C.by.cat.get(id)) return { ids: ids(catSongs(id)), crumb: ['קטגוריות', '#/browse'], label: catName(id), to: href.browse(id) };
  if (k === 'fav') return { ids: S.favs().filter((i) => C.by.song.has(i)), crumb: ['מועדפים', '#/favorites'], label: 'מועדפים', to: '#/favorites' };
  return null;
}
