from ui import *
def st(pg): return [pg.inner_text('#inputText'),pg.locator('.mic-btn >> visible=true').count() and pg.inner_text('.mic-btn >> visible=true')]
def f(pg):
    pg.click('#samples li button >> nth=0');pg.wait_for_selector('#player:visible');pg.wait_for_timeout(1500)
    print('before',st(pg));pick(pg,'mic');pg.wait_for_timeout(1500);print('mic on',st(pg));pg.screenshot(path='/tmp/m1.png')
    pg.click('.mic-btn >> visible=true');pg.wait_for_timeout(400);print('stopped',st(pg));pg.screenshot(path='/tmp/m2.png')
    pg.click('#homeBtn');pg.wait_for_timeout(400);pg.click('#samples li button >> nth=1');pg.wait_for_timeout(1500);print('next piece',st(pg))
    pg.click('.mic-btn >> visible=true');pg.wait_for_timeout(1500);print('started',st(pg));pick(pg,'midi');pg.wait_for_timeout(500);print('midi',st(pg))
go(f);go(f,w=390,h=800)
