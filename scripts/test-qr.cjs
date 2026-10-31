const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const sharp = require('sharp');
const jsQR = require(process.env.QR_TEST_DECODER_PATH || 'jsqr');
async function decode(buffer) {
  const {data,info}=await sharp(buffer).ensureAlpha().raw().toBuffer({resolveWithObject:true});
  const code=jsQR(new Uint8ClampedArray(data),info.width,info.height);
  assert(code,'QR must decode'); return code.data;
}
(async()=>{
  const server=require('node:http').createServer((req,res)=>{try{const path=require('node:path').join(__dirname,'..',new URL(req.url,'http://localhost').pathname);const data=fs.readFileSync(path);res.setHeader('Content-Type',path.endsWith('.js')?'application/javascript':path.endsWith('.css')?'text/css':'text/html');res.end(data);}catch(e){res.statusCode=404;res.end('Not found');}});
  await new Promise(resolve=>server.listen(8765,'127.0.0.1',resolve));
  const browser=await chromium.launch({headless:true,executablePath:process.env.QR_TEST_BROWSER_PATH,args:['--no-sandbox','--disable-dev-shm-usage','--disable-gpu']});
  for(const suffix of ['', '-nl', '-es']) {
    const page=await browser.newPage({viewport:{width:1280,height:900}});
    const errors=[];page.on('pageerror',e=>errors.push(e.message));
    let emailRequest;
    await page.route('https://cdn.jsdelivr.net/**',route=>route.fulfill({contentType:'application/javascript',body:'window.Chart=class{constructor(){}};'}));
    await page.route('https://dzyeybyfeymvsrxpqrqh.supabase.co/**',async route=>{
      const url=route.request().url();let data;
      if(url.includes('/functions/')) { emailRequest=route.request().postDataJSON();data={ok:true}; }
      else if(url.endsWith('/surveys')) data=[{survey_code:'ABCD1234',dashboard_key:'private-test-key',expires_at:'2026-12-31T00:00:00Z'}];
      else if(url.endsWith('dashboard_results')) data=[{id:null,expires_at:'2026-12-31T00:00:00Z',survey_code:'ABCD1234'}];
      else if(url.endsWith('dashboard_timing')) data=[];
      else throw new Error('Unexpected request '+url);
      await route.fulfill({contentType:'application/json',body:JSON.stringify(data)});
    });
    const root='http://127.0.0.1:8765';
    await page.goto(root+'/create'+suffix+'.html');
    await page.locator('#email').fill('test@example.invalid');await page.locator('#intro button').click();
    await page.waitForFunction(()=>document.querySelector('#respondentQR')?.dataset.qrReady==='true');
    const expected=root+'/survey'+suffix+'.html?s=ABCD1234';
    const canvasData=await page.locator('#respondentQR canvas').evaluate(c=>c.toDataURL());
    assert.equal(await decode(Buffer.from(canvasData.split(',')[1],'base64')),expected);
    await page.waitForFunction(()=>document.querySelector('#ready').textContent.includes('✓'));
    assert.equal(emailRequest.surveyLink,expected);
    await page.locator('#respondentQR button').first().click();
    assert.equal(await page.locator('dialog a').getAttribute('href'),expected);
    assert.equal(await page.locator('dialog').textContent().then(s=>s.includes('private-test-key')),false);
    await page.screenshot({path:'/tmp/teacher360-qr'+suffix+'.png'});
    await page.keyboard.press('Escape');
    if(await page.locator('dialog').isVisible()) await page.locator('dialog button').click();
    const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#respondentQR button').nth(1).click()]);
    assert.equal(await decode(fs.readFileSync(await download.path())),expected);
    await page.goto(root+'/dashboard'+suffix+'.html?k=private-test-key');
    await page.waitForFunction(()=>document.querySelector('#respondentQR')?.dataset.qrReady==='true');
    const dashQR=await page.locator('#respondentQR canvas').evaluate(c=>c.toDataURL());
    assert.equal(await decode(Buffer.from(dashQR.split(',')[1],'base64')),expected);
    assert.deepEqual(errors,[]);
    await page.setViewportSize({width:375,height:812});
    assert(await page.locator('#respondentQR canvas').evaluate(c=>c.getBoundingClientRect().right<=innerWidth));
    console.log('PASS create, dashboard, modal, PNG download, mobile, respondent isolation:',suffix||'en');
    await page.close();
  }
  await browser.close();server.close();
  let handler,payload;
  global.Deno={serve:fn=>handler=fn,env:{get:()=> 'mock-key'}};
  global.fetch=async(url,options)=>{assert.equal(url,'https://api.resend.com/emails');payload=JSON.parse(options.body);return new Response('{}',{status:200});};
  await import('../supabase/functions/email-teacher360-links/index.ts');
  for(const suffix of ['', '-nl', '-es']) {
    const surveyLink='https://didacticslab.com/survey'+suffix+'.html?s=ABCD1234';
    const body={email:'test@example.invalid',selfLink:surveyLink+'&self=1',surveyLink,dashboardLink:'https://didacticslab.com/dashboard'+suffix+'.html?k=private-test-key',expiresAt:'2026-12-31T00:00:00Z',language:suffix.slice(1)||'en'};
    const res=await handler(new Request('https://test.invalid',{method:'POST',body:JSON.stringify(body)}));
    assert.equal(res.status,200);
    assert.equal(await decode(Buffer.from(payload.attachments[0].content,'base64')),surveyLink);
    assert(payload.html.includes('cid:'+payload.attachments[0].content_id));
    assert(payload.text.includes(surveyLink));
    fs.writeFileSync('/tmp/email-preview'+suffix+'.html',payload.html.replace('cid:teacher360-respondent-qr','data:image/gif;base64,'+payload.attachments[0].content));
    const bad=await handler(new Request('https://test.invalid',{method:'POST',body:JSON.stringify({...body,surveyLink:surveyLink+'&self=1'})}));
    assert.equal(bad.status,400);
    console.log('PASS email attachment decodes, CID, fallback text, unsafe link rejected:',suffix||'en');
  }
})().catch(e=>{console.error(e);process.exit(1);});
