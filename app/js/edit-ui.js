// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// The Edit toolbar, and going through the measures a scan wasn't sure of.
import { h, $ } from './ui.js?v=0.2.4';
import { kid, kids, text, nameOf } from './score.js?v=0.2.4';
import { gapIn, lengthProblem } from './check.js?v=0.2.4';
import { createAdder } from './add-note.js?v=0.2.4';

const HEAD = (open) => `<ellipse cx="9" cy="25" rx="5.6" ry="4" transform="rotate(-20 9 25)" ${open ? 'fill="none" stroke-width="2"' : 'stroke="none"'}/>`;
const STEM = '<path d="M14 23.500V5" fill="none" stroke-width="1.800"/>', FLAG = y => `<path d="M14 ${y}c1 4.500 6 5 5 11" fill="none" stroke-width="2"/>`;
const NOTE = { whole: `<ellipse cx="11" cy="20" rx="7" ry="4.400" fill="none" stroke-width="2.600"/>`, half: HEAD(true) + STEM, quarter: HEAD() + STEM, eighth: HEAD() + STEM + FLAG(5), '16th': HEAD() + STEM + FLAG(5) + FLAG(10), '32nd': HEAD() + STEM + FLAG(4) + FLAG(8.5) + FLAG(13) };
const LABEL = { whole: 'Whole note', half: 'Half note', quarter: 'Quarter note', eighth: 'Eighth note', '16th': 'Sixteenth note', '32nd': 'Thirty-second note' };
const KEYS = ['C♭', 'G♭', 'D♭', 'A♭', 'E♭', 'B♭', 'F', 'C', 'G', 'D', 'A', 'E', 'B', 'F♯', 'C♯'];
const icon = t => { const s = h('span'); s.innerHTML = `<svg viewBox="0 0 22 32" aria-hidden="true">${NOTE[t]}</svg>`; return s.firstChild; };

export function createEditUI(app, { audio, library, toast }) {
  let sel = null, clef = null, at = 0, reviewing = null, urls = new Map(), byEar = false, adding = false, addType = 'quarter', lastM = null;
  const bar = $('editBar'), panel = $('review');
  const note = () => sel && app.score.byId.get(sel) || null;

  const adder = createAdder(app.view, p => { lastM = p.m; edit(() => app.editor.addAt(p)); });
  function setAdding(on) { adding = on; byEar = false; if (on) { clef = null; const n = note(), t = n && text((n.first || n).el, 'type'); if (NOTE[t]) addType = t; } adder.set(on, addType); }
  const ui = {
    toggle(on) {
      if (!on) app.keepTitle(); else app.names();
      app.editing = on; document.body.classList.toggle('editing', on); $('editBtn').setAttribute('aria-pressed', on); $('editBtn').textContent = on ? 'Done editing' : 'Edit'; bar.hidden = !on;
      
      setAdding(false); lastM = null; byEar = false; app.checkButton(); if (!on) document.body.classList.remove('reviewing', 'fixing');
      if (on && app.piece?.info && app.editor.showGaps()) app.redraw({ keepScroll: true });      // a scan's silent holes
      if (on) { app.view.show(null); sel ??= app.follow.step?.notes[0]?.id ?? null; at = app.follow.step?.at ?? 0; if (!note()) sel = null; ui.refresh(); showNote(); }
      else { reviewing = null; panel.hidden = true; clear(); sel = clef = null; app.resequence(); app.view.shownSys = null; app.status(); }
      app.paintMarks();
    },
    at: () => note()?.at ?? at,
    // what was being edited or checked, and picking it up again after a look at the music list
    leave() { const was = { sel, i: reviewing?.i ?? null, fixing: document.body.classList.contains('fixing') }; ui.toggle(false); return was; },
    resume(was) { sel = was.sel; ui.toggle(true); if (was.i == null || !doubts().length) return; if (was.fixing) document.body.classList.add('fixing'); reviewing = { i: was.i }; go(was.i); if (was.sel && app.score.byId.has(was.sel)) { sel = was.sel; ui.refresh(); } },
    tap(hit) {
      if (adding) return;
      byEar = false; lastM = hit.m; clef = hit.clef ?? null; if (clef != null) { sel = null; return ui.refresh(); }
      sel = (hit.note || hit.here)?.id ?? null; if (!sel) at = app.score.measures[hit.m].start;      // an empty staff: nothing is picked, rather than something on the other one
      sound(); if (reviewing) follow(note()?.m); ui.refresh();
    },
    refresh() { clear(); const n = note(), c = clef != null && app.view.clefs.find(c => c.i === clef); if (c) c.el.classList.add('sel'); else clef = null; if (n) { app.view.tag(n.id, 'sel', true); at = n.at; } toolbar(); app.paintMarks(); app.say(adding ? 'Point at the staff where the note goes. Press Done adding when you’re finished.' : c ? 'Change the orange clef, or take it out, with the buttons above.' : n ? (byEar ? 'Play the note it should be.' : reviewing && !document.body.classList.contains('fixing') ? 'Compare the outlined measure with your page.' : 'Change the orange note with the buttons above.') : lastM != null ? 'Nothing is written there. Press Add note to put a note in.' : 'Tap a note or a clef to change it.'); $('where').textContent = n ? `Measure ${app.score.measures[n.m].number}` : ''; if (reviewing) review(); },
    // only after pressing Play it, and one note at a time, so trying the piece out changes nothing
    played(m) { if (!byEar || !note()) return; byEar = false; edit(() => app.editor.midi(sel, m), false); },
    key(e) {
      const n = note(), mod = e.metaKey || e.ctrlKey; if (adding && e.key === 'Escape') { setAdding(false); ui.refresh(); return true; }
      if (mod && e.key.toLowerCase() === 'z') { undo(e.shiftKey); return true; }
      if (mod && e.key.toLowerCase() === 'y') { undo(true); return true; }
      if (clef != null && !mod && (e.key === 'Delete' || e.key === 'Backspace')) return removeClef(), true;
      if (mod || e.altKey || !n) return false;
      const i = '123456'.indexOf(e.key);
      if (e.key === 'ArrowUp') return edit(() => app.editor.move(sel, e.shiftKey ? 7 : 1)), true;
      if (e.key === 'ArrowDown') return edit(() => app.editor.move(sel, e.shiftKey ? -7 : -1)), true;
      if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') return step(e.key === 'ArrowRight' ? 1 : -1), true;
      if (i >= 0) return setLength(Object.keys(NOTE)[i]), true;
      if (e.key === '.') return edit(() => app.editor.dot(sel)), true;
      if (e.key === 'Delete' || e.key === 'Backspace') return edit(() => app.editor.remove(sel)), true;
      if (/^[a-g]$/i.test(e.key)) return edit(() => app.editor.letter(sel, e.key.toUpperCase())), true;
      if (e.key === '#') return edit(() => app.editor.alter(sel, 1)), true;
      if (e.key === '-') return edit(() => app.editor.alter(sel, -1)), true;
      if (e.key === '=') return edit(() => app.editor.alter(sel, 0)), true;
      return false;
    },
    // yellow: not sure; red: doesn't add up; outlined: the one being looked at
    marks(map) {
      for (const d of doubts()) map.set(d.m, 'doubt');
      if (app.editing) app.score.measures.forEach((M, m) => { if (lengthProblem(app.score, m)) map.set(m, 'long'); });
      if (reviewing) { const d = doubts()[reviewing.i]; if (d) map.set(d.m, 'cur'); }
    },
    review() { if (!doubts().length) return; if (!app.editing) ui.toggle(true); reviewing = { i: 0 }; go(0); },
  };

  const removeClef = () => { const i = clef; edit(() => { const r = app.editor.setClef(i, null); clef = null; return r; }, false); };
  function clear() { document.querySelectorAll('#score .sel').forEach(e => e.classList.remove('sel')); }
  function sound() { const n = note(); if (n?.midi != null) { const m = app.score.part.notes.filter(x => x.at === n.at && x.voice === n.voice && x.midi != null && !x.grace).map(x => x.midi); audio.playNotes(m.length ? m : [n.midi]); } }
  async function edit(fn, hear = true) {
    const before = app.editor.undos.length; let r;
    try { r = fn(); } catch (e) { console.error(e); toast('That change didn’t work, so nothing was changed.'); return; }
    if (r == null && app.editor.why) { toast(app.editor.why, 3600); return; }
    if (app.editor.undos.length === before && r == null) { return; }
    if (r) sel = r; if (!note()) sel = null;
    await after(); if (hear) sound();
    const n = note(), M = n && app.score.measures[n.m]; if (M && lengthProblem(app.score, n.m)) toast(M.length > M.nominal ? `Measure ${M.number} is now too long. Shorten or delete a note in it.` : `Measure ${M.number} is now too short. Lengthen or add a note in it.`, 3200);
  }
  async function after() { app.changed(); app.resequence(); await app.redraw({ keepScroll: true }); app.buildPiano(); }
  async function undo(redo = false) { if (!(redo ? app.editor.redo() : app.editor.undo())) return; if (!note()) sel = null; app.names(); await after(); }
  function showNote() { const n = note(), M = n && app.view.measureEls[n.m]; if (M) requestAnimationFrame(() => { app.view.shownSys = null; app.view.scrollTo(app.view.systems[M.system]); }); }
  function step(d) {
    const n = note(), list = app.score.part.notes.filter(x => x.staff === n.staff && x.voice === n.voice && !x.chord).sort((a, b) => a.at - b.at); let i = list.findIndex(x => x.at >= n.at); i = Math.max(0, Math.min(list.length - 1, i + d));
    sel = list[i].id; sound(); if (reviewing) follow(list[i].m); ui.refresh(); app.view.scrollTo(app.view.systems[app.view.measureEls[list[i].m]?.system]);
  }
  function setLength(t) { const n = note(); edit(() => app.editor.length(sel, t, kids((n.first || n).el, 'dot').length ? 1 : 0)); }

  function toolbar() {
    if (clef != null) return clefTools();
    const n = note(), E = app.editor, lead = n && (n.first || n).el, type = n && text(lead, 'type'), dots = n ? kids(lead, 'dot').length : 0, pitched = n?.midi != null;
    const b = (label, title, fn, { on = false, off = !n, hear = true } = {}) => h('button', { type: 'button', title, 'aria-label': title, class: on ? 'on' : null, disabled: off, onclick: () => edit(fn, hear) }, label);
    const m = n?.m ?? lastM ?? app.follow.step?.m ?? 0, M = app.score.measures[m], T = M.beats + '/' + M.beatType;
    const pick = (label, opts, value, fn) => h('select', { 'aria-label': label, title: label, onchange: e => { if (e.target.value !== '') edit(() => { fn(e.target.value); return sel; }, false); } }, opts.map(([v, l]) => h('option', { value: v, selected: String(v) === String(value) }, l)));
    const staff = n?.staff || 1, cl = M.clefs[app.score.partIndex]?.[staff];
    const focus = bar.contains(document.activeElement) ? document.activeElement.title : null, left = bar.scrollLeft;
    bar.replaceChildren(
      h('span', { class: 'what' }, n ? (pitched ? nameOf(n) + n.octave : 'Rest') : 'No note picked'),
      h('span', { class: 'grp' }, h('button', { type: 'button', title: 'Press this, then point at the place on the staff', class: 'add' + (adding ? ' on' : ''), 'aria-pressed': adding, onclick: () => { setAdding(!adding); ui.refresh(); } }, adding ? 'Done adding' : 'Add note')),
      h('span', { class: 'grp' }, b('↑', 'Up a step (↑)', () => E.move(sel, 1), { off: !pitched }), b('↓', 'Down a step (↓)', () => E.move(sel, -1), { off: !pitched }), h('button', { type: 'button', title: 'Press this, then play the right note on your keyboard', class: byEar ? 'on' : null, disabled: !n || n.grace, onclick: () => { byEar = !byEar; ui.refresh(); } }, 'Play it')),
      h('span', { class: 'grp' }, ...[[-1, '♭', 'Flat'], [0, '♮', 'Natural'], [1, '♯', 'Sharp']].map(([a, l, t]) => b(l, t, () => E.alter(sel, a), { on: pitched && n.alter === a, off: !pitched }))),
      h('span', { class: 'grp' }, ...Object.keys(NOTE).map((t, i) => h('button', { type: 'button', title: `${LABEL[t]} (${i + 1})`, 'aria-label': LABEL[t], class: t === (adding ? addType : type) ? 'on' : null, disabled: !adding && (!n || n.grace), onclick: () => { if (!adding) return setLength(t); addType = t; adder.set(true, t); ui.refresh(); } }, icon(t))), b('Dot', 'Dotted: half as long again (.)', () => E.dot(sel), { on: dots > 0, off: !n || n.grace }), b('Triplet', 'Three in the time of two, starting here', () => E.triplet(sel), { on: !!(n && kid(lead, 'time-modification')), off: !n || n.grace })),
      h('span', { class: 'grp' }, b('+ Note after', 'Add a note after this one', () => E.insertAfter(sel), { off: !n || n.grace }), b('+ In chord', 'Add a note above, played together', () => E.addToChord(sel), { off: !pitched || n.grace }), b('Tie', 'Hold on into the next note of the same pitch', () => { const r = E.tie(sel); if (r == null) toast('A tie needs the same note right after this one.'); return r; }, { off: !pitched || n.grace }), app.score.twoHands ? b('Other staff', 'Give this note to the other staff', () => E.otherHand(sel), { off: !n || n.grace }) : null, b('Delete', 'Delete (Del)', () => E.remove(sel), { hear: false })),
      h('span', { class: 'grp' }, pick('Key from here on', KEYS.map((k, i) => [i - 7, k + ' major']), M.key, v => E.signature(m, 'key', +v)), pick('Time from here on', [...new Set(['2/4', '3/4', '4/4', '5/4', '2/2', '3/8', '6/8', '9/8', '12/8', T])].map(x => [x, x]), T, v => E.signature(m, 'time', v.split('/'))), pick('Clef from here on', [['G,2', 'Treble clef'], ['F,4', 'Bass clef'], ...(cl && !['G,2', 'F,4'].includes(cl.sign + ',' + cl.line) ? [[cl.sign + ',' + cl.line, 'Other clef']] : [])], cl ? cl.sign + ',' + cl.line : 'G,2', v => { const [s, l] = v.split(','); E.signature(m, 'clef', [s, +l], staff); })),
      h('span', { class: 'grp' }, b('+ Measure', 'Add an empty measure after this one', () => E.insertMeasure(m), { off: false, hear: false }), b('− Measure', 'Delete this measure', () => { E.removeMeasure(m); return sel; }, { off: app.score.measures.length < 2, hear: false })),
      h('span', { class: 'grp' }, h('button', { type: 'button', title: 'Undo', disabled: !E.undos.length, onclick: () => undo() }, 'Undo'), h('button', { type: 'button', title: 'Redo', disabled: !E.redos.length, onclick: () => undo(true) }, 'Redo')));
    bar.scrollLeft = left; if (focus) [...bar.querySelectorAll('button,select')].find(e => e.title === focus && !e.disabled)?.focus({ preventScroll: true });
  }

  function clefTools() {
    const E = app.editor, c = E.clefs()[clef], is = c ? text(c, 'sign') + text(c, 'line') : '';
    const to = (l, v) => h('button', { type: 'button', title: l, class: is === v.join('') ? 'on' : null, onclick: () => is !== v.join('') && edit(() => E.setClef(clef, v), false) }, l);
    bar.replaceChildren(h('span', { class: 'what' }, 'Clef'), h('span', { class: 'grp' }, to('Treble', ['G', 2]), to('Bass', ['F', 4])), h('span', { class: 'grp' }, h('button', { type: 'button', title: 'Take this clef out (Del)', onclick: removeClef }, 'Delete')),
      h('span', { class: 'grp' }, h('button', { type: 'button', title: 'Undo', disabled: !E.undos.length, onclick: () => undo() }, 'Undo'), h('button', { type: 'button', title: 'Redo', disabled: !E.redos.length, onclick: () => undo(true) }, 'Redo')));
  }

  // ---------- Going through the doubtful measures ----------
  // A doubt remembers the notes of its measure, so it still finds its place after measures are added or removed.
  function doubts() {
    return (app.piece?.doubts || []).map(d => ({ d, m: d.ids.map(i => app.score.byId.get(i)?.m).find(m => m != null) })).filter(x => x.m != null).sort((a, b) => a.m - b.m);
  }
  function drop(d) { app.piece.doubts = app.piece.doubts.filter(x => x !== d); app.changed(); app.checkButton(); }
  function follow(m) { const i = doubts().findIndex(x => x.m === m); if (i >= 0 && reviewing) reviewing.i = i; }
  function go(i) {
    const list = doubts();
    if (!list.length) { reviewing = null; document.body.classList.remove('reviewing', 'fixing'); panel.className = 'review solo'; panel.replaceChildren(h('h2', {}, 'All checked'), h('p', {}, 'Every doubtful measure has been looked at.'), h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: () => ui.toggle(false) }, 'Start playing'))); app.paintMarks(); return; }
    reviewing.i = Math.max(0, Math.min(list.length - 1, i)); const { d, m } = list[reviewing.i];
    clef = null; sel = d.notes?.find(id => app.score.byId.has(id)) || d.ids.find(id => app.score.byId.has(id)); ui.refresh();
    const M = app.view.measureEls[m]; if (M) requestAnimationFrame(() => { app.view.shownSys = null; app.view.scrollTo(app.view.systems[M.system]); });
  }
  function review() {
    const list = doubts(); if (!list.length) return go(0);
    const cur = list[Math.min(reviewing.i, list.length - 1)], { d, m } = cur, M = app.score.measures[m], len = lengthProblem(app.score, m);
    const why = d.reasons.filter(r => r.why !== 'length' && (r.why !== 'gap' || holed(m, d))).map(r => r.why === 'gap' ? 'There’s a gap here. A note may be missing.' : r.text); if (len) why.unshift(len.text);
    const fresh = panel.hidden, fixing = document.body.classList.contains('fixing'); panel.hidden = false; document.body.classList.add('reviewing'); panel.className = 'review';
    const next = () => { const i = reviewing.i; drop(d); go(i); };
    const canvas = h('canvas');
    const words = h('div', {}, h('h2', {}, `Measure ${M.number}`), h('p', { class: 'muted small' }, `${reviewing.i + 1} of ${list.length} to check`), why.length ? h('ul', {}, why.map(t => h('li', {}, t))) : h('p', {}, 'This one adds up now.'),
      h('div', { class: 'row' }, h('button', { class: 'btn primary', type: 'button', onclick: next }, 'Looks right'),
        h('button', { class: 'btn', type: 'button', 'aria-pressed': fixing, onclick: () => { document.body.classList.toggle('fixing'); ui.refresh(); showNote(); } }, fixing ? 'Hide the tools' : 'Fix it'), h('button', { class: 'btn', type: 'button', onclick: () => go((reviewing.i + 1) % list.length) }, 'Later'),
        d.alt ? h('button', { class: 'btn', type: 'button', title: 'Swap in what the second reader saw, or go back', onclick: () => edit(() => swap(m, d)) }, swapped(d) ? 'Back to the first reading' : 'Try the other reading') : null,
        h('button', { class: 'btn quiet', type: 'button', title: 'The marks stay, so you can come back to them', onclick: () => ui.toggle(false) }, 'Stop checking')));
    panel.replaceChildren(words, h('figure', {}, canvas, h('figcaption', {}, 'From your page')));
    crop(canvas, m, d); if (fresh) app.view.shownSys = null;
  }
  // a hole, or the rest that now stands in it: one the reader didn't see on the page
  const holed = (m, d) => !!gapIn(app.score, m) || (d.notes || []).some(id => { const x = app.score.byId.get(id); return x && app.score.part.notes.some(n => n.m === m && n.rest && !n.wholeRest && n.voice === x.voice && !app.piece.info?.[n.id] && (n.t + n.dur === x.t || x.t + x.dur === n.t)); });
  const swapped = d => d.alt?.ids?.some(id => app.score.byId.has(id));
  // both readings keep their own note ids, so this still knows which is showing after an undo
  function swap(m, d) {
    const el = app.score.measures[m].els[app.score.partIndex], now = { xml: new XMLSerializer().serializeToString(el), D: app.score.D, keep: true };
    if (swapped(d)) return app.editor.useOther(m, d.first);
    d.first = now; const r = app.editor.useOther(m, d.alt); d.alt.ids = app.score.part.notes.filter(n => n.m === m).map(n => n.id);
    d.alt.xml = new XMLSerializer().serializeToString(app.score.measures[m].els[app.score.partIndex]); d.alt.D = app.score.D; d.alt.keep = true; d.ids = [...new Set([...d.ids, ...d.alt.ids])]; return r;
  }
  async function crop(canvas, m, d) {
    const info = app.piece.info || {}, ids = app.score.part.notes.filter(n => n.m === m).map(n => n.id).concat(d.ids), pts = ids.map(i => info[i]).filter(Boolean); if (!pts.length) { canvas.closest('figure').remove(); panel.classList.add('solo'); return; }
    const page = pts[0].page, on = pts.filter(p => p.page === page), size = 14;
    const x0 = Math.min(...on.map(p => p.x)) - size * 5, x1 = Math.max(...on.map(p => p.x)) + size * 5, y0 = Math.min(...on.map(p => p.y)) - size * 6, y1 = Math.max(...on.map(p => p.y)) + size * 6;
    const key = app.piece.id + '/' + page;
    if (!urls.has(key)) urls.set(key, (async () => { return app.pageBlobs?.[page - 1] || await library.getPage(app.piece.id, page) || null; })());
    const blob = await urls.get(key).catch(() => null); if (!blob) { urls.delete(key); canvas.closest('figure')?.remove(); panel.classList.add('solo'); return; }
    if (!canvas.isConnected) return;
    const w = x1 - x0, hh = y1 - y0, k = Math.min(3, Math.max(1, 900 / w)), c = canvas.getContext('2d', { willReadFrequently: true });
    // unpacked anew each time: an iPad throws away an unpacked picture it hasn't shown for a while and then draws nothing
    const ways = [async () => { const i = new Image(), u = URL.createObjectURL(blob); try { i.src = u; await i.decode(); return i; } finally { setTimeout(() => URL.revokeObjectURL(u), 4000); } }, () => createImageBitmap(blob)];
    let shown = false;
    for (const way of ways) {
      const img = await way().catch(() => null); if (!canvas.isConnected) return; if (!img) continue;
      canvas.width = w * k; canvas.height = hh * k; c.fillStyle = '#fff'; c.fillRect(0, 0, canvas.width, canvas.height); c.imageSmoothingQuality = 'high';
      const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, a = Math.max(0, x0), b = Math.max(0, y0), sw = Math.min(W, x1) - a, sh = Math.min(H, y1) - b; if (sw <= 0 || sh <= 0) break;      // only what's on the page
      c.drawImage(img, a, b, sw, sh, (a - x0) * k, (b - y0) * k, sw * k, sh * k); img.close?.();
      const d = c.getImageData(0, 0, canvas.width, canvas.height).data; let low = 255, high = 0; for (let i = 0; i < d.length; i += 44) { if (d[i] < low) low = d[i]; if (d[i] > high) high = d[i]; }
      if (high - low > 30) { shown = true; break; }
    }
    if (!shown) { canvas.replaceWith(h('p', { class: 'muted small' }, 'The picture of your page couldn’t be shown here.')); return; }
    // the reader knows roughly where along the line a note was: a light band shows it
    c.fillStyle = 'rgba(194,65,12,.18)'; const p = sel && info[sel]; if (p && p.page === page) c.fillRect((p.x - x0 - size * 1.4) * k, 0, size * 2.8 * k, canvas.height);
  }
  return ui;
}
