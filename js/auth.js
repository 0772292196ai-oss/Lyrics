// Session storage + Google Identity Services (GIS) button. No cookies: the Worker-issued session token lives in localStorage
// and is sent as "Authorization: Bearer". Everything is guarded: blocked storage just means "not signed in".
import * as S from './store.js';

const KEY = 'auth';
const subs = new Set();
let cache; // undefined = not read yet

export const onAuth = (f) => (subs.add(f), () => subs.delete(f));
const emit = () => subs.forEach((f) => { try { f(getSession()); } catch (e) { console.error(e); } });

/** { token, expiresAt, user:{id,email,name,picture,isAdmin} } or null */
export function getSession() {
  if (cache === undefined) {
    const s = S.get(KEY, null);
    cache = s && typeof s.token === 'string' && s.user && (!s.expiresAt || s.expiresAt * 1000 > Date.now()) ? s : null;
  }
  return cache;
}
export const getToken = () => (getSession() ? getSession().token : null);
export const getUser = () => (getSession() ? getSession().user : null);
export const isAdmin = () => !!(getUser() && getUser().isAdmin);

export function setSession(s) { cache = s || null; S.set(KEY, cache, true); emit(); }
export function updateUser(user) { const s = getSession(); if (s) { cache = { ...s, user }; S.set(KEY, cache, true); emit(); } }
export function clearSession() {
  cache = null;
  S.set(KEY, null, true);
  try { window.google?.accounts?.id?.disableAutoSelect(); } catch { /* ignore */ }
  emit();
}

// ---- Google Identity Services ----
let gisPromise = null;
export function loadGis() {
  if (window.google?.accounts?.id) return Promise.resolve();
  if (gisPromise) return gisPromise;
  gisPromise = new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://accounts.google.com/gsi/client';
    s.async = true; s.defer = true;
    s.onload = () => res();
    s.onerror = () => { gisPromise = null; rej(new Error('gis')); };
    document.head.append(s);
  });
  return gisPromise;
}

let initFor = null, currentCb = null;
/** Renders the official Google button into `el`. onCredential(idToken) is called after the user picks an account. */
export async function renderGoogleButton(el, clientId, onCredential) {
  await loadGis();
  currentCb = onCredential;
  if (initFor !== clientId) {
    window.google.accounts.id.initialize({
      client_id: clientId, callback: (r) => r && r.credential && currentCb && currentCb(r.credential),
      auto_select: false, cancel_on_tap_outside: true, ux_mode: 'popup',
    });
    initFor = clientId;
  }
  el.replaceChildren();
  window.google.accounts.id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', shape: 'pill', locale: 'he', width: 280 });
}
