// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// All your music in one file: an ordinary zip with a MusicXML file for each piece, so any music program
// can use it, plus a list of what only this app knows (your place, speed, weak spots, scanned pages).
import { unzip, parseXml } from './files.js?v=0.2.4';
import * as library from './library.js?v=0.2.4';

const LIST = 'sheet-music-trainer.json';
const KEPT = ['title', 'composer', 'measures', 'added', 'opened', 'pos', 'place', 'bpm', 'weak', 'areas', 'doubts', 'info', 'part'];

const TABLE = Uint32Array.from({ length: 256 }, (_, n) => { for (let k = 0; k < 8; k++) n = n & 1 ? 0xedb88320 ^ (n >>> 1) : n >>> 1; return n >>> 0; });
const crc = b => { let c = 0xffffffff; for (let i = 0; i < b.length; i++) c = TABLE[(c ^ b[i]) & 255] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
async function squeeze(b) { try { return new Uint8Array(await new Response(new Blob([b]).stream().pipeThrough(new CompressionStream('deflate-raw'))).arrayBuffer()); } catch { return null; } }

// files: [{ name, bytes, plain }]   (plain: already compressed, such as a picture)
export async function zip(files) {
  const out = [], dir = []; let at = 0; const d = new Date();
  const time = d.getHours() << 11 | d.getMinutes() << 5 | d.getSeconds() >> 1, date = d.getFullYear() - 1980 << 9 | d.getMonth() + 1 << 5 | d.getDate();
  for (const { name, bytes, plain } of files) {
    const n = new TextEncoder().encode(name), small = plain ? null : await squeeze(bytes), data = small && small.length < bytes.length ? small : bytes;
    const v = new DataView(new ArrayBuffer(26)); // the part both headers share
    v.setUint16(0, 20, true); v.setUint16(2, 0x800, true); v.setUint16(4, data === bytes ? 0 : 8, true); v.setUint16(6, time, true); v.setUint16(8, date, true);
    v.setUint32(10, crc(bytes), true); v.setUint32(14, data.length, true); v.setUint32(18, bytes.length, true); v.setUint16(22, n.length, true);
    const shared = new Uint8Array(v.buffer), tail = new DataView(new ArrayBuffer(14)); tail.setUint32(10, at, true);
    out.push(Uint8Array.of(0x50, 0x4b, 3, 4), shared, n, data); dir.push(Uint8Array.of(0x50, 0x4b, 1, 2, 20, 0), shared, new Uint8Array(tail.buffer), n);
    at += 30 + n.length + data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0), e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true); e.setUint16(8, files.length, true); e.setUint16(10, files.length, true); e.setUint32(12, size, true); e.setUint32(16, at, true);
  return new Blob([...out, ...dir, e.buffer], { type: 'application/zip' });
}

export async function saveAll(version) {
  const all = (await library.all()).sort((a, b) => b.opened - a.opened), files = [], list = [], used = new Set();
  for (const p of all) {
    const base = (p.title || 'Untitled').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').replace(/^[. ]+/, '').trim().slice(0, 80) || 'Untitled';
    let name = base; for (let i = 2; used.has(name.toLowerCase()); i++) name = `${base} ${i}`; used.add(name.toLowerCase());
    const entry = { file: name + '.musicxml', id: p.id, pages: [] }; for (const k of KEPT) if (p[k] != null) entry[k] = p[k];
    files.push({ name: entry.file, bytes: new TextEncoder().encode(p.xml) });
    for (let i = 1; i <= (p.pages || 0); i++) { const b = await library.getPage(p.id, i); if (!b) continue; const file = `Scanned pages/${name} ${i}.${b.type === 'image/png' ? 'png' : b.type === 'image/webp' ? 'webp' : 'jpg'}`; files.push({ name: file, bytes: new Uint8Array(await b.arrayBuffer()), plain: true }); entry.pages.push({ n: i, file, type: b.type }); }
    list.push(entry);
  }
  files.push({ name: LIST, bytes: new TextEncoder().encode(JSON.stringify({ app: 'sheet-music-trainer', version, saved: new Date().toISOString(), pieces: list }, null, 1)) });
  return { blob: await zip(files), count: all.length };
}

// The zip's contents if it's one of ours, or null
export async function openBackup(bytes) {
  if (bytes[0] !== 0x50 || bytes[1] !== 0x4b) return null;
  let z; try { z = await unzip(bytes); } catch { return null; }
  return z.names.includes(LIST) ? z : null;
}
// Puts back what's missing. Nothing already here is replaced: a piece that has changed since comes back beside it.
export async function restore(z) {
  const text = async n => { const b = await z.read(n); return b && new TextDecoder().decode(b); };
  const here = await library.all(), xmls = new Set(here.map(p => p.xml)), ids = new Set(here.map(p => p.id)), done = { added: 0, same: 0, beside: 0, bad: [] };
  for (const e of JSON.parse(await text(LIST)).pieces || []) {
    try {
      const xml = await text(e.file); if (!xml) throw new Error('missing');
      if (xmls.has(xml)) { done.same++; continue; }
      parseXml(xml);
      const p = { xml }; for (const k of KEPT) if (e[k] != null) p[k] = e[k];
      p.title = String(p.title || 'Untitled'); p.added ||= Date.now(); p.opened ||= Date.now();
      const changed = ids.has(e.id); p.id = changed || typeof e.id !== 'string' || !/^\w+$/.test(e.id) ? library.newId() : e.id; if (changed) { p.title += ' (from the backup)'; done.beside++; }
      const pages = []; for (const g of e.pages || []) { const b = await z.read(g.file); if (b) pages.push([g.n, new Blob([b], { type: g.type || 'image/jpeg' })]); }
      if (pages.length) p.pages = Math.max(...pages.map(([n]) => n));
      await library.put(p); for (const [n, b] of pages) await library.putPage(p.id, n, b);
      xmls.add(xml); ids.add(p.id); done.added++;
    } catch (x) { if (x?.name === 'QuotaExceededError') throw new Error('This browser has run out of room for more music.'); console.warn(x); done.bad.push(e.title || e.file); }
  }
  if (done.added) library.keep();
  return done;
}
