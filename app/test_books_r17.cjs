// The stand-alone design exercise must not read the client, the library or a remote voice.
'use strict'
const assert = require('node:assert/strict')
const fs = require('node:fs')
const path = require('node:path')
const vm = require('node:vm')
const design = path.join(__dirname, 'books', 'design')
const html = fs.readFileSync(path.join(design, 'r17.html'), 'utf8')
const source = html.match(/<script>([\s\S]*?)<\/script>/)[1]
assert.match(html, /default-src 'none'/)
assert.doesNotMatch(html, /https?:|fetch\(|XMLHttpRequest|localStorage|indexedDB|innerHTML|type="file"/i)

class Node {
  constructor() {
    this.dataset = {}
    this.attrs = {}
    this.childNodes = []
    this.style = {}
    this.classList = {toggle: (key,value) => { this[key] = value }}
  }
  append(...nodes) { this.childNodes.push(...nodes) }
  replaceChildren(...nodes) { this.childNodes = nodes }
  get lastChild() { return this.childNodes.at(-1) }
  get firstElementChild() { return this.childNodes[0] }
  setAttribute(key,value) { this.attrs[key] = value }
  getAttribute(key) { return this.attrs[key] }
  removeAttribute(key) { delete this.attrs[key] }
  scrollIntoView() { this.scrolled = true }
}
const nodes = {}
for (const [,id] of html.matchAll(/ id="([^"]+)"/g)) {
  assert.ok(!nodes[id],id)
  nodes[id] = Object.assign(new Node(),{id})
}
const by = {}
for (const [,attr,value] of html.matchAll(/ data-(\w+)="([^"]+)"/g)) {
  const group = by['[data-'+attr+']'] ??= []
  group.push(Object.assign(new Node(),{dataset:{[attr]:value}}))
}
const inputs = Array.from({length:3}, () => new Node())
const rows = [...html.matchAll(/<div class="line">(.*?)<\/div>/g)].map(([,markup]) => {
  const row = new Node()
  row.append({textContent:markup.split('</span>')[0].replace(/<[^>]+>/g,'')})
  return row
})
by['#evidence .line'] = rows
by['#fields input'] = inputs
by['#quotes button'] = nodes.quotes.childNodes
by['[data-cue] span'] = [...html.matchAll(/data-cue="\d"><span>(.*?)<\/span>/g)]
  .map(([,textContent]) => ({textContent}))
by.section = by['[data-panel]'].map(button => nodes[button.dataset.panel])
const events = {}
const document = {
  documentElement:new Node(), getElementById:id=>nodes[id], createElement:()=>new Node(),
  querySelectorAll:query=>by[query], addEventListener:(name,fn)=>{ events[name] = fn }
}
const calls = []
const voices = [{lang:'zh-CN',localService:false},{lang:'en',localService:true}]
const speechSynthesis = {
  getVoices:()=>voices, addEventListener:document.addEventListener, speak:line=>calls.push(line),
  cancel:()=>{ calls.at(-1).onend() } // A cancellation can deliver an immediate callback.
}
class SpeechSynthesisUtterance { constructor(text) { this.text = text } }
const window = {speechSynthesis,SpeechSynthesisUtterance,addEventListener:document.addEventListener}
vm.runInNewContext(source,{document,window,SpeechSynthesisUtterance,matchMedia:()=>({matches:false})})
function click(key,value) {
  by['[data-'+key+']'].find(v=>v.dataset[key]===String(value)).onclick()
}
function panel(name) { click('panel',name) }

panel('ocr')
for (const i of [0,1]) {
  click('page',i)
  assert.ok(fs.existsSync(path.join(design,nodes.scan.src)))
  click('lang','en')
  assert.equal(inputs[0].value, i ? 'E , 11LH.' : '')
  click('lang','zh')
  assert.equal(inputs[1].value,'06:10 1.08m')
  inputs[1].value = '06:10   1.08 m'
  inputs[2].value = 'North Pier  17'
  nodes.check.onclick()
  assert.match(nodes.correction.textContent,/逐字相同/)
  nodes.clear.onclick()
  assert.ok(inputs.every(input => input.value===''))
}
panel('notes')
const items = nodes.quotes.childNodes
assert.deepEqual(items.map(row=>row.lastChild.textContent),['唯一匹配','有歧义','缺失','重复','有歧义','唯一匹配'])
nodes.keep.onclick()
assert.match(nodes.review.textContent,/未附想法/)
nodes.undo.onclick()
nodes.thought.checked = true
nodes.keep.onclick()
assert.match(nodes.review.textContent,/私人想法/)
items[4].onclick()
assert.equal(nodes.keep.disabled,true)
assert.equal(nodes.context.childNodes.length,4)
items[5].onclick()
nodes.keep.onclick()
assert.match(nodes.review.textContent,/未附想法/)
items[0].onclick()
nodes.undo.onclick()
assert.equal(items[5].lastChild.textContent,'已试存')

panel('listen')
assert.equal(nodes.read.disabled,true)
nodes.read.onclick()
assert.equal(calls.length,0)
voices.push({lang:'zh-CN',localService:true})
events.voiceschanged()
assert.equal(nodes.read.disabled,false)
nodes.read.onclick()
assert.equal(calls[0].voice,voices[2])
calls[0].onend()
assert.equal(calls[1].text,calls[0].text)
assert.match(nodes.place.textContent,/14–23/)
nodes.stop.onclick()
calls[1].onend()
assert.equal(calls.length,2)
click('rate',1.25)
nodes.read.onclick()
assert.equal(calls[2].rate,1.25)
calls[2].onend()
assert.equal(calls[3].text,'石阶仍湿。')
document.hidden = true
events.visibilitychange()
calls[3].onend()
document.hidden = false
assert.equal(nodes.stop.disabled,true)
click('cue',0)
nodes.read.onclick()
panel('report')
calls[4].onend()
assert.equal(calls.length,5)
assert.equal(nodes.letters.textContent,'23 / 49')
nodes.expand.onclick()
assert.equal(nodes.letters.textContent,'49 / 49')
assert.match(rows[1].firstElementChild.textContent,/下过雨/)
click('ref',2)
assert.ok(rows[2].scrolled && rows[2].current)
nodes.doubt.onclick()
assert.equal(nodes.doubt.getAttribute('aria-pressed'),'true')
click('full',0)
assert.equal(nodes.doubt.getAttribute('aria-pressed'),'false')
assert.ok(!rows[2].current)
assert.equal(rows[1].firstElementChild.textContent,'未选入本轮')
assert.doesNotMatch(nodes.limits.textContent,/下过雨|昨夜/)
console.log('OK: isolated R17 preview, OCR, private notes, local speech, stale callbacks and report coverage')
