"""Build the local handoff reader and check its Markdown sources. Python 3.9+."""
import argparse
from collections import Counter
from html import escape as esc
from pathlib import Path
import re

ROOT = Path(__file__).resolve().parent
ORDER = [
    ('交接与记录', 'README', '新会话入口'), ('', 'log', '开发日志'), ('', 'decisions', '决策记录'),
    ('需求与设计', 'product-spec', '产品规格'), ('', 'workflow', '工作流与返修'),
    ('', 'ui-spec', '界面与交互'), ('', 'prototype/README', '原型交付位置'),
    ('研究与技术', 'baseline', '现有工程'), ('', 'research', '研究计划'),
    ('', 'agent-providers', 'Agent 接入'), ('', 'architecture', '技术架构'), ('', 'data-model', '数据模型'),
    ('执行与验收', 'implementation-plan', '任务原表'), ('', 'acceptance', '验收清单')
]
DOCS = {name+'.md': (ROOT/(name+'.md')).read_text(encoding='utf8') for _, name, _ in ORDER}
STATES = ('待办','进行中','待确认','受阻','完成')


def require(ok, message):
    if not ok:
        raise SystemExit('检查未通过 · '+message)


def rows(source):
    for line in DOCS[source+'.md'].splitlines():
        if line.startswith('|') and line.endswith('|'):
            yield [v.strip() for v in line[1:-1].split('|')]


def check_data():
    tasks = {}
    ids = set()
    for row in rows('implementation-plan'):
        if row[0] in ('ID','---'):
            continue
        require(len(row)==7, str(row))
        key, stage, state, name, deps, result, proof = row
        require(re.fullmatch('[A-Z][0-9]{2}',key) and key not in tasks, '任务编号 '+key)
        require(state in STATES and stage and name and result, '字段缺失或状态未知 '+key)
        require(state=='待办' or proof not in ('-', ''), '缺少依据或原因 '+key)
        tasks[key] = dict(id=key, stage=stage, status=state, name=name,
                          deps=[] if deps=='-' else deps.split(), result=result, proof=proof)
    require(tasks,'任务表为空')
    stack, seen = set(), set()
    def visit(key):
        require(key in tasks,'未知依赖 '+key)
        require(key not in stack, '循环依赖 '+key)
        if key in seen:
            return
        stack.add(key)
        task=tasks[key]
        for dep in task['deps']:
            visit(dep)
        stack.remove(key)
        seen.add(key)
        pending=[d for d in task['deps'] if tasks[d]['status']!='完成']
        task['pending']=pending
        require(not pending or task['status']!='完成','前置尚未完成 '+key)
        task['ready']=not pending and task['status'] in ('待办','进行中')
    for key in tasks:
        visit(key)
    for src, prefix, count in [('ui-spec','U',37), ('acceptance','T',14)]:
        ids.clear()
        for row in rows(src):
            if not re.fullmatch(prefix+'[0-9]{2}',row[0]):
                continue
            require(row[0] not in ids,'重复的记录 '+row[0])
            ids.add(row[0])
            if prefix=='U':
                require(row[-1] in tasks,'未知交互任务 '+row[0])
        require({f'{prefix}{i:02}' for i in range(1,count+1)}<=ids,'缺少基础条目 '+src)
    for key,t in tasks.items():
        for code in re.findall(r'T[0-9]{2}',t['result']):
            require(code in ids,'未知验收项 '+code+' '+key)
    return list(tasks.values())


def slug(name):
    return name[:-3].replace('/','-')


def inline(s, file):
    def tag(m):
        token=m.group()
        if token.startswith('`'):
            return '<code>'+esc(token[1:-1])+'</code>'
        if token.startswith('**'):
            return '<strong>'+esc(token[2:-2])+'</strong>'
        label, link = token[1:-1].split('](',1)
        if not link.startswith(('https://','http://')):
            path = (ROOT/file).parent/link
            require(path.is_file() or path.resolve()==ROOT/'index.html', file+' 内目标不存在 '+link)
            if path.resolve()==(ROOT/'index.html').resolve():
                link='#home'
            elif path.resolve().is_relative_to(ROOT) and str(path.resolve().relative_to(ROOT)) in DOCS:
                link='#'+slug(str(path.resolve().relative_to(ROOT)))
            else:
                link=str(Path(file).parent/link)
        return '<a href="'+esc(link)+'">'+esc(label)+'</a>'
    out, pos=[], 0
    for m in re.finditer(r'`[^`]+`|\*\*[^*]+\*\*|\[[^\]]+\]\([^)]+\)',s):
        out += [esc(s[pos:m.start()]), tag(m)]
        pos=m.end()
    return ''.join(out)+esc(s[pos:])


def render_md(file):
    lines=DOCS[file].splitlines()
    blocks=[]
    i=0
    while i<len(lines):
        s=lines[i]
        i+=1
        if not s:
            continue
        if s.startswith('```'):
            start=i
            while i<len(lines) and not lines[i].startswith('```'):
                i+=1
            require(i<len(lines),'代码块未关闭 '+file)
            blocks.append('<pre>'+esc('\n'.join(lines[start:i]))+'</pre>')
            i+=1
        elif s.startswith('|'):
            data=[s]
            while i<len(lines) and lines[i].startswith('|'):
                data.append(lines[i])
                i+=1
            blocks.append('<div class="scroll"><table>')
            for j,row in enumerate(data):
                if j==1:
                    continue
                cells=row[1:-1].split('|')
                require(len(cells)==len(s[1:-1].split('|')),file+' 表格列数不一致')
                t='th' if j==0 else 'td'
                blocks.append('<tr>'+''.join('<'+t+'>'+inline(c.strip(),file)+'</'+t+'>' for c in cells)+'</tr>')
            blocks.append('</table></div>')
        elif s.startswith('#'):
            n=len(s)-len(s.lstrip('#'))
            blocks.append(f'<h{n}>'+inline(s[n:].strip(),file)+f'</h{n}>')
        elif s.startswith('> '):
            handoff=' id="handoff"' if file=='README.md' and not any('id="handoff"' in b for b in blocks) else ''
            # The copy button reads one blockquote's textContent, including paragraph breaks.
            quote=[s[2:]]
            while i<len(lines) and (lines[i]=='>' or lines[i].startswith('> ')):
                quote.append(lines[i][2:])
                i+=1
            paragraphs='\n'.join(quote).split('\n\n')
            body='\n\n'.join('<p>'+inline(p,file)+'</p>' for p in paragraphs)
            blocks.append('<blockquote'+handoff+'>'+body+'</blockquote>')
        elif s.startswith('- '):
            blocks.append('<p class="bullet">'+inline(s[2:],file)+'</p>')
        else:
            blocks.append('<p>'+inline(s,file)+'</p>')
    return '\n'.join(blocks)


def build(tasks):
    import json
    nav, pages=[], []
    for group,name,label in ORDER:
        page=slug(name+'.md')
        if group:
            nav.append('<div class="group">'+esc(group)+'</div>')
        nav.append(f'<a href="#{page}">{esc(label)}</a>')
        pages.append(f'<article id="{page}" hidden>'+render_md(name+'.md')+'</article>')
    board=(ROOT/'board.template').read_text(encoding='utf8')
    latest=re.search(r'^## (L\d+ · \d{4}-\d{2}-\d{2})',DOCS['log.md'],re.M)
    require(latest,'缺少开发日志编号和日期')
    require(any('<blockquote id="handoff">' in page for page in pages),'缺少新会话提示词')
    for marker in ('<!--NAV-->','<!--PAGES-->','<!--LOG-->','/*TASKS*/'):
        require(board.count(marker)==1,'模板缺失或重复 '+marker)
    return (board.replace('<!--NAV-->', '\n'.join(nav))
            .replace('<!--LOG-->', latest.group(1))
            .replace('<!--PAGES-->', '\n'.join(pages))
            .replace('/*TASKS*/', json.dumps(tasks,ensure_ascii=False).replace('<','\\u003c')))


def main():
    ap=argparse.ArgumentParser(description=__doc__)
    ap.add_argument('--check',action='store_true',help='只校验，不写入文件')
    args=ap.parse_args()
    tasks=check_data()
    result=build(tasks)
    page=ROOT/'index.html'
    if args.check:
        require(page.is_file() and page.read_text(encoding='utf8')==result,'看板未更新，请不带 --check 重新生成。')
    else:
        temp=ROOT/'index.html.tmp'
        temp.write_text(result,encoding='utf8')
        temp.replace(page)
    counts=Counter(t['status'] for t in tasks)
    print('检查通过' if args.check else '已更新 index.html',len(DOCS),'份文档',len(tasks),'项任务')
    print('  '.join(f'{s} {counts[s]}' for s in STATES))
    for t in tasks:
        if t['ready'] or t['status'] in ('受阻','待确认'):
            print(t['id'], '可开始' if t['status']=='待办' else t['status'], t['name'], t['proof'] if t['proof']!='-' else '')


if __name__=='__main__':
    main()
