// Admin: catalog manager (search / add / edit / hide / feature / delete / restore) + bulk add + the shared entity editor.
import { h, debounce } from '../../util/dom.js';
import { dialog, confirmBox, field, textInput, select, checkbox, idPicker, msgLine, setMsg, errText } from './ui.js';

const ENT = [['songs', 'שירים'], ['artists', 'זמרים'], ['albums', 'אלבומים'], ['playlists', 'פלייליסטים'], ['categories', 'קטגוריות']];
const KINDS = [['studio', 'סטודיו'], ['live', 'הופעה חיה'], ['vocal', 'ווקאלי'], ['instrumental', 'אינסטרומנטלי'], ['kids', 'ילדים'], ['nigun', 'ניגון'], ['chazzanut', 'חזנות'], ['dance', 'ריקוד']];
const TYPES = [['solo', 'זמר'], ['choir', 'מקהלה'], ['group', 'להקה'], ['composer', 'יוצר / מלחין']];
const GROUPS = [['court', 'חצרות וזרמים'], ['style', 'סגנונות'], ['kind', 'סוגים'], ['occasion', 'אירועים ומועדים']];
const title = (e, x) => (e === 'artist' || e === 'category' ? x.name : x.title) || x.id;

/** options [{id,label}] with unique labels (a datalist maps label -> id) */
function opts(list, labelOf) {
  const seen = new Map();
  return list.map((x) => { let l = labelOf(x) || x.id; const n = seen.get(l) || 0; seen.set(l, n + 1); if (n) l += ` (${x.id})`; return { id: x.id, label: l }; });
}

/** Builds the edit form of one entity. read() returns the data object or throws Error(hebrew message). */
function buildForm(entity, init, m) {
  const rows = [];
  const add = (key, label, ctl, o = {}) => { rows.push(field(label, ctl.el || ctl, { cls: o.wide ? 'wide' : '' })); };
  const cats = m.categories.filter((c) => c.group !== 'occasion'), occ = m.categories.filter((c) => c.group === 'occasion');
  const artistOpts = opts(m.artists, (a) => a.name), catOpts = opts(cats, (c) => c.name), occOpts = opts(occ, (c) => c.name), allCat = opts(m.categories, (c) => c.name);
  const num = (v) => textInput(v == null ? '' : String(v), { type: 'number', min: 1800, max: 2100, inputmode: 'numeric' });
  const lines = [];
  const R = {};
  if (entity === 'song') {
    R.title = textInput(init.title || ''); R.titleEn = textInput(init.titleEn || '', { dir: 'ltr' });
    R.youtubeId = textInput(init.youtubeId || '', { dir: 'ltr', placeholder: 'קישור יוטיוב או מזהה בן 11 תווים' });
    R.artistIds = idPicker(artistOpts, init.artistIds || []);
    R.albumId = select([['', '— ללא —'], ...m.albums.map((a) => [a.id, a.title])], init.albumId || '');
    R.categories = idPicker(catOpts, (init.categories || []));
    R.occasions = idPicker(occOpts, init.occasions || []);
    R.kind = select(KINDS, init.kind || 'studio'); R.year = num(init.year);
    R.featured = checkbox('מומלץ (מוצג בדף הבית)', init.featured); R.hidden = checkbox('מוסתר מהאתר', init.hidden);
    add('title', 'שם השיר', R.title); add('titleEn', 'שם באנגלית', R.titleEn); add('youtubeId', 'קישור יוטיוב', R.youtubeId, { wide: true });
    add('artistIds', 'זמרים', R.artistIds, { wide: true }); add('albumId', 'אלבום', R.albumId); add('kind', 'סוג', R.kind);
    add('categories', 'קטגוריות', R.categories, { wide: true }); add('occasions', 'אירועים ומועדים', R.occasions, { wide: true }); add('year', 'שנה', R.year);
    lines.push(R.featured.el, R.hidden.el);
  } else if (entity === 'artist') {
    R.name = textInput(init.name || ''); R.nameEn = textInput(init.nameEn || '', { dir: 'ltr' }); R.type = select(TYPES, init.type || 'solo');
    R.aliases = h('textarea', { rows: 3, maxlength: 1600 }); R.aliases.value = (init.aliases || []).join('\n');
    R.tags = idPicker(allCat, init.tags || []); R.hidden = checkbox('מוסתר מהאתר', init.hidden);
    add('name', 'שם', R.name); add('nameEn', 'שם באנגלית', R.nameEn); add('type', 'סוג', R.type);
    add('aliases', 'כינויים (שורה לכל כינוי)', R.aliases, { wide: true }); add('tags', 'תגיות', R.tags, { wide: true }); lines.push(R.hidden.el);
  } else if (entity === 'album') {
    R.title = textInput(init.title || ''); R.titleEn = textInput(init.titleEn || '', { dir: 'ltr' }); R.artistIds = idPicker(artistOpts, init.artistIds || []);
    R.year = num(init.year); R.hidden = checkbox('מוסתר מהאתר', init.hidden);
    add('title', 'שם האלבום', R.title); add('titleEn', 'שם באנגלית', R.titleEn); add('artistIds', 'זמרים', R.artistIds, { wide: true }); add('year', 'שנה', R.year); lines.push(R.hidden.el);
  } else if (entity === 'playlist') {
    R.title = textInput(init.title || ''); R.desc = h('textarea', { rows: 3, maxlength: 500 }); R.desc.value = init.desc || '';
    R.songIds = idPicker(opts(m.songs, (s) => s.title), init.songIds || []);
    R.featured = checkbox('מומלץ', init.featured); R.hidden = checkbox('מוסתר מהאתר', init.hidden);
    add('title', 'שם הפלייליסט', R.title, { wide: true }); add('desc', 'תיאור', R.desc, { wide: true }); add('songIds', 'שירים (לפי סדר ההוספה)', R.songIds, { wide: true }); lines.push(R.featured.el, R.hidden.el);
  } else {
    R.name = textInput(init.name || ''); R.group = select(GROUPS, init.group || 'style'); R.hidden = checkbox('מוסתר מהאתר', init.hidden);
    add('name', 'שם', R.name); add('group', 'קבוצה', R.group); lines.push(R.hidden.el);
  }
  const el = h('div', { class: 'adm-form' }, ...rows, h('div', { class: 'wide' }, lines));
  const val = (k) => (R[k].get ? R[k].get() : R[k].value);
  const read = (host) => {
    const d = {};
    for (const k of Object.keys(R)) {
      let v = val(k);
      if (k === 'year') v = v === '' ? null : Number(v);
      else if (k === 'albumId') v = v || null;
      else if (k === 'aliases') v = String(v).split('\n').map((s) => s.trim()).filter(Boolean);
      d[k] = v;
    }
    if (d.youtubeId !== undefined) { const id = host.parseYoutube(d.youtubeId); if (!id) throw new Error('קישור יוטיוב לא תקין'); d.youtubeId = id; }
    if ((d.title !== undefined && !String(d.title).trim()) || (d.name !== undefined && !String(d.name).trim())) throw new Error('חסר שם');
    if (d.year != null && (!Number.isInteger(d.year) || d.year < 1800 || d.year > 2100)) throw new Error('שנה לא תקינה');
    return d;
  };
  return { el, read };
}

function model(env) {
  const m = env.api.getState().merged;
  return { songs: m.songs, artists: m.artists, albums: m.albums, playlists: m.playlists, categories: m.categories };
}

/** Opens the editor. mode 'new' | 'edit'. onSubmit(data, force) -> Promise (throw ApiError to show it). Resolves with the saved result or null. */
export async function openEditor(env, entity, existing, { heading, onSubmit, okLabel = 'שמירה' } = {}) {
  const f = buildForm(entity, existing || {}, model(env));
  const msg = msgLine();
  let result = null;
  const names = { song: 'שיר', artist: 'זמר', album: 'אלבום', playlist: 'פלייליסט', category: 'קטגוריה' };
  await dialog({ title: heading || ((existing ? 'עריכת ' : 'הוספת ') + names[entity]), cls: 'adm-dlg', body: h('div', {}, f.el, msg),
    actions: [{ label: 'ביטול', value: '' }, { label: okLabel, value: 'ok', primary: true, fn: async () => {
      let data;
      try { data = f.read(env.api); } catch (e) { setMsg(msg, e.message, 'err'); return false; }
      if (entity === 'song') {
        const dup = env.api.getState().merged.songs.find((s) => s.youtubeId === data.youtubeId && (!existing || s.id !== existing.id));
        if (dup && !(await confirmBox(`הסרטון כבר קיים בקטלוג בשם "${dup.title}". להוסיף בכל זאת?`, 'הוסף בכל זאת'))) return false;
        data.__force = !!dup;
      }
      const force = data.__force; delete data.__force;
      try { result = await onSubmit(data, force); } catch (e) {
        if (e.code === 'duplicate_youtube' && !force) { if (await confirmBox('הסרטון כבר קיים בקטלוג. להוסיף בכל זאת?', 'הוסף בכל זאת')) { try { result = await onSubmit(data, true); return; } catch (e2) { setMsg(msg, errText(e2), 'err'); return false; } } return false; }
        setMsg(msg, errText(e), 'err'); return false;
      }
    } }] });
  return result;
}

const PLURAL = { song: 'songs', artist: 'artists', album: 'albums', playlist: 'playlists', category: 'categories' };

export async function render(body, q, env) {
  const { api, ctx } = env;
  const st = api.getState();
  let ent = ENT.some((e) => e[0] === q.e) ? q.e : 'songs';
  let query = q.q || '', filt = q.f || 'all', shown = 60;
  const sing = api.singular(ent);
  const baseIds = () => new Set(st.base[ent].map((x) => x.id));
  const tabs = h('div', { class: 'chips', role: 'tablist', 'aria-label': 'סוג פריט' }, ENT.map(([k, l]) => h('a', { class: 'chip', role: 'tab', 'aria-selected': String(k === ent), href: '#/admin/catalog?e=' + k, ...(k === ent ? { 'aria-pressed': 'true' } : {}) }, l)));
  const search = h('input', { type: 'search', placeholder: 'חיפוש לפי שם, מזהה או קישור…', 'aria-label': 'חיפוש', value: query });
  const filter = select([['all', 'הכל'], ['hidden', 'מוסתרים'], ['featured', 'מומלצים'], ['changed', 'שונו / נוספו'], ['deleted', 'נמחקו']], filt);
  const list = h('ul', { class: 'adm-list' }), more = h('div', { class: 'pager' }), count = h('p', { class: 'muted', 'aria-live': 'polite' });
  const bar = h('div', { class: 'adm-bar' }, search, filter,
    h('button', { type: 'button', class: 'btn primary sm', onclick: () => addNew() }, '+ הוספה'),
    ent === 'songs' && h('button', { type: 'button', class: 'btn sm', onclick: () => bulkDialog(env, draw) }, 'הוספה מרוכזת מקישורים'));

  const artistName = (id) => { const a = st.merged.artists.find((x) => x.id === id); return a ? a.name : id; };
  const itemsFor = () => {
    const key = (id) => sing + ':' + id;
    if (filt === 'deleted') {
      return [...st.items.values()].filter((i) => i.entity === sing && i.deleted).map((i) => ({ ...(st.base[ent].find((x) => x.id === i.id) || { id: i.id }), ...i.data, __deleted: true }));
    }
    return st.merged[ent].filter((x) => {
      if (filt === 'hidden') return x.hidden;
      if (filt === 'featured') return x.featured;
      if (filt === 'changed') return st.items.has(key(x.id));
      return true;
    });
  };
  const matches = (x) => {
    if (!query) return true;
    const hay = [x.id, x.title, x.titleEn, x.name, x.nameEn, x.youtubeId, ...(x.artistIds || []).map(artistName)].filter(Boolean).join(' ').toLowerCase();
    return query.toLowerCase().split(/\s+/).every((w) => hay.includes(w));
  };

  async function save(item) { api.applyItem(item); draw(); }
  async function act(fn, okMsg) { try { await fn(); if (okMsg) ctx.toast(okMsg); } catch (e) { ctx.toast(errText(e)); } }
  function addNew() {
    openEditor(env, sing, null, { onSubmit: async (data, force) => (await api.post('/admin/catalog/' + ent, { data, force })).item }).then((item) => { if (item) { api.applyItem(item); ctx.toast('נוסף'); draw(); } });
  }
  function edit(x) {
    openEditor(env, sing, x, { onSubmit: async (data, force) => (await api.request('PATCH', `/admin/catalog/${ent}/${encodeURIComponent(x.id)}`, { body: { data, force } })).item }).then((item) => { if (item) { api.applyItem(item); ctx.toast('נשמר'); draw(); } });
  }
  const patch = (x, data, msg) => act(async () => { api.applyItem((await api.request('PATCH', `/admin/catalog/${ent}/${encodeURIComponent(x.id)}`, { body: { data } })).item); draw(); }, msg);
  async function del(x) {
    const isBase = baseIds().has(x.id);
    if (!(await confirmBox(`למחוק את "${title(sing, x)}"? ${isBase ? 'הפריט יוסר מהאתר (אפשר לשחזר מ"נמחקו").' : 'הפריט יימחק לצמיתות.'}`, 'מחק', true))) return;
    act(async () => {
      if (isBase) { const prev = st.items.get(sing + ':' + x.id); await api.request('DELETE', `/admin/catalog/${ent}/${encodeURIComponent(x.id)}`); api.applyItem({ entity: sing, id: x.id, deleted: true, data: prev ? prev.data : {} }); }
      else { await api.request('DELETE', `/admin/catalog/${ent}/${encodeURIComponent(x.id)}?mode=revert`); api.removeItem(sing, x.id); }
      draw();
    }, 'נמחק');
  }
  const revert = (x) => confirmBox('לבטל את כל השינויים ולחזור לנתוני המקור?', 'שחזר מקור').then((ok) => ok && act(async () => { await api.request('DELETE', `/admin/catalog/${ent}/${encodeURIComponent(x.id)}?mode=revert`); api.removeItem(sing, x.id); draw(); }, 'שוחזר'));
  const restore = (x) => act(async () => { await api.post(`/admin/catalog/${ent}/${encodeURIComponent(x.id)}/restore`); await api.reloadOverlay(); draw(); }, 'שוחזר');

  function row(x) {
    const ov = st.items.get(sing + ':' + x.id), isBase = baseIds().has(x.id);
    const tags = [x.__deleted && h('span', { class: 'tag bad' }, 'נמחק'), x.hidden && h('span', { class: 'tag warn' }, 'מוסתר'), x.featured && h('span', { class: 'tag good' }, 'מומלץ'),
      ov && !x.__deleted && h('span', { class: 'tag' }, isBase ? 'שונה' : 'חדש')];
    let sub = '';
    if (ent === 'songs') sub = (x.artistIds || []).map(artistName).join('، ') + (x.youtubeId ? ' · ' + x.youtubeId : '');
    else if (ent === 'albums') sub = (x.artistIds || []).map(artistName).join('، ');
    else if (ent === 'playlists') sub = (x.songIds || []).length + ' שירים';
    else if (ent === 'artists') sub = x.nameEn || '';
    else sub = x.group || '';
    const btn = (label, fn, cls = '') => h('button', { type: 'button', class: 'btn sm ' + cls, onclick: fn, 'aria-label': label + ': ' + title(sing, x) }, label);
    const acts = x.__deleted ? [btn('שחזור', () => restore(x))] : [
      btn('עריכה', () => edit(x)), btn(x.hidden ? 'הצגה' : 'הסתרה', () => patch(x, { hidden: !x.hidden }, x.hidden ? 'מוצג' : 'הוסתר')),
      (ent === 'songs' || ent === 'playlists') && btn(x.featured ? 'בטל מומלץ' : 'מומלץ', () => patch(x, { featured: !x.featured })),
      ov && isBase && btn('שחזר מקור', () => revert(x)), btn('מחיקה', () => del(x), 'danger'),
      ent === 'songs' && h('a', { class: 'btn sm', href: '#/song/' + x.id }, 'לדף')];
    return h('li', { class: 'adm-row' + (x.hidden || x.__deleted ? ' off' : '') }, h('div', {}, h('div', { class: 't' }, title(sing, x)), h('div', { class: 's' }, sub, tags)), h('div', { class: 'acts' }, acts));
  }
  function draw() {
    filt = filter.value; query = search.value.trim();
    const all = itemsFor().filter(matches);
    list.replaceChildren(...all.slice(0, shown).map(row));
    count.textContent = `מוצגים ${Math.min(shown, all.length)} מתוך ${all.length}`;
    more.replaceChildren(all.length > shown ? h('button', { type: 'button', class: 'btn', onclick: () => { shown += 60; draw(); } }, 'הצג עוד') : '');
    if (!all.length) list.append(h('li', { class: 'adm-row' }, 'לא נמצאו פריטים'));
  }
  search.addEventListener('input', debounce(() => { shown = 60; draw(); }, 150));
  filter.addEventListener('change', () => { shown = 60; draw(); });
  body.append(tabs, bar, count, list, more);
  draw();
}

/** Bulk add: one line per song: "<youtube link or id> | <title (optional)>" */
export async function bulkDialog(env, onDone) {
  const { api, ctx } = env, m = model(env);
  const ta = h('textarea', { rows: 8, dir: 'ltr', placeholder: 'https://youtu.be/XXXXXXXXXXX | שם השיר\nhttps://www.youtube.com/watch?v=YYYYYYYYYYY' });
  const artists = idPicker(opts(m.artists, (a) => a.name)), cats = idPicker(opts(m.categories, (c) => c.name)), kind = select(KINDS, 'studio'), msg = msgLine();
  const body = h('div', {}, h('p', { class: 'muted' }, 'שורה לכל שיר: קישור (או מזהה) ואחריו " | " ושם השיר. שורות בלי שם נשמרות כטיוטה מוסתרת לעריכה.'),
    field('קישורים', ta), field('זמרים (לכל השירים)', artists.el), field('קטגוריות (לכל השירים)', cats.el), field('סוג', kind), msg);
  await dialog({ title: 'הוספה מרוכזת', cls: 'adm-dlg', body, actions: [{ label: 'ביטול', value: '' }, { label: 'הוספה', value: 'ok', primary: true, fn: async () => {
    const known = new Set(m.songs.map((s) => s.youtubeId)), seen = new Set(), items = []; let skipped = 0;
    for (const line of ta.value.split('\n')) {
      if (!line.trim()) continue;
      const [link, ...rest] = line.split('|');
      const id = api.parseYoutube(link);
      if (!id || known.has(id) || seen.has(id)) { skipped++; continue; }
      seen.add(id); items.push({ url: id, title: rest.join('|').trim() });
    }
    if (!items.length) { setMsg(msg, skipped ? 'כל השורות לא תקינות או כבר קיימות בקטלוג' : 'לא הוזנו קישורים', 'err'); return false; }
    let created = 0;
    try {
      for (let i = 0; i < items.length; i += 100) {
        const r = await api.post('/admin/bulk', { items: items.slice(i, i + 100), defaults: { artistIds: artists.get(), categories: cats.get(), kind: kind.value } });
        created += r.created.length; skipped += r.skipped.length;
      }
    } catch (e) { setMsg(msg, errText(e), 'err'); return false; } finally { await api.reloadOverlay().catch(() => {}); }
    ctx.toast(`נוספו ${created}, דולגו ${skipped}`);
    onDone && onDone();
  } }] });
}
