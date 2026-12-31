# a scan in Safari's engine (WebKitGTK), watching its memory
import sys,time,subprocess,threading; sys.path.insert(0,'/home/claude/smt/test')
from run import serve
from selenium import webdriver
from selenium.webdriver.webkitgtk.options import Options
from selenium.webdriver.webkitgtk.service import Service
img=sys.argv[1]; limit=int(sys.argv[2]); P=int(sys.argv[4]) if len(sys.argv)>4 else 8177;serve('/home/claude',P)
o=Options();o.binary_location='/usr/lib/x86_64-linux-gnu/webkit2gtk-4.1/MiniBrowser';o.add_argument('--automation')
d=webdriver.WebKitGTK(options=o,service=Service('/usr/bin/WebKitWebDriver'));d.set_script_timeout(60)
d.get(f'http://127.0.0.1:{P}/'+(sys.argv[3] if len(sys.argv)>3 else 'smt/app')+'/?stay');time.sleep(2)
print(d.execute_script("return [navigator.userAgent,!!navigator.gpu,crossOriginIsolated,typeof OffscreenCanvas]"))
d.execute_script("window.L=[];for(const k of ['error','warn']){const f=console[k];console[k]=(...a)=>{L.push(k+': '+a.map(x=>x&&x.stack?x.message+' '+x.stack:String(x)).join(' ').slice(0,700));f(...a)}};const W=Worker;window.Worker=class extends W{constructor(...a){super(...a);this.addEventListener('message',e=>{if(e.data.error)L.push('WORKER '+e.data.error.slice(0,900))});this.addEventListener('error',e=>L.push('WERR '+e.message+' '+e.filename+':'+e.lineno))}}")
d.execute_script("document.getElementById('scanBtn').click()");time.sleep(.5)
d.execute_async_script("""const done=arguments[1],u=arguments[0];HTMLInputElement.prototype.click=function(){};(async()=>{document.getElementById('addPages').click();const b=await(await fetch(u)).blob(),dt=new DataTransfer();dt.items.add(new File([b],'photo.jpg',{type:b.type}));const f=document.getElementById('file');f.files=dt.files;f.onchange();done()})()""",img)
time.sleep(4);print('page added',d.execute_script("return document.querySelectorAll('#scanPages li').length"));d.execute_script("document.getElementById('readBtn').click()");t=time.time();last='';peak=0
def rss():
    x=subprocess.run("ps axo rss,comm | grep -i WebKitWebProc | sort -n | tail -1",shell=True,capture_output=True,text=True).stdout.split();return int(x[0])//1024 if x else 0
while time.time()-t<limit:
    time.sleep(1.5);r=rss();peak=max(peak,r)
    try: m=d.execute_script("return document.getElementById('player').hidden?document.querySelector('#scanProgress p').textContent:'OPENED'")
    except Exception as e: print('BROWSER GONE',str(e)[:200]);break
    if m!=last: print(round(time.time()-t),f'{r}MB',m,flush=True);last=m
    if m=='OPENED' or 'wrong' in m or 'No printed' in m: break
print('peak MB',peak);print('\n'.join(d.execute_script('return L')))
if last=='OPENED': print(d.execute_script("return [smt.score.measures.length,(smt.piece.doubts||[]).length]"))
d.quit()
