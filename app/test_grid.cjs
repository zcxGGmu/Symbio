const assert=require('node:assert/strict')
const grid=require('./grid.js')
let seed=17
function rand(n){ seed=(Math.imul(seed,1664525)+1013904223)>>>0; return seed%n }
function verify(board){
 assert.deepEqual(board.wide.map(r=>r[0]).sort(),board.small.map(r=>r[0]).sort())
 for(const [i,[_,x,y,w,h]] of board.small.entries()){
   assert(x===0&&w===12&&y===i&&h>=3&&h<=20)
 }
 for(const [i,r] of board.wide.entries()){
   const [k,x,y,w,h]=r
   assert(x>=0&&w>=grid.minW(k)&&x+w<=12&&y>=0&&h>=grid.minH(k)&&h<=20)
   assert(!board.wide.slice(0,i).some(other=>grid.overlap(other,r)))
 }
}
const board={wide:[],small:[]}
const keys=['native','work','note','note2','note3','note4','memory','mail','goals','steps','due','overview','growth','classic']
for(const key of keys)grid.add(board,key)
verify(board)
for(let i=0;i<1000;i++){
 const k=keys[rand(keys.length)],type=i%2?'wide':'small'
 board[type]=grid.move(board[type],k,rand(15)-2,rand(35)-5,rand(16),rand(23),type==='small')
 if(i%50===0)board.wide=grid.pack(board.wide)
 verify(board)
}
for(const k of keys.slice(1)){grid.remove(board,k);verify(board)}
assert.throws(()=>grid.remove(board,'native'))
console.log('OK: 1000 moves, resizes, reorders and 20 repacks, no overlaps')
