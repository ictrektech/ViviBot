'use strict'
// Keep the starter catalogue local. No third-party traffic until the user accepts a destination.
window.vosDiscovery = (()=>{
  const tr=s=>s.split('|')[ui.index()]
  const open='Public tools · No account|免登录工具|免登入工具|ログイン不要|로그인 없이 사용|Без входа|Sans connexion'
  const personal='Use a service token|使用服务令牌|使用服務權杖|サービストークンを使用|서비스 토큰 사용|Токен сервиса|Jeton du service'
  const publicTools=[
    ['Microsoft Learn','learn.microsoft.com/api/mcp','Search docs and code samples|查文档和代码示例|搜尋文件和程式碼範例|ドキュメントとコード例|문서와 코드 예제|Документация и примеры кода|Documentation et exemples'],
    ['DeepWiki','mcp.deepwiki.com/mcp','Ask about public repositories|查询公开仓库、提问代码结构|查詢公開儲存庫|公開リポジトリに質問|공개 저장소에 질문|Вопросы о репозиториях|Questions sur les dépôts publics'],
    ['Context7','mcp.context7.com/mcp','Find library documentation|查找开发库和接口文档|查找函式庫文件|ライブラリの資料|라이브러리 문서|Документация библиотек|Documentation des bibliothèques'],
    ['Cloudflare Docs','docs.mcp.cloudflare.com/mcp','Search deployment guides|搜索部署指南|搜尋部署指南|デプロイガイド|배포 가이드|Руководства по развёртыванию|Guides de déploiement'],
    ['grep.app','mcp.grep.app/','Search public GitHub code|搜索 GitHub 公开代码|搜尋 GitHub 公開程式碼|公開コードを検索|공개 코드 검색|Поиск кода GitHub|Rechercher du code public']
  ]
  const scopes={
    gmail:'Mail labels|邮件标签|郵件標籤|メールラベル|메일 라벨|Метки|Libellés',
    outlook:'Mail folders|邮件文件夹|郵件資料夾|メールフォルダ|메일 폴더|Папки почты|Dossiers de messagerie',
    calendar:'Calendars|日历列表|行事曆|カレンダー|캘린더|Календари|Agendas',
    drive:'Recent files|最近文件|最近檔案|最近のファイル|최근 파일|Недавние файлы|Fichiers récents',
    github:'Repositories|代码仓库|程式碼儲存庫|リポジトリ|저장소|Репозитории|Dépôts',
    slack:'Channels|频道|頻道|チャンネル|채널|Каналы|Canaux',
    teams:'Joined teams|已加入的团队|加入的團隊|参加チーム|가입한 팀|Мои команды|Mes équipes',
    notion:'Pages|页面|頁面|ページ|페이지|Страницы|Pages',
    linear:'Assigned issues|分配给我的事项|指派給我的事項|担当課題|할당된 이슈|Мои задачи|Tickets attribués',
    hubspot:'Companies|公司列表|公司清單|会社一覧|회사 목록|Компании|Entreprises'
  }
  const el=(tag,text,cls)=>Object.assign(document.createElement(tag),{textContent:text,className:cls||''})
  function cards(controls,providers,add,say){
    const grid=el('div','','starter-grid')
    function card(title,detail,short,run){
      const row=el('section','','starter-card')
      const icon=el('b',short,'app-icon')
      icon.setAttribute('aria-hidden','true')
      const info=el('span','')
      info.append(el('strong',title),el('small',tr(detail)))
      const connect=el('button',say('connect'))
      connect.type='button'
      connect.onclick=run
      row.append(icon,info,connect)
      grid.append(row)
    }
    grid.append(el('h3',tr(open)))
    for(const [title,host,detail] of publicTools)card(title,detail,title.slice(0,2),()=>add('mcp',{title,url:'https://'+host,public:true}))
    grid.append(el('h3',tr(personal)))
    for(const [key,detail] of Object.entries(scopes))card(providers[key],detail,providers[key].split(' ').map(x=>x[0]).join('').padEnd(2,providers[key][1]),()=>add(key))
    controls.prepend(grid)
  }
  function fields(tool,args,form){
    form.replaceChildren()
    let schema
    try{schema=JSON.parse(tool.schema)}catch{return}
    const required=schema?.required?.length?schema.required:Object.keys(schema?.properties||{}).filter(k=>schema.properties[k]?.type==='string')
    if(!Array.isArray(required)||!required.length||required.length>6||!required.every(k=>schema.properties?.[k]?.type==='string'))return
    const values=new Map()
    for(const key of required){
      const label=el('label',key),field=el('input','')
      field.placeholder=String(schema.properties[key].description||key).slice(0,120)
      field.maxLength=4000
      field.oninput=()=>{
        if(field.value)values.set(key,field.value);else values.delete(key)
        args.value=JSON.stringify(Object.fromEntries(values),null,2)
      }
      label.append(field);form.append(label)
    }
    args.oninput=()=>form.replaceChildren()
  }
  return {cards,fields,tr,open}
})()
