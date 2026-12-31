// every key from C3 to C5 listened for through the whole recording: strikes caught, and false alarms
import fs from 'fs'; const { createHearer } = await import(process.argv[2]); const r = JSON.parse(fs.readFileSync('a.json')); const b = fs.readFileSync('a.f32'), buf = new Float32Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), SR = 48000;
const S = r.log.filter(l => l.heard).map(l => [l.heard, (l.at - r.audioStart) / 1000]).filter(x => x[1] > .3); S.push([55, 16.40], [64, 17.55], [64, 18.12]);
const N = ['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'], nm = m => N[m % 12] + (Math.floor(m / 12) - 1); let hit = 0, all = 0, fa = [], miss = [], dbl = 0;
for (let m = 48; m <= 72; m++) { const det = createHearer({ sampleRate: SR }), ev = []; for (let e = 4096; e < SR * 33; e += 768) for (const x of det.frame(buf.subarray(e - 4096, e), e / SR * 1000, new Set([m]))) ev.push(x.t / 1000);
  const mine = S.filter(s => s[0] === m).map(s => s[1]), used = new Set(); all += mine.length;
  for (const t of mine) { const k = ev.findIndex((x, i) => !used.has(i) && x > t - .12 && x < t + .25); if (k >= 0) { hit++; used.add(k); } else miss.push(nm(m) + '@' + t.toFixed(2)); }
  ev.forEach((x, i) => { if (used.has(i)) return; if (mine.some(t => x > t && x < t + .5)) dbl++; else fa.push(nm(m) + '@' + x.toFixed(2)); }); }
console.log(process.argv[2], 'caught', hit, '/', all, 'missed', miss.join(' '), '| doubles', dbl, '| false', fa.length, fa.slice(0, 25).join(' '));
