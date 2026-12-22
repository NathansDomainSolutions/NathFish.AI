// Saved waters and shareable links. Both hold data from outside the app, so everything passes through clean().
import {pueblo} from './guide.mjs'
export const limit=20
const types=['tailwater','lake','pond','coast','river'],periods=['Morning','Afternoon','Evening']
const fishes=/^(rainbow trout|brown trout|trout|walleye|smallmouth|largemouth|bass|catfish|wiper|crappie)$/
const near=(a,b)=>111*Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos(a[0]*Math.PI/180))<0.3
export const same=(a,b)=>a.name===b.name && near(a.pin,b.pin)

export function clean(w){
  const name=typeof w?.name==='string'?w.name.replace(/[\p{Cc}\u202a-\u202e\u2066-\u2069]/gu,'').trim().slice(0,80):''
  const pin=Array.isArray(w?.pin)?w.pin.slice(0,2).map(n=>typeof n==='number'?+n.toFixed(5):NaN):[]
  if(!name || pin.length!==2 || !(Math.abs(pin[0])<=85) || !(Math.abs(pin[1])<=180) || !types[w.kind]) return null
  // Live gauge readings belong to the Pueblo tailwater alone.
  const kind=+w.kind || (pueblo.some(p=>p.kind===0 && same(p,{name,pin}))?0:4)
  return {name,kind,pin,state:/^[A-Z]{2}$/.test(w.state)?w.state:''}
}

const key='nf.favorites'
export function favorites(){
  try{
    return JSON.parse(localStorage.getItem(key)).flatMap(w=>{
      const c=clean(w)
      return c?[Number.isInteger(w.score) && /^\d{4}-\d\d-\d\d$/.test(w.date)?{...c,score:Math.max(0,Math.min(99,w.score)),date:w.date}:c]:[]
    })
  }catch{return []}
}
export function setFavorites(list){
  try{localStorage.setItem(key,JSON.stringify(list));return true}catch{return false}
}
export const isFavorite=w=>favorites().some(x=>same(x,w))
// Waters already saved here stay first and keep their scores.
export function merge(own,added){
  const list=[...own]
  for(const w of added.map(clean)) if(w && !list.some(x=>same(x,w))) list.push(w)
  return list.slice(0,limit)
}
// Returns a message when nothing could be saved.
export function toggle(w){
  const list=favorites(),kept=list.filter(x=>!same(x,w))
  if(kept.length===list.length){
    if(list.length>=limit) return 'You can save up to '+limit+' waters. Remove one first.'
    kept.push(clean(w))
  }
  return setFavorites(kept)?'':'Your browser blocked storage, so this water was not saved.'
}

// The spot sits after the #, which browsers never send to a server.
export function writeLink(spot,{period,fish,date}={}){
  const {name,kind,pin,state}=clean(spot)
  const q=new URLSearchParams({name,lat:pin[0],lon:pin[1],type:types[kind]})
  if(state) q.set('state',state)
  if(date) q.set('date',date)
  if(periods.includes(period)) q.set('time',period.toLowerCase())
  if(fishes.test(fish)) q.set('fish',fish)
  return '#guide?'+q
}
export function readLink(hash){
  if(!hash.startsWith('#guide?')) return null
  const q=new URLSearchParams(hash.slice(7)),number=k=>/^-?\d+(\.\d+)?$/.test(q.get(k))?+q.get(k):NaN
  const spot=clean({name:q.get('name'),kind:types.indexOf(q.get('type')),pin:[number('lat'),number('lon')],state:q.get('state')})
  return spot && {spot,view:{period:periods.find(p=>p.toLowerCase()===q.get('time'))||'All day',
    fish:fishes.test(q.get('fish'))?q.get('fish'):null,date:/^\d{4}-\d\d-\d\d$/.test(q.get('date'))?q.get('date'):null}}
}
