// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// A steady click at the chosen speed. While the piece is played to you it lands on the written
// beats. While you play it just keeps time, and moves its strong beat to match where you are.
import * as audio from './audio.js?v=0.2.4';

export function createMetronome({ info }) {        // info() → { ms: length of a beat, beats: beats in a measure, high: use the high tick }
  const AHEAD = 120; let timer = 0, next = 0, beat = 0, last = null;
  function run() {
    const now = performance.now(); let { ms, beats, high } = info();
    if (next < now - 60) { const k = Math.ceil((now - next) / ms); next += k * ms; beat = (beat + k) % beats; }       // the page was asleep
    while (next < now + AHEAD) { beat %= beats; audio.click(next, beat === 0 && beats > 1, high); last = { t: next, beat }; next += ms; beat++; }
  }
  return {
    get on() { return !!timer; },
    start() { if (timer) return; audio.unlock(); next = performance.now() + 80; beat = 0; last = null; run(); timer = setInterval(run, 25); },
    stop() { clearInterval(timer); timer = 0; },
    // the music is `pos` beats into its measure at time t: put the clicks exactly there
    align(t, pos) {
      if (!timer) return; const { ms, beats } = info(); let k = Math.ceil(pos - 1e-3), at = t + (k - pos) * ms;
      if (last) while (at < last.t + ms * .5) { at += ms; k++; }                   // that one has been sent already
      next = at; beat = k % beats;
    },
    // you played a note that falls on beat k: if you're with the click, that's the beat it's on
    follow(t, k) {
      if (!timer || !last) return; const { ms, beats } = info(), off = Math.round((t - last.t) / ms), near = last.t + off * ms;
      if (Math.abs(t - near) < ms * .3) beat = (((k - off + 1) % beats) + beats) % beats;
    },
    // start counting measures from here
    begin(t) { next = t; beat = 0; last = null; run(); },
    restart() { last = null; },
  };
}
