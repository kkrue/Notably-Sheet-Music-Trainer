import fs from 'fs'; const { createHearer } = await import(process.argv[2]); const SR = 48000, tot = { s: [0,0], a: [0,0], b: [0,0], c: [0,0] }; let extra = 0, bad = [];
for (const [m, seed, times] of JSON.parse(fs.readFileSync('/tmp/lv/rep.json'))) { const r = fs.readFileSync(`/tmp/lv/rep-${m}-${seed}.f32`), buf = new Float32Array(r.buffer.slice(r.byteOffset, r.byteOffset + r.length)), det = createHearer({ sampleRate: SR, sensitivity: +(process.argv[3] || .5) }), hits = [], exp = new Set([m]);
  for (let e = 4096; e < buf.length; e += 768) for (const ev of det.frame(buf.subarray(e - 4096, e), e / SR * 1000, exp)) hits.push(e / SR);
  const n = times.map((a, i) => hits.filter(h => h >= a - .01 && h < (times[i + 1] ?? 99) - .01 + .0).length);
  n.forEach((c, i) => { const g = i < 1 ? 's' : i < 7 ? 'a' : i < 13 ? 'b' : 'c'; tot[g][1]++; if (c) tot[g][0]++; if (c > 1) { extra += c - 1; bad.push(`${m}/${seed}@${times[i]}x${c}`); } }); }
console.log(process.argv[2], 'long', tot.s, '0.5s', tot.a, '0.3s', tot.b, '0.2s', tot.c, 'doubles', extra, bad.slice(0, 14).join(' '));
