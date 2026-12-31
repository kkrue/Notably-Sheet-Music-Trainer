# how much of each short piece falls off the bottom of an iPad
import sys; sys.path.insert(0,'/home/claude/smt/test'); import ui
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--mute-audio'])
    for w,h in((1180,820),(1180,740),(1080,730),(1366,950),(820,1100),(390,700)):
        out=[]
        for i,n in enumerate(('Ode','Twinkle','Minuet')):
            c=b.new_context(user_agent=UA,viewport={'width':w,'height':h},has_touch=True);pg=c.new_page();pg.goto(ui.U);pg.wait_for_selector('#samples li');pg.click(f'#samples li:nth-child({i+1}) .go');pg.wait_for_timeout(900)
            out.append((n,'page taller by',pg.evaluate("document.documentElement.scrollHeight-innerHeight"),'music past status bar',pg.evaluate("Math.round(Math.max(...[...document.querySelectorAll('#score g.staff')].map(e=>e.getBoundingClientRect().bottom))-document.getElementById('dock').getBoundingClientRect().top)")))
            if (w,h,i)==(1180,740,0): pg.screenshot(path='/tmp/c1.png')
            c.close()
        print(w,h,*out,sep='\n   ')
    b.close()
