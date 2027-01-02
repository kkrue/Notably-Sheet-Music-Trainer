// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Puts right slips the reader makes that the arithmetic of the measure gives away.
import { kid, kids, text } from './score.js?v=0.2.4';
import { Editor } from './edit.js?v=0.2.4';

export function repair(score) {
  const ed = new Editor(score), done = [];
  for (const M of score.measures) {
    const fixed = duplets(score, ed, M.index); if (fixed) done.push({ m: M.index, what: 'duplet', n: fixed });
  }
  dropRepeatedClefs(score); score.refresh();
  return done;
}

// A clef that repeats the one already in force changes nothing: a slip of the reader's, or clutter.
export function dropRepeatedClefs(score) {
  let n = 0;
  for (const p of score.parts) {
    const now = {};
    for (const c of p.el.querySelectorAll('attributes > clef')) {
      const staff = c.getAttribute('number') || '1', sign = ['sign', 'line', 'clef-octave-change'].map(t => text(c, t) || '').join();
      if (now[staff] !== sign) { now[staff] = sign; continue; }
      const a = c.parentElement; c.remove(); if (!a.children.length) a.remove(); n++;
    }
  }
  if (n) score.refresh();
  return n;
}

// In 6/8, 9/8 and 12/8 a beat is three eighths. Two eighths marked "2" also fill one beat, but get
// read as plain eighths, which leaves half an eighth missing on each. So: a pair of eighths on
// the beat, with an eighth's worth of nothing after it, is a duplet.
function duplets(score, ed, m) {
  const M = score.measures[m], D = score.D, beat = D * 1.5, eighth = D / 2; let count = 0;
  if (M.beatType !== 8 || M.beats % 3 || M.beats < 6) return 0;
  if (M.length < M.nominal - 1) return 0;             // short in every voice: something else is wrong, such as the time signature
  for (const p of score.parts) {
    const n0 = p.notes.find(n => n.m === m); if (!n0) continue;
    const X = ed.open(n0); let touched = new Set();
    for (const [v, slots] of X.voices) {
      if (!slots.length) continue;
      const plain = s => s && !s.rest && Math.abs(s.dur - eighth) < 1 && text(s.els[0], 'type') === 'eighth' && !kid(s.els[0], 'time-modification') && !kids(s.els[0], 'dot').length;
      // take the voice apart into runs with nothing missing inside, each followed by a hole (or not)
      const end = slots[slots.length - 1].at + slots[slots.length - 1].dur, holes = slots.reduce((h, s, i) => h + (i + 1 < slots.length ? Math.max(0, slots[i + 1].at - s.at - s.dur) : Math.max(0, M.nominal - end)), 0);
      if (holes < eighth - 1) continue;
      // try: walking through the voice, a pair on the beat may stretch to a full beat if that uses up holes
      const plan = []; let t = slots[0].at, room = holes;
      for (let i = 0; i < slots.length;) {
        const s = slots[i]; if (s.at > t) { room -= s.at - t; t = s.at; }
        const onBeat = Math.abs(t % beat) < 1, two = plain(s) && plain(slots[i + 1]) && slots[i + 1].at - s.at - s.dur < 1;
        const after = slots[i + 2], gap = after ? after.at - slots[i + 1]?.at - eighth : M.nominal - (slots[i + 1]?.at ?? 0) - eighth;
        // three eighths in a row on the beat are just that, unless the voice comes up short later
        const third = plain(after) && gap < 1;
        if (onBeat && two && room >= eighth - 1 && (gap >= eighth - 1 || !third || pairsFit(slots, i, room, plain, eighth))) { plan.push([i, t]); t += beat; room -= eighth; i += 2; } else { t += s.dur; i++; }
      }
      if (!plan.length || t > M.nominal + 1) continue;
      let at = slots[0].at, k = 0;
      for (let i = 0; i < slots.length;) {
        if (plan[k]?.[0] === i) {
          at = plan[k][1]; for (const j of [i, i + 1]) { const s = slots[j]; s.at = at; s.dur = beat / 2; at += s.dur; mark(ed, s, j === i ? 'start' : 'stop'); }
          k++; i += 2; count++; continue;
        }
        slots[i].at = Math.max(slots[i].at, at); at = slots[i].at + slots[i].dur; i++;
      }
      touched.add(v);
    }
    if (touched.size) ed.close(X, touched);
  }
  if (count) score.refresh();
  return count;
}
// a run made only of pairs, one after another, to the end of the hole
function pairsFit(slots, i, room, plain, eighth) { let n = 0; while (plain(slots[i + n])) n++; return n % 2 === 0 && Math.abs(room - n / 2 * eighth) < 1; }

function mark(ed, s, type) {
  for (const e of s.els) { ed.set(e, 'duration', s.dur); const tm = ed.el('time-modification'); tm.append(ed.el('actual-notes', 2), ed.el('normal-notes', 3)); ed.put(e, tm); }
  let no = kid(s.els[0], 'notations'); if (!no) { no = ed.el('notations'); ed.put(s.els[0], no); }
  no.append(ed.el('tuplet', null, { type, number: 1 }));
}
