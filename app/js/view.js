// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Draws the score (with Verovio) and everything laid over it: the blue marker, note names,
// chord names, and the marks on doubtful measures. Every drawn note carries the
// id it has in the file, so what you tap is what the app knows about.
import { nameOf } from './score.js?v=0.2.4';
import { toXmlText } from './files.js?v=0.2.4';
import { chordNames } from './chords.js?v=0.2.4';

const NS = 'http://www.w3.org/2000/svg';
let toolkit = null;
async function loadToolkit() {
  toolkit ??= (async () => {
    const [{ default: make }, { VerovioToolkit }] = await Promise.all([import('../vendor/verovio/verovio-module.js'), import('../vendor/verovio/verovio.js')]);
    return new VerovioToolkit(await make());
  })();
  return toolkit;
}
const svgEl = (tag, attrs, parent) => { const e = document.createElementNS(NS, tag); for (const k in attrs) e.setAttribute(k, attrs[k]); parent?.append(e); return e; };

export class View {
  constructor(host, { onTap } = {}) {
    this.host = host; this.zoom = 1; this.shrink = 1; this.names = 'none'; this.chords = false; this.byStaff = true; this.score = null; this.marks = new Map();
    this.job = 0;
    host.addEventListener('click', e => { const hit = this.hitTest(e); if (hit) onTap?.(hit, e); });
  }

  // chords named for each staff: above the top one, below the others
  get splitChords() { return this.chords && this.byStaff && this.score?.part.staves > 1; }

  async draw(score, { keepScroll = false } = {}) {
    const job = ++this.job, tk = await loadToolkit(); if (job !== this.job) return false;
    this.score = score;
    const y = window.scrollY, width = Math.max(280, this.host.clientWidth), full = 62 * this.zoom * (width < 600 ? .72 : width < 900 ? .88 : 1);
    // a short piece that just misses fitting on the screen is drawn a little smaller, so that all of it shows
    const room = this.zoom === 1 ? this.fitSpace?.() : 0;             // null: keep the size it has (while editing)
    if (room !== null) this.shrink = 1; this.extra = 0;
    this.render(tk, width, full * this.shrink);
    const high = () => (this.systems[this.systems.length - 1]?.b ?? 0) + this.space * 2;
    if (room > 200 && high() > room && high() * .68 <= room) for (this.shrink = .95; this.shrink > .67; this.shrink -= .045) { this.render(tk, width, full * this.shrink); if (high() <= room) break; }
    this.overlay();
    // chord names below one line and above the next need room for both, and for an area's bracket between them
    if (this.splitChords) {
      let short = 0; for (let i = 1; i < this.systems.length; i++) { const up = this.systems[i - 1], sys = this.systems[i]; short = Math.max(short, (up.chordBottom ?? up.b) + 32 - (sys.chordTop ?? sys.y - this.space * 2.7)); }
      if (short > 1) { this.extra = Math.ceil(short / (this.space / 2)); this.render(tk, width, full * this.shrink); this.overlay(); }
    }

    if (keepScroll) window.scrollTo(0, y);
    return true;
  }
  render(tk, width, size) {
    const scale = Math.max(20, Math.round(size));
    tk.setOptions({ scale, pageWidth: Math.round(width * 100 / scale), pageHeight: 60000, adjustPageHeight: true, breaks: 'auto', header: 'none', footer: 'none', svgViewBox: true, svgBoundingBoxes: false,
      pageMarginLeft: 60, pageMarginRight: 20, pageMarginTop: this.chords ? 90 : 40, pageMarginBottom: this.splitChords ? 130 : 60, spacingSystem: this.splitChords ? Math.min(48, 12 + this.extra) : this.chords ? 9 : 6, spacingStaff: 9, mnumInterval: 0, justifyVertically: false, spacingNonLinear: .58, lyricSize: 4 });
    if (!tk.loadData(this.drawable(this.score))) throw new Error('This music couldn’t be drawn.');
    const pages = []; for (let p = 1; p <= tk.getPageCount(); p++) pages.push(tk.renderToSVG(p));
    this.host.innerHTML = pages.join('');
    for (const svg of this.host.querySelectorAll(':scope > svg')) { const vb = (svg.getAttribute('viewBox') || '').split(' ').map(Number); svg.setAttribute('width', width); if (vb[3]) svg.setAttribute('height', Math.round(vb[3] * width / vb[2])); svg.setAttribute('role', 'img'); svg.setAttribute('aria-label', `Sheet music: ${score.title || 'untitled'}`); svg.querySelector(':scope > desc')?.remove(); }
    this.index();
  }

  // The same music laid out on paper, with its title.
  async pages(score) {
    const tk = await loadToolkit(), metric = !/^en-(US|CA)$/i.test(navigator.language), W = metric ? 2100 : 2159, H = metric ? 2970 : 2794;
    tk.setOptions({ scale: 45, pageWidth: Math.round(W * .9 / .45 * .5), pageHeight: Math.round(H * .8 / .45 * .5), adjustPageHeight: false, breaks: 'auto', header: 'none', footer: 'none', svgViewBox: true, pageMarginLeft: 60, pageMarginRight: 20, pageMarginTop: 120, pageMarginBottom: 40, spacingSystem: 8, spacingStaff: 9, justifyVertically: false });
    if (!tk.loadData(this.drawable(score))) return [];
    const out = []; for (let p = 1; p <= tk.getPageCount(); p++) out.push(tk.renderToSVG(p)); return out;
  }

  // The file as Verovio should draw it: line breaks left to us, and our own chord names when they're on.
  drawable(score) {
    const d = score.doc.cloneNode(true);
    d.querySelectorAll('part > measure > attributes > clef').forEach((c, i) => c.setAttribute('id', 'clef-' + i));      // so a clef can be tapped
    d.querySelectorAll('print, defaults, credit').forEach(e => e.remove());
    d.querySelectorAll('measure-style > multiple-rest').forEach(e => e.parentElement.remove());      // every measure is drawn, so every measure can be tapped
    if (score.parts.length < 2) d.querySelectorAll('part-name, part-abbreviation, part-name-display, part-abbreviation-display').forEach(e => { e.textContent = ''; });
    // a part with nothing to play in it only takes up room
    const root = d.documentElement, parts = [...root.children].filter(c => c.tagName === 'part');
    if (parts.length > 1) score.parts.forEach((p, i) => { if (p !== score.part && !p.notes.some(n => !n.rest)) { parts[i].remove(); root.querySelector(`score-part[id="${p.id}"]`)?.remove(); } });
    return toXmlText(d);
  }

  // Where everything landed on the page.
  index() {
    const { host, score } = this, base = host.getBoundingClientRect();
    this.at = new Map(); this.measureEls = []; this.systems = [];
    const rel = r => ({ x: r.left - base.left, y: r.top - base.top, w: r.width, h: r.height });
    for (const n of score.byId.values()) {
      const el = host.querySelector('#' + CSS.escape(n.id)); if (!el) continue;
      const head = el.querySelector('.notehead') || el, r = rel(head.getBoundingClientRect());
      if (r.w || r.h) this.at.set(n.id, { el, ...r });
    }
    // clefs drawn partway along (the ones that start a line are the line's own)
    this.clefs = [...host.querySelectorAll('g.layer g.clef')].map(el => ({ i: +/^clef-(\d+)$/.exec(el.id)?.[1], el, ...rel(el.getBoundingClientRect()) })).filter(c => c.i >= 0 && c.w);
    // measures in the order they're drawn, with the lines of their staves
    host.querySelectorAll('g.system').forEach((sys, si) => {
      const list = [];
      sys.querySelectorAll('g.measure').forEach(me => {
        const lines = [...me.querySelectorAll(':scope > g.staff')].map(st => { const ps = [...st.children].filter(c => c.tagName === 'path').slice(0, 5); if (!ps.length) return null; const a = ps[0].getBoundingClientRect(), b = ps[ps.length - 1].getBoundingClientRect(); return rel({ left: a.left, top: a.top, width: a.width, height: b.bottom - a.top }); }).filter(Boolean);
        if (!lines.length) return;
        const m = { index: this.measureEls.length, el: me, x: lines[0].x, w: lines[0].w, y: Math.min(...lines.map(l => l.y)), b: Math.max(...lines.map(l => l.y + l.h)), staves: lines, system: si };
        this.measureEls.push(m); list.push(m);
      });
      if (list.length) this.systems.push({ y: Math.min(...list.map(m => m.y)), b: Math.max(...list.map(m => m.b)), measures: list });
    });
    this.space = (this.measureEls[0]?.staves[0].h || 32) / 4;     // the gap between two staff lines
  }

  overlay() {
    this.layer?.remove(); this.under?.remove();
    const h = this.host.scrollHeight, w = this.host.clientWidth;
    this.under = svgEl('svg', { class: 'under', width: w, height: h, 'aria-hidden': 'true' }); this.host.prepend(this.under);
    this.layer = svgEl('svg', { class: 'over', width: w, height: h, 'aria-hidden': 'true' }); this.host.append(this.layer);
    this.band = svgEl('rect', { class: 'band', rx: this.space * .8, visibility: 'hidden' }, this.under);
    this.host.classList.toggle('no-chords', !this.chords);
    if (this.names !== 'none') this.drawNames();
    for (const s of this.systems) { delete s.chordTop; delete s.chordBottom; }
    if (this.chords) this.drawChords();
    this.drawMarks(); this.areas?.draw();
  }

  // names: 'none' | 'both' | 'treble' | 'bass', going by the clef each note is written in
  // A letter in each notehead, made a little larger so it can be read.
  drawNames() {
    const g = svgEl('g', { class: 'names' }, this.layer), s = this.space, only = { treble: 'G', bass: 'F' }[this.names];
    for (const n of this.score.part.notes) {
      if (n.midi == null || n.grace || only && n.clef !== only) continue;
      const p = this.at.get(n.id); if (!p) continue;
      const open = ['half', 'whole', 'breve'].includes(n.el.querySelector(':scope > type')?.textContent) || (!n.el.querySelector(':scope > type') && n.dur >= this.score.D * 2);
      const cx = p.x + p.w / 2, cy = p.y + p.h / 2, label = nameOf(n), t = svgEl('g', { class: 'nm' + (open ? ' open' : ''), 'data-n': n.id }, g);
      svgEl('ellipse', { cx, cy, rx: s * (label.length > 1 ? 1.02 : .86), ry: s * .72 }, t);
      const x = svgEl('text', { x: cx, y: cy, 'font-size': s * (label.length > 1 ? 1.12 : 1.3), 'text-anchor': 'middle', 'dominant-baseline': 'central' }, t); x.textContent = label;
    }
  }
  drawChords() {
    const g = svgEl('g', { class: 'chords' }, this.layer), s = this.space, own = this.host.querySelector('g.harm');
    if (own) return;                                                // the file already names its chords
    const onset = new Map(); for (const n of this.score.part.notes) { const p = this.at.get(n.id); if (!p || n.grace) continue; const k = n.at; if (!onset.has(k) || p.x < onset.get(k)) onset.set(k, p.x); }
    // how far up and down the notes of each line reach
    const reach = new Map(), rows = this.splitChords ? this.score.part.staves : 1;
    for (const M of this.measureEls) {
      const sys = this.systems[M.system]; if (!reach.has(sys)) reach.set(sys, M.staves.map(() => ({ top: 1e9, bottom: -1e9 }))); const at = reach.get(sys);
      M.staves.forEach((st, k) => { at[k].top = Math.min(at[k].top, st.y); at[k].bottom = Math.max(at[k].bottom, st.y + st.h); });
      for (const n of this.score.part.notes) if (n.m === M.index && at[n.staff - 1]) { const p = this.at.get(n.id), r = at[n.staff - 1]; if (!p) continue; const stem = n.midi != null ? s * 1.6 : 0; r.top = Math.min(r.top, p.y - stem); if (n.midi != null) { const e = p.el.getBoundingClientRect(), y = e.bottom - this.host.getBoundingClientRect().top; r.bottom = Math.max(r.bottom, y); } }
    }
    const fs = s * 1.55;
    for (let k = 0; k < rows; k++) {
      let lastX = -1e9, lastSys = null;
      for (const c of chordNames(this.score, this.splitChords ? k + 1 : null)) {
        const M = this.measureEls[c.m]; if (!M) continue;
        const sys = this.systems[M.system], r = reach.get(sys)[k], x = onset.get(c.at) ?? M.x + s, wide = c.name.length * fs * .58; if (!r) continue;
        if (sys === lastSys && x < lastX + s * .5) continue;
        const y = k ? r.bottom + fs * 1.25 : Math.max(fs, r.top - s * (rows > 1 ? 1.2 : 2.4));
        if (!k) sys.chordTop = Math.min(sys.chordTop ?? 1e9, y - fs);
        if (k === rows - 1 && k) sys.chordBottom = Math.max(sys.chordBottom ?? -1e9, y + fs * .25);
        const t = svgEl('text', { x, y, 'font-size': fs, class: 'chord-name', 'data-staff': this.splitChords ? k + 1 : 0, 'data-m': c.m }, g); t.textContent = c.name;
        lastX = x + wide; lastSys = sys;
      }
    }
  }

  // marks: Map measure → class ('doubt' | 'fixed' | 'long' | 'loop'); weak: Map measure → 'weak' | 'very'
  setRange(r) { this.range = r; if (this.under) this.drawMarks(); }          // [first, last] measure of the area being practiced
  setMarks(marks, weak = null) { this.marks = marks; this.weak = weak; if (this.under) this.drawMarks(); }
  drawMarks() {
    this.under.querySelector('.marks')?.remove();
    const g = svgEl('g', { class: 'marks' }); this.under.prepend(g);
    if (this.range) for (let m = this.range[0]; m <= this.range[1]; m++) { const M = this.measureEls[m]; if (M) svgEl('rect', { x: M.x, y: M.y - this.space * 1.6, width: M.w, height: M.b - M.y + this.space * 3.2, class: 'mk loop' }, g); }
    for (const [m, cls] of this.marks) { const M = this.measureEls[m]; if (!M) continue; svgEl('rect', { x: M.x, y: M.y - this.space * 1.6, width: M.w, height: M.b - M.y + this.space * 3.2, rx: this.space * .6, class: 'mk ' + cls }, g); }
    // see-through, so it can lie over the others
    for (const [m, cls] of this.weak || []) { const M = this.measureEls[m]; if (M) svgEl('rect', { x: M.x, y: M.y - this.space * 1.6, width: M.w, height: M.b - M.y + this.space * 3.2, rx: this.space * .6, class: 'mk ' + cls }, g); }
  }

  // ---------- The marker ----------
  // lead: a measure to put the marker on instead, for rests before the first note
  show(step, { scroll = true, lead = null } = {}) {
    this.band?.classList.remove('paused');
    this.host.querySelectorAll('.now, .hit').forEach(e => e.classList.remove('now', 'hit'));
    if (!step) { this.band?.setAttribute('visibility', 'hidden'); return; }
    const M = this.measureEls[lead ?? step.m]; if (!M) return;
    let x0 = 1e9, x1 = -1e9;
    for (const n of step.notes) { const p = this.at.get(n.id); if (!p) continue; this.tag(n.id, 'now', true); x0 = Math.min(x0, p.x); x1 = Math.max(x1, p.x + p.w); }
    if (lead != null) { x0 = 1e9; for (const n of this.score.part.notes) if (n.m === lead) { const p = this.at.get(n.id); if (p) x0 = Math.min(x0, p.x); } if (x0 === 1e9) x0 = M.x + this.space * 2; x1 = x0 + this.space * 1.2; }
    if (x1 < x0) return;
    const s = this.space, sys = this.systems[M.system];
    for (const [k, v] of Object.entries({ x: x0 - s * .8, y: M.y - s * 2, width: x1 - x0 + s * 1.6, height: M.b - M.y + s * 4, visibility: 'visible' })) this.band.setAttribute(k, v);
    if (scroll) this.scrollTo(sys);
  }
  tag(id, cls, on) {
    const p = this.at.get(id); p?.el.classList.toggle(cls, on);
    this.layer?.querySelector(`.nm[data-n="${CSS.escape(id)}"]`)?.classList.toggle(cls, on);
  }
  // Playing in time: notes stay green or red until the next run
  judge(notes, cls) { for (const n of notes) { this.tag(n.id, cls === 'got' ? 'miss' : 'got', false); this.tag(n.id, cls, true); } }
  clearJudged() { this.host.querySelectorAll('.got, .miss').forEach(e => e.classList.remove('got', 'miss')); }

  // Keep the line being played near the top, with the next one in sight.
  scrollTo(sys, force = false) {
    if (!sys) return;
    const same = this.shownSys === sys; this.shownSys = sys;
    const y = v => this.host.getBoundingClientRect().top + window.scrollY + v, pad = this.space * 3;
    const bar = this.topSpace?.() ?? 0, bottom = this.bottomSpace?.() ?? 0, room = innerHeight - bar - bottom;
    // where the page is heading, if it's still gliding from the last line
    const cur = this.heading != null && performance.now() - this.headed < 700 ? this.heading : window.scrollY;
    const top = y(sys.y) - pad, end = y(sys.b) + pad, next = this.systems[this.systems.indexOf(sys) + 1], want = next && y(next.b) - top < room ? y(next.b) + pad / 2 : end;
    if (!force && top >= cur + bar && (same ? end : want) <= cur + bar + room) return;
    if (same && !force && end - top > room && top < cur + bar + room / 2 && end > cur + bar + room / 2) return;      // bigger than the screen: leave it where the reader put it
    const to = Math.max(0, Math.min(top - bar - Math.max(0, Math.min(40, room - (end - top))), document.documentElement.scrollHeight - innerHeight));
    this.heading = to; this.headed = performance.now();
    window.scrollTo({ top: to, behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' });
  }

  // ---------- Tapping ----------
  hitTest(e) {
    if (!this.score || !this.measureEls?.length) return null;
    const base = this.host.getBoundingClientRect(), x = e.clientX - base.left, y = e.clientY - base.top, s = this.space;
    const clef = this.clefs.find(c => x > c.x - s * .7 && x < c.x + c.w + s * .7 && y > c.y - s * .7 && y < c.y + c.h + s * .7);
    let M = null, md = 1e9;
    for (const m of this.measureEls) { const dx = x < m.x ? m.x - x : x > m.x + m.w ? x - m.x - m.w : 0, dy = y < m.y ? m.y - y : y > m.b ? y - m.b : 0, d = dx * 2 + dy; if (d < md) { md = d; M = m; } }
    if (!M || md > s * 14) return null;
    const off = l => Math.abs(y - l.y - l.h / 2), staff = 1 + M.staves.reduce((b, l, i) => off(l) < off(M.staves[b]) ? i : b, 0);
    let note = null, nd = 1e9, near = null, xd = 1e9, here = null, hd = 1e9;      // here: the nearest on the staff that was tapped, rests too
    for (const n of this.score.part.notes) {
      if (n.m !== M.index) continue; const p = this.at.get(n.id); if (!p) continue;
      const dx = Math.abs(x - (p.x + p.w / 2)), dy = Math.abs(y - (p.y + p.h / 2)), d = Math.hypot(dx, dy);
      if (d < nd) { nd = d; note = n; }
      if (n.midi != null && dx < xd) { xd = dx; near = n; }
      if (n.staff === staff && dx < hd) { hd = dx; here = n; }
    }
    return { m: M.index, note: nd < s * 2.2 ? note : null, near, here, staff, x, y, clef: clef && nd > s ? clef.i : null };
  }
}
