"""Read bounded director notes. Use only the preset, offline still graph."""
import re
import tempfile
from pathlib import Path

from desk import check
import studio_comfy as local
import studio_inputs as inputs
import studio_render as media

KINDS=('场景','路径','分叉','三点','范围','脉冲','刻度','对照')


def instructions(shot):
    tokens={}
    for item in re.split('[；;\n]',shot['visual']):
        match=re.fullmatch(r'\s*(画型|屏幕字|标注|性质|生成|依据)\s*[:：]\s*(.+)',item)
        if match:
            tokens[match[1]]=match[2].strip()
    kind=tokens.get('画型','')
    if kind not in KINDS:
        kind='场景' if tokens.get('生成') else '刻度'
    nature=tokens.get('性质','')
    if nature not in ('假设推演','原理示意','情景示意','生活类比'):
        nature='情景示意' if kind=='场景' else '原理示意'
    return dict(kind=kind,labels=[s.strip()[:16] for s in tokens.get('标注','').split('|') if s.strip()][:3],
                title=(tokens.get('屏幕字') or shot['chapter'])[:24],nature=nature,
                credit=tokens.get('依据','')[:20],prompt=tokens.get('生成','')[:500])


def image_request(shot):
    prompt=instructions(shot)['prompt']
    check(prompt,'该场景缺少生成提示，请补充分镜或指定图片。')
    return dict(prompt=prompt,seed=int(local.signature([shot['id'],prompt])[:8],16))


def create(shot,home,report,poll,prior=None):
    data=image_request(shot)
    cache=inputs.directory(home,'插画')
    dest,record=local.cache_file(cache,local.image_key(data),'.png',media)
    if prior:
        check(record and record['sha256']==prior,'已确认的插画已变化，请重新制作样片。')
    if not record:
        poll()
        report('正在启动本机 SDXL · '+shot['chapter'])
        local.ensure_server()
        def progress(key,seconds):
            poll()
            report('本机 SDXL · '+shot['chapter']+' · %d 秒'%seconds)
        images,record=local.execute(local.image_graph(data),1,progress)
        poll()
        with tempfile.TemporaryDirectory(dir=cache) as tmp:
            path=Path(tmp)/'frame.png'
            path.write_bytes(local.output_frame(images[0]))
            stream=media.probe(path)['streams'][0]
            check((stream['width'],stream['height'])==(1280,720),'本机生成画幅错误。')
            path.replace(dest)
        local.register(dest,dict(model=local.SDXL,seed=data['seed']),media)
    return dest
