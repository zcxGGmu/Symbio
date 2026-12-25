'use strict'
// Symbio artwork is self-contained. No font, icon CDN or external renderer.
const symbols={
 home:'M4 3.5h6v7H3.5V4z M14 3.5h6.5v4H14z M3.5 14.5H10v6H3.5z M14 11.5h6.5v9H14z',
 rules:'M12 3 2 8l10 5 10-5-10-5ZM2.5 12l9.5 5 9.5-5M2.5 16l9.5 5 9.5-5',
 mail:'M3 13V6a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v7m-18 0h5l2 3h4l2-3h5v5a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-5ZM9 8h6',
 grow:'M12 21v-7C12 6 18 4 22 4c0 7-4 11-10 11Zm0 3C5 17 2 14 2 8c5 0 8 2 10 7',
 help:'M12 6Q8 3 2 4.5v15Q8 18 12 21q4-3 10-1.5v-15Q16 3 12 6Zm0 0v15',
 lab:'M9 3h6m-5 0v7L4 19q-1 2 2 2h12q3 0 2-2l-6-9V3M7.5 14h9',
 plus:'M12 5v14m-7-7h14',newmem:'M14 5H6a2 2 0 0 0-2 2v11a2 2 0 0 0 2 2h11a2 2 0 0 0 2-2v-7M9 15l1-4 9-9 3 3-9 9-4 1Z',
 date:'M6 5h12q3 0 3 3v10q0 3-3 3H6q-3 0-3-3V8q0-3 3-3Zm1-3v6m10-6v6M3 11h18M7 15h.4M12 15h.4M17 15h.4M7 18h.4M12 18h.4',
 right:'m9 6 6 6-6 6',arrow:'M5 19 19 5M7 5h12v12',next:'M4 12h16m-6-6 6 6-6 6',
 grid:'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
 list:'M4 6h.3M4 12h.3M4 18h.3M9 6h12M9 12h12M9 18h12',
 search:'M17.5 10.5a7 7 0 1 1-14 0 7 7 0 1 1 14 0Zm-2 5 5.5 5.5',
 due:'M20 8a9 9 0 1 1-4-4M12 7v5l3 2M18 4h4v4M22 4l-3.5 3.5',
 shield:'M12 2 4 5v6c0 6 4 9 8 11 4-2 8-5 8-11V5l-8-3ZM8.5 11.5l2.4 2.4 5-5',
 check:'M5 12l4 4L19 6',down:'m6 9 6 6 6-6'
}
const icon=(name,n=18)=>`<svg width="${n}" height="${n}" class="ic" viewBox="0 0 24 24" aria-hidden="true"><path d="${symbols[name]}"/></svg>`

// Each scene has an individual cut-paper illustration, with one shared footprint.
const sceneArt={
 media:['#84dac6','#088c76','#136755','#d4efe8','选题与多平台交付',`<rect x="5" y="9" rx="7" width="48" height="40" fill="url(#paint-media)"/><path d="M7 20H51M21 20V47" stroke="white" stroke-width="3"/><path d="M32 26L44 34L32 41Z" fill="white"/>`],
 review:['#57cfad','#128673','#0e605b','#caf4df','记录与反思',`
  <g transform="rotate(-10 30 30)"><rect x="10" y="9" width="37" height="46" rx="7" fill="var(--d)"/>
  <rect x="13" y="7" width="33" height="45" rx="5" fill="#f5fffc"/>
  <rect x="10" y="5" width="36" height="44" rx="5" fill="url(#paint-review)"/>
  <path d="M17 5v44" stroke="#fff" stroke-opacity=".4" stroke-width="1.5"/>
  <path d="M23 16h15M23 21h9" stroke="white" stroke-width="2.6" stroke-linecap="round"/></g>
  <path d="m34 44 15-23 6 4-15 23-8 5z" fill="var(--d)" opacity=".24"/>
  <g transform="rotate(33 45 35)"><path d="M41 21q0-4 4-4t4 4v25l-4 8-4-8Z" fill="#ffcb72"/>
  <path d="M45 21h4v25h-4z" fill="#ed9452"/><path d="M41 46h8l-4 8Z" fill="#fff0c9"/><path d="m43 50 2 4 2-4Z" fill="#275852"/>
  <rect x="41" y="21" width="8" height="3" fill="#f7fffb"/></g>`],
 inspiration:['#ffe68b','#f39a38','#a25916','#fff0cd','随想与线索',`
  <path d="M22 43c0-8-9-9-9-20a17 17 0 1 1 34 0c0 11-9 12-9 20Z" fill="url(#paint-inspiration)"/>
  <path d="M19 22q1-8 9-10m0 30-3-16 5 4 5-4-3 16" fill="none" stroke="#fff9dc" stroke-width="3" stroke-linecap="round" stroke-linejoin="round"/>
  <rect x="22" y="42" width="16" height="11" rx="4" fill="#506999"/><path d="M23 47h14" stroke="#bacced" stroke-width="2"/>
  <path d="M8 14l-4-3m4 16-5 1m49-14 4-3m-4 16 5 1" stroke="#eca334" stroke-width="3" stroke-linecap="round"/>`],
 read:['#8cc3ff','#467ee1','#3358b4','#e3f0ff','精读与摘记',`
  <path d="M3 16q15-2 27 5Q42 14 57 16v33q-15-2-27 4Q18 47 3 49Z" fill="var(--d)"/>
  <path d="M4 13q14-2 26 5Q42 11 56 13v33q-15-2-26 5Q19 44 4 46Z" fill="url(#paint-read)"/>
  <path d="M8 10q9-1 22 6Q43 9 52 10v32q-12-1-22 6-10-7-22-6Z" fill="#cfe6ff"/>
  <path d="M10 6q11 1 20 8v33q-8-6-20-8Z" fill="#eef8ff"/>
  <path d="M50 6q-11 1-20 8v33q8-6 20-8Z" fill="var(--a)"/>
  <path d="M14 16q7 1 12 5m-12 2q7 1 12 5m-12 2q5 1 9 4M35 21q5-4 11-5m-11 12q5-4 11-5m-11 12q4-3 8-4" stroke="#376fd4" opacity=".58" stroke-width="1.8" stroke-linecap="round"/>
  <path d="M40 9.3v13l3-4 3 1.5V6.8Z" fill="#ffbb52"/>`],
 invest:['#facc67','#e78c25','#b16c19','#fff1c7','研究与决策',`
  <rect x="6" y="35" width="12" height="18" rx="3" fill="#f9cd75"/><rect x="23" y="26" width="12" height="27" rx="3" fill="#f9ad40"/>
  <rect x="40" y="15" width="12" height="38" rx="3" fill="url(#paint-invest)"/>
  <path d="m9 28 13-11 8 4 18-15M39 6h9v9" fill="none" stroke="#bd7020" stroke-width="3.5" stroke-linecap="round" stroke-linejoin="round"/>
  <path d="M8 37h8m9-9h8m9-11h8" stroke="#fff5db" stroke-width="2" stroke-linecap="round" opacity=".63"/>`],
 video:['#b5a0fa','#8564dd','#5c45ae','#eee7ff','创作与分发',`
  <rect x="5" y="20" width="50" height="33" rx="6" fill="url(#paint-video)"/>
  <path d="M5 20h50v8H5Z" fill="var(--d)"/><path d="m12 20 6 8h7l-6-8zm18 0 6 8h7l-6-8z" fill="#ebe1ff"/>
  <g transform="rotate(-13 5 20)"><path d="M5 19v-6q0-3 3-3h43q4 0 4 4v5z" fill="#7554ca"/>
  <path d="m13 19 6-9h7l-6 9zm17 0 6-9h7l-6 9z" fill="#faf6ff"/></g>
  <path d="M25 34q0-2 2-1l11 6q2 1 0 2l-11 6q-2 1-2-1z" fill="white"/>`],
 career:['#ffa88c','#ee7651','#bd5136','#ffe5ce','岗位与求职',`
  <rect x="20" y="9" width="20" height="13" rx="4" fill="none" stroke="var(--d)" stroke-width="4"/>
  <rect x="5" y="16" width="50" height="35" rx="6" fill="url(#paint-career)"/>
  <path d="M6 25q24 13 48 0v7q-24 12-48 0z" fill="var(--d)" opacity=".38"/>
  <path d="M5 28q25 12 50 0v-7q0-6-6-6H11q-6 0-6 6Z" fill="#ffac85"/>
  <rect x="26" y="31" width="8" height="9" rx="2" fill="#fff5e2"/><path d="M27 36h6" stroke="#e39243" stroke-width="2"/>`],
 film:['#8fbbea','#48649a','#344b74','#d7ebff','片单与版本',`
  <path d="M25 34q0 10 8 11t22 4v5q-19-2-26-4-8-2-9-13Z" fill="var(--d)"/>
  <circle cx="26" cy="29" r="22" fill="var(--d)"/><circle cx="27" cy="26" r="22" fill="url(#paint-film)"/>
  <circle cx="27" cy="26" r="3.5" fill="var(--d)"/>
  <g fill="#f0f6ff"><circle cx="27" cy="13" r="5"/><circle cx="27" cy="39" r="5"/><circle cx="14" cy="26" r="5"/><circle cx="40" cy="26" r="5"/></g>
  <g transform="rotate(-14 44 42)"><rect x="32" y="33" rx="3" width="26" height="18" fill="#f9b953"/><path d="M50 34v16" stroke="#fff" stroke-width="2" stroke-dasharray="2 2"/><path d="M36 39h9m-9 5h6" stroke="#fff8dc" stroke-width="2"/></g>`],
 radar:['#85d5c6','#159b9a','#157278','#d2f3ec','机会与验证',`
  <circle cx="29" cy="31" r="24" fill="url(#paint-radar)"/><circle cx="29" cy="31" r="21" fill="var(--d)" opacity=".24"/>
  <g fill="none" stroke="#d3fff2" stroke-width="1.35" opacity=".9"><circle cx="29" cy="31" r="19"/><circle cx="29" cy="31" r="11"/>
   <path d="M8 31h42M29 10v42" opacity=".5"/></g>
  <path d="m29 31 3-22q9 1 14 7Z" fill="#bef592" opacity=".67"/><path d="M29 31 50 10" stroke="#f1ffb7" stroke-width="3.3" stroke-linecap="round"/>
  <circle cx="29" cy="31" r="3" fill="#efffc0"/><circle cx="18" cy="23" r="3" fill="#ffe68e"/><circle cx="38" cy="42" r="2.4" fill="#ddffbb"/>`]
}
function illustration(key){
 const [a,b,d,,,paths]=sceneArt[key]
 return `<svg class="illustration" viewBox="0 0 60 60" style="--a:${a};--d:${d}" aria-hidden="true">
 <defs><linearGradient id="paint-${key}" x1="0" y1="0" x2=".55" y2="1"><stop stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>${paths}</svg>`
}


// Two bundles of fine lines cross in a tilted figure eight. All coordinates
// are deterministic and generated once per page, even after navigation.
function ecosystem(){
 const {sin,cos,PI}=Math
 let seed=8923
 const random=()=>((seed=seed*16807%2147483647)/2147483647)
 const shape=(n,curve)=>Array.from({length:n+1},(_,i)=>{
   const [x,y]=curve(i/n)
   return (i?'L':'M')+x.toFixed(1)+' '+y.toFixed(1)
 }).join('')
 let flecks='',threads='',stars=''
 for(let i=0;i<145;i++){
   const x=95+random()*750,y=random()*260
   flecks+=`<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(.35+random()*1.65).toFixed(1)}" fill="${['#fff','#189b82','#53c6a7','#558ec9'][i%4]}" opacity="${(.14+random()*.52).toFixed(2)}"/>`
 }
 for(const [x,y,r] of [[225,95,4],[348,222,5],[661,48,5],[522,37,7],[742,148,5],[131,211,4],[285,51,3],[611,191,4]]){
   stars+=`<path transform="translate(${x} ${y}) scale(${r})" d="M0-1Q.07-.08 1 0Q.07.08 0 1Q-.07.08-1 0Q-.07-.08 0-1Z" fill="white"/>`
 }
 for(let j=0;j<19;j++){
   const u=j/18
   threads+=`<path d="M0 ${165+u*90}C192 258 233 ${35+u*165} 465 151S756 ${-40+u*93} 870 20" stroke="url(#stream)" opacity="${.17+.23*u}" stroke-width=".8"/>`
 }
 // Foreground at the crossing is drawn last, giving the ribbon a twist.
 let layers=''
 for(const side of [0,1]){
   for(let i=0;i<56;i++){
     const u=i/55, w=2*u-1
     const path=shape(120,p=>{
       const t=(side+p)*PI
       const x=(203+32*w)*cos(t)+14*w*sin(3*t+.1)
       const y=(79+11*w)*sin(2*t)-.135*x+22*w*cos(2*t+.26-.26*sin(t))+7*sin(PI*u)*sin(4*t)
       return [481+x,129+y]
     })
     layers+=`<path d="${path}" stroke="url(#${side?'bright':'deep'})" stroke-opacity="${(.46+.38*Math.abs(w)).toFixed(2)}" stroke-width="${i%9===0?1.35:.85}"/>`
   }
 }
 const spheres=[[147,156,4,'jade'],[270,80,5,'jade'],[312,188,9,'jade'],[419,43,6,'lime'],[620,82,10,'aqua'],[687,170,6,'aqua'],[553,221,5,'jade'],[781,75,4,'jade'],[389,135,4,'lime']]
 return `<svg class="ecosystem" viewBox="0 0 820 260" preserveAspectRatio="none" aria-hidden="true">
 <defs>
 <linearGradient id="deep"><stop stop-color="#189a76"/><stop offset=".22" stop-color="#1abca3"/><stop offset=".59" stop-color="#138999"/><stop offset="1" stop-color="#57b2ec"/></linearGradient>
 <linearGradient id="bright"><stop stop-color="#39b878"/><stop offset=".19" stop-color="#abdb4d"/><stop offset=".34" stop-color="#32c8a8"/><stop offset=".66" stop-color="#068983"/><stop offset="1" stop-color="#55a5ea"/></linearGradient>
 <linearGradient id="stream"><stop stop-color="white" stop-opacity="0"/><stop offset=".35" stop-color="#49d3a6"/><stop offset=".7" stop-color="#fff"/><stop offset="1" stop-color="#5cafd7"/></linearGradient>
 <radialGradient id="jade" fx=".28" fy=".18"><stop stop-color="white"/><stop offset=".38" stop-color="#75efca"/><stop offset="1" stop-color="#008976"/></radialGradient>
 <radialGradient id="lime" fx=".26" fy=".26"><stop stop-color="white"/><stop offset=".44" stop-color="#eafb9b"/><stop offset="1" stop-color="#99bd44"/></radialGradient>
 <radialGradient id="aqua" fx=".3" fy=".2"><stop stop-color="white"/><stop offset=".37" stop-color="#9be5ff"/><stop offset="1" stop-color="#4f95d4"/></radialGradient>
 <pattern id="speckle" width="14" height="14" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r=".78" fill="#077d70" opacity=".17"/></pattern>
 </defs>
 <path fill="url(#speckle)" d="M160 0h660v260H160z"/>
 ${flecks}
 <g fill="none">
 <ellipse cx="480" cy="133" rx="313" ry="102" transform="rotate(-9 480 133)" stroke="#48a391" stroke-opacity=".27" stroke-width=".85"/>
 <ellipse cx="482" cy="130" rx="327" ry="73" transform="rotate(14 482 130)" stroke="white" stroke-opacity=".86" stroke-width="1.15"/>
 ${threads}
 <g stroke-linejoin="round">${layers}</g>
 </g>${stars}
 ${spheres.map(([x,y,r,fill])=>`<g transform="translate(${x},${y})"><circle r="${r*1.95}" fill="white" opacity=".23"/><circle r="${r}" fill="url(#${fill})"/></g>`).join('')}
 </svg>`
}
const loopArt=ecosystem()
const blankArt=`<svg viewBox="0 0 152 94" aria-hidden="true" class="blankArt">
  <ellipse cx="75" cy="84" rx="57" ry="5" fill="#edf4f1"/>
  <path d="M15 68C6 38 46 22 60 53s50-50 76-15" fill="none" stroke="#b6d6ca" stroke-width="1.2" stroke-dasharray="3 4"/>
  <rect x="42" y="17" width="61" height="66" rx="7" transform="rotate(-12 72 50)" fill="#e0f4eb" stroke="#a7d4bf"/>
  <rect x="58" y="10" width="54" height="69" rx="7" transform="rotate(9 85 45)" fill="#fff" stroke="#a6cdbf" stroke-width="1.4"/>
  <path d="m72 25 29 5m-30 3 22 3m-25 6 16 2" stroke="#c5e6d9" stroke-width="3.4" fill="none" stroke-linecap="round"/>
  <path d="M28 43Q27 38 34 38h22q3 0 6 4l5 6h43q7 0 5 7l-5 24q0 5-6 5h-64q-6 0-7-6z" fill="#dff5eb" stroke="#9bcab9" stroke-width="1.2"/>
  <path d="m36 80 6-26q1-5 6-5h68q6 0 4 6l-8 25q-1 4-7 4H36Z" fill="#f0faf5" stroke="#a2cdbc" stroke-width="1.2"/>
  <path d="M75 73c-2-16 9-16 13-17q0 11-13 12m0 3q-10 0-11-10 10 0 11 10" fill="#7ac9aa" stroke="#74b9a3" stroke-width="1.35"/>
  <path d="M25 19v10m-5-5h10m96 32v7m-3.5-3.5h7" stroke="#74c9a8" stroke-width="1.8" stroke-linecap="round"/>
  <circle cx="122" cy="20" r="3" fill="#ffd591"/></svg>`
