const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']})
 try {
 const page=await browser.newPage()
 page.setDefaultTimeout(3000)
 const errors=[]
 page.on('pageerror',e=>errors.push(e.message))
 await page.addInitScript(()=>{
   window.watchBot=()=>{}
   window.viviBot=async(op,data)=>op==='context'?'User — test':op==='models'?['vos:abc:provider/chat']:({engine:data.engine,configured:data.engine==='Local',history:op==='send'?[{user:true,text:data.text},{text:'answer'}]:[]})
 })
 await page.goto('file://'+process.cwd()+'/desktop/chat.html?host=ViviPI&locale=zh')
 await page.click('#context')
 assert.ok((await page.inputValue('#message')).includes('User — test'))
 assert.equal(await page.locator('article').count(),0)
 await page.fill('#message','hello')
 await page.press('#message','Enter')
 await page.getByText('answer').waitFor()
 await page.fill('#message','saved')
 await page.selectOption('#route','direct')
 assert.equal(await page.inputValue('#engine'),'OpenBot')
 {
   const engine='OpenBot'
   await page.getByText('设置连接',{exact:true}).click()
   await page.locator('dialog[open]').waitFor()
   assert.equal(await page.locator('#name').textContent(),engine)
   await page.click('#cancel')
 }
 await page.selectOption('#route','VOS')
 await page.click('#settings')
 assert.equal(await page.inputValue('#target'),'OpenBot')
 await page.click('#cancel')
 await page.selectOption('#engine','Mesh')
 await page.click('#settings')
 assert.equal(await page.inputValue('#target'),'Mesh')
 await page.click('#cancel')
 await page.selectOption('#route','Mesh')
 await page.click('#settings')
 await page.fill('#token','test-only')
 await page.click('#models')
 assert.equal(await page.inputValue('#target'),'vos:abc:provider/chat')
 await page.click('#save')
 await page.locator('dialog').waitFor({state:'hidden'})
 await page.selectOption('#route','Local')
 assert.equal(await page.inputValue('#message'),'saved')
 for(const width of [390,980]){
  await page.setViewportSize({width,height:640})
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth))
 }
 assert.deepEqual(errors,[])
 console.log('chat UI passed')
 } finally {await browser.close()}
})()
