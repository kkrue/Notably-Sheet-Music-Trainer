// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Ties the pieces together: the list of music, playing along, listening, and settings.
// Editing lives in edit-ui.js and scanning in scan-ui.js.
import { h, $, toast } from './ui.js?v=0.2.4';
import { ACCEPT, openMusic, parseXml, toXmlText } from './files.js?v=0.2.4';
import { Score, straight } from './score.js?v=0.2.4';
import { Follower } from './follow.js?v=0.2.4';
import { View } from './view.js?v=0.2.4';
import { Editor } from './edit.js?v=0.2.4';
import { dropRepeatedClefs } from './repair.js?v=0.2.4';
import { createEditUI } from './edit-ui.js?v=0.2.4';
import { createScanUI } from './scan-ui.js?v=0.2.4';
import { createInput } from './input.js?v=0.2.4';
import { createPiano } from './piano.js?v=0.2.4';
import * as audio from './audio.js?v=0.2.4';
import * as library from './library.js?v=0.2.4';
import { createMetronome } from './metronome.js?v=0.2.4';
import { browser, midiHelp, short as midiShort } from './midi-help.js?v=0.2.4';
import { createMidiLog, keyName } from './midi-log.js?v=0.2.4';
import { TimedRun, WEAK, VERY, weakest } from './timed.js?v=0.2.4';
import { openBackup, restore, saveAll } from './backup.js?v=0.2.4';
import { createAreas } from './areas.js?v=0.2.4';
import { samples, sampleXml } from './samples.js?v=0.2.4';

// ---------- Settings, kept between visits ----------
const KEY = 'smt.settings.v1';
const DEFAULTS = { source: null, mode: 'pause', weak: true, dev: false, oldSound: false, score: false, clearTop: false, hand: 'both', names: 'none', chords: false, chordStaff: true, keys: false, zoom: 1, last: null, samples: {}, repeats: true, otherHand: false, leniency: 'normal', sensitivity: 'normal' };
const set = { ...DEFAULTS, ...(() => { try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; } })() };
if (typeof set.names === 'boolean') set.names = set.names ? 'both' : 'none';            // version 1.0 had a checkbox
delete set.hide; delete set.speed;
const saveSettings = () => { try { localStorage.setItem(KEY, JSON.stringify(set)); } catch { /* private window */ } };

const app = { score: null, piece: null, editor: null, editing: false, set };
let run = null, loop = null, listening = null, mic = null, micJob = 0, pending = null, saveTimer = 0, hand = set.hand, atTop = false;

const view = new View($('score'), { onTap: onTap });
view.topSpace = () => { const t = $('tools'); return getComputedStyle(t).position === 'sticky' ? t.offsetHeight + (parseFloat(getComputedStyle(t).top) || 0) : 0; };
if (browser === 'ios') document.documentElement.classList.add('ios');
view.bottomSpace = () => $('dock').offsetHeight;
view.fitSpace = () => app.editing ? null : innerHeight - ($('score').getBoundingClientRect().top + scrollY) - $('dock').offsetHeight - 40;
const follow = new Follower({ onChange: onFollow, onEnd: () => { say('That’s the end. Well played! Play the first note to go again.'); } });
follow.leniency = set.leniency; audio.setOldSound(set.dev && set.oldSound);
app.view = view; app.follow = follow;

let unfinished = null;                                   // editing that was interrupted by a look at the music list
const show = id => {
  if (id !== 'player') keepTitle(); flushSave();
  for (const x of ['home', 'scan', 'player']) $(x).hidden = x !== id;
  set.atHome = id !== 'player'; saveSettings();
  if (id !== 'player') { stopMic(); metronome.stop(); $('ckMetro').checked = false; }
  document.body.dataset.page = id; closeMore(); if (id !== 'player') { stopRun(); stopListening(); document.title = 'Notably Sheet Music Trainer'; }
  if (id !== 'player' && app.editing) unfinished = editUI.leave();
};
app.show = show;

// ---------- Your music ----------
async function home() {
  show('home'); window.scrollTo(0, 0);
  let mine = []; try { mine = await library.list(); } catch { /* storage blocked: pieces last for this visit only */ }
  backButton(mine); $('mine').hidden = !mine.length;
  $('pieces').replaceChildren(...mine.map(p => h('li', {},
    h('button', { class: 'go', type: 'button', onclick: () => openPiece(p.id) }, h('b', {}, p.title || 'Untitled'), h('span', {}, [p.composer, p.doubts?.length ? `${p.doubts.length} measure${p.doubts.length > 1 ? 's' : ''} to check` : '', p.place ? `at measure ${p.place}` : ''].filter(Boolean).join(' · ') || `${p.measures} measures`)),
    h('button', { class: 'del', type: 'button', title: 'Remove from this list', 'aria-label': `Remove ${p.title}`, onclick: () => removePiece(p) }, '×'))));
  $('samples').replaceChildren(...samples.map(s => h('li', {}, h('button', { class: 'go', type: 'button', onclick: () => openSample(s.id) }, h('b', {}, s.title), h('span', {}, [s.composer, set.samples[s.id]?.place ? `at measure ${set.samples[s.id].place}` : s.level].join(' · '))))));
}
// The way back to the piece you were practicing
function backButton(mine) {
  const l = set.last, here = app.piece && app.score, p = here ? app.piece : l?.id ? mine.find(p => p.id === l.id) : l?.sample ? samples.find(s => s.id === l.sample) : null;
  $('backBtn').hidden = !p; if (!p) return;
  const place = here ? app.piece.place : p.place || set.samples[l.sample]?.place;
  $('backBtn').replaceChildren(h('b', {}, `← Back to ${here ? $('pieceTitle').textContent : p.title || 'Untitled'}`), ' ', place && h('span', {}, `at measure ${place}`) || '');
  $('backBtn').onclick = here ? back : lastPiece;
}
// Everything is still as it was: your place, the practice area, the marks
async function back() {
  show('player'); rememberPlace(); if (innerWidth !== wide) { wide = innerWidth; tall = innerHeight; await redraw({ keepScroll: true }); }
  if (set.source && !(set.source === 'midi' && input.status.state === 'denied')) useSource(set.source, true); showInput(); if (set.source) checkHow(); else if (!$('dlg').open) askHow();
  buildPiano(); view.shownSys = null; showStep(); if (unfinished) { const was = unfinished; unfinished = null; editUI.resume(was); }
}
async function removePiece(p) {
  if (!confirm(`Remove “${p.title || 'Untitled'}” from this browser? The file you opened isn’t touched, but changes you made here are lost unless you saved a copy.`)) return;
  clearTimeout(rememberPlace.t); if (pending?.piece.id === p.id) { clearTimeout(saveTimer); pending = null; } if (app.piece?.id === p.id) app.piece = null; if (set.last?.id === p.id) { set.last = null; saveSettings(); }
  await library.remove(p.id); home();
}
const isPicture = f => /^image\/|pdf$/i.test(f.type) || /\.(pdf|png|jpe?g|heic|webp|tiff?)$/i.test(f.name);
const nameFor = f => f.name.replace(/\.[^.]+$/, '').replace(/[_]+/g, ' ');
const count = (n, one, many = one + 's') => `${n} ${n === 1 ? one : many}`;
async function openFile(file) {
  if (isPicture(file)) { show('scan'); scanUI.add([file]); return; }
  try {
    const bytes = new Uint8Array(await file.arrayBuffer()), backup = await openBackup(bytes);
    if (backup) { flushSave(); toast('Putting your music back…', 60000); report(await restore(backup)); return; }
    await addPiece(await openMusic(bytes, file.name), { title: nameFor(file) });
  } catch (e) { console.error(e); toast(e.message || 'That file couldn’t be opened.', 5000); }
}
// Several at once go into the list, and none is opened. Ones that are already there aren't added twice.
async function openFiles(files) {
  files = files.filter(f => !/^\./.test(f.name)); if (!files.length) return toast('There’s no music in there.');
  if (files.length === 1) return openFile(files[0]);
  const pictures = files.filter(isPicture), music = files.filter(f => !isPicture(f)), done = { added: 0, same: 0, beside: 0, bad: [] };
  if (music.length) {
    flushSave(); let have = new Set(); try { have = new Set((await library.all()).map(p => p.xml)); } catch { /* storage blocked */ }
    for (const [i, f] of music.entries()) {
      toast(`Adding ${i + 1} of ${music.length}…`, 60000);
      try {
        const bytes = new Uint8Array(await f.arrayBuffer()), backup = await openBackup(bytes);
        if (backup) { const r = await restore(backup); for (const k of ['added', 'same', 'beside']) done[k] += r[k]; done.bad.push(...r.bad); have = new Set((await library.all()).map(p => p.xml)); continue; }
        if (await addPiece(await openMusic(bytes, f.name), { title: nameFor(f), open: false, have })) done.added++; else done.same++;
      } catch (e) { console.warn(f.name, e); done.bad.push(f.name); }
    }
    report(done);
  }
  if (pictures.length) { show('scan'); scanUI.add(pictures); }
}
function report({ added, same, beside, bad }) {
  home();
  const t = [added ? `Added ${count(added, 'piece')}.` : same ? 'All of that is already here.' : 'Nothing was added.', added && same ? `${count(same, 'was', 'were')} already here.` : '', beside ? `${count(beside, 'piece')} had changed since the backup, so you have both.` : ''].filter(Boolean).join(' ');
  toast(t, bad.length ? 2600 : beside ? 6000 : 3500);
  if (bad.length) dialog(h('h2', {}, `${count(bad.length, 'file')} couldn’t be opened`), h('p', {}, t), h('ul', {}, bad.map(b => h('li', {}, b))));
}
async function saveAllMusic() {
  try {
    flushSave(); if (app.piece?.id) await library.put(app.piece);
    const { blob, count: n } = await saveAll('0.2.4'), d = new Date(), day = [d.getFullYear(), d.getMonth() + 1, d.getDate()].map(x => String(x).padStart(2, '0')).join('-');
    if (await saveFile(blob, `My sheet music ${day}.zip`) !== false) toast(`${count(n, 'piece')} in one file. Open it here or on another device to put them back.`, 5000);
  } catch (e) { console.error(e); toast('Your music couldn’t be saved: ' + (e.message || e), 6000); }
}
// Files dropped on the page, looking inside folders for music
async function dropped(dt) {
  const entries = [...dt.items || []].map(i => i.webkitGetAsEntry?.()).filter(Boolean), plain = [...dt.files]; if (!entries.some(e => e.isDirectory)) return plain;
  const out = [], look = async (e, inside) => {
    if (e.isFile) { if (!inside || /\.(musicxml|xml|mxl|mscz|mscx)$/i.test(e.name)) out.push(await new Promise((y, n) => e.file(y, n))); return; }
    if (/^\./.test(e.name)) return;
    const r = e.createReader(); for (;;) { const some = await new Promise((y, n) => r.readEntries(y, n)); if (!some.length) break; for (const x of some) await look(x, true); }
  };
  for (const e of entries) await look(e, false); return out;
}
// A new piece in the list, then open it
async function addPiece(doc, { title = '', doubts = null, info = null, pages = null, open = true, have = null } = {}) {
  const score = new Score(doc);
  if (!doc.querySelector('beam')) new Editor(score).beamAll();
  if (!score.parts.length || !score.byId.size) throw new Error('There are no notes in this file.');
  if (!score.title && title) new Editor(score).title(title, null);
  const piece = { id: library.newId(), title: score.title || title || 'Untitled', composer: score.composer, xml: toXmlText(score.doc), measures: score.measures.length, added: Date.now(), opened: Date.now(), pos: 0 };
  if (have) { if (have.has(piece.xml)) return null; have.add(piece.xml); }
  if (doubts) piece.doubts = doubts; if (info) piece.info = info; if (pages) piece.pages = pages.length;
  try { await library.put(piece); if (pages) for (const [i, b] of pages.entries()) await library.putPage(piece.id, i + 1, b); library.keep(); } catch (e) { console.warn(e); toast('This browser won’t keep your music (private window?). Save a copy before you close it.', 6000); }
  if (open) await showPiece(piece, pages, true); else if (!$('home').hidden && !have) home();
  return piece;
}
app.addPiece = addPiece;
async function openPiece(id, pos = null, speed) { const p = await library.get(id).catch(() => null); if (!p) return home(); if (pos != null) p.pos = pos; if (speed !== undefined) p.bpm = speed; p.opened = Date.now(); library.put(p).catch(() => {}); showPiece(p); }
async function openSample(id) { await showPiece({ id: null, sample: id, title: '', xml: sampleXml(id), pos: set.samples[id]?.pos || 0, bpm: set.samples[id]?.bpm, weak: set.samples[id]?.weak, areas: set.samples[id]?.areas }); }
// Back to the piece that was open when the page was last closed
const resume = () => set.atHome ? home() : lastPiece();
function lastPiece() { const l = set.last; if (l?.id) return openPiece(l.id, l.pos, l.bpm); if (l?.sample && samples.some(s => s.id === l.sample)) return openSample(l.sample); return home(); }

let showing = 0;
async function showPiece(piece, pages = null, fresh = false) {
  const job = ++showing; unfinished = null; lastRun = null; showScore(); show('player'); stopRun(); stopListening(); weakButton(); loop = active = null; follow.loop = null; view.marks = new Map(); view.range = null; view.areas.set([], null, true);
  if (app.editing) editUI.toggle(false);
  $('score').replaceChildren(h('p', { class: 'busy-note' }, 'Getting your music ready…'));
  try {
    app.piece = piece; app.pageBlobs = pages; app.score = new Score(parseXml(piece.xml)); if (piece.info) dropRepeatedClefs(app.score); app.editor = new Editor(app.score);
    if (piece.part != null) app.score.partIndex = piece.part;
    names(); setHand(app.score.twoHands ? set.hand : 'both', false);
    checkButton(); showBpm(); weakButton();
    $('hands').hidden = !app.score.twoHands;
    view.score = null; await redraw(); if (job !== showing) return;
    audio.loadPiano(); window.scrollTo(0, 0); view.shownSys = null;
    follow.setSequence(sequence(), Math.min(piece.pos || 0, Math.max(0, sequence().length - 1))); if (!piece.pos) toTop(); buildPiano();
    if (set.source && !(set.source === 'midi' && input.status.state === 'denied')) useSource(set.source, true); showInput();
    if (set.source) checkHow(); else if (!$('dlg').open) askHow();
    if (fresh && piece.doubts?.length) editUI.review();
  } catch (e) { console.error(e); toast(e.message || 'This music couldn’t be shown.', 6000); app.piece = null; set.last = null; home(); }
}
function names(over = false) {
  $('pieceTitle').textContent = app.score.title || app.piece.title || 'Untitled'; $('pieceBy').textContent = app.score.composer;
  for (const [i, v] of [['editTitle', app.score.title || app.piece.title], ['editBy', app.score.composer]]) if (over || document.activeElement !== $(i)) $(i).value = v || '';
  document.title = `${app.score.title || 'Untitled'} – Notably Sheet Music Trainer`;
}
app.names = names;

// Saved as you go. A starter piece joins your music once you change it.
// The piece and score are remembered at the time of the change, and saved at once if you go elsewhere.
app.changed = () => { if (!app.piece) return; pending = { piece: app.piece, score: app.score }; clearTimeout(saveTimer); saveTimer = setTimeout(flushSave, 300); };
function flushSave(closing) {
  if (!pending) return; const { piece: p, score } = pending; pending = null; clearTimeout(saveTimer);
  if (!p.id) { p.id = library.newId(); p.added = Date.now(); }
  Object.assign(p, { xml: toXmlText(score.doc), title: score.title || p.title, composer: score.composer, measures: score.measures.length, opened: Date.now() });
  // the database may not finish if the page is closing, so a copy waits where writing is instant
  if (closing === true) try { localStorage.setItem('smt.rescue', JSON.stringify(p)); } catch { /* too big: the database will have to do */ }
  library.put(p).then(() => { try { localStorage.removeItem('smt.rescue'); } catch { /* blocked */ } }).catch(e => { console.warn(e); toast('This change couldn’t be kept in the browser. Save a copy to be safe.', 5000); });
}
addEventListener('pagehide', () => flushSave(true)); document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(true); });
async function rescue() { try { const r = localStorage.getItem('smt.rescue'); if (r) { await library.put(JSON.parse(r)); localStorage.removeItem('smt.rescue'); } } catch (e) { console.warn(e); } }
function checkButton() { const n = app.piece?.doubts?.length || 0, b = $('checkBtn'); b.hidden = !n || app.editing; b.textContent = `Check ${n} measure${n === 1 ? '' : 's'}`; b.title = 'Measures the scan wasn’t sure of'; }
app.checkButton = checkButton;
function rememberPlace() {
  const p = app.piece; if (!p) return;
  p.pos = follow.done ? 0 : follow.pos; p.place = !follow.done && follow.pos ? app.score.measures[follow.step.m].number : null;
  if (!$('player').hidden) set.last = p.id ? { id: p.id, pos: p.pos, bpm: p.bpm ?? null } : { sample: p.sample };
  if (!p.id) set.samples[p.sample] = { pos: p.pos, place: p.place, bpm: p.bpm, weak: p.weak, areas: p.areas };
  saveSettings(); if (!p.id) return;
  clearTimeout(rememberPlace.t); rememberPlace.t = setTimeout(() => library.put(p).catch(() => {}), 1500);
}

// ---------- Drawing and playing along ----------
const sequence = () => app.score.sequence(hand, set.repeats);
async function redraw(opts) {
  view.zoom = set.zoom; view.names = set.names; view.chords = set.chords; view.byStaff = set.chordStaff;
  if (!await view.draw(app.score, opts)) return;
  // only where it makes a difference: two staves, and no chord names already in the file
  $('ckChordStaff').disabled = !set.chords || !!view.host.querySelector('g.harm'); $('chordStaffRow').hidden = !(app.score.part.staves > 1);
  paintMarks(); if (app.editing) editUI.refresh(); else showStep(false);
}
app.redraw = redraw;
// after an edit or a new choice of hand: same music position, new list of steps
function resequence() {
  stopRun();
  const start = atTop || !follow.pos, at = follow.step?.at ?? 0, pass = follow.step?.pass ?? 1, seq = sequence();
  let i = seq.findIndex(s => s.pass === pass && s.at >= at); if (i < 0) i = seq.findIndex(s => s.at >= at); if (i < 0) i = 0;
  followAreas(); if (active) setLoop([active.a, active.b]); if (!loop) active = null;
  if (follow.loop && (i < follow.loop[0] || i > follow.loop[1])) i = follow.loop[0];
  follow.setSequence(seq, i); if (start && !i) toTop();
}
app.resequence = resequence;
function setHand(v, save = true) {
  hand = v; if (save) { set.hand = v; saveSettings(); }
  for (const b of $('hands').children) b.setAttribute('aria-checked', b.dataset.v === v);
}

function showStep(scroll = true) {
  if (app.editing || listening) return;
  view.show(follow.step, { scroll });
  if (follow.step) for (const n of follow.step.notes) if (follow.hit.has(n.midi)) { view.tag(n.id, 'now', false); view.tag(n.id, 'hit', true); }
  paintKeys();
}
// From the top, the marker waits on the first note you play. When that comes in later than the first measure,
// Hear it and Start still begin at the first measure and run through the rests.
const order = () => set.repeats ? app.score.order : straight(app.score.measures), firstMeasure = () => order()[0]?.m ?? 0;
function toTop() { atTop = !follow.pos && !follow.loop && !!follow.step && follow.step.m !== firstMeasure(); if (atTop) { showStep(); status(); } }
// The rests before a step: when each measure begins, and how long it all lasts (ms)
function leadIn(step, ms) {
  let clock = 0, t = 0; const measures = [];
  for (const o of order()) { const M = app.score.measures[o.m]; measures.push({ m: o.m, t }); if (clock + M.length > step.clock) return { measures, ms: t + (step.clock - clock) * ms(M.start) }; t += M.length * ms(M.start); clock += M.length; }
  return { measures: [], ms: 0 };
}
const showRest = m => { view.show(follow.step, { lead: m }); $('where').textContent = `Measure ${app.score.measures[m].number}`; };
const startBeat = m => { const M = app.score.measures[m]; return (M.implicit || m === 0) && M.length < M.nominal ? (M.nominal - M.length) / app.score.beatOf(m) : 0; };
function onFollow(kind, finished) {
  if (kind === 'advance' || kind === 'move') atTop = false;
  if (kind === 'again') return;
  if (kind === 'advance' && finished) { if (set.otherHand && hand !== 'both') playOther(finished); const b = beatAt(finished); if (Math.abs(b - Math.round(b)) < .01) metronome.follow(performance.now(), Math.round(b)); }
  showStep(); status(); rememberPlace();
}
function status() {
  if (run) return; const s = follow.step; if (!s) { $('where').textContent = ''; if (!follow.seq.length) say(hand === 'both' ? 'There are no notes to play in this piece.' : `There’s nothing on the ${hand === 'right' ? 'top' : 'bottom'} staff. Try the other one.`); return; }
  const many = new Set(s.notes.map(n => n.midi)).size;
  if (atTop && !listening && set.mode !== 'wait') say(`You come in at measure ${app.score.measures[s.m].number}. Press Start to be counted in from the top.`);
  else if (!listening && set.mode === 'pause') say(`Play the blue ${many > 1 ? 'notes' : 'note'} or press Start. If you miss one, the beat waits for you.`);
  else if (!listening && set.mode !== 'wait') say(`Play the blue ${many > 1 ? 'notes' : 'note'} to begin, or press Start to be counted in.`);
  else if (!listening) say(`Play the blue ${many > 1 ? 'notes together' : 'note'}. I’ll wait.`);
  $('where').textContent = `Measure ${app.score.measures[s.m].number}`;
}
const say = t => { if ($('say').textContent !== t) $('say').textContent = t; };
app.say = say; app.status = status;

// A score only means something if you play straight through, so while it's on, touching the music doesn't move you
const scoring = () => set.score && set.mode !== 'wait';
function onTap(hit) {
  if (app.editing) return editUI.tap(hit);
  if (scoring()) { if (!run) toast('Score is on, so tapping doesn’t move you. Turn it off to jump around.', 3000); return; }
  if (listening) stopListening(); stopRun();
  const n = hit.note?.midi != null ? hit.note : hit.near;
  let i = n ? follow.indexOf(s => s.at === n.at) : -1;
  if (i < 0) i = follow.indexOf(s => s.m === hit.m && (!n || s.at >= n.at));
  if (i < 0) i = follow.indexOf(s => s.m >= hit.m);
  if (i >= 0) { if (follow.loop && (i < follow.loop[0] || i > follow.loop[1])) { active = null; setLoop(null); weakButton(); } follow.goTo(i); }
}

// ---------- The keys ----------
const piano = createPiano($('piano'), { onPress: m => input.press(m), onRelease: m => input.release(m) });
const held = new Set();
const midiLog = createMidiLog(); midiLog.keep(set.dev);
const waiting = () => run ? (run.paused ? 'paused, waiting for ' + [...run.expected].map(keyName).join(' ') : 'playing in time') : follow.step ? `measure ${app.score.measures[follow.step.m].number}, waiting for ${[...follow.expected].map(keyName).join(' ')}` : 'no step';
function buildPiano() {
  if (!set.keys || !app.score) return;
  const ms = app.score.part.notes.filter(n => n.midi != null && (hand === 'both' || app.score.handOf(n) === hand)).map(n => n.midi);
  piano.build(Math.min(60, ...ms), Math.max(72, ...ms), 3); paintKeys();
}
function paintKeys() {
  if ($('piano').hidden) return; const st = {};
  if (!app.editing && !listening) for (const m of follow.step?.notes.map(n => n.midi) || []) st[m] = follow.hit.has(m) ? 'correct' : 'hint';
  for (const m of held) if (st[m] !== 'correct') st[m] = st[m] === 'hint' ? 'correct' : 'held';
  piano.paint(st);
}
const input = createInput({
  onNoteOn(m, src, t) {
    held.add(m); if (src === 'midi') midiLog.add(`  down ${keyName(m)}`);
    if (src === 'screen' || src === 'computer') audio.noteOn(m);
    if (!$('player').hidden) { if (listening) { /* it's playing to you */ } else if (app.editing) editUI.played(m); else { const r = playNote(m, t, src); if (src === 'midi') midiLog.add(`  -> ${r ?? ''}; ${waiting()}`); } }
    paintKeys();
  },
  onNoteOff(m, src) { held.delete(m); if (src === 'midi') midiLog.add(`  up   ${keyName(m)}`); if (run) run.noteOff(m, src); else if (set.mode === 'wait') follow.noteOff(m, src); if (src === 'screen' || src === 'computer') audio.noteOff(m); paintKeys(); },
  onStatus: showInput,
  trace(kind, x) {
    if (!set.dev) return;
    if (kind === 'data') midiLog.add('received ' + [...x].map(b => b.toString(16).padStart(2, '0')).join(' '));
    if (kind === 'held') midiLog.add(`  ${keyName(x)} ignored: its release never arrived`);
    if (kind === 'devices') midiLog.add('devices: ' + (x.map(d => d.name + (d.active ? '' : ' (off)')).join(', ') || 'none'));
  },
});
input.setBlocked(e => $('player').hidden || app.editing || !set.keys || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && e.target.type !== 'checkbox' || $('dlg').open);

function showInput() {
  const b = $('inputBtn'), t = $('inputText'), s = input.status; let state = 'ask', label = 'How will you play?';
  if (set.source === 'midi') { const d = s.devices.find(d => d.active); state = s.state === 'ok' ? 'ok' : s.state === 'off' ? 'off' : 'bad'; label = s.state === 'ok' ? 'MIDI: ' + d.name : midiShort[s.state] || 'MIDI keyboard'; }
  if (set.source === 'mic') { state = micState === 'listening' ? 'ok' : 'bad'; label = { listening: 'Microphone: on', asking: 'Microphone: asking', denied: 'Microphone: blocked', insecure: 'Microphone: needs https', nomic: 'Microphone: not found', waiting: 'Tap the page to listen' }[micState] || 'Microphone'; if (micPaused) { state = 'off'; label = 'Microphone: off'; } }
  // while playing it's at the bottom, which never scrolls away
  for (const m of document.querySelectorAll('.mic-btn')) { m.hidden = set.source !== 'mic' || !(micPaused || ['listening', 'waiting'].includes(micState)); m.textContent = micPaused ? 'Start listening' : 'Stop listening'; }
  if (set.source === 'screen') { state = 'ok'; label = 'Keys on the screen'; }
  if (set.source === 'midi' && midiShort[s.state] && s.state !== 'asking') label += ' – what to do';
  b.dataset.state = state; t.textContent = label; showInput.more?.();
  if (choosing && state === 'ok') {
    choosing = false; delete $('dlg').dataset.ask; if ($('dlg').open) $('dlg').close();
    const early = $('player').hidden; toast(set.source === 'mic' ? (early ? 'The microphone is ready.' : 'Listening. Go ahead and play.') : `Connected: ${label.replace(/^MIDI: /, '')}.${early ? '' : ' Go ahead and play.'}`, 3500);
    if (early && set.source === 'mic') setTimeout(stopMic);      // it listens again once there's music to play
  }
  const midiNow = set.source === 'midi' ? s.state : '';
  if (midiWas === 'ok' && midiNow === 'nodevice') { clearTimeout(lostTimer); lostTimer = setTimeout(() => { if (set.source === 'midi' && input.status.state === 'nodevice' && !$('player').hidden && !app.editing) { stopRun(); stopListening(); askHow('lost'); } }, 700); }
  midiWas = midiNow;
}
let midiWas = '', lostTimer = 0;
let choosing = false;                                  // the window asking how you play closes by itself once that works
let micState = 'off', micPaused = false;                // paused: the microphone stays off, from piece to piece, until it's asked for again
const showKeys = () => { if (set.keys) return; set.keys = true; $('ckKeys').checked = true; $('piano').hidden = false; buildPiano(); saveSettings(); view.shownSys = null; if (app.score) showStep(); };
async function useSource(src, opening) {
  if (!opening) micPaused = false; set.source = src; saveSettings();
  if (src !== 'midi') input.disableMidi(); if (src !== 'mic') stopMic();
  if (src === 'midi') { showInput(); await input.enableMidi(); }
  if (src === 'screen') showKeys();
  if (src === 'mic' && !mic && !micJob && !micPaused) {
    const job = micJob = Date.now() + Math.random();
    const { startListening, SENSITIVITY } = await import('./listen.js?v=0.2.4');
    const got = await startListening({ keep: set.dev, sensitivity: SENSITIVITY[set.sensitivity], onNoteOn: (m, s, t) => { if (set.source === 'mic' && !app.editing && !listening && !$('player').hidden) playNote(m, t, 'mic'); }, onNoteOff() {},
      expected: () => $('player').hidden || app.editing || listening ? new Set() : run ? run.expected : new Set(follow.step?.notes.map(n => n.midi) || []), next: () => run || set.mode !== 'wait' || set.leniency === 'exact' || $('player').hidden || app.editing || listening ? null : follow.next, onMissed: () => follow.catchUp(), quietUntil: () => audio.soundingUntil(), onState: s => { micState = s; showInput(); } });
    if (micJob !== job) got?.stop(); else { mic = got; micJob = 0; }
  }
  showInput();
}
// Computers download the file. An iPad or iPhone opens its Share menu (AirDrop, Save to Files, Mail…): started from
// the Home Screen, the page has no browser around it, and a download would vanish without a trace.
async function saveFile(blob, name) {
  if (browser === 'ios') try {
    const file = new File([blob], name, { type: blob.type });
    if (navigator.canShare?.({ files: [file] })) return await navigator.share({ files: [file] });
  } catch (e) {
    if (e.name === 'AbortError') return false;
    // the iPad wants a fresh tap if getting the file ready took a while
    if (e.name === 'NotAllowedError') { dialog(h('h2', {}, 'Your file is ready'), h('p', {}, name), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => { $('dlg').close(); saveFile(blob, name); } }, 'Save it'))); return false; }
    console.warn(e);
  }
  const a = h('a', { href: URL.createObjectURL(blob), download: name }); document.body.append(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function saveSound() {
  if (!mic || mic.seconds < 2) return toast('There’s no sound yet. Play something first.');
  const blob = mic.recording({ version: '0.2.4', title: app.score?.title, hand: set.hand, mode: set.mode, leniency: set.leniency, sensitivity: set.sensitivity, bpm: app.score ? bpm() : null, step: follow.pos, steps: follow.seq.map(s => [...new Set(s.notes.map(n => n.midi))]) });
  saveFile(blob, 'piano-sound-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.json');
}
// What the keyboard sent, to save or copy (some iPad browsers can't save a file)
function showMidiLog() {
  if (!midiLog.count) return toast('Nothing has been recorded yet. Play something first.');
  const text = midiLog.text(['Notably Sheet Music Trainer 0.2.4', `Piece: ${app.score?.title || app.piece?.title || 'Untitled'}`, `Hand: ${hand}, mode: ${set.mode}, note names: ${set.names}`, 'Now: ' + waiting()]);
  const box = h('textarea', { class: 'midi-log', readonly: true, rows: 14, spellcheck: false, 'aria-label': 'MIDI recording' }); box.value = text;
  const copy = async () => { try { await navigator.clipboard.writeText(text); } catch { box.focus(); box.select(); box.setSelectionRange(0, text.length); if (!document.execCommand('copy')) return toast('Copy it from the box by hand.'); } toast('Copied.'); };
  dialog(h('h2', {}, 'MIDI recording'), h('div', { class: 'row' }, h('button', { class: 'btn', type: 'button', onclick: () => saveFile(new Blob([text], { type: 'text/plain' }), 'midi-' + new Date().toISOString().slice(0, 19).replace(/[:T]/g, '-') + '.txt') }, 'Save'), h('button', { class: 'btn', type: 'button', onclick: copy }, 'Copy')), box);
  box.scrollTop = box.scrollHeight;
}
function stopMic() { micJob = 0; if (mic) { mic.stop(); mic = null; } micState = 'off'; showInput(); }
// ---------- Speed and metronome ----------
// Speed is in beats per minute, where the beat is the one you'd count: a dotted quarter in 6/8 or 9/8.
const beatOf = m => app.score.beatOf(m) / app.score.D;                                    // in quarter notes
const written = () => Math.round(app.score.tempoAt(0) / beatOf(0));
const bpm = () => app.piece?.bpm || written();
const pace = () => bpm() * beatOf(0) / app.score.tempoAt(0);                              // speeds up or slows down every written tempo alike
function showBpm() { const q = beatOf(0); $('bpm').value = bpm(); $('beatUnit').textContent = ({ .5: '♪', 1: '♩', 1.5: '♩.', 2: 'half note' }[q] || 'beat') + ' ='; }
function setBpm(v) { app.piece.bpm = v ? Math.max(20, Math.min(300, Math.round(v))) : null; showBpm(); rememberPlace(); }
// how many beats into its measure a step falls (a pickup counts from the end of a full measure)
function beatAt(s) { const M = app.score.measures[s.m], b = app.score.beatOf(s.m), lead = (M.implicit || s.m === 0) && M.length < M.nominal ? M.nominal - M.length : 0; return (s.at - M.start + lead) / b; }
const metronome = createMetronome({ info: () => { const s = listening?.step || follow.step || follow.seq[0], m = s?.m ?? 0; return { ms: 60000 * beatOf(m) / (app.score.tempoAt(s?.at ?? 0) * pace()), beats: Math.max(1, Math.round(app.score.measures[m].nominal / app.score.beatOf(m))), high: set.source === 'mic' }; } });

// ---------- Playing in time ----------
const playNote = (m, t, src) => { if (set.mode === 'wait') return follow.noteOn(m, t, src); if (run) return run.noteOn(m, t); if (follow.done) follow.goTo(0); if (follow.step?.notes.some(n => n.midi === m)) { startRun(t); run.noteOn(m, t); } };
function showMode() { $('mode').value = set.mode; $('goBtn').hidden = $('scoreBtn').hidden = set.mode === 'wait'; $('scoreBtn').setAttribute('aria-pressed', set.score); }
// With no time given, one measure is counted in first (and any beats before a pickup)
function startRun(at = null) {
  if (follow.done) follow.goTo(0); if (!follow.step) return;
  stopListening(); audio.unlock(); view.clearJudged(); $('weakBtn').hidden = true; $('goBtn').textContent = 'Stop';
  lastRun = null; showScore();
  const top = atTop && at == null, wasTop = atTop; atTop = false; let rests = null, begins = 0;
  const from = follow.pos, first = follow.step, M = m => app.score.measures[m];
  let due = at, counting = false;
  const ms = a => 60000 / (app.score.tempoAt(a) * pace()) / app.score.D;
  if (due == null) {
    const m0 = top ? firstMeasure() : first.m, at0 = top ? M(m0).start : first.at, beat = app.score.beatOf(m0) * ms(at0), beats = Math.max(1, Math.round(M(m0).nominal / app.score.beatOf(m0))), t0 = performance.now() + 150;
    due = begins = t0 + (beats + (top ? startBeat(m0) : beatAt(first))) * beat; if (top) { rests = leadIn(first, ms); due += rests.ms; showRest(m0); } counting = !metronome.on; metronome.start(); metronome.begin(t0); say('Get ready…');
  } else metronome.align(due, beatAt(first));
  // from the last note of an area to its first, with any rests in between
  const lapGap = (s, n) => M(loop[1]).start + M(loop[1]).length - s.at + n.at - M(loop[0]).start;
  const mine = run = new TimedRun({ lapGap, seq: follow.seq, from, loop: follow.loop, ms, endOf: s => M(s.m).start + M(s.m).length - s.at, slack: set.source === 'mic' ? 130 : 20, pause: set.mode === 'pause', enough: set.source === 'mic' ? (s, n) => n >= follow.needed('mic', s) : null,
    // the notes still needed are blue; ones already played stay green
    onPause({ i, step, missing, later }) {
      metronome.stop(); for (const n of later) view.tag(n.id, 'got', false);
      follow.pos = i; follow.hit = new Set(step.notes.filter(n => !missing.includes(n)).map(n => n.midi)); showPause(step);
    },
    onHold(step, down) { for (const n of step.notes) if (mine.paused.o.left.has(n.midi)) down.has(n.midi) ? follow.hit.add(n.midi) : follow.hit.delete(n.midi); showPause(step); },
    onResume(missing) { if ($('ckMetro').checked) metronome.start(); view.judge(missing, 'miss'); },
    onStep(i, s, t) {
      follow.pos = i; follow.hit.clear(); metronome.align(t, beatAt(s)); view.show(s); paintKeys(); say('Keep going…'); $('where').textContent = `Measure ${M(s.m).number}`;
      if (set.otherHand && hand !== 'both') playOther(s, i + 1 < follow.seq.length ? follow.seq[i + 1] : null, t);
    },
    onHit(notes) { view.judge(notes, 'got'); if (follow.step) for (const n of notes) if (follow.step.notes.includes(n)) follow.hit.add(n.midi); },
    onMiss(notes) { view.judge(notes, 'miss'); },
    onLap(r) { grade(r); view.clearJudged(); lastRun = { ...r.result, early: false }; showScore(); },
    onEnd(r) { run = null; endRun(r, from); } });
  mine.wasTop = wasTop; $('areaBar').hidden = true; showAreas(); showClear(); mine.start(due);
  if (rests) {
    for (const r of rests.measures.slice(1)) mine.wait(begins + r.t, () => { showRest(r.m); say('Get ready…'); });
    if (set.otherHand && hand !== 'both' && set.source !== 'mic') {
      const opening = app.score.sequence(hand === 'right' ? 'left' : 'right', set.repeats).filter(s => s.clock < first.clock);
      for (const s of opening) mine.wait(begins + leadIn(s, ms).ms, () => audio.playSequence([{ midis: s.notes.map(n => n.midi), at: performance.now(), dur: Math.max(...s.notes.map(n => n.sounds)) * ms(s.at) * .9 }]));
    }
  }
  // the count-in clicks even when the metronome is off, and stops just before the first note
  if (counting) mine.wait((rests ? begins : due) - 135, () => { if (!$('ckMetro').checked) metronome.stop(); }); mine.counting = counting;
}
function showPause(step) {
  view.show(step); for (const n of step.notes) if (follow.hit.has(n.midi)) { view.tag(n.id, 'now', false); view.tag(n.id, 'hit', true); }
  view.band.classList.add('paused'); paintKeys();
  const many = new Set(step.notes.map(n => n.midi).filter(m => !follow.hit.has(m))).size; say(`Paused. Play the blue ${many > 1 ? 'notes together' : 'note'} and we’ll carry on from there.`);
  $('where').textContent = `Measure ${app.score.measures[step.m].number}`;
}
function stopRun(byYou = false) { if (!run) return; const r = run; run = null; r.stop(); if (byYou && r.total) endRun(r, r.from, true); else { endCount(); if (r.wasTop && follow.pos === r.from) toTop(); else if (app.score && !app.editing && !$('player').hidden) showStep(false); showAreas(); weakButton(); status(); } }
function endCount() { if (!$('ckMetro').checked) metronome.stop(); $('goBtn').textContent = 'Start'; }
// keep each measure's latest score, so the shading fades as you improve
function grade(r) { const w = new Map(app.piece.weak || []); for (const [m, x] of r.weakness()) w.set(m, x); app.piece.weak = [...w].filter(([, x]) => x > 0); paintMarks(); }
// ---------- The score ----------
let lastRun = null;                                       // how the last run went, until the next one starts
// talk: say it in words too. (Going round a section, only the number changes, as you're busy playing.)
function showScore(talk = false) {
  const s = lastRun, on = set.score && set.mode !== 'wait' && s?.percent != null, out = $('scoreOut');
  out.hidden = !on; out.textContent = on ? s.percent + '%' : ''; showClear();
  if (!talk || !s) return; if (!on) return say(s.early ? 'Stopped. Play the blue notes or press Start to go again.' : 'That’s the end. Play the blue notes or press Start to go again.');
  const n = (k, one, many) => k ? [`${k} ${k === 1 ? one : many}`] : [], cost = [...n(s.off, 'came early or late', 'came early or late'), ...n(s.extra, 'extra note', 'extra notes')];
  say(`${s.early ? 'So far you' : 'You'} got ${s.right} of ${s.total} notes${cost.length ? '; ' + cost.join(', ') : ''}.` + (s.drift ? ` You tend to play a little ${s.drift > 0 ? 'late' : 'early'}.` : '') + (s.clean ? ' No weak spots!' : ''));
}
// Clear is there when there's something to erase
function showClear() { $('clearBtn').hidden = !!run || app.editing || !(app.piece?.weak?.some(([, w]) => w >= WEAK) || view.host.querySelector('.got, .miss') || !$('scoreOut').hidden); }
// everything: the red measures too, or only what belongs to the last run
function wipe(weak) {
  lastRun = null; view.clearJudged(); showScore();
  if (weak && app.piece) { app.piece.weak = null; paintMarks(); weakButton(); rememberPlace(); }
  showClear();
}
function endRun(r, from, early = false) {
  endCount(); grade(r); follow.goTo(from); if (r.wasTop) toTop(); weakButton();
  const off = [...r.offs].sort((a, b) => a - b)[r.offs.length >> 1] || 0; lastRun = { ...r.result, early, drift: r.right >= 8 && Math.abs(off) > 70 && set.source !== 'mic' ? off : 0, clean: ![...r.weakness()].some(([, w]) => w >= WEAK) }; showScore(true);
}
// one press to go over the weakest spot
function weakButton() {
  const b = $('weakBtn'), spot = set.mode !== 'wait' && app.piece?.weak && app.score ? weakest(new Map(app.piece.weak)) : null; b.hidden = !spot || !!run || !!active; $('areaBar').hidden = !active || !!run || app.editing; $('runUpBtn').disabled = !active?.a; if (!spot || !app.score.measures[spot.b]) { b.hidden = true; return; }
  const n = m => app.score.measures[m].number; b.textContent = spot.a === spot.b ? `Practice measure ${n(spot.a)}` : `Practice measures ${n(spot.a)}–${n(spot.b)}`;
  b.onclick = () => makeArea(spot.a, spot.b);
}

// ---------- Hear it ----------
function stopListening() {
  if (!listening) return; const l = listening; listening = null; l.timers.forEach(clearTimeout); for (const m of l.on) audio.noteOff(m, .1);
  $('listenBtn').textContent = '▶ Hear it'; view.show(null); if (app.score && !$('player').hidden && !app.editing) { view.shownSys = null; showStep(); status(); }
  if (app.editing) editUI.refresh();
}
function listen() {
  if (listening) return stopListening();
  stopRun(); audio.unlock();
  const seq = app.score.sequence(app.editing || set.otherHand ? 'both' : hand, set.repeats && !app.editing); if (!seq.length) return;
  const from = app.editing ? editUI.at() : follow.step?.at ?? 0, pass = follow.step?.pass ?? 1;
  let i0 = seq.findIndex(s => (app.editing || s.pass === pass) && s.at >= from); if (i0 < 0) i0 = 0;
  const end = follow.loop && !app.editing ? follow.seq[follow.loop[1]].at : null;
  const l = listening = { timers: [], on: new Set() }; $('listenBtn').textContent = '■ Stop'; say('Listen…'); status(); view.show(null);
  const ms = at => 60000 / (app.score.tempoAt(at) * pace()) / app.score.D;
  let i = i0, due = performance.now() + 250; metronome.restart();
  if (atTop && !app.editing) {
    i = 0; const rests = leadIn(seq[0], ms), m0 = firstMeasure(); metronome.align(due, startBeat(m0)); showRest(m0);
    for (const r of rests.measures.slice(1)) l.timers.push(setTimeout(() => { if (listening === l) showRest(r.m); }, r.t + 250));
    due += rests.ms;
  } else metronome.align(due, beatAt(seq[i0]));
  const tick = () => {
    if (listening !== l) return;
    const s = seq[i];
    if (!s || (end != null && s.at > end)) { l.timers.push(setTimeout(() => listening === l && stopListening(), 700)); return; }
    const k = ms(s.at);
    l.step = s; metronome.align(due, beatAt(s));
    view.show(s); $('where').textContent = `Measure ${app.score.measures[s.m].number}`;
    for (const n of s.notes) { l.on.add(n.midi); audio.noteOn(n.midi, .75); l.timers.push(setTimeout(() => { if (listening === l) { audio.noteOff(n.midi, .2); l.on.delete(n.midi); } }, Math.max(90, n.sounds * k * .94))); }
    const next = seq[i + 1]; i++;
    due += next ? (next.clock - s.clock) * k : Math.max(...s.notes.map(n => n.sounds)) * k;
    l.timers.push(setTimeout(tick, Math.max(0, due - performance.now())));
  };
  l.timers.push(setTimeout(tick, Math.max(0, due - performance.now())));
}
// The hand you aren't practicing, played for you as you reach each place
function playOther(done, next = follow.step, t0 = performance.now()) {
  if (set.source === 'mic') return;                       // it would hear itself
  const all = app.score.steps(hand === 'right' ? 'left' : 'right'), to = next && next.at > done.at ? next.at : app.score.measures[done.m].start + app.score.measures[done.m].length;
  const k = 60000 / (app.score.tempoAt(done.at) * pace()) / app.score.D;
  audio.playSequence(all.filter(s => s.at >= done.at && s.at < to).map(s => ({ midis: s.notes.map(n => n.midi), at: t0 + (s.at - done.at) * k, dur: Math.max(...s.notes.map(n => n.sounds)) * k * .9 })));
}

// ---------- A section over and over ----------
// Practice areas: kept with the piece, each going from measure a to measure b. The active one is played over and over.
// They remember a note at each end, so they stay put when measures are added or taken out.
let active = null;
const areasOf = () => app.piece?.areas || [], endNotes = x => { x.ids = [x.a, x.b].map(m => app.score.part.notes.find(n => n.m === m)?.id ?? null); };
function keepAreas() { app.piece.areas = areasOf().sort((x, y) => x.a - y.a || x.b - y.b); rememberPlace(); }
function followAreas() {
  const last = app.score.measures.length - 1; if (!app.piece?.areas) return;
  for (const x of areasOf()) { const [a, b] = (x.ids || []).map(id => app.score.byId.get(id)?.m); if (a != null) x.a = a; if (b != null) x.b = b; x.b = Math.min(x.b, last); x.a = Math.max(0, Math.min(x.a, x.b)); endNotes(x); }
}
function useArea(x) {
  stopRun(); stopListening(); active = x; setLoop(x ? [x.a, x.b] : null);
  if (x && !loop) { active = null; toast(`There’s nothing to play there on the ${hand === 'right' ? 'top' : 'bottom'} staff.`); }
  if (loop) follow.goTo(follow.loop[0]);
  showAreas(); weakButton(); status();
}
function makeArea(a, b) { let x = areasOf().find(x => x.a === a && x.b === b); if (!x) { x = { a, b }; endNotes(x); app.piece.areas = [...areasOf(), x]; keepAreas(); } useArea(x); }
function resizeArea(a, b) { app.piece.areas = areasOf().filter(x => x === active || x.a !== a || x.b !== b); Object.assign(active, { a, b }); endNotes(active); keepAreas(); useArea(active); }
function removeArea(x) { app.piece.areas = areasOf().filter(y => y !== x); keepAreas(); if (x === active) useArea(null); else showAreas(); toast('Area removed.'); }
view.areas = createAreas(view, { make: makeArea, use: x => useArea(x === active ? null : x), resize: resizeArea, remove: removeArea });
// during a run that's being scored they can be seen but not touched
function showAreas() { view.setRange(loop && !app.editing ? loop : null); view.areas.set(app.editing ? [] : areasOf(), active, app.editing || $('player').hidden || !!run && scoring()); }
$('runUpBtn').onclick = () => { if (active?.a) resizeArea(active.a - 1, active.b); };
$('wholeBtn').onclick = () => useArea(null);
function setLoop(l) {
  stopRun(); loop = l; follow.loop = null;
  if (l && app.score) {
    const seq = sequence(), a = seq.findIndex(s => s.m >= l[0] && s.m <= l[1]); let b = a; while (b + 1 < seq.length && seq[b + 1].m >= l[0] && seq[b + 1].m <= l[1] && seq[b + 1].at > seq[b].at) b++;
    if (a >= 0) follow.loop = [a, b]; else loop = null;
  }
  paintMarks();
}
function paintMarks() {
  const m = new Map();
  if (app.editing || app.piece?.doubts?.length) editUI.marks(m);
  const weak = new Map(); if (set.weak && !app.editing) for (const [i, w] of app.piece?.weak || []) if (w >= WEAK) weak.set(i, w >= VERY ? 'very' : 'weak');
  $('score').classList.toggle('calm', !set.weak); $('weakRow').hidden = set.mode === 'wait' && !app.piece?.weak?.length;
  view.setMarks(m, weak);
  showAreas(); showClear(); $('areaBar').hidden = !active || !!run || app.editing;
}
app.paintMarks = paintMarks;

// ---------- More ----------
function closeMore() { for (const [box, b] of [['more', 'moreBtn'], ['viewMenu', 'viewBtn']]) { $(box).hidden = true; $(b).setAttribute('aria-expanded', 'false'); $(b).classList.remove('open'); } }
function popUp(box, b) {
  const r = b.getBoundingClientRect(); box.hidden = false; box.style.top = Math.min(r.bottom + 6, innerHeight - 200) + 'px'; box.style.left = Math.max(12, Math.min(innerWidth - box.offsetWidth - 12, r.right - box.offsetWidth)) + 'px'; box.style.maxHeight = innerHeight - parseFloat(box.style.top) - 16 + 'px';
  b.setAttribute('aria-expanded', 'true'); b.classList.add('open');
}
function openMore() {
  const { score } = app, n = score.measures.length, num = i => score.measures[i].number, box = $('more');
  const a = h('input', { type: 'number', min: 1, max: n, value: loop ? loop[0] + 1 : (follow.step?.m ?? 0) + 1, 'aria-label': 'First measure' }), b = h('input', { type: 'number', min: 1, max: n, value: loop ? loop[1] + 1 : Math.min(n, (follow.step?.m ?? 0) + 4), 'aria-label': 'Last measure' });
  const byNumber = v => { const i = score.measures.findIndex(m => m.number === String(v)); return i < 0 ? Math.max(0, Math.min(n - 1, v - 1)) : i; };
  a.value = num(+a.value - 1); b.value = num(+b.value - 1);
  const go = on => { if (on) { const x = byNumber(+a.value), y = byNumber(+b.value); active ? resizeArea(Math.min(x, y), Math.max(x, y)) : makeArea(Math.min(x, y), Math.max(x, y)); } else useArea(null); };
  const on = h('input', { type: 'checkbox', checked: !!loop, onchange: e => go(e.target.checked) }); a.onchange = b.onchange = () => { if (on.checked) go(true); };
  box.replaceChildren(
    ...[app.editing ? null : h('button', { class: 'btn wide-btn', type: 'button', onclick: () => { closeMore(); $('editBtn').click(); } }, 'Edit the music'), h('h3', {}, 'Practice one section'), h('label', { class: 'ck' }, on, 'Play these measures over and over'), h('div', { class: 'row' }, 'From', a, 'to', b),
    score.parts.length > 1 ? [h('h3', {}, 'Which part to play'), h('select', { onchange: e => { score.partIndex = +e.target.value; app.piece.part = score.partIndex; setHand(score.twoHands ? set.hand : 'both', false); $('hands').hidden = !score.twoHands; useArea(null); follow.setSequence(sequence()); redraw(); app.changed(); buildPiano(); } }, score.parts.map(p => h('option', { value: p.index, selected: p.index === score.partIndex }, p.name)))] : null,
    h('h3', {}, 'Too high or too low?'), h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: () => shift(-1) }, 'Down a half step'), h('button', { class: 'btn small', type: 'button', onclick: () => shift(1) }, 'Up a half step')),
    h('h3', {}, 'Take it with you'), h('div', { class: 'row' }, h('button', { class: 'btn small', type: 'button', onclick: saveXml }, 'Save as MusicXML'), h('button', { class: 'btn small', type: 'button', onclick: printMusic }, 'Print'))].flat(2).filter(Boolean));
  popUp(box, $('moreBtn'));
}
async function printMusic() {
  closeMore(); const pages = await view.pages(app.score); if (!pages.length) return;
  $('print').replaceChildren(...pages.map((svg, i) => { const s = h('section', {}, i ? null : [h('h1', {}, app.score.title || 'Untitled'), h('p', {}, app.score.composer)]), d = h('div'); d.innerHTML = svg; s.append(d); return s; }));
  print(); setTimeout(() => $('print').replaceChildren(), 1000);
}
async function shift(by) { app.editor.transpose(by); resequence(); await redraw({ keepScroll: true }); app.changed(); buildPiano(); toast(`Moved ${by > 0 ? 'up' : 'down'} a half step`); }
function saveXml() {
  closeMore(); const name = (app.score.title || 'Untitled').replace(/[^\p{L}\p{N} ._-]+/gu, ' ').replace(/\s+/g, ' ').trim() || 'music';
  saveFile(new Blob([toXmlText(app.score.doc)], { type: 'application/vnd.recordare.musicxml+xml' }), name + '.musicxml');
}
// While editing, the title and composer at the top can be typed over. Kept when you leave the box, press Enter or finish editing.
function keepTitle() {
  if (!app.editing || !app.score) return;
  const t = $('editTitle').value.trim(), c = $('editBy').value.trim(); if (!t) $('editTitle').value = app.score.title || app.piece.title || '';
  if (t && t !== (app.score.title || app.piece.title || '') || c !== (app.score.composer || '')) { app.editor.title(t || app.score.title, c); names(); app.changed(); editUI.refresh(); }
}
app.keepTitle = keepTitle;
for (const i of [$('editTitle'), $('editBy')]) { i.onchange = keepTitle; i.onkeydown = e => { if (e.key === 'Enter') i.blur(); if (e.key === 'Escape') { names(true); i.blur(); } }; }

// ---------- Windows ----------
function dialog(...body) { showInput.more = null; choosing = false; delete $('dlg').dataset.ask; $('dlgBody').replaceChildren(...body.flat(2).filter(Boolean)); if (!$('dlg').open) $('dlg').showModal(); $('dlg').scrollTop = 0; }
app.dialog = dialog;
// The app hears nothing until it knows how you play, so a piece starts by asking, and the only way on is to choose.
const ASK = {
  first: ['How will you play?', 'The app can’t hear you until you choose.'],
  missing: ['How will you play?', 'No MIDI keyboard was found. Switch it on and connect it, and this window closes by itself. Or choose another way to play.'],
  blocked: ['How will you play?', 'MIDI isn’t working in this browser yet. Choose it below to see what to do, or choose another way to play.'],
  lost: ['Your keyboard has disconnected', 'Check the cable or Bluetooth, and that the keyboard is still switched on. When it’s back, this window closes by itself. Or choose another way to play.'],
};
function askHow(why = 'first') {
  const way = (v, t, d) => h('button', { class: 'way', type: 'button', onclick: () => pickHow(v) }, h('b', {}, t), h('span', {}, d));
  dialog(h('h2', {}, ASK[why][0]), h('p', { role: 'alert' }, ASK[why][1]),
    h('div', { class: 'ways' }, way('midi', 'Digital piano or keyboard (MIDI)', 'Connected by USB or Bluetooth. The most exact.'), way('mic', 'Acoustic piano', 'The app listens through your microphone. Nothing is sent anywhere.'), way('screen', 'No piano', 'Use the keys on the screen, or your computer’s keyboard.')),
    h('p', { class: 'muted small' }, 'You can change this whenever you like: press the cog (Settings) at the top.'));
  $('dlg').dataset.ask = why; choosing = why !== 'first';
}
async function pickHow(v) {
  delete $('dlg').dataset.ask; const p = useSource(v);
  if (v === 'screen') { delete $('dlg').dataset.ask; $('dlg').close(); return; }
  inputDialog(); choosing = true; await p; showInput();
}
// Chosen before, but is it working today? Asked at the start and with every piece, so nobody plays to an app that can't hear.
let checkTimer = 0, micTold = false;
async function checkHow() {
  if (set.source === 'midi' && input.status.state === 'off') await useSource('midi', true);
  clearTimeout(checkTimer); checkTimer = setTimeout(() => {
    const st = input.status.state;
    if ($('dlg').open || app.editing) return;
    if (set.source === 'midi') { if (st === 'asking') checkHow(); else if (st !== 'ok') askHow(st === 'nodevice' ? 'missing' : 'blocked'); return; }
    if (set.source !== 'mic' || micTold || micPaused || $('player').hidden || ['listening', 'asking'].includes(micState)) return;
    micTold = true; inputDialog(); choosing = true;
  }, set.source === 'mic' ? 1500 : 700);
}
$('dlg').addEventListener('cancel', e => { if ($('dlg').dataset.ask) e.preventDefault(); });
$('dlg').addEventListener('close', () => { choosing = false; if ($('dlg').dataset.ask) askHow($('dlg').dataset.ask); });
// The settings that aren't about one piece. The window opens with how you play, which is what people come here to change.
function settingsRest() {
  const ck = (key, label, after) => h('label', { class: 'ck' }, h('input', { type: 'checkbox', checked: set[key], onchange: e => { set[key] = e.target.checked; saveSettings(); after?.(); } }), label);
  const btn = (label, go) => h('button', { class: 'btn small', type: 'button', onclick: () => { $('dlg').close(); go(); } }, label), cleared = () => toast('Cleared. Recording starts fresh.');
  const dev = h('div'), showDev = () => dev.replaceChildren(...(!set.dev ? [] : [ck('oldSound', 'Use the old sound', () => audio.setOldSound(set.oldSound)),
    set.source === 'mic' ? h('div', { class: 'row' }, btn('Save the last 40 seconds', saveSound), btn('Clear', () => { mic?.keep(true); cleared(); }))
      : set.source === 'midi' ? h('div', { class: 'row' }, btn('Save the MIDI recording', showMidiLog), btn('Clear', () => { midiLog.keep(true); cleared(); }))
        : h('p', { class: 'muted small' }, 'Choose MIDI or the microphone above to record what it sends or hears.')]));
  showDev();
  return { showDev, body: [h('h3', {}, 'Playing'), ck('repeats', 'Follow the repeat signs', () => { if (app.score) resequence(); }), ck('otherHand', 'Play the other staff for me when I practice one'), ck('clearTop', 'From the top also clears the red measures'),
    h('h3', {}, 'For finding problems'), ck('dev', 'Developer mode', () => { mic?.keep(set.dev); midiLog.keep(set.dev); audio.setOldSound(set.dev && set.oldSound); showDev(); }), dev,
    h('p', { class: 'muted small' }, 'While it’s on, the app holds what your MIDI keyboard sent, or the last 40 seconds of sound from the microphone, and buttons here save or clear it. Nothing leaves this device unless you save and send it.')] };
}
const settingsDialog = () => inputDialog(settingsRest());
function inputDialog(rest = null) {
  const note = h('p', { class: 'muted small' }), extra = h('div'), fixBox = h('div', { class: 'midi-help', role: 'status', hidden: true }), level = h('i'); let timer = 0;
  const more = () => {
    const s = input.status; let t = '';
    const m = set.source === 'midi' && midiHelp(s.state);
    fixBox.hidden = !m; if (m && fixBox.dataset.s !== s.state) { fixBox.dataset.s = s.state; fixBox.replaceChildren(h('h3', {}, m.title), ...m.body, m.again ? h('button', { class: 'btn', type: 'button', onclick: () => input.enableMidi() }, 'Ask again') : ''); }
    if (set.source === 'midi') t = { ok: 'Connected: ' + s.devices.filter(d => d.active).map(d => d.name).join(', ') }[s.state] || '';
    if (set.source === 'mic') t = { denied: 'The microphone is blocked. Allow it for this page in the browser’s site settings.', insecure: 'The microphone only works when the address starts with https.', nomic: 'No microphone was found.', waiting: 'Tap or click anywhere, and the app starts listening.' }[micState] || 'Put the microphone near the piano. It’s surest with single notes and small chords, so big chords needn’t be complete.';
    note.textContent = t; note.hidden = !t;
    extra.replaceChildren(...(set.source === 'mic' ? [micPaused ? h('p', {}, h('button', { class: 'btn', type: 'button', onclick: () => useSource('mic') }, 'Start listening'), ' The microphone is off.') : h('div', { class: 'level' }, level), h('div', { class: 'pair' }, h('label', { class: 'field' }, 'Notes it must hear in chords', h('select', { onchange: e => { set.leniency = follow.leniency = e.target.value; saveSettings(); } }, [['easy', 'A few of them (easiest)'], ['normal', 'Most of them'], ['exact', 'Every one']].map(([v, l]) => h('option', { value: v, selected: v === set.leniency }, l)))),
      h('label', { class: 'field' }, 'Your playing is', h('select', { onchange: async e => { set.sensitivity = e.target.value; saveSettings(); const { SENSITIVITY } = await import('./listen.js?v=0.2.4'); mic?.setSensitivity(SENSITIVITY[set.sensitivity]); } }, [['low', 'Loud, or the room is noisy'], ['normal', 'Normal'], ['high', 'Quiet']].map(([v, l]) => h('option', { value: v, selected: v === set.sensitivity }, l)))))] : []));
  };
  dialog(h('h2', {}, rest ? 'Settings' : 'How will you play?'), rest && h('h3', {}, 'How you play'), ...[['midi', 'Digital piano or keyboard (MIDI)', 'Connected by USB or Bluetooth. The most exact.'], ['mic', 'Acoustic piano', 'Listens through the microphone. Nothing is sent anywhere.'], ['screen', 'No piano', 'Tap or click the keys, or use the letters on your computer keyboard: A is C, W is C♯, and so on.']].map(([v, t, d]) => h('label', { class: 'choice' }, h('input', { type: 'radio', name: 'src', checked: set.source === v, onclick: () => { if (v === 'screen' && set.source === v) showKeys(); }, onchange: async () => { const p = useSource(v); more(); rest?.showDev(); await p; more(); } }), h('div', {}, h('b', {}, t), h('span', {}, d)))), fixBox, note, extra, ...(rest?.body || []));
  showInput.more = more; more(); timer = setInterval(() => { if (!$('dlg').open) return clearInterval(timer); level.style.width = (mic?.level || 0) * 100 + '%'; }, 80);
}
function help() {
  dialog(h('h2', {}, 'How it works'),
    h('p', {}, 'Open a piece and play the blue notes. The music moves at the speed in the box at the top, and if you miss a note it stops until you’ve played it. To take as long as you need on every note, choose Wait for me from the list beside the speed. On a MIDI keyboard, the notes of a chord have to be held down together.'),
    h('h3', {}, 'Start anywhere'), h('p', {}, 'Tap any note or measure to go there. It begins when you play what’s under the blue bar. (Not while Score is on.)'),
    h('h3', {}, 'Make it easier'), h('ul', {}, h('li', {}, 'Practice one staff at a time with Top and Bottom.'), h('li', {}, 'Under View, Note names puts the letters in the notes: in both clefs, or only the one you’re still learning. Keyboard shows which keys to press.'), h('li', {}, 'Chord names, also under View, names the chords on each staff by itself: the top staff’s above it, the bottom staff’s below. A chord needs three different notes. Untick Chord identification by staff to name everything that sounds together instead.'), h('li', {}, 'Hear it plays from where you are, at the speed in the box beside it. Type a number there, or use − and +. Clear it to go back to the written speed.'), h('li', {}, 'Practice a hard spot over and over: see below.')),
    h('h3', {}, 'Practice a hard spot'), h('p', {}, 'Press and hold a measure, then slide to the last one you want (with a mouse, just drag). That area repeats until you leave it. Drag the handles at its ends to change it. Once you can play it, press Run-up +1 a few times, so you also practice getting into it. Whole piece takes you back. Areas are kept with the piece: tap the numbers over one to practice it again, or × to remove it. You can also type the measures under More.'), h('h3', {}, 'Three ways to play'), h('p', {}, 'Wait for me stops at every note until you’ve played it. Pause on mistakes keeps the beat, but when you miss a note everything stops until you’ve played it, and the beat picks up from there. An extra wrong note doesn’t stop it. Play in time never stops. Choose one from the list beside the speed.'), h('p', {}, 'Turn on Score to see how well you did when you finish or stop. It starts at 100%: a missed note costs a full note, and an extra one, or one well off the beat, costs half. While Score is on, touching the music doesn’t move you.'), h('p', {}, 'In the last two the music moves at the speed you’ve set. Play the first note to begin, or press Start (or the space bar) to be counted in. Notes you get turn green, missed ones red. Afterwards your weak measures are shaded red, darker where more went wrong: missed notes, wrong ones, and notes well off the beat. One button then lets you practice the weakest spot over and over. Untick Weak spots under View to turn the red off, or press Clear at the bottom to erase it along with the score. From the top erases the colored notes and the score; in Settings, you can have it erase the red measures too.'),
    h('h3', {}, 'Keep time'), h('p', {}, 'The metronome button beside the speed clicks at the speed you’ve set. In Wait for me, the music still waits for you, and the louder click moves to the first beat of the measure as you play along.'),
    h('h3', {}, 'Switch between MIDI and the microphone'), h('p', {}, 'Press the cog at the top (Settings) and choose how you play. The button beside it shows what you’re using now, and opens the same choice.'),
    h('h3', {}, 'My MIDI keyboard doesn’t connect'), h('p', {}, browser === 'firefox' ? 'You’re using Firefox, which needs an extra step for MIDI. Chrome and Edge are simpler. ' : 'Chrome and Edge work best. Firefox needs an extra step, and Safari can’t use MIDI. '), h('button', { class: 'btn small', type: 'button', onclick: () => { if (set.source !== 'midi') useSource('midi'); inputDialog(); } }, 'Check my keyboard'),
    h('h3', {}, 'Scanned music'), h('p', {}, 'Measures shaded yellow are ones the app wasn’t sure of. The Check button at the bottom shows them beside the original page so you can put them right.'),
    h('h3', {}, 'Editing'), h('p', {}, 'Press Edit the music, under More, and tap a note. Then ', h('kbd', {}, '↑'), ' ', h('kbd', {}, '↓'), ' move it, ', h('kbd', {}, 'A'), '–', h('kbd', {}, 'G'), ' name it, ', h('kbd', {}, '1'), '–', h('kbd', {}, '6'), ' set its length (whole to 32nd), ', h('kbd', {}, '.'), ' adds a dot, ', h('kbd', {}, 'Delete'), ' takes it out. You can also just play the right note on your keyboard.'),
    h('h3', {}, 'Your music stays yours'), h('p', {}, 'Everything happens in this browser. Pieces are kept here, on this device only, so keep a backup: Save all my music, on the first page, puts every piece into one file. Open that file here or on another device to put them back.'),
    h('p', { class: 'muted small' }, 'Notably Sheet Music Trainer 0.2.4 © 2026 Nature and Arts, LLC. ', h('a', { href: 'licenses.html', target: '_blank' }, 'Built with these open-source projects')));
}

// ---------- Buttons ----------
const editUI = createEditUI(app, { audio, library, toast });
const scanUI = createScanUI(app, { toast });
$('homeBtn').onclick = $('navBtn').onclick = $('scanBack').onclick = home; $('openBtn').onclick = () => { const f = $('file'); f.accept = /iPad|iPhone|Macintosh.*Mobile/.test(navigator.userAgent) || navigator.maxTouchPoints > 1 ? '' : ACCEPT; f.multiple = true; f.value = ''; f.onchange = () => f.files.length && openFiles([...f.files]); f.click(); };
$('saveAllBtn').onclick = saveAllMusic;
$('scanBtn').onclick = () => { show('scan'); scanUI.enter(); window.scrollTo(0, 0); };
for (const m of document.querySelectorAll('.mic-btn')) m.onclick = () => { if (micPaused) useSource('mic'); else { micPaused = true; stopMic(); } }; $('inputBtn').onclick = () => inputDialog(); $('settingsBtn').onclick = settingsDialog; $('helpBtn').onclick = help; $('dlg').querySelector('.x').onclick = () => $('dlg').close(); $('dlg').onclick = e => { if (e.target === $('dlg') && !$('dlg').dataset.ask) $('dlg').close(); };
$('hands').onclick = e => { const v = e.target.dataset.v; if (!v) return; stopListening(); setHand(v); resequence(); buildPiano(); };
$('goBtn').onclick = () => run ? stopRun(true) : startRun(); $('scoreBtn').onclick = () => { set.score = !set.score; saveSettings(); showAreas(); showMode(); showScore(!run && !!lastRun); };
$('mode').onchange = e => { const v = e.target.value; e.target.blur(); stopRun(); lastRun = null; showScore(); set.mode = v; saveSettings(); showMode(); view.clearJudged(); follow.goTo(follow.pos); paintMarks(); weakButton(); };
$('clearBtn').onclick = () => { wipe(true); status(); };
$('startBtn').onclick = () => { stopRun(); stopListening(); wipe(set.clearTop); follow.goTo(follow.loop ? follow.loop[0] : 0); toTop(); const sys = view.systems?.[view.measureEls[follow.step?.m]?.system ?? 0]; if (!follow.loop && sys === view.systems?.[0]) { view.shownSys = sys; window.scrollTo({ top: 0 }); } else view.scrollTo(sys, true); };
$('listenBtn').onclick = listen;
$('bpm').onchange = e => setBpm(e.target.value === '' ? null : +e.target.value); $('bpm').onfocus = e => e.target.select(); $('bpm').onkeydown = e => { if (e.key === 'Enter') e.target.blur(); };
$('slower').onclick = () => setBpm(Math.ceil(bpm() / 5) * 5 - 5); $('faster').onclick = () => setBpm(Math.floor(bpm() / 5) * 5 + 5);
showMode();
$('ckMetro').onchange = e => { e.target.checked ? metronome.start() : metronome.stop(); };
const showNames = () => { for (const b of $('names').children) b.setAttribute('aria-checked', b.dataset.v === set.names); }; showNames();
$('names').onclick = e => { const v = e.target.dataset.v; if (!v) return; midiLog.add('note names: ' + v); set.names = view.names = v; saveSettings(); showNames(); view.overlay(); refreshOver(); };
$('editBtn').onclick = () => { stopRun(); stopListening(); editUI.toggle(!app.editing); }; $('checkBtn').onclick = () => { stopRun(); stopListening(); editUI.review(); };
$('moreBtn').onclick = e => { e.stopPropagation(); const was = $('more').hidden; closeMore(); if (was) openMore(); };
$('viewBtn').onclick = e => { e.stopPropagation(); const was = $('viewMenu').hidden; closeMore(); if (was) popUp($('viewMenu'), $('viewBtn')); };
document.addEventListener('click', e => { if ((!$('more').hidden || !$('viewMenu').hidden) && !$('more').contains(e.target) && !$('viewMenu').contains(e.target)) closeMore(); });
for (const [id, key, after] of [['ckWeak', 'weak', () => paintMarks()], ['ckChords', 'chords', () => redraw({ keepScroll: true })], ['ckChordStaff', 'chordStaff', () => redraw({ keepScroll: true })], ['ckKeys', 'keys', () => { $('piano').hidden = !set.keys; buildPiano(); view.shownSys = null; showStep(); }]]) {
  $(id).checked = set[key]; $(id).onchange = e => { set[key] = e.target.checked; saveSettings(); after(); };
}
function refreshOver() { if (app.editing) editUI.refresh(); else showStep(false); }
$('piano').hidden = !set.keys;
$('smaller').onclick = () => size(-1); $('bigger').onclick = () => size(1);
const SIZES = [.7, .85, 1, 1.2, 1.45, 1.75, 2.1]; function size(d) { const i = SIZES.indexOf(set.zoom); set.zoom = SIZES[Math.max(0, Math.min(SIZES.length - 1, (i < 0 ? 2 : i) + d))]; saveSettings(); redraw({ keepScroll: true }).then(() => { view.shownSys = null; showStep(); }); }
let wide = innerWidth, tall = innerHeight; addEventListener('resize', () => { clearTimeout(size.t); size.t = setTimeout(() => { // going in or out of full screen changes the height: a piece sized to fit is fitted again
  if ((innerWidth !== wide || Math.abs(innerHeight - tall) > 50 && (view.shrink < 1 || innerHeight < tall && !scrollY)) && app.score && !run && !$('player').hidden) { wide = innerWidth; tall = innerHeight; redraw({ keepScroll: true }); } }, 250); });
addEventListener('keydown', e => {
  if (e.key === 'Escape') closeMore();
  if ($('player').hidden || $('dlg').open || /^(INPUT|SELECT|TEXTAREA)$/.test(e.target.tagName) && !/checkbox|radio|range/.test(e.target.type)) return;
  if (app.editing && editUI.key(e)) { e.preventDefault(); return; }
  if (e.key === ' ' && e.target.tagName !== 'BUTTON' && e.target.type !== 'checkbox') { e.preventDefault(); if (set.mode !== 'wait' && !app.editing && !listening) $('goBtn').click(); else listen(); }
  if (!app.editing && !listening && !run && !scoring() && (e.key === 'ArrowRight' || e.key === 'ArrowLeft') && e.target.type !== 'range') { e.preventDefault(); follow.goTo(Math.min(follow.seq.length - 1, Math.max(0, follow.pos + (e.key === 'ArrowRight' ? 1 : -1)))); }
});
// drop a file anywhere
let over = 0; const hasFiles = e => [...(e.dataTransfer?.types || [])].includes('Files');
addEventListener('dragenter', e => { if (hasFiles(e)) { over++; $('drop').hidden = false; } }); addEventListener('dragleave', e => { if (hasFiles(e) && --over <= 0) { over = 0; $('drop').hidden = true; } });
addEventListener('dragover', e => { if (hasFiles(e)) e.preventDefault(); }); addEventListener('drop', e => { if (!hasFiles(e)) return; e.preventDefault(); over = 0; $('drop').hidden = true; if (!$('scan').hidden) { const fs = [...e.dataTransfer.files]; if (fs.length) scanUI.add(fs); return; } dropped(e.dataTransfer).then(openFiles).catch(x => { console.warn(x); toast('That couldn’t be opened.'); }); });
app.buildPiano = buildPiano;
showInput(); rescue().then(resume).then(() => { if (!set.source) askHow(); else checkHow(); });
window.smt = app;                                         // for testing
