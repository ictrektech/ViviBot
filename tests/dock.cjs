const {chromium}=require('playwright-core')
const assert=require('node:assert/strict')
;(async()=>{
 const {mountBot}=await import('../desktop/dock.mjs')
 const browser=await chromium.launch({executablePath:process.env.CHROMIUM,args:['--no-sandbox']})
 try {
  const page=await browser.newPage()
  await page.setContent('<body style="margin:0"><aside data-vivi-sidebar style="width:230px"><button>Home</button></aside><div data-transcript><div data-user-message-bubble>question</div><div data-chat-quote-root>answer</div><div hidden data-chat-quote-root>other</div></div><textarea>draft</textarea><iframe hidden></iframe>')
  await page.addScriptTag({content:'window.mountBot='+mountBot.toString()})
  for(let i=0;i<2;i++){
   await page.evaluate(()=>window.mountBot('en',document.querySelector('iframe')))
   assert.equal(await page.evaluate(()=>window.viviBotDock.context()),'User — question\nAssistant — answer')
   assert.equal(await page.evaluate(()=>document.querySelector('iframe').style.left),'230px')
   await page.click('aside button')
   assert.equal(await page.evaluate(()=>window.viviBotDock.context()),'')
   assert.equal(await page.inputValue('textarea'),'draft')
  }
  console.log('PASS embedded chat, explicit context and draft isolation')
 } finally {await browser.close()}
})()
