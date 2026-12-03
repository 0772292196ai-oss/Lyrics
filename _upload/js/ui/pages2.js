import { h, icon } from '../util/dom.js';
import * as S from '../store.js';
import * as Pl from '../player.js';
import { C, KIND, TYPE, catName, songArtists, artistSongs, albumSongs, related } from '../catalog.js';
import { refresh, navigate } from '../router.js';
import { fmtYear } from '../hebrew.js';
import { section, songList, albumCard, mosaic, plCover, avatar, cover, nSongs, sep, crumbs, empty, playButtons, href, thumb, likeBtn, artistLinks, playFrom, fromList, thumbUrl,
  songMenu, pickPlaylist, copyText, shareUrl, promptBox, confirmBox, toast, download, modal, songRow } from './common.js';
import { notFound } from './pages1.js';

export function songPage({ id }, q) {
  const s = C.by.song.get(id);
  if (!s) return notFound('השיר לא נמצא בקטלוג');
  const ctx = fromList(q.from), arts = songArtists(s), alb = C.by.album.get(s.albumId);
  const ctxIds = ctx ? ctx.ids : (arts[0] && artistSongs(arts[0].id).length > 1 ? artistSongs(arts[0].id).map((x) => x.id) : null);
  const cr = ctx ? [['בית', '#/'], ctx.crumb, [ctx.label, ctx.to], [s.title]] : [['בית', '#/'], ['שירים', '#/songs'], [s.title]];
  const cur = Pl.current(), isCur = cur && cur.id === s.id && Pl.P.started;
  const left = h('div', {}, thumb(s, { lg: true, list: ctxIds }),
    isCur && h('p', { class: 'muted' }, 'השיר מתנגן כעת בנגן הצף. ', h('button', { type: 'button', class: 'btn sm', onclick: () => document.getElementById('dock-toggle').click() }, 'הרחב נגן')));
  const facts = h('dl', { class: 'facts' });
  const fact = (k, v) => { if (v) facts.append(h('dt', {}, k), h('dd', {}, v)); };
  fact('זמר', arts.length || s.artistText ? artistLinks(s, { avatars: true }) : null);
  fact('אלבום', alb && h('a', { href: href.album(alb.id), class: 'u' }, alb.title));
  fact('שנה', fmtYear(s.year));
  fact('סוג', KIND[s.kind]);
  const cr0 = s.credits || {};
  fact('לחן', cr0.composer); fact('מילים', cr0.lyricist); fact('עיבוד', cr0.arranger);
  const chips = [...(s.categories || []), ...(s.occasions || [])];
  let nav = null;
  if (ctx && ctx.ids.indexOf(s.id) >= 0) {
    const i = ctx.ids.indexOf(s.id), p = C.by.song.get(ctx.ids[i - 1]), n = C.by.song.get(ctx.ids[i + 1]);
    nav = h('div', { class: 'row' }, p && h('a', { class: 'btn sm', href: href.song(p.id, q.from) }, '→ ' + p.title), n && h('a', { class: 'btn sm', href: href.song(n.id, q.from) }, n.title + ' ←'));
  }
  const moreEl = h('button', { type: 'button', class: 'btn', 'aria-haspopup': 'menu', onclick: () => songMenu(s, moreEl) }, icon('more'), 'עוד');
  const right = h('div', {}, h('h1', {}, s.title), s.titleEn && h('p', { class: 'muted', dir: 'ltr', lang: 'en' }, s.titleEn), facts,
    chips.length ? h('div', { class: 'chips' }, chips.map((c) => h('a', { class: 'chip', href: href.browse(c) }, catName(c)))) : null,
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: () => playFrom(s, ctxIds) }, icon('play', 'fill'), 'נגן'),
      likeBtn(s.id), h('button', { type: 'button', class: 'btn', onclick: () => Pl.playNext(s.id) }, 'נגן הבא'), h('button', { type: 'button', class: 'btn', onclick: () => Pl.addToQueue(s.id) }, 'הוסף לתור'),
      h('button', { type: 'button', class: 'btn', onclick: () => pickPlaylist(s.id) }, 'לפלייליסט'),
      h('button', { type: 'button', class: 'btn', onclick: () => copyText(shareUrl(s.id)) }, icon('link'), 'העתק קישור'),
      h('a', { class: 'btn', href: Pl.getOpenUrl(s), target: '_blank', rel: 'noopener noreferrer' }, icon('ext'), 'צפייה ביוטיוב'), moreEl),
    nav);
  const el = h('div', {}, crumbs(cr), h('div', { class: 'detail' }, left, right));
  const lyBox = h('div', {});
  const drawLy = () => {
    const t = (S.get('lyrics', {}) || {})[s.id] || s.lyrics;
    lyBox.replaceChildren(...[t ? h('div', { class: 'lyrics' }, t) : null,
      h('button', { type: 'button', class: 'btn sm', onclick: async () => {
        const ta = h('textarea', { 'aria-label': 'מילים', value: t || '' });
        const r = await modal('מילים (נשמרות רק במכשיר שלכם)', h('div', {}, h('p', { class: 'muted' }, 'הדביקו כאן מילים לשימוש אישי. הן לא נשלחות לשום מקום.'), ta),
          [{ label: 'ביטול', value: '' }, { label: 'שמירה', primary: true, value: 'ok', fn: () => { const all = S.get('lyrics', {}) || {}; if (ta.value.trim()) all[s.id] = ta.value; else delete all[s.id]; S.set('lyrics', all); } }]);
        if (r === 'ok') drawLy();
      } }, t ? 'עריכת מילים' : 'הוספת מילים אישיות')].filter(Boolean));
  };
  drawLy();
  el.append(section('מילים', lyBox));
  const by = arts[0] ? artistSongs(arts[0].id).filter((x) => x.id !== s.id).slice(0, 6) : [];
  if (by.length) el.append(section('עוד מאת ' + arts[0].name, songList(by), [href.artist(arts[0].id), 'לדף הזמר']));
  const same = alb ? albumSongs(alb.id).filter((x) => x.id !== s.id) : [];
  if (same.length) el.append(section('מאותו אלבום', songList(same), [href.album(alb.id), 'לדף האלבום']));
  const rel = related(s, 6).filter((x) => !by.includes(x) && !same.includes(x));
  if (rel.length) el.append(section('אולי יעניין אותך', songList(rel)));
  return { title: `${s.title} – ${arts[0] ? arts[0].name : s.artistText || ''}`, desc: `${s.title}${arts[0] ? ' מאת ' + arts[0].name : ''}. האזנה דרך נגן יוטיוב הרשמי.`, image: thumbUrl(s.youtubeId), el };
}

export function artistPage({ id }) {
  const a = C.by.artist.get(id);
  if (!a) return notFound('הזמר לא נמצא בקטלוג');
  const songs = artistSongs(id), ids = songs.map((s) => s.id), albs = C.albums.filter((x) => (x.artistIds || []).includes(id));
  const el = h('div', {}, crumbs([['בית', '#/'], ['זמרים', '#/artists'], [a.name]]),
    h('div', { class: 'page-head has-art' }, avatar(a, 'lg ph-art'), h('div', { class: 'ph-text' }, h('h1', {}, a.name), a.nameEn && h('p', { class: 'muted', dir: 'ltr' }, a.nameEn),
      h('p', { class: 'muted' }, [TYPE[a.type], nSongs(songs.length)].filter(Boolean).join(' · ')), a.bio && h('p', {}, a.bio)),
      songs.length ? playButtons(ids) : null));
  if (albs.length) el.append(section('אלבומים', h('div', { class: 'grid' }, albs.map(albumCard))));
  el.append(section('שירים', songs.length ? songList(songs, { from: 'artist:' + id }) : empty('אין עדיין שירים לזמר הזה.')));
  return { title: a.name, desc: `שירים ואלבומים של ${a.name}`, el };
}
export function albumPage({ id }) {
  const al = C.by.album.get(id);
  if (!al) return notFound('האלבום לא נמצא בקטלוג');
  const songs = albumSongs(id), arts = (al.artistIds || []).map((i) => C.by.artist.get(i)).filter(Boolean);
  const sub = h('p', { class: 'muted' });
  arts.forEach((a, i) => { if (i) sub.append(sep); sub.append(h('a', { href: href.artist(a.id) }, a.name)); });
  sub.append((al.year ? ' · ' + fmtYear(al.year) : '') + ' · ' + nSongs(songs.length));
  const el = h('div', {}, crumbs([['בית', '#/'], ['אלבומים', '#/albums'], [al.title]]),
    h('div', { class: 'page-head has-art' }, cover(al, 'lg ph-art'), h('div', { class: 'ph-text' }, h('h1', {}, al.title), sub), songs.length ? playButtons(songs.map((s) => s.id)) : null),
    songs.length ? songList(songs, { from: 'album:' + id }) : empty('אין שירים באלבום הזה בקטלוג.'));
  return { title: al.title, desc: `אלבום ${al.title}`, el };
}
export function playlistPage({ id }) {
  const pl = C.by.pl.get(id);
  if (!pl) return notFound('הפלייליסט לא נמצא');
  const songs = pl.songIds.map((i) => C.by.song.get(i)).filter(Boolean);
  const el = h('div', {}, crumbs([['בית', '#/'], ['פלייליסטים', '#/playlists'], [pl.title]]),
    h('div', { class: 'page-head has-art' }, plCover(pl, 'ph-art'), h('div', { class: 'ph-text' }, h('h1', {}, pl.title), pl.description && h('p', { class: 'muted' }, pl.description), h('p', { class: 'muted' }, nSongs(songs.length))), songs.length ? playButtons(songs.map((s) => s.id)) : null),
    songs.length ? songList(songs, { from: 'playlist:' + id }) : empty('הפלייליסט ריק.'));
  return { title: pl.title, desc: pl.description || `פלייליסט ${pl.title}`, el };
}

// ---- user playlists ----
export function myIndex() {
  const importBox = async () => {
    const ta = h('textarea', { 'aria-label': 'JSON', placeholder: 'הדביקו כאן JSON של פלייליסט' });
    const file = h('input', { type: 'file', accept: '.json,application/json', 'aria-label': 'קובץ' });
    file.addEventListener('change', async () => { if (file.files[0]) ta.value = await file.files[0].text(); });
    const r = await modal('ייבוא פלייליסט', h('div', {}, h('div', { class: 'field' }, file), ta), [{ label: 'ביטול', value: '' }, { label: 'ייבוא', primary: true, value: 'ok', fn: () => {
      try {
        const d = JSON.parse(ta.value), arr = d.type === 'nigun-playlist' ? [d] : d.playlists || [];
        let n = 0;
        for (const p of arr) { const ids = (p.songIds || []).filter((i) => typeof i === 'string' && C.by.song.has(i)); if (p.title) { S.createPl(String(p.title).slice(0, 80), ids); n++; } }
        if (!n) throw 0;
        toast('יובאו ' + n + ' פלייליסטים');
      } catch { toast('קובץ לא תקין'); return false; } } }]);
    if (r === 'ok') refresh();
  };
  const mine = S.pls();
  const el = h('div', {}, crumbs([['בית', '#/'], ['הפלייליסטים שלי']]), h('div', { class: 'page-head' }, h('h1', {}, 'הפלייליסטים שלי'),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn primary', onclick: async () => { const t = await promptBox('פלייליסט חדש', 'שם הפלייליסט'); if (t) navigate(href.my(S.createPl(t).id)); } }, icon('plus'), 'פלייליסט חדש'),
      h('button', { type: 'button', class: 'btn', onclick: importBox }, 'ייבוא'))),
    h('p', { class: 'muted' }, 'הפלייליסטים נשמרים בדפדפן הזה בלבד. כדי להעביר למכשיר אחר השתמשו בייצוא וייבוא.'),
    mine.length ? h('div', { class: 'grid wide' }, mine.map((p) => { const ss = p.songIds.map((i) => C.by.song.get(i)).filter(Boolean); return h('a', { class: 'card', href: href.my(p.id) }, plCover(p), h('div', { class: 'body' }, h('strong', {}, p.title), h('span', { class: 'muted' }, nSongs(ss.length)))); })) : empty('עדיין אין פלייליסטים אישיים.'));
  return { title: 'הפלייליסטים שלי', el };
}
export function myPage({ id }) {
  const p = S.pls().find((x) => x.id === id);
  if (!p) return notFound('הפלייליסט לא נמצא במכשיר הזה');
  const songs = p.songIds.map((i) => C.by.song.get(i)).filter(Boolean);
  const move = (i, d) => { S.updatePl(id, (x) => { const j = i + d; if (j < 0 || j >= x.songIds.length) return; [x.songIds[i], x.songIds[j]] = [x.songIds[j], x.songIds[i]]; }); refresh(); };
  const ul = h('ul', { class: 'songs' });
  songs.forEach((s, i) => ul.append(songRow(s, { list: songs.map((x) => x.id), from: 'my:' + id, extra: h('div', { class: 'row' },
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הזז למעלה', onclick: () => move(i, -1) }, icon('up')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הזז למטה', onclick: () => move(i, 1) }, icon('down')),
    h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הסר מהפלייליסט', onclick: () => { S.updatePl(id, (x) => { x.songIds = x.songIds.filter((z) => z !== s.id); }); refresh(); } }, icon('x'))) })));
  const exp = () => JSON.stringify({ type: 'nigun-playlist', version: 1, title: p.title, songIds: p.songIds }, null, 1);
  const el = h('div', {}, crumbs([['בית', '#/'], ['הפלייליסטים שלי', '#/my'], [p.title]]),
    h('div', { class: 'page-head' }, h('div', {}, h('h1', {}, p.title), h('p', { class: 'muted' }, `${nSongs(songs.length)} · נשמר במכשיר הזה`)), songs.length ? playButtons(songs.map((s) => s.id)) : null),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'btn sm', onclick: async () => { const t = await promptBox('שינוי שם', 'שם חדש', p.title); if (t) { S.updatePl(id, (x) => { x.title = t; }); refresh(); } } }, 'שינוי שם'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => download(`playlist-${id}.json`, exp()) }, 'ייצוא לקובץ'),
      h('button', { type: 'button', class: 'btn sm', onclick: () => copyText(exp(), 'JSON הועתק') }, 'העתק JSON'),
      h('button', { type: 'button', class: 'btn sm danger', onclick: async () => { if (await confirmBox('למחוק את הפלייליסט "' + p.title + '"?', 'מחיקה', true)) { S.deletePl(id); navigate('#/my'); } } }, 'מחיקה')),
    h('div', { class: 'section' }, songs.length ? ul : empty('הפלייליסט ריק. הוסיפו שירים מתפריט ה-⋯ ליד כל שיר.', h('a', { class: 'btn', href: '#/songs' }, 'לכל השירים'))));
  return { title: p.title, el };
}
