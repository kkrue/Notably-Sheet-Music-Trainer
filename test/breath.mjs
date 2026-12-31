// breaths, sniffs, bumps and room hiss mustn't count as notes: made-up breaths laid over the room tone of a real recording
import fs from 'fs'; const { createHearer } = await import(process.argv[2]); const SR = 48000;
const load = f => { const b = fs.readFileSync(f); return new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)); };
let seed = 7; const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; }, gauss = () => Math.sqrt(-2 * Math.log(rnd() + 1e-12)) * Math.cos(6.2832 * rnd());
const bp = (x, f, q) => { const w = 2 * Math.PI * f / SR, a = Math.sin(w) / 2 / q, b0 = a, a0 = 1 + a, a1 = -2 * Math.cos(w), a2 = 1 - a; let x1 = 0, x2 = 0, y1 = 0, y2 = 0; return x.map(v => { const y = (b0 * v - b0 * x2 - a1 * y1 - a2 * y2) / a0; x2 = x1; x1 = v; y2 = y1; y1 = y; return y; }); };
const lp = (x, k) => { let y = 0; return x.map(v => y += k * (v - y)); };
const KINDS = { out: n => { const a = bp(n, 500 + 300 * rnd(), .8), b = bp(n, 1500 + 500 * rnd(), 1.5), c = bp(n, 3000 + 800 * rnd(), 2); return a.map((v, i) => v + .6 * b[i] + .4 * c[i]); }, nose: n => { const a = bp(n, 900 + 500 * rnd(), 1.2), b = bp(n, 2400 + 900 * rnd(), 2.5); return a.map((v, i) => v + .7 * b[i]); }, puff: n => { const l = lp(lp(n, .02), .05), b = bp(n, 700, .7); return l.map((v, i) => 6 * v + .5 * b[i]); }, hiss: n => lp(n, .5) };
const rms = x => Math.sqrt(x.reduce((s, v) => s + v * v, 0) / x.length);
const room = load('a.f32'); // quietest second and a normal played level
let q = 1, qi = 0; for (let i = 0; i + SR < room.length; i += SR / 4) { const r = rms(room.subarray(i, i + SR)); if (r > 0 && r < q) { q = r; qi = i; } }
const loud = rms(room.subarray(12 * SR, 16 * SR)), tone = room.subarray(qi, qi + SR);
if (process.argv[3]) console.log('room', q.toExponential(2), 'playing', loud.toExponential(2));
const ring = load('c.f32').subarray(11.5 * SR, 14.5 * SR);
const SETS = [[60], [67], [76], [48], [60, 64, 67], [67, 69, 71, 74], [43, 47, 50], [48, 52, 55, 64, 72], [55, 59, 62, 67]]; const out = {}; let tot = 0, n = 0;
const T0 = 1.2, trials = +(process.argv[4] || 6);
for (const [kind, make] of Object.entries(KINDS)) { let bad = 0, badHeld = 0, c = 0; for (const lev of [.1, .3, 1]) for (const held of [false, true]) for (let k = 0; k < trials; k++) {
  const L = Math.round((.35 + .9 * rnd()) * SR), raw = make(Array.from({ length: L }, gauss)), g = lev * loud / rms(raw), up = (.04 + .25 * rnd()) * SR, buf = new Float32Array(3 * SR);
  for (let i = 0; i < buf.length; i++) { const j = i % (2 * SR - 2); buf[i] = held ? ring[i] : tone[j < SR ? j : 2 * SR - 2 - j]; } for (let i = 0; i < L; i++) buf[i + T0 * SR | 0] += raw[i] * g * Math.min(1, i / up, (L - i) / (.25 * SR));
  for (const set of SETS) { const det = createHearer({ sampleRate: SR, sensitivity: +(process.argv[5] || .5) }); let hit = 0; for (let e = 16384; e < buf.length; e += 768) { const ev = det.frame(buf.subarray(e - 4096, e), e / SR * 1000, new Set(set), () => buf.subarray(e - 16384, e)).length; if (e / SR > T0) hit += ev; } c++; if (hit) { bad++; if (held) badHeld++; } } }
  out[kind] = `${bad} (${badHeld} over a ringing chord)/${c}`; tot += bad; n += c; }
console.log(process.argv[2], 'taken for a note:', JSON.stringify(out), tot + '/' + n);
