from ui import *
def f(pg):
    pg.evaluate("""async()=>{const {openMusic}=await import('/smt/app/js/files.js');const b=new Uint8Array(await(await fetch('/bench/jesu.mscz')).arrayBuffer());await smt.addPiece(await openMusic(b),{title:'x'})}""")
    pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pg.check('#ckChords');pg.wait_for_timeout(600);pg.screenshot(path='/tmp/b1.png')
    # play 60 steps through the app itself
    pick(pg,'screen')
    pg.evaluate("""()=>{for(let i=0;i<60;i++){for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}}""");pg.wait_for_timeout(700);pg.screenshot(path='/tmp/b2.png')
    pg.evaluate("""()=>{for(let i=0;i<7;i++){for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}}""");pg.wait_for_timeout(700);pg.screenshot(path='/tmp/b3.png')
    pg.click('#editBtn');pg.wait_for_timeout(400);pg.keyboard.press('ArrowUp');pg.wait_for_timeout(700);pg.screenshot(path='/tmp/b4.png')
    pg.click('text=Done editing');pg.click('#moreBtn');pg.wait_for_timeout(300);pg.screenshot(path='/tmp/b5.png')
go(f)
def g(pg):
    pg.click('text=Ode to Joy');pg.wait_for_selector('#score .band[visibility=visible]',state='attached');pick(pg,'screen');pg.select_option('#names','both');pg.wait_for_timeout(600);pg.screenshot(path='/tmp/b6.png')
go(g,w=390,h=800,has_touch=True)
