// localStorage wrapper (every access guarded: private mode / blocked storage must not break the site).
const P = 'nigun:';
const subs = new Set();
export const on = (f) => (subs.add(f), () => subs.delete(f));
export function get(k, d) {
  try { const v = localStorage.getItem(P + k); return v == null ? d : JSON.parse(v); } catch { return d; }
}
export function set(k, v, silent) {
  try { localStorage.setItem(P + k, JSON.stringify(v)); } catch { /* storage unavailable */ }
  if (!silent) subs.forEach((f) => f(k));
}
export function del(k) { try { localStorage.removeItem(P + k); } catch {} subs.forEach((f) => f(k)); }

// favourites
export const favs = () => get('favs', []);
export const isFav = (id) => favs().includes(id);
export function toggleFav(id) {
  const f = favs(), i = f.indexOf(id);
  if (i < 0) f.unshift(id); else f.splice(i, 1);
  set('favs', f);
  return i < 0;
}
// history (ids, newest first, capped)
export function pushHistory(id) {
  const l = get('hist', []).filter((x) => x !== id);
  l.unshift(id);
  set('hist', l.slice(0, 200));
}
// settings
export const settings = () => ({ theme: 'auto', size: 1, images: 'normal', ...get('settings', {}) });
// images mode: 'normal' (YouTube thumbnails + generated art) | 'abstract' (generated art / placeholders only) | 'off' (no images at all)
export const IMG_MODES = ['normal', 'abstract', 'off'];
export const imgMode = () => { const m = settings().images; return IMG_MODES.includes(m) ? m : 'normal'; };
export function setSetting(k, v) { set('settings', { ...settings(), [k]: v }); }
// user playlists
export const pls = () => get('pls', []);
export function createPl(title, songIds = []) {
  const p = { id: 'p' + Date.now().toString(36) + Math.random().toString(36).slice(2, 5), title, songIds: [...songIds], created: Date.now() };
  set('pls', [...pls(), p]);
  return p;
}
export function updatePl(id, fn) {
  const l = pls(), p = l.find((x) => x.id === id);
  if (p) { fn(p); set('pls', l); }
  return p;
}
export function deletePl(id) { set('pls', pls().filter((p) => p.id !== id)); }
export function addToPl(id, songIds) {
  return updatePl(id, (p) => { for (const s of songIds) if (!p.songIds.includes(s)) p.songIds.push(s); });
}
