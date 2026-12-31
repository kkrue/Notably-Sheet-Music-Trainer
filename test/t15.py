# inside the MIDIWeb app: plain http, an iPad, and MIDI supplied by the app itself
import http.server,threading,functools
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    def log_message(s,*a): pass
s=http.server.ThreadingHTTPServer(('127.0.0.1',80),functools.partial(H,directory='/home/claude/smt/app'));threading.Thread(target=s.serve_forever,daemon=True).start()
UA='Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
MIDI="(()=>{const inp={id:'k',name:'Test Piano',state:'connected',onmidimessage:null};navigator.requestMIDIAccess=async()=>({inputs:new Map([['k',inp]]),onstatechange:null});window.hit=(m,v=90)=>inp.onmidimessage?.({data:[v?0x90:0x80,m,v],timeStamp:performance.now()})})()"
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--host-resolver-rules=MAP nas 127.0.0.1','--no-proxy-server'])
    for late in (False,True):       # is MIDI there from the start, or only once the page has loaded?
        for q in ('','?stay'):
            if late and not q: continue
            c=b.new_context(user_agent=UA,viewport={'width':1180,'height':820},has_touch=True);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
            if not late: pg.add_init_script(MIDI)
            pg.goto('http://nas/'+q);
            if late: pg.evaluate(MIDI)
            pg.wait_for_selector('#samples li');pg.click('text=Ode to Joy');pg.wait_for_timeout(700);pg.click('#inputBtn');pg.click('#dlgBody .choice >> nth=0');pg.wait_for_timeout(300);pg.keyboard.press('Escape')
            pg.click('#hands [data-v=right]') if pg.locator('#hands [data-v=right]').count() else pg.click('text=Right');pg.wait_for_timeout(300)
            a=pg.evaluate('[smt.follow.pos,isSecureContext]');pg.evaluate('hit(64)');pg.wait_for_timeout(100);pg.evaluate('hit(64,0)');one=pg.evaluate('smt.follow.pos');pg.evaluate('hit(64)');pg.wait_for_timeout(100)
            print(pg.url,'late' if late else 'early',a,'|',pg.inner_text('#inputText'),'| one press:',one,'two:',pg.evaluate('smt.follow.pos'),errs);c.close()
    b.close()
