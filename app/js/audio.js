// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC. (Shared with Notably Keyboard Trainer and Notably Whistler.)
// The app's own playing: recordings of a grand piano (app/piano, one for every third key), with a little
// room echo. Until they've loaded, or if they can't be, a simple built-in sound stands in.
let ctx = null, master = null;
const voices = new Map();
let quietAt = 0;   // performance.now() when the last released note has died away

// While the app's own notes sound, microphone listening ignores what it hears.
export function soundingUntil() {
  const now = performance.now();
  // a voice never released dies away by itself after 4 s; don't stay quiet for it forever
  for (const v of voices.values()) if (now - v.at < v.life) return now + 400;
  return quietAt;
}

function ensure() {
  if (!ctx) {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return null;
    ctx = new AC();
    master = ctx.createGain(); master.gain.value = 0.6;
    const comp = ctx.createDynamicsCompressor();
    master.connect(comp).connect(ctx.destination);
  }
  if (ctx.state === 'suspended') ctx.resume();
  return ctx;
}

// ---------- The recorded piano ----------
const LOW = 21, HIGH = 108, GAIN = 1;
let piano = null, loading = null, old = false, room = null;
export const setOldSound = v => { old = v; };
export const pianoReady = () => !!piano;
export function loadPiano() {
  return loading ??= (async () => {
    const Off = window.OfflineAudioContext || window.webkitOfflineAudioContext, dec = new Off(2, 1, 44100), got = new Map();
    // one after another, so a tablet never has to unpack them all at once
    for (let m = LOW; m <= HIGH; m += 3) {
      const r = await fetch(new URL(`../piano/${m}.mp3`, import.meta.url)); if (!r.ok) throw new Error('piano ' + m + ': ' + r.status);
      const data = await r.arrayBuffer(), buf = await new Promise((yes, no) => dec.decodeAudioData(data, yes, no));
      // some browsers leave a sliver of silence in front, which would make every note late
      const d = buf.getChannelData(0); let top = 0; for (let i = 0; i < Math.min(d.length, 22050); i++) top = Math.max(top, Math.abs(d[i]));
      let i = 0; while (i < d.length && Math.abs(d[i]) < top * .02) i++;
      got.set(m, { buf, from: Math.max(0, i / buf.sampleRate - .003) });
    }
    piano = got; return true;
  })().catch(e => { console.warn('The recorded piano didn’t load.', e); loading = null; return false; });
}
// A small room, made from fading noise that gets duller as it dies away
function pianoOut() {
  if (room) return room;
  const n = Math.round(ctx.sampleRate * 1.5), ir = ctx.createBuffer(2, n, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); let y = 0; for (let i = 0; i < n; i++) { const x = i / n; y += (Math.random() * 2 - 1 - y) * (.5 - .42 * x); d[i] = y * (1 - x) ** 2 * Math.exp(-4.5 * x) * Math.min(1, i / (ctx.sampleRate * .012)); } }
  const conv = ctx.createConvolver(), wet = ctx.createGain(); conv.buffer = ir; wet.gain.value = .22;
  room = ctx.createGain(); room.connect(master); room.connect(conv).connect(wet).connect(master);
  return room;
}
function strike(m, velocity) {
  const root = Math.max(LOW, Math.min(HIGH, LOW + Math.round((m - LOW) / 3) * 3)), s = piano.get(root), t = ctx.currentTime, rate = 2 ** ((m - root) / 12);
  const src = ctx.createBufferSource(), out = ctx.createGain(); src.buffer = s.buf; src.playbackRate.value = rate; out.gain.value = GAIN * velocity;
  src.connect(out).connect(pianoOut()); src.start(t, s.from);
  const v = { out, oscs: [src], at: performance.now(), life: Math.min(8000, (s.buf.duration - s.from) / rate * 1000), echo: 600 };
  src.onended = () => { if (voices.get(m) === v) voices.delete(m); };
  voices.set(m, v);
}

export function setVolume(v) { ensure(); if (master) master.gain.value = v; }
const freq = m => 440 * Math.pow(2, (m - 69) / 12);

export function noteOn(m, velocity = 0.8) {
  if (!ensure()) return;
  noteOff(m, 0.02);
  if (piano && !old) return strike(m, velocity);
  const t = ctx.currentTime, f = freq(m);
  const out = ctx.createGain();
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass';
  lp.frequency.setValueAtTime(Math.min(12000, f * 9), t);
  lp.frequency.exponentialRampToValueAtTime(Math.max(300, f * 2), t + 1.6);
  const oscs = [[1, 'triangle', 0.55], [2, 'sine', 0.25], [3, 'sine', 0.08], [0.5, 'sine', m < 48 ? 0.15 : 0.04]].map(([mult, type, g]) => {
    const o = ctx.createOscillator(); o.type = type; o.frequency.value = f * mult;
    o.detune.value = (Math.random() - 0.5) * 4;
    const gn = ctx.createGain(); gn.gain.value = g;
    o.connect(gn).connect(lp); o.start(t); return o;
  });
  const peak = 0.35 * velocity * (m > 84 ? 0.7 : 1);
  out.gain.setValueAtTime(0.0001, t);
  out.gain.exponentialRampToValueAtTime(peak, t + 0.008);
  out.gain.exponentialRampToValueAtTime(peak * 0.35, t + 0.5);
  out.gain.exponentialRampToValueAtTime(0.0001, t + 4);
  lp.connect(out).connect(master);
  voices.set(m, { out, oscs, at: performance.now(), life: 4500, echo: 0 });
}

export function noteOff(m, release = 0.25) {
  const v = voices.get(m); if (!v || !ctx) return;
  voices.delete(m);
  quietAt = Math.max(quietAt, performance.now() + release * 1000 + 350 + v.echo);
  const t = ctx.currentTime;
  v.out.gain.cancelScheduledValues(t);
  v.out.gain.setValueAtTime(Math.max(0.0001, v.out.gain.value), t);
  v.out.gain.exponentialRampToValueAtTime(0.0001, t + release);
  v.oscs.forEach(o => o.stop(t + release + 0.05));
}

// Play a set of notes briefly (the "hear it" button). Broken = one after another.
export function playNotes(midis, broken) {
  if (!ensure()) return;
  midis.forEach((m, i) => {
    const delay = broken ? i * 450 : 0;
    setTimeout(() => noteOn(m, 0.7), delay);
    setTimeout(() => noteOff(m, 0.6), delay + (broken ? 420 : 1300));
  });
}
export const unlock = () => ensure();

// Metronome click at a performance.now() time; accent on the first beat of a measure.
// how long after scheduling a sound actually comes out of the speakers (ms)
export const outputDelay = () => ctx ? ((ctx.outputLatency || 0) + (ctx.baseLatency || 0)) * 1000 : 0;

// high: a tick above everything the microphone listener looks at, so it can't be taken for a note
export function click(atPerf, accent, high = false) {
  if (!ensure()) return;
  const when = ctx.currentTime + Math.max(0, (atPerf - performance.now()) / 1000);
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = 'square'; o.frequency.value = high ? (accent ? 7600 : 6200) : accent ? 1760 : 1175; if (high) o.type = 'sine';
  g.gain.setValueAtTime(0.0001, when);
  g.gain.exponentialRampToValueAtTime(accent ? 0.5 : 0.32, when + 0.002);
  g.gain.exponentialRampToValueAtTime(0.0001, when + 0.045);
  const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 600;
  o.connect(hp).connect(g).connect(master);
  o.start(when); o.stop(when + 0.06);
}

// Play notes at given times: [{ midis, at (performance.now ms), dur (ms) }]
export function playSequence(seq) {
  if (!ensure()) return;
  for (const { midis, at, dur } of seq) {
    const d = Math.max(0, at - performance.now());
    setTimeout(() => midis.forEach(m => noteOn(m, 0.7)), d);
    setTimeout(() => midis.forEach(m => noteOff(m, 0.25)), d + dur);
  }
}
