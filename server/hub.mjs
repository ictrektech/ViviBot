import {direct,connections} from '../desktop/apps.mjs'
import {createCipheriv,createDecipheriv} from 'node:crypto'
import {readFileSync,writeFileSync} from 'node:fs'
import {services,connectors,conversations} from '../desktop/directory.mjs'
import {normalizeApps} from '../desktop/butler.mjs'
import {models,complete,endpoints} from '../desktop/models.mjs'
import { DatabaseSync } from 'node:sqlite'
import { createHash, randomBytes,randomUUID } from 'node:crypto'
import { exchange, validate, engines } from '../desktop/providers.mjs'
import { setTimeout as sleep } from 'node:timers/promises'

const digest = s=>createHash('sha256').update(s).digest('hex')
export function hub(file,origins,fetcher=fetch) {
  const db=new DatabaseSync(file)
  let key=randomBytes(32)
  if(file!==':memory:'){
    try{writeFileSync(file+'.apps-key',key,{flag:'wx',mode:0o600})}
    catch(e){if(e.code!=='EEXIST')throw e;key=readFileSync(file+'.apps-key')}
  }
  db.exec('CREATE TABLE IF NOT EXISTS direct_apps(owner TEXT PRIMARY KEY, data BLOB)')
  function localApps(owner){
    const load=()=>{
      const data=get('SELECT data FROM direct_apps WHERE owner=?',owner)?.data
      if(!data)return []
      const cipher=createDecipheriv('aes-256-gcm',key,data.slice(0,12))
      cipher.setAAD(Buffer.from(owner))
      cipher.setAuthTag(data.slice(12,28))
      return JSON.parse(Buffer.concat([cipher.update(data.slice(28)),cipher.final()]).toString())
    }
    const save=rows=>{
      const iv=randomBytes(12),cipher=createCipheriv('aes-256-gcm',key,iv)
      cipher.setAAD(Buffer.from(owner))
      const data=Buffer.concat([cipher.update(JSON.stringify(rows)),cipher.final()])
      run('INSERT OR REPLACE INTO direct_apps VALUES(?,?)',owner,Buffer.concat([iv,cipher.getAuthTag(),data]))
    }
    return direct({load,save,allowed:()=>true,transport:fetcher})
  }
  db.exec(`CREATE TABLE IF NOT EXISTS devices (owner TEXT,id TEXT PRIMARY KEY,hash TEXT UNIQUE,name TEXT,expires INTEGER);
    CREATE TABLE IF NOT EXISTS chat_turns(owner TEXT,engine TEXT,chat TEXT,turn TEXT,project TEXT,model TEXT,session TEXT,question TEXT,answer TEXT,local INTEGER,created INTEGER,PRIMARY KEY(owner,engine,chat,turn));
    CREATE TABLE IF NOT EXISTS links (owner TEXT,engine TEXT,config TEXT,PRIMARY KEY(owner,engine));
    CREATE TABLE IF NOT EXISTS jobs (owner TEXT,id TEXT PRIMARY KEY,request TEXT,engine TEXT,text TEXT,status TEXT,output TEXT,created INTEGER,UNIQUE(owner,request));
    UPDATE jobs SET status='unknown' WHERE status='working'`)
  const run=(sql,...params)=>db.prepare(sql).run(...params)
  const get=(sql,...params)=>db.prepare(sql).get(...params)
  const all=(sql,...params)=>db.prepare(sql).all(...params)
  if(!all('PRAGMA table_info(chat_turns)').some(x=>x.name==='reference'))db.exec('ALTER TABLE chat_turns ADD COLUMN reference TEXT')
  const fail=status=>{throw Object.assign(Error('rejected'),{status})}
  function session(token){
    const device=get('SELECT owner,id FROM devices WHERE hash=? AND expires>?',digest(token),Date.now())
    return device || fail(401)
  }
  async function execute(owner,id,config,text){
    let state={},last=0
    const progress=value=>{
      if(Date.now()-last<100||signal.aborted||!allowed())return
      last=Date.now()
      run("UPDATE jobs SET output=? WHERE owner=? AND id=? AND status='working'",value.slice(0,64000),owner,id)
    }
    const signal=AbortSignal.timeout(600000)
    const allowed=()=>(Object.hasOwn(endpoints,config.engine)||origins.includes(config.origin))&&!!get('SELECT 1 FROM links WHERE owner=? AND engine=? AND config=?',owner,config.engine,JSON.stringify(config))
    try {
      const history=Object.hasOwn(endpoints,config.engine)
        ? all("SELECT text,output FROM jobs WHERE owner=? AND engine=? AND status='completed' ORDER BY rowid DESC LIMIT 5",owner,config.engine)
            .reverse().flatMap(row=>[{user:true,text:row.text},{text:row.output}])
        : []
      do {
        state=Object.hasOwn(endpoints,config.engine)
          ? await complete(config,[...history,{user:true,text}],allowed,signal,fetcher,progress)
          : await exchange(config,state,text,allowed,signal,fetcher)
        text=undefined
        if(!allowed())return
        run('UPDATE jobs SET status=?,output=? WHERE owner=? AND id=?',
          state.failed?'failed':state.pending?'working':'completed',String(state.reply||'').slice(0,64000),owner,id)
        if(state.pending)await sleep(2500,undefined,{signal})
      }while(state.pending)
    } catch {run("UPDATE jobs SET status='unknown' WHERE owner=? AND id=?",owner,id)}
  }
  async function computer(config){
    if(!config.botId)fail(409)
    const {origin,org,botId,token}=validate(config)
    const url=origin+'/api/v2/organizations/'+encodeURIComponent(org)+'/computers/'+encodeURIComponent(botId)
    const response=await fetcher(url,{method:'GET',redirect:'error',credentials:'omit',cache:'no-store',
      signal:AbortSignal.timeout(10000),headers:{Authorization:'Bearer '+token}})
    if(!response.ok)fail(response.status===403?403:503)
    const data=await response.json()
    if(data?.botId!==botId||typeof data.state!=='string')fail(503)
    return {state:['absent','starting','ready','unreachable','failed'].includes(data.state)?data.state:'unknown'}
  }
  function route(user,method,path,body={}) {
    const {owner,id:device}=user
    if(!owner)fail(401)
    const admin=()=>{if(device)fail(403)}
    if(path==='history'&&method==='POST'){
      admin()
      const {engine,chat,turn,model,project='',session='',question,answer,local=false}=body
      const valid=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{1,120}$/.test(v)
      const field=(v,max)=>typeof v==='string'&&v.length<=max
      if(!['OpenChamber','V-Scheduler'].includes(engine))fail(400)
      if(chat===undefined)return {chats:all(`SELECT chat AS id,project,model,session,substr(question,1,80) AS title,created
        FROM chat_turns WHERE owner=? AND engine=? AND rowid IN
        (SELECT max(rowid) FROM chat_turns WHERE owner=? AND engine=? GROUP BY chat)
        ORDER BY rowid DESC LIMIT 100`,owner,engine,owner,engine)}
      if(!valid(chat))fail(400)
      if(turn===undefined)return {turns:all('SELECT question,answer,local,reference FROM chat_turns WHERE owner=? AND engine=? AND chat=? ORDER BY rowid DESC LIMIT 100',owner,engine,chat).reverse().map(({reference,...turn})=>reference?{...turn,task:JSON.parse(reference)}:turn)}
      if(!valid(turn)||!field(model,512)||!model||!field(project,2048)||!field(session,120)||session&&!/^ses_[\w-]+$/.test(session)||
         !field(question,64000)||!field(answer,128000)||!question||!answer||typeof local!=='boolean')fail(400)
      const task=body.task
      if(task!==undefined&&(!['vs','im','kb','mt','voice'].includes(task?.type)||!field(task.id,256)||!task.id||
        !field(task.baseId??'',256)||!field(task.title??'',512)||!field(task.source??'',256)))fail(400)
      const reference=task?JSON.stringify({type:task.type,id:task.id,baseId:task.baseId,title:task.title,source:task.source}):null
      run('INSERT OR IGNORE INTO chat_turns VALUES(?,?,?,?,?,?,?,?,?,?,?,?)',owner,engine,chat,turn,project,model,session,question,answer,Number(local),Date.now(),reference)
      return {saved:true}
    }
    if(method==='POST'&&path==='directApps'){admin();return localApps(owner)(body)}
    if(method==='POST'&&path==='accountApps'){
      admin()
      if(!user.platform)fail(403)
      return connections(user.platform,body,fetcher)
    }
    if(method==='POST'&&(path==='conversations'||(path==='links'&&body.engine==='OpenBot'&&!body.token))){
      admin()
      const {origin,org,cursor}=body
      if(!origins.includes(origin))fail(403)
      if(cursor!=null && (typeof cursor!=='string'||cursor.length>4096))fail(400)
      if(!body.token){
        const saved=JSON.parse(get("SELECT config FROM links WHERE owner=? AND engine='OpenBot'",owner)?.config||'null')
        if(!saved||saved.origin!==origin||saved.org!==org)fail(400)
        body={...body,token:saved.token}
      }
      if(path==='conversations'){
        let config
        try{config=validate({engine:'OpenBot',target:'list',origin,org,token:body.token})}catch{fail(400)}
        return conversations({...config,cursor},fetcher)
      }
    }
    if((method==='GET'&&['services','computer'].includes(path))||(method==='POST'&&path==='connectors')){
      admin()
      const link=get("SELECT config FROM links WHERE owner=? AND engine='OpenBot'",owner)
      if(!link)fail(404)
      const config=JSON.parse(link.config)
      if(!origins.includes(config.origin))fail(403)
      if(path==='computer')return computer(config)
      return path==='connectors'?connectors(config,body,fetcher):services(config,fetcher)
    }
    if(method==='GET'&&path==='host/apps'){
      admin()
      if(!user.apps)fail(403)
      return user.apps().then(payload=>({apps:normalizeApps(payload),user:owner}))
    }
    if(method==='GET'&&path==='status'){
      const links=all('SELECT engine,config FROM links WHERE owner=?',owner).map(r=>{
        const {engine,origin,target,org,botId}=JSON.parse(r.config)
        return {engine,origin,target,org,botId}
      })
      return {links,origins,devices:device?[]:all('SELECT id,name,expires FROM devices WHERE owner=? AND expires>?',owner,Date.now())}
    }
    if(method==='POST'&&path==='devices'){
      admin()
      run('DELETE FROM devices WHERE expires<=?',Date.now())
      if(get('SELECT COUNT(*) AS n FROM devices WHERE owner=?',owner).n>=20)fail(409)
      const token='vb_'+randomBytes(32).toString('base64url')
      const id=randomUUID()
      run('INSERT INTO devices VALUES(?,?,?,?,?)',owner,id,digest(token),String(body.name||'iOS').slice(0,64),Date.now()+90*86400000)
      return {id,token}
    }
    if(method==='DELETE'&&path.startsWith('devices/')){
      admin()
      if(!run('DELETE FROM devices WHERE owner=? AND id=?',owner,path.slice(8)).changes)fail(404)
      return {ok:true}
    }
    if(method==='POST' && ['models','links'].includes(path) && Object.hasOwn(endpoints,body.engine) && !body.token){
      admin()
      const saved=get('SELECT config FROM links WHERE owner=? AND engine=?',owner,body.engine)
      if(!saved)fail(400)
      body={...body,token:JSON.parse(saved.config).token}
    }
    if(method==='POST'&&path==='models'){
      admin()
      if(!Object.hasOwn(endpoints,body.engine))fail(400)
      return models(body.engine,body.token,new AbortController().signal,fetcher).then(models=>({models}))
    }
    if(method==='POST'&&path==='links'){
      admin()
      let config
      try{config=validate(body)}catch{fail(400)}
      if(!engines.includes(config.engine)||(!Object.hasOwn(endpoints,config.engine)&&!origins.includes(config.origin)))fail(403)
      if(get("SELECT 1 FROM jobs WHERE owner=? AND engine=? AND status='working'",owner,config.engine))fail(409)
      const prior=get('SELECT config FROM links WHERE owner=? AND engine=?',owner,config.engine)
      if(prior && prior.config!==JSON.stringify(config))run('DELETE FROM jobs WHERE owner=? AND engine=?',owner,config.engine)
      run('INSERT OR REPLACE INTO links VALUES(?,?,?)',owner,config.engine,JSON.stringify(config))
      return {ok:true}
    }
    if(method==='DELETE'&&path.startsWith('links/')){
      admin()
      run('DELETE FROM links WHERE owner=? AND engine=?',owner,path.slice(6))
      run('DELETE FROM jobs WHERE owner=? AND engine=?',owner,path.slice(6))
      return {ok:true}
    }
    if(method==='POST'&&path==='tasks'){
      const {text,requestId,device:engine}=body
      if(typeof text!=='string'||!text.trim()||text.length>16000||!engines.includes(engine)||typeof requestId!=='string'||!/^[a-z0-9-]{16,64}$/i.test(requestId))fail(400)
      const prior=get('SELECT id,engine,text FROM jobs WHERE owner=? AND request=?',owner,requestId)
      if(prior)return prior.engine===engine&&prior.text===text?{id:prior.id}:fail(409)
      const link=get('SELECT config FROM links WHERE owner=? AND engine=?',owner,engine)
      if(!link)fail(404)
      if(get("SELECT 1 FROM jobs WHERE owner=? AND engine=? AND status='working'",owner,engine))fail(409)
      const id=randomUUID()
      run("INSERT INTO jobs VALUES(?,?,?,?,?,'working','',?)",owner,id,requestId,engine,text,Date.now())
      run("DELETE FROM jobs WHERE owner=? AND status!='working' AND created<?",owner,Date.now()-30*86400000)
      void execute(owner,id,JSON.parse(link.config),text)
      return {id}
    }
    if(method==='GET'&&path==='tasks')return {tasks:all('SELECT id,engine,text,status,output,created FROM jobs WHERE owner=? ORDER BY created DESC LIMIT 50',owner)}
    if(method==='GET'&&path.startsWith('tasks/'))return get('SELECT id,engine,text,status,output,created FROM jobs WHERE owner=? AND id=?',owner,path.slice(6))||fail(404)
    fail(404)
  }
  return {route,session,close:()=>db.close()}
}
