// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// Reads MuseScore's own files (.mscx, the score inside a .mscz) from versions 2, 3 and 4,
// and writes them as MusicXML, which is what the rest of the app works with.
//
// The versions differ mostly in how a measure is laid out: version 2 lists all voices in one
// run with <track> and <tick>; 3 and 4 put each voice in its own <voice>.

const DIV = 480;
const WHOLE = DIV * 4;
const TYPES = { long: 4, breve: 2, whole: 1, half: 1 / 2, quarter: 1 / 4, eighth: 1 / 8, '16th': 1 / 16, '32nd': 1 / 32, '64th': 1 / 64, '128th': 1 / 128 };
const STEP_OF = 'FCGDAEB';
const CLEFS = {
  G: ['G', 2, 0], G8va: ['G', 2, 1], G15ma: ['G', 2, 2], G8vb: ['G', 2, -1], 'G8vbo': ['G', 2, -1], G8vbp: ['G', 2, -1], G15mb: ['G', 2, -2], G1: ['G', 1, 0],
  F: ['F', 4, 0], F8va: ['F', 4, 1], F15ma: ['F', 4, 2], F8vb: ['F', 4, -1], F15mb: ['F', 4, -2], F3: ['F', 3, 0], F5: ['F', 5, 0], F_B: ['F', 3, 0], F_C: ['F', 5, 0],
  C1: ['C', 1, 0], C2: ['C', 2, 0], C3: ['C', 3, 0], C4: ['C', 4, 0], C5: ['C', 5, 0], PERC: ['percussion', 2, 0], PERC2: ['percussion', 2, 0],
};
const ARTIC = [[/staccatissimo/i, 'staccatissimo'], [/stacc/i, 'staccato'], [/tenuto/i, 'tenuto'], [/marcato/i, 'strong-accent'], [/accent|sforzato/i, 'accent']];
const ORNAMENT = [[/trill/i, 'trill-mark'], [/inverted.?mordent|prall(?!prall)/i, 'inverted-mordent'], [/mordent/i, 'mordent'], [/turn/i, 'turn']];
const DYNAMICS = new Set('p pp ppp pppp f ff fff ffff mp mf sf sfz sffz fz rf rfz fp sfp n'.split(' '));

const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const kids = (el, tag) => [...el.children].filter(c => !tag || c.tagName === tag);
const kid = (el, tag) => el && [...el.children].find(c => c.tagName === tag) || null;
const txt = (el, tag) => kid(el, tag)?.textContent.trim() ?? null;
const frac = s => { const [a, b] = String(s).split('/').map(Number); return b ? a / b : a || 0; };

function pitchOf(midi, tpc) {
  // tpc: MuseScore's "tonal pitch class", a position on the line of fifths (14 = C)
  const i = tpc + 1;
  const step = STEP_OF[((i % 7) + 7) % 7];
  const alter = Math.floor(i / 7) - 2;
  const base = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[step];
  return { step, alter, octave: Math.round((midi - alter - base) / 12) - 1 };
}

export function mscxToMusicXML(doc) {
  const root = doc.documentElement;
  if (root.tagName !== 'museScore') throw new Error('This isn’t a MuseScore score.');
  const version = parseFloat(root.getAttribute('version')) || 0;
  if (version < 2) throw new Error('This file is from a very old MuseScore (1.x). Open it in a newer MuseScore and save it again.');
  const score = kid(root, 'Score') || root;
  const staffEls = kids(score, 'Staff');
  const parts = kids(score, 'Part').map((p, i) => {
    const inst = kid(p, 'Instrument');
    return { id: `P${i + 1}`, name: txt(p, 'trackName') || txt(inst, 'longName') || 'Music',
      staves: kids(p, 'Staff').map(s => ({ id: s.getAttribute('id'), clef: txt(s, 'defaultClef') || 'G' })),
      instClefs: inst ? kids(inst, 'clef').concat(kids(inst, 'concertClef')) : [],
      transpose: +(txt(inst, 'transposeChromatic') || 0) };
  });
  // staff ids are missing from <Part><Staff> in some files: number them in order
  let n = 0;
  for (const p of parts) for (const [k, s] of p.staves.entries()) {
    n++; s.id = s.id || String(n);
    s.el = staffEls.find(e => e.getAttribute('id') === String(n)) || staffEls[n - 1];
    const c = p.instClefs.find(c => (c.getAttribute('staff') || '1') === String(k + 1));
    if (c && s.clef === 'G') s.clef = c.textContent.trim() || s.clef;
  }

  // title and composer: the text frame at the top, else the file's own details
  const meta = name => { const m = kids(score, 'metaTag').find(m => m.getAttribute('name') === name); return m?.textContent.trim() || ''; };
  const styleText = want => {
    for (const box of staffEls[0] ? kids(staffEls[0], 'VBox') : []) for (const t of kids(box, 'Text')) if ((txt(t, 'style') || '').toLowerCase() === want) return txt(t, 'text') || '';
    return '';
  };
  const title = styleText('title') || meta('workTitle'), composer = styleText('composer') || meta('composer');

  // voltas and other lines that name their end by id (version 2)
  let xml = '';
  for (const p of parts) xml += writePart(p, version);
  return `<?xml version="1.0" encoding="UTF-8"?>\n<score-partwise version="4.0">`
    + (title ? `<work><work-title>${esc(title)}</work-title></work>` : '')
    + `<identification>${composer ? `<creator type="composer">${esc(composer)}</creator>` : ''}<encoding><software>Notably Sheet Music Trainer (from MuseScore ${esc(txt(root, 'programVersion') || version)})</software></encoding></identification>`
    + `<part-list>${parts.map(p => `<score-part id="${p.id}"><part-name>${esc(p.name)}</part-name></score-part>`).join('')}</part-list>${xml}</score-partwise>`;
}

function writePart(part, version) {
  // read every staff into measures of timed events, then write them out side by side
  const staves = part.staves.filter(s => s.el).map((s, i) => readStaff(s, i + 1, version));
  const count = Math.max(0, ...staves.map(s => s.length));
  let out = `<part id="${part.id}">`, num = 0;
  for (let m = 0; m < count; m++) {
    const here = staves.map(s => s[m]).filter(Boolean);
    const first = here[0];
    const pickup = m === 0 && first.len < first.nominal;
    if (!pickup) num++;
    out += `<measure number="${pickup ? 0 : num}"${pickup || first.irregular ? ' implicit="yes"' : ''}>`;
    if (first.breakBefore) out += '<print new-system="yes"/>';
    if (first.startRepeat || first.voltaStart) out += `<barline location="left">${first.startRepeat ? '<bar-style>heavy-light</bar-style>' : ''}${first.voltaStart ? `<ending number="${esc(first.voltaStart)}" type="start"/>` : ''}${first.startRepeat ? '<repeat direction="forward"/>' : ''}</barline>`;
    // attributes at the start of the measure
    const key = here.map(s => s.events.find(e => e.kind === 'key' && e.at === 0)).find(Boolean);
    const time = here.map(s => s.events.find(e => e.kind === 'time')).find(Boolean);
    const clefs = here.flatMap((s, i) => {
      const c = s.events.find(e => e.kind === 'clef' && e.at === 0);
      const def = m === 0 ? (c?.clef || part.staves[i].clef) : c?.clef;
      return def ? [[i + 1, def]] : [];
    });
    if (m === 0 || key || time || clefs.length) {
      out += '<attributes>' + (m === 0 ? `<divisions>${DIV}</divisions>` : '')
        + (key || m === 0 ? `<key><fifths>${key?.fifths ?? 0}</fifths></key>` : '')
        + (time || m === 0 ? `<time><beats>${time?.n ?? 4}</beats><beat-type>${time?.d ?? 4}</beat-type></time>` : '')
        + (m === 0 && staves.length > 1 ? `<staves>${staves.length}</staves>` : '')
        + clefs.map(([i, c]) => clefXml(i, c, staves.length)).join('')
        + (m === 0 && part.transpose ? `<transpose><chromatic>${part.transpose}</chromatic></transpose>` : '')
        + '</attributes>';
    }
    let cursor = 0;
    const moveTo = t => { const d = Math.round(t - cursor); if (d < 0) out += `<backup><duration>${-d}</duration></backup>`; if (d > 0) out += `<forward><duration>${d}</duration></forward>`; cursor = t; };
    here.forEach((s, si) => {
      const voices = [...new Set(s.events.filter(e => e.kind === 'chord' || e.kind === 'rest').map(e => e.voice))].sort();
      const side = s.events.filter(e => ['dyn', 'tempo', 'words', 'harmony', 'jump', 'clef'].includes(e.kind) && !(e.kind === 'clef' && e.at === 0));
      const bounds = new Map();
      for (const v of voices) for (const e of s.events) if (e.voice === v && (e.kind === 'chord' || e.kind === 'rest') && !e.grace && !bounds.has(e.at)) bounds.set(e.at, v);
      for (const v of voices) {
        const evs = s.events.filter(e => e.voice === v && (e.kind === 'chord' || e.kind === 'rest'));
        for (const e of evs) {
          if (!e.grace || cursor !== e.at) moveTo(e.at);
          for (let k = 0; k < side.length; k++) if (side[k].at === e.at && bounds.get(e.at) === v) { out += sideXml(side[k], si + 1, staves.length); side.splice(k--, 1); }
          out += noteXml(e, si + 1, staves.length);
          if (!e.grace) cursor += e.dur;
        }
      }
      for (const e of side) { moveTo(Math.min(e.at, s.len)); out += sideXml(e, si + 1, staves.length); }
    });
    if (cursor !== first.len) moveTo(first.len);
    if (first.endRepeat || first.voltaEnd || first.finalBar || first.doubleBar) {
      out += `<barline location="right">${first.endRepeat || first.finalBar ? '<bar-style>light-heavy</bar-style>' : first.doubleBar ? '<bar-style>light-light</bar-style>' : ''}`
        + (first.voltaEnd ? `<ending number="${esc(first.voltaEnd)}" type="${first.endRepeat ? 'stop' : 'discontinue'}"/>` : '')
        + (first.endRepeat ? `<repeat direction="backward"${first.endRepeat > 2 ? ` times="${first.endRepeat}"` : ''}/>` : '') + '</barline>';
    }
    out += '</measure>';
  }
  return out + '</part>';
}

const clefXml = (staff, name, staves) => {
  const [sign, line, oct] = CLEFS[name] || CLEFS.G;
  return `<clef${staves > 1 ? ` number="${staff}"` : ''}><sign>${sign}</sign><line>${line}</line>${oct ? `<clef-octave-change>${oct}</clef-octave-change>` : ''}</clef>`;
};

function sideXml(e, staff, staves) {
  const st = staves > 1 ? `<staff>${staff}</staff>` : '';
  if (e.kind === 'clef') return `<attributes>${clefXml(staff, e.clef, staves)}</attributes>`;
  if (e.kind === 'dyn') return `<direction placement="below"><direction-type><dynamics>${DYNAMICS.has(e.name) ? `<${e.name}/>` : `<other-dynamics>${esc(e.name)}</other-dynamics>`}</dynamics></direction-type>${st}</direction>`;
  if (e.kind === 'tempo') return `<direction placement="above"><direction-type>${e.unit ? `<metronome><beat-unit>${e.unit}</beat-unit>${e.dot ? '<beat-unit-dot/>' : ''}<per-minute>${e.shown}</per-minute></metronome>` : `<words font-weight="bold">${esc(e.text)}</words>`}</direction-type>${st}<sound tempo="${+(e.qpm.toFixed(2))}"/></direction>`;
  if (e.kind === 'words') return `<direction placement="${e.below ? 'below' : 'above'}"><direction-type><words${e.italic ? ' font-style="italic"' : ''}>${esc(e.text)}</words></direction-type>${st}</direction>`;
  if (e.kind === 'jump') return `<direction placement="above"><direction-type>${e.sign ? `<${e.sign}/>` : `<words>${esc(e.text)}</words>`}</direction-type>${st}<sound ${e.sound}/></direction>`;
  if (e.kind === 'harmony') {
    const r = pitchOf(60, e.root), b = e.bass != null ? pitchOf(60, e.bass) : null;
    const [kind, shown] = harmonyKind(e.name);
    return `<harmony><root><root-step>${r.step}</root-step>${r.alter ? `<root-alter>${r.alter}</root-alter>` : ''}</root><kind text="${esc(shown)}">${kind}</kind>${b ? `<bass><bass-step>${b.step}</bass-step>${b.alter ? `<bass-alter>${b.alter}</bass-alter>` : ''}</bass>` : ''}${st}</harmony>`;
  }
  return '';
}
function harmonyKind(name) {
  const n = (name || '').trim();
  const table = { '': 'major', m: 'minor', '-': 'minor', min: 'minor', 7: 'dominant', maj7: 'major-seventh', Maj7: 'major-seventh', m7: 'minor-seventh', dim: 'diminished', dim7: 'diminished-seventh', aug: 'augmented', '+': 'augmented', sus4: 'suspended-fourth', sus: 'suspended-fourth', sus2: 'suspended-second', 6: 'major-sixth', m6: 'minor-sixth', 9: 'dominant-ninth' };
  return [table[n] || 'other', n];
}

function noteXml(e, staff, staves) {
  const st = staves > 1 ? `<staff>${e.toStaff || staff}</staff>` : '';
  const voice = `<voice>${(staff - 1) * 4 + e.voice + 1}</voice>`;
  const tup = e.tuplet ? `<time-modification><actual-notes>${e.tuplet.actual}</actual-notes><normal-notes>${e.tuplet.normal}</normal-notes></time-modification>` : '';
  const type = e.type ? `<type>${e.type}</type>${'<dot/>'.repeat(e.dots)}` : '';
  const beam = '';
  const tupMark = e.tupStart ? '<tuplet type="start" bracket="yes"/>' : e.tupStop ? '<tuplet type="stop"/>' : '';
  if (e.kind === 'rest') return `<note${e.hidden ? ' print-object="no"' : ''}><rest${e.whole ? ' measure="yes"' : ''}/><duration>${e.dur}</duration>${voice}${type}${tup}${st}${tupMark || e.fermata ? `<notations>${tupMark}${e.fermata ? '<fermata/>' : ''}</notations>` : ''}</note>`;
  return e.notes.map((nt, i) => {
    const p = pitchOf(nt.midi, nt.tpc);
    const nota = (nt.tieStop ? '<tied type="stop"/>' : '') + (nt.tieStart ? '<tied type="start"/>' : '')
      + (i === 0 ? e.slurs.map(s => `<slur type="${s.type}" number="${s.n}"/>`).join('') + tupMark : '')
      + (i === 0 && e.ornaments.length ? `<ornaments>${e.ornaments.map(o => `<${o}/>`).join('')}</ornaments>` : '')
      + (nt.fingers.length ? `<technical>${nt.fingers.map(f => `<fingering>${esc(f)}</fingering>`).join('')}</technical>` : '')
      + (i === 0 && e.artics.length ? `<articulations>${e.artics.map(a => `<${a}/>`).join('')}</articulations>` : '')
      + (i === 0 && e.fermata ? '<fermata/>' : '') + (e.arpeggio ? '<arpeggiate/>' : '');
    return `<note>${e.grace ? `<grace${e.grace === 'acciaccatura' ? ' slash="yes"' : ''}/>` : ''}${i ? '<chord/>' : ''}<pitch><step>${p.step}</step>${p.alter ? `<alter>${p.alter}</alter>` : ''}<octave>${p.octave}</octave></pitch>`
      + (e.grace ? '' : `<duration>${e.dur}</duration>`) + (nt.tieStop ? '<tie type="stop"/>' : '') + (nt.tieStart ? '<tie type="start"/>' : '')
      + voice + type + (nt.accidental ? `<accidental>${nt.accidental}</accidental>` : '') + tup + st + beam
      + (nota ? `<notations>${nota}</notations>` : '')
      + (i === 0 ? e.lyrics.map((l, k) => `<lyric number="${k + 1}"><syllabic>${l.syl}</syllabic><text>${esc(l.text)}</text></lyric>`).join('') : '') + '</note>';
  }).join('');
}

function readStaff(staff, staffNo, version) {
  const out = [];
  let tick = 0, nominal = WHOLE, endingOpen = null;
  const slurNo = new Map(), tieIds = new Set(), voltaIds = new Map();
  let pendingBreak = false, voltaLeft = null;
  for (const me of kids(staff.el, 'Measure')) {
    const M = { events: [], len: 0, nominal: 0 };
    // the time signature can change here
    const ts = me.querySelector(':scope > TimeSig, :scope > voice > TimeSig');
    if (ts) nominal = WHOLE * (+txt(ts, 'sigN')) / (+txt(ts, 'sigD'));
    M.nominal = nominal;
    M.len = me.getAttribute('len') ? Math.round(WHOLE * frac(me.getAttribute('len'))) : nominal;
    M.irregular = !!txt(me, 'irregular') && txt(me, 'irregular') !== '0';
    M.startRepeat = !!kid(me, 'startRepeat');
    const er = kid(me, 'endRepeat'); if (er) M.endRepeat = +er.textContent || 2;
    M.breakBefore = pendingBreak; pendingBreak = false;
    for (const lb of me.querySelectorAll('LayoutBreak')) if (['line', 'page'].includes(txt(lb, 'subtype'))) pendingBreak = true;
    if (voltaLeft) { if (--voltaLeft.n === 0) { M.voltaEnd = voltaLeft.name; voltaLeft = null; } }

    const voiceEls = kids(me, 'voice');
    const runs = voiceEls.length ? voiceEls.map((v, i) => ({ v: i, els: kids(v) })) : [{ v: null, els: kids(me) }];
    const tupletById = new Map();
    for (const run of runs) {
      let at = 0, voice = run.v ?? 0, stack = [];
      for (const el of run.els) {
        const tag = el.tagName;
        if (tag === 'tick') { at = +el.textContent * (DIV / 480) - tick; continue; }
        if (tag === 'move') { continue; }
        if (tag === 'location') { const f = txt(el, 'fractions'); if (f) at += WHOLE * frac(f); continue; }
        if (tag === 'KeySig') { M.events.push({ kind: 'key', at, fifths: +(txt(el, 'accidental') ?? txt(el, 'concertKey') ?? txt(el, 'actualKey') ?? 0) }); continue; }
        if (tag === 'TimeSig') { M.events.push({ kind: 'time', at, n: +txt(el, 'sigN'), d: +txt(el, 'sigD') }); continue; }
        if (tag === 'Clef') { const c = txt(el, 'concertClefType'); if (c) M.events.push({ kind: 'clef', at, clef: c }); continue; }
        if (tag === 'Dynamic') { M.events.push({ kind: 'dyn', at, name: txt(el, 'subtype') || 'mf' }); continue; }
        if (tag === 'Tempo') { M.events.push(tempoEvent(el, at)); continue; }
        if (tag === 'StaffText' || tag === 'SystemText' || tag === 'Expression') { const t = plain(kid(el, 'text')); if (t) M.events.push({ kind: 'words', at, text: t, italic: tag === 'Expression', below: tag === 'Expression' || txt(el, 'placement') === 'below' }); continue; }
        if (tag === 'Harmony') { const h = kid(el, 'harmonyInfo') || el; const r = txt(h, 'root'); if (r != null) M.events.push({ kind: 'harmony', at, root: +r, name: txt(h, 'name') || '', bass: txt(h, 'base') ?? txt(h, 'bass') }); continue; }
        if (tag === 'Marker' || tag === 'Jump') { const j = jumpEvent(el, tag, at); if (j) M.events.push(j); continue; }
        if (tag === 'BarLine') { const s = txt(el, 'subtype'); if (s === 'end') M.finalBar = true; if (s === 'double') M.doubleBar = true; if (s === 'start-repeat') M.startRepeat = true; if (s === 'end-repeat') M.endRepeat ||= 2; continue; }
        if (tag === 'Volta' && version < 3) { voltaIds.set(el.getAttribute('id'), true); M.voltaStart = txt(el, 'endings') || '1'; endingOpen = { name: M.voltaStart, id: el.getAttribute('id') }; continue; }
        if (tag === 'endSpanner') { if (endingOpen && el.getAttribute('id') === endingOpen.id) { const prev = at === 0 && out.length ? out[out.length - 1] : M; prev.voltaEnd = endingOpen.name; endingOpen = null; } continue; }
        if (tag === 'Spanner' && el.getAttribute('type') === 'Volta') {
          const v = kid(el, 'Volta'), next = kid(el, 'next');
          if (v && next) { M.voltaStart = txt(v, 'endings') || '1'; const len = +(next.querySelector('measures')?.textContent || 1); if (len <= 1) M.voltaEnd = M.voltaStart; else voltaLeft = { name: M.voltaStart, n: len - 1 }; }
          continue;
        }
        if (tag === 'Tuplet') {
          const t = { actual: +txt(el, 'actualNotes'), normal: +txt(el, 'normalNotes'), parent: stack[stack.length - 1] || null, first: true };
          t.ratio = (t.normal / t.actual) * (t.parent?.ratio || 1);
          if (version < 3) tupletById.set(el.getAttribute('id'), t); else stack.push(t);
          continue;
        }
        if (tag === 'endTuplet') { const t = stack.pop(); if (t?.last) t.last.tupStop = true; continue; }
        if (tag !== 'Chord' && tag !== 'Rest') continue;

        if (run.v == null) voice = (+(txt(el, 'track') || 0)) % 4;
        const tupId = version < 3 ? txt(el, 'Tuplet') : null;
        const tuplet = tupId ? tupletById.get(tupId) : stack[stack.length - 1] || null;
        const type = txt(el, 'durationType'), dots = +(txt(el, 'dots') || 0);
        const e = { kind: tag === 'Chord' ? 'chord' : 'rest', at: Math.round(at), voice, dots, slurs: [], artics: [], ornaments: [], lyrics: [] };
        const move = +(txt(el, 'move') || txt(el, 'staffMove') || 0); if (move) e.toStaff = staffNo + move;
        if (type === 'measure') {
          e.whole = true; e.type = null;
          e.dur = Math.round(WHOLE * frac(txt(el, 'duration') || `${M.len}/${WHOLE}`));
        } else {
          e.type = type; const base = WHOLE * TYPES[type] * (2 - 1 / 2 ** dots);
          e.dur = Math.round(base * (tuplet?.ratio || 1));
        }
        e.hidden = txt(el, 'visible') === '0';
        if (tuplet) { e.tuplet = tuplet; if (tuplet.first) { e.tupStart = true; tuplet.first = false; } tuplet.last = e; }
        for (const g of ['acciaccatura', 'appoggiatura', 'grace4', 'grace16', 'grace32', 'grace8after', 'grace16after', 'grace32after']) if (kid(el, g)) e.grace = g;
        if (el.querySelector(':scope > Fermata')) e.fermata = true;
        if (kid(el, 'Arpeggio')) e.arpeggio = true;
        for (const a of kids(el, 'Articulation').concat(kids(el, 'Ornament'))) {
          const s = txt(a, 'subtype') || '';
          if (/fermata/i.test(s)) e.fermata = true;
          else { const o = ORNAMENT.find(([r]) => r.test(s)), r = ARTIC.filter(([x]) => x.test(s)).map(x => x[1]); if (o) e.ornaments.push(o[1]); else for (const x of r.includes('staccatissimo') ? r.filter(q => q !== 'staccato') : r) e.artics.push(x); }
        }
        for (const l of kids(el, 'Lyrics')) e.lyrics.push({ text: plain(kid(l, 'text')), syl: txt(l, 'syllabic') || 'single' });
        // slurs: version 2 names them by id, later versions say how far the other end is
        for (const s of kids(el, 'Slur').concat(kids(el, 'Spanner').filter(s => s.getAttribute('type') === 'Slur'))) {
          const start = version < 3 ? s.getAttribute('type') === 'start' : !!kid(s, 'next');
          const id = version < 3 ? s.getAttribute('id') : 'v' + voice;
          if (start) { let k = 1; while ([...slurNo.values()].includes(k)) k++; if (k <= 6) { slurNo.set(id + (version < 3 ? '' : '#' + k), k); e.slurs.push({ type: 'start', n: k }); } }
          else { const key = version < 3 ? id : [...slurNo.keys()].find(k => k.startsWith(id + '#')); const k = slurNo.get(key); if (k) { slurNo.delete(key); e.slurs.push({ type: 'stop', n: k }); } }
        }
        if (e.kind === 'chord') {
          e.notes = kids(el, 'Note').map(nt => {
            const sp = kids(nt, 'Spanner').filter(s => s.getAttribute('type') === 'Tie');
            const tieEl = kid(nt, 'Tie');
            if (tieEl?.getAttribute('id')) tieIds.add(tieEl.getAttribute('id'));
            const acc = txt(kid(nt, 'Accidental'), 'subtype');
            return {
              midi: +txt(nt, 'pitch'), tpc: +(txt(nt, 'tpc') ?? 14),
              tieStart: !!tieEl || sp.some(s => kid(s, 'next')),
              tieStop: sp.some(s => kid(s, 'prev')) || kids(nt, 'endSpanner').some(s => tieIds.has(s.getAttribute('id'))),
              accidental: acc ? ({ sharp: 'sharp', flat: 'flat', natural: 'natural', 'double sharp': 'double-sharp', 'double flat': 'flat-flat', accidentalSharp: 'sharp', accidentalFlat: 'flat', accidentalNatural: 'natural', accidentalDoubleSharp: 'double-sharp', accidentalDoubleFlat: 'flat-flat' })[acc] || null : null,
              fingers: kids(nt, 'Fingering').map(f => plain(kid(f, 'text'))).filter(Boolean),
            };
          }).sort((a, b) => a.midi - b.midi);
          if (!e.notes.length) continue;
        }
        M.events.push(e);
        if (!e.grace) at += WHOLE * (type === 'measure' ? e.dur / WHOLE : TYPES[type] * (2 - 1 / 2 ** dots) * (tuplet?.ratio || 1));
      }
    }
    for (const t of tupletById.values()) if (t.last) t.last.tupStop = true;
    // grace notes written before the note they lead into share its place
    out.push(M);
    tick += M.len;
  }
  return out;
}

const plain = el => el ? el.textContent.replace(/\s+/g, ' ').trim() : '';
function tempoEvent(el, at) {
  const qpm = (+txt(el, 'tempo') || 2) * 60;
  const raw = kid(el, 'text'); const s = raw ? new XMLSerializer().serializeToString(raw) : '';
  const m = /metNote(Half|Quarter|8th|Eighth)/.exec(s), dot = /metAugmentationDot/.test(s), num = /=\s*(?:<[^>]*>|\s)*([\d.]+)/.exec(s);
  if (m && num) return { kind: 'tempo', at, qpm, unit: { Half: 'half', Quarter: 'quarter', '8th': 'eighth', Eighth: 'eighth' }[m[1]], dot, shown: num[1] };
  const t = plain(raw).replace(/met\w+/g, '').trim();
  return t ? { kind: 'tempo', at, qpm, text: t } : { kind: 'tempo', at, qpm, unit: 'quarter', shown: Math.round(qpm) };
}
function jumpEvent(el, tag, at) {
  const label = (txt(el, 'label') || '').toLowerCase(), text = plain(kid(el, 'text')), jumpTo = (txt(el, 'jumpTo') || '').toLowerCase();
  if (tag === 'Marker') {
    if (label.includes('segno') || label === 'varsegno') return { kind: 'jump', at, sign: 'segno', sound: 'segno="segno"' };
    if (label === 'fine') return { kind: 'jump', at, text: 'Fine', sound: 'fine="yes"' };
    if (label.includes('tocoda') || /to coda/i.test(text)) return { kind: 'jump', at, text: 'To Coda', sound: 'tocoda="coda"' };
    if (label.startsWith('coda') || label === 'codab') return { kind: 'jump', at, sign: 'coda', sound: 'coda="coda"' };
    return null;
  }
  if (jumpTo === 'start') return { kind: 'jump', at: 1e9, text: text || 'D.C.', sound: 'dacapo="yes"' };
  if (jumpTo.includes('segno')) return { kind: 'jump', at: 1e9, text: text || 'D.S.', sound: 'dalsegno="segno"' };
  return null;
}
