import {caught,summary} from './community.mjs'
const describe=code=>code===0?'Clear':code<=2?'Partly cloudy':code===3?'Overcast':code<=48?'Fog':code<=57?'Drizzle':code<=67?'Rain':code<=77?'Snow':code<=82?'Showers':code<=86?'Snow showers':'Thunderstorm'

export async function conditionsAt(post){
  const [latitude,longitude]=post.pin||post.water.center
  const params=new URLSearchParams({latitude,longitude,start_date:post.date,end_date:post.date,timezone:'auto',wind_speed_unit:'mph',temperature_unit:'fahrenheit',hourly:'temperature_2m,pressure_msl,weather_code,wind_speed_10m'})
  const host=Date.now()-Date.parse(post.date)<7*86400000?'api.open-meteo.com/v1/forecast':'archive-api.open-meteo.com/v1/archive'
  const response=await fetch('https://'+host+'?'+params,{signal:AbortSignal.timeout(7000)})
  if(!response.ok) return null
  const {hourly:h,timezone}=await response.json()
  const local=new Date().toLocaleString('sv-SE',{timeZone:timezone}).slice(0,16)
  if(post.date+' '+post.hour>local) throw RangeError('Choose a trip time in the past at this spot.')
  const i=h.time.indexOf(post.date+'T'+post.hour.slice(0,2)+':00')
  const w={airF:h.temperature_2m[i],pressureHPa:h.pressure_msl[i],code:h.weather_code[i],windMph:h.wind_speed_10m[i]}
  return Object.values(w).every(Number.isFinite)?w:null
}
export function record(p){
  const location=p.pin||p.water.center
  const month=Number(p.date.slice(5,7))
  const season=['Winter','Spring','Summer','Fall'][(Math.floor(month/3)+(location[0]<0?2:0))%4]
  const w=p.weather
  return {water:p.water.name,location,precision:p.pin?'shared pin':'water center',type:p.type,date:p.date,localTime:p.hour,season,
    fish:caught(p)?p.amount:0,species:caught(p)?p.species:null,largestLb:p.weight||null,longestIn:p.length||null,
    tackle:p.gear,weather:w?{airF:w.airF,pressureHPa:w.pressureHPa,windMph:w.windMph,sky:describe(w.code)}:null}
}
export function statistics(posts){
  const logs=posts.filter(p=>p.type==='trip'||p.type==='catch')
  return {asOf:new Date().toISOString(),notes:'Public self-reports. Rate counts trip reports only. Weather is modeled by Open-Meteo at the listed hour and location. Null means unknown.',summary:summary(logs),reports:logs.map(record)}
}
export function similar(reports,options,date){
  const result=[]
  for(const r of reports){
    const spot=options.find(c=>c.name.toLowerCase()===r.water.toLowerCase() && Math.hypot(c.pin[0]-r.location[0],c.pin[1]-r.location[1])<0.22)
    if(!spot) continue
    const month=Math.abs(+date.slice(5,7)- +r.date.slice(5,7))
    const hour=Math.abs(spot.hour-Number(r.localTime.slice(0,2)))
    const w=r.weather
    const diff=w?Math.abs(w.airF-spot.air)/12+Math.abs(w.windMph-spot.wind)/10+Math.abs(w.pressureHPa-spot.pressure)/10:3
    const distance=Math.min(month,12-month)+Math.min(hour,24-hour)/3+diff+(Date.parse(date)-Date.parse(r.date))/31557600000
    result.push({r,distance,spot})
  }
  result.sort((a,b)=>a.distance-b.distance)
  const matches=result.slice(0,8)
  const newPins=matches.filter(m=>m.r.precision==='shared pin'&&m.r.fish>0).slice(0,4).map(({r,spot},i)=>({
    ...spot,id:'log'+i,pin:r.location,place:'Angler pin • '+r.water+' · '+r.date
  }))
  return {reports:matches.map(m=>m.r),newPins}
}
