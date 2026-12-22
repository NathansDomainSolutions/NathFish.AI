// One map for the whole site. It moves between the guide and the full-screen map page.
import {marineMap} from './marine.mjs'
import {inView,kindName,states,toSpot,km} from './waters.mjs'
import {weatherFor,outlook,points,grade,engine,gaugeReadings} from './scores.mjs'
import {clock,dateLabel} from './guide.mjs'
const $=id=>document.getElementById(id)
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
export const tileLayer=()=>L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'})
export const map=L.map('map',{scrollWheelZoom:false,minZoom:3,worldCopyJump:true,zoomControl:false}).setView([39,-97],4)
map.attributionControl.setPrefix(false)
L.control.zoom({position:'topright'}).addTo(map)
tileLayer().addTo(map)
marineMap(map,'marine')
const numbers=L.layerGroup().addTo(map),pins=L.layerGroup().addTo(map)
let hooks={plan(){},log(){},open(){},star(){},starred:()=>false,posts:()=>[],spots:()=>[],stock:()=>null},mode='score',turn=0,timer,chosen,shown=[]
export function setupMap(callbacks){Object.assign(hooks,callbacks);queue()}
export const queue=()=>{clearTimeout(timer);timer=setTimeout(draw,220)}
map.on('moveend zoomend resize',queue)

// Reports belong to a water when the names match and it is the same stretch.
export const reportsAt=w=>hooks.posts().filter(p=>p.water.name.toLowerCase()===w.name.toLowerCase() && km(p.water.center,w.pin)<15)
const caughtAt=rows=>rows.reduce((n,p)=>n+(p.type==='review'||p.skunk?0:p.amount||0),0)
function icon(w){
  const value=mode==='catch'?w.caught:w.plan?points(w.plan):null
  const tone=mode==='catch'?(value?'catches':'none'):value===null?'wait':grade(value).toLowerCase().replace(' ','')
  const badge=mode==='score' && w.caught?'<i>'+w.caught+'</i>':''
  return L.divIcon({className:'num '+tone+(chosen && same(w,chosen)?' picked':''),html:'<span>'+(value??(w.failed?'?':'…'))+'</span>'+badge,iconSize:[36,36]})
}
const same=(a,b)=>a.name===b.name && a.pin.join()===b.pin.join()
const title=w=>w.name+(mode==='catch'?', '+w.caught+' caught':w.plan?', score '+points(w.plan)+', '+grade(points(w.plan)).toLowerCase():'')
async function draw(){
  const id=++turn
  if(!$('map').clientWidth) return
  const b=map.getBounds().pad(0.03),zoom=map.getZoom()
  let list=[]
  try{list=await inView({south:b.getSouth(),west:b.getWest(),north:b.getNorth(),east:b.getEast()},zoom)}
  catch{if(id===turn) say('Water names could not load.',true);return}
  if(id!==turn) return
  // The planned waters always show, even when they are too small for this zoom.
  const planned=hooks.spots().filter(s=>b.contains(s.pin) && (zoom>7||s===hooks.spots()[0]))
  list=[...planned.map(s=>s.more?{name:s.name,kind:s.kind,pin:s.pin,state:'CO',size:20,spot:s}:{...s,size:9}),...list.filter(w=>!planned.some(s=>s.name===w.name && km(s.pin,w.pin)<1))]
  if(chosen) list.sort((x,y)=>same(y,chosen)-same(x,chosen))
  // Waters anglers posted about that are not in the index still get a number.
  for(const p of hooks.posts()){
    const w={name:p.water.name,kind:1,pin:p.water.center,state:'',size:15}
    if(b.contains(w.pin) && !list.some(x=>x.name.toLowerCase()===w.name.toLowerCase() && km(x.pin,w.pin)<15)) list.unshift(w)
  }
  // Numbers that would overlap wait until the map is closer.
  const taken=[],room=zoom>=15?20:38
  shown=list.filter(w=>{
    const p=map.latLngToContainerPoint(w.pin)
    if(taken.some(q=>Math.abs(q.x-p.x)<room && Math.abs(q.y-p.y)<room)) return false
    return taken.push(p)
  }).slice(0,140)
  $('marine').hidden=!shown.some(w=>w.kind===3)
  numbers.clearLayers()
  for(const w of shown){
    w.caught=caughtAt(reportsAt(w))
    w.marker=L.marker(w.pin,{icon:icon(w),title:w.name,alt:w.name,riseOnHover:true,zIndexOffset:chosen && same(w,chosen)?900:0}).on('click',()=>pick(w)).addTo(numbers)
  }
  drawPins()
  say(shown.length?'':'No named waters in this view. Pan or zoom, or plan at the crosshair.')
  if(!shown.length) return
  // Scores appear as each batch of forecasts arrives.
  const paint=()=>{
    if(id!==turn) return
    for(const w of shown){
      w.marker.setIcon(icon(w))
      const el=w.marker.getElement()
      if(el){el.title=title(w);el.setAttribute('aria-label',title(w))}
    }
  }
  try{await rate(shown,b,paint,()=>id===turn)}
  catch{if(id===turn){shown.forEach(w=>{w.failed=!w.plan});paint();say('The weather service is not answering, so scores are missing.',true)};return}
  if(id!==turn) return
  if(shown.some(w=>w.failed)) say('Some scores could not load.',true)
  paint()
  const now=chosen && shown.find(w=>same(w,chosen))
  if(now && !$('waterCard').hidden) card(now)
}
async function rate(list,b=map.getBounds(),paint,current){
  const [rules,readings]=await Promise.all([engine,list.some(w=>w.kind===0)?gaugeReadings():{}])
  const score=look=>{
    for(const w of list){
      const weather=look(w)
      w.plan=weather?outlook(rules,toSpot(w,hooks.stock()),weather,readings,+$('mapDay').value,hooks.stock()):null
    }
    paint?.()
  }
  const look=await weatherFor(list,b.getEast()-b.getWest(),score,current)
  score(look)
  for(const w of list) w.failed=!w.plan
}
function say(text,retry){
  const el=$('mapNote')
  el.textContent=text
  el.hidden=!text
  if(retry){
    const again=document.createElement('button')
    again.textContent='Retry'
    again.onclick=draw
    el.append(' ',again)
  }
}
function drawPins(){
  pins.clearLayers()
  if(map.getZoom()<12) return
  const spots=new Map()
  for(const p of hooks.posts()) if(p.pin && map.getBounds().contains(p.pin)) spots.set(p.pin.join(),[...spots.get(p.pin.join())||[],p])
  for(const rows of spots.values()){
    const text=rows.length+(rows.length===1?' report':' reports')+' at this pin'
    L.marker(rows[0].pin,{title:text,zIndexOffset:300,icon:L.divIcon({className:'pin',html:'<div class="marker"></div>',iconSize:[22,26],iconAnchor:[11,26]})}).on('click',()=>hooks.open(rows[0])).addTo(pins)
  }
}
export async function pick(w){
  chosen=w
  for(const x of shown) x.marker?.setIcon(icon(x))
  card(w)
  if(w.plan) return
  w.failed=false
  card(w)
  const show=()=>{if(chosen===w && !$('waterCard').hidden) card(w)}
  const slow=setTimeout(()=>{if(!w.plan){w.failed=true;show()}},12000)
  try{await rate([w])}catch{w.failed=true}
  clearTimeout(slow)
  show()
}
function card(w){
  const n=points(w.plan),b=w.plan?.best,rows=reportsAt(w)
  const el=$('waterCard')
  el.hidden=false
  el.innerHTML='<button class="x" aria-label="Close">×</button><div class="cardTop"><div class="score '+(w.plan?grade(n).toLowerCase().replace(' ',''):'wait')+'"><b>'+(w.plan?n:'…')+'</b><span>'+(w.plan?grade(n):'')+'</span></div><div><h3>'+safe(w.name)+'</h3><p>'+kindName[w.kind]+(states[w.state]?' · '+states[w.state]:'')+'</p></div></div>'+
    (w.plan?'<p>'+(b?'<b>Best '+dateLabel(w.plan.date)+', '+clock(b.hour)+' – '+clock(b.end)+'</b><br>'+b.air+'°F · wind '+b.dir+' '+b.wind+' mph · '+b.rain+'% rain':'<b>No good window on '+dateLabel(w.plan.date)+'.</b><br>Storms, strong wind or warm water rule it out.')+'</p>':w.failed?'<p>No forecast right now. <button data-do="retry">Retry</button></p>':'<p>Loading forecast…</p>')+
    '<p>'+(rows.length?caughtAt(rows)+' fish in '+rows.length+(rows.length===1?' report':' reports'):'No catches logged yet')+'</p>'+
    '<div class="actions"><button class="gold" data-do="plan">Full plan</button><button data-do="log">Log a trip</button><button data-do="star">'+(hooks.starred(w)?'<svg class="i on" aria-hidden="true"><use href="#i-star"/></svg>Saved':'<svg class="i" aria-hidden="true"><use href="#i-star"/></svg>Save')+'</button>'+(rows.length?'<button data-do="open">Reports</button>':'')+'</div>'
  el.onclick=e=>{
    const b=e.target.closest('button')
    if(!b) return
    if(b.className==='x'){el.hidden=true;chosen=null;return queue()}
    if(b.dataset.do==='retry') pick(w)
    else if(b.dataset.do==='star'){
      hooks.star(w)
      card(w)
      el.querySelector('[data-do=star]').focus()
    }else if(b.dataset.do==='open') hooks.open(rows[0],w)
    else hooks[b.dataset.do](w)
  }
}
export const closeCard=()=>{$('waterCard').hidden=true}
export function highlight(w){chosen=w;queue()}
document.querySelectorAll('[data-numbers]').forEach(btn=>btn.onclick=()=>{
  mode=btn.dataset.numbers
  document.querySelectorAll('[data-numbers]').forEach(x=>x.setAttribute('aria-pressed',x===btn))
  $('legendScore').hidden=mode!=='score'
  $('legendCatch').hidden=mode!=='catch'
  for(const w of shown) w.marker.setIcon(icon(w))
})
$('mapDay').replaceChildren(...Array.from({length:7},(_,i)=>{
  const d=new Date(Date.now()+i*86400000)
  return new Option(i===0?'Today':i===1?'Tomorrow':d.toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric'}),i)
}))
$('mapDay').onchange=draw
export function dock(where){
  $(where).append($('mapBox'))
  $('mapBox').classList.toggle('full',where==='mapPage')
  if(where==='mapPage') map.scrollWheelZoom.enable()
  else map.scrollWheelZoom.disable()
  closeCard()
  map.invalidateSize()
  queue()
}
