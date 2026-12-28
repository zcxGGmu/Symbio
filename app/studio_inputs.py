"""Explicit project-only inputs. A browser can send bytes, never local paths."""
import base64
import binascii
import json
from pathlib import Path
import tempfile

import desk
from desk import check, ident, uid
import studio_content as content
import studio_render as media

AUDIO = ('wav','mp3','m4a','flac')
LIMIT = 256*1024**2


def root(key):
    home = desk.root()
    path = home/'内容视频'/'制作'/ident(key)
    check(not home.is_symlink() and path.resolve() == home.resolve()/'内容视频'/'制作'/key,
          '制作目录异常。')
    return path


def directory(home, name):
    folder = home/name
    check(not folder.is_symlink(), '缓存目录异常。')
    folder.mkdir(parents=True,mode=0o700,exist_ok=True)
    return folder


def save(path, obj):
    with tempfile.NamedTemporaryFile(dir=path.parent, delete=False) as temp:
        temp.write(content.encode(obj).encode('utf8'))
    Path(temp.name).replace(path)


def read(path):
    check(not path.is_symlink() and path.is_file(), '找不到此版本的制作资料，请重新选择。')
    return json.loads(path.read_bytes())


def library():
    """Only tracks deliberately placed in this zone's approved library are eligible."""
    folder = desk.root()/'内容视频'/'已授权配乐'
    check(folder.resolve() == desk.root().resolve()/'内容视频'/'已授权配乐', '配乐库路径异常。')
    if not folder.is_dir():
        return {}
    return {path.stem:path for path in sorted(folder.iterdir())
            if not path.is_symlink() and path.is_file() and path.suffix[1:] in AUDIO
            and len(path.stem)<=80 and path.stat().st_size<=LIMIT}


def upload(state, d):
    check('selection' in state['refs'] and 'demo' not in state['approvals'] and d['rights'] is True,
          '请保存样片选段并核对素材授权。')
    slot = d['slot']
    picture = slot == 'image'
    check(slot in ('voice','music','image') and d['ext'] in (('jpg','png') if picture else AUDIO),
          '请使用 JPEG、PNG 或支持的音轨格式。')
    size = content.integer(d['size'],1,32*1024**2 if picture else LIMIT)
    offset = content.integer(d['offset'],0,size-1)
    token = uid() if offset==0 and d['upload']=='' else ident(d['upload'])
    folder = directory(root(state['projectId']), '导入')
    path = folder/(token+'.part')
    info = folder/(token+'.json')
    props = dict(slot=slot, size=size, ext=d['ext'], rev=state['rev'])
    check(not path.is_symlink() and not info.is_symlink(), '素材暂存路径异常。')
    if offset:
        check(read(info)==props and path.is_file() and path.stat().st_size==offset, '请重新导入完整素材。')
    else:
        check(not path.exists() and not info.exists(), '导入已开始，请勿重复提交。')
    try:
        block = base64.b64decode(content.text(d['data'],410000), validate=True)
    except (binascii.Error, ValueError):
        raise ValueError('素材分块不完整。') from None
    check(0<len(block)<=300000 and offset+len(block)<=size, '素材分块大小不符。')
    if not offset:
        save(info,props)
    with path.open('ab' if offset else 'xb') as stream:
        stream.write(block)
    result = dict(upload=token,offset=offset+len(block))
    if result['offset']==size:
        target = folder/(token+'.'+d['ext'])
        path.replace(target)
        try:
            streams = media.probe(target)['streams']
            check(any(x.get('codec_type')==('video' if picture else 'audio') for x in streams),
                  '素材中没有对应的画面或声音。')
            save(info,dict(props,sha256=media.digest(target)))
        except Exception:
            target.unlink(missing_ok=True)
            info.unlink(missing_ok=True)
            raise
    return result


def asset(key, slot, token):
    folder = root(key)/'导入'
    check(not folder.is_symlink(), '导入目录异常。')
    info = read(folder/(ident(token)+'.json'))
    check(info['slot']==slot and info.get('sha256') and info['ext'] in AUDIO+('jpg','png'), '请核对素材用途。')
    path = folder/(token+'.'+info['ext'])
    check(not path.is_symlink() and path.is_file() and media.digest(path)==info['sha256'],
          '导入素材已改变或缺失。请重新导入。')
    return path


def music(project, selection):
    if not selection:
        return None
    if selection.startswith('track:'):
        path = library().get(selection[6:])
        check(path, '已选配乐不在本区授权库中。')
        return path
    return asset(project['projectId'],'music',selection)
