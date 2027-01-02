"""Extract bounded, traceable text from bytes selected in the desktop file panel."""
import csv
from datetime import datetime
import hashlib
import io
import json
from pathlib import PurePosixPath
import re
from xml.etree import ElementTree as ET
from zipfile import ZipFile, BadZipFile

from desk import check, clean

LIMIT = 8*1024*1024
TYPES = ('.md','.txt','.csv','.tsv','.docx','.xlsx','.pdf')


def preview(args):
    name=clean(args['name'],240)
    path=PurePosixPath(name)
    size=args['size']
    digest=args['digest']
    query=clean(args.get('query',''),80)
    check(path.name==name and path.suffix.lower() in TYPES and not re.search(r'[\\:\x00-\x1f]',name),
          '请选择 TXT、MD、CSV、TSV、DOCX、XLSX 或 PDF 文件。')
    check(type(size) is int and 0<size<=LIMIT and re.fullmatch('[0-9a-f]{64}',digest),
          '文件为空或超过 8 MiB，请选择较小的文件。')
    return dict(name=name,size=size,digest=digest,query=query),'\n'.join([
        name+'　·　'+str(size)+' 字节', '定位「'+query+'」' if query else '从开头提取文字',
        'SHA-256　'+digest])


def xml(archive,name):
    info=archive.getinfo(name)
    check(info.file_size<=5*1024*1024 and not info.flag_bits&1,'文档内部文件过大或已加密。')
    data=archive.read(info)
    check(not re.search(br'<!\s*(?:DOCTYPE|ENTITY)|\x00',data,re.I),'不支持带外部声明的文档。')
    return ET.fromstring(data.decode('utf-8-sig'))


def words(node):
    return ''.join(x.text or '' for x in node.iter() if x.tag.split('}')[-1]=='t')


def hidden_columns(sheet):
    # Use a difference array so overlapping ranges have bounded cost.
    ranges=[0]*16386
    for col in sheet.iterfind('.//{*}cols/{*}col'):
        if col.get('hidden') in ('true','1'):
            lo,hi=int(col.get('min','')),int(col.get('max',''))
            check(1<=lo<=hi<=16384,'工作表隐藏列范围无效。')
            ranges[lo]+=1
            ranges[hi+1]-=1
    for n in range(1,len(ranges)):
        ranges[n]+=ranges[n-1]
    return ranges


def office(raw,suffix):
    with ZipFile(io.BytesIO(raw)) as z:
        check(len(z.filelist)<=2000 and sum(e.file_size for e in z.filelist)<=32*1024*1024,
              '文档内容超出解析上限。')
        if suffix=='.docx':
            for n,p in enumerate(xml(z,'word/document.xml').iterfind('.//{*}p'),1):
                yield '段落 '+str(n),words(p)
            return
        strings=[]
        if 'xl/sharedStrings.xml' in z.namelist():
            strings=[words(s) for s in xml(z,'xl/sharedStrings.xml').findall('{*}si')]
        tabs=xml(z,'xl/workbook.xml').findall('.//{*}sheet')
        links={r.get('Id'):r.get('Target','').removeprefix('/xl/') for r in xml(z,'xl/_rels/workbook.xml.rels')}
        for tab in tabs:
            if tab.get('state','visible')!='visible':
                continue
            dest=links.get(next((v for k,v in tab.attrib.items() if k.endswith('}id')),None),'')
            if not re.fullmatch(r'worksheets/sheet[0-9]+\.xml',dest):
                continue
            sheet=xml(z,'xl/'+dest)
            hidden=hidden_columns(sheet)
            for row in sheet.iterfind('.//{*}row'):
                if row.get('hidden') in ('1','true'):
                    continue
                cells=[]
                for cell in row.findall('{*}c'):
                    address=re.fullmatch(r'([A-Z]{1,3})([1-9][0-9]{0,6})',cell.get('r',''))
                    if not address or address[2]!=row.get('r') or int(address[2])>1048576:
                        continue
                    col=0
                    for letter in address[1]:
                        col=col*26+ord(letter)-64
                    if col>16384 or hidden[col]:
                        continue
                    kind=cell.get('t')
                    value=cell.findtext('{*}v','')
                    if kind=='s':
                        check(value.isdecimal() and int(value)<len(strings),'工作表文本编号无效。')
                        value=strings[int(value)]
                    elif kind=='inlineStr':
                        value=words(cell)
                    if value:
                        cells.append(cell.get('r','')+' '+value[:300])
                    if len(cells)>=32:
                        break
                yield tab.get('name','工作表')+' · 行 '+row.get('r',''), ' | '.join(cells)


def records(raw,suffix):
    if suffix in ('.docx','.xlsx'):
        yield from office(raw,suffix)
    elif suffix=='.pdf':
        import knowledge_pdf
        for n,p in enumerate(json.loads(knowledge_pdf.process(raw))['pages'],1):
            for line in p['lines']:
                yield '第 '+str(n)+' 页',line[0]
    else:
        try:
            body=raw.decode('utf-8-sig')
        except UnicodeDecodeError:
            body=raw.decode('gb18030')
        check('\x00' not in body,'请选择纯文本或支持的文件格式。')
        if suffix in ('.csv','.tsv'):
            for n,row in enumerate(csv.reader(io.StringIO(body),delimiter=',' if suffix=='.csv' else '\t'),1):
                yield '记录 '+str(n),' | '.join(v[:300] for v in row[:32])
        else:
            for n,line in enumerate(io.StringIO(body),1):
                yield '行 '+str(n),line


def extract(args,raw,cancel):
    check(isinstance(raw,bytes) and len(raw)==args['size'] and hashlib.sha256(raw).hexdigest()==args['digest'],
          '文件内容变化，请重新选择并预览。')
    name=args['name']
    query=args['query'].casefold()
    rows=[]
    try:
        for i,(where,body) in enumerate(records(raw,PurePosixPath(name).suffix.lower())):
            check(not cancel.is_set(),'已取消。')
            check(i<100000,'已检查前十万条记录，请缩小文件范围。')
            body=' '.join(body.split())
            pos=body.casefold().find(query)
            if not body or pos<0:
                continue
            start=max(0,pos-80)
            part=('…' if start else '')+body[start:start+260]+('…' if len(body)>start+260 else '')
            rows.append(where+'　'+part)
            if len(rows)==6:
                break
    except (BadZipFile,KeyError,RuntimeError,ET.ParseError,csv.Error,IndexError,UnicodeError,OverflowError):
        raise ValueError('无法读取此文件，请检查格式、编码或加密状态。') from None
    check(rows,'没有找到可摘录的文字，请调整关键词或选择其他文件。')
    return dict(kind='file',title=name,text='\n'.join(rows),locator=name+' · SHA-256 '+args['digest'],
                checked=datetime.now().astimezone().isoformat(timespec='seconds'))
