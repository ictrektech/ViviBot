import {randomUUID} from 'node:crypto'
import {createServer} from 'node:http'
import {readFileSync} from 'node:fs'
import {hub} from './hub.mjs'
process.umask(0o077)
const prefix='/app/com.ictrek.vivibot/'
const origins=(process.env.VIVIBOT_ORIGINS||'https://api.open.bot').split(',').map(s=>s.trim()).filter(s=>s.startsWith('https://'))
const service=hub(process.env.VIVIBOT_DATABASE||'/data/vivibot.sqlite',origins)
const files=new Map(['index.html','guide.html','discovery.js','vos.js','local.js','auth.js','butler.mjs','chat.css','mascot.png','picker.css','seal.png','interface.js','conversation-picker.js','openbot-sidebar.js'].map(name=>[
  name,readFileSync(new URL((['butler.mjs','chat.css','mascot.png','picker.css','seal.png','interface.js','conversation-picker.js','openbot-sidebar.js'].includes(name)?'../desktop/':'./')+name,import.meta.url))
]))
for(const name of ['vivi.js','vivi.css']){
  const dir=process.env.VIVIBOT_WORKSPACE_DIR
  files.set(name,readFileSync(dir?dir+'/'+name:new URL(name,import.meta.url)))
}
async function identity(value:string) {
  if(value.startsWith('vb_'))return service.session(value)
  if(!value) return
  const gateway=new URL(process.env.VOS_OIDC_USERINFO_URL||'http://172.17.0.1:8105/v1000/oauth2/userinfo')
  const response=await fetch(gateway.href,{
    headers:{Authorization:'Bearer '+value},redirect:'error',signal:AbortSignal.timeout(5000)
  })
  if(!response.ok)return
  const data=await response.json()
  if(data.code!==undefined && data.code!==0)return
  const claims=data.data??data
  const sub=claims.sub??claims.id??claims.user_id
  if((typeof sub==='string'&&sub.trim())||Number.isSafeInteger(sub))return {owner:String(sub),platform:async(path:string,method='GET',body?:unknown,revision?:string)=>{
    const url=gateway.origin+path.replace('/api/v1/vivi/','/v1000/vivi/')
    const result=await fetch(url,{method,redirect:'error',signal:AbortSignal.timeout(12000),headers:{
      Authorization:'Bearer '+value,...(revision!=null?{'If-Match':String(revision)}:{}),
      ...(method==='GET'?{}:{'Idempotency-Key':randomUUID(),'Content-Type':'application/json'})
    },body:body&&JSON.stringify(body)})
    if(!result.ok)throw Error('Console')
    return result.status===204?{}:result.json()
  },apps:async()=>{
    const result=await fetch(gateway.origin+'/v1000/app/list?page=0&page_size=100',{
      redirect:'error',signal:AbortSignal.timeout(12000),
      headers:{Authorization:'Bearer '+value,Accept:'application/json'}})
    if(result.status===401||result.status===403)throw Object.assign(Error('denied'),{status:403})
    if(!result.ok)throw Error('platform')
    const body=await result.json()
    if(body.code!==undefined&&body.code!==0)throw Object.assign(Error('denied'),{status:403})
    return body.data??body
  }}
}
export const server=createServer(async(req,res)=>{
  res.setHeader('Cache-Control','no-store')
  res.setHeader('X-Content-Type-Options','nosniff')
  res.setHeader('Content-Security-Policy',"default-src 'self'; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'")
  const path=req.url?.split('?')[0]||''
  if(!path.startsWith(prefix)){res.writeHead(404).end();return}
  const key=path.slice(prefix.length)||'index.html'
  if(files.has(key)&&req.method==='GET'){
    res.setHeader('Content-Type',key.endsWith('.js')||key.endsWith('.mjs')?'text/javascript':key.endsWith('.css')?'text/css':key.endsWith('.png')?'image/png':'text/html; charset=utf-8')
    res.end(files.get(key));return
  }
  res.setHeader('Content-Type','application/json')
  if(key==='health'){res.end('{"ok":true}');return}
  try{
    if(!key.startsWith('api/')){res.writeHead(404).end('{}');return}
    const user=await identity(/^Bearer ([^\s]+)$/.exec(req.headers.authorization||'')?.[1]||'')
    if(!user){res.writeHead(401).end('{}');return}
    let body={}
    if(req.method==='POST'){
      if(req.headers['content-type']?.split(';')[0]!=='application/json'){res.writeHead(415).end('{}');return}
      let s=''
      req.setEncoding('utf8')
      for await(const chunk of req){s+=chunk;if(s.length>(key==='api/history'?400000:32000)){res.writeHead(413).end('{}');return}}
      try{body=JSON.parse(s)}catch{res.writeHead(400).end('{}');return}
      if(!body||Array.isArray(body)||typeof body!=='object'){res.writeHead(400).end('{}');return}
    }
    res.end(JSON.stringify(await service.route(user,req.method,key.slice(4),body)))
  }catch(error){res.writeHead([400,401,403,404,409].includes(error?.status)?error.status:503).end('{}')}
}).listen(Number(process.env.PORT??8080),process.env.BIND_ADDRESS)
