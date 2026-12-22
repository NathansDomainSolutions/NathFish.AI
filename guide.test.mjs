import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync} from 'node:fs'
import {pueblo,request,plan,advice,sunriseBearing,relevantNotes} from './site/guide.mjs'
import {classify} from './site/questions.mjs'
import {parseAnswer} from './site/ai.mjs'
import {companion} from './companion.mjs'
const {instance:{exports:rules}}=await WebAssembly.instantiate(readFileSync('site/angler.wasm'))
const dates=Array.from({length:10},(_,i)=>'2026-12-'+(18+i))
const daily={time:dates,sunrise:dates.map(d=>d+'T07:10'),sunset:dates.map(d=>d+'T16:45'),temperature_2m_min:dates.map(()=>21),temperature_2m_max:dates.map(()=>39)}
const hourly={time:dates.flatMap(d=>Array.from({length:24},(_,i)=>d+'T'+String(i).padStart(2,'0')+':00'))}
for(const [k,v] of Object.entries({wind_speed_10m:4,wind_gusts_10m:8,temperature_2m:38,cloud_cover:20,weather_code:1,precipitation_probability:0,pressure_msl:1008,wind_direction_10m:0})) hourly[k]=hourly.time.map(()=>v)
const data={weather:{daily,hourly},water:46}
test('Pueblo tomorrow morning and follow-ups',()=>{
  assert.deepEqual(request('Where should I fish tomorrow morning in Pueblo, CO?',dates.slice(3),0,'Evening'),{day:1,period:'Morning',kind:null,target:undefined})
  assert.equal(request('Runyon Lake this Friday',dates.slice(3),0,'Morning').kind,2)
  assert.equal(classify('Which lakes were stocked recently?'),'fish')
  assert.equal(classify('Any ice on the lake?'),'ice')
  assert.equal(classify('Where should I fish tomorrow morning in Pueblo?'),'spot')
  assert.equal(classify('What bait and tackle should I use?'),'tackle')
  assert.match(relevantNotes('Trout holding along seams. Runyon Lake has weeds.','weeds',pueblo[2]),/^Runyon/)
})
test('two-hour windows use both hours, gauges and selected local date',()=>{
  const [river,lake,pond]=pueblo.map(s=>plan(rules,s,data,1,'Morning',null,18))
  assert.equal(river.date,dates[4])
  assert.equal(river.best.end-river.best.hour,2)
  assert.ok(river.best.end<=12 && river.best.score>lake.best.score)
  assert.equal(pond.ice,1)
  assert.equal(lake.water,undefined)
  assert.match(advice(lake,'Walleye').iceText,/Stay off/)
  assert.ok(sunriseBearing(river.date,38)>90)
  assert.equal(plan(rules,pueblo[0],data,0,'Morning',null,17).best,undefined)
  assert.equal(plan(rules,pueblo[0],{...data,water:71},1,'Morning').best,undefined)
  const storm=structuredClone(data)
  storm.weather.hourly.weather_code=hourly.time.map((_,i)=>i%2?95:0)
  assert.equal(plan(rules,pueblo[0],storm,1,'Morning').best,undefined)
  assert.ok(plan(rules,pueblo[0],{weather:data.weather},1,'Morning').best)
})
test('untrusted model output only maps known spots and links to HTTPS pages',()=>{
  const result=parseAnswer(JSON.stringify({answer:'Test',pins:[{id:'2a',pin:[0,0],why:'test'},{id:'9',why:'fake'}],
    sources:[{url:'javascript:alert(1)',finding:'test'},{url:'https://cpw.state.co.us/fishing',finding:'ok'}]}),[{id:'2a',pin:pueblo[2].pin}])
  assert.deepEqual(result.pins.map(x=>x.pin),[pueblo[2].pin])
  assert.equal(result.sources.length,1)
  assert.throws(()=>parseAnswer('bad',[]))
})
test('local companion checks site and per-launch pairing before calling AI',async t=>{
  const server=companion('test',async()=> 'ok')
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve))
  t.after(()=>server.close())
  const post=(origin,code)=>fetch('http://127.0.0.1:'+server.address().port+'/ask',{method:'POST',headers:{origin,'Content-Type':'application/json',authorization:'Bearer '+code},body:JSON.stringify({question:'Test',spot:'Runyon',research:false})})
  const site='https://nathansdomainsolutions.github.io'
  assert.equal((await post('https://invalid.example','test')).status,403)
  assert.equal((await post(site,'bad')).status,403)
  assert.equal((await post(site,'test')).status,200)
})

import {generateSecretKey,getPublicKey,encrypt,decrypt,finalizeEvent} from './site/vendor/nostr.mjs'
import {kind,group,decode,summary,rating,waters} from './site/community.mjs'
import {statistics,similar} from './site/stats.mjs'
const trip={user:'Fixture',water:waters[2],pin:[38.253,-104.5994],date:'2025-12-12',hour:'08:05',gear:'silver spoon',skunk:false,
  weather:{airF:40,pressureHPa:1007,windMph:7,code:3},species:'Trout',amount:4,photos:[],text:'',type:'trip'}
test('account password restores identity and signed reports survive a relay round trip',()=>{
  const key=generateSecretKey()
  const restored=decrypt(encrypt(key,'example only'),'example only')
  assert.equal(getPublicKey(restored),getPublicKey(key))
  const sign=payload=>finalizeEvent({kind,created_at:Math.floor(Date.now()/1000),tags:[['t',group]],content:JSON.stringify(payload)},restored)
  const received=JSON.parse(JSON.stringify(sign(trip)))
  assert.equal(decode(received).pub,getPublicKey(key))
  const tampered=JSON.parse(JSON.stringify(received))
  tampered.content='{}'
  assert.equal(decode(tampered),null)
  for(const bad of [{pin:[123,0]},{amount:-3},{photos:['data:text/html,x']},{type:'review',stars:9},{hour:'99:99'}]){
    assert.equal(decode(sign({...trip,...bad})),null)
  }
  assert.equal(decode(sign({user:'Test',parent:received.id,type:'comment',text:'Which spoon?',photos:[]})).parent,received.id)
})
test('trip success excludes catch-only posts and reviews use the latest vote',()=>{
  const logs=[trip,{...trip,skunk:true},{...trip,type:'catch',amount:2}]
  assert.equal(summary(logs).rate,'50%')
  assert.equal(summary(logs).catches,6)
  assert.equal(summary(logs).skunks,1)
  assert.equal(rating([{type:'review',pub:'a',time:1,stars:1},{type:'review',pub:'a',time:2,stars:5},{type:'review',pub:'b',time:2,stars:3}]),'4.0 / 5 (2)')
})
test('AI matches water, season and weather and only maps opt-in successful pins',()=>{
  const logs=statistics([{...trip,date:'2025-06-01',pin:null},trip,{...trip,skunk:true},{...trip,water:waters[0]}])
  const matches=similar(logs.reports,[{name:trip.water.name,pin:trip.pin,hour:8,wind:6,pressure:1008,air:42}],'2026-12-16')
  assert.equal(matches.reports.length,3)
  assert.equal(matches.reports[0].season,'Winter')
  assert.equal(matches.reports[1].fish,0)
  assert.equal(matches.reports[2].precision,'water center')
  assert.deepEqual(matches.newPins.map(p=>p.pin),[trip.pin])
  assert.equal(logs.reports[0].weather.sky,'Overcast')
  assert.ok(!JSON.stringify(logs).includes('Fixture'))
})

import {nearestRegion,marineContext} from './site/marine.mjs'
test('MRIP is coastal only, preserves reporting periods and omits imprecise estimates',()=>{
  const {regions}=JSON.parse(readFileSync('site/mrip.json'))
  assert.equal(nearestRegion(regions,1,'NY',[40,-73]),'')
  assert.equal(nearestRegion(regions,3,'FL',[27,-82.9]),'FL-G')
  assert.equal(nearestRegion(regions,3,'FL',[27,-80.1]),'FL-A')
  assert.equal(nearestRegion(regions,3,'CO',[38,-104]),'')
  const result=marineContext(regions,'NJ','Summer flounder')
  assert.match(result.scope,/New Jersey/)
  assert.ok(result.periods.some(p=>p.period.includes('final')))
  for(const region of Object.values(regions)) for(const p of region.periods){
    assert.ok(p.throughMonth>0 && p.throughMonth<=12)
    assert.ok(p.catch.every(c=>c.fish>0 && c.pse<=30 && c.low95<=c.fish && c.high95>=c.fish))
  }
})
