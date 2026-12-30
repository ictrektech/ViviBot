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
