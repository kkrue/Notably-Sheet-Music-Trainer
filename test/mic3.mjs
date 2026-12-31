import { createHearer } from '/smt/app/js/hear.js'; import { Follower } from '/smt/app/js/follow.js';
import { Score } from '/smt/app/js/score.js'; import { parseXml } from '/smt/app/js/files.js'; import { sampleXml } from '/smt/app/js/samples.js';
for (const [LOUD, F0] of [[0, 6200], [.1, 6200], [.3, 6200], [.3, 1175]]) { console.log('click loudness', LOUD, F0);
const { SR, sets } = await (await fetch('/bench/mic/meta.json')).json();
for (const [name, gap, n] of sets) {
  const buf = new Float32Array(await (await fetch(`/bench/mic/${name}.f32`)).arrayBuffer()); for (let k = 0; k < n; k++) for (let i = 0; i < SR * .06; i++) { const x = Math.round((4 + k * gap) * SR) + i, s = i / SR; if (x < buf.length) buf[x] += LOUD * Math.min(1, s / .002) * Math.exp(-s * 110) * Math.sin(2 * Math.PI * F0 * s); }
  const S = new Score(parseXml(sampleXml(name.split('-')[0]))), seq = S.sequence('both'), out = [];
  // shift: expect the wrong key (this many half steps off) and count how often it's accepted
  for (const shift of [0, 1, -1]) {
    const det = createHearer({ sampleRate: SR }), F = new Follower(); F.seq = seq; let ok = 0; const hop = Math.round(SR * .016), missed = [], early = new Map(); let cur = -1, heard = new Set(), done = false, lat = [];
    for (let e = 4096; e < buf.length; e += hop) {
      const t = e / SR, i = Math.floor((t - 4 + .015) / gap); if (i !== cur) { if (cur >= 0 && cur < n && !done) missed.push(cur + ':' + [...new Set(seq[cur].notes.map(x => x.midi))].join('+') + '/' + [...heard]); cur = i; heard = new Set(); done = false; }
      const ix = Math.max(0, Math.min(n - 1, done ? i + 1 : i)), exp = new Set(seq[ix].notes.map(x => x.midi + shift).filter(m => !(shift && i >= 0 && seq[Math.min(n - 1, i)].notes.some(y => y.midi === m))));
      for (const ev of det.frame(buf.subarray(e - 4096, e), t * 1000, exp)) if (done && !shift && i + 1 < n && (t - 4 - (i + 1) * gap) < -.03) { if (!early.has(i)) early.set(i, new Set()); early.get(i).add(ev.midi); } else if (!done && i >= 0 && i < n) heard.add(ev.midi - shift);
      if (!done && i >= 0 && i < n) { F.pos = i; if (heard.size >= F.needed('mic')) { done = true; ok++; lat.push((t - 4 - i * gap) * 1000); } }
    }
    if (shift === 0) { lat.sort((a, b) => a - b); out.push(`right ${ok}/${n} delay ${Math.round(lat[lat.length >> 1])}ms`); { const e = [...early].filter(([i, s]) => { F.pos = i + 1; return s.size >= F.needed('mic'); }); out.push(`too early ${e.length}` + (e.length ? ' ' + e.slice(0, 6).map(([i]) => i + 1 + ':' + [...new Set(seq[i + 1].notes.map(x => x.midi))].join('+')).join(' ') : '')); } if (missed.length) out.push('missed ' + missed.slice(0, 10).join(' ')); } else out.push(`${shift > 0 ? '+' : ''}${shift}: ${ok}`);
  }
  console.log(name, out.join(' | '));
}

}