# a fake scan result (homr's own output for four pages) pushed through the app's review step, plus files, mic, midi, listen
from ui import *
import json
def f(pg):
    pg.click('#scanBtn');pg.wait_for_timeout(200);pg.screenshot(path='/tmp/c0.png')
    pg.set_input_files('#file',['/home/claude/bench/T_jesuf_scan-p1.png']) if False else None
    r=pg.evaluate("""async()=>{
      const F=await import('/smt/app/js/files.js'),S=await import('/smt/app/js/score.js'),C=await import('/smt/app/js/check.js'),R=await import('/smt/app/js/repair.js');
      const xml=await(await fetch('/bench/s4.xml')).text();const doc=F.parseXml(xml),take=C.takeInfo(doc),sc=new S.Score(doc),info=take();R.repair(sc);
      const other=[];for(const i of[1,2,3,4])other.push({page:i,score:new S.Score(F.parseXml(await(await fetch(`/bench/out_2m_T_jesuf_scan-p${i}.musicxml`)).text()))});
      const d=C.findDoubts(sc,info,other);
      const doubts=d.map(x=>({ids:sc.part.notes.filter(n=>n.m===x.m).map(n=>n.id),notes:x.notes,reasons:x.reasons.map(({why,text})=>({why,text})),alt:x.other&&x.other.same<.999?{xml:new XMLSerializer().serializeToString(x.other.score.measures[x.other.m].els[0]),D:x.other.score.D}:null}));
      const pages=[];for(const i of[1,2,3,4])pages.push(await(await fetch(`/bench/T_jesuf_scan-p${i}.png`)).blob());
      await smt.addPiece(doc,{title:'Jesu scan',doubts,info:Object.fromEntries(info),pages});
      return d.map(x=>[x.m+1,x.reasons.map(r=>r.why).join()].join(':'))}""")
    print('flagged',len(r),r);pg.wait_for_timeout(1500);pg.screenshot(path='/tmp/c1.png')
    for _ in range(3): pg.click('#review >> text=Later');pg.wait_for_timeout(500)
    pg.wait_for_timeout(500);pg.screenshot(path='/tmp/c2.png')
go(f,h=960)
