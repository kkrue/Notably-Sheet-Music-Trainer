# five real low chords, through the whole app
import sys; sys.path.insert(0,'/home/claude/smt/test'); import ui
from playwright.sync_api import sync_playwright
S={'F1 A1 C2':1,'G2 B2 D3':1,'G2 C3 E3':1,'F2 A2 C3':1,'F2 B2 D3':1}
X='<score-partwise version="4.0"><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">'+''.join('<measure number="%d">%s%s</measure>'%(i+1,'<attributes><divisions>1</divisions><time><beats>4</beats><beat-type>4</beat-type></time><clef><sign>F</sign><line>4</line></clef></attributes>' if not i else '',''.join('<note>%s<pitch><step>%s</step><octave>%s</octave></pitch><duration>4</duration><type>whole</type></note>'%('<chord/>' if j else '',n[0],n[1]) for j,n in enumerate(c.split()))) for i,c in enumerate(S))+'</part></score-partwise>'
with sync_playwright() as p:
    b=p.chromium.launch(executable_path='/usr/bin/google-chrome',args=['--no-sandbox','--use-fake-ui-for-media-stream','--use-fake-device-for-media-stream','--use-file-for-fake-audio-capture=/tmp/low.wav','--autoplay-policy=no-user-gesture-required'])
    pg=b.new_context(permissions=['microphone']).new_page();errs=[];pg.on('pageerror',lambda e:errs.append(str(e)));pg.goto(ui.U);pg.wait_for_selector('#samples li')
    pg.evaluate("async x=>{const {openMusic}=await import('/smt/app/js/files.js');await smt.addPiece(await openMusic(new TextEncoder().encode(x)),{title:'low'})}",X);pg.wait_for_timeout(500);ui.pick(pg,'mic');last=0;log=[]
    for i in range(230):
        pg.wait_for_timeout(100);n=pg.evaluate('smt.follow.done?99:smt.follow.pos')
        if n!=last: log.append((round(i/10,1),n));last=n
        if n==99: break
    print('steps reached',log,errs);b.close()
