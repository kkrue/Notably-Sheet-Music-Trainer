import { Score } from '/smt/app/js/score.js'; import { parseXml } from '/smt/app/js/files.js'; import { sampleXml } from '/smt/app/js/samples.js';
for (const n of ['ode', 'minuet']) for (const h of ['both','right']) console.log('SEQ ' + JSON.stringify({ n, h, seq: new Score(parseXml(sampleXml(n))).sequence(h).map(s => [...new Set(s.notes.map(x => x.midi))]) }));
