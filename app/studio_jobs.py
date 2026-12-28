"""One local production lease per zone. No automatic restart or external model call."""
from copy import deepcopy
import fcntl
from pathlib import Path
import threading

import desk
from desk import check
import production
import studio_content as content
import studio_cut as cut
import studio_design as design
import studio_inputs as inputs
import studio_progress as progress

OPS = {'makerContentJobGet':'projectId',
       'makerContentJobAuditScope':'projectId rev epoch',
       'makerContentJobSoundScope':'projectId rev epoch',
       'makerContentJobStoryScope':'projectId rev epoch key',
       'makerContentJobStudy':'projectId rev epoch extra refresh',
       'makerContentJobPilotScope':'projectId rev epoch',
       'makerContentJobCommission':'projectId rev epoch',
       'makerContentJobCandidates':'projectId rev epoch shot',
       'makerContentJobSetup':'projectId rev epoch',
       'makerContentJobUpload':'projectId rev epoch rights slot ext size offset upload data',
       'makerContentJobStart':'projectId rev epoch approved mode options',
       'makerContentJobCancel':'projectId job'}
LIVE = ('working','stopping')


def lock(root):
    path=root.parent/'制作任务.lock'
    check(not path.is_symlink(),'任务目录异常。')
    lease=path.open('ab')
    try:
        fcntl.flock(lease,fcntl.LOCK_EX|fcntl.LOCK_NB)
    except BlockingIOError:
        lease.close()
        return None
    return lease


def status(root):
    path=root/'任务.json'
    if not path.exists():
        return {}
    job=inputs.read(path)
    if job['state'] in LIVE:
        lease=lock(root)
        if lease:
            with lease:
                job=inputs.read(path)
                if job['state'] in LIVE:
                    job.update(state='interrupted',message='上次任务中断，可重试并复用已校验的片段。')
                    progress.finish(job)
                    inputs.save(path,job)
    return job


def timing_key(p, frames):
    shots=p['documents']['script']['shots']
    return cut.signature([p['projectId'],[(s['id'],s['chapter'],s['line']) for s in shots],frames])


def rehearsed_voice(p):
    """A suggestion only when the saved cuts still match the last successful read."""
    path=inputs.root(p['projectId'])/'任务.json'
    if not path.exists():
        return
    job=inputs.read(path)
    if job.get('mode')!='rehearse' or job.get('state')!='done':
        return
    voice=job['options']['voice']
    frames=[s['frames'] for s in p['documents']['script']['shots']]
    if voice in cut.voice.SPEAKERS and job.get('timingKey')==timing_key(p,frames):
        return voice


def setup(p):
    approved='demo' in p['approvals']
    options=p['documents'].get('demo',{}).get('recipe')
    tracks=list(inputs.library())
    qwen=cut.voice.installed()
    tools=cut.media.tools()
    if not options:
        options=dict(height=1080,style='night',styles={},images={},gain=-16,
                     music='track:'+tracks[0] if tracks else '',
                     voice=(rehearsed_voice(p) or cut.audio.choose_voice(p)) if qwen else 'Tingting')
    else:
        options={k:v for k,v in options.items() if k not in ('score','edition')}
    from studio_direction import instructions, local
    generated=[s['id'] for s in p['documents']['script']['shots']
               if instructions(s)['kind']=='场景' and instructions(s)['prompt']]
    device=local.installed()
    return dict(options=options, sdxl=device['sdxl'] and device['comfy'], planned=generated, packaging=design.proposal(p) if approved else None,
                tracks=tracks, qwen=qwen, whisperx=cut.precision.runtime.installed()['whisperx'], system=Path('/usr/bin/say').is_file(), graphics=design.ready(),
                encoder=bool(tools.get('ffmpeg') and tools.get('ffprobe')))


def recipe(p, value):
    extras=''.join(' '+x for x in ('timing','cinema','generate') if isinstance(value,dict) and x in value)
    content.fields(value,'height style styles images voice music gain'+extras)
    check(all(type(value.get(x,False)) is bool for x in ('cinema','generate')),'请核对制片方式。')
    if value.get('generate'):
        check(value.get('cinema') and setup(p)['sdxl'],'请启用导演模式并检查本机 SDXL。')
    check(value.get('timing','estimate') in ('estimate','whisperx'),'请选择字幕校时方式。')
    if value.get('timing')=='whisperx':
        check(cut.precision.runtime.installed()['whisperx'],'请先安装 WhisperX 中文模型。')
    check(value['height'] in (720,1080) and type(value['height']) is int and value['style'] in design.PALETTES,
          '请核对画幅与样式。')
    content.integer(value['gain'],-40,0)
    key=p['projectId']
    speaker=content.text(value['voice'],32)
    if speaker in cut.voice.SPEAKERS:
        check(cut.voice.installed(),'本机配音工具尚未就绪。')
    elif speaker=='Tingting':
        check(Path('/usr/bin/say').is_file(),'系统普通话不可用。')
    else:
        inputs.asset(key,'voice',speaker)
    styles,images=value['styles'],value['images']
    check(isinstance(styles,dict) and isinstance(images,dict),'镜头设置无效。')
    previous=p['documents'].get('demo',{}).get('recipe',{})
    shots={s['id']:s for s in p['documents']['script']['shots']}
    check((set(styles)|set(images))<=shots.keys(),'分镜编号已变。')
    for shot in shots:
        if shots[shot].get('locked') and previous:
            check(all(previous.get(k,{}).get(shot)==value[k].get(shot) for k in ('images','styles'))
                  and all(previous.get(k,False)==value.get(k,False) for k in ('cinema','generate'))
                  and previous['style']==value['style'], '需先在分镜稿解锁相关镜头。')
    for style in styles.values():
        check(style in design.PALETTES,'未知的镜头风格。')
    for item in images.values():
        inputs.asset(key,'image',item)
    desk.clean(value['music'],100)
    path=inputs.music(p,value['music'])
    return dict(value,score=cut.media.digest(path) if path else '')


def prepare(p, mode, options):
    if mode=='proof':
        import studio_jacket
        studio_jacket.validate(p,options)
        return None,None
    if mode=='covers':
        import studio_covers
        studio_covers.validate(p,options)
        return None,None
    if mode=='audit':
        import studio_audit
        return studio_audit.validate(p,options),None
    if mode=='sound':
        import studio_sound
        studio_sound.validate(p,options)
        return None,None
    if mode=='story':
        import studio_dossier
        content.fields(options,'key route' if isinstance(options,dict) and 'route' in options else 'key')
        data=studio_dossier.load(p,inputs.root(p['projectId']),options['key'])
        if 'route' in options:
            import studio_story, studio_longform
            check(studio_longform.eligible(p,data['report']),'当前研究不足以展开长片。')
            studio_longform.verify_route(options['route'], studio_story.evidence(data['report']))
        return data,None
    if mode in ('study','studyStory'):
        import studio_dossier
        check(isinstance(options,dict) and studio_dossier.scope(p,options.get('extra'),options.get('refresh'))==options,
              '追查范围已变化，请重新核对。')
        return None,None
    if mode=='pilot':
        import studio_pilot
        check(studio_pilot.scope(p)==options,'自主制作授权范围已变化。')
        return None,None
    if mode=='director':
        import studio_commission
        check(isinstance(options,dict) and studio_commission.scope(p,options.get('study'))==options,'委托范围已变化，请重新核对。')
        return None,None
    if mode=='research':
        import studio_materials
        content.fields(options,'scope')
        check('copy' in p['approvals'] and not p.get('source') and 'script' not in p['approvals']
              and options['scope']==[x['url'] for x in studio_materials.catalogue(p)],
              '请核对授权资料范围和文案。')
        return None,None
    if mode=='rehearse':
        check('script' in p['refs'] and 'script' not in p['approvals'] and 'copy' in p['approvals'],
              '请保存待确认的分镜。')
        content.fields(options,'voice')
        check(options['voice'] in cut.voice.SPEAKERS and cut.voice.installed(),'请检查 Qwen3-TTS 音色。')
        return options['voice'], None
    check('selection' in p['refs'] and 'script' in p['approvals'] and 'film' not in p['refs'],
          '请核对已确认的脚本和选段。')
    check(mode in ('demo','film') and (mode=='film')==('demo' in p['approvals']), '请核对当前制作阶段。')
    check(design.ready(),'本机需要 Pillow 和中文字体才能生成动态图解。')
    check(all(cut.media.tools().get(k) for k in ('ffmpeg','ffprobe')),'缺少本机 FFmpeg 或 ffprobe。')
    if mode=='demo':
        return recipe(p,options),None
    prior=p['documents']['demo'].get('recipe')
    check(prior,'旧版手工样片没有可复用的渲染参数，请先重新选段并制作通用样片。')
    return prior,design.validate(options)


def worker(p, home, lease, job, config):
    old=content.zone()
    desk.ZONE.practice=p['practice']
    path=home/'任务.json'
    def poll():
        current=inputs.read(path)
        check(current['id']==job['id'] and current['state']=='working','已停止，保留已校验片段。')
    def checkpoint(label,*args,**kwargs):
        with desk.LOCK:
            poll()
            progress.stamp(job,label,*args,**kwargs)
            inputs.save(path,job)
    def report(message):
        with desk.LOCK:
            poll()
            job.update(message=message)
            inputs.save(path,job)
    report.checkpoint=checkpoint
    try:
        if job['mode'] in ('study','studyStory'):
            import studio_dossier
            data=studio_dossier.gather(p,job['options'],report,poll)
            job['study']=dict(studio_dossier.archive(p,home,data,poll),extra=data['grant']['extra'],original=data['grant']['original'])
            checkpoint('追查归档',len(data['report']['groups']),len(data['report']['rounds']),'篇可用')
            if job['mode']=='study':
                job.update(state='done',message='立项追查完成，请核对证据。')
                return
        if job['mode'] in ('story','studyStory'):
            import studio_story
            key=job['study']['key']
            route=job['options'].get('route')
            draft=studio_story.develop(p,home,key,report,poll,route) if route else studio_story.develop(p,home,key,report,poll)
            checkpoint('编导提案',len(draft['script']['shots']),unit='镜')
            with desk.LOCK, content.database() as db:
                check(content.get(db,p['projectId'],desk.journal())['rev']==p['rev'],content.CONFLICT)
                poll()
                job.update(state='done',message='编导提案完成，请审阅。',story=studio_story.preview(draft))
            return
        if job['mode']=='proof':
            import studio_jacket,studio_audit
            result=studio_jacket.redo(p,report,poll)
            job.update(result=result['rev'])
            checkpoint('包装复校',version=result)
            job.update(review=studio_audit.review(result,report,poll),state='done',
                       message='包装复校完成，原片和字幕保持一致，待本人验收。')
            return
        if job['mode']=='covers':
            import studio_covers
            result=studio_covers.compose(p,job['options'],report,poll)
            job.update(state='done',message='封面已重排，原视频和字幕保持一致。',result=result['rev'])
            return
        if job['mode']=='audit':
            import studio_audit
            review=studio_audit.review(p,report,poll)
            job['review']=review
            checkpoint('审片提示',len(review['issues']),unit='处')
            if config[0] is not None:
                import studio_sound
                result=studio_sound.run(p,home,config[0],report,poll,review=review)
                if result:
                    job.update(state='done',message='局部校时完成，新版已复验，待本人验收。',result=result['rev'])
                    return
            with desk.LOCK,content.database() as db:
                current=content.get(db,p['projectId'],desk.journal())
                check((current['rev'],current['epoch'])==(p['rev'],p['epoch']),content.CONFLICT)
                poll()
                reason='未找到可安全改善的停顿，保留原版。' if config[0] else '审片完成，%d 处待复核。'%len(review['issues'])
                job.update(state='done',message=reason)
            return
        if job['mode']=='sound':
            import studio_sound
            result=studio_sound.run(p,home,job['options'],report,poll)
            job.update(state='done',message='新声音版制作完成，画面与原片一致，待本人验收。',result=result['rev'])
            return
        if job['mode']=='pilot':
            import studio_pilot
            studio_pilot.run(p,home,job,report,poll)
            return
        if job['mode']=='director':
            import studio_commission
            result=studio_commission.run(p,home,job,report,poll)
            job.update(state='done',message='委托试映完成，待本人验收。',result=result['rev'])
            return
        if job['mode']=='research':
            import studio_materials
            data=studio_materials.research(p,report,poll)
            checkpoint('逐镜资料',len(data['rows']),unit='镜')
            with desk.LOCK, content.database() as db:
                check(content.get(db,p['projectId'],desk.journal())['rev']==p['rev'],content.CONFLICT)
                poll()
                job.update(state='done',message='逐镜资料已整理。',materials=data)
            return
        if job['mode']=='rehearse':
            import studio_pacing
            frames=studio_pacing.rehearse(p,home,config[0],report,poll)
            checkpoint('试读排时',len(frames),unit='镜')
            with desk.LOCK, content.database() as db:
                current=content.get(db,p['projectId'],desk.journal())
                check(current['rev']==p['rev'],content.CONFLICT)
                poll()
                job.update(state='done',message='试读完成，请核对建议时长。',frames=frames,
                           timingKey=timing_key(p,frames))
            return
        result=cut.make(p,*config,report,poll)
        job.update(state='done',message='制作完成',result=result['rev'])
    except Exception as exc:
        if isinstance(exc,ValueError) and not isinstance(exc,UnicodeError):
            why=str(exc)[:240]
        else:
            why='本机制作中断，请检查素材、磁盘和工具，已保留已完成片段。'
        job.update(state='failed',message=why)
    finally:
        with desk.LOCK:
            try:
                if job['state']!='done' and inputs.read(path)['state']=='stopping':
                    job.update(state='cancelled',message='已停止。可复用已完成片段。')
                progress.finish(job)
                inputs.save(path,job)
            finally:
                production.ACTIVE.pop((desk.root(),p['projectId']),None)
                lease.close()
                desk.ZONE.practice=old


def start(p, d, home):
    check(d['approved'] is True,'请先确认本次制作与素材使用范围。')
    check(not production.ACTIVE, '本机正在制作其他视频，请稍后再试。')
    config=prepare(p,d['mode'],d['options'])
    home.mkdir(mode=0o700,parents=True,exist_ok=True)
    lease=lock(home)
    check(lease,'本区已有制作任务，请稍后再试。')
    slot=(desk.root(),p['projectId'])
    job=dict(id=desk.uid(),state='working',message='正在准备本机制作',rev=p['rev'],epoch=p['epoch'],mode=d['mode'],
             options=d['options'])
    try:
        path=home/'任务.json'
        progress.begin(job,inputs.read(path) if path.exists() else {})
        if d['mode']=='story':
            job['study']=dict(config[0]['report'],key=d['options']['key'],extra=config[0]['grant']['extra'],original=config[0]['grant']['original'])
        inputs.save(home/'任务.json',job)
        initial=deepcopy(job)
        task=threading.Thread(target=worker,args=(p,home,lease,job,config),daemon=True)
        production.ACTIVE[slot]=task
        task.start()
        return initial
    except Exception:
        production.ACTIVE.pop(slot,None)
        lease.close()
        raise


def action(d):
    op=d['op']
    check(op in OPS,'未知的制作指令。')
    content.fields(d,'op scene practice '+OPS[op])
    with content.database() as db:
        state=content.get(db,d['projectId'],desk.journal())
        home=inputs.root(state['projectId'])
        if op=='makerContentJobGet':
            return status(home)
        if op=='makerContentJobCancel':
            job=status(home)
            check(job.get('id')==desk.ident(d['job']) and job.get('state')=='working','该任务已结束。')
            job.update(state='stopping',message='正在停止本次制作…')
            inputs.save(home/'任务.json',job)
            return job
        check(content.integer(d['rev'])==state['rev'] and content.integer(d['epoch'])==state['epoch'],
              content.CONFLICT)
        if op=='makerContentJobUpload':
            return inputs.upload(state,d)
        p=dict(state,documents=content.documents(db,state))
    if op=='makerContentJobStudy':
        import studio_dossier
        return studio_dossier.scope(p,d['extra'],d['refresh'])
    if op=='makerContentJobAuditScope':
        import studio_audit
        return studio_audit.offer(p)
    if op=='makerContentJobSoundScope':
        import studio_sound
        return studio_sound.scope(p)
    if op=='makerContentJobStoryScope':
        import studio_commission
        return studio_commission.scope(p,d['key'])
    if op=='makerContentJobPilotScope':
        import studio_pilot
        return studio_pilot.scope(p)
    if op=='makerContentJobCommission':
        import studio_commission
        return studio_commission.scope(p)
    if op=='makerContentJobCandidates':
        import studio_director_tools
        return studio_director_tools.compare(p,desk.ident(d['shot']))
    if op=='makerContentJobSetup':
        check('selection' in state['refs'] or ('script' in state['refs'] and 'script' not in state['approvals']),'请先保存选段。')
        return setup(p)
    return start(p,d,home)
