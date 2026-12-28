"""One local, explicitly commissioned trial. Every intermediate gate remains versioned."""
import uuid

import desk
from studio_progress import checkpoint
from desk import check
import studio_content as content
import studio_cut as cut
import studio_director_tools as tools
import studio_editorial as editorial
import studio_inputs as inputs
import studio_materials as materials
import studio_pacing as pacing
import studio_screening as screening
import studio_visuals as visuals


def version(p):
    return {k:p[k] for k in ('projectId','rev','epoch')}


def scope(p, key=None):
    check(content.zone() and p['practice'] and not p.get('source') and p.get('research',{}).get('study')
          and 'film' not in p['refs'], '仅支持从深研选题新建的练习工程。')
    check(180<=p['documents']['topic']['seconds']<=720,'自动试映支持 3 至 12 分钟的目标时长。')
    home=inputs.root(p['projectId'])
    path=home/'委托.json'
    if set(p['refs'])!={'topic'}:
        check(path.is_file() and inputs.read(path)['version']==version(p),'请从新工程委托，已有稿件不会被覆盖。')
    research={}
    resume=None
    if path.is_file():
        prior=inputs.read(path)
        if prior['version']==version(p) and prior.get('study'):
            check(not key or prior['study']==key,'请使用本次委托原有的研究版本。')
            key=prior['study']
            resume=prior['urls']
    if key:
        import studio_dossier
        if resume:
            urls=resume
        elif not p['research'].get('studyKey'):
            data=studio_dossier.load(p,home,key)
            urls=[e['url'] for i,e in enumerate(data['report']['entries'],1) if data['pages'][str(i)]]
        else:
            check(key==p['research']['studyKey'],'委托追查依据已变。')
            urls=[e['url'] for e in materials.catalogue(p)]
        research=dict(study=key)
        if not resume or prior.get('visuals'):
            research['visuals']=visuals.scope()
            check(not resume or research['visuals']==prior['visuals'],'画面授权库已变化，请新建委托。')
    else:
        urls=[e['url'] for e in materials.catalogue(p)]
    check(0<len(urls)<=12,'请检查立项时已核实的原文。')
    device=tools.local.installed()
    check(all(device[k] for k in ['comfy','sdxl','whisperx']) and cut.voice.installed()
          and cut.design.ready() and all(cut.media.tools()[k] for k in ('ffmpeg','ffprobe')),
          '请先核对 SDXL、配音、字幕、字体和编码工具。')
    tools.check_models(tools.FILES,False)
    library=inputs.library()
    check(0<len(library)<=32,'请在本区授权配乐库准备 1 至 32 首可使用的曲目。')
    return dict(**version(p),**research,urls=urls,tracks={k:cut.media.digest(v) for k,v in library.items()},
                delegate=['topic','copy','script','demo'],maxPictures=32,model='Qwen3-4B-Instruct-2507')


def advance(p,part,poll,value=None,study=None):
    approve=value is None
    request=dict(op='makerContentConfirm' if approve else 'makerContentEdit',
                 actionId=uuid.uuid4().hex,part=part,scene='video',practice=True,**version(p))
    if approve:
        request.update(approved=True,version=p['refs'][part])
    else:
        request.update(value=value)
    with desk.LOCK, content.database(create=True) as db:
        poll()
        return content.mutate(db,request,desk.journal(),delegated=content.LOCAL_COMMISSION if approve else False,study=study)


def run(p,home,job,report,poll):
    import studio_jobs as jobs
    path=home/'委托.json'
    pilot=job.get('mode')=='pilot'
    options=job['options']
    check(scope(p,options.get('study'))==options,'委托范围已变。')
    if path.exists() and inputs.read(path)['version']==version(p):
        data=inputs.read(path)
        check(bool(data.get('pilot'))==pilot,'请从原来的委托方式继续。')
        check(data.get('study')==options.get('study'),'研究版本已变化，请从新工程委托。')
        check(data['tracks']==options['tracks'],'授权库已变化，请新建工程。')
    else:
        check(set(p['refs'])=={'topic'},'找不到匹配的委托记录。')
        data=dict(pilot=pilot,version=version(p),tracks=options['tracks'],audit={},study=options.get('study'),urls=options['urls'],
                  visuals=options.get('visuals'))
    audit=data['audit']
    def remember(current):
        # A stop may arrive just after a revision commits. Save its pointer before
        # acknowledging the stop so a retry cannot lose an already reviewed gate.
        changed=current['rev']!=data['version']['rev']
        data.update(version=version(current))
        inputs.save(path,data)
        if changed:
            part=next((k for k,v in current['refs'].items() if v==current['rev']),None)
            if part:
                label={'copy':'口播','brief':'创作简报','script':'分镜','selection':'样片选段','demo':'样片'}[part]+'已保存'
            else:
                gate=next(k for k,v in current['approvals'].items() if v['revision']==current['rev'])
                label='委托审阅 · '+{'topic':'选题','copy':'口播','script':'分镜','demo':'样片'}[gate]
            checkpoint(report,label,version=current)
        poll()
        return current

    checkpoint(report,'核对委托范围',version=p)
    if 'draft' not in data:
        if options.get('study'):
            if pilot:
                import studio_autowriter as writer
            else:
                import studio_story as writer
            data['draft']=writer.develop(p,home,options['study'],report,poll)
            check(data['draft']['review']['ready'],'留存稿未达到试映要求，请补查资料后重写。')
        else:
            data['draft']=editorial.develop(p,home,report,poll)
        remember(p)
    draft=data['draft']
    checkpoint(report,'编导提案',len(draft['script']['shots']),unit='镜')
    pages={int(k):v for k,v in draft['pages'].items()}
    audit.update(model=options['model'],read=sum(bool(x) for x in pages.values()),changes=draft['changes'],
                 chapters=len(draft['outline']))
    if 'topic' not in p['approvals']:
        p=remember(advance(p,'topic',poll))
    for part in ('brief','copy'):
        if part not in p['refs']:
            attachment=draft.get('study') if part=='brief' else None
            p=remember(advance(p,part,poll,draft[part],attachment))
    study=materials.match(p,pages)
    study['notes']=[]
    inputs.save(materials.path(p),study)
    audit['matched']=sum('ref' in row for row in study['rows'])
    checkpoint(report,'资料匹配',audit['matched'],len(study['rows']),'段')
    if 'copy' not in p['approvals']:
        p=remember(advance(p,'copy',poll))
    speaker=cut.audio.choose_voice(p)
    if 'script' not in p['refs']:
        report('测量旁白时长并选择样片切点')
        script=draft['script']
        preview=dict(p,documents=dict(p['documents'],script=script))
        feature=bool(draft.get('review',{}).get('longform'))
        if feature:
            frames=pacing.rehearse(preview,home,speaker,report,poll,feature=True)
        else:
            frames=pacing.rehearse(preview,home,speaker,report,poll)
        for shot,n in zip(script['shots'],frames):
            shot['frames']=n
    else:
        script=p['documents']['script']
    if 'recipe' not in data and 'demo' not in p['refs']:
        frames=(pacing.visual_end if data.get('visuals') else pacing.sample_end)(script['shots'])
        if draft.get('review',{}).get('longform'):
            check(480*30<=sum(frames)<=600*30,'样片切点调整后超出长片时长。')
        check(3600<=sum(frames)<=30*1200,'实测时长超出委托试映范围。')
        aligned=dict(script,shots=[dict(s,frames=n) for s,n in zip(script['shots'],frames)])
        if aligned!=p['documents'].get('script'):
            check(p['approvals'].get('script',{}).get('actor','agent')=='agent',
                  '本人确认过的脚本不能重新排时。')
            draft['script']=aligned
            p=remember(advance(p,'script',poll,aligned))
    shots=p['documents']['script']['shots']
    if 'script' not in p['approvals']:
        p=remember(advance(p,'script',poll))
    if 'selection' not in p['refs']:
        p=remember(advance(p,'selection',poll,dict(scriptRev=p['refs']['script'],ranges=[[0,3600]])))
    if 'recipe' not in data:
        check(2*sum(bool(cut.direction.instructions(s)['prompt']) for s in shots)<=options['maxPictures'],
              '场景数量超过本次预算。')
        requests=shots
        if data.get('visuals'):
            report('逐镜核对原文、授权示例与分镜，安排景别和连续画面')
            plans=visuals.treatment(shots,draft['copy']['blocks'],pages,data['visuals'])
            requests=visuals.requests(shots,plans,options['maxPictures'])
        if pilot:
            images,audit['pictures']=tools.illustrate(requests,home,report,poll,retake=True)
        else:
            images,audit['pictures']=tools.illustrate(requests,home,report,poll)
        edition=None
        if data.get('visuals'):
            edition,audit['visuals']=visuals.edition(home,data['visuals'],plans,images,audit['pictures'])
            images={s['id']:images[s['id']] for s in shots if s['id'] in images}
        lib=inputs.library()
        check({k:cut.media.digest(v) for k,v in lib.items()}==options['tracks'],'授权曲库在制作中发生变化。')
        music,audit['score']=screening.score(home,shots,draft['outline'],lib,report,poll)
        checkpoint(report,'分章配乐',len(audit['score']),unit='章')
        audit['voice']=speaker
        opts=dict(height=1080,style='night',styles={},images=images,voice=speaker,music=music,gain=-12,
                  timing='whisperx',cinema=True,generate=False)
        data['recipe']=jobs.recipe(p,opts)
        if edition:
            data['recipe']['edition']=edition
        remember(p)

    def verify_rights():
        check(not data.get('visuals') or visuals.scope()==data['visuals'],'画面授权库已变化，请重新核对。')

    def review(path,frames,final):
        verify_rights()
        result=screening.screen(path,shots,frames,home,report,poll)
        audit['film' if final else 'demo']=result
        checkpoint(report,'全片审片' if final else '样片审片',result['checked'],unit='镜')
        return dict(audit)

    verify_rights()
    if 'demo' not in p['refs']:
        p=remember(cut.make(p,data['recipe'],None,report,poll,screen=review))
    receipt=p['documents']['demo']
    check(receipt['frames']==3600 and receipt['mix']['director']['demo']['sha256']==receipt['sha256']
          and receipt['recipe']==data['recipe'],'委托审片记录与样片不一致。')
    if 'demo' not in p['approvals']:
        p=remember(advance(p,'demo',poll))
    if 'packaging' not in data or data.get('packagingVersion')!=editorial.PACKAGING_VERSION:
        report('Qwen3 · 根据定稿设计标题、简介和三组封面')
        if pilot:
            import studio_pilot
            data['packaging'],audit['packaging']=studio_pilot.packaging(p,audit['pictures'],poll)
            checkpoint(report,'标题、封面与口播校订',len(audit['packaging']['shots']),unit='组')
        else:
            data['packaging']=editorial.packaging(p,poll)
        data['packagingVersion']=editorial.PACKAGING_VERSION
        remember(p)
    report('核对样片后制作完整视频')
    return cut.make(p,data['recipe'],data['packaging'],report,poll,screen=review)
