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
