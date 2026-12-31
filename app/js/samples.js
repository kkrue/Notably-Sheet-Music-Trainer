// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// A few starter pieces, all long out of copyright, written in a small shorthand:
// note, octave and length (w h q e s, a dot for dotted); + joins a chord; r is a rest; | ends a measure.
const LEN = { w: ['whole', 4], h: ['half', 2], q: ['quarter', 1], e: ['eighth', .5], s: ['16th', .25] };
const PIECES = [
  { id: 'ode', title: 'Ode to Joy', composer: 'Ludwig van Beethoven', level: 'First steps', key: 0, time: [4, 4], tempo: 96,
    right: 'E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | E4q. D4e D4h | E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q. C4e C4h | D4q D4q E4q C4q | D4q E4e F4e E4q C4q | D4q E4e F4e E4q D4q | C4q D4q G3h | E4q E4q F4q G4q | G4q F4q E4q D4q | C4q C4q D4q E4q | D4q. C4e C4h',
    left: 'C3w | G3w | C3w | G3w | C3w | G3w | C3w | G3h C3h | G3w | G3w | G3w | C3h G3h | C3w | G3w | C3w | G3h C3h' },
  { id: 'twinkle', title: 'Twinkle, Twinkle, Little Star', composer: 'French folk tune', level: 'First steps', key: 0, time: [4, 4], tempo: 100,
    right: 'C4q C4q G4q G4q | A4q A4q G4h | F4q F4q E4q E4q | D4q D4q C4h | G4q G4q F4q F4q | E4q E4q D4h | G4q G4q F4q F4q | E4q E4q D4h | C4q C4q G4q G4q | A4q A4q G4h | F4q F4q E4q E4q | D4q D4q C4h',
    left: 'C3+E3+G3w | F3+A3h C3+E3+G3h | B2+D3h C3+E3h | G2+B2h C3+E3h | C3+E3h B2+D3h | C3+E3h G2+B2h | C3+E3h B2+D3h | C3+E3h G2+B2h | C3+E3+G3w | F3+A3h C3+E3+G3h | B2+D3h C3+E3h | G2+B2h C3+E3h' },
  { id: 'minuet', title: 'Minuet in G (opening)', composer: 'Christian Petzold', level: 'A little harder', key: 1, time: [3, 4], tempo: 104,
    right: 'D5q G4e A4e B4e C5e | D5q G4q G4q | E5q C5e D5e E5e F#5e | G5q G4q G4q | C5q D5e C5e B4e A4e | B4q C5e B4e A4e G4e | F#4q G4e A4e B4e G4e | A4h. | D5q G4e A4e B4e C5e | D5q G4q G4q | E5q C5e D5e E5e F#5e | G5q G4q G4q | C5q D5e C5e B4e A4e | B4q C5e B4e A4e G4e | A4q B4e A4e G4e F#4e | G4h.',
    left: 'G3+B3+D4h A3q | B3h. | C4h. | B3h. | A3h. | G3h. | D4q B3q G3q | D4q D3e C4e B3e A3e | B3h A3q | G3q B3q G3q | C4h. | B3q C4e B3e A3e G3e | A3h F#3q | G3h B3q | C4q D4q D3q | G3h G2q' },
];
export const samples = PIECES.map(({ id, title, composer, level }) => ({ id, title, composer, level }));

export function sampleXml(id) {
  const p = PIECES.find(x => x.id === id), D = 4, beatsPer = p.time[0] * 4 / p.time[1];
  const hand = (s, staff) => s.split('|').map(m => {
    let at = 0; const list = m.trim().split(/\s+/).map(tok => {
      const [, names, l, dot] = /^(.*?)([whqes])(\.?)$/.exec(tok), q = LEN[l][1] * (dot ? 1.5 : 1), o = { names, type: LEN[l][0], dot: !!dot, q, at }; at += q; return o;
    });
    // eighths are joined beat by beat
    list.forEach((o, i) => { const same = (a, b) => a && b && a.q < 1 && b.q < 1 && Math.floor(a.at) === Math.floor(b.at); const b = same(list[i - 1], o), a = same(o, list[i + 1]); o.beam = b && a ? 'continue' : b ? 'end' : a ? 'begin' : null; });
    return list.map(o => {
      const tail = `<duration>${o.q * D}</duration><voice>${staff === 1 ? 1 : 5}</voice><type>${o.type}</type>${o.dot ? '<dot/>' : ''}<staff>${staff}</staff>`;
      if (o.names === 'r') return `<note><rest/>${tail}</note>`;
      return o.names.split('+').map((n, i) => { const [, st, ac, oc] = /^([A-G])([#b]?)(\d)$/.exec(n); return `<note>${i ? '<chord/>' : ''}<pitch><step>${st}</step>${ac ? `<alter>${ac === '#' ? 1 : -1}</alter>` : ''}<octave>${oc}</octave></pitch>${tail}${o.beam && !i ? `<beam number="1">${o.beam}</beam>` : ''}</note>`; }).join('');
    }).join('');
  });
  const R = hand(p.right, 1), L = hand(p.left, 2);
  return `<?xml version="1.0" encoding="UTF-8"?><score-partwise version="4.0"><work><work-title>${p.title}</work-title></work><identification><creator type="composer">${p.composer}</creator></identification><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">`
    + R.map((r, i) => `<measure number="${i + 1}">${i ? '' : `<attributes><divisions>${D}</divisions><key><fifths>${p.key}</fifths></key><time><beats>${p.time[0]}</beats><beat-type>${p.time[1]}</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes><direction><direction-type><words/></direction-type><sound tempo="${p.tempo}"/></direction>`}${r}<backup><duration>${beatsPer * D}</duration></backup>${L[i]}${i === R.length - 1 ? '<barline location="right"><bar-style>light-heavy</bar-style></barline>' : ''}</measure>`).join('') + '</part></score-partwise>';
}
