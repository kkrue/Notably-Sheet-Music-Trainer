// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Names the chord sounding on each beat. Melodies run through notes outside the chord, so the
// notes that last longest and fall on the beat count for most, and an unclear beat gets no name.
import { nameOf } from './score.js?v=0.2.4';

const KINDS = [
  // suffix, chord tones (semitones from the root), must have, small preference
  ['', [0, 4, 7], [0, 4, 7], .06], ['m', [0, 3, 7], [0, 3, 7], .05], ['7', [0, 4, 7, 10], [0, 4, 10], 0], ['maj7', [0, 4, 7, 11], [0, 4, 7, 11], -.03],
  ['m7', [0, 3, 7, 10], [0, 3, 7, 10], -.02], ['dim', [0, 3, 6], [0, 3, 6], .02], ['dim7', [0, 3, 6, 9], [0, 3, 6, 9], 0],
  ['m7♭5', [0, 3, 6, 10], [0, 3, 6, 10], -.03], ['aug', [0, 4, 8], [0, 4, 8], -.02], ['sus4', [0, 5, 7], [0, 5, 7], -.05],
];

// notes: [{ midi, step, alter, at, sounds }] ; returns { name, root, sure } or null
// tune: the notes may be a melody by itself, so a rarer chord only counts if its notes sound at the same time
export function nameChord(notes, from, to, tune = false) {
  const span = to - from, w = new Array(12).fill(0), spell = new Map(); let low = null;
  for (const n of notes) {
    const a = Math.max(from, n.at), b = Math.min(to, n.at + n.sounds); if (b <= a) continue;
    const pc = n.midi % 12, onBeat = n.at <= from + 1;
    w[pc] += (b - a) / span * (onBeat ? 1.5 : .8);
    if (!spell.has(pc)) spell.set(pc, nameOf(n));
    if (onBeat && (!low || n.midi < low.midi)) low = n;
  }
  const total = w.reduce((a, b) => a + b, 0);
  const present = w.map((v, i) => v > 0 ? i : -1).filter(i => i >= 0);
  if (!low || present.length < 3) return null;
  const together = !tune || notes.some(n => n.at < to && n.at + n.sounds > from && new Set(notes.filter(x => x.at <= n.at && x.at + x.sounds > n.at).map(x => x.midi % 12)).size >= 3);
  let best = null, second = 0;
  for (const root of present) for (const [suffix, tones, must, bias] of KINDS) {
    if (!together && !['', 'm', '7'].includes(suffix)) continue;
    if (!must.every(t => w[(root + t) % 12] > 0)) continue;
    const inside = tones.reduce((s, t) => s + w[(root + t) % 12], 0) / total;
    const score = inside + bias + (low.midi % 12 === root ? .12 : 0) - (tones.length > 3 ? .04 : 0) - (tones.includes(7) && !w[(root + 7) % 12] ? .06 : 0);
    if (!best || score > best.score) { if (best && best.root !== root) second = Math.max(second, best.score); best = { root, suffix, inside, score }; } else if (root !== best.root) second = Math.max(second, score);
  }
  if (!best || best.inside < .78 || best.score - second < .015) return null;
  const bass = low.midi % 12;
  return { name: spell.get(best.root) + best.suffix + (bass !== best.root && KINDS.find(k => k[0] === best.suffix)[1].some(t => (best.root + t) % 12 === bass) ? '/' + spell.get(bass) : ''), sure: best.inside };
}

// [{ m, t, at, name }]: only where the chord changes, and at the start of each measure it holds through
// staff: go by the notes on that staff alone; without it, by everything that sounds together
export function chordNames(score, staff = null) {
  const out = [], notes = score.part.notes.filter(n => (staff == null || n.staff === staff) && n.midi != null && !n.held && !n.grace).sort((a, b) => a.at - b.at);
  let i0 = 0;
  for (const M of score.measures) {
    let last = null; const beat = score.beatOf(M.index);
    while (i0 < notes.length && notes[i0].at + notes[i0].sounds < M.start - score.D * 8) i0++;
    const near = []; for (let i = i0; i < notes.length && notes[i].at < M.start + M.length; i++) if (notes[i].at + notes[i].sounds > M.start) near.push(notes[i]);
    const mine = [];
    for (let t = 0; t < M.length - 1; t += beat) {
      const c = nameChord(near, M.start + t, M.start + Math.min(M.length, t + beat), staff != null);
      if (c && c.name !== last) { mine.push({ m: M.index, t, at: M.start + t, name: c.name }); last = c.name; }
    }
    // thin writing spreads one chord over the whole measure
    if (!mine.length || mine[0].t > 0) { const c = nameChord(near, M.start, M.start + (mine[0]?.t || M.length), staff != null); if (c && c.name !== mine[0]?.name) mine.unshift({ m: M.index, t: 0, at: M.start, name: c.name }); }
    out.push(...mine);
  }
  return out;
}
