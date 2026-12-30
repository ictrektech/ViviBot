import test from 'node:test'
import assert from 'node:assert/strict'
import {controller} from '../desktop/controller.mjs'
import {exchange,validate} from '../desktop/providers.mjs'
const base={origin:'https://example.org',target:'thread',org:'org',token:'dummy'}
{
 const engine='OpenBot'
 const fixtures=[{queued:true},{messages:[{role:'bot',text:'result',status:'completed'}]}]
 test(engine,async()=>{
  const config={...base,engine}
  const calls=[]
  const transport=async(url,options)=>{
    assert.equal(options.redirect,'error')
    assert.equal(options.headers.Authorization,'Bearer dummy')
    calls.push([url,options.method])
    return Response.json(fixtures.shift())
  }
  const ask=(state,text)=>exchange(config,state,text,()=>true,new AbortController().signal,transport)
  const first=await ask({},'hello')
  assert.ok(first.pending)
  const answer=await ask(first)
  assert.equal(answer.reply,'result')
  assert.ok(!answer.pending)
  assert.deepEqual(calls.map(x=>x[1]),['POST','GET'])
  assert.ok(calls[1][0].endsWith('/messages?after='+first.id))
 })
}
test('origin and network policy',async()=>{
 const config={...base,engine:'OpenBot'}
 for(const origin of ['http://example.org','https://user@example.org','https://example.org/x','file:///'])assert.throws(()=>validate({...config,origin}))
 await assert.rejects(exchange(config,{},'hi',()=>false,new AbortController().signal),/blocked/)
})
test('host, duplicate submit, secret boundary and isolation',async()=>{
 const records=new Map()
 const {request}=controller({load:k=>structuredClone(records.get(k)),save:(k,v)=>records.set(k,v),notify(){},allowed:()=>true,host:async()=>({id:'a',reply:'hello'})})
 const local={engine:'Local',text:'hi'}
 request('send',local)
 assert.throws(()=>request('send',local),/busy/)
 await new Promise(r=>setImmediate(r))
 const config={...base,engine:'OpenBot'}
 assert.equal(request('configure',config).token,undefined)
 assert.deepEqual(request('view',config).history,[])
 assert.equal(request('view',local).history[1].text,'hello')
 request('forget',local)
 assert.equal(request('view',local).history.length,0)
})
test('pause only after a receipt, resume without resending',async()=>{
 let state
 const gate=Promise.withResolvers()
 const record=[]
 const c=controller({load:()=>structuredClone(state),save:(_,v)=>state=structuredClone(v),allowed:()=>true,notify(){},host:async(s,text)=>{
  record.push(text)
  if(text)return gate.promise
  assert.equal(s.id,'receipt')
  return {id:s.id,reply:'finished'}
 }})
 const d={engine:'Local',text:'test'}
 c.request('send',d)
 assert.throws(()=>c.request('pause',d),/submitting/)
 gate.resolve({id:'receipt',pending:true})
 await new Promise(r=>setImmediate(r))
 c.request('pause',d)
 await new Promise(r=>setImmediate(r))
 assert.ok(c.request('view',d).paused)
 c.request('resume',d)
 await new Promise(r=>setImmediate(r))
 assert.deepEqual(record,['test',undefined])
 assert.equal(c.request('view',d).history.at(-1).text,'finished')
})
test('switch OpenBot conversation without forwarding the key across organizations or hosts',()=>{
  let record
  const c=controller({load:()=>record,save:(_,v)=>{record=v},allowed:()=>true})
  const data={...base,engine:'OpenBot'}
  c.request('configure',data)
  const next={...data,target:'other',token:''}
  assert.equal(c.request('configure',next).target,'other')
  assert.equal(record.config.token,base.token)
  assert.throws(()=>c.request('configure',{...next,origin:'https://other.example.org'}))
  assert.throws(()=>c.request('configure',{...next,org:'other'}))
})
test('desktop chat switch restores history and host state, clearing removes archived chats',async()=>{
 let record={history:[{user:true,text:'first'}],state:{id:'A'}}
 const c=controller({host:async()=>{},load:()=>record,save:(_,v)=>{record=v},allowed:()=>true,notify:()=>{}})
 const use=(command,id)=>c.request(command,{engine:'Local',id})
 const fresh=use('openChat')
 assert.deepEqual(fresh.history,[])
 assert.equal(fresh.chats[0].title,'first')
 record.history=[{user:true,text:'second'}]
 record.state={id:'B'}
 const restored=use('openChat',fresh.chats[0].id)
 assert.equal(record.state.id,'A')
 assert.equal(restored.history[0].text,'first')
 assert.equal(restored.chats[1].title,'second')
 assert.throws(()=>use('openChat','foreign'))
 record.state.pending=true
 assert.throws(()=>use('openChat'))
 use('forget')
 assert.deepEqual(use('view').chats,[])
})
test('identical model settings preserve archives, changing provider context requires consent',()=>{
 let record
 const api=controller({load:()=>record,save:(_,v)=>record=v,allowed:()=>true})
 const config={engine:'Mesh',target:'first',token:'fixture'}
 api.request('configure',config)
 record.history=[{user:true,text:'draft'}]
 const second=api.request('openChat',{engine:'Mesh'})
 const same=api.request('configure',{...config,token:''})
 assert.equal(same.chatId,second.chatId)
 assert.equal(same.chats.length,1)
 assert.throws(()=>api.request('configure',{...config,target:'new'}))
 assert.equal(api.request('configure',{...config,target:'new',resetHistory:true}).chats.length,0)
})
