import * as S from './store.js';
import { YT_RE } from './util/dom.js';

export const KIND = { studio: 'סטודיו', live: 'הופעה חיה', vocal: 'ווקאלי', instrumental: 'אינסטרומנטלי', kids: 'ילדים', nigun: 'ניגון', chazzanut: 'חזנות', dance: 'ריקוד' };
export const GROUP = { court: 'חצרות וזרמים', style: 'סגנונות', kind: 'סוגים', occasion: 'אירועים ומועדים' };
export const TYPE = { solo: 'זמר', choir: 'מקהלה', group: 'להקה', composer: 'יוצר / מלחין' };

export const C = {
  raw: null, songs: [], artists: [], albums: [], categories: [], playlists: [],
  by: { song: new Map(), artist: new Map(), album: new Map(), cat: new Map(), pl: new Map() },
  artistSongs: new Map(), albumSongs: new Map(), catSongs: new Map(),
  unavail: new Set(S.get('unavail', [])),
};

export async function loadCatalog() {
  const r = await fetch('data/catalog.json', { cache: 'no-cache' });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  C.raw = await r.json();
  build();
}

const push = (m, k, v) => { if (!m.has(k)) m.set(k, []); m.get(k).push(v); };

// (Re)build all indexes from C.raw + local user songs. Call again after changing C.raw or user data.
export function build() {
  const d = C.raw;
  C.categories = d.categories || [];
  C.artists = (d.artists || []).filter((x) => !x.hidden);
  C.albums = (d.albums || []).filter((x) => !x.hidden);
  C.playlists = (d.playlists || []).filter((x) => !x.hidden);
  C.songs = [...(d.songs || []), ...S.get('usongs', []).map((s) => ({ ...s, user: true }))].filter((s) => !s.hidden);
  C.updated = d.updated || '';
  for (const k in C.by) C.by[k].clear();
  C.artistSongs.clear(); C.albumSongs.clear(); C.catSongs.clear(); IMG_CACHE.clear();
  C.songs.forEach((s) => C.by.song.set(s.id, s));
  C.artists.forEach((a) => C.by.artist.set(a.id, a));
  C.albums.forEach((a) => C.by.album.set(a.id, a));
  C.categories.forEach((a) => C.by.cat.set(a.id, a));
  C.playlists.forEach((a) => C.by.pl.set(a.id, a));
  for (const s of C.songs) {
    (s.artistIds || []).forEach((a) => push(C.artistSongs, a, s));
    if (s.albumId) push(C.albumSongs, s.albumId, s);
    new Set([...(s.categories || []), ...(s.occasions || [])]).forEach((c) => push(C.catSongs, c, s));
  }
  for (const [, l] of C.albumSongs) l.sort((a, b) => (a.trackNo || 999) - (b.trackNo || 999));
}

export const songArtists = (s) => (s.artistIds || []).map((id) => C.by.artist.get(id)).filter(Boolean);
export const catName = (id) => (C.by.cat.get(id) || {}).name || id;
export const isUnavail = (s) => C.unavail.has(s.id);
export function markUnavail(id) { C.unavail.add(id); S.set('unavail', [...C.unavail], true); }
export const artistSongs = (id) => C.artistSongs.get(id) || [];
export const albumSongs = (id) => C.albumSongs.get(id) || [];
export const catSongs = (id) => C.catSongs.get(id) || [];

export function related(s, n = 8) {
  const cats = new Set([...(s.categories || []), ...(s.occasions || [])]);
  const arts = new Set(s.artistIds || []);
  return C.songs.filter((x) => x.id !== s.id && !isUnavail(x))
    .map((x) => ({ x, sc: (x.artistIds || []).filter((a) => arts.has(a)).length * 3 + (x.categories || []).filter((c) => cats.has(c)).length * 2 + (x.kind === s.kind ? 1 : 0) }))
    .filter((r) => r.sc > 0).sort((a, b) => b.sc - a.sc).slice(0, n).map((r) => r.x);
}

// ---- images (every entity gets one; see assets/img/README.md) ----
export const IMG_DIR = 'assets/img/';
export const PH_ARTIST = IMG_DIR + 'placeholder-artist.jpg', PH_ALBUM = IMG_DIR + 'placeholder-album.jpg';
// categories that have a generated cover file cat-<id>.jpg
export const CAT_IMG = new Set(['boidem', 'breslov', 'chabad', 'chanukah', 'chassidic', 'chazzanut', 'contemporary', 'holidays', 'kids', 'kumzitz', 'litvish', 'modzitz', 'nigunim', 'sephardi', 'shabbat', 'vocal', 'wedding', 'yerushalayim']);
export const catImage = (id) => (CAT_IMG.has(id) ? `${IMG_DIR}cat-${id}.jpg` : '');
const IMG_CACHE = new Map();
const cached = (k, f) => { if (!IMG_CACHE.has(k)) IMG_CACHE.set(k, f()); return IMG_CACHE.get(k); };
export const ytThumb = (id, q = 'mq') => (YT_RE.test(id || '') ? `https://i.ytimg.com/vi/${id}/${q}default.jpg` : '');
const lc = (x) => String(x || '').toLowerCase();
// Pick the most representative song of an artist: featured, else official-looking channel ("- Topic" is fine), else the first one.
function repSong(a) {
  return cached('rep:' + a.id, () => {
    const ok = artistSongs(a.id).filter((s) => YT_RE.test(s.youtubeId || '') && !isUnavail(s));
    if (!ok.length) return null;
    const f = ok.find((s) => s.featured);
    if (f) return f;
    const names = [a.name, a.nameEn, ...(a.aliases || [])].map(lc).filter((n) => n.length > 2);
    const score = (s) => {
      const ch = lc(s.verified && s.verified.ytChannel);
      if (!ch) return 0;
      return (names.some((n) => ch.includes(n)) ? 3 : 0) + (/- topic$|vevo|official/.test(ch) ? 1 : 0);
    };
    let best = ok[0], bs = score(best);
    for (const s of ok) { const v = score(s); if (v > bs) { best = s; bs = v; } }
    return best;
  });
}
// artist.image may be a video id, a https://i.ytimg.com/... URL or a local assets/ path (data may provide it later)
function explicit(x) {
  if (!x || typeof x !== 'string') return '';
  if (YT_RE.test(x)) return ytThumb(x);
  if (/^https:\/\/i\.ytimg\.com\//.test(x) || /^assets\/img\/[\w.-]+$/.test(x)) return x;
  return '';
}
// Returns the YouTube thumbnail URL ('' when none) – callers add the placeholder fallback and honour the images mode.
export function artistImage(a, q = 'mq') {
  if (!a) return '';
  const e = explicit(a.image);
  if (e) return e;
  const s = repSong(a);
  return s ? ytThumb(s.youtubeId, q) : '';
}
export function albumImage(al, q = 'mq') {
  if (!al) return '';
  const e = explicit(al.image);
  if (e) return e;
  const s = albumSongs(al.id).find((x) => YT_RE.test(x.youtubeId || '') && !isUnavail(x)) || albumSongs(al.id).find((x) => YT_RE.test(x.youtubeId || ''));
  return s ? ytThumb(s.youtubeId, q) : '';
}
// Playlist cover: { cat } for auto-cat-<id> (generated cover), else { thumbs: up to 4 distinct YouTube thumbs, fill: cover for empty cells }
export function playlistCover(pl) {
  const m = /^auto-cat-(.+)$/.exec(pl.id || '');
  const songs = (pl.songIds || []).map((i) => C.by.song.get(i)).filter(Boolean);
  const cat = m && catImage(m[1]) ? catImage(m[1]) : '';
  const first = songs.map((s) => (s.categories || []).find((c) => catImage(c))).find(Boolean);
  const fill = cat || (first ? catImage(first) : '') || PH_ALBUM;
  if (cat) return { cat, fill, thumbs: [] };
  const seen = new Set(), thumbs = [];
  for (const s of songs) { if (!YT_RE.test(s.youtubeId || '') || seen.has(s.youtubeId)) continue; seen.add(s.youtubeId); thumbs.push(ytThumb(s.youtubeId)); if (thumbs.length === 4) break; }
  return { cat: '', fill, thumbs };
}
