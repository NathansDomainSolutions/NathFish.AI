import {generateSecretKey,getPublicKey,finalizeEvent,encrypt,decrypt,SimplePool} from './vendor/nostr.mjs'
import {waters,waterId,kind,group,decode,valid,tally,fishIn,caught,summary,rating,totalFish} from './community.mjs'
import {ranks,stats as rankStats,outings,standing} from './rank.mjs'
import {conditionsAt,statistics,similar,record} from './stats.mjs'
import {favorites,setFavorites,merge,clean} from './spots.mjs'
import {map,tileLayer,queue as redrawMap} from './map.mjs'
import {remembered,remember,recall,forget as forgetSession} from './session.mjs'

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
let logbook=[]
// Private trips count on this angler's own map and stats. They never reach the forum or the AI.
export const allPosts=()=>[...logbook,...threads()]
let active='',user,secret,postType,parent,center,subscription,picker,focus='',threadId='',pendingPost,hooks={plan(){},restored(){},near:()=>[]},sharing
let memory,choices=new Map()
let feed='loading',attempt=0
async function records(name,mode,work){
  if(!memory) memory=new Promise((resolve,reject)=>{
    const req=indexedDB.open('nathfish.posts',2)
    req.onupgradeneeded=()=>{for(const n of ['posts','logbook']) if(!req.result.objectStoreNames.contains(n)) req.result.createObjectStore(n,{keyPath:'id'})}
    req.onsuccess=()=>{req.result.onversionchange=()=>{req.result.close();memory=null};resolve(req.result)}
    req.onerror=()=>{memory=null;reject(req.error)}
  })
  const db=await memory
  return new Promise((resolve,reject)=>{
    const req=work(db.transaction(name,mode).objectStore(name))
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>reject(req.error)
  })
}
const archive=event=>records('posts',event?'readwrite':'readonly',s=>event?s.put(event):s.getAll())
async function loadLogbook(){
  logbook=(await records('logbook','readonly',s=>s.getAll()).catch(()=>[])).sort((a,b)=>b.time-a.time)
  draw()
}
async function keep(payload){
  const entry={...payload,id:crypto.randomUUID(),time:Math.floor(Date.now()/1000),private:true}
  if(!valid(entry)) throw Error('Check the fields and try again.')
  await records('logbook','readwrite',s=>s.put(entry)).catch(()=>{throw Error('This browser blocked storage, so the trip was not saved.')})
  await loadLogbook()
  return entry
}
async function forget(id){
  await records('logbook','readwrite',s=>s.delete(id))
  await loadLogbook()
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
  const mine=++attempt
  let timer,late
  const settle=(state,text)=>{
    if(mine!==attempt) return
    clearTimeout(late)
    feed=state
    $('network').textContent=text
    draw()
  }
  settle('loading','Connecting…')
  late=setTimeout(()=>settle('failed','Could not connect.'),10000)
  const filter={kinds:[kind],'#t':[group],limit:500}
  const receive=e=>{
    if(!accept(e)) return
    clearTimeout(timer)
    timer=setTimeout(draw,150)
  }
  subscription=pool.subscribeMany(relays,filter,{onevent:receive,oneose(){
    const count=[...pool.listConnectionStatus().values()].filter(Boolean).length
    count?settle('ok','Live'):settle('failed','Offline. Showing saved posts.')
  },onclose(){if(feed==='loading') settle('failed','Could not connect.')}})
  if(user){
    for(const e of await archive().catch(()=>[])) if(e.pubkey===user.pub) receive(e)
    const mine=await pool.querySync(relays,{...filter,authors:[user.pub]},{maxWait:5500})
    for(const e of mine) receive(e)
  }
}
async function publish(payload){
  if(!secret) throw Error('Sign in to share.')
  const content=JSON.stringify({...payload,user:user.name})
  if(content.length>59000) throw Error('Photos too large. Try fewer images.')
  if(!pendingPost || pendingPost.content!==content || pendingPost.pubkey!==user.pub){
    pendingPost=finalizeEvent({kind,created_at:Math.floor(Date.now()/1000),tags:[['t',group]],content},secret)
  }
  const event=pendingPost
  if(!decode(event)) throw Error('Check the fields and choose a valid water and pin.')
  try{
    await Promise.any(pool.publish(relays,event,{maxWait:7000}))
  }catch{throw Error('Could not reach the forum. Check your connection and try again.')}
  accept(event)
  pendingPost=null
  await archive(event).catch(()=>{$('accountMessage').textContent='Shared, but this browser could not save a copy.'})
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
  $('saved').replaceChildren(...readUsers().map(u=>new Option(u.name+' #'+u.pub.slice(0,7),u.pub)),new Option('Create a new profile',''))
  $('savedLabel').hidden=!readUsers().length
  $('saved').onchange()
}
$('saved').onchange=()=>{
  const existing=!!$('saved').value
  $('usernameLabel').hidden=existing
  // Password managers need the name beside the password, even while it is hidden.
  $('username').readOnly=existing
  $('username').value=existing?readUsers().find(u=>u.pub===$('saved').value).name:''
  $('password').autocomplete=existing?'current-password':'new-password'
  $('enter').textContent=existing?'Sign in':'Create profile'
  $('accountMessage').textContent=''
}
async function staySignedIn(on){
  if(!on) return forgetSession()
  try{await remember(user.pub,secret)}
  catch{
    await forgetSession()
    $('accountMessage').textContent='Signed in, but this browser blocked storage, so you will need your password next time.'
  }
}
// Reading the saved key can fail in private windows. The sign-in form still works then.
async function resume(){
  try{
    const kept=await recall()
    if(!kept || user) return
    const profile=readUsers().find(u=>u.pub===kept.pub)
    if(!profile || getPublicKey(kept.secret)!==kept.pub) return forgetSession()
    user=profile
    secret=kept.secret
  }catch{}
}
function signedIn(profile,key,fresh,keep){
  const users=readUsers().filter(u=>u.pub!==profile.pub)
  localStorage.setItem('nf.accounts',JSON.stringify([profile,...users]))
  user=profile
  secret=key
  $('login').reset()
  $('password').type='password'
  $('accountMessage').textContent=fresh?'Profile created. Copy your recovery key below and keep it with your password.':'Signed in.'
  // A different profile saved here must not come back on the next visit.
  if(keep) staySignedIn(true).then(draw)
  else if(remembered() && remembered()!==profile.pub) forgetSession()
  draw()
  sync()
  if(sharing){const id=sharing;sharing='';share(id)}
}
$('login').onsubmit=e=>{
  e.preventDefault()
  const pass=$('password').value,keep=$('stay').checked
  try{
    const saved=readUsers().find(u=>u.pub===$('saved').value)
    if(saved) signedIn(saved,decrypt(saved.locked,pass),false,keep)
    else{
      const name=$('username').value.trim()
      if(!name) throw Error('Enter a username.')
      const key=generateSecretKey()
      signedIn({name,pub:getPublicKey(key),locked:encrypt(key,pass,16)},key,true,keep)
    }
  }catch{$('accountMessage').textContent='Check your password, username and browser storage settings.'}
  $('password').value=''
}
function signOut(){
  secret?.fill(0)
  user=secret=pendingPost=null
  $('accountMessage').textContent=''
  userList()
  draw()
  sync()
}
$('logout').onclick=()=>{forgetSession();signOut()}
// Signing out in one tab signs out the others.
window.addEventListener('storage',e=>{if(e.key==='nf.session' && !e.newValue && user && e.oldValue===user.pub) signOut()})
$('keepSignedIn').onchange=async()=>{
  const on=$('keepSignedIn').checked
  $('accountMessage').textContent=on?'You will stay signed in on this device.':'This device will ask for your password next visit.'
  await staySignedIn(on)
  draw()
}
$('showPass').onchange=()=>{$('password').type=$('showPass').checked?'text':'password'}
$('identity').onclick=e=>{
  if(!e.target.closest('[data-signin]')) return
  $('auth').scrollIntoView({block:'start'})
  $($('saved').value?'password':'username').focus({preventScroll:true})
}
function save(name,data){
  const link=document.createElement('a')
  link.download=name
  link.href=URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))
  link.click()
  setTimeout(()=>URL.revokeObjectURL(link.href),30000)
}
$('backup').onclick=async()=>{
  const posts=user?(await archive().catch(()=>[])).filter(e=>e.pubkey===user.pub):[]
  save('NathFish-backup-'+currentDay()+'.json',{profile:user||null,posts,logbook,favorites:favorites().map(clean)})
}
$('copyKey').onclick=async()=>{
  const text='NathFish:'+user.name+':'+user.locked
  try{
    await navigator.clipboard.writeText(text)
    $('accountMessage').textContent='Recovery key copied. Paste it somewhere safe. You also need your password to use it.'
  }catch{window.prompt('Copy your recovery key',text)}
}
$('restoreKey').onclick=()=>{
  const [,name,locked]=$('recovery').value.trim().match(/^NathFish:(.{1,28}):(ncryptsec1\w+)$/)||[]
  try{
    if(!locked) throw Error()
    const key=decrypt(locked,$('restorePass').value)
    signedIn({name,locked,pub:getPublicKey(key)},key)
    $('recovery').value=''
  }catch{$('accountMessage').textContent='That key and password do not match. Paste the whole key, starting with NathFish.'}
  $('restorePass').value=''
}
$('restore').onchange=async()=>{
  try{
    const file=$('restore').files[0]
    if(!file || file.size>50000000) throw Error()
    const {profile,posts=[],logbook:trips=[],favorites:waters=[]}=JSON.parse(await file.text())
    if(!Array.isArray(posts)||!Array.isArray(trips)||!Array.isArray(waters)) throw Error()
    let key
    if(profile){
      const {locked,name,pub}=profile
      if(typeof name!=='string'||!name.trim()||name.length>28) throw Error()
      key=decrypt(locked,$('restorePass').value)
      if(getPublicKey(key)!==pub) throw Error()
      for(const e of posts) if(e?.pubkey===pub && decode(e)) await archive(e)
    }
    for(const t of trips) if(typeof t?.id==='string' && Number.isFinite(t.time) && t.type==='trip' && valid(t)) await records('logbook','readwrite',s=>s.put({...t,private:true}))
    await loadLogbook()
    if(waters.length){
      if(!setFavorites(merge(favorites(),waters))) throw Error()
      hooks.restored()
    }
    if(key) signedIn({name:profile.name,locked:profile.locked,pub:profile.pub},key)
    $('accountMessage').textContent='Backup restored.'
  }catch{$('accountMessage').textContent='Could not restore. Enter the original password, then choose a NathFish backup file up to 50 MB.'}
  $('restorePass').value=$('restore').value=''
}
$('avatarForm').onsubmit=async e=>{
  e.preventDefault()
  const button=e.submitter
  button.disabled=true
  try{
    await publish({type:'profile',photos:await photos($('avatar').files,true)})
    $('avatarForm').reset()
    $('accountMessage').textContent='Profile picture updated.'
  }catch(error){$('accountMessage').textContent=error.message}
  finally{button.disabled=false}
}

function selectWater(id,post){
  active=id
  focus=post?.pin?post.id:''
  threadId=''
  $('category').value=''
  draw()
}
function waterList(el,first,list){
  el.replaceChildren(...first?[new Option(first,'')]:[],...list.map(([id,w])=>new Option(w.name,id)))
}
$('filter').onchange=()=>selectWater($('filter').value)
$('category').onchange=draw
$('sync').onclick=sync

// One form covers every outing: a skunked trip, or any number of species.
function fishRow(){
  const row=document.createElement('div')
  row.className='fishRow'
  row.innerHTML='<label>Species<input name="species" maxlength="70" placeholder="Rainbow trout" required></label><label>How many<input name="amount" type="number" inputmode="numeric" min="1" max="999" value="1" required></label><label>Biggest (lb)<input name="weight" type="number" inputmode="decimal" min="0.01" max="10000" step="0.01"></label><label>Longest (in)<input name="length" type="number" inputmode="decimal" min="0.01" max="10000" step="0.01"></label><button type="button" class="x" aria-label="Remove species">×</button>'
  row.querySelector('.x').onclick=()=>{row.remove();limits()}
  $('fishRows').append(row)
  limits()
}
function limits(){
  const rows=[...$('fishRows').children]
  $('addFish').hidden=rows.length>7
  rows.forEach(r=>{r.querySelector('.x').hidden=rows.length<2})
}
$('addFish').onclick=fishRow
$('skunk').onchange=()=>{
  $('fishFields').hidden=$('skunk').checked
  for(const el of $('fishFields').querySelectorAll('input')) el.disabled=$('skunk').checked
}
export function compose(type,{thread,water}={}){
  postType=type
  parent=thread
  const comment=type==='comment'
  if(comment && !user){
    location.hash='profile'
    $('accountMessage').textContent='Create a profile or sign in to comment.'
    return
  }
  $('postForm').reset()
  $('postMessage').textContent=''
  $('tripDate').value=$('tripDate').max=currentDay()
  $('tripHour').value=new Date().toTimeString().slice(0,5)
  $('formTitle').textContent=comment?'Add a comment':'Log a trip'
  $('waterFields').hidden=$('shareFields').hidden=$('savePrivate').hidden=comment
  for(const el of $('waterFields').querySelectorAll('input,select')) el.disabled=comment
  $('postText').required=comment
  $('caption').firstChild.textContent=comment?'Comment':'Notes'
  $('publish').textContent=comment?'Post comment':'Share on the forum'
  $('fishRows').replaceChildren()
  fishRow()
  if(comment){$('composer').showModal();return}
  $('skunk').onchange()
  const short=w=>({name:w.name,center:w.center||w.pin.map(n=>+n.toFixed(3))})
  const options=new Map()
  for(const w of [...water?[short(water)]:[],...hooks.near().map(short),...known.values()]) if(![...options.values()].some(o=>o.name===w.name && Math.hypot(o.center[0]-w.center[0],o.center[1]-w.center[1])<0.15)) options.set(waterId(w),w)
  choices=options
  // With no water open, a default would file the trip under a place the angler never picked.
  waterList($('postWater'),water||hooks.near().length||known.has(active)?'':'Choose a water',[...options])
  $('postWater').add(new Option('Another water…','new'))
  if(!water && known.has(active)) $('postWater').value=active
  $('composer').showModal()
  $('postWater').onchange()
}

document.addEventListener('click',e=>{if(e.target.closest('[data-log]')) compose('trip')})
$('postWater').onchange=()=>{
  const fresh=$('postWater').value==='new'
  $('newLabel').hidden=!fresh
  $('newName').required=fresh
  $('newName').disabled=!fresh
  center=choices.get($('postWater').value)?.center
  $('exact').checked=false
  showPicker()
}
function showPicker(){
  const fresh=$('postWater').value==='new'
  $('pickerBox').hidden=!fresh && !$('exact').checked
  if($('pickerBox').hidden) return
  if(!picker){
    picker=L.map('picker',{scrollWheelZoom:false,minZoom:2,worldCopyJump:true}).setView([39,-97],3).on('moveend',updatePin)
    tileLayer().addTo(picker)
  }
  picker.invalidateSize()
  if(!$('exact').checked || !fresh) picker.setView(center||map.getCenter(),center?14:Math.max(4,map.getZoom()),{animate:false})
  updatePin()
}
$('exact').onchange=showPicker
function updatePin(){
  const fresh=$('postWater').value==='new'
  // The general point stops following the map once an exact spot is being chosen.
  if(fresh && !$('exact').checked) center=coords(picker).map(n=>+n.toFixed(3))
  $('pickerInfo').textContent=$('exact').checked?'Move the map until the cross is on your exact spot.':'Move the map until the cross is on the middle of the water.'
}
function readForm(){
  const payload={type:'trip',text:$('postText').value.trim(),photos:[],date:$('tripDate').value,hour:$('tripHour').value,gear:$('gear').value.trim(),skunk:$('skunk').checked}
  if(!center) throw Error('Choose a water.')
  payload.water=choices.get($('postWater').value)||{name:$('newName').value.trim(),center}
  if($('exact').checked) payload.pin=coords(picker)
  if($('stars').value) payload.stars=+$('stars').value
  if(!payload.skunk) Object.assign(payload,tally([...$('fishRows').children].map(row=>{
    const get=n=>row.querySelector('[name='+n+']').value.trim()
    return {species:get('species'),amount:+get('amount'),weight:+get('weight')||null,length:+get('length')||null}
  })))
  return payload
}
async function share(id){
  const entry=logbook.find(x=>x.id===id)
  if(!entry) return
  if(!user){
    sharing=id
    location.hash='profile'
    $('accountMessage').textContent='Your trip is saved here. Create a profile or sign in below to share it.'
    $('auth').scrollIntoView({block:'center'})
    return
  }
  const {id:_,time,private:__,...payload}=entry
  try{
    await publish(payload)
    await forget(id)
    $('accountMessage').textContent='Shared on the forum.'
  }catch(e){$('accountMessage').textContent=e.message}
}
$('postForm').onsubmit=async e=>{
  e.preventDefault()
  const open=e.submitter?.value==='public'
  $('publish').disabled=$('savePrivate').disabled=true
  $('postMessage').textContent=open?'Sharing…':'Saving…'
  try{
    if(postType==='comment'){
      await publish({type:'comment',parent,text:$('postText').value.trim(),photos:[]})
      $('composer').close()
      return
    }
    const payload=readForm()
    payload.weather=await conditionsAt(payload).catch(error=>{
      if(error instanceof RangeError) throw error
      return null
    })
    payload.photos=await photos($('photos').files)
    if(open && user){
      await publish(payload)
      $('composer').close()
      location.hash='forum'
      selectWater(waterId(payload.water))
    }else{
      const entry=await keep(payload)
      $('composer').close()
      location.hash='profile'
      if(open) share(entry.id)
      else $('accountMessage').textContent='Saved to your logbook on this device.'
    }
  }catch(error){$('postMessage').textContent=error.message}
  finally{$('publish').disabled=$('savePrivate').disabled=false}
}

function author(pub,name){
  const profile=latest().find(p=>p.pub===pub&&p.type==='profile')
  const avatar=profile?.photos[0]
  return (avatar?'<img class="avatar" alt="" src="'+avatar+'">':'<span class="avatar">'+safe([...name][0].toUpperCase())+'</span>')+'<b>'+safe(name)+'</b> <small>#'+pub.slice(0,7)+'</small>'
}
const describe=f=>f.amount+' × '+safe(f.species)+(f.weight?' · '+f.weight+' lb':'')+(f.length?' · '+f.length+' in':'')
const day=iso=>new Date(iso+'T12:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',year:'numeric',timeZone:'UTC'})
function card(p,replies=true){
  const by=p.private?'<b>Private</b>':author(p.pub,p.user)+(p.pub===user?.pub?' (you)':'')
  if(p.type==='comment') return '<div class="reply">'+by+' · '+new Date(p.time*1000).toLocaleDateString()+'<p>'+safe(p.text)+'</p>'+(replies?'':'<button class="link" data-thread="'+p.parent+'">See thread</button>')+'</div>'
  const rated=p.stars?'<span class="stars" aria-label="'+p.stars+' out of 5 stars">'+'★'.repeat(p.stars)+'☆'.repeat(5-p.stars)+'</span>':''
  const headline=p.type==='review'?'Review':caught(p)?fishIn(p).map(describe).join('<br>'):'Skunked'
  const weather=p.weather && p.type!=='review'?record(p).weather:null
  const comments=replies?latest().filter(c=>c.type==='comment' && c.parent===p.id).reverse():[]
  return '<article class="post"><div class="row"><div>'+by+'</div><small>'+day(p.date)+(p.type==='review'?'':' · '+p.hour)+'</small></div>'+
    '<h3>'+headline+' '+rated+'</h3><button class="link" data-place="'+p.id+'">'+safe(p.water.name)+(p.pin?' (exact spot)':'')+'</button>'+
    (p.type!=='review' && p.gear?'<p><b>Tackle</b> '+safe(p.gear)+'</p>':'')+
    (p.text?'<p>'+safe(p.text)+'</p>':'')+p.photos.map((img,i)=>'<button class="photo" data-photo="'+p.id+'" data-index="'+i+'"><img loading="lazy" alt="Catch photo '+(i+1)+'" src="'+img+'"></button>').join('')+
    (weather?'<small>'+weather.sky+' · '+Math.round(weather.airF)+'°F · wind '+Math.round(weather.windMph)+' mph · '+Math.round(weather.pressureHPa)+' hPa</small>':'')+
    comments.map(c=>card(c)).join('')+'<div class="actions">'+(p.private?'<button data-share="'+p.id+'">Share on the forum</button><button class="link" data-delete="'+p.id+'">Delete</button>':
    '<button class="link" data-reply="'+p.id+'">Comment</button>'+(replies?'':'<button class="link" data-thread="'+p.id+'">See thread</button>'))+'</div></article>'
}
// An empty list only means "no trips" once the forum has answered.
const empty=none=>'<div class="empty">'+(feed==='ok'?none:feed==='loading'?'Loading posts…':'The forum did not answer. Your logbook still works.<br><button data-retry="1">Retry</button>')+'</div>'
function drawRank(own){
  const {have,level,now,next,progress}=standing(own)
  const note=user?feed==='loading'?'Checking the forum for your shared trips…':feed==='failed'?'The forum did not answer, so some shared trips may be missing.':'':
    readUsers().length?'Sign in to count the trips you shared.':''
  $('rankNow').innerHTML='<div class="rankTop"><span class="medal"><svg class="i" aria-hidden="true"><use href="#i-fish"/></svg></span><div><small>Angler rank '+(level+1)+' of '+ranks.length+'</small><h2>'+now.name+'</h2></div></div>'+
    (next?'<div class="row"><b>Next: '+next.name+'</b><span>'+progress+'%</span></div><progress max="100" value="'+progress+'" aria-label="Progress to '+next.name+'"></progress>':'<p>You reached the top rank.</p>')+
    '<div class="needs">'+rankStats.map(k=>'<div'+(next&&have[k]>=next[k]?' class="met"':'')+'><b>'+have[k]+(next?' / '+next[k]:'')+'</b>'+k[0].toUpperCase()+k.slice(1)+(next&&have[k]>=next[k]?' ✓':'')+'</div>').join('')+'</div>'+
    (note?'<p class="hint">'+note+'</p>':'')
  $('rankList').innerHTML='<table><thead><tr><th>Rank</th>'+rankStats.map(k=>'<th>'+k[0].toUpperCase()+k.slice(1)+'</th>').join('')+'</tr></thead><tbody>'+
    ranks.map((r,i)=>'<tr'+(i===level?' aria-current="true"':'')+'><td>'+r.name+(i===level?' <small>(you)</small>':i<level?' ✓':'')+'</td>'+rankStats.map(k=>'<td>'+r[k]+'</td>').join('')+'</tr>').join('')+'</tbody></table>'
}
function draw(){
  const waterNames=new Map(threads().map(p=>[waterId(p.water),p.water]))
  if(active && known.has(active)) waterNames.set(active,known.get(active))
  waterList($('filter'),'All waters',[...waterNames].sort((a,b)=>a[1].name.localeCompare(b[1].name)))
  $('filter').value=active
  const water=known.get(active),pin=events.get(focus)?.pin,thread=events.get(threadId)
  const rows=thread?[thread]:threads().filter(p=>(!water||waterId(p.water)===active) && (!pin||p.pin?.join()===pin.join()))
  const kinds={fish:caught,skunk:p=>p.skunk,rated:p=>p.stars}
  const visible=rows.filter(kinds[$('category').value]||(()=>true))
  $('board').textContent=thread?'Thread':pin?water?.name+', one spot':water?.name||'All waters'
  $('rating').textContent=totalFish(rows)+' fish logged'+(water && !thread?' · '+rating(rows):'')
  $('posts').innerHTML=(thread||pin?'<button class="link" data-back="1">Back to '+safe(water?.name||'all waters')+'</button>':'')+
    (visible.map(p=>card(p)).join('')||empty('No trips here yet. Log yours and be the first.'))
  const recent=threads().slice(0,2)
  $('teaser').innerHTML=recent.map(p=>'<p><b>'+(p.type==='review'?'Review':caught(p)?describe(p):'Skunked')+'</b><br><small>'+safe(p.water.name)+' · '+day(p.date)+'</small></p>').join('')||empty('No shared trips yet. Your logbook works without an account.')
  $('auth').hidden=!!user
  $('profile').hidden=$('copyKey').hidden=!user
  $('identity').innerHTML=user?author(user.pub,user.name):'<p>Saved on this device. No account needed. <button class="link" data-signin="1">Sign in or create a profile</button></p>'
  $('keepSignedIn').checked=!!user && remembered()===user.pub
  const own=[...logbook,...latest().filter(p=>user && p.pub===user.pub && p.type!=='profile')].sort((a,b)=>b.time-a.time)
  const stats=summary(outings(own))
  drawRank(own)
  $('stats').innerHTML=own.length?'<div class="tiles"><div><strong>'+stats.catches+'</strong>Fish</div><div><strong>'+stats.trips+'</strong>Trips</div><div><strong>'+stats.rate+'</strong>Trips with fish</div></div>'+(stats.trips?'<p class="hint">Best water: '+safe(stats.best)+'</p>':''):''
  $('mine').innerHTML=own.map(p=>card(p,false)).join('')||'<div class="empty">Your trips will show up here. Log one after your next outing, even if you got skunked.</div>'
  redrawMap()
}
for(const host of [$('mine'),$('posts'),$('teaser')]) host.onclick=async e=>{
  const action=e.target.closest('button')?.dataset
  if(!action) return
  if(action.retry) return sync()
  if(action.share) return share(action.share)
  if(action.delete){if(confirm('Delete this private trip? This cannot be undone.')) await forget(action.delete);return}
  if(action.reply) return compose('comment',{thread:action.reply})
  if(action.photo){
    const img=new Image()
    img.alt='Catch photo'
    img.src=allPosts().find(p=>p.id===action.photo).photos[+action.index]
    $('fullPhoto').replaceChildren(img)
    $('lightbox').showModal()
    return
  }
  if(action.back) return selectWater(active)
  const p=allPosts().find(p=>p.id===(action.thread||action.place))
  if(!p?.water){$('accountMessage').textContent='That post is not available right now.';return}
  if(action.thread){
    selectWater(waterId(p.water))
    threadId=p.id
    location.hash='forum'
    draw()
    window.scrollTo(0,0)
  }else hooks.show(p)
}
$('statsFile').onclick=()=>save('NathFish-statistics-'+currentDay()+'.json',statistics(threads().filter(p=>!active||waterId(p.water)===active)))
export function openReports(post){
  if(post.private){location.hash='profile';return}
  location.hash='forum'
  selectWater(waterId(post.water),post)
}
export function initForum(callbacks){
  Object.assign(hooks,callbacks)
  userList()
  loadLogbook()
  resume().then(()=>{draw();return sync()}).catch(()=>{$('network').textContent='Offline. Showing saved posts.'})
}
export function catchContext(candidates,date){
  return similar(statistics(threads()).reports,candidates,date)
}
