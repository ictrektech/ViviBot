import {test} from 'node:test'
import assert from 'node:assert/strict'
import {connections,direct} from '../desktop/apps.mjs'
import {hub} from '../server/hub.mjs'
const transport=async(url,options)=>{
  assert.equal(new URL(url).hostname,'api.github.com')
  assert.equal(options.redirect,'error')
  assert.equal(options.credentials,'omit')
  assert.ok(['Bearer test-only','Bearer delegated'].includes(options.headers.Authorization))
  return Response.json([{full_name:'example/repo'}])
}
test('local accounts are verified, independent, never exposed to paired phones',async()=>{
 const db=hub(':memory:',[],transport)
 const call=(owner,action,body={})=>db.route({owner},'POST','directApps',{action,...body})
 const a=await call('a','add',{provider:'github',label:'Dev',token:'test-only'})
 assert.deepEqual(a.items,['example/repo'])
 assert.deepEqual(await call('b','list'),[])
 assert.equal((await call('a','list'))[0].token,undefined)
 assert.throws(()=>db.route({owner:'a',id:'phone'},'POST','directApps',{action:'list'}),{status:403})
 await assert.rejects(call('a','add',{provider:'constructor',token:'test-only',label:'other'}))
 await call('a','remove',a)
 await assert.rejects(call('a','read',a))
})
test('Console snapshot deduplicates, revokes, isolates accounts and never uploads a direct credential',async()=>{
 let data=[],online=true
 const api=async(path,method='GET',body)=>{
   if(!online)throw Error('offline')
   assert.ok(!JSON.stringify(body||{}).includes('test-only'))
   if(method==='PUT')data=[{...body,id:'one',state:'ready'}]
   if(method==='DELETE')data=[]
   if(method==='POST')return {provider:'github',accessToken:'delegated',connectionId:'one',expiresIn:60}
   return {connections:[...data,...data]}
 }
 const sync=(action,extra={})=>connections(api,{action,id:'one',provider:'github',label:'Work',token:'test-only',...extra},transport)
 await sync('share')
 assert.equal((await sync('list')).length,1)
 assert.deepEqual((await sync('read')).items,['example/repo'])
 await assert.rejects(sync('read',{provider:'slack'}))
 await assert.rejects(sync('read',{id:'../devices'}))
 online=false
 await assert.rejects(sync('list'))
 online=true
 data.push({id:'one',deletedAt:'now'})
 assert.deepEqual(await sync('list'),[])
 await sync('remove')
 assert.deepEqual(await sync('list'),[])
})
test('a disabled client cannot persist a late credential',async()=>{
 let ok=true
 const call=direct({allowed:()=>ok,load:()=>[],save:()=>assert.fail(),transport:async(...args)=>{ok=false;return transport(...args)}})
 await assert.rejects(call({action:'add',label:'work',provider:'github',token:'test-only'}))
})

import {publicAddress,endpoint,mcp,registry} from '../desktop/mcp.mjs'
test('MCP registry filters non-HTTP packages, loopback, credentials and query secrets',async()=>{
 for(const ip of ['127.0.0.1','10.1.1.1','172.20.1.1','192.168.1.1','169.254.169.254','::1','0.0.0.0','100.64.0.1'])assert.equal(publicAddress(ip),false)
 for(const url of ['http://example.org','https://foo@example.org','https://127.0.0.1/','https://localhost','https://test.example/?token=private'])assert.throws(()=>endpoint(url))
 const result=await registry({search:'sample'},async url=>{
   assert.equal(new URL(url).hostname,'registry.modelcontextprotocol.io')
   return Response.json({servers:[{server:{name:'Sample',remotes:[{type:'streamable-http',url:'https://example.org/mcp'},{type:'sse',url:'https://other.example.org'}]}}]})
 })
 assert.equal(result.items.length,1)
})
test('direct MCP lists tools without running them and binds confirmed calls to the session',async()=>{
 const methods=[]
 const send=async(url,headers,payload)=>{
   methods.push(payload.method)
   assert.equal(headers.Authorization,'Bearer fixture')
   if(payload.method==='initialize')return {session:'sample',result:{protocolVersion:'2025-06-18'}}
   assert.equal(headers['Mcp-Session-Id'],'sample')
   if(payload.method==='tools/list')return {result:{tools:[{name:'lookup'}]}}
   if(payload.method==='tools/call'){
     assert.deepEqual(payload.params,{name:'lookup',arguments:{id:2}})
     return {result:{content:[{type:'text',text:'done'}]}}
   }
 }
 const server={url:'https://example.org/mcp',token:'fixture'}
 assert.deepEqual((await mcp(server,{},()=>true,send)).items,['lookup'])
 assert.deepEqual(methods,['initialize','notifications/initialized','tools/list'])
 assert.deepEqual((await mcp(server,{action:'invoke',tool:'lookup',args:{id:2}},()=>true,send)).items,['done'])
})

import {consoleClient} from '../desktop/console.mjs'
test('desktop and VOS exchange metadata through one Console and isolate other accounts',async()=>{
 const map=new Map()
 let connected=true,owner='a'
 async function api(account,path,method='GET',body){
   if(!connected)throw Error('offline')
   const id='same'
   if(method==='PUT')map.set(account,{...body,id,state:'ready',revision:'1'})
   if(method==='DELETE')map.delete(account)
   if(method==='POST'){
     assert.ok(map.has(account))
     return {provider:'github',connectionId:id,accessToken:'delegated',expiresIn:15}
   }
   return {connections:map.has(account)?[map.get(account),map.get(account)]:[]}
 }
 const desktop=consoleClient({allowed:()=>true,load:()=>({access:owner,expires:Date.now()+90000}),transport:async(url,opts)=>{
   assert.equal(new URL(url).hostname,'console.ictrek.com')
   return Response.json(await api(opts.headers.Authorization.slice(7),url,opts.method,opts.body&&JSON.parse(opts.body)))
 }})
 const db=hub(':memory:',[],transport)
 const vos=(action,account='a')=>db.route({owner:account,platform:api.bind(null,account)},'POST','accountApps',{id:'same',provider:'github',revision:1,action})
 const item={id:'same',action:'share',provider:'github',label:'Development'}
 await desktop(item);await desktop(item)
 assert.equal((await vos('list')).length,1)
 assert.deepEqual((await vos('read')).items,['example/repo'])
 assert.deepEqual(await vos('list','b'),[])
 connected=false
 await assert.rejects(desktop({action:'list'}))
 connected=true
 assert.equal((await desktop({action:'list'})).length,1)
 owner='b'
 assert.deepEqual(await desktop({action:'list'}),[])
 await vos('remove')
 owner='a'
 assert.deepEqual(await desktop({action:'list'}),[])
})
test('policy blocks grant forwarding and interrupts MCP before invocation',async()=>{
 let enabled=true
 await assert.rejects(connections(async()=>{enabled=false;return {connectionId:'a',provider:'github',expiresIn:5,accessToken:'delegated'}},{action:'read',provider:'github',id:'a'},()=>assert.fail(),()=>enabled))
 enabled=true
 const seen=[]
 await assert.rejects(mcp({url:'https://example.org/mcp'},{action:'invoke',tool:'lookup',args:{}},()=>enabled,async(_,__,payload)=>{
   seen.push(payload.method)
   if(payload.method==='initialize')return {result:{protocolVersion:'2025-06-18'}}
   enabled=false
 }))
 assert.deepEqual(seen,['initialize','notifications/initialized'])
})

import {desktopProxy,builtins} from '../desktop/mcp.mjs'
test('desktop synthetic DNS is limited to exact anonymous public tools',()=>{
 for(const url of Object.values(builtins)){
   assert.equal(publicAddress('198.18.0.1'),false)
   assert.equal(desktopProxy('198.18.0.1',url,{}),true)
   assert.equal(desktopProxy('198.19.255.254',url,{}),true)
   for(const ip of ['127.0.0.1','192.168.1.1','169.254.169.254','198.18.999.1','::1'])assert.equal(desktopProxy(ip,url,{}),false)
   for(const key of ['Authorization','authorization','Cookie','proxy-authorization'])assert.equal(desktopProxy('198.18.0.1',url,{[key]:'private'}),false)
   for(const wrong of [url+'extra',url+'?q=1',url.replace('https://','https://evil.')])assert.equal(desktopProxy('198.18.0.1',wrong,{}),false)
 }
})
