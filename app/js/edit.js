// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Changes to the score, with undo. An edit takes a measure apart into voices, changes one thing
// and writes it back; every other measure stays exactly as the file had it.
//
// Lengths: making a note shorter or longer keeps the measure adding up when it can (a rest takes
// up the slack, or gives way). It never deletes other notes to make room: if they no longer fit,
// they move along, and the measure is marked as too long for you to sort out.
import { kids, kid, text, keyAlter, midiOf, STEPS } from './score.js?v=0.2.4';

export const TYPES = [['whole', 4], ['half', 2], ['quarter', 1], ['eighth', .5], ['16th', .25], ['32nd', .125]];
const ACC = { '-2': 'flat-flat', '-1': 'flat', 0: 'natural', 1: 'sharp', 2: 'double-sharp' };
const ORDER = ['grace', 'cue', 'chord', 'pitch', 'unpitched', 'rest', 'duration', 'tie', 'instrument', 'footnote', 'level', 'voice', 'type', 'dot', 'accidental', 'time-modification', 'stem', 'notehead', 'notehead-text', 'staff', 'beam', 'notations', 'lyric', 'play'];

export class Editor {
  constructor(score) { this.score = score; this.undos = []; this.redos = []; this.why = ''; }
  get doc() { return this.score.doc; }

  // Runs a change; keeps the way back only if something changed. fn returns the id to select next.
  change(fn) {
    const before = this.snapshot(); this.why = '';
    let sel;
    try { sel = fn(); } catch (e) { this.restore(before); throw e; }
    if (sel === false) { this.restore(before); return null; }
    this.undos.push(before); if (this.undos.length > 60) this.undos.shift(); this.redos = [];
    this.score.refresh();
    return sel ?? null;
  }
  // kept as text: sixty copies of a long piece as live documents would weigh down a tablet
  snapshot() { return { xml: new XMLSerializer().serializeToString(this.doc), nextId: this.score.nextId }; }
  restore(s) { this.score.doc = new DOMParser().parseFromString(s.xml, 'application/xml'); this.score.nextId = s.nextId; this.score.refresh(); }
  undo() { if (!this.undos.length) return false; this.redos.push(this.snapshot()); this.restore(this.undos.pop()); return true; }
  redo() { if (!this.redos.length) return false; this.undos.push(this.snapshot()); this.restore(this.redos.pop()); return true; }

  el(tag, content, attrs = {}) { const e = this.doc.createElement(tag); if (content != null) e.textContent = content; for (const [k, v] of Object.entries(attrs)) e.setAttribute(k, v); return e; }
  put(note, child) {              // place a child where MusicXML's fixed order wants it
    const rank = ORDER.indexOf(child.tagName);
    for (const c of note.children) if (ORDER.indexOf(c.tagName) > rank) { c.before(child); return; }
    note.append(child);
  }
  set(note, tag, content) { const e = kid(note, tag); if (content == null) { e?.remove(); return null; } if (e) { e.textContent = content; return e; } const n = this.el(tag, content); this.put(note, n); return n; }
  drop(note, ...tags) { for (const t of tags) kids(note, t).forEach(e => e.remove()); }

  // ---------- A measure as voices ----------
  open(n) {
    const { score } = this, el = score.measures[n.m].els[n.part], voices = new Map(), misc = [], right = [];
    let t = 0, slot = null; const graces = new Map(), take = v => { const g = graces.get(v) || []; graces.delete(v); return g; };
    for (const c of [...el.children]) {
      if (c.tagName === 'backup') t -= +text(c, 'duration');
      else if (c.tagName === 'forward') t += +text(c, 'duration');
      else if (c.tagName === 'note') {
        const v = text(c, 'voice') || '1';
        if (!voices.has(v)) voices.set(v, []);
        if (kid(c, 'grace')) { if (!graces.has(v)) graces.set(v, []); graces.get(v).push(c); continue; }
        if (kid(c, 'chord') && slot) { slot.els.push(c); continue; }
        const dur = +text(c, 'duration') || 0;
        slot = { at: t, dur, els: [c], graces: take(v), rest: !!kid(c, 'rest') };
        voices.get(v).push(slot); t += dur;
      } else if (c.tagName === 'barline' && c.getAttribute('location') !== 'left') right.push(c);
      else misc.push({ at: t, el: c });
    }
    for (const s of voices.values()) s.sort((a, b) => a.at - b.at);
    return { el, tails: graces, voices, misc, right, m: n.m, part: n.part };
  }
  slotOf(M, n) { for (const [v, slots] of M.voices) for (const s of slots) if (s.els.some(e => e.getAttribute('id') === n.id)) return { v, slots, s, i: slots.indexOf(s) }; return null; }

  close(M, touched = null) {
    const { el, voices, misc, right } = M;
    while (el.firstChild) el.firstChild.remove();
    const wait = misc.slice(), left = wait.filter(x => x.el.tagName === 'print' || (x.el.tagName === 'barline')), rest = wait.filter(x => !left.includes(x));
    left.forEach(x => el.append(x.el));
    let cur = 0;
    const go = t => { if (t === cur) return; const e = this.el(t < cur ? 'backup' : 'forward'); e.append(this.el('duration', Math.abs(t - cur))); el.append(e); cur = t; };
    const flush = at => { for (let i = 0; i < rest.length; i++) if (rest[i].at === at) { el.append(rest[i].el); rest.splice(i--, 1); } };
    flush(0);
    for (const [v, slots] of [...voices].sort((a, b) => a[0] - b[0])) {
      if (!slots.length) continue;
      if (touched == null || touched.has(v)) this.beams(slots, M.m);
      for (const s of slots) { go(s.at); flush(s.at); s.graces.forEach(g => el.append(g)); s.els.forEach(e => el.append(e)); cur = s.at + s.dur; }
      (M.tails.get(v) || []).forEach(g => el.append(g));              // grace notes after the last note
    }
    for (const x of [...rest].sort((a, b) => a.at - b.at)) { go(x.at); el.append(x.el); }
    const end = Math.max(0, ...[...voices.values()].flat().map(s => s.at + s.dur));
    go(end);
    right.forEach(b => el.append(b));
    this.accidentals(M);
  }

  // Beams follow the beat.
  beams(slots, m) {
    const { score } = this, D = score.D, beat = Math.max(score.beatOf(m), D);
    const runs = []; let run = null;
    for (const s of slots) {
      s.els.forEach(e => this.drop(e, 'beam', 'stem'));
      const type = text(s.els[0], 'type'), level = { eighth: 1, '16th': 2, '32nd': 3, '64th': 4 }[type] || 0;
      const b = Math.floor((s.at + 1) / beat);
      if (s.rest || !level) { run = null; continue; }
      if (!run || run.b !== b || run.end !== s.at) { run = { b, list: [] }; runs.push(run); }
      run.list.push({ s, level }); run.end = s.at + s.dur;
    }
    for (const { list } of runs) {
      if (list.length < 2) continue;
      list.forEach(({ s, level }, i) => {
        for (let k = 1; k <= level; k++) {
          const before = i > 0 && list[i - 1].level >= k, after = i < list.length - 1 && list[i + 1].level >= k;
          this.put(s.els[0], this.el('beam', before && after ? 'continue' : before ? 'end' : after ? 'begin' : i ? 'backward hook' : 'forward hook', { number: k }));
        }
      });
    }
  }

  // For files that leave the beaming to the program that wrote them.
  beamAll() {
    for (const p of this.score.parts) for (const M of this.score.measures) {
      const by = new Map();
      for (const n of p.notes) if (n.m === M.index && !n.grace) { if (!by.has(n.voice)) by.set(n.voice, []); const v = by.get(n.voice); if (n.chord && v.length) v[v.length - 1].els.push(n.el); else v.push({ at: n.t, dur: n.dur, els: [n.el], rest: n.rest }); }
      for (const v of by.values()) this.beams(v, M.index);
    }
  }

  // Which accidentals need printing: only where a note differs from the key or from earlier in the measure.
  accidentals(M) {
    const key = this.score.measures[M.m].keys[M.part], state = new Map();
    const all = [...M.voices.values()].flat().sort((a, b) => a.at - b.at).flatMap(s => s.graces.concat(s.els));
    for (const e of all) {
      const p = kid(e, 'pitch'); if (!p) { this.drop(e, 'accidental'); continue; }
      const step = text(p, 'step'), alter = Math.round(+(text(p, 'alter') || 0)), k = (text(e, 'staff') || '1') + step + text(p, 'octave');
      const tied = kids(e, 'tie').some(t => t.getAttribute('type') === 'stop');
      const now = state.has(k) ? state.get(k) : keyAlter(key, step);
      if (alter !== now && !tied) this.set(e, 'accidental', ACC[alter]); else this.drop(e, 'accidental');
      if (!tied) state.set(k, alter);
    }
  }

  // ---------- Pitch ----------
  setPitch(e, step, alter, octave) {
    const rest = kid(e, 'rest');
    let p = kid(e, 'pitch');
    if (!p) { p = this.el('pitch'); rest?.remove(); this.drop(e, 'unpitched'); e.removeAttribute('print-object'); this.put(e, p); }
    while (p.firstChild) p.firstChild.remove();
    p.append(this.el('step', step)); if (alter) p.append(this.el('alter', alter)); p.append(this.el('octave', octave));
  }
  // moving a note breaks its ties
  untie(n) {
    const e = n.el;
    const cut = (el, type) => { kids(el, 'tie').filter(t => t.getAttribute('type') === type).forEach(t => t.remove()); kids(el, 'notations').forEach(no => { kids(no, 'tied').filter(t => t.getAttribute('type') === type).forEach(t => t.remove()); if (!no.children.length) no.remove(); }); };
    const next = this.score.part.notes.find(x => x.tiedFrom === n);
    cut(e, 'start'); cut(e, 'stop'); if (next) cut(next.el, 'stop'); if (n.tiedFrom) cut(n.tiedFrom.el, 'start');
  }
  pitch(id, step, alter, octave) {
    const n = this.score.byId.get(id); if (!n) return null;
    if (octave < 0 || octave > 8) return null;
    const m = midiOf(step, alter, octave); if (m < 21 || m > 108) return null;
    return this.change(() => {
      this.untie(n);
      const M = this.open(n), at = this.slotOf(M, n);
      if (at && at.s.els.some(e => e !== n.el && kid(e, 'pitch') && text(kid(e, 'pitch'), 'step') === step && +text(kid(e, 'pitch'), 'octave') === octave)) { this.why = 'That note is already in the chord.'; return false; }
      if (n.wholeRest) {                             // an empty measure: the note takes what a single note can fill
        const full = this.score.measures[n.m].nominal, f = this.split(full)[0]; this.giveType(at.s, f.dur, f.type, f.dots);
        if (f.dur < full) at.slots.splice(at.i + 1, 0, ...this.rests(at.s.at + f.dur, full - f.dur, at.s.els[0]));
      }
      this.setPitch(n.el, step, alter, octave);
      if (at) { at.s.rest = false; this.sortChord(at.s); }
      this.close(M, new Set([at?.v])); return id;
    });
  }
  // steps on the staff (up is positive), keeping to the key
  move(id, by) {
    const n = this.score.byId.get(id); if (!n || n.midi == null) return null;
    const i = STEPS.indexOf(n.step) + n.octave * 7 + by, step = STEPS[((i % 7) + 7) % 7], oct = Math.floor(i / 7);
    return this.pitch(id, step, Math.abs(by) % 7 === 0 ? n.alter : keyAlter(this.score.measures[n.m].key, step), oct);
  }
  alter(id, a) { const n = this.score.byId.get(id); return n && n.midi != null ? this.pitch(id, n.step, a, n.octave) : null; }
  letter(id, step, near = null) {
    const n = this.score.byId.get(id); if (!n) return null;
    const ref = n.midi ?? near ?? (n.staff > 1 ? 50 : 71), a = keyAlter(this.score.measures[n.m].key, step);
    let best = 4; for (let o = 0; o < 9; o++) if (Math.abs(midiOf(step, a, o) - ref) < Math.abs(midiOf(step, a, best) - ref)) best = o;
    return this.pitch(id, step, a, best);
  }
  midi(id, m) {                    // spelled to suit the key
    const n = this.score.byId.get(id); if (!n) return null; m -= n.transpose || 0;
    const key = this.score.measures[n.m].key; let best = null;
    for (const step of STEPS) for (const a of [0, 1, -1]) { const o = Math.round((m - a - midiOf(step, 0, -1)) / 12) - 1; if (midiOf(step, a, o) !== m) continue; const c = a === keyAlter(key, step) ? 0 : a === 0 ? 1 : (a > 0) === (key >= 0) ? 2 : 3; if (!best || c < best.c) best = { c, step, a, o }; }
    return best && this.pitch(id, best.step, best.a, best.o);
  }
  sortChord(s) {
    const g = s.els.filter(e => kid(e, 'pitch')); if (g.length < 2) return;
    const lead = s.els[0], height = e => { const p = kid(e, 'pitch'); return +text(p, 'octave') * 7 + STEPS.indexOf(text(p, 'step')); };
    s.els.sort((a, b) => height(a) - height(b));
    if (s.els[0] !== lead) { this.drop(s.els[0], 'chord'); if (!kid(lead, 'chord')) this.put(lead, this.el('chord')); this.drop(lead, 'beam'); }
    s.els.slice(1).forEach(e => { if (!kid(e, 'chord')) this.put(e, this.el('chord')); });
  }

  // ---------- Length ----------
  // plain note values for a stretch of time, longest first
  split(ticks) {
    const D = this.score.D, out = [];
    for (const [type, q] of TYPES) for (const dots of [1, 0]) { const d = q * D * (dots ? 1.5 : 1); while (ticks >= d - .5 && d === Math.round(d)) { out.push({ type, dots, dur: d }); ticks -= d; } }
    return out;
  }
  giveType(s, dur, type = null, dots = 0, keepTuplet = false) {
    if (!type) { const f = this.split(dur)[0]; if (f && f.dur === dur) { type = f.type; dots = f.dots; } }
    s.dur = dur;
    for (const e of s.els) {
      this.set(e, 'duration', dur); this.drop(e, 'dot'); if (!keepTuplet) { this.drop(e, 'time-modification'); kids(e, 'notations').forEach(no => { kids(no, 'tuplet').forEach(t => t.remove()); if (!no.children.length) no.remove(); }); }
      if (type) this.set(e, 'type', type); else this.drop(e, 'type');
      for (let i = 0; i < dots; i++) this.put(e, this.el('dot'));
      kid(e, 'rest')?.removeAttribute('measure');
    }
  }
  rests(at, dur, like) {
    let t = at;
    return this.split(dur).reverse().map(x => {
      const e = this.el('note'); e.setAttribute('id', this.score.newId());
      e.append(this.el('rest'), this.el('duration', x.dur), this.el('voice', text(like, 'voice') || '1'), this.el('type', x.type));
      if (x.dots) e.append(this.el('dot'));
      if (kid(like, 'staff')) e.append(this.el('staff', text(like, 'staff')));
      const s = { at: t, dur: x.dur, els: [e], graces: [], rest: true }; t += x.dur; return s;
    });
  }
  length(id, type, dots) {
    const n = this.score.byId.get(id); if (!n || n.grace) return null;
    const dur = Math.round(TYPES.find(t => t[0] === type)[1] * this.score.D * (2 - 1 / 2 ** dots));
    return this.change(() => {
      const M = this.open(n), at = this.slotOf(M, n); if (!at) return false;
      const { slots, s, i, v } = at, full = this.score.measures[n.m].nominal, before = Math.max(0, ...slots.map(x => x.at + x.dur));
      if (kid(s.els[0], 'time-modification')) { this.why = 'This note is part of a triplet. Press Triplet to undo it first.'; return false; }
      slots.forEach((x, k) => { x.gap = k ? Math.max(0, x.at - slots[k - 1].at - slots[k - 1].dur) : 0; });
      const old = s.dur; if (old === dur && text(s.els[0], 'type') === type && !kid(s.els[0], 'time-modification')) return false;
      for (const e of s.els) { const x = this.score.byId.get(e.getAttribute('id')); if (x) this.untieNext(x); }
      this.giveType(s, dur, type, dots);
      let by = dur - old;
      if (by > 0) {                                  // longer: use up rests that follow, then push the others along
        const slack = Math.max(0, full - before); let need = by - slack;
        for (let k = i + 1; k < slots.length && need > 0 && slots[k].rest; k++) { const r = slots[k], cut = Math.min(need, r.dur); r.dur -= cut; r.at += cut; need -= cut; r.gone = r.dur <= 0; r.trim = true; }
      } else if (before <= full) {                   // shorter: a rest fills the gap, unless the measure was too long anyway
        slots.splice(i + 1, 0, ...this.rests(s.at + dur, -by, s.els[0]));
      }
      this.relay(slots, i, by < 0 && before > full); this.close(M, new Set([v])); return id;
    });
  }
  untieNext(n) { const next = this.score.part.notes.find(x => x.tiedFrom === n); if (next && next.at !== n.at + n.dur) this.untie(n); }
  // set starting times again after a change at slot i, rewriting trimmed rests
  // (a note only moves if the one before now runs into it; closeUp: the rest follow a shortened note)
  relay(slots, i, closeUp = false) {
    for (let k = 0; k < slots.length; k++) {
      const s = slots[k];
      if (s.gone) { slots.splice(k--, 1); continue; }
      if (s.trim) { const r = this.rests(s.at, s.dur, s.els[0]); slots.splice(k, 1, ...r); k += r.length - 1; }
    }
    let t = slots[Math.min(i, slots.length - 1)]?.at ?? 0;
    for (let k = i; k < slots.length; k++) { slots[k].at = k > i ? (closeUp ? t + (slots[k].gap || 0) : Math.max(slots[k].at, t)) : t; t = slots[k].at + slots[k].dur; }
  }
  dot(id) { const n = this.score.byId.get(id); if (!n) return null; const e = this.lead(n), d = kids(e, 'dot').length, t = text(e, 'type'); return t ? this.length(id, t, d ? 0 : 1) : null; }
  lead(n) { return (n.first || n).el; }
  triplet(id) {                    // this note and the next two become three in the time of two, or go back
    const n = this.score.byId.get(id); if (!n || n.grace) return null;
    const mark = (s, type) => (kids(s.els[0], 'notations').some(no => kids(no, 'tuplet').some(t => t.getAttribute('type') === type)));
    return this.change(() => {
      const M = this.open(n), at = this.slotOf(M, n); if (!at) return false; const { slots, i, v } = at, full = this.score.measures[n.m].nominal;
      const in3 = s => s && kid(s.els[0], 'time-modification');
      if (in3(slots[i])) {                                   // the whole group goes back to plain notes
        let a = i, b = i; while (a > 0 && !mark(slots[a], 'start') && in3(slots[a - 1])) a--; while (b + 1 < slots.length && !mark(slots[b], 'stop') && in3(slots[b + 1])) b++;
        slots.forEach((x, k) => { x.gap = k ? Math.max(0, x.at - slots[k - 1].at - slots[k - 1].dur) : 0; });
        const was = slots[b].at + slots[b].dur - slots[a].at; let now = 0;
        for (let k = a; k <= b; k++) { const t = text(slots[k].els[0], 'type'), d = kids(slots[k].els[0], 'dot').length; this.giveType(slots[k], Math.round((TYPES.find(x => x[0] === t)?.[1] ?? .5) * this.score.D * (d ? 1.5 : 1)), t, d); now += slots[k].dur; }
        let need = now - was - Math.max(0, full - Math.max(...slots.map(x => x.at + x.dur)));
        for (let k = b + 1; k < slots.length && need > 0 && slots[k].rest; k++) { const cut = Math.min(need, slots[k].dur); slots[k].dur -= cut; slots[k].at += cut; need -= cut; slots[k].gone = slots[k].dur <= 0; slots[k].trim = true; }
        if (now < was) slots.splice(b + 1, 0, ...this.rests(slots[a].at + now, was - now, slots[a].els[0]));   // a duplet
        this.relay(slots, a);
      } else {
        const type = text(slots[i].els[0], 'type'), q = TYPES.find(x => x[0] === type)?.[1], three = slots.slice(i, i + 3);
        if (!q || three.length < 3 || three.some((s, k) => in3(s) || kids(s.els[0], 'dot').length || text(s.els[0], 'type') !== type || (k && s.at !== three[k - 1].at + three[k - 1].dur))) { this.why = 'A triplet needs three notes in a row of the same length, starting with this one.'; return false; }
        const dur = Math.round(q * this.score.D * 2 / 3), before = Math.max(...slots.map(x => x.at + x.dur)), old = three[0].dur;
        slots.forEach((x, k) => { x.gap = k ? Math.max(0, x.at - slots[k - 1].at - slots[k - 1].dur) : 0; });
        three.forEach((s, k) => {
          this.giveType(s, dur, type, 0);
          for (const e of s.els) { const tm = this.el('time-modification'); tm.append(this.el('actual-notes', 3), this.el('normal-notes', 2)); this.put(e, tm); }
          if (k !== 1) { let no = kid(s.els[0], 'notations'); if (!no) { no = this.el('notations'); this.put(s.els[0], no); } no.append(this.el('tuplet', null, { type: k ? 'stop' : 'start', number: 1 })); }
        });
        three[1].at = three[0].at + dur; three[2].at = three[1].at + dur;
        // one note's worth of time is freed: a rest takes it, unless the measure was too long
        if (before <= full) slots.splice(i + 3, 0, ...this.rests(three[2].at + dur, old, three[0].els[0]));
        this.relay(slots, i, before > full);
      }
      this.close(M, new Set([v])); return id;
    });
  }

  // ---------- Notes in and out ----------
  remove(id) {
    const n = this.score.byId.get(id); if (!n) return null;
    return this.change(() => {
      this.untie(n);
      const M = this.open(n), at = this.slotOf(M, n);
      if (!at) { n.el.remove(); return null; }               // a grace note
      const { slots, s, i, v } = at, full = this.score.measures[n.m].nominal, len = Math.max(0, ...slots.map(x => x.at + x.dur));
      if (s.els.length > 1) {                                // one note of a chord
        const lead = s.els[0] === n.el; s.els.splice(s.els.indexOf(n.el), 1); this.drop(s.els[0], 'chord');
        if (lead) { for (const l of kids(n.el, 'lyric')) this.put(s.els[0], l); const from = kid(n.el, 'notations'); if (from) { let to = kid(s.els[0], 'notations'); for (const c of [...from.children]) if (!['tied', 'technical'].includes(c.tagName)) { if (!to) { to = this.el('notations'); this.put(s.els[0], to); } to.append(c); } } }
        this.close(M, new Set([v])); return s.els[0].getAttribute('id');
      }
      if (len > full) { slots.splice(i, 1); this.pull(slots, i, s.at); }
      else if (s.rest) {                                     // close up, and leave the space at the end
        if (i === slots.length - 1) { if (M.voices.size > 1 && slots.every(x => x.rest)) M.voices.delete(v); else return false; }
        else { slots.splice(i, 1); this.pull(slots, i, s.at); const end = slots[slots.length - 1]; slots.push(...this.rests(end.at + end.dur, s.dur, s.els[0])); }
      } else { const r = this.rests(s.at, s.dur, s.els[0]); if (kid(s.els[0], 'time-modification')) { this.drop(s.els[0], 'pitch', 'accidental', 'beam', 'stem'); this.put(s.els[0], this.el('rest')); s.rest = true; } else slots.splice(i, 1, ...r); }
      if (M.voices.get(v)?.length && M.voices.size > 1 && slots.every(x => x.rest) && this.covered(M, v)) M.voices.delete(v);
      this.close(M, new Set([v]));
      return (slots[Math.min(i, slots.length - 1)] || slots[0])?.els[0].getAttribute('id') ?? null;
    });
  }
  pull(slots, i, at) { let t = at; for (let k = i; k < slots.length; k++) { slots[k].at = t; t += slots[k].dur; } }
  covered(M, v) { const staff = x => text(x.els[0], 'staff') || '1', mine = staff(M.voices.get(v)[0]); return [...M.voices].some(([k, s]) => k !== v && s.length && staff(s[0]) === mine); }

  addToChord(id, by = 2) {         // another note above (or below) this one, struck together
    const n = this.score.byId.get(id); if (!n || n.midi == null || n.grace) return null;
    let nid = null;
    this.change(() => {
      const M = this.open(n), at = this.slotOf(M, n), e = n.el.cloneNode(true); nid = this.score.newId();
      e.setAttribute('id', nid); this.drop(e, 'tie', 'notations', 'beam', 'lyric', 'chord', 'accidental'); this.put(e, this.el('chord'));
      let i = STEPS.indexOf(n.step) + n.octave * 7 + by; const have = new Set(at.s.els.map(x => { const p = kid(x, 'pitch'); return STEPS.indexOf(text(p, 'step')) + text(p, 'octave') * 7; }));
      while (have.has(i)) i += Math.sign(by);
      const step = STEPS[((i % 7) + 7) % 7]; this.setPitch(e, step, keyAlter(this.score.measures[n.m].key, step), Math.floor(i / 7));
      at.s.els.push(e); this.sortChord(at.s); this.close(M, new Set([at.v])); return nid;
    });
    return nid;
  }
  insertAfter(id) {                // a copy of this note right after it
    const n = this.score.byId.get(id); if (!n || n.grace) return null;
    let nid = null;
    this.change(() => {
      const M = this.open(n), { slots, s, i, v } = this.slotOf(M, n), full = this.score.measures[n.m].nominal, len = Math.max(0, ...slots.map(x => x.at + x.dur));
      const e = n.el.cloneNode(true); nid = this.score.newId(); e.setAttribute('id', nid); this.drop(e, 'tie', 'notations', 'beam', 'lyric', 'chord');
      const add = { at: s.at + s.dur, dur: s.dur, els: [e], graces: [], rest: s.rest };
      let need = s.dur - Math.max(0, full - len);
      for (let k = i + 1; k < slots.length && need > 0 && slots[k].rest; k++) { const cut = Math.min(need, slots[k].dur); slots[k].dur -= cut; slots[k].at += cut; need -= cut; slots[k].gone = slots[k].dur <= 0; slots[k].trim = true; }
      slots.splice(i + 1, 0, add); this.relay(slots, i); this.close(M, new Set([v])); return nid;
    });
    return nid;
  }
  // Silence that nothing on the page shows (the reader leaves holes) becomes rests you can see, tap and take out: wherever
  // a staff has nothing at all, in any of its voices. Nothing moves, so there's no undo for it.
  showGaps() {
    const { score } = this, part = score.part; let n = 0;
    for (const meas of score.measures) {
      if (!meas.els[part.index] || meas.length < meas.nominal) continue;       // a pickup, or cut short: nothing to go by
      const here = part.notes.filter(x => x.m === meas.index && !x.grace), holes = [];
      for (let staff = 1; staff <= part.staves; staff++) {
        const on = here.filter(x => x.staff === staff && !x.chord).sort((a, b) => a.t - b.t); if (!on.length || on.some(x => x.wholeRest)) continue;
        let t = 0; for (const x of on) { if (x.t > t + 1) holes.push({ staff, t, d: x.t - t, next: x }); t = Math.max(t, x.t + x.dur); }
        if (meas.nominal > t + 1) holes.push({ staff, t, d: meas.nominal - t, next: on.at(-1) });
      }
      if (!holes.length) continue;
      const M = this.open({ m: meas.index, part: part.index }); let added = 0;
      for (const { staff, t, d, next } of holes) {
        const at = this.slotOf(M, next), r = at ? this.rests(t, d, at.s.els[0]) : []; if (!r.length || r.reduce((a, x) => a + x.dur, 0) !== d) continue;
        r.forEach(x => { if (part.staves > 1) this.set(x.els[0], 'staff', staff); }); at.slots.push(...r); at.slots.sort((a, b) => a.at - b.at); added++;
      }
      if (added) { this.close(M, new Set()); n += added; }
    }
    if (n) score.refresh(); return n;
  }
  // A new note at a place on the staff (see add-note.js): in a chord, in a gap or a rest, or squeezed in after another note
  addAt({ m, staff, t, step, octave, type, dots = 0, chord = null, after = null, squeeze = false }) {
    const { score } = this, part = score.part, meas = score.measures[m], alter = keyAlter(meas.keys[part.index] ?? 0, step), full = meas.implicit ? meas.length : meas.nominal;
    const pitch = midiOf(step, alter, octave); if (pitch < 21 || pitch > 108) { this.why = 'That’s beyond the end of the keyboard.'; return null; }
    const want = Math.round(TYPES.find(x => x[0] === type)[1] * score.D * (2 - 1 / 2 ** dots));
    return this.change(() => {
      const M = this.open({ m, part: part.index }), id = score.newId(), here = s => +(text(s.els[0], 'staff') || 1) === staff;
      if (chord) {
        const at = this.slotOf(M, { id: chord }), e = at.s.els[0].cloneNode(true); e.setAttribute('id', id); this.drop(e, 'tie', 'notations', 'beam', 'lyric', 'chord', 'accidental');
        if (at.s.els.some(x => { const p = kid(x, 'pitch'); return p && text(p, 'step') === step && +text(p, 'octave') === octave; })) { this.why = 'That note is already there.'; return false; }
        this.setPitch(e, step, alter, octave); this.put(e, this.el('chord')); at.s.els.push(e); this.sortChord(at.s); this.close(M, new Set([at.v])); return id;
      }
      const mine = [...M.voices].filter(([, x]) => x.some(here)).sort((a, b) => a[0] - b[0]), busy = x => x.some(s => !s.rest && s.at <= t && t < s.at + s.dur);
      let v = after ? this.slotOf(M, { id: after }).v : (squeeze ? mine : mine.filter(([, x]) => !busy(x)))[0]?.[0], fresh = false;
      if (v == null) { let k = staff === 1 ? 1 : staff * 4 - 3; while (M.voices.get(String(k))?.length) k++; v = String(k); M.voices.set(v, []); fresh = true; }
      const slots = M.voices.get(v), e = this.el('note'); e.setAttribute('id', id); e.append(this.el('duration', want), this.el('voice', v)); if (part.staves > 1) e.append(this.el('staff', staff)); this.setPitch(e, step, alter, octave);
      const add = { at: t, dur: want, els: [e], graces: [], rest: false };
      if (squeeze) {
        const i = after ? this.slotOf(M, { id: after }).i : -1; this.giveType(add, want, type, dots);
        let need = want - Math.max(0, full - Math.max(0, ...slots.map(x => x.at + x.dur)));
        for (let k = i + 1; k < slots.length && need > 0 && slots[k].rest; k++) { const cut = Math.min(need, slots[k].dur); slots[k].dur -= cut; slots[k].at += cut; need -= cut; slots[k].gone = slots[k].dur <= 0; slots[k].trim = true; }
        slots.splice(i + 1, 0, add); this.relay(slots, i + 1); this.close(M, new Set([v])); return id;
      }
      const in3 = slots.find(s => s.rest && s.at === t && kid(s.els[0], 'time-modification'));
      if (in3) { const x = in3.els[0]; x.setAttribute('id', id); this.setPitch(x, step, alter, octave); in3.rest = false; this.close(M, new Set([v])); return id; }
      // as long as asked, or as long as fits before the next note
      const next = Math.min(Math.max(full, t + 1), ...slots.filter(s => !s.rest && s.at > t).map(s => s.at)), fit = want <= next - t ? { dur: want, type, dots } : this.split(next - t)[0];
      if (!fit) { this.why = 'There’s no room for a note there.'; return false; }
      this.giveType(add, fit.dur, fit.type, fit.dots); const end = t + fit.dur, out = [];
      for (const s of slots) { if (!s.rest || s.at >= end || s.at + s.dur <= t) { out.push(s); continue; } if (s.at < t) out.push(...this.rests(s.at, t - s.at, e)); if (s.at + s.dur > end) out.push(...this.rests(end, s.at + s.dur - end, e)); }
      out.push(add); if (fresh) { if (t > 0) out.push(...this.rests(0, t, e)); if (end < full) out.push(...this.rests(end, full - end, e)); }
      M.voices.set(v, out.sort((a, b) => a.at - b.at)); this.close(M, new Set([v])); return id;
    });
  }
  tie(id) {
    const n = this.score.byId.get(id); if (!n || n.midi == null) return null;
    const next = this.score.part.notes.find(x => x.midi === n.midi && x.at === n.at + n.dur && !x.grace && x !== n);
    if (!next) return null;
    return this.change(() => {
      if (next.tiedFrom === n) { this.untiePair(n, next); return id; }
      const add = (e, type) => { const t = this.el('tie', null, { type }); this.put(e, t); let no = kid(e, 'notations'); if (!no) { no = this.el('notations'); this.put(e, no); } no.prepend(this.el('tied', null, { type })); };
      add(n.el, 'start'); add(next.el, 'stop'); return id;
    });
  }
  untiePair(a, b) { for (const [e, type] of [[a.el, 'start'], [b.el, 'stop']]) { kids(e, 'tie').filter(t => t.getAttribute('type') === type).forEach(t => t.remove()); kids(e, 'notations').forEach(no => { kids(no, 'tied').filter(t => t.getAttribute('type') === type).forEach(t => t.remove()); if (!no.children.length) no.remove(); }); } }
  otherHand(id) {                  // give the note to the other staff
    const n = this.score.byId.get(id); if (!n || !this.score.twoHands || n.grace) return null;
    return this.change(() => {
      this.untie(n);
      const M = this.open(n), at = this.slotOf(M, n), to = n.staff > 1 ? 1 : 2, { s, slots, i, v } = at;
      // an empty voice on that staff, or a new one
      const used = [...M.voices].filter(([, x]) => x.length && +(text(x[0].els[0], 'staff') || 1) === to);
      let host = null;
      for (const [k, x] of used) { const same = x.find(y => y.at === s.at && y.dur === s.dur); if (same) { host = [k, x, same]; break; } }
      const e = n.el; this.drop(e, 'chord', 'beam', 'stem');
      if (s.els.length > 1) { s.els.splice(s.els.indexOf(e), 1); this.drop(s.els[0], 'chord'); } else slots.splice(i, 1, ...this.rests(s.at, s.dur, e));
      this.set(e, 'staff', to);
      if (host) { this.set(e, 'voice', host[0]); if (host[2].rest) { host[2].els = [e]; host[2].rest = false; } else { this.put(e, this.el('chord')); host[2].els.push(e); this.sortChord(host[2]); } }
      else { let k = to === 1 ? 1 : 5; while (M.voices.get(String(k))?.length) k++; this.set(e, 'voice', k); M.voices.set(String(k), [{ at: s.at, dur: s.dur, els: [e], graces: [], rest: false }]); }
      if (M.voices.size > 1 && M.voices.get(v).every(x => x.rest) && this.covered(M, v)) M.voices.delete(v);
      this.close(M); return id;
    });
  }

  // ---------- Measures ----------
  insertMeasure(m) {
    let id = null;
    this.change(() => {
      for (const p of this.score.parts) {
        const ref = this.score.measures[m].els[p.index]; if (!ref) continue;
        const e = this.el('measure', null, { number: '0' }), full = this.score.measures[m].nominal;
        for (let s = 1; s <= p.staves; s++) {
          if (s > 1) { const b = this.el('backup'); b.append(this.el('duration', full)); e.append(b); }
          const n = this.el('note'); const nid = this.score.newId(); n.setAttribute('id', nid); id ??= nid;
          n.append(this.el('rest', null, { measure: 'yes' }), this.el('duration', full), this.el('voice', s === 1 ? 1 : 5)); if (p.staves > 1) n.append(this.el('staff', s)); e.append(n);
        }
        ref.after(e);
      }
      this.renumber(); return id;
    });
    return id;
  }
  removeMeasure(m) {
    if (this.score.measures.length < 2) return null;
    return this.change(() => {
      for (const p of this.score.parts) {
        const e = this.score.measures[m].els[p.index], next = this.score.measures[m + 1]?.els[p.index]; if (!e) continue;
        // a key, clef or time change here still applies to what follows
        if (next) for (const a of kids(e, 'attributes').reverse()) { const have = kid(next, 'attributes'); if (!have) next.prepend(a); else for (const c of [...a.children]) if (!kids(have, c.tagName).some(h => h.getAttribute('number') === c.getAttribute('number'))) { this.attr(have, c); } }
        // so do its tempo and its repeat signs
        const prev = this.score.measures[m - 1]?.els[p.index];
        if (next && !next.querySelector('sound[tempo]')) for (const d of kids(e, 'direction').filter(d => d.querySelector('sound[tempo]') || d.querySelector('metronome')).reverse()) { const a = kid(next, 'attributes') || kid(next, 'print'); a ? a.after(d) : next.prepend(d); }
        for (const b of kids(e, 'barline')) { const r = kid(b, 'repeat')?.getAttribute('direction'); if (!r) continue; kids(b, 'ending').forEach(x => x.remove()); if (r === 'forward' && next && !next.querySelector('repeat[direction=forward]')) { const pr = kid(next, 'print'); pr ? pr.after(b) : next.prepend(b); } if (r === 'backward' && prev && !prev.querySelector('repeat')) prev.append(b); }
        e.remove();
      }
      this.renumber(); return null;
    });
  }
  attr(attributes, child) { const order = ['footnote', 'level', 'divisions', 'key', 'time', 'staves', 'part-symbol', 'instruments', 'clef', 'staff-details', 'transpose', 'directive', 'measure-style'], r = order.indexOf(child.tagName); for (const c of attributes.children) if (order.indexOf(c.tagName) > r) { c.before(child); return; } attributes.append(child); }
  renumber() { for (const p of this.score.parts) { const ms = kids(p.el, 'measure'); let k = ms[0]?.getAttribute('implicit') === 'yes' ? 0 : 1; ms.forEach(e => e.setAttribute('number', k++)); } }

  // Key, time or clef from measure m on (up to the next change in the music).
  signature(m, what, value, staff = 1) {
    return this.change(() => {
      for (const p of this.score.parts) {
        if (what === 'clef' && p !== this.score.part) continue;
        const e = this.score.measures[m].els[p.index]; if (!e) continue;
        let a = kid(e, 'attributes'); if (!a) { a = this.el('attributes'); const pr = kid(e, 'print'); pr ? pr.after(a) : e.prepend(a); }
        if (what === 'key') {
          const old = this.score.measures[m].keys[p.index]; kids(a, 'key').forEach(x => x.remove()); const k = this.el('key'); k.append(this.el('fifths', value)); this.attr(a, k);
          // the notes stay where they are on the staff, so ones without an accidental take the new key
          for (let i = m; i < this.score.measures.length; i++) {
            const el = this.score.measures[i].els[p.index]; if (i > m && el.querySelector('attributes > key')) break;
            const st = new Map();
            for (const n of kids(el, 'note')) { const pi = kid(n, 'pitch'); if (!pi) continue; const step = text(pi, 'step'), o = text(pi, 'octave'), kk = text(n, 'staff') + step + o; if (kid(n, 'accidental')) { st.set(kk, 1); continue; } if (st.has(kk) || Math.round(+(text(pi, 'alter') || 0)) !== keyAlter(old, step)) continue; this.setPitch(n, step, keyAlter(value, step), o); }
          }
        }
        if (what === 'time') { kids(a, 'time').forEach(x => x.remove()); const t = this.el('time'); t.append(this.el('beats', value[0]), this.el('beat-type', value[1])); this.attr(a, t); }
        if (what === 'clef') {
          kids(a, 'clef').filter(c => (c.getAttribute('number') || '1') === String(staff)).forEach(x => x.remove());
          const [sign, line] = value, old = this.score.measures[m].clefs[p.index]?.[staff], c = this.el('clef', null, p.staves > 1 ? { number: staff } : {}); c.append(this.el('sign', sign), this.el('line', line)); this.attr(a, c);
          // the dots stay put on the staff; their names change with the clef
          const mid = (s, l, o = 0) => ({ G: 32, F: 24, C: 28 }[s] ?? 32) - (l - 1) * 2 + 4 + o * 7, by = old ? mid(sign, line) - mid(old.sign, old.line, old.oct) : 0;
          if (by) for (let i = m; i < this.score.measures.length; i++) {
            const M = this.score.measures[i]; if (i > m && kids(M.els[p.index], 'attributes').some(x => kids(x, 'clef').some(y => (y.getAttribute('number') || '1') === String(staff)))) break;
            for (const n of kids(M.els[p.index], 'note')) { const pi = kid(n, 'pitch'); if (!pi || (text(n, 'staff') || '1') !== String(staff)) continue; const k = STEPS.indexOf(text(pi, 'step')) + text(pi, 'octave') * 7 + by, s = STEPS[((k % 7) + 7) % 7]; this.setPitch(n, s, kid(n, 'accidental') ? Math.round(+(text(pi, 'alter') || 0)) : keyAlter(M.keys[p.index], s), Math.floor(k / 7)); }
          }
        }
      }
      return null;
    });
  }
  // A clef drawn partway along: give it another sign, or (value null) take it out. The dots stay put on the staff.
  clefs() { return [...this.doc.querySelectorAll('part > measure > attributes > clef')]; }
  setClef(i, value) {
    const c = this.clefs()[i]; if (!c) return null;
    const staff = c.getAttribute('number') || '1', el = c.closest('measure'), p = this.score.parts.find(p => p.el === el.parentElement), m = this.score.measures.findIndex(M => M.els[p.index] === el);
    const read = c => ({ sign: text(c, 'sign'), line: +text(c, 'line'), oct: +(text(c, 'clef-octave-change') || 0) });
    // when each clef and note of this staff comes, from here to the next clef
    const later = []; let before = null, on = false, done = false;
    for (const x of p.el.querySelectorAll('attributes > clef')) { if (x === c) break; if ((x.getAttribute('number') || '1') === staff) before = read(x); }
    if (!before) { this.why = 'The first clef can’t be taken out.'; if (!value) return null; }
    for (let k = m; k < this.score.measures.length && !done; k++) {
      const signs = []; let t = 0;
      for (const x of this.score.measures[k].els[p.index].children) {
        const d = +text(x, 'duration') || 0;
        if (x.tagName === 'backup') t -= d; else if (x.tagName === 'forward' || x.tagName === 'note' && !kid(x, 'chord') && !kid(x, 'grace')) t += d;
        else if (x.tagName === 'attributes') for (const y of kids(x, 'clef')) if ((y.getAttribute('number') || '1') === staff) signs.push({ t, y });
      }
      const mine = signs.find(s => s.y === c), from = mine ? mine.t : -1, next = signs.filter(s => s.y !== c && (!mine || s.t > from || s.t === from && c.compareDocumentPosition(s.y) & 4)).map(s => s.t), to = next.length ? Math.min(...next) : Infinity;
      for (const n of p.notes) if (n.m === k && String(n.staff) === staff && n.t >= from && n.t < to && kid(n.el, 'pitch')) later.push([n.el, k]);
      if (next.length) done = true;
    }
    const old = read(c), now = value ? { sign: value[0], line: +value[1], oct: 0 } : before;
    const mid = s => ({ G: 32, F: 24, C: 28 }[s.sign] ?? 32) - (s.line - 1) * 2 + 4 + s.oct * 7, by = mid(now) - mid(old);
    return this.change(() => {
      if (value) { kid(c, 'sign').textContent = now.sign; kid(c, 'line').textContent = now.line; kid(c, 'clef-octave-change')?.remove(); }
      else { const a = c.parentElement; c.remove(); if (!a.children.length) a.remove(); }
      if (by) for (const [n, k] of later) { const pi = kid(n, 'pitch'), o = STEPS.indexOf(text(pi, 'step')) + text(pi, 'octave') * 7 + by, s = STEPS[((o % 7) + 7) % 7]; this.setPitch(n, s, kid(n, 'accidental') ? Math.round(+(text(pi, 'alter') || 0)) : keyAlter(this.score.measures[k].keys[p.index], s), Math.floor(o / 7)); }
      return null;
    });
  }
  // Move the whole piece up or down. The key moves too, spelled simply.
  transpose(semis) {
    const to = f => { let k = ((f + semis * 7) % 12 + 12) % 12; if (k > 6) k -= 12; return k; };
    return this.change(() => {
      for (const p of this.score.parts) for (const M of this.score.measures) {
        const e = M.els[p.index]; if (!e) continue;
        const from = M.keys[p.index], k = to(from), fifths = k - from;
        for (const n of kids(e, 'note')) {
          const pi = kid(n, 'pitch'); if (!pi) continue;
          const st = STEPS.indexOf(text(pi, 'step')), al = Math.round(+(text(pi, 'alter') || 0)), o = +text(pi, 'octave'), target = midiOf(STEPS[st], al, o) + semis;
          // the same place in the new scale: move by as many letters as the key does
          const letters = ((fifths * 4) % 7 + 7) % 7; let best = null;
          for (const L of [letters, letters - 7]) for (const dO of [-1, 0, 1]) { const i = st + o * 7 + L + dO * 7, s = STEPS[((i % 7) + 7) % 7], oo = Math.floor(i / 7), a = target - midiOf(s, 0, oo); if (Math.abs(a) <= 2 && (!best || Math.abs(a) < Math.abs(best.a))) best = { s, a, oo }; }
          if (best) this.setPitch(n, best.s, best.a, best.oo);
        }
        for (const x of e.querySelectorAll('attributes > key > fifths')) x.textContent = to(+x.textContent);
        for (const h of kids(e, 'harmony')) for (const [box, st, al] of [['root', 'root-step', 'root-alter'], ['bass', 'bass-step', 'bass-alter']]) {
          const r = kid(h, box); if (!r) continue; const target = ((midiOf(text(r, st), +(text(r, al) || 0), 4) + semis) % 12 + 12) % 12; let best = null;
          for (const s of STEPS) for (const a of [0, 1, -1]) if (((midiOf(s, a, 4) % 12) + 12) % 12 === target) { const c = a === keyAlter(k, s) ? 0 : a === 0 ? 1 : (a > 0) === (k >= 0) ? 2 : 3; if (!best || c < best.c) best = { c, s, a }; }
          kid(r, st).textContent = best.s; kid(r, al)?.remove(); if (best.a) kid(r, st).after(this.el(al, best.a));
        }
      }
      this.score.refresh();
      for (const p of this.score.parts) for (const M of this.score.measures) { const n = p.notes.find(x => x.m === M.index); if (n) { const O = this.open(n); this.accidentals(O); } }
      return null;
    });
  }
  title(t, composer) { return this.change(() => this.setTitle(t, composer)); }
  setTitle(t, composer) {
    const r = this.doc.documentElement;
    let w = kid(r, 'work'); if (!w) { w = this.el('work'); r.prepend(w); } let wt = kid(w, 'work-title'); if (!wt) { wt = this.el('work-title'); w.append(wt); } wt.textContent = t;
    kids(r, 'credit').forEach(c => c.remove()); kid(r, 'movement-title')?.remove();
    if (composer != null) { let id = kid(r, 'identification'); if (!id) { id = this.el('identification'); w.after(id); } let c = kids(id, 'creator').find(x => x.getAttribute('type') === 'composer'); if (!c) { c = this.el('creator', '', { type: 'composer' }); id.prepend(c); } c.textContent = composer; if (!composer) c.remove(); }
    return null;
  }
}

// Swap a measure for the second reader's version of it. alt: { xml, D, keep (its own note ids) }
Editor.prototype.useOther = function (m, alt) {
  return this.change(() => {
    const el = this.score.measures[m].els[this.score.partIndex], src = new DOMParser().parseFromString(alt.xml, 'application/xml').documentElement;
    const keep = [...el.children].filter(c => !['note', 'backup', 'forward'].includes(c.tagName)), left = keep.filter(c => c.tagName === 'print' || c.tagName === 'attributes' || (c.tagName === 'barline' && c.getAttribute('location') === 'left')), right = keep.filter(c => c.tagName === 'barline' && !left.includes(c)), mid = keep.filter(c => !left.includes(c) && !right.includes(c));
    while (el.firstChild) el.firstChild.remove();
    left.concat(mid).forEach(c => el.append(c)); let first = null;
    for (const c of src.children) {
      if (!['note', 'backup', 'forward'].includes(c.tagName)) continue;
      const e = this.doc.importNode(c, true), d = kid(e, 'duration'); if (d) d.textContent = Math.round(+d.textContent * this.score.D / alt.D);
      if (e.tagName === 'note') { const own = e.getAttribute('id'), id = own && alt.keep && !this.doc.querySelector(`note[id="${CSS.escape(own)}"]`) ? own : this.score.newId(); e.setAttribute('id', id); first ??= id; if (this.score.part.staves < 2) this.drop(e, 'staff'); }
      el.append(e);
    }
    right.forEach(c => el.append(c));
    return first;
  });
};
