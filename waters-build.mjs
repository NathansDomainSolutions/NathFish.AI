// Builds the map's water index (site/waters) from USGS data. Run by hand to refresh it:
//   node waters-build.mjs [cache folder] [--quick]
// --quick skips lake sizes, which only decide pond or lake and what shows first when zoomed out.
// Names and points come from the Geographic Names Information System. Lake sizes
// come from the National Hydrography Dataset, which is slow at times.
// Finished pages are cached, so an interrupted run picks up where it stopped.
import {mkdir,readFile,writeFile,rm} from 'node:fs/promises'
import {join} from 'node:path'
import {tmpdir} from 'node:os'
import {common} from './site/search.mjs'
const cache=process.argv.slice(2).find(a=>!a.startsWith('--'))||join(tmpdir(),'nathfish-waters')
const names='https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer/'
const nhd='https://hydro.nationalmap.gov/arcgis/rest/services/nhd/MapServer/'
await mkdir(cache,{recursive:true})
const lower=o=>Object.fromEntries(Object.entries(o).map(([k,v])=>[k.toLowerCase(),v]))
async function page(id,url,params,shape){
  const file=join(cache,id+'.json')
  try{return JSON.parse(await readFile(file,'utf8'))}catch{}
  for(let attempt=0;;attempt++) try{
    const d=await fetch(url+'/query?'+new URLSearchParams({f:'json',outSR:4326,...params}),{signal:AbortSignal.timeout(45000)}).then(r=>r.json())
    if(!d.features) throw Error(d.error?.message||'No features')
    const result={more:!!d.exceededTransferLimit,rows:d.features.map(f=>shape(lower(f.attributes),f.geometry)).filter(Boolean)}
    await writeFile(file,JSON.stringify(result))
    return result
  }catch(e){
    if(attempt===3) throw Error(id+': '+e.message)
    await new Promise(r=>setTimeout(r,1500*2**attempt))
  }
}
async function pool(tasks,size){
  const out=[]
  await Promise.all(Array.from({length:size},async()=>{for(let t;(t=tasks.shift());) out.push(await t())}))
  return out.flat()
}
const seq=async(id,url,params,shape)=>{
  const out=[]
  for(let n=0;;n++){
    const {more,rows}=await page(id+n,url,{...params,resultOffset:n*2000,resultRecordCount:2000},shape)
    out.push(...rows)
    if(!more) return out
  }
}
const layer=async(n,where)=>{
  const {count}=await fetch(names+n+'/query?f=json&returnCountOnly=true&where=1%3D1').then(r=>r.json())
  return pool(Array.from({length:Math.ceil(count*1.02/2000)},(_,i)=>async()=>(await page('names'+n+'-'+i,names+n,
    {where:`OBJECTID>${i*2000} AND OBJECTID<=${(i+1)*2000}`+where,outFields:'gaz_id,gaz_name,gaz_featureclass,state_alpha,isunknowncoords'},
    (a,g)=>{
      const points=(g?.points||[[g?.x,g?.y]]).filter(p=>Number.isFinite(p[0]) && p[0] && p[1])
      return points.length && [a.gaz_id,a.gaz_name,a.gaz_featureclass,(a.state_alpha||'').slice(0,2),thin(points)]
    })).rows),4)
}
// One point roughly every 10 miles along a river.
function thin(points){
  const cells=new Map()
  for(const [x,y] of points){
    const key=Math.floor(y/0.15)+'|'+Math.floor(x/0.18)
    if(!cells.has(key)) cells.set(key,[+y.toFixed(4),+x.toFixed(4)])
  }
  return [...cells.values()]
}
const [still,streams]=await Promise.all([
  layer(7," AND gaz_featureclass IN ('Lake','Reservoir','Bay','Channel')"),
  layer(6," AND gaz_featureclass='Stream'")])
console.log(still.length+' lakes and bays, '+streams.length+' streams')
const extra=async(label,work)=>{
  if(process.argv.includes('--quick')) return []
  try{const r=await work();console.log(r.length+' '+label);return r}
  catch(e){console.log('Continuing without '+label+'. '+e.message);return []}
}
const tileOf=(lat,lon)=>Math.floor(lat/2)*2+'_'+Math.floor(lon/2)*2
const areas=new Map(),known=new Set(still.map(r=>+r[0]))
// Continuing from the last record id is far quicker here than page offsets or map areas.
// Four separate id ranges run side by side.
const lakes=await extra('sized lakes',()=>pool([[0,5e6],[5e6,9e6],[9e6,14e6],[14e6,1e9]].map(([start,end])=>async()=>{
  const out=[]
  for(let last=start;;){
    const {more,rows}=await page('lakes-'+last,nhd+12,{where:`gnis_name IS NOT NULL AND OBJECTID>${last} AND OBJECTID<=${end}`,orderByFields:'OBJECTID',resultRecordCount:2000,
      outFields:'OBJECTID,gnis_id,gnis_name,ftype,areasqkm',returnGeometry:true,maxAllowableOffset:0.002,geometryPrecision:4},
      (a,g)=>[+a.gnis_id,a.gnis_name,a.ftype,a.areasqkm,...g?.rings?.length?inside(g.rings).toReversed():[0,0],a.objectid])
    out.push(...rows)
    if(!more) return out.filter(r=>r[4] && [390,436,493].includes(r[2]))
    last=rows.at(-1)[6]
    console.log('record '+last+' of '+end)
  }
}),4))
lakes.push(...await extra('named bays',()=>seq('bays',nhd+9,{where:'gnis_name IS NOT NULL AND ftype IN (312,445)',outFields:'gnis_id,gnis_name,areasqkm',returnGeometry:true,maxAllowableOffset:0.01,geometryPrecision:4},
  (a,g)=>g?.rings?.length && [+a.gnis_id,a.gnis_name,493,a.areasqkm,...inside(g.rings).toReversed()])))
// Lakes on a tile edge arrive twice, so repeats of the same piece are skipped.
const pieces=new Set(),missing=new Map()
for(const [id,name,type,size,lat,lon] of lakes){
  const piece=id+'|'+size+'|'+lat
  if(pieces.has(piece)) continue
  pieces.add(piece)
  areas.set(id,(areas.get(id)||0)+size)
  if(!known.has(id) && size>(missing.get(id)?.[6]||0)) missing.set(id,[id,name,type===493?'Bay':type===436?'Reservoir':'Lake','',[[+lat.toFixed(4),+lon.toFixed(4)]],,size])
}
// Hydrography rows carry no state. The closest named water supplies it.
const byTile=Map.groupBy(still,r=>tileOf(...r[4][0]))
for(const row of missing.values()){
  const [lat,lon]=row[4][0]
  let best=9
  for(const r of byTile.get(tileOf(lat,lon))||[]){
    const d=Math.hypot(r[4][0][0]-lat,r[4][0][1]-lon)
    if(d<best){best=d;row[3]=r[3]}
  }
  still.push(row)
}
console.log(missing.size+' lakes added')
// The middle of the widest stretch of open water, so labels stay off islands and banks.
function inside(rings){
  const ys=rings.flat().map(p=>p[1]),low=Math.min(...ys),high=Math.max(...ys)
  let best=null
  for(let i=1;i<12;i++){
    const y=low+(high-low)*i/12,xs=[]
    for(const ring of rings) for(let j=1;j<ring.length;j++){
      const [a,b]=[ring[j-1],ring[j]]
      if((a[1]>y)!==(b[1]>y)) xs.push(a[0]+(y-a[1])*(b[0]-a[0])/(b[1]-a[1]))
    }
    xs.sort((a,b)=>a-b)
    for(let j=1;j<xs.length;j+=2) if(!best||xs[j]-xs[j-1]>best.wide) best={wide:xs[j]-xs[j-1],pin:[(xs[j]+xs[j-1])/2,y]}
  }
  return best?.pin||rings[0][0]
}

// Kinds match angler.rt: 1 reservoir or large lake, 2 pond, 3 coast, 4 river.
const waters=[],once=new Set()
for(const [id,name,type,state,[[lat,lon]]] of still){
  if(once.has(id)) continue
  once.add(id)
  const size=areas.get(id)||0
  if(/\(historical\)/i.test(name) || type==='Channel' && !/\b(bay|sound|inlet|pass|harbor|channel)\b/i.test(name)) continue
  waters.push([name.replace(/ Number (\d)/,' No. $1'),['Bay','Channel'].includes(type)?3:size>=0.4?1:2,lat,lon,state,...size?[+size.toPrecision(2)]:[]])
}
// Well-known waters that both USGS lists lack or file under other names.
for(const w of [['Galveston Bay',3,29.57,-94.93,'TX',1500],['Matagorda Bay',3,28.55,-96.25,'TX',1000],['Corpus Christi Bay',3,27.78,-97.27,'TX',430],['San Francisco Bay',3,37.7,-122.28,'CA',1000],
  ['Monterey Bay',3,36.8,-121.92,'CA',700],['San Diego Bay',3,32.66,-117.15,'CA',50],['Delaware Bay',3,39.08,-75.2,'DE',2000],['Barnegat Bay',3,39.85,-74.12,'NJ',170],['Mobile Bay',3,30.44,-88,'AL',1000],
  ['Pamlico Sound',3,35.3,-76,'NC',5000],['Albemarle Sound',3,36.05,-76.2,'NC',1200],['Charlotte Harbor',3,26.75,-82.1,'FL',700],['Cook Inlet',3,60.6,-152,'AK',9000],
  ['Green Bay',1,45,-87.5,'WI',4000],['Saginaw Bay',1,43.85,-83.65,'MI',2900],['Lake Michigan',1,42.8,-87.1,'WI',50000],['Lake Erie',1,42.1,-81.2,'OH',25000],['Lake Ontario',1,43.6,-77.6,'NY',19000],
  ['Lake of the Woods',1,49.1,-94.8,'MN',3800],['Lake Fork Reservoir',1,32.82,-95.55,'TX',110]])
  if(!waters.some(x=>x[0]===w[0] && x[5]>20 && Math.hypot(x[2]-w[2],x[3]-w[3])<1)) waters.push(w)
// Named draws, washes and gulches are dry most of the year, so only names that suggest water count.
for(const [,name,,state,points] of streams)
  if(/\b(river|rio|creek|brook|fork|run|branch|kill|bayou|stream|prong)\b/i.test(name) && !/historical|\b(dry|draw|wash|gulch|arroyo|canyon|ditch|canal|lateral)\b/i.test(name))
{
    const river=/\b(river|rio)\b/i.test(name)
    const shown=river||points.length>5?points:[points[points.length>>1]]
    for(const [lat,lon] of shown) waters.push([name,4,+lat.toFixed(3),+lon.toFixed(3),state,...points.length>12?[9]:river?[1]:[]])
  }
const tiles=new Map()
waters.sort((a,b)=>(b[5]||0)-(a[5]||0))
for(const w of waters){
  const key=tileOf(w[2],w[3])
  if(!tiles.has(key)) tiles.set(key,[])
  tiles.get(key).push(w)
}
await rm('site/waters',{recursive:true,force:true})
await mkdir('site/waters',{recursive:true})
await Promise.all([...tiles].map(([key,rows])=>writeFile('site/waters/'+key+'.json',JSON.stringify(rows))))
// Wide views use the largest waters per tile, so no region is left without numbers.
const wide=[...tiles.values()].flatMap(rows=>rows.filter(r=>r[1]===1||r[1]===3).slice(0,8))
await writeFile('site/waters/index.json',JSON.stringify({built:new Date().toISOString().slice(0,10),tiles:[...tiles.keys()].sort(),wide}))
// Search files are split by the first two letters of each word that matters in a name.
const words=new Map(),listed=new Set()
for(const w of waters){
  const [name,kind,,,state,size]=w
  if(kind===4 && !size) continue
  if(kind===4){
    if(listed.has(name+state)) continue
    listed.add(name+state)
  }
  const all=name.toLowerCase().match(/[a-z0-9]+/g)||[],rare=all.filter(x=>!common.has(x))
  for(const key of new Set((rare.length?rare:all).map(x=>x.slice(0,2)))){
    if(!words.has(key)) words.set(key,[])
    words.get(key).push(w)
  }
}
await rm('site/names',{recursive:true,force:true})
await mkdir('site/names',{recursive:true})
// Windows cannot store con, nul and similar names, so every file starts with n-.
await Promise.all([...words].map(([key,rows])=>writeFile('site/names/n-'+key+'.json',JSON.stringify(rows))))
console.log(waters.length+' waters in '+tiles.size+' tiles')
