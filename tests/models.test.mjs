import {test} from 'node:test'
import assert from 'node:assert/strict'
import {models,complete} from '../desktop/models.mjs'
import {hub} from '../server/hub.mjs'
import {controller} from '../desktop/controller.mjs'
const signal=new AbortController().signal
const target='vos:abc:provider/chat'
const config={engine:'Mesh',target,token:'test-key',origin:'https://invalid.example'}
const messages=[]
async function transport(url,options){
  assert.equal(options.redirect,'error')
  assert.equal(options.headers.Authorization,'Bearer test-key')
  if(url==='https://token.ictrek.com/v1/models')return Response.json({data:[
    {id:target,protocols:['openai.chat'],status:'active'},
    {id:'audio',protocols:['openai.audio'],status:'active'},
    {id:'removed',protocols:['openai.chat'],status:'inactive'}]})
  assert.equal(url,'https://token.ictrek.com/v1/chat/completions')
  messages.push(JSON.parse(options.body).messages)
  return Response.json({choices:[{message:{content:'reply'}}]})
}
test('only available chat models, no request to unavailable model',async()=>{
  assert.deepEqual(await models('Mesh',config.token,signal,transport),[target])
  await assert.rejects(complete({...config,target:'removed'},[],()=>true,signal,transport))
  assert.equal(messages.length,0)
  const api={'chat-completions':{}}
  const price=price=>({price})
  const row=n=>({id:String(n),api,cost:{text:{input:price(0),output:price(n)}}})
  assert.deepEqual(await models('Zen','example',signal,async()=>Response.json({data:[row(0),row(1)]})),['0'])
})
test('desktop import and reuse without returning key',async()=>{
  let stored
  const c=controller({load:()=>stored,save:(_,r)=>stored=r,allowed:()=>true,notify(){},transport})
  assert.equal(JSON.stringify(c.request('configure',config)).includes(config.token),false)
  assert.deepEqual(await c.request('models',{engine:'Mesh'}),[target])
  assert.equal(stored.config.origin,'https://token.ictrek.com')
})
test('paired devices use VOS key without receiving it, history stays with connection',async()=>{
  const h=hub(':memory:',[],transport),r=h.route,a={owner:'a'}
  r(a,'POST','links',config)
  const phone=h.session(r(a,'POST','devices').token)
  assert.deepEqual(await r(a,'POST','models',{engine:'Mesh'}),{models:[target]})
  assert.throws(()=>r({owner:'b'},'POST','models',{engine:'Mesh'}),{status:400})
  assert.throws(()=>r(phone,'POST','models',{engine:'Mesh'}),{status:403})
  assert.ok(!JSON.stringify(r(phone,'GET','status')).includes(config.token))
  for(const text of ['one','two']){
    const {id}=r(phone,'POST','tasks',{text,requestId:'abcdefghijklmnop-'+text,device:'Mesh'})
    await new Promise(resolve=>setImmediate(resolve))
    assert.equal(r(a,'GET','tasks/'+id).output,'reply')
  }
  assert.deepEqual(messages.at(-1).map(m=>m.content),['one','reply','two'])
  r(a,'POST','links',{...config,token:'replacement'})
  assert.deepEqual(r(a,'GET','tasks').tasks,[])
  h.close()
})
