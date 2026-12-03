// Hash router. Views are functions (params, query) => {title, desc?, image?, el} (or a Promise of it).
import { h, clear } from './util/dom.js';
import config from './config.js';

const routes = [];
let view = null, lastPath = null;
export function registerRoute(pattern, fn) {
  routes.push({ parts: pattern.split('/').filter(Boolean), fn });
}
export function parse() {
  const raw = location.hash.slice(1) || '/';
  const i = raw.indexOf('?');
  const path = i < 0 ? raw : raw.slice(0, i);
  const q = Object.fromEntries(new URLSearchParams(i < 0 ? '' : raw.slice(i + 1)));
  return { path, q, parts: path.split('/').filter(Boolean) };
}
function match(parts) {
  for (const r of routes) {
    if (r.parts.length !== parts.length) continue;
    const params = {};
    if (r.parts.every((p, i) => (p[0] === ':' ? ((params[p.slice(1)] = decodeURIComponent(parts[i])), true) : p === parts[i]))) return { fn: r.fn, params };
  }
  return null;
}
export function setMeta(title, desc, image) {
  document.title = title ? `${title} | ${config.siteName}` : config.siteName;
  const set = (sel, attr, val) => { const e = document.querySelector(sel); if (e && val) e.setAttribute(attr, val); };
  if (desc) { set('meta[name="description"]', 'content', desc); set('meta[property="og:description"]', 'content', desc); }
  set('meta[property="og:title"]', 'content', document.title);
  if (image) {
    let m = document.querySelector('meta[property="og:image"]');
    if (!m) { m = document.createElement('meta'); m.setAttribute('property', 'og:image'); document.head.append(m); }
    m.setAttribute('content', image);
  }
  let l = document.querySelector('link[rel="canonical"]');
  if (!l) { l = document.createElement('link'); l.rel = 'canonical'; document.head.append(l); }
  l.href = location.href;
}
export async function render(keepScroll) {
  const { path, q, parts } = parse();
  const m = match(parts);
  let page;
  try {
    page = m ? await m.fn(m.params, q) : null;
  } catch (e) {
    console.error(e);
    page = { title: 'שגיאה', el: h('div', { class: 'empty' }, h('p', {}, 'משהו השתבש בטעינת הדף.'), h('a', { class: 'btn', href: '#/' }, 'לדף הבית')) };
  }
  if (!page) page = routes.notFound ? routes.notFound() : { title: 'לא נמצא', el: h('p', {}, 'הדף לא נמצא') };
  view.replaceChildren(page.el);
  setMeta(page.title, page.desc, page.image);
  document.dispatchEvent(new CustomEvent('route', { detail: { path, parts } }));
  if (!(keepScroll || path === lastPath)) { window.scrollTo(0, 0); view.focus({ preventScroll: true }); }
  lastPath = path;
}
export const refresh = () => render(true);
export function navigate(hash, replace) {
  if (replace) { history.replaceState(null, '', hash); render(true); } else location.hash = hash;
}
export function setNotFound(fn) { routes.notFound = fn; }
export function startRouter(el) {
  view = el;
  addEventListener('hashchange', () => render(false));
  return render(false);
}
