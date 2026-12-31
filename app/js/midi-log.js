// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// For troubleshooting, and only in developer mode: a running list of what the MIDI keyboard sent, what the
// app made of it, and what it was waiting for. It stays in memory unless it's saved or copied.
const MOST = 2000, LETTERS = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
export const keyName = m => LETTERS[m % 12] + (Math.floor(m / 12) - 1);

export function createMidiLog() {
  let on = false, lines = [], started = '';
  const add = text => { if (!on) return; lines.push((performance.now() / 1000).toFixed(3).padStart(10) + '  ' + text); if (lines.length > MOST) lines.splice(0, 500); };
  addEventListener('error', e => add(`ERROR ${e.message} (${(e.filename || '').split('/').pop()}:${e.lineno})`));
  addEventListener('unhandledrejection', e => add('ERROR ' + (e.reason?.stack || e.reason)));
  document.addEventListener('visibilitychange', () => add(document.hidden ? 'page hidden' : 'page showing again'));
  addEventListener('blur', () => add('page lost focus')); addEventListener('focus', () => add('page has focus'));
  return {
    add,
    // record, or not; either way start from nothing
    keep(v) { on = v; lines = []; started = new Date().toString(); },
    get count() { return lines.length; },
    text: about => [...about, 'Recording since: ' + started, 'Browser: ' + navigator.userAgent, '', '   seconds  what happened', ...lines].join('\n'),
  };
}
