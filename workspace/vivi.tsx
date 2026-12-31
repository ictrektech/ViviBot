import React from 'react'
import {createRoot} from 'react-dom/client'
import {SidebarProvider} from '@/components/ui/sidebar'
import {Strip,StripItem} from '@/components/layout/strip'
import {SectionPanel} from '@/components/layout/section-panel'
import {IconMessage,IconCloud,IconPlug,IconSettings,IconPlus,IconBolt} from '@/components/icons'
import './vivi.css'

const labels = {
  remote:['Sign in to use an OpenBot cloud computer.','使用 OpenBot 云电脑时再登录授权。','使用 OpenBot 雲端電腦時再登入授權。','クラウド PC の利用時にログインしてください。','클라우드 PC를 사용하려면 로그인하세요.','Войдите для доступа к облачному ПК.','Connectez-vous pour utiliser le PC cloud.'],
  check:['Check status','查看状态','查看狀態','状態を確認','상태 확인','Проверить','Vérifier'],
  setup:['Connect OpenBot first','请先连接 OpenBot','請先連線 OpenBot','OpenBot に接続してください','OpenBot 연결 필요','Подключите OpenBot','Connectez OpenBot'],
  bot:['Select a bot first','请先指定 Bot','請先指定 Bot','Bot を選択','봇 선택 필요','Выберите бота','Sélectionnez un bot'],
  denied:['Access denied','未获授权','未獲授權','未承認','권한 없음','Нет доступа','Accès refusé'],
  absent:['Not running','未运行','未執行','停止中','실행 중지','Остановлен','À l’arrêt'],
  starting:['Starting','启动中','啟動中','起動中','시작 중','Запуск','Démarrage'],
  ready:['Ready','就绪','就緒','準備完了','준비됨','Готов','Prêt'],
  unreachable:['Unreachable','无法连接','無法連線','接続不可','연결 불가','Нет связи','Inaccessible'],
  failed:['Failed','启动失败','啟動失敗','失敗','실패','Ошибка','Échec'],
  unknown:['Status unavailable','无法读取状态','無法讀取狀態','状態不明','상태 알 수 없음','Неизвестно','État inconnu'],
  sendBack:['Send to VAI Space','传递到空间','傳遞至空間','スペースに送る','공간으로 보내기','Передать в VAI Space','Transférer à VAI Space'],
  chats:['Chats','对话','對話','会話','채팅','Чаты','Discussions'],
  services:['Services','服务','服務','サービス','서비스','Сервисы','Services'],
  cloud:['Cloud PC','云电脑','雲端電腦','クラウドPC','클라우드 PC','Облако','PC cloud'],
  apps:['Apps','应用','應用','アプリ','앱','Приложения','Applis'],
  devices:['Devices','设备','裝置','デバイス','기기','Устройства','Appareils'],
  fresh:['New chat','新对话','新對話','新しい会話','새 채팅','Новый чат','Nouvelle discussion'],
  history:['Chat history','对话记录','對話記錄','会話履歴','대화 기록','История чатов','Historique'],
  recent:['This connection','本次连接','本次連線','今回の接続','현재 연결','Это подключение','Cette connexion'],
  search:['Search chats','搜索对话','搜尋對話','会話を検索','채팅 검색','Поиск чатов','Rechercher'],
  empty:['No conversations yet','暂无对话','暫無對話','会話はありません','채팅 없음','Нет чатов','Aucune discussion'],
  auth:['Sign in only to use a remote computer. Local chats use VOS.','使用云电脑时才需授权。本机对话使用 VOS 账号。','使用雲端電腦時才需授權。本機對話使用 VOS 帳號。','クラウドPCのみ認証が必要です。ローカルでは VOS を使用します。','클라우드 PC만 인증이 필요합니다. 로컬 채팅은 VOS를 사용합니다.','Авторизация нужна для облачного ПК. Локальные чаты используют VOS.','Autorisation requise pour le PC cloud. Les discussions locales utilisent VOS.'],
  manage:['Connection settings','连接设置','連線設定','接続設定','연결 설정','Настройки','Paramètres'],
}
const node = (id:string)=>document.getElementById(id) as HTMLSelectElement
const sections = {chats:IconMessage,services:IconBolt,apps:IconPlug,cloud:IconCloud,devices:IconSettings}
type View=keyof typeof sections
const bridge = window.viviWorkspace
const desktop=!!node('route')
function Computer({say}){
  const [state,set]=React.useState('')
  return <><button disabled={state==='…'} onClick={async()=>{set('…');set(await bridge.computer())}}>{say('check')}</button>
    <p role="status">{state&&state!=='…'?say(state):state}</p></>
}
function Services({engine,choose,manage}){
  const {tr}=window.vosDiscovery
  const model=node('model')
  const [links,setLinks]=React.useState(null)
  React.useEffect(()=>{
    let active=true
    bridge.serviceLinks().then(rows=>{if(active)setLinks(rows||[])}).catch(()=>{})
    return ()=>{active=false}
  },[engine.value,node('provider').value])
  const choices=Array.from(model.options).filter(o=>o.value&&!o.disabled)
  return <div className="vivi-services">{Array.from(engine.options).filter(o=>!o.hidden).map(item=>{
    const current=item.value===engine.value
    const local=['OpenChamber','V-Scheduler'].includes(item.value)
    const direct=item.value==='chat'
    const provider=node('provider')
    const link=links?.find(row=>row.engine===(direct?provider.value:item.value))
    const detail=item.value==='OpenChamber'?tr('Projects and tools|项目与工具调用|專案和工具|プロジェクトとツール|프로젝트와 도구|Проекты и инструменты|Projets et outils'):
      item.value==='V-Scheduler'?tr('Chat with VOS models|使用 VOS 模型对话|使用 VOS 模型對話|VOS モデルと会話|VOS 모델 채팅|Чат с моделями VOS|Chat avec les modèles VOS'):
      direct?[provider.selectedOptions[0].text,link?.target].filter(Boolean).join(' · '):
      link?.target||tr('External service|外部服务|外部服務|外部サービス|외부 서비스|Внешний сервис|Service externe')
    return <section key={item.value} aria-current={current}>
      <button disabled={engine.disabled} onClick={()=>choose(item.value)}><span>{item.text}<small>{detail}</small></span>{current&&'✓'}</button>
      {current&&local&&<>{bridge.ready()&&choices.length>0&&<select aria-label={node('modelLabel').textContent} value={model.value} onChange={e=>{
        model.value=e.target.value
        model.dispatchEvent(new Event('change',{bubbles:true}))
      }}>{choices.map(o=><option key={o.value} value={o.value}>{o.text}</option>)}</select>}
      <button disabled={engine.disabled||node('reload').disabled} onClick={()=>node('reload').click()}>↻ {node('reload').ariaLabel}</button></>}
      {direct&&current&&<select disabled={engine.disabled} aria-label={node('providerLabel').textContent} value={provider.value} onChange={e=>{
        provider.value=e.target.value
        provider.dispatchEvent(new Event('change',{bubbles:true}))
      }}>{Array.from(provider.options).map(o=><option key={o.value} value={o.value}>{o.text}</option>)}</select>}
      {!local&&<button disabled={engine.disabled} onClick={()=>choose(item.value,true)}>{manage}</button>}
    </section>
  })}</div>
}
function Directory({locale}){
  const root=React.useRef<HTMLDivElement>(null)
  React.useEffect(()=>{
    const panel=bridge.directory(root.current)
    window.addEventListener('vivi-binding',panel.refresh)
    return ()=>{window.removeEventListener('vivi-binding',panel.refresh);panel.close()}
  },[locale])
  return <div ref={root}/>
}
function Workspace(){
  const [view,select]=React.useState<View>('chats')
  const [query,search]=React.useState('')
  const dock=document.body.classList.contains('in-space')?window.frameElement:null
  const [expanded,expand]=React.useState(!dock&&matchMedia('(min-width: 1020px)').matches)
  const [,render]=React.useReducer(n=>n+1,0)
  React.useEffect(()=>{
    const watcher=new MutationObserver(render)
    for(const id of ['engine',...(desktop?['choice','route']:['model','project']),'thread','connectorLabel','settings'])
      watcher.observe(node(id),{childList:true,subtree:true,attributes:true,attributeFilter:['disabled']})
    document.addEventListener('change',render)
    window.addEventListener('vivi-chats',render)
    const wide=matchMedia('(min-width: 1020px)')
    const resize=()=>expand(!dock&&wide.matches)
    const navigate=(event:Event)=>{
      const key=(event as CustomEvent).detail
      if(!Object.hasOwn(sections,key))return
      select(key);expand(true)
    }
    dock?.addEventListener('vai:bot-section',navigate)
    wide.addEventListener('change',resize)
    return ()=>{dock?.removeEventListener('vai:bot-section',navigate);watcher.disconnect();document.removeEventListener('change',render);window.removeEventListener('vivi-chats',render);wide.removeEventListener('change',resize)}
  },[])
  const say=(key:keyof typeof labels)=>labels[key][bridge.locale()]
  const engine=node(desktop?'route':'engine')
  const compact=()=>{if(innerWidth<1020)expand(false)}
  const choose=async(value:string,configure=false)=>{
    if(engine.disabled)return
    if(desktop){compact();await bridge.choose(value,configure);return}
    compact()
    if(engine.value!==value){
      engine.value=value
      await engine.onchange?.(new Event('change'))
    }
    if(engine.value===value&&configure)node('settings').click()
  }
  const local=bridge.local()
  const rows=bridge.rows().filter(row=>row.title.toLowerCase().includes(query.trim().toLowerCase()))
  return <SidebarProvider>
    <Strip header={<img width="34" height="34" src="mascot.png" alt="ViviBot"/>}>
      {(Object.keys(sections) as View[]).map(key=><StripItem key={key} icon={sections[key]} label={say(key)} active={expanded&&view===key}
        onClick={()=>{expand(view!==key||!expanded);select(key)}}/>)}
    </Strip>
    {expanded&&<SectionPanel title={say(view)} actions={<button aria-label="×" onClick={()=>expand(false)}>×</button>}>
      <div className="vivi-list">
        {view==='chats'&&(local?<React.Fragment>
          <button disabled={!bridge.ready()} onClick={()=>{bridge.open();search('');compact()}}><IconPlus/>{say('fresh')}</button>
          <input type="search" placeholder={say('search')} value={query} onChange={e=>search(e.target.value)}/>
          <small>{say(desktop?'recent':'history')}</small>
          {rows.length===0&&<p>{say('empty')}</p>}
          {rows.map(row=><button key={row.id} disabled={desktop?!bridge.ready():engine.disabled} aria-current={row.active} onClick={()=>{bridge.open(row.id);compact()}}>
            <span>{row.title}<small>{row.model}</small></span>
          </button>)}
        </React.Fragment>:<button disabled={node('settings').disabled} onClick={()=>choose(engine.value,true)}>{desktop ? (engine.value==='chat' ? node('choice').selectedOptions[0]?.text : engine.selectedOptions[0]?.text) : (engine.value==='chat'?node('provider'):engine).selectedOptions[0]?.text} · {say('manage')}</button>)}
        {view==='services'&&!desktop&&<Services engine={engine} choose={choose} manage={say('manage')}/>}
        {view==='services'&&desktop&&Array.from(engine.options).filter(o=>!o.hidden).map(item=><button key={item.value} disabled={engine.disabled} aria-current={engine.value===item.value} onClick={()=>choose(item.value)}>{item.text}</button>)}
        {view==='apps'&&<Directory locale={bridge.locale()}/>}
        {view==='devices'&&<button onClick={()=>{compact();desktop?bridge.devices():node('manage').click()}}>VOS · {say('devices')}</button>}
        {view==='cloud'&&<>{desktop?<p>{say('remote')}</p>:<><p>{say('auth')}</p><Computer say={say}/></>}<button disabled={engine.disabled||node('settings').disabled} onClick={()=>{compact();bridge.configureExternal()}}>OpenBot · {say('manage')}</button></>}
      </div>
    </SectionPanel>}
  </SidebarProvider>
}
createRoot(document.getElementById('workspace')!).render(<Workspace/>)

// Use OpenBot's streaming Markdown renderer. Keep external media and raw HTML
// inert in the embedded VOS and Electron pages.
import {Streamdown} from 'streamdown'
const roots = new WeakMap<HTMLElement,ReturnType<typeof createRoot>>()
const components={
  strong:({children})=><strong>{children}</strong>,
  em:({children})=><em>{children}</em>,
  code:({children,className})=><code className={className}>{children}</code>,
  img:({alt})=><span>{alt}</span>,
  a:({children,href})=><span title={href}>{children}</span>,
  pre:({children})=><pre>{children}</pre>,
}
window.viviMarkdown=(element:HTMLElement,text:string,live=false)=>{
  let root=roots.get(element)
  if(!root){root=createRoot(element);roots.set(element,root)}
  element.classList.add('markdown')
  root.render(<><Streamdown mode={live?'streaming':'static'} isAnimating={live} controls={false} skipHtml={true} rehypePlugins={[]} components={components}>{text}</Streamdown>
    {!live&&text&&document.body.classList.contains('in-space')&&<button className="return-answer"
      onClick={()=>window.frameElement?.dispatchEvent(new CustomEvent('vai:bot-answer',{detail:text}))}>
      {labels.sendBack[bridge.locale()]}</button>}</>)
}
for(const el of document.querySelectorAll('article:not(.user):not(.markdown)'))window.viviMarkdown(el,el.textContent)
