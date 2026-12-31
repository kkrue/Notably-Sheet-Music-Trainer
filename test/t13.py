from ui import *
def ok(n,c,x=''): print('ok ' if c else 'BAD',n,x)
# a player who hits notes on time, except: silent in measures 5-6, one wrong note in 9
BOT="""(skip,lag=20,wrongAt=[])=>{const v=smt.view,o=v.show.bind(v);window.bot=0;v.show=(s,x)=>{o(s,x);if(!s||!window.botOn||s===window.lastS)return;window.lastS=s;const M=s.m+1;if(s.at===smt.follow.seq.at(-1).at)window.botOn=0;if(skip.includes(M))return;setTimeout(()=>{for(const m of new Set(s.notes.map(n=>n.midi)))window.hit(m);if(wrongAt.includes(M))window.hit(20)},lag);setTimeout(()=>{for(const n of s.notes)window.hit(n.midi,0);window.hit(20,0)},lag+60)}}"""
MIDI="(()=>{const inp={id:'k',name:'Test Piano',state:'connected',onmidimessage:null};navigator.requestMIDIAccess=async()=>({inputs:new Map([['k',inp]]),onstatechange:null});window.hit=(m,v=90)=>inp.onmidimessage?.({data:[v?0x90:0x80,m,v],timeStamp:performance.now()})})()"
def f(pg):
    pg.evaluate(MIDI);pg.click('text=Ode to Joy');pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pick(pg,'midi')
    ok('starts in wait mode',pg.locator('#goBtn').is_hidden() and 'I’ll wait' in pg.inner_text('#say'));pg.click('text=Play in time');ok('says how to begin',True,pg.inner_text('#say'));pg.fill('#bpm','240');pg.keyboard.press('Enter')
    pg.evaluate('('+BOT+')([5,6],20,[9])');pg.evaluate("window.botOn=1;window.t0=performance.now();const q=smt.view.show;window.lastS=null");pg.click('#goBtn');pg.wait_for_timeout(500);ok('count-in, not moving',pg.evaluate('smt.follow.pos')==0,pg.inner_text('#say'));pg.wait_for_timeout(4200);pg.screenshot(path='/tmp/w1.png');ok('moving',pg.evaluate('smt.follow.pos')>8,pg.inner_text('#where'))
    pg.wait_for_function("document.getElementById('goBtn').textContent==='Start'",timeout=40000);pg.wait_for_timeout(300);print(pg.inner_text('#say'),'|',pg.inner_text('#weakBtn'));w=pg.evaluate('smt.piece.weak');ok('weak = 5, 6 and a little 9',[a for a,b in w if b>.2]==[4,5,8],w);ok('shaded',pg.locator('.mk.very').count()==2);pg.screenshot(path='/tmp/w2.png')
    pg.uncheck('#ckWeak');ok('shading off',pg.locator('.mk.very').count()==0);pg.check('#ckWeak')
    # practice them, properly this time, round and round
    pg.evaluate("window.botOn=0");pg.click('#weakBtn');ok('at the weak spot',pg.evaluate('smt.score.measures[smt.follow.step.m].number')=='5');pg.evaluate("(()=>{const v=smt.view,o=v.show.bind(v);v.show=(s,x)=>{o(s,x);if(s&&window.b2&&s!==window.l2){window.l2=s;setTimeout(()=>{for(const n of s.notes)window.hit(n.midi)},15);setTimeout(()=>{for(const n of s.notes)window.hit(n.midi,0)},70)}}})()")
    pg.evaluate("window.b2=1");n=pg.evaluate("smt.follow.step.notes[0].midi");pg.evaluate("(()=>{window.l2=smt.follow.step;for(const n of smt.follow.step.notes)window.hit(n.midi);setTimeout(()=>{for(const n of [67,60,64,48,55])window.hit(n,0)},60)})()");pg.wait_for_timeout(200);ok('playing the first note starts it',pg.inner_text('#goBtn')=='Stop');pg.wait_for_timeout(5500);w=pg.evaluate('smt.piece.weak');ok('shading fades after a good lap',not [a for a,b in w if b>.2 and a!=8],w);ok('keeps looping',pg.inner_text('#goBtn')=='Stop',pg.inner_text('#where'));pg.click('#goBtn');print(pg.inner_text('#say'))
    # tap elsewhere, switch back, reload
    pg.click('text=Wait for me');pg.wait_for_timeout(200);ok('waits again',"wait" in pg.inner_text('#say'),pg.inner_text('#say'));pg.reload();pg.wait_for_timeout(1200);ok('mode kept',pg.get_attribute('#mode [data-v=wait]','aria-checked')=='true')
    # everything else that interrupts a run
    pg.evaluate(MIDI);pg.click('text=Play in time')
    for how in ['#listenBtn','#editBtn','#startBtn','#homeBtn']:
        pg.click('#goBtn');pg.wait_for_timeout(1500);pg.click(how);pg.wait_for_timeout(300);ok('stops for '+how,pg.inner_text('#goBtn')=='Start' if how!='#homeBtn' else pg.locator('#home').is_visible())
        if how in('#listenBtn','#editBtn'): pg.click(how);pg.wait_for_timeout(200)
go(f)
