// Network first, so readers always get the newest guide. The saved copy covers dead spots at the ramp.
const store='nathfish-1'
const shell=['./','style.css','vendor/leaflet.css','vendor/leaflet.js','vendor/nostr.mjs','app.mjs','ai.mjs','community.mjs','data.mjs','forum.mjs','guide.mjs','map.mjs','marine.mjs','questions.mjs','rank.mjs','scores.mjs','search.mjs','session.mjs','spots.mjs','stats.mjs','waters.mjs','angler.wasm','stock.json','waters/index.json','river.webp','trout.webp','icon-192.png']
const live=['api.open-meteo.com','api.waterdata.usgs.gov','dwr.state.co.us','api.tidesandcurrents.noaa.gov']
self.addEventListener('install',e=>e.waitUntil(caches.open(store).then(c=>c.addAll(shell)).then(()=>self.skipWaiting())))
self.addEventListener('activate',e=>e.waitUntil(caches.keys().then(names=>Promise.all(names.filter(n=>n.startsWith('nathfish-') && n!==store).map(n=>caches.delete(n)))).then(()=>self.clients.claim())))
self.addEventListener('fetch',e=>{
  const url=new URL(e.request.url)
  const own=url.origin===self.location.origin
  if(e.request.method!=='GET' || !own && !live.includes(url.host)) return
  // Releases add ?v= to file names. One saved copy per file is enough.
  const key=own?url.origin+url.pathname:e.request.url
  e.respondWith((async()=>{
    const cache=await caches.open(store)
    try{
      const res=await fetch(e.request)
      if(res.ok) e.waitUntil(cache.put(key,res.clone()).then(()=>own?0:trim(cache)))
      return res
    }catch(err){
      const saved=await cache.match(key)
      if(saved) return saved
      throw err
    }
  })())
})
// Keep the 40 most recent live responses.
async function trim(cache){
  const old=(await cache.keys()).filter(r=>live.includes(new URL(r.url).host))
  await Promise.all(old.slice(0,Math.max(0,old.length-40)).map(r=>cache.delete(r)))
}
