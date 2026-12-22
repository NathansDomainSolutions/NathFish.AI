export const stockURL = 'https://cpw.state.co.us/activities/fishing/fishing-awards-and-records/fish-stocking-report'
export const pueblo = [
  {name:'Arkansas River Tailwater', kind:0, pin:[38.27158,-104.71467], place:'Rock Canyon footbridge, below Pueblo Dam',
   more:[['Upstream bend, south bank',38.27165,-104.71555],['Below the footbridge, outside bend',38.27109,-104.71365]],
   species:'Rainbow trout, brown trout', target:'Rainbow trout', stock:'Arkansas River Below Pueblo Dam',
   size:'Pack for roughly 10–16 inch trout. This is a tackle estimate, not a current size survey.',
   first:'Start on the south bank just upstream of the footbridge. Cast 45° upstream to the soft edge of the white water. Let the fly drift beside the foam, then lift before it swings into the rocks.',
   cover:'Moderate snag risk around cobble. Start with a lightly weighted fly under an indicator. If it hangs twice, shorten the drop by 6 inches. Check for trailing weed after each drift.',
   access:'Use marked river trails and fish from the bank. Dam releases can change abruptly. Use artificial flies or lures and release trout. Check posted boundaries and the special rules downstream of Valco.'},
  {name:'Lake Pueblo', alias:'Pueblo Reservoir', kind:1, pin:[38.27456,-104.75210], place:'North shore, cove point off Juniper Road',
   more:[['Inner cove, east bank',38.27547,-104.75225],['West lip of the cove',38.27378,-104.75365]],
   species:'Walleye, smallmouth and largemouth bass, wiper, channel catfish, crappie', target:'Walleye',stock:'Pueblo Reservoir',
   size:'Rig for 12–20 inch fish around the point, with room for a larger wiper. This is a gear estimate, not a harvest limit.',
   first:'Cast along the rocky point first, then fan casts toward the mouth of the cove. Count the jig down to the first bottom tick. Lift 6 inches, pause, and follow it down on a tight line.',
   cover:'Rock gaps can grab heavy jigs. Expect patchier weed inside the cove than off the point, especially in summer. Switch to a weedless hook if you bring back stems.',
   access:'Check park access, water levels and ramp status. Stay clear of the dam and spawning nets. Check seasonal restrictions before fishing.'},
  {name:'Runyon Lake',kind:2,pin:[38.25304,-104.59940],place:'South bank along the river trail',
   more:[['Southeast bend',38.25289,-104.59743],['South bank west approach',38.25344,-104.60050]],
   species:'Trout, bass, crappie and catfish', target:'Trout',stock:'Runyon Lake',
   size:'Newly stocked catchable trout are about 10 inches per CPW. Older fish vary.',
   first:'Work parallel to the south bank just beyond the weed line. Start 2 feet below a float and deepen in 6-inch steps until the hook starts picking up grass. Then back off one step.',
   cover:'Plan for more vegetation in the shallows in summer. If the hook comes back green, skip bottom weights and keep the float above the weeds.',
   access:'Stay on the bank and check Runyon/Fountain Lakes SWA access requirements and posted rules.'}
]
export const dateLabel = iso => new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{weekday:'short',month:'short',day:'numeric',timeZone:'UTC'})
export const clock = hour => (hour%12||12)+(hour%24<12?' AM':' PM')
export const minutes = iso => +iso.slice(11,13)*60 + +iso.slice(14,16)
export const windDir = deg => ['N','NE','E','SE','S','SW','W','NW'][Math.round(deg/45)%8]

// Approximate horizon bearings, without terrain or refraction.
export function sunriseBearing(date,lat){
  const n=(Date.parse(date)-Date.parse(date.slice(0,4)+'-01-01'))/86400000+1
  const rad=Math.PI/180
  const tilt=23.44*rad*Math.sin(2*Math.PI*(n-81)/365)
  return Math.round(Math.acos(Math.max(-1,Math.min(1,Math.sin(tilt)/Math.cos(lat*rad))))/rad)
}

export function request(q, dates, selected, period){
  const text = q.toLowerCase()
  let day = selected
  if(/\btoday\b|tonight|right now/.test(text)) day=0
  if(/tomorrow/.test(text)) day=1
  if(/day after tomorrow/.test(text)) day=2
  const weekday = text.match(/sunday|monday|tuesday|wednesday|thursday|friday|saturday/)?.[0]
  if(weekday) day=dates.findIndex(d=>dateLabel(d).toLowerCase().startsWith(weekday.slice(0,3)))
  const iso = text.match(/\d{4}-\d\d-\d\d/)?.[0]
  if(iso) day=dates.indexOf(iso)
  if(day<0 || day>6) throw Error('Choose a day within the seven-day forecast.')
  if(/morning|dawn|sunrise/.test(text)) period='Morning'
  else if(/afternoon|midday|noon/.test(text)) period='Afternoon'
  else if(/evening|sunset|dusk|tonight/.test(text)) period='Evening'
  else if(/all day|any time|throughout/.test(text)) period='All day'
  const kind = /runyon/.test(text)?2:/tailwater|trailwater|arkansas|rock canyon|below .*dam/.test(text)?0:
    /lake pueblo|pueblo reservoir|juniper/.test(text)?1:null
  const target = text.match(/rainbow trout|brown trout|trout|walleye|smallmouth|largemouth|bass|catfish|wiper|crappie/)?.[0]
  return {day,period,kind,target}
}

export function plan(engine, spot, data, day, period, stock, now, tides=[]){
  const {daily,hourly:h}=data.weather
  const date=daily.time[day+3]
  const dawn=minutes(daily.sunrise[day+3]), dusk=minutes(daily.sunset[day+3])
  const {kind}=spot, water=kind===0?data.water:undefined
  const low=Math.min(...daily.temperature_2m_min.slice(day,day+4))
  const high=Math.max(...daily.temperature_2m_max.slice(day,day+4))
  const ice=engine.ice(kind,Math.floor(low),Math.ceil(high),water??999)
  const age=stock && (Date.parse(date)-Date.parse(stock.date))/86400000
  const stocked=stock && age>=0 && age<21
  const rows=[]
  for(let i=0;i<h.time.length;i++){
    if(!h.time[i].startsWith(date)) continue
    const hour=minutes(h.time[i])/60
    const air=Math.round(h.temperature_2m[i]),wind=Math.round(h.wind_speed_10m[i]),gust=Math.round(h.wind_gusts_10m[i])
    const cloud=h.cloud_cover[i], rain=h.precipitation_probability[i], code=h.weather_code[i]
    const pressure=h.pressure_msl[i], delta=pressure-h.pressure_msl[i-3]
    const turns=tides.filter(t=>t.date===date).map(t=>Math.abs(t.minutes-hour*60))
    const moving=Math.min(...turns)>60 && Math.min(...turns)<200
    const score=engine.rank(kind,hour*60+30,dawn,dusk,air,wind,gust,rain,code,cloud,ice,stocked?1:0,water??999,+moving)
    rows.push({hour,air,wind,gust,cloud,rain,code,pressure,delta,score,dir:windDir(h.wind_direction_10m[i])})
  }
  const windows=[]
  for(let i=0;i<rows.length-1;i++){
    const a=rows[i],b=rows[i+1]
    if(a.score<0 || b.score<0 || (day===0 && a.hour<now) || b.hour!==a.hour+1) continue
    if(period==='Morning' && a.hour>10 || period==='Afternoon' && (a.hour<12 || a.hour>16) || period==='Evening' && a.hour<Math.floor(dusk/60)-2) continue
    windows.push({...a,score:a.score+b.score,gust:Math.max(a.gust,b.gust),end:b.hour+1})
  }
  const best=windows.sort((a,b)=>b.score-a.score)[0]
  return {spot,date,dawn,dusk,rows,ice,water,flow:kind===0?data.flow:null,stock,stocked,best,tides,
    boat:best && engine.boat(kind,best.wind,best.gust,best.air,ice),
    pace:best && engine.pace(water??999,best.air,best.wind,best.cloud)}
}

// Adds the window's real inputs to the scoring engine one at a time, so the parts always total the score shown.
export function breakdown(engine,p){
  const {spot:{kind},best:b,dawn,dusk}=p
  if(!b) return []
  const parts=new Map(),add=(name,n)=>parts.set(name,(parts.get(name)||0)+n/2)
  for(const r of p.rows.filter(r=>r.hour===b.hour || r.hour===b.hour+1)){
    // 45°F, calm and dry at midday earns no bonus or penalty in angler.rt.
    const x={minutes:Math.round((dawn+dusk)/2),air:45,wind:0,gust:0,rain:0,cloud:0,ice:0,stocked:0,water:999}
    const rank=()=>engine.rank(kind,x.minutes,dawn,dusk,x.air,x.wind,x.gust,x.rain,0,x.cloud,x.ice,x.stocked,x.water,0)
    let last=rank()
    add('Starting score',last)
    for(const [name,real] of [['Time of day',{minutes:r.hour*60+30}],['Cloud cover',{cloud:r.cloud}],['Air temperature',{air:r.air}],['Water temperature',{water:p.water??999}],
      ['Wind and gusts',{wind:r.wind,gust:r.gust}],['Rain chance',{rain:r.rain}],['Recent stocking',{stocked:p.stocked?1:0}],['Freezing risk',{ice:p.ice}]]){
      Object.assign(x,real)
      const now=rank()
      add(name,now-last)
      last=now
    }
    add('Moving tide',r.score-last)
  }
  return [...parts].filter(([,n])=>n)
}

export function advice(p, target){
  const {spot:s,best:b,ice,water,flow,pace}=p
  const river=s.kind===0 || s.kind===4, sea=s.kind===3
  const cold=pace===0, dim=b?.cloud>=60 || b?.hour*60 < p.dawn+70 || b?.hour*60 > p.dusk-120
  const bass=/bass|smallmouth|largemouth/i.test(target), cat=/catfish/i.test(target)
  const time=b?clock(b.hour)+' – '+clock(b.end):'No window'
  const light=dim?'Low light can draw fish closer to cover along the bank.':'As the sun climbs, look for shade or a change in depth.'
  const temp=water!=null?'The tailwater is reading '+water+'°F. '+(water<48?'Trout may hold in slower pockets to conserve energy.':'Try the feeding lane where fast and slow currents meet.'):
    river?'Current carries food past slower pockets where fish can hold.':sea?'Watch for bait moving along the edge of a current break.':'Shallow edges can warm before deeper water on a sunny day.'
  const why=b?temp+' '+(b.wind<=10?'The forecast calls for '+b.wind+' mph winds from the '+b.dir+', light enough for controlled casts.':'With '+b.wind+' mph winds from the '+b.dir+', look for a sheltered bank.')+' '+light:
    (water>=68?'Warm water puts trout under extra stress. Skip this stretch.':'No suitable two-hour daylight window remains for this selection. Check the forecast and try a different time or water.')
  const setup=river?'Try a size 18–22 black zebra midge below a small indicator, with 5X tippet. Start at about 1½ times the depth. For spinning gear, try a 1/16 oz '+(dim?'copper':'silver')+' inline spinner. Keep the blade turning just above the rocks.':
    sea?'Start with a ¼ oz jig and a 3-inch pearl paddletail. Cast across the current, count down briefly and sweep along the edge. Check local tackle restrictions.':
    cat?'Where permitted, fish a worm on a size 4 circle hook with a light sliding sinker. Cast beyond the weed edge. Let the line tighten before reeling.':
    bass?'Rig a 3-inch green pumpkin worm on a weedless offset hook with a 1/16 oz bullet weight. Pitch beside cover, let it fall and twitch it twice.':
    /trout/i.test(target)?'Try a 1/16 oz '+(dim?'gold':'silver')+' spinner or a small olive jig. Where bait is legal, suspend half a worm on a size 10 hook under a float with one small split shot.':
    'Use a ⅛ oz jig with a 3-inch '+(dim?'chartreuse':'pearl')+' minnow. Change to ¼ oz only if wind keeps you from feeling bottom. Try a '+(dim?'gold':'silver')+' spoon on a steady retrieve if fish are chasing.'
  const move=cold?'Slow down. Pause 4–6 seconds between lifts or extend the drift. Change depth after 6 casts and move 20 yards after 15 quiet minutes.':
    'Cover three angles with 4 casts each. Try a different depth, then move 20–30 yards after 10 minutes without a bite.'
  const start=s.first || (river?'Cast upstream beside the foam line and drift through the slower water behind rocks.':sea?'Fish from a dry public bank with a clear retreat. Work parallel to the break, watching for current and rising water.':'Cast parallel to the shoreline. Fan out toward deeper water and count down in 2-second steps.')
  const cover=s.cover || 'Vegetation and bottom cover are unverified. Start light. If weeds foul the hook, suspend the lure higher or use a weedless rig.'
  const iceText=sea?'No sea ice assessment available.':(ice===2?'Persistent freezing air makes surface ice plausible.':ice===1?'Freezing temperatures or cold water make edge ice possible.':'No strong freeze signal in this short forecast. Existing ice can persist.')+' Leave the auger home unless ice fishing is permitted and local conditions are independently verified. This cannot determine ice thickness or safety. Stay off uncertain ice.'
  const craft=p.boat?'A kayak or canoe could reach the outer drop-off. Check actual water temperature, wind, launch rules and wear a PFD before deciding. Lower the jig until it ticks bottom and lift just clear.':'Plan to fish from shore. Leave the kayak and canoe at home for this spot and window.'
  const stocking=p.stock?'CPW listed catchable trout around 10 inches on '+p.stock.date+'. Stocking may have happened earlier that week. Species beyond “trout” is unspecified.':'No matching entry in the loaded CPW trout report. That does not rule out earlier stocking.'
  const pressure=b && Number.isFinite(b.delta)?'Pressure '+(Math.abs(b.delta)<0.5?'is nearly steady':(b.delta>0?'rises ':'falls ')+Math.abs(b.delta).toFixed(1)+' hPa')+' over the preceding three hours. Pressure alone can’t predict bites.':''
  const bearing=sunriseBearing(p.date,s.pin[0])
  const sun='Sunrise '+windDir(bearing)+' ('+bearing+'°), sunset '+windDir(360-bearing)+' ('+(360-bearing)+'°). Terrain can block direct light.'
  const schedule=[Math.ceil(p.dawn/60),Math.floor((p.dawn+p.dusk)/120),Math.floor(p.dusk/60)-1].map((hour,i)=>{
    const r=p.rows.find(x=>x.hour===hour)
    if(!r || r.score<0) return [clock(hour),'Skip this hour. Recheck conditions.']
    const tip=river?['Drift the slow inside seam near the bank.',r.air<50?'Try a sunlit pocket beside a deep run.':'Use the shaded edge of a deeper run.','Check the tail of the pool for rises.'][i]:
      sea?'Check the tide table and fish the edge of a current break from a dry bank.':
      ['Try a shallow bank facing '+windDir(bearing)+' as the sun reaches it.',r.air<50?'Try a sunny shelf next to deeper water.':'Follow shade toward deeper structure.','Move to a shaded bank with the setting sun behind it. Watch for baitfish.'][i]
    return [clock(hour)+' · '+r.air+'°F air',tip+(r.wind>=10?' Find shelter from the '+r.dir+' wind.':'')]
  })
  const season=p.stocked?'A recent trout listing makes smaller hatchery fish a reasonable target. Try a compact presentation first.':
    cold?'In cold conditions, start small and slow. Fish length cannot be predicted from the season alone.':
    'Start with a baitfish-sized lure, then downsize for short strikes. The season alone does not establish fish size.'
  return {time,why,setup,move,start,cover,iceText,craft,stocking,pressure,schedule,sun,season}
}

export function relevantNotes(text,q,spot){
  const words=new Set((q+' '+spot.name+' '+spot.target).toLowerCase().match(/[a-z]{4,}/g))
  const rank=s=>[...words].reduce((n,w)=>n+Number(s.toLowerCase().includes(w)),0)
  const lines=text.split(/\n\s*\n|(?<=\.)\s+/).filter(s=>s.trim())
  return lines.map(s=>({s,score:rank(s)})).sort((a,b)=>b.score-a.score).map(x=>x.s).join('\n').slice(0,5000)
}
