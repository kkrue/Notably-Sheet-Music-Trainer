// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC. (Shared with Notably Keyboard Trainer and Notably Whistler.)
// On-screen piano (SVG). Used for input when shown, and for the heat map in the
// session summary. Multi-touch works on touch screens: each finger is its own pointer.
const NS = 'http://www.w3.org/2000/svg';
const BLACK = new Set([1, 3, 6, 8, 10]);
const isBlack = m => BLACK.has(((m % 12) + 12) % 12);

export function createPiano(el, { onPress, onRelease, interactive = true } = {}) {
  let lo = 48, hi = 83, keys = new Map();
  const pointers = new Map();          // pointerId -> midi

  function build(rangeLo, rangeHi, minOctaves = 2) {
    lo = rangeLo - (((rangeLo % 12) + 12) % 12);                 // down to a C
    hi = rangeHi + (11 - (((rangeHi % 12) + 12) % 12));          // up to a B
    while (hi - lo + 1 < minOctaves * 12) { if (lo > 21) lo -= 12; else hi += 12; }
    el.innerHTML = '';
    keys = new Map();
    const whites = []; for (let m = lo; m <= hi; m++) if (!isBlack(m)) whites.push(m);
    const W = 24, H = 110, BW = 14, BH = 68;
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${whites.length * W} ${H}`);
    svg.setAttribute('class', 'piano-svg');
    svg.setAttribute('preserveAspectRatio', 'none');
    const gW = document.createElementNS(NS, 'g'), gB = document.createElementNS(NS, 'g');
    whites.forEach((m, i) => {
      const r = document.createElementNS(NS, 'rect');
      Object.entries({ x: i * W + 0.5, y: 0.5, width: W - 1, height: H - 1, rx: 2.5, class: 'pk white', 'data-midi': m }).forEach(([k, v]) => r.setAttribute(k, v));
      gW.appendChild(r); keys.set(m, r);
      if (m % 12 === 0) {
        const t = document.createElementNS(NS, 'text');
        t.setAttribute('x', i * W + W / 2); t.setAttribute('y', H - 9); t.setAttribute('class', 'pk-label');
        t.textContent = 'C' + (m / 12 - 1); gW.appendChild(t);
      }
    });
    let wi = 0;
    for (let m = lo; m <= hi; m++) {
      if (!isBlack(m)) { wi++; continue; }
      const r = document.createElementNS(NS, 'rect');
      Object.entries({ x: wi * W - BW / 2, y: 0.5, width: BW, height: BH, rx: 2, class: 'pk black', 'data-midi': m }).forEach(([k, v]) => r.setAttribute(k, v));
      gB.appendChild(r); keys.set(m, r);
    }
    svg.append(gW, gB);
    el.appendChild(svg);
  }

  const midiAt = (x, y) => { const t = document.elementFromPoint(x, y); return t?.dataset?.midi ? +t.dataset.midi : null; };
  if (interactive) {
    el.addEventListener('pointerdown', e => {
      const m = midiAt(e.clientX, e.clientY); if (m == null) return;
      e.preventDefault();
      el.setPointerCapture?.(e.pointerId);
      pointers.set(e.pointerId, m); onPress?.(m);
    });
    const end = e => { const m = pointers.get(e.pointerId); if (m == null) return; pointers.delete(e.pointerId); onRelease?.(m); };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('contextmenu', e => e.preventDefault());
  }

  // states: { midi: 'held' | 'hint' | 'correct' | 'wrong' }, fills: { midi: cssColor }
  function paint(states = {}, fills = {}) {
    for (const [m, r] of keys) {
      r.classList.remove('held', 'hint', 'correct', 'wrong');
      if (states[m]) r.classList.add(states[m]);
      r.style.fill = fills[m] || '';
    }
  }

  return { build, paint, get range() { return [lo, hi]; } };
}
