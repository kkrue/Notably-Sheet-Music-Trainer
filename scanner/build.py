"""Makes homr.zip for the browser from the fork in homr/ (see README.md)."""
import pathlib, shutil, zipfile, sys
here = pathlib.Path(__file__).parent; tmp = here / '_build'
shutil.rmtree(tmp, ignore_errors=True); shutil.copytree(here / 'homr', tmp / 'homr')
from asyncify import convert
got = convert(tmp / 'homr', {('Segnet', 'run'), ('Encoder', 'generate'), ('ScoreDecoder', 'generate'), ('InferenceSession', 'run')})
print('\n'.join('.'.join(x).lstrip('.') for x in got))
for p in (here / 'browser').glob('*.py'): shutil.copy(p, tmp / p.name)
out = here.parent / 'app' / 'scan' / 'homr.zip'; out.parent.mkdir(exist_ok=True)
with zipfile.ZipFile(out, 'w', zipfile.ZIP_DEFLATED) as z:
    for p in sorted(tmp.rglob('*')):
        if p.is_file() and '__pycache__' not in p.parts: z.write(p, p.relative_to(tmp))
print(out, out.stat().st_size)
