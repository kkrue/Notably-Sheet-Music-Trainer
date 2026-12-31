import os,sys;src=open('/home/claude/smt/test/t4.py').read().split("for name,gap in")[0]
exec(src); import wave
os.makedirs('/home/claude/bench/mic',exist_ok=True);sets=[]
for id,name in(('ode','Ode to Joy'),('minuet','Minuet in G')):
    s=steps(name)
    for gap in(.6,.35):
        make(s,'/tmp/m.wav',gap);w=wave.open('/tmp/m.wav');a=np.frombuffer(w.readframes(w.getnframes()),'<i2').astype('<f4')/32768;k=f'{id}-{int(gap*1000)}';a.tofile(f'/home/claude/bench/mic/{k}.f32');sets.append([k,gap,len(s)])
json.dump({'SR':SR,'sets':sets},open('/home/claude/bench/mic/meta.json','w'))
