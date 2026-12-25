// "Stay signed in": the profile's key, sealed with a device key that scripts cannot export.
// It has its own database, so older copies of the site can still open the logbook one.
const flag='nf.session'
let opening
function open(){
  return opening||=new Promise((resolve,reject)=>{
    const req=indexedDB.open('nathfish.session',1)
    req.onupgradeneeded=()=>req.result.createObjectStore('session')
    req.onsuccess=()=>resolve(req.result)
    req.onerror=()=>{opening=null;reject(req.error)}
  })
}
async function run(mode,work){
  const tx=(await open()).transaction('session',mode),req=work(tx.objectStore('session'))
  return new Promise((resolve,reject)=>{
    tx.oncomplete=()=>resolve(req.result)
    tx.onabort=()=>reject(tx.error)
  })
}
// The public half of the remembered profile, or null.
export function remembered(){
  try{return localStorage.getItem(flag)}catch{return null}
}
export async function remember(pub,secret){
  const wrap=await crypto.subtle.generateKey({name:'AES-GCM',length:256},false,['encrypt','decrypt'])
  const iv=crypto.getRandomValues(new Uint8Array(12))
  const sealed=await crypto.subtle.encrypt({name:'AES-GCM',iv},wrap,secret)
  await run('readwrite',s=>s.put({wrap,iv,sealed},'key'))
  localStorage.setItem(flag,pub)
  // Asks the browser not to clear this site's storage when space runs low.
  navigator.storage?.persist?.().catch(()=>{})
}
export async function recall(){
  const pub=remembered()
  const row=pub && await run('readonly',s=>s.get('key'))
  if(!row) return null
  return {pub,secret:new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:row.iv},row.wrap,row.sealed))}
}
export async function forget(){
  try{localStorage.removeItem(flag)}catch{}
  await run('readwrite',s=>s.delete('key')).catch(()=>{})
}
