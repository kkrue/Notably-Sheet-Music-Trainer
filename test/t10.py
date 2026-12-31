# the app as the NAS serves it: same file types, and (http) an address the browser doesn't treat as secure
import http.server,threading,functools,time,sys
from playwright.sync_api import sync_playwright
M={'.js':'application/javascript','.json':'application/json','.wasm':'application/wasm','.zip':'application/zip','.woff2':'font/woff2','.png':'image/png','.svg':'image/svg+xml','.css':'text/css','.html':'text/html','.txt':'text/plain'}
class H(http.server.SimpleHTTPRequestHandler):
    def guess_type(s,p): return next((v for k,v in M.items() if p.endswith(k)),'application/octet-stream')
    def log_message(s,*a): pass
srv=http.server.ThreadingHTTPServer(('127.0.0.1',8155),functools.partial(H,directory='/home/claude/smt/app'));threading.Thread(target=srv.serve_forever,daemon=True).start()
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--host-resolver-rules=MAP nas 127.0.0.1','--no-proxy-server'])
    pg=b.new_page();errs=[];pg.on('console',lambda m:m.type=='error' and errs.append(m.text));pg.on('pageerror',lambda e:errs.append('ERR '+str(e)))
    pg.goto('http://nas:8155/?stay');pg.wait_for_selector('#samples li');print('secure',pg.evaluate('isSecureContext'))
    pg.click('#samples .go');pg.wait_for_timeout(1500);print('notes drawn',pg.locator('#player svg g.note').count());pg.click('#editBtn');pg.wait_for_timeout(300);pg.keyboard.press('ArrowUp');pg.wait_for_timeout(1500);pg.click('text=Done editing');pg.screenshot(path='/tmp/n1.png')
    pg.reload();pg.wait_for_timeout(800);print('saved:',pg.inner_text('#pieces')[:40])
    pg.evaluate("document.querySelector('.input-ask,#inputBtn,[id*=input]')?.id");
    pg.click('#scanBtn')
    with pg.expect_file_chooser() as fc: pg.click('#addPages')
    fc.value.set_files('/home/claude/bench/Fur_Elise_Easy.pdf');pg.wait_for_selector('#scanPages li');t=time.time();pg.click('#readBtn')
    while time.time()-t<400 and not pg.locator('#player').is_visible(): pg.wait_for_timeout(1000)
    print('scan',round(time.time()-t),'s',pg.inner_text('#toast'));print('errors',errs[:6]);b.close()
