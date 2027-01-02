// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// The second reader: copista, through a JavaScript port of copisteria (see js/copista/).
import { recognizePage } from './copista/index.js?v=0.2.4';
import { createModels, META_FILE, modelFiles } from './copista/runtime.js?v=0.2.4';

const SIZE = '2m';
let ready = null;
export async function readPage(page, { ort, run, fetchKept, base }) {
  ready ??= (async () => {
    const meta = JSON.parse(new TextDecoder().decode(await fetchKept(base + META_FILE, 'the second reader')));
    const files = modelFiles(SIZE);
    const s = Object.fromEntries(Object.entries(files).map(([k, f]) => [k, { run: x => run(f, x) }]));
    return { models: createModels(ort, s, meta), meta: { ...meta, detector: meta.detectors[SIZE], size: SIZE } };
  })().catch(e => { ready = null; throw e; });
  const { models, meta } = await ready;
  const { musicXml } = await recognizePage(page, models, meta);
  return { xml: musicXml };
}
