// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Hears whether the notes that should come next have just been struck.
//
// Knowing what to listen for makes this simpler than working out what was played. A struck note
// brings a sudden rise at its own overtones. For each expected note the overtones that no other
// expected note shares are watched: enough of them must rise together, and rise more than the
// spots a half step to either side, which is where the wrong key next to it would show up.
// Low chords are different: their notes lie so close together that a quick look can't separate them.
// For those, a slower second look is taken at a third of a second of sound after the strike.
// A sound that's spread evenly over all pitches, such as breath, isn't a note at all.
// Pure code (no browser APIs), so it can be tested on recordings.

const hz = m => 440 * 2 ** ((m - 69) / 12);
const stretch = h => h * Math.sqrt(1 + .0003 * h * h);          // piano strings run slightly sharp higher up

function makeFFT(n) {
  const cos = new Float32Array(n / 2), sin = new Float32Array(n / 2), rev = new Uint32Array(n), bits = Math.log2(n) | 0;
  for (let i = 0; i < n / 2; i++) { cos[i] = Math.cos(2 * Math.PI * i / n); sin[i] = Math.sin(2 * Math.PI * i / n); }
  for (let i = 0; i < n; i++) { let r = 0; for (let b = 0; b < bits; b++) r |= ((i >> b) & 1) << (bits - 1 - b); rev[i] = r; }
  const re = new Float32Array(n), im = new Float32Array(n);
  return (input, win, out) => {
    for (let i = 0; i < n; i++) { re[rev[i]] = input[i] * win[i]; im[rev[i]] = 0; }
    for (let size = 2; size <= n; size <<= 1) { const half = size >> 1, step = n / size; for (let i = 0; i < n; i += size) for (let j = 0, k = 0; j < half; j++, k += step) { const a = i + j, b = a + half, tr = re[b] * cos[k] + im[b] * sin[k], ti = im[b] * cos[k] - re[b] * sin[k]; re[b] = re[a] - tr; im[b] = im[a] - ti; re[a] += tr; im[a] += ti; } }
    for (let k = 0; k < n / 2; k++) out[k] = Math.hypot(re[k], im[k]);
  };
}

export function createHearer({ sampleRate, size = 4096, sensitivity = .5, quietest = 5e-6 }) {
  const N = size, df = sampleRate / N, fft = makeFFT(N), win = Float32Array.from({ length: N }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (N - 1)));
  const mag = new Float32Array(N / 2); let hist = [], floor = 0, level = 0, mutedUntil = -1e9, sens = sensitivity, last = new Map(), from = -1e9, seen = '', lastSure = -1e9, since = -1e9;
  const SETTLE = 110;                                          // ms a struck note takes to reach full strength in the analysis
  const KEEP = 190;                                             // ms of the past a rise is measured against

  // strength (log scale, over the room's noise) of the loudest bin near frequency f
  const at = (c, f) => { const b = f / df, lo = Math.max(1, Math.floor(b - .8)), hi = Math.min(N / 2 - 1, Math.ceil(b + .8)); let v = 0; for (let k = lo; k <= hi; k++) if (c[k] > v) v = c[k]; return v; };
  // low down, a half step is only two or three bins wide: read just the one bin there, or the note's own peak would leak in
  const beside = (c, f) => f * .0578 < df * 3.4 ? c[Math.round(f / df)] : at(c, f);
  // the quietest that spot has been just before now
  // (once the music has moved on, only since then: the last strike is still swelling in the analysis)
  const before = (f, t, read = at) => { let v = Infinity; for (const h of hist) if (h.t < t - 20 && h.t >= from) { const x = read(h.c, f); if (x < v) v = x; } return v; };

  // ----- The slower look, for chords with low notes -----
  const SLOW = 16384, slowFft = makeFFT(SLOW), slowWin = Float32Array.from({ length: SLOW }, (_, i) => .5 - .5 * Math.cos(2 * Math.PI * i / (SLOW - 1))), slowMag = new Float32Array(SLOW / 2), LOW = 55, DEEP = 41;
  let loud = [], strike = -1e9, looked = true, hits = [], accepted = -1e9;
  const WAIT = SLOW / sampleRate * 1000 + 25;
  // a strike: the last few hundredths of a second are suddenly louder than just before
  function strikes(samples, t) {
    let e = 0; const n = N >> 2; for (let i = N - n; i < N; i++) e += samples[i] * samples[i]; const v = 10 * Math.log10(e / n + 1e-12);
    loud.push({ t, v }); while (loud.length && loud[0].t < t - 130) loud.shift();
    const quietest2 = Math.min(...loud.map(l => l.v));
    if (t - (hits.at(-1) ?? -1e9) > 90 && v > quietest2 + 5.5) { hits.push(t); if (hits.length > 8) hits.shift(); }
    if (t - strike > 200 && v > Math.min(...loud.map(l => l.v)) + 5.5) { strike = t - 15; looked = false; }
  }
  // the newest strike is only just past, and an earlier one since the last note heard went unrecognized
  const missed = t => { const h = hits.filter(x => x > accepted + 20), z = h.at(-1); return h.length >= 2 && t - z >= 80 && t - z < 200 && z - h[0] > 140; };
  const overtones = (m, hi) => { const o = []; for (let h = 1; h < 40; h++) { const x = hz(m) * h * Math.sqrt(1 + .00015 * h * h); if (x > hi) break; o.push(x); } return o; };
  // how far each note's own overtones stand out from the gaps a quarter tone away
  function standing(c, set) {
    const d = sampleRate / SLOW;
    return set.map(m => {
      const others = set.filter(o => o !== m).flatMap(o => overtones(o, 1400)); let sum = 0, n = 0;
      for (const x of overtones(m, 1300)) { if (x < 150 || n >= 8 || others.some(y => Math.abs(x - y) < Math.max(.02 * x, 2.2 * d))) continue;
        const b = x / d, r = Math.max(1, Math.round(.007 * b)), i = Math.round(b), q = .0293 * b; let p = 0; for (let k = i - r; k <= i + r; k++) p = Math.max(p, c[k]);
        sum += Math.max(-1, Math.min(2.5, p - Math.max(c[Math.round(b - q)], c[Math.round(b + q)]))); n++; }
      return n ? sum / n : null;
    });
  }
  const second = v => { const s = v.filter(x => x != null).sort((a, b) => b - a); return s[Math.min(1, s.length - 1)] ?? -1; };
  function slowly(long, notes) {
    slowFft(long, slowWin, slowMag); const s = []; for (let k = Math.round(60 * SLOW / sampleRate); k < 5000 * SLOW / sampleRate; k += 7) s.push(slowMag[k]); s.sort((a, b) => a - b);
    const f = Math.max(s[s.length >> 2], quietest * SLOW / 4) * 4, c = new Float32Array(SLOW / 2); for (let k = 0; k < SLOW / 2; k++) c[k] = Math.log1p(slowMag[k] / f);
    const v = standing(c, notes), mine = second(v), deep = Math.min(...notes) < DEEP;
    // it must beat the same chord moved up or down a step
    if (mine < (deep ? .25 : 1.1) || [1, -1, 2, -2].some(d => second(standing(c, notes.map(m => m + d))) > mine - (deep ? 0 : .1))) return [];
    return notes.filter((m, i) => v[i] == null || v[i] > mine * .6);
  }

  // next: the notes of the step after this one, to catch up with quick playing
  function frame(samples, t, expected, long = null, next = null) {
    let sq = 0; for (let i = 0; i < N; i++) sq += samples[i] * samples[i]; level = Math.sqrt(sq / N);
    fft(samples, win, mag);
    // `quietest` only guards against digital silence: tablets' microphones can be 100 times fainter than a computer's
    // the noise floor follows the quiet parts of the spectrum, slowly
    const s = []; for (let k = Math.round(60 / df); k < Math.min(N / 2, Math.round(5000 / df)); k += 3) s.push(mag[k]); s.sort((a, b) => a - b);
    const med = Math.max(s[s.length >> 2], quietest * N / 4); floor = floor ? (med < floor ? floor * .9 + med * .1 : Math.min(floor * 1.01, med)) : med;
    const c = new Float32Array(N / 2); for (let k = 0; k < N / 2; k++) c[k] = Math.log1p(mag[k] / (floor * 4));
    hist.push({ t, c }); while (hist.length && hist[0].t < t - KEEP) hist.shift();
    const key = [...expected].join(); if (key !== seen) { if (seen) since = t + 40; seen = key; }
    strikes(samples, t);
    if (t < mutedUntil || hist.length < 4) return [];
    const notes = [...expected], heard = [], judged = new Map();
    // a note that was just struck is still swelling: it only counts again if it rises after that has settled
    const quick = m => !(long && notes.length > 1 && m < 46);     // at the bottom, in a chord, the quick look only guesses
    for (const m of notes) { if (!quick(m)) { judged.set(m, { own: 1, ok: false }); continue; } from = Math.max(since, (last.get(m) ?? -1e9) + SETTLE); judged.set(m, judge(c, m, notes, t)); }
    if (notes.some(m => judged.get(m).ok || judged.get(m).likely) && justNoise(c, t, notes)) for (const j of judged.values()) j.ok = j.likely = false;
    // once one note of a chord is certain, the others were surely struck with it: less proof will do
    if (notes.some(m => judged.get(m).ok)) lastSure = t;
    if (notes.length > 1 && t - lastSure < 220) for (const m of notes) { const j = judged.get(m); if (!j.ok && j.likely) j.ok = true; }
    for (const m of notes) {
      let j = judged.get(m);
      // an octave above another expected note shares all its overtones: it goes with that note
      if (!j.own) { const low = notes.find(x => x < m && (m - x) % 12 === 0 && judged.get(x).ok) ?? notes.find(x => x < m && (m - x === 19 || m - x === 31) && judged.get(x).ok); j = { ok: low != null }; }
      if (!j.ok) { continue; }
      const p = last.get(m);
      if (p && t - p < 130) { continue; }                        // one strike, one note
      last.set(m, t); heard.push({ type: 'on', midi: m, t: t - 45 });
    }
    // Playing quickly, one missed note mustn't leave the music standing while the player goes on. If there have been
    // two strikes in quick succession and what's sounding now is the step after this one, this one was simply missed.
    if (!heard.length && next?.size && t - accepted < 1000 && missed(t)) {
      const on = [...next].filter(m => !expected.has(m)), all = [...next]; from = Math.max(since, accepted + 60);
      const ok = on.filter(m => !(t - (last.get(m) ?? -1e9) < 130) && judge(c, m, all, t).ok);
      if (ok.length && ok.length >= on.length * .5) for (const m of ok) { last.set(m, t); heard.push({ type: 'on', midi: m, t: t - 45, ahead: true }); }
    }
    if (long && !looked && t - strike >= WAIT) {
      looked = true;
      // only for a strike made since this chord came up, and only for what the quick look hasn't heard
      if (notes.length > 1 && Math.min(...notes) < LOW && strike > since - 60) for (const m of slowly(long(), notes)) if (!heard.some(h => h.midi === m) && !(strike - (last.get(m) ?? -1e9) < 60)) { last.set(m, t); heard.push({ type: 'on', midi: m, t: strike }); }
    }
    if (heard.length) accepted = t;
    return heard;
  }

  // Breath, a sniff, a puff on the microphone or a hiss is a bit of everything, while a struck note is all narrow peaks.
  // So: how evenly is the sound spread that has just arrived? Near 0 for notes, about a half for breath.
  function justNoise(c, t, notes) {
    const from = Math.round(90 / df), to = Math.round(4600 / df), fresh = new Float32Array(to);
    for (let k = from; k < to; k++) { let v = Infinity; for (const h of hist) if (h.t < t - 20 && h.c[k] < v) v = h.c[k]; const a = Math.expm1(c[k]), b = v < Infinity ? Math.expm1(v) : 0; fresh[k] = Math.max(0, a * a - b * b); }
    const spread = (lo, hi) => { const a = Math.round(lo / df), b = Math.round(hi / df); let sum = 0, geo = 0; for (let k = a; k < b; k++) sum += fresh[k]; const least = sum / (b - a) * 1e-4 + 1e-12; for (let k = a; k < b; k++) geo += Math.log(fresh[k] + least); return { sum, even: Math.exp(geo / (b - a)) * (b - a) }; };
    const all = spread(200, 4600); if (all.even / (all.sum + 1e-9) > .02 + .06 * sens) return true;
    if (Math.min(...notes) < 33) return false;                      // the lowest strings' overtones run together
    // band by band, as a puff of air is nearly all low down
    const bands = [spread(90, 500), spread(500, 1500), spread(1500, 4600)]; return bands.reduce((s, b) => s + b.even, 0) / (bands.reduce((s, b) => s + b.sum, 0) + 1e-9) > .13;
  }

  function judge(c, m, notes, t) {
    const f = hz(m), others = notes.filter(x => x !== m); let own = 0, up = 0, strong = 0, main = 0, need = 0, side = 0, odd = 0, oddUp = 0;
    for (let h = 1; h <= 10 && own < 6; h++) {
      const x = f * stretch(h); if (x < 70 || x > 5200) continue;
      // told apart from the keys next to it only where a half step is wider than the ear of the analysis
      if (x * .0578 < df * 1.6) continue;
      if (others.some(o => { const fo = hz(o); for (let k = 1; k <= 16; k++) { const y = fo * stretch(k); if (Math.abs(y - x) < Math.max(.017 * x, 1.8 * df)) return true; if (y > x * 1.1) break; } return false; })) continue;
      own++;
      const now = at(c, x), was = before(x, t), rise = now - was, below = beside(c, x * .9439), above = beside(c, x * 1.0595);
      const rb = below - before(x * .9439, t, beside), ra = above - before(x * 1.0595, t, beside), w = h <= 4 ? 1 : .6;
      need += w; if (h % 2) odd++;
      const good = now > 1.1 - .5 * sens && rise > .62 - .34 * sens && now > Math.max(below, above) + .25 && rise > Math.max(rb, ra) * .9;
      if (good) { up += w; if (h % 2) oddUp++; if (rise > .9) strong++; if (h <= 3) main++; }
      if (Math.max(rb, ra) > rise + .4 && Math.max(below, above) > now + .3) side += w;
    }
    if (!own) return { own: 0, ok: false };
    // the key an octave below has overtones at all of this note's, and more halfway between them
    const clear = x => x > 70 && x < 5200 && !others.some(o => { const fo = hz(o); for (let k = 1; k <= 16; k++) { const y = fo * stretch(k); if (Math.abs(y - x) < Math.max(.017 * x, 1.8 * df)) return true; } return false; });
    let halves = 0, lows = 0, ups = 0, nu = 0; for (const h of [1, 3, 5]) { const x = f / 2 * stretch(h); if (!clear(x)) continue; halves++; const r = at(c, x) - before(x, t); lows += r > .55 && at(c, x) > 1 ? r : 0; }
    for (const h of [1, 2, 3]) { const x = f * stretch(h); if (x < 5200) { ups += Math.max(0, at(c, x) - before(x, t)); nu++; } }
    if (halves > 1 && lows / halves > .62 * ups / Math.max(1, nu)) return { own, ok: false, likely: false };
    // one a fifth below brings up this note's even overtones, but hardly its odd ones
    const itself = !odd || oddUp >= Math.max(1, Math.ceil(odd * .5)), clean = side < need * .4 && itself;
    return { own, ok: clean && up >= Math.min(need * .55, 2.6) && (main > 0 || own < 3 || strong > 1), likely: side < need * .4 && up >= need * .28 && (oddUp > 0 || !odd) };
  }

  return { frame, get level() { return level; }, setSensitivity(v) { sens = v; }, mute(t) { mutedUntil = Math.max(mutedUntil, t); hist = []; loud = []; looked = true; }, strongest: () => null };
}
