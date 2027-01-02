// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Practice areas on the music: a bracket with its measure numbers over each one, handles at the ends of the one
// in use, and pressing and holding a measure (then sliding) to make a new one. This part only draws and drags;
// main.js decides what an area does.
import { h } from './ui.js?v=0.2.4';

const HOLD = 420, SLIP = 10, EDGE = 70;             // ms to hold; px a finger may slip meanwhile; px from the edge where the page starts to scroll

export function createAreas(view, { make, use, resize, remove }) {
  const host = view.host; let list = [], active = null, locked = true, layer = null, drag = null, swallow = 0;
  const num = m => view.score.measures[m].number, label = ({ a, b }) => a === b ? num(a) : `${num(a)}–${num(b)}`;

  // the measure under (or nearest to) a point on the screen
  function measureAt(cx, cy) {
    const r = host.getBoundingClientRect(), x = cx - r.left, y = cy - r.top; let sys = null, sd = 1e9, best = null, bd = 1e9;
    for (const s of view.systems) { const d = y < s.y ? s.y - y : y > s.b ? y - s.b : 0; if (d < sd) { sd = d; sys = s; } }
    for (const M of sys?.measures || []) { const d = x < M.x ? M.x - x : x > M.x + M.w ? x - M.x - M.w : 0; if (d < bd) { bd = d; best = M; } }
    return best?.index ?? null;
  }
  // an area line by line
  const pieces = ({ a, b }) => view.systems.map(s => s.measures.filter(M => M.index >= a && M.index <= b)).filter(p => p.length).map(p => ({ sys: view.systems[p[0].system], x: p[0].x, r: p[p.length - 1].x + p[p.length - 1].w, y: Math.min(...p.map(M => M.y)), b: Math.max(...p.map(M => M.b)) }));

  function draw() {
    layer?.remove(); layer = null; if (!view.score || !view.measureEls?.length) return;
    layer = h('div', { class: 'areas' + (locked ? ' locked' : '') }); host.append(layer);
    // overlapping areas are stacked
    const rows = []; for (const x of list) { let k = 0; while (rows[k]?.some(y => y.a <= x.b && y.b >= x.a)) k++; (rows[k] ||= []).push(x); bracket(x, k); }
    if (active && !locked) for (const end of ['a', 'b']) handle(end);
    place();
  }
  function bracket(x, k) {
    const s = view.space;
    pieces(x).forEach((p, i, all) => {
      const top = Math.min(p.y - s * 2.7, (p.sys.chordTop ?? 1e9) - 12) - k * 19,      // clear of any chord names
         el = h('div', { class: `bracket${x === active ? ' on' : ''}${i ? '' : ' first'}${i === all.length - 1 ? ' last' : ''}`, style: { left: p.x + 2 + 'px', top: top + 'px', width: p.r - p.x - 4 + 'px' } });
      if (!i) el.append(h('span', { class: 'tabs' }, h('button', { class: 'tab', type: 'button', 'aria-label': `Practice measures ${label(x)}`, 'aria-pressed': String(x === active), onclick: e => { e.stopPropagation(); if (!locked) use(x); } }, label(x)),
        x === active && !locked ? h('button', { class: 'tab x', type: 'button', 'aria-label': `Remove the area ${label(x)}`, title: 'Remove this area', onclick: e => { e.stopPropagation(); remove(x); } }, '×') : null));
      layer.append(el);
    });
  }
  function handle(end) {
    const el = h('button', { class: 'handle ' + end, type: 'button', 'data-end': end, 'aria-label': end === 'a' ? 'Start of the area. Drag, or use the arrow keys.' : 'End of the area. Drag, or use the arrow keys.' });
    el.addEventListener('pointerdown', e => { if (e.button) return; e.preventDefault(); e.stopPropagation(); el.setPointerCapture?.(e.pointerId); begin({ kind: end, a: active.a, b: active.b, x: e.clientX, y: e.clientY }); });
    el.addEventListener('click', e => e.stopPropagation());
    el.addEventListener('keydown', e => { const d = { ArrowLeft: -1, ArrowRight: 1 }[e.key]; if (!d) return; e.preventDefault(); e.stopPropagation(); let { a, b } = active; if (end === 'a') a += d; else b += d; if (a < 0 || b >= view.measureEls.length || a > b) return; resize(a, b); layer?.querySelector('.handle.' + end)?.focus(); });
    layer.append(el);
  }
  function place() {
    const r = drag || active; if (!layer || !r) return; const all = pieces(r); if (!all.length) return;
    for (const el of layer.querySelectorAll('.handle')) { const p = el.dataset.end === 'a' ? all[0] : all[all.length - 1], x = el.dataset.end === 'a' ? p.x : p.r; Object.assign(el.style, { left: x + 'px', top: p.y - view.space * 1.6 + 'px', height: p.b - p.y + view.space * 3.2 + 'px' }); }
  }

  // ---------- Dragging ----------
  function begin(d) { drag = d; host.classList.add('picking'); view.setRange([d.a, d.b]); drag.timer = setInterval(scroll, 16); update(); }
  function update() {
    const m = measureAt(drag.x, drag.y); if (m == null) return; const { a, b } = drag;
    if (drag.kind === 'a') drag.a = Math.min(m, drag.b); else if (drag.kind === 'b') drag.b = Math.max(m, drag.a); else { drag.a = Math.min(m, drag.from); drag.b = Math.max(m, drag.from); }
    if (a !== drag.a || b !== drag.b) { view.setRange([drag.a, drag.b]); place(); }
  }
  // near the top or bottom, the page moves along so an area can run over several lines
  function scroll() {
    const top = view.topSpace?.() ?? 0, bottom = innerHeight - (view.bottomSpace?.() ?? 0), up = top + EDGE - drag.y, down = drag.y - bottom + EDGE, by = up > 0 ? -Math.min(12, up / 5) : down > 0 ? Math.min(12, down / 5) : 0;
    if (!by) return; const was = scrollY; scrollBy({ top: by, behavior: 'instant' }); if (scrollY !== was) update();
  }
  function finish(ok) {
    clearTimeout(wait?.timer); wait = null; if (!drag) return; const d = drag; drag = null; clearInterval(d.timer); host.classList.remove('picking'); swallow = performance.now();
    view.setRange(active ? [active.a, active.b] : null); if (!ok) return place();
    if (d.kind === 'new') make(d.a, d.b); else if (d.a !== active.a || d.b !== active.b) resize(d.a, d.b); else place();
  }
  let wait = null;                                   // a press that may turn into a new area
  const start = () => { const w = wait; clearTimeout(w.timer); wait = null; const m = measureAt(w.x0, w.y0); if (m == null) return; begin({ kind: 'new', from: m, a: m, b: m, x: w.x, y: w.y }); };
  host.addEventListener('pointerdown', e => {
    if (locked || e.button || !e.isPrimary || drag || e.target.closest?.('.areas button')) return;
    const r = host.getBoundingClientRect(), y = e.clientY - r.top; if (!view.systems?.some(s => y > s.y - view.space * 4 && y < s.b + view.space * 4)) return;
    wait = { x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, mouse: e.pointerType === 'mouse', timer: setTimeout(start, HOLD) };
  });
  addEventListener('pointermove', e => {
    if (!e.isPrimary) return; if (drag) { drag.x = e.clientX; drag.y = e.clientY; return update(); }
    if (!wait) return; wait.x = e.clientX; wait.y = e.clientY;
    if (Math.hypot(e.clientX - wait.x0, e.clientY - wait.y0) > SLIP) { if (wait.mouse) start(); else { clearTimeout(wait.timer); wait = null; } }      // a finger that moves off at once is scrolling
  });
  addEventListener('pointerup', e => { if (e.isPrimary) finish(true); }); addEventListener('pointercancel', () => finish(false)); addEventListener('blur', () => finish(false));
  addEventListener('keydown', e => { if (e.key === 'Escape' && drag) finish(false); });
  // once an area is being drawn, the finger mustn't scroll the page
  host.addEventListener('touchmove', e => { if (drag) e.preventDefault(); }, { passive: false });
  host.addEventListener('contextmenu', e => { if (drag || wait) e.preventDefault(); });
  host.addEventListener('click', e => { if (performance.now() - swallow < 350) { e.stopImmediatePropagation(); e.preventDefault(); } }, true);

  return {
    set(l, on, lock) { if (lock && !locked) finish(false); list = l; active = on; locked = lock; if (!drag) draw(); },
    draw,
  };
}
