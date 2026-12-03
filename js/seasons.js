// Season awareness: maps today's Hebrew date to the holiday strip shown on the home page.
// Preview: add ?season=pesach or ?date=2027-03-23 (in the hash query or in location.search).

export const SEASONS = [
  { id: 'chanukah', name: 'חנוכה', greeting: 'חנוכה שמח — השירים של החג', desc: 'מעוז צור, הנרות הללו, סביבונים ומחרוזות חנוכה לשמונת ימי האורה.', allLabel: 'לכל שירי חנוכה' },
  { id: 'purim', name: 'פורים', greeting: 'פורים שמח — השירים של החג', desc: 'מחרוזות פורים, ונהפוך הוא ושירי משנכנס אדר מרבים בשמחה.', allLabel: 'לכל שירי פורים' },
  { id: 'pesach', name: 'פסח', greeting: 'חג פסח כשר ושמח — שירי החג', desc: 'שירי סדר פסח, הגדה, דיינו וחד גדיא לליל הסדר ולכל החג.', allLabel: 'לכל שירי פסח' },
  { id: 'shavuot', name: 'שבועות', greeting: 'חג שבועות שמח — שירי החג', desc: 'שירי שבועות ומתן תורה לחג מתן תורתנו.', allLabel: 'לכל שירי שבועות' },
  { id: 'sukkot', name: 'סוכות ושמחת תורה', greeting: 'חג סוכות שמח — שירי החג', desc: 'שירי סוכות, הושענות, אושפיזין והקפות לשמחת תורה.', allLabel: 'לכל שירי סוכות' },
  { id: 'yamim-noraim', name: 'אלול והימים הנוראים', greeting: 'ימי רחמים ורצון — שירי הימים הנוראים', desc: 'סליחות, אבינו מלכנו, כל נדרי ושירי תשובה לימי הרחמים והרצון.', allLabel: 'לכל שירי הימים הנוראים' },
  { id: 'shabbat', name: 'שבת', greeting: 'שבת שלום — זמירות ושירי שבת', desc: 'זמירות ושירי שבת לשולחן השבת, מליל שישי ועד מוצאי שבת.', allLabel: 'לכל שירי שבת' },
  { id: 'omer', name: 'ספירה ובין המצרים', greeting: 'ימי הספירה ובין המצרים — שירים ווקאליים', desc: 'שירים בקול בלבד, ללא כלי נגינה — לימי הספירה ולשלושת השבועות.', allLabel: 'לכל השירים הווקאליים' },
].map((s) => ({ ...s, playlist: 'auto-season-' + s.id }));
export const seasonById = (id) => SEASONS.find((s) => s.id === id);

const MONTHS = [[/^tishr/, 'Tishri'], [/^[hc]h?eshvan/, 'Heshvan'], [/^kislev/, 'Kislev'], [/^tevet|^tebeth/, 'Tevet'], [/^shevat|^shvat/, 'Shevat'],
  [/^adar\s*(i|1)$/, 'AdarI'], [/^adar\s*(ii|2)$/, 'AdarII'], [/^adar$/, 'Adar'], [/^nisan/, 'Nisan'], [/^iyar/, 'Iyar'], [/^sivan/, 'Sivan'],
  [/^tam+uz/, 'Tamuz'], [/^av$/, 'Av'], [/^elul/, 'Elul']];
const fmt = new Intl.DateTimeFormat('en-u-ca-hebrew', { day: 'numeric', month: 'long', year: 'numeric' });
export function hebDate(date) {
  const p = Object.fromEntries(fmt.formatToParts(date).map((x) => [x.type, x.value]));
  const raw = String(p.month || '').toLowerCase().trim();
  const m = (MONTHS.find(([rx]) => rx.test(raw)) || [0, raw])[1];
  return { d: parseInt(p.day, 10), m, y: parseInt(p.year, 10) };
}

const ORD = ['ראשון', 'שני', 'שלישי', 'רביעי', 'חמישי', 'שישי', 'שביעי', 'שמיני', 'תשיעי'];
const isAdar = (m) => m === 'Adar' || m === 'AdarII';
const is = (m, d) => (h) => (m === 'Adar' ? isAdar(h.m) : h.m === m) && h.d === d;
// start/end: matchers on a Hebrew date; len: days when there is no end; pre: how many days before the start it is "approaching"
const WINDOWS = [
  { id: 'chanukah', base: 90, start: is('Kislev', 25), len: 8, pre: 15, active: (n) => `היום ה${ORD[n - 1]} של חנוכה` },
  { id: 'purim', base: 90, start: is('Adar', 14), len: 2, pre: 13, active: (n) => (n === 1 ? 'פורים — היום!' : 'שושן פורים') },
  { id: 'pesach', base: 90, start: is('Nisan', 15), len: 8, pre: 14, active: (n) => (n === 1 || n === 8 ? `היום ה${ORD[n - 1]} של פסח` : n === 7 ? 'שביעי של פסח' : 'חול המועד פסח') },
  { id: 'shavuot', base: 90, start: is('Sivan', 6), len: 2, pre: 5, active: (n) => `היום ה${ORD[n - 1]} של שבועות` },
  { id: 'sukkot', base: 90, start: is('Tishri', 15), len: 9, pre: 4, active: (n) => (n === 8 ? 'שמיני עצרת' : n === 9 ? 'שמחת תורה' : `היום ה${ORD[n - 1]} של סוכות`) },
  { id: 'yamim-noraim', base: 80, start: is('Elul', 1), end: is('Tishri', 10), pre: 0, active: (n, h) => (h.m === 'Elul' ? 'חודש אלול — ימי הרחמים והסליחות' : h.d === 1 || h.d === 2 ? 'ראש השנה' : h.d === 10 ? 'יום הכיפורים' : 'עשרת ימי תשובה') },
  { id: 'omer', base: 40, start: is('Nisan', 16), end: is('Sivan', 5), pre: 0, active: (n) => `ימי ספירת העומר — היום ה־${n} בעומר` },
  { id: 'omer', base: 40, start: is('Tamuz', 17), end: is('Av', 9), pre: 0, active: () => 'בין המצרים — שלושת השבועות' },
];
const DAY = 864e5;
const noon = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12);

export function seasonOverride() {
  const q = new URLSearchParams(location.search);
  const hq = location.hash.includes('?') ? new URLSearchParams(location.hash.slice(location.hash.indexOf('?') + 1)) : new URLSearchParams();
  const get = (k) => hq.get(k) || q.get(k);
  const out = {}, dt = get('date'), s = get('season');
  if (dt && /^\d{4}-\d{2}-\d{2}$/.test(dt)) { const [y, m, d] = dt.split('-').map(Number); out.date = new Date(y, m - 1, d, 12); }
  if (s && seasonById(s)) out.season = s;
  return out;
}

function ent(id, active, status, priority, days) {
  const s = seasonById(id);
  return { id, name: s.name, greeting: s.greeting, playlist: s.playlist, active, status, priority, days };
}

// All active / approaching seasons for `date`, highest priority first.
export function currentSeasons(date = new Date(), { useOverride = true } = {}) {
  const ov = useOverride ? seasonOverride() : {};
  if (ov.season) return [ent(ov.season, true, 'תצוגה מקדימה של המועד', 999, 0)];
  const now = ov.date || date;
  const hasTime = !ov.date;
  const base = noon(now), cache = new Map();
  const at = (i) => { if (!cache.has(i)) cache.set(i, hebDate(new Date(base.getTime() + i * DAY))); return cache.get(i); };
  const out = [];
  for (const w of WINDOWS) {
    let hit = null;
    for (let i = -60; i <= 60 && !hit; i++) {
      if (!w.start(at(i))) continue;
      let endI = i + (w.len || 0) - 1;
      if (w.end) { endI = i; while (endI < 100 && !w.end(at(endI))) endI++; }
      if (endI >= 0 && i <= 0) hit = { n: -i + 1, h: at(0) };          // active (start <= today <= end)
      else if (i > 0 && i <= w.pre) hit = { pre: i };                  // approaching
    }
    if (!hit) continue;
    if (hit.pre) {
      const e = hit.pre; // days until the first day; the holiday begins the evening before
      const st = e === 1 ? 'החג מתחיל הערב' : e === 2 ? 'החג מתחיל מחר בערב' : e === 3 ? 'החג מתחיל בעוד יומיים' : `החג מתחיל בעוד ${e - 1} ימים`;
      out.push(ent(w.id, false, st, w.base, e));
    } else out.push(ent(w.id, true, w.active(hit.n, hit.h), w.base + 10, 0));
  }
  const dow = now.getDay(), hr = hasTime ? now.getHours() : 12;
  if ((dow === 4 && hr >= 12) || dow === 5 || dow === 6) out.push(ent('shabbat', true, dow === 6 ? 'שבת שלום' : dow === 5 ? 'ערב שבת — שבת שלום' : 'השבת מתקרבת', 20, 0));
  return out.sort((a, b) => b.priority - a.priority);
}
