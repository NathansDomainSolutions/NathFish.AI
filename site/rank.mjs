import {waterId,fishIn,caught,summary} from './community.mjs'

export const stats=['trips','fish','species','waters']
// Every number in a row must be met. Skunked trips count as trips.
export const ranks=[
  {name:'Greenhorn',trips:0,fish:0,species:0,waters:0},
  {name:'Bank Angler',trips:1,fish:1,species:1,waters:1},
  {name:'Regular',trips:5,fish:10,species:2,waters:2},
  {name:'Seasoned Angler',trips:15,fish:40,species:4,waters:4},
  {name:'Expert Angler',trips:40,fish:120,species:7,waters:8},
  {name:'Master Angler',trips:100,fish:350,species:12,waters:15}
]
// Sharing gives a trip a new ID, so a private copy and its forum post are matched by what was logged.
const same=p=>JSON.stringify([p.type,p.date,p.hour,waterId(p.water),!!p.skunk,p.text,p.gear,caught(p)?fishIn(p).map(f=>[f.species,f.amount,f.weight||0,f.length||0]):0])
export const outings=posts=>[...new Map(posts.filter(p=>p.type==='trip'||p.type==='catch').map(p=>[same(p),p])).values()]

export function standing(posts){
  const logs=outings(posts),{trips,catches:fish}=summary(logs),waters=[]
  // The trip form treats the same name within this distance as one water, so ranks do too.
  for(const {water:w} of logs) if(!waters.some(o=>o.name.trim().toLowerCase()===w.name.trim().toLowerCase() && Math.hypot(o.center[0]-w.center[0],o.center[1]-w.center[1])<0.15)) waters.push(w)
  const species=new Set(logs.filter(caught).flatMap(fishIn).map(f=>f.species.trim().toLowerCase().replace(/\s+/g,' ')))
  const have={trips,fish,species:species.size,waters:waters.length}
  const level=ranks.findLastIndex(r=>stats.every(k=>have[k]>=r[k]))
  const now=ranks[level],next=ranks[level+1]
  const part=k=>Math.max(0,Math.min(1,(have[k]-now[k])/(next[k]-now[k])))
  return {have,level,now,next,progress:next?Math.floor(stats.reduce((n,k)=>n+part(k),0)*100/stats.length):100}
}
