// Sheet Music Trainer. Copyright © 2027 Nature and Arts, LLC.
// Adding a note by pointing at its place on the staff. While it's on, a note follows the mouse or finger, with its name,
// and lands where you let go. A finger that moves off at once is scrolling.
import { h } from './ui.js?v=0.2.4';
import { STEPS, keyAlter, nameOf } from './score.js?v=0.2.4';

const HOLD = 160, SLIP = 10, TYPES = { whole: 4, half: 2, quarter: 1, eighth: .5, '16th': .25, '32nd': .125 };
const middle = c => ({ G: 32, F: 24, C: 28 }[c?.sign] ?? 32) - ((c?.line ?? 2) - 1) * 2 + 4 + (c?.oct ?? 0) * 7;      // the note on the middle line

// What a point on the music means: a measure, a staff, a time and a pitch
export function spotAt(view, cx, cy, type) {
  const { score, host, space: s } = view; if (!score || !view.measureEls?.length) return null;
  const r = host.getBoundingClientRect(), x = cx - r.left, y = cy - r.top; let M = null, far = 1e9;
  for (const m of view.measureEls) { const dx = x < m.x ? m.x - x : x > m.x + m.w ? x - m.x - m.w : 0, dy = y < m.y ? m.y - y : y > m.b ? y - m.b : 0, d = dx * 2 + dy; if (d < far) { far = d; M = m; } }
  if (!M || far > s * 9) return null;
  const gap = l => Math.abs(y - l.y - l.h / 2), k = M.staves.reduce((b, l, i) => gap(l) < gap(M.staves[b]) ? i : b, 0), line = M.staves[k], staff = k + 1, m = M.index, D = score.D;
  const info = score.measures[m], full = info.implicit ? info.length : info.nominal, dur = TYPES[type] * D;
  // where the notes of the measure are; the staff's own ones can't be stood on
  const all = score.part.notes.filter(n => n.m === m && !n.grace && !n.wholeRest && view.at.has(n.id)).map(n => { const p = view.at.get(n.id); return { n, t: n.t, x: p.x + p.w / 2 }; });
  const own = all.filter(a => a.n.staff === staff && a.n.midi != null).sort((a, b) => a.t - b.t || a.x - b.x);
  const marks = [...new Map(all.sort((a, b) => b.x - a.x).map(a => [a.t, a.x]))].sort((a, b) => a[0] - b[0]);
  if (!marks.length || marks[0][0] > 0) {                     // after the clef, the key and the time
    const edge = [...M.el.querySelectorAll('.clef, .keySig, .meterSig')].map(e => e.getBoundingClientRect()).filter(b => b.width && b.left - r.left < M.x + M.w * .5).map(b => b.right - r.left);
    marks.unshift([0, Math.min(Math.max(M.x, ...edge) + s * 1.6, marks[0]?.[1] ?? M.x + M.w)]);
  }
  marks.push([Math.max(full, marks.at(-1)[0] + 1), M.x + M.w]);
  const xOf = t => { let i = 1; while (i < marks.length - 1 && marks[i][0] < t) i++; const [a, ax] = marks[i - 1], [b, bx] = marks[i]; return ax + (bx - ax) * (t - a) / (b - a || 1); };
  // the pitch: counted from the nearest note on this staff, which knows about any clef change on the way
  const ref = own.length && own.reduce((b, a) => Math.abs(a.x - x) < Math.abs(b.x - x) ? a : b), at = ref && view.at.get(ref.n.id);
  const place = ref ? STEPS.indexOf(ref.n.step) + ref.n.octave * 7 + Math.round((at.y + at.h / 2 - y) / (s / 2)) : middle(info.clefs?.[score.partIndex]?.[staff]) + Math.round((line.y + line.h / 2 - y) / (s / 2));
  const top = ref ? at.y + at.h / 2 - (place - STEPS.indexOf(ref.n.step) - ref.n.octave * 7) * s / 2 : line.y + line.h / 2 - (place - middle(info.clefs?.[score.partIndex]?.[staff])) * s / 2;
  const step = STEPS[((place % 7) + 7) % 7], octave = Math.floor(place / 7), out = { m, staff, step, octave, type, y: top, line, name: nameOf({ step, alter: keyAlter(info.key, step) }) + octave };
  const on = own.find(a => Math.abs(a.x - x) < s * 1.3); if (on) return { ...out, x: on.x, t: on.t, chord: on.n.id };       // with a note that's there
  const before = own.filter(a => a.x < x).at(-1), after = own.find(a => a.x > x), free = t => !own.some(({ n }) => n.t <= t && t < n.t + n.dur);
  const times = [...new Set([...marks.slice(0, -1).map(a => a[0]), ...Array.from({ length: Math.ceil(full / dur) }, (_, i) => i * dur)])].filter(t => t < full && free(t) && (!before || t > before.t) && (!after || t < after.t));
  const fits = times.filter(t => !after || t + dur <= after.t); if (fits.length) times.splice(0, times.length, ...fits);      // where there's room for all of it
  if (times.length) { const t = times.reduce((b, t) => Math.abs(xOf(t) - x) < Math.abs(xOf(b) - x) ? t : b); return { ...out, x: xOf(t), t }; }
  return { ...out, x, t: before ? before.t + before.n.dur : 0, after: before?.n.id ?? null, squeeze: true };                // no gap: in between, and the rest moves along
}

export function createAdder(view, place) {
  const host = view.host; let on = false, type = 'quarter', ghost = null, wait = null, held = false, swallow = -1e9;
  const clear = () => { ghost?.remove(); ghost = null; }, stop = () => { clearTimeout(wait?.timer); wait = null; held = false; clear(); };
  function show(cx, cy) {
    clear(); const p = spotAt(view, cx, cy, type); if (!p) return; const s = view.space, { y: top, h: tall } = p.line, lines = [];
    for (let y = top - s; y >= p.y - 1; y -= s) lines.push(y); for (let y = top + tall + s; y <= p.y + 1; y += s) lines.push(y);
    const box = (c, l, t, w, hh) => h('i', { class: c, style: { left: l + 'px', top: t + 'px', width: w + 'px', height: hh + 'px' } });
    ghost = h('div', { class: 'ghost', 'aria-hidden': 'true' }, lines.map(y => box('ledger', p.x - s, y - .75, s * 2, 1.5)), box('head' + (type === 'whole' || type === 'half' ? ' open' : ''), p.x - s * .65, p.y - s * .5, s * 1.3, s), h('b', { style: { left: p.x + 'px', top: p.y - s * 4.5 - (held ? 26 : 0) + 'px' } }, p.name)); host.append(ghost);
  }
  host.addEventListener('pointerdown', e => {
    if (!on || e.button || !e.isPrimary) return; const touch = e.pointerType !== 'mouse';
    wait = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, timer: setTimeout(() => { held = touch; show(wait.x, wait.y); wait.sure = true; }, touch ? HOLD : 0) }; if (!touch) wait.sure = true;
  });
  addEventListener('pointermove', e => {
    if (!on || !e.isPrimary) return;
    if (!wait) { if (e.pointerType === 'mouse') host.contains(e.target) ? show(e.clientX, e.clientY) : clear(); return; }
    wait.x = e.clientX; wait.y = e.clientY; if (wait.sure) show(wait.x, wait.y); else if (Math.hypot(wait.x - wait.x0, wait.y - wait.y0) > SLIP) stop();
  });
  addEventListener('pointerup', e => { if (!wait || !e.isPrimary) return; const p = spotAt(view, wait.x, wait.y, type); stop(); swallow = performance.now(); if (p) place(p); });
  addEventListener('pointercancel', stop); addEventListener('blur', stop);
  host.addEventListener('touchmove', e => { if (held) e.preventDefault(); }, { passive: false });
  host.addEventListener('contextmenu', e => { if (on) e.preventDefault(); });
  host.addEventListener('click', e => { if (on || performance.now() - swallow < 350) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);
  return { set(v, t = type) { on = v; type = t; host.classList.toggle('adding', v); if (!v) stop(); } };
}
