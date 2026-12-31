import test from 'node:test'
import assert from 'node:assert/strict'
import {butlerContext,normalizeApps,withButler} from '../desktop/butler.mjs'
import {hub} from '../server/hub.mjs'
import {linked} from '../desktop/linked.mjs'

test('the platform application list is read, filtered and bounded',()=>{
  const rows={data:{total:3,data:[
    {app_id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'},
    {app_id:'com.ictrek.gone',name:'Gone',state:'uninstalled'},
    {app_id:'not a valid id',name:'Bad',state:'installed'},
    {app_id:'com.ictrek.vai.space',version:'2.0.0',state:'installed'}]}}
  assert.deepEqual(normalizeApps(rows),[
    {id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'},
    {id:'com.ictrek.vai.space',name:'',version:'2.0.0',state:'installed'}])
  assert.deepEqual(normalizeApps({data:[rows.data.data[0]]}),[rows.data.data[0]&&normalizeApps({data:[rows.data.data[0]]})[0]])
  assert.deepEqual(normalizeApps([rows.data.data[0]]),[{id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'}])
  assert.deepEqual(normalizeApps(null),[])
  assert.deepEqual(normalizeApps({data:{data:null}}),[])
})

test('the butler describes the host and admits when it cannot see it',()=>{
  const facts={host:{name:'Office',origin:'https://nas.example.org',username:'user'},
    apps:[{id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'}],
    models:['node/chat'],engines:['OpenBot · demo']}
  const context=butlerContext(facts)
  assert.match(context,/butler/)
  assert.match(context,/Office/)
  assert.match(context,/https:\/\/nas\.example\.org/)
  assert.match(context,/V-Scheduler \(com\.ictrek\.v-scheduler\)/)
  assert.match(context,/1\.4\.0/)
  assert.match(context,/node\/chat/)
  assert.match(context,/OpenBot · demo/)
  assert.doesNotMatch(context,/installed applications: none/)
  const blind=butlerContext({unreachable:'the host did not answer'})
  assert.match(blind,/cannot see it|unavailable/)
  assert.match(blind,/the host did not answer/)
  assert.match(butlerContext({apps:[]}),/none reported by this host/)
})

test('a system message is prepended once and never duplicated',()=>{
  const messages=[{role:'user',content:'Hello'}]
  const merged=withButler(messages,'FACTS')
  assert.deepEqual(merged,[{role:'system',content:'FACTS'},{role:'user',content:'Hello'}])
  assert.deepEqual(withButler(merged,'FACTS'),merged)
  const existing=[{role:'system',content:'BASE'},{role:'user',content:'Hello'}]
  assert.deepEqual(withButler(existing,'FACTS'),[{role:'system',content:'BASE\n\nFACTS'},{role:'user',content:'Hello'}])
  assert.deepEqual(withButler(messages,''),messages)
})

test('the host application list belongs to the signed-in owner only',async()=>{
  const h=hub(':memory:',[],async()=>{throw Error('unexpected')})
  const r=h.route
  const owner={owner:'me',apps:async()=>({data:[
    {app_id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'},
    {app_id:'com.ictrek.gone',state:'uninstalled'}]})}
  const list=await r(owner,'GET','host/apps')
  assert.deepEqual(list.apps,[{id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'}])
  assert.equal(list.user,'me')
  const phone=h.session(r(owner,'POST','devices',{name:'phone'}).token)
  assert.throws(()=>r(phone,'GET','host/apps'),{status:403})
  assert.throws(()=>r({owner:'me'},'GET','host/apps'),{status:403})
  h.close()
})

function hostFixture(appList){
  const host={origin:'https://nas.example.org',name:'Office',id:1,username:'user',sessionSuffix:'1'}
  const models=[{kind:'chat',qualified:'node/chat',endpoints:['chat_completions']}]
  const requests=[]
  const accounts=()=>({loadHosts:async()=>[host],platformToken:async()=>'example',hostSession:()=>({
    async fetch(url,options){
      if(url.endsWith('/status'))return Response.json({links:[]})
      if(url.endsWith('/models'))return Response.json({data:{models}})
      if(url.includes('/v1000/app/list'))return appList()
      requests.push(JSON.parse(options.body))
      return Response.json({choices:[{message:{content:'answer'}}]})
    }
  })})
  return {accounts,requests}
}

async function send(api,engine){
  api('send',{engine,text:'Hello'})
  for(let n=0;n<50&&api('view',{engine}).busy;n++)await new Promise(r=>setTimeout(r,5))
  return api('view',{engine})
}

test('the VOS host route tells the model what this machine runs',async()=>{
  const {accounts,requests}=hostFixture(()=>Response.json({data:{total:2,data:[
    {app_id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'},
    {app_id:'com.ictrek.gone',name:'Gone',state:'uninstalled'}]}}))
  const records=new Map()
  const api=linked({accounts,allowed:()=>true,notify:()=>{},load:k=>records.get(k),save:(k,v)=>records.set(k,v)})
  const [{id}]=await api('hosts')
  const [{name:engine}]=await api('catalogue',{id})
  assert.equal((await send(api,engine)).history.at(-1).text,'answer')
  const system=requests[0].messages[0]
  assert.equal(system.role,'system')
  assert.match(system.content,/Office/)
  assert.match(system.content,/V-Scheduler \(com\.ictrek\.v-scheduler\)/)
  assert.match(system.content,/1\.4\.0/)
  assert.doesNotMatch(system.content,/com\.ictrek\.gone/)
  assert.equal(requests[0].messages.at(-1).content,'Hello')
})

test('a silent host never blocks the conversation',async()=>{
  const {accounts,requests}=hostFixture(()=>new Response('',{status:500}))
  const records=new Map()
  const api=linked({accounts,allowed:()=>true,notify:()=>{},load:k=>records.get(k),save:(k,v)=>records.set(k,v)})
  const [{id}]=await api('hosts')
  const [{name:engine}]=await api('catalogue',{id})
  assert.equal((await send(api,engine)).history.at(-1).text,'answer')
  assert.match(requests[0].messages[0].content,/the host did not answer/)
})

import {intent,perform} from '../desktop/butler.mjs'
test('host queries use actual pages and fixed app endpoints',async()=>{
  assert.equal(intent('这台vos上安装了什么'),'apps')
  assert.equal(intent('看一下算力节点'),'nodes')
  assert.equal(intent('删除调度任务'),undefined)
  const {reply,available}=await perform('apps',async path=>({total:2,data:[
    {app_id:path.includes('page=0')?'com.ictrek.v-office':'com.ictrek.image-studio'}]}),true)
  assert.deepEqual(available,['apps','files','jobs','outputs'])
  assert.match(reply,/image-studio/)
  assert.match((await perform('tasks',async()=>{throw Error('HTTP 403')},true)).reply,/权限/)
})
test('save requires confirmation, prevents path injection and verifies receipt',async()=>{
  let writes=0
  const save=input=>perform('save',async(path,text)=>{
    writes++
    assert.equal(path,'/api/com.ictrek.v-office/api/v1/files/QA.md?if-match-token=new')
    return {name:'QA.md',size:Buffer.byteLength(text)}
  },false,input)
  const input={name:'QA.md',text:'测试'}
  assert.ok((await save(input)).failed)
  assert.ok((await save({...input,name:'../QA.md',confirmed:true})).failed)
  assert.ok((await save({...input,confirmed:true})).created)
  assert.equal(writes,1)
})
test('normal chat is not hijacked and removed accounts cannot write',async()=>{
  for(const text of ['我安装了 Python 但报错','怎么生成任务','What does installed mean?'])assert.equal(intent(text),undefined)
  let hosts=[{id:1,origin:'https://test.invalid',username:'a'}],sent=false
  const api=linked({allowed:()=>true,accounts:()=>({loadHosts:async()=>hosts,platformToken:async()=>{hosts=[];return 'example'},hostSession:()=>{sent=true}})})
  const [{id}]=await api('hosts')
  const result=await api('hostAction',{id,action:'save',input:{name:'test.md',text:'test',confirmed:true}})
  assert.equal(result.failed,true)
  assert.equal(sent,false)
})
