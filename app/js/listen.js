// Sheet Music Trainer. Copyright © 2026 Nature and Arts, LLC.
// The microphone. Loaded only when someone chooses it, so MIDI players are never asked for it.
import { createHearer } from './hear.js?v=0.2.4';
export const SENSITIVITY = { low: .2, normal: .5, high: .9 };

// opts: { onNoteOn, expected: () => Set, quietUntil: () => ms, onState, sensitivity }
export async function startListening(opts) {
  const report = s => opts.onState?.(s);
  if (!window.isSecureContext) { report('insecure'); return null; }
  if (!navigator.mediaDevices?.getUserMedia) { report('unsupported'); return null; }
  report('asking');
  let stream;
  try {
    // the browser's voice-call processing would treat piano notes as noise, so it's all off
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: false, autoGainControl: false, channelCount: 1 } });
  } catch (e) { report(e?.name === 'NotAllowedError' || e?.name === 'SecurityError' ? 'denied' : 'nomic'); return null; }
  const ctx = new (window.AudioContext || window.webkitAudioContext)(), src = ctx.createMediaStreamSource(stream), an = ctx.createAnalyser();
  an.fftSize = 4096; src.connect(an);
  // a longer stretch of sound, for low chords
  const slow = ctx.createAnalyser(), slowBuf = new Float32Array(16384); slow.fftSize = 16384; src.connect(slow); const long = () => { slow.getFloatTimeDomainData(slowBuf); return slowBuf; };
  // some browsers only keep the sound flowing if it leads somewhere, so it goes on to the speakers in silence
  const sink = ctx.createGain(); sink.gain.value = 0; an.connect(sink).connect(ctx.destination); slow.connect(sink);
  const buf = new Float32Array(an.fftSize), ear = createHearer({ sampleRate: ctx.sampleRate, size: an.fftSize, sensitivity: opts.sensitivity ?? .5 });
  // For troubleshooting, and only in developer mode: the last 40 seconds of sound, and what was expected and heard. It stays in memory unless it's saved.
  const SR = ctx.sampleRate, LEN = Math.round(SR * 40), ring = new Float32Array(LEN), log = []; let at = 0, full = 0, ringT = 0, lastExp = '', keeping = !!opts.keep;
  const note = x => { if (!keeping) return; log.push({ t: Math.round(performance.now()), ...x }); if (log.length > 3000) log.splice(0, 1000); };
  const tap = ctx.createScriptProcessor(4096, 1, 1);
  tap.onaudioprocess = e => { if (!keeping) return; const d = e.inputBuffer.getChannelData(0); for (let i = 0; i < d.length; i++) { ring[at] = d[i]; at = (at + 1) % LEN; } full = Math.min(LEN, full + d.length); ringT = performance.now(); };
  src.connect(tap); tap.connect(sink);
  let stopped = false, peak = 0;
  const wake = () => { if (ctx.state === 'suspended') ctx.resume(); }, events = ['pointerdown', 'keydown', 'touchend'];
  ctx.onstatechange = () => { if (!stopped) report(ctx.state === 'running' ? 'listening' : 'waiting'); };
  for (const e of events) addEventListener(e, wake, { passive: true });
  wake(); report(ctx.state === 'running' ? 'listening' : 'waiting');
  const timer = setInterval(() => {
    if (stopped || ctx.state !== 'running') return;
    an.getFloatTimeDomainData(buf); const now = performance.now(), quiet = opts.quietUntil?.() ?? 0;
    if (quiet > now) ear.mute(quiet);                       // the app's own notes are sounding
    const exp = opts.expected?.() ?? new Set(), key = [...exp].join(); if (key !== lastExp) { lastExp = key; note({ expected: [...exp] }); }
    if (quiet > now && !log.at(-1)?.quiet) note({ quiet: Math.round(quiet) });
    const evs = ear.frame(buf, now, exp, long, opts.next?.());
    if (evs.some(e => e.ahead)) { note({ missed: [...exp] }); opts.onMissed?.(); }      // the step before was played but not made out
    for (const e of evs) { note({ heard: e.midi, at: Math.round(e.t) }); opts.onNoteOn?.(e.midi, 'mic', e.t); }
    peak = Math.max(ear.level, peak * .9);
  }, 16);
  stream.getAudioTracks().forEach(t => t.addEventListener('ended', () => { if (!stopped) report('nomic'); }));
  return {
    stop() { stopped = true; clearInterval(timer); for (const e of events) removeEventListener(e, wake); tap.disconnect(); stream.getTracks().forEach(t => t.stop()); ctx.close(); report('off'); },
    setSensitivity: v => ear.setSensitivity(v),
    // hold the last 40 seconds, or not; either way start from nothing
    keep(on) { keeping = on; ring.fill(0); at = full = 0; log.length = 0; lastExp = ''; },
    // the last 40 seconds as one file, with the log
    recording(extra = {}) {
      const pcm = new Int16Array(full);
      // a tablet's microphone can be so faint that 16 bits would lose detail, so the loudest point is brought up first
      let top = 0; for (let i = 0; i < full; i++) top = Math.max(top, Math.abs(ring[i])); const gain = top ? .95 / top : 1;
      for (let i = 0; i < full; i++) pcm[i] = Math.round(ring[(at - full + i + LEN) % LEN] * gain * 32767);
      const bytes = new Uint8Array(pcm.buffer); let bin = ''; for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
      const track = stream.getAudioTracks()[0], start = Math.round(ringT - full / SR * 1000);
      return new Blob([JSON.stringify({ app: 'sheet-music-trainer-mic', sampleRate: SR, gain, audioStart: start, audioEnd: Math.round(ringT), microphone: track?.label, settings: track?.getSettings?.(), browser: navigator.userAgent, ...extra, log: log.filter(x => x.t > start - 500), pcm16: btoa(bin) })], { type: 'application/json' });
    },
    get seconds() { return Math.floor(full / SR); },
    get level() { return Math.max(0, Math.min(1, (20 * Math.log10(peak + 1e-9) + 80) / 65)); },
  };
}
