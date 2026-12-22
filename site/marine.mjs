export const noaaURL='https://www.fisheries.noaa.gov/topic/recreational-fishing-data/access-recreational-data'
// Label anchors only. These are not sample locations, access points or fishing pins.
const anchors={ME:[44.2,-68.8],NH:[42.97,-70.65],MA:[41.87,-70.2],RI:[41.37,-71.51],CT:[41.17,-72.65],
  NY:[40.75,-73.2],NJ:[39.68,-74.19],DE:[38.81,-75.0],MD:[38.16,-75.17],VA:[37.13,-76.1],
  NC:[35.1,-75.96],SC:[32.9,-79.6],GA:[31.39,-81.22],'FL-A':[27.7,-80.1],'FL-G':[27.6,-82.9],
  AL:[30.2,-87.85],MS:[30.27,-88.96],LA:[29.3,-90.2],HI:[20.84,-157.0]}
const months=['','Feb','Apr','Jun','Aug','Oct','Dec']
const label=r=>r.state+' · '+r.coast
const period=p=>p.year+' Jan–'+months[p.throughMonth/2]+' ('+p.status+')'
const num=n=>Number(n).toLocaleString('en-US')
let dataset,turn=0
export async function surveys(){
  if(!dataset) dataset=await fetch('mrip.json',{signal:AbortSignal.timeout(10000)}).then(r=>r.json())
  return dataset.regions
}
export function nearestRegion(regions,kind,state,pin){
  if(kind!==3) return ''
  if(state==='FL'){
    const [lat,lon]=pin
    if(lat<25.45) return ''
    // shortcut: approximate Florida coast split, use official boundary polygons for finer attribution
    state=lon < -81.4?'FL-G':'FL-A'
  }
  return regions[state]?state:''
}
export function marineContext(regions,id,q){
  const region=regions[id]
  if(!region) return null
  return {scope:label(region)+' marine waters only. Includes releases. No site counts.',source:noaaURL,
    periods:region.periods.map(p=>({period:period(p),estimates:[...new Set([...p.catch.slice(0,4),
      ...p.catch.filter(c=>q.toLowerCase().includes(c.species.toLowerCase()))])].slice(0,6).map(c=>({species:c.species,fish:c.fish,psePercent:c.pse}))}))}
}
function showRegion(regions,id){
  const r=regions[id]
  const title=document.getElementById('surveyTitle')
  title.textContent=label(r)
  const body=document.getElementById('surveyData')
  body.replaceChildren()
  for(const p of r.periods){
    const detail=document.createElement('details')
    detail.open=p===r.periods[0]
    const summary=document.createElement('summary')
    summary.textContent=period(p)+' • '+p.catch.length+' groups'
    const table=document.createElement('table')
    for(const row of [['Species or group','Est. fish','95% interval','PSE'],...p.catch.map(c=>[c.species,num(c.fish),num(c.low95)+'–'+num(c.high95),c.pse+'%'])]){
      const tr=table.insertRow()
      for(const value of row) tr.insertCell().textContent=value
    }
    const download=document.createElement('a')
    download.href=p.source
    download.textContent='NOAA source CSV (.zip)'
    detail.append(summary,table,download)
    body.append(detail)
  }
  document.getElementById('survey').showModal()
}
export async function marineMap(map,id){
  const panel=document.getElementById(id)
  const toggle=document.createElement('input')
  toggle.type='checkbox'
  const caption=document.createElement('label')
  caption.append(toggle,' NOAA coastal estimates')
  const menu=document.createElement('select')
  menu.setAttribute('aria-label','Explore NOAA regions')
  menu.hidden=true
  panel.append(caption,menu)
  const layer=L.layerGroup().addTo(map)
  let regions
  function draw(){
    layer.clearLayers()
    if(!toggle.checked || !regions) return
    const grouped=map.getZoom()<7
    const labels=grouped?{Atlantic:[36,-72],Gulf:[27,-88],Hawaii:[20.84,-157]}:anchors
    for(const [key,point] of Object.entries(labels)){
      if(!grouped && !regions[key]) continue
      const text=grouped?key:'MRIP '+key
      const marker=L.marker(point,{icon:L.divIcon({className:'surveyLabel',html:text,iconSize:[74,22]}),title:'NOAA survey area · '+text})
      if(grouped) marker.on('click',()=>map.setView(key==='Atlantic'?[39.3,-74.6]:key==='Gulf'?[30.1,-88.4]:point,7))
      else{
        marker.bindTooltip(label(regions[key])+' • estimated catch')
        marker.on('click',()=>showRegion(regions,key))
      }
      layer.addLayer(marker)
    }
  }
  toggle.onchange=async()=>{
    if(!regions) try{
      regions=await surveys()
      menu.add(new Option('View a region…',''))
      for(const key of Object.keys(regions).sort()) menu.add(new Option(label(regions[key]),key))
      menu.onchange=()=>{
        if(!menu.value) return
        if(anchors[menu.value]) map.setView(anchors[menu.value],7)
        showRegion(regions,menu.value)
        menu.value=''
      }
    }catch{toggle.checked=false;caption.append(' • Data unavailable');return}
    menu.hidden=!toggle.checked
    draw()
  }
  map.on('zoomend',draw)
}
export async function coastalPanel(spot,state,changed){
  const panel=document.getElementById('coast')
  const mine=++turn
  panel.replaceChildren()
  // A null state means no salt water here.
  panel.hidden=spot.kind!==3 || state===null
  if(panel.hidden) return
  let regions
  try{regions=await surveys()}catch{if(mine===turn) panel.textContent='NOAA estimates unavailable.';return}
  if(mine!==turn) return
  panel.hidden=!!state && state!=='FL' && !regions[state]
  if(panel.hidden) return
  const menu=document.createElement('select')
  menu.setAttribute('aria-label','Match coastal survey area')
  menu.add(new Option('No coastal match',''))
  for(const key of Object.keys(regions).sort()) menu.add(new Option(label(regions[key]),key))
  menu.value=nearestRegion(regions,spot.kind,state,spot.pin)
  const info=document.createElement('p')
  const button=document.createElement('button')
  button.className='link'
  button.textContent='View estimates and uncertainty »'
  button.onclick=()=>showRegion(regions,menu.value)
  menu.onchange=()=>{
    changed(q=>marineContext(regions,menu.value,q))
    const p=regions[menu.value]?.periods[0]
    button.hidden=!p
    info.textContent=p?period(p)+' • '+p.catch.slice(0,3).map(c=>c.species+' ≈ '+num(c.fish)).join(', ')+'. Includes releases. Regional totals only.':'Select a matching survey area if covered.'
  }
  panel.append('NOAA marine region • Check the match ',menu,info,button)
  menu.onchange()
}
