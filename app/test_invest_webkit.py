"""Manual macOS INV-79 test. Only the investment Shadow DOM, no shell, network or app."""
import json
import os
from pathlib import Path
import subprocess
import tempfile
from unittest.mock import patch

import desk
import restore_backup
from ai_mock import mock_text
from test_invest_ai import answer
from test_invest_payload import SCRIPTS, web_checks
from test_invest_reports import ReportFixture

APP = Path(__file__).resolve().parent
ALLOWED = {'investStore', 'investStatements', 'investWire', 'investAlerts', 'investDiscover', 'investRunList', 'investReportList', 'investReportRead',
           'investReportCompare', 'investStepPreview', 'investStepGenerate', 'investRunRead'}

HEAD = """<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy"
 content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline'">
<style>body{margin:0}#investment{height:100vh;display:block}#investment[hidden]{display:none}</style>
</head><body><section id="investment"></section><div hidden id="studio"></div>
<script>
const send=data=>window.webkit.messageHandlers.study.postMessage(data)
const fail=reason=>send({error:String(reason)})
window.onerror=message=>fail(message)
window.onunhandledrejection=e=>fail(e.reason)
const $=id=>document.getElementById(id)
const html=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('"','&quot;')
const practice=false,scene='invest',S={available:true,scenes:{invest:{name:'投资'}},tasks:[]}
const localStorage={getItem(){return null},setItem(){}}
function home(){Invest.route('home');if(Invest.active())Invest.open()}
const api=(op,body={},zone=practice)=>send({op,body,zone})
const toast=()=>{}
window.setInterval=()=>0
</script>"""

FLOW = """
const root=$('investment').shadowRoot,q=s=>root.querySelector(s)
const btn=(act,v)=>'[data-i="'+act+'"]'+(v?'[data-v="'+v+'"]':'')
const wait=async selector=>{
  for(let n=0;n<150;n++){
    const element=q(selector)
    if(element)return element
    await new Promise(done=>setTimeout(done,25))
  }
  throw Error('missing '+selector)
}
const click=async (act,v)=>(await wait(btn(act,v))).click()
const check=(ok,label)=>{if(!ok)throw Error(label)}
async function walk(){
  home()
  await wait('#mistQuestion')
  const host=$('investment')
  check(root.querySelectorAll('.mist-pages [data-i="page"]').length===7,'available pages')
  for(const theme of ['黑金','冰蓝','雾紫深色','雾紫浅色']){
    await click('layoutMenu')
    await click('theme',theme)
    for(const layout of ['三栏盘口','专注布局']){
      await click('layoutMenu')
      await click('layout',layout)
      for(const name of ['盯盘','研究','资讯','量化','组合','简报','AI 投研']){
        await click('page',name)
        check(q('.mist-pages .on').dataset.v===name&&host.dataset.theme===theme,'page '+name+' '+theme)
        if(name==='盯盘'){
          check(q('.desk').classList.contains('triple')===(layout==='三栏盘口'),'layout')
          const style=getComputedStyle(host),colors=['--up','--down'].map(k=>style.getPropertyValue(k))
          host.dataset.ui='classic'
          check(colors[0]!==colors[1]&&colors.every((v,i)=>v===style.getPropertyValue(['--up','--down'][i])),'sign colors')
          host.dataset.ui='lanhuan'
        }
      }
    }
  }
  const box=await wait('#mistQuestion')
  box.focus()
  box.value='请核对目前的变化和反向证据'
  box.dispatchEvent(new Event('input'))
  box.setSelectionRange(2,7,'backward')
  host.dataset.ui='classic'
  host.dataset.ui='lanhuan'
  check(root.activeElement===box&&box.selectionDirection==='backward','keep editor')
  check(Invest.closeState()==='draft','draft')
  Invest.components()
  check(!q('#mistQuestion'),'unmount')
  Invest.back()
  const back=await wait('#mistQuestion')
  check(back.selectionStart===2&&back.selectionEnd===7&&back.selectionDirection==='backward'&&back.value===box.value,'selection')
  back.value=''
  back.dispatchEvent(new Event('input'))
  check(Invest.closeState()==='ready','cleared')
  await click('page','简报')
  await click('briefStudy')
  const plan=await wait('#mistPlan')
  check(plan.value&&q('dialog').textContent.includes('来自今日发现'),'source')
  await click('aiPanel','authorize')
  await wait(btn('aiSend'))
  await send({check:'preview'})
  await click('aiSend')
  check(Invest.closeState()==='busy','running')
  await wait('.mist-thread')
  check(q('.mist-thread').textContent.includes('测试判断'),'answer')
  await send({check:'answer'})
  await click('aiRuns')
  await click('aiPanel','reports')
  await click('aiPanel',newEdition)
  await wait('.vol-scroll')
  await click('aiBookCompare')
  await wait('.delta-tabs')
  check(q('main').textContent.includes('18.40'),'edition diff')
  await click('aiBookBack')
  await click('aiBookChapter','4')
  Invest.components()
  Invest.back()
  check(q('#volSelect').value==='4','chapter')
  await click('aiBookChapter','11')
  await click('aiBookRef','S1')
  const proof=await wait('.vol-proof')
  check(proof.textContent.includes('18.40')&&proof.textContent.includes('第 2 页'),'supplement')
  await click('close')
  await click('aiBookList')
  await wait('dialog[open] .mist-modes')
  await click('aiPanel',oldEdition)
  await wait('.vol-scroll')
  await click('aiBookChapter','11')
  check(!q('.vol-scroll').textContent.includes('18.40'),'superseded edition')
  await click('aiBookRef','C3')
  check((await wait('.vol-proof')).textContent.includes('52.16%'),'ratio')
  await click('aiPanel','ref:T7')
  check(q('.vol-proof').textContent.includes('第 86 页'),'original')
  await send({check:'done'})
}
walk().catch(fail)
"""


def page(old, new):
    web_checks()
    scripts = [(APP / name).read_text().replace('<link rel="stylesheet" href="/invest.css">', '')
               for name in SCRIPTS]
    style = json.dumps((APP / 'invest.css').read_text())
    end = (f"const oldEdition={json.dumps(old)},newEdition={json.dumps(new)};"
           f"const css=document.createElement('style');css.textContent={style};"
           "$('investment').shadowRoot.prepend(css);")
    tokens = ''.join((APP / name).read_text() for name in ('appearance.css', 'lanhuan.css'))
    head = HEAD.replace('<html>', '<html data-ui="lanhuan">').replace('id="investment"', 'id="investment" data-ui="lanhuan"')
    return head.replace('</style>', tokens + '</style>') + ''.join('<script>' + s + '</script>' for s in scripts + [end + FLOW]) + '</body></html>'


def drive(exe, path, send):
    checks, calls, discoveries = [], [], set()
    with subprocess.Popen([exe, path], stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True,
                          env=dict(PATH=os.defpath, HOME=str(path.parent), TMPDIR=str(path.parent))) as child:
        try:
            for line in child.stdout:
                msg = json.loads(line)
                if 'error' in msg:
                    raise AssertionError((msg['error'], calls))
                if 'check' in msg:
                    checks.append(msg['check'])
                    if msg['check'] == 'preview':
                        send.assert_not_called()
                    else:
                        send.assert_called_once()
                    reply = {'done': True} if msg['check'] == 'done' else {'data': True}
                else:
                    op = msg['op']
                    if msg['zone'] is not False or op not in ALLOWED:
                        raise AssertionError(('unexpected operation', op))
                    if op == 'investStepPreview':
                        body = msg['body']
                        if (body['code'], body['question']) not in discoveries:
                            raise AssertionError('The preview did not retain the discovery')
                        send.return_value = answer(body['items'][0]['id'])
                    calls.append(op)
                    reply = {'data': desk.action(dict(msg['body'], op=op, practice=False))}
                    if op == 'investDiscover':
                        discoveries.update((x['code'], x['question']) for x in reply['data']['items'])
                child.stdin.write(json.dumps(reply, allow_nan=False) + '\n')
                child.stdin.flush()
            if child.wait(timeout=5) or checks != ['preview', 'answer', 'done']:
                raise AssertionError((child.returncode, checks, calls))
        finally:
            if child.poll() is None:
                child.kill()
    print('WebKit OK', checks, calls)


def main():
    with tempfile.TemporaryDirectory() as temp:
        exe = Path(temp) / 'study'
        subprocess.run(['/usr/bin/clang', '-fobjc-arc', '-framework', 'Cocoa', '-framework', 'WebKit',
                        APP / 'test_invest_webkit.m', '-o', exe], check=True)
        fixture = ReportFixture()
        try:
            fixture.setUp()
            v1, v2, *_ = fixture.update()
            copy = restore_backup.restore(desk.backup()['path'], fixture.base / 'copies', practice=False)
            path = Path(temp) / 'test.html'
            path.write_text(page(v1['report']['id'], v2['report']['id']))
            with patch.object(desk, 'DATA', copy), mock_text(answer()) as send:
                drive(exe, path, send)
                fixture.assertEqual(len(fixture.research()['history']), 2)
                fixture.assertEqual(len(fixture.report('List')['items']), 2)
            fixture.assertEqual(len(fixture.research()['history']), 1)
        finally:
            fixture.doCleanups()


if __name__ == '__main__':
    main()
