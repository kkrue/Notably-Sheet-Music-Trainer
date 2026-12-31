from ui import *
MIDI="""(()=>{const inp={id:'k',name:'Test Piano',state:'connected',onmidimessage:null};navigator.requestMIDIAccess=async()=>({inputs:new Map([['k',inp]]),onstatechange:null});window.hit=(m,v=90)=>inp.onmidimessage?.({data:[v?0x90:0x80,m,v],timeStamp:performance.now()})})()"""
def f(pg):
    pg.context.add_init_script(MIDI);pg.reload();pg.wait_for_selector('#samples li')
    ok=lambda n,c,x='':print('ok ' if c else 'BAD',n,x)
    pg.click('text=Ode to Joy');pg.wait_for_function('smt.follow.seq.length>5');pick(pg,'midi');pg.wait_for_timeout(200)
    ok('midi name',pg.inner_text('#inputText')=='Test Piano',pg.inner_text('#inputText'))
    pg.evaluate("hit(61);hit(61,0)");ok('wrong note ignored',pg.evaluate('smt.follow.pos')==0)
    pg.evaluate("hit(64)");ok('half a chord waits',pg.evaluate('smt.follow.pos')==0 and pg.evaluate("document.querySelectorAll('#score .hit').length")>0)
    pg.evaluate("hit(48);hit(64,0);hit(48,0)");ok('advances',pg.evaluate('smt.follow.pos')==1)
    # tap a note in measure 5
    b=pg.evaluate("(()=>{const n=smt.score.part.notes.find(n=>n.m===4&&n.staff===1),p=smt.view.at.get(n.id),r=document.querySelector('#score').getBoundingClientRect();return [r.left+p.x+p.w/2,r.top+p.y+p.h/2]})()")
    pg.mouse.click(*b);ok('tap to start',pg.evaluate('smt.follow.step.m')==4,pg.inner_text('#where'))
    pg.click('#hands [data-v=left]');ok('left hand only',pg.evaluate("smt.follow.step.notes.every(n=>n.staff===2)"),pg.evaluate('smt.follow.step.m'));pg.click('#hands [data-v=both]')
    pg.click('#moreBtn');pg.fill('#more input[type=number] >> nth=0','2');pg.fill('#more input[type=number] >> nth=1','3');pg.click('text=Play these measures over and over');pg.wait_for_timeout(100);pg.keyboard.press('Escape')
    ms=pg.evaluate("""()=>{const o=[];for(let i=0;i<14;i++){o.push(smt.follow.step.m+1);for(const n of [...smt.follow.expected]){hit(n);hit(n,0)}}return o}""");ok('loop',set(ms)=={2,3},ms)
    pg.click('#moreBtn');pg.click('text=Play these measures over and over');pg.keyboard.press('Escape')
    pg.click('#startBtn');pg.fill('#speed','120') if False else None;pg.click('#listenBtn');pg.wait_for_timeout(2600);w=pg.inner_text('#where');ok('hear it moves',w!='', w);pg.keyboard.press('Space') if False else pg.click('#listenBtn');ok('back to the start after listening',pg.evaluate('smt.follow.pos')==0 and pg.inner_text('#where')=='Measure 1',pg.inner_text('#where'))
    # editing a starter piece keeps a copy
    pg.click('#editBtn');pg.evaluate('hit(60);hit(60,0)');ok('stray note changes nothing',pg.evaluate('smt.score.part.notes[0].midi')==64);pg.click('#editBar >> text=Play it');pg.evaluate('hit(67);hit(67,0);hit(69);hit(69,0)');pg.wait_for_timeout(900);ok('play the right note to fix it',pg.evaluate("smt.score.part.notes.find(n=>n.id===smt.score.part.notes[0].id).midi")==67)
    pg.click('text=Done editing');pg.click('#homeBtn');pg.wait_for_selector('#pieces li');ok('kept in my music','Ode to Joy' in pg.inner_text('#pieces'),pg.inner_text('#pieces').replace('\n',' '))
    pg.reload();pg.wait_for_selector('#pieces li');pg.click('#pieces .go');pg.wait_for_function('smt.follow.seq.length>5');ok('still there after reload',pg.evaluate("smt.score.part.notes[0].midi")==67)
    # real files through the file button
    for path in ['/home/claude/bench/jesu.mscz','/home/claude/bench/New Creation.mscz','/home/claude/bench/browser1.musicxml']:
        pg.click('#homeBtn');pg.wait_for_timeout(150)
        with pg.expect_file_chooser() as fc: pg.click('#openBtn')
        fc.value.set_files(path);pg.wait_for_function("!document.querySelector('#player').hidden&&document.querySelector('.band')?.getAttribute('visibility')==='visible'");ok('open '+path.split('/')[-1],True,pg.evaluate("[smt.score.title,smt.score.measures.length,smt.follow.seq.length]"));pg.wait_for_timeout(300)
        # play right through
        r=pg.evaluate("""async()=>{let n=0;while(!smt.follow.done&&n++<5000){for(const m of [...smt.follow.expected]){hit(m);hit(m,0)}if(n%50==0)await new Promise(r=>setTimeout(r))}return [smt.follow.done,n]}""");ok('played to the end',r[0],r)
    pg.screenshot(path='/tmp/d1.png')
    with pg.expect_download() as d: pg.click('#moreBtn');pg.click('text=Save as MusicXML')
    d.value.save_as('/tmp/out.musicxml');ok('saved',True,d.value.suggested_filename)
    open('/tmp/bad.musicxml','w').write('hello');pg.click('#homeBtn')
    with pg.expect_file_chooser() as fc: pg.click('#openBtn')
    fc.value.set_files('/tmp/bad.musicxml');pg.wait_for_timeout(400);ok('bad file explained','music file' in pg.inner_text('#toast'),pg.inner_text('#toast'))
    pg.click('#helpBtn');pg.wait_for_timeout(200);pg.screenshot(path='/tmp/d2.png');pg.keyboard.press('Escape');pg.click('#inputBtn');pg.wait_for_timeout(200);pg.screenshot(path='/tmp/d3.png')
go(f)
