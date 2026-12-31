from ui import *
import time
def f(pg):
    pg.click('#scanBtn')
    with pg.expect_file_chooser() as fc: pg.click('#addPages')
    fc.value.set_files('/home/claude/bench/Fur_Elise_Easy.pdf');pg.wait_for_selector('#scanPages li');print('title guess:',pg.input_value('#scanTitle'));pg.wait_for_timeout(300);t=time.time();pg.click('#readBtn')
    seen=[]
    while time.time()-t<560:
        pg.wait_for_timeout(700);m=pg.inner_text('#scanProgress p') if pg.locator('#scanProgress').is_visible() else ''
        if m and (not seen or m!=seen[-1]): seen.append(m)
        if len(seen)==6: pg.screenshot(path='/tmp/g1.png')
        if pg.locator('#player').is_visible(): break
    print('took',round(time.time()-t),'s');print(seen[:3],seen[-6:]);pg.wait_for_timeout(1500);print('toast',pg.inner_text('#toast'));print(pg.evaluate("[smt.score.title,smt.score.measures.length,smt.score.part.notes.filter(n=>n.midi).length,smt.piece.doubts.length,smt.score.measures.filter(m=>m.length!==m.nominal).length]"));pg.screenshot(path='/tmp/g2.png',full_page=True)
go(f)
