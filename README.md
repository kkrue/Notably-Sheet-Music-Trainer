# Notably Sheet Music Trainer

A free, browser-based trainer for learning a piece at the piano. Open your sheet music or scan a printed page, and play. If you miss a note, the music waits for you.

**Try it: <https://notably-music.com/sheet-music-trainer/>**

## What it does

- Opens MusicXML and MuseScore files, and scans printed music from photos, scans or PDFs
- Listens to a MIDI keyboard (USB or Bluetooth) or a real piano through the microphone, or you can play the keys on the screen
- Three ways to play: it keeps time but pauses on mistakes (how it starts), waits for every note, or keeps time all the way through
- Leaves out the parts of a scanned page you don't want, such as a teacher's accompaniment: draw boxes over them, or around what to keep
- Practice one staff at a time, or repeat a hard spot until you have it
- Shows note names and chord names if you want them
- Runs entirely in the browser. Your music and the sound of your playing never leave your device

## Browsers

MIDI works in Chrome and Edge, and in Firefox after it adds a small permission. On iPhone and iPad, use the [MIDIWeb Browser](https://midiweb.app/). The microphone works in all current browsers. MIDI and the microphone need https, or `localhost`.

## Running it yourself

There is no build step. Serve the `app` folder from any web server, for example:

```
cd app
python3 -m http.server 8000
```

then open <http://localhost:8000/>.

## License

Copyright © 2026 Nature and Arts, LLC.

Teachers and schools: please use it, free of charge. You may put a copy on your own website for your students, as long as you don't charge for access.

Notably Sheet Music Trainer is source-available under the [PolyForm Shield License 1.0.0](LICENSE.md). You may use, copy, share, change and fork it, but not to offer a competing product or service, such as selling it or running your own public site built from this code. [NOTICE.md](NOTICE.md) has the permission for teaching and the licenses of the work by others that it includes, such as the scanning code in `scanner/` (AGPL-3.0).

"Notably" and "Notably Sheet Music Trainer" are trademarks of Nature and Arts, LLC. Forks must use a different name and icon.

## Support

If the app helps you, you can [buy me a coffee on Ko-fi](https://ko-fi.com/kurt228376).

## For developers

### Layout
- `app/`      what goes on the web server. Plain JavaScript modules, no build step.
- `scanner/`  our fork of homr (Python). `python3 build.py` packs it into `app/scan/homr.zip`.
- `test/`     tests that run in a real browser, such as `node test/t30.mjs app`. A few need scores that aren't included here.

| File in app/js | What it does |
|---|---|
| `files.js`, `mscx.js` | open files; our own MuseScore reader (webmscore turned v4.3 files into empty scores) |
| `library.js`, `backup.js` | the pieces kept in this browser; all of them in one zip, and putting them back |
| `score.js` | the MusicXML document plus timing, hands, ties and playing order (repeats, endings, D.C.) |
| `timed.js` | playing in time, with or without stopping for a missed note; weak spots |
| `areas.js` | practice areas on the music: brackets, handles, press and hold to make one |
| `follow.js` | waits for the right notes; on MIDI, a chord's notes must be down together |
| `input.js`, `midi-log.js` | MIDI and computer keyboards; developer mode's record of what the MIDI keyboard sent |
| `hear.js`, `listen.js` | the microphone: watches only the notes expected next |
| `audio.js` | the app's own playing: the recorded piano in `app/piano` (made by `test/make-piano.py`), room echo, metronome clicks |
| `view.js` | drawing with Verovio, the blue bar, note names, chord names, hidden notes, tapping |
| `chords.js` | names chords, for each staff or for everything together; leaves unclear beats blank |
| `edit.js`, `edit-ui.js` | editing with undo; checking doubtful measures against the page |
| `add-note.js` | adding a note by pointing at its place on either staff |
| `scan-ui.js`, `scan-worker.js` | adding pages; running both readers off the main thread |
| `blocks.js` | choosing what's read on a scanned page: leave out the boxes (a teacher's accompaniment) or keep only them; both readers see blank paper elsewhere |
| `camera.js` | a camera inside the page, for the MIDIWeb app, which opens a file window instead (https only) |
| `check.js`, `repair.js` | finds doubtful measures; repairs duplets that were read as plain eighths |
| `copista/`, `second-opinion.js` | the second reader (JavaScript port of copisteria) |

### How scanning works
1. homr reads each page. In the fork its model calls go to onnxruntime-web (`scanner/browser/onnxruntime.py`),
   and each symbol keeps how sure the model was. `asyncify.py` turns the functions that lead to a model call into
   coroutines, so homr's own code stays nearly untouched and upstream changes can be merged
   (forked at the commit in `scanner/UPSTREAM_COMMIT`).
2. copista reads the page again.
3. `repair.js` fixes what arithmetic proves wrong; `check.js` flags measures that don't add up, unsure notes,
   clashing accidentals and places where the readers disagree.

### A note on the web server
The library files that normally end in `.mjs` are renamed to `.js`, because many home servers (ours included) send `.mjs` as a plain download and browsers then refuse to run it. Do the same when updating a library in `app/vendor`.

### http and https
The page moves itself from http to https, because browsers only allow MIDI and the microphone there. On a server without https, remove the small script at the top of `app/index.html`, or open the page with `?stay` at the end of the address.

### Scanning on an iPad

ONNX Runtime asks for 4 GB of shared memory when it starts, which iPads and iPhones refuse. The top of `scan-worker.js` steps in and asks for 1 GB there. On those devices pages are also read at 2800 pixels at most, without the graphics chip, and each network is dropped once it's done. `test/webkit_scan.py` runs a scan in Safari's engine and reports its memory.
