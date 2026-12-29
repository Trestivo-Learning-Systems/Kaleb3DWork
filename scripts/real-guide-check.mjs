import assert from 'node:assert/strict'
import {chromium} from 'playwright'
import path from 'node:path'
import {pathToFileURL} from 'node:url'
const browser=await chromium.launch({executablePath:process.env.KALEB_TEST_BROWSER})
try{
 const page=await browser.newPage()
 const problems=[]
 page.on('pageerror',e=>problems.push(String(e)))
 page.on('request',r=>{if(/^https?:/.test(r.url()))problems.push('external request')})
 await page.goto(pathToFileURL(path.resolve('output/verification/real-photos.html')).href)
 const refs=await page.evaluate(async()=>{
   const imgs=Array.from(document.images)
   await Promise.all(imgs.map(i=>i.decode()))
   return imgs.map(i=>[i.naturalWidth,i.naturalHeight])
 })
 assert.equal(refs.length,60)
 assert.equal(refs.filter(([w,h])=>w===1562&&h===944).length,6)
 assert.equal(await page.locator('table tbody tr').count(),18)
 assert.equal(await page.getByText('Native Flash Studio slice passed',{exact:true}).count(),6)
 for(const width of [1366,390]){
   await page.setViewportSize({width,height:width===390?844:900})
   await page.evaluate(()=>window.scrollTo(0,0))
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'horizontal overflow '+width)
   await page.screenshot({path:'output/verification/real-'+width+'.png'})
   const pic=page.locator('#lamp .sheet').last()
   await pic.click()
   assert.equal(await page.locator('img.zoomed').count(),1)
   await page.keyboard.press('Escape')
   assert.equal(await page.locator('img.zoomed').count(),0)
 }
 assert.deepEqual(problems,[])
 console.log('60 images, 6 six-view sheets, 6 native slice receipts, 18 reference scores, offline navigation and zoom passed at two widths.')
}finally{await browser.close()}
