// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Looks over a scanned score for places worth a human look:
//   the beats in a measure don't add up · a tie leads nowhere · the reader wasn't sure of a note
//   · the second reader saw something else there
import { nameOf } from './score.js?v=0.2.4';

const sounding = (score, m) => score.part.notes.filter(n => n.m === m && n.midi != null && !n.grace);
// What a measure plays, as comparable marks: when (in 48ths), which note
function marks(score, m) { return sounding(score, m).map(n => `${Math.round(n.t / score.D * 12)}:${n.midi}`); }
function overlap(a, b) { const c = new Map(); for (const x of b) c.set(x, (c.get(x) || 0) + 1); let k = 0; for (const x of a) if (c.get(x)) { c.set(x, c.get(x) - 1); k++; } return k; }
const likeness = (a, b) => a.length + b.length ? 2 * overlap(a, b) / (a.length + b.length) : 1;

// Match one page's measures to the other reader's, in order; either may have missed some.
export function matchMeasures(A, B) {
  const n = A.length, m = B.length, S = Array.from({ length: n + 1 }, () => new Float32Array(m + 1));
  const pitch = x => x.map(s => s.split(':')[1]);
  const sim = A.map(a => B.map(b => .6 * likeness(pitch(a), pitch(b)) + .4 * likeness(a, b)));
  for (let i = n - 1; i >= 0; i--) for (let j = m - 1; j >= 0; j--) S[i][j] = Math.max(S[i + 1][j], S[i][j + 1], S[i + 1][j + 1] + sim[i][j] + .01);
  const out = new Array(n).fill(-1);
  for (let i = 0, j = 0; i < n && j < m;) { if (S[i][j] === S[i + 1][j + 1] + sim[i][j] + .01 || Math.abs(S[i][j] - S[i + 1][j + 1] - sim[i][j] - .01) < 1e-4) { if (sim[i][j] > .3) out[i] = j; i++; j++; } else if (S[i + 1][j] >= S[i][j + 1]) i++; else j++; }
  return out;
}

const beatsText = (score, m, ticks) => { const M = score.measures[m]; return +(ticks / (4 / M.beatType * score.D)).toFixed(2); };
export function lengthProblem(score, m) {
  const M = score.measures[m], last = score.measures.length - 1;
  if (M.length === M.nominal) return null;
  if (M.length < M.nominal) {
    if (m === 0 || M.implicit) return null;                                     // a pickup
    const next = score.measures[m + 1], prev = score.measures[m - 1];
    const pickup = score.measures[0].length < score.measures[0].nominal ? score.measures[0].length : 0;
    if (pickup && Math.abs(M.length + pickup - M.nominal) < 2 && (m === last || M.repeatEnd || M.endingStop)) return null;
    // a measure split in two around a repeat sign
    if (next && M.length + next.length === M.nominal && (M.repeatEnd || next.repeatStart)) return null;
    if (prev && M.length + prev.length === M.nominal && (prev.repeatEnd || M.repeatStart)) return null;
  }
  const have = beatsText(score, m, M.length), want = beatsText(score, m, M.nominal);
  const unit = { 2: 'half notes', 4: 'beats', 8: 'eighths', 16: 'sixteenths' }[M.beatType] || 'beats';
  // say which staff it is, when it's only one of them
  const ends = [1, 2].map(s => Math.max(0, ...score.part.notes.filter(n => n.m === m && n.staff === s && !n.grace).map(n => n.t + n.dur))), off = ends.map(e => e !== M.nominal);
  const who = score.part.staves === 2 && off[0] !== off[1] ? `The ${off[0] ? 'top' : 'bottom'} staff adds` : 'The notes add';
  return { why: 'length', text: `${who} up to ${have} ${unit}; there should be ${want}.` };
}

// A voice with a hole in it that isn't a whole number of beats: gives the note after the hole
export function gapIn(score, m) {
  const M = score.measures[m], beat = 4 / M.beatType * score.D, voices = new Map(); let found = null;
  for (const n of score.part.notes) if (n.m === m && !n.grace && !n.chord) { if (!voices.has(n.voice)) voices.set(n.voice, []); voices.get(n.voice).push(n); }
  for (const v of voices.values()) {
    v.sort((a, b) => a.t - b.t); let t = v[0].t, bad = Math.abs(t / beat - Math.round(t / beat)) > .02 ? v[0] : null;
    for (const n of v) { if (Math.abs(n.t - t) > 1 && Math.abs((n.t - t) / beat - Math.round((n.t - t) / beat)) > .02) bad = n; if (n.t < t - 1) bad = n; t = n.t + n.dur; }
    const left = M.length - t; if (left > 1 && (left < beat * .98)) bad = v[v.length - 1];
    found ||= bad;
  }
  return found;
}

// info: Map note id → { page, x, y, length, pitch } (how sure the reader was)
// second: [{ page, score }] the second reader's pages
export function findDoubts(score, info = new Map(), second = []) {
  const doubts = new Map();
  const add = (m, d) => { if (!doubts.has(m)) doubts.set(m, { m, reasons: [], notes: new Set(), weight: 0 }); const x = doubts.get(m); if (!x.reasons.some(r => r.why === d.why)) x.reasons.push(d); x.weight += d.weight || 1; for (const n of d.notes || []) x.notes.add(n); };
  score.measures.forEach((M, m) => { const p = lengthProblem(score, m); if (p) add(m, { ...p, weight: 5 }); });
  // a voice with a hole in it that isn't a whole number of beats, or two spellings of one note at once
  score.measures.forEach((M, m) => {
    const here = score.part.notes.filter(n => n.m === m && !n.grace), bad = gapIn(score, m);
    if (bad) add(m, { why: 'gap', text: 'There’s a gap here. A note may be missing.', notes: [bad.id], weight: 3 });
    const at = new Map(); for (const n of here) if (n.midi != null) { const k = n.t + '/' + n.staff + n.step + n.octave; if (at.has(k) && at.get(k).alter !== n.alter) add(m, { why: 'clash', text: `Two different ${n.step}s are played at once.`, notes: [at.get(k).id, n.id], weight: 3 }); at.set(k, n); }
  });
  for (const n of score.part.notes) {
    if (n.looseTie && n.m > 0) add(n.m, { why: 'tie', text: 'A tie here doesn’t join two notes of the same pitch.', notes: [n.id], weight: 2 });
    const i = info.get(n.id); if (!i || n.grace) continue;
    if (n.midi != null && i.pitch < .8) add(n.m, { why: 'pitch', text: `Not sure this is ${nameOf(n)}.`, notes: [n.id], weight: 3 });
    if (i.length < .62) add(n.m, { why: 'sure', text: `Not sure how long ${n.rest ? 'this rest' : 'this note'} is.`, notes: [n.id], weight: 2 });
  }
  const pageOf = score.measures.map((_, m) => { for (const n of score.part.notes) if (n.m === m && info.get(n.id)?.page) return info.get(n.id).page; return null; });
  for (let m = 1; m < pageOf.length; m++) pageOf[m] ??= pageOf[m - 1];
  const other = new Map();                         // measure → the second reader's measure
  for (const { page, score: S2 } of second) {
    const mine = pageOf.map((p, m) => p === page ? m : -1).filter(m => m >= 0);
    const A = mine.map(m => marks(score, m)), B = S2.measures.map((_, m) => marks(S2, m));
    matchMeasures(A, B).forEach((j, i) => {
      if (j < 0) return;
      const m = mine[i], same = likeness(A[i], B[j]);
      other.set(m, { score: S2, m: j, same });
      if (same >= .999) return;
      const mineSet = new Set(A[i]), theirSet = new Set(B[j]);
      const odd = sounding(score, m).filter(n => !theirSet.has(`${Math.round(n.t / score.D * 12)}:${n.midi}`));
      const extra = B[j].filter(x => !mineSet.has(x)).length;
      const shaky = sounding(score, m).concat(score.part.notes.filter(n => n.m === m && n.rest)).some(n => { const q = info.get(n.id); return q && (q.length < .84 || q.pitch < .95); });
      // the second reader makes more slips than the first, so on its own it only counts when it's
      // plausible: its measure adds up, or the first reader was unsure somewhere here
      const theirsOk = S2.measures[j].length === S2.measures[j].nominal;
      if (shaky || (theirsOk && !odd.length && extra === 1)) add(m, { why: 'second', text: 'A second reading of this measure came out differently.', notes: odd.map(n => n.id), weight: 1 });
    });
  }
  const list = [...doubts.values()].sort((a, b) => a.m - b.m);
  for (const d of list) { d.notes = [...d.notes]; d.other = other.get(d.m) || null; }
  return list;
}

// Reads the reader's notes to us (place on the page, sureness) out of the comments in its MusicXML.
export function takeInfo(doc) {
  const raw = [];
  for (const el of doc.querySelectorAll('note')) {
    const page = +el.getAttribute('page') || 1; el.removeAttribute('page');
    let hit = null;
    for (const c of [...el.childNodes]) if (c.nodeType === 8) { const m = /imgpos:\s*(-?\d+),\s*(-?\d+)(?:; sure: ([\d.]+), ([\d.]+))?/.exec(c.data); if (m) hit = { page, x: +m[1], y: +m[2], length: +(m[3] ?? 1), pitch: +(m[4] ?? 1) }; c.remove(); }
    raw.push([el, hit]);
  }
  return () => new Map(raw.filter(([, h]) => h).map(([el, h]) => [el.getAttribute('id'), h]));
}
