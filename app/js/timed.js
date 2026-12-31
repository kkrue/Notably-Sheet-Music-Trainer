// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Playing in time: the music moves on at the set speed whether or not the notes were played.
// Each note is matched to the nearest place it's written, and every measure gets a weakness score.
// With `pause`, a missed note stops the music until it's played, and the beat picks up from there.
// Pure logic: no page or browser APIs besides timers and the clock.

const EARLY = 260, LATE = 300;                       // how far off (ms) a note may be and still count

export class TimedRun {
  // seq: steps; from: where to begin; loop: [a, b] or null; ms(at): length of one division there;
  // endOf(step): divisions from a step to the end of its measure
  constructor({ seq, from = 0, loop = null, ms, endOf, lapGap = null, slack = 0, pause = false, enough = null, onStep, onHit, onMiss, onPause, onHold, onResume, onLap, onEnd }) {
    Object.assign(this, { seq, from, loop, ms, endOf, lapGap, slack, pause, enough, onStep, onHit, onMiss, onPause, onHold, onResume, onLap, onEnd });
    this.paused = null;
    this.i = from; this.open = []; this.timers = new Set(); this.running = false; this.reset();
  }
  reset() { this.right = 0; this.total = 0; this.offs = []; this.by = new Map(); }
  // m → { total, missed, rough, wrong }
  tally(m) { let x = this.by.get(m); if (!x) this.by.set(m, x = { total: 0, missed: 0, rough: 0, wrong: 0 }); return x; }

  start(due) { this.running = true; this.due = due; this.ready(this.i, due); this.wait(due, () => this.tick()); }
  stop() { this.running = false; this.paused = null; this.quiet(); }
  quiet() { for (const t of this.timers) clearTimeout(t); this.timers.clear(); }
  wait(at, fn) { const t = setTimeout(() => { this.timers.delete(t); if (this.running) fn(); }, Math.max(0, at - performance.now())); this.timers.add(t); }

  // a step can be played from a little before it falls due
  ready(i, due) {
    const step = this.seq[i], byKey = new Map(); for (const n of step.notes) byKey.set(n.midi, [...(byKey.get(n.midi) || []), n]);
    const o = { i, step, due, left: byKey, got: 0 }; this.open.push(o);
    this.wait(due + LATE + this.slack, () => { this.open = this.open.filter(x => x !== o); this.close(o); });
  }
  close(o) {
    if (o.closed) return; o.closed = true;
    const y = this.tally(o.step.m), all = new Set(o.step.notes.map(n => n.midi)).size;
    if (this.pause && o.left.size) {
      // enough of a chord for a microphone: that will do
      if (this.enough?.(o.step, o.got)) { this.total += all; this.right += all; y.total += all; return; }
      this.total += all; this.right += o.got; y.total += all; y.missed += o.left.size;
      // anything played after the missed note is played again
      const later = this.open.filter(x => x.i !== o.i || x.step !== o.step).flatMap(x => x.step.notes.filter(n => !x.left.has(n.midi)));
      this.quiet(); this.open = []; this.paused = { o, down: new Set() };
      this.onPause?.({ i: o.i, step: o.step, missing: [...o.left.values()].flat(), later }); return;
    }
    this.total += all; this.right += o.got; y.total += all;
    if (o.left.size) { y.missed += o.left.size; this.onMiss?.([...o.left.values()].flat(), o.step); }
  }
  tick() {
    const i = this.i, s = this.seq[i], next = this.next(i);
    this.onStep?.(i, s, this.due);
    if (next == null) {
      const over = this.due + Math.max(LATE + this.slack + 30, Math.min(2500, this.endOf(s) * this.ms(s.at)));
      this.wait(over, () => { this.stop(); this.onEnd?.(this); }); return;
    }
    const wrap = next <= i, gap = wrap ? this.lapGap?.(s, this.seq[next]) ?? this.endOf(s) + this.seq[next].t : this.seq[next].clock - s.clock, due = this.due + gap * this.ms(s.at);
    this.i = next; this.due = due; this.ready(next, due);
    // once round a repeated section: report it as the next lap begins
    if (wrap) this.wait(due, () => { for (const o of [...this.open]) if (o.due < due - 1) { this.open = this.open.filter(x => x !== o); this.close(o); if (this.paused) return; } this.onLap?.(this); this.reset(); });
    this.wait(due, () => this.tick());
  }
  next(i) { if (this.loop && i >= this.loop[1]) return this.loop[0]; return i + 1 < this.seq.length ? i + 1 : null; }

  noteOn(midi, t = performance.now()) {
    if (!this.running) return 'off';
    if (this.paused) {
      const { o, down } = this.paused; if (!o.left.has(midi)) return 'wrong';
      down.add(midi);
      if (down.size >= o.left.size || this.enough?.(o.step, o.got + down.size)) this.resume(t); else this.onHold?.(o.step, down);
      return 'right';
    }
    let best = null; for (const o of this.open) { const d = t - o.due; if (!o.left.has(midi) || d < -EARLY || d > LATE + this.slack) continue; if (!best || Math.abs(d) < Math.abs(t - best.due)) best = o; }
    if (!best) { const o = this.open.reduce((b, x) => !b || Math.abs(t - x.due) < Math.abs(t - b.due) ? x : b, null); if (o && ![...o.step.notes].some(n => n.midi === midi)) this.tally(o.step.m).wrong++; return 'wrong'; }
    const notes = best.left.get(midi), d = t - best.due; best.left.delete(midi); best.got++; this.offs.push(d);
    if (Math.abs(d) > 170) this.tally(best.step.m).rough++;
    this.onHit?.(notes, d); return 'right';
  }
  // while it's paused, the notes of a chord have to be held together (MIDI only: a microphone can't tell)
  noteOff(midi, source) { if (this.paused && source === 'midi' && this.paused.down.delete(midi)) this.onHold?.(this.paused.o.step, this.paused.down); }
  resume(t) { const { o } = this.paused; this.paused = null; this.i = o.i; this.due = t; this.onResume?.([...o.left.values()].flat()); this.tick(); }
  // what the listener should have its ear open for right now
  get expected() { if (this.paused) return new Set([...this.paused.o.left.keys()].filter(m => !this.paused.down.has(m))); const now = performance.now(), s = new Set(); for (const o of this.open) if (o.due - now < 160) for (const m of o.left.keys()) s.add(m); return s; }

  // how it went, by the same rules as the weak spots: out of 100, and what cost points
  get result() {
    const s = { right: this.right, total: this.total, off: 0, extra: 0, missed: 0, percent: null };
    for (const x of this.by.values()) { s.missed += x.missed; s.off += x.rough; s.extra += x.wrong; }
    if (s.total) { s.percent = Math.max(0, Math.round(100 * (1 - (s.missed + (s.off + s.extra) / 2) / s.total))); if (s.percent === 100 && (s.missed || s.off || s.extra)) s.percent = 99; }
    return s;
  }
  // measure → 0 (solid) … 1 (nothing right). Off the beat, or with extra notes, counts as half a miss.
  weakness() { const w = new Map(); for (const [m, x] of this.by) if (x.total) w.set(m, Math.min(1, (x.missed + (x.rough + x.wrong) / 2) / x.total)); return w; }
}

export const WEAK = .2, VERY = .5;
// the run of measures most worth practicing: weak ones next to each other, worst total first
export function weakest(weak) {
  const ms = [...weak].filter(([, w]) => w >= WEAK).map(([m]) => m).sort((a, b) => a - b), runs = [];
  for (const m of ms) { const r = runs[runs.length - 1]; if (r && m <= r.b + 1 && r.b - r.a < 7) { r.b = m; r.w += weak.get(m); } else runs.push({ a: m, b: m, w: weak.get(m) }); }
  return runs.sort((x, y) => y.w - x.w)[0] || null;
}
