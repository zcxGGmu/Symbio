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
     querySelector:q=>controls[q]??={style:{},focus(){}},closest:()=>null}
 }},
 icon:()=>'',html:String,sc:String,toast:()=>{},
 api(op,d,zone){return new Promise(resolve=>requests.push({op,d,zone,resolve}))}
})
const ui=vm.runInContext(fs.readFileSync('ai_providers/panel.js','utf8')+'\nAiPanel',env)
let el
const mount=p=>ui.mount({scene:'read',practice:p,box:{append:n=>el=n}})
const resolve=(r,id)=>r.resolve({scene:'read',practice:r.zone,id,rev:1,backend:'codex',
   models:['sample'],efforts:['medium'],turns:[],history:[]})
;(async()=>{
 assert.equal(mount(false),false)
 assert.equal(requests.length,0)
 assert.equal(ui.select('read',false,'codex'),true)
 assert.equal(mount(false),true)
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
 assert.equal(ui.select('read',true,'dsh'),true)
 assert.equal(mount(true),false)
 assert.equal(ui.hasDraft(),true)
 ui.select('read',true,'codex')
 mount(true)
 resolve(requests[2],'practice')
 await tick()
 assert.equal(el.querySelector('textarea').value,'private-draft')
 assert.ok(![...prefs.values()].join('').includes('private-draft'))
 assert.deepEqual(requests.map(x=>x.op),Array(3).fill('aiPanelOpen'))
})().catch(e=>{console.error(e);process.exitCode=1})
"""
