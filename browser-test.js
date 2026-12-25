// Optional end-to-end test. Requires Playwright and Edge or Chromium.
const {chromium}=require('playwright')
const {spawn}=require('node:child_process')
const fs=require('node:fs'),assert=require('node:assert/strict')
const dir=fs.mkdtempSync(require('node:os').tmpdir()+'/ledger-')
const url='http://127.0.0.1:3189'
let child,browser,page,keys
async function start(){
  child=spawn(process.execPath,['server.js'],{cwd:__dirname,env:{...process.env,PORT:'3189',LEDGER_DIR:dir}})
  child.stderr.pipe(process.stderr)
  let out=''
  for await(const part of child.stdout){
    out+=part
    keys=out.match(/[a-f0-9]{36}/g)
    if(keys?.length===3)return
  }
  throw Error('server failed')
}
const click=s=>page.click(s)
const snap=async name=>{
  if(process.env.SHOTS)await page.screenshot({path:process.env.SHOTS+'/'+name+'.png',fullPage:true})
}
async function login(i){
  await page.goto(url);await page.fill('#key',keys[i]);await click('#login button')
  await page.waitForSelector('#desk')
}
const file=(v='A')=>page.setInputFiles('#file',{name:'case.txt',mimeType:'text/plain',buffer:Buffer.from('Audit fixture '+v)})
async function submit(){
  await click('#submit')
  await page.waitForSelector('dialog',{state:'hidden'})
  await page.waitForLoadState('networkidle')
}
async function run(){
  await start()
  browser=await chromium.launch(process.env.EDGE?{channel:'msedge'}:{})
  page=await browser.newPage({viewport:{width:1180,height:820},deviceScaleFactor:1.3})
  page.setDefaultTimeout(6000)
  page.on('pageerror',console.error)
  page.on('request',r=>{if(r.method()==='POST')assert(!r.postData().includes('Audit fixture'))})
  await page.goto(url);await snap('login')
  await page.fill('#key','invalid');await click('#login button');await page.waitForSelector('#notice:not(:empty)');await snap('invalid')
  await login(0);await snap('empty')
  for(let i=1;i<=4;i++){
    await click('#add');await file();await page.selectOption('#level',String(i%3+1))
    await page.selectOption('#purpose',String(i%2+1));await click('[type=checkbox]')
    if(i===1)await snap('create')
    if(i===2){
      await page.fill('#days','31');await click('#submit');await page.waitForSelector('#error:not(:empty)');await snap('limit');await page.fill('#days','30')
    }
    const pending=page.waitForEvent('download')
    await submit()
    await (await pending).saveAs(dir+'/'+i+'.json')
  }
  await snap('registered')
  const open=i=>click('[data-id="'+i+'"]')
  await login(1)
  for(const i of [1,2,3]){
    await open(i)
    if(i===2)await page.selectOption('#decision','reject')
    await snap('review'+i);await submit()
  }
  await snap('reviewed')
  await login(2)
  for(const v of ['A','B']){
    await open(1);await file(v)
    await page.setInputFiles('#receipt',dir+'/1.json');await snap('inspect'+v)
    await submit()
    assert((await page.innerText('#notice')).includes(v==='A'?'一致':'不符'))
    await snap('result'+v)
  }
  await login(1);await open(1);await page.selectOption('#reason','3');await snap('revoke');await submit()
  await login(2);await open(1);await file();await page.setInputFiles('#receipt',dir+'/1.json');await submit()
  assert.match(await page.innerText('#notice'),/一致.*撤销/)
  await snap('revoked');await click('#trace');await snap('trace')
  await page.selectOption('#filter','6');await snap('filter')
  const exp=page.waitForEvent('download');await click('#export');const data=JSON.parse(fs.readFileSync(await (await exp).path()))
  assert.equal(data.events.length,11);assert.equal(data.rows.length,4)
  child.kill();await new Promise(resolve=>child.once('exit',resolve))
  await start();await login(2);await snap('restart')
  assert.equal(await page.locator('#body tr').count(),4)
  assert((await page.innerText('#address')).includes(data.address))
  await click('#trace');assert.equal(await page.locator('#body tr').count(),11)
  console.log('Browser flow and restart passed')
}
run().catch(async e=>{console.error(e,await page?.textContent('#error'));process.exitCode=1})
.finally(async()=>{child?.kill();await browser?.close();fs.rmSync(dir,{recursive:true,force:true})})
