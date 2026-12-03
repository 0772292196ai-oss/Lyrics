// Persistent bottom player bar + docked (visible) video + queue panel.
import { h, icon, $, fmtTime } from '../util/dom.js';
import * as Pl from '../player.js';
import * as S from '../store.js';
import { C, songArtists } from '../catalog.js';
import { href, thumb, artistLinks, likeBtn, moreBtn, copyText, shareUrl, toast } from './common.js';

const { P } = Pl;
let el = {}, dragging = false, qOpen = false;

export function initBar() {
  const bar = $('#bar'), dock = $('#dock');
  const btn = (name, label, fn, cls = '') => h('button', { type: 'button', class: 'icon-btn ' + cls, 'aria-label': label, onclick: fn }, icon(name, name === 'play' || name === 'pause' ? 'fill' : ''));
  el.title = h('a', { href: '#/' }); el.sub = h('div', { class: 'muted' }); el.thumbBox = h('div', { class: 'bar-thumb' });
  el.play = btn('play', 'נגן', Pl.togglePlay, 'big');
  el.shuffle = btn('shuffle', 'ערבוב', Pl.toggleShuffle);
  el.repeat = btn('repeat', 'חזרה', Pl.cycleRepeat);
  el.cur = h('span', {}, '0:00'); el.dur = h('span', {}, '0:00');
  el.seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, step: 1, 'aria-label': 'ניגון – מיקום' });
  el.seek.addEventListener('pointerdown', () => { dragging = true; });
  el.seek.addEventListener('input', () => { el.cur.textContent = fmtTime((el.seek.value / 1000) * P.dur); });
  el.seek.addEventListener('change', () => { dragging = false; Pl.seek((el.seek.value / 1000) * P.dur); });
  el.mute = btn('vol', 'השתק', Pl.toggleMute);
  el.vol = h('input', { type: 'range', min: 0, max: 100, value: P.vol, 'aria-label': 'עוצמת קול' });
  el.vol.addEventListener('input', () => Pl.setVolume(+el.vol.value));
  el.queueBtn = btn('list', 'תור השמעה', toggleQueue);
  el.queueBtn.setAttribute('aria-expanded', 'false');
  el.like = h('span', {}); el.more = h('span', {});
  bar.append(
    h('div', { class: 'bar-info' }, el.thumbBox, h('div', { class: 't' }, el.title, el.sub)),
    h('div', { class: 'bar-mid' },
      h('div', { class: 'ctrls' }, el.shuffle, btn('prev', 'הקודם', Pl.prev), el.play, btn('next', 'הבא', () => Pl.next(false)), el.repeat),
      h('div', { class: 'seek' }, el.cur, el.seek, el.dur)),
    h('div', { class: 'bar-end' }, el.like, el.more, h('div', { class: 'vol' }, el.mute, el.vol), el.queueBtn));
  // dock
  el.msg = h('div', { class: 'dock-msg', hidden: true });
  $('.dock-video').append(el.msg);
  el.dockTitle = $('#dock-title'); el.dockArtist = $('#dock-artist'); el.dockActions = $('#dock-actions');
  $('#dock-toggle').addEventListener('click', () => setExpanded(!dock.classList.contains('expanded')));
  $('#scrim').addEventListener('click', () => setExpanded(false));
  if (window.ResizeObserver) new ResizeObserver(() => document.documentElement.style.setProperty('--bar-h', (bar.hidden ? 76 : bar.offsetHeight) + 'px')).observe(bar);
  Pl.onChange(update); Pl.onTick(tickUi); update();
  document.addEventListener('keydown', (e) => { if (e.key === 'Escape') { if (dock.classList.contains('expanded')) setExpanded(false); else if (qOpen) toggleQueue(); } });
}
function setExpanded(on) {
  const dock = $('#dock'), t = $('#dock-toggle');
  dock.classList.toggle('expanded', on); $('#scrim').hidden = !on;
  t.setAttribute('aria-label', on ? 'כיווץ נגן' : 'הרחב נגן'); t.setAttribute('aria-expanded', on ? 'true' : 'false');
  t.replaceChildren(icon(on ? 'collapse' : 'expand'));
  t.focus();
}
let lastId = null;
function update() {
  const s = Pl.current(), bar = $('#bar'), dock = $('#dock');
  bar.hidden = !s; document.body.classList.toggle('has-bar', !!s);
  dock.hidden = !s || !P.started;
  document.body.classList.toggle('has-dock', !dock.hidden);
  if (!s) { if (qOpen) toggleQueue(); return; }
  if (s.id !== lastId) {
    lastId = s.id;
    el.thumbBox.replaceChildren(thumb(s, { play: false })); el.thumbBox.firstChild.style.width = '64px';
    el.title.textContent = s.title; el.title.href = href.song(s.id);
    el.sub.replaceChildren(artistLinks(s));
    el.like.replaceChildren(likeBtn(s.id)); el.more.replaceChildren(moreBtn(s));
    el.dockTitle.textContent = s.title; el.dockTitle.href = href.song(s.id);
    el.dockArtist.replaceChildren(artistLinks(s));
    el.dockActions.replaceChildren(likeBtn(s.id),
      h('button', { type: 'button', class: 'btn sm', onclick: () => copyText(shareUrl(s.id)) }, icon('link'), 'העתק קישור'),
      h('a', { class: 'btn sm', href: Pl.getOpenUrl(s), target: '_blank', rel: 'noopener noreferrer' }, icon('ext'), 'צפייה ביוטיוב'));
    $('#live').textContent = 'עכשיו: ' + s.title;
  }
  el.msg.hidden = !(P.blocked || P.tap || P.stall);
  if (P.blocked) el.msg.replaceChildren(h('b', {}, 'נגן יוטיוב נחסם'), h('span', {}, 'ייתכן שסינון תוכן או חוסם פרסומות חוסם הטמעות יוטיוב.'),
    h('a', { class: 'btn sm', href: Pl.getOpenUrl(s), target: '_blank', rel: 'noopener noreferrer' }, 'צפייה ביוטיוב'),
    h('button', { type: 'button', class: 'btn sm', onclick: Pl.retry }, 'נסו שוב'));
  else if (P.stall) el.msg.replaceChildren(h('b', {}, 'הסרטון עדיין לא נטען'), h('span', {}, 'ייתכן שרשת/מסנן חוסמים או מעכבים אותו. אפשר להמתין.'),
    h('a', { class: 'btn sm', href: Pl.getOpenUrl(s), target: '_blank', rel: 'noopener noreferrer' }, 'צפייה ביוטיוב'),
    h('button', { type: 'button', class: 'btn sm', onclick: () => Pl.next(false) }, 'השיר הבא'));
  else if (P.tap) el.msg.replaceChildren(h('button', { type: 'button', class: 'btn', onclick: Pl.kick }, 'לחצו כדי להתחיל'));
  el.play.replaceChildren(icon(P.playing ? 'pause' : 'play', 'fill'));
  el.play.setAttribute('aria-label', P.playing ? 'השהה' : 'נגן');
  el.shuffle.setAttribute('aria-pressed', P.shuffle); el.shuffle.classList.toggle('on', P.shuffle);
  el.repeat.setAttribute('aria-pressed', P.repeat !== 'off'); el.repeat.classList.toggle('on', P.repeat !== 'off');
  el.repeat.setAttribute('aria-label', { off: 'חזרה כבויה', all: 'חזרה על הכל', one: 'חזרה על שיר' }[P.repeat]);
  el.repeat.title = el.repeat.getAttribute('aria-label');
  el.repeat.replaceChildren(...[icon('repeat'), P.repeat === 'one' ? h('span', { class: 'rep1' }, '1') : null].filter(Boolean));
  el.mute.replaceChildren(icon(P.muted || P.vol === 0 ? 'mute' : 'vol')); el.vol.value = P.muted ? 0 : P.vol;
  if (qOpen) renderQueue();
  tickUi();
}
function tickUi() {
  if (dragging) return;
  el.cur.textContent = fmtTime(P.cur); el.dur.textContent = fmtTime(P.dur);
  el.seek.value = P.dur ? Math.round((P.cur / P.dur) * 1000) : 0;
}
export function toggleQueue() {
  qOpen = !qOpen;
  $('#queue').hidden = !qOpen; el.queueBtn.setAttribute('aria-expanded', qOpen); el.queueBtn.classList.toggle('on', qOpen);
  if (qOpen) renderQueue();
}
function renderQueue() {
  const q = $('#queue');
  q.replaceChildren(
    h('header', {}, h('h2', {}, `תור השמעה (${P.queue.length})`), h('div', { class: 'row' },
      h('button', { type: 'button', class: 'btn sm', onclick: () => { Pl.clearQueue(); } }, 'נקה תור'),
      h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'סגור', onclick: toggleQueue }, icon('x')))),
    P.queue.length ? h('ol', {}, P.queue.map((id, i) => {
      const s = C.by.song.get(id); if (!s) return null;
      const a = songArtists(s).map((x) => x.name).join('، ') || s.artistText || '';
      return h('li', { class: 'q-item' + (i === P.idx ? ' current' : '') },
        h('button', { type: 'button', class: 't', onclick: () => Pl.playAt(i, { force: true }) }, h('strong', {}, s.title), h('span', { class: 'muted' }, ' – ' + a)),
        h('div', { class: 'row' },
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הזז למעלה', onclick: () => Pl.moveInQueue(i, i - 1) }, icon('up')),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הזז למטה', onclick: () => Pl.moveInQueue(i, i + 1) }, icon('down')),
          h('button', { type: 'button', class: 'icon-btn', 'aria-label': 'הסר מהתור', onclick: () => Pl.removeAt(i) }, icon('x'))));
    })) : h('p', { class: 'empty' }, 'התור ריק'));
}
