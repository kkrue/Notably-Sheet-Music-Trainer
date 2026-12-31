# clefs: a repeated one goes by itself from scanned music; others can be changed or removed, and undone
from ui import *
import ui
def f(pg):
    pg.click('#samples li button >> nth=0');pg.wait_for_selector('#player:visible');pg.wait_for_timeout(1500)
    print(pg.evaluate("""async(v)=>{const s=smt.score,E=smt.editor,mk=(num,sign,line)=>{const a=E.el('attributes'),c=E.el('clef',null,{number:num});c.append(E.el('sign',sign),E.el('line',line));a.append(c);return a};
      window.pit=()=>smt.score.part.notes.filter(n=>n.staff===1&&n.m<5).map(n=>n.m+':'+(n.step||'r')+(n.octave??'')).join(' ');
      const e=s.measures[3].els[0],b=[...e.children].find(x=>x.tagName==='backup');b?b.before(mk(1,'G',2)):e.append(mk(1,'G',2)); const n=[...s.measures[1].els[0].children].filter(x=>x.tagName==='note')[2]; n.before(mk(1,'F',4)); s.refresh();await smt.redraw({keepScroll:true});return pit()}"""))
    pg.click('#editBtn');pg.wait_for_timeout(400)
    def tap(i): 
        b=pg.locator('#score g.layer g.clef').nth(i).bounding_box();pg.mouse.click(b['x']+b['width']/2,b['y']+b['height']/2);pg.wait_for_timeout(300);print('bar:',pg.inner_text('#editBar').replace('\n',' '),'|',pg.inner_text('#say'),'| sel',pg.locator('#score g.clef.sel').count())
    n=lambda:pg.locator('#score g.layer g.clef').count()
    print('clefs',n());tap(1);pg.screenshot(path='/tmp/k1.png')
    pg.click('#editBar >> text=Delete');pg.wait_for_timeout(1200);print('after delete',n(),pg.evaluate('pit()'))
    tap(0);pg.click('#editBar >> text=Treble');pg.wait_for_timeout(1200);print('bass->treble',n(),pg.evaluate('pit()'),pg.inner_text('#editBar').replace('\n',' '))
    pg.click('#editBar >> text=Undo');pg.wait_for_timeout(1200);print('undo',pg.evaluate('pit()'))
    tap(0);pg.keyboard.press('Delete');pg.wait_for_timeout(1200);print('del key',n(),pg.evaluate('pit()'))
    pg.keyboard.press('Control+z');pg.wait_for_timeout(1000);print('undo',n())
    print('repeated dropped:',pg.evaluate("""async(v)=>{const {dropRepeatedClefs:d}=await import('./js/repair.js?v='+v),E=smt.editor,s=smt.score;const a=E.el('attributes'),c=E.el('clef',null,{number:2});c.append(E.el('sign','F'),E.el('line',4));a.append(c);s.measures[4].els[0].append(a);return [d(s),d(s),E.clefs().length]}""",'1.3.4'))
    b=pg.locator('#score g.note').nth(3).bounding_box();pg.mouse.click(b['x']+5,b['y']+b['height']-4);pg.wait_for_timeout(300);print('note:',pg.inner_text('#editBar')[:30].replace('\n',' '))
go(f,w=820,h=1180)
