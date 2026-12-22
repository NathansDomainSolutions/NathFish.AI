import {writeFile} from 'node:fs/promises'
import {stockURL} from './site/guide.mjs'
const r = await fetch(stockURL,{signal:AbortSignal.timeout(20000)})
if(!r.ok) throw Error('CPW HTTP '+r.status)
const page = await r.text()
if(!page.includes('catchable trout')) throw Error('Check CPW reporting scope')
const body = page.match(/<table[^>]*>\s*<caption>Trout Stocking Report[\s\S]*?<\/table>/i)?.[0] || ''
const reports = []
for(const [row] of body.matchAll(/<tr\b[^>]*>[\s\S]*?<\/tr>/gi)){
  const name = row.match(/<th[^>]*>(.*?)<\/th>/i)?.[1].replace(/<[^>]+>/g,'').replaceAll('&amp;', '&').trim()
  const date = row.match(/(\d{1,2})\/(\d{1,2})\/(\d{4})/)
  if(name && date) reports.push({name,date:[date[3],date[1].padStart(2,'0'),date[2].padStart(2,'0')].join('-')})
}
if(!reports.length) throw Error('No stocking records, keeping the previous snapshot')
reports.sort((a,b)=>b.date.localeCompare(a.date))
await writeFile('site/stock.json',JSON.stringify({checked:new Date(), reports},null,2)+'\n')
console.log(reports.length,'report rows')
