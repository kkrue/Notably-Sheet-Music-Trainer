// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Opens music files: MusicXML (.musicxml, .xml), compressed MusicXML (.mxl) and MuseScore (.mscz, .mscx).
import { mscxToMusicXML } from './mscx.js?v=0.2.4';

export const ACCEPT = '.musicxml,.xml,.mxl,.mscz,.mscx,.zip';

export function parseXml(text) {
  const doc = new DOMParser().parseFromString(text.replace(/^\uFEFF/, ''), 'application/xml');
  if (doc.querySelector('parsererror')) throw new Error('This file is damaged, or isn’t a music file.');
  return doc;
}

const isZip = b => b[0] === 0x50 && b[1] === 0x4b && b[2] === 3 && b[3] === 4;
function decode(bytes) {
  if (bytes[0] === 0xff && bytes[1] === 0xfe) return new TextDecoder('utf-16le').decode(bytes);
  if (bytes[0] === 0xfe && bytes[1] === 0xff) return new TextDecoder('utf-16be').decode(bytes);
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 100));
  const enc = /encoding=["']([\w-]+)["']/.exec(head)?.[1];
  try { return new TextDecoder(enc || 'utf-8').decode(bytes); } catch { return new TextDecoder().decode(bytes); }
}

// The files inside a zip, unpacked by the browser itself.
export async function unzip(bytes) {
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw new Error('This file is damaged and can’t be opened.');
  const n = v.getUint16(end + 10, true); let p = v.getUint32(end + 16, true);
  const files = new Map();
  for (let i = 0; i < n && v.getUint32(p, true) === 0x02014b50; i++) {
    const method = v.getUint16(p + 10, true), size = v.getUint32(p + 20, true), nameLen = v.getUint16(p + 28, true);
    const skip = v.getUint16(p + 30, true) + v.getUint16(p + 32, true), local = v.getUint32(p + 42, true);
    const name = new TextDecoder().decode(bytes.subarray(p + 46, p + 46 + nameLen));
    const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
    files.set(name, { method, data: bytes.subarray(start, start + size) });
    p += 46 + nameLen + skip;
  }
  return {
    names: [...files.keys()],
    async read(name) {
      const f = files.get(name); if (!f) return null;
      if (f.method === 0) return f.data;
      if (f.method !== 8) throw new Error('This file is packed in a way this app can’t open.');
      const s = new Blob([f.data]).stream().pipeThrough(new DecompressionStream('deflate-raw'));
      return new Uint8Array(await new Response(s).arrayBuffer());
    },
  };
}

// bytes → MusicXML document
export async function openMusic(bytes, name = '') {
  if (isZip(bytes)) {
    const zip = await unzip(bytes);
    const mscx = zip.names.find(n => /\.mscx$/i.test(n) && !/^(Excerpts|__MACOSX)\//i.test(n));
    if (mscx) return parseXml(mscxToMusicXML(parseXml(decode(await zip.read(mscx)))));
    let inner = null;
    const box = await zip.read('META-INF/container.xml');
    if (box) inner = parseXml(decode(box)).querySelector('rootfile')?.getAttribute('full-path');
    if (!inner || !zip.names.includes(inner)) inner = zip.names.find(n => /\.(musicxml|xml)$/i.test(n) && !/^(META-INF|__MACOSX)\//.test(n));
    if (!inner) throw new Error('There’s no music inside this file.');
    return checkXml(parseXml(decode(await zip.read(inner))));
  }
  const head = new TextDecoder('latin1').decode(bytes.subarray(0, 8));
  if (head.startsWith('MThd')) throw new Error('This is a MIDI file. It has the notes but not the written music, so it can’t be shown as sheet music.');
  const doc = parseXml(decode(bytes));
  return doc.documentElement.tagName === 'museScore' ? parseXml(mscxToMusicXML(doc)) : checkXml(doc);
}
function checkXml(doc) {
  const t = doc.documentElement.tagName;
  if (t === 'score-partwise') return doc;
  if (t === 'score-timewise') return timewiseToPartwise(doc);
  throw new Error('This isn’t a MusicXML or MuseScore file.');
}
function timewiseToPartwise(doc) {
  const root = doc.documentElement, out = document.implementation.createDocument(null, 'score-partwise');
  for (const c of [...root.children]) if (c.tagName !== 'measure') out.documentElement.append(out.importNode(c, true));
  const parts = new Map();
  for (const m of [...root.children].filter(c => c.tagName === 'measure')) for (const p of m.children) {
    const id = p.getAttribute('id');
    if (!parts.has(id)) { const e = out.createElement('part'); e.setAttribute('id', id); parts.set(id, e); out.documentElement.append(e); }
    const me = out.createElement('measure'); for (const a of m.attributes) me.setAttribute(a.name, a.value);
    for (const c of p.children) me.append(out.importNode(c, true));
    parts.get(id).append(me);
  }
  return out;
}
export const toXmlText = doc => {
  const s = new XMLSerializer().serializeToString(doc);
  return s.startsWith('<?xml') ? s : '<?xml version="1.0" encoding="UTF-8"?>\n' + s;
};
