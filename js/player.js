// Persistent player: YouTube IFrame API (www.youtube.com first, youtube-nocookie as fallback). The iframe stays visible (docked) while playing.
import * as S from './store.js';
import { C, isUnavail, markUnavail } from './catalog.js';
import { YT_RE } from './util/dom.js';

const ev = new EventTarget();
export const P = {
  queue: S.get('queue', []), idx: S.get('qidx', -1), playing: false, buffering: false, started: false,
  shuffle: S.get('shuffle', false), repeat: S.get('repeat', 'off'), vol: S.get('vol', 80), muted: S.get('muted', false),
  cur: S.get('pos', 0), dur: 0, blocked: false, tap: false, stall: false,
};
export const onChange = (f) => ev.addEventListener('change', f);
export const onTick = (f) => ev.addEventListener('tick', f);
const emit = () => ev.dispatchEvent(new Event('change'));
let notify = () => {};
export const setNotify = (f) => { notify = f; };
export const current = () => (P.idx >= 0 ? C.by.song.get(P.queue[P.idx]) || null : null);

const HOSTS = ['https://www.youtube.com', 'https://www.youtube-nocookie.com'];
let stallN = 0, lastT = -1, hostIdx = 0, wd = 0, yt = null, ready = false, want = null, apiP = null, timer = 0, errStreak = 0, trail = [], played = new Set(), sleepT = 0, lastSave = 0;

if (/[?&]debug=1/.test(location.search + location.hash)) window.__nigunPlayer = { P, get yt() { return yt; }, get ready() { return ready; } };

export function init() {
  P.queue = P.queue.filter((id) => C.by.song.has(id));
  if (P.idx >= P.queue.length) P.idx = P.queue.length - 1;
  if (!P.queue.length) P.idx = -1;
  setupMediaSession();
  emit();
}
const save = () => { S.set('queue', P.queue, true); S.set('qidx', P.idx, true); };

function loadApi() {
  if (window.YT && window.YT.Player) return Promise.resolve();
  if (apiP) return apiP;
  apiP = new Promise((res, rej) => {
    const prev = window.onYouTubeIframeAPIReady;
    window.onYouTubeIframeAPIReady = () => { if (prev) prev(); res(); };
    const s = document.createElement('script');
    s.src = 'https://www.youtube.com/iframe_api';
    s.onerror = () => { apiP = null; rej(new Error('yt api')); };
    document.head.append(s);
  });
  return apiP;
}

async function load(song, start = 0) {
  if (!YT_RE.test(song.youtubeId)) return fail(song);
  try { await loadApi(); } catch { notify('לא ניתן לטעון את נגן יוטיוב (חיבור או חוסם תוכן?)'); P.playing = false; emit(); return; }
  P.started = true;
  stallN = 0; lastT = -1; P.stall = false; P.tap = false;
  clearTimeout(wd); wd = setTimeout(check, 8000);
  want = { id: song.youtubeId, start };
  if (yt && ready) { yt.loadVideoById({ videoId: song.youtubeId, startSeconds: start }); emit(); return; }
  if (yt) { emit(); return; }
  const vars = { autoplay: 1, playsinline: 1, rel: 0, start: Math.floor(start) };
  if (location.protocol.startsWith('http')) vars.origin = location.origin;
  yt = new window.YT.Player('yt-host', {
    host: HOSTS[hostIdx], width: '100%', height: '100%', videoId: song.youtubeId, playerVars: vars,
    events: {
      onReady: (e) => {
        ready = true; e.target.setVolume(P.vol); P.muted ? e.target.mute() : e.target.unMute();
        if (want && want.id !== song.youtubeId) e.target.loadVideoById({ videoId: want.id, startSeconds: want.start });
        clearInterval(timer); timer = setInterval(tick, 500);
      },
      onStateChange: onState, onError: onErr,
    },
  });
  emit();
}
// Watchdog: no onReady => the embed is blocked (content filter / ad-blocker / network). Try the plain youtube.com host once, then tell the user.
function check() {
  if (!yt || !ready) {
    if (hostIdx === 0) { hostIdx = 1; return rebuild(); }
    P.blocked = true; P.playing = false; emit();
    notify('נגן יוטיוב נחסם ברשת/בדפדפן שלכם (סינון תוכן או חוסם פרסומות?). אפשר לצפות ישירות ביוטיוב.');
    return;
  }
  const st = yt.getPlayerState && yt.getPlayerState();
  const t = yt.getCurrentTime ? yt.getCurrentTime() : 0;
  if (P.playing && st !== 1 && st !== 2) {
    if (st !== 3 && !P.tap) P.tap = true;
    if (++stallN >= 2 && t === lastT && !P.stall) { P.stall = true; notify('הסרטון עדיין לא נטען (רשת איטית או מסנן תוכן?). אפשר להמתין, לצפות ביוטיוב או לדלג.'); }
    emit();
  }
  lastT = t; if (P.playing) wd = setTimeout(check, 10000);
}
function rebuild() {
  ready = false; clearInterval(timer);
  try { yt && yt.destroy(); } catch {}
  yt = null;
  if (!document.getElementById('yt-host')) { const d = document.createElement('div'); d.id = 'yt-host'; const box = document.querySelector('.dock-video'); if (box) box.prepend(d); }
  const s = current(); if (s) load(s, P.cur);
}
export function retry() { P.blocked = false; P.tap = false; hostIdx = 0; rebuild(); }
export function kick() { P.tap = false; if (yt && ready) { try { yt.unMute && !P.muted && yt.unMute(); yt.playVideo(); } catch {} } emit(); }
function onState(e) {
  const s = e.data;
  if (s === 1) { P.blocked = false; P.tap = false; P.stall = false; stallN = 0; clearTimeout(wd); P.playing = true; P.buffering = false; errStreak = 0; } else if (s === 2) P.playing = false;
  else if (s === 3) P.buffering = true;
  else if (s === 0) { P.playing = false; return ended(); }
  emit();
}
function ended() {
  if (P.repeat === 'one') { yt.seekTo(0, true); yt.playVideo(); return; }
  next(true);
}
function fail(song) {
  markUnavail(song.id);
  notify('הסרטון אינו זמין להשמעה: ' + song.title + ' – מדלגים');
  errStreak++;
  if (errStreak >= Math.min(P.queue.length, 5)) { P.playing = false; emit(); notify('אין שירים זמינים בתור'); return; }
  next(true);
}
function onErr() { const s = current(); if (s) fail(s); }

function tick() {
  if (!yt || !ready || !yt.getCurrentTime) return;
  P.cur = yt.getCurrentTime() || 0; P.dur = yt.getDuration() || P.dur;
  ev.dispatchEvent(new Event('tick'));
  if (Date.now() - lastSave > 4000) { lastSave = Date.now(); S.set('pos', P.cur, true); }
}

export function playAt(i, o = {}) {
  const song = C.by.song.get(P.queue[i]);
  if (!song) return;
  if (!o.back && P.idx >= 0 && P.idx !== i) { trail.push(P.idx); if (trail.length > 50) trail.shift(); }
  P.idx = i; played.add(i); P.cur = o.start || 0; P.dur = 0; P.playing = true;
  if (isUnavail(song) && !o.force) { errStreak++; if (errStreak < P.queue.length) return next(true); P.playing = false; emit(); return; }
  S.pushHistory(song.id); save(); updateMedia(song); emit();
  load(song, o.start || 0);
}
export function playSong(id, list) {
  if (list && list.length) { P.queue = [...list]; P.idx = P.queue.indexOf(id); if (P.idx < 0) { P.queue.unshift(id); P.idx = 0; } }
  else { P.queue = [id]; P.idx = 0; }
  played.clear(); trail = []; errStreak = 0;
  playAt(P.idx, { force: true });
}
export function playAll(ids, { shuffle = false } = {}) {
  if (!ids.length) return;
  P.queue = [...ids]; played.clear(); trail = []; errStreak = 0;
  if (shuffle) { P.shuffle = true; S.set('shuffle', true, true); }
  playAt(shuffle ? Math.floor(Math.random() * ids.length) : 0, { force: true });
}
export function next(auto) {
  if (!P.queue.length) return;
  let i;
  if (P.shuffle && P.queue.length > 1) {
    let pool = P.queue.map((_, k) => k).filter((k) => k !== P.idx && !played.has(k));
    if (!pool.length) {
      if (P.repeat !== 'all' && auto) { P.playing = false; emit(); return; }
      played.clear(); pool = P.queue.map((_, k) => k).filter((k) => k !== P.idx);
    }
    i = pool[Math.floor(Math.random() * pool.length)];
  } else {
    i = P.idx + 1;
    if (i >= P.queue.length) {
      if (P.repeat === 'all') i = 0;
      else { if (auto) { P.playing = false; emit(); } else notify('זה סוף התור'); return; }
    }
  }
  playAt(i);
}
export function prev() {
  if (P.cur > 3) return seek(0);
  if (trail.length) return playAt(trail.pop(), { back: true });
  if (P.idx > 0) playAt(P.idx - 1, { back: true });
  else if (P.repeat === 'all' && P.queue.length) playAt(P.queue.length - 1, { back: true });
}
export function togglePlay() {
  if (P.blocked) return retry();
  if (P.tap) return kick();
  if (!yt || !ready) { if (P.idx >= 0) playAt(P.idx, { start: P.cur, force: true }); return; }
  P.playing ? yt.pauseVideo() : yt.playVideo();
}
export const seek = (sec) => { if (yt && ready) { yt.seekTo(sec, true); P.cur = sec; ev.dispatchEvent(new Event('tick')); } };
export const seekBy = (d) => seek(Math.max(0, Math.min(P.dur || 1e9, P.cur + d)));
export function setVolume(v) { P.vol = v; P.muted = false; S.set('vol', v, true); S.set('muted', false, true); if (yt && ready) { yt.unMute(); yt.setVolume(v); } emit(); }
export function toggleMute() { P.muted = !P.muted; S.set('muted', P.muted, true); if (yt && ready) P.muted ? yt.mute() : yt.unMute(); emit(); }
export function toggleShuffle() { P.shuffle = !P.shuffle; played.clear(); S.set('shuffle', P.shuffle, true); emit(); }
export function cycleRepeat() { P.repeat = { off: 'all', all: 'one', one: 'off' }[P.repeat]; S.set('repeat', P.repeat, true); emit(); }

export function addToQueue(id) {
  if (!P.queue.length) return playSong(id);
  P.queue.push(id); save(); emit(); notify('נוסף לתור');
}
export function playNext(id) {
  if (!P.queue.length) return playSong(id);
  P.queue.splice(P.idx + 1, 0, id); save(); emit(); notify('ינוגן הבא');
}
export function addMany(ids) { if (!P.queue.length) return playAll(ids); P.queue.push(...ids); save(); emit(); notify('נוספו ' + ids.length + ' שירים לתור'); }
export function removeAt(i) {
  const wasCur = i === P.idx;
  P.queue.splice(i, 1);
  if (i < P.idx) P.idx--;
  if (!P.queue.length) { P.idx = -1; if (yt && ready) yt.pauseVideo(); P.playing = false; }
  else if (wasCur) { P.idx = Math.min(i, P.queue.length - 1); save(); return playAt(P.idx, { force: true }); }
  played.clear(); save(); emit();
}
export function moveInQueue(i, j) {
  if (j < 0 || j >= P.queue.length) return;
  const [x] = P.queue.splice(i, 1); P.queue.splice(j, 0, x);
  if (P.idx === i) P.idx = j; else if (i < P.idx && j >= P.idx) P.idx--; else if (i > P.idx && j <= P.idx) P.idx++;
  played.clear(); save(); emit();
}
export function clearQueue() {
  const c = P.queue[P.idx];
  P.queue = c ? [c] : []; P.idx = c ? 0 : -1; played.clear(); trail = []; save(); emit();
}
export function sleep(min) {
  clearTimeout(sleepT);
  if (min > 0) sleepT = setTimeout(() => { if (yt && ready) yt.pauseVideo(); notify('טיימר שינה: ההשמעה הופסקה'); }, min * 60000);
}
export function getOpenUrl(song) { return 'https://www.youtube.com/watch?v=' + song.youtubeId; }

function updateMedia(song) {
  if (!('mediaSession' in navigator) || !window.MediaMetadata) return;
  const names = (song.artistIds || []).map((a) => (C.by.artist.get(a) || {}).name).filter(Boolean).join(', ') || song.artistText || '';
  try {
    navigator.mediaSession.metadata = new MediaMetadata({ title: song.title, artist: names, album: 'ניגון',
      artwork: [{ src: 'https://i.ytimg.com/vi/' + song.youtubeId + '/mqdefault.jpg', sizes: '320x180', type: 'image/jpeg' }] });
  } catch {}
}
function setupMediaSession() {
  if (!('mediaSession' in navigator)) return;
  const set = (a, f) => { try { navigator.mediaSession.setActionHandler(a, f); } catch {} };
  set('play', togglePlay); set('pause', togglePlay); set('previoustrack', prev); set('nexttrack', () => next(false));
  set('seekbackward', () => seekBy(-10)); set('seekforward', () => seekBy(10));
  set('seekto', (d) => seek(d.seekTime));
}
