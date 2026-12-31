# a faint microphone, through the whole app, on an iPad-sized screen
import sys; sys.path.insert(0,'/home/claude/smt/test'); import ui
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/q.wav','--autoplay-policy=no-user-gesture-required'])
    c=b.new_context(user_agent=UA,viewport={'width':1180,'height':820},has_touch=True,permissions=['microphone']);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(ui.U);pg.wait_for_selector('#samples li');pg.click('text=Ode to Joy');pg.wait_for_timeout(600);ui.pick(pg,'mic');best=0
    for i in range(28):
        pg.wait_for_timeout(1000);best=max(best,pg.evaluate('smt.follow.pos'))
        if i==14: pg.evaluate('scrollTo(0,200)');pg.wait_for_timeout(150);pg.screenshot(path='/tmp/x1.png')
    print('got to step',best,'|',pg.inner_text('#inputText'),errs);b.close()
