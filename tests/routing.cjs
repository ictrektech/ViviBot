const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
const {once}=require('node:events')
const {randomUUID}=require('node:crypto')
;(async()=>{
 const provider='https://test-provider.invalid'
 const fetchActual=global.fetch
 const calls=[]
 let pinned=false,decided=false
 Object.assign(process.env,{PORT:'0',BIND_ADDRESS:'127.0.0.1',VIVIBOT_DATABASE:':memory:',VIVIBOT_ORIGINS:provider,VOS_OIDC_USERINFO_URL:'https://vos.invalid/me'})
 global.fetch=async(url,opts)=>{
  if(url.startsWith('https://api.github.com/user/repos')){
    assert.equal(opts.headers.Authorization,'Bearer sample')
    return Response.json([{full_name:'demo/project'}])
  }
  if(url.startsWith('https://vos.invalid/v1000/vivi/connections'))return new Response(null,{status:404})
  if(url==='https://vos.invalid/me')return Response.json({data:{sub:opts.headers.Authorization.slice(7)}})
  if(url.startsWith('https://vos.invalid/v1000/app/list'))return Response.json({data:{total:1,data:[
    {app_id:'com.ictrek.v-scheduler',name:'V-Scheduler',version:'1.4.0',state:'installed'}]}})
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
  if(url.endsWith('/org/people/me/connections'))return Response.json({connections:[{appId:'mail',revoked:false}]})
  if(url.endsWith('/org/apps'))return Response.json({apps:[{id:'mail',title:'Gmail'},{id:'notes',title:'Notion'}]})
  if(url.endsWith('/org/bots'))return Response.json({bots:[{id:'helper',name:'Helper',pinned}]})
  if(url.endsWith('/org/bots/helper/pin')){pinned=true;return Response.json({})}
  if(url.endsWith('/org/artifacts'))return Response.json({artifacts:[{id:'file',title:'Brief',kind:'document'}]})
  if(url.endsWith('/org/artifacts/file/content'))return Response.json({artifactId:'file',content:{markdown:'<b>plain text</b>'}})
  if(url.endsWith('/org/people/me/approvals'))return Response.json({approvals:decided?[]:[{id:'request',status:'pending',action:{toolRef:'calendar'},allowedDecisions:['deny']}]})
  if(url.endsWith('/org/people/me/approvals/request/decide')){
    assert.equal(JSON.parse(opts.body).decision,'deny')
    decided=true;return Response.json({id:'request',decision:'deny'})
  }
  if(url.endsWith('/org/computers/helper'))return Response.json({botId:'helper',state:'ready',secret:'discard'})
  if(url.endsWith('/org/conversations'))return Response.json({conversations:[{name:'Work',id:'thread',botIds:['helper'],pinned:true}]})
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
  await page.addInitScript(()=>{window.vos_platform={getState:async()=>({locale:'zh-CN'}),broadcast:{on:(event,fn)=>{if(event==='locale-change')window.lang=fn}},api:{v1000:{oauth2:{
   authorize:async({state})=>({state,code:'test'}),token:async()=>({access_token:'one'})
  }}}}})
  await page.addInitScript(()=>{
    window.vosPlatform={getState:async()=>({user:{sub:'one'}}),apps:{
      list:async()=>[{appId:'com.ictrek.openchamber',pages:[{pageId:'openchamber',iframeSrc:'/app/com.ictrek.openchamber/'}]}],
      attachIframe:()=>Object.assign(()=>{},{status:'attached'})
    }}
  })
  let firstDocument=true
  let taskPrompt
  let started=false,projects=[],mkdir=0,ws,early=false
  await page.routeWebSocket('**/api/global/event/ws',socket=>{ws=socket})
  page.once('dialog',async d=>{if(d.type()==='confirm'&&d.message().includes('ViviBot'))await d.accept();else await d.dismiss()})
  await page.route('**/app/com.ictrek.openchamber/**',async route=>{
    const req=route.request(),url=req.url()
    assert.ok(!req.headers().authorization)
    if(url.endsWith('openchamber/')&&firstDocument){
      firstDocument=false
      return route.fulfill({contentType:'text/html',body:'<script>window.openchamberVosReady=new Promise(()=>{});window.__OPENCHAMBER_API_BASE_URL__=location.origin+"/app/com.ictrek.openchamber/runtime/stale";setTimeout(()=>location.reload(),600)</script>'})
    }
    assert.ok(!url.includes('/runtime/stale/'))
    if(url.endsWith('openchamber/'))return route.fulfill({contentType:'text/html',body:'<script>window.openchamberVosReady=Promise.resolve();window.__OPENCHAMBER_API_BASE_URL__=location.origin+"/app/com.ictrek.openchamber/runtime/one"</script>'})
    if(url.endsWith('/fs/mkdir')){
      assert.deepEqual(req.postDataJSON(),{path:'/authorized/chats/ViviBot'})
      mkdir++
      return route.fulfill({json:{success:true,path:'/authorized/chats/ViviBot'}})
    }
    if(url.endsWith('/config/settings')&&req.method()==='PUT'){
      projects=req.postDataJSON().projects
      assert.equal(projects[0].path,'/authorized/chats/ViviBot')
    }
    const legacy={id:'ses_legacy',title:'ViviBot · legacy question',model:{id:'example',providerID:'local'},location:{directory:'/authorized/chats/ViviBot'}}
    const data={
     'session?limit=500':[legacy],'session/ses_legacy':legacy,
     'session/ses_legacy/message?limit=200&order=desc':[{type:'assistant',content:[{type:'text',text:'legacy answer'}]},{type:'user',text:'legacy question'}],
     'plugin':[], 'config/settings':{projects},'fs/home':{home:'/home/user',chatsRoot:'/authorized/chats'},
     'model?types=chat':[{providerID:'local',modelID:'example'}],
     'openchamber/sessions':{sessionId:'ses_one'},'session/ses_one':{model:{id:'example',providerID:'local'}},
     'session/ses_one/message?limit=200&order=desc':started?[{type:'idle'},{type:'assistant',content:[{type:'text',text:'Agent OK'}]},{type:'user',text:'hello',id:'u'}]:[],
     'session/ses_one/prompt':{}
    }
    if(taskPrompt&&url.endsWith('/message?limit=200&order=desc')){
      return route.fulfill({json:{data:[{type:'idle'},{type:'assistant',content:[{type:'text',text:'Analysis OK'}]},{type:'user',text:taskPrompt,id:'task-user'}]}})
    }
    if(url.endsWith('/prompt')){
      if(req.postDataJSON().text?.startsWith('The user attached this exact VOS task.')){
        taskPrompt=req.postDataJSON().text
        return route.fulfill({status:204})
      }
      if(req.postDataJSON().files){
        assert.deepEqual(req.postDataJSON().files,[{name:'example.pdf',uri:'data:application/pdf;base64,YWJj'}])
        started=true
        return route.fulfill({status:204})
      }
      const delta=(sessionID,delta)=>ws.send(JSON.stringify({type:'event',payload:{type:'session.text.delta',data:{sessionID,delta}}}))
      delta('ses_other','WRONG')
      delta('ses_one','**Partial**')
      await page.locator('article.markdown strong').waitFor({timeout:4000})
      assert.equal(await page.locator('article.markdown').innerText(),'Partial')
      early=started=true
    }
    if(url.endsWith('/sessions'))assert.equal(req.postDataJSON().projectId,projects[0].id)
    return route.fulfill({json:{data:data[url.split('/api/')[1]]}})
  })
  await page.route('**/api/com.ictrek.v-scheduler/**',async route=>{
    const req=route.request()
    assert.equal(req.headers().authorization,'Bearer one')
    if(req.url().endsWith('/tasks/qa-reference'))return route.fulfill({json:{data:{task_id:'qa-reference',app_id:'com.example.image',status:'succeeded'}}})
    if(req.url().endsWith('/nodes'))return route.fulfill({json:{data:[{id:'QA-node',health_state:'ready'}]}})
    if(req.url().endsWith('/models'))return route.fulfill({json:{models:['org/chat','org/ocr'].map(qualified=>({qualified,kind:'chat',endpoints:['chat_completions']}))}})
    assert.equal(req.postDataJSON().stream,true)
    assert.equal(req.postDataJSON().model,'org/chat')
    const messages=req.postDataJSON().messages
    assert.equal(messages.length,2)
    assert.equal(messages[0].role,'system')
    assert.match(messages[0].content,/com\.ictrek\.v-scheduler/)
    assert.equal(messages[1].role,'user')
    assert.equal(messages[1].content,'hello')
    return route.fulfill({contentType:'text/event-stream',body:['**Scheduler',' OK**'].map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\r\n\r\n').join('')+'data: [DONE]\n\n'})
  })
  await page.route('**/v1000/app/list?*',r=>r.fulfill({json:{data:{total:1,data:[{app_id:'com.ictrek.v-scheduler',state:'installed'}]}}}))
  await page.goto(root)
  for(const [name,reply] of [['OpenChamber','Agent OK'],['V-Scheduler','Scheduler OK']]){
    if(name==='V-Scheduler')await page.selectOption('#engine',name)
    await page.selectOption('#model','0')
    assert.equal(await page.locator('#model option').count(),2)
    await page.click('#hostActions')
    await page.locator('.vos-actions nav button').nth(1).click()
    await page.locator('.vos-actions pre').filter({hasText:'QA-node'}).waitFor()
    await page.keyboard.press('Escape')
    if(name==='OpenChamber'){
      assert.equal(mkdir,1)
      await page.click('#connectors')
      await page.locator('#apps button').first().waitFor()
      assert.match(await page.locator('#catalog').innerText(),/直连无需登录 OpenBot/)
      assert.equal(await page.locator('#apps select option').count(),11)
      const direct=page.locator('#apps')
      await direct.getByLabel('本机直连').selectOption('github')
      await direct.getByLabel('本机直连').locator('xpath=following-sibling::button[1]').click()
      await direct.locator('.add-app input').first().fill('Demo')
      await direct.locator('input[type=password]').fill('sample')
      await direct.locator('.add-app button').first().click()
      await direct.getByText('GitHub · Demo').waitFor()
      await direct.getByText('预览',{exact:true}).click()
      await direct.getByText('demo/project').waitFor()
      assert.equal(await direct.getByText('Mail ↗').count(),0)
      if(process.env.VIVI_PUBLIC_MCP){
        await direct.getByLabel('本机直连').selectOption('mcp')
        await direct.getByLabel('本机直连').locator('xpath=following-sibling::button[1]').click()
        await direct.getByLabel('MCP URL').fill('https://learn.microsoft.com/api/mcp')
        await direct.locator('.add-app input[type=text],.add-app input:not([type])').first().fill('Learn')
        page.once('dialog',d=>d.accept())
        await direct.locator('.add-app button').first().click()
        const learn=direct.locator('section').filter({hasText:'MCP · HTTPS · Learn'}).last()
        await learn.getByText('预览',{exact:true}).click({timeout:45000})
        await learn.locator('select').selectOption({label:'microsoft_docs_search'},{timeout:45000})
        await learn.locator('textarea').fill('{"query":"Azure Functions"}')
        page.once('dialog',d=>d.accept())
        await learn.getByText('运行工具',{exact:true}).click()
        await learn.locator('pre').last().filter({hasText:'Azure'}).waitFor({timeout:45000})
        console.log('PASS VOS UI to public Microsoft Learn MCP without OpenBot')
        await page.screenshot({path:process.env.VIVI_PUBLIC_MCP})
      }
      await page.locator('#apps input[type=search]').first().fill('Outlook')
      assert.equal(await page.locator('#apps').getByText('Gmail',{exact:true}).first().isVisible(),false)
      await page.click('#closeApps')
      await page.fill('#message','draft')
      for(const [locale,label] of [['ja','モデル'],['fr','Modèle'],['ko','모델'],['ru','Модель'],['zh-TW','模型'],['en','Model'],['zh-CN','模型']]){
        await page.evaluate(locale=>window.lang({locale}),locale)
        assert.equal(await page.textContent('#modelLabel'),label)
        assert.equal(await page.inputValue('#message'),'draft')
        assert.equal(await page.inputValue('#model'),'0')
      }
    }
    await page.fill('#message','hello')
    await page.click('#send')
    await page.getByText(reply).waitFor()
    if(name==='OpenChamber')assert.equal(early,true)
    if(name==='V-Scheduler')assert.equal(await page.locator('#thread strong').innerText(),'Scheduler OK')
    await page.locator('#workspace nav button').first().waitFor({timeout:5000})
    await page.setViewportSize({width:1280,height:780})
    const rail=page.locator('#workspace nav button')
    await rail.nth(3).click()
    assert.equal(await page.inputValue('#engine'),name)
    assert.equal(await page.locator('dialog[open]').count(),0)
    await page.locator('#workspace .vivi-list button').last().click()
    await page.locator('#panel').waitFor()
    assert.equal(await page.inputValue('#engine'),name)
    await page.click('#cancel')
    await page.getByText(reply).waitFor()
    await rail.first().click()
    await page.locator('.vivi-list button').first().click()
    assert.equal(await page.locator('#thread article').count(),0)
    await page.locator('.vivi-list button').filter({hasText:'hello'}).click()
    await page.getByText(reply).waitFor()
    await page.setViewportSize({width:375,height:710})
    assert.equal(await page.evaluate(()=>document.body.scrollWidth<=innerWidth),true)
    await page.setViewportSize({width:1280,height:780})
  }
  console.log('PASS OpenChamber project + prompt, Scheduler qualified model + isolated history')
  await page.reload()
  await page.locator('#model option').nth(1).waitFor({state:'attached'})
  await page.locator('#workspace .vivi-list button').filter({hasText:'hello'}).first().click()
  await page.getByText('Agent OK').waitFor()
  assert.equal(await page.inputValue('#model'),'0')
  console.log('PASS OpenChamber history restored after a reload without replaying the prompt')
  const noModels='**/model?types=chat'
  await page.route(noModels,r=>r.fulfill({json:[]}))
  await page.reload()
  await page.locator('#workspace .vivi-list button').filter({hasText:'hello'}).first().click()
  await page.getByText('Agent OK').waitFor()
  assert.equal(await page.locator('#send').isDisabled(),true)
  assert.equal(await page.inputValue('#model'),'')
  await page.unroute(noModels)
  await page.reload()
  await page.locator('#model option').nth(1).waitFor({state:'attached'})
  console.log('PASS saved chats remain readable with no available model')
  await page.locator('.vivi-list button').filter({hasText:'legacy question'}).click()
  await page.getByText('legacy answer').waitFor()
  await page.fill('#message','这台vos上安装了什么')
  await page.click('#send')
  await page.locator('#thread article').nth(3).waitFor()
  await page.waitForFunction(()=>!document.querySelector('#engine').disabled)
  await page.reload()
  await page.locator('.vivi-list button').filter({hasText:'这台vos上安装了什么'}).click()
  await page.getByText('legacy answer').waitFor()
  assert.equal(await page.locator('#thread article').count(),4)
  console.log('PASS legacy transcript survives a host action and reload')
  started=false
  await page.evaluate(root=>{
    const f=document.createElement('iframe')
    f.style='position:fixed;top:0;left:0;width:430px;height:720px;z-index:99'
    f.dataset.vaiWorkspace='1'
    f.addEventListener('vai:bot-ready',()=>f.dispatchEvent(new CustomEvent('vai:bot-open',{
      detail:{text:'hello',model:'',files:[new File(['abc'],'example.pdf',{type:'application/pdf'})]},cancelable:true
    })))
    f.addEventListener('vai:bot-answer',e=>window.answer=e.detail)
    f.src=root;document.body.append(f)
  },root)
  const embedded=page.frameLocator('iframe[data-vai-workspace]')
  await embedded.getByText('example.pdf ×').waitFor()
  assert.equal(await embedded.locator('#message').inputValue(),'hello')
  assert.equal(started,false)
  await embedded.locator('#model').selectOption('0')
  await embedded.locator('#send').click()
  await embedded.locator('.return-answer').click()
  assert.equal(await page.evaluate(()=>window.answer),'Agent OK')
  assert.equal(await embedded.locator('.attachments button').count(),0)
  await page.locator('iframe[data-vai-workspace]').evaluate(f=>f.dispatchEvent(new CustomEvent('vai:bot-open',{
    detail:{text:'',model:'',task:{type:'vs',id:'qa-reference',source:'V-Scheduler',title:'Sample'}},cancelable:true
  })))
  await embedded.locator('.attachments button').filter({hasText:'Sample'}).waitFor()
  assert.equal(await embedded.locator('#message').inputValue(),'')
  await embedded.locator('#message').fill('这是啥')
  await embedded.locator('#send').click()
  await embedded.locator('#thread article:not(.user)').filter({hasText:'qa-reference'}).waitFor()
  await embedded.locator('.attachments button').filter({hasText:'继续引用'}).waitFor()
  await page.evaluate(()=>window.viviWorkspace.open())
  await page.evaluate(()=>window.dispatchEvent(new Event('focus')))
  await page.waitForFunction(()=>window.viviWorkspace.rows().some(x=>x.title.includes('qa-reference')))
  await page.evaluate(()=>window.viviWorkspace.open(window.viviWorkspace.rows().find(x=>x.title.includes('qa-reference')).id))
  await page.locator('#thread article:not(.user)').filter({hasText:'qa-reference'}).waitFor()
  await embedded.locator('#message').fill('未发送的草稿')
  await page.locator('.attachments button').filter({hasText:'继续引用'}).waitFor()
  await page.locator('#message').fill('结果呢？')
  await page.locator('#send').click()
  await page.locator('#thread article:not(.user)').filter({hasText:'qa-reference'}).nth(1).waitFor()
  await embedded.locator('#thread article:not(.user)').filter({hasText:'qa-reference'}).nth(1).waitFor({timeout:6000})
  assert.equal(await embedded.locator('#message').inputValue(),'未发送的草稿')
  for(const question of ['这是啥？请核对任务和输出文件。','Check the task and its output files.']){
    const replies=page.locator('#thread article:not(.user)')
    const count=await replies.count()
    await page.locator('#message').fill(question)
    await page.locator('#send').click()
    await replies.nth(count).filter({hasText:'qa-reference'}).waitFor()
    assert.match(await replies.nth(count).innerText(),/succeeded/)
  }
  assert.equal(taskPrompt,undefined)
  await page.locator('#message').fill('查看任务状态，并分析耗时原因')
  await page.locator('#send').click()
  const analysis=page.locator('#thread article:not(.user)').last()
  await analysis.filter({hasText:'Analysis OK'}).waitFor({timeout:10000})
  assert.match(await analysis.innerText(),/qa-reference/)
  assert.match(taskPrompt,/分析耗时原因/)
  taskPrompt=undefined
  await page.locator('.attachments button').click()
  assert.equal(await page.locator('.attachments button').count(),0)
  console.log('PASS open VAI sidebar follows the standalone reply without reloading')
  console.log('PASS task chip → exact lookup → standalone chat history → follow-up')
  await page.locator('iframe[data-vai-workspace]').evaluate(f=>f.dispatchEvent(new CustomEvent('vai:bot-section',{detail:'apps'})))
  await embedded.locator('.bot-directory').waitFor()
  await page.locator('iframe[data-vai-workspace]').evaluate(f=>f.remove())
  console.log('PASS VAI dock, attachment consent, OpenChamber payload, return answer and app panel')
  await page.selectOption('#engine','OpenBot')
  await page.getByText('请在右上角设置连接').waitFor()
  for(const engine of ['OpenBot']){
    await page.fill('#message','draft')
    await page.click('#settings')
    await page.fill('#org','org')
    await page.fill('#token','example')
    await page.click('#loadChats')
    await page.fill('#findChat','work')
    await page.selectOption('#chatList','thread')
    assert.equal(await page.inputValue('#botId'),'helper')
    assert.equal(await page.inputValue('#target'),'thread')
    await page.click('#save')
    await page.fill('#message','hello')
    await page.click('#send')
    await page.getByText(engine+' reply',{exact:true}).waitFor()
  }
  await page.locator('#workspace nav button').nth(2).click()
  const pane=page.locator('#workspace .bot-directory')
  await pane.locator('section:not(.starter-card) strong').filter({hasText:'Gmail'}).waitFor()
  await pane.locator('input[type=search]').first().fill('mail')
  assert.equal(await pane.locator('section:visible').filter({hasText:'Gmail'}).count(),2)
  await pane.locator('[data-section=bots]').click()
  await pane.locator('section button').click()
  await pane.getByText('取消置顶').waitFor()
  await pane.locator('[data-section=approvals]').click()
  await pane.getByText('calendar').waitFor()
  assert.equal(await pane.locator('section button').count(),1)
  page.once('dialog',d=>d.dismiss())
  await pane.locator('section button').click()
  assert.equal(decided,false)
  page.once('dialog',d=>d.accept())
  await pane.locator('section button').click()
  await pane.getByText('暂无内容').waitFor()
  assert.ok(decided)
  await pane.locator('[data-section=artifacts]').click()
  await pane.locator('section button').click()
  await pane.getByText('<b>plain text</b>').waitFor()
  assert.equal(await pane.locator('pre b').count(),0)
  console.log('PASS inline apps, bot pin, cancel then deny approval and inert artifact preview')
  page.on('dialog',d=>d.accept('iOS test'))
  await page.click('#manage')
  await page.click('#pair')
  await page.locator('#issued').waitFor()
  const token=await page.inputValue('#issued')
  const request=(path,auth=token)=>fetchActual(root+'api/'+path,{headers:{Authorization:'Bearer '+auth}})
  assert.equal((await request('computer')).status,403)
  assert.deepEqual(await (await request('computer','one')).json(),{state:'ready'})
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
  assert.equal(await page.locator('#engine option[value=Mesh],#engine option[value=Zen]').count(),0)
  await page.selectOption('#engine','chat')
  await page.fill('#message','mesh draft')
  await page.selectOption('#provider','Zen')
  assert.equal(await page.inputValue('#message'),'')
  await page.getByText('请在右上角设置连接').waitFor()
  await page.click('#settings')
  assert.equal(await page.textContent('#name'),'OpenCode Zen')
  await page.keyboard.press('Escape')
  await page.selectOption('#provider','Mesh')
  assert.equal(await page.inputValue('#message'),'mesh draft')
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
})().catch(e=>{console.error(e.stack);process.exitCode=1})
