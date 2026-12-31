import os,sys; os.environ.setdefault('PORT','8140'); sys.path.insert(0,'/home/claude/smt/test'); sys.argv=[sys.argv[0]]+sys.argv[1:]
import run; from playwright.sync_api import sync_playwright
run.serve(); U=f"http://127.0.0.1:{run.PORT}/smt/app/index.html"
def go(fn,w=1280,h=860,**k):
    with sync_playwright() as p:
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--mute-audio','--autoplay-policy=no-user-gesture-required','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream']+k.pop('args',[]))
        c=b.new_context(viewport={'width':w,'height':h},**k);pg=c.new_page();errs=[]
        pg.on('console',lambda m:m.type in('error','warning') and errs.append(m.text));pg.on('pageerror',lambda e:errs.append('ERR '+str(e)+' '+(e.stack or '')[:400]))
        pg.goto(U);pg.wait_for_selector('#samples li');fn(pg);print('errors:',[e[:600] for e in errs if '404' not in e]);b.close()

def pick(pg,what):
    pg.click('#inputBtn');pg.click('#dlgBody .choice >> nth=%d'%['midi','mic','screen'].index(what));pg.wait_for_timeout(200);pg.keyboard.press('Escape');pg.wait_for_timeout(150)
