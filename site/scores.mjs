import {forecast,gauges,inLine} from './data.mjs'
import {plan} from './guide.mjs'
export const engine=WebAssembly.instantiateStreaming(fetch('angler.wasm')).then(w=>w.instance.exports)
export const points=p=>p?.best?Math.max(1,Math.min(99,Math.round(p.best.score/2))):0
export const grade=n=>n>=70?'Great':n>=55?'Good':n>=40?'Fair':n>0?'Slow':'Hold off'
export const localHour=zone=>+new Date().toLocaleString('en-GB',{timeZone:zone,hour:'2-digit',hourCycle:'h23'})
const age=1800000,exact=new Map(),cells=new Map()
const key=pin=>pin.join()
let gauge
export function gaugeReadings(){
  if(!gauge || Date.now()-gauge.at>age){
    const mine=gauge={at:Date.now(),value:gauges()}
    // A missed reading is asked for again next time, not kept for half an hour.
    mine.value.then(g=>{if((g.water==null||g.flow==null) && gauge===mine) gauge=null})
  }
  return gauge.value
}
// The guide and the map must agree, so forecasts loaded for a planned water win over shared ones.
export function remember(spots,weather){spots.forEach((s,i)=>{if(weather[i]) exact.set(key(s.pin),{at:Date.now(),weather:weather[i]})})}
// An older forecast still helps without signal, as long as it starts today.
export function recall({pin},old){
  const x=exact.get(key(pin)),w=x?.weather
  return w && (old||Date.now()-x.at<age) && w.daily.time[3]===new Date().toLocaleDateString('sv-SE',{timeZone:w.timezone})?w:null
}
// Neighboring waters share one forecast. The cell size follows the width of the map view.
export async function weatherFor(waters,span,progress,current=()=>true){
  const step=2**Math.round(Math.log2(Math.max(0.2,span/6)))
  const cell=w=>step+'|'+Math.floor(w.pin[0]/step)+'|'+Math.floor(w.pin[1]/step)
  const fresh=x=>x && Date.now()-x.at<age
  const wanted=new Map()
  for(const w of waters) if(!fresh(exact.get(key(w.pin))) && !fresh(cells.get(cell(w))) && !wanted.has(cell(w))) wanted.set(cell(w),w)
  const list=[...wanted],look=w=>(exact.get(key(w.pin))||cells.get(cell(w)))?.weather
  if(list.length){
    const batches=[]
    for(let i=0;i<list.length;i+=12) batches.push(list.slice(i,i+12))
    // One slow batch should not cost the whole map its scores.
    const done=await Promise.allSettled(batches.map(all=>inLine(async()=>{
      // By its turn in line, the map may have moved on or another view may have loaded these.
      const batch=current()?all.filter(([id])=>!fresh(cells.get(id))):[]
      if(!batch.length) return
      const found=await forecast(batch.map(([,w])=>w),false)
      batch.forEach(([id],i)=>{if(found[i]) cells.set(id,{at:Date.now(),weather:found[i]})})
      progress?.(look)
    })))
    if(done.every(d=>d.status==='rejected') && !waters.some(w=>cells.has(cell(w))||exact.has(key(w.pin)))) throw done[0].reason
  }
  return look
}
export function outlook(rules,spot,weather,readings,day,stock,tides){
  const now=localHour(weather.timezone),report=stock?.reports.find(r=>r.name===spot.stock)
  const on=d=>plan(rules,spot,{weather,...readings},d,'All day',report,now,tides)
  const p=on(day)
  return day===0 && !p.best?{...on(1),rolled:true}:p
}
