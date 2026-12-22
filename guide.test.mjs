import {test} from 'node:test'
import assert from 'node:assert/strict'
import {readFileSync,readdirSync} from 'node:fs'
import {pueblo,request,plan,advice,breakdown,sunriseBearing,relevantNotes} from './site/guide.mjs'
import {classify,hazards,localAnswer,generalAnswer} from './site/questions.mjs'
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

import {valid,tally,fishIn} from './site/community.mjs'
test('one trip can hold several species and stays readable for older pages',()=>{
  const fish=[{species:'Rainbow trout',amount:3,weight:null,length:14},{species:'Brown trout',amount:1,weight:2,length:null}]
  const {species,amount,weight,length,...base}=trip
  const log={...base,...tally(fish),stars:4}
  assert.equal(log.amount,4)
  assert.equal(log.length,14)
  assert.equal(fishIn(log).length,2)
  assert.ok(valid(log))
  assert.ok(!valid({...log,amount:9}))
  assert.ok(!valid({...log,stars:7}))
  assert.ok(!valid({...log,fish:[{species:'',amount:4}]}))
  assert.equal(tally([fish[0]]).fish,undefined)
  assert.ok(valid({...base,skunk:true}))
  assert.equal(rating([{...log,pub:'a',time:1}]),'4.0 / 5 (1)')
})
import {match} from './site/search.mjs'
import {nearby,inView,toSpot} from './site/waters.mjs'
import {readFile} from 'node:fs/promises'
test('water search ranks exact names and respects the state',()=>{
  const rows=[['Higgins Lake Outlet',4,44,-84,'MI'],['Lake Higgins',2,36,-79,'NC'],['Higgins Lake',1,44.4,-84.7,'MI',39],['Hidden Lake',2,1,1,'MI']]
  assert.deepEqual(match(rows,'higgins lake').map(r=>r[4]),['MI','NC','MI'])
  assert.deepEqual(match(rows,'Higgins Lake','NC').map(r=>r[0]),['Lake Higgins'])
})
test('every state has numbered waters and Pueblo keeps its three guides',async t=>{
  const real=globalThis.fetch
  t.after(()=>{globalThis.fetch=real})
  globalThis.fetch=async url=>new Response(await readFile('site/'+url))
  const near=await nearby([38.2545,-104.6091])
  assert.deepEqual(near.filter(w=>w.spot).map(w=>w.name).sort(),['Arkansas River Tailwater','Lake Pueblo','Runyon Lake'])
  assert.equal(new Set(near.map(w=>w.name)).size,near.length)
  assert.equal(toSpot(near.find(w=>w.name==='Runyon Lake')).stock,'Runyon Lake')
  for(const [lat,lon] of [[44.76,-85.62],[29.76,-95.36],[61.2,-149.9],[21.3,-157.8],[25.8,-80.3],[47.6,-122.3],[43.7,-70.3]])
    assert.ok((await inView({south:lat-1,north:lat+1,west:lon-1,east:lon+1},9)).length>5,lat+','+lon)
})
test('weather requests run two at a time, guide first, and wait out rate limits',async()=>{
  const {inLine,patient}=await import('./site/data.mjs')
  let running=0,most=0
  const order=[]
  const job=n=>async()=>{most=Math.max(most,++running);order.push(n);await new Promise(r=>setTimeout(r,5));running--;if(n===2) throw Error('x')}
  await Promise.allSettled([1,2,3,4,5].map(n=>inLine(job(n))).concat(inLine(job('guide'),true)))
  assert.equal(most,2)
  assert.deepEqual(order,[1,2,'guide',3,4,5])
  let tries=0
  assert.equal(await patient(async()=>{if(++tries<3) throw Object.assign(Error(),{status:429});return 'ok'},1),'ok')
  await assert.rejects(patient(async()=>{tries++;throw Error('offline')},1))
  assert.equal(tries,4)
  const limits=[]
  await assert.rejects(patient(async ms=>{limits.push(ms);throw new DOMException('slow','TimeoutError')},1,[6,8]))
  assert.deepEqual(limits,[6,8])
})
import {ranks,stats as rankStats,standing} from './site/rank.mjs'
test('angler rank counts private and shared trips once',()=>{
  const water={name:'Lake Pueblo',center:[38.267,-104.77]}
  const made=(n,extra={})=>({type:'trip',date:'2026-06-'+String(n).padStart(2,'0'),hour:'08:00',text:'',gear:'',photos:[],water,skunk:false,species:'Walleye',amount:2,weight:null,length:null,...extra})
  assert.deepEqual([standing([]).now.name,standing([]).progress],['Greenhorn',0])
  const local={...made(1),id:'local',private:true,time:1},shared={...made(1),id:'event',pub:'a',user:'Al',time:9}
  assert.deepEqual(standing([local,shared]).have,{trips:1,fish:2,species:1,waters:1})
  assert.deepEqual(standing([shared,local]),standing([local]))
  assert.equal(standing([local]).now.name,'Bank Angler')
  // Comments and pictures never count. Skunked trips do. Species ignore case, and a nearby pin is the same water.
  const mixed=standing([local,{...made(2),id:'b',species:' walleye',water:{name:'lake pueblo',center:[38.27,-104.76]}},{...made(3),id:'c',skunk:true},{type:'comment',text:'hi'},{type:'profile'}])
  assert.deepEqual(mixed.have,{trips:3,fish:4,species:1,waters:1})
  const many=(count,kinds,places,amount)=>Array.from({length:count},(_,i)=>made(1+i%28,{hour:String(i%24).padStart(2,'0')+':00',text:'t'+i,amount,species:'s'+i%kinds,water:{name:'w'+i%places,center:[40,-100]}}))
  const five=standing(many(5,2,2,2))
  assert.deepEqual([five.now.name,five.progress],['Regular',0])
  assert.equal(standing(many(5,2,1,2)).now.name,'Bank Angler')
  const top=standing(many(100,12,15,4))
  assert.deepEqual([top.now.name,top.next,top.progress],['Master Angler',undefined,100])
  ranks.slice(1).forEach((r,i)=>assert.ok(rankStats.every(k=>r[k]>ranks[i][k])))
})

test('score breakdown totals the shown score for every water type and condition',()=>{
  const {weather}=structuredClone(data)
  weather.hourly.temperature_2m=hourly.time.map((_,i)=>20+i*7%75)
  weather.hourly.wind_speed_10m=hourly.time.map((_,i)=>i*5%22)
  weather.hourly.wind_gusts_10m=hourly.time.map((_,i)=>i*3%33)
  weather.hourly.cloud_cover=hourly.time.map((_,i)=>i*31%100)
  weather.hourly.precipitation_probability=hourly.time.map((_,i)=>i*17%100)
  let seen=0,tide=0
  for(const kind of [0,1,2,3,4]) for(const set of [data.weather,weather]) for(let day=0;day<6;day++){
    const tides=kind===3?[{date:dates[day+3],minutes:480,type:'H'},{date:dates[day+3],minutes:840,type:'L'}]:[]
    const p=plan(rules,{...pueblo[0],kind},{weather:set,water:46},day,'All day',{date:'2026-12-20'},0,tides)
    if(!p.best) continue
    const parts=breakdown(rules,p)
    seen++
    tide+=parts.some(([name])=>name==='Moving tide')
    assert.equal(parts.reduce((n,[,x])=>n+x,0),p.best.score/2)
  }
  assert.ok(seen>40 && tide>0)
  assert.deepEqual(breakdown(rules,plan(rules,pueblo[0],{...data,water:71},1,'All day')),[])
})
test('instant guide answers every chip and topic without AI',()=>{
  const chips={'What bait and rig should I use?':'tackle','Why this time window?':'why','Why is there no good window?':'why','Any recent stocking here?':'fish','When are high and low tide?':'tide',
    'Where should I cast?':'cast','Are ice and wind a safety risk?':'ice','Is ice a safety risk?':'ice','Is it safe with this wind and cold?':'safety','What time should I fish?':'spot','How do I tie a fishing knot?':'knots','How do I release a fish safely?':'release'}
  for(const [q,topic] of Object.entries(chips)){
    assert.equal(classify(q.toLowerCase()),topic,q)
    // A chip must not move the angler to another day, period, water or species.
    assert.deepEqual(request(q,dates.slice(3),2,'Morning'),{day:2,period:'Morning',kind:null,target:undefined})
  }
  assert.equal(classify('why do fish bite in the morning'),'habits')
  for(const [q,topic] of Object.entries({'what bait':'tackle','how do i catch bass':'tackle','what are they biting on':'tackle','what lure should i use':'tackle','best time to fish':'spot','is it windy':'weather','how is the weather':'weather','how deep should i fish':'cast','are there weeds':'cover','can i bring a kayak':'boat','is it safe to go out':'ice','why is the score so low':'why','what fish are in here':'fish','what is the meaning of life':'unknown'})) assert.equal(classify(q),topic,q)
  const topics=['spot','schedule','tackle','cast','cover','boat','ice','safety','fish','weather','tide','knots','release','habits','why','unknown']
  const windy=structuredClone(data)
  windy.weather.hourly.wind_gusts_10m=hourly.time.map(()=>40)
  for(const set of [data,windy]) for(const spot of [...pueblo.map(s=>({...s,state:'CO'})),{...pueblo[0],kind:3,state:'NJ',stock:undefined}]){
    const p=plan(rules,spot,set,1,'All day',null,0),g=advice(p,'Walleye')
    for(const topic of topics) for(const q of ['','stock']){
      const text=JSON.stringify(localAnswer(topic,p,g,[{name:'Runyon Lake',date:'2026-12-04'}],q,{fish:'Walleye',score:50,parts:breakdown(rules,p)}))
      assert.ok(text.length>40 && !/undefined|NaN|null|Infinity/.test(text),topic+text)
    }
  }
  for(const topic of topics) assert.ok(generalAnswer(topic,'',0,null).length>40)
  const p=plan(rules,pueblo[2],windy,1,'All day')
  assert.ok(hazards(p).windy && hazards(p).cold)
  assert.match(JSON.stringify(localAnswer('why',p,advice(p,'Bass'),[],'')),/gusts up to 40 mph/)
})
test('offline shell lists every module the page needs',()=>{
  const shell=readFileSync('site/sw.js','utf8')
  for(const name of readdirSync('site').filter(n=>n.endsWith('.mjs'))) assert.ok(shell.includes("'"+name+"'"),name)
})

import {clean,merge,same,readLink,writeLink} from './site/spots.mjs'
test('spot links restore the same water and view and refuse bad input',()=>{
  const spot={name:"O'Neil & Sons #2 (North) 100% Lac Été",kind:3,pin:[40.12345,-73.98765],state:'NJ'},view={period:'Evening',fish:'bass',date:'2026-12-22'}
  const link=writeLink(spot,view)
  assert.deepEqual(readLink(link),{spot,view})
  assert.equal(writeLink(readLink(link).spot,readLink(link).view),link)
  for(const p of pueblo) assert.equal(readLink(writeLink({...p,state:'CO'})).spot.kind,p.kind)
  assert.deepEqual(readLink(writeLink(spot,{period:'All day',fish:null})).view,{period:'All day',fish:null,date:null})
  for(const bad of ['','#guide','#map','#guide?','#guide?name=A&type=lake','#guide?name=A&lat=&lon=&type=lake','#guide?name=A&lat=91&lon=0&type=lake','#guide?name=A&lat=4&lon=5&type=sea','#guide?lat=4&lon=5&type=lake']) assert.equal(readLink(bad),null,bad)
  const odd=readLink('#guide?name=A&lat=4&lon=5&type=tailwater&state=%3Cb%3E&time=noon&fish=%3Cimg%3E&date=soon')
  assert.deepEqual(odd,{spot:{name:'A',kind:4,pin:[4,5],state:''},view:{period:'All day',fish:null,date:null}})
})
test('restored favorites merge without duplicates, bad rows or lost scores',()=>{
  const own=[{name:'Runyon Lake',kind:2,pin:pueblo[2].pin,state:'CO',score:61,date:'2026-12-21'}]
  const list=merge(own,[{...own[0],score:3},{name:'Echo',kind:1,pin:[39.6,-105.6],state:'CO',extra:1},null,{name:'x'},{name:'y',kind:1,pin:['1',2]}])
  assert.deepEqual(list,[own[0],{name:'Echo',kind:1,pin:[39.6,-105.6],state:'CO'}])
  assert.equal(merge([],Array.from({length:30},(_,i)=>({name:'w'+i,kind:1,pin:[i,i]}))).length,20)
  assert.ok(!same({name:'My spot',pin:[38,-104]},{name:'My spot',pin:[38.01,-104]}))
  assert.equal(clean({name:'a'.repeat(200),kind:1,pin:[1,2]}).name.length,80)
})
