"""Symbio's fixed loopback ComfyUI graphs. Only typed shot values enter these graphs."""
import atexit
import hashlib
import http.client
import json
import os
from pathlib import Path
import re
import secrets
import subprocess
import tempfile
import threading
import time
from urllib.parse import urlencode

from desk import check

ROOT=Path.home()/'.local/share/symbio-studio'
COMFY=ROOT/'ComfyUI'
PORT=18288
SDXL='sdxl_lightning_4step.safetensors'
SVD='svd_xt.safetensors'
MODEL_DIR=COMFY/'models/checkpoints'
COMFY_PY=ROOT/'comfy-env/bin/python'
ALIGN_PY=ROOT/'align-env/bin/python'
BOOT=threading.Lock()
_server=None
FRAME_COUNT=25
WIDTH,HEIGHT=768,432

def installed():
    return dict(comfy=COMFY_PY.is_file() and (COMFY/'main.py').is_file(),
                sdxl=(MODEL_DIR/SDXL).is_file(),svd=(MODEL_DIR/SVD).is_file(),
                whisperx=ALIGN_PY.is_file() and (ROOT/'mandarin/pytorch_model.bin').is_file()
                and (ROOT/'nltk/tokenizers/punkt_tab/english').is_dir(),port=PORT)

def request(path,data=None,mime='application/json',binary=False,timeout=20):
    # No redirects, proxy environment variables or model-controlled hosts.
    connection=http.client.HTTPConnection('127.0.0.1',PORT,timeout=timeout)
    try:
        body=data if isinstance(data,bytes) else (json.dumps(data).encode() if data is not None else None)
        connection.request('GET' if body is None else 'POST','/api'+path,body,headers={'Content-Type':mime})
        response=connection.getresponse()
        block=response.read(25*1024*1024+1)
        check(response.status==200,'ComfyUI 请求未成功（HTTP %s），请核对模型与节点。'%response.status)
        check(len(block)<=25*1024*1024,'ComfyUI 回传文件过大。')
        return block if binary else json.loads(block)
    except (OSError,http.client.HTTPException,json.JSONDecodeError):
        raise ValueError('ComfyUI 本机连接中断，请检查服务和可用内存。') from None
    finally:
        connection.close()

def online():
    try:
        stats=request('/system_stats',timeout=1.5)
        return isinstance(stats,dict) and 'devices' in stats and 'system' in stats
    except ValueError:return False

def shutdown():
    global _server
    with BOOT:
        if _server and _server.poll() is None:
            _server.terminate()
            try:_server.wait(10)
            except subprocess.TimeoutExpired:_server.kill()
        _server=None

atexit.register(shutdown)

def ensure_server():
    global _server
    with BOOT:
        if online():return
        check(installed()['comfy'],'未安装 Symbio 的本机 ComfyUI 环境。')
        if _server is None or _server.poll() is not None:
            with (ROOT/'comfy-service.log').open('ab') as log:
                env=dict(HOME=str(Path.home()),PATH='/usr/bin:/bin:/usr/sbin:/sbin',
                    LANG='zh_CN.UTF-8',HF_HUB_OFFLINE='1',HF_HUB_DISABLE_TELEMETRY='1',
                    PYTORCH_ENABLE_MPS_FALLBACK='1')
                _server=subprocess.Popen([COMFY_PY,'-s',COMFY/'main.py','--listen','127.0.0.1',
                    '--port',str(PORT),'--disable-auto-launch','--disable-all-custom-nodes',
                    '--offline','--disable-metadata','--fp32-vae','--cache-none'],cwd=ROOT,env=env,
                    stdin=subprocess.DEVNULL,stdout=log,stderr=log,start_new_session=True)
        for _ in range(110):
            if online():return
            if _server.poll() is not None:break
            time.sleep(1)
        raise ValueError('ComfyUI 启动失败，请检查本地依赖、端口与 comfy-service.log。')

def node(kind,**inputs):
    return {'class_type':kind,'inputs':inputs}

def image_graph(shot):
    return {
        '1':node('CheckpointLoaderSimple',ckpt_name=SDXL),
        '2':node('CLIPTextEncode',text=shot['prompt'],clip=['1',1]),
        '3':node('CLIPTextEncode',text='',clip=['1',1]),
        '4':node('EmptyLatentImage',width=1280,height=720,batch_size=1),
        '5':node('KSampler',model=['1',0],positive=['2',0],negative=['3',0],
                 latent_image=['4',0],seed=shot['seed'],steps=4,cfg=1.0,
                 sampler_name='euler',scheduler='sgm_uniform',denoise=1.0),
        '6':node('VAEDecode',samples=['5',0],vae=['1',2]),
        '7':node('PreviewImage',images=['6',0])}

def movie_graph(shot,filename):
    check(re.fullmatch(r'symbio_[0-9a-f]{32}\.png',filename),'首帧名称异常。')
    return {
        '1':node('ImageOnlyCheckpointLoader',ckpt_name=SVD),
        '2':node('LoadImage',image=filename),
        '3':node('SVD_img2vid_Conditioning',clip_vision=['1',1],init_image=['2',0],
                 vae=['1',2],width=WIDTH,height=HEIGHT,video_frames=FRAME_COUNT,
                 motion_bucket_id=shot['bucket'],fps=6,augmentation_level=0.0),
        '4':node('VideoLinearCFGGuidance',model=['1',0],min_cfg=1.0),
        '5':node('KSampler',model=['4',0],positive=['3',0],negative=['3',1],
                 latent_image=['3',2],seed=shot['seed'],steps=15,cfg=2.2,
                 sampler_name='euler',scheduler='karras',denoise=1.0),
        '6':node('VAEDecode',samples=['5',0],vae=['1',2]),
        '7':node('PreviewImage',images=['6',0])}

def upload(png):
    boundary=secrets.token_hex(20)
    name='symbio_'+secrets.token_hex(16)+'.png'
    frame=png.read_bytes()
    check(frame.startswith(b'\x89PNG\r\n\x1a\n') and len(frame)<20*1024*1024,'首帧不是可用的 PNG。')
    body=(f'--{boundary}\r\nContent-Disposition: form-data; name="image"; filename="{name}"\r\n'
          'Content-Type: image/png\r\n\r\n').encode()+frame+f'\r\n--{boundary}--\r\n'.encode()
    obj=request('/upload/image',body,'multipart/form-data; boundary='+boundary)
    check(obj.get('name')==name and not obj.get('subfolder') and obj.get('type')=='input','ComfyUI 首帧回执不匹配。')
    return name

def output_frame(info):
    name=info['filename']
    check(info.get('type')=='temp' and not info.get('subfolder') and
          re.fullmatch(r'[a-zA-Z0-9_. -]+\.png',name),'生成器回传的帧名或目录不受支持。')
    raw=request('/view?'+urlencode(dict(filename=name,type='temp')),binary=True)
    check(raw.startswith(b'\x89PNG\r\n\x1a\n'),'生成器未回传 PNG 帧。')
    return raw

def execute(graph,n,notify):
    response=request('/prompt',dict(prompt=graph,client_id=secrets.token_hex(16)),timeout=90)
    key=response.get('prompt_id','')
    check(re.fullmatch('[a-zA-Z0-9_-]{8,96}',key),'ComfyUI 未确认任务编号。')
    now=time.monotonic()
    while True:
        age=int(time.monotonic()-now)
        try:
            check(age<2400,'该镜制作时间超过 40 分钟，请检查 ComfyUI。')
            notify(key,age)
        except ValueError:
            # The private service supports prompt-targeted interruption.
            try:
                request('/queue',dict(delete=[key]))
                request('/interrupt',dict(prompt_id=key))
            except ValueError:pass
            raise
        item=request('/history/'+key,timeout=90).get(key)
        if item:break
        time.sleep(2)
    status=item.get('status',{})
    if not status.get('completed') or status.get('status_str')!='success':
        errors=[x[1] for x in status.get('messages',[]) if x[0]=='execution_error']
        reason=errors[-1].get('node_type','执行') if errors else '执行'
        raise ValueError('ComfyUI '+str(reason)[:60]+' 失败。请检查本机服务日志。')
    images=item.get('outputs',{}).get('7',{}).get('images',[])
    check(len(images)==n,'生成器返回的帧数不完整。')
    return images,dict(prompt_id=key,elapsed=age,frames=n,nodes=[x['class_type'] for x in graph.values()])

def signature(data):
    return hashlib.sha256(json.dumps(data,sort_keys=True,ensure_ascii=False).encode()).hexdigest()

def image_key(shot):
    return signature(['image-v1',image_graph(shot)])

def movie_key(shot,image_hash):
    return signature(['video-v1',movie_graph(shot,'symbio_'+'0'*32+'.png'),shot['seconds'],image_hash])

def cache_file(folder,key,ext,render):
    dest=folder/(key+ext)
    record=folder/(key+'.json')
    check(not dest.is_symlink() and not record.is_symlink(),'素材缓存路径异常。')
    if record.exists() and dest.is_file():
        data=json.loads(record.read_bytes())
        if data['sha256']==render.digest(dest):return dest,dict(data,cached=True)
    return dest,None

def register(dest,data,render):
    data.update(sha256=render.digest(dest),cached=False)
    render.write(dest.with_suffix('.json'),data)
    return data

def materialize(folder,shots,sources,cache,update,render,prior=None,on_asset=None):
    """Generate all frames first, then all clips. Never mix engines silently."""
    cache.mkdir(parents=True,exist_ok=True)
    check(not cache.is_symlink(),'素材目录异常。')
    generated={}
    media=dict(sources)
    cuts={}
    def report(i,label):
        return lambda key,t:update(2,'ComfyUI · 第 %d / %d 镜 · %s · %d 秒 · %s'%(i+1,len(shots),label,t,key[:8]))
    for i,s in enumerate(shots):
        method=s.get('generator','art')
        src=media.get(i)
        if method=='art' or (src and (method=='sdxl' or src.suffix in ('.mov','.mp4'))):continue
        update(2,'ComfyUI · 准备第 %d / %d 镜的首帧'%(i+1,len(shots)))
        graph=image_graph(s)
        key=signature(['image-v1',render.digest(src) if src else graph])
        dest,rec=cache_file(cache,key,'.png',render)
        if not rec:
            check(prior is None,'已确认的首帧缓存缺失或被修改，请重新制作样片。')
            if src:
                render.ff(*render.media_input(src),'-vf','scale=1280:720:force_original_aspect_ratio=increase,crop=1280:720','-frames:v','1',dest)
                rec=dict(model='import',frames=1)
            else:
                ensure_server()
                images,rec=execute(graph,1,report(i,'SDXL 文生图'))
                dest.write_bytes(output_frame(images[0]))
                rec.update(model=SDXL,seed=s['seed'])
            stream=render.probe(dest)['streams'][0]
            check(stream['width']==1280 and stream['height']==720,'生成的首帧规格不符。')
            rec=register(dest,rec,render)
        generated[str(i)]={'image':rec}
        if on_asset:on_asset(i,'image',key,rec['sha256'])
        media[i]=dest
        if method=='svd':cuts[i]=dest
    # Long MPS sessions may retain the previous network and decoder buffers.
    # Only recycle a process we started. Verified media stays on disk.
    batch=0
    for i,img in cuts.items():
        s=shots[i]
        key=movie_key(s,render.digest(img))
        dest,rec=cache_file(cache,key,'.mp4',render)
        if not rec:
            check(prior is None,'已确认的视频缓存缺失或被修改，请重新制作样片。')
            update(2,'ComfyUI · 第 %d / %d 镜 · 准备图生视频'%(i+1,len(shots)))
            if batch%2==0:shutdown()
            ensure_server()
            filename=upload(img)
            try:
                graph=movie_graph(s,filename)
                images,rec=execute(graph,FRAME_COUNT,report(i,'SVD XT 图生视频'))
                with tempfile.TemporaryDirectory() as temp:
                    work=Path(temp)
                    for j,frame in enumerate(images):
                        (work/('%03d.png'%j)).write_bytes(output_frame(frame))
                    update(2,'FFmpeg · 第 %d 镜 · 运动补帧与时长编排'%(i+1))
                    interpolate(work,dest,s['seconds'],render)
            finally:
                local=COMFY/'input'/filename
                if not local.is_symlink() and local.is_file() and render.digest(local)==render.digest(img):
                    local.unlink()
            rec.update(model=SVD,bucket=s['bucket'],seed=s['seed'],width=WIDTH,height=HEIGHT,
                       seconds=s['seconds'],interpolation='minterpolate')
            rec=register(dest,rec,render)
            batch+=1
        generated[str(i)]['video']=rec
        if on_asset:on_asset(i,'video',key,rec['sha256'])
        media[i]=dest
    hashes={k:{engine:record['sha256'] for engine,record in row.items()} for k,row in generated.items()}
    if prior is not None:check(prior==hashes,'素材与已审样片不同，需重新审片。')
    render.write(folder/'generation.json',generated)
    return media,generated,hashes

def interpolate(work,dest,seconds,render):
    # Spread diffusion frames over the shot. Only interpolate between real outputs.
    render.ff('-framerate',f'{FRAME_COUNT}/{seconds}','-i',work/'%03d.png','-vf',
        'tpad=stop_duration=1:stop_mode=clone,minterpolate=fps=30:mi_mode=mci:mc_mode=aobmc:me_mode=bidir:vsbmc=1,setsar=1',
        '-frames:v',seconds*30,'-an','-c:v','libx264','-crf','13','-preset','veryfast','-pix_fmt','yuv420p',dest)
    v=render.probe(dest)['streams'][0]
    check(int(v.get('nb_frames',0))==seconds*30 and v['width']==WIDTH and v['height']==HEIGHT,
          'SVD 片段补帧后时长或分辨率不符。')
