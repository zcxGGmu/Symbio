"""Recompose a cover set from three approved plates in one unaccepted practice film."""
from datetime import datetime
import hashlib
from pathlib import Path
import shutil
import tempfile

import desk
from desk import check
import studio_cinema as cinema
import studio_content as content
import studio_delivery as delivery
import studio_inputs as inputs
import studio_packaging as packaging
from studio_progress import checkpoint


def validate(p, options):
    content.fields(options, 'bundle shots captions')
    docs = p['documents']
    check(p['practice'] and content.zone() and not p.get('source') and 'film' in docs
          and 'film' not in p['approvals'] and 'demo' in p['approvals'], '请打开尚未验收的独立练习成片。')
    film, demo = docs['film'], docs['demo']
    check(options['bundle']==film['bundle'] and film['inputs']==p['approvals']['demo']['inputs'],
          content.CONFLICT)
    edition = demo.get('visualEdition') or demo.get('recipe',{}).get('edition') or {}
    ids, captions = options['shots'], options['captions']
    check(isinstance(ids,list) and len(ids)==3 and len({desk.ident(s) for s in ids})==3,
          '请选择三个不同的主景。')
    check(isinstance(captions,list) and len(captions)==3, '请填写三条封面文字。')
    for caption in captions:
        check(content.text(caption,18)==caption and len(caption.split())<=3
              and not any(c in caption for c in '\n\r\t'), '封面字限 18 字，最多分三行。')
    keys = {s['id'] for s in docs['script']['shots']}
    result = []
    for s in ids:
        item = edition.get('art',{}).get(s)
        check(s in keys and item and item.get('sha256') and item['sha256']==film.get('plates',{}).get(s,{}).get('sha256'),
              '该主景未用于当前成片。')
        result.append(item)
    return result


def compose(p, options, report, poll, *, edition=None):
    selected = validate(p,options)
    key = p['projectId']
    old = p['documents']['film']
    report('校验原片与三张主景')
    delivery.verify_all(key,old)
    plates = []
    for item in selected:
        poll()
        path = inputs.asset(key,'image',item['token'])
        check(delivery.media.digest(path)==item['sha256'],'主景已变化。')
        plates.append(path)
    parent = delivery.folder(key,old['bundle']).parent
    with tempfile.TemporaryDirectory(dir=parent) as tmp:
        work = Path(tmp)
        report('按主景重新排版宽屏和标准封面')
        if edition and edition[1].get('graphic'):
            import studio_design
            studio_design.covers(work,options['captions'],layouts=edition[1]['lines'])
        else:
            cinema.covers(work,options['captions'],plates)
        poll()
        covers = packaging.verify_covers(options['captions'],work)
        checkpoint(report,'双画幅封面解码',6,6,'张')
        files = {}
        for name in delivery.FILES:
            poll()
            if name not in delivery.COVERS:
                shutil.copyfile(delivery.recorded(key,old,name),work/name)
            files[name] = delivery.media.digest(work/name)
            if name not in delivery.COVERS:
                check(files[name]==old['files'][name],'原片或字幕已变化。')
        new = dict(old, covers=covers, files=files, coverShots=options['shots'])
        if edition:
            product,proof=edition
            new.update(packaging.edition(old['chapters'],product['titles'],product['introductions'],
                                         product['artwork'],work))
            new['mix']=dict(old['mix'],director=dict(old['mix']['director'],packaging=proof))
            if proof.get('graphic'):
                new['coverShots']=[]
        check(any(new[k]!=old[k] for k in ('files','titles','platforms')),'与现有封面和文案相同。')
        del new['bundle']
        new['bundle'] = hashlib.sha256(content.encode(new).encode()).hexdigest()
        dest = delivery.folder(key,new['bundle'])
        with desk.LOCK, content.database(create=True) as db:
            poll()
            state = content.get(db,key,desk.journal())
            check((state['rev'],state['epoch'])==(p['rev'],p['epoch']) and 'film' not in state['approvals'],
                  content.CONFLICT)
            if not dest.exists():
                work.rename(dest)
            delivery.verify_all(key,new)
            content.transition(state,'film',False,datetime.now().astimezone().isoformat(timespec='seconds'))
            db.execute('INSERT INTO revisions VALUES (?,?,?,?,?,?)',
                       (key,state['rev'],content.encode(state),'Edition','film',content.encode(new)))
            return content.view(db,state)
