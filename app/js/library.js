// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// The pieces you've opened, kept in this browser. Nothing is sent anywhere.
const DB = 'sheet-music-trainer', STORE = 'pieces';
let db = null;
function open() {
  db ??= new Promise((res, rej) => { const r = indexedDB.open(DB, 1); r.onupgradeneeded = () => { r.result.createObjectStore(STORE, { keyPath: 'id' }); r.result.createObjectStore('pages', { keyPath: 'key' }); }; r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
  db.catch(() => { db = null; }); return db;
}
const run = async (store, mode, fn) => { const d = await open(); return new Promise((res, rej) => { const t = d.transaction(store, mode), q = fn(t.objectStore(store)); t.oncomplete = () => res(q?.result); t.onerror = t.onabort = () => rej(t.error); }); };

export const list = async () => (await run(STORE, 'readonly', s => s.getAll())).map(({ xml, ...p }) => p).sort((a, b) => b.opened - a.opened);
export const all = () => run(STORE, 'readonly', s => s.getAll());
export const get = id => run(STORE, 'readonly', s => s.get(id));
export const put = piece => run(STORE, 'readwrite', s => s.put(piece));
export async function remove(id) { await run(STORE, 'readwrite', s => s.delete(id)); const all = await run('pages', 'readonly', s => s.getAllKeys()); for (const k of all) if (k.startsWith(id + '/')) await run('pages', 'readwrite', s => s.delete(k)); }
export const putPage = (id, n, blob) => run('pages', 'readwrite', s => s.put({ key: `${id}/${n}`, blob }));
export const getPage = async (id, n) => (await run('pages', 'readonly', s => s.get(`${id}/${n}`)))?.blob;
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
// ask the browser not to clear this when space runs short
export const keep = () => navigator.storage?.persist?.().catch(() => {});
