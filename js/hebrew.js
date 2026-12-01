// Hebrew-aware text normalisation + Hebrew year (gematria).
const FIN = { 'ך': 'כ', 'ם': 'מ', 'ן': 'נ', 'ף': 'פ', 'ץ': 'צ' };
export function norm(s) {
  return String(s ?? '')
    .normalize('NFKD')
    .replace(/[\u0591-\u05C7\u0300-\u036f]/g, '')           // niqqud, ta'amim, Latin accents
    .replace(/[\u05F3\u05F4"'`’‘“”״׳\-–—_.,!?:;()\[\]\/\\|&]/g, '') // geresh, gershayim, quotes, hyphens...
    .replace(/[ךםןףץ]/g, (c) => FIN[c])
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .trim();
}
const G = [[400,'ת'],[300,'ש'],[200,'ר'],[100,'ק'],[90,'צ'],[80,'פ'],[70,'ע'],[60,'ס'],[50,'נ'],[40,'מ'],[30,'ל'],[20,'כ'],[10,'י'],[9,'ט'],[8,'ח'],[7,'ז'],[6,'ו'],[5,'ה'],[4,'ד'],[3,'ג'],[2,'ב'],[1,'א']];
function gematria(n) {
  let s = '';
  while (n > 0) {
    if (n === 15) { s += 'טו'; break; }
    if (n === 16) { s += 'טז'; break; }
    for (const [v, c] of G) if (n >= v) { s += c; n -= v; break; }
  }
  return s.length > 1 ? s.slice(0, -1) + '״' + s.slice(-1) : s + '׳';
}
// Gregorian year -> Hebrew year in letters (approximation by year number; e.g. 2025 -> תשפ״ה)
export function hebYear(g) { return g ? gematria((g + 3760) % 1000) : ''; }
export function fmtYear(y) { return y ? `${y} · ${hebYear(y)}` : ''; }
