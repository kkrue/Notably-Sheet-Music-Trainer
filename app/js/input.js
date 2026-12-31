// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC. (Shared with Notably Keyboard Trainer and Notably Whistler.)
// Input: MIDI keyboards and the computer keyboard. Both produce the same events:
// noteOn(midi, source) and noteOff(midi, source). The on-screen piano calls
// press()/release() on this object too, so everything downstream sees one stream.

const CODE_TO_SEMI = {
  KeyA: 0, KeyW: 1, KeyS: 2, KeyE: 3, KeyD: 4, KeyF: 5, KeyT: 6, KeyG: 7, KeyY: 8, KeyH: 9, KeyU: 10, KeyJ: 11,
  KeyK: 12, KeyO: 13, KeyL: 14, KeyP: 15, Semicolon: 16, Quote: 17,
};

// How many data bytes follow each kind of message
const dataBytes = st => st >= 0xf0 ? { 0xf1: 1, 0xf2: 2, 0xf3: 1 }[st] ?? 0 : (st & 0xe0) === 0xc0 ? 1 : 2;
// Browsers should hand over one message at a time, but the iPad can pack several together (the notes
// of a chord, say), and may leave out a status byte that's the same as the one before.
export function splitMidi(data) {
  const out = []; let st = 0, i = 0;
  while (i < data.length) {
    const b = data[i];
    if (b >= 0xf8) { i++; continue; }                               // clock and the like, which may turn up anywhere
    if (b === 0xf0) { while (i < data.length && data[i] !== 0xf7) i++; i++; st = 0; continue; }
    if (b >= 0x80) { st = b; i++; } else if (!st) { i++; continue; }
    const msg = [st], n = dataBytes(st);
    while (msg.length <= n && i < data.length) { if (data[i] >= 0xf8) { i++; continue; } if (data[i] >= 0x80) break; msg.push(data[i++]); }
    if (msg.length > n) out.push(msg);
    if (st >= 0xf0) st = 0;
  }
  return out;
}

// trace: told about every MIDI event, for troubleshooting
export function createInput({ onNoteOn, onNoteOff, onStatus, trace }) {
  const held = new Map();            // midi -> source
  let access = null, asking = false, deviceFilter = 'all', midiEnabled = false;
  let computerEnabled = true, computerBase = 60, blocked = () => false;
  let status = { state: 'off', devices: [] };

  // t: when the key went down (performance.now() time); MIDI and key events carry their own
  const on = (m, src, t = performance.now()) => { if (held.has(m)) return; held.set(m, src); onNoteOn(m, src, t); };
  const off = (m, src) => { if (!held.has(m)) return; held.delete(m); onNoteOff(m, src); };

  function setStatus(s) { status = s; onStatus?.(s); }

  // ---------- MIDI ----------
  function handleMessage(e) {
    trace?.('data', e.data);
    for (const [st, d1, d2] of splitMidi(e.data)) {
      const cmd = st & 0xf0;
      if (cmd === 0x90 && d2 > 0) { if (held.has(d1)) trace?.('held', d1); on(d1, 'midi', e.timeStamp || performance.now()); }
      else if (cmd === 0x80 || (cmd === 0x90 && d2 === 0)) off(d1, 'midi');
    }
  }
  // Not every browser says when a keyboard comes or goes, so have a look every 2 seconds too
  let seen = '';
  const look = () => [...access.inputs.values()].map(i => i.id + i.state).join();
  setInterval(() => { if (access && midiEnabled && look() !== seen) bindInputs(); }, 2000);
  function bindInputs() {
    if (!access) return;
    const devices = [];
    for (const inp of access.inputs.values()) {
      const use = deviceFilter === 'all' || deviceFilter === inp.id;
      inp.onmidimessage = use ? handleMessage : null;
      devices.push({ id: inp.id, name: inp.name || 'MIDI keyboard', active: use && inp.state !== 'disconnected' });
    }
    const connected = devices.filter(d => d.active);
    if (!connected.length) for (const [m, src] of [...held]) if (src === 'midi') off(m, src);   // a keyboard that's gone can't let go of its keys
    seen = look();
    setStatus({ state: connected.length ? 'ok' : 'nodevice', devices });
    trace?.('devices', devices);
  }

  async function enableMidi(device = 'all') {
    deviceFilter = device; midiEnabled = true;
    // (the MIDIWeb app has MIDI on http pages too)
    if (!navigator.requestMIDIAccess && !window.isSecureContext) return setStatus({ state: 'insecure', devices: [] });
    if (!navigator.requestMIDIAccess) return setStatus({ state: 'unsupported', devices: [] });
    if (asking) return;
    if (!access) {
      asking = true; setStatus({ state: 'asking', devices: [] });
      try {
        access = await navigator.requestMIDIAccess({ sysex: false });
        access.onstatechange = () => midiEnabled && bindInputs();
      } catch {
        asking = false; watch(); return midiEnabled && setStatus({ state: 'denied', devices: [] });
      }
      asking = false; if (!midiEnabled) return;
    }
    bindInputs();
  }
  // If it's allowed later in the browser's settings, connect without being asked
  let watching = false;
  async function watch() { if (watching) return; try { const p = await navigator.permissions.query({ name: 'midi' }); watching = true; p.onchange = () => { if (p.state === 'granted' && midiEnabled && !access) enableMidi(deviceFilter); }; } catch { /* this browser can't say */ } }
  function disableMidi() {
    midiEnabled = false;
    if (access) for (const inp of access.inputs.values()) inp.onmidimessage = null;
    for (const [m, src] of held) if (src === 'midi') off(m, src);
    setStatus({ state: 'off', devices: [] });
  }

  // ---------- Computer keyboard ----------
  const codeHeld = new Map();
  window.addEventListener('keydown', e => {
    if (!computerEnabled || e.repeat || e.metaKey || e.ctrlKey || e.altKey || blocked(e)) return;
    if (e.code === 'KeyZ') { computerBase = Math.max(12, computerBase - 12); onStatus?.(status); return; }
    if (e.code === 'KeyX') { computerBase = Math.min(108, computerBase + 12); onStatus?.(status); return; }
    const semi = CODE_TO_SEMI[e.code];
    if (semi === undefined) return;
    e.preventDefault();
    const m = computerBase + semi;
    codeHeld.set(e.code, m); on(m, 'computer', e.timeStamp || performance.now());
  });
  window.addEventListener('keyup', e => {
    const m = codeHeld.get(e.code);
    if (m === undefined) return;
    codeHeld.delete(e.code); off(m, 'computer');
  });
  window.addEventListener('blur', () => { for (const [code, m] of codeHeld) { off(m, 'computer'); codeHeld.delete(code); } });

  return {
    enableMidi, disableMidi,
    get status() { return status; },
    setComputer(v) { computerEnabled = v; },
    setComputerBase(m) { computerBase = Math.max(12, Math.min(108, m - (m % 12))); },
    get computerBase() { return computerBase; },
    setBlocked(fn) { blocked = fn; },
    press: m => on(m, 'screen'),
    release: m => off(m, 'screen'),
    held: () => new Set(held.keys()),
  };
}
