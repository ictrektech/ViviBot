'use strict'
// Local routes use the signed-in VOS page only. Paired devices never receive VOS credentials.
const localChat=(()=>{
  let live
  const active=name=>['V-Scheduler','OpenChamber'].includes(name)
  const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
  function close(){
    document.querySelector('dialog.vos-actions')?.close()
    const old=live
    live=null
    $('hostActions').hidden=true
    old?.controller.abort()
    old?.detach?.()
    old?.frame?.remove()
    $('local').hidden=$('project').hidden=true
    $('settings').disabled=false
    $('settings').ariaLabel=t('Settings','设置')
    $('status').textContent=''
  }
  function change(){
    if(!live?.models)return
    live.current=null
    live.messages=[]
    live.session=null
    $('thread').replaceChildren(ui.welcome())
    $('send').disabled=!$('model').value
    $('status').textContent=live.agent?t('OpenChamber tools and permissions apply.','使用 OpenChamber 的工具和权限。'):t('Host apps · V-Scheduler','主机应用 · V-Scheduler')
  }
  function bubble(text,mine=false){
    const item=document.createElement('article')
    if(mine)item.className='user'
    if(!mine&&window.viviMarkdown)window.viviMarkdown(item,text)
    else item.textContent=text
    $('welcome')?.remove()
    $('thread').append(item)
    $('thread').scrollTop=$('thread').scrollHeight
    return item
  }
  async function chamber(a){
    const appId='com.ictrek.openchamber',pageId='openchamber'
    let host=window
    while(!host.vosPlatform?.apps&&host!==host.parent)host=host.parent
    // VAI Space mounts VOS consent in its own same-origin system layout.
    // Use that layout only for our mounted page and the same signed-in user.
    const outer=host.vosPlatform
    if(host!==window&&host.location.hash.startsWith('#/space/com.ictrek.vai.workspace')){
      const bridge=host.document.querySelector('dialog.auth-host > iframe')?.contentWindow
      if(bridge?.location.origin===location.origin&&/^#\/app\/(app-drawer\/)?com\.ictrek\.vai-space\/workspace(?:[?#]|$)/.test(bridge.location.hash)&&bridge.vosPlatform?.apps){
        const sub=(await outer.getState()).user?.sub
        if(!sub||sub!==(await bridge.vosPlatform.getState()).user?.sub)throw Error('401')
        host=bridge
      }
    }
    const platform=host.vosPlatform
    const subject=(await platform.getState()).user?.sub
    if(!subject)throw Error('401')
    const apps=platform.apps
    const page=(await apps.list()).find(app=>app.appId===appId)?.pages.find(p=>p.pageId===pageId)
    if(!page)throw Error('missing')
    const entry=new URL(page.iframeSrc,location.origin)
    if(entry.origin!==location.origin||entry.pathname!=='/app/'+appId+'/'||live!==a)throw Error()
    const frame=a.frame=document.createElement('iframe')
    frame.hidden=true
    frame.src=entry.href
    document.body.append(frame)
    a.detach=apps.attachIframe(frame,{appId,pageId})
    if(!['attached','already-attached'].includes(a.detach?.status))throw Error()
    const runtime=()=>frame.contentWindow?.__OPENCHAMBER_API_BASE_URL__
    // A stale VOS cookie makes the bridge reload and leave its old sign-in
    // promise pending. Follow the new document without reusing its predecessor's URL.
    const deadline=Date.now()+90000
    let base
    while(live===a&&Date.now()<deadline){
      const doc=frame.contentDocument
      const ready=frame.contentWindow?.openchamberVosReady
      if(!ready||!runtime()){await pause(200);continue}
      let done=false,failure=false
      Promise.resolve(ready).then(()=>{done=true},()=>{failure=true})
      const same=()=>live===a&&frame.contentDocument===doc&&frame.contentWindow?.openchamberVosReady===ready
      while(!done&&!failure&&same()&&Date.now()<deadline)await pause(100)
      if(!same())continue
      if(failure)throw Error('401')
      if(done&&runtime()){base=new URL(runtime());break}
    }
    if(!base)throw Error('timeout')
    if(base.origin!==location.origin||!/^\/app\/com\.ictrek\.openchamber\/runtime\/[\w-]+$/.test(base.pathname)||base.search||base.hash)throw Error()
    a.events=base.href.replace(/^http/,"ws")+"/api/global/event/ws"
    a.call=async(path,body)=>{
      if((await platform.getState()).user?.sub!==subject||live!==a||runtime()!==base.href)throw Error('401')
      return request(a,base.href+'/api/'+path,body)
    }
    a.call('plugin').catch(()=>{})
    const settings=await a.call('config/settings')
    a.projects=(settings.projects||[]).filter(p=>p.id&&p.path)
    if(!a.projects.length){
      if(live!==a||!confirm(t('Create a ViviBot workspace in OpenChamber?', '在 OpenChamber 创建 ViviBot 工作区？')))throw Error('project')
      const {chatsRoot}=await a.call('fs/home')
      if(typeof chatsRoot!=='string'||!chatsRoot.startsWith('/')||chatsRoot==='/'||chatsRoot.split('/').includes('..'))throw Error('project')
      const path=chatsRoot.replace(/\/$/,'')+'/ViviBot'
      const dir=await a.call('fs/mkdir',{path})
      if(!dir.success||dir.path!==path)throw Error('project')
      const latest=await a.call('config/settings')
      if(!latest.projects?.some(p=>p.path===path)){
        const id='path_'+btoa(String.fromCharCode(...new TextEncoder().encode(path))).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'')
        const entry={id,path,label:'ViviBot',addedAt:Date.now(),lastOpenedAt:Date.now()}
        await a.call('config/settings',{projects:[...(latest.projects||[]),entry],projectAdditions:{[id]:latest.projectMembershipRevision||0}})
      }
      a.projects=(await a.call('config/settings')).projects?.filter(p=>p.path===path)
      if(!a.projects?.length)throw Error('project')
    }
    for(let i=0;i<12&&live===a;i++){
      const rows=await a.call('model?types=chat')
      a.models=rows.filter(m=>m.enabled!==false&&m.status!=='deprecated'&&m.providerID&&m.modelID)
      if(a.models.length)break
      await pause(500)
    }
  }
  async function request(a,url,body,progress){
    const headers=a.agent?{}:{Authorization:'Bearer '+a.token}
    if(body)headers['Content-Type']='application/json'
    const r=await fetch(url,{headers,method:body?(a.agent&&url.endsWith('/config/settings')?'PUT':'POST'):'GET',body:body&&JSON.stringify(body),
      credentials:a.agent?'same-origin':'omit',redirect:'error',cache:'no-store',
      signal:AbortSignal.any([a.controller.signal,AbortSignal.timeout(body?120000:30000)])})
    if(!r.ok||live!==a)throw Error(String(r.status))
    if(r.status===204)return
    if(progress&&r.headers.get('content-type')?.includes('text/event-stream')){
      let pending='',reply='',finished=false
      const reader=r.body.pipeThrough(new TextDecoderStream()).getReader()
      try{
        while(true){
          const {value,done}=await reader.read()
          if(live!==a)throw Error('closed')
          pending+=value||''
          const frames=pending.split(/\r?\n\r?\n/)
          pending=done?'':frames.pop()
          for(const frame of frames){
            const data=frame.split(/\r?\n/).filter(line=>line.startsWith('data:')).map(line=>line.slice(5).trimStart()).join('\n')
            if(!data)continue
            if(data.trim()==='[DONE]')return reply
            const chunk=JSON.parse(data)
            if(chunk.error)throw Error('stream')
            const choice=chunk.choices?.[0]
            if(typeof choice?.delta?.content==='string'){
              reply+=choice.delta.content
              progress(reply)
            }
            if(choice?.finish_reason)finished=true
          }
          if(done){if(finished)return reply;throw Error('interrupted')}
        }
      }finally{await reader.cancel().catch(()=>{})}
    }
    const result=await r.json()
    return result.data??result
  }
  async function connect(name,token){
    close()
    $('thread').replaceChildren()
    const a=live={agent:name==='OpenChamber',controller:new AbortController(),messages:[],chats:[]}
    $('send').disabled=true
    $('settings').ariaLabel=$('reload').ariaLabel=t('Reconnect and start a new chat','重新连接并开始新对话')
    $('status').textContent=t('Connecting… Check VOS authorization.','连接中，请留意 VOS 授权提示。')
    $('local').hidden=false
    $('project').hidden=true
    $('model').disabled=true
    $('model').replaceChildren(new Option(t('Loading…','加载中…'),''))
    $('thread').append(ui.welcome())
    $('project').replaceChildren()
    try{
      if(!token||token.startsWith('vb_'))throw Error('401')
      a.token=token
      $('hostActions').hidden=false
      $('hostActions').textContent=t('Host apps','主机应用')
      $('hostActions').onclick=async()=>{
        const mod=await butlerModule()
        if(live===a)await mod.actionPanel({label:location.host,zh:t('en','zh')==='zh',valid:()=>live===a,
          draft:$('message').value,call:(action,input)=>invoke(a,action,t('en','zh')==='zh',input)})
      }
      if(a.agent)await chamber(a)
      else{
        a.token=token
        a.call=(path,body,progress)=>request(a,'/api/com.ictrek.v-scheduler/'+path,body,progress)
        const {models}=await a.call('api/v1/models')
        a.models=models.filter(m=>m.qualified&&!/ocr/i.test(m.qualified)&&!m.endpoints?.includes('ocr')&&m.kind==='chat'&&m.endpoints?.includes('chat_completions'))
      }
      if(live!==a)return
      if(!a.models.length)throw Error('empty')
      $('project').hidden=!a.agent
      for(const p of a.projects||[])$('project').add(new Option(p.label||p.path,p.id))
      $('model').disabled=false
      $('model').replaceChildren(new Option(t('Choose model','选择模型'),''))
      a.models.forEach((m,i)=>$('model').add(new Option(a.agent?m.providerID+' / '+m.modelID:m.qualified,String(i))))
      $('local').hidden=false
      change()
    }catch(e){
      if(live!==a)return
      // Model discovery can fail even while the user's VOS apps are reachable.
      if(a.token){
        a.detach?.()
        a.frame?.remove()
        a.detach=null
        a.frame=null
      }else close()
      $('local').hidden=false
      $('project').hidden=true
      $('model').replaceChildren(new Option(t('Connection failed','连接失败'),''))
      const card=document.createElement('div')
      card.className='empty'
      const title=document.createElement('strong')
      title.textContent=name+' · '+t('Connection failed','连接失败')
      card.append(title)
      for(const label of [ui.say('retry'),name==='OpenChamber'?'V-Scheduler':'OpenChamber']){
        const b=document.createElement('button')
        b.textContent=label
        b.onclick=()=>{if(b===title.nextSibling)$('reload').click();else{$('engine').value=label;$('engine').onchange()}}
        card.append(b)
      }
      $('thread').replaceChildren(card)
      $('status').textContent=e.message==='401'?t('Reopen from VOS to sign in','请从 VOS 重新打开并授权'):
        e.message==='project'?t('Create a project in OpenChamber, then reconnect.','请先在 OpenChamber 创建项目，再重新连接。'):
        e.message==='empty'?t('No chat models available','暂无可用对话模型'):name+t(' unavailable. Check installation and VOS permissions, then reconnect.',' 无法连接，请检查安装和 VOS 授权后重新连接。')
    }
  }
  // The butler answers from observed host facts. The shared module is the same
  // one the desktop adapter uses, so both hosts describe a machine the same way.
  let butler
  async function butlerModule(){ return butler??=import('./butler.mjs') }
  async function butlerContext(a,m){
    const mod=await butlerModule()
    if(!a.facts||a.facts.until<Date.now()){
      let facts
      try{
        const result=await request(a,'/app/com.ictrek.vivibot/api/host/apps')
        facts={host:{name:'This VOS host',origin:location.origin,username:result&&result.user||''},apps:result&&Array.isArray(result.apps)?result.apps:[]}
      }catch(error){
        facts={host:{name:'This VOS host',origin:location.origin},
          unreachable:error&&error.message==='403'?'this account may not read the host':'the host did not answer'}
      }
      a.facts={until:Date.now()+(facts.unreachable?15000:60000),facts}
    }
    return mod.butlerContext({...a.facts.facts,models:[m&&m.qualified].filter(Boolean)})
  }
  async function invoke(a,action,zh,input){
    const mod=await butlerModule()
    return mod.perform(action,async(path,content)=>{
      if(live!==a||a.controller.signal.aborted)throw Error('401')
      const r=await fetch(path,{credentials:'omit',redirect:'error',cache:'no-store',
        signal:AbortSignal.any([a.controller.signal,AbortSignal.timeout(18000)]),
        headers:{Authorization:'Bearer '+a.token,'Content-Type':'application/octet-stream'},
        method:content===undefined?'GET':'PUT',body:content})
      if(!r.ok||live!==a)throw Error(String(r.status))
      const data=await r.json()
      if(data.success===false||typeof data.code==='number'&&data.code!==0)throw Error('failed')
      return data.data??data
    },zh,input)
  }
  async function run(a,m,text,progress,files){
    if(!a.agent){
      const mod=await butlerModule()
      const messages=mod.withButler([...a.messages.filter(x=>!x.hostOnly).slice(-10),{role:'user',content:text}],await butlerContext(a,m))
      const result=await a.call('v1/chat/completions',{model:m.qualified,messages,stream:true,max_tokens:2048},progress)
      if(typeof result==='string')return result
      return result.choices[0].message.content
    }
    if(!a.session){
      const created=await a.call('openchamber/sessions',{projectId:$('project').value,title:'ViviBot · '+text.slice(0,64),providerID:m.providerID,modelID:m.modelID})
      if(!/^ses_[\w-]+$/.test(created.sessionId))throw Error()
      a.session=created.sessionId
    }
    const path='session/'+a.session
    const check=await a.call(path)
    if(check.model?.id!==m.modelID||check.model?.providerID!==m.providerID)throw Error()
    const history=()=>a.call(path+'/message?limit=200&order=desc')
    const old=new Set((await history()).map(x=>x.id))
    // The socket delivers partial text. History remains authoritative on
    // disconnect, tool use and completion. Submit the prompt exactly once.
    let socket,partial='',submitted=false
    const stop=()=>socket?.close()
    try{
      try{
        socket=new WebSocket(a.events)
        a.controller.signal.addEventListener('abort',stop,{once:true})
        socket.onmessage=({data})=>{
          if(!submitted||live!==a)return
          let frame
          try{frame=JSON.parse(data)}catch{return}
          const msg=frame.payload?.payload??frame.payload??frame
          const info=msg.data??msg.properties
          if(info?.sessionID!==a.session||typeof info.delta!=='string')return
          if(msg.type==='session.reasoning.delta'&&!partial){
            $('status').textContent=t('Thinking…','思考中…')
            return
          }
          if(msg.type!=='session.text.delta'&&!(msg.type==='message.part.delta'&&info.field==='text'&&info.partID?.includes(':text:')))return
          if(old.has(info.assistantMessageID??info.messageID))return
          partial+=info.delta
          progress(partial)
        }
        await Promise.race([new Promise(resolve=>{socket.onopen=socket.onerror=resolve}),pause(1200)])
      }catch{/* Older hosts expose only session history. */}
      submitted=true
      await a.call(path+'/prompt',{text,...(files?.length?{files}:{})})
      for(let i=0;i<240&&live===a;i++){
        await pause(i<6?350:800)
        const rows=await history()
        const start=rows.findIndex(x=>x.type==='user'&&!old.has(x.id)&&x.text===text)
        if(start<0)continue
        const turn=rows.slice(0,start).reverse()
        if(turn.some(x=>x.type==='user'))throw Error()
        const reply=turn.filter(x=>x.type==='assistant').flatMap(x=>x.content||[]).filter(p=>p.type==='text').map(p=>p.text).join('\n')
        if(turn.some(x=>x.type==='idle'))return reply
        if(reply&&reply.length>partial.length)progress(reply)
      }
      throw Error()
    }finally{submitted=false;stop();a.controller.signal.removeEventListener('abort',stop)}
  }
  async function send(text,files){
    const a=live
    if(!a||!$('model').value||(!a.agent&&files?.length))return
    const model=a.models[Number($('model').value)]
    const fields=['engine','settings','reload','project','model']
    fields.forEach(k=>$(k).disabled=true)
    bubble(text,true)
    $('message').value=''
    $('status').textContent=a.agent?t('Working… Review any tool requests in OpenChamber.','处理中，如需工具授权请到 OpenChamber 确认。'):t('Working…','处理中…')
    let answer
    const update=(value,streaming=true)=>{
      if(live!==a||!value)return
      const thread=$('thread')
      const follow=thread.scrollHeight-thread.scrollTop-thread.clientHeight<64
      if(!answer)$('status').textContent=t('Working…','处理中…')
      answer??=bubble('')
      if(window.viviMarkdown)window.viviMarkdown(answer,value,streaming)
      else answer.textContent=value
      if(follow)requestAnimationFrame(()=>{if(live===a)thread.scrollTop=thread.scrollHeight})
    }
    try{
      const action=!files?.length&&(await butlerModule()).intent(text)
      const reply=action?(await invoke(a,action,/[一-鿿]/.test(text))).reply:await run(a,model,text,update,files)
      if(typeof reply!=='string'||!reply.trim())throw Error()
      if(live!==a)return
      const tag=action?{hostOnly:true}:{}
      a.messages.push({role:'user',content:text,...tag},{role:'assistant',content:reply,...tag})
      if(!a.current){
        a.current={id:crypto.randomUUID(),messages:a.messages,session:a.session,
          title:text.slice(0,80),project:$('project').value,index:$('model').value,
          model:$('model').selectedOptions[0].text}
        a.chats.unshift(a.current)
        a.chats.length=Math.min(40,a.chats.length)
      }
      a.current.session=a.session
      update(reply,false)
      $('status').textContent=''
      $('send').disabled=false
      return true
    }catch{
      if(live!==a)return
      if(!$('message').value)$('message').value=text
      $('status').textContent=a.agent?t('Check the task in OpenChamber before reconnecting.','请先在 OpenChamber 查看任务，再重新连接。'):t('Check the selected model and permissions.','请检查所选模型及权限。')
      $('send').disabled=a.agent
    }finally{if(live===a)fields.forEach(k=>$(k).disabled=false)}
  }
  addEventListener('DOMContentLoaded',()=>{
    for(const id of ['project','model']){
      $(id).style.maxWidth='42vw'
      $(id).ariaLabel=id==='model'?t('Model','模型'):t('Project','项目')
      $(id).onchange=change
    }
    $('reload').onclick=()=>refresh().catch(report)
    window.vos_platform?.broadcast?.on?.('user-change',()=>{close();location.reload()})
  })
  // Keep local sessions scoped to one verified live connection. Never persist prompts in web storage.
  window.viviWorkspace={
    locale:()=>ui.index(),
    local:()=>active($('engine').value),
    ready:()=>!!live?.models?.length&&!$('engine').disabled&&!$('model').disabled,
    rows:()=>live?.chats.map(({id,title,model})=>({id,title,model,active:id===live.current?.id}))||[],
    open(id){
      if(!this.ready())return
      const row=live.chats.find(item=>item.id===id)
      if(id&&!row)return
      if(!row)change()
      else{
        live.current=row
        live.messages=row.messages
        live.session=row.session
        $('project').value=row.project
        $('model').value=row.index
        $('thread').replaceChildren()
        for(const message of row.messages)bubble(message.content,message.role==='user')
        $('send').disabled=false
        $('status').textContent=''
      }
      $('message').focus()
      window.dispatchEvent(new Event('vivi-chats'))
    }
  }
  return {active,close,connect,send}
})()
