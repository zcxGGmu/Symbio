"""Private video tools. The only inputs to model workers are workbench-owned data."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
import time

import desk
from studio_progress import checkpoint
from desk import check
import studio_comfy as local
import studio_content as content
import studio_inputs as inputs
import studio_render as media
import studio_voice as voice

# MLX community 50d4277 and OpenAI CLIP 3d74acf. No downloads or executable model configs.
FILES = {
    'model.safetensors': '2a73c6c248601ab904e035548abd8e6abb65ea27dcb5f342fb0a8910eb44173f',
    'tokenizer.json': 'aeb13307a71acd8fe81861d94ad54ab689df773318809eed3cbe794b4492dae4',
    'clip-pytorch_model.bin': 'a63082132ba4f97a80bea76823f544493bffa8082296d62d71581a4feff1576f',
    'clip-tokenizer.json': 'b556ac8c99757ffb677208af34bc8c6721572114111a6e0aaf5fa69ff0b8d842',
}


def directory():
    home = desk.root()
    path = home/'内容视频'/'编导模型'
    check(path.resolve()==home.resolve()/'内容视频'/'编导模型', '编导模型目录异常。')
    return path


def check_models(names, verify=True):
    root = directory()
    for name in names:
        path = root/name
        check(not path.is_symlink() and path.is_file(), '缺少视频编导模型，请核对本区安装。')
        if verify:
            check(media.digest(path)==FILES[name], '视频编导模型与固定版本不符。')
    return root


def infer(mode, obj, poll):
    check(mode in ('write','rank'), '未知编导操作。')
    writer = mode=='write'
    root = check_models([k for k in FILES if k.startswith('clip-')!=writer])
    binary = voice.PYTHON if writer else local.ALIGN_PY
    worker = Path(__file__).resolve().with_name('studio_local_models.py')
    env = dict(PATH='/usr/bin:/bin',HOME=str(Path.home()),LANG='zh_CN.UTF-8',
               HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',TRANSFORMERS_OFFLINE='1',
               TOKENIZERS_PARALLELISM='false')
    with tempfile.TemporaryFile() as src, tempfile.TemporaryFile() as dest:
        src.write(content.encode(obj).encode())
        src.seek(0)
        poll()
        with subprocess.Popen([binary,'-I','-B',worker,mode],env=env,cwd=root,stdin=src,stdout=dest,
                              stderr=subprocess.DEVNULL) as proc:
            try:
                deadline=time.monotonic()+900
                while proc.poll() is None:
                    poll()
                    check(time.monotonic()<deadline,'本机编导超时，请缩短选题。')
                    time.sleep(.5)
                check(proc.returncode==0,('Qwen3 编导' if writer else 'CLIP 选图')+'未成功，请检查本机模型环境。')
            finally:
                if proc.poll() is None:
                    proc.kill()
        dest.seek(0)
        return json.loads(dest.read(2000000))


def write(text, budget, poll, temperature=.6):
    return infer('write',dict(text=text,limit=budget,temperature=temperature,
                              seed=int(local.signature(text)[:8],16)),poll)


def choose(matches, similarities):
    """One of two compositions per prompt. Penalize visual near-duplicates and off-topic images."""
    chosen = []
    for i in range(len(matches)//2):
        def score(j):
            repeat = max([0]+[similarities[j][k] for k in chosen])
            return matches[j][i] - max(0,repeat-.78)*.18
        best = max((i*2,i*2+1),key=score)
        check(matches[best][i]>.135,'第 %d 组候选图的主题匹配太低，请核对画面描述。'%(i+1))
        chosen.append(best)
    return chosen


def keep(home, path, slot):
    import shutil
    check((slot=='image' and path.suffix in ('.png','.jpg','.jpeg')) or
          (slot=='music' and path.suffix=='.wav'), '不支持的制片素材。')
    folder = inputs.directory(home,'导入')
    key = desk.uid()
    ext='.jpg' if path.suffix=='.jpeg' else path.suffix
    dest = folder/(key+ext)
    with dest.open('xb') as dst, path.open('rb') as src:
        shutil.copyfileobj(src,dst)
    inputs.save(folder/(key+'.json'),dict(slot=slot,ext=ext[1:],sha256=media.digest(dest)))
    return key


def correct(scenes,pictures,features,home,report,poll):
    """Give at most four weak or repetitive pairs a second composition before locking."""
    import studio_direction as direction
    def quality(i,k):
        row=features['match'][k]
        other=max((v for j,v in enumerate(row) if i!=j),default=0)
        near=max(features['similarity'][k][2*i-2:2*i]) if i else 0
        return row[i]-.5*max(0,other-row[i])-.3*max(0,near-.76)
    scores=[(max(quality(i,j) for j in (2*i,2*i+1)),i) for i in range(len(scenes))]
    weak=[i for score,i in sorted(scores)[:4] if score<.285]
    requests=[]
    for i in weak:
        report('画面纠偏 · 第 %d 组重绘并核对主体'%(i+1))
        for k in (2,3):
            poll()
            shot=dict(scenes[i][0],id=scenes[i][0]['id']+'-'+str(k))
            requests.append(direction.create(shot,home,report,poll))
    variants=[[0,1] for _ in scenes]
    evidence={}
    if not requests:
        return features,variants,evidence
    trial=infer('rank',dict(images=list(map(str,requests)),prompts=[s[1] for s in scenes]),poll)
    for n,i in enumerate(weak):
        old=[features['match'][2*i+k][i] for k in range(2)]
        new=[trial['match'][2*n+k][i] for k in range(2)]
        k=old.index(min(old))
        pick=new.index(max(new))
        replace=new[pick]>old[k]
        evidence[i]=dict(first=[round(s,4) for s in old],second=[round(s,4) for s in new],replaced=replace)
        if replace:
            pictures[2*i+k]=requests[2*n+pick]
            variants[i][k]=2+pick
    checkpoint(report,'画面复选',len(weak),unit='组')
    ranked=infer('rank',dict(images=list(map(str,pictures)),prompts=[s[1] for s in scenes]),poll)
    return ranked,variants,evidence


def illustrate(shots, home, report, poll, *, retake=False):
    import studio_direction as direction
    scenes = [(s,direction.instructions(s)['prompt']) for s in shots if direction.instructions(s)['prompt']]
    check(3<=len(scenes)<=24, '每次委托需 3 至 24 个场景。')
    pictures = []
    checkpoint(report,'候选画面就绪',0,len(scenes)*2,'张')
    for i,(shot,prompt) in enumerate(scenes):
        for variant in range(2):
            poll()
            label = '场景 %d / %d · 候选 %d / 2'%(i+1,len(scenes),variant+1)
            report(label)
            s = dict(shot,id=shot['id']+'-'+str(variant))
            pictures.append(direction.create(s,home,lambda msg: report(label+' · '+msg),poll))
            checkpoint(report,'候选画面就绪',len(pictures),len(scenes)*2,'张')
    report('CLIP · 对照描述和已选画面，逐组比较构图')
    features = infer('rank',dict(images=list(map(str,pictures)),prompts=[x[1] for x in scenes]),poll)
    evidence={}
    if retake:
        features,variants,evidence=correct(scenes,pictures,features,home,report,poll)
    continuous=all('parent' in s for s,_ in scenes)
    if continuous:
        import studio_visuals as visuals
        colors=[visuals.palette(path) for path in pictures]
        chosen=visuals.sequence(features['match'],features['similarity'],colors)
    else:
        chosen=choose(features['match'],features['similarity'])
    images, audit = {}, []
    for i,j in enumerate(chosen):
        s,_ = scenes[i]
        images[s['id']] = keep(home,pictures[j],'image')
        audit.append(dict(shot=s['id'],selected=1+j%2,
                          candidates=[media.digest(pictures[i*2+k]) for k in range(2)],
                          matches=[round(features['match'][i*2+k][i],4) for k in range(2)],
                          sha256=media.digest(pictures[j])))
        if i in evidence:
            audit[-1].update(variants=variants[i],correction=evidence[i])
        if continuous:
            audit[-1].update(parent=s['parent'],role=s['role'],angle=s['angle'],prompt=scenes[i][1],
                             paletteShift=round(visuals.shift(colors[chosen[i-1]],colors[j]),3) if i else None,
                             similarity=round(features['similarity'][chosen[i-1]][j],3) if i else None)
    checkpoint(report,'选定画面',len(audit),unit='张')
    return images,audit


def compare(p,sid):
    """Read the two existing stills of one reviewed shot. Never run a model or accept a path."""
    import base64
    from io import BytesIO
    from PIL import Image
    import studio_direction as direction
    docs=p['documents']
    check(p['practice'] and content.zone() and 'film' in docs,'请打开本区的委托试映成片。')
    audit=docs['film'].get('mix',{}).get('director',{})
    entry=next((x for x in audit.get('pictures',[]) if x['shot']==sid),None)
    shot=next((s for s in docs['script']['shots'] if entry and s['id']==entry.get('parent',sid)),None)
    check(entry and shot,'本镜没有候选记录。')
    if entry.get('prompt'):
        shot=dict(shot,visual='画型：场景；生成：'+entry['prompt'])
    cache=inputs.root(p['projectId'])/'插画'
    check(cache.is_dir() and not cache.is_symlink(),'插画缓存不可用。')
    pictures=[]
    for i in range(2):
        data=direction.image_request(dict(shot,id=sid+'-'+str(entry.get('variants',[0,1])[i])))
        path,record=local.cache_file(cache,local.image_key(data),'.png',media)
        check(record and record['seed']==data['seed'] and path.stat().st_size<16*1024**2,
              '候选图已失联或变化，原成片仍可播放。')
        if 'candidates' in entry:
            check(record['sha256']==entry['candidates'][i],'候选图已变化。')
        if i+1==entry['selected']:
            check(record['sha256']==entry['sha256'],'选中画面与记录不符。')
        buf=BytesIO()
        with Image.open(path,formats=['PNG']) as image:
            check(image.size==(1280,720),'候选图的尺寸已变化。')
            image.convert('RGB').resize((640,360)).save(buf,format='JPEG',quality=86)
        pictures.append(base64.b64encode(buf.getvalue()).decode('ascii'))
    return dict(images=pictures)
