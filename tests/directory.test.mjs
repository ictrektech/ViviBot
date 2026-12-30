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
