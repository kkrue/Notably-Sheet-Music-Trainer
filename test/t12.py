from ui import *
def ok(n,c,x=''): print('ok ' if c else 'BAD',n,x)
CL="[...document.querySelectorAll('.names .nm')].map(e=>smt.score.byId.get(e.dataset.n).clef).reduce((a,c)=>(a[c]=(a[c]||0)+1,a),{})"
def f(pg):
    pg.click('text=Ode to Joy');pg.wait_for_selector('#score .band[visibility=visible]',state='attached')
    ok('no strip at the bottom',pg.locator('#ask').count()==0 );pg.screenshot(path='/tmp/v1.png')
    for v in ['both','treble','bass','none']: pg.select_option('#names',v);r=pg.evaluate(CL);ok('names '+v,set(r)=={'both':{'G','F'},'treble':{'G'},'bass':{'F'},'none':set()}[v],r)
    pg.select_option('#names','treble');ok('bpm written',pg.input_value('#bpm')=='96');pg.click('#faster');ok('+ to 100',pg.input_value('#bpm')=='100');pg.fill('#bpm','132');pg.keyboard.press('Enter')
    # clicks: times and accents
    pg.evaluate("""()=>{window.cl=[];const o=AudioContext.prototype.createOscillator;AudioContext.prototype.createOscillator=function(){const x=o.call(this),s=x.start.bind(x),c=this;x.start=t=>{if(x.frequency.value>1000&&['square'].includes(x.type)||x.frequency.value>6000)cl.push([performance.now()+(t-c.currentTime)*1000,x.frequency.value]);return s(t)};return x}}""")
    pg.check('#ckMetro');pg.wait_for_timeout(4200);c=pg.evaluate('cl');d=[round(b[0]-a[0]) for a,b in zip(c,c[1:])];ok('steady at 132',all(abs(x-454.5)<12 for x in d[1:]) and len(c)>7,d);ok('accent every 4',[i for i,x in enumerate(c) if x[1]>1500]==[0,4,8][:len([i for i in range(len(c)) if i%4==0])],[x[1] for x in c])
    # hear it: note times against clicks
    pg.evaluate("""()=>{cl.length=0;window.nt=[];const v=smt.view,o=v.show.bind(v);v.show=(s,x)=>{if(s)nt.push([performance.now(),s.at/smt.score.D]);return o(s,x)}}""");pg.click('#listenBtn');pg.wait_for_timeout(7000);pg.click('#listenBtn')
    r=pg.evaluate('({cl,nt})');off=[]
    for t,b in r['nt'][:-1]:
        if b%1==0:
            k=min(r['cl'],key=lambda c:abs(c[0]-t));off.append((round(k[0]-t),(k[1]>1500)==(b%4==0)))
    ok('clicks land on the notes',all(abs(o)<35 and a for o,a in off) and len(off)>8,off)
    cc=[c[0] for c in r['cl']];ok('no doubled clicks',all(b-a>300 for a,b in zip(cc[1:],cc[2:])),[round(b-a) for a,b in zip(cc,cc[1:])])
    pg.uncheck('#ckMetro')
    # leaving off
    pg.evaluate("()=>{for(let i=0;i<9;i++){for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}}");p=pg.evaluate('smt.follow.pos');pg.reload();pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pg.wait_for_timeout(300)
    ok('sample comes back',pg.evaluate('[smt.follow.pos,smt.score.title]')==[p,'Ode to Joy'] and p>5,p);ok('speed and names kept',pg.input_value('#bpm')=='132' and pg.input_value('#names')=='treble')
    pg.fill('#bpm','');pg.keyboard.press('Enter');ok('clear = written',pg.input_value('#bpm')=='96')
    pg.evaluate("""async()=>{const {openMusic}=await import('/smt/app/js/files.js');const b=new Uint8Array(await(await fetch('/bench/jesu.mscz')).arrayBuffer());await smt.addPiece(await openMusic(b),{title:'x'})}""")
    ok('9/8 counts dotted quarters',pg.inner_text('#beatUnit')=='♩. =',pg.inner_text('#beatUnit')+pg.input_value('#bpm'));pg.fill('#bpm','50');pg.keyboard.press('Enter');pg.evaluate("()=>{for(let i=0;i<20;i++){for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}}");p=pg.evaluate('smt.follow.pos');pg.reload();pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pg.wait_for_timeout(300)
    ok('own piece comes back',pg.evaluate('smt.follow.pos')==p and pg.input_value('#bpm')=='50',[p,pg.evaluate('smt.score.title')]);pg.screenshot(path='/tmp/v2.png')
    pg.click('#homeBtn');pg.wait_for_timeout(200);pg.reload();pg.wait_for_timeout(500);ok('from the list, starts at the list',pg.locator('#home').is_visible());print(pg.inner_text('#pieces'),pg.inner_text('#samples li >> nth=0'))
go(f)
FF="Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:162.0) Gecko/20100101 Firefox/162.0"
def g(pg):
    pg.evaluate("()=>{let n=0;navigator.requestMIDIAccess=()=>new Promise((r,j)=>setTimeout(()=>++n<2?j(new DOMException('no','SecurityError')):r({inputs:new Map([['k',{id:'k',name:'Test Piano',state:'connected'}]])}),700))}")
    pg.click('#samples .go');pg.wait_for_timeout(600);pg.click('#inputBtn');pg.click('#dlgBody .choice >> nth=0');pg.wait_for_timeout(200);print(pg.inner_text('.midi-help')[:60]);pg.wait_for_timeout(900);pg.screenshot(path='/tmp/v3.png');print(pg.inner_text('.midi-help'));pg.keyboard.press('Escape');print(pg.inner_text('#inputBtn'));pg.click('#inputBtn');pg.click('button:has-text("Ask again")');pg.wait_for_timeout(1000);print(pg.inner_text('#inputText'),pg.locator('#inputBtn').is_visible(),pg.locator('.midi-help').is_visible())
import ui; ui.U=ui.U.replace("127.0.0.1","localhost"); go(g,user_agent=FF)
def m(pg): pg.click('#samples .go');pg.wait_for_timeout(700);pg.screenshot(path='/tmp/v4.png')
go(m,390,800)
