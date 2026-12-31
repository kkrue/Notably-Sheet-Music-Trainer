from ui import *
def f(pg):
    pg.click('#samples .go');pg.wait_for_timeout(500);pg.click('#editBtn');pg.wait_for_timeout(300);print(pg.evaluate("document.activeElement.id"),pg.inner_text('.what'));pg.keyboard.press('ArrowUp');pg.wait_for_timeout(30);print(pg.evaluate("smt.score.part.notes[0].step"));pg.reload();pg.wait_for_timeout(500);print(pg.inner_text('#pieces'))
go(f)
