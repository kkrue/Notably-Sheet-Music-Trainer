# quick playing through the whole app: does it keep up?
import sys; sys.path.insert(0,'/home/claude/smt/test'); import ui
from playwright.sync_api import sync_playwright
with sync_playwright() as p:
    for bpm,dur in((100,26),(200,17),(240,15)):
        b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream',f'--use-file-for-fake-audio-capture=/tmp/f{bpm}.wav','--autoplay-policy=no-user-gesture-required'])
        pg=b.new_context(permissions=['microphone']).new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto(ui.U);pg.wait_for_selector('#samples li');pg.click('text=Ode to Joy');pg.wait_for_timeout(400);pg.click('text=Right');pg.evaluate("window.caught=0;const c=smt.follow.catchUp.bind(smt.follow);smt.follow.catchUp=()=>{caught++;c()}");ui.pick(pg,'mic');pg.wait_for_timeout(dur*1000)
        print(bpm,'bpm: reached',pg.evaluate('smt.follow.pos'),'of 30, caught up',pg.evaluate('caught'),errs);b.close()
