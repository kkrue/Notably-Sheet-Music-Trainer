from ui import *
import numpy as np, wave, json, sys
SR=48000
def tone(m,dur,vel,rng):
    f=440*2**((m-69)/12);n=int(SR*(dur+.35));t=np.arange(n)/SR;y=np.zeros(n)
    B=.0003
    for h in range(1,14):
        fh=f*h*np.sqrt(1+B*h*h)
        if fh>9000:break
        y+=(1/h**1.15)*np.exp(-t*(1.1+.45*h+f/900))*np.sin(2*np.pi*fh*t+rng.uniform(0,6.28))
    y*=np.minimum(1,t/.004); rel=np.clip(1-(t-dur)/.12,0,1); y*=np.where(t>dur,rel,1)
    y[:int(.012*SR)]+=rng.normal(0,.12,int(.012*SR))*np.exp(-np.arange(int(.012*SR))/200)
    return y*vel
def make(steps,path,gap,seed=1):
    rng=np.random.default_rng(seed);N=int(SR*(4+gap*len(steps)+3));y=np.zeros(N);
    for i,s in enumerate(steps):
        for m in s['n']:
            a=int(SR*(4+i*gap+rng.uniform(-.012,.012)));z=tone(m,min(s['d']*gap*1.02,3),rng.uniform(.7,1),rng);y[a:a+len(z)]+=z[:N-a]
    ir=rng.normal(0,1,int(.35*SR))*np.exp(-np.arange(int(.35*SR))/(.09*SR));ir[0]=14;y=np.convolve(y,ir/14)[:N]
    y+=rng.normal(0,.0015*np.abs(y).max(),N);y=y/np.abs(y).max()*.4
    with wave.open(path,'wb') as w:w.setnchannels(1);w.setsampwidth(2);w.setframerate(SR);w.writeframes((y*32767).astype('<i2').tobytes())
def steps(name):
    got={}
    def f(pg):
        pg.click(f'text={name}');pg.wait_for_function('smt.follow.seq.length>5');got['s']=pg.evaluate("smt.follow.seq.map((s,i,a)=>({n:[...new Set(s.notes.map(n=>n.midi))],d:Math.max(...s.notes.map(n=>n.sounds))/Math.max(1,(a[i+1]?.clock??s.clock+48)-s.clock)}))")
    go(f);return got['s']
for name,gap in(('Ode to Joy',.55),('Minuet in G',.45)):
    s=steps(name);wav='/tmp/m.wav';make(s,wav,gap)
    def f(pg):
        pg.evaluate("localStorage.setItem('smt.settings.v1',JSON.stringify({source:'mic'}))");pg.reload();pg.wait_for_selector('#samples li')
        pg.evaluate("window.log=[]");pg.click(f'text={name}');pg.wait_for_function('smt.follow.seq.length>5');
        pg.evaluate("()=>{const F=smt.follow,o=F.advance.bind(F);F.advance=t=>{log.push([F.pos,Math.round(performance.now())]);o(t)}}")
        pg.wait_for_timeout(int((4+gap*len(s)+3)*1000));l=pg.evaluate('log');n=pg.evaluate('smt.follow.seq.length')
        d=np.diff([x[1] for x in l]);print(name,'steps',n,'reached',len(l),'median step',np.median(d) if len(d) else None,'worst',max(d) if len(d) else None,'state',pg.inner_text('#inputText'),'missed list',[(l[i][0],int(x)) for i,x in enumerate(d) if x>gap*1500][:8])
    go(f,args=[f'--use-file-for-fake-audio-capture={wav}%noloop'])
