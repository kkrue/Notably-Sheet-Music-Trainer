# reads pages with a side-by-side build (/home/claude/both) that decodes each line the old way and the new
from ui import *; import time,sys
import ui; ui.U=ui.U.replace('/smt/app/','/both/')
imgs=sys.argv[1:]
def f(pg):
    pg.context.on('console',lambda m:None)
    for im in imgs:
        pg.goto(ui.U);pg.wait_for_selector('#samples li');pg.click('#scanBtn')
        while pg.locator('#scanPages li button').count() and pg.locator('#scanPages li').count(): pg.locator('#scanPages li button').last.click()
        with pg.expect_file_chooser() as fc: pg.click('#addPages')
        fc.value.set_files('/home/claude/bench/'+im);pg.wait_for_selector('#scanPages li');pg.wait_for_timeout(500)
        print('==',im,flush=True);t=time.time();pg.click('#readBtn')
        while time.time()-t<400 and not pg.locator('#player').is_visible(): pg.wait_for_timeout(1000)
        print(round(time.time()-t),'s',pg.evaluate("window.smt?.score?[smt.score.measures.length,smt.piece.doubts.length,smt.score.measures.filter(m=>m.length!==m.nominal).length]:0"),flush=True)
import playwright.sync_api
_go=ui.go
def fn(pg):
    pg.on('console',lambda m:'CMP' in m.text and print(m.text,flush=True)); f(pg)
_go(fn)
