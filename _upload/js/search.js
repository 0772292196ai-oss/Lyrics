import { C, songArtists } from './catalog.js';
import { norm } from './hebrew.js';

let docs = [];
export function buildIndex() {
  docs = [];
  const mk = (t, id, parts, head) => {
    const text = norm(parts.filter(Boolean).join(' '));
    docs.push({ t, id, text, tok: text.split(' '), head: norm(head) });
  };
  for (const s of C.songs) {
    const al = C.by.album.get(s.albumId);
    mk('song', s.id, [s.title, s.titleEn, s.artistText, al && al.title, ...songArtists(s).flatMap((a) => [a.name, a.nameEn, ...(a.aliases || [])])], s.title);
  }
  for (const a of C.artists) mk('artist', a.id, [a.name, a.nameEn, ...(a.aliases || [])], a.name);
  for (const a of C.albums) mk('album', a.id, [a.title, a.titleEn, ...(a.artistIds || []).map((i) => (C.by.artist.get(i) || {}).name)], a.title);
}
// Every query token must match (exact word > prefix > substring) somewhere in the doc.
export function search(q, limit = 60) {
  const qs = norm(q).split(' ').filter(Boolean);
  if (!qs.length) return [];
  const out = [];
  for (const d of docs) {
    let sc = 0;
    for (const t of qs) {
      let b = 0;
      for (const w of d.tok) { if (w === t) { b = 4; break; } if (w.startsWith(t)) b = Math.max(b, 3); }
      if (!b && d.text.includes(t)) b = 1;
      if (!b) { sc = 0; break; }
      sc += b;
    }
    if (!sc) continue;
    if (d.head.startsWith(qs[0])) sc += 2;
    if (d.t === 'artist') sc += 1.5;
    out.push({ type: d.t, id: d.id, sc });
  }
  return out.sort((a, b) => b.sc - a.sc).slice(0, limit);
}
