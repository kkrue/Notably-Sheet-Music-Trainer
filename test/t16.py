# does the page follow the music? iPad screen, long piece, both modes
import sys; sys.path.insert(0,'/home/claude/smt/test'); import ui
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
VIS="""()=>{const b=document.querySelector('#score rect.band').getBoundingClientRect(),t=document.getElementById('tools').getBoundingClientRect(),d=document.getElementById('dock').getBoundingClientRect();return {y:Math.round(scrollY),above:Math.round(b.top-t.bottom),below:Math.round(d.top-b.bottom)}}"""
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required'])
    for w,h in((1180,820),):
        for keys in (False,):
            c=b.new_context(user_agent=UA,viewport={'width':w,'height':h},has_touch=True);pg=c.new_page();pg.goto(ui.U);pg.wait_for_selector('#samples li')
            pg.evaluate("""async()=>{const {openMusic}=await import('/smt/app/js/files.js');const b=new Uint8Array(await(await fetch('/bench/jesu.mscz')).arrayBuffer());await smt.addPiece(await openMusic(b),{title:'x'})}""");pg.wait_for_timeout(800)
            if keys: pg.check('#ckKeys');pg.wait_for_timeout(300)
            n=pg.evaluate('smt.follow.seq.length');bad=[];ys=[];ahead=[]
            for i in range(0,n-1):
                pg.evaluate("()=>{for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}")
                if i%9==8:
                    pg.wait_for_timeout(700);r=pg.evaluate(VIS);ys.append(r['y']);ahead.append(r['below'])
                    if r['above']<0 or r['below']<0: bad.append((i,r))
                if i==200 and (w,keys)==(1180,False): pg.screenshot(path='/tmp/s1.png')
                if i>330: break
            print(w,h,'keyboard' if keys else '','scrolls',len(set(ys)),'to',max(ys),'| least room below the notes',min(ahead),'| hidden',len(bad),bad[:3]);c.close()
    b.close()
