// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Follows the player through the piece. It waits at each moment until the written notes have
// been played, then moves on. Wrong notes are simply ignored.

export class Follower {
  constructor({ onChange, onEnd } = {}) { this.onChange = onChange; this.onEnd = onEnd; this.seq = []; this.pos = 0; this.hit = new Set(); this.early = new Map(); this.loop = null; this.leniency = 'normal'; this.timer = 0; }

  setSequence(seq, keepAt = null) { this.seq = seq; this.goTo(keepAt ?? 0); }
  get step() { return this.seq[this.pos] || null; }
  get expected() { return new Set(this.step ? this.step.notes.map(n => n.midi).filter(m => !this.hit.has(m)) : []); }
  get next() { const s = this.seq[this.nextIndex()]; return s && this.step ? new Set(s.notes.map(n => n.midi)) : null; }
  get done() { return this.pos >= this.seq.length; }

  goTo(i) { clearTimeout(this.timer); this.pos = Math.max(0, Math.min(i, this.seq.length)); this.hit.clear(); this.early.clear(); this.onChange?.('move'); }

  // The place in the piece nearest a tapped note or measure. With repeats, a measure comes round
  // more than once: stay in the current time through if it still lies there, else take the first.
  indexOf(match) {
    const pass = this.step?.pass ?? 1; let first = -1;
    for (let i = 0; i < this.seq.length; i++) if (match(this.seq[i])) { if (this.seq[i].pass === pass) return i; if (first < 0) first = i; }
    return first;
  }

  noteOn(midi, now = performance.now(), source = 'midi') {
    if (this.done && this.seq.length) this.goTo(0);              // played to the end: the first note starts it again
    const s = this.step; if (!s) return 'done';
    const want = s.notes.map(n => n.midi);
    if (!want.includes(midi)) {
      // the next notes, played a hair before the last of these have sounded
      const next = this.seq[this.nextIndex()];
      if (this.hit.size && next?.notes.some(n => n.midi === midi)) { this.early.set(midi, now); return 'early'; }
      return 'wrong';
    }
    if (this.hit.has(midi)) return 'again';
    this.hit.add(midi);
    this.check(source, now);
    return 'right';
  }

  // The notes of a chord belong together: on a MIDI keyboard, one let go before the rest are down has to be
  // played again. (A microphone can't tell when a key is let go, and a mouse presses only one at a time.)
  noteOff(midi, source = 'midi') {
    if (source !== 'midi') return;
    const next = this.seq[this.nextIndex()];
    if (next && new Set(next.notes.map(n => n.midi)).size > 1) this.early.delete(midi);
    if (this.hit.delete(midi)) this.onChange?.('hit');
  }

  // A microphone can't always pick every note out of a thick chord, so some may be forgiven.
  needed(source, step = this.step) {
    const want = [...new Set(step.notes.map(n => n.midi))], k = want.length;
    if (source !== 'mic' || this.leniency === 'exact') return k;
    if (this.leniency === 'easy') return Math.max(1, Math.ceil(k / 3));
    const classes = new Set(want.map(m => m % 12)).size;      // octaves of one note count once
    return classes <= 2 ? classes : Math.max(2, Math.ceil(classes * 0.6));
  }
  check(source, now) {
    const want = new Set(this.step.notes.map(n => n.midi));
    clearTimeout(this.timer);
    if (this.hit.size >= want.size) return this.advance(now);
    if (source === 'mic' && this.hit.size >= this.needed('mic')) {
      const at = this.pos; this.timer = setTimeout(() => { if (this.pos === at) this.advance(performance.now()); }, 60);
    }
    this.onChange?.('hit');
  }
  nextIndex() {
    if (this.loop && this.seq[this.pos] && this.pos >= this.loop[1]) return this.loop[0];
    return this.pos + 1;
  }
  // the microphone made out the step after this one: this one was played too fast to catch
  catchUp() { if (this.step) this.advance(performance.now()); }
  advance(now) {
    const finished = this.step, from = this.pos, early = [...this.early].filter(([, t]) => now - t < 300).map(([m]) => m);
    this.pos = this.nextIndex(); this.hit.clear(); this.early.clear();
    if (this.pos <= from) this.onChange?.('again');
    this.onChange?.('advance', finished);
    if (this.done) { this.onEnd?.(); return; }
    for (const m of early) this.noteOn(m, now);
  }
}
