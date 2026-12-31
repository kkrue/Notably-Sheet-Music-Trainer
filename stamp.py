#!/usr/bin/env python3
"""Puts a version on every script and style address, so browsers fetch new files after an update.
Usage: python3 stamp.py 1.0      (works on the copy in the folder given as the second argument, default app/)"""
import re, sys, pathlib
v = sys.argv[1]; root = pathlib.Path(sys.argv[2] if len(sys.argv) > 2 else pathlib.Path(__file__).parent / 'app')
for f in [root / 'index.html', *(root / 'js').rglob('*.js')]:
    t = f.read_text()
    t = re.sub(r'''(from\s*|import\s*\(?\s*)(["'])(\.{1,2}/(?!vendor|\.\./vendor)[\w./-]+?\.js)(?:\?v=[\w.]+)?\2''', rf'\1\2\3?v={v}\2', t)
    t = re.sub(r'''((?:src|href)=")((?:js|css)/[\w./-]+)(?:\?v=[\w.]+)?"''', rf'\1\2?v={v}"', t)
    t = re.sub(r"new URL\('\./scan-worker\.js(?:\?v=[\w.]+)?'", f"new URL('./scan-worker.js?v={v}'", t)
    f.write_text(t)
