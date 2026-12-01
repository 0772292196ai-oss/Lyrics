import * as S from './store.js';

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
  C.artistSongs.clear(); C.albumSongs.clear(); C.catSongs.clear();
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
