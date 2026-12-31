const pages = (new URLSearchParams(location.search).get('p') || 'T_jesuf_scan-p1').split(',');
const w = new Worker('/smt/app/js/scan-worker.js', { type: 'module' }); let id = 0; const wait = new Map(); let last = '';
w.onmessage = ({ data: m }) => { if (m.progress) { const s = m.progress.stage; if (s !== last) { last = s; console.log((performance.now() / 1000).toFixed(1), JSON.stringify(m.progress)); } return; } wait.get(m.id)(m); };
w.onerror = e => console.log('worker error', e.message);
const call = (task, o = {}) => new Promise(r => { wait.set(++id, r); w.postMessage({ id, task, ...o }); });
let i = 0;
for (const p of pages) {
  const img = await createImageBitmap(await (await fetch(`/bench/${p}.png`)).blob());
  const c = new OffscreenCanvas(img.width, img.height), x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.drawImage(img, 0, 0);
  const d = x.getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height); for (let k = 0; k < g.length; k++) g[k] = (d[4 * k] * 299 + d[4 * k + 1] * 587 + d[4 * k + 2] * 114) / 1000;
  const t = performance.now(); const r = await call('read', { page: ++i, pixels: g, width: c.width, height: c.height });
  console.log(p, JSON.stringify(r.result || r.error).slice(0, 1500), ((performance.now() - t) / 1000).toFixed(1) + 's', 'isolated', self.crossOriginIsolated);
}
const o = await call('write'); window.out = o.result?.xml || ''; console.log('xml', out.length, o.error || '');
