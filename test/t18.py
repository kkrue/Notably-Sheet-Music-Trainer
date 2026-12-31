# the saved sound: is it what the microphone heard, and does the log line up with it?
import sys,json,base64,wave; sys.path.insert(0,'/home/claude/smt/test'); import ui, numpy as np
from playwright.sync_api import sync_playwright
UA='Mozilla/5.0 (iPad; CPU OS 18_6 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Mobile/15E148 Safari/604.1'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/q.wav','--autoplay-policy=no-user-gesture-required'])
    c=b.new_context(user_agent=UA,viewport={'width':1180,'height':820},has_touch=True,permissions=['microphone'],accept_downloads=True);pg=c.new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)))
    pg.goto(ui.U);pg.wait_for_selector('#samples li');pg.click('text=Ode to Joy');pg.wait_for_timeout(500);ui.pick(pg,'mic');pg.click('#moreBtn');print('hidden when off',pg.locator('#more button:has-text("Save the last")').count()==0);pg.keyboard.press('Escape');pg.click('#helpBtn');pg.click('text=Developer mode');pg.screenshot(path='/tmp/r2.png');pg.keyboard.press('Escape');pg.wait_for_timeout(6000);pg.click('#moreBtn');pg.click('#more button:has-text("Clear") >> nth=-1');pg.wait_for_timeout(8000)
    pg.click('#moreBtn');pg.wait_for_timeout(300);pg.screenshot(path='/tmp/r1.png')
    with pg.expect_download() as d: pg.click('button:has-text("Save the last 40 seconds")')
    f=d.value;f.save_as('/tmp/rec.json');print(f.suggested_filename,errs);b.close()
r=json.load(open('/tmp/rec.json'));x=np.frombuffer(base64.b64decode(r['pcm16']),'<i2')/32767/r['gain'];SR=r['sampleRate']
print({k:v for k,v in r.items() if k not in('pcm16','log','steps','settings','browser')},'seconds',round(len(x)/SR,1),'peak',abs(x).max(),'log',len(r['log']),r['log'][:5])
# each heard note against the nearest jump in loudness
e=np.sqrt(np.convolve(x**2,np.ones(480)/480,'same'));
for l in [l for l in r['log'] if 'heard' in l][:8]:
    i=int((l['at']-r['audioStart'])/1000*SR);w=e[max(0,i-SR//4):i+SR//4:240];j=np.argmax(np.diff(w));print(l['heard'],'jump at',round((j*240-min(i,SR//4))/SR*1000),'ms from the log',end='; ')
