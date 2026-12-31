# the title and composer are edited in place
from ui import *
def T(pg): return [pg.inner_text('#pieceTitle') if pg.locator('#pieceTitle').is_visible() else None,pg.input_value('#editTitle') if pg.locator('#editTitle').is_visible() else None,pg.input_value('#editBy'),pg.evaluate('[smt.score.title,smt.score.composer]')]
def f(pg):
    w=pg.viewport_size['width'];pg.click('#samples li button >> nth=0');pg.wait_for_selector('#player:visible');pg.wait_for_timeout(1500);print('playing',T(pg))
    pg.click('#moreBtn');pg.wait_for_timeout(200);print('in More:','Change the title' in pg.inner_text('#more'));pg.screenshot(path=f'/tmp/r0{w}.png');pg.keyboard.press('Escape')
    pg.click('#editBtn');pg.wait_for_timeout(300);print('editing',T(pg));pg.screenshot(path=f'/tmp/r{w}.png')
    pg.fill('#editTitle','Jingle Bells');pg.keyboard.press('Enter');pg.wait_for_timeout(300);print('enter',T(pg))
    pg.fill('#editBy','J. Pierpont');pg.evaluate("document.getElementById('editBtn').click()");pg.wait_for_timeout(600);print('done, still in the box',T(pg))
    pg.click('#editBtn');pg.click('#editBar >> text=Undo');pg.wait_for_timeout(800);print('undo',T(pg));pg.fill('#editTitle','');pg.keyboard.press('Tab');print('emptied',T(pg))
    pg.fill('#editTitle','Sleigh song');pg.evaluate("document.getElementById('homeBtn').click()");pg.wait_for_timeout(1200);print('list:',pg.inner_text('#pieces')[:60].replace('\n',' '))
go(f);go(f,w=820,h=1180);go(f,w=390,h=800)
