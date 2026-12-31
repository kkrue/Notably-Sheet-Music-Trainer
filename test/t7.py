from ui import *
import sys
def f(pg,tag):
    pg.evaluate("""async()=>{const F=await import('/smt/app/js/files.js'),S=await import('/smt/app/js/score.js'),C=await import('/smt/app/js/check.js'),R=await import('/smt/app/js/repair.js');
      const r=await(await fetch('/bench/scan2.json')).json(),x=r['bach-worn-fingers'];const doc=F.parseXml(x.xml),take=C.takeInfo(doc),sc=new S.Score(doc),info=take();R.repair(sc);
      const d=C.findDoubts(sc,info,x.second.map(s=>({page:s.page,score:new S.Score(F.parseXml(s.xml))})));
      const doubts=d.map(x=>({ids:sc.part.notes.filter(n=>n.m===x.m).map(n=>n.id),notes:x.notes,reasons:x.reasons.map(({why,text})=>({why,text})),alt:x.other&&x.other.same<.999?{xml:new XMLSerializer().serializeToString(x.other.score.measures[x.other.m].els[0]),D:x.other.score.D}:null}));
      const pages=[];for(const i of[1,2,3,4])pages.push(await(await fetch(`/bench/T_jesuf_scan-p${i}.png`)).blob());await smt.addPiece(doc,{title:'Jesu scan',doubts,info:Object.fromEntries(info),pages});}""")
    pg.wait_for_timeout(1200);pg.click('#review >> text=Later');pg.click('#review >> text=Later');pg.wait_for_timeout(800);pg.screenshot(path=f'/tmp/e1{tag}.png')
    if tag=='d':
        a=pg.evaluate("smt.score.measures[11].length/smt.score.D");pg.click('text=Try the other reading');pg.wait_for_timeout(700);b=pg.evaluate("smt.score.measures[11].length/smt.score.D");print('m12 length',a,'->',b,'picture still there',pg.locator('#review canvas').count(),pg.inner_text('#review').replace('\n',' | '));pg.screenshot(path='/tmp/e2d.png')
        pg.click('text=Back to the first reading');pg.wait_for_timeout(600);print('back',pg.evaluate("smt.score.measures[11].length/smt.score.D"));pg.click('text=Try the other reading');pg.wait_for_timeout(500);pg.keyboard.press('Control+z');pg.wait_for_timeout(600);print('after undo',pg.evaluate("smt.score.measures[11].length/smt.score.D"),pg.inner_text('#review').replace('\n',' | ')[:120])
    pg.click('#review >> text=Fix it');pg.wait_for_timeout(700);pg.screenshot(path=f'/tmp/e3{tag}.png');pg.click('#review >> text=Stop checking');pg.wait_for_timeout(400);print('button',pg.inner_text('#checkBtn'));pg.screenshot(path=f'/tmp/e4{tag}.png')
go(lambda p:f(p,'d'));go(lambda p:f(p,'p'),w=390,h=800,has_touch=True);go(lambda p:f(p,'t'),w=820,h=1180,has_touch=True)
