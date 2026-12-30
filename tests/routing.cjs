const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
;(async()=>{
 const provider='https://test-provider.invalid'
 const fetchActual=global.fetch
 const calls=[]
 Object.assign(process.env,{PORT:'0',BIND_ADDRESS:'127.0.0.1',VIVIBOT_DATABASE:':memory:',VIVIBOT_ORIGINS:provider,VOS_OIDC_USERINFO_URL:'https://vos.invalid/me'})
 global.fetch=async(url,opts)=>{
  if(url==='https://vos.invalid/me')return Response.json({data:{sub:opts.headers.Authorization.slice(7)}})
  if(url==='https://token.ictrek.com/v1/models'){
    assert.equal(opts.headers.Authorization,'Bearer sample')
    return Response.json({data:[{id:'vos:mock/chat',protocols:['openai.chat'],status:'active'}]})
  }
  if(url==='https://token.ictrek.com/v1/chat/completions'){
    assert.equal(opts.headers.Authorization,'Bearer sample')
    assert.equal(JSON.parse(opts.body).model,'vos:mock/chat')
    return Response.json({choices:[{message:{content:'Mesh reply'}}]})
  }
  assert.ok(url.startsWith(provider+'/'))
  assert.equal(opts.headers.Authorization,'Bearer example')
  assert.equal(opts.redirect,'error')
  calls.push(url)
  if(url.endsWith('/messages')){
    assert.equal(JSON.parse(opts.body).botId,'helper')
    return Response.json({queued:true})
  }
  if(url.includes('?after=')&&url.endsWith('&botId=helper'))return Response.json({messages:[{role:'bot',status:'completed',text:'OpenBot reply'}]})
  throw Error('unexpected')
 }
 const {server}=await import('../server/main.ts')
 if(!server.listening)await once(server,'listening')
 const origin='http://127.0.0.1:'+server.address().port
 const root=origin+'/app/com.ictrek.vivibot/'
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']})
 try {
  const errors=[]
  const page=await browser.newPage({locale:'zh-CN'})
  page.on('pageerror',e=>errors.push(e.message))
  page.setDefaultTimeout(10000)
  await page.addInitScript(()=>{window.vos_platform={api:{v1000:{oauth2:{
   authorize:async({state})=>({state,code:'test'}),token:async()=>({access_token:'one'})
  }}}}})
  await page.goto(root)
  await page.getByText('请在右上角设置连接').waitFor()
  for(const engine of ['OpenBot']){
    await page.fill('#message','draft')
    await page.click('#settings')
    await page.fill('#org','org')
    await page.fill('#botId','helper')
    await page.fill('#target','thread')
    await page.fill('#token','example')
    await page.click('#save')
    await page.fill('#message','hello')
    await page.click('#send')
    await page.getByText(engine+' reply',{exact:true}).waitFor()
  }
  page.on('dialog',d=>d.accept('iOS test'))
  await page.click('#manage')
  await page.click('#pair')
  await page.locator('#issued').waitFor()
  const token=await page.inputValue('#issued')
  const request=(path,auth=token)=>fetchActual(root+'api/'+path,{headers:{Authorization:'Bearer '+auth}})
  const tasks=await (await request('tasks')).json()
  assert.equal(tasks.tasks.length,1)
  assert.equal((await (await request('tasks','two')).json()).tasks.length,0)
  const {exchange}=await import('../desktop/providers.mjs')
  for(const target of ['OpenBot']){
   const config={engine:'VOS',target,origin:'https://nas.test',token}
   const send=(state,text)=>exchange(config,state,text,()=>true,new AbortController().signal,(url,opts)=>fetchActual(url.replace('https://nas.test',origin),opts))
   let state=await send({},'from desktop')
   for(let i=0;i<25&&state.pending;i++){
    await new Promise(r=>setTimeout(r,150))
    state=await send(state)
   }
   assert.equal(state.reply,target+' reply')
  }
  await page.getByText('撤销',{exact:true}).click()
  await page.locator('#paired button').waitFor({state:'detached'})
  assert.equal((await request('tasks')).status,401)
  assert.equal(calls.length,4)
  await page.click('#done')
  await page.selectOption('#engine','Mesh')
  await page.getByText('请在右上角设置连接').waitFor()
  await page.click('#settings')
  await page.fill('#token','sample')
  await page.click('#models')
  await page.waitForFunction(()=>document.getElementById('target').value==='vos:mock/chat')
  await page.click('#save')
  await page.locator('#panel').waitFor({state:'hidden'})
  await page.fill('#message','test')
  assert.equal(await page.inputValue('#message'),'test')
  await page.click('#send')
  await page.getByText('Mesh reply',{exact:true}).waitFor().catch(async e=>{
    console.error((await (await request('tasks','one')).json()).tasks.map(t=>[t.engine,t.status]),errors, await page.textContent('#status'), await page.textContent('#thread'), await page.inputValue('#engine'))
    throw e
  })
  await page.click('#settings')
  assert.equal(await page.inputValue('#token'),'')
  await page.click('#models')
  await page.getByText('可用对话模型数：1').waitFor()
  assert.deepEqual(errors,[])
  console.log('PASS Chromium VOS UI, HTTP gateway, device authorization, OpenBot via desktop, isolation and revocation')
 } finally {await browser.close();server.close()}
})().catch(e=>{console.error(e.message);process.exitCode=1})
