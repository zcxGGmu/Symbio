"""Exercise the public desk dispatch and the real Codex client without credentials."""
import os
from pathlib import Path
import shutil
import subprocess
import sys
import tempfile
import unittest
from unittest.mock import patch

import desk
import engine
import restore_backup
from ai_providers import codex


class Integration(unittest.TestCase):
    def test_panel_to_history_and_backup(self):
        with tempfile.TemporaryDirectory() as tmp, patch.object(desk, 'DATA', Path(tmp)/'data'), \
             patch.dict(os.environ, CODEX_HOME=tmp), patch.object(engine, '_tickets', {}), \
             patch.object(codex, 'executable', return_value=Path(sys.executable)), \
             patch.object(codex.CodexBackend, 'complete', return_value='合成结果') as complete:
            scope = dict(scene='invest', practice=False)
            start = desk.action(dict(scope, op='aiPanelOpen'))
            d = dict(scope, id=start['id'], rev=start['rev'], text='合成问题',
                     model=start['models'][0], effort='medium')
            p = desk.action(dict(d, op='aiPanelPreview'))
            complete.assert_not_called()
            v = desk.action(dict(d, op='aiPanelSend', ticket=p['ticket']))
            with patch.object(desk.ZONE, 'practice', False, create=True):
                archive = desk.backup()
            out = restore_backup.restore(archive['path'], Path(tmp))
            with patch.object(desk, 'DATA', out):
                self.assertEqual(desk.action(dict(scope, op='aiPanelOpen'))['turns'], v['turns'])
                self.assertFalse(desk.action(dict(scope, practice=True, op='aiPanelOpen'))['history'])

    @unittest.skipUnless(shutil.which('node'), 'Node required for renderer lifecycle tests')
    def test_drafts_and_async_selection(self):
        subprocess.run(['node', '-e', CLIENT], check=True, cwd=Path(__file__).parent, timeout=10)


CLIENT = r"""
const assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs')
const requests=[],prefs=new Map(),tick=()=>new Promise(setImmediate)
const env=vm.createContext({
 localStorage:{getItem:key=>prefs.get(key),setItem:(key,value)=>prefs.set(key,value)},
 document:{createElement(){
   const controls={}
   return {querySelectorAll:()=>[],remove(){this.removed=true},
     querySelector:q=>q==='.cx-sheet'?null:controls[q]??={style:{},focus(){},setAttribute(){}},closest:()=>null}
 }},
 icon:()=>'',html:String,sc:String,toast:()=>{},setTimeout(){},clearTimeout(){},
 ResizeObserver:class {observe(){} disconnect(){}},
 api(op,d,zone){return new Promise((resolve,reject)=>requests.push({op,d,zone,resolve,reject}))}
})
const ui=vm.runInContext(fs.readFileSync('ai_providers/panel.js','utf8')+'\nAiPanel',env)
let el
const mount=p=>ui.mount({scene:'read',practice:p,box:{append:n=>el=n}})
const resolve=(r,id)=>r.resolve({scene:'read',practice:r.zone,id,rev:1,backend:'codex',
   groups:['dsh','codex'].map(id=>({id,models:[{id:id+'-test',efforts:['medium'],effort:'medium'}]})),turns:[],history:[]})
;(async()=>{
 assert.equal(mount(false),true)
 assert.equal(requests[0].d.catalog,true)
 assert.equal(ui.active('read',false),false)
 const old=el
 ui.hide()
 ui.select('read',true,'codex')
 assert.equal(mount(true),true)
 resolve(requests[1],'practice')
 await tick()
 assert.equal(ui.insert('read',false,'foreign'),false)
 assert.equal(ui.insert('read',true,'private-draft'),true)
 resolve(requests[0],'old')
 await tick()
 assert.ok(old.removed)
 assert.equal(el.querySelector('textarea').value,'private-draft')
 assert.ok(ui.hasDraft())
 const composer=el.querySelector('textarea')
 assert.equal(ui.insert('read',true,'private-quote','引用'),true)
 assert.equal(composer.value,'private-draft')
 const send=()=>el.onclick({target:{closest:()=>({dataset:{cx:'send'}})}})
 send()
 send()
 assert.equal(requests.length,3)
 assert.equal(requests[2].d.backend,'codex')
 assert.equal(requests[2].d.text,'private-draft\n\nprivate-quote')
 assert.equal(ui.select('read',true,'dsh'),true)
 assert.equal(el.querySelector('textarea'),composer)
 assert.equal(composer.value,'private-draft')
 assert.equal(ui.hasDraft(),true)
 requests[2].resolve({ticket:'stale',runtime:{model:'codex-test'}})
 await tick()
 assert.equal(ui.select('read',true,'codex'),true)
 assert.equal(el.querySelector('textarea'),composer)
 assert.equal(el.querySelector('textarea').value,'private-draft')
 ui.hide()
 mount(true)
 resolve(requests[3],'practice')
 await tick()
 assert.equal(el.querySelector('textarea').value,'private-draft')
 assert.ok(![...prefs.values()].join('').includes('private-'))
 assert.ok(el.querySelector('.cx-chips').innerHTML.includes('引用'))
 assert.deepEqual(requests.map(x=>x.op),['aiPanelOpen','aiPanelOpen','aiPanelPreview','aiPanelOpen'])
 send()
 const draft=el.querySelector('textarea')
 draft.value='updated'
 draft.oninput()
 requests[4].resolve({ticket:'old draft'})
 await tick()
 assert.equal(requests.length,5)
 send()
 requests[5].resolve({ticket:'direct'})
 await tick()
 assert.equal(requests[6].op,'aiPanelSend')
 assert.equal(requests[6].d.ticket,'direct')
 assert.equal(requests[6].d.text,'updated\n\nprivate-quote')
 assert.equal(requests[6].d.backend,'codex')
 assert.equal(ui.running(),true)
 send()
 assert.equal(requests.length,7)
 requests[6].reject(Error('offline'))
 await tick()
 assert.equal(ui.running(),false)
 assert.equal(el.querySelector('textarea').value,'updated')
 assert.ok(el.querySelector('.cx-chips').innerHTML.includes('引用'))
 assert.equal(el.querySelector('[data-cx="send"]').disabled,false)
 send()
 requests[7].resolve({ticket:'retry'})
 await tick()
 resolve(requests[8],'practice')
 await tick()
 assert.equal(ui.hasDraft(),false)
 assert.equal(el.querySelector('[data-cx="send"]').disabled,true)
})().catch(e=>{console.error(e);process.exitCode=1})
"""
