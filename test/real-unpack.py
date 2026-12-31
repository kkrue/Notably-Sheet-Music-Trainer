import json,base64,numpy as np
r=json.load(open('/home/claude/bench/real/a.json'));x=np.frombuffer(base64.b64decode(r['pcm16']),'<i2')/32767/r['gain'];SR=r['sampleRate'];x.astype('f4').tofile('/home/claude/bench/real/a.f32')
print({k:v for k,v in r.items() if k not in('pcm16','log','steps')});print('steps',r['steps'][:20]);print('sec',len(x)/SR,'peak',abs(x).max(),'rms',x.std())
N=['C','C#','D','Eb','E','F','F#','G','Ab','A','Bb','B'];nm=lambda m:N[m%12]+str(m//12-1)
for l in r['log']:
    t=round((l['t']-r['audioStart'])/1000,2);print(t,'wait '+' '.join(map(nm,l['expected'])) if 'expected' in l else 'HEARD '+nm(l['heard']) if 'heard' in l else l,end=' | ')
print()
h=int(SR*.02);e=np.array([20*np.log10(x[i:i+h].std()+1e-9) for i in range(0,len(x)-h,h)])
import matplotlib;matplotlib.use('Agg');import matplotlib.pyplot as p
f,a=p.subplots(3,1,figsize=(18,11));T=np.arange(len(e))*.02
a[0].plot(T,e);a[0].set_xlim(0,40);
for l in r['log']:
    if 'heard' in l: a[0].axvline((l['at']-r['audioStart'])/1000,color='g',lw=.8);a[0].text((l['at']-r['audioStart'])/1000,e.max(),nm(l['heard']),fontsize=8)
for k in (1,2): a[k].specgram(x,NFFT=8192,Fs=SR,noverlap=7168,vmin=-150 if 0 else None);a[k].set_ylim(80,1300);a[k].set_xlim((k-1)*20,k*20)
p.tight_layout();p.savefig('/tmp/real.png',dpi=65)
