import {generateSecretKey,getPublicKey,finalizeEvent,encrypt,decrypt,SimplePool} from './vendor/nostr.mjs'
import {waters,waterId,kind,group,decode,caught,summary,rating,totalFish} from './community.mjs'
import {conditionsAt,statistics,similar,record} from './stats.mjs'
import {marineMap} from './marine.mjs'

const $=id=>document.getElementById(id)
const safe=s=>String(s).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const relays=['wss://relay.damus.io','wss://relay.primal.net','wss://relay.nostr.net','wss://nos.lol']
const pool=new SimplePool()
const events=new Map(),known=new Map(waters.map(w=>[waterId(w),w]))
const readUsers=()=>JSON.parse(localStorage.getItem('nf.accounts')||'[]')
const currentDay=()=>new Date().toLocaleDateString('sv-SE')
const coords=map=>[+map.getCenter().lat.toFixed(5),+map.getCenter().wrap().lng.toFixed(5)]
const latest=()=>[...events.values()].sort((a,b)=>b.time-a.time)
const threads=()=>latest().filter(p=>['trip','catch','review'].includes(p.type))
let active='',user,secret,postType,parent,center,subscription,map,picker,markers,focus='',pendingPost,guideAt
let memory
async function archive(event){
  if(!memory) memory=new Promise((resolve,reject)=>{
    const req=indexedDB.open('nathfish.posts',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('posts',{keyPath:'id'})
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
  const db=await memory
  return new Promise((resolve,reject)=>{
    const store=db.transaction('posts',event?'readwrite':'readonly').objectStore('posts')
    const req=event?store.put(event):store.getAll()
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
function accept(event){
  if(events.has(event.id)) return false
  const p=decode(event)
  if(!p) return false
  if(['catch','trip','review'].includes(p.type)) known.set(waterId(p.water),p.water)
  events.set(p.id,p)
  return true
}
async function sync(){
  subscription?.close()
  $('network').textContent='Connecting…'
  let timer
  const filter={kinds:[kind],'#t':[group],limit:500}
  const receive=e=>{
    if(!accept(e)) return
    clearTimeout(timer)
    timer=setTimeout(draw,150)
  }
  subscription=pool.subscribeMany(relays,filter,{onevent:receive,oneose(){
    const count=[...pool.listConnectionStatus().values()].filter(Boolean).length
    $('network').textContent=count?count+' relay'+(count===1?'':'s')+' online':'Offline • cached posts only'
    draw()
  },onclose(){if($('network').textContent==='Connecting…') $('network').textContent='Could not connect. Retry refresh.'}})
  if(user){
    for(const e of await archive().catch(()=>[])) if(e.pubkey===user.pub) receive(e)
    const mine=await pool.querySync(relays,{...filter,authors:[user.pub]},{maxWait:5500})
    for(const e of mine) receive(e)
  }
}
async function publish(payload){
  if(!secret) throw Error('Sign in before posting.')
  const content=JSON.stringify({...payload,user:user.name})
  if(content.length>59000) throw Error('Photos too large. Try fewer images.')
  if(!pendingPost || pendingPost.content!==content || pendingPost.pubkey!==user.pub){
    pendingPost=finalizeEvent({kind,created_at:Math.floor(Date.now()/1000),tags:[['t',group]],content},secret)
  }
  const event=pendingPost
  if(!decode(event)) throw Error('Check the fields and choose a valid water and pin.')
  try{
    await Promise.any(pool.publish(relays,event,{maxWait:7000}))
  }catch{throw Error('No relay accepted the post. Your form is still here. Check connectivity and retry.')}
  accept(event)
  pendingPost=null
  await archive(event).catch(()=>{$('accountMessage').textContent='Published, but browser storage failed. Save a backup.'})
  draw()
}

async function photos(files,portrait=false){
  if(files.length>3) throw Error('Choose up to three pictures.')
  const result=[]
  for(const file of files){
    if(file.size>15000000 || !['image/jpeg','image/png','image/webp'].includes(file.type)) throw Error('Choose a JPG, PNG or WebP under 15 MB.')
    const image=await createImageBitmap(file)
    const canvas=document.createElement('canvas')
    let size=portrait?180:1050,src
    do{
      const scale=Math.min(1,size/Math.max(image.width,image.height))
      canvas.width=Math.max(1,Math.round(image.width*scale))
      canvas.height=Math.max(1,Math.round(image.height*scale))
      canvas.getContext('2d').drawImage(image,0,0,canvas.width,canvas.height)
      src=canvas.toDataURL('image/jpeg',0.77)
      size*=0.78
    }while(src.length>54000/files.length)
    image.close()
    result.push(src)
  }
  return result
}
function userList(){
  $('saved').replaceChildren(...readUsers().map(u=>new Option(u.name+' #'+u.pub.slice(0,7),u.pub)),new Option('Create new account',''))
  $('savedLabel').hidden=!readUsers().length
  $('saved').onchange()
}
$('saved').onchange=()=>{
  const existing=!!$('saved').value
  $('usernameLabel').hidden=existing
  $('username').disabled=existing
  $('password').autocomplete=existing?'current-password':'new-password'
  $('enter').textContent=existing?'Sign in':'Create account'
  $('accountMessage').textContent=''
}
function signedIn(profile,key){
  const users=readUsers().filter(u=>u.pub!==profile.pub)
  localStorage.setItem('nf.accounts',JSON.stringify([profile,...users]))
  user=profile
  secret=key
  $('login').reset()
  $('accountMessage').textContent='Signed in. Download your backup for access on another device.'
  draw()
  sync()
  if(postType) compose(postType,parent)
}
$('login').onsubmit=e=>{
  e.preventDefault()
  const pass=$('password').value
  try{
    const saved=readUsers().find(u=>u.pub===$('saved').value)
    if(saved) signedIn(saved,decrypt(saved.locked,pass))
    else{
      const name=$('username').value.trim()
      if(!name) throw Error('Enter a username.')
      const key=generateSecretKey()
      signedIn({name,pub:getPublicKey(key),locked:encrypt(key,pass,16)},key)
    }
  }catch{$('accountMessage').textContent='Check your password, username and browser storage settings.'}
  $('password').value=''
}
$('logout').onclick=()=>{
  secret?.fill(0)
  user=secret=postType=pendingPost=null
  userList()
  draw()
  sync()
}
$('backup').onclick=async()=>{
  const profile=user
  const posts=(await archive()).filter(e=>e.pubkey===profile.pub)
  const file=new Blob([JSON.stringify({profile,posts})],{type:'application/json'})
  const link=document.createElement('a')
  link.download='NathFish-'+profile.pub.slice(0,8)+'.json'
  link.href=URL.createObjectURL(file)
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('restore').onchange=async()=>{
  try{
    const file=$('restore').files[0]
    if(!file || file.size>50000000) throw Error()
    const {profile,posts}=JSON.parse(await file.text())
    const {locked,name,pub}=profile
    if(typeof name!=='string'||!name.trim()||name.length>28||!Array.isArray(posts)) throw Error()
    const key=decrypt(locked,$('password').value)
    if(getPublicKey(key)!==pub) throw Error()
    for(const e of posts) if(e?.pubkey===pub && decode(e)) await archive(e)
    signedIn({name,locked,pub},key)
  }catch{$('accountMessage').textContent='Enter the original password above, then choose a valid NathFish backup (up to 50 MB).'}
  $('password').value=$('restore').value=''
}
$('avatarForm').onsubmit=async e=>{
  e.preventDefault()
  const button=e.submitter
  button.disabled=true
  try{
    await publish({type:'profile',photos:await photos($('avatar').files,true)})
    $('avatarForm').reset()
    $('accountMessage').textContent='Profile picture published.'
  }catch(error){$('accountMessage').textContent=error.message}
  finally{button.disabled=false}
}

function createMap(el,zoom){
  const m=L.map(el,{scrollWheelZoom:false,minZoom:2,worldCopyJump:true}).setView([39,-97],3)
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png',{maxZoom:19,attribution:'© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'}).addTo(m)
  if(zoom) m.setZoom(zoom)
  return m
}
function selectWater(id,post){
  active=id
  focus=post?.id||''
  $('category').value=''
  if(post?.pin) map.setView(post.pin,17)
  else if(id){
    const points=threads().filter(p=>waterId(p.water)===id && p.pin).map(p=>p.pin)
    map.fitBounds([known.get(id).center,...points],{padding:[45,45],maxZoom:15})
  }else{
    const centers=threads().map(p=>p.water.center)
    if(centers.length) map.fitBounds(centers,{padding:[44,44],maxZoom:12})
    else map.setView([39,-97],3)
  }
  draw()
}
function showMarkers(){
  if(!markers) return
  markers.clearLayers()
  const groups=new Map()
  for(const p of threads()){
    const id=waterId(p.water)
    if(!groups.has(id)) groups.set(id,[])
    groups.get(id).push(p)
  }
  for(const [id,rows] of groups){
    const w=known.get(id)
    const total=totalFish(rows)
    const label=w.name+' · '+total+' caught'
    L.marker(w.center,{title:label,icon:L.divIcon({className:'total',html:String(total),iconSize:[35,32]})})
      .bindTooltip(safe(label)).on('click',()=>selectWater(id)).addTo(markers)
    if(active!==id && map.getZoom()<14) continue
    const points=new Map()
    for(const row of rows.filter(p=>p.pin)){
      const name=row.pin.join(',')
      if(!points.has(name)) points.set(name,[])
      points.get(name).push(row)
    }
    for(const entries of points.values()){
      const post=entries[0]
      const text=entries.length+' post(s) · '+(post.species||post.type)
      L.marker(post.pin,{title:text,zIndexOffset:200,icon:L.divIcon({className:'pin',html:'<div class="marker"></div>',iconSize:[28,32],iconAnchor:[14,32]})})
        .bindTooltip(safe(text)).on('click',()=>{
          selectWater(id,post)
          $('board').scrollIntoView({block:'nearest'})
        }).addTo(markers)
    }
  }
}
function waterList(el,first,last){
  el.replaceChildren(new Option(first,''),...[...known.entries()].map(([id,w])=>new Option(w.name+' ('+w.center.map(x=>x.toFixed(2)).join(', ')+')',id)))
  if(last) el.add(new Option('Add a new water…','new'))
}
$('browse').onclick=()=>selectWater('')
$('filter').onchange=()=>selectWater($('filter').value)
$('category').onchange=draw
$('sync').onclick=sync
$('mapSearch').onsubmit=async e=>{
  e.preventDefault()
  const q=$('mapQuery').value.trim().toLowerCase()
  const found=$('matches')
  found.textContent=''
  function add(label,action){
    const btn=document.createElement('button')
    btn.textContent=label
    btn.onclick=()=>{action();found.textContent=''}
    found.append(btn)
  }
  for(const [id,w] of known) if(w.name.toLowerCase().includes(q)) add(w.name,()=>selectWater(id))
  if(found.childElementCount) return
  found.textContent='Searching towns…'
  try{
    const results=await fetch('https://geocoding-api.open-meteo.com/v1/search?count=6&name='+encodeURIComponent(q),{signal:AbortSignal.timeout(6000)}).then(r=>r.json())
    found.textContent=results.results?'':'No matching water yet. Search a nearby town or pan the map.'
    for(const r of results.results||[]) add([r.name,r.admin1,r.country_code].filter(Boolean).join(', '),()=>{selectWater('');map.setView([r.latitude,r.longitude],12)})
  }catch{found.textContent='Could not find that town. Pan the map instead.'}
}
function compose(type,thread){
  postType=type
  parent=thread
  if(!user){
    page('account')
    $('accountMessage').textContent='Create an account or sign in to publish.'
    return
  }
  $('postForm').reset()
  $('postMessage').textContent=''
  $('tripDate').value=$('tripDate').max=currentDay()
  const log=['trip','catch'].includes(type)
  $('gearLabel').hidden=$('hourLabel').hidden=$('weatherNote').hidden=!log
  $('tripHour').required=log
  $('formTitle').textContent={catch:'Log a catch',review:'Review a spot',trip:'Report a trip',comment:'Add a comment'}[type]
  $('waterFields').hidden=type==='comment'
  $('tripDate').required=type!=='comment'
  $('starLabel').hidden=type!=='review'
  $('stars').required=type==='review'
  $('blankLabel').hidden=type!=='trip'
  $('postText').required=['review','comment'].includes(type)
  $('caption').firstChild.textContent={review:'Review',comment:'Comment',catch:'Catch notes',trip:'Trip notes'}[type]
  $('skunk').onchange()
  $('composer').showModal()
  if(type==='comment') return
  if(!picker) picker=createMap('picker',13).on('moveend',updatePin)
  picker.invalidateSize()
  waterList($('postWater'),'Choose water…',true)
  $('postWater').value=active || 'new'
  $('postWater').onchange()
}
$('composer').addEventListener('close',()=>{postType=null})
document.querySelectorAll('[data-post]').forEach(btn=>btn.onclick=()=>compose(btn.dataset.post))
$('skunk').onchange=()=>{
  $('fishFields').hidden=postType!=='catch' && (postType!=='trip'||$('skunk').checked)
  $('species').required=!$('fishFields').hidden
  $('amount').required=!$('fishFields').hidden
}
$('postWater').onchange=()=>{
  const value=$('postWater').value
  const fresh=value==='new'
  $('newLabel').hidden=$('setCenter').hidden=!fresh
  $('newName').required=fresh
  center=known.get(value)?.center
  picker.setView(center||map?.getCenter()||[39,-97],center?14:map?.getZoom()||3,{animate:false})
  $('exact').checked=false
  updatePin()
}
$('setCenter').onclick=()=>{
  center=coords(picker).map(n=>+n.toFixed(3))
  updatePin()
}
$('exact').onchange=updatePin
function updatePin(){
  $('pickerInfo').textContent=center?'Public water center • '+center.join(', '):'Choose an existing water, or pan to the middle of a new water and set its public center first.'
  $('position').textContent=$('exact').checked?'Public pin • '+coords(picker).join(', '):'No exact location shared.'
}
$('postForm').onsubmit=async e=>{
  e.preventDefault()
  $('publish').disabled=true
  $('postMessage').textContent='Sending…'
  try{
    const payload={type:postType,text:$('postText').value.trim(),photos:[]}
    if(postType==='comment') payload.parent=parent
    else{
      if(!center) throw Error('Choose a water or set its public center.')
      payload.water=known.get($('postWater').value)||{name:$('newName').value.trim(),center}
      payload.date=$('tripDate').value
      if($('exact').checked) payload.pin=coords(picker)
      if(postType==='review') payload.stars=+$('stars').value
      if(postType==='trip') payload.skunk=$('skunk').checked
      if(postType!=='review'){
        payload.hour=$('tripHour').value
        payload.gear=$('gear').value.trim()
        payload.weather=await conditionsAt(payload).catch(error=>{
          if(error instanceof RangeError) throw error
          return null
        })
      }
      if(caught(payload)){
        payload.amount=+$('amount').value
        payload.species=$('species').value.trim()
        payload.weight=+$('weight').value||null
        payload.length=+$('length').value||null
      }
      payload.photos=await photos($('photos').files)
    }
    await publish(payload)
    $('composer').close()
    page('forum')
    if(payload.water) selectWater(waterId(payload.water))
  }catch(error){$('postMessage').textContent=error.message}
  finally{$('publish').disabled=false}
}

function author(pub,name){
  const profile=latest().find(p=>p.pub===pub&&p.type==='profile')
  const avatar=profile?.photos[0]
  return (avatar?'<img class="avatar" alt="" src="'+avatar+'">':'')+'<b>'+safe(name)+'</b> <small>#'+pub.slice(0,7)+'</small>'
}
function card(p,replies=true){
  const mine=p.pub===user?.pub
  const by=author(p.pub,p.user)
  if(p.type==='comment') return '<div class="reply">'+by+' · '+new Date(p.time*1000).toLocaleDateString()+'<p>'+safe(p.text)+'</p>'+(replies?'':'<button class="link" data-thread="'+p.parent+'">See thread</button>')+'</div>'
  const headline=p.type==='review'?'★'.repeat(p.stars)+'☆'.repeat(5-p.stars)+' review':
    (p.type==='trip'?'Trip • ':'')+(caught(p)?p.amount+' × '+safe(p.species)+(p.weight?' · '+p.weight+' lb':'')+(p.length?' · '+p.length+' in':''):'Skunked')
  const weather=p.weather && p.type!=='review'?record(p).weather:null
  const comments=replies?latest().filter(c=>c.type==='comment' && c.parent===p.id).reverse():[]
  return '<article class="post"><div class="row"><div>'+by+(mine?' (you)':'')+'</div><span>'+safe(p.date)+' '+(p.type==='review'?'':p.hour)+'</span></div>'+
    '<h3>'+headline+'</h3><button class="link" data-place="'+p.id+'">'+safe(p.water.name)+(p.pin?' • Show pin':' • Water map')+'</button>'+
    (p.type!=='review' && p.gear?'<p><b>Tackle</b> '+safe(p.gear)+'</p>':'')+
    '<p>'+safe(p.text)+'</p>'+p.photos.map((img,i)=>'<button class="photo" data-photo="'+p.id+'" data-index="'+i+'"><img loading="lazy" alt="Catch photo '+(i+1)+'" src="'+img+'"></button>').join('')+
    (weather?'<small>Estimated • '+weather.sky+' · '+weather.airF+'°F air · '+weather.windMph+' mph · '+weather.pressureHPa+' hPa</small>':'')+
    comments.map(c=>card(c)).join('')+'<div><button class="link" data-reply="'+p.id+'">Comment</button> · <button class="link" data-thread="'+p.id+'">Thread</button></div></article>'
}
function draw(){
  if(map){
    waterList($('filter'),'All waters')
    $('filter').value=active
    showMarkers()
    const water=known.get(active)
    const rows=threads().filter(p=>!water||waterId(p.water)===active)
    const pin=events.get(focus)?.pin
    $('board').textContent=pin?'Selected pin':water?.name||'All waters'
    const local=pin?rows.filter(p=>p.pin?.join()===pin.join()):rows
    const visible=local.filter(p=>!$('category').value||($('category').value==='catch'?caught(p):p.type===$('category').value))
    $('rating').textContent=totalFish(local)+' caught'+(water?' · '+rating(local):'')
    $('posts').innerHTML=(pin?'<div class="inside"><button class="link" data-water="back">View all posts at '+safe(water.name)+'</button></div>':'')+
      (visible.map(p=>card(p)).join('')||'<div class="inside">No posts here yet. Log a catch, report a trip or review a fishing spot.</div>')
  }
  $('auth').hidden=!!user
  $('profile').hidden=$('history').hidden=$('logout').hidden=!user
  if(user){
    $('identity').innerHTML=author(user.pub,user.name)
    const own=latest().filter(p=>p.pub===user.pub && p.type!=='profile')
    const stats=summary(own)
    $('stats').innerHTML='<div class="quick"><div>Fish caught<strong>'+stats.catches+'</strong></div><div>Trips<strong>'+stats.trips+'</strong></div><div>Skunked<strong>'+stats.skunks+'</strong></div><div>Success<strong>'+stats.rate+'</strong></div></div><b>Highest success rate</b> '+safe(stats.best)
    $('mine').innerHTML=own.map(p=>card(p,false)).join('')||'<div class="inside">You haven’t posted yet.</div>'
  }else $('mine').textContent=$('identity').textContent=''
}
function showBoard(){
  $('board').scrollIntoView({block:'start'})
}
for(const host of [$('mine'),$('posts')]) host.onclick=e=>{
  const action=e.target.closest('button')?.dataset
  if(!action) return
  if(action.reply) return compose('comment',action.reply)
  if(action.photo){
    $('fullPhoto').src=events.get(action.photo).photos[+action.index]
    $('lightbox').showModal()
    return
  }
  if(action.water) return selectWater(active)
  const p=events.get(action.thread||action.place)
  if(!p?.water){host.insertAdjacentHTML('afterbegin','<p>Thread unavailable on these relays.</p>');return}
  page('forum')
  selectWater(waterId(p.water),p)
  if(action.thread){
    $('board').textContent=p.water.name+' • Thread'
    $('posts').innerHTML='<div class="inside"><button class="link" data-water="back">Back to water</button></div>'+card(p)
    showBoard()
  }else $('catchMap').scrollIntoView({block:'center'})
}
function page(which){
  $('guidePage').hidden=which!=='home'
  $('community').hidden=which!=='forum'
  $('profilePage').hidden=which!=='account'
  for(const id of ['home','forum','account']) $(id).classList.toggle('current',id===which)
  if(which==='forum'){
    if(!map){
      map=createMap('catchMap')
      marineMap(map,'marineForum')
      markers=L.layerGroup().addTo(map)
      map.on('zoomend',showMarkers)
    }
    map.invalidateSize()
    draw()
  }else if(which==='account'){
    if(!user) userList()
    draw()
  }else window.dispatchEvent(new Event('resize'))
  window.scrollTo(0,0)
}
$('forum').onclick=()=>page('forum')
$('account').onclick=()=>{postType=null;page('account')}
$('openMap').onclick=$('publicMap').onclick=()=>{
  page('forum')
  $('catchMap').scrollIntoView({block:'center'})
}
$('planHere').onclick=()=>{
  page('home')
  const w=known.get(active)
  guideAt(events.get(focus)?.pin||coords(map),w?.name)
}
for(const el of [$('home'),$('research')]) el.addEventListener('click',()=>page('home'),true)
$('statsFile').onclick=()=>{
  const rows=threads().filter(p=>!active||waterId(p.water)===active)
  const file=new Blob([JSON.stringify(statistics(rows),null,2)],{type:'application/json'})
  const a=document.createElement('a')
  a.download='NathFish-statistics-'+currentDay()+'.json'
  a.href=URL.createObjectURL(file)
  a.click()
  setTimeout(()=>URL.revokeObjectURL(a.href),30000)
}
export function initForum(callback){
  guideAt=callback
  sync()
}
export function catchContext(candidates,date){
  return similar(statistics(threads()).reports,candidates,date)
}
