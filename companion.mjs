import {createServer} from 'node:http'
import {execFile} from 'node:child_process'
import {promisify} from 'node:util'
import {mkdtemp,rmdir} from 'node:fs/promises'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {randomBytes} from 'node:crypto'
import {pathToFileURL} from 'node:url'
import {instructions} from './site/ai.mjs'

const run=promisify(execFile)
const settings={useG1Credits:false,allowNonWorkspaceAccess:false,permissions:{allow:[],ask:[],
  deny:['read_file(*)','write_file(*)','command(*)','mcp(*)','read_url(*)','execute_url(*)','download_url(*)']}}

export async function gemini(context,signal){
  const cwd=await mkdtemp(join(tmpdir(),'nathfish-'))
  try {
    const args=['--effort','low','--disable-slash-commands','--settings',JSON.stringify(settings),
      '--print-timeout','205s','--output-format','json','-p',instructions(context.research)+'\nDATA\n'+JSON.stringify(context)]
    const task=run('agy',args,{cwd,signal,windowsHide:true,timeout:215000,maxBuffer:3e6})
    task.child.stdin.end()
    const {stdout}=await task
    const result=JSON.parse(stdout)
    if(!result.response) throw Error('No answer from Antigravity')
    return result.response
  } finally {await rmdir(cwd).catch(()=>{})}
}

export function companion(code,answer=gemini){
  let busy=false
  const origins=['https://nathansdomainsolutions.github.io','http://127.0.0.1:8765']
  return createServer(async(req,res)=>{
    const {origin,host,authorization}=req.headers
    const end=(n,obj={})=>{res.writeHead(n,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj))}
    if(host!=='127.0.0.1:'+req.socket.localPort||!origins.includes(origin)) return end(403)
    res.setHeader('Access-Control-Allow-Origin',origin)
    res.setHeader('Access-Control-Allow-Methods','POST')
    res.setHeader('Access-Control-Allow-Headers','Content-Type,Authorization')
    res.setHeader('Access-Control-Allow-Private-Network','true')
    if(req.method==='OPTIONS') return end(204)
    if(req.method!=='POST'||authorization!=='Bearer '+code) return end(403)
    if(req.url==='/pair') return end(200,{ready:true})
    if(req.url!=='/ask'||req.headers['content-type']!=='application/json') return end(400)
    if(busy) return end(429)
    let input=''
    try{
      req.setEncoding('utf8')
      for await(const chunk of req){
        input+=chunk
        if(input.length>18000) return end(413)
      }
      const context=JSON.parse(input)
      if(typeof context.question!=='string'||context.question.length>650||!context.spot||typeof context.research!=='boolean') return end(400)
      if(busy) return end(429)
      busy=true
      const controller=new AbortController()
      res.on('close',()=>controller.abort())
      try {end(200,{text:await answer(context,controller.signal)})}
      catch {end(502)}
      finally {busy=false}
    }catch{end(400)}
  })
}
if(process.argv[1] && import.meta.url===pathToFileURL(process.argv[1]).href){
  const code=randomBytes(12).toString('hex')
  companion(code).on('error',()=>console.error('Port 8766 is busy. Check the other NathFish window.')).listen(8766,'127.0.0.1',()=>{
    console.log('NathFish • Antigravity is ready. Keep this window open.\nOpen AI Settings on the NathFish website and paste this private pairing code:\n\n  '+code+'\n\nClose this window to disconnect. Do not share this code.')
  })
}
