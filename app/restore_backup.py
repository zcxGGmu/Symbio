"""读取共生 · Symbio 创建的数据备份，按清单验证每一项，只恢复到新建的空目录。"""
import hashlib,json,os,re,sys,zipfile,uuid,shutil
from pathlib import Path
from datetime import datetime
if __name__=='__main__' and sys.flags.isolated:
    sys.path.insert(0,str(Path(__file__).resolve().parent))
import invest_filings,invest_store,boards,native_host,engine,daily,production,knowledge,knowledge_repository,knowledge_assets
import studio_archive
from scenes import SCENES
from books import archive as book_archive
from hub import store as hub_store

CHAT_SCENES='|'.join(map(re.escape,SCENES))
CODEX_CHAT=re.compile(r'会话/('+CHAT_SCENES+r'|knowledge)/codex-([a-f0-9]{16})\.json')
ENTRY=re.compile(r'(?:review/[a-f0-9]{16}\.json|(?:任务|经验|评价|协作计划|工具记录)/[a-f0-9]{16}/[0-9]{6}\.json|会话/(?:'+CHAT_SCENES+r')/[a-f0-9]{16}\.json|导出/[a-z]+/[a-f0-9]{16}-v[1-9][0-9]*\.md)')

def _inventory(pairs):
    entries=dict(pairs)
    if len(entries)!=len(pairs):
        raise ValueError('备份清单有重复项。')
    return entries

def restore(file,output,*,practice=None):
    # Legacy archives may omit the zone. Never infer it from the ZIP or its name.
    if practice is not None and type(practice) is not bool:
        raise ValueError('请核对恢复资料区。')
    folder=output/('已恢复-'+datetime.now().strftime('%Y%m%d-%H%M%S-')+uuid.uuid4().hex[:6])
    with zipfile.ZipFile(file) as archive:
        names=archive.namelist()
        if len(set(names))!=len(names) or '清单.json' not in names:
            raise ValueError('备份目录或清单不正确。')
        # Bound the manifest before decompression, including escaped paths and SHA-256.
        if archive.getinfo('清单.json').file_size>sum(128+12*len(n) for n in names):
            raise ValueError('备份清单过大。')
        entries=json.loads(archive.read('清单.json'),object_pairs_hook=_inventory)
        if not isinstance(entries,dict) or set(entries)!=set(names)-{'清单.json'}:
            raise ValueError('备份文件列表与清单不匹配。')
        for name in entries:
            if name==hub_store.ARCHIVE:
                if practice is None:
                    raise ValueError('备份含个人目标与项目，请指定正式库 --formal 或练习区 --practice。')
                if not 0<archive.getinfo(name).file_size<=hub_store.LIMIT:
                    raise ValueError('中枢备份大小不正确。')
                continue
            if name==studio_archive.ARCHIVE:
                if practice is None:
                    raise ValueError('备份含内容视频工程。请选择对应资料区，正式库用 --formal，练习区用 --practice。')
                if not 0<archive.getinfo(name).file_size<=studio_archive.LIMIT:
                    raise ValueError('内容视频工程备份大小不正确。')
                continue
            if name.startswith('书籍/'):
                if practice is None:
                    raise ValueError('备份含书库，请指定正式库 --formal 或练习区 --practice。')
                if not 0<archive.getinfo(name).file_size<=book_archive.limit(name):
                    raise ValueError('书库备份文件名或大小不正确。')
                continue
            if name==invest_store.ARCHIVE and archive.getinfo(name).file_size<=invest_store.LIMIT:continue
            if invest_filings.FILE.fullmatch(name) and archive.getinfo(name).file_size<=52428800:continue
            rel=Path(name)
            native=native_host.archive_path(rel)
            layout=len(rel.parts)==2 and rel.parts[0]=='布局' and rel.stem in native_host.SCOPES and rel.suffix=='.json'
            repo=knowledge_repository.ARCHIVE.fullmatch(name)
            art=knowledge_assets.ARCHIVE.fullmatch(name)
            limit=knowledge_assets.LIMIT if art and rel.suffix=='.img' else knowledge_repository.LIMIT if repo else 52428800 if knowledge.PAPER.fullmatch(name) else 512000000 if native else 14000000 if name.startswith('会话/') else 2000000
            if re.fullmatch(r'review/knowledge/[a-f0-9]{16}\.json',name):limit=knowledge.MARKDOWN_LIMIT
            if str(rel)!=name or not (ENTRY.fullmatch(name) or CODEX_CHAT.fullmatch(name) or production.DOC.fullmatch(name) or native or layout or daily.archive_path(rel) or knowledge.ARCHIVE.fullmatch(name) or knowledge.PAPER.fullmatch(name) or repo or art) or archive.getinfo(name).file_size>limit:
                raise ValueError('发现不是共生 · Symbio 记录的文件，已停止恢复。')
        members=book_archive.read_members(archive,entries,practice=practice)
        folder.mkdir(mode=0o700,exist_ok=False,parents=True)
        try:
            for name,digest in entries.items():
                if name in members or name==studio_archive.ARCHIVE:continue
                data=archive.read(name)
                if hashlib.sha256(data).hexdigest()!=digest:
                    raise ValueError('文件内容与清单不匹配。')
                if name.startswith(('协作计划/','工具记录/')):
                    run=json.loads(data)
                    if (practice is None or run.get('practice') is not practice or run.get('id')!=name.split('/')[1]
                            or run.get('rev')!=int(Path(name).stem)):
                        raise ValueError('协作或工具记录的版本或资料区不符，请指定对应的 --formal 或 --practice。')
                if name==hub_store.ARCHIVE:
                    hub_store.restore(folder,data,practice)
                    continue
                if name==invest_store.ARCHIVE:
                    invest_store.restore(folder,data,practice=practice)
                    continue
                if knowledge_assets.ARCHIVE.fullmatch(name) and name.endswith('.img'):knowledge_assets.verify(data,Path(name).stem)
                if knowledge_repository.ARCHIVE.fullmatch(name):knowledge_repository.verify(data,Path(name).stem)
                if invest_filings.FILE.fullmatch(name) and (not data.startswith(b'%PDF-') or digest!=Path(name).stem):
                    raise ValueError('投资原件与指纹不一致。')
                if knowledge.PAPER.fullmatch(name):
                    import knowledge_pdf
                    knowledge_pdf.verify(data,Path(name).stem)
                if name.endswith('.json'):
                    obj=json.loads(data)
                    if name.startswith('创作/'):
                        production.validate(obj,Path(name).stem)
                    elif name=='review/daily/keywords.json':
                        if not isinstance(obj,dict):
                            raise ValueError('日报关键词设置无效。')
                        daily.topics.rule(obj)
                    elif name=='review/daily/sources.json':
                        daily.sources.normalized(obj)
                    elif name.startswith('review/daily/'):
                        parts=Path(name).parts
                        daily.validate(obj, '-'.join(parts[2:5]),parts[5] if len(parts)==7 else '')
                    elif knowledge_assets.ARCHIVE.fullmatch(name):
                        knowledge_assets.validate(obj,Path(name).stem)
                    elif name.startswith('review/knowledge/'):
                        knowledge.validate(obj,Path(name).stem)
                        if len(data)>2000000 and not obj.get('markdown'):
                            raise ValueError('知识记录过大，已停止恢复。')
                    elif name.startswith('review/'):
                        import review
                        review.validate(obj, Path(name).stem)
                    elif name.startswith('布局/'):
                        if boards.validate(obj)['scene']!=Path(name).stem:raise ValueError('布局场景不正确。')
                    elif name.startswith('原生会话/'):
                        if not isinstance(obj,dict):raise ValueError('DSH 登记信息格式错误。')
                    elif name.startswith('会话/'):
                        codex=CODEX_CHAT.fullmatch(name)
                        if codex:
                            if (not isinstance(obj,dict) or obj.get('backend')!='codex' or
                                    obj.get('scene')!=codex[1] or obj.get('id')!=codex[2] or
                                    type(obj.get('practice')) is not bool or not isinstance(obj.get('turns'),list)
                                    or obj.get('native') is not None):
                                raise ValueError('Codex 会话绑定信息不正确。')
                        elif (not isinstance(obj,dict) or obj.get('backend')=='codex' or obj.get('id')!=Path(name).stem
                              or obj.get('scene')!=Path(name).parent.name or not isinstance(obj.get('turns'),list)):
                            raise ValueError('会话绑定信息不正确。')
                    elif obj['id']!=Path(name).parent.name or obj['rev']!=int(Path(name).stem):
                        raise ValueError('记录编号或版本错误。')
                p=folder/name
                p.parent.mkdir(parents=True,exist_ok=True)
                with p.open('xb') as out:out.write(data)
            invest_filings.verify_attachments(folder,entries)
            book_archive.restore(folder,members,practice=practice)
            # Imported projects refer to the original archived task versions.
            studio_archive.restore(folder,archive,entries,practice=practice)
        except Exception:
            # Only discard this run's newly created, incomplete staging area.
            shutil.rmtree(folder)
            raise
    return folder

def main(argv):
    import argparse
    parser=argparse.ArgumentParser(description=__doc__,allow_abbrev=False)
    zone=parser.add_mutually_exclusive_group()
    zone.add_argument('--formal',dest='practice',action='store_const',const=False,help='按正式库核对备份')
    zone.add_argument('--practice',dest='practice',action='store_const',const=True,help='按练习区核对备份')
    parser.add_argument('file',type=Path,help='本地资料备份 ZIP 路径')
    args=parser.parse_args(argv)
    try:
        saved=restore(args.file,engine.STORAGE/'本地备份',practice=args.practice)
        print('已核对并另存到',saved)
        if args.practice is None:
            print('未指定目标资料区，未核对投资研究的资料区归属。请核实后再使用副本。')
    except (OSError,KeyError,TypeError,ValueError,zipfile.BadZipFile) as e:
        raise SystemExit('未完成恢复。请核对压缩包，原资料未修改。'+str(e))

if __name__=='__main__':
    os.umask(0o077)
    main(sys.argv[1:])
