import numpy as np,json
SR=48000
def tone(m,dur,vel,rng):
    f=440*2**((m-69)/12);n=int(SR*(dur+.35));t=np.arange(n)/SR;y=np.zeros(n);strings=3 if m>52 else 2
    for h in range(1,14):
        fh=f*h*np.sqrt(1+.0003*h*h)
        if fh>9000:break
        for s in range(strings):   # strings of one key are never quite in tune: that makes the note throb
            y+=(1/h**1.15)/strings*np.exp(-t*(1.1+.45*h+f/900))*np.sin(2*np.pi*fh*2**(rng.uniform(-1.2,1.2)/1200)*t+rng.uniform(0,1.2))
    y*=np.minimum(1,t/.004);rel=np.clip(1-(t-dur)/.12,0,1);y*=np.where(t>dur,rel,1)
    y[:576]+=rng.normal(0,.12,576)*np.exp(-np.arange(576)/200);return y*vel
out=[]
for m in (48,52,55,60,64,67,72,76,81):
  for seed in range(2):
    rng=np.random.default_rng(m*10+seed);times=[1.0,4.0]+[4.5+.5*i for i in range(5)]+[7.6+.3*i for i in range(6)]+[9.7+.2*i for i in range(5)]
    y=np.zeros(int(SR*12.5))
    for i,a in enumerate(times):
        d=(times[i+1]-a if i+1<len(times) else 1.5)*(.97 if seed else .7);z=tone(m,d,rng.uniform(.5,1),rng);k=int(a*SR);y[k:k+len(z)]+=z[:len(y)-k]
    ir=rng.normal(0,1,int(.35*SR))*np.exp(-np.arange(int(.35*SR))/(.09*SR));ir[0]=14;y=np.convolve(y,ir/14)[:len(y)];y=y/abs(y).max()*.02+rng.normal(0,1e-4,len(y))
    y.astype('f4').tofile(f'/tmp/lv/rep-{m}-{seed}.f32');out.append([m,seed,times])
json.dump(out,open('/tmp/lv/rep.json','w'))
