'use strict'
const $=id=>document.getElementById(id)
const t=translate
document.documentElement.lang=navigator.language
let token='',current,seq=0
const drafts=new Map()
const attachments=[]
const taskDrafts=new Map()
const tray=document.createElement('div')
tray.className='attachments'
$('composer').before(tray)
function showFiles(){
  tray.replaceChildren()
  const draft=taskDrafts.get(selected)
  const ref=draft||localChat.task()
  tray.hidden=!ref&&(selected!=='OpenChamber'||!attachments.length)
  if(ref){
    const chip=document.createElement('button')
    chip.type='button'
    chip.textContent=(draft?'↗ ':t('Following up · ','继续引用 · '))+ref.source+' · '+ref.title+' · '+ref.id.slice(-9)+' ×'
    chip.title=ref.id+' · '+t('Remove task reference','移除任务引用')
    chip.onclick=()=>{taskDrafts.delete(selected);localChat.clearTask();showFiles()}
    tray.append(chip)
  }
  if(selected!=='OpenChamber')return
  for(const file of attachments){
    const remove=document.createElement('button')
    remove.type='button'
    remove.textContent=file.name+' ×'
    remove.onclick=()=>{attachments.splice(attachments.indexOf(file),1);showFiles()}
    tray.append(remove)
  }
}
function promptFile(file){
  return new Promise((resolve,reject)=>{
    const reader=new FileReader()
    reader.onerror=()=>reject(reader.error)
    reader.onload=()=>resolve({name:file.name,uri:reader.result})
    reader.readAsDataURL(file)
  })
}
async function api(path,method='GET',body){
  if(!token)throw Error('401')
  const response=await fetch('api/'+path,{method,headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    redirect:'error',credentials:'omit',cache:'no-store',body:body&&JSON.stringify(body),signal:AbortSignal.timeout(['directApps','accountApps'].includes(path)?60000:15000)})
  if(!response.ok)throw Error(String(response.status))
  return response.json()
}
function report(e){
  $('status').textContent=e.message==='401'?t('Reopen from VOS to sign in','请从 VOS 重新打开并授权'):t('Check the service or connection settings','请检查服务和连接设置')
}
function action(id,fn){$(id).onclick=()=>Promise.resolve().then(fn).catch(report)}
const selectedService=()=>$('engine').value==='chat'?$('provider').value:$('engine').value
async function refresh(){
  const n=++seq, engine=selectedService()
  $('cloudModel').hidden=true
  if(localChat.active(engine))return localChat.connect(engine,token)
  const [status,{tasks}]=await Promise.all([api('status'),api('tasks')])
  if(n!==seq)return
  current=status
  $('cloudModel').hidden=engine==='OpenBot'
  $('cloudModel').textContent=t('Model','模型')+' · '+(status.links.find(r=>r.engine===engine)?.target||t('Choose model','选择模型'))
  $('cloudModel').onclick=()=>$('settings').click()
  const own=tasks.filter(r=>r.engine===engine).reverse()
  const connected=status.links.some(r=>r.engine===engine)
  const waiting=own.some(r=>r.status==='working')
  $('status').textContent=!connected?t('Use settings to connect this bot','请在右上角设置连接'):waiting?t('Working…','处理中…'):''
  $('send').disabled=!connected||waiting
  $('settings').disabled=waiting
  const thread=$('thread')
  const bottom=thread.scrollHeight-thread.scrollTop-thread.clientHeight<60
  thread.replaceChildren()
  for(const row of own){
    for(const [mine,text] of [[true,row.text],[false,row.output||({working:'…',failed:t('Failed','任务失败'),unknown:t('Check the original service before retrying','结果未确认，请先到原服务查看')})[row.status]]]){
      if(!text)continue
      const bubble=document.createElement('article')
      if(mine)bubble.className='user'
      if(!mine&&window.viviMarkdown)window.viviMarkdown(bubble,text,row.status==='working')
      else bubble.textContent=text
      thread.append(bubble)
    }
  }
  if(!own.length)thread.append(ui.welcome())
  if(bottom)thread.scrollTop=thread.scrollHeight
  if(waiting)setTimeout(()=>{if(seq===n)refresh().catch(report)},400)
}
let selected=selectedService()
window.addEventListener('vivi-chats',showFiles)
window.addEventListener('vivi-task-change',showFiles)
const resetChats=installConversationPicker(data=>api('conversations','POST',data),
  ()=>current?.links.find(row=>row.engine==='OpenBot'))
$('engine').onchange=()=>{
  localChat.close()
  drafts.set(selected,$('message').value)
  selected=selectedService()
  $('providerControl').hidden=$('engine').value!=='chat'
  $('status').textContent=''
  showFiles()
  $('message').value=drafts.get(selected)||''
  $('thread').replaceChildren()
  $('send').disabled=true
  return refresh().catch(report)
}
$('provider').onchange=()=>{if($('engine').value==='chat')return $('engine').onchange()}
$('composer').onsubmit=async e=>{
  e.preventDefault()
  const text=$('message').value.trim(),device=selected
  if(!text||$('send').disabled)return
  $('send').disabled=true
  if(localChat.active(device)){
    const ref=taskDrafts.get(device)||localChat.task()
    if(!ref&&(device!=='OpenChamber'||!attachments.length))return localChat.send(text)
    const files=device==='OpenChamber'?attachments.slice():[]
    $('engine').disabled=true
    tray.inert=true
    try{
      const payload=await Promise.all(files.map(promptFile))
      if(await localChat.send(text,payload,ref)){
        attachments.splice(0,files.length)
        taskDrafts.delete(device)
      }
    }catch{report(Error('File'));$('send').disabled=false}
    finally{tray.inert=false;$('engine').disabled=false;showFiles()}
    return
  }
  try{
    await api('tasks','POST',{text,device,requestId:crypto.getRandomValues(new Uint32Array(5)).join('-')})
    if(device===selected&&$('message').value.trim()===text)$('message').value=''
    else if(drafts.get(device)?.trim()===text)drafts.delete(device)
    await refresh()
  }catch(err){report(err)}
}
$('message').onkeydown=e=>{
  if(e.key==='Enter'&&!e.shiftKey&&!e.isComposing&&e.keyCode!==229){e.preventDefault();$('composer').requestSubmit()}
}
let editing
action('settings',()=>configure(selected,current))
function configure(selected,current){
  if(localChat.active(selected))return devices()
  if(!current)return
  editing=selected
  const config=current.links.find(row=>row.engine===selected)
  $('services').hidden=selected!=='OpenBot'
  $('serviceList').textContent=''
  const model=selected!=='OpenBot'
  $('hint').textContent=t('Changing the connection deletes its history. Model calls may incur charges.','更换连接会清空对应历史记录，模型调用可能产生费用。')
  $('name').textContent=$(model?'provider':'engine').selectedOptions[0].text
  $('origin').parentElement.hidden=model
  $('botField').hidden=model
  $('org').required=!model
  $('token').required=!config
  $('loadChats').hidden=model
  resetChats()
  $('token').placeholder=config ? t('Leave blank to reuse saved key','留空使用已保存的 Key') : t('Import API key','导入 API Key')
  $('models').hidden=!model
  $('createKey').hidden=selected!=='Mesh'
  $('catalogue').replaceChildren()
  $('origin').replaceChildren(...current.origins.map(value=>new Option(value,value)))
  if(config)$('origin').value=config.origin
  $('organization').hidden=selected!=='OpenBot'
  $('org').value=config?.org||''
  $('destination').textContent=model?t('Chat model ID','对话模型 ID'):'Conversation ID'
  $('botId').value=config?.botId||''
  $('botId').placeholder=t('Optional for groups','群组对话可留空')
  $('target').value=config?.target||''
  $('token').value=$('warning').textContent=''
  $('forget').hidden=!config
  $('panel').showModal()
}
async function configureExternal(){
  try{configure('OpenBot',await api('status'))}catch(error){report(error)}
}
async function updatedConnection(){
  $('panel').close()
  if(editing==='OpenBot')window.dispatchEvent(new Event('vivi-binding'))
  if(editing===selected)await refresh()
}
$('panel').onclose=()=>{$('token').value=''}
action('cancel',()=>$('panel').close())
action('forget',async()=>{
  if(!confirm(t('Remove connection and its task history?','移除连接并删除任务记录？')))return
  await api('links/'+editing,'DELETE')
  await updatedConnection()
})
$('config').onsubmit=async e=>{
  e.preventDefault()
  try{
    await api('links','POST',{engine:editing,...Object.fromEntries(['origin','org','botId','target','token'].map(k=>[k,$(k).value.trim()]))})
    await updatedConnection()
  }catch{$('warning').textContent=t('Check the connection details','请核对连接信息')}
}
async function devices(){
  const status=await api('status')
  $('paired').replaceChildren()
  for(const device of status.devices){
    const row=document.createElement('p')
    const remove=document.createElement('button')
    remove.textContent=t('Revoke','撤销')
    remove.onclick=async()=>{try{await api('devices/'+device.id,'DELETE');await devices()}catch(e){report(e)}}
    row.append(device.name+' · '+device.id.slice(0,8),remove)
    $('paired').append(row)
  }
  if(!$('devices').open)$('devices').showModal()
}
action('manage',devices)
action('pair',async()=>{
  const name=prompt(t('Device name','设备名称'),'iPhone')
  if(!name)return
  const data=await api('devices','POST',{name})
  $('issued').hidden=false
  $('issued').value=data.token
  await devices()
})
action('done',()=>$('devices').close())
$('devices').onclose=()=>{$('issued').value='';$('issued').hidden=true}
function localize(){
ui.labels()
$('engine').querySelector('[value=chat]').text=['Direct chat only','仅模型对话','僅模型對話','モデルとの対話のみ','모델 채팅 전용','Только чат с моделью','Discussion sans agent'][ui.index()]
$('providerLabel').textContent=['Provider','模型服务','模型服務','モデル提供元','모델 제공자','Провайдер','Fournisseur'][ui.index()]
$('services').textContent=t('Refresh my OpenBot services','刷新我的 OpenBot 服务')
$('createKey').textContent=t('Sign in with Console and create a Token Mesh key','使用 Console 登录并创建 Token Mesh 密钥')
$('model').ariaLabel=t('Model','模型')
$('project').ariaLabel=t('Project','项目')
$('manage').ariaLabel=t('Devices','设备')
$('settings').ariaLabel=t('Settings','设置')
$('pair').textContent=t('Authorize device for 90 days','授权设备 90 天')
$('instructions').textContent=t('The device can read tasks and send messages to all connected bots. Copy its token now and keep it private.','设备可读取任务并向所有已连接的 Bot 发送消息。令牌仅显示一次，请妥善保管。')
$('hint').textContent=t('Use only services approved by your administrator. Messages are sent to the selected service.','仅可使用管理员允许的服务。消息将发送给所选服务。')
$('done').textContent=t('Done','完成')
$('forget').textContent=t('Disconnect','断开连接')
$('address').textContent=t('Service','服务地址')
$('save').textContent=t('Save','保存')
$('cancel').textContent=t('Cancel','取消')
$('message').placeholder=t('Message','发送消息')
$('send').ariaLabel=t('Send','发送')
$('models').textContent=t('Load models','加载模型')
$('guide').textContent=t('Guide and API','使用说明与 API')
quote.textContent=t('Quote current conversation','引用当前对话')
for(const [id,en,zh] of deviceLabels)$(id).textContent=t(en,zh)
const first=$('model').options[0]
if(first&&!first.value)first.text=$('model').disabled?t('Connection failed','连接失败'):t('Choose model','选择模型')
}
$('send').disabled=true
$('engine').disabled=true
authorizeViviBot().then(value=>{token=value;$('engine').disabled=false;return refresh()}).then(()=>{
  if(spaceFrame?.dataset.vaiWorkspace==='1')spaceFrame.dispatchEvent(new Event('vai:bot-ready'))
}).catch(report)

$('models').textContent=t('Load models','加载模型')
$('createKey').textContent=t('Sign in with Console and create a Token Mesh key','使用 Console 登录并创建 Token Mesh 密钥')
$('createKey').onclick=()=>window.open('https://token.ictrek.com/#/console/keys','_blank','noopener,noreferrer')
$('models').onclick=async()=>{
  const engine=selected,token=$('token').value.trim()
  $('models').disabled=true
  try {
    const ids=(await api('models','POST',{engine,token})).models
    if(engine!==selected||token!==$('token').value.trim())return
    $('catalogue').replaceChildren(...ids.map(id=>new Option(id,id)))
    if(ids.length&&!ids.includes($('target').value))$('target').value=ids[0]
    $('warning').textContent=ids.length?t('Chat models: ','可用对话模型数：')+ids.length:t('No chat models available','没有可用对话模型')
  }catch{$('warning').textContent=t('Check your API key and connection','请检查 API Key 和网络连接')}
  finally{$('models').disabled=false}
}

$('token').oninput=()=>{
  if(!$('models').hidden){
    $('catalogue').replaceChildren()
    $('target').value=$('warning').textContent=''
  }
}

const quote=$('context')
quote.hidden=window.parent===window || !window.frameElement?.matches('iframe[title="ViviBot"]')
quote.textContent=t('Quote current conversation','引用当前对话')
quote.onclick=async()=>{
  const dest=selected
  const input=$('message')
  try{
    const text=window.parent.viviBotDock?.context() || window.frameElement?.closest('[data-vivibot-seat]')?.readViviConversation?.()
    if(dest!==selected)return
    if(!text)throw Error()
    const prefix=t('Conversation excerpt (reference only)','对话摘录（仅供参考）')
    const excerpt=prefix+'\n'+text+'\n\n'
    if(excerpt.length+input.value.length>input.maxLength){
      $('status').textContent=t('Shorten the draft first.','请先缩短草稿。')
      return
    }
    input.value=excerpt+input.value
    input.dispatchEvent(new Event('input'))
    input.focus()
    input.setSelectionRange(input.value.length,input.value.length)
    $('status').textContent=t('Review and edit before sending to ','请核对摘录，发送目标为 ')+dest
  }catch{$('status').textContent=t('No single visible conversation found.','未找到唯一可见的对话。')}
}

$('guide').textContent=t('Guide and API','使用说明与 API')

$('services').textContent=t('Refresh my OpenBot services','刷新我的 OpenBot 服务')
let serviceRequest=0
function resetServices(){serviceRequest++;$('serviceList').textContent='';$('services').disabled=false}
for(const field of ['origin','org','token'])$(field).addEventListener('input',resetServices)
$('panel').addEventListener('close',resetServices)
$('services').onclick=async()=>{
  const id=++serviceRequest
  $('services').disabled=true
  const area=$('serviceList')
  area.textContent='…'
  try{
    const {items}=await api('services')
    if(id!==serviceRequest)return
    area.textContent=items.map(i=>i.appId+' · '+(i.revoked?t('Revoked','已撤销'):t('Connected','已连接'))).join(' / ')||t('No personal connections','没有个人连接')
  }catch{
    if(id===serviceRequest)area.textContent=t('Check the OpenBot connection','请检查 OpenBot 连接')
  }finally{if(id===serviceRequest)$('services').disabled=false}
}

// The VOS proxy validates the current binding and manages the service lease.
async function platform(path,method='GET'){
  if(!token||token.startsWith('vb_'))throw Error('401')
  const response=await fetch('/v1000/vivi/'+path,{method,redirect:'error',credentials:'omit',cache:'no-store',
    headers:{Authorization:'Bearer '+token,...(method==='GET'?{}:{'Idempotency-Key':crypto.getRandomValues(new Uint32Array(4)).join('-')})},
    signal:AbortSignal.timeout(10000)})
  if(!response.ok)throw Error('unavailable')
  if(response.status===204)return {}
  return response.json()
}
const deviceLabels=[['discover','Refresh Console devices','刷新 Console 设备','GET'],['publish','Share this service with my account','向我的账号登记本服务','PUT'],['unpublish','Stop sharing','取消登记','DELETE']]
for(const [id,en,zh,method] of deviceLabels){
  $(id).textContent=t(en,zh)
  $(id).onclick=async()=>{
    const area=$('directory')
    area.textContent='…'
    for(const key of ['discover','publish','unpublish'])$(key).disabled=true
    try{
      if(method!=='GET'){
        await platform('instances/com.ictrek.vivibot',method)
        area.textContent=method==='PUT'?t('Registered','已登记'):t('Removed','已取消登记')
        return
      }
      const rows=[],seen=new Set()
      let cursor=''
      do{
        if(seen.has(cursor)||seen.size>=100)throw Error('cursor')
        seen.add(cursor)
        const page=await platform('devices?limit=50'+(cursor?'&cursor='+encodeURIComponent(cursor):''))
        for(const d of page.devices){
          const states=d.instances.map(i=>i.app+' · '+(Date.parse(i.leaseExpiresAt)>Date.parse(page.serverTime)?i.state:'offline'))
          rows.push([d.displayName,d.online?t('Online','在线'):t('Offline','离线'),...states].join(' · '))
        }
        cursor=page.nextCursor
      }while(cursor)
      area.textContent=rows.join(' / ')||t('No devices','没有设备')
    }catch{area.textContent=t('Check the Console binding and VOS proxy availability.','请检查 Console 绑定和 VOS 代理是否可用。')}
    finally{for(const key of ['discover','publish','unpublish'])$(key).disabled=false}
  }
}

localize()
async function observeLocale(){
  for(let i=0;i<60;i++){
    const platform=[window.vos_platform,window.vosPlatform].find(p=>p?.getState)
    if(platform?.getState){
      let changed=false
      function apply(tag){
        if(!tag||tag===document.documentElement.lang)return
        const status=$('status')
        const old=status.textContent
        const match=Object.keys(terms).find(k=>k===old||terms[k].split('|').includes(old))
        document.documentElement.lang=tag
        localize()
        if(match&&ui.index()!==1)status.textContent=t(match,match)
        const failed=$('thread').querySelector('.empty strong')
        if(failed&&localChat.active(selected)){
          failed.textContent=selected+' · '+t('Connection failed','连接失败')
          failed.nextElementSibling.textContent=ui.say('retry')
          status.textContent=selected+t(' unavailable. Check installation and VOS permissions, then reconnect.',' 无法连接，请检查安装和 VOS 授权后重新连接。')
        }
        if(!localChat.active(selected))refresh().catch(report)
        else if(!$('model').disabled&&$('model').options.length&&!$('thread').querySelector('article'))
          status.textContent=selected==='OpenChamber'?t('OpenChamber tools and permissions apply.','使用 OpenChamber 的工具和权限。'):t('Chat only · V-Scheduler','仅对话 · V-Scheduler')
      }
      platform.broadcast?.on?.('locale-change',event=>{changed=true;apply(event.locale)})
      const state=await platform.getState()
      if(!changed)apply(state.locale)
      return
    }
    await new Promise(resolve=>setTimeout(resolve,100))
  }
}
observeLocale().catch(()=>{})

// A missing personal OpenBot link is normal for a local VOS user.
const listConnectors=$('connectors').onclick
$('connectors').onclick=()=>{
  listConnectors()
  const box=$('catalog')
  const msg=vosDiscovery.tr('Connect directly without OpenBot. Review the address and arguments before running a tool.|直连无需登录 OpenBot。运行工具前请核对服务地址和参数。|直連無需登入 OpenBot。執行前請核對網址與參數。|OpenBot なしで接続できます。実行前に URL と引数を確認してください。|OpenBot 없이 연결합니다. 실행 전 주소와 인수를 확인하세요.|Прямой доступ без OpenBot. Проверьте адрес и параметры перед запуском.|Accès direct sans OpenBot. Vérifiez l’adresse et les paramètres avant exécution.')
  box.querySelector('h2').textContent=ui.say('connectors')
  box.querySelector('p').textContent=msg
}

// Resolve credentials only on the server and only after an explicit status request.
window.viviWorkspace.computer=async()=>{
  try{return (await api('computer')).state}
  catch(error){return ({404:'setup',409:'bot',403:'denied'})[error.message]||'unknown'}
}
window.viviWorkspace.configureExternal=configureExternal
window.viviWorkspace.directory=root=>ui.mount(root,configureExternal)

// The trusted same-origin VAI space owns the navigation. Drafts stay in
// memory and never enter a URL, storage or an automatic model request.
const spaceFrame=window.frameElement
if(spaceFrame?.dataset.vaiWorkspace==='1'){
  document.body.classList.add('in-space')
  spaceFrame.addEventListener('vai:bot-open',async event=>{
    const detail=event.detail
    if(!detail||typeof detail.text!=='string'||typeof detail.model!=='string'||$('engine').disabled)return
    const box=$('message')
    const files=detail.files||[]
    if(!Array.isArray(files)||files.length+attachments.length>8||[...files,...attachments].reduce((n,f)=>n+f.size,0)>8388608)return
    const task=detail.task
    if(task&&(!['vs','im','kb','mt','voice'].includes(task.type)||typeof task.id!=='string'||!task.id||task.id.length>256))return
    const target=task&&!localChat.active(selected)?'OpenChamber':files.length?'OpenChamber':detail.model?'V-Scheduler':selected
    const existing=target===selected?box.value:drafts.get(target)||''
    const combined=[existing,detail.text].filter(Boolean).join('\n\n')
    if(box.maxLength>=0&&combined.length>box.maxLength)return
    event.preventDefault()
    const switching=target!==selected
    if(switching)$('engine').value=target
    const ready=switching?$('engine').onchange():null
    if(task)taskDrafts.set(target,task)
    attachments.push(...files)
    showFiles()
    box.value=combined
    box.dispatchEvent(new Event('input'))
    box.focus()
    await ready
    if(target!==selected||files.length)return
    if(detail.model){
      const model=$('model')
      const opt=Array.from(model.options).find(o=>o.text===detail.model)
      if(opt&&model.value!==opt.value){model.value=opt.value;model.onchange()}
      if(!opt)$('status').textContent=t('Choose model','选择模型')+' · '+detail.model
    }
  })
}

window.viviWorkspace.serviceLinks=async()=>(await api('status')).links
