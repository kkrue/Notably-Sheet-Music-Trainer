# Prepares the piano recordings in app/piano from one loudness level of the Salamander Grand Piano.
# Usage: python3 test/make-piano.py <folder with A0v10.mp3 ...>     (needs ffmpeg)
import sys, pathlib, re, subprocess
src, out = pathlib.Path(sys.argv[1]), pathlib.Path(__file__).parent.parent / 'app' / 'piano'
SHARP = {108: 59}          # the recording of the top C is this many cents too sharp
SEMI = {'C': 0, 'D#': 3, 'F#': 6, 'A': 9}
for f in sorted(src.glob('*.mp3')):
    n = re.match(r'([A-G]#?)(\d)v', f.name); m = 12 * (int(n[2]) + 1) + SEMI[n[1]]
    keep = 10 if m < 45 else 8 if m < 66 else 6 if m < 87 else 4           # seconds: low strings ring longest
    fix = f"aresample=44100,asetrate={44100 * 2 ** (-SHARP[m] / 1200):.0f},aresample=44100," if m in SHARP else ""
    af = fix + f"silenceremove=start_periods=1:start_threshold=-55dB,atrim=0:{keep},afade=t=out:st={keep - 1.5}:d=1.5:curve=cub"
    subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', f, '-map', 'a:0', '-map_metadata', '-1', '-af', af, '-ar', '44100', '-c:a', 'libmp3lame', '-q:a', '3', out / f'{m}.mp3'], check=True)
