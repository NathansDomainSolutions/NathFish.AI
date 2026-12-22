import {verifyEvent} from './vendor/nostr.mjs'

export const waters=[
  {name:'Arkansas River Tailwater',center:[38.271,-104.715]},
  {name:'Lake Pueblo',center:[38.267,-104.77]},
  {name:'Runyon Lake',center:[38.255,-104.599]}
]
export const group='nathfish-ai-v1'
export const kind=4668
export const waterId=w=>w.name.toLowerCase().trim()+'|'+w.center.join(',')
const id=s=>typeof s==='string' && /^[a-f0-9]{64}$/.test(s)
const point=p=>Array.isArray(p) && p.length===2 && p.every(Number.isFinite) && Math.abs(p[0])<=85 && Math.abs(p[1])<=180
const label=(s,len)=>typeof s==='string' && !!s.trim() && s.length<=len
const jpg=s=>typeof s==='string' && /^data:image\/jpeg;base64,[a-zA-Z0-9+/]+=*$/.test(s)
export function decode(event){
  try{
    if(!id(event.id)||!id(event.pubkey)||event.kind!==kind||event.content.length>59000||!event.tags.some(t=>t[0]==='t'&&t[1]===group)||
       !Number.isSafeInteger(event.created_at)||event.created_at>Date.now()/1000+300||!verifyEvent(event)) return null
    const d=JSON.parse(event.content)
    if(!label(d.user,28)||!['profile','catch','trip','review','comment'].includes(d.type)) return null
    if(!Array.isArray(d.photos)||d.photos.length>3||!d.photos.every(jpg)) return null
    if(d.type==='comment'){
      if(!id(d.parent)||!label(d.text,1400)) return null
    }else if(d.type!=='profile'){
      if(!label(d.water?.name,80)||!point(d.water.center)||d.pin!=null&&!point(d.pin)) return null
      if(typeof d.text!=='string'||d.text.length>1400||typeof d.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d.date)||!Number.isFinite(Date.parse(d.date))||Date.parse(d.date)>Date.now()+86400000) return null
      if(d.type!=='review'){
        if(typeof d.gear!=='string'||d.gear.length>160||typeof d.hour!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hour)) return null
        if(d.weather && (!['airF','pressureHPa','windMph','code'].every(k=>Number.isFinite(d.weather[k]))||d.weather.pressureHPa<800||d.weather.pressureHPa>1100)) return null
      }
      if(d.type==='review' && (!label(d.text,1400)||!Number.isInteger(d.stars)||d.stars<1||d.stars>5)) return null
      if(d.type==='trip' && typeof d.skunk!=='boolean') return null
      if(d.type==='catch' || (d.type==='trip'&&!d.skunk)){
        if(!Number.isInteger(d.amount)||d.amount<1||d.amount>999) return null
        if(!label(d.species,70)||![d.weight,d.length].every(n=>n==null || (Number.isFinite(n) && n>0 && n<=10000))) return null
      }
    }
    return {...d,id:event.id,pub:event.pubkey,time:event.created_at}
  }catch{return null}
}
export function caught(p){return p.type==='catch'||(p.type==='trip'&&!p.skunk)}
export const totalFish=rows=>rows.reduce((n,p)=>n+(caught(p)?p.amount:0),0)
export function summary(posts){
  const trips=posts.filter(p=>p.type==='trip')
  const wins=trips.filter(caught)
  const rate=rows=>rows.length?Math.round(rows.filter(caught).length*100/rows.length)+'%':'—'
  const locations=[...new Set(trips.map(t=>waterId(t.water)))].map(id=>trips.filter(t=>waterId(t.water)===id))
  locations.sort((a,b)=>b.filter(caught).length/b.length-a.filter(caught).length/a.length||b.length-a.length)
  const best=locations[0]
  return {catches:totalFish(posts),trips:trips.length,skunks:trips.length-wins.length,
    rate:rate(trips),best:best?best[0].water.name+' · '+rate(best)+' ('+best.length+' trips)':'No trips yet'}
}
export function rating(posts){
  const latest=new Map()
  for(const p of posts) if(p.type==='review' && (!latest.has(p.pub)||latest.get(p.pub).time<p.time)) latest.set(p.pub,p)
  return latest.size?([...latest.values()].reduce((sum,p)=>sum+p.stars,0)/latest.size).toFixed(1)+' / 5 ('+latest.size+')':'No ratings yet'
}
