import {json} from './data.mjs'
import {curated,states} from './waters.mjs'
const names='https://carto.nationalmap.gov/arcgis/rest/services/geonames/MapServer/'
const wet=/\b(lake|lakes|reservoir|river|creek|pond|ponds|bay|fork|brook|bayou|sound|inlet|rio)\b/i
// Words too common to search by. waters-build.mjs uses the same list to file each name.
export const common=new Set('lake lakes reservoir river creek pond ponds bay fork north south east west big little upper lower the of and number no tank tanks'.split(' '))
const code=s=>{
  const t=(s||'').trim().toLowerCase()
  return Object.keys(states).find(k=>k.toLowerCase()===t||states[k].toLowerCase()===t)
}
async function towns(text,state){
  const {results=[]}=await json('https://geocoding-api.open-meteo.com/v1/search?count=8&name='+encodeURIComponent(text),7000)
  return results.filter(r=>/^PPL/.test(r.feature_code||'PPL') && (!state||r.admin1===states[state]))
    .map(r=>({type:'town',name:r.name,detail:[r.admin1,r.country_code].filter(Boolean).join(', '),state:r.country_code==='US'?code(r.admin1):'',pin:[r.latitude,r.longitude]}))
}
// Creeks are too many to index, so those names come from the USGS place-name service.
async function creeks(text,state){
  const clean=text.toUpperCase().replace(/[^A-Z0-9 .'-]/g,'').replaceAll("'","''")
  const where=`UPPER(gaz_name) LIKE '${clean}%' AND gaz_featureclass='Stream'`+(state?` AND state_alpha LIKE '%${state}%'`:'')
  const d=await json(names+'6/query?'+new URLSearchParams({f:'json',outSR:4326,where,outFields:'gaz_name,state_alpha,county_name',returnGeometry:true,resultRecordCount:12}),7000)
  return (d.features||[]).filter(f=>f.geometry?.points?.length).map(({attributes:a,geometry:{points}})=>{
    const [x,y]=points[points.length>>1]
    return [a.gaz_name,4,+y.toFixed(4),+x.toFixed(4),(a.state_alpha||'').slice(0,2),0,(a.county_name||'').split(',')[0]]
  })
}
export function match(rows,text,state){
  const want=text.toLowerCase().match(/[a-z0-9]+/g)||[],whole=want.join(' ')
  const rank=name=>{
    const n=(name.toLowerCase().match(/[a-z0-9]+/g)||[]).join(' ')
    return n===whole||[...want].sort().join()===n.split(' ').sort().join()?0:n.startsWith(whole+' ')?1:want.every(w=>(' '+n).includes(' '+w))?2:9
  }
  return rows.filter(r=>!state||r[4]===state).map(r=>({r,n:rank(r[0])})).filter(x=>x.n<9)
    .sort((a,b)=>a.n-b.n||(b.r[5]||0)-(a.r[5]||0)).slice(0,8).map(x=>x.r)
}
async function waters(text,state){
  const all=text.toLowerCase().match(/[a-z0-9]+/g)||[],rare=all.filter(w=>!common.has(w) && w.length>1)
  if(!all.length||text.length<3) return []
  // The longest word usually has the smallest file worth reading.
  const word=(rare.length?rare:all).sort((a,b)=>b.length-a.length)[0].slice(0,2)
  const [rows,streams]=await Promise.all([json('names/n-'+word+'.json').catch(e=>{if(!navigator.onLine) throw e;return []}),/\b(creek|fork|brook|run|bayou|branch)\b/i.test(text)?creeks(text,state).catch(()=>[]):[]])
  const own=curated.filter(c=>[c.name,c.spot.alias].some(n=>n && match([[n]],text).length) && (!state||state==='CO'))
  const found=match([...rows,...streams],text,state).map(([name,kind,lat,lon,st,size=0,county])=>({name,kind,pin:[lat,lon],state:st,size,county}))
    .filter(w=>!own.some(o=>o.name===w.name||o.spot.alias===w.name && w.state==='CO'))
  return [...own,...found].map(w=>({...w,type:'water',detail:[w.county && w.county+' County',states[w.state]].filter(Boolean).join(', ')}))
}
export async function searchPlaces(query){
  const [text,suffix]=query.trim().split(',').map(s=>s.trim())
  const zip=/^\d{5}$/.test(text)
  const [a,b]=await Promise.allSettled([towns(text,code(suffix)),zip?[]:waters(text,code(suffix))])
  if(a.status==='rejected' && b.status==='rejected') throw Error('Search is offline. Check your connection, or pick a spot on the map.')
  const lake=b.value||[]
  // A US ZIP is also a postcode abroad, so those only show when nothing here matches.
  const us=zip?(a.value||[]).filter(t=>t.detail.endsWith('US')):[]
  const town=us.length?us:a.value||[]
  return wet.test(text)?[...lake.slice(0,8),...town.slice(0,3)]:[...town.slice(0,5),...lake.slice(0,5)]
}
