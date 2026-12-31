import test from 'node:test'
import assert from 'node:assert/strict'
import {hostTurn,perform,taskContext,describeTask} from '../desktop/butler.mjs'
const app={app_id:'com.example.orbit',name:'Orbit',state:'installed',version:'2'}
const read=async path=>{
  if(path.startsWith('/v1000/app/routes?'))return {apps:[app],total:1}
  assert.equal(path,'/api/com.example.orbit/openapi.json')
  return {openapi:'3.0.1',servers:[{url:'https://untrusted.example'}],paths:{
    '/items/{id}':{get:{summary:'Detail',parameters:[{name:'id',in:'path',required:true,schema:{type:'string'}}]}},
    '/items':{post:{summary:'Create',requestBody:{content:{'application/json':{schema:{type:'object',required:['name'],properties:{name:{type:'string'}}}}}}}},
    '/../other':{get:{}},'/token':{get:{}},'//bad':{get:{}}
  }}
}
test('account directory and model call for an app unknown at build time',async()=>{
  const selected=await perform('discover',read,true,{id:app.app_id})
  assert.match(selected.reply,/Detail/)
  assert.doesNotMatch(selected.reply,/token|other|bad/)
  const calls=[]
  const run=(index,args,ok=false,fetch=read)=>hostTurn({text:'Orbit 查看项目',read:fetch,plan:async()=>JSON.stringify({index,args}),
    approve:async()=>ok,execute:async req=>{calls.push(req);return {count:42,token:'PRIVATE'}},progress:()=>{}})
  const reply=await run(0,{id:'abc'})
  assert.match(reply,/42/)
  assert.doesNotMatch(reply,/PRIVATE/)
  assert.equal(calls[0].path,'/api/com.example.orbit/items/abc')
  await run(0,{id:'..'})
  await run(1,{name:'x'})
  await run(1,{name:'y'},true)
  assert.equal(calls.length,2)
  assert.equal(calls[1].body.name,'y')
  let count=0
  await run(0,{id:'abc'},false,async path=>path.startsWith('/v1000/')&&++count===2?{apps:[]}:read(path))
  assert.equal(calls.length,2)
})
test('task attachment reads the exact job and only its outputs',async()=>{
 const ref={type:'vs',id:'abc'}
 const get=async path=>path.endsWith('/tasks/abc')?{task_id:'abc',app_id:'com.ictrek.image-studio',result:{job_id:'j'},status:'succeeded'}:
   path.endsWith('/jobs/j')?{job_id:'j',model_key:'paint',outputs:['image.png','../private.png']}:null
 const answer=describeTask(await taskContext(ref,get),true)
 assert.match(answer,/abc.*succeeded/s)
 assert.match(answer,/image.png/)
 assert.match(answer,/paint/)
 assert.equal(await taskContext({type:'im',id:'j'},async()=>({job_id:'unrelated',outputs:['private.png']})),undefined)
 const missing=await taskContext(ref,async path=>path.endsWith('/tasks/abc')?get(path):Promise.reject(Error('403')))
 assert.match(describeTask(missing,true),/无法核对产物/)
 assert.doesNotMatch(answer,/private/)
 assert.equal(await taskContext(ref,async()=>({task_id:'other'})),undefined)
 assert.equal(await taskContext(ref,async()=>{throw Error('403')}),undefined)
})
test('an app status question prefers status over unrelated Get operations',async()=>{
 const read=async path=>path.startsWith('/v1000/')?{apps:[{app_id:'com.example.orbit',state:'installed',name:'Orbit'}]}:
   {openapi:'3.0.0',paths:{'/status':{get:{summary:'Status'}},'/task':{get:{summary:'Get Task'}}}}
 const run=text=>hostTurn({text,read,execute:async req=>({route:req.path}),progress:()=>{}})
 assert.match(await run('Orbit 查看状态'),/orbit\/status/)
 assert.doesNotMatch(await run('Orbit 查看'),/"route"/)
})
test('status tables are read as data, without forms, markup or scripts',async()=>{
 const {operationResult}=await import('../desktop/butler.mjs')
 const html=body=>new Response(body,{headers:{'content-type':'text/html; charset=utf-8'}})
 const table='<table><tr><th>Model</th><th>Status</th></tr><tr><td>A</td><td><b>OK</b></td></tr></table>'
 assert.deepEqual(await operationResult(html('<script>bad()</script>'+table)),{columns:['Model','Status'],rows:[['A','OK']]})
 await assert.rejects(operationResult(html('<form></form>'+table)))
 await assert.rejects(operationResult(html('<h1>Login</h1>')))
})
test('simple named reads work without a model and negative instructions never execute',async()=>{
 const read=async path=>path.startsWith('/v1000/')?{apps:[app]}:{openapi:'3.0.0',paths:{'/status':{get:{summary:'Status'}}}}
 let planned=0,calls=0
 const ask=text=>hostTurn({text,read,plan:async()=>{planned++;return '{}'},execute:async()=>{calls++;return {state:'ready'}},progress:()=>{}})
 assert.match(await ask('Orbit 查看状态'),/ready/)
 assert.equal(planned,0)
 await ask('不要调用 Orbit 查看状态')
 await ask('Orbit 查看状态并分析这周的变化')
 assert.equal(planned,1)
 assert.equal(calls,1)
})
test('rename keeps the original path and body distinct and verifies the new file',async()=>{
 const directory='/api/com.ictrek.v-office/api/v1/files'
 let calls=0,approved=false,files=[{name:'初稿 A.txt'}]
 const read=async path=>path.startsWith('/v1000/')?{apps:[{...app,app_id:'com.ictrek.v-office',name:'V-Office'}]}:
   path===directory?{files}:{openapi:'3.0.1',paths:{'/api/v1/files/{name}':{patch:{summary:'Rename File',
    parameters:[{in:'path',name:'name',required:true,schema:{type:'string'}}],
    requestBody:{content:{'application/json':{schema:{type:'object',required:['name'],properties:{name:{type:'string'}}}}}}}}}}
 const ask=()=>hostTurn({text:'请在 V-Office 把“初稿 A.txt”改名为“终稿 B.txt”',read,progress:()=>{},
   plan:()=>{throw Error('unexpected planner')},approve:async()=>approved,execute:async req=>{
    calls++
    assert.equal(req.path,directory+'/'+encodeURIComponent('初稿 A.txt'))
    assert.equal(req.body.name,'终稿 B.txt')
    return {name:'终稿 B.txt'}
   }})
 assert.match(await ask(),/已取消/)
 assert.equal(calls,0)
 approved=true
 assert.match(await ask(),/无法确认/)
 files=[{name:'终稿 B.txt'}]
 assert.match(await ask(),/已在 V-Office 核对/)
 assert.equal(calls,2)
})
