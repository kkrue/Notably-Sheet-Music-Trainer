# serves the app and runs a test script inside a real browser
import os
PORT=int(os.environ.get('PORT','8123'))
import sys,subprocess,time,json,functools,threading,http.server
from playwright.sync_api import sync_playwright
class H(http.server.SimpleHTTPRequestHandler):
    extensions_map={**http.server.SimpleHTTPRequestHandler.extensions_map,'.mjs':'text/javascript','.wasm':'application/wasm'}
    def end_headers(self):
        if '--iso' in sys.argv: self.send_header('Cross-Origin-Opener-Policy','same-origin'); self.send_header('Cross-Origin-Embedder-Policy','require-corp')
        super().end_headers()
    def log_message(self,*a):pass
def serve(root='/home/claude',port=PORT):
    s=http.server.ThreadingHTTPServer(('127.0.0.1',port),functools.partial(H,directory=root));threading.Thread(target=s.serve_forever,daemon=True).start();return s
if __name__=='__main__':
    serve()
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox']);pg=b.new_page()
        pg.on('console',lambda m:print(m.text));pg.on('pageerror',lambda e:print('ERR',e))
        pg.goto(f'http://127.0.0.1:{PORT}/smt/test/page.html'+next((a for a in sys.argv if a.startswith('?')),''));pg.evaluate("u=>import(u)","/smt/test/"+sys.argv[1]);x=pg.evaluate('window.out||""');o=next((a[5:] for a in sys.argv if a.startswith('--to=')),None);o and open(o,'w').write(x);b.close()
