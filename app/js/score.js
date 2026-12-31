// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// The score: a MusicXML document plus everything the app works out from it: what sounds
// when, which hand plays it, and the order measures are played in once repeats are followed.
// The document itself is what gets saved, so nothing in a file is lost by opening it here.

const SEMI = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
export const STEPS = 'CDEFGAB';
const NAT = { 1: '♯', 2: '𝄪', '-1': '♭', '-2': '𝄫', 0: '' };
export const kids = (el, tag) => [...el.children].filter(c => c.tagName === tag);
export const kid = (el, tag) => { if (el) for (const c of el.children) if (c.tagName === tag) return c; return null; };
export const text = (el, tag) => kid(el, tag)?.textContent.trim() ?? null;
export const nameOf = n => n.step + NAT[n.alter];
export const midiOf = (step, alter, octave) => 12 * (octave + 1) + SEMI[step] + alter;
export const keyAlter = (fifths, step) => {
  const i = 'FCGDAEB'.indexOf(step);
  return fifths > 0 ? (i < fifths ? 1 : 0) : (6 - i < -fifths ? -1 : 0);
};
const gcd = (a, b) => b ? gcd(b, a % b) : a, lcm = (a, b) => a / gcd(a, b) * b;

export class Score {
  constructor(doc) {
    this.doc = doc;
    this.nextId = 1;
    this.normalize();
    this.refresh();
  }

  // One time unit for the whole piece, fine enough for 32nds and triplets, and an id on every note.
  normalize() {
    const { doc } = this;
    let D = 48;
    for (const d of doc.querySelectorAll('divisions')) D = lcm(D, Math.max(1, Math.round(+d.textContent || 1)));
    if (D > 1e6) D = 10080;
    this.D = D;
    const used = new Set();
    for (const el of doc.querySelectorAll('note[id]')) used.add(el.getAttribute('id'));
    for (const id of used) { const m = /^n(\d+)$/.exec(id); if (m) this.nextId = Math.max(this.nextId, +m[1] + 1); }
    const seen = new Set();
    for (const part of kids(doc.documentElement, 'part')) {
      let div = 1, first = true;
      for (const m of kids(part, 'measure')) for (const el of [...m.children]) {
        if (el.tagName === 'attributes') {
          const d = kid(el, 'divisions');
          if (d) { div = +d.textContent || 1; if (first) d.textContent = D; else d.remove(); first = false; }
        } else if (['note', 'backup', 'forward'].includes(el.tagName)) {
          const d = kid(el, 'duration'); if (d) d.textContent = Math.round(+d.textContent * D / div);
          if (el.tagName === 'note') {
            const id = el.getAttribute('id');
            if (!id || seen.has(id)) el.setAttribute('id', this.newId());
            seen.add(el.getAttribute('id'));
          }
        } else if (['harmony', 'direction', 'sound'].includes(el.tagName)) { const o = kid(el, 'offset'); if (o) o.textContent = Math.round(+o.textContent * D / div); }
      }
    }
  }
  newId() { return 'n' + this.nextId++; }

  refresh() {
    const { doc, D } = this, root = doc.documentElement;
    const q = s => root.querySelector(s)?.textContent.trim() || '';
    this.title = q('work > work-title') || q(':scope > movement-title')
      || [...root.querySelectorAll('credit')].find(c => /title/.test(text(c, 'credit-type') || '') && !/sub/.test(text(c, 'credit-type')))?.querySelector('credit-words')?.textContent.trim() || '';
    this.composer = [...root.querySelectorAll('identification > creator')].find(c => c.getAttribute('type') === 'composer')?.textContent.trim() || '';
    this.parts = kids(root, 'part').map((el, i) => ({ el, index: i, id: el.getAttribute('id'),
      name: root.querySelector(`score-part[id="${el.getAttribute('id')}"] > part-name`)?.textContent.trim() || `Part ${i + 1}`, notes: [], staves: 1 }));
    this.measures = [];
    this.byId = new Map();
    for (const p of this.parts) this.readPart(p);
    // lay measures end to end; every part's measure starts together
    let at = 0;
    for (const m of this.measures) { m.start = at; at += m.length; }
    this.length = at;
    for (const p of this.parts) for (const n of p.notes) n.at = this.measures[n.m].start + n.t;
    this.linkTies();
    this.order = playOrder(this.measures);
    if (this.partIndex == null || !this.parts[this.partIndex]) {
      // practice the piano part: the one on two staves with the most notes
      const rank = p => (p.staves > 1 ? 1e6 : 0) + p.notes.filter(n => !n.rest).length;
      this.partIndex = this.parts.reduce((b, p) => rank(p) > rank(this.parts[b]) ? p.index : b, 0);
    }
  }
  get part() { return this.parts[this.partIndex]; }

  readPart(part) {
    const { D } = this;
    let key = 0, beats = 4, type = 4, tempo = null, transpose = 0;
    const clefs = {};
    kids(part.el, 'measure').forEach((el, mi) => {
      let M = this.measures[mi];
      if (!M) { M = { index: mi, number: el.getAttribute('number') || String(mi + 1), length: 0, implicit: el.getAttribute('implicit') === 'yes', els: [], jumps: {}, keys: [] }; Object.defineProperty(M, 'key', { get: () => M.keys[this.partIndex ?? 0] ?? M.keys[0] ?? 0 }); this.measures[mi] = M; }
      M.els[part.index] = el;
      let t = 0, max = 0, lastT = 0, lastNote = null; const signs = Object.entries(clefs).map(([staff, c]) => ({ staff: +staff, t: -1, sign: c.sign })), from = part.notes.length;
      for (const c of el.children) {
        switch (c.tagName) {
          case 'attributes': {
            const k = c.querySelector('key > fifths'); if (k) key = +k.textContent;
            const ti = kid(c, 'time'); if (ti && kid(ti, 'beats')) { beats = kids(ti, 'beats').reduce((s, b) => s + b.textContent.split('+').reduce((x, y) => x + +y, 0), 0); type = +text(ti, 'beat-type'); }
            const st = kid(c, 'staves'); if (st) part.staves = Math.max(part.staves, +st.textContent);
            const tr = c.querySelector('transpose > chromatic'); if (tr) transpose = +tr.textContent;
            for (const cl of kids(c, 'clef')) { const no = cl.getAttribute('number') || '1'; clefs[no] = { sign: text(cl, 'sign'), line: +text(cl, 'line'), oct: +(text(cl, 'clef-octave-change') || 0) }; signs.push({ staff: +no, t, sign: clefs[no].sign }); }
            break;
          }
          case 'backup': t -= +text(c, 'duration') || 0; break;
          case 'forward': t += +text(c, 'duration') || 0; max = Math.max(max, t); break;
          case 'direction': case 'sound': {
            const s = c.tagName === 'sound' ? c : kid(c, 'sound');
            if (s) {
              if (s.getAttribute('tempo')) { (M.tempos ||= []).push({ t, qpm: +s.getAttribute('tempo') }); }
              for (const j of ['dacapo', 'dalsegno', 'segno', 'coda', 'tocoda', 'fine']) if (s.getAttribute(j)) M.jumps[j] = s.getAttribute(j);
            }
            // a metronome mark, or words, with no playing instruction attached
            const mm = c.querySelector('direction-type > metronome');
            if (mm && !s?.getAttribute('tempo')) { const per = parseFloat(text(mm, 'per-minute')), unit = { whole: 4, half: 2, quarter: 1, eighth: .5, '16th': .25 }[text(mm, 'beat-unit')]; if (per && unit) (M.tempos ||= []).push({ t, qpm: per * unit * (kid(mm, 'beat-unit-dot') ? 1.5 : 1) }); }
            const w = [...c.querySelectorAll('direction-type > words')].map(x => x.textContent).join(' ').trim();
            if (/^d\.?\s*c\.?(\s|$)|^da capo/i.test(w)) M.jumps.dacapo ||= 'yes'; else if (/^d\.?\s*s\.?(\s|$)|^dal segno/i.test(w)) M.jumps.dalsegno ||= 'segno'; else if (/^fine\.?$/i.test(w)) M.jumps.fine ||= 'yes'; else if (/^to coda/i.test(w)) M.jumps.tocoda ||= 'coda';
            if (c.querySelector('direction-type > segno')) M.jumps.segno ||= 'segno';
            if (c.querySelector('direction-type > coda') && !M.jumps.tocoda) M.jumps.coda ||= 'coda';
            break;
          }
          case 'barline': {
            const r = kid(c, 'repeat'), e = kid(c, 'ending');
            if (r?.getAttribute('direction') === 'forward') M.repeatStart = true;
            if (r?.getAttribute('direction') === 'backward') M.repeatEnd = +(r.getAttribute('times') || 2);
            if (e) { const nums = (e.getAttribute('number') || '1').split(/[,\s]+/).map(Number).filter(Boolean); if (e.getAttribute('type') === 'start') M.endingStart = nums; else M.endingStop = nums; }
            break;
          }
          case 'note': {
            const grace = !!kid(c, 'grace'), chord = !!kid(c, 'chord'), dur = grace ? 0 : +text(c, 'duration') || 0;
            const p = kid(c, 'pitch'), rest = kid(c, 'rest'), start = chord ? lastT : t;
            const n = { id: c.getAttribute('id'), el: c, part: part.index, m: mi, t: start, dur, grace, chord, rest: !!rest,
              wholeRest: rest?.getAttribute('measure') === 'yes', hidden: c.getAttribute('print-object') === 'no',
              voice: text(c, 'voice') || '1', staff: +(text(c, 'staff') || 1), cue: !!kid(c, 'cue'),
              tieStart: kids(c, 'tie').some(x => x.getAttribute('type') === 'start') || kids(c, 'notations').some(x => kids(x, 'tied').some(y => ['start', 'continue', 'let-ring'].includes(y.getAttribute('type')) && y.getAttribute('type') !== 'let-ring')),
              tieStop: kids(c, 'tie').some(x => x.getAttribute('type') === 'stop') || kids(c, 'notations').some(x => kids(x, 'tied').some(y => ['stop', 'continue'].includes(y.getAttribute('type')))) };
            if (p) { n.step = text(p, 'step'); n.alter = Math.round(+(text(p, 'alter') || 0)); n.octave = +text(p, 'octave'); n.midi = midiOf(n.step, n.alter, n.octave) + transpose; n.transpose = transpose; }
            else if (!rest) n.unpitched = true;
            n.first = chord ? lastNote : n;
            if (!chord) lastNote = n;
            part.notes.push(n); this.byId.set(n.id, n);
            if (!chord && !grace) { lastT = t; t += dur; max = Math.max(max, t); }
            if (grace && !chord) lastT = t;
            break;
          }
        }
      }
      // the clef each note is written in, which can change partway through a measure
      for (let i = from; i < part.notes.length; i++) { const n = part.notes[i]; let c = null; for (const s of signs) if (s.staff === n.staff && s.t <= n.t && (!c || s.t >= c.t)) c = s; n.clef = c?.sign ?? 'G'; }
      (M.keys ||= [])[part.index] = key; M.beats ??= beats; M.beatType ??= type;
      M.nominal = Math.round(beats * 4 / type * D);
      (M.partLength ||= [])[part.index] = max;
      (M.clefs ||= [])[part.index] = structuredClone(clefs);
      M.length = Math.max(M.length, max);
      if (!max && part.index === 0) M.length = Math.max(M.length, M.nominal);
      M.tempo = M.tempos?.[0].qpm ?? null;
    });
  }

  // Join each tied note to the one it continues, so held notes are not asked for twice.
  // A tie that leads nowhere is left as an ordinary note.
  linkTies() {
    for (const p of this.parts) {
      const open = new Map();
      const sorted = p.notes.filter(n => n.midi != null && !n.grace).sort((a, b) => a.at - b.at);
      for (const n of sorted) { n.held = false; n.sounds = n.dur; n.tiedFrom = null; }
      for (const n of sorted) {
        if (n.tieStop) {
          const prev = open.get(n.midi);
          if (prev && Math.abs(prev.at + prev.dur - n.at) <= 2) { n.held = true; n.tiedFrom = prev; let r = prev; while (r.tiedFrom) r = r.tiedFrom; r.sounds = n.at + n.dur - r.at; }
          else n.looseTie = true;
        }
        if (n.tieStart) open.set(n.midi, n); else if (open.get(n.midi)?.at <= n.at) open.delete(n.midi);
      }
    }
  }

  tempoAt(at) { let q = 96; for (const m of this.measures) { if (m.start > at) break; for (const t of m.tempos || []) if (m.start + t.t <= at && t.qpm > 0) q = t.qpm; } return q; }
  // how the beat falls: 6/8, 9/8 and 12/8 are counted in dotted quarters
  beatOf(m) { const M = this.measures[m]; const one = 4 / M.beatType * this.D; return M.beatType >= 8 && M.beats % 3 === 0 ? one * 3 : one; }

  // What has to be played, moment by moment. hand: 'both' | 'right' | 'left'
  steps(hand = 'both') {
    const by = new Map();
    for (const n of this.part.notes) {
      if (n.midi == null || n.held || n.grace || n.cue) continue;
      if (hand === 'right' && this.handOf(n) !== 'right') continue;
      if (hand === 'left' && this.handOf(n) !== 'left') continue;
      if (!by.has(n.at)) by.set(n.at, { at: n.at, m: n.m, t: n.t, notes: [] });
      by.get(n.at).notes.push(n);
    }
    return [...by.values()].sort((a, b) => a.at - b.at);
  }
  handOf(n) { return this.part.staves > 1 && n.staff > 1 ? 'left' : 'right'; }
  get twoHands() { return this.part.staves > 1; }

  // The steps in playing order. repeats: follow the repeat signs, or play straight through.
  sequence(hand, repeats = true) {
    const steps = this.steps(hand), byM = new Map();
    for (const s of steps) { if (!byM.has(s.m)) byM.set(s.m, []); byM.get(s.m).push(s); }
    const order = repeats ? this.order : straight(this.measures);
    const out = []; let clock = 0;
    for (const o of order) {
      const M = this.measures[o.m];
      for (const s of byM.get(o.m) || []) out.push({ ...s, pass: o.pass, clock: clock + s.t });
      clock += M.length;
    }
    return out;
  }
}

// Straight through: no repeats, and of several endings only the last.
export function straight(ms) {
  const end = endingsOf(ms), out = [];
  for (let i = 0; i < ms.length; i++) { if (end[i]) { let k = i; while (k + 1 < ms.length && end[k + 1] === end[i]) k++; if (end[k + 1]) { i = k; continue; } } out.push({ m: i, pass: 1 }); }
  return out;
}
// Which ending each measure is under. (A bracket with no closing mark, as scans can have, ends at
// its repeat sign, or after one measure.)
function endingsOf(ms) {
  const n = ms.length, ending = new Array(n).fill(null);
  for (let a = 0; a < n; a++) {
    if (!ms[a].endingStart) continue;
    let b = a; while (b < n && !ms[b].endingStop && !(b > a && ms[b].endingStart)) b++;
    if (b === n || !ms[b].endingStop) { b = a; for (let k = a; k < Math.min(n, a + 8) && !(k > a && ms[k].endingStart); k++) if (ms[k].repeatEnd) { b = k; break; } }
    for (let k = a; k <= b; k++) ending[k] = ms[a].endingStart;
  }
  return ending;
}

// The order measures are played in: repeats, first and second endings, D.C., D.S., Coda and Fine.
export function playOrder(ms) {
  const out = []; const n = ms.length;
  if (!n) return out;
  const ending = endingsOf(ms);
  let i = 0, start = 0, pass = 1, jumped = false, guard = 0;
  const times = new Map();     // how often each repeat sign has been taken
  while (i < n && guard++ < n * 12) {
    const m = ms[i];
    if (m.repeatStart && start !== i) { start = i; pass = 1; }
    if (ending[i] && !ending[i].includes(jumped ? Math.max(...lastEnding(i)) : pass)) { i++; continue; }
    out.push({ m: i, pass: jumped ? 100 + pass : pass });
    if (jumped && m.jumps.fine) break;
    if (jumped && m.jumps.tocoda) { const c = ms.findIndex((x, k) => k > i && x.jumps.coda); if (c > 0) { i = c; continue; } }
    if (m.repeatEnd && !jumped) {
      const done = times.get(i) || 0, more = ending[i] ? pass < Math.max(m.repeatEnd > 2 ? m.repeatEnd : 0, ...lastEnding(i)) : done < m.repeatEnd - 1;
      if (more) { times.set(i, done + 1); pass++; i = start; continue; }
      // finished: anything after this belongs to a new section, unless another ending follows
      if (!ending[i + 1]) { start = i + 1; pass = 1; }
    }
    if (ending[i] && !ending[i + 1] && !m.repeatEnd) { start = i + 1; pass = 1; }
    if (!jumped && (m.jumps.dacapo || m.jumps.dalsegno)) {
      const to = m.jumps.dacapo ? 0 : ms.findIndex(x => x.jumps.segno);
      jumped = true; i = Math.max(0, to); pass = 1; continue;
    }
    i++;
  }
  return out;
  // after a D.C. or D.S. only the last ending is played
  function lastEnding(i) {
    let a = i; while (a > 0 && ending[a - 1]) a--;
    const all = []; for (let k = a; k < n && ending[k]; k++) all.push(...ending[k]);
    return all;
  }
}
