// Adding notes by pointing at the staff. Run: node test/t34.mjs app [folder for pictures]
import http from 'node:http'; import fs from 'node:fs'; import path from 'node:path'; import os from 'node:os'; import { spawn } from 'node:child_process';
const APP = process.argv[2], T = { '.js': 'text/javascript', '.html': 'text/html', '.css': 'text/css', '.svg': 'image/svg+xml', '.wasm': 'application/wasm' };
const srv = http.createServer((q, r) => { if (q.url === '/test.pdf') return r.end(fs.readFileSync(path.join(APP, '../test-scores/Fur_Elise_Easy.pdf'))); const f = path.join(APP, decodeURIComponent(q.url.split('?')[0])); fs.readFile(f, (e, d) => { r.writeHead(e ? 404 : 200, { 'content-type': T[path.extname(f)] || 'application/octet-stream' }); r.end(d); }); }).listen(0, '127.0.0.1');
await new Promise(r => srv.once('listening', r)); const url = `http://127.0.0.1:${srv.address().port}/index.html`;
const base = os.homedir() + '/Library/Caches/ms-playwright/chromium_headless_shell-1255', find = d => fs.readdirSync(d, { withFileTypes: true }).flatMap(e => e.isDirectory() ? find(d + '/' + e.name) : [d + '/' + e.name]);
const bin = find(base).find(f => /[/](headless_shell|chrome-headless-shell)$/.test(f)), prof = fs.mkdtempSync(os.tmpdir() + '/smt');
const ch = spawn(bin, ['--remote-debugging-port=0', '--mute-audio', '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--user-data-dir=' + prof, '--window-size=820,1180', 'about:blank']); let err = '';
const ws = await new Promise(r => ch.stderr.on('data', d => { err += d; const m = /ws:\/\/\S+/.exec(err); if (m) r(m[0]); }));
const port = new URL(ws).port, tab = (await (await fetch(`http://127.0.0.1:${port}/json`)).json()).find(t => t.type === 'page');
const s = new WebSocket(tab.webSocketDebuggerUrl); await new Promise(r => s.onopen = r); let id = 0; const wait = new Map(), errs = [];
s.onmessage = m => { const d = JSON.parse(m.data); if (d.id) wait.get(d.id)?.(d); if (d.method === 'Runtime.exceptionThrown') errs.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text); };
const cmd = (method, params = {}) => new Promise(r => { wait.set(++id, r); s.send(JSON.stringify({ id, method, params })); });
const ev = async e => { const d = await cmd('Runtime.evaluate', { expression: `(async()=>{${e}})()`, awaitPromise: true, returnByValue: true }); if (d.result.exceptionDetails) throw new Error(JSON.stringify(d.result.exceptionDetails).slice(0, 600)); return d.result.result.value; };
const nap = t => new Promise(r => setTimeout(r, t));
await cmd('Runtime.enable'); await cmd('Page.enable');
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const inp={id:'k',name:'MIDIWeb Out',state:'connected',onmidimessage:null};navigator.requestMIDIAccess=async()=>({inputs:new Map([['k',inp]]),onstatechange:null});window.send=(...d)=>inp.onmidimessage?.({data:new Uint8Array(d),timeStamp:performance.now()});localStorage.getItem('x')||0})()` });
const SHOTS = process.argv[3], shot = async n => SHOTS && fs.writeFileSync(`${SHOTS}/${n}.png`, Buffer.from((await cmd('Page.captureScreenshot')).result.data, 'base64'));
const size = (w, h) => cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false });
await cmd('Page.addScriptToEvaluateOnNewDocument', { source: `(()=>{const o=OscillatorNode.prototype.start;window.clicks=[];OscillatorNode.prototype.start=function(...a){if(this.type==='square')clicks.push(performance.now()+(a[0]-this.context.currentTime)*1000);return o.apply(this,a)};const b=AudioBufferSourceNode.prototype.start;window.sounds=[];AudioBufferSourceNode.prototype.start=function(...a){sounds.push(performance.now());return b.apply(this,a)}})()` });
await size(820, 1106); await cmd('Page.navigate', { url }); await nap(2000);
await cmd('Input.dispatchMouseEvent', { type: 'mousePressed', x: 5, y: 5, button: 'left', clickCount: 1 }); await cmd('Input.dispatchMouseEvent', { type: 'mouseReleased', x: 5, y: 5, button: 'left', clickCount: 1 });
let bad = 0; const ok = (n, t, x = '') => { if (!t) bad++; console.log(t ? 'ok  ' : 'FAIL', n, x); };

await ev(`if(document.getElementById('dlg').open){document.querySelectorAll('.way')[2]?.click();document.getElementById('dlg').close()}`);
const nt = (p, st, type, d, x = '') => `<note><pitch><step>${p[0]}</step><octave>${p[1]}</octave></pitch><duration>${d}</duration><voice>${st === 1 ? 1 : 5}</voice><type>${type}</type>${x}<staff>${st}</staff></note>`, bass = 'C3 E3 G3 E3'.split(' ').map(p => nt(p, 2, 'quarter', 1)).join(''), back = '<backup><duration>4</duration></backup>';
const meas = (i, t, b = bass) => `<measure number="${i}">${i === 1 ? '<attributes><divisions>1</divisions><key><fifths>1</fifths></key><time><beats>4</beats><beat-type>4</beat-type></time><staves>2</staves><clef number="1"><sign>G</sign><line>2</line></clef><clef number="2"><sign>F</sign><line>4</line></clef></attributes>' : ''}${t}${b}</measure>`;
const four = 'C5 D5 E5 D5'.split(' ').map(p => nt(p, 1, 'quarter', 1)).join('');
// 1: full; 2: nothing at all in the treble, as a scan leaves it; 3: a whole rest; 4: half a measure; 5: one note short, closed up; 6: full
const xml = `<?xml version="1.0"?><score-partwise version="3.1"><part-list><score-part id="P1"><part-name>Piano</part-name></score-part></part-list><part id="P1">${meas(1, four + back)}${meas(2, '')}${meas(3, '<note><rest measure="yes"/><duration>4</duration><voice>1</voice><staff>1</staff></note>' + back)}${meas(4, nt('C5', 1, 'half', 2) + '<backup><duration>2</duration></backup>')}${meas(5, nt('C5', 1, 'quarter', 1) + nt('E5', 1, 'quarter', 1) + nt('F5', 1, 'quarter', 1, '').replace('</octave>', '</octave>') + '<backup><duration>3</duration></backup>')}${meas(6, four + back)}</part></score-partwise>`;
await ev(`const {openMusic}=await import('./js/files.js?v='+document.querySelector('script[src*="main.js"]').src.split('v=')[1]);await smt.addPiece(await openMusic(new TextEncoder().encode(${JSON.stringify(xml)}),'a.musicxml'),{title:'Gaps'})`); await nap(1500);
await ev(`document.getElementById('editBtn').click()`); await nap(500);
const staff = (m, st) => ev(`const D=smt.score.D,v={};for(const n of smt.score.part.notes)if(n.m===${m - 1}&&n.staff===${st})(v[n.voice]||=[]).push((n.chord?'+':'')+(n.rest?'r':n.step+(n.alter>0?'#':n.alter<0?'b':'')+n.octave)+'@'+n.t/D+':'+n.dur/D);return Object.values(v).map(x=>x.join(' ')).join(' | ')`);
const btn = t => ev(`const b=[...document.querySelectorAll('button')].find(b=>b.offsetWidth&&!b.disabled&&(b.textContent.trim()===${JSON.stringify(t)}||b.title.startsWith(${JSON.stringify(t)})));b?.click();return!!b`);
// a point: over beat b (where the bass has its notes) or between two beats, and so many half spaces above the staff's bottom line
const spot = async (m, st, b, up) => { await ev(`const M=smt.view.measureEls[${m - 1}];const r=M.el.getBoundingClientRect();if(r.top<document.getElementById('tools').getBoundingClientRect().bottom+30||r.bottom>document.getElementById('dock').getBoundingClientRect().top-30)scrollBy({top:r.top-document.getElementById('tools').getBoundingClientRect().bottom-120,behavior:'instant'})`); await nap(200); return ev(`const V=smt.view,M=V.measureEls[${m - 1}],h=document.getElementById('score').getBoundingClientRect(),xs=smt.score.part.notes.filter(n=>n.m===${m - 1}&&n.staff===2&&!n.chord).map(n=>{const p=V.at.get(n.id);return p.x+p.w/2}),i=Math.floor(${b}),f=${b}-i,x=xs[i]+((xs[i+1]??M.x+M.w)-xs[i])*f,l=M.staves[${st - 1}];return{x:h.x+x,y:h.y+l.y+l.h-${up}*V.space/2}`); };
const PP = (type, p) => cmd('Input.dispatchMouseEvent', { type, x: p.x, y: p.y, button: type === 'mouseMoved' ? 'none' : 'left', buttons: type === 'mousePressed' ? 1 : 0, clickCount: 1, pointerType: 'mouse' });
const point = async (...a) => { const p = await spot(...a); await PP('mouseMoved', p); await PP('mousePressed', p); await nap(40); await PP('mouseReleased', p); await nap(700); };
const label = () => ev(`return document.querySelector('.ghost b')?.textContent`), eq = async (n, m, st, want) => { const g = await staff(m, st); ok(n, g === want, g); };
// tapping the empty treble no longer picks a bass note
await point(2, 1, 1, 4); ok('an empty treble staff: nothing picked, and it says what to do', await ev(`return !document.querySelector('#score .sel')&&/Add note/.test(document.getElementById('say').textContent)&&document.getElementById('where').textContent`) !== null && !(await ev(`return !!document.querySelector('#score .sel')`)), await ev(`return document.getElementById('say').textContent`));
ok('Add note is there', await btn('Add note')); await btn('Quarter note'); await nap(200);
{ const p = await spot(2, 1, 0, 8); await PP('mouseMoved', p); await nap(100); ok('a note follows the mouse, with its name', await label() === 'F♯5', await label()); await shot('add-ghost'); }
const b2 = await staff(2, 2);
await point(2, 1, 0, 8); await eq('into the empty treble, on beat 1', 2, 1, 'F#5@0:1 r@1:3'); await eq('the bass is untouched', 2, 2, b2); await shot('add-first');
await point(2, 1, 2, 3); await eq('another on beat 3', 2, 1, 'F#5@0:1 r@1:1 A4@2:1 r@3:1');
await point(2, 1, 2, 5); await eq('two at once make a chord', 2, 1, 'F#5@0:1 r@1:1 A4@2:1 +C5@2:1 r@3:1');
await btn('Half note'); await point(3, 1, 1, 4); await eq('into a whole rest, a half on beat 2', 3, 1, 'r@0:1 B4@1:2 r@3:1');
await point(4, 1, 3, 4); await eq('as long as fits, where the measure stops short', 4, 1, 'C5@0:2 B4@3:1');
await btn('Quarter note'); await point(5, 1, .5, 6); await eq('squeezed in between: the rest move along', 5, 1, 'C5@0:1 D5@1:1 E5@2:1 F5@3:1');
const full = await staff(6, 1); await point(6, 1, 1.5, 9); ok('too many: kept, and the measure is marked', (await staff(6, 1)).split(' ').length === 5 && await ev(`return /too long/.test(document.getElementById('toast').textContent)`), await staff(6, 1)); await btn('Undo'); await nap(600); await eq('undo takes it out', 6, 1, full);
await btn('Undo'); await nap(600); await point(2, 2, 1, 12); await eq('and on the bass when you point there', 2, 2, b2.replace('E3@1:1', 'E3@1:1 +E4@1:1'));
ok('still adding until you stop', await btn('Done adding')); await nap(200); await point(2, 1, 0, 8); ok('then a tap picks a note again', await ev(`return document.querySelector('.edit-bar .what').textContent`) === 'F♯5');
await ev(`window.scrollTo(0,0)`); await btn('Add note'); await nap(200);
// a finger: hold to see it, slide to put it right; a quick swipe scrolls instead
await cmd('Emulation.setTouchEmulationEnabled', { enabled: true }); const TT = (type, p) => cmd('Input.dispatchTouchEvent', { type, touchPoints: p ? [{ x: p.x, y: p.y }] : [] });
{ const p = await spot(2, 1, 3, 2), q = await spot(2, 1, 3, 6), n = (await staff(2, 1)); await TT('touchStart', p); await nap(300); await TT('touchMove', q); await nap(100); const name = await label(); await shot('add-finger'); await TT('touchEnd'); await nap(700); ok('a finger slides it to the right place', (await staff(2, 1)).endsWith('D5@3:1') && name === 'D5', name + ' ' + await staff(2, 1)); }
{ const was = await ev(`return smt.editor.undos.length`), p = await spot(2, 1, 1, 4); await TT('touchStart', p); await TT('touchMove', { x: p.x, y: p.y - 60 }); await TT('touchMove', { x: p.x, y: p.y - 140 }); await TT('touchEnd'); await nap(500); ok('a swipe adds nothing', await ev(`return smt.editor.undos.length`) === was); }
await btn('Done editing'); await nap(300); ok('leaving ends it', await ev(`return !document.getElementById('score').classList.contains('adding')`)); const pid = await ev(`return smt.piece.id`);
await nap(600); ok('saved', await ev(`const l=await import('./js/library.js?v='+document.querySelector('script[src*="main.js"]').src.split('v=')[1]);return /<step>F<\\/step><alter>1<\\/alter><octave>5/.test((await l.get(${JSON.stringify('ID')})).xml)`.replace('"ID"', JSON.stringify(pid))));
console.log('page errors:', errs, 'failures:', bad); s.close(); ch.kill(); srv.close(); process.exit(bad || errs.length ? 1 : 0);
