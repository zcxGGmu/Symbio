"""Rehearse whole takes and suggest a frame budget before the script is locked."""
import math
import wave

from desk import check
import studio_content as content
import studio_inputs as inputs


def sample_end(shots):
    """Give the last complete take a clean exit even if the requested feature is too long."""
    frames=[s['frames'] for s in shots]
    boundary=content.DEMO_FRAMES
    if sum(frames)<=boundary:
        return frames
    at=0
    movable=[]
    for i,s in enumerate(shots):
        if at+frames[i]>boundary:
            break
        at+=frames[i]
        if not s.get('locked') and s['line']:
            movable.append(i)
    gap=boundary-at
    # Distribute at most one extra second per spoken take. Do not stretch the audio.
    if gap and gap<=len(movable)*content.FPS:
        for j,i in enumerate(movable):
            frames[i]+=gap*(j+1)//len(movable)-gap*j//len(movable)
    return frames


def fit(shots, lengths, target):
    """Fit the nearest complete take at 02:00, without altering locked shots or speeding up."""
    check(len(shots)==len(lengths)>0,'配音段数不符。')
    floor=[]
    weights=[]
    for i,(s,count) in enumerate(zip(shots,lengths)):
        fixed=s.get('locked') or not s['line']
        n=math.ceil(count/800)+10 if s['line'] else s['frames']
        check(not fixed or n<=s['frames'],'第 %d 镜已锁定，配音过长，请先解锁。'%(i+1))
        floor.append(s['frames'] if fixed else n)
        chapter=i+1==len(shots) or s['chapter']!=shots[i+1]['chapter']
        weights.append(0 if fixed else (2 if chapter else 1))

    def spread(a,b,duration):
        w=sum(weights[a:b])
        gap=duration-sum(floor[a:b])
        if not w or not 0<=gap<=w*50:
            return floor[a:b]
        out=[]
        used=0
        for j in range(a,b):
            end=used+weights[j]
            out.append(floor[j]+gap*end//w-gap*used//w)
            used=end
        return out

    target=max(sum(floor),target)
    frames=spread(0,len(shots),target)
    if target>3600:
        ends=[]
        for end in range(1,len(shots)):
            if sum(floor[:end])>3600:
                break
            left=spread(0,end,3600)
            right=spread(end,len(shots),target-3600)
            if sum(left)==3600 and sum(right)==target-3600:
                ends.append(left+right)
        if ends:
            frames=min(ends,key=lambda f:sum((x-y)**2 for x,y in zip(f,frames)))
    content.integer(sum(frames),1,content.MAX_FRAMES)
    return frames


def feature_fit(shots, lengths, target):
    """Use measured takes for an 8–10 minute commission. Never pad an underwritten script."""
    frames=fit(shots,lengths,target)
    if sum(frames)<480*content.FPS:
        frames=fit(shots,lengths,480*content.FPS)
    if sum(frames)>600*content.FPS:
        # Preserve complete speech. Leave room for the separately aligned two-minute cut.
        check(all(not s.get('locked') and s['line'] for s in shots),'长片时长超限，不能调整锁定镜头。')
        budget=598*content.FPS
        ratio=sum(lengths)/((budget-8*len(shots))*800)
        check(ratio<=1.07,'试读超过十分钟，语速调整不足以容纳，请精简口播。')
        frames=[math.ceil(count/(800*ratio))+7 for count in lengths]
    check(480*content.FPS<=sum(frames)<=600*content.FPS,'实测内容不足八分钟，请增加有效材料。')
    return frames


def rehearse(project, home, speaker, report, poll, *, feature=False):
    import studio_cut as cut
    shots=project['documents']['script']['shots']
    paths=cut.get_voices(shots,speaker,inputs.directory(home,'旁白'),report,poll)
    lengths=[]
    for shot in shots:
        poll()
        if shot['line']:
            with wave.open(str(paths[shot['id']]),'rb') as wav:
                check(wav.getparams()[:3]==(1,2,24000),'试读音轨格式错误。')
                lengths.append(wav.getnframes())
        else:
            lengths.append(0)
    return (feature_fit if feature else fit)(shots,lengths,project['documents']['topic']['seconds']*30)


def visual_end(shots):
    """Prefer a complete line at the cut. Never retime a locked take or the last shot."""
    frames=sample_end(shots)
    limit=content.DEMO_FRAMES
    n=0
    for i,duration in enumerate(frames[:-1]):
        n+=duration
        if n==limit:
            break
        if n>limit:
            if n<=limit*1.045 and all(s['line'] and not s.get('locked') for s in shots[:i+1]):
                ends=[0]+[round(sum(frames[:k])*limit/n) for k in range(1,i+2)]
                fit=[b-a for a,b in zip(ends,ends[1:])]
                if min(fit)>=30:
                    return fit+frames[i+1:]
            break
    return frames
