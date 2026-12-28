"""An explicit sound-only commission. Verify both locked movies before replacing any pointer."""
from copy import deepcopy
from datetime import datetime
import hashlib
from pathlib import Path
import shutil
import statistics
import tempfile
import uuid

import desk
from studio_progress import checkpoint
from desk import check
import studio_content as content
import studio_delivery as delivery
import studio_demo as demo
import studio_inputs as inputs
import studio_performance as performance
import studio_precision as precision
import studio_render as media
import studio_soundscape as sound
import studio_voice as voice


def scope(p):
    docs=p['documents']
    check(p['practice'] and content.zone() and not p.get('source') and 'film' in docs
          and 'film' not in p['approvals'] and 'demo' in p['approvals'],
          '请打开本练习区未验收的内容成片。')
    film=docs['film']
    shots=docs['script']['shots']
    prefix=docs['demo']['frames']
    check(docs['selection']['ranges']==[[0,prefix]] and prefix<=film['frames']
          and film['frames']==sum(s['frames'] for s in shots)
          and film['inputs']==p['approvals']['demo']['inputs'],
          '声音委托需要同一版脚本和从片头连续选取的样片。')
    check(1<=len(shots)<=120 and all(15<=s['frames']<=1800 and s['line'] for s in shots)
          and film['frames']<=30*1200,'单期支持 120 镜以内且逐镜有声的 20 分钟成片，每镜最长 60 秒。')
    check(voice.installed() and precision.runtime.installed()['whisperx']
          and all(media.tools()[k] for k in ('ffmpeg','ffprobe')),'请核对配音、逐字校时和编码工具。')
    tracks=inputs.library()
    check(len(tracks)<=32,'最多使用 32 首授权配乐。')
    tones=[performance.direction(s,i,len(shots))['tone'] for i,s in enumerate(shots)]
    warm=tones.count('亲切')+tones.count('好奇')>=len(shots)/3
    return dict(version=1,project=p['projectId'],rev=p['rev'],epoch=p['epoch'],bundle=film['bundle'],
                speaker='Serena' if warm else 'Vivian',tracks={k:media.digest(v) for k,v in tracks.items()},
                ambience=sound.ambience(),delegate=['demo'])


def validate(p,options):
    content.fields(options,'grant voice preset balance environment')
    check(options['grant']==scope(p),'成片或授权库已变化，请重新核对。')
    check(options['voice'] in ('自动',*voice.SPEAKERS) and options['preset'] in performance.PRESETS
          and options['balance'] in sound.BALANCES and type(options['environment']) is bool,'请核对声音委托选项。')
    check(options['balance']=='纯旁白' or options['grant']['tracks'],'本区没有授权曲目，可选择纯旁白。')


def picture(path,decode_prefix=None):
    # Joining MP4 segments can repeat SPS/PPS in the first packet. Compare
    # decoded pixels only at the old Demo/film boundary when this happens.
    mode=['-c:v','copy'] if decode_prefix is None else ['-frames:v',decode_prefix,'-pix_fmt','yuv420p']
    raw=media.ff(*media.media_input(path),'-map','0:v:0',*mode,'-f','framehash','-hash','sha256','pipe:1')
    return [x for x in raw.splitlines() if x and not x.startswith(b'#')]


def remux(src,master,dest,frames,packets):
    check(len(packets)==frames,'原片画面帧数异常。')
    media.ff(*media.media_input(src),*media.media_input(master),'-map','0:v:0','-map','1:a:0',
             '-map_metadata','-1','-af','atrim=end_sample=%d'% (frames*1600),
             '-c:v','copy','-c:a','aac','-b:a','224k','-ar','48000','-movflags','+faststart',dest)
    result=demo.encoder.verify_av(dest,frames)
    check(packets==picture(dest),'新旧画面的时间戳或图像内容不一致，已停止。')
    measure=sound.measure(dest)
    check(-28<=measure['lufs']<=-12 and measure['truePeak']<=-.5,'混音电平不适合试映。')
    return result,dict(measure,rms=round(sound.rms(dest),1),frames=frames,
                       sha256=result['sha256'],video=hashlib.sha256(b'\n'.join(packets)).hexdigest())


def install(p,new_demo,new_film,scratch,poll):
    """Only a completed review writes revisions. A failure rolls back C3 and film together."""
    key=p['projectId']
    journal=desk.journal()
    with desk.LOCK,content.database(create=True) as db:
        state=content.get(db,key,journal)
        check((state['rev'],state['epoch'])==(p['rev'],p['epoch']) and 'film' not in state['approvals'],content.CONFLICT)
        poll()
        def stage(part,document,path):
            if not path.exists():
                (scratch/part).rename(path)
            if part=='film':
                delivery.verify_all(key,document)
            else:
                for name in ('poster.jpg','demo.mp4'):
                    demo.recorded(key,document,name)
                state.pop('notes',None)
            content.transition(state,part,False,datetime.now().astimezone().isoformat(timespec='seconds'))
            db.execute('INSERT INTO revisions VALUES (?,?,?,?,?,?)',
                       (key,state['rev'],content.encode(state),'Render',part,content.encode(document)))
        stage('demo',new_demo,demo.folder(key,new_demo['sha256']))
        request=dict(op='makerContentConfirm',projectId=key,actionId=uuid.uuid4().hex,part='demo',
                     scene='video',practice=True,rev=state['rev'],epoch=state['epoch'],
                     version=state['refs']['demo'],approved=True)
        content.mutate(db,request,journal,delegated=content.LOCAL_COMMISSION)
        state=content.get(db,key,journal)
        new_film['inputs']=dict(state['refs'])
        new_film['bundle']=hashlib.sha256(content.encode(new_film).encode()).hexdigest()
        stage('film',new_film,delivery.folder(key,new_film['bundle']))
        poll()
        return content.view(db,state)


def run(p,home,options,report,poll,*,review=None):
    validate(p,options)
    key=p['projectId']
    docs=p['documents']
    old,short=docs['film'],docs['demo']
    shots=docs['script']['shots']
    delivery.verify_all(key,old)
    movie=delivery.recorded(key,old,'film.mp4')
    example=demo.recorded(key,short,'demo.mp4')
    cues=performance.cue_sheet(shots,delivery.recorded(key,old,'captions.srt'))
    grant=options['grant']
    reader=grant['speaker'] if options['voice']=='自动' else options['voice']
    silent=options['balance']=='纯旁白'
    report('锁定已审阅脚本、字幕和原片视频流')
    packets=picture(movie)
    prefix=picture(example)
    if packets[:len(prefix)]!=prefix:
        check(picture(movie,len(prefix))==picture(example,len(prefix)),'样片不对应全片开头的原画面，已停止。')
    check(shutil.disk_usage(home).free>250000000+old['bytes']+short['bytes']+old['frames']*63000,
          '请释放本区制作空间。')
    poll()
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        folder=Path(tmp)
        if review is None:
            plans=performance.narrate(shots,cues,home,folder,reader,options['preset'],report,poll)
        else:
            import studio_retouch
            result=studio_retouch.repair(shots,cues,home,folder,old['mix'],report,poll)
            if result is None:
                return None
            plans,edits=result
        report('复用原配乐和环境声' if review else '根据配音节奏选择授权音乐和环境声')
        music,method,score=None,'纯旁白',[]
        events=[]
        if not silent:
            music,method,score=sound.background(shots,plans,inputs.library(),home,folder,report,poll)
            if review is None:
                if options['environment']:
                    events=sound.events(shots,cues,grant['ambience'])
            else:
                original=old['mix']['sound']
                events=deepcopy(original['events'])
                approved={(e['id'],e['sha256']) for e in grant['ambience']}
                check(all((e['id'],e['sha256']) in approved for e in events),'原环境音授权已变化。')
                check(score==original['score'] and method==original['method'],'无法复现原配乐，已保留原版。')
        fx=sound.effects(folder,events,old['frames'],poll)
        checkpoint(report,'编排环境声',len(events),unit='处')
        poll()
        report('控制乐声起伏、对白避让和总响度')
        mix=sound.mix(folder,shots,plans,music,fx,options['balance'])
        if review is not None:
            def beds(tracks):
                return {k:v for k,v in tracks.items() if k!='voice'}
            check(beds(mix['tracks'])==beds(old['mix']['tracks']),'音乐或环境声不一致，已保留原版。')
        measured=[x for row in plans for x in row['driftMs']]
        details=dict(previous=p['refs']['film'],previousHash=old['sha256'],speaker=reader,
                     preset=options['preset'],balance=options['balance'],method=method,events=events,score=score,
                     plans=plans,checked=len(measured),maxMs=max(measured),meanMs=round(statistics.mean(measured),1))
        mix.update(timing='whisperx',sound=details)
        new_demo,new_film=deepcopy(short),deepcopy(old)
        new_film.pop('bundle')
        new_demo.update(previous=p['refs']['demo'],voice=reader,music=method)
        recipe=new_demo.pop('recipe',{})
        if 'edition' in recipe:
            new_demo['visualEdition']=recipe['edition']
        results={}
        for part,src,dest,record,frames in [('demo',example,'demo.mp4',new_demo,prefix),
                                            ('film',movie,'film.mp4',new_film,packets)]:
            poll()
            report(('审听样片' if part=='demo' else '审听全片')+' · 解码、核对画面逐帧摘要与声音峰值')
            out=folder/part
            out.mkdir()
            info,proof=remux(src,folder/'mix.wav',out/dest,record['frames'],frames)
            results[part]=proof
            checkpoint(report,'样片画面核对' if part=='demo' else '全片画面核对',proof['frames'],unit='帧')
            record.update(info)
            track=dict(mix,segments=record['shots'],reused=record['shots'],proof=proof)
            if record.get('mix',{}).get('director'):
                director=record['mix']['director']
                director.update(voice=reader,score=score)
                for k,v in results.items():
                    director[k].update(v)
                track['director']=director
            record['mix']=track
            if part=='demo':
                shutil.copyfile(demo.recorded(key,short,'poster.jpg'),out/'poster.jpg')
            else:
                for name in delivery.FILES:
                    if name!=dest:
                        shutil.copyfile(delivery.recorded(key,old,name),out/name)
                record['files'][dest]=info['sha256']
        if review is not None:
            import studio_audit
            report('复验返修成片 · 核对既有问题和新增提示')
            after=studio_audit.scan(out/'film.mp4',out/'captions.srt',shots,new_film,report,poll)
            studio_audit.verify_repair(review,after,edits)
            checkpoint(report,'局部校时复验',len(edits),unit='镜')
            new_film['mix']['repair']=dict(before=review,after=after,changes=edits)
        check(delivery.recorded(key,old,'film.mp4',fresh=True)==movie,content.CONFLICT)
        demo.recorded(key,short,'demo.mp4')
        validate(p,options)
        return install(p,new_demo,new_film,folder,poll)
