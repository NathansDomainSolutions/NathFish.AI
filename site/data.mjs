import {instructions,bridge} from './ai.mjs'
import {minutes} from './guide.mjs'
export async function json(url,wait=10000){
  const res=await fetch(url,{signal:AbortSignal.timeout(wait)})
  if(!res.ok) throw Object.assign(Error('Data request failed ('+res.status+')'),{status:res.status})
  return res.json()
}

const recent = time => Date.now()-Date.parse(time) < 6*3600000 && Date.parse(time)<=Date.now()
export async function gauges(){
  const [us,co]=await Promise.all([
    json('https://api.waterdata.usgs.gov/ogcapi/v0/collections/latest-continuous/items?monitoring_location_id=USGS-07099400&f=json',6000).catch(()=>null),
    json('https://dwr.state.co.us/Rest/GET/api/v2/telemetrystations/telemetrystation/?format=json&abbrev=ARKPUECO',6000).catch(()=>null)])
  const temp=us?.features?.map(f=>f.properties).find(t=>t.parameter_code==='00010' && t.unit_of_measure==='degC' && recent(t.time) && t.value!=null && t.value>=-2 && t.value<45)
  const row=co?.ResultList?.find(t=>t.units==='CFS' && recent(t.measDateTime) && t.measValue!=null && t.measValue>=0)
  return {water:temp?Math.round(temp.value*1.8+32):null,waterTime:temp?.time,flow:row?.measValue,flowTime:row?.measDateTime}
}

// Open-Meteo refuses more than two requests at once from one visitor, so they wait in line.
const line=[]
let busy=0
export function inLine(job,first){
  return new Promise((resolve,reject)=>{
    line[first?'unshift':'push'](()=>job().then(resolve,reject))
    next()
  })
}
function next(){
  while(busy<2 && line.length){
    busy++
    line.shift()().finally(()=>{busy--;next()})
  }
}
// Now and then a request stalls while the next one answers in a second, so give up early and ask again.
export async function patient(ask,pause=1500,limits=[6000,8000,12000,20000]){
  for(let i=0;;i++){
    try{return await ask(limits[i])}
    catch(e){
      if(i===limits.length-1 || e.status!==429 && e.name!=='TimeoutError') throw e
      if(e.status===429) await new Promise(r=>setTimeout(r,pause*2**i))
    }
  }
}

export async function forecast(spots,strict=true){
  const hourly='temperature_2m,precipitation_probability,weather_code,cloud_cover,wind_speed_10m,wind_direction_10m,pressure_msl,wind_gusts_10m'
  const params=new URLSearchParams({latitude:spots.map(s=>s.pin[0]),longitude:spots.map(s=>s.pin[1]),hourly,
    daily:'sunrise,sunset,temperature_2m_min,temperature_2m_max',forecast_days:7,past_days:3,
    timezone:'auto',temperature_unit:'fahrenheit',wind_speed_unit:'mph'})
  const list=[].concat(await patient(wait=>json('https://api.open-meteo.com/v1/forecast?'+params,wait)))
  const bad=w=>!w.daily?.time[9] || !w.hourly?.time?.length || w.daily.time[3]!==new Date().toLocaleDateString('sv-SE',{timeZone:w.timezone})
      || hourly.split(',').some(key=>!w.hourly[key]?.slice(72).every(Number.isFinite))
      || w.daily.sunrise.slice(3).some(t=>!t) || w.daily.sunset.slice(3).some(t=>!t)
  if(strict && list.some(bad)) throw Error('Incomplete or stale forecast')
  return list.map(w=>bad(w)?null:w)
}

let stationList
export async function tideTable([lat,lon], dates,zone){
  const host='https://api.tidesandcurrents.noaa.gov/'
  stationList ||= json(host+'mdapi/prod/webapi/stations.json?type=tidepredictions').catch(e=>{stationList=null;throw e})
  const {stations}=await stationList
  const km=s=>111*Math.hypot(s.lat-lat,(s.lng-lon)*Math.cos(lat*Math.PI/180))
  const station=stations.sort((a,b)=>km(a)-km(b))[0]
  if(km(station)>35) return []
  const params=new URLSearchParams({station:station.id,product:'predictions',begin_date:dates[2].replaceAll('-',''),range:216,
    datum:'MLLW',time_zone:'gmt',interval:'hilo',units:'english',format:'json',application:'NathFish'})
  const {predictions}=await patient(wait=>json(host+'api/prod/datagetter?'+params,wait),0,[4000,6000])
  return predictions.map(t=>{
    const dt=new Date(t.t.replace(' ','T')+'Z').toLocaleString('sv-SE',{timeZone:zone})
    return {date:dt.slice(0,10),minutes:minutes(dt),type:t.type,feet:+t.v,station:station.name,state:station.state}
  })
}

export async function askAI(key, pairing, context, signal){
  if(pairing) return (await bridge(pairing,'ask',context,signal)).text
  const prompt=instructions(context.research)
  const input=JSON.stringify(context)
  if(!key){
    if(!globalThis.LanguageModel || await LanguageModel.availability()!=='available') return null
    const session=await LanguageModel.create({initialPrompts:[{role:'system',content:prompt}]})
    try { return await session.prompt(input,{signal}) } finally {session.destroy()}
  }
  const r=await fetch('https://api.groq.com/openai/v1/chat/completions',{method:'POST',signal,
    headers:{Authorization:'Bearer '+key,'Content-Type':'application/json'},
    body:JSON.stringify({model:'openai/gpt-oss-120b',reasoning_effort:'low',max_completion_tokens:context.research?4200:2000,
      ...(context.research?{tools:[{type:'browser_search'}]}:{response_format:{type:'json_object'}}),
      messages:[{role:'system',content:prompt},{role:'user',content:input}]})})
  if(!r.ok) throw Error(r.status===401?'Check your Groq key.':r.status===429?'Groq rate limit reached. Try again later.':'Groq returned HTTP '+r.status+'.')
  const text=(await r.json()).choices?.[0]?.message.content
  if(!text) throw Error('Empty answer.')
  return text
}
