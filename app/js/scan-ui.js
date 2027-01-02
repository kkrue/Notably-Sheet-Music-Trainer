// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Adding pages, reading them (scan-worker.js), checking the result (check.js), and opening it.
import { browser } from './midi-help.js?v=0.2.4';
import { h, $ } from './ui.js?v=0.2.4';
import { cameraAllowed, openCamera } from './camera.js?v=0.2.4';
import { parseXml } from './files.js?v=0.2.4';
import { Score } from './score.js?v=0.2.4';
import { findDoubts, takeInfo } from './check.js?v=0.2.4';
import { repair } from './repair.js?v=0.2.4';
import { editBlocks, overlay, paintOver, skipped, turned } from './blocks.js?v=0.2.4';

// an iPad or iPhone gives a page little memory, and its graphics chip hasn't been tried with these networks
const device = browser === 'ios' ? { small: true, gpu: false } : browser === 'safari' ? { gpu: false } : {};
const MAX = device.small ? 2800 : 3600;                       // longest side of a page, in pixels: plenty for reading music
// an iPad browser with MIDI is the MIDIWeb app
const midiweb = browser === 'ios' && !!navigator.requestMIDIAccess;
export function createScanUI(app, { toast }) {
  let pages = [], worker = null, id = 0, wait = new Map(), busy = false, turning = false, onProgress = () => {};

  const ui = {
    enter() { draw(); },
    async add(files) {
      if (busy) return;
      for (const f of files) {
        try {
          if (/pdf$/i.test(f.type) || /\.pdf$/i.test(f.name)) await addPdf(f); else pages.push(await toPage(await createImageBitmap(f), f.name));
          if (!$('scanTitle').value) $('scanTitle').value = f.name.replace(/\.[^.]+$/, '').replace(/^(IMG|DSC|scan|image|photo)[\s_-]*\d*$/i, '').replace(/_+/g, ' ').trim();
        } catch (e) { console.error(e); toast(/\.heic$/i.test(f.name) ? 'This browser can’t open HEIC photos. Save it as a JPEG first.' : `“${f.name}” couldn’t be opened.`, 5000); }
      }
      draw();
    },
  };

  async function toPage(img, name, turn = 0) {
    const k = Math.min(1, MAX / Math.max(img.width, img.height)), w = Math.round(img.width * k), hh = Math.round(img.height * k), side = turn % 180 !== 0;
    const c = document.createElement('canvas'); c.width = side ? hh : w; c.height = side ? w : hh;
    const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.imageSmoothingQuality = 'high'; x.translate(c.width / 2, c.height / 2); x.rotate(turn * Math.PI / 180); x.drawImage(img, -w / 2, -hh / 2, w, hh);
    return pack(c, name);
  }
  // a page waits as a compressed picture; only the one being read is unpacked
  async function pack(c, name) { const p = { blob: await new Promise(r => c.toBlob(r, 'image/jpeg', .92)), name, thumb: thumb(c), state: '', w: c.width, h: c.height, blocks: [], keep: false }; c.width = c.height = 0; return p; }
  async function unpack(p) { const img = await createImageBitmap(p.blob), c = document.createElement('canvas'); c.width = img.width; c.height = img.height; c.getContext('2d', { willReadFrequently: true }).drawImage(img, 0, 0); img.close(); return c; }
  function thumb(c) { const t = document.createElement('canvas'), k = 300 / Math.max(c.width, c.height); t.width = c.width * k; t.height = c.height * k; const x = t.getContext('2d'); x.imageSmoothingQuality = 'high'; x.drawImage(c, 0, 0, t.width, t.height); return t.toDataURL('image/jpeg', .8); }
  async function addPdf(f) {
    const pdf = await import('../vendor/pdfjs/pdf.min.js'); pdf.GlobalWorkerOptions.workerSrc = new URL('../vendor/pdfjs/pdf.worker.min.js', import.meta.url).href;
    const doc = await pdf.getDocument({ data: new Uint8Array(await f.arrayBuffer()) }).promise;
    for (let i = 1; i <= Math.min(doc.numPages, 40); i++) {
      const p = await doc.getPage(i), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: Math.min(MAX, 2400 * Math.max(1, v0.height / v0.width / 1.3)) / Math.max(v0.width, v0.height) });
      const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height); const x = c.getContext('2d', { willReadFrequently: true }); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
      await p.render({ canvasContext: x, viewport: v, canvas: c }).promise; pages.push(await pack(c, `${f.name} ${i}`)); draw();
    }
    if (doc.numPages > 40) toast(`Added the first 40 of ${doc.numPages} pages. Scan the rest as a second piece.`, 6000);
  }

  // Nothing else may touch the page until it has turned: its blocks turn with it
  async function turn(p) {
    if (turning) return; turning = true; draw();
    try { const q = await toPage(await createImageBitmap(p.blob), p.name, 90), i = pages.indexOf(p); q.blocks = turned(p.blocks); q.keep = p.keep; if (i >= 0) pages[i] = q; } finally { turning = false; draw(); }
  }
  function draw() {
    $('scanPages').replaceChildren(...pages.map((p, i) => h('li', { class: p.state },
      h('button', { class: 'page-pick', type: 'button', disabled: busy || turning, title: 'Choose what’s read on this page', 'aria-label': `Page ${i + 1}: choose what’s read`, onclick: () => editBlocks(pages, i, draw) }, h('img', { class: 'thumb', src: p.thumb, alt: '' }), overlay(p, skipped(p, pages))),
      h('div', { class: 'ops', hidden: busy }, h('button', { type: 'button', title: 'Move earlier', 'aria-label': `Move page ${i + 1} earlier`, disabled: !i, onclick: () => { pages.splice(i - 1, 0, pages.splice(i, 1)[0]); draw(); } }, '←'), h('button', { type: 'button', title: 'Turn', 'aria-label': `Turn page ${i + 1}`, onclick: () => turn(p) }, '↻'), h('button', { type: 'button', title: 'Take out', 'aria-label': `Remove page ${i + 1}`, onclick: () => { pages.splice(i, 1); draw(); } }, '×')))));
    $('scanHint').hidden = busy || !pages.length;
    $('readBtn').disabled = busy || turning || !pages.length; $('readBtn').textContent = busy ? 'Reading…' : pages.length > 1 ? `Read these ${pages.length} pages` : 'Read the music';
    $('scanAdd').hidden = busy; $('stopScan').hidden = !busy; $('addPages').textContent = pages.length ? 'Add more pages' : 'Add pages'; $('addPages').classList.toggle('primary', !pages.length);
    // the MIDIWeb app (an iPad browser with MIDI) opens the Files window even when asked for the camera
    // so there the page shows the camera itself, which browsers only allow on https
    const noWay = midiweb && !cameraAllowed();
    $('cameraLine').hidden = $('takePhoto').hidden = noWay || !matchMedia('(pointer: coarse)').matches; $('noCamera').hidden = !noWay || busy;
  }
  function call(task, o = {}, transfer = []) {
    if (!worker) {
      worker = new Worker(new URL('./scan-worker.js?v=0.2.4', import.meta.url), { type: 'module' });
      worker.onmessage = ({ data: m }) => { if (m.progress) return onProgress(m.progress); const w = wait.get(m.id); wait.delete(m.id); m.error ? w?.[1](new Error(m.error)) : w?.[0](m.result); };
      worker.onerror = e => { for (const [, r] of wait.values()) r(new Error(e.message || 'The reader stopped working.')); wait.clear(); worker = null; };
    }
    return new Promise((res, rej) => { wait.set(++id, [res, rej]); worker.postMessage({ id, task, ...o }, transfer); });
  }
  const grey = c => { const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data, g = new Uint8Array(c.width * c.height); for (let i = 0; i < g.length; i++) g[i] = (d[4 * i] * 299 + d[4 * i + 1] * 587 + d[4 * i + 2] * 114) / 1000; return g; };

  async function readAll() {
    busy = true; pages.forEach(p => { p.state = ''; }); draw(); const box = $('scanProgress'), track = box.querySelector('i'), msg = box.querySelector('p'); box.hidden = false;
    const n = pages.length, set = (page, part, t) => { track.style.width = Math.min(99, (page + part) / n * 100) + '%'; msg.textContent = t; };
    let lock = null; try { lock = await navigator.wakeLock?.request('screen'); } catch { /* not allowed: fine */ }
    try { localStorage.setItem('smt.reading', '1'); } catch { /* blocked */ }
    try {
      await call('clear'); const second = []; let notes = 0; const empty = [];
      for (let i = 0; i < n; i++) {
        const p = pages[i]; if (skipped(p, pages)) continue; const of = n > 1 ? `Page ${i + 1} of ${n}: ` : '', c = await unpack(p); p.state = 'busy'; draw(); let looks = 0; const guess = Math.max(1, Math.ceil(c.width * c.height / 9e6 * 4));
        onProgress = q => {
          if (q.stage === 'start') set(i, .02, of + 'starting the reader…');
          if (q.stage === 'fetch') set(i, .03, `Fetching ${q.label} (first time only): ${Math.round(q.ratio * 100)}%`);
          if (q.stage === 'look') { looks++; set(i, .05 + .35 * Math.min(1, looks / (guess * 2)), of + 'finding the staves and notes…'); }
          if (q.stage === 'read') set(i, .4 + .45 * (1 - 1 / (1 + q.staff * .5)), of + `reading line ${q.staff}…`);
          if (q.stage === 'second') set(i, .88, of + 'reading it a second time to double-check…');
        };
        const width = c.width, height = c.height, g = paintOver(grey(c), width, height, p.blocks, p.keep); c.width = c.height = 0;
        const r = await call('read', { page: i + 1, pixels: g, width, height, ...device });
        if (r.notes < 0) { empty.push(i + 1); p.state = ''; continue; } notes += r.notes;
        try { const s = await call('second', { page: i + 1, pixels: g, width, height, ...device }); second.push({ page: i + 1, xml: s.xml }); } catch (e) { console.warn('second reader', e); }
        p.state = 'done'; draw();
      }
      if (!notes) throw new Error(empty.length ? 'no-music' : 'no-notes');
      set(n - 1, .97, 'Putting it together…');
      const { xml } = await call('write'); await finish(xml, second); if (empty.length) toast(`No music was found on page ${empty.join(', ')}.`, 5000);
    } catch (e) {
      if (e.message === 'stopped') return;
      console.error(e); box.hidden = false; msg.textContent = e.message === 'no-music' || e.message === 'no-notes' ? 'No printed music was found. Is the page the right way up, sharp and evenly lit?' : `Something went wrong while reading. Try again, or try one page at a time. (${String(e.message).slice(0, 160)})`; track.style.width = 0;
    } finally { try { localStorage.removeItem('smt.reading'); } catch { /* blocked */ } busy = false; onProgress = () => {}; lock?.release?.().catch(() => {}); draw(); }
  }

  async function finish(xml, second) {
    const doc = parseXml(xml), take = takeInfo(doc); tidy(doc);
    const score = new Score(doc), info = take(); repair(score);
    const others = []; for (const s of second) try { others.push({ page: s.page, score: new Score(parseXml(s.xml)) }); } catch { /* leave it out */ }
    const doubts = findDoubts(score, info, others).map(d => {
      const o = { ids: score.part.notes.filter(n => n.m === d.m).map(n => n.id), notes: d.notes, reasons: d.reasons.map(({ why, text }) => ({ why, text })) };
      const x = d.other; if (x && x.same < .999 && x.score.part.staves === score.part.staves && x.score.measures[x.m].length === x.score.measures[x.m].nominal) o.alt = { xml: new XMLSerializer().serializeToString(x.score.measures[x.m].els[x.score.partIndex]), D: x.score.D };
      return o;
    });
    const plain = Object.fromEntries([...info].map(([k, v]) => [k, { page: v.page, x: v.x, y: v.y }])), blobs = pages.map(p => p.blob);
    const title = $('scanTitle').value.trim() || 'Scanned music';
    const here = !$('scan').hidden;                          // gone off to do something else? then don't interrupt
    await app.addPiece(doc, { title, doubts, info: plain, pages: blobs, open: here });
    pages = []; $('scanTitle').value = ''; $('scanProgress').hidden = true;
    if (!here) toast(`“${title}” has been read. It’s in your music.`, 6000); else toast(doubts.length ? `Read ${score.measures.length} measures. ${doubts.length} ${doubts.length > 1 ? 'are' : 'is'} worth a look.` : `Read ${score.measures.length} measures, with nothing doubtful.`, 5000);
  }
  // the reader's own labels aren't the piece's
  function tidy(doc) { doc.querySelectorAll('work, defaults, midi-instrument, score-instrument').forEach(e => e.remove()); doc.querySelectorAll('staff-details').forEach(e => e.remove()); }

  const pick = (capture) => { const f = $('file'); f.accept = 'image/*,.pdf,application/pdf'; f.multiple = !capture; if (capture) { f.accept = 'image/*'; f.setAttribute('capture', 'environment'); } else f.removeAttribute('capture'); f.value = ''; f.onchange = () => { ui.add([...f.files]); f.removeAttribute('capture'); }; f.click(); };
  $('addPages').onclick = () => pick(false); $('takePhoto').onclick = () => !midiweb ? pick(true) : openCamera({
    onPhoto: f => ui.add([f]),
    onError: e => toast(e.name === 'NotAllowedError' ? 'The camera isn’t allowed. In the iPad’s Settings, find MIDIWeb and turn Camera on.' : 'The camera couldn’t be opened.', 6000),
  }); $('readBtn').onclick = readAll;
  $('stopScan').onclick = () => { worker?.terminate(); worker = null; for (const [, r] of wait.values()) r(new Error('stopped')); wait.clear(); $('scanProgress').hidden = true; };
  // a tablet closes and reopens a page that uses too much memory, without a word: say so
  try { if (localStorage.getItem('smt.reading')) { localStorage.removeItem('smt.reading'); setTimeout(() => toast('The last scan didn’t finish. This device may have run out of memory: close other apps, then try one page at a time.', 9000), 800); } } catch { /* blocked */ }
  ui.readAll = readAll;
  return ui;
}
