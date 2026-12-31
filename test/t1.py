from ui import *
def f(pg):
    pg.screenshot(path='/tmp/a1.png')
    pg.click('text=Minuet in G');pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pg.wait_for_timeout(300);pg.screenshot(path='/tmp/a2.png')
    pick(pg,'screen');pg.select_option('#names','both');pg.check('#ckChords');pg.wait_for_timeout(500);pg.screenshot(path='/tmp/a3.png')
    pg.set_input_files('#file','/home/claude/bench/jesu.mscz') if False else None
    print(pg.evaluate("[smt.view.at.size, smt.score.byId.size, smt.view.measureEls.length, smt.follow.seq.length]"))
go(f)
