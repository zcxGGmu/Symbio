"""Run from app/ as python3 -B test_knowledge_index_scenarios.py.
Use temporary records, separate processes and the three shipped manuals.
Pass --no-vectors to exercise the local lexical fallback.
"""
from contextlib import ExitStack
import argparse
import json
import os
from pathlib import Path
import subprocess
import sys
from tempfile import TemporaryDirectory
from time import perf_counter
from unittest.mock import patch

SCRIPT=Path(__file__).resolve()
FIXTURES=SCRIPT.parent.parent
BOOKS={
    '手册':'USER_GUIDE.md',
    '指南':'docs/review-study/knowledge-guide.md',
    '实操':'docs/review-study/knowledge-playbook.md',
}
GIT=('仓库的源码 ZIP 是否包含 Git 历史和 Git LFS 大文件？','手册','没有 Git 历史、其他分支或发行附件')
VIDEO=('本机自动转写需要 FFmpeg、ffprobe 和什么 Apple 芯片环境？','手册','视频需要 FFmpeg')
DRAFT=('收到新版时怎样找回草稿？核订报告为什么只读可复制？','指南','原稿只读可复制')
TAIL=('客户端内置的 WebKit 在本机保存什么？','手册','WebKit 在本机保存界面状态')
NEGATIVE=('Where do narwhals hunt squid under Arctic glaciers?',None,None)
NEW=('什么压缩包要登记 OrcaLedger 交接簿？','手册','登记 OrcaLedger 交接簿')
NEW_TEXT='- **归档演练**　仓库压缩包要登记 OrcaLedger 交接簿，填写接收日期与文件名。'
URL='https://example.org/handbook'
PHASES=('seed','restart','after-update')


def emit(**values):
    print(json.dumps(values,ensure_ascii=False),flush=True)


def run(phase,store,lib):
    if phase=='seed':
        for title,path in BOOKS.items():
            text=(FIXTURES/path).read_text('utf-8').strip()
            store.call('Add',subject='手册实测',title=title,body=text,coverage='本人提供全文',
                       **({'url':URL} if title=='手册' else {}))
    current={}
    def reload_rows():
        current.clear()
        for brief in store.call('List')['rows']:
            doc=store.call('Read',id=brief['id'])
            current[brief['title']]=(doc,lib.version(doc)['body'])
        assert set(current)==set(BOOKS),list(current)
    reload_rows()
    emit(phase=phase,pid=os.getpid(),chars={k:len(v[1]) for k,v in current.items()})
    for _,title,needle in ((GIT,VIDEO,DRAFT) if phase!='after-update' else (NEW,VIDEO,DRAFT)):
        body=current[title][1]
        assert body.count(needle)==1 and 8000<body.index(needle)<len(body)-8000-len(needle)
    assert current['手册'][1].index(TAIL[2])>len(current['手册'][1])-8000
    def search(tag,target,mode='middle'):
        query,title,needle=target
        t=perf_counter()
        res=store.call('Semantic',query=query)
        ms=round((perf_counter()-t)*1000,1)
        rows=res['rows']
        match=None
        examples=[]
        for rank,row in enumerate(rows,1):
            doc,body=current[row['title']]
            assert (row['id'],row['version'])==(doc['id'],doc['version']),row
            assert not doc.get('pending'),row
            for i,p in enumerate([row]+list(row.get('passages') or [])):
                quote=p['quote']
                offset=p['offset']
                assert quote and offset>=0 and body[offset:offset+len(quote)]==quote,(tag,offset,quote[:60])
                if not i:
                    examples.append((row['title'],offset,quote[:30]))
                if row['title']==title and needle in quote and match is None:
                    match=dict(rank=rank,position='primary' if i==0 else 'passages[%d]'%(i-1),
                               offset=offset,needleAt=offset+quote.index(needle),version=row['version'])
        emit(tag=tag,ms=ms,scanned=res['scanned'],index=res.get('index'),long=res.get('long'),
             compared=res.get('compared'),bad=res.get('bad'),results=len(rows),match=match,
             **({'actual':examples} if not match and rows else {}))
        assert not res.get('bad'),tag
        if mode=='negative':
            assert not rows and not res.get('hidden'),tag
        elif mode=='pending':
            assert all(row['title']!=title for row in rows),tag
        elif mode=='expired':
            assert match is None and needle not in current[title][1],tag
        else:
            assert match and match['rank']==1 and match['position']=='primary',(tag,query,match,examples)
        if tag=='changed-v2':
            assert res['index']['created']<=2, res['index']
        elif tag.startswith(('warm','restart')):
            assert res['index']['created']==0,res['index']
        return match

    if phase=='seed':
        cold=search('cold-middle',GIT)
        assert search('warm-middle',GIT)==cold
        search('middle-video',VIDEO)
        search('middle-draft',DRAFT)
        search('tail-control',TAIL,'tail')
        search('negative',NEGATIVE,'negative')
    elif phase=='restart':
        assert current['手册'][0]['version']==1
        search('restart-middle',GIT)
        search('restart-warm',GIT)
        # Simulated editor's correction to a single paragraph only.
        doc,body=current['手册']
        old_line=next(line for line in body.splitlines() if GIT[2] in line)
        changed=body.replace(old_line,NEW_TEXT)
        revised=store.call('Add',title='手册',url=URL,body=changed,coverage='本人提供全文')
        assert (revised['id'],revised['version'],revised['pending'])==(doc['id'],1,2)
        reload_rows()
        search('pending-hide-v1',GIT,'pending')
        search('pending-hide-v2',NEW,'pending')
        saved=store.update(revised,use=2)
        assert saved['version']==2 and not saved.get('pending')
        reload_rows()
        search('changed-v2',NEW)
        search('v1-removed',GIT,'expired')
    else:
        assert current['手册'][0]['version']==2
        search('restart-v2',NEW)
        search('restart-no-stale',GIT,'expired')
        search('restart-negative',NEGATIVE,'negative')


def worker(args):
    sys.path.insert(0,str(Path.cwd().resolve()))
    root=Path(os.environ['SYMBIO_BENCH_TEMP']).resolve()
    assert root==Path.home().resolve() and root.name.startswith('ksbench-') and (root/'marker').is_file()
    with ExitStack() as s:
        s.enter_context(patch('socket.socket.connect',side_effect=AssertionError('network forbidden')))
        import desk,engine,knowledge,knowledge_vectors
        from test_knowledge import Store
        store=Store()
        store.setUp()
        s.callback(store.doCleanups)
        s.enter_context(patch.object(desk,'DATA',root/'data'))
        s.enter_context(patch.object(engine,'generate',side_effect=AssertionError('no external models')))
        if args.no_vectors:
            s.enter_context(patch.object(knowledge_vectors,'encode',side_effect=lambda texts:[None]*len(texts)))
        run(args.phase,store,knowledge)


def main():
    p=argparse.ArgumentParser(description=__doc__)
    p.add_argument('--no-vectors',action='store_true')
    p.add_argument('--phase',choices=PHASES,help=argparse.SUPPRESS)
    args=p.parse_args()
    assert (Path.cwd()/'knowledge_semantic.py').is_file(),'Run from the app/ directory of an isolated archive'
    if args.phase:
        worker(args)
        return
    with TemporaryDirectory(prefix='ksbench-',dir='/tmp') as tmp:
        (Path(tmp)/'marker').touch()
        env=dict(PATH=os.environ['PATH'],HOME=tmp,TMPDIR=tmp,SYMBIO_BENCH_TEMP=tmp,
                 LANG='en_US.UTF-8',PYTHONNOUSERSITE='1',PYTHONDONTWRITEBYTECODE='1')
        emit(cwd=str(Path.cwd()),vectors=not args.no_vectors,
             queries=[x[0] for x in (GIT,VIDEO,DRAFT,TAIL,NEGATIVE,NEW)])
        for phase in PHASES:
            subprocess.run([sys.executable,'-B',str(SCRIPT),*sys.argv[1:],'--phase',phase],check=True,env=env)
        emit(status='OK')


if __name__=='__main__':
    main()
