// Small UI helpers shared by the backend features (dialogs, form fields, pickers). No innerHTML anywhere.
import { h, uid } from '../../util/dom.js';

export const errText = (e) => (e && e.message && e.status ? e.message : 'אין חיבור לשרת. נסו שוב.');
export const fmtDate = (sec) => {
  if (!sec) return '';
  try { return new Date(sec * 1000).toLocaleString('he-IL', { dateStyle: 'short', timeStyle: 'short' }); } catch { return String(sec); }
};

/** Modal dialog. actions: [{label, value, primary, danger, fn?: async (dlg) => false to keep it open}] -> resolves with the chosen value ('' on cancel/Esc). */
export function dialog({ title, body, actions, cls = '', onOpen }) {
  return new Promise((res) => {
    const tid = uid('dt');
    const d = h('dialog', { class: cls, 'aria-labelledby': tid },
      h('h2', { id: tid }, title), body,
      h('div', { class: 'actions' }, (actions || [{ label: 'סגור', value: '' }]).map((a) => h('button', {
        type: 'button', class: 'btn' + (a.primary ? ' primary' : '') + (a.danger ? ' danger' : ''),
        onclick: async (e) => {
          const b = e.currentTarget;
          if (a.fn) { b.disabled = true; let r; try { r = await a.fn(d); } finally { b.disabled = false; } if (r === false) return; }
          d.close(a.value ?? a.label);
        },
      }, a.label))));
    d.addEventListener('close', () => { d.remove(); res(d.returnValue); });
    document.body.append(d);
    d.showModal();
    if (onOpen) onOpen(d);
  });
}
export const confirmBox = (msg, ok = 'אישור', danger = false) =>
  dialog({ title: 'אישור', body: h('p', {}, msg), actions: [{ label: 'ביטול', value: '' }, { label: ok, value: 'ok', primary: !danger, danger }] }).then((v) => v === 'ok');

/** Labeled form row. `input` is any element; a unique id links label and control. */
export function field(label, input, { hint, cls = '' } = {}) {
  const id = uid('f');
  const ctl = input.matches && input.matches('input,select,textarea') ? input : input.querySelector('input,select,textarea');
  if (ctl) ctl.id = id;
  return h('div', { class: 'field ' + cls }, h('label', { for: id }, label), input, hint && h('small', { class: 'muted' }, hint));
}
export const textInput = (value = '', attrs = {}) => h('input', { type: 'text', value, maxlength: 200, autocomplete: 'off', ...attrs });
export function checkbox(label, checked = false) {
  const inp = h('input', { type: 'checkbox' }); inp.checked = !!checked;
  return { el: h('label', { class: 'check' }, inp, label), get: () => inp.checked };
}
export function select(options, value) {
  const s = h('select', {}, options.map(([v, l]) => h('option', { value: v }, l)));
  s.value = value ?? options[0][0];
  return s;
}
export const msgLine = () => h('div', { class: 'form-msg', role: 'status', 'aria-live': 'polite' });
export function setMsg(el, text, kind) { el.textContent = text || ''; el.className = 'form-msg' + (kind ? ' ' + kind : ''); }

/** Multi-id picker: type to filter a datalist, press Enter / pick to add a chip. options: [{id,label}]. */
export function idPicker(options, initial = []) {
  const label = new Map(options.map((o) => [o.id, o.label]));
  const ids = [];
  const chips = h('div', { class: 'chips' });
  const dlId = uid('dl');
  const inp = h('input', { type: 'text', list: dlId, autocomplete: 'off', placeholder: 'הקלידו לחיפוש והוסיפו…' });
  const dl = h('datalist', { id: dlId }, options.map((o) => h('option', { value: o.label })));
  const byLabel = new Map(options.map((o) => [o.label, o.id]));
  const draw = () => {
    chips.replaceChildren(...ids.map((id) => h('span', { class: 'chip' }, label.get(id) || id,
      h('button', { type: 'button', 'aria-label': 'הסר ' + (label.get(id) || id), onclick: () => { ids.splice(ids.indexOf(id), 1); draw(); } }, '×'))));
  };
  const add = () => {
    const id = byLabel.get(inp.value.trim());
    if (id && !ids.includes(id)) { ids.push(id); draw(); }
    if (id) inp.value = '';
  };
  inp.addEventListener('change', add);
  inp.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); add(); } });
  initial.forEach((i) => { if (!ids.includes(i)) ids.push(i); });
  draw();
  return { el: h('div', { class: 'picker' }, chips, inp, dl), get: () => ids.slice(), input: inp };
}
