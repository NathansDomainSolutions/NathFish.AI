import {classify,hazards,localAnswer,generalAnswer} from './questions.mjs'
import {bridge,parseAnswer} from './ai.mjs'
import {initForum,catchContext,compose,openReports,allPosts} from './forum.mjs'
import {coastalPanel} from './marine.mjs'
import {pueblo,clock,dateLabel,request,advice,breakdown,plan,stockURL,relevantNotes} from './guide.mjs'
import {inLine,askAI,json,forecast,tideTable} from './data.mjs'
import {map,setupMap,dock,highlight,pick} from './map.mjs'
import {nearby,toSpot,states,km,kindName,known,curated} from './waters.mjs'
import {engine,gaugeReadings,remember,recall,outlook,points,grade,localHour} from './scores.mjs'
import {favorites,setFavorites,isFavorite,toggle,same,readLink,writeLink} from './spots.mjs'
import {searchPlaces} from './search.mjs'

const $=id=>document.getElementById(id)
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const icon=name=>'<svg class="i" aria-hidden="true"><use href="#i-'+name+'"/></svg>'
const line=(name,text)=>'<p><b>'+name+'</b>'+esc(text)+'</p>'
const table=rows=>'<table>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</table>'
const fmt=m=>clock(Math.floor(m/60)).replace(' ',':'+String(m%60).padStart(2,'0')+' ')
const stamp=(d,zone)=>new Date(d).toLocaleTimeString('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'})
const store={
  get(name){try{return JSON.parse(localStorage.getItem('nf.'+name))}catch{return null}},
  set(name,value){try{value==null||value===''?localStorage.removeItem('nf.'+name):localStorage.setItem('nf.'+name,JSON.stringify(value));return true}catch{return false}}
}
const tabs=['Where to cast','Bait & tackle','Fish','Access & ice']
let regional=()=>null, queued=''
let spots=[], data, stock, tides=[], current, guide, target, quarry='', active=0, day=0, key=store.get('key')||'', notes=store.get('notes')||'', share=!!store.get('share')
let requestID=0, pending, question='', selected='all', fetched, area='', pairing='', options=[],researchNotes='', view=null, alone=false, opening=0
const colorado=()=>(current?.spot||spots[+selected||0])?.state==='CO'
const home=()=>spots.some(s=>s.more)

for(const modal of document.querySelectorAll('dialog')){
  const close=document.createElement('button')
  close.textContent='×'
  close.setAttribute('aria-label','Close')
  close.className='x'
  close.onclick=()=>modal.close()
  modal.prepend(close)
  modal.addEventListener('click',e=>{if(e.target===modal && modal.id!=='composer') modal.close()})
}
document.querySelectorAll('[data-open]').forEach(btn=>btn.onclick=()=>{
  if(btn.dataset.open==='settings') $('key').value=$('code').value=''
  $(btn.dataset.open).showModal()
})
$('menuBtn').onclick=e=>{e.stopPropagation();toggleMenu($('menu').hidden)}
const toggleMenu=open=>{$('menu').hidden=!open;$('menuBtn').setAttribute('aria-expanded',open)}
document.addEventListener('click',()=>toggleMenu(false))
document.addEventListener('keydown',e=>{if(e.key==='Escape') toggleMenu(false)})
$('menuBackup').onclick=()=>{location.hash='profile';setTimeout(()=>$('backupPanel').scrollIntoView({block:'start'}),60)}
$('print').onclick=()=>window.print()

// Pages live in the address, so the back button works.
const pages={guide:'guidePage',map:'mapPage',forum:'community',profile:'profilePage'}
function route(){
  const name=location.hash.slice(1).split('?')[0],which=pages[name]?name:'guide'
  for(const [k,id] of Object.entries(pages)) $(id).hidden=k!==which
  document.querySelectorAll('[data-page]').forEach(a=>a.dataset.page===which?a.setAttribute('aria-current','page'):a.removeAttribute('aria-current'))
  document.body.dataset.at=which
  if(which==='map'||which==='guide') dock(which==='map'?'mapPage':'mapSlot')
  window.scrollTo(0,0)
}
window.addEventListener('hashchange',()=>{route();openLink()})

$('connect').onsubmit=e=>{
  e.preventDefault()
  if(!$('key').value.trim()) return
  key=$('key').value.trim()
  pairing=''
  const kept=store.set('key',$('keep').checked?key:null)
  $('key').value=''
  $('settings').close()
  mode()
  $('notice').textContent='Groq is connected'+($('keep').checked && kept?' and will stay connected in this browser.':' until you close or reload this page.')
}
$('disconnect').onclick=()=>{
  key=pairing=''
  store.set('key',null)
  pending?.abort()
  $('settings').close()
  mode()
  $('notice').textContent='AI disconnected. The saved key is gone.'
}
$('pair').onsubmit=async e=>{
  e.preventDefault()
  const code=$('code').value.trim()
  $('mode').textContent='Checking the Windows companion…'
  try{
    await bridge(code,'pair',{},AbortSignal.timeout(15000))
    pairing=code
    key=$('code').value=''
    $('settings').close()
    mode()
    $('notice').textContent='Gemini is ready.'
  }catch{$('mode').textContent='Pairing failed. Check the code and allow local network access for this site, or use the PC version.'}
}
async function mode(){
  $('aiState').innerHTML=pairing?'Gemini connected':key?'Groq AI connected':'Instant guide mode · <u>Connect free Groq key for open-ended AI</u>'
  let native=false
  try{native=globalThis.LanguageModel && await LanguageModel.availability()==='available'}catch{}
  $('mode').textContent=pairing?'Connected to Gemini on this PC.':key?'Connected to Groq.':native?'Using your browser’s built-in AI. Connect Groq or Gemini to search the web.':'You don’t need AI to use NathFish. The built-in guide answers common questions. Connecting AI adds open-ended answers and web research.'
}
mode()

$('files').onchange=async()=>{
  try{
    const files=[...$('files').files]
    if(files.some(f=>!/[.](json|csv|md|txt)$/i.test(f.name)) || files.reduce((sum,f)=>sum+f.size,0)>262144) throw Error('Choose up to 256 KB of .txt, .md, .csv or .json files.')
    const text=await Promise.all(files.map(async f=>{
      let raw=await f.text()
      if(raw.includes('\0')) throw Error('Choose UTF-8 text files.')
      if(/\.json$/i.test(f.name)) raw=JSON.stringify(JSON.parse(raw),null,2)
      return f.name+'\n'+raw
    }))
    const combined=[$('memo').value,...text].join('\n').trim()
    if(combined.length>262144) throw Error('Combined notes are too long.')
    $('memo').value=combined
    $('fileInfo').textContent='Review the imported text, then select Save notes.'
  }catch(e){$('fileInfo').textContent=e.message}
  $('files').value=''
}
$('memo').value=notes
$('share').checked=share
const counted=()=>document.querySelectorAll('.count').forEach(el=>{el.textContent=notes?' (saved)':''})
counted()
$('applyNotes').onclick=()=>{
  notes=$('memo').value.trim()
  share=$('share').checked
  store.set('share',share||null)
  const kept=store.set('notes',notes)
  counted()
  $('notes').close()
  if(data) details()
  $('notice').textContent=!kept?'Your browser blocked storage, so these notes last until you reload.':notes?'Notes saved in this browser.':'Notes cleared.'
}
$('clear').onclick=()=>{
  if(notes && !confirm('Clear all your notes?')) return
  $('memo').value=$('fileInfo').textContent=''
  $('share').checked=false
  $('applyNotes').click()
}
function stockTable(){
  const rows=stock?.reports.filter(x=>x.name.toLowerCase().includes($('search').value.toLowerCase())) || []
  $('stockDate').innerHTML=(stock?'Checked '+dateLabel(stock.checked.slice(0,10))+' · ':'Report unavailable · ')+'<a href="'+stockURL+'">Official CPW report</a>'
  $('results').innerHTML=rows.length?table(rows.map(r=>[r.name,dateLabel(r.date)])):'No entries found.'
}
$('search').oninput=stockTable

// Saved waters
const shownSpot=()=>current?.spot||(spots.length && selected!=='all'?spots[+selected]:null)
const starIcon=on=>on?icon('star').replace('"i"','"i on"'):icon('star')
function drawFavorites(){
  const spot=shownSpot(),saved=!!spot && isFavorite(spot),all=favorites()
  $('spotActs').hidden=!spot
  $('star').innerHTML=starIcon(saved)+(saved?'Saved':'Save')
  $('star').setAttribute('aria-label',saved?'Saved. Tap to remove this water':'Save this water')
  const box=$('favorites'),left=box.scrollLeft
  const iso=n=>new Date(Date.now()+n*86400000).toLocaleDateString('sv-SE')
  box.hidden=!all.length
  box.replaceChildren(...all.map(w=>{
    const btn=document.createElement('button'),old=w.date<iso(0)
    const when=!w.date?'No score yet':w.date===iso(0)?'Today':w.date===iso(1)?'Tomorrow':dateLabel(w.date)
    if(spot && same(w,spot)) btn.setAttribute('aria-current','true')
    btn.innerHTML='<span class="score mini '+(w.date?tone(w.score):'')+(old?' old':'')+'"><b>'+(w.date?w.score:'–')+'</b></span><span><b>'+esc(w.name)+'</b><small>'+when+'</small></span>'
    btn.onclick=()=>{
      const at=data?spots.findIndex(s=>same(s,w)):-1
      if(at<0) return openWater(known(w))
      selected=String(at)
      $('notice').textContent=''
      render()
      window.scrollTo({top:0,behavior:'smooth'})
    }
    return btn
  }))
  box.scrollLeft=left
}
function star(w){
  const problem=toggle(w)
  const note=location.hash==='#map'?$('mapNote'):$('notice')
  note.textContent=problem
  if(note===$('mapNote')) note.hidden=!problem
  drawFavorites()
  // Asking again for the whole set leaves one saved copy of it for places without signal.
  scoreFavorites(true)
}
$('star').onclick=()=>star(shownSpot())
let scoring=0
async function scoreFavorites(force){
  const id=++scoring,waters=favorites().map(known)
  if(!waters.length) return
  try{
    if(force || !waters.every(w=>recall(w))) remember(waters,await inLine(()=>forecast(waters,false)))
  }catch{}
  const [rules,readings]=await Promise.all([engine,waters.some(w=>w.kind===0)?gaugeReadings():{}])
  const plans=await Promise.all(waters.map(async w=>{
    const weather=recall(w,true)
    if(!weather) return null
    const tide=w.kind===3?await tideTable(w.pin,weather.daily.time,weather.timezone).catch(()=>[]):[]
    return outlook(rules,toSpot(w,stock),weather,readings,0,stock,tide)
  }))
  if(id!==scoring) return
  // The list may have changed while the forecast loaded.
  setFavorites(favorites().map(w=>{
    const p=plans[waters.findIndex(x=>same(x,w))]
    return p?{...w,score:points(p),date:p.date}:w
  }))
  drawFavorites()
}
// Without signal, a saved water can still open from the forecast kept for the saved list.
async function savedForecast(error,id){
  const s=spots[+selected||0]
  if(data || !isFavorite(s)) throw error
  await scoreFavorites(true)
  const weather=recall(s,true)
  if(!weather || id!==requestID) throw error
  alone=spots.length>1
  spots=[s]
  selected='0'
  return [weather]
}

// Links that open one spot with the same day, time and fish
const viewNow=()=>({period:$('period').value,fish:target,date:current?.date})
const viewLink=()=>writeLink(shownSpot(),viewNow())
const dropLink=()=>{if(location.hash.includes('?')) history.replaceState(null,'','#guide')}
function openLink(){
  if(!location.hash.startsWith('#guide?') || shownSpot() && location.hash===viewLink()) return false
  const link=readLink(location.hash)
  if(link) openWater(known(link.spot),link.view)
  else{
    dropLink()
    $('notice').textContent='That spot link is incomplete. Search for the water instead.'
  }
  return !!link
}
$('shareSpot').onclick=async()=>{
  // Nobody else can open an address on this PC, so the PC version shares the public site.
  const base=/^(localhost|127\.)/.test(location.hostname)?document.querySelector('[property="og:url"]').content:location.origin+location.pathname
  const url=base+viewLink(),label=$('shareSpot').querySelector('span')
  if(navigator.share && matchMedia('(pointer:coarse)').matches) try{
    return await navigator.share({title:shownSpot().name+' on NathFish.AI',url})
  }catch(e){if(e.name==='AbortError') return}
  try{
    await navigator.clipboard.writeText(url)
    label.textContent='Link copied'
    setTimeout(()=>{label.textContent='Share spot'},2000)
  }catch{window.prompt('Copy this link',url)}
}

// Finding a place
document.querySelectorAll('[data-search]').forEach(form=>form.onsubmit=async e=>{
  e.preventDefault()
  const hits=form.nextElementSibling,q=form.querySelector('input').value.trim()
  const onMap=form.dataset.search==='map'
  if(!q) return
  hits.textContent='Searching…'
  try{
    const found=await searchPlaces(q)
    hits.textContent=found.length?'':'Nothing found. Try a nearby town, or pick a spot on the map.'
    for(const r of found){
      const btn=document.createElement('button')
      btn.type='button'
      btn.innerHTML=icon(r.type==='town'?'pin':'fish')+'<span><b>'+esc(r.name)+'</b><small>'+esc(r.type==='town'?r.detail:kindName[r.kind]+(r.detail?' · '+r.detail:''))+'</small></span>'
      btn.onclick=()=>{
        hits.textContent=form.querySelector('input').value=''
        if(onMap){
          map.setView(r.pin,r.type==='town'?11:13,{animate:false})
          if(r.type==='water') pick(r)
        }else r.type==='town'?openArea(r):openWater(r)
      }
      hits.append(btn)
    }
  }catch(err){hits.textContent=err.message}
})
document.querySelectorAll('.near').forEach(btn=>btn.onclick=()=>{
  const say=t=>{(location.hash==='#map'?$('mapNote'):$('notice')).textContent=t;$('mapNote').hidden=!t}
  const fail=()=>say('We couldn’t get your location. Search a town or water instead.')
  if(!navigator.geolocation) return fail()
  say('Finding you…')
  navigator.geolocation.getCurrentPosition(({coords:c})=>{
    say('')
    const pin=[c.latitude,c.longitude]
    location.hash==='#map'?map.setView(pin,12,{animate:false}):openArea({name:'Near you',pin})
  },fail,{timeout:9000,maximumAge:300000})
})
const demo=()=>openArea({name:'Pueblo',state:'CO',pin:[38.2545,-104.6091]})
$('demo').onclick=demo
$('change').onclick=()=>{$('changer').hidden=!$('changer').hidden;if(!$('changer').hidden) $('changer').querySelector('input').focus()}
async function openArea(place,then=''){
  $('notice').textContent='Finding waters near '+(place.name==='Near you'?'you':place.name)+'…'
  let list=[]
  try{list=await nearby(place.pin)}catch{$('notice').textContent='Water names could not load. Check your connection and try again.';return}
  if(!list.length){
    location.hash='map'
    map.setView(place.pin,12,{animate:false})
    $('notice').textContent=''
    $('crossBox').open=true
    return
  }
  open(list,place.name+(place.state?', '+place.state:''),'all',then)
}
async function openWater(w,view){
  const id=++opening
  const list=await nearby(w.pin).catch(()=>[])
  if(id!==opening) return
  const match=[...list,...curated].find(x=>x.name===w.name && km(x.pin,w.pin)<5)
  // Names come from search, sizes and types from the index.
  const first=match?{...match,pin:w.kind===4?w.pin:match.pin}:w
  open([first,...list.filter(x=>x!==match)].slice(0,8),states[first.state]||'Your spot','0','',view)
}
function open(list,name,choice,then='',view){
  area=name
  spots=list.map(w=>w.place?w:toSpot(w,stock))
  if(location.hash && !/^#guide(\?|$)/.test(location.hash)) location.hash='guide'
  else if(!view) dropLink()
  $('changer').hidden=true
  reset(choice,then,view)
}
$('pin').onclick=()=>{
  const c=map.getCenter().wrap()
  openWater({name:$('waterName').value.trim()||'My spot',kind:+$('type').value,pin:[+c.lat.toFixed(5),+c.lng.toFixed(5)],state:'',size:0})
  $('waterName').value=''
}
$('copy').onclick=async()=>{
  const str=$('copy').textContent
  try{
    await navigator.clipboard.writeText(str)
    $('copy').textContent='Copied'
    setTimeout(()=>{if($('copy').textContent==='Copied') $('copy').textContent=str},1500)
  }catch{window.prompt('Copy coordinates',str)}
}

// Map pins for AI picks
const extra=L.layerGroup().addTo(map)
const showPoint=pin=>{
  $('copy').textContent=pin.join(', ')
  $('directions').href='https://www.google.com/maps/dir/?api=1&destination='+pin
}
function mapPicks(list){
  if(!list.length) return
  const panel=$('pins')
  panel.hidden=false
  panel.replaceChildren()
  extra.clearLayers()
  list.forEach((point,i)=>{
    const letter='ABCDEFG'[i]
    const pin=L.marker(point.pin,{title:point.place,zIndexOffset:1000,icon:L.divIcon({className:'letter',html:letter,iconSize:[28,28]})}).addTo(extra)
    pin.bindPopup('<b>'+esc(point.place)+'</b><br>'+esc(point.why))
    pin.on('click',()=>showPoint(point.pin))
    const button=document.createElement('button')
    button.innerHTML='<b>'+letter+'. '+esc(point.place)+'</b><br>'+esc(point.why)
    button.onclick=()=>{showPoint(point.pin);map.setView(point.pin,16);pin.openPopup()}
    panel.append(button)
  })
  showPoint(list[0].pin)
  map.fitBounds(list.map(point=>point.pin),{padding:[36,36],maxZoom:16})
}
function locate(spot){
  extra.clearLayers()
  $('pins').hidden=true
  $('coords').hidden=false
  showPoint(spot.pin)
  if(located!==spot.pin.join()){
    located=spot.pin.join()
    map.setView(spot.pin,spots.length>1?11:13,{animate:false})
  }
  highlight(spot)
}
let located=''

async function reset(choice='all',then='',next=null){
  pending?.abort()
  queued=''
  regional=()=>null
  $('coast').hidden=$('welcome').hidden=true
  coastSpot=null
  $('answer').hidden=true
  if(!then) $('question').value=''
  $('reportHero').hidden=$('reportPanel').hidden=$('weatherPanel').hidden=false
  document.body.classList.add('planned')
  researchNotes=''
  selected=choice
  view=next
  alone=false
  target=view?.fish||null
  question=''
  day=0
  active=0
  located=''
  $('period').value=view?.period||'All day'
  $('fish').value=target||''
  $('area').textContent=area
  current=data=null
  const s=spots[+choice||0]
  $('spotName').textContent=choice==='all'?area:s.name
  $('spotPlace').textContent=''
  $('bigScore').className='score big wait'
  $('bigScore').innerHTML='<b>…</b><span></span>'
  $('facts').textContent=$('days').textContent=$('hours').textContent=''
  $('nearPanel').hidden=true
  $('report').innerHTML='<p>Comparing fishing windows…</p>'
  $('conditions').textContent='Loading forecast…'
  resources()
  drawFavorites()
  store.set('place',{area,choice,spots:spots.map(s=>({name:s.name,kind:s.kind,pin:s.pin,state:s.state}))})
  await load(true)
  if(then && data){$('question').value=then;ask(false)}
}
function resources(){
  const s=current?.spot||spots[+selected||0],state=states[s.state]
  const list=colorado()?[['https://cpw.state.co.us/fishing','Colorado fishing rules'],...home()?[['https://cpw.state.co.us/state-parks/lake-pueblo-state-park','Lake Pueblo closures and access'],['https://cpw.state.co.us/state-wildlife-areas/runyonfountain-lakes-swa','Runyon Lake access']]:[],['https://cpw.state.co.us/activities/fishing/learn-fish/ice-fishing','Ice safety']]:
    [['https://www.google.com/search?q='+encodeURIComponent((state||'local')+' official fishing regulations'),'Find '+(state||'local')+' fishing rules']]
  $('links').innerHTML=list.map(([url,text])=>'<a href="'+url+'" target="_blank" rel="noopener">'+text+'</a>').join('')
  $('resources').hidden=false
  $('stockPanel').hidden=!colorado()
  chips()
}
function chips(){
  const p=data && current,tackle='What bait and rig should I use?'
  const list=[]
  if(p){
    const risk=hazards(p),cast=['Where to cast','Where should I cast?']
    const when=day===0?'right now':day===1?'for tomorrow':'for '+dateLabel(p.date).split(',')[0]
    list.push(['Best '+(/^any/i.test(quarry)?'':quarry.toLowerCase()+' ')+'bait & rig '+when,tackle],
      p.best?['Why this time window?','Why this time window?']:['Why no window?','Why is there no good window?'],
      colorado()?['Recent stocking','Any recent stocking here?']:p.spot.kind===3?['Tide times','When are high and low tide?']:cast)
    if(risk.cold||risk.windy) list.push(p.ice>0?[risk.windy?'Ice & wind safety':'Ice safety',risk.windy?'Are ice and wind a safety risk?':'Is ice a safety risk?']:
      [risk.windy?risk.cold?'Cold & wind safety':'Wind safety':'Cold safety','Is it safe with this wind and cold?'])
    else if(!list.includes(cast)) list.push(cast)
  }else list.push(['Best bait & rig right now',tackle],['Best time to go','What time should I fish?'],['Tie a knot','How do I tie a fishing knot?'],['Release a fish','How do I release a fish safely?'])
  $('chips').replaceChildren(...list.map(([label,q])=>{
    const b=document.createElement('button')
    b.textContent=label
    b.onclick=()=>{$('question').value=q;$('ask').requestSubmit()}
    return b
  }))
}
chips()
function stalled(text,retry){
  for(const id of ['report','conditions']){
    const p=document.createElement('p'),again=document.createElement('button')
    p.textContent=text
    again.textContent='Retry'
    again.onclick=retry
    $(id).replaceChildren(p,again)
  }
}
async function load(first){
  const id=++requestID
  $('notice').textContent=first?'':'Updating…'
  $('refresh').disabled=true
  if(!data){
    $('report').innerHTML='<p>Comparing fishing windows…</p>'
    $('conditions').textContent='Loading forecast…'
  }
  const slow=setTimeout(()=>{if(id===requestID && !data) stalled('The forecast is slow to answer.',()=>load(first))},12000)
  try{
    const [weather,gauge,snapshot,rules]=await Promise.all([inLine(()=>forecast(spots),true).catch(e=>savedForecast(e,id)),spots.some(s=>s.kind===0)?gaugeReadings():{},json('stock.json').catch(()=>null),engine])
    // One table per spot, null where NOAA did not answer.
    const tide=await Promise.all(spots.map(s=>s.kind===3?tideTable(s.pin,weather[0].daily.time,weather[0].timezone).catch(()=>null):[]))
    if(id!==requestID) return
    data={weather,gauge,rules}
    remember(spots,weather)
    stock=snapshot || stock
    spots.forEach((s,i)=>{if(!s.more) spots[i]=toSpot(s,stock)})
    stockTable()
    tides=tide
    fetched=new Date()
    if(first && !list(0).some(p=>p.best) && list(1).some(p=>p.best)) day=1
    const wanted=first && view?.date,at=weather[0].daily.time.slice(3).indexOf(wanted)
    if(at>=0) day=at
    view=null
    $('notice').textContent=wanted && at<0?'This link was for '+dateLabel(wanted)+', which is outside the forecast. Showing the next available day.':''
    render()
  }catch(e){
    if(id!==requestID) return
    const text=data?'Update failed. Showing the report from '+fetched.toLocaleTimeString([],{hour:'numeric',minute:'2-digit'})+'.':'The weather service did not answer, so there is no score yet.'
    $('notice').textContent=text+' '
    const again=document.createElement('button')
    again.textContent='Retry'
    again.onclick=()=>load(first)
    $('notice').append(again)
    if(!data){
      stalled('No forecast available. Your spot is saved, so retry when you have a signal.',()=>load(first))
      $('bigScore').innerHTML='<b>–</b><span></span>'
      locate(spots[+selected||0])
    }
  }finally{
    clearTimeout(slow)
    if(id===requestID){
      $('refresh').disabled=false
      scoreFavorites()
    }
  }
}
$('refresh').onclick=()=>load()
setInterval(()=>{if(spots.length && !document.hidden && !pending) load()},900000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden && fetched && Date.now()-fetched>900000) load()})
const list=(d,period=$('period').value)=>spots.map((s,i)=>plan(data.rules,s,{weather:data.weather[i],...data.gauge},d,period,
  stock?.reports.find(r=>r.name===s.stock),localHour(data.weather[i].timezone),tides[i]||[]))
// After dark, today is finished rather than bad.
const over=p=>!p.best && day0(p) && localHour(data.weather[0].timezone)*60>p.dusk-120
const day0=p=>p.date===data.weather[0].daily.time[3]
const tone=n=>grade(n).toLowerCase().replace(' ','')

function render(){
  pending?.abort()
  pending=null
  $('submit').disabled=$('research').disabled=false
  const zone=data.weather[0].timezone
  const all=list(day)
  const choices=all.filter(p=>!target || p.spot.species.toLowerCase().includes(target))
  const pool=choices.length?choices:all
  const sorted=[...pool].sort((a,b)=>(b.best?.score??-1)-(a.best?.score??-1))
  current=all[selected]||sorted[0]
  const index=all.indexOf(current)
  options=(selected==='all'?pool:[current]).filter(p=>p.best).flatMap(p=>{
    const s=p.spot
    return [[s.more?s.place:s.name,...s.pin],...(s.more||[])].map(([place,lat,lon],i)=>({
      id:String(all.indexOf(p))+String.fromCharCode(97+i),name:s.name,pin:[lat,lon],place,window:clock(p.best.hour)+' to '+clock(p.best.end),
      hour:p.best.hour,pressure:p.best.pressure,wind:p.best.wind,air:p.best.air,species:s.species,water:p.water,flow:p.flow,stock:p.stock
    }))
  })
  const {spot:s,best:b}=current,n=points(current)
  const listed=s.species.toLowerCase().includes(target)
  if(s.more && target && !listed) $('notice').textContent='No verified '+target+' listing here. Showing the usual target.'
  const fish=target && (!s.more || listed)?target[0].toUpperCase()+target.slice(1):s.target
  quarry=fish
  guide=advice(current,fish)
  $('fish').value=[...$('fish').options].some(o=>o.value===target)?target:''
  $('bigScore').className='score big '+(over(current)?'over':tone(n))
  $('bigScore').innerHTML=over(current)?'<b>–</b><span>Day over</span>':'<b>'+n+'</b><span>'+grade(n)+'</span>'
  $('spotName').textContent=s.name
  $('spotPlace').textContent=s.place
  $('facts').innerHTML='<div>'+icon('clock')+'<span>Best time<b>'+guide.time+'</b></span></div>'+(b?'<div>'+icon(sky(b)[0])+'<span>'+sky(b)[1]+'<b>'+b.air+'°F</b></span></div><div>'+icon('refresh')+'<span>Wind<b>'+b.dir+' '+b.wind+' mph</b></span></div>':'')+'<div>'+icon('fish')+'<span>Target<b>'+esc(fish)+'</b></span></div>'
  $('reportHero').dataset.light=!b?'day':b.hour*60<current.dawn+120?'dawn':b.hour*60>current.dusk-150?'dusk':'day'
  $('days').replaceChildren(...data.weather[index].daily.time.slice(3).map((date,d)=>{
    const p=list(d)[index],m=points(p),done=over(p),btn=document.createElement('button')
    btn.innerHTML='<span>'+(d===0?'Today':d===1?'Tomorrow':dateLabel(date).split(',')[0])+'</span><b>'+(done?'–':m)+'</b>'
    btn.className=done?'over':tone(m)
    btn.setAttribute('aria-pressed',d===day)
    btn.setAttribute('aria-label',dateLabel(date)+(done?', no daylight left':', score '+m))
    btn.onclick=()=>{day=d;$('notice').textContent='';render()}
    return btn
  }))
  hours()
  $('report').innerHTML=(/trout/i.test(fish)?'<img class="trout" alt="Rainbow trout" src="trout.webp" width="640" height="213">':'')+
    '<p class="intro">'+(over(current)?'Today’s good light is gone. Pick another day above.':(b?'':'<b>Hold off.</b> ')+esc(guide.why))+'</p>'+
    '<div class="tabs">'+tabs.map(t=>'<button>'+esc(t)+'</button>').join('')+'</div><div id="detail"></div>'
  document.querySelectorAll('.tabs button').forEach((btn,i)=>btn.onclick=()=>{active=i;details()})
  details()
  locate(s)
  resources()
  coast(s)
  $('nearPanel').hidden=all.length<2
  $('alternatives').replaceChildren(...[...all].sort((a,b)=>points(b)-points(a)).map(x=>{
    const m=points(x),btn=document.createElement('button')
    btn.className='choice'
    if(x===current) btn.setAttribute('aria-current','true')
    btn.innerHTML='<span class="score mini '+tone(m)+'"><b>'+m+'</b></span><span><b>'+esc(x.spot.name)+'</b><small>'+(x.best?clock(x.best.hour)+' – '+clock(x.best.end):'No good window')+' · '+kindName[x.spot.kind]+'</small></span>'
    btn.onclick=()=>{selected=String(all.indexOf(x));$('notice').textContent='';render();window.scrollTo({top:0,behavior:'smooth'})}
    return btn
  }))
  if(colorado() && stock){
    const own=stock.reports.filter(r=>spots.some(s=>s.stock===r.name))
    const rows=[...own,...stock.reports.filter(r=>!own.includes(r))].slice(0,Math.max(4,Math.min(6,own.length)))
    $('stockNear').innerHTML=table(rows.map(r=>[r.name,dateLabel(r.date)]))
  }
  conditions(zone)
  drawFavorites()
  if(location.hash!==viewLink()) dropLink()
}
// NOAA estimates only for salt water: inland bays have no tide station nearby.
let coastSpot
function coast(s){
  if(coastSpot===s) return
  coastSpot=s
  regional=()=>null
  const table=tides[spots.indexOf(s)]
  const state=s.kind!==3?null:!table?s.state:table.length?table[0].state:null
  coastalPanel(s,state,fn=>{if(coastSpot===s) regional=fn})
}
const sky=b=>b.code>=71 && b.code<=77?['snow','Snow']:b.code>=51?['rain','Rain likely']:b.cloud>70?['cloud','Mostly cloudy']:b.cloud>25?['cloud','Partly cloudy']:['sun','Mostly clear']
function hours(){
  const {rows,best:b,dawn,dusk}=current
  const shown=rows.filter(r=>r.hour*60+30>=dawn-60 && r.hour*60+30<=dusk+60)
  const say=r=>clock(r.hour)+' · '+(r.score<0?'hold off':'score '+Math.max(1,Math.min(99,r.score)))+' · '+r.air+'°F · wind '+r.dir+' '+r.wind+' mph · '+r.rain+'% rain'
  const note=document.createElement('p')
  const rest=b?'Best two hours: '+clock(b.hour)+' – '+clock(b.end):'No good two-hour window'
  note.textContent=rest
  const bars=document.createElement('div')
  bars.className='bars'
  bars.append(...shown.map((r,i)=>{
    const btn=document.createElement('button')
    const n=Math.max(0,Math.min(99,r.score))
    btn.className=b && r.hour>=b.hour && r.hour<b.end?'best':''
    btn.style.setProperty('--h',Math.max(3,n))
    btn.setAttribute('aria-label',say(r))
    btn.innerHTML='<i></i><span>'+(i%3===0?clock(r.hour).replace(' ','').toLowerCase():'')+'</span>'
    btn.onpointerenter=btn.onfocus=btn.onclick=()=>{note.textContent=say(r)}
    btn.onpointerleave=btn.onblur=()=>{note.textContent=rest}
    return btn
  }))
  $('hours').replaceChildren(note,bars)
}
function details(){
  const g=guide,p=current,s=p.spot
  const content=[
    line('Where to cast',g.start)+line('When to move',g.move)+line('Weeds & snags',g.cover)+'<details><summary>How to fish throughout the day</summary>'+esc(g.sun)+table(g.schedule)+'<small>Likely patterns only. Recheck wind, shade and water temperature on site.</small></details>',
    line('Start with',g.setup)+line('Retrieve',g.move)+line('Avoid snags',g.cover),
    line('Species',s.species)+(s.size?line('Size',s.size):'')+line('Season',g.season)+(colorado()?line('Stocking',g.stocking):''),
    line('Access',s.access)+line('Boat or bank',g.craft)+line('Ice outlook',g.iceText)]
  $('detail').innerHTML=content[active]+(notes?'<details><summary>From your notes (unverified)</summary>'+esc(relevantNotes(notes,question,s).slice(0,700))+'</details>':'')+
    '<small>Estimates to plan with. Check rules, closures and conditions before you go.</small>'
  document.querySelectorAll('.tabs button').forEach((btn,i)=>btn.setAttribute('aria-pressed',i===active))
}
function conditions(zone){
  const {best:b,rows,dawn,dusk,flow,water,date,spot}=current
  const metrics=[]
  let top=''
  if(b){
    const [img,label]=sky(b)
    top='<div class="weather">'+icon(img)+'<strong>'+b.air+'°F</strong><div>'+label+'<br>'+dateLabel(date)+' at '+clock(b.hour)+'</div></div>'
    metrics.push(['Wind',b.dir+' '+b.wind+' mph · gusts '+b.gust+' mph'],['Precipitation',b.rain+'% chance'],['Pressure',Math.round(b.pressure)+' hPa · '+(b.delta>0?'+':'')+b.delta.toFixed(1)+' in 3h'])
  }
  const pills=[['Sunrise',fmt(dawn)],['Sunset',fmt(dusk)],['Golden AM',fmt(dawn)+' – '+fmt(dawn+60)],['Golden PM',fmt(dusk-60)+' – '+fmt(dusk)]]
  // Same 0.5 hPa per 3h cut-off the guide text uses for "nearly steady".
  if(b && Number.isFinite(b.delta)) pills.push(['Pressure',Math.abs(b.delta)<0.5?'→ Steady':b.delta>0?'↑ Rising':'↓ Falling'])
  top+='<ul class="pills">'+pills.map(p=>'<li><span>'+p[0]+'</span> <b>'+p[1]+'</b></li>').join('')+'</ul>'
  if(spot.kind===0){
    metrics.push(['River temp',water==null?'Gauge unavailable':water+'°F at '+stamp(data.gauge.waterTime,zone)],['River flow',flow==null?'Gauge unavailable':flow+' cfs at '+stamp(data.gauge.flowTime,zone)])
  }
  if(spot.kind===3){
    const events=current.tides.filter(t=>t.date===date)
    metrics.push(['NOAA tides',events[0]?.station||(tides[spots.indexOf(spot)]?'No nearby predictions':'Unavailable. Refresh to try again.')])
    events.forEach(t=>metrics.push([t.type==='H'?'High':'Low',fmt(t.minutes)+' · '+t.feet.toFixed(1)+' ft MLLW']))
  }
  $('conditions').innerHTML=top+table(metrics)+(spot.kind===0 && water==null?'<p class="hint">The river gauge did not answer, so this score uses weather only. <button class="link" id="gaugeRetry">Retry</button></p>':'')+'<details><summary>Hourly forecast</summary>'+
    table([['Time','Air','Wind','Gust','Precip.'],...rows.map(r=>[clock(r.hour),r.air+'°F',r.wind+' mph',r.gust+' mph',r.rain+'%'])])+
    esc(guide.pressure)+'</details><small>Updated '+stamp(fetched,zone)+' · '+esc(zone)+'<br><a href="https://open-meteo.com/">Open-Meteo</a>'+
    (spot.kind===0?' · <a href="https://waterdata.usgs.gov/monitoring-location/USGS-07099400/">USGS</a> · <a href="https://dwr.state.co.us/Tools/StationsLite/ARKPUECO">Colorado DWR</a>':'')+'</small>'
  if($('gaugeRetry')) $('gaugeRetry').onclick=()=>load()
}

$('period').onchange=()=>{if(data) render()}
$('fish').onchange=()=>{target=$('fish').value||null;$('notice').textContent='';if(data) render()}

$('question').onkeydown=e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing){
    e.preventDefault()
    $('ask').requestSubmit()
  }
}
$('research').onclick=()=>ask(true)
$('ask').onsubmit=e=>{
  e.preventDefault()
  ask(false)
}
const layout=a=>typeof a==='string'?esc(a):'<b>'+esc(a.title)+'</b>'+a.rows.map(r=>line(...r)).join('')+(a.table?table(a.table):'')
const upgrade=msg=>{
  const small=document.createElement('small'),btn=document.createElement('button')
  btn.className='link'
  btn.textContent=key||pairing?'AI settings':'Connect AI'
  btn.onclick=()=>$('settings').showModal()
  small.append(msg+' ',btn)
  return small
}
// Questions asked before a water is chosen still get an answer.
async function askAnywhere(q){
  const place=question.match(/\b(?:in|near|around)\s+([a-z .'-]{3,40})/i)?.[1]?.trim().split(/ tomorrow| today| tonight| this | next | on /i)[0]
  if(place && !/^(me|here|winter|spring|summer|fall|the )/i.test(place)){
    const text=question
    $('notice').textContent='Looking up '+place+'…'
    try{
      const [hit]=await searchPlaces(place)
      if(hit) return hit.type==='town'?openArea(hit,text):openWater(hit)
    }catch{}
    $('notice').textContent='We couldn’t find “'+place+'”. Search for a nearby town above.'
    return
  }
  return general(q,'Pick a water above for a local answer.')
}
async function general(q,msg){
  const answer=$('answer'),topic=classify(q)
  answer.hidden=false
  answer.textContent='Thinking…'
  let text=''
  if(key||pairing) try{
    const reply=await askAI(key,pairing,{question,research:false,spot:'General question, no location set',pins:[],notes:share?notes.slice(0,5000):''},AbortSignal.timeout(115000))
    if(reply) text=parseAnswer(reply,[]).answer
  }catch{}
  answer.textContent=text||generalAnswer(topic,q,new Date().getMonth(),stock)
  answer.append(upgrade(msg))
}
async function ask(research){
  if(!research){
    question=$('question').value.trim()
    if(!question) return
    if(!home() && /\bpueblo\b|\brunyon lake\b/i.test(question)) return openArea({name:'Pueblo',state:'CO',pin:[38.2545,-104.6091]},question)
    if(!spots.length) return askAnywhere(question.toLowerCase())
  }
  const cloud=!!(key||pairing)
  if(!spots.length){$('notice').textContent='Pick a water first, then search for recent reports.';$('welcome').scrollIntoView();return}
  if(!data && !cloud) return general(research?'recent stocking':question.toLowerCase(),'This is general advice until the forecast for your spot loads.')
  if(!data){$('notice').textContent='The forecast is still loading. Try again in a moment.';return}
  question=research?'Research recent fishing reports, access and fishing methods for '+current.spot.name+' near '+area+'.':question
  const q=question.toLowerCase()
  let spec
  try{spec=request(research?'':q,data.weather[0].daily.time.slice(3),day,$('period').value)}
  catch(err){$('notice').textContent=err.message;return}
  const other=q.match(/\b(?:in|near|around)\s+([a-z .'-]{3,40})/i)?.[1]?.trim().split(/ tomorrow| today| tonight| this | next | on /)[0]
  if(!research && other && !(home() && /pueblo|arkansas|runyon|colorado/.test(other)) && !/^(me|here|the )/.test(other) && !area.toLowerCase().includes(other) && !spots.some(s=>s.name.toLowerCase().includes(other)) && /where|best (spot|place)|places to fish/.test(q)){
    spots=[]
    return askAnywhere(q)
  }
  day=spec.day
  $('period').value=spec.period
  if(home() && !research && spec.kind!=null){
    const at=spots.findIndex(s=>s.more && s.kind===spec.kind)
    if(at>=0) selected=String(at)
  }else if(!research && (/where should i (fish|go)|best place|best spot|which (lake|spot)/.test(q)||home() && spec.target)) selected='all'
  if(!research && spec.target) target=spec.target
  const topic=research && !cloud?'fish':classify(q)
  active=({ice:3,safety:3,boat:3,fish:2,tackle:1})[topic]??0
  $('notice').textContent=''
  render()
  const p=current,s=p.spot,g=guide
  const answer=$('answer')
  answer.hidden=false
  const parts=relevantNotes(notes,question,s)
  const stocked=colorado()?(stock?.reports||[]).filter(r=>!home()||/runyon|pueblo|arkansas/i.test(r.name)).slice(0,8):[]
  const candidateList=research?options.filter(c=>c.name===s.name):options
  const logs=catchContext(candidateList,p.date)
  const candidates=[...candidateList,...logs.newPins]
  const mrip=regional(q)
  const local=mrip && (topic==='fish'||/noaa|mrip/.test(q))?'NOAA marine survey • '+mrip.scope+' '+mrip.periods[0].period+' • '+mrip.periods[0].estimates.map(c=>c.species+' ≈ '+c.fish.toLocaleString('en-US')).join(', '):localAnswer(topic,p,g,stocked,research?'stocking':q,{fish:quarry,score:points(p),parts:breakdown(data.rules,p)})
  const fallback=msg=>{
    answer.innerHTML=layout(local)+(parts?'<p><b>From your notes (unverified)</b> '+esc(parts.slice(0,300))+'</p>':'')
    if(logs.reports.length){
      const r=logs.reports[0]
      answer.append(document.createElement('br'),'Similar log • '+r.water+' '+r.date+' at '+r.localTime+' • '+r.fish+' caught. '+r.tackle)
      if(logs.newPins.length) mapPicks(logs.newPins.map(c=>({...c,why:'Public catch under similar conditions. Verify access.'})))
    }
    if(msg) answer.append(upgrade(msg))
  }
  // Without a cloud key, only questions the guide can't place go to the browser's own AI.
  if(!cloud && research) return fallback('Searching the web for recent reports needs connected AI. This is what the guide has on file.')
  if(!cloud && topic!=='unknown') return fallback('')
  const controller=new AbortController()
  pending=controller
  $('research').disabled=$('submit').disabled=true
  answer.textContent=research?'Searching public Facebook posts, forums and local reports for '+s.name+'…':'Consulting the guide…'
  const cancel=document.createElement('button')
  cancel.textContent='Cancel'
  cancel.onclick=()=>{controller.abort();answer.textContent='Request canceled.'}
  answer.append(' ',cancel)
  if(research) answer.scrollIntoView({block:'nearest'})
  const context={question,location:area,requestedSpecies:target,spot:s,date:p.date,period:spec.period,window:p.best,waterF:p.water,flowCfs:p.flow,guide:g,
    research,pins:candidates,anglerReports:logs.reports,noaaMRIP:mrip,priorReports:!research && researchNotes.name===s.name?researchNotes.sources.map(x=>x.finding.slice(0,200)):[],
    nearbyStock:stocked,
    tides:p.tides.filter(t=>t.date===p.date),notes:!research && ((!key&&!pairing)||share)?parts.slice(0,3000):''}
  try{
    const text=await askAI(key,pairing,context,AbortSignal.any([controller.signal,AbortSignal.timeout(225000)]))
    if(controller.signal.aborted) return
    if(text){
      const result=parseAnswer(text,candidates)
      answer.innerHTML='<b>'+(pairing?'Gemini':key?'Groq AI':'Browser AI')+(research?' • Spot research':' • Fishing advice')+'</b>'+esc(result.answer)
      mapPicks(result.pins)
      if(result.pins.length){
        const show=document.createElement('button')
        show.className='link'
        show.textContent='See '+result.pins.length+' AI map pick'+(result.pins.length===1?'':'s')+' »'
        show.onclick=()=>$('mapSlot').scrollIntoView({block:'start'})
        answer.append(document.createElement('br'),show)
      }
      if(research){
        researchNotes={name:s.name,sources:result.sources}
        if(!result.sources.length) answer.append(' No source links returned. Treat this as unverified.')
        for(const src of result.sources){
          const link=document.createElement('a')
          link.textContent=src.title+' • '+new URL(src.url).hostname
          link.href=src.url
          link.target='_blank'
          link.rel='noopener noreferrer'
          const paragraph=document.createElement('p')
          paragraph.append(link,' ('+src.date+')',document.createElement('br'),src.finding)
          answer.append(paragraph)
        }
        answer.append(document.createElement('br'),'Check original posts and dates. AI summaries and links may be inaccurate.')
      }
      if(topic==='ice') answer.append(document.createElement('br'),g.iceText)
    }else fallback('Want a deeper answer?')
  }catch(err){
    if(!controller.signal.aborted) fallback('AI did not answer. '+err.message)
  }finally{
    if(pending===controller){pending=null;$('research').disabled=$('submit').disabled=false}
  }
}

setupMap({posts:allPosts,spots:()=>spots,stock:()=>stock,plan:openWater,log:w=>compose('trip',{water:w}),open:openReports,star,starred:isFavorite})
initForum({near:()=>current?[current.spot,...spots]:spots,restored(){drawFavorites();scoreFavorites(true)},show(p){
  location.hash='map'
  setTimeout(()=>{
    map.setView(p.pin||p.water.center,p.pin?16:13,{animate:false})
    pick({name:p.water.name,kind:1,pin:p.water.center,state:'',size:1})
  },50)
}})
route()
json('stock.json').then(s=>{stock=s;stockTable()}).catch(stockTable)
drawFavorites()
const last=store.get('place')
// A damaged saved place keeps the search hero instead of an empty spot header.
if(!openLink() && last?.area && last.spots?.length && (!last.choice || last.choice==='all' || last.spots[last.choice])) try{
  area=last.area
  spots=last.spots.map(s=>pueblo.some(p=>p.name===s.name)?{...pueblo.find(p=>p.name===s.name),state:'CO'}:toSpot(s))
  reset(last.choice)
}catch{store.set('place',null)}
// Opening a water scores the saved ones too.
if(!spots.length) scoreFavorites()
window.addEventListener('storage',e=>{if(e.key==='nf.favorites') drawFavorites()})
const online=()=>{$('offline').hidden=navigator.onLine}
window.addEventListener('online',()=>{online();if(alone) openWater(shownSpot(),viewNow());else if(spots.length) load();else scoreFavorites()})
window.addEventListener('offline',online)
online()
if('serviceWorker' in navigator) navigator.serviceWorker.register('sw.js').catch(()=>{})
