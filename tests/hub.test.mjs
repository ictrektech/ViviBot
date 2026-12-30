import test from 'node:test'
import assert from 'node:assert/strict'
import {hub} from '../server/hub.mjs'
test('isolates user, grants, revocation, redirect and idempotency',async()=>{
 const a={owner:'a'},b={owner:'b'}
 const origin='https://example.org'
 let calls=0
 const h=hub(':memory:',[origin],async(url,opts)=>{
   calls++
   assert.equal(opts.redirect,'error')
   return Response.json(opts.body?{queued:true}:{messages:[{role:'bot',status:'completed',text:'hi'}]})
 })
 const r=h.route
 const config={origin,engine:'OpenBot',target:'demo',org:'org',token:'example'}
 assert.throws(()=>r(a,'POST','links',{...config,origin:'https://evil.example'}),{status:403})
 r(a,'POST','links',config)
 assert.equal(r(a,'GET','status').links[0].token,undefined)
 assert.equal(r(b,'GET','status').links.length,0)
 const pair=r(a,'POST','devices',{name:'phone'})
 const phone=h.session(pair.token)
 assert.throws(()=>r(phone,'POST','devices'),{status:403})
 assert.throws(()=>r(phone,'POST','links',config),{status:403})
 const req={device:'OpenBot',requestId:'abcdefgh-12345678',text:'hello'}
 const job=r(phone,'POST','tasks',req)
 assert.deepEqual(r(phone,'POST','tasks',req),job)
 assert.throws(()=>r(phone,'POST','tasks',{...req,text:'different'}),{status:409})
 for(let i=0;i<40&&calls<2;i++)await new Promise(r=>setTimeout(r,100))
 assert.equal(calls,2)
 assert.equal(r(a,'GET','tasks/'+job.id).output,'hi')
 assert.throws(()=>r(b,'GET','tasks/'+job.id),{status:404})
 assert.throws(()=>r(b,'DELETE','devices/'+pair.id),{status:404})
 r(a,'DELETE','devices/'+pair.id)
 assert.throws(()=>h.session(pair.token),{status:401})
 h.close()
})

test('personal services are isolated, paginated and redacted',async()=>{
 const origin='https://example.org'
 const r=hub(':memory:',[origin],async(url,opts)=>{
   assert.equal(opts.headers.Authorization,'Bearer example')
   assert.equal(opts.redirect,'error')
   assert.ok(url.startsWith(origin+'/api/v2/organizations/org/people/me/connections'))
   const revoked=url.endsWith('?cursor=a%2Bb')
   return Response.json({connections:[{appId:revoked?'calendar':'mail',revoked,scope:'secret'}],nextCursor:revoked?null:'a+b'})
 }).route
 const a={owner:'a'}
 r(a,'POST','links',{origin,engine:'OpenBot',target:'demo',org:'org',token:'example'})
 assert.throws(()=>r({owner:'b'},'GET','services'),{status:404})
 assert.throws(()=>r({...a,id:'paired'},'GET','services'),{status:403})
 assert.deepEqual(await r(a,'GET','services'),{items:[{appId:'mail',revoked:false},{appId:'calendar',revoked:true}]})
})

test('connector grants stay with the VOS owner and require verified consent',async()=>{
  const owner={owner:'me'},origin='https://example.org'
  let url='https://login.example.org/consent',revoked=true
  const h=hub(':memory:',[origin],async(path,opts)=>{
    assert.equal(opts.headers.Authorization,'Bearer example')
    if(path.endsWith('/apps'))return Response.json({apps:[{id:'mail',title:'Mail'},{id:'calendar',title:'Calendar',sharedOnly:true}]})
    if(path.endsWith('/mail/connect')){
      assert.equal(opts.method,'POST')
      assert.deepEqual(JSON.parse(opts.body),{returnTo:'connections'})
      return Response.json({next:'consent',authorizationUrl:url})
    }
    if(path.endsWith('/mail/confirm')){revoked=false;return Response.json({})}
    return Response.json({connections:[{appId:'mail',revoked,token:'private'}]})
  })
  const r=h.route
  r(owner,'POST','links',{engine:'OpenBot',target:'demo',org:'org',token:'example',origin})
  const phone=h.session(r(owner,'POST','devices',{name:'phone'}).token)
  const run=(action,who=owner)=>r(who,'POST','connectors',{action,appId:'mail'})
  assert.throws(()=>run('list',phone),{status:403})
  assert.throws(()=>run('list',{owner:'other'}),{status:404})
  const {items}=await run('list')
  assert.deepEqual(items[0],{appId:'mail',title:'Mail',shared:false,revoked:true})
  assert.equal(items[1].shared,true)
  assert.deepEqual(await run('connect'),{next:'consent',url})
  assert.equal((await run('list')).items[0].revoked,true)
  await run('confirm')
  assert.equal((await run('list')).items[0].revoked,false)
  url='http://login.example.org/'
  await assert.rejects(run('connect'),/address/)
})
