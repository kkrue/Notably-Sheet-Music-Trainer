// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Reads pages of printed music, off the main thread. Two readers look at each page:
//   homr     (Python, run by Pyodide; AGPL-3.0, our fork in scanner/) writes the score
//   copista  (JavaScript port of copisteria; Apache-2.0, in js/copista/) is the second opinion
// Both use neural networks run by ONNX Runtime Web, on the graphics chip when there is one.

const HERE = new URL('..', import.meta.url).href;
const MODELS = { segnet: 'segnet.onnx', staff_pieces: 'pieces.onnx', staff_relations: 'relations.onnx', numbers: 'numbers.onnx', encoder: 'encoder.onnx', decoder: 'decoder.onnx' };
const CACHE = 'smt-models-1';
const ON_GPU = new Set(['segnet.onnx', 'encoder.onnx', 'copista-2m-trunk.onnx']);
let ort = null, py = null, api = null, report = () => {}, gpu = false;
const sessions = new Map();

// ONNX Runtime asks for 4 GB of shared memory at once. An iPad has to set all of it aside and refuses, so there we
// ask for less, and for less again if even that is too much. (A page needs less than 512 MB of it.)
let small = false;
const Memory = WebAssembly.Memory;
WebAssembly.Memory = function (want) {
  if (!want?.shared || !(want.maximum > 8192)) return new Memory(want);
  for (const maximum of small ? [16384, 12288, 8192] : [want.maximum, 32768, 24576, 16384, 12288]) try { return new Memory({ ...want, maximum }); } catch (e) { if (!(e instanceof RangeError)) throw e; }    // in pages of 64 KB: 16384 is 1 GB
  throw new Error('This device doesn’t have enough free memory for the music reader.');
};
WebAssembly.Memory.prototype = Memory.prototype;
async function loadOrt(wantGpu) {
  if (ort) return ort;
  gpu = !!(wantGpu && navigator.gpu && await navigator.gpu.requestAdapter().catch(() => null));
  ort = await import(gpu ? '../vendor/ort/ort.webgpu.min.js' : '../vendor/ort/ort.wasm.min.js');
  ort.env.wasm.wasmPaths = HERE + 'vendor/ort/';
  ort.env.wasm.numThreads = self.crossOriginIsolated ? Math.min(8, Math.max(1, (navigator.hardwareConcurrency || 4) - 2)) : 1;
  ort.env.logLevel = 'error';
  return ort;
}

// Files are fetched once and kept by the browser, so scanning works offline after that.
async function fetchKept(url, label) {
  let cache = null; try { cache = await caches.open(CACHE); } catch { /* private window: fetch every time */ }
  const hit = await cache?.match(url); if (hit) return new Uint8Array(await hit.arrayBuffer());
  const r = await fetch(url); if (!r.ok) throw new Error(`Couldn’t fetch ${label} (${r.status}).`);
  const total = +r.headers.get('content-length') || 0, chunks = []; let got = 0;
  for (const rd = r.body.getReader(); ;) { const { done, value } = await rd.read(); if (done) break; chunks.push(value); got += value.length; if (total) report({ stage: 'fetch', label, ratio: got / total }); }
  const bytes = new Uint8Array(got); let at = 0; for (const c of chunks) { bytes.set(c, at); at += c.length; }
  try { await cache?.put(url, new Response(bytes)); } catch { /* no room to keep it */ }
  return bytes;
}

async function session(file) {
  if (sessions.has(file)) return sessions.get(file);
  const p = (async () => {
    const bytes = await fetchKept(HERE + 'scan/models/' + file, 'the music reader');
    const cpu = () => ort.InferenceSession.create(bytes, { executionProviders: ['wasm'] });
    if (!gpu || !ON_GPU.has(file)) return { s: await cpu() };
    try { return { s: await ort.InferenceSession.create(bytes, { executionProviders: ['webgpu', 'wasm'] }), cpu }; } catch { return { s: await cpu() }; }
  })();
  sessions.set(file, p);
  try { return await p; } catch (e) { sessions.delete(file); throw e; }
}
// With little memory, a network that has done its part makes room for the next one
async function letGo(keep) {
  if (!small) return;
  for (const [file, p] of [...sessions]) if (!keep(file)) { sessions.delete(file); try { await (await p).s.release(); } catch { /* it never got going */ } }
}
// Runs on the graphics chip; if that fails (too big a page, driver trouble), carries on without it.
async function run(file, feeds) {
  const h = await session(file);
  try { return await h.s.run(feeds); } catch (e) { if (!h.cpu) throw e; h.s = await h.cpu(); h.cpu = null; return h.s.run(feeds); }
}

const kindOf = d => d instanceof BigInt64Array ? 'int64' : d instanceof Uint8Array ? 'uint8' : d instanceof Int32Array ? 'int32' : 'float32';
self.smtRun = async (name, names, data, dims) => {
  const file = MODELS[Object.keys(MODELS).find(k => name.startsWith(k))];
  if (file === 'segnet.onnx') report({ stage: 'look', step: ++looked });
  if (file === 'encoder.onnx') await letGo(f => f !== 'segnet.onnx');
  const feeds = {}; names.forEach((n, i) => { feeds[n] = new ort.Tensor(kindOf(data[i]), data[i], dims[i]); });
  const out = await run(file, feeds), h = await session(file);
  return h.s.outputNames.map(n => { let { data, type, dims } = out[n]; if (type === 'int64') { data = Float32Array.from(data, Number); type = 'float32'; } return { data, type, dims: [...dims] }; });
};
let looked = 0, staffNo = 0;

// The reader names one symbol after another; each step feeds the last symbol back in, with a
// growing memory of the ones before.
const HEADS = ['out_rhythms', 'out_pitchs', 'out_lifts', 'out_positions', 'out_articulations', 'out_slurs'];
function pick(t) {
  const d = t.data; let b = 0; for (let i = 1; i < d.length; i++) if (d[i] > d[b]) b = i;
  let s = 0; for (let i = 0; i < d.length; i++) s += Math.exp(d[i] - d[b]);
  return [b, 1 / s];
}
self.smtDecode = async (context, dims, max, eos) => {
  report({ stage: 'read', staff: ++staffNo });
  const h = await session('decoder.onnx'), T = ort.Tensor, one = v => new T('int64', BigInt64Array.of(BigInt(v)), [1, 1]);
  const caches = h.s.inputNames.filter(n => n.startsWith('cache_in')), rows = [];
  let mem = caches.map(() => new T('float32', new Float32Array(0), [1, 8, 0, 64]));
  // The memories of the picture itself (0 long before, as long as the picture after) are the same at every step: they are
  // copied out once. Upstream sends one more bit of picture each step, which makes them grow, and 40 MB to copy per note.
  const full = new T('float32', context, dims), none = new T('float32', new Float32Array(0), [1, 0, dims[2]]);
  let fixed = null, wanted;
  let last = [1, 0, 0, 0, 0, 0];
  for (let step = 0; step < max; step++) {
    const feeds = { rhythms: one(last[0]), pitchs: one(last[1]), lifts: one(last[2]), articulations: one(last[4]), slurs: one(last[5]), context: step ? none : full, cache_len: new T('int64', BigInt64Array.of(BigInt(step)), [1]) };
    caches.forEach((n, i) => { feeds[n] = mem[i]; });
    const out = await (fixed ? h.s.run(feeds, wanted) : h.s.run(feeds));
    if (!fixed) { fixed = caches.map(n => out[n.replace('in', 'out')].dims[2] === dims[1]); wanted = h.s.outputNames.filter(n => !fixed[caches.indexOf(n.replace('out', 'in'))]); }
    mem = caches.map((n, i) => step && fixed[i] ? mem[i] : out[n.replace('in', 'out')]);
    const got = HEADS.map(k => pick(out[k])); last = got.map(g => g[0]);
    if (last[0] === eos) break;
    const at = out.attention.data;
    rows.push([...last, at[0], at[1], got[0][1], Math.min(got[1][1], got[2][1])]);
  }
  return rows;
};

async function loadPython() {
  if (api) return api;
  report({ stage: 'start' });
  const { loadPyodide } = await import('../vendor/pyodide/pyodide.js');
  py = await loadPyodide({ indexURL: HERE + 'vendor/pyodide/', stdout: () => {}, stderr: () => {} });
  await py.loadPackage(['numpy', 'opencv-python', 'pillow', 'typing-extensions'], { messageCallback() {}, errorCallback: console.warn });
  py.unpackArchive(await (await fetch(HERE + 'scan/homr.zip', { cache: 'no-cache' })).arrayBuffer(), 'zip', { extractDir: '/home/pyodide/scan' });
  py.runPython('import sys; sys.path.insert(0, "/home/pyodide/scan")');
  api = py.pyimport('smt_scan');
  return api;
}

const TASKS = {
  // { page, pixels (grey), width, height, gpu, second }
  async read(m) {
    small = !!m.small; await loadOrt(m.gpu !== false); await letGo(f => !f.startsWith('copista'));
    const a = await loadPython();
    looked = 0; staffNo = 0;
    const notes = await a.read(m.page, m.pixels, m.width, m.height);
    return { notes, gpu };
  },
  async second(m) {
    await loadOrt(m.gpu !== false);
    const { readPage } = await import('./second-opinion.js?v=0.2.4');
    await letGo(f => f.startsWith('copista')); report({ stage: 'second' });
    return readPage({ data: m.pixels, width: m.width, height: m.height }, { ort, run: (f, x) => run(f, x), fetchKept, base: HERE + 'scan/models/' });
  },
  async write() { return { xml: api.write() }; },
  async clear() { api?.clear(); return {}; },
};
let queue = Promise.resolve();
self.onmessage = ({ data: m }) => {
  queue = queue.then(async () => {
    report = p => self.postMessage({ id: m.id, progress: p });
    try { self.postMessage({ id: m.id, result: await TASKS[m.task](m) }); } catch (e) { console.error(e); self.postMessage({ id: m.id, error: String(e?.message || e) }); }
  });
};
