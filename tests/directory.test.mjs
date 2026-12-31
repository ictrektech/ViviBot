import test from 'node:test'
import assert from 'node:assert/strict'
import {deviceDirectory,conversations} from '../desktop/directory.mjs'

test('Console is opt-in and returns only this session’s pages',async()=>{
  assert.equal((await deviceDirectory()).available,false)
  const calls=[]
  const result=await deviceDirectory(async path=>{
    calls.push(path)
    return {devices:[{deviceId:String(calls.length),instances:[{leaseExpiresAt:'2026-01-01',state:'ready'}]}],
      nextCursor:calls.length===1?'a+b':null,serverTime:'2026-01-02'}
  })
  assert.equal(result.devices.length,2)
  assert.equal(result.devices[0].instances[0].state,'offline')
  assert.match(calls[1],/cursor=a%2Bb/)
  await assert.rejects(deviceDirectory(async()=>({devices:[],nextCursor:'same'})),/cursor/)
})
test('OpenBot reads names and IDs only, without Console credentials',async()=>{
  const data={origin:'https://api.open.bot',org:'a/b',token:'dummy',cursor:'a b'}
  const result=await conversations(data,async(url,options)=>{
    assert.equal(url,'https://api.open.bot/api/v2/organizations/a%2Fb/conversations?cursor=a+b')
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer dummy')
    return Response.json({conversations:[{id:'one',name:'Plan',botIds:['bot'],lastMessage:'private'},{id:'old',active:false}]})
  })
  assert.deepEqual(result.items,[{name:'Plan',id:'one',botId:'bot'}])
  await assert.rejects(conversations({...data,origin:'http://example.org'}),/invalid/)
  await assert.rejects(conversations(data,async()=>new Response('',{status:401})),/401/)
})

import {consoleClient,authorize} from '../desktop/console.mjs'
import {createHash} from 'node:crypto'
test('OAuth loopback rejects mismatched state and exchanges a bound code',async()=>{
  let challenge
  const grant=await authorize('test',async url=>{
    const p=new URL(url).searchParams
    challenge=p.get('code_challenge')
    const cb=p.get('redirect_uri')+'?code=demo&state='
    assert.equal((await fetch(cb+'invalid')).status,400)
    await fetch(cb+p.get('state'))
  })
  assert.equal(grant.code,'demo')
  assert.equal(createHash('sha256').update(grant.code_verifier).digest('base64url'),challenge)
})
test('Console consent, lease, refresh and removal',async()=>{
  const db=new Map(),calls=[]
  const action=consoleClient({load:k=>db.get(k),save:(k,v)=>db.set(k,v),app:'vivipi',version:'1',platform:'macos',
    allowed:()=>true,login:()=>({code:'test'}),transport:async(url,opts)=>{
      assert.equal(opts.redirect,'error')
      const path=new URL(url).pathname
      calls.push(opts.method+path)
      if(path==='/oauth/token')return Response.json({access_token:'example',expires_in:3600,refresh_token:'demo'})
      assert.equal(opts.headers.Authorization,'Bearer example')
      if(opts.method!=='GET')assert.ok(opts.headers['Idempotency-Key'])
      if(opts.method==='PUT')return Response.json({instanceId:'pi'})
      if(opts.method==='GET')return Response.json({devices:[]})
      return new Response(null,{status:204})
    }})
  await action('resume')
  assert.equal(calls.length,0)
  assert.deepEqual(await action('connect'),{available:true,connected:true,devices:[]})
  db.get('Console').expires=0
  await action('heartbeat')
  await action('offline')
  await action('disconnect')
  assert.equal(db.get('Console'),null)
  assert.deepEqual(calls.slice(-4),['POST/oauth/token','POST/api/v1/vivi/instances/pi/heartbeat','POST/api/v1/vivi/instances/pi/offline','DELETE/api/v1/vivi/instances/pi'])
})

import {linked} from '../desktop/linked.mjs'
test('linked hosts revalidate the account and model before a prompt',async()=>{
 const host={origin:'https://nas.example.org',name:'Office',id:1,username:'user',sessionSuffix:'1'}
 let models=[{kind:'chat',qualified:'node/chat',endpoints:['chat_completions']}]
 let sent=0
 const accounts=()=>({loadHosts:async()=>[host],platformToken:async()=> 'example',hostSession:()=>({
   async fetch(url,options){
     assert.equal(options.headers.authorization,'Bearer example')
     assert.equal(options.redirect,'error')
     if(url.endsWith('/status'))return Response.json({links:[]})
     if(url.endsWith('/models'))return Response.json({data:{models}})
     if(url.includes('/v1000/app/list'))return Response.json({data:{total:1,data:[{app_id:'com.ictrek.v-scheduler',name:'V-Scheduler',state:'installed'}]}})
     const input=JSON.parse(options.body)
     assert.equal(input.model,'node/chat')
     assert.equal(input.messages[0].role,'system')
     assert.match(input.messages[0].content,/com\.ictrek\.v-scheduler/)
     assert.equal(input.messages.at(-1).content,'Hello')
     sent++
     return Response.json({choices:[{message:{content:'answer'}}]})
   }
 })})
 const records=new Map()
 const api=linked({accounts,allowed:()=>true,notify:()=>{},load:k=>records.get(k),save:(k,v)=>records.set(k,v)})
 const [{id}]=await api('hosts')
 const [{name:engine}]=await api('catalogue',{id})
 async function send(){
   api('send',{engine,text:'Hello'})
   for(let n=0;n<50&&api('view',{engine}).busy;n++)await new Promise(r=>setTimeout(r,5))
   return api('view',{engine})
 }
 assert.equal((await send()).history.at(-1).text,'answer')
 models=[]
 assert.ok((await send()).error)
 host.sessionSuffix='2'
 assert.notEqual((await api('hosts'))[0].id,id)
 await assert.rejects(api('catalogue',{id}),/removed/)
 assert.equal(sent,1)
})

test('workspace scopes approvals, renders artifact text and limits permitted commands',async()=>{
  const {connectors}=await import('../desktop/directory.mjs')
  const config={engine:'OpenBot',origin:'https://example.org',org:'org',token:'fixture',target:'chat'}
  let binding
  const call=input=>connectors(config,{binding,...input},async(url,opts)=>{
    const path=new URL(url).pathname.split('/org/')[1]
    assert.equal(opts.redirect,'error')
    if(path==='bots')return Response.json({bots:[{id:'a',name:'Other',pinned:false},{id:'b',name:'Test',endpoint:'private',pinned:true}]})
    if(path==='bots/b/unpin'){assert.equal(opts.method,'POST');return Response.json({})}
    if(path==='people/me/approvals')return Response.json({approvals:[
      {id:'a',status:'pending',action:{toolRef:'read'},allowedDecisions:['allow_once','allow_always','deny']},
      {id:'b',status:'completed',action:{}}]})
    if(path==='people/me/approvals/a/decide'){
      assert.deepEqual(JSON.parse(opts.body),{decision:'deny'})
      assert.ok(opts.headers['Idempotency-Key'])
      return Response.json({id:'a',decision:'deny'})
    }
    if(path==='artifacts/r/content')return Response.json({artifactId:'r',content:{markdown:'<script>test</script>'}})
    throw Error('unexpected')
  })
  const list=await call({action:'bots'})
  binding=list.binding
  assert.deepEqual(list.items.map(row=>row.id),["b","a"])
  assert.equal(list.items[0].endpoint,undefined)
  await assert.rejects(connectors({...config,org:'another'},{action:'pin',id:'b',binding}),/stale/)
  assert.equal((await call({action:'unpin',id:'b'})).next,'refresh')
  const rows=(await call({action:'approvals'})).items
  assert.equal(rows.length,1)
  assert.deepEqual(rows[0].choices,['allow_once','allow_always','deny'])
  assert.equal((await call({action:'decide',id:'a',decision:'deny'})).next,'refresh')
  assert.equal((await call({action:'content',id:'r'})).text,'<script>test</script>')
  await assert.rejects(call({action:'decide',id:'a',decision:'unsupported'}),/invalid/)
  await assert.rejects(call({action:'content',id:'..'}),/invalid/)
})

test('a timed out write reuses its key until acknowledged', async()=>{
  const {connectors}=await import('../desktop/directory.mjs')
  const config={engine:'OpenBot',origin:'https://example.org',org:'org',token:'fixture',target:'chat'}
  const {binding}=await connectors(config,{action:'bots'},async()=>Response.json({bots:[]}))
  const keys=[]
  const pin=()=>connectors(config,{binding,action:'pin',id:'one'},async(url,opts)=>{
    keys.push(opts.headers['Idempotency-Key'])
    if(keys.length===1)throw Error('timeout')
    return Response.json({})
  })
  await assert.rejects(pin(),/timeout/)
  await pin()
  await pin()
  assert.equal(keys[0],keys[1])
  assert.notEqual(keys[1],keys[2])
})
test('browse the entire organization directory and add the key variant only on request',async()=>{
  const {connectors}=await import('../desktop/directory.mjs')
  const config={engine:'OpenBot',origin:'https://example.org',org:'org',token:'fixture',target:'chat'}
  const page=await connectors(config,{action:'directory',search:'a + b',cursor:'next+page'},async(url,opts)=>{
    const params=new URL(url).searchParams
    assert.equal(params.get('search'),'a + b')
    assert.equal(params.get('cursor'),'next+page')
    assert.equal(params.get('source'),'directory')
    assert.equal(opts.method,'GET')
    return Response.json({total:2456,nextCursor:'more',entries:[{id:'directory:example',title:'Test',summary:'Demo',actionCount:9,keyVersion:{actionCount:5}}]})
  })
  assert.equal(page.total,2456)
  assert.equal(page.items[0].key.count,5)
  const add={action:'install',binding:page.binding,id:page.items[0].id,key:true}
  await assert.rejects(connectors({...config,org:'elsewhere'},add),/stale/)
  await connectors(config,add,async(url,opts)=>{
    assert.equal(opts.method,'POST')
    assert.deepEqual(JSON.parse(opts.body),{from:'directory',directoryEntryId:'directory:example',connectsWith:'key'})
    return Response.json({id:'installed'})
  })
})
