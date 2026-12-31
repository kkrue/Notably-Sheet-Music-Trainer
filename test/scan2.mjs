import { parseXml } from '/smt/app/js/files.js';
import { Score } from '/smt/app/js/score.js';
import { findDoubts, takeInfo } from '/smt/app/js/check.js';
import { repair } from '/smt/app/js/repair.js';
import { openMusic } from '/smt/app/js/files.js';
const sets = JSON.parse(new URLSearchParams(location.search).get('sets'));
const w = new Worker('/smt/app/js/scan-worker.js', { type: 'module' }); let id = 0; const wait = new Map();
w.onmessage = ({ data: m }) => { if (!m.progress) wait.get(m.id)(m); };
const call = (task, o = {}) => new Promise((r, j) => { wait.set(++id, m => m.error ? j(new Error(m.error)) : r(m.result)); w.postMessage({ id, task, ...o }); });
const gray = async p => { const img = await createImageBitmap(await (await fetch(p)).blob()); const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height); for (let k = 0; k < g.length; k++) g[k] = (d[4 * k] * 299 + d[4 * k + 1] * 587 + d[4 * k + 2] * 114) / 1000; return { pixels: g, width: c.width, height: c.height }; };
window.res = {}; let t0 = performance.now();
const old = new URLSearchParams(location.search).get('old') ? JSON.parse(await (await fetch('/bench/scan2.json')).json().then(x => JSON.stringify(x))) : null;
for (const [name, pages, ref] of sets) {
  let xml, second = []; if (old) ({ xml, second } = old[name]); else { await call('clear'); let k = 0;
  for (const p of pages) { const g = await gray(p); k++; await call('read', { page: k, ...g }); const s = await call('second', { page: k, ...g }); second.push({ page: k, xml: s.xml }); }
  ({ xml } = await call('write')); } window.res[name] = { xml, second };
  const doc = parseXml(xml), take = takeInfo(doc), S = new Score(doc), info = take(); repair(S);
  const d = findDoubts(S, info, second.map(s => ({ page: s.page, score: new Score(parseXml(s.xml)) })));
  console.log(`== ${name}: ${S.measures.length} measures, ${S.part.notes.filter(n => n.midi).length} notes, ${((performance.now() - t0) / 1000 / pages.length).toFixed(0)}s/page; flagged ${d.length}:`, d.map(x => `${x.m + 1}(${x.reasons.map(r => r.why)})`).join(' '));
  if (ref) { const R = new Score(await openMusic(new Uint8Array(await (await fetch(ref)).arrayBuffer()))); const mk = (s, m) => s.part.notes.filter(n => n.m === m && n.midi != null).map(n => Math.round(n.t / s.D * 12) + ':' + n.midi + ':' + Math.round(n.dur / s.D * 12)).filter((x, i, a) => a.indexOf(x) === i).sort().join(); const bad = R.measures.map((_, m) => m).filter(m => mk(R, m) !== (S.measures[m] ? mk(S, m) : null)); const fl = new Set(d.map(x => x.m)); console.log('  really wrong:', bad.map(m => m + 1).join(' '), '| missed by the check:', bad.filter(m => !fl.has(m)).map(m => m + 1).join(' ')); }
}
window.out = JSON.stringify(window.res);
