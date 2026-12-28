'use strict'
// Symbio artwork is self-contained. No font, icon CDN or external renderer.
const symbols={
 database:'M4 6a8 3.5 0 1 0 16 0 8 3.5 0 1 0-16 0M4 6v12c0 4.7 16 4.7 16 0V6M4 12c0 4.7 16 4.7 16 0',
 bell:'M18 9a6 6 0 0 0-12 0c0 6-3 6-3 8h18c0-2-3-2-3-8ZM10 20q2 3 4 0M12 2v1',
 messages:'M9 14H7l-4 3V5q0-2 2-2h10q2 0 2 2v2M12 9h8q1 0 1 1v11l-4-3h-5q-2 0-2-2v-5q0-2 2-2Z',
 sliders:'M3 7h3m5 0h10M3 17h10m5 0h3M11 7a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0ZM18 17a2.5 2.5 0 1 1-5 0 2.5 2.5 0 1 1 5 0Z',
 keyboard:'M4 5h16q2 0 2 2v10q0 2-2 2H4q-2 0-2-2V7q0-2 2-2ZM6 9h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M6 12h.1m3.9 0h.1m3.9 0h.1m3.9 0h.1M8 15h8',
 settings:'m10 2-.7 2.6-2 .9-2.5-.9-2.1 3.6L4.6 10v3.9l-2 1.9 2.2 3.6 2.5-.9 2 .9L10 22h4l.7-2.6 2-.9 2.5.9 2.2-3.6-2-1.9V10l2-1.8-2.2-3.6-2.5.9-2-.9L14 2ZM15.5 12a3.5 3.5 0 1 1-7 0 3.5 3.5 0 1 1 7 0Z',
 back:'M20 12H4m7-7-7 7 7 7',minus:'M5 12h14',size:'M2 19 8 5l6 14M4 14h8m3-3q7-3 7 3v5m0-5c-9-1-9 8 0 4',
 sun:'M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1 1m12 12 1 1M5 19l1-1M18 6l1-1M17 12a5 5 0 1 1-10 0 5 5 0 0 1 10 0Z',
 moon:'M20 15A9 9 0 0 1 9 3a9 9 0 1 0 11 12Z',system:'M3 4h18v13H3zM12 17v4m-4 0h8',
 circle:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0Z',done:'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0ZM8 12l3 3 5-6',
 palette:'M12 22a10 10 0 1 1 10-10c0 5-4 4-7 4s2 6-3 6ZM7 11h.5M10 6.5h.5M15 7h.5M18 11h.5',
 picker:'m4 17 10-10 3 3-10 10H4zm9-12 6 6m-4-4 4-4a2 2 0 0 1 3 3l-4 4',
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

// Keep SVG paint servers in the same document as their shapes for WebKit.
const appearanceArt=`<svg viewBox="0 0 600 300" preserveAspectRatio="xMidYMin slice" class="ap-sky">
    <defs>
      <linearGradient id="sb-dawn" x2=".15" y2="1">
        <stop stop-color="#85cec7"/><stop offset=".43" stop-color="#c7ecdc"/><stop offset=".78" stop-color="#f8f3c9"/><stop offset="1" stop-color="#d5f0d3"/>
      </linearGradient>
      <linearGradient id="sb-dusk" x2="0" y2="1">
        <stop stop-color="#112044"/><stop offset=".47" stop-color="#284a78"/><stop offset=".73" stop-color="#688eb3"/><stop offset="1" stop-color="#b9b5ce"/>
      </linearGradient>
      <radialGradient id="sb-halo">
        <stop stop-color="#ffefb6" stop-opacity=".98"/><stop offset="1" stop-color="#fff7ca" stop-opacity="0"/>
      </radialGradient>
      <radialGradient id="sb-moonlight">
        <stop stop-color="#add4ff" stop-opacity=".38"/><stop offset="1" stop-color="#a0ccff" stop-opacity="0"/>
      </radialGradient>
      <linearGradient id="sb-mist" x2="0" y2="1">
        <stop stop-color="#fff" stop-opacity="0"/><stop offset="1" stop-color="#fff" stop-opacity=".32"/>
      </linearGradient>
      <pattern width="133" height="67" id="sb-stars" patternUnits="userSpaceOnUse">
        <g fill="#e2f4ff">
          <circle cx="7" cy="52" r=".8"/><circle cx="37" cy="8" r="1.3"/><circle cx="76" cy="55" r="1.2"/>
          <circle cx="53" cy="46" r=".6"/><circle cx="63" cy="22" r=".8"/><circle cx="126" cy="18" r=".9"/>
          <circle cx="96" cy="13" r=".6"/><circle cx="105" cy="36" r=".7"/><circle cx="21" cy="27" r=".7"/>
          <path d="M23 44l1 3 3 1-3 1-1 3-1-3-3-1 3-1Z" opacity=".8"/>
        </g>
      </pattern>
      <path id="sb-pine" d="M0 0 4 13 2.4 12 6 20 3.7 19 8 27 5 26 10 34 6 32 11 41 7 39 12 48 1 46 1 51-1 51-1 46-12 48-7 39-11 41-6 32-10 34-5 26-8 27-3.7 19-6 20-2.4 12-4 13Z"/>
      <g id="sb-pines">
        <use href="#sb-pine" transform="translate(4 17) scale(.8)"/>
        <use href="#sb-pine" transform="translate(16 32) scale(.6)"/>
        <use href="#sb-pine" transform="translate(23 10) scale(.95)"/>
        <use href="#sb-pine" transform="translate(32 29) scale(.7)"/>
        <use href="#sb-pine" transform="translate(46 0) scale(1.2)"/>
        <use href="#sb-pine" transform="translate(58 21) scale(.8)"/>
        <use href="#sb-pine" transform="translate(68 38) scale(.46)"/>
        <use href="#sb-pine" transform="translate(75 26) scale(.75)"/>
        <use href="#sb-pine" transform="translate(84 18) scale(.9)"/>
        <use href="#sb-pine" transform="translate(95 23) scale(.75)"/>
      </g>
      <g id="sb-hills">
        <path fill="var(--far)" d="M0 102 33 116 82 94 108 104 130 96 145 95 187 81 206 85 239 99 260 103 273 111 324 92 370 108 410 110 450 79 468 83 504 67 560 83 600 75V300H0Z"/>
        <path fill="var(--mid)" d="M0 53 31 62 54 58 86 73 100 74 116 84 137 90 155 99 201 106 237 127 278 130 320 152 343 153 391 140 450 142 502 120 600 98V300H0Z"/>
        <path fill="url(#sb-mist)" d="M0 60V193H600V80L405 159 278 148 137 96Z"/>
        <path fill="var(--ridge)" d="M0 117Q39 97 60 102T117 124L147 136 188 140 255 162 320 149 356 145 379 136 400 134 416 122 464 117 482 103 499 101 536 78 552 80 583 65 600 62V300H0Z"/>
        <path fill="var(--haze)" d="M0 162Q145 175 226 160T390 155L600 180V300H0Z"/>
        <path fill="var(--forest)" d="M0 115 31 126 64 132 97 143 118 152 162 161 191 174 201 182 238 185 242 198 197 204 160 218 98 214 0 239ZM600 112 556 127 512 130 447 149 425 159 373 177 321 185 350 190 376 190 405 205 422 208 404 226 600 223Z"/>
        <g fill="var(--forest)">
          <use href="#sb-pines" transform="translate(0 87) scale(.69 .64) skewY(12)"/>
          <use href="#sb-pines" transform="translate(60 117) scale(.48) skewY(15)"/>
          <use href="#sb-pines" transform="translate(103 136) scale(.4) skewY(12)"/>
          <use href="#sb-pines" transform="translate(144 147) scale(.34) skewY(14)"/>
          <use href="#sb-pines" transform="translate(600 74) scale(-.89 .85) skewY(11)"/>
          <use href="#sb-pines" transform="translate(515 99) scale(-.63 .67) skewY(14)"/>
          <use href="#sb-pines" transform="translate(456 124) scale(-.51 .5) skewY(17)"/>
          <use href="#sb-pines" transform="translate(408 145) scale(-.38 .39) skewY(16)"/>
        </g>
        <path fill="var(--water)" d="M186 178H365L294 191Q285 194 362 203T378 231L269 266 257 300H32Q118 264 234 243T317 212L249 201Q230 196 276 189L287 185Z"/>
        <path fill="var(--haze)" d="m221 182 101 1-23 2zm82 17 83 10-50 5q25-5-33-15m-110 61 97-22-12 6zm-15-38 142-3-59 3Z"/>
        <path fill="var(--near)" d="M0 153Q27 155 57 164T127 185L181 214 252 235 210 244 150 254 89 273 47 300H0ZM600 151 530 162Q507 172 479 175T429 196L418 219 361 242 290 266 261 298 252 300H600Z"/>
        <g fill="var(--near)">
          <use href="#sb-pines" transform="translate(-14 92) scale(1.16 1.4) skewY(8)"/>
          <use href="#sb-pines" transform="translate(93 137) scale(.88 1) skewY(20)"/>
          <use href="#sb-pines" transform="translate(162 172) scale(.65 .8) skewY(16)"/>
          <use href="#sb-pines" transform="translate(604 65) scale(-1.43 1.8) skewY(12)"/>
          <use href="#sb-pines" transform="translate(484 128) scale(-1.12 1.19) skewY(23)"/>
        </g>
        <g fill="var(--front)">
          <path d="M0 209Q81 199 180 244L0 300ZM600 200Q489 208 366 264L288 300H600Z"/>
          <use href="#sb-pines" transform="translate(-63 99) scale(1.9 2.55) skewY(5)"/>
          <use href="#sb-pines" transform="translate(603 113) scale(-1.66 2.1) skewY(11)"/>
        </g>
      </g>
    </defs>
    <g class="ap-day">
        <rect width="600" height="300" fill="url(#sb-dawn)"/>
        <circle cx="160" cy="60" r="175" fill="url(#sb-halo)"/>
        <circle cx="160" cy="46" r="19.5" fill="#fffcec"/>
        <path fill="#ffffee" opacity=".52" d="M9 48q49-7 88 0l45 2H0Zm335 17q42-16 75-11 22-10 65-1l61 5-23 2Zm-237 9 49-3 61 4-62 2Z"/>
        <path stroke="#306764" stroke-width="2.7" fill="none" stroke-linecap="round" d="M257 48q9 0 14 5 4-8 17-9m-62 21q6-1 11 5 4-6 12-8m58-31q6 0 9 4 3-5 10-6"/>
        <use href="#sb-hills" style="--far:#a0cfbb;--mid:#84bba6;--ridge:#539990;--haze:#bbddcb;--forest:#398479;--water:#e8f7dd;--near:#12635c;--front:#094e4d"/>
    </g>
    <g class="ap-night">
        <rect width="600" height="300" fill="url(#sb-dusk)"/>
        <rect width="600" height="125" fill="url(#sb-stars)"/>
        <circle cx="443" cy="54" r="90" fill="url(#sb-moonlight)"/>
        <path transform="translate(134 9) scale(.69)" d="M451 25A29 29 0 1 0 469 67 26 26 0 0 1 451 25Z" fill="#f4faff"/>
        <use href="#sb-hills" style="--far:#4b6b91;--mid:#37587f;--ridge:#2a496e;--haze:#50759b;--forest:#203e5d;--water:#8ebccf;--near:#102d46;--front:#0d2033"/>
    </g>
  </svg>`


// Home artwork. Draw in CSS coordinates, bounding the pixel and path budgets
// independently of the number of monitors or the WebView zoom factor.
const drawHalo=(()=>{
const {sin,cos,PI,abs,pow,min}=Math,TAU=PI*2
let seed=73
const R=()=>((seed=seed*16807%2147483647)/2147483647)
const stars=Array.from({length:360},()=>[R(),R(),R(),R()])
const dust=Array.from({length:1300},()=>[R(),R(),R(),R()])
function ellipse(c,x,y,rx,ry,fill,angle=0){
 c.beginPath();c.ellipse(x,y,rx,ry,angle,0,TAU);c.fillStyle=fill;c.fill()
}
function stops(g,colors){colors.forEach((k,j)=>Array.isArray(k)?g.addColorStop(...k):g.addColorStop(j/(colors.length-1),k));return g}
function glow(c,x,y,rx,ry,color,alpha=1){
 const g=c.createRadialGradient(0,0,0,0,0,1)
 g.addColorStop(0,color);g.addColorStop(1,'transparent')
 c.save();c.globalAlpha*=alpha;c.translate(x,y);c.scale(rx,ry);c.fillStyle=g;c.fillRect(-1,-1,2,2);c.restore()
}
function scatter(c,w,h,t,col,amount=1){
 c.fillStyle=col
 for(const [x,y,a,b] of stars){
  const z=.45+b*.88
  c.globalAlpha=amount*(.12+a*.62)*(.72+.27*sin(t*1.4+b*19))
  c.fillRect(x*w+sin(t*.12+b*45)*2,y*h,z,z)
 }
 c.globalAlpha=1
}
function stroke(c,col,size,alpha=1){
 c.strokeStyle=col;c.lineWidth=size;c.globalAlpha=alpha;c.stroke();c.globalAlpha=1
}
function torus(c,w,h,s){
 const t=s.time,v=.09
 const u=min(w*.224,h*.31,112)*s.scale*(1+.035*sin(t*.86)+.055*v)
 const x=w*s.cx+s.x*10,y=h*s.cy+s.y*6+2*sin(t*.64)
 {
  glow(c,x,y,w*.69,h*.60,'#0d2c56',.61)
  scatter(c,w,h*.88,t,'#99dfff',.68)
  c.save()
  c.translate(x,y);c.rotate(-.19)
  for(let j=0;j<2;j++){
   const a=u*(2.07+j*.24),b=u*(.67+j*.28)
   c.beginPath();c.ellipse(0,0,a,b,0,0,TAU);stroke(c,'#80d4ff',.6,.18)
   const arg=t*.11+j*3.29+.31
   glow(c,a*cos(arg),b*sin(arg),8,8,'#66ddff',.42)
   ellipse(c,a*cos(arg),b*sin(arg),1.4,1.4,'#abeaff')
  }
  c.restore()
 }
 c.save();c.translate(x,y);c.scale(u,u);c.rotate(-.17+.07*sin(t*.36)+s.x*.1)
 c.globalCompositeOperation='lighter'
 glow(c,-.6,-.11,1.44,1.15,'#0855ad',.43)
 glow(c,.64,.12,1.4,1.15,'#203fbd',.48)
 const ang=.66+.15*sin(t*.46)+s.y*.17
 function at(a,b,r=1){
  const q=b+2*a+.46*t
  const wave=sin(3*a-t*.58)+.18*sin(5*a+t*.7)
  const tube=(.29+.09*sin(2*a+t*.65)+.06*wave+.055*v*sin(7*a+t*4))*r
  const radius=1+tube*cos(q)+.115*sin(2*a-t*.51)
  const X=radius*cos(a)*1.16,Y=radius*sin(a),Z=tube*sin(q)+.32*wave
  return [X,Y*sin(ang)+Z*cos(ang),Y*cos(ang)-Z*sin(ang)]
 }
 function fiber(j,n,steps){
  const b=j*TAU/n,rr=.95+.05*cos(8*b+t*.65)
  c.beginPath()
  for(let k=0;k<=steps;k++){
   const a=k*TAU/steps
   const [X,Y]=at(a,b,rr)
   if(!k)c.moveTo(X,Y);else c.lineTo(X,Y)
  }
  c.closePath()
 }
 const paint=stops(c.createLinearGradient(-1.55,-.3,1.48,.42),['#379cff','#64eaff','#427afb','#8ea2ff','#96faff','#4662ff'])
 for(let j=0;j<14;j++){fiber(j,14,126);stroke(c,paint,.076,.025+.009*v)}
 for(let j=0;j<94;j++){
  fiber(j,94,154)
  const hot=pow(.5+.5*sin(j/94*TAU*6+t*.9),8)
  stroke(c,paint,(.58+hot*.48)/u,.09+hot*.35+v*.032)
 }
 for(let j=0;j<37;j++){
  const start=t*(.28+.09*sin(j))+j*5.36, b=TAU*j/37
  c.beginPath()
  for(let k=0;k<=36;k++){
   const [X,Y]=at(start+k*.013,b,.98+.09*sin(j*.41))
   if(k)c.lineTo(X,Y);else c.moveTo(X,Y)
  }
  stroke(c,j%3?'#a4e4ff':'#fff3dc',.006,.56)
 }
 for(const [a,b,r,d] of dust){
  const [X,Y,Z]=at(a*TAU+t*(.085+.03*d),b*TAU,.75+.4*r+pow(d,9)*.9)
  const z=(.55+1.05*r+.4*Z)/u
  c.fillStyle=d>.94?'#8accff':'#558dea'
  c.globalAlpha=.18+.42*d;c.fillRect(X,Y,z,z)
 }
 c.globalAlpha=1;c.restore()
 glow(c,x,y+u*1.06,u*1.25,7,'#386bd9',.19)
}
function aurora(c,w,h,s){
 const t=s.time,mid=h*.62
 const g=stops(c.createLinearGradient(0,0,0,h),[[0,'#040f1d'],[.36,'#0c2737'],[.57,'#226063'],[.63,'#0b2a39'],[.83,'#04151d'],[1,'#041117']])
 c.fillStyle=g;c.fillRect(0,0,w,h)
 scatter(c,w,mid,t,'#ddfff6',1)
 glow(c,w*.62,mid-12,w*.6,h*.29,'#559e95',.43)
 c.save();c.globalCompositeOperation='lighter'
 const count=min(540,w)
 for(let l=0;l<3;l++){
  const hue=['#3666c9','#0cada8','#33d896'][l]
  c.save();c.scale(w/count,1)
  const strip=stops(c.createLinearGradient(0,0,0,-1),[[0,hue+'00'],[.038,hue+'90'],[.14,hue+'61'],[.44,hue+'2e'],[1,hue+'00']])
  for(let j=0;j<=count+90;j++){
   const a=j/count,b=a*6.4+l*1.35+t*.16+s.x*.24
   const wave=sin(b+.58*sin(b*1.8-t*.25))*.56+.23*sin(b*2.2+.9)+.16*cos(b*3.6+t*.25)
   const low=mid-h*(.108+.013*l)+h*.092*wave+sin(t*.49+l)*8+s.y*12
   const high=h*(.29+.09*sin(9*a+l+t*.31)+.03*sin(31*a+t*.4)+.0054)*s.scale
   const strength=.6+.29*cos(21*a+l+t*.19)+.095*sin(122*a+t)+.11*sin(412*a+t)+.06*sin(870*a+t*.63)
   c.save();c.translate(j,low);c.transform(1,0,(.16+.12*sin(b*.8))*high*count/w,high,0,0)
   c.globalAlpha=min(1,strength*.78)
   c.fillStyle=strip;c.fillRect(0,-1,1.6,1)
   c.restore()
  }
  c.restore()
 }
 c.restore()
 glow(c,w*.5,h*.18,Math.min(310,w*.65),h*.36,'#041122',.5)
 for(let l=0;l<4;l++){
  c.beginPath();c.moveTo(0,mid)
  for(let j=0;j<=w+2;j+=2){
   const x=j/w
   const a=x*6+l*17
   const mountain=min(1,h/410)*(abs(x-.55)**1.3*112+15)*(1+.24*sin(3*a)+.18*cos(9*a)+.07*sin(32*a)+.052*sin(82*a))
   c.lineTo(j,mid-mountain*(1-l*.2)+l*3)
  }
  c.lineTo(w+2,mid);c.closePath()
  c.fillStyle=['#244952','#173741','#0e2834','#061823'][l];c.fill()
 }
 c.fillStyle=stops(c.createLinearGradient(0,mid,0,h),['#17474c','#061e27','#05141d','#031117']);c.fillRect(0,mid,w,h-mid)
 glow(c,w*.52,mid,w*.28,90,'#91e8c4',.36)
 for(const [x,y,d,b] of dust){
  const yy=y*y*(h-mid),xx=x*w
  c.fillStyle=b>.42?'#7dd4bd':'#061825'
  c.globalAlpha=(1-y)**3*(.25+.17*sin(x*92+b*11+t*2))
  c.fillRect(xx+sin(t*.66+d*311)*5,mid+yy,1+d*32,.55+y)
 }
 c.globalAlpha=1
}
return (canvas,time,x,y)=>{
 const w=canvas.clientWidth,h=canvas.clientHeight
 if(w<4||h<4)return
 const d=min(2,window.devicePixelRatio||1,2600/w)
 if(canvas.width!==Math.round(w*d)||canvas.height!==Math.round(h*d)){
   canvas.width=Math.round(w*d);canvas.height=Math.round(h*d)
 }
 const g=canvas.getContext('2d')
 g.setTransform(d,0,0,d,0,0)
 g.fillStyle='#040f1d';g.fillRect(0,0,w,h)
 g.save();g.translate(0,h*.17);aurora(g,w,h*.986,{time,x,y,scale:1.12});g.restore()
 g.fillStyle=stops(g.createLinearGradient(0,0,0,h),['#080f1b00','#080f1b48','#080f1b88'])
 g.fillRect(0,0,w,h)
 torus(g,w,h,{time,x,y,cx:w<590?.77:.725,cy:.465,scale:min(1.06,w/685)})
}
})()
