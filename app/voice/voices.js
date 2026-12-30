// Mac reports only installed voices at document start. Keep preferences across data areas.
const speakerKey='symbio.voice.speaker.v1'
const speakerOptions=[
 ['Serena','温柔女声','Serena'],['Uncle_Fu','温润男声','Uncle Fu'],
 ['Vivian','明亮女声','Vivian'],['Ryan','清朗男声','Ryan'],
 ['Tingting','系统女声','婷婷'],['Reed','系统男声','Reed']
].filter(([id])=>(window.symbioVoices||['Tingting']).includes(id))
let chosenSpeaker=speakerOptions[0],audition=null
try{chosenSpeaker=speakerOptions.find(([id])=>id===localStorage.getItem(speakerKey))||chosenSpeaker}catch{}
const speakerIcon='<svg aria-hidden="true" width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-linecap="round" stroke-linejoin="round" stroke-width="1.7"><path d="M3 9h4l5-5v16l-5-5H3zM16 8a6 6 0 0 1 0 8m3-11a10 10 0 0 1 0 14"/></svg>'
function stopSample(){
 if(!audition)return
 const {id,update}=audition
 audition=null
 bridge(id,'stopPreview')
 update('done')
}
function sampleStatus(id,status){
 if(id!==audition?.id)return
 audition.update(status)
 if(status!=='playing')audition=null
}
function chooseSpeaker(){
 const ctx=desk
 if(!ctx||session||permission)return
 const intro=speakerOptions[0][0]==='Serena'?'所有声音都在本机合成，试听时麦克风保持关闭。':'本机可用系统语音。安装本地 Qwen3 语音模型后可选更多音色。'
 ctx.show('共生的声音','play',
  `<div id="vaVoices">
   <p class="hpara">${intro}</p>
   <div class="va-voices" role="radiogroup" aria-label="播报音色">
   ${speakerOptions.map(([id,title,name])=>`<div class="va-option">
    <label><input type="radio" name="vaSpeaker" value="${id}" ${chosenSpeaker[0]===id?'checked':''}>
      <span>${title}<small>${name}</small></span></label>
    <button type="button" data-sample="${id}" aria-label="试听${title}">试听</button></div>`).join('')}
   </div>
   <div class="hactions"><span id="vaSampleState" role="status">用于对话和主动提醒</span>
    <button class="hbtn hmain" type="button" id="vaSaveSpeaker">使用这个声音</button></div>
  </div>`)
 const box=$('vaVoices'),modal=$('hmodal'),note=$('vaSampleState')
 const selected=()=>box.querySelector('input:checked').value
 modal.addEventListener('close',stopSample,{once:true})
 box.onchange=()=>{stopSample();note.textContent='用于对话和主动提醒'}
 box.onclick=e=>{
   const button=e.target.closest('[data-sample]')
   if(!button||!ctx.current())return
   const voice=button.dataset.sample,again=audition?.voice===voice
   stopSample()
   if(again)return
   button.parentElement.querySelector('input').checked=true
   const title=speakerOptions.find(([id])=>id===voice)[1]
   const id=nextID()
   function update(status){
     const active=status==='playing'||status==='loading'
     button.textContent=active?'停止':'试听'
     button.setAttribute('aria-label',button.textContent+title)
     button.dataset.active=String(active)
     note.textContent=({loading:'正在准备声音…',playing:'正在试听 · '+title,error:'试听失败，请重试或换一个声音。'})[status]||'用于对话和主动提醒'
   }
   audition={id,voice,update}
   update('loading')
   bridge(id,'preview','',false,voice)
 }
 $('vaSaveSpeaker').onclick=()=>{
   if(!ctx.current())return
   stopSample()
   chosenSpeaker=speakerOptions.find(([id])=>id===selected())
   try{localStorage.setItem(speakerKey,chosenSpeaker[0])}
   catch{message('无法保存偏好，声音仅在本次使用。')}
   modal.close()
   paint()
 }
}
