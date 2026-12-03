// Admin panel (#/admin): dashboard, suggestions queue, catalog manager, reports, audit log, export/import.
// Rendered only for admins (the Worker re-checks the admin e-mail on every call). All text via h() (no innerHTML).
import { h } from '../../util/dom.js';
import { dialog, confirmBox, field, textInput, msgLine, setMsg, errText, fmtDate } from './ui.js';
import * as Cat from './catalog.js';

const TABS = [['dashboard', 'סקירה'], ['suggestions', 'הצעות'], ['catalog', 'קטלוג'], ['reports', 'דיווחים'], ['audit', 'יומן פעולות'], ['tools', 'ייצוא וייבוא']];
const REASON = { broken: 'הסרטון לא מתנגן', wrong: 'פרטים שגויים', duplicate: 'כפילות', inappropriate: 'תוכן לא מתאים', other: 'אחר' };
const ACTION_HE = { 'suggestion.approve': 'אישור הצעה', 'suggestion.reject': 'דחיית הצעה', 'bulk.add': 'הוספה מרוכזת', 'overlay.import': 'ייבוא', 'user.delete': 'מחיקת משתמש', 'song.hide': 'הסתרת שיר' };
const ytThumb = (id) => `https://i.ytimg.com/vi/${encodeURIComponent(id)}/mqdefault.jpg`;
const songTitle = (env, id) => { const s = env.api.getState().merged.songs.find((x) => x.id === id); return s ? s.title : id; };

export async function view(tab, q, env) {
  if (!TABS.some((t) => t[0] === tab)) return null;
  let stats;
  try { stats = await env.api.get('/admin/stats'); } catch (e) {
    return { title: 'ניהול', el: h('div', { class: 'empty' }, h('p', {}, e.status === 403 ? 'אין הרשאת ניהול לחשבון הזה.' : errText(e))) };
  }
  const badge = { suggestions: stats.pendingSuggestions, reports: stats.openReports };
  const nav = h('nav', { class: 'adm-tabs', 'aria-label': 'ניהול' }, TABS.map(([k, l]) => h('a', { href: k === 'dashboard' ? '#/admin' : '#/admin/' + k, ...(k === tab ? { 'aria-current': 'page' } : {}) }, l,
    badge[k] ? h('span', { class: 'adm-badge', 'aria-label': badge[k] + ' ממתינים' }, badge[k]) : null)));
  const body = h('div');
  const R = { dashboard, suggestions, catalog: Cat.render, reports, audit, tools };
  await R[tab](body, q, env, stats);
  return { title: 'ניהול', el: h('div', {}, h('h1', {}, 'ניהול האתר'), nav, body) };
}

function dashboard(body, q, env, s) {
  const m = env.api.getState().merged, hs = env.api.getState().health;
  const card = (n, label) => h('div', { class: 'adm-card' }, h('b', {}, String(n)), h('span', {}, label));
  const hiddenSongs = m.songs.filter((x) => x.hidden).length;
  body.append(
    h('div', { class: 'adm-cards' }, card(s.users, 'משתמשים רשומים'), card(s.newUsers7d, 'הצטרפו בשבוע האחרון'), card(s.favorites, 'מועדפים'), card(s.playlists, 'פלייליסטים של משתמשים'),
      card(s.pendingSuggestions, 'הצעות ממתינות'), card(s.openReports, 'דיווחים פתוחים'), card(m.songs.length - hiddenSongs, 'שירים באתר'), card(hiddenSongs, 'שירים מוסתרים'),
      card(m.artists.length, 'זמרים'), card(s.overrides, 'שינויים בקטלוג'), card(s.tombstones, 'פריטים שנמחקו')),
    h('div', { class: 'grid wide', style: null },
      listCard('השירים האהובים ביותר', s.topFavorites, (r) => h('li', {}, h('a', { href: '#/song/' + r.songId }, songTitle(env, r.songId)), ' · ', r.n)),
      listCard('שירים עם דיווחים פתוחים', s.topReported, (r) => h('li', {}, h('a', { href: '#/song/' + r.songId }, songTitle(env, r.songId)), ' · ', r.n))),
    hs && hs.configured && h('p', { class: 'muted' }, 'מצב השרת: ' + Object.entries(hs.configured).map(([k, v]) => `${k} ${v ? '✓' : '✗'}`).join('  ')));
}
function listCard(head, rows, mk) {
  return h('section', { class: 'adm-card' }, h('h2', {}, head), rows.length ? h('ol', {}, rows.map(mk)) : h('p', { class: 'muted' }, 'אין נתונים עדיין'));
}

/* ---------------------------------------------------------------- suggestions */
async function suggestions(body, q, env) {
  const { api, ctx } = env;
  let status = q.s || 'pending';
  const sel = h('select', { 'aria-label': 'סטטוס' }, [['pending', 'ממתינות'], ['approved', 'אושרו'], ['rejected', 'נדחו']].map(([v, l]) => h('option', { value: v }, l)));
  sel.value = status;
  const list = h('ul', { class: 'adm-list' });
  body.append(h('div', { class: 'adm-bar' }, sel), list);
  async function draw() {
    status = sel.value;
    list.replaceChildren(h('li', { class: 'adm-row' }, 'טוען…'));
    let items;
    try { items = (await api.get('/admin/suggestions?status=' + status)).items; } catch (e) { list.replaceChildren(h('li', { class: 'adm-row' }, errText(e))); return; }
    if (!items.length) return list.replaceChildren(h('li', { class: 'adm-row' }, 'אין הצעות'));
    list.replaceChildren(...items.map((s) => {
      const acts = status === 'pending' ? [h('button', { type: 'button', class: 'btn sm primary', onclick: () => approve(s) }, 'אישור…'), h('button', { type: 'button', class: 'btn sm danger', onclick: () => reject(s) }, 'דחייה')]
        : [h('span', { class: 'tag' }, s.reviewedBy || '')];
      return h('li', { class: 'adm-row has-thumb' },
        h('div', { class: 'thumb' }, h('img', { src: ytThumb(s.youtubeId), alt: '', loading: 'lazy' })),
        h('div', {}, h('div', { class: 't' }, s.title || '(ללא שם)', s.artist ? ' — ' + s.artist : ''),
          h('div', { class: 's' }, h('a', { href: 'https://www.youtube.com/watch?v=' + encodeURIComponent(s.youtubeId), target: '_blank', rel: 'noopener noreferrer' }, 'פתח ביוטיוב'), ' · ', s.email, ' · ', fmtDate(s.createdAt))),
        h('div', { class: 'acts' }, acts), s.note && h('div', { class: 'note' }, s.note));
    }));
  }
  async function approve(s) {
    const item = await Cat.openEditor(env, 'song', { title: s.title, youtubeId: s.youtubeId, kind: 'studio' }, {
      heading: 'אישור הצעה והוספה לקטלוג', okLabel: 'אשר והוסף',
      onSubmit: async (data, force) => api.post(`/admin/suggestions/${s.id}/approve`, { song: data, force }).then((r) => r.item),
    });
    if (item) { api.applyItem(item); ctx.toast('השיר נוסף לקטלוג'); draw(); }
  }
  async function reject(s) {
    const note = textInput('', { placeholder: 'סיבה (לא חובה)', maxlength: 300 });
    const r = await dialog({ title: 'דחיית הצעה', body: field('הערה', note), actions: [{ label: 'ביטול', value: '' }, { label: 'דחה', value: 'ok', danger: true }] });
    if (r !== 'ok') return;
    try { await api.post(`/admin/suggestions/${s.id}/reject`, { note: note.value }); ctx.toast('ההצעה נדחתה'); draw(); } catch (e) { ctx.toast(errText(e)); }
  }
  sel.addEventListener('change', draw);
  draw();
}

/* ---------------------------------------------------------------- reports */
async function reports(body, q, env) {
  const { api, ctx } = env;
  const sel = h('select', { 'aria-label': 'סטטוס' }, [['open', 'פתוחים'], ['resolved', 'טופלו'], ['dismissed', 'נדחו']].map(([v, l]) => h('option', { value: v }, l)));
  const list = h('ul', { class: 'adm-list' });
  body.append(h('div', { class: 'adm-bar' }, sel), list);
  async function review(r, status, hide) {
    if (hide && !(await confirmBox('להסתיר את השיר מהאתר ולסמן את הדיווח כטופל?', 'הסתר', true))) return;
    try {
      await api.post(`/admin/reports/${r.id}/review`, { status, hide: !!hide });
      if (hide) await api.reloadOverlay();
      ctx.toast('עודכן'); draw();
    } catch (e) { ctx.toast(errText(e)); }
  }
  async function draw() {
    list.replaceChildren(h('li', { class: 'adm-row' }, 'טוען…'));
    let items;
    try { items = (await api.get('/admin/reports?status=' + sel.value)).items; } catch (e) { list.replaceChildren(h('li', { class: 'adm-row' }, errText(e))); return; }
    if (!items.length) return list.replaceChildren(h('li', { class: 'adm-row' }, 'אין דיווחים'));
    list.replaceChildren(...items.map((r) => h('li', { class: 'adm-row' },
      h('div', {}, h('div', { class: 't' }, h('a', { href: '#/song/' + r.songId }, songTitle(env, r.songId))),
        h('div', { class: 's' }, h('span', { class: 'tag warn' }, REASON[r.reason] || r.reason), r.email, ' · ', fmtDate(r.createdAt))),
      h('div', { class: 'acts' }, r.status === 'open' ? [
        h('button', { type: 'button', class: 'btn sm', onclick: () => review(r, 'resolved') }, 'טופל'),
        h('button', { type: 'button', class: 'btn sm', onclick: () => review(r, 'dismissed') }, 'דחה'),
        h('button', { type: 'button', class: 'btn sm danger', onclick: () => review(r, 'resolved', true) }, 'הסתר שיר')] : [h('span', { class: 'tag' }, r.reviewedBy || '')]),
      r.note && h('div', { class: 'note' }, r.note))));
  }
  sel.addEventListener('change', draw);
  draw();
}

/* ---------------------------------------------------------------- audit log */
async function audit(body, q, env) {
  const tbody = h('tbody'), more = h('div', { class: 'pager' });
  body.append(h('div', { class: 'adm-scroll' }, h('table', { class: 'adm-table' }, h('thead', {}, h('tr', {}, ['זמן', 'מבצע', 'פעולה', 'פריט', 'פרטים'].map((t) => h('th', { scope: 'col' }, t)))), tbody)), more);
  let before = '';
  async function load() {
    try {
      const r = await env.api.get('/admin/audit?limit=100' + (before ? '&before=' + before : ''));
      r.items.forEach((a) => tbody.append(h('tr', {}, h('td', {}, fmtDate(a.ts)), h('td', {}, a.actor), h('td', {}, ACTION_HE[a.action] || a.action), h('td', {}, [a.entity, a.entity_id].filter(Boolean).join(' / ')), h('td', { class: 'd' }, a.detail))));
      if (!tbody.children.length) tbody.append(h('tr', {}, h('td', { colspan: 5 }, 'היומן ריק')));
      before = r.items.length ? r.items[r.items.length - 1].id : before;
      more.replaceChildren(r.items.length === 100 ? h('button', { type: 'button', class: 'btn', onclick: load }, 'הצג עוד') : '');
    } catch (e) { more.textContent = errText(e); }
  }
  load();
}

/* ---------------------------------------------------------------- export / import */
function tools(body, q, env) {
  const { api, ctx } = env, msg = msgLine();
  const file = h('input', { type: 'file', accept: 'application/json,.json', 'aria-label': 'קובץ ייבוא' });
  const exportBtn = h('button', { type: 'button', class: 'btn primary', onclick: async () => {
    try {
      const data = await api.get('/admin/export');
      const a = h('a', { href: URL.createObjectURL(new Blob([JSON.stringify(data, null, 1)], { type: 'application/json' })), download: `nigun-overlay-${new Date().toISOString().slice(0, 10)}.json` });
      document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
      setMsg(msg, `יוצאו ${data.items.length} פריטים`, 'ok');
    } catch (e) { setMsg(msg, errText(e), 'err'); }
  } }, 'ייצוא שינויי הקטלוג (JSON)');
  const importBtn = h('button', { type: 'button', class: 'btn', onclick: async () => {
    const f = file.files[0];
    if (!f) return setMsg(msg, 'בחרו קובץ JSON', 'err');
    let items;
    try { const j = JSON.parse(await f.text()); items = Array.isArray(j) ? j : j.items; if (!Array.isArray(items) || !items.length) throw new Error('x'); } catch { return setMsg(msg, 'הקובץ אינו קובץ ייצוא תקין', 'err'); }
    if (!(await confirmBox(`לייבא ${items.length} פריטים? פריטים קיימים באותו מזהה יוחלפו.`, 'ייבוא'))) return;
    try {
      for (let i = 0; i < items.length; i += 300) await api.post('/admin/import', { items: items.slice(i, i + 300).map((x) => ({ entity: x.entity, id: x.id, data: x.data, deleted: !!x.deleted })) });
      await api.reloadOverlay(); setMsg(msg, 'הייבוא הושלם', 'ok'); ctx.toast('הייבוא הושלם');
    } catch (e) { setMsg(msg, errText(e), 'err'); }
  } }, 'ייבוא מקובץ');
  body.append(
    h('section', { class: 'section' }, h('h2', {}, 'ייצוא'), h('p', { class: 'muted' }, 'כל השינויים שבוצעו בפאנל (הוספות, עריכות, הסתרות ומחיקות) נשמרים בשרת כשכבה מעל data/catalog.json. אפשר לייצא אותם ולשלב אותם לקובץ הקטלוג הקבוע:'),
      h('pre', { class: 'lyrics', dir: 'ltr' }, 'python tools/apply_overlay.py nigun-overlay-YYYY-MM-DD.json'),
      h('p', { class: 'muted' }, 'לאחר מכן מעלים את data/catalog.json המעודכן ל-GitHub. (אפשר אחר כך לנקות את השכבה בשרת, אך אין חובה.)'), exportBtn),
    h('section', { class: 'section' }, h('h2', {}, 'ייבוא'), h('p', { class: 'muted' }, 'שחזור או העברת שכבה מקובץ ייצוא קודם.'), field('קובץ', file), importBtn), msg);
}
