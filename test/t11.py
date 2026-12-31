from ui import *
def f(pg):
    pg.click('#samples .go');pg.wait_for_timeout(1200)
    q="(()=>{const b=document.querySelector('rect.band'),n=document.querySelector('g.note.now, .now');const r=e=>{const q=e?.getBoundingClientRect();return q&&[Math.round(q.x),Math.round(q.width)]};return [r(b),r(n),b.getAttribute('x')]})()"
    print('start',pg.evaluate(q));pg.click('#editBtn');pg.wait_for_timeout(900);print('edit',pg.evaluate(q));pg.keyboard.press('ArrowUp');pg.wait_for_timeout(900);print('up',pg.evaluate(q));pg.click('text=Done editing')
    for i in range(4): pg.wait_for_timeout(300);print('done',pg.evaluate(q))
    pg.screenshot(path='/tmp/n2.png')
go(f)
