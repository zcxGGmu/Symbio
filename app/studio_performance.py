"""Local Mandarin performance takes for a locked picture. Never change the spoken text."""
from pathlib import Path
import re
import wave

from studio_progress import checkpoint
from desk import check
from studio_align import symbols
import studio_inputs as inputs
import studio_voice as voice
import studio_render as media

TONES=('好奇','亲切','明快','沉思','平实','收束')
PRESETS=('自动','温和','克制')
RATE=24000


def direction(shot,index,total,preset='自动'):
    line=shot['line']
    quotes=re.findall('“([^”]{1,12})”',line)
    focus=quotes[-1] if quotes else ''
    if index==total-1 and not line.endswith('？'):
        tone='收束'
    elif '？' in line:
        tone='好奇'
    elif re.search('提到|表示|说，|感动|舒服|开心|温暖|加油',line):
        tone='亲切'
    elif focus or re.search('不等于|停一下|还不能|未必',line):
        tone='沉思'
    elif len(re.findall('[、，]',line))>=3:
        tone='明快'
    else:
        tone='平实'
    if not focus:
        match=re.search(r'不能当成|无法证明|究竟|为什么|第一次|没想到|不少于|至少|超过|特别|惊喜|温暖|感动|开心',line)
        focus=match[0] if match else ''
    if preset=='温和' and tone in ('平实','明快'):
        tone='亲切'
    if preset=='克制' and tone in ('亲切','明快','好奇'):
        tone='平实'
    return dict(shot=shot['id'],tone=tone,focus=focus)


def reading(line,tone,take):
    """Small punctuation cues for the local model that lacks instruction conditioning."""
    text=line
    if take==3:
        text=re.sub('，(?=[^，。！？]{3,11}[？。]$)','',text)
        text=text.replace('“','').replace('”','').replace('。','，').strip('，')
    elif take==2:
        # Recovery take: avoid resetting tone twice at a very short clause.
        text=text.replace('“','').replace('”','')
        text=re.sub(r'，(?=[^，。！？]{1,5}[。！？])','',text)
        text=re.sub('。(?=.)','，',text)
    elif take==0:
        if tone=='好奇':
            text=text.replace('”，','”。')
        elif tone=='亲切':
            text=re.sub('，(赛后|后来|路上|沿江|大家|志愿者|整个流程|赛道边)',r'。\1',text)
        elif tone in ('沉思','收束'):
            text=re.sub('，(得|不能|也不|听上去)',r'。\1',text)
            text=text.replace('“','，').replace('”','，')
        elif tone=='明快':
            text=text.replace('、','，')
    else:
        text=text.replace('“','').replace('”','')
        if tone=='好奇':
            text=text.replace('，','。',1)
        elif tone=='亲切':
            text=re.sub(r'，(?=觉得|让他|跑起来|赛后)', '。',text)
        elif tone in ('收束','沉思'):
            text=re.sub('(?=也无法|不能当成|两个字|那个)','，',text)
    text=re.sub(r'，+([。！？])',r'\1',text).replace('，，','，').strip('，')
    check(symbols(text)==symbols(line) and symbols(line) and '<|' not in line and '|>' not in line
          and '[[' not in line and ']]' not in line,'试读与定稿不一致或含控制符。')
    return text


def takes(shots,plans,cache,speaker,report,poll,variants=(0,1)):
    check(voice.installed() and speaker in voice.SPEAKERS,'请核对离线配音环境和音色。')
    keys=[]
    missing={}
    for shot,plan in zip(shots,plans):
        pair=[]
        for take in variants:
            line=reading(shot['line'],plan['tone'],take)
            token=voice.signature(['performance-1',voice.REVISION,speaker,plan['tone'],line,take])
            pair.append(token)
            if not voice.cache_file(cache,token,'.wav',media)[1]:
                missing[token]=line
        keys.append(pair)
    if missing:
        voice.generate(missing,cache,speaker,report,poll)
    paths=[]
    for pair in keys:
        choices=[]
        for token in pair:
            path,record=voice.cache_file(cache,token,'.wav',media)
            check(record,'试读音频已改变，请重新制作。')
            choices.append(path)
        paths.append(choices)
    return paths


def analyze(paths,shots,home,report,poll):
    """Cache forced alignment per dry recording. No inference on music or burned captions."""
    import studio_precision as precision
    import tempfile
    cache=inputs.directory(home,'逐字')
    with tempfile.TemporaryDirectory(dir=home) as tmp:
        batch,pcm=[],{}
        for shot,pair in zip(shots,paths):
            for path in pair:
                with wave.open(str(path),'rb') as src:
                    count=src.getnframes()
                    check(src.getparams()[:3]==(1,2,RATE) and RATE//5<count<=RATE*65,
                          '试读音频异常。')
                    n=(count+799)//800
                    pcm[path.stem]=Path(tmp)/path.stem
                    if not pcm[path.stem].exists():
                        pcm[path.stem].write_bytes(src.readframes(count).ljust(n*1600,b'\0'))
                        batch.append(dict(id=path.stem,line=shot['line'],frames=n))
        precision.align(batch,pcm,cache,report,poll)
        result={}
        for item in batch:
            raw=pcm[item['id']]
            token=voice.signature(['content-zh-1',item['line'],media.digest(raw)])
            result[item['id']]=inputs.read(cache/(token+'.json'))['chars']
        return result


def cue_sheet(shots,path):
    """Read only canonical workbench SRTs and prove they partition each locked line."""
    from studio_timeline import stamp
    check(path.stat().st_size<=2000000,'字幕文件异常。')
    rows=path.read_text(encoding='utf8').strip().split('\n\n')
    sheet={}
    cursor=frame=0
    def decode(value):
        check(re.fullmatch(r'\d\d:\d\d:\d\d,\d\d\d',value),'字幕时间格式异常。')
        h,m,s,ms=map(int,re.split('[:,]',value))
        n=((h*60+m)*60+s)*30+round(ms*.03)
        check(stamp(n)==value,'字幕没有对齐原片帧。')
        return n
    last=0
    for s in shots:
        end=frame+s['frames']
        cues=[]
        while cursor<len(rows):
            parts=rows[cursor].split('\n',2)
            check(len(parts)==3 and parts[0]==str(cursor+1),'字幕序号异常。')
            times=parts[1].split(' --> ')
            check(len(times)==2,'字幕区间异常。')
            a,b=map(decode,times)
            if a>=end:
                break
            check(max(frame,last)<=a<b<=end and symbols(parts[2]),'字幕越界或缺少可读内容。')
            cues.append(dict(start=a-frame,end=b-frame,text=parts[2]))
            cursor+=1
            last=b
        check(cues and ''.join(x['text'] for x in cues)==s['line'],'字幕与分镜原话不一致。')
        sheet[s['id']]=cues
        frame=end
    check(cursor==len(rows),'有片外字幕。')
    return sheet


def anchors(cues,chars):
    offset=0
    for c in cues:
        yield chars[offset]['start'],c['start']/30
        offset+=len(symbols(c['text']))


def performance(path,chars,cues,shot,plan):
    """Bounded tempo changes follow measured clause starts. Never cut a spoken sample."""
    import math
    with wave.open(str(path),'rb') as src:
        duration=src.getnframes()/RATE
    points=list(anchors(cues,chars))
    first=max(.02,points[0][1]+.029-points[0][0])
    end=min(shot['frames']/30-.055,cues[-1]['end']/30+.032)
    if end<=first:
        return None
    factor=duration/(end-first)
    if not .81<factor<1.20:
        return None
    source=[0]+[a for a,b in points[1:]]+[duration]
    goals=[first]+[b+.035 for a,b in points[1:]]+[end]
    cost=abs(math.log(factor))*.8
    rates=[]
    t=first
    for j,(a,b) in enumerate(zip(source,source[1:])):
        if b<=a or goals[j+1]<=t:
            return None
        ratio=(b-a)/(goals[j+1]-t)
        rate=max(.86,min(1.175,ratio*.83+factor*.17))
        rates.append((a,rate))
        t+=(b-a)/rate
        cost+=abs(t-goals[j+1])+.055*abs(rate-1)
    if t>shot['frames']/30-.028 or end-t>.32:
        return None
    text=symbols(shot['line'])
    focus=symbols(plan['focus'])
    emphasis=None
    if focus and focus in text:
        pos=text.rindex(focus)
        a=chars[pos]['start']
        b=chars[pos+len(focus)-1]['end']
        emphasis=(a,b)
        if pos and plan['tone'] in ('沉思','好奇','收束'):
            pause=a-chars[pos-1]['end']
            cost+=.18*abs(pause-.22)
    # Penalize unusually long pauses between syllables.
    cost+=sum(max(0,b['start']-a['end']-.85) for a,b in zip(chars,chars[1:]))
    return dict(path=path,lead=round(first*RATE),rates=rates,accent=emphasis,cost=round(cost,4))


def speak(take,shot,plan,preset):
    rate=RATE
    pitch,db={'好奇':(1.018,1.55),'亲切':(.991,1.2),'沉思':(.976,2.05),
              '明快':(1.011,1.3),'平实':(1.,1.0),'收束':(.973,1.7)}[plan['tone']]
    if preset=='克制':
        pitch=1+(pitch-1)*.45
        db*=.6
    effects=['asetnsamples=n=240:p=0']
    if take['accent']:
        a,b=take['accent']
        effects.append("volume='1+%.6f*clip(min((t-%.6f)/.085,(%.6f-t)/.105),0,1)':eval=frame"%
                       (10**(db/20)-1,a-.085,b+.11))
    effects+=['asetrate=%d'%round(rate*pitch),'aresample=%d'%rate,'asetnsamples=n=240:p=0']
    commands=['%.6f atempo tempo %.7f'%(a/pitch,r/pitch) for a,r in take['rates'][1:]]
    if commands:
        effects.append("asendcmd=c='"+';'.join(commands)+"'")
    effects.append('atempo=%.7f'%(take['rates'][0][1]/pitch))
    data=media.ff(*media.media_input(take['path']),'-af',','.join(effects),'-ar',RATE,'-ac',1,'-f','s16le','pipe:1')
    length=shot['frames']*800
    first=min(length-len(data)//2-160,take['lead'])
    check(first>=0 and len(data)>RATE//2 and any(data),'试读无法在原镜头中保留尾音。')
    return (bytes(first*2)+data).ljust(length*2,b'\0')


def narrate(shots,cues,home,folder,speaker,preset,report,poll):
    import studio_precision as precision
    plans=[direction(s,i,len(shots),preset) for i,s in enumerate(shots)]
    checkpoint(report,'逐镜试读')
    paths=takes(shots,plans,inputs.directory(home,'声音试读'),speaker,report,poll)
    aligned=analyze(paths,shots,home,report,poll)
    tracks={}
    def candidates(i):
        s=shots[i]
        return [performance(path,aligned[path.stem],cues[s['id']],s,plans[i]) for path in paths[i]]
    rescue=[i for i in range(len(shots)) if not any(candidates(i))]
    if rescue:
        report('有 %d 镜无法自然贴合，保留原字重新断句试读'%len(rescue))
        subset=[shots[i] for i in rescue]
        extra=takes(subset,[plans[i] for i in rescue],inputs.directory(home,'声音试读'),speaker,report,poll,(2,3))
        aligned.update(analyze(extra,subset,home,report,poll))
        for i,alt in zip(rescue,extra):
            paths[i].extend(alt)
    report('逐镜选择语气、重音和停顿，适配原字幕时间')
    with wave.open(str(folder/'voice.wav'),'wb') as target:
        target.setparams((1,2,RATE,0,'NONE',''))
        for i,(s,plan) in enumerate(zip(shots,plans)):
            poll()
            key=s['id']
            choices=candidates(i)
            usable=[x for x in choices if x]
            check(usable,'第 %d 镜无法自然贴合定稿，请换音色或语气重试。'%(i+1))
            best=min(usable,key=lambda x:x['cost'])
            data=speak(best,s,plan,preset)
            tracks[key]=folder/key
            tracks[key].write_bytes(data)
            checkpoint(report,'选定旁白',i+1,len(shots),'镜')
            target.writeframesraw(data)
            plan.update(take=choices.index(best)+1,tempo=[round(r,3) for a,r in best['rates']],
                        costs=[x['cost'] if x else None for x in choices],sha256=media.digest(best['path']))
    report('WhisperX · 再次对齐新旁白并逐句对照锁定字幕')
    precision.align(shots,tracks,inputs.directory(home,'逐字'),report,poll,editorial=True)
    for i,(s,plan) in enumerate(zip(shots,plans)):
        key=s['id']
        token=voice.signature(['content-zh-1',s['line'],media.digest(tracks[key])])
        chars=inputs.read(home/'逐字'/(token+'.json'))['chars']
        plan['driftMs']=[round(abs(a-b)*1000) for a,b in anchors(cues[key],chars)]
        check(max(plan['driftMs'])<=300,'第 %d 镜旁白与字幕相差超过 0.3 秒，请换语气重试。'%(i+1))
    return plans
