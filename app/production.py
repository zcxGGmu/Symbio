"""Local media projects. Text and acceptance remain versioned desk tasks."""
import base64
import json
import re
import secrets
import shutil
import tempfile
import threading
import time
from datetime import date, datetime, timedelta
from pathlib import Path

import desk
from desk import check, clean, ident, uid
import native_host
import studio_ai
import studio_auto
import studio_voice
import studio_comfy
import studio_render as render

CHANNELS=('小红书','抖音','B 站')
ACTIVE={}
ACCESS={}
PROFILE='settings'
EXAMPLE=Path(__file__).resolve().parents[1]/'样例交付'/'合上书以后'
CINEMA=EXAMPLE.parent/'读完就忘-光影版'
AUTO_SAMPLE=EXAMPLE.parent/'读完就忘-本机配音版'
DOC=re.compile(r'创作/(?:[a-f0-9]{16}|settings)\.json')
INPUT=re.compile(r'[a-f0-9]{16}\.(?:mov|mp4|jpg|png|wav|m4a|mp3|flac)')
PUBLIC=re.compile(r'(?:[HV]\.mp4|[HV][0-9]{1,2}\.png|captions\.srt|report\.json|timeline\.json|alignment\.json|generation\.json|narration\.json|旁白\.wav|母稿\.txt)')

def now():
    return datetime.now().astimezone().isoformat(timespec='seconds')

def inside(*parts):
    path=desk.root().joinpath(*parts)
    check(path.resolve()==desk.root().resolve().joinpath(*parts),'资料路径异常。')
    return path

def validate(v,key):
    check(isinstance(v,dict) and v.get('schema')==1 and v.get('id')==key and
          type(v.get('rev')) is int and v['rev']>=0,'创作记录格式不正确。')
    if key==PROFILE:
        clean(v['name'],40)
        clean(v['style'],800)
        for pid,row in v.get('profiles',{}).items():
            if pid!='default':ident(pid)
            clean(row['name'],40)
            clean(row['style'],800)
        if 'current' in v:check(v['current'] in v['profiles'],'找不到当前频道。')
    else:
        ident(key)
        if v.get('shots'):studio_ai.plan(v['shots'])
        for name in v.get('files',{}).values():
            check(isinstance(name,str) and INPUT.fullmatch(name),'素材编号无效。')
        if v.get('run'):ident(v['run'])
        for k in v.get('channels',{}):check(k in CHANNELS,'渠道无效。')
    return v

def load(key):
    if key!=PROFILE:ident(key)
    path=inside('创作',key+'.json')
    if path.is_file():return validate(json.loads(path.read_bytes()),key)
    v=dict(schema=1,rev=0,id=key)
    if key==PROFILE:v.update(name='我的频道',style='')
    else:v.update(shots=[],phase='draft',files={},channels={},history=[],run='',steps=[],version=0)
    return v

def save(v):
    validate(v,v['id'])
    v.update(rev=v['rev']+1,updated=now())
    raw=json.dumps(v,ensure_ascii=False,separators=(',',':')).encode()
    check(len(raw)<2000000,'工程记录已满，请另存为新工程。')
    native_host.atomic(inside('创作',v['id']+'.json'),raw)
    return v

def folder(v):
    return inside('视频工程',ident(v['id']),ident(v['run']))

def active(v):
    return (desk.root(),v['id']) in ACTIVE

def check_task(t,v):
    desk.ensure_task(t,desk.journal())
    check(t['scene']=='video' and v.get('epoch',1)==t.get('epoch',1),'视频任务版本已变化，请重新保存分镜。')

def path_for(v,name):
    check(PUBLIC.fullmatch(name),'不支持的交付物。')
    p=folder(v)/name
    check(p.is_file() and not p.is_symlink(),'交付文件失联，请重新渲染。')
    return p

def verify(v):
    report=v['report']
    for k in ('H','V'):
        check(render.digest(path_for(v,k+'.mp4'))==report['files'][k]['sha256'],'成片文件已变化，请重新渲染。')
    check(render.digest(path_for(v,'captions.srt'))==report['srt'],'字幕文件已变化，请重新渲染。')
    if report.get('alignment'):
        check(render.digest(path_for(v,'alignment.json'))==report['alignment']['sha256'],'对齐记录已变化。')
    if report.get('generationDigest'):
        check(render.digest(path_for(v,'generation.json'))==report['generationDigest'],'生成记录已变化。')
    if report.get('narration'):
        receipt=report['narration']
        check(render.digest(path_for(v,'旁白.wav'))==report['voice'] and
              render.digest(path_for(v,'母稿.txt'))==receipt['script'] and
              render.digest(path_for(v,'narration.json'))==receipt['sha256'],'交付的自动配音、母稿或配音记录已变化。')
    if 'timeline' in report:
        check(render.digest(path_for(v,'timeline.json'))==report['timeline'],'时间轴已变化。')
        for name,expected in report['covers'].items():
            check(render.digest(path_for(v,name))==expected,'封面已变化。')

def public(v):
    out=dict(v)
    if v.get('rushes') and v.get('run'):
        zone=bool(getattr(desk.ZONE,'practice',False))
        out['assetUrl']=access_url((zone,v['id'],'asset:'+v['run']))
    if v.get('files',{}).get('voice'):
        name=v['files']['voice']
        zone=bool(getattr(desk.ZONE,'practice',False))
        key=(zone,v['id'],'voice:'+name)
        out['voiceUrl']=access_url(key)+'voice.'+name.split('.')[-1]
    if out['phase']=='running' and not active(out):
        out.update(phase='error',error='上次任务已中断，可从缓存重试。')
    if v.get('run') and v.get('report') and v['phase'] in ('proof','final','accepted','sent'):
        if not all((folder(v)/n).is_file() for n in ('H.mp4','V.mp4','captions.srt')):
            out.update(missing=True)
            return out
        # No credentials or user-provided file paths in renderer requests.
        key=(bool(getattr(desk.ZONE,'practice',False)),v['id'],v['run'])
        out.update(url=access_url(key),directory=str(folder(v)))
    return out

def access_url(key):
    for k,rec in list(ACCESS.items()):
        if rec[1]<time.monotonic():ACCESS.pop(k,None)
    token=next((k for k,r in ACCESS.items() if r[0]==key),None) or secrets.token_hex(24)
    ACCESS[token]=(key,time.monotonic()+3600)
    return '/production/'+token+'/'

def stream(token,name):
    with desk.LOCK:
        key,expires=ACCESS.get(token,(None,0))
        check(key and time.monotonic()<expires,'预览已失效。')
        old=getattr(desk.ZONE,'practice',False)
        try:
            desk.ZONE.practice,video,run=key
            if run.startswith('film:'):
                import studio_delivery
                return studio_delivery.stream(video,run[5:],name)
            if run.startswith('content:'):
                import studio_demo
                return studio_demo.stream(video,run[8:],name)
            t=desk.read('任务',video)
            v=load(video)
            check_task(t,v)
            if run.startswith('asset:'):
                match=re.fullmatch(r'shot(0|[1-9][0-9]?)\.(png|mp4)',name)
                check(match and run=='asset:'+v['run'],'素材预览已失效。')
                i,ext=match.groups()
                item=v.get('rushes',{}).get(i,{}).get('image' if ext=='png' else 'video')
                check(item and re.fullmatch('[a-f0-9]{64}',item['key']),'此镜仍在制作。')
                path=inside('视频工程',video,'生成素材',item['key']+'.'+ext)
                check(path.is_file() and render.digest(path)==item['sha256'],'生成素材已变化。')
                return path
            if run.startswith('voice:'):
                asset=v['files'].get('voice')
                check(asset and run=='voice:'+asset and name=='voice.'+asset.split('.')[-1],'录音已更换。')
                path=inside('视频工程',video,'导入',asset)
                check(path.is_file(),'录音已失联。')
                return path
            check(v.get('run')==run and v['phase'] in ('proof','final','accepted','sent'),'版本已变化。')
            return path_for(v,name)
        finally:desk.ZONE.practice=old

def editable(t,v):
    reopened=t.get('epoch',1)!=v.get('epoch',1) and t['state']!='已验收'
    check(t['scene']=='video' and not active(v) and (reopened or v['phase'] not in ('sent','accepted')),'请等待制作结束，已交付工程请另建版本。')
    check(not t.get('handoff') or t['handoff']['status']=='已接收','请先接收交接。')

def invalidate(v,t):
    v.update(phase='draft',epoch=t.get('epoch',1),run='',steps=[],error='',report=None,stills={},rushes={})
    v.update(direct=False,voiceOnly=False)

def refresh_voice(v):
    # Imported recordings remain under manual control. A synthesized track
    # can only be attached to the exact text and time windows it was made for.
    if v.get('narration') and studio_voice.script_key(v['shots'])!=v['narration']['script']:
        v['files'].pop('voice',None)
        v.pop('audio',None)
        v.pop('narration',None)

def clear_voice_settings(v):
    for name in ('speaker','pace'):
        v.get('options',{}).pop(name,None)

def upload(d,body):
    old=getattr(desk.ZONE,'practice',False)
    desk.ZONE.practice=d['practice']=='1'
    try:
        with desk.LOCK:
            t=desk.current_task(dict(id=d['id'],rev=int(d['rev'])),desk.journal())
            v=load(t['id'])
            check(v['rev']==int(d['version']),'制作计划已变化。')
            editable(t,v)
            slot,ext=d['slot'],d['ext']
            check((slot=='voice' and ext in ('mp3','m4a','wav','flac')) or
                  (slot.isdecimal() and str(int(slot))==slot and int(slot)<len(v['shots']) and
                   not v['shots'][int(slot)]['locked'] and ext in ('mov','mp4','png','jpg')),'请选择支持的素材或解锁镜头。')
            name=uid()+'.'+ext
            path=inside('视频工程',t['id'],'导入',name)
            path.parent.mkdir(parents=True,exist_ok=True)
            length=int(d['size'])
            check(0<length<=512*1024**2,'单个文件上限 512 MB。')
        try:
            with path.open('xb') as f:
                while length:
                    b=body.read(min(1048576,length))
                    check(b,'文件上传不完整。')
                    length-=len(b)
                    f.write(b)
            info=render.probe(path)
            check(any(x.get('codec_type')==('audio' if slot=='voice' else 'video') for x in info['streams']),'素材类型不正确。')
            if slot=='voice':v['audio']=render.waveform(path)
            with desk.LOCK:
                desk.current_task(t,desk.journal())
                check(load(t['id'])['rev']==v['rev'] and not active(v),'任务已变动。')
                v['files'][slot]=name
                if slot=='voice':
                    v.pop('narration',None)
                    clear_voice_settings(v)
                invalidate(v,t)
                return save(v)
        except Exception:
            path.unlink(missing_ok=True)
            raise
    finally:desk.ZONE.practice=old

def worker(zone,key,version,run,final):
    desk.ZONE.practice=zone
    def project():
        v=load(key)
        t=desk.current_task(dict(id=key,rev=version),desk.journal())
        check_task(t,v)
        check(v['run']==run and v['phase']=='running','工程版本已变动。')
        check(not v.get('cancel'),'已取消制作。')
        return v
    def update(i,msg):
        with desk.LOCK:
            v=project()
            v['steps']=v['steps'][:i]+[dict(name=render.OPS[i],detail=msg,at=now())]
            save(v)
    def available(i,kind,cache_key,digest):
        with desk.LOCK:
            v=project()
            v['rushes'].setdefault(str(i),{})[kind]=dict(key=cache_key,sha256=digest)
            save(v)
    def poll():
        with desk.LOCK:project()
    try:
        with desk.LOCK:
            v=project()
            files={k:inside('视频工程',key,'导入',name) for k,name in v['files'].items()}
            target=folder(v)
        if v.get('previewOnly'):
            plan=studio_ai.plan(v['shots'])
            update(0,'DSH · 分镜首帧预览')
            update(1,'保留导入素材与手绘分镜')
            target.mkdir(parents=True)
            rows=[dict(s,generator='sdxl') if s.get('generator')=='svd' else s for s in plan]
            originals={int(k):p for k,p in files.items() if k!='voice'}
            _,stills,_=studio_comfy.materialize(target,rows,originals,inside('视频工程',key,'生成素材'),update,render,on_asset=available)
            update(2,'首帧准备完成 · %d 张 · 尚未制作视频'%len(stills))
            with desk.LOCK:
                v=project()
                v.update(phase='draft',stills=stills,previewOnly=False)
                save(v)
            return
        settings=v.get('options',{})
        if settings.get('speaker') and (not final or v.get('direct')):
            update(0,'DSH · 核对文稿与本地配音缓存')
            wav=inside('视频工程',key,'导入',uid()+'.wav')
            shots,receipt=studio_voice.synthesize(v['shots'],wav,inside('视频工程',key,'配音缓存'),
                settings['speaker'],settings['pace'],v.get('direct',False),lambda msg:update(0,msg),poll)
            audio=render.waveform(wav)
            with desk.LOCK:
                v=project()
                v.update(shots=studio_ai.plan(shots),narration=receipt,audio=audio)
                v['files']['voice']=wav.name
                v['inputs']['voice']=receipt['sha256']
                files['voice']=wav
                if v.get('voiceOnly'):
                    v.update(phase='draft',voiceOnly=False,steps=[dict(name='本机配音',detail='已生成旁白，可在素材页试听。',at=now())])
                save(v)
                if v['phase']=='draft':return
        if v.get('narration'):
            check(studio_voice.script_key(v['shots'])==v['narration']['script'],'分镜已更改，请重新配音。')
        info=render.process(target,studio_ai.plan(v['shots']),{int(i):p for i,p in files.items() if i!='voice'},
                            files.get('voice'),final,inside('视频工程',key,'片段缓存'),update,
                            options=settings,prior=v.get('prior') if final else None,on_asset=available,
                            narration=v.get('narration'))
        with desk.LOCK:
            v=project()
            v.update(phase='final' if final else 'proof',report=info)
            v['history']=(v['history']+[dict(run=run,version=v['version'],at=now(),final=final)])[-80:]
            save(v)
    except Exception as exc:
        with desk.LOCK:
            v=load(key)
            if v.get('run')==run:
                v.update(phase='error',error=str(exc) if isinstance(exc,ValueError) else '制作中断，请检查文件与可用空间。')
                save(v)
    finally:
        try:studio_comfy.shutdown()
        finally:
            with desk.LOCK:ACTIVE.pop((desk.root(),key),None)

def launch(v,t,final,settings=None,previews=False,*,direct=False,voice_only=False):
    check_task(t,v)
    editable(t,v)
    check(v['shots'],'请先保存分镜。')
    check(all(render.tools().values()),'工具未就绪，请查看工具调用。')
    check(not ACTIVE,'本机有正在制作的工程，请稍后重试。')
    inputs={k:render.digest(inside('视频工程',v['id'],'导入',name)) for k,name in v['files'].items()}
    if previews:
        check(not final and v['phase'] in ('draft','error','running'),'请先返回分镜草稿。')
        check(any(s.get('generator') in ('sdxl','svd') and str(i) not in v['files']
                  for i,s in enumerate(v['shots'])),'当前计划没有需要生成的图片。')
    elif final and not direct:
        check(v['phase']=='proof' or (v.get('final') and not v.get('direct') and v.get('prior')
              and v['phase'] in ('error','running')),'请先审阅样片。')
        check(inputs==v.get('inputs',{}),'导入素材已变化，请重新制作样片。')
        if v['phase']=='proof':
            verify(v)
            report=v['report']
            v['prior']=dict(generated=report.get('generated',{}),
                            cues=report.get('cueList',list(render.captions(v['shots']))))
    else:
        options=settings or {}
        check(isinstance(options,dict),'请检查制作参数。')
        timing=studio_ai.constrained(options.get('timing','script'),('script','whisperx'))
        voice={}
        if options.get('speaker') or voice_only or direct:
            voice=studio_voice.settings(options.get('speaker'),options.get('pace',100))
            check(studio_voice.installed(),'请先安装本机 Qwen3-TTS 配音模型。')
        if timing=='whisperx':
            check(voice or 'voice' in v['files'],'WhisperX 需要实际口播音轨。')
            check(studio_comfy.installed()['whisperx'],'请先安装 WhisperX 中文对齐环境。')
        if voice_only:
            # Replacing narration must not change the previously chosen title
            # or turn off audio alignment for the following proof.
            prior=dict(v.get('options',{}))
            if not v.get('files',{}).get('voice'):prior.pop('timing',None)
            v.update(options=dict(prior,**voice),prior=None)
        else:
            v.update(options=dict(voice,timing=timing,cinema=options.get('cinema') is True,
                headline=clean(options.get('headline',''),36),series=clean(options.get('series',''),18)),prior=None)
        v['version']+=1
        v['inputs']=inputs
    v.update(phase='running',run=uid(),steps=[],error='',report=None,final=final,cancel=False,
             previewOnly=previews,rushes={},direct=direct,voiceOnly=voice_only)
    save(v)
    thread=threading.Thread(target=worker,args=(getattr(desk.ZONE,'practice',False),v['id'],t['rev'],v['run'],final),daemon=True)
    ACTIVE[(desk.root(),v['id'])]=thread
    thread.start()
    return v

def channel(v,t,d,j):
    check(t['scene']=='media','请在自媒体场景操作。')
    name=studio_ai.constrained(d['channel'],CHANNELS)
    old=v['channels'].get(name,{})
    x=dict(old)
    if d['op']=='makerBind':
        video=j.tasks[ident(d['video'])]
        a=load(video['id'])
        check_task(video,a)
        check(video.get('parent')==t['id'] and video['handoff']['status']=='已回执' and video['state']=='已验收'
              and a['phase']=='sent' and name!='小红书','请先核对来源和回执。')
        verify(a)
        x.update(video=video['id'],run=a['run'],format='H' if name=='B 站' else 'V',checked=False,epoch=t.get('epoch',1))
        for k in ('published','url','metric','stats','window'):x.pop(k,None)
    else:
        x.update({k:clean(d.get(k,''),limit) for k,limit in [('title',110),('copy',10000),('schedule',32),('account',80)]})
        if x['schedule']:datetime.fromisoformat(x['schedule'])
        if x.get('video') and d.get('checked'):
            task=j.tasks[x['video']]
            a=load(task['id'])
            check_task(task,a)
            check(a['run']==x['run'] and a['phase']=='sent' and task['handoff']['status']=='已回执','视频已变更。')
            verify(a)
        if name!='小红书' and d.get('checked'):check(x.get('video'),'请先关联成片。')
        x.update(checked=d.get('checked') is True,epoch=t.get('epoch',1))
        if x['checked']:check(x['title'] and x['account'],'请填写账号和标题。')
        if d.get('url'):
            url=clean(d['url'],600)
            check(x['checked'] and re.fullmatch(r'https://[^\s]+',url),'核对平台稿后填写真实 https 作品链接。')
            metric=clean(d.get('metric',''),300)
            window=studio_ai.constrained(d.get('window','24'),('24','72','168'))
            same=(old.get('account')==x['account'] and old.get('url')==url)
            stats=old.get('stats',{}) if same else {}
            if metric:stats[window]=dict(text=metric,at=now())
            x.update(url=url,metric=metric,window=window,stats=stats,published=old['published'] if same else now())
        else:
            check(not d.get('metric'),'请先填写作品链接，再记录平台数据。')
            for k in ('published','url','metric','stats','window'):x.pop(k,None)
    v['channels'][name]=x
    return save(v)

def thumbnail(d):
    with desk.LOCK:
        t=desk.current_task(d,desk.journal())
        v=load(t['id'])
        check(t['scene']=='video' and v['rev']==d['version'],'分镜已更新。')
        i=d['index']
        check(type(i) is int and 0<=i<len(v['shots']),'镜头编号无效。')
        src=v['files'].get(str(i))
        p=inside('视频工程',v['id'],'导入',src) if src else None
        if not p and str(i) in v.get('stills',{}):
            p=inside('视频工程',v['id'],'生成素材',studio_comfy.image_key(v['shots'][i])+'.png')
            check(p.is_file() and render.digest(p)==v['stills'][str(i)]['image']['sha256'],'请重新生成本镜首帧。')
    w,h=(360,640) if d.get('format')=='V' else (640,360)
    with tempfile.TemporaryDirectory() as tmp:
        img=Path(tmp)/'preview.png'
        if p:
            render.probe(p)
            render.ff(*render.media_input(p),'-vf',render.reframe(v['shots'][i],'V' if h>w else 'H',w,h),
                      '-frames:v','1',img)
        else:
            render.draw(img,dict(v['shots'][i],width=w,height=h,count='%02d   /   %02d'%(i+1,len(v['shots']))))
        with desk.LOCK:
            desk.current_task(d,desk.journal())
            check(load(t['id'])['rev']==v['rev'],'分镜已更新。')
        return dict(src='data:image/png;base64,'+base64.b64encode(img.read_bytes()).decode())

def package(t,v,j,name):
    check(t['scene']=='media' and name in CHANNELS,'请选择平台。')
    x=v['channels'][name]
    check(x.get('checked') and x.get('epoch')==t['epoch'],'请先核对当前平台稿。')
    files={}
    if name!='小红书':
        task=j.tasks[ident(x['video'])]
        a=load(task['id'])
        check_task(task,a)
        check(task['parent']==t['id'] and task['handoff']['status']=='已回执' and
              a['phase']=='sent' and a['run']==x['run'],'成片回执已失效。')
        verify(a)
        fmt='H' if name=='B 站' else 'V'
        files={'成片.mp4':path_for(a,fmt+'.mp4'),'封面.png':path_for(a,fmt+'0.png'),
               '字幕.srt':path_for(a,'captions.srt'),'分镜.json':path_for(a,'timeline.json')}
        if a['report'].get('alignment'):files['逐字对齐.json']=path_for(a,'alignment.json')
    target=inside('发布包',t['id'],name+'-'+uid())
    target.mkdir(parents=True)
    try:
        for dest,path in files.items():shutil.copyfile(path,target/dest)
        if name=='小红书':
            render.draw(target/'封面.png',dict(width=1080,height=1440,count=x['account'],title=x['title'],
                                            palette='jade',op='book'))
        (target/'平台稿.txt').write_text(x['title']+'\n\n'+x['copy'],encoding='utf8')
        render.write(target/'清单.json',dict(platform=name,account=x['account'],schedule=x['schedule'],
                    episode=t['id'],version=t['rev'],run=x.get('run'),
                    files=sorted(p.name for p in target.iterdir() if not p.name.startswith('.')),exported=now()))
    except Exception:
        shutil.rmtree(target,ignore_errors=True)
        raise
    return dict(directory=str(target))

def example(cinema=False,local=False):
    check(getattr(desk.ZONE,'practice',False),'请先切换至练习区。')
    directory=AUTO_SAMPLE if local else CINEMA if cinema else EXAMPLE
    check(directory.resolve()==directory,'示例路径异常。')
    def source(name):
        p=directory/name
        check(p.is_file() and not p.is_symlink(),'示例文件缺失，请检查样例交付目录。')
        return p
    report=json.loads(source('report.json').read_bytes())
    timeline=json.loads(source('timeline.json').read_bytes())
    shots=studio_ai.plan(timeline['shots'])
    for fmt in ('H','V'):
        check(render.digest(source(fmt+'.mp4'))==report['files'][fmt]['sha256'],'示例成片已变更。')
    check(render.digest(source('captions.srt'))==report['srt'],'示例字幕已变更。')
    voice=source('旁白.wav')
    if report.get('voice'):check(render.digest(voice)==report['voice'],'示例旁白已变更。')
    audio=render.waveform(voice)
    text=clean(source('母稿.txt').read_text(),1000)
    files=['H.mp4','V.mp4','captions.srt','timeline.json','report.json']
    clips=[]
    if local:
        files.extend(['narration.json','旁白.wav','母稿.txt'])
        narration=json.loads(source('narration.json').read_bytes())
        check(narration['script']==studio_voice.script_key(shots) and
              narration['sha256']==report['voice'] and text=='\n\n'.join(s['line'] for s in shots),
              '示例旁白与文稿不符。')
        studio_voice.settings(narration['speaker'],narration['pace'])
        audio_cache=directory/'配音缓存'
        if audio_cache.is_dir() and not audio_cache.is_symlink():
            for s,row in zip(shots,narration['clips']):
                key=studio_voice.clip_key(s['line'],narration['speaker'])
                clip,record=studio_comfy.cache_file(audio_cache,key,'.wav',render)
                if record and row['sha256']==record['sha256']:
                    clips.extend((clip,clip.with_suffix('.json')))
    if report.get('alignment'):files.append('alignment.json')
    if report.get('generationDigest'):files.append('generation.json')
    files.extend(k+str(i)+'.png' for i in range(len(shots)) for k in ('H','V'))
    inputs=[source(f) for f in files]
    # The optical sample includes the original keyframes and motion clips.
    # Only import files identified by the validated graph and recorded digests.
    reuse=[]
    rushes={}
    cache=directory/'生成素材'
    if (local or cinema) and cache.is_dir() and not cache.is_symlink():
        for i,s in enumerate(shots):
            hashes=report.get('generated',{}).get(str(i),{})
            if 'image' not in hashes:continue
            for kind,ext in [('image','.png'),('video','.mp4')]:
                if kind not in hashes:continue
                key=(studio_comfy.image_key(s) if kind=='image'
                     else studio_comfy.movie_key(s,hashes['image']))
                dest,receipt=studio_comfy.cache_file(cache,key,ext,render)
                if receipt and hashes[kind]==receipt['sha256']:
                    reuse.extend([dest,dest.with_suffix('.json')])
                    rushes.setdefault(str(i),{})[kind]=dict(key=key,sha256=receipt['sha256'])
    t=desk.save(dict(scene='media',title='为什么读完一本书，转身就忘？',step='母稿',state='进行中',
        fields=['让忙碌的读者试一次合书复述。','示例 · 生成画面与合成口播。',str(report['duration'])+' 秒双画幅','能否想起一个例子？'],text=text))
    title='示例 · 读完就忘 · 本机配音版' if local else '示例 · 读完就忘 · 光影版' if cinema else '示例 · 合上书以后'
    h=desk.deliver(dict(id=t['id'],rev=t['rev'],summary=text,purpose=title,to='video',
                        until=(date.today()+timedelta(days=30)).isoformat()),desk.journal())
    h=desk.transition(dict(id=h['id'],rev=h['rev'],actor='video',move='accept'),desk.journal())
    v=load(h['id'])
    run=uid()
    v.update(shots=shots,version=1,run=run,model='DSH · 已保存的示例计划',phase='final',final=True,
        epoch=h['epoch'],audio=audio,report=report,history=[dict(version=1,run=run,at=now(),final=True)])
    v['options']=timeline.get('options',{})
    v['rushes']=rushes
    if (directory/'执行记录.json').exists():
        log=json.loads(source('执行记录.json').read_bytes())
        v['steps']=log['steps']
        v['model']=clean(log.get('model',v['model']),140)
    folder(v).mkdir(parents=True)
    for p in inputs:shutil.copyfile(p,folder(v)/p.name)
    if local:
        v.update(narration=narration,direct=True,autoPlan=dict(generator='hybrid',count=len(shots)))
        assets=inside('视频工程',v['id'],'配音缓存')
        assets.mkdir(exist_ok=True)
        for p in clips:shutil.copyfile(p,assets/p.name)
    if reuse:
        assets=inside('视频工程',v['id'],'生成素材')
        assets.mkdir(exist_ok=True)
        for p in reuse:shutil.copyfile(p,assets/p.name)
    verify(v)
    path=inside('视频工程',v['id'],'导入',uid()+'.wav')
    path.parent.mkdir(parents=True,exist_ok=True)
    shutil.copyfile(voice,path)
    v['files']['voice']=path.name
    save(v)
    return dict(media=t['id'],video=h['id'])

def voice_order(d):
    """The Sound plugin runs in the chat. Exchange only a script and a local WAV."""
    with desk.LOCK:
        task=desk.current_task(d,desk.journal())
        v=load(task['id'])
        editable(task,v)
        check(v['rev']==d['version'] and v['shots'],'请先保存本轮分镜。')
        cursor=0
        lines=[]
        for shot in v['shots']:
            stop=cursor+shot['seconds']
            lines.append(dict(start=round(cursor+.18,2),end=round(stop-.18,2),text=shot['line']))
            cursor=stop
        brief=dict(seconds=cursor,language='zh',transcript=lines)
        key=studio_comfy.signature(brief)[:24]
        dest=inside('视频工程',task['id'],'配音',key)
        src=inside('视频工程',task['id'],'配音',key,'旁白.wav')
        if d['op']=='makerVoiceOrder':
            dest.mkdir(exist_ok=True,parents=True)
            native_host.atomic(inside('视频工程',task['id'],'配音',key,'Sound配音单.json'),
                               json.dumps(brief,ensure_ascii=False,indent=2).encode('utf-8'))
            return dict(key=key,directory=str(dest),brief=brief,ready=src.is_file())
        check(key==d.get('order') and src.is_file(),'请将本期 Sound 成品存为配音目录内的「旁白.wav」。')
        args=dict(id=task['id'],rev=task['rev'],version=v['rev'],practice='1' if d.get('practice') is True else '0',
                  ext='wav',slot='voice',size=src.stat().st_size)
    with src.open('rb') as f:return upload(args,f)

def auto_film(d):
    """Only a preview-bound, explicitly approved request may skip the proof pass."""
    import engine
    with desk.LOCK:
        prompt,ctx=studio_auto.prepare(d,load(PROFILE))
        spec=ctx['options']
        ready=studio_comfy.installed()
        check(not ACTIVE,'本机有正在制作的工程，请稍后再试。')
        check(all(render.tools().values()) and studio_voice.installed() and ready['whisperx'],
              '一键制作需要 Qwen3-TTS、WhisperX 和本机渲染工具。')
        if spec['generator']!='art':
            check(ready['comfy'] and ready['sdxl'],'文生图需要 ComfyUI 与 SDXL。')
            check(spec['generator']=='sdxl' or ready['svd'],'动态图像需要 SVD XT 模型。')
        if d['op']=='makerAutoPreview':
            return dict(prompt=prompt,**engine.preview(prompt,ctx))
        check(d.get('approved') is True,'请先确认此次模型输入与制作范围。')
        slot=(desk.root(),'planning')
        ACTIVE[slot]=threading.current_thread()
    trace={}
    try:
        reply=engine.generate(prompt,ticket=d.get('ticket'),context=ctx,trace=trace)
        shots=studio_auto.parse(reply,spec)
        with desk.LOCK:
            check(studio_auto.prepare(d,load(PROFILE))==(prompt,ctx),'频道或选题已变更，请重新核对。')
            media,video=studio_auto.create(d,ctx,shots)
            v=load(video['id'])
            v.update(model=clean(trace.get('model','DSH'),140),shots=shots,epoch=video['epoch'],
                     autoPlan=dict(generator=spec['generator'],created=now(),count=len(shots)))
            options=dict(timing='whisperx',speaker=spec['speaker'],pace=spec['pace'],
                         cinema=True,series=spec['series'],headline=spec['headline'])
            ACTIVE.pop(slot)
            launch(v,video,True,options,direct=True)
            return dict(media=media['id'],video=video['id'])
    finally:
        with desk.LOCK:
            if ACTIVE.get(slot) is threading.current_thread():ACTIVE.pop(slot)

def action(d):
    if d['op'].startswith('makerContentPitch'):
        import studio_pitch
        check(d['op'] in studio_pitch.OPS, '未知的选题编审操作。')
        return studio_pitch.action(d)
    if d['op'] in ('makerContentWriterPreview', 'makerContentWriterGenerate'):
        import studio_writer
        return studio_writer.action(d)
    if d['op'].startswith('makerContent'):
        import studio_content
        with desk.LOCK:
            return studio_content.action(d)
    if d['op'] in ('makerAutoPreview','makerAuto'):return auto_film(d)
    if d['op']=='makerArt':return thumbnail(d)
    if d['op'] in ('makerVoiceOrder','makerReceive'):return voice_order(d)
    with desk.LOCK:
        op=d['op']
        if op in ('makerProfile','makerSelect','makerProfileGet'):
            v=load(PROFILE)
            rows=v.setdefault('profiles',{'default':dict(name=v['name'],style=v['style'])})
            key=v.setdefault('current','default')
            if op=='makerProfileGet':
                practice=bool(getattr(desk.ZONE,'practice',False))
                return dict(v,example=practice and (EXAMPLE/'report.json').is_file(),
                            localSample=practice and (AUTO_SAMPLE/'report.json').is_file(),
                            engines=dict(studio_comfy.installed(),tts=studio_voice.installed()),
                            cinema=practice and (CINEMA/'report.json').is_file())
            check(v['rev']==d['version'],'设置已变动。')
            if op=='makerSelect':
                key=d['key']
                check(key in rows,'找不到频道。')
            else:
                if d.get('create') is True:key=uid()
                name=clean(d['name'],40)
                check(name and all(k==key or row['name']!=name for k,row in rows.items()),'请填写不重复的频道名。')
                rows[key]=dict(name=name,style=clean(d['style'],800))
            v.update(current=key,**rows[key])
            return save(v)
        if op=='makerExample':return example(d.get('cinema') is True,d.get('local') is True)
        j=desk.journal()
        t=desk.current_task(d,j)
        check(t['scene'] in ('video','media'),'场景错误。')
        key=t['id']
        v=load(key)
        if op=='makerCalendar':
            check(t['scene']=='media','请先选择自媒体内容。')
            rows=[]
            for other in j.tasks.values():
                if other['scene']!='media' or other.get('identity','default')!=t.get('identity','default') or j.problem(other):continue
                for name,x in load(other['id'])['channels'].items():
                    if x.get('schedule') or x.get('url'):
                        rows.append(dict(id=other['id'],channel=name,title=x['title'],account=x['account'],
                            schedule=x.get('schedule',''),url=x.get('url',''),stats=x.get('stats',{})))
            return dict(rows=sorted(rows,key=lambda x:x['schedule']))
        if op=='makerOpen':
            out=public(v)
            if t['scene']=='media':
                for name,x in v['channels'].items():
                    if x.get('epoch')!=t.get('epoch',1):x['checked']=False
                    if x.get('video'):
                        linked=j.tasks.get(x['video'])
                        if not linked or j.problem(linked) or linked['handoff']['status']!='已回执':
                            x.update(stale=True,checked=False)
            else:
                out['tools']=render.tools()
                out['engines']=dict(studio_comfy.installed(),tts=studio_voice.installed())
                if v.get('epoch') and v['epoch']!=t.get('epoch',1):
                    out.pop('url',None)
                    out.update(stale=True)
            return out
        if op=='makerCancel':
            check(active(v) and (v['rev']==d['version'] or v['run']==d.get('run')),'请核对当前制作批次。')
            v['cancel']=True
            return save(v)
        check(v['rev']==d['version'],'制作记录已更新，请重新打开。')
        if op=='makerPackage':return package(t,v,j,d['channel'])
        if op=='makerReveal':
            check_task(t,v)
            check(v['phase'] in ('proof','final','accepted','sent') and folder(v).is_dir(),'请先完成渲染。')
            render.run(['/usr/bin/open',folder(v)])
            return dict(ok=True)
        if op in ('makerChannel','makerBind'):return channel(v,t,d,j)
        if op=='makerPlan':
            editable(t,v)
            shots=studio_ai.plan(d['shots'])
            for i,old in enumerate(v['shots']):
                if old['locked']:check(i<len(shots) and dict(shots[i],locked=True)==old,'请先单独解锁镜头。')
            lockonly=len(shots)==len(v['shots']) and all(dict(a,locked=False)==dict(b,locked=False) for a,b in zip(shots,v['shots']))
            if not lockonly or v.get('epoch')!=t.get('epoch',1):
                # Reframing or editing captions does not change SDXL's source.
                prior=(v.get('report') or {}).get('generation') or v.get('stills',{})
                keep={}
                if v.get('epoch')==t.get('epoch',1):
                    for i,(old,new) in enumerate(zip(v['shots'],shots)):
                        image=prior.get(str(i),{}).get('image')
                        if (image and image.get('model')==studio_comfy.SDXL and old.get('generator')
                            and new.get('generator') and str(i) not in v['files']
                            and studio_comfy.image_key(old)==studio_comfy.image_key(new)):
                            keep[str(i)]={'image':image}
                invalidate(v,t)
                v['stills']=keep
            v['shots']=shots
            refresh_voice(v)
            v['files']={k:p for k,p in v['files'].items() if k=='voice' or int(k)<len(shots)}
            v['model']=clean(d.get('model','手动编辑'),140)
            return save(v)
        if op=='makerMove':
            editable(t,v)
            i,j=d['index'],d['target']
            check(type(i) is int and type(j) is int and abs(i-j)==1 and
                  0<=min(i,j) and max(i,j)<len(v['shots']),'请选择相邻镜头。')
            shots=v['shots']
            check(not shots[i]['locked'] and not shots[j]['locked'],'请先解锁两个镜头。')
            shots[i],shots[j]=shots[j],shots[i]
            refresh_voice(v)
            a,b=(v['files'].pop(str(n),None) for n in (i,j))
            if a:v['files'][str(j)]=a
            if b:v['files'][str(i)]=b
            invalidate(v,t)
            return save(v)
        if op=='makerDetach':
            editable(t,v)
            slot=d['slot']
            check(slot in v['files'] and (slot=='voice' or not v['shots'][int(slot)]['locked']),'请先解锁素材。')
            del v['files'][slot]
            if slot=='voice':
                v.pop('audio',None)
                v.pop('narration',None)
                clear_voice_settings(v)
            invalidate(v,t)
            return save(v)
        if op=='makerRetry':
            check(d.get('approved') is True and v.get('direct') and v.get('autoPlan') and not active(v)
                  and v['phase'] in ('error','running'),'仅可重试中断的一键制作。')
            return launch(v,t,True,v['options'],direct=True)
        if op=='makerNarrate':
            check(d.get('approved') is True,'请确认配音范围。')
            return launch(v,t,False,d.get('options'),voice_only=True)
        if op in ('makerStart','makerStills'):
            check(d.get('approved') is True,'须确认制作范围与素材授权。')
            return launch(v,t,d.get('final') is True,d.get('options'),op=='makerStills')
        check_task(t,v)
        if op=='makerAccept':
            check(v['phase']=='final' and d['checks']==[True,True,True],'成片尚未完成验收。')
            verify(v)
            proof=clean(d['proof'],500)
            check(proof,'请填写验收依据。')
            text='\n'.join(x['title']+'　'+x['line'] for x in v['shots'])
            fields=list(t['fields'])
            fields[1]='本人确认本期素材授权。'+proof
            ready=desk.save(dict(t,fields=fields,text=text,step='完整版核验',state='待验收',checks=[],proof=''))
            done=desk.save(dict(ready,checks=[0,1,2],audited=True,state='已验收',proof=proof+' · 制作批次 '+v['run']))
            v.update(epoch=done['epoch'],phase='accepted',acceptRev=done['rev'])
            save(v)
            return done
        if op=='makerReply':
            check(v['phase']=='accepted' and t.get('handoff') and t['state']=='已验收','请先验收成片。')
            verify(v)
            done=desk.transition(dict(id=key,rev=t['rev'],actor='video',move='reply',receipt=clean(d['receipt'],800)),j)
            v.update(phase='sent')
            save(v)
            return done
        raise ValueError('未知的制作操作。')
