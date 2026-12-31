# Ode to Joy (right hand) rebuilt from the real recorded notes, at several speeds
import json,numpy as np
SR=48000;x=np.fromfile('a.f32','f4');r=json.load(open('a.json'));L=[(l['heard'],(l['at']-r['audioStart'])/1000) for l in r['log'] if 'heard' in l and l['at']-r['audioStart']>300]
rng=np.random.default_rng(3);on=[t for _,t in L]
def cut(t):      # find the true strike near the logged time, and take it up to just before the next one
    i=int((t-.12)*SR);e=np.array([(x[j:j+240]**2).mean() for j in range(i,i+int(.2*SR),120)]);k=np.argmax(np.log(e[2:]+1e-9)-np.log(e[:-2]+1e-9));s=i+k*120-240
    nx=min([o for o in on if o>t+.1]+[t+.9]);return x[max(0,s):int((nx-.1)*SR)]
bank={}
for m,t in L: bank.setdefault(m,[]).append(cut(t))
q=[1,1,1,1,1,1,1,1,1,1,1,1,1.5,.5,2]*2;steps=[s[0] for s in r['steps']][:30];out={}
sil=x[int(37*SR):int(39*SR)]
for bpm in(100,130,160,200,240):
    b=60/bpm;t=1.0;T=[];y=np.tile(sil,60)[:int((2+sum(q)*b+1)*SR)].copy()
    for m,d in zip(steps,q):
        s=bank[m][rng.integers(len(bank[m]))];n=min(len(s),int(d*b*SR*.96));z=s[:n].copy();f=min(n,1900);z[-f:]*=np.linspace(1,0,f);k=int(t*SR);y[k:k+n]+=z*rng.uniform(.7,1.1);T.append(t);t+=d*b*rng.normal(1,.03)
    y.astype('f4').tofile(f'fast-{bpm}.f32');out[bpm]=T
json.dump({'steps':steps,'T':out},open('fast.json','w'))
