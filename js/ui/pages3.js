import { h } from '../util/dom.js';
import { YT_RE } from '../util/dom.js';
import * as S from '../store.js';
import * as Pl from '../player.js';
import { C, KIND, GROUP } from '../catalog.js';
import { build } from '../catalog.js';
import { buildIndex } from '../search.js';
import { refresh } from '../router.js';
import config from '../config.js';
import { crumbs, copyText, toast, confirmBox, thumbUrl, href, empty, songList } from './common.js';
import { pageHead } from './pages1.js';

export function extractIds(text) {
  const out = [];
  for (const m of String(text).matchAll(/(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^\s]*&)?v=|embed\/|shorts\/|v\/|live\/)|music\.youtube\.com\/watch\?(?:[^\s]*&)?v=)([A-Za-z0-9_-]{11})/g)) {
    if (YT_RE.test(m[1]) && !out.includes(m[1])) out.push(m[1]);
  }
  return out;
}
async function tryOembed(id) {
  try {
    const r = await fetch('https://www.youtube.com/oembed?format=json&url=' + encodeURIComponent('https://www.youtube.com/watch?v=' + id));
    if (!r.ok) return null;
    const d = await r.json();
    return { title: String(d.title || ''), author: String(d.author_name || '') };
  } catch { return null; }
}
const reload = () => { build(); buildIndex(); };

export function addPage() {
  const ta = h('textarea', { id: 'links', placeholder: 'הדביקו קישור אחד או יותר, כל קישור בשורה', 'aria-label': 'קישורי יוטיוב' });
  const forms = h('div', {});
  const mine = h('div', {});
  const catOpts = C.categories.map((c) => [c.id, c.name]);
  const drawMine = () => {
    const us = S.get('usongs', []);
    mine.replaceChildren(...[h('h2', {}, 'השירים שלי (' + us.length + ')'),
      us.length ? songList(us.map((s) => C.by.song.get(s.id)).filter(Boolean)) : empty('עוד לא הוספתם שירים אישיים.'),
      us.length ? h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => {
        const out = exportUser(us);
        const box = h('textarea', { 'aria-label': 'JSON לייצוא', readonly: true, value: out });
        mine.append(h('div', { class: 'section' }, h('p', { class: 'muted' }, 'להדביק בקובץ data/catalog.json (השירים בתוך "songs", הזמרים בתוך "artists"), ואז לבדוק עם tools/validate_catalog.py.'), box,
          h('button', { class: 'btn', type: 'button', onclick: () => copyText(out, 'הועתק') }, 'העתק')));
      } }, 'ייצוא JSON לקטלוג')) : null].filter(Boolean));
  };
  const addForm = async (id) => {
    if (C.songs.some((s) => s.youtubeId === id)) { const ex = C.songs.find((s) => s.youtubeId === id); forms.append(h('p', {}, 'כבר קיים בקטלוג: ', h('a', { class: 'u', href: href.song(ex.id) }, ex.title))); return; }
    const t = h('input', { type: 'text', id: 't' + id, required: true }), a = h('input', { type: 'text', id: 'a' + id }), y = h('input', { type: 'number', id: 'y' + id, min: 1900, max: 2100 });
    const k = h('select', { id: 'k' + id }, Object.entries(KIND).map(([v, n]) => h('option', { value: v }, n)));
    const c = h('select', { id: 'c' + id, multiple: true, size: 5 }, catOpts.map(([v, n]) => h('option', { value: v }, n)));
    const form = h('form', { class: 'card body' },
      h('img', { src: thumbUrl(id), alt: '', width: 320, height: 180, loading: 'lazy' }),
      h('div', { class: 'field' }, h('label', { for: 't' + id }, 'שם השיר'), t), h('div', { class: 'field' }, h('label', { for: 'a' + id }, 'זמר'), a),
      h('div', { class: 'field' }, h('label', { for: 'k' + id }, 'סוג'), k), h('div', { class: 'field' }, h('label', { for: 'y' + id }, 'שנה (אופציונלי)'), y),
      h('div', { class: 'field' }, h('label', { for: 'c' + id }, 'קטגוריות (Ctrl לבחירה מרובה)'), c),
      h('button', { class: 'btn primary', type: 'submit' }, 'שמירה'));
    form.addEventListener('submit', (e) => {
      e.preventDefault();
      if (!t.value.trim()) return t.focus();
      const us = S.get('usongs', []);
      us.push({ id: 'u-' + id, title: t.value.trim().slice(0, 200), titleEn: '', artistIds: [], artistText: a.value.trim().slice(0, 100), albumId: null,
        categories: [...c.selectedOptions].map((o) => o.value), occasions: [], kind: k.value, year: y.value ? +y.value : null, youtubeId: id, addedAt: new Date().toISOString().slice(0, 10) });
      S.set('usongs', us); reload(); form.remove(); drawMine(); toast('נשמר');
    });
    forms.append(form);
    tryOembed(id).then((o) => { if (o && !t.value) { t.value = o.title; if (!a.value) a.value = o.author; } });
  };
  const go = h('button', { class: 'btn primary', type: 'button', onclick: () => {
    const ids = extractIds(ta.value);
    forms.replaceChildren();
    if (!ids.length) return toast('לא זוהו קישורי יוטיוב תקינים');
    ids.forEach(addForm);
  } }, 'זיהוי קישורים');
  drawMine();
  return { title: 'הוספת שיר', desc: 'הוספת שירים אישיים מקישורי יוטיוב.', el: h('div', {}, pageHead([['בית', '#/'], ['הוספת שיר']], 'הוספת שיר', 'השירים נשמרים בדפדפן שלכם בלבד, ואפשר לייצא אותם להוספה לקטלוג.'),
    h('div', { class: 'field' }, h('label', { for: 'links' }, 'קישורי יוטיוב'), ta), go, forms, h('div', { class: 'section' }, mine)) };
}
function exportUser(us) {
  const arts = [], seen = new Map();
  const songs = us.map((s) => {
    let ids = [];
    if (s.artistText) {
      if (!seen.has(s.artistText)) { const aid = 'x-' + [...s.artistText].reduce((h2, c) => ((h2 * 31 + c.charCodeAt(0)) >>> 0), 7).toString(36); seen.set(s.artistText, aid); arts.push({ id: aid, name: s.artistText, nameEn: '', aliases: [], type: 'solo', tags: [] }); }
      ids = [seen.get(s.artistText)];
    }
    return { id: 'x-' + s.youtubeId.toLowerCase().replace(/[^a-z0-9]/g, ''), title: s.title, titleEn: s.titleEn || '', artistIds: ids, albumId: null, categories: s.categories || [], occasions: [], kind: s.kind, year: s.year, youtubeId: s.youtubeId, durationSec: null, credits: {}, featured: false, addedAt: s.addedAt };
  });
  return JSON.stringify({ artists: arts, songs }, null, 1);
}

export function aboutPage() {
  const rm = config.issuesUrl ? h('a', { class: 'u', href: config.issuesUrl, rel: 'noopener noreferrer', target: '_blank' }, 'פתחו פנייה בעמוד ה-Issues של הפרויקט') : 'פתחו Issue בריפו של האתר ב-GitHub';
  const el = h('div', {}, pageHead([['בית', '#/'], ['אודות']], 'אודות האתר'),
    h('div', { class: 'section' }, h('h2', {}, 'מה זה'), h('p', {}, 'ניגון הוא קטלוג מסודר ונקי של מוזיקה חסידית וחרדית: שירים, זמרים, אלבומים ופלייליסטים, עם נגן רציף. בלי פרסומות, בלי חלונות קופצים ובלי מעקב.')),
    h('div', { class: 'section' }, h('h2', {}, 'זכויות יוצרים'), h('p', {}, 'האתר לא מארח ולא מעתיק אודיו או וידאו. כל שיר מושמע דרך נגן יוטיוב הרשמי המוטמע, מהעלאות שפורסמו ביוטיוב. כל הזכויות על היצירות והביצועים שייכות ליוצריהן ולבעלי הזכויות. הנגן נשאר גלוי בזמן ההשמעה, וניתן תמיד לצפות בסרטון ביוטיוב.')),
    h('div', { class: 'section' }, h('h2', {}, 'בקשות הסרה ותיקון'), h('p', {}, 'בעלי זכויות, או מי שמצא שיר שגוי או לא מתאים: ', rm, '. נטפל בכל פנייה.')),
    h('div', { class: 'section' }, h('h2', {}, 'פרטיות'), h('p', {}, 'האתר לא משתמש בכלי ניתוח, בעוגיות פרסום או במעקב. מועדפים, היסטוריה, פלייליסטים והגדרות נשמרים בדפדפן שלכם בלבד (localStorage). נגן יוטיוב נטען מהדומיין youtube-nocookie.com.')),
    h('div', { class: 'section' }, h('h2', {}, 'מדיניות התוכן'), h('p', {}, 'הקטלוג מתמקד במוזיקה חסידית וחרדית. כברירת מחדל לא נכללים שירי סולו של נשים, מוזיקה כללית, יצירות AI ומיקסים של תקליטנים.')));
  return { title: 'אודות', desc: 'על האתר, זכויות יוצרים ופרטיות.', el };
}

export function settingsPage() {
  const st = S.settings();
  const radio = (name, val, label) => h('label', { class: 'chip' }, h('input', { type: 'radio', name, value: val, checked: String(st[name === 'theme' ? 'theme' : 'size']) === String(val), onchange: () => S.setSetting(name === 'theme' ? 'theme' : 'size', name === 'theme' ? val : +val) }), ' ' + label);
  const sleep = h('select', { id: 'sleep', onchange: (e) => { Pl.sleep(+e.target.value); toast(+e.target.value ? 'טיימר שינה הופעל' : 'טיימר שינה בוטל'); } },
    [[0, 'כבוי'], [15, '15 דקות'], [30, '30 דקות'], [60, 'שעה']].map(([v, n]) => h('option', { value: v }, n)));
  const el = h('div', {}, pageHead([['בית', '#/'], ['הגדרות']], 'הגדרות'),
    h('div', { class: 'section' }, h('h2', {}, 'מראה'), h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'ערכת נושא' }, radio('theme', 'auto', 'אוטומטי'), radio('theme', 'light', 'בהיר'), radio('theme', 'dark', 'כהה'))),
    h('div', { class: 'section' }, h('h2', {}, 'תמונות'), h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'תמונות' },
      [['normal', 'רגילות (מסרטוני YouTube)'], ['abstract', 'מופשטות בלבד (עטיפות מצוירות, בלי תמונות מסרטונים)'], ['off', 'כבויות']].map(([v, n]) =>
        h('label', { class: 'chip' }, h('input', { type: 'radio', name: 'images', value: v, checked: S.imgMode() === v, onchange: () => S.setSetting('images', v) }), ' ' + n))),
      h('p', { class: 'muted' }, 'במצב "מופשטות" לא נטענות תמונות ממוזערות של סרטונים (שעשויות לכלול אנשים). מוצגות רק איורים מצוירים וצבעים.')),
    h('div', { class: 'section' }, h('h2', {}, 'גודל טקסט'), h('div', { class: 'chips', role: 'radiogroup', 'aria-label': 'גודל טקסט' }, radio('size', 1, 'רגיל'), radio('size', 1.15, 'גדול'), radio('size', 1.3, 'גדול מאוד'))),
    h('div', { class: 'section' }, h('h2', {}, 'טיימר שינה'), h('div', { class: 'field' }, h('label', { for: 'sleep' }, 'עצירת ההשמעה אחרי'), sleep)),
    h('div', { class: 'section' }, h('h2', {}, 'קיצורי מקלדת'), h('div', { class: 'kbd' }, ...shortcuts().flatMap(([k, d]) => [h('kbd', {}, k), d]))),
    h('div', { class: 'section' }, h('h2', {}, 'נתונים מקומיים'), h('p', { class: 'muted' }, 'מועדפים, היסטוריה, פלייליסטים ושירים אישיים נשמרים בדפדפן הזה בלבד.'),
      h('button', { class: 'btn danger', type: 'button', onclick: async () => { if (await confirmBox('למחוק את כל הנתונים המקומיים (מועדפים, היסטוריה, פלייליסטים, שירים אישיים)?', 'מחיקה', true)) { ['favs', 'hist', 'pls', 'usongs', 'lyrics', 'queue', 'qidx', 'pos', 'unavail'].forEach((k) => S.del(k)); location.reload(); } } }, 'מחיקת כל הנתונים')));
  return { title: 'הגדרות', el };
}
export const shortcuts = () => [['רווח', 'ניגון / השהיה'], ['→ / ←', 'קדימה / אחורה 5 שניות'], ['N / P', 'שיר הבא / קודם'], ['M', 'השתקה'], ['L', 'מועדף'], ['/', 'חיפוש'], ['?', 'עזרה']];
