import { openMusic } from '/smt/app/js/files.js';
import { Score } from '/smt/app/js/score.js';
import { Follower } from '/smt/app/js/follow.js';
import { chordNames } from '/smt/app/js/chords.js';
const get = async u => new Uint8Array(await (await fetch(u)).arrayBuffer());
const load = async u => new Score(await openMusic(await get(u), u));
const mine = await load('/bench/jesu.mscz'), theirs = await load('/conv/jesu.musicxml');
const sig = s => s.part.notes.filter(n => !n.rest).map(n => [n.m, Math.round(n.t / s.D * 1000), n.midi, Math.round(n.dur / s.D * 1000), n.staff, n.step + n.alter, n.held].join()).sort();
const a = sig(mine), b = sig(theirs), B = new Set(b), A = new Set(a);
console.log('Bach: mine', a.length, 'reference', b.length, 'only mine', a.filter(x => !B.has(x)).slice(0, 8), 'only ref', b.filter(x => !A.has(x)).slice(0, 8));
console.log('order equal', JSON.stringify(mine.order) === JSON.stringify(theirs.order), mine.order.map(o => o.m + 1).join(' '));
console.log('bad measures', mine.measures.filter(m => m.length !== m.nominal).map(m => m.number + ':' + m.length / mine.D));
console.log(mine.title, '|', mine.composer);
const c = chordNames(mine); console.log('chords', c.length, c.slice(0, 40).map(x => `${x.m + 1}.${x.t / mine.D}:${x.name}`).join(' '));
const nc = await load('/bench/nc.mscz');
console.log(nc.title, nc.composer, 'notes', nc.part.notes.filter(n => !n.rest).length, 'measures', nc.measures.length, 'bad', nc.measures.filter(m => m.length !== m.nominal).map(m => m.number), 'key', nc.measures[0].key, 'loose ties', nc.part.notes.filter(n => n.looseTie).length, nc.part.staves);
// follower: play the whole Bach perfectly, with wrong notes thrown in
const f = new Follower(); f.setSequence(mine.sequence('both')); let n = 0;
while (!f.done && n++ < 9999) { const w = [...f.expected]; f.noteOn(30, n * 1000); for (const m of w) f.noteOn(m, n * 1000); }
console.log('followed to the end', f.done, 'steps', f.seq.length, 'plays', n);
