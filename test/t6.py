from ui import *
N=lambda s,d,t='',st=1,v=1,x='',o=4,tm='',pre='':f"<note>{pre}<pitch><step>{s}</step><octave>{o}</octave></pitch><duration>{d}</duration><voice>{v}</voice>{f'<type>{t}</type>' if t else ''}{x}</note>"
def doc(ms,time=(4,4),div=8,title='T'): return '<?xml version="1.0"?><score-partwise version="4.0"><work><work-title>'+title+'</work-title></work><part-list><score-part id="P1"><part-name>P</part-name></score-part></part-list><part id="P1">'+''.join(f'<measure number="{i+1}">'+(f'<attributes><divisions>{div}</divisions><key><fifths>0</fifths></key><time><beats>{time[0]}</beats><beat-type>{time[1]}</beat-type></time><clef><sign>G</sign><line>2</line></clef></attributes>' if i==0 else '')+m+'</measure>' for i,m in enumerate(ms))+'</part></score-partwise>'
def f(pg):
    ok=lambda n,c,x='':print('ok ' if c else 'BAD',n,x)
    def op(xml):
        pg.evaluate("async x=>{const {parseXml}=await import('/smt/app/js/files.js');await smt.addPiece(parseXml(x),{title:'t'})}",xml);pg.wait_for_timeout(250)
    V="(m=>smt.score.part.notes.filter(n=>n.m===m).map(n=>`${n.rest?'r':n.step}@${n.t/smt.score.D}:${+(n.dur/smt.score.D).toFixed(3)}${n.grace?'g':''}v${n.voice}`).join(' '))"
    ID="(i=>smt.score.part.notes[i].id)"
    # 1 lost edits
    op(doc([N('C',8,'quarter')*4],title='A'));pg.click('#editBtn');pg.wait_for_timeout(200);pg.keyboard.press('ArrowUp');pg.wait_for_timeout(30);pg.reload();pg.wait_for_function('window.smt&&smt.score');pg.wait_for_timeout(500);ok('1 edit survives a quick reload',pg.evaluate("smt.score.part.notes[0].step")=='D')
    pg.click('#editBtn');pg.wait_for_timeout(200);pg.keyboard.press('ArrowUp');pg.wait_for_timeout(20);pg.click('#homeBtn');pg.click('#samples .go');pg.wait_for_timeout(500);pg.click('#homeBtn');pg.wait_for_timeout(200);pg.click('#pieces .go');pg.wait_for_timeout(500);ok('1 edit survives going to another piece',pg.evaluate("[smt.score.title,smt.score.part.notes[0].step]")==['A','E'])
    # 3 triplet
    op(doc([N('C',4,'eighth')+N('D',16,'half')+N('E',12,'quarter',x='<dot/>')]));r=pg.evaluate("()=>{const r=smt.editor.triplet(smt.score.part.notes[0].id);return [r,smt.editor.why,"+V+"(0)]}");ok('3 uneven triplet refused',r[0] is None,r[1])
    op(doc([N('C',4,'eighth')*2+N('D',4,'eighth')*2+N('E',16,'half')]));r=pg.evaluate("()=>{smt.editor.triplet("+ID+"(0));const a="+V+"(0),l=smt.score.measures[0].length/smt.score.D;smt.editor.triplet("+ID+"(1));return [a,l,"+V+"(0)]}");ok('3 triplet fills with a rest and goes back',r[1]==4 and 'r@' in r[0],r)
    # 5 gap in a voice
    op(doc([N('G',32,'whole',o=5)+'<backup><duration>32</duration></backup>'+N('C',8,'quarter',v=2)+'<forward><duration>8</duration></forward>'+N('E',16,'half',v=2)]));r=pg.evaluate("()=>{smt.editor.length("+ID+"(1),'eighth',0);return "+V+"(0)}");ok('5 later notes stay put','E@2:2' in r,r)
    r=pg.evaluate("()=>{const n=smt.score.part.notes.find(n=>n.step==='C');smt.editor.length(n.id,'half',0);return "+V+"(0)}");ok('5 lengthening uses the space','C@0:2v2 E@2:2' in r,r)
    # 6 trailing grace, 7 lyric
    g='<note><grace/><pitch><step>B</step><octave>4</octave></pitch><voice>1</voice><type>eighth</type></note>'
    op(doc([N('C',32,'whole')+g]));r=pg.evaluate("()=>{smt.editor.move("+ID+"(0),1);return "+V+"(0)}");ok('6 last grace note kept','g' in r,r)
    op(doc([N('C',32,'whole',x='<lyric><text>la</text></lyric>')+N('E',32,'whole',pre='<chord/>')]));r=pg.evaluate("()=>{smt.editor.remove("+ID+"(0));return smt.score.doc.querySelectorAll('lyric').length}");ok('7 words kept',r==1)
    t='<direction><direction-type><metronome><beat-unit>quarter</beat-unit><per-minute>50</per-minute></metronome></direction-type></direction>'
    op(doc([t+N('C',32,'whole'),N('D',32,'whole')+'<barline location="right"><repeat direction="backward"/></barline>',N('E',32,'whole')]));ok('21 tempo from the printed mark',pg.evaluate('smt.score.tempoAt(0)')==50);r=pg.evaluate("()=>{smt.editor.removeMeasure(0);const t=smt.score.tempoAt(0);smt.editor.insertMeasure(0);smt.editor.removeMeasure(1);return [t,smt.score.order.map(o=>o.m)]}");ok('7 tempo moves on',r[0]==50,r)
    # 8 title undo
    r=pg.evaluate("()=>{const E=smt.editor;E.move("+ID+"(0),1);E.title('New','Me');E.undo();return smt.score.title}");ok('8 undo goes one step',r=='T',r)
    # 14 multi rest
    op(doc([N('C',32,'whole'),'<attributes><measure-style><multiple-rest>4</multiple-rest></measure-style></attributes>'+'<note><rest measure="yes"/><duration>32</duration><voice>1</voice></note>']+['<note><rest measure="yes"/><duration>32</duration><voice>1</voice></note>']*3+[N('D',32,'whole')]));ok('14 every measure drawn',pg.evaluate("smt.view.measureEls.length")==6)
    # 16 endings
    B=lambda n,ty,loc,rep='':f'<barline location="{loc}"><ending number="{n}" type="{ty}"/>{rep}</barline>'
    R='<repeat direction="backward"/>';w=N('C',32,'whole')
    op(doc([w,B('1,2','start','left')+w+B('1,2','stop','right',R),B('3','start','left')+w+B('3','stop','right'),w]));ok('16 endings 1,2 then 3',pg.evaluate("smt.score.order.map(o=>o.m+1).join('')")=='12'*2+'134',pg.evaluate("smt.score.order.map(o=>o.m+1).join('')"))
    op(doc([w,w+'<direction><direction-type><words>Fine</words></direction-type></direction>',w,w+'<direction><direction-type><words>D.C. al Fine</words></direction-type></direction>']));ok('16 D.C. in words',pg.evaluate("smt.score.order.map(o=>o.m+1).join('')")=='123412')
    # 18 loop hides again, 17 loop follows edits
    op(doc([N(s,32,'whole') for s in 'CDEFG']));pg.click('#moreBtn');pg.fill('#more input >> nth=1','2') if False else None
    ins=pg.query_selector_all('#more input[type=number]');ins[0].fill('4');ins[1].fill('5');pg.click('text=Play these measures over and over');pg.keyboard.press('Escape')
    r=pg.evaluate("()=>{const p=()=>{for(const m of [...smt.follow.expected])smt.follow.noteOn(m)};p();const a=document.querySelectorAll('#score g.note.seen').length;p();return [a,document.querySelectorAll('#score g.note.seen').length,smt.follow.pos]}");pass
    pg.evaluate("()=>{smt.editor.removeMeasure(0);smt.resequence()}");ok('17 loop keeps its notes',pg.evaluate("[smt.follow.loop,smt.follow.seq[smt.follow.loop[0]].notes[0].step]")[1]=='F')
    # 20 3/8
    op(doc([N('C',2,'16th')*6],time=(3,8)));r=pg.evaluate("()=>{smt.editor.beamAll();return [...smt.score.doc.querySelectorAll('beam[number=\"1\"]')].map(b=>b.textContent[0]).join('')}");ok('20 3/8 beamed as one',r=='bcccce',r)
    # 24 restart at end, 22 letters
    r=pg.evaluate("()=>{while(!smt.follow.done)for(const m of [...smt.follow.expected])smt.follow.noteOn(m);const d=smt.follow.done;smt.follow.noteOn(smt.follow.seq[0].notes[0].midi);return [d,smt.follow.pos]}");ok('24 first note restarts',r[0] and r[1]<=1,r)
    pg.select_option('#names','both');pg.wait_for_timeout(100);ok('22 letters grow',pg.evaluate("parseFloat(getComputedStyle(document.querySelector('.names text')).fontSize)")>12,pg.evaluate("getComputedStyle(document.querySelector('.names text')).fontSize"));pg.select_option('#names','none')
    # 9 removed piece stays removed
    pg.click('#homeBtn');pg.wait_for_timeout(200);n=pg.locator('#pieces li').count();pg.click('#pieces .go');pg.wait_for_timeout(400);pg.evaluate("()=>{for(const m of [...smt.follow.expected])smt.follow.noteOn(m)}");pg.click('#homeBtn');pg.wait_for_timeout(100);pg.on('dialog',lambda d:d.accept());pg.click('#pieces .del');pg.wait_for_timeout(2000);pg.reload();pg.wait_for_selector('#samples li');pg.wait_for_timeout(300);ok('9 removed stays removed',pg.locator('#pieces li').count()==n-1)
    # 23 print
    pg.evaluate("window.print=()=>{}");pg.evaluate("""async()=>{const {openMusic}=await import('/smt/app/js/files.js');const b=new Uint8Array(await(await fetch('/bench/jesu.mscz')).arrayBuffer());await smt.addPiece(await openMusic(b),{title:'x'})}""");pg.click('#moreBtn');pg.click('#more >> text=Print');pg.wait_for_timeout(700);pg.pdf(path='/tmp/print.pdf',format='Letter',prefer_css_page_size=True)
go(f)
