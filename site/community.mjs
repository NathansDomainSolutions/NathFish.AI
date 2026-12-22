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
const size=n=>n==null || (Number.isFinite(n) && n>0 && n<=10000)
const entry=f=>label(f?.species,70) && Number.isInteger(f.amount) && f.amount>0 && f.amount<1000 && size(f.weight) && size(f.length)
const stars=n=>Number.isInteger(n) && n>0 && n<6
// The same rules cover public posts and private logbook entries.
export function valid(d){
  if(!['profile','catch','trip','review','comment'].includes(d.type)) return false
  if(!Array.isArray(d.photos)||d.photos.length>3||!d.photos.every(jpg)) return false
  if(d.type==='profile') return true
  if(d.type==='comment') return id(d.parent) && label(d.text,1400)
  if(!label(d.water?.name,80)||!point(d.water.center)||d.pin!=null&&!point(d.pin)) return false
  if(typeof d.text!=='string'||d.text.length>1400||typeof d.date!=='string'||!/^\d{4}-\d\d-\d\d$/.test(d.date)||!Number.isFinite(Date.parse(d.date))||Date.parse(d.date)>Date.now()+86400000) return false
  if(d.type==='review') return label(d.text,1400) && stars(d.stars)
  if(typeof d.gear!=='string'||d.gear.length>160||typeof d.hour!=='string'||!/^([01]\d|2[0-3]):[0-5]\d$/.test(d.hour)) return false
  if(d.weather && (!['airF','pressureHPa','windMph','code'].every(k=>Number.isFinite(d.weather[k]))||d.weather.pressureHPa<800||d.weather.pressureHPa>1100)) return false
  if(d.stars!=null && !stars(d.stars)) return false
  if(d.type==='trip' && typeof d.skunk!=='boolean') return false
  if(d.type==='trip' && d.skunk) return true
  if(!entry(d)) return false
  return d.fish==null || Array.isArray(d.fish) && d.fish.length>0 && d.fish.length<=8 && d.fish.every(entry) && d.fish.reduce((n,f)=>n+f.amount,0)===d.amount
}
export function decode(event){
  try{
    if(!id(event.id)||!id(event.pubkey)||event.kind!==kind||event.content.length>59000||!event.tags.some(t=>t[0]==='t'&&t[1]===group)||
       !Number.isSafeInteger(event.created_at)||event.created_at>Date.now()/1000+300||!verifyEvent(event)) return null
    const d=JSON.parse(event.content)
    if(!label(d.user,28)||!valid(d)) return null
    return {...d,private:undefined,id:event.id,pub:event.pubkey,time:event.created_at}
  }catch{return null}
}
// Totals stay at the top level so older copies of the site can still read trips with several species.
export function tally(fish){
  const most=k=>Math.max(0,...fish.map(f=>f[k]||0))||null
  return {species:fish.map(f=>f.species).join(', ').slice(0,70),amount:fish.reduce((n,f)=>n+f.amount,0),weight:most('weight'),length:most('length'),...fish.length>1?{fish}:{}}
}
export const fishIn=p=>p.fish||[p]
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
  for(const p of posts) if(p.stars && (!latest.has(p.pub)||latest.get(p.pub).time<p.time)) latest.set(p.pub,p)
  return latest.size?([...latest.values()].reduce((sum,p)=>sum+p.stars,0)/latest.size).toFixed(1)+' / 5 ('+latest.size+')':'No ratings yet'
}
