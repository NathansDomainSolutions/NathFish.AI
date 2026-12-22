import {classify,localAnswer} from './questions.mjs'
import {bridge,parseAnswer} from './ai.mjs'
import {initForum,catchContext} from './forum.mjs'
import {marineMap,coastalPanel} from './marine.mjs'
import {pueblo,clock,dateLabel,request,advice,plan,stockURL,relevantNotes} from './guide.mjs'
import {askAI,json,gauges,forecast,tideTable} from './data.mjs'

const $=id=>document.getElementById(id)
const esc=value=>String(value).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;')
const icon=name=>'<img alt="" src="icons/'+name+'.png">'
const line=(name,text)=>'<p><b>'+name+'</b> '+esc(text)+'</p>'
const table=rows=>'<table>'+rows.map(row=>'<tr>'+row.map(x=>'<td>'+esc(x)+'</td>').join('')+'</tr>').join('')+'</table>'
const fmt=m=>clock(Math.floor(m/60)).replace(' ',':'+String(m%60).padStart(2,'0')+' ')
const stamp=(d,zone)=>new Date(d).toLocaleTimeString('en-US',{timeZone:zone,hour:'numeric',minute:'2-digit'})
const tabs=['Game plan','Bait & tackle','Fish & stocking','Access & ice']
let regional=()=>null, queued=''
const engine=WebAssembly.instantiateStreaming(fetch('angler.wasm')).then(w=>w.instance.exports)
let spots=[], data, stock, tides=[], current, guide, target, active=0, day=1, key='', notes='', share=false
let requestID=0, pending, question='', selected='all', fetched, area='', pairing='', options=[],researchNotes=''

for(const modal of document.querySelectorAll('dialog')){
  const close=document.createElement('button')
  close.textContent='Close ×'
  close.className='close'
  close.onclick=()=>modal.close()
  modal.append(close)
}
document.querySelectorAll('[data-open]').forEach(btn=>btn.onclick=()=>{
  if(btn.dataset.open==='settings') $('key').value=$('code').value=''
  $(btn.dataset.open).showModal()
})
$('print').onclick=()=>window.print()
$('location').onclick=()=>$('places').showModal()
$('connect').onsubmit=e=>{
  e.preventDefault()
  if(!$('key').value.trim()) return
  key=$('key').value.trim()
  pairing=''
  $('key').value=''
  $('settings').close()
  mode()
  $('notice').textContent='Groq connected for this tab. Ask a question to generate an answer.'
}
$('disconnect').onclick=()=>{
  key=pairing=''
  pending?.abort()
  $('settings').close()
  mode()
  $('notice').textContent='Cloud AI disconnected.'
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
    $('notice').textContent='Gemini is ready. Ask a question or choose Research this spot.'
  }catch{$('mode').textContent='Pairing failed. Check the code and allow local network access for this site, or use the PC version.'}
}
async function mode(){
  let native=false
  try{native=globalThis.LanguageModel && await LanguageModel.availability()==='available'}catch{}
  $('mode').textContent=pairing?'Gemini via Antigravity':key?'Groq selected • GPT-OSS 120B':native?'Your browser’s on-device AI is available.':'The built-in guide uses fishing rules and live conditions. Connect Gemini or Groq for open-ended answers and web research.'
  $('submit').textContent=pairing?'Ask Gemini »':key || native?'Ask AI »':'Ask Guide »'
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
    $('fileInfo').textContent='Review the imported text, then select Use notes.'
  }catch(e){$('fileInfo').textContent=e.message}
  $('files').value=''
}
$('applyNotes').onclick=()=>{
  notes=$('memo').value.trim()
  share=$('share').checked
  $('count').textContent=notes?' (loaded)':''
  $('notes').close()
  if(data) render()
  $('notice').textContent=notes?'Notes loaded. Ask a question to use them.':'Notes cleared.'
}
$('clear').onclick=()=>{
  $('memo').value=$('fileInfo').textContent=''
  $('share').checked=false
  $('applyNotes').click()
}
function stockTable(){
  const rows=stock?.reports.filter(x=>x.name.toLowerCase().includes($('search').value.toLowerCase())) || []
  $('stockDate').innerHTML=(stock?'Checked '+stock.checked.slice(0,10)+' · ':'Report unavailable · ')+'<a href="'+stockURL+'">Official CPW report</a>'
  $('results').innerHTML=rows.length?table([['Water','Report date'],...rows.map(r=>[r.name,r.date])]):'No entries found.'
}
$('search').oninput=stockTable

const map=L.map('map',{scrollWheelZoom:false}).setView([39,-97],3)
marineMap(map,'marineGuide')
map.attributionControl.setPrefix(false)
L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(map)
const marker=L.marker([0,0],{icon:L.divIcon({className:'pin',html:'<div class="marker"></div>',iconSize:[28,32],iconAnchor:[14,32],tooltipAnchor:[0,-32]})})
const extra=L.layerGroup().addTo(map)
function mapPicks(pins){
  if(!pins.length) return
  const panel=$('pins')
  panel.hidden=false
  panel.replaceChildren()
  marker.remove()
  const showPoint=point=>{
    $('copy').textContent=point.pin.join(', ')
    $('directions').href='https://www.google.com/maps/dir/?api=1&destination='+point.pin
  }
  pins.forEach((point,i)=>{
    const pin=L.marker(point.pin,{title:point.place,icon:L.divIcon({className:'number',html:String(i+1),iconSize:[25,25]})}).addTo(extra)
    pin.bindPopup('<b>'+esc(point.place)+'</b><br>'+esc(point.why))
    pin.on('click',()=>showPoint(point))
    const button=document.createElement('button')
    button.innerHTML='<b>'+(i+1)+'. '+esc(point.place)+'</b><br>'+esc(point.why)
    button.onclick=()=>{showPoint(point);map.setView(point.pin,16);pin.openPopup()}
    panel.append(button)
  })
  showPoint(pins[0])
  map.fitBounds(pins.map(point=>point.pin),{padding:[36,36],maxZoom:16})
}
function locate(spot){
  extra.clearLayers()
  marker.addTo(map)
  $('pins').hidden=true
  map.setView(spot.pin,spot.kind===2?16:14,{animate:false})
  marker.setLatLng(spot.pin).unbindTooltip().bindTooltip(esc(spot.name),{permanent:true,direction:'top',offset:[0,-5]})
  $('copy').textContent=spot.pin.join(', ')
  $('directions').href='https://www.google.com/maps/dir/?api=1&destination='+spot.pin
}
$('directions').hidden=true
$('near').onclick=()=>{
  $('locInfo').textContent='Waiting for your location…'
  const fail=()=>$('locInfo').textContent='Location unavailable. Search a town or choose a point on the map.'
  if(!navigator.geolocation) return fail()
  navigator.geolocation.getCurrentPosition(({coords})=>{
    $('locInfo').textContent='Pan to the water you want to fish.'
    expand(true)
    map.setView([coords.latitude,coords.longitude],13,{animate:false})
  },fail,{timeout:9000})
}
$('firstFind').onsubmit=e=>{e.preventDefault();searchTown($('firstCity').value)}
function searchTown(city){
  $('city').value=city
  $('places').showModal()
  $('find').requestSubmit()
}
$('pick').onclick=$('mapChoice').onclick=()=>{$('places').close();expand(true)}
$('goForum').onclick=()=>$('forum').click()
map.on('click',e=>{
  if(!$('mapPanel').classList.contains('large')) expand(true)
  map.setView(e.latlng,Math.min(17,Math.max(map.getZoom(),Math.min(map.getZoom()+4,13))))
})
$('copy').onclick=async()=>{
  const str=$('copy').textContent
  try{
    await navigator.clipboard.writeText(str)
    $('copy').textContent='Copied!'
    setTimeout(()=>{if($('copy').textContent==='Copied!') $('copy').textContent=str},1500)
  }catch{window.prompt('Copy coordinates',str)}
}
let town=''
function expand(open){
  $('mapPanel').classList.toggle('large',open)
  $('expand').textContent=open?'Close map ×':'Enlarge map'
  document.querySelector('.mapedit').hidden=!open
  document.body.style.overflow=open?'hidden':''
  map.invalidateSize()
  if(!open){
    town=''
    if(map.hasLayer(marker)) map.setView(marker.getLatLng(),current?.spot.kind===2?16:14)
  }
  $('expand').focus({preventScroll:true})
}
initForum((coords,name)=>{
  $('waterName').value=name||''
  expand(true)
  map.setView(coords,16,{animate:false})
})
$('expand').onclick=()=>expand(!$('mapPanel').classList.contains('large'))
document.addEventListener('keydown',e=>{if(e.key==='Escape' && $('mapPanel').classList.contains('large')) expand(false)})
$('find').onsubmit=async e=>{
  e.preventDefault()
  $('reset').hidden=!/\bpueblo\b|^8100[1-9]/i.test($('city').value)
  $('towns').textContent='Looking up towns…'
  try{
    const result=await json('https://geocoding-api.open-meteo.com/v1/search?count=8&name='+encodeURIComponent($('city').value.trim().split(',')[0]))
    $('towns').textContent=result.results?'':'No matching towns. Try the nearest city.'
    for(const r of result.results||[]){
      const btn=document.createElement('button')
      btn.textContent=[r.name,r.admin1,r.country_code].filter(Boolean).join(', ')
      btn.onclick=()=>{
        if(r.name==='Pueblo'&&r.admin1==='Colorado'){ $('reset').click();return }
        town=r.name
        $('places').close()
        expand(true)
        map.setView([r.latitude,r.longitude],12,{animate:false})
      }
      $('towns').append(btn)
    }
  }catch{$('towns').textContent='Town lookup failed. Try again or pan the spot map.'}
}
$('pin').onclick=()=>{
  const center=map.getCenter()
  area=town||'Custom pin'
  spots=[{kind:+$('type').value,pin:[+center.lat.toFixed(5),+center.wrap().lng.toFixed(5)],name:$('waterName').value.trim()||area,place:'Your map pin • Verify access',target:'Local fish',species:'Unknown at this pin',access:'Check ownership, access and local fishing rules.'}]
  $('waterName').value=''
  expand(false)
  reset()
}
$('reset').onclick=()=>{
  area='Pueblo, CO'
  spots=pueblo
  $('places').close()
  reset()
  window.scrollTo(0,0)
}
async function reset(){
  pending?.abort()
  const resume=queued && queued===$('question').value.trim()
  queued=''
  regional=()=>null
  $('coast').hidden=true
  if(!resume) $('question').value=''
  $('welcome').hidden=$('welcomeForum').hidden=true
  $('directions').hidden=$('reportPanel').hidden=$('weatherPanel').hidden=false
  $('resources').hidden=spots!==pueblo
  researchNotes=''
  selected='all'
  target=null
  question=''
  day=1
  active=0
  $('period').value='Morning'
  $('area').textContent=area
  $('spot').replaceChildren()
  if(spots===pueblo) $('spot').add(new Option('Best spot near Pueblo','all'))
  spots.forEach((s,i)=>$('spot').add(new Option(s.name,i)))
  locate(spots[0])
  current=data=null
  $('other').hidden=true
  $('report').innerHTML='<p class="pad">Comparing fishing windows…</p>'
  $('conditions').textContent='Loading forecast…'
  await load()
  if(resume && data) ask(false)
}
async function load(){
  const id=++requestID
  $('notice').textContent='Checking conditions…'
  $('refresh').disabled=true
  try{
    const [weather,gauge,snapshot,rules]=await Promise.all([forecast(spots),spots===pueblo?gauges():{},json('stock.json').catch(()=>null),engine])
    const tide=spots[0].kind===3?await tideTable(spots[0].pin,weather[0].daily.time,weather[0].timezone).catch(()=>[]):[]
    if(id!==requestID) return
    data={weather,gauge,rules}
    await coastalPanel(spots[0],tide[0]?.state,fn=>{if(id===requestID) regional=fn})
    if(id!==requestID) return
    stock=snapshot || stock
    stockTable()
    tides=tide
    fetched=new Date()
    const dates=weather[0].daily.time.slice(3)
    $('day').replaceChildren(...dates.map((d,i)=>new Option(i===0?'Today':i===1?'Tomorrow':dateLabel(d),i)))
    $('day').value=day
    $('notice').textContent=''
    render()
  }catch(e){
    if(id!==requestID) return
    $('notice').textContent='Update failed. '+(data?'Showing the previous report from '+fetched.toLocaleTimeString()+'.':'Check your connection and press Refresh. '+e.message)
    if(!data) $('conditions').textContent=$('report').textContent='No current forecast available.'
  }finally{if(id===requestID) $('refresh').disabled=false}
}
$('refresh').onclick=load
setInterval(()=>{if(spots.length && !document.hidden && !pending && !$('mapPanel').classList.contains('large')) load()},900000)
document.addEventListener('visibilitychange',()=>{if(!document.hidden && fetched && Date.now()-fetched>900000) load()})

function render(){
  pending?.abort()
  pending=null
  $('submit').disabled=false
  $('research').disabled=false
  const zone=data.weather[0].timezone
  const now=+new Date().toLocaleString('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'})
  const all=spots.map((s,i)=>plan(data.rules,s,{weather:data.weather[i],...data.gauge},day,$('period').value,
    stock?.reports.find(r=>r.name===s.stock),now,tides))
  const choices=all.filter(p=>!target || p.spot.species.toLowerCase().includes(target))
  const list=choices.length?choices:all
  const sorted=[...list].sort((a,b)=>(b.best?.score??-1)-(a.best?.score??-1))
  current=all[selected]||sorted[0]
  options=(selected==='all'?list:[current]).filter(p=>p.best).flatMap(p=>{
    const s=p.spot
    return [[s.place,...s.pin],...(s.more||[])].map(([place,lat,lon],i)=>({
      id:String(s.kind)+String.fromCharCode(97+i),name:s.name,pin:[lat,lon],place,window:clock(p.best.hour)+' to '+clock(p.best.end),
      hour:p.best.hour,pressure:p.best.pressure,wind:p.best.wind,air:p.best.air,species:s.species,water:p.water,flow:p.flow,stock:p.stock
    }))
  })
  const {spot:s,best:b}=current
  if(spots===pueblo && target && !s.species.toLowerCase().includes(target)) $('notice').textContent='No verified '+target+' listing for this selection. Showing the usual target.'
  const fish=target && (spots!==pueblo || s.species.toLowerCase().includes(target))?target[0].toUpperCase()+target.slice(1):s.target
  guide=advice(current,fish)
  if(spots===pueblo) $('spot').value=selected
  $('day').value=day
  $('report').innerHTML='<div class="title"><div><h3>'+esc(s.name)+'</h3><p>'+icon('flag_red')+esc(s.place)+'</p></div>'+
    (/trout/i.test(fish)?'<img class="trout" alt="Rainbow trout" src="trout.png">':'')+'</div>'+
    '<div class="quick"><div>'+icon('date')+'Fishing date<strong>'+dateLabel(current.date)+'</strong></div><div>'+icon('time')+'Best time<strong>'+guide.time+'</strong></div><div>'+icon('anchor')+'Target fish<strong>'+esc(fish)+'</strong></div></div>'+
    '<div id="answer" hidden class="answer" role="status"></div><div class="intro">'+(b?'<b>Why here?</b> ':'<b>Hold off.</b> ')+esc(guide.why)+'</div>'+
    '<div class="tabs">'+tabs.map(t=>'<button>'+t+'</button>').join('')+'</div><div id="detail"></div>'
  document.querySelectorAll('.tabs button').forEach((btn,i)=>btn.onclick=()=>{active=i;details()})
  details()
  locate(s)
  $('other').hidden=all.length<2
  $('alternatives').innerHTML=all.filter(x=>x!==current).map(x=>'<div class="choice"><button class="link" data-spot="'+all.indexOf(x)+'">'+esc(x.spot.name)+'</button><span>'+advice(x,x.spot.target).time+'</span></div>').join('')
  document.querySelectorAll('[data-spot]').forEach(btn=>btn.onclick=()=>{
    $('spot').value=btn.dataset.spot
    $('spot').onchange()
    $('report').scrollIntoView({block:'nearest'})
  })
  conditions(zone)
}
function details(){
  const g=guide,p=current,s=p.spot
  const content=[
    line('Where to cast',g.start)+line('When to move',g.move)+line('Weeds & snags',g.cover)+'<details><summary>How to fish throughout the day</summary>'+esc(g.sun)+table(g.schedule)+'<small>Likely patterns only. Recheck wind, shade and water temperature on site.</small></details>',
    line('Start with',g.setup)+line('Retrieve',g.move)+line('Avoid snags',g.cover),
    line('Species',s.species)+line('Size',s.size||'No verified size information.')+line('Season',g.season)+line('Stocking',s.stock?g.stocking:'No local stocking feed at this pin.')+'<p><a href="'+stockURL+'">Check the latest CPW report</a></p>',
    line('Access',s.access)+line('Boat or bank',g.craft)+line('Ice outlook',g.iceText)]
  $('detail').innerHTML=content[active]+(notes?'<details><summary>Imported notes • unverified</summary>'+esc(relevantNotes(notes,question,s).slice(0,700))+'</details>':'')+
    '<small>Planning estimates only. Check regulations, closures and current conditions.</small>'
  document.querySelectorAll('.tabs button').forEach((btn,i)=>btn.setAttribute('aria-pressed',i===active))
}
function conditions(zone){
  const {best:b,rows,dawn,dusk,flow,water,date,spot}=current
  const metrics=[]
  let top=''
  if(b){
    const [img,label]=b.code>=71 && b.code<=77?['snow','Snow']:b.code>=51?['rain','Precipitation']:b.cloud>70?['clouds','Mostly cloudy']:b.cloud>25?['cloudy','Partly cloudy']:['sun','Mostly clear']
    top='<div class="weather">'+icon('weather_'+img)+'<strong>'+b.air+'°F</strong><div>'+label+'<br>'+dateLabel(date)+' at '+clock(b.hour)+'</div></div>'
    metrics.push(['Wind',b.dir+' '+b.wind+' mph · gusts '+b.gust+' mph'],['Precipitation',b.rain+'% chance'],['Pressure',Math.round(b.pressure)+' hPa · '+(b.delta>0?'+':'')+b.delta.toFixed(1)+' in 3h'])
  }
  metrics.push(['Sunrise / sunset',fmt(dawn)+' / '+fmt(dusk)])
  if(spot.kind===0){
    metrics.push(['River temp',water==null?'Unavailable':water+'°F at '+stamp(data.gauge.waterTime,zone)],['River flow',flow==null?'Unavailable':flow+' cfs at '+stamp(data.gauge.flowTime,zone)])
  }else metrics.push(['Water temp','No local reading'])
  if(spot.kind===3){
    const events=tides.filter(t=>t.date===date)
    metrics.push(['NOAA tides',events[0]?.station||'No nearby predictions'])
    events.forEach(t=>metrics.push([t.type==='H'?'High':'Low',fmt(t.minutes)+' · '+t.feet.toFixed(1)+' ft MLLW']))
  }
  $('conditions').innerHTML=top+table(metrics)+'<details><summary>Hourly forecast</summary>'+
    table([['Time','Air','Wind','Gust','Precip.'],...rows.map(r=>[clock(r.hour),r.air+'°F',r.wind+' mph',r.gust+' mph',r.rain+'%'])])+
    esc(guide.pressure)+'</details><small>Updated '+stamp(fetched,zone)+' · '+esc(zone)+'<br><a href="https://open-meteo.com/">Open-Meteo</a>'+
    (spot.kind===0?' · <a href="https://waterdata.usgs.gov/monitoring-location/USGS-07099400/">USGS</a> · <a href="https://dwr.state.co.us/Tools/StationsLite/ARKPUECO">Colorado DWR</a>':'')+'</small>'
}
for(const id of ['spot','day','period']) $(id).onchange=()=>{
  if(!data) return
  selected=$('spot').value
  day=+$('day').value
  target=null
  $('notice').textContent=''
  $('question').value=''
  render()
}

$('question').onkeydown=e=>{
  if(e.key==='Enter' && !e.shiftKey && !e.isComposing){
    e.preventDefault()
    $('ask').requestSubmit()
  }
}
document.querySelectorAll('[data-q]').forEach(btn=>btn.onclick=()=>{
  $('question').value=btn.dataset.q
  $('ask').requestSubmit()
})
$('research').onclick=()=>ask(true)
$('ask').onsubmit=e=>{
  e.preventDefault()
  ask(false)
}
async function ask(research){
  if(!research){
    question=$('question').value.trim()
    if(!question) return
    if(spots!==pueblo && /\bpueblo\b|\brunyon lake\b/i.test(question)){
      queued=question
      $('reset').hidden=false
      $('reset').click()
      return
    }
  }
  if(!spots.length){
    if(research){$('places').showModal();return}
    const place=question.match(/\b(?:in|near|around)\s+([a-z .'-]{3,40})/i)?.[1]?.trim().split(/ tomorrow| today| this | next | on /i)[0]
    if(place && !/near me|^me$/.test(place)){queued=question;searchTown(place)}
    else if(!research && /stock/i.test(question)) $('stock').showModal()
    else if(!research && (key||pairing||['knots','habits','release'].includes(classify(question.toLowerCase()))) && !/where|tomorrow|today|near me/i.test(question)){
      const topic=classify(question.toLowerCase())
      const fallback=['knots','habits','release'].includes(topic)?localAnswer(topic,{tides:[]},{},[],question.toLowerCase()):'Choose a location for local advice.'
      $('notice').textContent='Consulting the guide…'
      try{
        const text=await askAI(key,pairing,{question,research:false,spot:'General question, no location set',pins:[],notes:share?notes.slice(0,5000):''},AbortSignal.timeout(115000))
        $('notice').textContent=text?parseAnswer(text,[]).answer:fallback
      }catch{$('notice').textContent='Could not generate an answer. Check AI Settings.'}
    }else {queued=research?'':question;$('places').showModal()}
    return
  }
  if(research && !pairing && !key){
    $('settings').showModal()
    return
  }
  if(!data){$('notice').textContent='Wait for a forecast or press Refresh to try again.';return}
  question=research?'Research recent fishing reports, access and fishing methods for '+current.spot.name+' near '+area+'.':$('question').value.trim()
  if(!question) return
  const q=question.toLowerCase()
  let spec
  try{spec=request(research?'':q,data.weather[0].daily.time.slice(3),day,$('period').value)}
  catch(err){$('notice').textContent=err.message;return}
  const other=q.match(/\b(?:in|near|around)\s+([a-z .'-]{3,40})/i)?.[1]?.trim().split(/ tomorrow| today| this | next | on /)[0]
  if(other && !/pueblo|arkansas|runyon|colorado/.test(other) && !area.toLowerCase().includes(other) && /where|best (spot|place)|places to fish/.test(q)){
    queued=question
    $('city').value=other
    $('places').showModal()
    $('find').requestSubmit()
    return
  }
  day=spec.day
  $('period').value=spec.period
  if(spots===pueblo && !research){
    if(spec.kind!=null) selected=String(spec.kind)
    else if(/where|best place|best spot|which (lake|spot)|near pueblo/.test(q)||spec.target) selected='all'
  }
  if(!research) target=spec.target
  const topic=classify(q)
  active=({ice:3,boat:3,fish:2,tackle:1})[topic]??0
  $('notice').textContent=''
  render()
  const p=current,s=p.spot,g=guide
  const answer=$('answer')
  answer.hidden=false
  const parts=relevantNotes(notes,question,s)
  const nearby=spots===pueblo?stock?.reports.filter(r=>/runyon|pueblo|arkansas/i.test(r.name))||[]:[]
  const candidateList=research?options.filter(c=>c.name===s.name):options
  const logs=catchContext(candidateList,p.date)
  const candidates=[...candidateList,...logs.newPins]
  const mrip=regional(q)
  const local=mrip && (topic==='fish'||/noaa|mrip/.test(q))?'NOAA marine survey • '+mrip.scope+' '+mrip.periods[0].period+' • '+mrip.periods[0].estimates.map(c=>c.species+' ≈ '+c.fish.toLocaleString('en-US')).join(', '):localAnswer(topic,p,g,nearby,q)
  const fallback=msg=>{
    answer.innerHTML='<b>Field guide</b> '+esc(local)+(parts?'<p><b>From your notes (unverified)</b> '+esc(parts.slice(0,300))+'</p>':'')
    if(logs.reports.length){
      const r=logs.reports[0]
      answer.append(document.createElement('br'),'Similar log • '+r.water+' '+r.date+' at '+r.localTime+' • '+r.fish+' caught. '+r.tackle)
      if(logs.newPins.length) mapPicks(logs.newPins.map(c=>({...c,why:'Public catch under similar conditions. Verify access.'})))
    }
    const btn=document.createElement('button')
    btn.className='link'
    btn.textContent='AI settings'
    btn.onclick=()=>$('settings').showModal()
    const small=document.createElement('small')
    small.append(msg+' ',btn)
    answer.append(small)
  }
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
    nearbyStock:nearby,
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
        show.onclick=()=>$('mapPanel').scrollIntoView({block:'start'})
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
    }else fallback('For conversational answers, connect Gemini or Groq in')
  }catch(err){
    if(!controller.signal.aborted) fallback('AI unavailable. '+err.message)
  }finally{
    if(pending===controller){pending=null;$('research').disabled=$('submit').disabled=false}
  }
}
json('stock.json').then(s=>{stock=s;stockTable()}).catch(stockTable)
