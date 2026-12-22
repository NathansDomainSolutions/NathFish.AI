// Every named US lake, reservoir, bay, river and creek, from the index waters-build.mjs makes.
import {json} from './data.mjs'
import {pueblo} from './guide.mjs'
export const kindName=['Tailwater','Lake or reservoir','Pond or small lake','Coast','River or creek']
export const states={AL:'Alabama',AK:'Alaska',AZ:'Arizona',AR:'Arkansas',CA:'California',CO:'Colorado',CT:'Connecticut',DE:'Delaware',DC:'District of Columbia',FL:'Florida',GA:'Georgia',HI:'Hawaii',ID:'Idaho',IL:'Illinois',IN:'Indiana',IA:'Iowa',KS:'Kansas',KY:'Kentucky',LA:'Louisiana',ME:'Maine',MD:'Maryland',MA:'Massachusetts',MI:'Michigan',MN:'Minnesota',MS:'Mississippi',MO:'Missouri',MT:'Montana',NE:'Nebraska',NV:'Nevada',NH:'New Hampshire',NJ:'New Jersey',NM:'New Mexico',NY:'New York',NC:'North Carolina',ND:'North Dakota',OH:'Ohio',OK:'Oklahoma',OR:'Oregon',PA:'Pennsylvania',RI:'Rhode Island',SC:'South Carolina',SD:'South Dakota',TN:'Tennessee',TX:'Texas',UT:'Utah',VT:'Vermont',VA:'Virginia',WA:'Washington',WV:'West Virginia',WI:'Wisconsin',WY:'Wyoming'}
export const km=(a,b)=>111*Math.hypot(a[0]-b[0],(a[1]-b[1])*Math.cos(a[0]*Math.PI/180))
export const curated=pueblo.map(spot=>({name:spot.name,kind:spot.kind,pin:spot.pin,state:'CO',size:20,spot}))
// The detailed local guide for a water, when there is one.
export const known=w=>curated.find(c=>c.name===w.name && km(c.pin,w.pin)<5)||w
const water=([name,kind,lat,lon,state,size=0])=>({name,kind,pin:[lat,lon],state,size})
const covered=w=>curated.some(c=>(c.name===w.name||c.spot.alias===w.name) && km(c.pin,w.pin)<12)
const files=new Map()
function file(name){
  if(!files.has(name)) files.set(name,json('waters/'+name+'.json').catch(e=>{files.delete(name);throw e}))
  return files.get(name)
}
async function tiles(south,west,north,east){
  const {tiles}=await file('index'),names=[]
  for(let y=Math.floor(south/2)*2;y<=north;y+=2) for(let x=Math.floor(west/2)*2;x<=east;x+=2) if(tiles.includes(y+'_'+x)) names.push(y+'_'+x)
  return (await Promise.all(names.map(file))).flat()
}
// Largest waters first. Small creeks join in once the map is close enough to tell them apart.
export async function inView({south,west,north,east},zoom){
  const inside=([lat,lon])=>lat>=south && lat<=north && lon>=west && lon<=east
  const rows=zoom<9?(await file('index')).wide:await tiles(south,west,north,east)
  const list=rows.filter(r=>inside([r[2],r[3]]) && (r[1]!==4||r[5]||zoom>=11)).map(water).filter(w=>!covered(w))
  return [...curated.filter(c=>inside(c.pin)),...list]
}
export async function nearby(pin,count=8,reach=40){
  const lat=reach/111,lon=lat/Math.cos(pin[0]*Math.PI/180)
  const rows=(await tiles(pin[0]-lat,pin[1]-lon,pin[0]+lat,pin[1]+lon)).map(water).filter(w=>!covered(w))
  const seen=new Set()
  let rivers=0
  return [...curated,...rows].map(w=>({w,far:km(pin,w.pin)})).filter(x=>x.far<=reach)
    .map(x=>({...x,rank:x.far-8*Math.min(x.w.kind===4?2:5,Math.log2(1+4*x.w.size))+(x.w.kind===4&&!x.w.size?12:0)+(/\b(tank|sewage|waste|ww|tailings|treatment|stock|company|power|effluent|cooling)\b/i.test(x.w.name)?60:0)}))
    .sort((a,b)=>a.rank-b.rank).filter(({w})=>!seen.has(w.name) && (w.kind!==4||++rivers<=count/2) && seen.add(w.name)).slice(0,count).map(x=>x.w)
}
const plain=s=>s.toLowerCase().replace(/\b(lake|reservoir|res|pond|ponds|the|state|park)\b/g,'').replace(/[^a-z]/g,'')
export function toSpot(w,stock){
  if(w.spot) return {...w.spot,state:'CO'}
  const report=w.state==='CO' && stock?.reports.find(r=>plain(r.name)===plain(w.name))
  return {name:w.name,kind:w.kind,pin:w.pin,state:w.state,place:kindName[w.kind]+(states[w.state]?' in '+states[w.state]:''),target:'Any fish',
    species:'No survey on file for this water. Your state fish and wildlife agency lists what lives here.',
    access:'Confirm public access and parking before you go. Some waters shown on the map are private.',...report?{stock:report.name}:{}}
}
